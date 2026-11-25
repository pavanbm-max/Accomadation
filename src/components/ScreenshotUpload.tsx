import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  X,
  AlertCircle,
  FileCheck,
  Image as ImageIcon,
  Sparkles,
  RefreshCw,
  Trash2,
  Camera,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileText,
  Smartphone,
} from 'lucide-react';
import { compressImage, CompressedImageResult, formatBytes } from '../lib/imageCompression';
import {
  runProofMatchingEngine,
  ProofMatchReport,
  ProofMatchCheck,
} from '../lib/proofMatcher';

export interface DualProofSubmitPayload {
  receiptBase64: string;
  phonepeBase64: string;
  receiptMetadata: CompressedImageResult['metadata'];
  phonepeMetadata: CompressedImageResult['metadata'];
  claimedTxnId: string;
  userNote: string;
  matchReport: ProofMatchReport | null;
}

interface ScreenshotUploadProps {
  scanToken: string;
  referenceId: string;
  expectedAmount?: number;
  onUploadSuccess: () => void;
  onClose: () => void;
  onSubmit?: (base64Image: string, note: string, metadata?: CompressedImageResult['metadata']) => Promise<void>;
  onSubmitDual?: (payload: DualProofSubmitPayload) => Promise<void>;
}

interface ProofSlotState {
  file: File | null;
  compressed: CompressedImageResult | null;
  isCompressing: boolean;
}

