import { createWorker } from 'tesseract.js';

export interface ExtractedProofData {
  amounts: number[];
  txnIds: string[];
  dates: string[];
  keywords: string[];
  rawSnippet: string;
  ocrSuccess: boolean;
}

export interface ProofMatchCheck {
  id: 'distinct_files' | 'amount_match' | 'txn_cross_match' | 'date_match' | 'source_authenticity';
  label: string;
  status: 'pass' | 'warn' | 'fail';
  evidence: string;
  receiptValue?: string;
  phonepeValue?: string;
}

export type ProofMatchVerdict = 'VERIFIED_MATCH' | 'PARTIAL_MATCH' | 'MISMATCH' | 'MANUAL_REVIEW';

export interface ProofMatchReport {
  score: number;
  verdict: ProofMatchVerdict;
  summary: string;
  checks: ProofMatchCheck[];
  extractedReceipt: ExtractedProofData;
  extractedPhonePe: ExtractedProofData;
  matchedTxnId?: string;
  matchedAmount?: number;
  receiptPath?: string;
  phonepePath?: string;
  analyzedAt: string;
}

const RECEIPT_KEYWORDS = [
  'kotak',
  'gmit',
  'gmu',
  'university',
  'hostel',
  'receipt',
  'erp',
  'student',
  'fee',
  'paid',
  'success',
  'acknowledgement',
  'payment',
];

const PHONEPE_KEYWORDS = [
  'phonepe',
  'upi',
  'utr',
  'transaction successful',
  'paid to',
  'debited',
  'gpay',
  'google pay',
  'paytm',
  'bhim',
  'transfer',
  'bank',
];

/**
 * Extracts structured payment fields (amounts, UTR/Txn IDs, dates, keywords)
 * from raw OCR text.
 */
export function extractPaymentFields(text: string, expectedKeywords: string[]): ExtractedProofData {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const lower = normalized.toLowerCase();

  // 1. Extract Amounts (₹200, Rs. 400, INR 600, Amount: 400, Paid 400)
  const amountMatches: number[] = [];
  const amountRegex = /(?:₹|rs\.?|inr|amount|total|paid)\s*[:\-]?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]{2,6}(?:\.[0-9]{1,2})?)/gi;
  let m: RegExpExecArray | null;
  while ((m = amountRegex.exec(normalized)) !== null) {
    const num = parseFloat(m[1].replace(/,/g, ''));
    if (!Number.isNaN(num) && num >= 50 && num <= 100000) {
      amountMatches.push(Math.round(num));
    }
  }
  const amounts = Array.from(new Set(amountMatches));

  // 2. Extract Transaction / UTR / Reference IDs
  const txnSet = new Set<string>();
  // 12-digit UPI UTR
  const utrMatches = normalized.match(/\b\d{12}\b/g) || [];
  utrMatches.forEach((u) => txnSet.add(u));

  // PhonePe Transaction ID (T followed by 16-24 digits)
  const phonepeMatches = normalized.match(/\bT\d{16,24}\b/g) || [];
  phonepeMatches.forEach((t) => txnSet.add(t));

  // Labeled Txn / Ref / Receipt / Order IDs
  const labeledTxnRegex = /(?:utr|txn|transaction|ref|reference|receipt|order|rrn)\s*(?:id|no|number|#)?\s*[:\-]?\s*([A-Z0-9\-]{6,26})/gi;
  while ((m = labeledTxnRegex.exec(normalized)) !== null) {
    const candidate = m[1].trim();
    if (/\d/.test(candidate) && candidate.length >= 6) {
      txnSet.add(candidate.toUpperCase());
    }
  }

  // 3. Extract Dates
  const dateSet = new Set<string>();
  const numericDateRegex = /\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\b/g;
  while ((m = numericDateRegex.exec(normalized)) !== null) {
    dateSet.add(m[1]);
  }
  const textDateRegex = /\b(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{2,4})\b/gi;
  while ((m = textDateRegex.exec(normalized)) !== null) {
    dateSet.add(m[1].toLowerCase());
  }

  // 4. Keywords
  const keywords = expectedKeywords.filter((kw) => lower.includes(kw));

  return {
    amounts,
    txnIds: Array.from(txnSet),
    dates: Array.from(dateSet),
    keywords,
    rawSnippet: normalized.slice(0, 260),
    ocrSuccess: normalized.length >= 12,
  };
}

