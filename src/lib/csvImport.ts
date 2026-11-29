import type { PaymentStatus } from '../types';

export interface ParsedCsvRegistrationRow {
  rowNumber: number;
  fullName: string;
  phone: string;
  email: string;
  gender: 'Male' | 'Female';
  collegeOrOrganisation: string;
  emergencyContact: string;
  roomNumber?: string;
  checkInDate: string;
  checkOutDate: string;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  transactionId?: string;
  customAmount?: number;
  adminNote?: string;
}

export interface CsvParseResult {
  validRows: ParsedCsvRegistrationRow[];
  errors: Array<{ rowNumber: number; message: string }>;
  totalRows: number;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, escaped quotes (""),
 * CRLF/LF line endings, and UTF-8 BOM.
 */
function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((c) => c !== '')) rows.push(currentRow);
  return rows;
}

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeDateInput(raw: string, fallback: string): string | null {
  const val = raw.trim();
  if (!val) return fallback;

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    const d = new Date(val + 'T00:00:00Z');
    return isNaN(d.getTime()) ? null : val;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = val.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3];
    const iso = `${year}-${month}-${day}`;
    const d = new Date(iso + 'T00:00:00Z');
    return isNaN(d.getTime()) ? null : iso;
  }

  return null;
}

function normalizeStatus(raw: string): PaymentStatus {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '_');
  if (s === 'paid') return 'paid';
  if (s === 'paid_at_desk' || s === 'desk') return 'paid_at_desk';
  if (s === 'pending') return 'pending';
  if (s === 'under_review' || s === 'review') return 'under_review';
  return 'paid_at_desk';
}

export function parseRegistrationsCsv(
  csvText: string,
  defaultCheckIn: string,
  defaultCheckOut: string
): CsvParseResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, message: 'CSV must include a header row and at least one data row.' }],
      totalRows: 0,
    };
  }

  const headers = matrix[0].map(normalizeHeader);
  const colIndex = (aliases: string[]): number => {
    for (const alias of aliases) {
      const idx = headers.indexOf(alias);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxName = colIndex(['full_name', 'name', 'participant_name', 'student_name']);
  const idxPhone = colIndex(['phone', 'mobile', 'mobile_number', 'phone_number', 'contact']);
  const idxEmail = colIndex(['email', 'email_address', 'mail']);
  const idxGender = colIndex(['gender', 'block', 'hostel_block']);
  const idxCollege = colIndex(['college_or_organisation', 'college_organisation', 'college', 'organisation', 'organization', 'institution']);
  const idxEmergency = colIndex(['emergency_contact', 'emergency', 'guardian_phone']);
  const idxRoom = colIndex(['room_number', 'room', 'room_no']);
  const idxCheckIn = colIndex(['check_in_date', 'check_in', 'checkin_date', 'checkin']);
  const idxCheckOut = colIndex(['check_out_date', 'check_out', 'checkout_date', 'checkout']);
  const idxStatus = colIndex(['payment_status', 'status']);
  const idxMethod = colIndex(['payment_method', 'method']);
  const idxTxn = colIndex(['transaction_id', 'txn_id', 'utr', 'receipt_no']);
  const idxAmount = colIndex(['amount_inr', 'amount', 'fee', 'total']);
  const idxNote = colIndex(['admin_note', 'note', 'remarks']);

  if (idxName === -1 || idxPhone === -1 || idxEmail === -1) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 1,
          message: 'Missing required columns. CSV header must include Full Name, Phone, and Email.',
        },
      ],
      totalRows: matrix.length - 1,
    };
  }

  const validRows: ParsedCsvRegistrationRow[] = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const rowNumber = r + 1;
    const get = (idx: number) => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

    const fullName = get(idxName);
    const phone = get(idxPhone).replace(/[\s-]/g, '');
    const email = get(idxEmail).toLowerCase();

    if (!fullName) {
      errors.push({ rowNumber, message: 'Full Name is required.' });
      continue;
    }
    if (!phone || phone.length < 10) {
      errors.push({ rowNumber, message: `Invalid phone number "${get(idxPhone)}" for ${fullName}.` });
      continue;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ rowNumber, message: `Invalid email "${get(idxEmail)}" for ${fullName}.` });
      continue;
    }

    const checkInDate = normalizeDateInput(get(idxCheckIn), defaultCheckIn);
    const checkOutDate = normalizeDateInput(get(idxCheckOut), defaultCheckOut);
    if (!checkInDate || !checkOutDate) {
      errors.push({ rowNumber, message: `Invalid check-in/check-out date format for ${fullName} (use YYYY-MM-DD or DD/MM/YYYY).` });
      continue;
    }
    if (new Date(checkOutDate).getTime() <= new Date(checkInDate).getTime()) {
      errors.push({ rowNumber, message: `Check-out date must be after check-in date for ${fullName}.` });
      continue;
    }

    const rawGender = get(idxGender).toLowerCase();
    const gender: 'Male' | 'Female' =
      rawGender.startsWith('f') || rawGender.includes('girl') ? 'Female' : 'Male';

    const rawAmount = get(idxAmount);
    let customAmount: number | undefined;
    if (rawAmount !== '') {
      const parsedNum = Number(rawAmount.replace(/[^0-9.]/g, ''));
      if (isNaN(parsedNum) || parsedNum < 0) {
        errors.push({ rowNumber, message: `Invalid amount "${rawAmount}" for ${fullName}.` });
        continue;
      }
      customAmount = parsedNum;
    }

    validRows.push({
      rowNumber,
      fullName,
      phone,
      email,
      gender,
      collegeOrOrganisation: get(idxCollege) || 'Not specified',
      emergencyContact: get(idxEmergency) || 'Not specified',
      roomNumber: get(idxRoom) || undefined,
      checkInDate,
      checkOutDate,
      paymentStatus: normalizeStatus(get(idxStatus)),
      paymentMethod: get(idxMethod) || undefined,
      transactionId: get(idxTxn) || undefined,
      customAmount,
      adminNote: get(idxNote) || undefined,
    });
  }

  return {
    validRows,
    errors,
    totalRows: matrix.length - 1,
  };
}

export function downloadSampleRegistrationsCsv(defaultCheckIn: string, defaultCheckOut: string): void {
  const headers = [
    'Full Name',
    'Phone',
    'Email',
    'Gender',
    'College / Organisation',
    'Emergency Contact',
    'Room Number',
    'Check-in Date',
    'Check-out Date',
    'Payment Status',
    'Payment Method',
    'Transaction ID',
    'Amount (INR)',
    'Admin Note',
  ];

  const sampleRow = [
    '"Aravind Swaminathan"',
    '9840123456',
    'aravind@college.ac.in',
    'Male',
    '"IIT Madras"',
    '9840100000',
    'B-204',
    defaultCheckIn,
    defaultCheckOut,
    'paid_at_desk',
    'cash_desk',
    'DESK-001',
    '200',
    '"Imported via CSV"',
  ];

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), sampleRow.join(',')].join('\n');
  const link = document.createElement('a');
  link.setAttribute('href', encodeURI(csvContent));
  link.setAttribute('download', 'ignitron_registrations_import_template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