export const ScreenshotUpload: React.FC<ScreenshotUploadProps> = ({
  referenceId,
  expectedAmount,
  onClose,
  onSubmit,
  onSubmitDual,
}) => {
  const [receipt, setReceipt] = useState<ProofSlotState>({
    file: null,
    compressed: null,
    isCompressing: false,
  });
  const [phonepe, setPhonepe] = useState<ProofSlotState>({
    file: null,
    compressed: null,
    isCompressing: false,
  });

  const [claimedTxnId, setClaimedTxnId] = useState('');
  const [userNote, setUserNote] = useState('');
  const [isMatching, setIsMatching] = useState(false);
  const [matchReport, setMatchReport] = useState<ProofMatchReport | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const receiptInputRef = useRef<HTMLInputElement>(null);
  const receiptCameraRef = useRef<HTMLInputElement>(null);
  const phonepeInputRef = useRef<HTMLInputElement>(null);
  const phonepeCameraRef = useRef<HTMLInputElement>(null);

  const processSlotFile = async (slot: 'receipt' | 'phonepe', file: File) => {
    setErrorMsg(null);
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/jpg'].includes(file.type)) {
      setErrorMsg('Only JPG, PNG, or WebP images are allowed.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('Raw image file size must be less than 15 MB.');
      return;
    }

    const setter = slot === 'receipt' ? setReceipt : setPhonepe;
    setter({ file, compressed: null, isCompressing: true });

    try {
      const result = await compressImage(file, {
        category: 'payment_proof',
        quality: 0.88,
        maxDimension: 1920,
      });
      setter({ file, compressed: result, isCompressing: false });
    } catch (err) {
      console.error('Compression error:', err);
      setter({ file: null, compressed: null, isCompressing: false });
      setErrorMsg('Failed to process and compress image. Please choose another file.');
    }
  };

  const removeSlot = (slot: 'receipt' | 'phonepe', e: React.MouseEvent) => {
    e.stopPropagation();
    setMatchReport(null);
    setErrorMsg(null);
    if (slot === 'receipt') {
      setReceipt({ file: null, compressed: null, isCompressing: false });
      if (receiptInputRef.current) receiptInputRef.current.value = '';
      if (receiptCameraRef.current) receiptCameraRef.current.value = '';
    } else {
      setPhonepe({ file: null, compressed: null, isCompressing: false });
      if (phonepeInputRef.current) phonepeInputRef.current.value = '';
      if (phonepeCameraRef.current) phonepeCameraRef.current.value = '';
    }
  };

  const executeMatching = async (
    receiptRes: CompressedImageResult,
    phonepeRes: CompressedImageResult,
    txnOverride?: string
  ) => {
    setIsMatching(true);
    try {
      const report = await runProofMatchingEngine({
        receiptImage: receiptRes.base64,
        phonepeImage: phonepeRes.base64,
        receiptHash: receiptRes.metadata.sha256Hash,
        phonepeHash: phonepeRes.metadata.sha256Hash,
        claimedTxnId: txnOverride !== undefined ? txnOverride : claimedTxnId,
        expectedAmount,
      });
      setMatchReport(report);
      if (!claimedTxnId && report.matchedTxnId) {
        setClaimedTxnId(report.matchedTxnId);
      }
    } catch (err) {
      console.warn('Matching engine error:', err);
    } finally {
      setIsMatching(false);
    }
  };

  // Automatically trigger Proof Matching Engine when both proofs are ready
  useEffect(() => {
    if (receipt.compressed && phonepe.compressed) {
      executeMatching(receipt.compressed, phonepe.compressed);
    } else {
      setMatchReport(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.compressed, phonepe.compressed]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receipt.compressed || !phonepe.compressed) {
      setErrorMsg('Please upload both your College Payment Receipt and PhonePe / UPI Screenshot.');
      return;
    }

    if (
      receipt.compressed.metadata.sha256Hash &&
      phonepe.compressed.metadata.sha256Hash &&
      receipt.compressed.metadata.sha256Hash === phonepe.compressed.metadata.sha256Hash
    ) {
      setErrorMsg('You uploaded the exact same image for both proofs. Please upload the College Receipt and the PhonePe screenshot separately.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      if (onSubmitDual) {
        await onSubmitDual({
          receiptBase64: receipt.compressed.base64,
          phonepeBase64: phonepe.compressed.base64,
          receiptMetadata: receipt.compressed.metadata,
          phonepeMetadata: phonepe.compressed.metadata,
          claimedTxnId,
          userNote,
          matchReport,
        });
      } else if (onSubmit) {
        await onSubmit(phonepe.compressed.base64, userNote, phonepe.compressed.metadata);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to upload payment proofs. Please try again.');
      setIsSubmitting(false);
    }
  };

  const renderCheckIcon = (status: ProofMatchCheck['status']) => {
    if (status === 'pass') return <CheckCircle2 className="w-3.5 h-3.5 text-[#00F5B8] flex-shrink-0 mt-0.5" />;
    if (status === 'fail') return <XCircle className="w-3.5 h-3.5 text-[#F87171] flex-shrink-0 mt-0.5" />;
    return <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] flex-shrink-0 mt-0.5" />;
  };

  const renderSlot = (
    slot: 'receipt' | 'phonepe',
    title: string,
    subtitle: string,
    icon: React.ReactNode,
    state: ProofSlotState,
    fileRef: React.RefObject<HTMLInputElement>,
    cameraRef: React.RefObject<HTMLInputElement>
  ) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-[#F0FDF9] flex items-center gap-1.5">
          {icon}
          <span>{title} *</span>
        </span>
        {state.compressed && (
          <span className="text-[10px] font-mono text-[#00F5B8] bg-[#00F5B8]/10 px-1.5 py-0.5 rounded border border-[#00F5B8]/25">
            {state.compressed.metadata.compressionPercentage}% saved
          </span>
        )}
      </div>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.[0]) processSlotFile(slot, e.dataTransfer.files[0]);
        }}
        onClick={() => !state.compressed && !state.isCompressing && fileRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-3.5 text-center transition-all min-h-[168px] flex flex-col justify-center ${
          state.compressed
            ? 'border-[#00F5B8]/60 bg-[#00F5B8]/5'
            : 'border-[#00F5B8]/20 hover:border-[#00F5B8]/50 bg-[#061419]/70 hover:bg-[#061419] cursor-pointer'
        }`}
      >
        <input
          type="file"
          ref={fileRef}
          accept="image/png, image/jpeg, image/webp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) processSlotFile(slot, e.target.files[0]);
          }}
        />
        <input
          type="file"
          ref={cameraRef}
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) processSlotFile(slot, e.target.files[0]);
          }}
        />

        {state.isCompressing ? (
          <div className="py-6 flex flex-col items-center justify-center space-y-2">
            <RefreshCw className="w-6 h-6 text-[#00F5B8] animate-spin" />
            <span className="text-[11px] text-[#00F5B8] font-medium">Compressing...</span>
          </div>
        ) : state.compressed ? (
          <div className="space-y-2">
            <div className="relative inline-block max-w-full">
              <img
                src={state.compressed.previewUrl}
                alt={`${title} preview`}
                className="max-h-32 mx-auto rounded-lg object-contain border border-[#00F5B8]/30"
              />
              <div className="absolute top-1.5 right-1.5 flex gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    fileRef.current?.click();
                  }}
                  className="p-1 rounded bg-black/80 hover:bg-black text-[#F0FDF9] hover:text-[#00F5B8] border border-white/20"
                  title="Replace"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => removeSlot(slot, e)}
                  className="p-1 rounded bg-[#AB252C]/85 hover:bg-[#AB252C] text-white"
                  title="Remove"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="text-[10px] font-mono text-[#94A3B8] flex items-center justify-center gap-1.5">
              <span>{formatBytes(state.compressed.metadata.originalFileSize)}</span>
              <span className="text-[#00F5B8]">→ {formatBytes(state.compressed.metadata.compressedFileSize)}</span>
            </div>
            <div className="text-[10px] text-[#5EE5BC] font-medium flex items-center justify-center gap-1 truncate">
              <FileCheck className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{state.file?.name}</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center py-2 space-y-2">
            <div className="w-9 h-9 rounded-full bg-[#00F5B8]/15 text-[#00F5B8] flex items-center justify-center border border-[#00F5B8]/30">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[#F0FDF9]">
                Upload {title}
              </div>
              <div className="text-[10px] text-[#94A3B8] mt-0.5 leading-snug">
                {subtitle}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cameraRef.current?.click();
              }}
              className="inline-flex items-center gap-1 text-[10px] text-[#94A3B8] hover:text-[#00F5B8] py-1 px-2 rounded bg-[#132A2F] border border-[#00F5B8]/20 transition-colors"
            >
              <Camera className="w-3 h-3" />
              <span>Camera</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-2xl my-auto rounded-xl bg-[#0B1518]/95 border border-[#00F5B8]/30 shadow-[0_12px_48px_rgba(0,0,0,0.8)] p-5 sm:p-7 text-[#F0FDF9] overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#00F5B8]/60 to-transparent" />

        <button
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute top-5 right-5 p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F0FDF9] hover:bg-[#132A2F] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-left pr-8">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[#00F5B8] bg-[#00F5B8]/10 px-2 py-0.5 rounded border border-[#00F5B8]/25">
            Reference: {referenceId}
          </div>
          <h3 className="text-xl font-bold font-heading tracking-tight mt-1.5 text-[#F0FDF9]">
            Submit Payment Receipt &amp; PhonePe Proof
          </h3>
          <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">
            Upload both your <strong>College Payment Receipt</strong> and your <strong>PhonePe / UPI Screenshot</strong>. Our automated Proof Matching Engine will cross-verify both documents before admin approval.
          </p>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3 rounded-lg bg-[#AB252C]/15 border border-[#AB252C]/30 text-xs text-[#F87171] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-[#F87171]" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-left">
          {/* Dual Upload Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {renderSlot(
              'receipt',
              'College Payment Receipt',
              'Kotak / GMIT portal receipt (JPG, PNG, WebP)',
              <FileText className="w-3.5 h-3.5 text-[#00F5B8]" />,
              receipt,
              receiptInputRef,
              receiptCameraRef
            )}
            {renderSlot(
              'phonepe',
              'PhonePe / UPI Screenshot',
              'PhonePe/GPay screen showing UTR & amount',
              <Smartphone className="w-3.5 h-3.5 text-[#00F5B8]" />,
              phonepe,
              phonepeInputRef,
              phonepeCameraRef
            )}
          </div>

          {/* Proof Matching Engine Live Panel */}
          {(isMatching || matchReport) && (
            <div className="rounded-xl bg-[#061419] border border-[#00F5B8]/25 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#00F5B8]" />
                  <span className="text-xs font-bold text-[#F0FDF9]">
                    Proof Matching Engine
                  </span>
                </div>

                {isMatching ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#00F5B8]">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Analyzing both proofs...
                  </span>
                ) : matchReport ? (
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                        matchReport.verdict === 'VERIFIED_MATCH'
                          ? 'bg-[#00F5B8]/15 text-[#00F5B8] border-[#00F5B8]/40'
                          : matchReport.verdict === 'MISMATCH'
                          ? 'bg-[#AB252C]/20 text-[#F87171] border-[#AB252C]/40'
                          : 'bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/40'
                      }`}
                    >
                      {matchReport.score}% MATCH · {matchReport.verdict.replace('_', ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        receipt.compressed &&
                        phonepe.compressed &&
                        executeMatching(receipt.compressed, phonepe.compressed)
                      }
                      className="text-[10px] text-[#94A3B8] hover:text-[#00F5B8] underline"
                    >
                      Re-check
                    </button>
                  </div>
                ) : null}
              </div>

              {matchReport && !isMatching && (
                <>
                  <p className="text-[11px] text-[#9FB9C1] leading-relaxed">
                    {matchReport.summary}
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 pt-1">
                    {matchReport.checks.map((chk) => (
                      <div
                        key={chk.id}
                        className="flex items-start justify-between gap-2 p-2 rounded-lg bg-[#0B1518]/90 border border-white/5 text-[11px]"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          {renderCheckIcon(chk.status)}
                          <div className="min-w-0">
                            <div className="font-semibold text-[#F0FDF9]">{chk.label}</div>
                            <div className="text-[10px] text-[#94A3B8] leading-snug">{chk.evidence}</div>
                          </div>
                        </div>
                        {(chk.receiptValue || chk.phonepeValue) && (
                          <div className="text-right font-mono text-[10px] text-[#00F5B8] flex-shrink-0">
                            {chk.receiptValue && <div>R: {chk.receiptValue}</div>}
                            {chk.phonepeValue && <div>P: {chk.phonepeValue}</div>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* UTR / Note Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#F0FDF9] block mb-1">
                UPI UTR / Transaction ID (recommended)
              </label>
              <input
                type="text"
                value={claimedTxnId}
                onChange={(e) => setClaimedTxnId(e.target.value)}
                placeholder="e.g. 432918472910 or T261125..."
                className="w-full text-xs p-2.5 rounded-lg border border-[#00F5B8]/20 bg-[#061419] text-[#F0FDF9] font-mono placeholder:text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#00F5B8]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[#F0FDF9] block mb-1">
                Additional note (optional)
              </label>
              <input
                type="text"
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
                placeholder="e.g. Paid via PhonePe at 8:15 PM"
                className="w-full text-xs p-2.5 rounded-lg border border-[#00F5B8]/20 bg-[#061419] text-[#F0FDF9] placeholder:text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#00F5B8]"
              />
            </div>
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 py-2.5 px-4 text-xs font-semibold rounded-lg bg-[#132A2F] hover:bg-[#1C3E44] text-[#94A3B8] hover:text-[#F0FDF9] border border-[#00F5B8]/20 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isSubmitting ||
                isMatching ||
                !receipt.compressed ||
                !phonepe.compressed ||
                receipt.isCompressing ||
                phonepe.isCompressing
              }
              className="flex-1 py-2.5 px-4 text-xs font-bold bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] disabled:opacity-50 flex items-center justify-center gap-2 rounded-lg shadow-[0_0_20px_rgba(0,245,184,0.3)] transition-all"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Uploading both proofs...' : 'Submit Both Proofs for Verification'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
