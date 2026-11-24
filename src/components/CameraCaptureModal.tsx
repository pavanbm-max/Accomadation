// =============================================================================
// CAMERA CAPTURE MODAL (STAFF & ADMIN LIVE CAMERA VERIFICATION)
//
// Allows hostel desk staff and administrators to capture live payment receipts,
// UPI transaction screens from participant phones, or physical payment proofs.
// Automatically compresses captured frame using client-side Canvas WebP compression,
// computes SHA-256 and metadata, and uploads to Supabase Storage under
// 'accommodation-assets/payment-proofs/staff-captures/' or 'admin-captures/'.
// =============================================================================

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, RefreshCw, X, Check, AlertCircle, Sparkles, SwitchCamera } from 'lucide-react';
import { compressImage, CompressedImageResult } from '../lib/imageCompression';
import { uploadScreenshot } from '../lib/api';

interface CameraCaptureModalProps {
  registrationId: string;
  referenceId: string;
  studentName: string;
  scanToken: string;
  userRole: 'staff' | 'admin';
  isOpen: boolean;
  onClose: () => void;
  onUploadComplete: () => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  referenceId,
  studentName,
  scanToken,
  userRole,
  isOpen,
  onClose,
  onUploadComplete,
}) => {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capturedResult, setCapturedResult] = useState<CompressedImageResult | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [staffNote, setStaffNote] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Stop camera media tracks cleanly
  const stopCamera = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
  }, [stream]);

  // Start device camera
  const startCamera = useCallback(async () => {
    setErrorMsg(null);
    stopCamera();

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API is not supported on this browser or connection is not HTTPS/localhost.');
      }

      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      };

      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      setStream(mediaStream);

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        await videoRef.current.play();
      }
    } catch (err: any) {
      console.error('Camera access error:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setErrorMsg('Camera permission denied. Please allow camera access in your browser settings.');
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setErrorMsg('No camera device detected on this hardware.');
      } else {
        setErrorMsg(err.message || 'Unable to access camera.');
      }
    }
  }, [facingMode, stopCamera]);

  useEffect(() => {
    if (isOpen) {
      setCapturedResult(null);
      setErrorMsg(null);
      setStaffNote('');
      startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen]);

  // Handle camera toggle (front / back)
  const toggleFacingMode = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  // Capture frame from video stream
  const handleCaptureFrame = async () => {
    if (!videoRef.current) return;
    setIsCapturing(true);
    setErrorMsg(null);

    try {
      const video = videoRef.current;
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;

      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not initialize canvas context');

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      // Convert canvas to blob and compress
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.95);
      });

      if (!blob) throw new Error('Failed to capture frame from camera');

      const compressed = await compressImage(blob, {
        category: 'camera_capture',
        quality: 0.84,
        maxDimension: 1920,
      });

      setCapturedResult(compressed);
      stopCamera();
    } catch (err: any) {
      console.error('Frame capture error:', err);
      setErrorMsg(err.message || 'Failed to capture frame from camera.');
    } finally {
      setIsCapturing(false);
    }
  };

  // Retake photo: discard captured result and restart video
  const handleRetake = () => {
    setCapturedResult(null);
    setErrorMsg(null);
    startCamera();
  };

  // Confirm and upload to Supabase Storage
  const handleConfirmUpload = async () => {
    if (!capturedResult) return;
    setIsUploading(true);
    setErrorMsg(null);

    try {
      const defaultNote = `${userRole.toUpperCase()} Desk Camera verification for ${studentName} (${referenceId})`;
      const noteToSend = staffNote.trim() ? `${defaultNote} - ${staffNote.trim()}` : defaultNote;

      const res = await uploadScreenshot(scanToken, capturedResult.base64, noteToSend, {
        uploadSource: userRole,
        originalFileSize: capturedResult.metadata.originalFileSize,
        compressedFileSize: capturedResult.metadata.compressedFileSize,
        compressionPercentage: capturedResult.metadata.compressionPercentage,
        imageWidth: capturedResult.metadata.imageWidth,
        imageHeight: capturedResult.metadata.imageHeight,
        imageFormat: capturedResult.metadata.imageFormat,
        sha256Hash: capturedResult.metadata.sha256Hash,
      });

      if (!res.success) {
        throw new Error(res.message || 'Upload failed');
      }

      onUploadComplete();
      onClose();
    } catch (err: any) {
      console.error('Upload proof error:', err);
      setErrorMsg(err.message || 'Failed to upload captured image.');
    } finally {
      setIsUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-xl rounded-xl bg-[#0B1518]/95 border border-[#00F5B8]/30 shadow-[0_12px_48px_rgba(0,0,0,0.8)] overflow-hidden text-[#F0FDF9] flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#00F5B8]/20 flex items-center justify-between bg-[#061419]/90">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono font-bold text-[#00F5B8] bg-[#00F5B8]/10 px-2 py-0.5 rounded border border-[#00F5B8]/30">
                {userRole.toUpperCase()} CAMERA CAPTURE
              </span>
              <span className="text-xs text-[#94A3B8] font-mono">{referenceId}</span>
            </div>
            <h3 className="text-base font-bold text-[#F0FDF9] font-heading mt-0.5">
              Capture Payment Proof for {studentName}
            </h3>
          </div>
          <button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F0FDF9] hover:bg-[#132A2F] transition-colors"
            title="Close camera"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body / Viewfinder */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-[#AB252C]/15 border border-[#AB252C]/30 text-xs text-[#F87171] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="relative rounded-lg overflow-hidden bg-black aspect-4/3 flex items-center justify-center border border-[#00F5B8]/20">
            {!capturedResult ? (
              <>
                {/* Live Video */}
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />

                {/* Receipt alignment guide overlay */}
                <div className="absolute inset-6 sm:inset-10 border-2 border-dashed border-[#00F5B8]/60 rounded-lg pointer-events-none flex flex-col justify-between p-3">
                  <div className="flex justify-between text-[10px] text-[#00F5B8] font-mono uppercase tracking-wider">
                    <span>Frame Transaction Screen / UTR</span>
                    <span>1080p WebP</span>
                  </div>
                  <div className="text-center text-[10px] text-[#00F5B8]/80 font-mono">
                    Keep receipt flat & well-lit
                  </div>
                </div>

                {/* Flip camera button */}
                <button
                  onClick={toggleFacingMode}
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/60 hover:bg-black/90 text-[#00F5B8] border border-[#00F5B8]/30 transition-colors"
                  title="Switch camera"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              </>
            ) : (
              /* Captured Freeze Frame Preview */
              <div className="relative w-full h-full flex flex-col items-center justify-center bg-black">
                <img
                  src={capturedResult.previewUrl}
                  alt="Captured Payment Proof"
                  className="w-full h-full object-contain"
                />
                <div className="absolute top-2 left-2 bg-black/80 backdrop-blur-xs text-[#00F5B8] text-[11px] font-mono px-2.5 py-1 rounded-md border border-[#00F5B8]/30 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Compressed WebP Preview</span>
                </div>
              </div>
            )}
          </div>

          <canvas ref={canvasRef} className="hidden" />

          {/* Compression & Storage Optimization Stats */}
          {capturedResult && (
            <div className="p-3.5 rounded-lg bg-[#061419] border border-[#00F5B8]/30 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#00F5B8] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#00F5B8]" />
                  Storage Compression Stats
                </span>
                <span className="text-[11px] font-mono text-[#5EE5BC] font-bold">
                  {capturedResult.metadata.compressionPercentage}% Storage Saved
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2 rounded bg-[#0B1518] border border-[#00F5B8]/15">
                  <div className="text-[10px] text-[#94A3B8]">Original</div>
                  <div className="font-mono font-medium text-[#F0FDF9]">
                    {(capturedResult.metadata.originalFileSize / 1024).toFixed(0)} KB
                  </div>
                </div>
                <div className="p-2 rounded bg-[#0B1518] border border-[#00F5B8]/15">
                  <div className="text-[10px] text-[#94A3B8]">Compressed</div>
                  <div className="font-mono font-bold text-[#00F5B8]">
                    {(capturedResult.metadata.compressedFileSize / 1024).toFixed(0)} KB
                  </div>
                </div>
                <div className="p-2 rounded bg-[#0B1518] border border-[#00F5B8]/15">
                  <div className="text-[10px] text-[#94A3B8]">Resolution</div>
                  <div className="font-mono text-[#F0FDF9]">
                    {capturedResult.metadata.imageWidth}×{capturedResult.metadata.imageHeight}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1 font-medium">
                  Add optional desk note (Bank / UTR observed):
                </label>
                <input
                  type="text"
                  value={staffNote}
                  onChange={(e) => setStaffNote(e.target.value)}
                  placeholder="e.g. Scanned physical cash receipt / GPay UTR 984019 verified on screen"
                  className="w-full text-xs p-2 rounded-md bg-[#0B1518] border border-[#00F5B8]/25 text-[#F0FDF9] placeholder:text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#00F5B8]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#00F5B8]/20 bg-[#061419]/90 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="py-2 px-4 rounded-lg text-xs font-medium text-[#94A3B8] hover:text-[#F0FDF9] hover:bg-[#132A2F] transition-colors"
          >
            Cancel
          </button>

          {!capturedResult ? (
            <button
              type="button"
              onClick={handleCaptureFrame}
              disabled={isCapturing || !stream}
              className="py-2.5 px-6 rounded-lg bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] font-bold text-xs shadow-[0_0_16px_rgba(0,245,184,0.3)] disabled:opacity-50 flex items-center gap-2 transition-all"
            >
              <Camera className="w-4 h-4" />
              <span>{isCapturing ? 'Capturing...' : 'Capture Proof'}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRetake}
                disabled={isUploading}
                className="py-2 px-3.5 rounded-lg text-xs font-semibold text-[#94A3B8] hover:text-[#F0FDF9] bg-[#132A2F] hover:bg-[#1C3E44] border border-[#00F5B8]/20 flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={handleConfirmUpload}
                disabled={isUploading}
                className="py-2.5 px-5 rounded-lg bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] font-bold text-xs shadow-[0_0_20px_rgba(0,245,184,0.35)] disabled:opacity-50 flex items-center gap-2 transition-all"
              >
                <Check className="w-4 h-4" />
                <span>{isUploading ? 'Uploading to Supabase...' : 'Confirm & Upload'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
