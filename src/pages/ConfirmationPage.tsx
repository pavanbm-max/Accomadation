import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { LogoPlaceholder } from '../components/LogoPlaceholder';
import { PaymentStatusBadge } from '../components/PaymentStatusBadge';
import { TiltCard } from '../components/TiltCard';
import { formatINR, formatDate } from '../lib/formatters';
import { 
  getRegistrationPublic, 
  sendConfirmationEmail, 
  dispatchTeamConfirmationEmails,
  uploadScreenshot,
  getSignedScreenshotUrl
} from '../lib/api';
import { useToast } from '../context/ToastContext';
import type { PublicRegistration } from '../types';
import { Skeleton } from '../components/Skeleton';
import { ScreenshotUpload } from '../components/ScreenshotUpload';
import { 
  CheckCircle2, 
  Send, 
  Copy, 
  QrCode, 
  MapPin, 
  AlertOctagon,
  Phone,
  Mail,
  Users,
  ExternalLink,
  BedDouble,
  Clock,
  Upload,
  RefreshCw,
  AlertCircle,
  FileText,
  Download,
  Eye,
  ZoomIn,
  X
} from 'lucide-react';

export const ConfirmationPage: React.FC = () => {
  const { scanToken } = useParams<{ scanToken: string }>();
  const navigate = useNavigate();
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast();

  const [registration, setRegistration] = useState<PublicRegistration | null>(null);
  const [loading, setLoading] = useState(true);
  const [isResending, setIsResending] = useState(false);
  const [emailSendingMap, setEmailSendingMap] = useState<Record<string, boolean>>({});
  const [emailSentMap, setEmailSentMap] = useState<Record<string, boolean>>({});
  const [teamPasses, setTeamPasses] = useState<Array<{
    id: string;
    fullName: string;
    email: string;
    phone: string;
    gender: string;
    referenceId: string;
    scanToken: string;
    amount: number;
  }> | null>(null);
  const [showScreenshotModal, setShowScreenshotModal] = useState(false);
  const [receiptSignedUrl, setReceiptSignedUrl] = useState<string | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [receiptLightboxOpen, setReceiptLightboxOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    async function fetchReceiptUrl() {
      if (registration?.screenshotPath) {
        setLoadingReceipt(true);
        try {
          const url = await getSignedScreenshotUrl(registration.screenshotPath);
          if (isMounted) setReceiptSignedUrl(url);
        } catch {
          if (isMounted) setReceiptSignedUrl(null);
        } finally {
          if (isMounted) setLoadingReceipt(false);
        }
      } else {
        setReceiptSignedUrl(null);
      }
    }
    fetchReceiptUrl();
    return () => {
      isMounted = false;
    };
  }, [registration?.screenshotPath]);

  const reloadRegistration = async () => {
    if (!scanToken) return;
    try {
      const data = await getRegistrationPublic(scanToken);
      setRegistration(data);
      if (data.screenshotPath) {
        const url = await getSignedScreenshotUrl(data.screenshotPath);
        setReceiptSignedUrl(url);
      }
    } catch {}
  };

  const handleScreenshotSubmit = async (base64Image: string, note: string, metadata?: any) => {
    if (!registration || !scanToken) return;
    const res = await uploadScreenshot(scanToken, base64Image, note, {
      uploadSource: 'student',
      originalFileSize: metadata?.originalFileSize,
      compressedFileSize: metadata?.compressedFileSize,
      compressionPercentage: metadata?.compressionPercentage,
      imageWidth: metadata?.imageWidth,
      imageHeight: metadata?.imageHeight,
      imageFormat: metadata?.imageFormat,
      sha256Hash: metadata?.sha256Hash,
    });
    toastSuccess(res.message);
    setShowScreenshotModal(false);
    await reloadRegistration();
  };

  useEffect(() => {
    if (!scanToken) return;
    try {
      const raw = localStorage.getItem(`team_${scanToken}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTeamPasses(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, [scanToken]);

  useEffect(() => {
    async function loadData() {
      if (!scanToken) return;
      try {
        const data = await getRegistrationPublic(scanToken);
        setRegistration(data);

        // Populate all team passes from secure database RPC
        if (data.teamMembers && Array.isArray(data.teamMembers) && data.teamMembers.length > 1) {
          setTeamPasses(data.teamMembers as any);
          try {
            localStorage.setItem(`team_${scanToken}`, JSON.stringify(data.teamMembers));
          } catch {}
        }

        // GOLDEN RULE ENFORCEMENT:
        // If unpaid and pending checkout, redirect to checkout; otherwise show verification status
        if (!data.isPaid && data.paymentStatus !== 'paid' && data.paymentStatus !== 'paid_at_desk') {
          if (data.paymentStatus === 'pending' || data.paymentStatus === 'expired') {
            const localOverride = typeof window !== 'undefined' ? localStorage.getItem(`payment_override_${scanToken}`) : null;
            if (!localOverride) {
              navigate(`/checkout/${scanToken}`, { replace: true });
              return;
            }
          }
        }

        // Sequentially dispatch confirmation emails with individual QR passes to leader and all teammates
        dispatchTeamConfirmationEmails(scanToken, false, (token, success) => {
          if (success) {
            setEmailSentMap((prev) => ({ ...prev, [token]: true }));
          }
        }).catch((e) => {
          console.warn('Auto send team confirmation email notice:', e);
        });
      } catch (err: any) {
        console.error('Failed to load confirmation details:', err);
        toastError('Failed to load confirmed booking pass.');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [scanToken, navigate, toastError]);

  const handleResendEmail = async () => {
    if (!scanToken) return;
    setIsResending(true);
    try {
      const res = await sendConfirmationEmail(scanToken, true);
      setEmailSentMap((prev) => ({ ...prev, [scanToken]: true }));
      if (res.smtpDelivered) {
        toastSuccess(`Confirmation email sent via SMTP to ${registration?.email || 'your email'}!`);
      } else {
        toastSuccess(res.message || 'Confirmation email queued in outbox!');
        if (res.smtpError) toastInfo(`SMTP Note: ${res.smtpError}`);
      }
    } catch (err: any) {
      toastError(err.message || 'Failed to resend confirmation email.');
    } finally {
      setIsResending(false);
    }
  };

  const handleSendTeammateEmail = async (member: { scanToken: string; email: string; fullName: string }) => {
    setEmailSendingMap((prev) => ({ ...prev, [member.scanToken]: true }));
    try {
      const res = await sendConfirmationEmail(member.scanToken, true);
      setEmailSentMap((prev) => ({ ...prev, [member.scanToken]: true }));
      if (res.smtpDelivered) {
        toastSuccess(`Confirmation email with individual QR pass sent to ${member.email}!`);
      } else {
        toastSuccess(`Confirmation pass queued in outbox for ${member.fullName}!`);
        if (res.smtpError) toastInfo(`SMTP Note: ${res.smtpError}`);
      }
    } catch (err: any) {
      toastError(err.message || `Failed to dispatch email to ${member.email}`);
    } finally {
      setEmailSendingMap((prev) => ({ ...prev, [member.scanToken]: false }));
    }
  };

  const handleSendAllTeamEmails = async () => {
    if (!scanToken) return;
    setIsResending(true);
    try {
      const res = await dispatchTeamConfirmationEmails(scanToken, true, (token, success) => {
        if (success) {
          setEmailSentMap((prev) => ({ ...prev, [token]: true }));
        }
      });
      toastSuccess(`Individual confirmation emails with QR stay passes dispatched to all ${res.dispatched} team members!`);
    } catch (err: any) {
      toastError(err.message || 'Failed to dispatch team emails.');
    } finally {
      setIsResending(false);
    }
  };

  const handleCopyLink = () => {
    if (!registration) return;
    const scanUrl = `${window.location.origin}/scan/${registration.scanToken}`;
    navigator.clipboard.writeText(scanUrl);
    toastSuccess('Check-in link copied to clipboard!');
  };

  if (loading) {
    return (
      <div className="max-w-xl mx-auto py-16 px-4 space-y-6">
        <Skeleton className="h-12 w-64 mx-auto rounded-md bg-[#24262A]" />
        <Skeleton className="h-[500px] rounded-lg bg-[#1B1D20]" />
      </div>
    );
  }

  if (!registration) {
    return (
      <div className="max-w-md mx-auto py-20 px-4 text-center">
        <div className="p-8 rounded-xl bg-[#061419]/90 border border-[#00F5B8]/20 shadow-[0_8px_32px_rgba(0,0,0,0.6)] space-y-4">
          <AlertOctagon className="w-12 h-12 text-[#AB252C] mx-auto" />
          <h3 className="text-xl font-bold text-[#F0FDF9] font-heading">
            Registration not found
          </h3>
          <p className="text-xs text-[#94A3B8]">
            We could not find a booking corresponding to this token.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#00F5B8] text-[#0C1D18]"
          >
            <span>Return to home</span>
          </Link>
        </div>
      </div>
    );
  }

  // STATE: UNDER REVIEW (PENDING VERIFICATION)
  if (registration.paymentStatus === 'under_review') {
    return (
      <div className="page-ambient-bg relative min-h-[calc(100vh-4rem)] py-12 px-4 sm:px-6 lg:px-8 bg-transparent text-[#F0FDF9] flex items-center justify-center">
        <div className="max-w-lg w-full rounded-xl bg-[#061419]/95 border border-[#F59E0B]/40 shadow-[0_12px_48px_rgba(0,0,0,0.7)] p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/30 flex items-center justify-center text-[#F59E0B] mx-auto shadow-[0_0_24px_rgba(245,158,11,0.2)]">
            <Clock className="w-7 h-7 animate-pulse" />
          </div>

          <div>
            <span className="inline-block px-3 py-1 rounded-full bg-[#F59E0B]/15 text-[#FCD34D] text-[11px] font-mono font-bold uppercase tracking-wider mb-2 border border-[#F59E0B]/30">
              Status: Verification Pending
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-[#F0FDF9] font-heading tracking-tight">
              Payment verification is in progress
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-[#E2E8F0] leading-relaxed max-w-md mx-auto">
            Payment verification is in progress. Our committee will review your payment details. If your payment is successfully verified, you will receive your accommodation QR code and confirmation email. Please wait for confirmation from the committee.
          </p>

          <div className="p-4 rounded-lg bg-[#0B1518] border border-[#00F5B8]/20 text-xs space-y-2 text-left">
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Reference ID</span>
              <span className="font-mono font-bold text-[#00F5B8]">{registration.referenceId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Guest Name</span>
              <span className="font-medium text-[#F0FDF9]">{registration.fullName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Amount</span>
              <span className="font-mono font-bold text-[#00F5B8]">{formatINR(registration.amount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Stay Window</span>
              <span className="text-[#F0FDF9]">{formatDate(registration.checkInDate)} ({registration.nights} nights)</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              onClick={reloadRegistration}
              className="flex-1 py-3 px-4 rounded-lg bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] font-bold text-xs flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,245,184,0.3)] transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Refresh Status</span>
            </button>
            <button
              onClick={() => setShowScreenshotModal(true)}
              className="flex-1 py-3 px-4 rounded-lg bg-[#132A2F] hover:bg-[#1C3E44] border border-[#00F5B8]/30 text-[#F0FDF9] font-semibold text-xs flex items-center justify-center gap-2 transition-all"
            >
              <Upload className="w-4 h-4 text-[#00F5B8]" />
              <span>Update Screenshot</span>
            </button>
          </div>
        </div>

        {showScreenshotModal && (
          <ScreenshotUpload
            scanToken={scanToken || ''}
            referenceId={registration.referenceId}
            onClose={() => setShowScreenshotModal(false)}
            onUploadSuccess={reloadRegistration}
            onSubmit={handleScreenshotSubmit}
          />
        )}
      </div>
    );
  }

  // STATE: FAILED / REJECTED
  if (registration.paymentStatus === 'failed') {
    return (
      <div className="page-ambient-bg relative min-h-[calc(100vh-4rem)] py-12 px-4 sm:px-6 lg:px-8 bg-transparent text-[#F0FDF9] flex items-center justify-center">
        <div className="max-w-lg w-full rounded-xl bg-[#061419]/95 border border-[#AB252C]/40 shadow-[0_12px_48px_rgba(0,0,0,0.7)] p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-[#AB252C]/20 border border-[#AB252C]/40 flex items-center justify-center text-[#F87171] mx-auto shadow-[0_0_24px_rgba(171,37,44,0.3)]">
            <AlertCircle className="w-7 h-7" />
          </div>

          <div>
            <span className="inline-block px-3 py-1 rounded-full bg-[#AB252C]/20 text-[#F87171] text-[11px] font-mono font-bold uppercase tracking-wider mb-2 border border-[#AB252C]/40">
              Status: Payment Rejected
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-[#F0FDF9] font-heading tracking-tight">
              Payment verification was unsuccessful
            </h2>
          </div>

          <div className="p-4 rounded-lg bg-[#AB252C]/10 border border-[#AB252C]/30 text-left text-xs space-y-1.5">
            <div className="font-semibold text-[#F87171] flex items-center gap-1.5">
              <span>Admin Rejection Reason:</span>
            </div>
            <p className="text-[#FCA5A5] leading-relaxed">
              {registration.screenshotReviewReason ||
                'The payment details or transaction UTR could not be verified in the bank accounts. Please re-check and upload clear proof.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              onClick={() => setShowScreenshotModal(true)}
              className="flex-1 py-3 px-4 rounded-lg bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] font-bold text-xs flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,245,184,0.3)] transition-all"
            >
              <Upload className="w-4 h-4" />
              <span>Re-upload payment proof</span>
            </button>
            <Link
              to={`/checkout/${scanToken}`}
              className="flex-1 py-3 px-4 rounded-lg bg-[#132A2F] hover:bg-[#1C3E44] border border-[#00F5B8]/30 text-[#F0FDF9] font-semibold text-xs flex items-center justify-center gap-2 transition-all"
            >
              <span>Pay Online</span>
            </Link>
          </div>
        </div>

        {showScreenshotModal && (
          <ScreenshotUpload
            scanToken={scanToken || ''}
            referenceId={registration.referenceId}
            onClose={() => setShowScreenshotModal(false)}
            onUploadSuccess={reloadRegistration}
            onSubmit={handleScreenshotSubmit}
          />
        )}
      </div>
    );
  }

  // GOLDEN RULE GUARD FOR ANY OTHER UNPAID STATUS
  if (!registration.isPaid && registration.paymentStatus !== 'paid' && registration.paymentStatus !== 'paid_at_desk') {
    return (
      <div className="max-w-md mx-auto py-20 px-4 text-center">
        <div className="p-8 rounded-xl bg-[#061419]/90 border border-[#00F5B8]/20 shadow-[0_8px_32px_rgba(0,0,0,0.6)] space-y-4">
          <AlertOctagon className="w-12 h-12 text-[#AB252C] mx-auto" />
          <h3 className="text-xl font-bold text-[#F0FDF9] font-heading">
            Payment confirmation required
          </h3>
          <p className="text-xs text-[#94A3B8]">
            QR check-in passes are strictly generated only after payment is verified and confirmed.
          </p>
          <Link
            to={`/checkout/${scanToken}`}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#00F5B8] text-[#0C1D18]"
          >
            <span>Proceed to Payment</span>
          </Link>
        </div>
      </div>
    );
  }

  const scanUrl = `${window.location.origin}/scan/${registration.scanToken}`;

  return (
    <div className="page-ambient-bg relative min-h-[calc(100vh-4rem)] py-8 sm:py-12 px-4 sm:px-6 lg:px-8 bg-transparent text-[#F0FDF9]">
      <div className="max-w-xl mx-auto space-y-6">
        {/* Stepper (Step 3 active) */}
        <div className="flex items-center justify-center gap-1.5 sm:gap-4 text-[11px] sm:text-xs font-medium pb-2">
          <div className="flex items-center gap-1.5 sm:gap-2 text-[#00F5B8]">
            <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-[#00F5B8]/15 text-[#00F5B8] flex items-center justify-center text-[10px] sm:text-xs font-bold border border-[#00F5B8]/30">
              ✓
            </span>
            <span>Details</span>
          </div>
          <div className="w-4 sm:w-8 h-0.5 bg-[#00F5B8]" />
          <div className="flex items-center gap-1.5 sm:gap-2 text-[#00F5B8]">
            <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-[#00F5B8]/15 text-[#00F5B8] flex items-center justify-center text-[10px] sm:text-xs font-bold border border-[#00F5B8]/30">
              ✓
            </span>
            <span>Payment</span>
          </div>
          <div className="w-4 sm:w-8 h-0.5 bg-[#00F5B8]" />
          <div className="flex items-center gap-1.5 sm:gap-2 text-[#F0FDF9] font-semibold">
            <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-gradient-to-r from-[#00F5B8] to-[#00C49F] text-[#021713] flex items-center justify-center text-[10px] sm:text-xs font-bold shadow-[0_0_16px_rgba(0,245,184,0.4)]">
              3
            </span>
            <span>Confirmed</span>
          </div>
        </div>

        {/* Success Announcement Header */}
        <div className="text-center space-y-2">
          <div className="mx-auto w-12 h-12 rounded-full bg-[#00F5B8]/15 border border-[#00F5B8]/30 text-[#00F5B8] flex items-center justify-center shadow-[0_0_20px_rgba(0,245,184,0.3)]">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F0FDF9] font-heading tracking-tight">
            Accommodation confirmed!
          </h1>
          <p className="text-xs text-[#9FB9C1] max-w-sm mx-auto leading-relaxed">
            Paid {formatINR(registration.amount)} · Txn {registration.transactionId || 'Confirmed'} · {formatDate(registration.paidAt || registration.createdAt)}
          </p>
        </div>

        {/* Boarding Pass Ticket Card */}
        <TiltCard className="overflow-hidden border border-[#00F5B8]/20 shadow-[0_8px_32px_rgba(0,0,0,0.65)]">
          {/* Ticket Header */}
          <div className="p-6 bg-[#061419]/90 backdrop-blur-xl border-b border-[#00F5B8]/15">
            <div className="flex items-center justify-between">
              <LogoPlaceholder size="sm" showBadge={true} />
              <PaymentStatusBadge status={registration.paymentStatus} size="sm" />
            </div>

            <div className="mt-5 flex items-end justify-between">
              <div>
                <span className="text-[11px] font-medium text-[#9FB9C1] block">
                  Allotment reference
                </span>
                <div className="font-mono text-2xl font-bold tracking-wider text-[#F0FDF9] mt-0.5">
                  {registration.referenceId}
                </div>
              </div>

              <div className="text-right">
                <span className="text-[11px] font-medium text-[#9FB9C1] block">
                  Amount paid
                </span>
                <div className="text-xl font-bold text-[#00F5B8] mt-0.5 font-heading drop-shadow-[0_0_14px_rgba(0,245,184,0.35)]">
                  {formatINR(registration.amount)}
                </div>
              </div>
            </div>
          </div>

          {/* Ticket Notch & Dashed divider */}
          <div className="relative bg-[#061419]/90 py-2">
            <div className="absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#020608] border border-[#00F5B8]/20" />
            <div className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#020608] border border-[#00F5B8]/20" />
            <div className="border-t border-dashed border-[#00F5B8]/25 mx-6" />
          </div>

          {/* Ticket Body with QR Code */}
          <div className="relative p-6 bg-[#061419]/90 backdrop-blur-xl space-y-6 overflow-hidden">
            {/* Subtle GM University Crest Watermark */}
            <img 
              src="/gmu-logo.png" 
              alt="" 
              aria-hidden="true" 
              className="pointer-events-none absolute -right-6 -bottom-6 w-48 h-48 opacity-[0.08] object-contain select-none" 
            />
            {/* Subtle IGNITRON 2K26 Watermark */}
            <img 
              src="/ignitron-2k26-logo.png" 
              alt="" 
              aria-hidden="true" 
              className="pointer-events-none absolute -left-8 -top-4 w-52 opacity-[0.045] object-contain select-none" 
            />
            <div className="flex flex-col sm:flex-row items-center gap-6 justify-between">
              {/* QR Code Container */}
              <div className="p-3 bg-white rounded-xl shadow-[0_0_24px_rgba(0,245,184,0.2)] hover:shadow-[0_0_32px_rgba(0,245,184,0.35)] hover:scale-[1.02] transition-all duration-200 flex flex-col items-center flex-shrink-0 cursor-default">
                <QRCodeSVG
                  value={scanUrl}
                  size={152}
                  level="H"
                  includeMargin={true}
                />
                <span className="text-[11px] text-[#021713] font-mono mt-1 font-bold">
                  {registration.referenceId}
                </span>
              </div>

              {/* Guest & Stay Details */}
              <div className="flex-1 space-y-3 text-left w-full">
                <div>
                  <div className="text-xs text-[#9FB9C1] font-medium">Participant</div>
                  <div className="text-base font-bold text-[#F0FDF9] mt-0.5 font-heading">
                    {registration.fullName}
                  </div>
                  <div className="text-xs text-[#9FB9C1]">
                    {registration.collegeOrOrganisation}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2.5 border-t border-[#00F5B8]/15">
                  <div>
                    <span className="text-[#9FB9C1] block font-medium">Check-in</span>
                    <span className="font-semibold text-[#F0FDF9]">
                      {formatDate(registration.checkInDate)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9FB9C1] block font-medium">Check-out</span>
                    <span className="font-semibold text-[#F0FDF9]">
                      {formatDate(registration.checkOutDate)}
                    </span>
                  </div>
                </div>

                <div className="text-xs pt-2.5 border-t border-[#00F5B8]/15 flex justify-between">
                  <span className="text-[#9FB9C1] font-medium">Stay duration</span>
                  <span className="font-semibold text-[#F0FDF9] font-mono">
                    {registration.nights} night(s)
                  </span>
                </div>

                {/* Prominent Room Allotment Section */}
                <div className="pt-2.5 border-t border-[#00F5B8]/15">
                  {registration.roomNumber ? (
                    <div className="p-3 rounded-xl bg-[#00F5B8]/15 border border-[#00F5B8]/40 flex items-center justify-between shadow-[0_0_20px_rgba(0,245,184,0.2)]">
                      <div className="flex items-center gap-2">
                        <BedDouble className="w-4 h-4 text-[#00F5B8]" />
                        <div>
                          <span className="text-[10px] font-mono uppercase tracking-wider text-[#00F5B8] block font-bold">
                            Allotted Room
                          </span>
                          <span className="text-[11px] text-[#9FB9C1]">
                            {registration.gender === 'Female' ? 'Girls Hostel Block' : 'Boys Hostel Block'}
                          </span>
                        </div>
                      </div>
                      <div className="font-mono text-lg font-black text-[#00F5B8]">
                        {registration.roomNumber}
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-[#0B1E26]/90 border border-[#00F5B8]/20 flex items-center justify-between text-xs text-[#9FB9C1]">
                      <div className="flex items-center gap-2">
                        <BedDouble className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>Room Allotment</span>
                      </div>
                      <span className="text-[11px] font-medium text-[#F59E0B]">
                        Key &amp; room allotted at reception
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-[#00F5B8]/15">
              <button
                onClick={handleCopyLink}
                className="btn-secondary flex-1 py-2.5 px-3 text-xs flex items-center justify-center gap-1.5 rounded-lg hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
              >
                <Copy className="w-3.5 h-3.5 text-[#00F5B8]" />
                <span>Copy pass link</span>
              </button>

              <button
                onClick={() => window.print()}
                className="btn-primary flex-1 py-2.5 px-3 text-xs flex items-center justify-center gap-1.5 rounded-lg font-bold hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 group"
              >
                <QrCode className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
                <span>Print / Save pass</span>
              </button>
            </div>

            {/* Check-in counter notice & desk support */}
            <div className="p-4 rounded-xl bg-[#07161D]/75 backdrop-blur-md border border-[#00F5B8]/20 space-y-2 text-xs text-[#9FB9C1]">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#00F5B8] mt-0.5 flex-shrink-0" />
                <span>
                  Reception desk opens at 8:00 AM. Show this QR code or mention Reference ID <strong className="font-mono text-[#F0FDF9]">{registration.referenceId}</strong> at the counter for room key allotment.
                </span>
              </div>
              <div className="pt-2 border-t border-[#00F5B8]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#00F5B8]" />
                  <span>Desk Helpline: <a href="tel:+919980745913" className="font-mono text-[#F0FDF9] hover:text-[#00F5B8] font-semibold transition-colors">+91 99807 45913</a></span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#00F5B8]" />
                  <a href="mailto:pavan.b.m1598@gmail.com" className="text-[#9FB9C1] hover:text-[#00F5B8] transition-colors">pavan.b.m1598@gmail.com</a>
                </div>
              </div>
            </div>
          </div>
        </TiltCard>

        {/* OFFICIAL PAYMENT RECEIPT & DOCUMENTATION CARD */}
        <div className="rounded-xl bg-[#061419]/90 backdrop-blur-xl border border-[#00F5B8]/20 shadow-[0_8px_32px_rgba(0,0,0,0.65)] hover:border-[#00F5B8]/35 transition-all duration-300 p-5 sm:p-6 text-[#F0FDF9] overflow-hidden relative">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#00F5B8]/15">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#00F5B8]/15 border border-[#00F5B8]/30 flex items-center justify-center text-[#00F5B8]">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#F0FDF9] font-heading flex items-center gap-2">
                  <span>Payment Receipt &amp; Records</span>
                  {registration.screenshotPath ? (
                    <span className="text-[10px] font-mono font-bold bg-[#00F5B8]/15 text-[#00F5B8] px-2 py-0.5 rounded border border-[#00F5B8]/30">
                      Receipt Attached
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono font-medium bg-[#9FB9C1]/15 text-[#9FB9C1] px-2 py-0.5 rounded border border-[#9FB9C1]/20">
                      Optional
                    </span>
                  )}
                </h3>
                <p className="text-xs text-[#9FB9C1] mt-0.5">
                  Official Kotak gateway confirmation, counter fee slip, or bank debit proof
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowScreenshotModal(true)}
              className="btn-secondary py-2 px-3 text-xs flex items-center justify-center gap-1.5 rounded-lg border border-[#00F5B8]/30 text-[#00F5B8] hover:bg-[#00F5B8]/10 hover:shadow-[0_0_16px_rgba(0,245,184,0.2)] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 self-start sm:self-auto"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{registration.screenshotPath ? 'Upload New / Updated Receipt' : 'Upload Payment Receipt'}</span>
            </button>
          </div>

          {/* Receipt Body */}
          <div className="pt-4">
            {loadingReceipt ? (
              <div className="flex items-center justify-center py-6 gap-2 text-xs text-[#9FB9C1]">
                <div className="w-4 h-4 rounded-full border-2 border-[#00F5B8] border-t-transparent animate-spin" />
                <span>Loading secure receipt preview...</span>
              </div>
            ) : receiptSignedUrl ? (
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 p-4 rounded-xl bg-[#071922]/70 border border-[#00F5B8]/20">
                {/* Clickable thumbnail with hover overlay */}
                <div 
                  onClick={() => setReceiptLightboxOpen(true)}
                  className="relative group cursor-pointer w-28 h-28 sm:w-32 sm:h-32 rounded-lg overflow-hidden bg-black/40 border border-[#00F5B8]/30 flex-shrink-0 shadow-[0_4px_16px_rgba(0,0,0,0.5)]"
                >
                  <img
                    src={receiptSignedUrl}
                    alt="Attached Payment Receipt"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                  <div className="absolute inset-0 bg-[#021713]/70 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 text-[#00F5B8] text-xs font-semibold">
                    <ZoomIn className="w-5 h-5" />
                    <span>View</span>
                  </div>
                </div>

                <div className="flex-1 text-center sm:text-left space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs text-[#00F5B8] font-semibold bg-[#00F5B8]/10 px-2.5 py-1 rounded-md border border-[#00F5B8]/20">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Receipt verified &amp; securely stored in Supabase Storage</span>
                  </div>
                  <p className="text-xs text-[#9FB9C1] leading-relaxed">
                    This receipt document is attached directly to reference ID <strong className="font-mono text-[#F0FDF9]">{registration.referenceId}</strong>. You can inspect it in high resolution or upload an updated copy anytime.
                  </p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setReceiptLightboxOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1E26] hover:bg-[#102B36] border border-[#00F5B8]/30 text-[#F0FDF9] flex items-center gap-1.5 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#00F5B8]" />
                      <span>Inspect Fullscreen</span>
                    </button>
                    <a
                      href={receiptSignedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={`Receipt-${registration.referenceId}.jpg`}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1E26] hover:bg-[#102B36] border border-[#00F5B8]/30 text-[#9FB9C1] hover:text-[#00F5B8] flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download File</span>
                    </a>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-[#071922]/50 border border-dashed border-[#00F5B8]/25 text-center sm:text-left">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#F0FDF9]">
                    No receipt or physical fee slip attached yet
                  </div>
                  <p className="text-[11px] text-[#9FB9C1] max-w-md">
                    If you paid via Kotak netbanking/UPI or received a physical fee receipt at the hostel counter, you can upload a photo here for your permanent digital record.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowScreenshotModal(true)}
                  className="px-4 py-2 rounded-lg bg-[#00F5B8]/15 hover:bg-[#00F5B8]/25 text-[#00F5B8] border border-[#00F5B8]/35 text-xs font-bold flex items-center gap-1.5 transition-all shadow-[0_0_12px_rgba(0,245,184,0.15)] flex-shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Attach Receipt Now</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ALL TEAM MEMBER PASSES (When part of group registration) */}
        {teamPasses && teamPasses.length > 1 && (
          <div className="space-y-4 pt-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[#00F5B8]/15">
              <div>
                <h2 className="text-lg font-bold text-[#F0FDF9] font-heading flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#00F5B8]" />
                  <span>All Team Passes ({teamPasses.length} participants)</span>
                </h2>
                <p className="text-xs text-[#9FB9C1] mt-0.5">
                  Every teammate has an individual Reference ID, distinct QR code, and personalized email.
                </p>
              </div>

              <button
                type="button"
                onClick={handleSendAllTeamEmails}
                disabled={isResending}
                className="btn-secondary py-2 px-3 text-xs flex items-center justify-center gap-1.5 rounded-lg border border-[#00F5B8]/30 text-[#00F5B8] hover:bg-[#00F5B8]/15 hover:shadow-[0_0_16px_rgba(0,245,184,0.2)] hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-40 transition-all duration-200"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isResending ? 'Dispatching...' : 'Resend emails to all members'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {teamPasses.map((m, idx) => {
                const isCurrent = m.scanToken === scanToken;
                const memberScanUrl = `${window.location.origin}/scan/${m.scanToken}`;
                const isSendingThis = emailSendingMap[m.scanToken];
                const isSentThis = emailSentMap[m.scanToken];

                return (
                  <div
                    key={m.id || idx}
                    className={`p-4 rounded-xl border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgba(0,0,0,0.6),0_0_20px_rgba(0,245,184,0.12)] ${
                      isCurrent
                        ? 'bg-[#071922]/90 border-[#00F5B8]/60 shadow-[0_0_24px_rgba(0,245,184,0.2)] ring-1 ring-[#00F5B8]/40'
                        : 'bg-[#061419]/75 backdrop-blur-md border-[#00F5B8]/20 hover:border-[#00F5B8]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between pb-3 border-b border-[#00F5B8]/15">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#F0FDF9]">{m.fullName}</span>
                          {idx === 0 && (
                            <span className="text-[10px] font-mono font-bold bg-[#00F5B8]/15 text-[#00F5B8] px-2 py-0.5 rounded border border-[#00F5B8]/30">
                              Team Leader
                            </span>
                          )}
                          {isCurrent && (
                            <span className="text-[10px] font-mono font-bold bg-[#38BDF8]/15 text-[#38BDF8] px-2 py-0.5 rounded border border-[#38BDF8]/30">
                              Active Ticket
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-[#00F5B8] mt-0.5 font-bold">
                          {m.referenceId}
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-[#9FB9C1] bg-[#0B1E26] px-2.5 py-1 rounded-md border border-[#00F5B8]/20">
                        {m.gender === 'Female' ? 'Girls Block' : 'Boys Block'}
                      </span>
                    </div>

                    <div className="py-3 flex flex-col sm:flex-row items-center sm:items-start gap-4">
                      <div className="p-2 bg-white rounded-lg flex-shrink-0 shadow-[0_0_16px_rgba(0,245,184,0.2)] hover:scale-105 transition-transform duration-200">
                        <QRCodeSVG value={memberScanUrl} size={90} level="M" includeMargin={false} />
                      </div>
                      <div className="flex-1 text-xs space-y-1.5 text-center sm:text-left">
                        <div className="text-[#F0FDF9] font-semibold">{m.fullName}</div>
                        <div className="text-[#9FB9C1] font-mono">{m.phone}</div>
                        <div className="text-[#5A7E88] truncate">{m.email}</div>
                        <div className="text-[11px] text-[#00F5B8] font-medium pt-1 flex items-center justify-center sm:justify-start gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isSentThis ? `Email sent to ${m.email}` : `Individual QR pass sent to ${m.email}`}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#00F5B8]/15 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(`${window.location.origin}/confirmation/${m.scanToken}`);
                          toastSuccess(`Pass link copied for ${m.fullName}!`);
                        }}
                        className="btn-secondary flex-1 py-2 px-3 text-xs flex items-center justify-center gap-1.5 rounded-lg min-w-[130px] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#00F5B8]" />
                        <span>Copy pass link</span>
                      </button>

                      <button
                        type="button"
                        disabled={isSendingThis}
                        onClick={() => handleSendTeammateEmail(m)}
                        className="btn-secondary py-2 px-3 text-xs flex items-center justify-center gap-1.5 rounded-lg text-[#00F5B8] border border-[#00F5B8]/30 hover:bg-[#00F5B8]/10 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-40 min-w-[140px] transition-all duration-200"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>{isSendingThis ? 'Sending...' : isSentThis ? 'Email Dispatched ✓' : 'Send to Email'}</span>
                      </button>

                      {!isCurrent && (
                        <Link
                          to={`/confirmation/${m.scanToken}`}
                          className="btn-primary py-2 px-4 text-xs flex items-center justify-center gap-1.5 rounded-lg font-bold hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Pass</span>
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Resend Confirmation Email Button */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <button
            onClick={handleResendEmail}
            disabled={isResending}
            className="btn-secondary w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 text-xs disabled:opacity-40 rounded-lg hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
          >
            <Send className="w-3.5 h-3.5 text-[#00F5B8]" />
            <span>{isResending ? 'Sending via SMTP...' : 'Resend confirmation email'}</span>
          </button>

          <Link
            to="/"
            className="text-xs text-[#9FB9C1] hover:text-[#00F5B8] hover:underline transition-colors"
          >
            Register another participant →
          </Link>
        </div>

        {/* RECEIPT LIGHTBOX MODAL */}
        {receiptLightboxOpen && receiptSignedUrl && (
          <div 
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
            onClick={() => setReceiptLightboxOpen(false)}
          >
            <div 
              className="relative max-w-4xl w-full max-h-[90vh] bg-[#061419] rounded-2xl border border-[#00F5B8]/40 shadow-[0_0_40px_rgba(0,245,184,0.25)] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Lightbox Header */}
              <div className="flex items-center justify-between p-4 border-b border-[#00F5B8]/20 bg-[#071922]">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#00F5B8]" />
                  <span className="text-xs sm:text-sm font-bold text-[#F0FDF9]">
                    Payment Receipt · {registration.referenceId}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={receiptSignedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-lg bg-[#0B1E26] hover:bg-[#102B36] text-[#00F5B8] border border-[#00F5B8]/30 transition-colors"
                    title="Open in new window"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setReceiptLightboxOpen(false)}
                    className="p-1.5 rounded-lg bg-[#0B1E26] hover:bg-[#AB252C]/30 text-[#9FB9C1] hover:text-[#F87171] border border-[#00F5B8]/20 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Lightbox Image Container */}
              <div className="p-4 overflow-auto flex items-center justify-center bg-black/60 max-h-[calc(90vh-120px)]">
                <img
                  src={receiptSignedUrl}
                  alt="Full Resolution Payment Receipt"
                  className="max-w-full max-h-[72vh] object-contain rounded-lg border border-[#00F5B8]/20 shadow-2xl"
                />
              </div>

              {/* Lightbox Footer */}
              <div className="p-3 bg-[#071922] border-t border-[#00F5B8]/15 flex items-center justify-between text-xs text-[#9FB9C1]">
                <span>Stored in Supabase Storage · {registration.fullName}</span>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptLightboxOpen(false);
                    setShowScreenshotModal(true);
                  }}
                  className="text-[#00F5B8] hover:underline flex items-center gap-1 font-semibold"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Different Receipt</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: POST-CONFIRMATION RECEIPT UPLOAD */}
        {showScreenshotModal && (
          <ScreenshotUpload
            scanToken={scanToken || ''}
            referenceId={registration.referenceId}
            title={registration.isPaid ? 'Upload Payment Receipt' : 'Upload Payment Proof'}
            description={
              registration.isPaid
                ? 'Upload your official Kotak payment receipt, counter fee slip, or bank transaction confirmation.'
                : 'Upload a clear screenshot of your UPI or bank payment showing the UTR / Transaction ID and amount.'
            }
            submitButtonText={registration.isPaid ? 'Upload Receipt' : 'Submit for Verification'}
            defaultNote={registration.isPaid ? 'Official payment receipt / counter fee slip' : ''}
            onClose={() => setShowScreenshotModal(false)}
            onUploadSuccess={async () => {
              await reloadRegistration();
            }}
            onSubmit={handleScreenshotSubmit}
          />
        )}
      </div>
    </div>
  );
};
