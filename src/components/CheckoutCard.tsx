import React, { useState, useEffect } from 'react';
import { LogoPlaceholder } from './LogoPlaceholder';
import { PaymentStatusBadge } from './PaymentStatusBadge';
import { CountUp } from './CountUp';
import { formatINR, formatDate } from '../lib/formatters';
import type { PublicRegistration } from '../types';
import { MEAL_PRICES } from '../types';
import { QRCodeSVG } from 'qrcode.react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  CreditCard, 
  Clock, 
  AlertCircle, 
  CheckCircle2, 
  RefreshCw, 
  Upload, 
  Calendar,
  Lock,
  ArrowRight, 
  Phone,
  Mail,
  Users,
  ExternalLink,
  Coffee,
  Sun,
  Moon,
  Sparkles,
  ShieldCheck,
  FileText
} from 'lucide-react';

interface CheckoutCardProps {
  registration: PublicRegistration;
  onPay: () => Promise<void>;
  onSimulate: (outcome: 'success' | 'failure' | 'timeout') => Promise<void>;
  onOpenScreenshotUpload: () => void;
  onRefresh: () => Promise<void>;
  isProcessing: boolean;
  simulationEnabled?: boolean;
}

export const CheckoutCard: React.FC<CheckoutCardProps> = ({
  registration,
  onPay,
  onSimulate,
  onOpenScreenshotUpload,
  onRefresh,
  isProcessing,
  simulationEnabled = true,
}) => {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const totalDuration = 30 * 60; // 30 minutes in seconds

  useEffect(() => {
    const calcRemaining = () => {
      const expires = new Date(registration.expiresAt).getTime();
      const diff = Math.max(0, Math.floor((expires - Date.now()) / 1000));
      setSecondsRemaining(diff);
    };

    calcRemaining();
    const interval = setInterval(calcRemaining, 1000);
    return () => clearInterval(interval);
  }, [registration.expiresAt]);

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const timeFormatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const isExpired = secondsRemaining <= 0 || registration.paymentStatus === 'expired';
  const isFailed = registration.paymentStatus === 'failed';
  const isUnderReview = registration.paymentStatus === 'under_review';
  const isPaid = registration.paymentStatus === 'paid' || registration.paymentStatus === 'paid_at_desk';

  // Calculations for meal breakdown
  const count = Math.max(1, registration.teamMembersCount || 1);
  const safeNights = Math.max(1, registration.nights || 1);
  const breakfastTotal = registration.meals?.breakfast ? MEAL_PRICES.breakfast * safeNights * count : 0;
  const lunchTotal = registration.meals?.lunch ? MEAL_PRICES.lunch * safeNights * count : 0;
  const dinnerTotal = registration.meals?.dinner ? MEAL_PRICES.dinner * safeNights * count : 0;
  const calculatedMealsTotal = breakfastTotal + lunchTotal + dinnerTotal;

  // SVG Circular progress
  const strokeDashoffset = totalDuration > 0
    ? 283 - (283 * Math.min(secondsRemaining, totalDuration)) / totalDuration
    : 283;

  const ringColor = minutes < 5 ? '#AB252C' : minutes < 10 ? '#F59E0B' : '#5EE5BC';

  return (
    <div className="relative w-full max-w-xl mx-auto rounded-xl bg-[#061419]/85 backdrop-blur-xl border border-[#00F5B8]/20 shadow-[0_8px_32px_rgba(0,0,0,0.65)] hover:border-[#00F5B8]/35 transition-all duration-300 p-4 sm:p-8 overflow-hidden text-[#F0FDF9] before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-[#00F5B8]/40 before:to-transparent">
      {/* Subtle Institutional Watermark */}
      <img 
        src="/ignitron-2k26-logo.png" 
        alt="" 
        aria-hidden="true" 
        className="pointer-events-none select-none absolute -right-10 -bottom-6 w-72 opacity-[0.035] object-contain" 
      />

      {/* Header with Logo & Status Badge */}
      <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-[#00F5B8]/15">
        <LogoPlaceholder size="md" showBadge={true} />
        <div className="flex items-center gap-2">
          <PaymentStatusBadge status={registration.paymentStatus} size="md" />
        </div>
      </div>

      {/* Booking Identifier & Guest info */}
      <div className="relative z-10 mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0B1E26]/90 hover:bg-[#0E242E] hover:border-[#00F5B8]/35 transition-all duration-200 p-4 rounded-xl border border-[#00F5B8]/15">
        <div>
          <div className="text-xs text-[#9FB9C1] font-medium font-sans">
            Booking reference
          </div>
          <div className="font-mono text-xl font-bold text-[#F0FDF9] tracking-wide mt-0.5">
            {registration.referenceId}
          </div>
        </div>

        <div className="sm:text-right">
          <div className="text-xs text-[#9FB9C1] font-medium font-sans">
            Guest name
          </div>
          <div className="font-semibold text-[#F0FDF9] mt-0.5 flex items-center sm:justify-end gap-1.5">
            <span>{registration.fullName}</span>
            {registration.teamMembersCount && registration.teamMembersCount > 1 && (
              <span className="text-[10px] font-mono font-bold bg-[#00F5B8]/15 text-[#00F5B8] px-1.5 py-0.5 rounded border border-[#00F5B8]/30">
                Lead
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Team / Group Notice Banner */}
      {registration.teamMembersCount && registration.teamMembersCount > 1 && (
        <div className="mt-3 p-3 rounded-lg bg-[#00F5B8]/10 border border-[#00F5B8]/30 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-[#00F5B8] font-semibold">
            <Users className="w-4 h-4" />
            <span>Team / Group Accommodation</span>
          </div>
          <span className="font-mono font-bold text-[#00F5B8]">
            {registration.teamMembersCount} Members Total
          </span>
        </div>
      )}

      {/* Stay details itemization */}
      <div className="mt-6 space-y-3">
        <div className="flex items-center justify-between text-sm text-[#9FB9C1]">
          <span className="flex items-center gap-1.5 font-medium">
            <Calendar className="w-4 h-4 text-[#00F5B8]" />
            Dates
          </span>
          <span className="font-semibold text-[#F0FDF9]">
            {formatDate(registration.checkInDate)} → {formatDate(registration.checkOutDate)}
          </span>
        </div>

        <div className="flex items-center justify-between text-sm text-[#9FB9C1]">
          <span className="font-medium">Stay Duration</span>
          <span className="font-semibold text-[#F0FDF9] font-mono">
            {registration.nights} {registration.nights === 1 ? 'night' : 'nights'} × {formatINR(registration.ratePerNight)} {registration.teamMembersCount && registration.teamMembersCount > 1 ? '/ person' : ''}
          </span>
        </div>

        {registration.teamMembersCount && registration.teamMembersCount > 1 && (
          <div className="flex items-center justify-between text-sm text-[#00F5B8] bg-[#00F5B8]/5 px-2.5 py-1.5 rounded-lg border border-[#00F5B8]/20">
            <span className="font-medium flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Team Members Included
            </span>
            <span className="font-semibold font-mono">
              {registration.teamMembersCount} participants ({formatINR((registration.nights * registration.ratePerNight) + registration.flatFee)} each)
            </span>
          </div>
        )}

        {registration.flatFee > 0 && (
          <div className="flex items-center justify-between text-sm text-[#9FB9C1]">
            <span className="font-medium">Amenities Fee</span>
            <span className="font-semibold text-[#F0FDF9] font-mono">
              {formatINR(registration.flatFee * (registration.teamMembersCount || 1))}
            </span>
          </div>
        )}

        {/* Selected Meals Itemization */}
        {registration.meals?.breakfast && (
          <div className="flex items-center justify-between text-sm text-[#9FB9C1]">
            <span className="font-medium flex items-center gap-1.5">
              <Coffee className="w-3.5 h-3.5 text-[#00F5B8]" />
              Breakfast ({formatINR(MEAL_PRICES.breakfast)}/day × {safeNights}n{count > 1 ? ` × ${count}` : ''})
            </span>
            <span className="font-semibold text-[#00F5B8] font-mono">
              +{formatINR(breakfastTotal)}
            </span>
          </div>
        )}

        {registration.meals?.lunch && (
          <div className="flex items-center justify-between text-sm text-[#9FB9C1]">
            <span className="font-medium flex items-center gap-1.5">
              <Sun className="w-3.5 h-3.5 text-[#00F5B8]" />
              Lunch ({formatINR(MEAL_PRICES.lunch)}/day × {safeNights}n{count > 1 ? ` × ${count}` : ''})
            </span>
            <span className="font-semibold text-[#00F5B8] font-mono">
              +{formatINR(lunchTotal)}
            </span>
          </div>
        )}

        {registration.meals?.dinner && (
          <div className="flex items-center justify-between text-sm text-[#9FB9C1]">
            <span className="font-medium flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-[#00F5B8]" />
              Dinner ({formatINR(MEAL_PRICES.dinner)}/day × {safeNights}n{count > 1 ? ` × ${count}` : ''})
            </span>
            <span className="font-semibold text-[#00F5B8] font-mono">
              +{formatINR(dinnerTotal)}
            </span>
          </div>
        )}

        {/* Fallback if meals object not present but mealsTotal > 0 */}
        {!registration.meals?.breakfast && !registration.meals?.lunch && !registration.meals?.dinner && registration.mealsTotal && registration.mealsTotal > 0 && (
          <div className="flex items-center justify-between text-sm text-[#9FB9C1]">
            <span className="font-medium flex items-center gap-1.5">
              <Coffee className="w-3.5 h-3.5 text-[#00F5B8]" />
              Selected Hostel Mess Meals
            </span>
            <span className="font-semibold text-[#00F5B8] font-mono">
              +{formatINR(registration.mealsTotal)}
            </span>
          </div>
        )}

        <div className="pt-4 border-t border-[#00F5B8]/15 flex items-center justify-between">
          <div>
            <span className="font-semibold text-[#F0FDF9] text-base block">Total amount to pay</span>
            {registration.teamMembersCount && registration.teamMembersCount > 1 && (
              <span className="text-[11px] text-[#9FB9C1]">
                Combined total for all {registration.teamMembersCount} team stay passes
              </span>
            )}
          </div>
          <span className="text-2xl sm:text-3xl font-bold text-[#00F5B8] font-heading tracking-tight drop-shadow-[0_0_18px_rgba(0,245,184,0.4)]">
            <CountUp value={registration.amount} isCurrency />
          </span>
        </div>
      </div>

      {/* COUNTDOWN TIMER (Only for unexpired pending status) */}
      {!isPaid && !isExpired && !isFailed && !isUnderReview && (
        <div className="mt-6 flex items-center justify-center gap-4 py-3.5 px-4 rounded-md bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-[#FCD34D]">
          <div className="relative w-10 h-10 flex items-center justify-center flex-shrink-0">
            <svg className="w-10 h-10 transform -rotate-90" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="45"
                className="stroke-[#F59E0B]/20 fill-none"
                strokeWidth="8"
              />
              <circle
                cx="50"
                cy="50"
                r="45"
                style={{ stroke: ringColor }}
                className="fill-none transition-all duration-1000 ease-linear"
                strokeWidth="8"
                strokeDasharray="283"
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
              />
            </svg>
            <Clock className="w-4 h-4 text-[#F59E0B] absolute" />
          </div>
          <div>
            <div className="text-xs font-medium text-[#FCD34D]">
              Payment session window
            </div>
            <div className="font-mono text-base sm:text-lg font-bold text-[#FDE68A]">
              {timeFormatted} <span className="text-xs font-normal text-[#F59E0B]">minutes remaining</span>
            </div>
          </div>
        </div>
      )}

      {/* PRIMARY ACTIONS & STATES */}
      <div className="mt-6">
        <AnimatePresence mode="wait">
          {/* STATE 1: PROCESSING */}
          {isProcessing ? (
            <motion.div
              key="processing"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="flex flex-col items-center justify-center py-8 text-center"
            >
              <div className="relative w-12 h-12 flex items-center justify-center">
                <div className="w-10 h-10 rounded-full border-3 border-[#5EE5BC] border-t-transparent animate-spin" />
              </div>
              <h4 className="mt-4 text-base font-bold text-[#F7FAFC] font-heading">
                Confirming your payment…
              </h4>
              <p className="mt-1 text-xs text-[#94A3B8] max-w-xs leading-relaxed">
                Communicating securely with server. Please do not close or refresh this tab.
              </p>
            </motion.div>
          ) : isPaid ? (
            /* STATE 2: SUCCESS / CONFIRMED */
            <motion.div
              key="paid"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center py-4 space-y-4"
            >
              <div className="mx-auto w-12 h-12 rounded-full bg-[#00F5B8]/15 border border-[#00F5B8]/30 flex items-center justify-center text-[#00F5B8] shadow-[0_0_20px_rgba(0,245,184,0.3)]">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#F0FDF9] font-heading">
                  Payment successfully confirmed!
                </h3>
                <p className="text-xs text-[#9FB9C1] mt-1 max-w-sm mx-auto">
                  Your accommodation booking is confirmed. Your check-in pass &amp; QR are ready.
                </p>
              </div>

              {/* View Pass & Upload Receipt Options */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <a
                  href={`/confirmation/${registration.scanToken}`}
                  className="btn-primary flex-1 py-3 px-4 rounded-xl text-center font-bold text-xs flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,245,184,0.3)] transition-all"
                >
                  <span>View check-in pass &amp; QR code</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={onOpenScreenshotUpload}
                  className="btn-secondary py-3 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 border border-[#00F5B8]/30 text-[#00F5B8] hover:bg-[#00F5B8]/10 hover:shadow-[0_0_14px_rgba(0,245,184,0.2)] transition-all"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Payment Receipt</span>
                </button>
              </div>
            </motion.div>
          ) : isUnderReview ? (
            /* STATE 3: UNDER REVIEW (PENDING) */
            <motion.div
              key="under_review"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center py-4 bg-[#F59E0B]/10 p-5 rounded-lg border border-[#F59E0B]/30"
            >
              <div className="mx-auto w-11 h-11 rounded-full bg-[#F59E0B]/20 flex items-center justify-center text-[#F59E0B] mb-3 border border-[#F59E0B]/30">
                <Clock className="w-5 h-5 animate-pulse" />
              </div>
              <div className="inline-block px-2.5 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#FCD34D] text-[10px] font-mono font-bold uppercase tracking-wider mb-2">
                Status: Verification Pending
              </div>
              <h3 className="text-base font-bold text-[#FCD34D] font-heading">
                Payment verification is in progress
              </h3>
              <p className="text-xs text-[#E2E8F0] mt-2 leading-relaxed max-w-sm mx-auto">
                Our committee will review your payment details. If your payment is successfully verified, you will receive your accommodation QR code and confirmation email. Please wait for confirmation from the committee.
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5 justify-center mt-4">
                <button
                  onClick={onRefresh}
                  className="inline-flex items-center justify-center gap-2 text-xs font-semibold text-[#0C1D18] bg-[#00F5B8] hover:bg-[#48D9AD] px-5 py-2.5 rounded-md transition-all shadow-[0_0_16px_rgba(0,245,184,0.25)]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Check verification status</span>
                </button>
                <button
                  onClick={onOpenScreenshotUpload}
                  className="btn-secondary inline-flex items-center justify-center gap-2 text-xs font-medium px-4 py-2.5 rounded-md border border-[#00F5B8]/30 text-[#00F5B8] hover:bg-[#00F5B8]/10 transition-all"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Re-upload receipt</span>
                </button>
              </div>
            </motion.div>
          ) : isFailed || isExpired ? (
            /* STATE 4: FAILED OR REJECTED */
            <motion.div
              key="failed_or_expired"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="py-4"
            >
              <div className="p-4 rounded-lg bg-[#AB252C]/15 border border-[#AB252C]/30 text-center mb-5">
                <AlertCircle className="w-7 h-7 text-[#F87171] mx-auto mb-2" />
                <h4 className="font-bold text-sm text-[#F87171] font-heading">
                  {registration.screenshotReviewReason
                    ? 'Payment verification was unsuccessful'
                    : isExpired
                    ? 'Registration session expired'
                    : 'Payment not completed'}
                </h4>
                <p className="text-xs text-[#FCA5A5] mt-1.5 max-w-sm mx-auto leading-relaxed">
                  {registration.screenshotReviewReason
                    ? `Rejection reason: ${registration.screenshotReviewReason}`
                    : 'The payment could not be confirmed within the session or was declined.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={onOpenScreenshotUpload}
                  className="w-full py-3 px-4 rounded-md bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-[0_0_16px_rgba(0,245,184,0.3)]"
                >
                  <Upload className="w-4 h-4" />
                  <span>Re-upload payment proof</span>
                </button>
                <button
                  onClick={onPay}
                  className="w-full py-3 px-4 rounded-md bg-[#132A2F] border border-[#00F5B8]/25 hover:bg-[#1C3E44] text-[#F0FDF9] font-medium text-xs transition-all"
                >
                  Try online payment again
                </button>
              </div>

              <div className="mt-4 text-center">
                <a href="/" className="text-xs text-[#94A3B8] hover:text-[#00F5B8] underline">
                  Or start a fresh registration
                </a>
              </div>
            </motion.div>
          ) : (
            /* STATE 5: PENDING (READY TO PAY) - Official Kotak Portal QR & Proof Upload */
            <motion.div key="ready_to_pay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
              {/* Mandatory Prompt Directive */}
              <div className="p-4 rounded-xl bg-[#00F5B8]/10 border border-[#00F5B8]/30 shadow-[0_0_20px_rgba(0,245,184,0.12)] flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#00F5B8]/20 border border-[#00F5B8]/40 flex items-center justify-center text-[#00F5B8] flex-shrink-0 mt-0.5">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#F0FDF9] font-heading tracking-tight">
                    Pay the calculated amount in the portal and upload the proofs
                  </h4>
                  <p className="text-xs text-[#9FB9C1] mt-1 leading-relaxed">
                    Scan the official GMIT Hostel QR code below using any UPI / banking app or open the Kotak portal. Once payment is completed, click <strong>Upload Payment Receipt / Proof</strong>.
                  </p>
                </div>
              </div>

              {/* Official GMIT Kotak Payment QR Code — Premium Institutional Card */}
              <div className="rounded-2xl bg-gradient-to-b from-[#0A1F28] to-[#061419] border border-[#00F5B8]/25 shadow-[0_12px_48px_rgba(0,0,0,0.7),0_0_32px_rgba(0,245,184,0.08)] overflow-hidden">
                {/* Card Header — Official stripe */}
                <div className="px-5 py-3 bg-gradient-to-r from-[#00F5B8]/15 via-[#00F5B8]/10 to-transparent border-b border-[#00F5B8]/20 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#00F5B8]" />
                    <span className="text-xs font-bold text-[#F0FDF9] uppercase tracking-wider">Official Payment Gateway</span>
                  </div>
                  <span className="font-mono text-[9px] uppercase font-bold px-2 py-0.5 rounded bg-[#00F5B8]/15 text-[#00F5B8] border border-[#00F5B8]/30 tracking-wider">
                    Verified
                  </span>
                </div>

                {/* QR Code Body */}
                <div className="p-6 flex flex-col items-center gap-5">
                  {/* Institution Branding */}
                  <div className="flex items-center gap-3">
                    <img
                      src="/gmu-logo.png"
                      alt="GM University"
                      className="h-8 w-auto object-contain opacity-80"
                    />
                    <div className="h-6 w-px bg-[#00F5B8]/20" />
                    <div className="text-left">
                      <div className="text-[11px] font-bold text-[#F0FDF9] leading-tight">GM Institute of Technology</div>
                      <div className="text-[9px] text-[#9FB9C1] font-medium">Hostel Fee Collection — Kotak Mahindra Bank</div>
                    </div>
                  </div>

                  {/* Clean QR Code on white card */}
                  <div className="relative group">
                    {/* Subtle glow ring */}
                    <div className="absolute -inset-2 bg-gradient-to-r from-[#00F5B8]/20 via-[#00F5B8]/10 to-[#00F5B8]/20 rounded-2xl blur-lg opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                    <div className="relative p-4 bg-white rounded-xl shadow-[0_4px_24px_rgba(0,0,0,0.5)] border border-gray-200/50">
                      <QRCodeSVG
                        value="https://erp.gmit.info/kotak/payments_gen_2.PHP"
                        size={220}
                        level="H"
                        includeMargin={false}
                        imageSettings={{
                          src: '/gmu-logo.png',
                          x: undefined,
                          y: undefined,
                          height: 32,
                          width: 32,
                          excavate: true,
                        }}
                        className="mx-auto"
                      />
                    </div>
                  </div>

                  {/* Scan instruction */}
                  <div className="text-center space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#F0FDF9] tracking-wide">
                      Scan with any UPI / Banking app to pay
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00F5B8]/10 border border-[#00F5B8]/25">
                      <Sparkles className="w-3 h-3 text-[#00F5B8]" />
                      <span className="text-xs font-mono font-bold text-[#00F5B8]">
                        Pay exact total: {formatINR(registration.amount)}
                      </span>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                    <a
                      href="https://erp.gmit.info/kotak/payments_gen_2.PHP"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary w-full sm:w-auto inline-flex items-center justify-center gap-1.5 py-2.5 px-5 text-xs font-semibold rounded-lg text-[#00F5B8] border border-[#00F5B8]/30 hover:bg-[#00F5B8]/10 hover:-translate-y-0.5 active:translate-y-0 transition-all"
                    >
                      <span>Open Kotak Portal</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Card Footer — Security notice */}
                <div className="px-5 py-2.5 bg-[#040E12]/80 border-t border-[#00F5B8]/15 flex items-center justify-center gap-2">
                  <Lock className="w-3 h-3 text-[#00F5B8]/60" />
                  <span className="text-[10px] text-[#5A7E88] font-medium">
                    Secured by Kotak Mahindra Bank · erp.gmit.info
                  </span>
                </div>
              </div>

              {/* Primary Action: Upload Receipt / Proof */}
              <button
                type="button"
                onClick={onOpenScreenshotUpload}
                disabled={isProcessing}
                className="btn-primary w-full py-3.5 px-6 font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-[0_0_24px_rgba(0,245,184,0.35)] hover:shadow-[0_0_36px_rgba(0,245,184,0.55)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] rounded-xl transition-all duration-200 group"
              >
                <Upload className="w-4 h-4 text-[#021713] transition-transform duration-200 group-hover:scale-110" />
                <span>Upload Payment Receipt / Proof</span>
                <ArrowRight className="w-4 h-4 text-[#021713] transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mandatory Golden Rule Note */}
      <div className="mt-6 pt-5 border-t border-[#00F5B8]/15 space-y-2">
        <div className="flex items-start gap-2 text-xs text-[#9FB9C1]">
          <Lock className="w-3.5 h-3.5 text-[#00F5B8] mt-0.5 flex-shrink-0" />
          <span>
            <strong className="text-[#F0FDF9]">The Golden Rule:</strong> Your accommodation is confirmed only after payment succeeds. Spot is not reserved until payment is captured.
          </span>
        </div>
      </div>

      {/* Accommodation Desk Support Footer */}
      <div className="mt-6 pt-4 border-t border-[#00F5B8]/15 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#9FB9C1]">
        <div className="flex items-center gap-2">
          <Phone className="w-3.5 h-3.5 text-[#00F5B8]" />
          <span>Desk Helpline: <a href="tel:+919980745913" className="text-[#F0FDF9] font-mono hover:text-[#00F5B8] font-semibold transition-colors">+91 99807 45913</a></span>
        </div>
        <div className="flex items-center gap-1.5">
          <Mail className="w-3.5 h-3.5 text-[#00F5B8]" />
          <a href="mailto:pavan.b.m1598@gmail.com" className="hover:text-[#00F5B8] transition-colors truncate">pavan.b.m1598@gmail.com</a>
        </div>
      </div>

      {/* TEST MODE PANEL (DEV ONLY) */}
      {simulationEnabled && !isPaid && (
        <div className="mt-6 pt-4 border-t border-dashed border-[#00F5B8]/20 bg-[#040E12]/80 -mx-6 -mb-6 p-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#F0FDF9]">
              ⚡ Test mode gateway simulator (dev only)
            </span>
            <span className="text-[10px] font-mono bg-[#061419] text-[#00F5B8] border border-[#00F5B8]/30 px-2 py-0.5 rounded-md font-medium">
              DEV_SIMULATE_PAYMENTS
            </span>
          </div>
          <p className="text-xs text-[#9FB9C1] mb-3">
            Test server-side payment state transitions without connecting external Razorpay keys:
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => onSimulate('success')}
              className="py-2.5 px-2 bg-gradient-to-r from-[#00F5B8] to-[#00C49F] hover:from-[#38FFC8] hover:to-[#00E5B3] text-[#021713] rounded-lg text-xs font-bold shadow-[0_0_12px_rgba(0,245,184,0.25)] hover:shadow-[0_0_20px_rgba(0,245,184,0.4)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] transition-all duration-200"
            >
              Simulate success
            </button>
            <button
              onClick={() => onSimulate('failure')}
              className="py-2.5 px-2 bg-[#AB252C] hover:bg-[#C9323A] text-white rounded-lg text-xs font-semibold shadow-soft hover:shadow-[0_0_16px_rgba(239,68,68,0.3)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] transition-all duration-200"
            >
              Simulate failure
            </button>
            <button
              onClick={() => onSimulate('timeout')}
              className="py-2.5 px-2 bg-[#061419] hover:bg-[#0B1E26] text-[#F0FDF9] rounded-lg text-xs font-medium shadow-soft hover:border-[#00F5B8]/40 border border-[#00F5B8]/20 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] transition-all duration-200"
            >
              Simulate timeout
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