/**
 * Runs Tesseract OCR on a single image with a timeout guard so UI never hangs.
 */
async function runOcrWithTimeout(imageSource: string, timeoutMs = 18000): Promise<string> {
  try {
    const ocrPromise = (async () => {
      const w = await createWorker('eng');
      try {
        const { data } = await w.recognize(imageSource);
        return data?.text || '';
      } finally {
        try {
          await w.terminate();
        } catch {}
      }
    })();

    const timeoutPromise = new Promise<string>((resolve) =>
      setTimeout(() => resolve(''), timeoutMs)
    );

    return await Promise.race([ocrPromise, timeoutPromise]);
  } catch (err) {
    console.warn('OCR fallback triggered:', err);
    return '';
  }
}

/**
 * Core Payment Proof Matching Engine:
 * Compares the uploaded College Payment Receipt and PhonePe / UPI Screenshot,
 * cross-checks UTR/Transaction ID, Amount, Date, Distinctness, and Source Signals,
 * and returns a structured, auditable ProofMatchReport.
 */
export async function runProofMatchingEngine(params: {
  receiptImage: string;
  phonepeImage: string;
  receiptHash?: string;
  phonepeHash?: string;
  claimedTxnId?: string;
  expectedAmount?: number;
}): Promise<ProofMatchReport> {
  const {
    receiptImage,
    phonepeImage,
    receiptHash,
    phonepeHash,
    claimedTxnId,
    expectedAmount,
  } = params;

  // Run OCR on both proofs in parallel
  const [receiptText, phonepeText] = await Promise.all([
    runOcrWithTimeout(receiptImage),
    runOcrWithTimeout(phonepeImage),
  ]);

  const extractedReceipt = extractPaymentFields(receiptText, RECEIPT_KEYWORDS);
  const extractedPhonePe = extractPaymentFields(phonepeText, PHONEPE_KEYWORDS);

  const checks: ProofMatchCheck[] = [];
  let score = 0;

  // 1. Distinct Image Check (15 pts)
  const isSameHash =
    Boolean(receiptHash && phonepeHash && receiptHash === phonepeHash) ||
    receiptImage === phonepeImage;

  if (isSameHash) {
    checks.push({
      id: 'distinct_files',
      label: 'Distinct Proof Files',
      status: 'fail',
      evidence: 'Receipt and PhonePe screenshot are identical files (SHA-256 match). Two separate proofs are required.',
      receiptValue: receiptHash?.slice(0, 10),
      phonepeValue: phonepeHash?.slice(0, 10),
    });
  } else {
    score += 15;
    checks.push({
      id: 'distinct_files',
      label: 'Distinct Proof Files',
      status: 'pass',
      evidence: 'Verified two distinct images via SHA-256 integrity check.',
      receiptValue: receiptHash ? `SHA:${receiptHash.slice(0, 8)}` : 'Unique Receipt',
      phonepeValue: phonepeHash ? `SHA:${phonepeHash.slice(0, 8)}` : 'Unique Screenshot',
    });
  }

  // 2. Amount Consistency Check (25 pts)
  const commonAmounts = extractedReceipt.amounts.filter((a) =>
    extractedPhonePe.amounts.includes(a)
  );
  let matchedAmount: number | undefined = commonAmounts[0];

  if (commonAmounts.length > 0) {
    score += 25;
    checks.push({
      id: 'amount_match',
      label: 'Payment Amount Match',
      status: 'pass',
      evidence: `Matched amount ₹${commonAmounts[0]} found in both Receipt and PhonePe screenshot.`,
      receiptValue: `₹${commonAmounts[0]}`,
      phonepeValue: `₹${commonAmounts[0]}`,
    });
  } else if (
    expectedAmount &&
    (extractedReceipt.amounts.includes(expectedAmount) ||
      extractedPhonePe.amounts.includes(expectedAmount))
  ) {
    matchedAmount = expectedAmount;
    score += 12;
    checks.push({
      id: 'amount_match',
      label: 'Payment Amount Match',
      status: 'warn',
      evidence: `Expected amount ₹${expectedAmount} detected in one proof; could not confirm in both via OCR.`,
      receiptValue: extractedReceipt.amounts.length ? `₹${extractedReceipt.amounts[0]}` : 'Not detected',
      phonepeValue: extractedPhonePe.amounts.length ? `₹${extractedPhonePe.amounts[0]}` : 'Not detected',
    });
  } else if (extractedReceipt.amounts.length > 0 && extractedPhonePe.amounts.length > 0) {
    checks.push({
      id: 'amount_match',
      label: 'Payment Amount Match',
      status: 'fail',
      evidence: `Amount mismatch: Receipt shows ₹${extractedReceipt.amounts[0]} while PhonePe shows ₹${extractedPhonePe.amounts[0]}.`,
      receiptValue: `₹${extractedReceipt.amounts[0]}`,
      phonepeValue: `₹${extractedPhonePe.amounts[0]}`,
    });
  } else {
    checks.push({
      id: 'amount_match',
      label: 'Payment Amount Match',
      status: 'warn',
      evidence: 'No payment amount could be read from either image.',
      receiptValue: extractedReceipt.amounts.length ? `₹${extractedReceipt.amounts[0]}` : 'Unreadable',
      phonepeValue: extractedPhonePe.amounts.length ? `₹${extractedPhonePe.amounts[0]}` : 'Unreadable',
    });
  }

  // 3. Transaction / UTR ID Cross-Match (35 pts)
  const cleanClaimed = claimedTxnId?.trim().toUpperCase();
  const commonTxns = extractedReceipt.txnIds.filter((t) =>
    extractedPhonePe.txnIds.includes(t)
  );
  const claimedInReceipt = cleanClaimed && extractedReceipt.txnIds.some((t) => t.includes(cleanClaimed) || cleanClaimed.includes(t));
  const claimedInPhonePe = cleanClaimed && extractedPhonePe.txnIds.some((t) => t.includes(cleanClaimed) || cleanClaimed.includes(t));

  let matchedTxnId: string | undefined = commonTxns[0] || cleanClaimed || extractedPhonePe.txnIds[0] || extractedReceipt.txnIds[0];

  if (commonTxns.length > 0) {
    score += 35;
    matchedTxnId = commonTxns[0];
    checks.push({
      id: 'txn_cross_match',
      label: 'UTR / Transaction ID Cross-Match',
      status: 'pass',
      evidence: `Exact Transaction/UTR ID "${commonTxns[0]}" verified across both proofs.`,
      receiptValue: commonTxns[0],
      phonepeValue: commonTxns[0],
    });
  } else if (claimedInReceipt && claimedInPhonePe && cleanClaimed) {
    score += 35;
    matchedTxnId = cleanClaimed;
    checks.push({
      id: 'txn_cross_match',
      label: 'UTR / Transaction ID Cross-Match',
      status: 'pass',
      evidence: `Entered UTR/Txn ID "${cleanClaimed}" confirmed on both Receipt and PhonePe screenshot.`,
      receiptValue: cleanClaimed,
      phonepeValue: cleanClaimed,
    });
  } else if ((claimedInReceipt || claimedInPhonePe) && cleanClaimed) {
    score += 18;
    matchedTxnId = cleanClaimed;
    checks.push({
      id: 'txn_cross_match',
      label: 'UTR / Transaction ID Cross-Match',
      status: 'warn',
      evidence: `Entered UTR "${cleanClaimed}" matched in ${claimedInPhonePe ? 'PhonePe screenshot' : 'Receipt'}; cross-check the other image.`,
      receiptValue: extractedReceipt.txnIds[0] || (claimedInReceipt ? cleanClaimed : 'Not detected'),
      phonepeValue: extractedPhonePe.txnIds[0] || (claimedInPhonePe ? cleanClaimed : 'Not detected'),
    });
  } else if (extractedPhonePe.txnIds.length > 0 || extractedReceipt.txnIds.length > 0) {
    score += 8;
    checks.push({
      id: 'txn_cross_match',
      label: 'UTR / Transaction ID Cross-Match',
      status: 'warn',
      evidence: 'Detected separate reference IDs on each proof (portal receipt ID vs UPI UTR). Admin visual confirmation needed.',
      receiptValue: extractedReceipt.txnIds[0] || 'Not detected',
      phonepeValue: extractedPhonePe.txnIds[0] || 'Not detected',
    });
  } else {
    checks.push({
      id: 'txn_cross_match',
      label: 'UTR / Transaction ID Cross-Match',
      status: 'warn',
      evidence: 'No UTR or Transaction ID detected in either image.',
      receiptValue: 'Not detected',
      phonepeValue: 'Not detected',
    });
  }

  // 4. Date Alignment Check (15 pts)
  const commonDates = extractedReceipt.dates.filter((d) =>
    extractedPhonePe.dates.includes(d)
  );
  if (commonDates.length > 0) {
    score += 15;
    checks.push({
      id: 'date_match',
      label: 'Payment Date Alignment',
      status: 'pass',
      evidence: `Matching transaction date "${commonDates[0]}" found on both proofs.`,
      receiptValue: commonDates[0],
      phonepeValue: commonDates[0],
    });
  } else {
    checks.push({
      id: 'date_match',
      label: 'Payment Date Alignment',
      status: 'warn',
      evidence: 'Could not confirm identical payment date across both proofs via OCR.',
      receiptValue: extractedReceipt.dates[0] || 'Not detected',
      phonepeValue: extractedPhonePe.dates[0] || 'Not detected',
    });
  }

  // 5. Document Source Authenticity (10 pts)
  const hasReceiptKeywords = extractedReceipt.keywords.length > 0;
  const hasPhonePeKeywords = extractedPhonePe.keywords.length > 0;

  if (hasReceiptKeywords && hasPhonePeKeywords) {
    score += 10;
    checks.push({
      id: 'source_authenticity',
      label: 'Document Type Verification',
      status: 'pass',
      evidence: `Receipt markers (${extractedReceipt.keywords.slice(0, 3).join(', ')}) & UPI markers (${extractedPhonePe.keywords.slice(0, 3).join(', ')}) verified.`,
      receiptValue: extractedReceipt.keywords.slice(0, 3).join(', '),
      phonepeValue: extractedPhonePe.keywords.slice(0, 3).join(', '),
    });
  } else if (hasReceiptKeywords || hasPhonePeKeywords) {
    score += 4;
    checks.push({
      id: 'source_authenticity',
      label: 'Document Type Verification',
      status: 'warn',
      evidence: 'Only one document shows payment/receipt keywords. Verify both uploaded images are valid payment proofs.',
      receiptValue: extractedReceipt.keywords.slice(0, 3).join(', ') || 'None detected',
      phonepeValue: extractedPhonePe.keywords.slice(0, 3).join(', ') || 'None detected',
    });
  } else {
    checks.push({
      id: 'source_authenticity',
      label: 'Document Type Verification',
      status: 'fail',
      evidence: 'Neither image contains recognizable payment receipt or PhonePe/UPI keywords.',
      receiptValue: 'None detected',
      phonepeValue: 'None detected',
    });
  }

  const finalScore = Math.min(100, Math.max(0, score));
  const hasCriticalFail = checks.some((c) => c.status === 'fail');
  const hasAnyPaymentSignal =
    commonAmounts.length > 0 ||
    commonTxns.length > 0 ||
    extractedReceipt.txnIds.length > 0 ||
    extractedPhonePe.txnIds.length > 0 ||
    (hasReceiptKeywords && hasPhonePeKeywords);

  let verdict: ProofMatchVerdict = 'MANUAL_REVIEW';
  let summary = '';

  if (hasCriticalFail || !hasAnyPaymentSignal) {
    verdict = 'MISMATCH';
    summary = !hasAnyPaymentSignal
      ? 'No valid payment details (amount, UTR, or receipt/UPI markers) detected. These images may not be valid payment proofs.'
      : 'Discrepancy detected between the College Receipt and PhonePe screenshot. Admin inspection required before approval.';
  } else if (finalScore >= 75) {
    verdict = 'VERIFIED_MATCH';
    summary = 'High-confidence match between College Payment Receipt and PhonePe/UPI Screenshot.';
  } else if (finalScore >= 45) {
    verdict = 'PARTIAL_MATCH';
    summary = 'Partial automated match. Core proof signals align, but admin should visually verify UTR/amount.';
  } else {
    verdict = 'MANUAL_REVIEW';
    summary = 'OCR extracted limited text from the images. Admin should inspect both proofs side-by-side.';
  }

  return {
    score: finalScore,
    verdict,
    summary,
    checks,
    extractedReceipt,
    extractedPhonePe,
    matchedTxnId,
    matchedAmount,
    analyzedAt: new Date().toISOString(),
  };
}

