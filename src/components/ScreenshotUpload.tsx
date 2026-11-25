import React, { useState, useRef } from 'react';
import { Upload, X, AlertCircle, FileCheck, Image as ImageIcon, Sparkles, RefreshCw, Trash2, Camera } from 'lucide-react';
import { compressImage, CompressedImageResult, formatBytes } from '../lib/imageCompression';

interface ScreenshotUploadProps {
  scanToken: string;
  referenceId: string;
  title?: string;
  description?: string;
  submitButtonText?: string;
  defaultNote?: string;
  onUploadSuccess: () => void;
  onClose: () => void;
  onSubmit: (base64Image: string, note: string, metadata?: CompressedImageResult['metadata']) => Promise<void>;
}

export const ScreenshotUpload: React.FC<ScreenshotUploadProps> = ({
  referenceId,
  title = 'Submit payment proof',
  description = 'Upload your UPI or bank debit screenshot. Our system automatically optimizes the image for fast verification by the hostel committee.',
  submitButtonText = 'Submit for review',
  defaultNote = '',
  onClose,
  onSubmit,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [compressedResult, setCompressedResult] = useState<CompressedImageResult | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [userNote, setUserNote] = useState(defaultNote);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const processFile = async (file: File) => {
    setErrorMsg(null);
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/jpg'].includes(file.type)) {
      setErrorMsg('Only JPG, PNG, or WebP images are allowed.');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('Raw image file size must be less than 15 MB.');
      return;
    }

    setSelectedFile(file);
    setIsCompressing(true);

    try {
      // Automatic client-side compression (WebP 88% quality preserves UPI UTR, amount, and date)
      const result = await compressImage(file, {
        category: 'payment_proof',
        quality: 0.88,
        maxDimension: 1920,
      });
      setCompressedResult(result);
    } catch (err: any) {
      console.error('Compression error:', err);
      setErrorMsg('Failed to process and compress image. Please choose another file.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedFile(null);
    setCompressedResult(null);
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compressedResult) {
      setErrorMsg('Please select a payment screenshot.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await onSubmit(compressedResult.base64, userNote, compressedResult.metadata);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to upload screenshot. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-lg rounded-xl bg-[#0B1518]/95 border border-[#00F5B8]/30 shadow-[0_12px_48px_rgba(0,0,0,0.8)] p-6 sm:p-7 text-[#F0FDF9] overflow-hidden">
        {/* Subtle top specular emerald highlight */}
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#00F5B8]/60 to-transparent" />

        <button
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute top-5 right-5 p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F0FDF9] hover:bg-[#132A2F] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-left">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[#00F5B8] bg-[#00F5B8]/10 px-2 py-0.5 rounded border border-[#00F5B8]/25">
            Reference: {referenceId}
          </div>
          <h3 className="text-xl font-bold font-heading tracking-tight mt-1.5 text-[#F0FDF9]">
            {title}
          </h3>
          <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">
            {description}
          </p>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3 rounded-lg bg-[#AB252C]/15 border border-[#AB252C]/30 text-xs text-[#F87171] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-[#F87171]" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-left">
          {/* Drag & drop upload area */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => !compressedResult && !isCompressing && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-5 text-center transition-all ${
              compressedResult
                ? 'border-[#00F5B8]/60 bg-[#00F5B8]/5'
                : 'border-[#00F5B8]/20 hover:border-[#00F5B8]/50 bg-[#061419]/70 hover:bg-[#061419] cursor-pointer'
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              accept="image/png, image/jpeg, image/webp"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  processFile(e.target.files[0]);
                }
              }}
            />
            {/* Native camera capture fallback for mobile browsers */}
            <input
              type="file"
              ref={cameraInputRef}
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  processFile(e.target.files[0]);
                }
              }}
            />

            {isCompressing ? (
              <div className="py-8 flex flex-col items-center justify-center space-y-3">
                <RefreshCw className="w-7 h-7 text-[#00F5B8] animate-spin" />
                <span className="text-xs text-[#00F5B8] font-medium">
                  Optimizing and compressing image...
                </span>
              </div>
            ) : compressedResult ? (
              <div className="space-y-3">
                <div className="relative inline-block max-w-full">
                  <img
                    src={compressedResult.previewUrl}
                    alt="Compressed Screenshot Preview"
                    className="max-h-52 mx-auto rounded-lg object-contain shadow-soft border border-[#00F5B8]/30"
                  />
                  <div className="absolute top-2 right-2 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="p-1.5 rounded-md bg-black/75 hover:bg-black text-[#F0FDF9] hover:text-[#00F5B8] text-xs font-medium border border-white/20 transition-all flex items-center gap-1 shadow"
                      title="Replace image"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span className="text-[10px]">Replace</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemove}
                      className="p-1.5 rounded-md bg-[#AB252C]/80 hover:bg-[#AB252C] text-white text-xs transition-all shadow"
                      title="Remove image"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Storage Savings Banner */}
                <div className="p-2.5 rounded-lg bg-[#0B1518] border border-[#00F5B8]/25 text-left text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#00F5B8] flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      Supabase Storage Optimization
                    </span>
                    <span className="text-[11px] font-mono text-[#5EE5BC] font-bold">
                      {compressedResult.metadata.compressionPercentage}% saved
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#94A3B8] font-mono">
                    <span>Original: {formatBytes(compressedResult.metadata.originalFileSize)}</span>
                    <span className="text-[#00F5B8]">→ {formatBytes(compressedResult.metadata.compressedFileSize)} WebP</span>
                  </div>
                </div>

                <div className="text-[11px] text-[#5EE5BC] font-medium flex items-center justify-center gap-1">
                  <FileCheck className="w-3.5 h-3.5" />
                  <span>{selectedFile?.name} (Ready for submission)</span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center py-4">
                <div className="w-12 h-12 rounded-full bg-[#00F5B8]/15 text-[#00F5B8] flex items-center justify-center mb-2.5 border border-[#00F5B8]/30">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-[#F0FDF9]">
                  Drop payment screenshot here, or <span className="text-[#00F5B8] underline underline-offset-2">browse</span>
                </div>
                <div className="text-[11px] text-[#94A3B8] mt-1">
                  JPG, PNG, or WebP • Auto-compressed before upload
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      cameraInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-[#00F5B8] py-1 px-2.5 rounded-md bg-[#132A2F] border border-[#00F5B8]/20 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Use Camera</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-[#F0FDF9] block mb-1">
              Transaction details / UPI UTR / bank ref (optional)
            </label>
            <textarea
              rows={2}
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="e.g. UPI Ref ID 984019283120 paid via Google Pay at 21:15 PM"
              className="w-full text-xs p-2.5 rounded-lg border border-[#00F5B8]/20 bg-[#061419] text-[#F0FDF9] placeholder:text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#00F5B8]"
            />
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
              disabled={isSubmitting || !compressedResult || isCompressing}
              className="flex-1 py-2.5 px-4 text-xs font-bold bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] disabled:opacity-50 flex items-center justify-center gap-2 rounded-lg shadow-[0_0_20px_rgba(0,245,184,0.3)] transition-all"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Uploading to Supabase...' : submitButtonText}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