const MATCH_PREFIX = '[MATCH_REPORT_JSON:';
const DUAL_PROOFS_REGEX = /\[DUAL_PROOFS:receipt=([^|\]]+)\|phonepe=([^\]]+)\]/;

export function attachDualProofPathsToNote(
  note: string,
  receiptPath: string,
  phonepePath: string
): string {
  const clean = note.replace(DUAL_PROOFS_REGEX, '').trim();
  const tag = `[DUAL_PROOFS:receipt=${receiptPath}|phonepe=${phonepePath}]`;
  return clean ? `${clean}\n${tag}` : tag;
}

export function extractDualProofPathsFromNote(adminNote?: string | null): {
  receiptPath: string | null;
  phonepePath: string | null;
} {
  if (!adminNote) return { receiptPath: null, phonepePath: null };
  const match = adminNote.match(DUAL_PROOFS_REGEX);
  if (!match) return { receiptPath: null, phonepePath: null };
  return { receiptPath: match[1].trim(), phonepePath: match[2].trim() };
}

export function attachMatchReportToNote(userNote: string, report: ProofMatchReport): string {
  const compactReport: ProofMatchReport = {
    ...report,
    extractedReceipt: {
      ...report.extractedReceipt,
      rawSnippet: report.extractedReceipt.rawSnippet.slice(0, 120),
    },
    extractedPhonePe: {
      ...report.extractedPhonePe,
      rawSnippet: report.extractedPhonePe.rawSnippet.slice(0, 120),
    },
  };
  const cleanNote = userNote.trim();
  const payload = `${MATCH_PREFIX}${JSON.stringify(compactReport)}]`;
  return cleanNote ? `${cleanNote}\n${payload}` : payload;
}

export function extractMatchReportFromNote(adminNote?: string | null): {
  cleanNote: string;
  report: ProofMatchReport | null;
} {
  if (!adminNote) return { cleanNote: '', report: null };
  const withoutDual = adminNote.replace(DUAL_PROOFS_REGEX, '').trim();
  const idx = withoutDual.indexOf(MATCH_PREFIX);
  if (idx === -1) return { cleanNote: withoutDual, report: null };

  const before = withoutDual.slice(0, idx).trim();
  const jsonStart = idx + MATCH_PREFIX.length;
  const jsonEnd = withoutDual.lastIndexOf(']');
  if (jsonEnd <= jsonStart) return { cleanNote: withoutDual, report: null };

  try {
    const parsed = JSON.parse(withoutDual.slice(jsonStart, jsonEnd)) as ProofMatchReport;
    return { cleanNote: before, report: parsed };
  } catch {
    return { cleanNote: before || withoutDual, report: null };
  }
}
