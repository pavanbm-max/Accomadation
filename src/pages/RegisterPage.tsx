import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Modal } from '../components/Modal';
import { calculateNights, formatINR } from '../lib/formatters';
import { CountUp } from '../components/CountUp';
import { 
  getPublicSettings, 
  getPublishedAnnouncements, 
  createRegistration, 
  createTeamRegistrations,
  lookupPending,
  getRegistrationPublic
} from '../lib/api';
import { useToast } from '../context/ToastContext';
import type { PublicSettings, Announcement } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  User, 
  Users,
  UserPlus,
  Trash2,
  Building, 
  ArrowRight, 
  Megaphone,
  CheckCircle2,
  Clock,
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  Calendar,
  Info
} from 'lucide-react';

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { error: toastError, success: toastSuccess } = useToast();

  const [settings, setSettings] = useState<PublicSettings>({
    per_night_fee: 200,
    flat_fee: 0,
    payments_enabled: true,
    expiry_minutes: 30,
    refund_policy_text: '',
  });

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [, setLoadingSettings] = useState(true);

  // Form State
  const today = new Date().toISOString().split('T')[0];
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const dayAfter = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female'>('Male');
  const [collegeOrOrg, setCollegeOrOrg] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [checkInDate, setCheckInDate] = useState(tomorrow);
  const [checkOutDate, setCheckOutDate] = useState(dayAfter);

  // Team Registration State
  const [isTeamMode, setIsTeamMode] = useState(false);
  const [teammates, setTeammates] = useState<Array<{
    id: string;
    fullName: string;
    phone: string;
    email: string;
    gender: 'Male' | 'Female';
    emergencyContact: string;
  }>>([]);

  const addTeammate = () => {
    setTeammates((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).substring(2, 9),
        fullName: '',
        phone: '',
        email: '',
        gender: 'Male',
        emergencyContact: '',
      },
    ]);
  };

  const updateTeammate = (index: number, field: string, value: string) => {
    setTeammates((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const removeTeammate = (index: number) => {
    setTeammates((prev) => prev.filter((_, i) => i !== index));
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [duplicatePaidError, setDuplicatePaidError] = useState<string | null>(null);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);

  // Unpaid pending registration banner
  const [unpaidPending, setUnpaidPending] = useState<{
    found: boolean;
    firstName?: string;
    referenceId?: string;
    scanToken?: string;
    expiresAt?: string;
  } | null>(null);

  // Fetch initial settings & announcements
  useEffect(() => {
    async function loadData() {
      try {
        const [s, a] = await Promise.all([
          getPublicSettings(),
          getPublishedAnnouncements(),
        ]);
        setSettings(s);
        setAnnouncements(a);
      } catch (e) {
        console.error('Failed to load settings:', e);
      } finally {
        setLoadingSettings(false);
      }
    }
    loadData();

    // Auto-detect recent active checkout/booking in this browser so returning users don't have to re-fill details
    try {
      const savedRaw = localStorage.getItem('ignitron_last_checkout');
      if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        if (saved?.scanToken) {
          getRegistrationPublic(saved.scanToken)
            .then((reg) => {
              if (reg.paymentStatus === 'pending' && new Date(reg.expiresAt).getTime() > Date.now()) {
                setUnpaidPending({
                  found: true,
                  firstName: (reg.fullName || '').split(' ')[0],
                  referenceId: reg.referenceId,
                  scanToken: reg.scanToken,
                  expiresAt: reg.expiresAt,
                });
              } else if (reg.paymentStatus === 'under_review' || reg.isPaid || reg.paymentStatus === 'paid' || reg.paymentStatus === 'paid_at_desk') {
                setUnpaidPending({
                  found: true,
                  firstName: (reg.fullName || '').split(' ')[0],
                  referenceId: reg.referenceId,
                  scanToken: reg.scanToken,
                  expiresAt: reg.expiresAt,
                });
              } else {
                localStorage.removeItem('ignitron_last_checkout');
              }
            })
            .catch(() => {});
        }
      }
    } catch {}
  }, []);

  // Compute stay duration and amounts
  const nights = calculateNights(checkInDate, checkOutDate);
  const totalMembersCount = isTeamMode ? 1 + teammates.length : 1;
  const safeNights = Math.max(0, nights);
  const baseTariff = safeNights * settings.per_night_fee * totalMembersCount;
  const flatFeeTotal = (settings.flat_fee || 0) * totalMembersCount;
  const grandTotal = baseTariff + flatFeeTotal;

  // Check for pending unpaid registration on phone / email blur
  const checkPending = async (identifier: string) => {
    if (!identifier || identifier.length < 5) return;
    try {
      const res = await lookupPending(identifier);
      if (res.found && res.scanToken) {
        setUnpaidPending(res);
      } else {
        setUnpaidPending(null);
      }
    } catch {
      // Ignore lookup error
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDuplicatePaidError(null);

    if (nights <= 0) {
      toastError('Check-out date must be after check-in date (minimum 1 night).');
      return;
    }

    if (!phone.trim() || phone.trim().length < 10) {
      toastError('Please enter a valid 10-digit mobile number for Participant 1.');
      return;
    }

    if (!email.trim() || !email.includes('@')) {
      toastError('Please enter a valid email address for Participant 1.');
      return;
    }

    // Team registration flow
    if (isTeamMode) {
      for (let i = 0; i < teammates.length; i++) {
        const tm = teammates[i];
        if (!tm.fullName.trim()) {
          toastError(`Please enter full name for Teammate #${i + 2}.`);
          return;
        }
        if (!tm.phone.trim() || tm.phone.trim().length < 10) {
          toastError(`Please enter a valid 10-digit mobile number for Teammate #${i + 2}.`);
          return;
        }
        if (!tm.email.trim() || !tm.email.includes('@')) {
          toastError(`Please enter a valid email address for Teammate #${i + 2}.`);
          return;
        }
      }

      setIsSubmitting(true);
      try {
        const allMembers = [
          {
            fullName: fullName.trim(),
            phone: phone.trim(),
            email: email.trim().toLowerCase(),
            gender,
            emergencyContact: emergencyContact.trim(),
          },
          ...teammates.map((tm) => ({
            fullName: tm.fullName.trim(),
            phone: tm.phone.trim(),
            email: tm.email.trim().toLowerCase(),
            gender: tm.gender,
            emergencyContact: tm.emergencyContact.trim(),
          })),
        ];

        const res = await createTeamRegistrations({
          checkInDate,
          checkOutDate,
          collegeOrOrganisation: collegeOrOrg.trim(),
          members: allMembers,
        });

        if (res.allRegistrations && res.allRegistrations.length > 0) {
          const passPayload = JSON.stringify(res.allRegistrations);
          res.allRegistrations.forEach((r) => {
            localStorage.setItem(`team_${r.scanToken}`, passPayload);
          });
          localStorage.setItem(`team_${res.primaryRegistration.scanToken}`, passPayload);
        }

        if (res.primaryRegistration.paymentStatus === 'paid') {
          toastSuccess(`Team accommodation registered for ${allMembers.length} participants!`);
          navigate(`/confirmation/${res.primaryRegistration.scanToken}`);
        } else {
          try {
            localStorage.setItem('ignitron_last_checkout', JSON.stringify({
              scanToken: res.primaryRegistration.scanToken,
              referenceId: res.primaryRegistration.referenceId,
            }));
          } catch {}
          navigate(`/checkout/${res.primaryRegistration.scanToken}`);
        }
      } catch (err: any) {
        console.error('Team registration error:', err);
        if (err.message && (err.message.includes('already exists') || err.message.includes('confirmed accommodation'))) {
          setDuplicatePaidError(err.message);
          setShowDuplicateModal(true);
        } else {
          toastError(err.message || 'Failed to submit team registration.');
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Individual registration flow
    setIsSubmitting(true);
    try {
      const res = await createRegistration({
        fullName,
        phone,
        email,
        gender,
        collegeOrOrganisation: collegeOrOrg,
        emergencyContact,
        checkInDate,
        checkOutDate,
      });

      if (res.paymentStatus === 'paid') {
        toastSuccess('Registration confirmed! (Exempt or zero-fee stay)');
        navigate(`/confirmation/${res.scanToken}`);
      } else {
        try {
          localStorage.setItem('ignitron_last_checkout', JSON.stringify({
            scanToken: res.scanToken,
            referenceId: res.referenceId,
          }));
        } catch {}
        navigate(`/checkout/${res.scanToken}`);
      }
    } catch (err: any) {
      console.error('Registration submission error:', err);
      if (err.message && (err.message.includes('already exists') || err.message.includes('confirmed accommodation'))) {
        setDuplicatePaidError(err.message);
        setShowDuplicateModal(true);
      } else {
        toastError(err.message || 'Failed to initiate registration.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-4rem)] flex flex-col justify-center pt-6 pb-24 lg:py-10 px-4 sm:px-6 lg:px-8 text-[#F0FDF9]">
      <div className="max-w-5xl w-full mx-auto space-y-6">

        {/* ANNOUNCEMENT BANNER */}
        {announcements.length > 0 && (
          <div className="p-3.5 px-4 rounded-2xl bg-[#061217] border border-[#00F5B8]/20 flex items-start gap-3 text-xs sm:text-sm text-[#F0FDF9]">
            <Megaphone className="w-4 h-4 text-[#00F5B8] flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-[#00F5B8] mr-2">{announcements[0].title}:</span>
              <span className="text-[#94ACB5]">{announcements[0].body}</span>
            </div>
          </div>
        )}

        {/* UNPAID PENDING RESERVATION ALERT */}
        <AnimatePresence>
          {unpaidPending && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="p-4 rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <Clock className="w-4 h-4 text-[#F59E0B] flex-shrink-0" />
                <div className="text-xs sm:text-sm text-[#FCD34D]">
                  <span className="font-semibold">Unpaid reservation found</span> ({unpaidPending.referenceId}) for{' '}
                  <span className="font-semibold">{unpaidPending.firstName}</span>.
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/checkout/${unpaidPending.scanToken}`)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#0C1D18] font-bold text-xs transition-colors"
                >
                  Resume payment
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnpaidPending(null);
                    try { localStorage.removeItem('ignitron_last_checkout'); } catch {}
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-[#FCD34D] hover:bg-[#F59E0B]/20 text-xs transition-colors"
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* UNIFIED ARCHITECTURAL BOOKING CARD */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative rounded-3xl bg-[#061015]/88 backdrop-blur-md border border-white/[0.12] shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-[#00F5B8]/45 before:to-transparent before:z-20"
        >

          {/* LEFT PANEL: THE STAY DOSSIER & ITINERARY SUMMARY (5 COLS) */}
          <div className="relative overflow-hidden lg:col-span-5 bg-[#03090C]/75 p-6 sm:p-8 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-white/10 space-y-8">
            {/* Subtle IGNITRON Watermark */}
            <img
              src="/ignitron-2k26-logo.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute -right-8 -bottom-4 w-56 opacity-[0.045] object-contain"
            />
            <div className="relative z-10 space-y-6">
              
              {/* Institution Identity Lockup */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img src="/gmu-logo.png" alt="GM University" className="h-9 w-auto object-contain" />
                    <span className="h-5 w-px bg-white/15" />
                    <img src="/ignitron-2k26-logo.png" alt="IGNITRON 2K26" className="h-6 w-auto object-contain" />
                  </div>
                  <div
                    className="w-10 h-10 rounded-xl overflow-hidden border border-[#00F5B8]/35 bg-[#03090C] shadow-[0_0_16px_rgba(0,245,184,0.18)] flex-shrink-0"
                    title="IGNITRON 2K26 Mascot"
                  >
                    <img
                      src="/celebi-mascot.jpg"
                      alt="IGNITRON 2K26 Mascot"
                      className="w-full h-full object-cover scale-110"
                    />
                  </div>
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#F0FDF9] font-heading">
                    Hostel Accommodation
                  </h1>
                  <p className="text-xs text-[#94ACB5] mt-1 leading-relaxed text-pretty">
                    Official room allotment for IGNITRON 2K26 delegates. Verified check-in pass issued upon booking.
                  </p>
                </div>
              </div>

              {/* Total Live Tariff Amount */}
              <div className="p-4 rounded-2xl bg-[#061318] border border-white/[0.08] space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#7E9DA7] uppercase tracking-wider font-medium">
                  <span>Total Payable</span>
                  <span className="text-[#00F5B8] font-sans font-semibold text-xs tracking-normal">₹{settings.per_night_fee} / night</span>
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold text-[#00F5B8] font-mono tracking-tight">
                  <CountUp value={grandTotal} isCurrency />
                </div>
                <div className="text-[11px] text-[#7E9DA7] pt-1">
                  {safeNights} night{safeNights === 1 ? '' : 's'} &bull; {totalMembersCount} guest{totalMembersCount === 1 ? '' : 's'}
                </div>
              </div>

              {/* Itinerary Specs */}
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between py-1.5 border-b border-white/[0.06] text-[#94ACB5]">
                  <span>Stay Window</span>
                  <span className="text-[#F0FDF9] font-medium font-mono tabular-nums">
                    {checkInDate} &rarr; {checkOutDate}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.06] text-[#94ACB5]">
                  <span>Duration</span>
                  <span className="text-[#F0FDF9] font-medium">
                    {safeNights} Night{safeNights === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-white/[0.06] text-[#94ACB5]">
                  <span>Block Allotment</span>
                  <span className="text-[#00F5B8] font-medium">
                    {gender === 'Male' ? 'Boys Hostel Block' : 'Girls Hostel Block'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 text-[#94ACB5]">
                  <span>Rate Scheme</span>
                  <span className="text-[#F0FDF9] font-medium">
                    {safeNights}n &times; ₹{settings.per_night_fee} &times; {totalMembersCount}p
                  </span>
                </div>
              </div>

            </div>

            {/* Helpline Footer in Dossier */}
            <div className="relative z-10 pt-4 border-t border-white/10 space-y-1.5 text-xs text-[#7E9DA7]">
              <div className="flex items-center justify-between">
                <span className="text-[#94ACB5] font-medium">Hostel Allocation Desk</span>
                <span className="font-mono text-[11px]">8AM – 10PM</span>
              </div>
              <div className="flex items-center justify-between text-[#F0FDF9]">
                <a href="tel:+919980745913" className="hover:text-[#00F5B8] transition-colors font-mono">
                  +91 99807 45913
                </a>
                <a href="mailto:pavan.b.m1598@gmail.com" className="hover:text-[#00F5B8] transition-colors text-[11px]">
                  Email desk &rarr;
                </a>
              </div>
            </div>

          </div>

          {/* RIGHT PANEL: THE SEAMLESS BOOKING FORM (7 COLS) */}
          <div className="lg:col-span-7 p-6 sm:p-8">
            <form onSubmit={handleSubmit} className="space-y-6">

              {/* Form Title & Stay Mode Pill Toggle */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#7E9DA7] uppercase tracking-wider">
                    Registration Type
                  </span>
                  <span className="text-[11px] font-mono text-[#00F5B8]">
                    ₹{settings.per_night_fee} / person / night
                  </span>
                </div>

                {/* Smooth Spring Segmented Slider */}
                <div className="grid grid-cols-2 p-1 rounded-xl bg-[#03090C]/90 border border-white/10 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsTeamMode(false);
                      setTeammates([]);
                    }}
                    className={`relative py-2 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      !isTeamMode ? 'text-[#F0FDF9] font-semibold' : 'text-[#7E9DA7] hover:text-[#F0FDF9]'
                    }`}
                  >
                    {!isTeamMode && (
                      <motion.span
                        layoutId="stayModePill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-white/10 border border-white/15 shadow-sm"
                      />
                    )}
                    <User className="w-3.5 h-3.5 text-[#00F5B8] relative z-10" />
                    <span className="relative z-10">Individual Stay</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsTeamMode(true);
                      if (teammates.length === 0) {
                        addTeammate();
                      }
                    }}
                    className={`relative py-2 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      isTeamMode ? 'text-[#F0FDF9] font-semibold' : 'text-[#7E9DA7] hover:text-[#F0FDF9]'
                    }`}
                  >
                    {isTeamMode && (
                      <motion.span
                        layoutId="stayModePill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-white/10 border border-white/15 shadow-sm"
                      />
                    )}
                    <Users className="w-3.5 h-3.5 text-[#00F5B8] relative z-10" />
                    <span className="relative z-10">Team / Group</span>
                  </button>
                </div>
              </div>

              {/* Participant 1 Fields */}
              <div className="space-y-4 pt-1">
                <div className="text-xs font-semibold text-[#7E9DA7] uppercase tracking-wider">
                  {isTeamMode ? 'Primary Contact (Participant 1)' : 'Guest Information'}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Full Name */}
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-[#F0FDF9]">
                      Full name (as per official ID) *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#7E9DA7] absolute left-3.5 top-3.5 pointer-events-none z-10" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Aravind Swaminathan"
                        className="w-full h-11 pl-10 pr-4 rounded-xl border border-white/10 bg-[#03090C] text-[#F0FDF9] placeholder:text-[#7E9DA7] focus:border-[#00F5B8] focus:ring-1 focus:ring-[#00F5B8] focus:outline-none text-sm transition-colors"
                      />
                    </div>
                  </div>

                  {/* Phone */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#F0FDF9]">
                      Mobile number *
                    </label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-xs font-semibold text-[#7E9DA7] select-none z-10">
                        +91
                      </span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onBlur={(e) => checkPending(e.target.value)}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="98401 23456"
                        className="w-full h-11 pl-12 pr-4 rounded-xl border border-white/10 bg-[#03090C] text-[#F0FDF9] placeholder:text-[#7E9DA7] focus:border-[#00F5B8] focus:ring-1 focus:ring-[#00F5B8] focus:outline-none text-sm transition-colors"
                      />
                    </div>
                  </div>

                  {/* Email */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#F0FDF9]">
                      Email address (for QR pass) *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#7E9DA7] absolute left-3.5 top-3.5 pointer-events-none z-10" />
                      <input
                        type="email"
                        required
                        value={email}
                        onBlur={(e) => checkPending(e.target.value)}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@college.ac.in"
                        className="w-full h-11 pl-10 pr-4 rounded-xl border border-white/10 bg-[#03090C] text-[#F0FDF9] placeholder:text-[#7E9DA7] focus:border-[#00F5B8] focus:ring-1 focus:ring-[#00F5B8] focus:outline-none text-sm transition-colors"
                      />
                    </div>
                  </div>

                  {/* Hostel Block (Gender) — Subtle Radio Chips */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#F0FDF9]">
                      Hostel Block *
                    </label>
                    <div className="grid grid-cols-2 gap-2 h-11">
                      <button
                        type="button"
                        onClick={() => setGender('Male')}
                        className={`h-11 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          gender === 'Male'
                            ? 'bg-[#00F5B8]/12 text-[#F0FDF9] border-[#00F5B8] font-semibold'
                            : 'bg-[#03090C] text-[#7E9DA7] border-white/10 hover:border-white/20 hover:text-[#F0FDF9]'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${gender === 'Male' ? 'bg-[#00F5B8]' : 'bg-white/20'}`} />
                        <span>Boys Block</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setGender('Female')}
                        className={`h-11 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          gender === 'Female'
                            ? 'bg-[#00F5B8]/12 text-[#F0FDF9] border-[#00F5B8] font-semibold'
                            : 'bg-[#03090C] text-[#7E9DA7] border-white/10 hover:border-white/20 hover:text-[#F0FDF9]'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${gender === 'Female' ? 'bg-[#00F5B8]' : 'bg-white/20'}`} />
                        <span>Girls Block</span>
                      </button>
                    </div>
                  </div>

                  {/* College / Organization */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#F0FDF9]">
                      College or organization *
                    </label>
                    <div className="relative">
                      <Building className="w-4 h-4 text-[#7E9DA7] absolute left-3.5 top-3.5 pointer-events-none z-10" />
                      <input
                        type="text"
                        required
                        value={collegeOrOrg}
                        onChange={(e) => setCollegeOrOrg(e.target.value)}
                        placeholder="e.g. IIT Madras"
                        className="w-full h-11 pl-10 pr-4 rounded-xl border border-white/10 bg-[#03090C] text-[#F0FDF9] placeholder:text-[#7E9DA7] focus:border-[#00F5B8] focus:ring-1 focus:ring-[#00F5B8] focus:outline-none text-sm transition-colors"
                      />
                    </div>
                  </div>

                  {/* Emergency Contact */}
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-[#F0FDF9]">
                      Emergency contact (Parent / Faculty / Guardian)
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#7E9DA7] absolute left-3.5 top-3.5 pointer-events-none z-10" />
                      <input
                        type="text"
                        value={emergencyContact}
                        onChange={(e) => setEmergencyContact(e.target.value)}
                        placeholder="Guardian name & 10-digit mobile"
                        className="w-full h-11 pl-10 pr-4 rounded-xl border border-white/10 bg-[#03090C] text-[#F0FDF9] placeholder:text-[#7E9DA7] focus:border-[#00F5B8] focus:ring-1 focus:ring-[#00F5B8] focus:outline-none text-sm transition-colors"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Stay Dates Fieldset */}
              <div className="space-y-4 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#7E9DA7] uppercase tracking-wider">
                    Dates of Stay
                  </span>
                  {safeNights > 0 && (
                    <span className="text-xs font-semibold text-[#00F5B8] font-mono">
                      {safeNights} Night{safeNights === 1 ? '' : 's'} Selected
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#F0FDF9]">Check-in Date *</label>
                    <input
                      type="date"
                      required
                      min={today}
                      value={checkInDate}
                      onChange={(e) => setCheckInDate(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-white/10 bg-[#03090C] text-[#F0FDF9] text-sm focus:border-[#00F5B8] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#F0FDF9]">Check-out Date *</label>
                    <input
                      type="date"
                      required
                      min={checkInDate || today}
                      value={checkOutDate}
                      onChange={(e) => setCheckOutDate(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-white/10 bg-[#03090C] text-[#F0FDF9] text-sm focus:border-[#00F5B8] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Teammates List (If Team Mode) */}
              {isTeamMode && (
                <div className="space-y-4 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-[#F0FDF9]">
                        Additional Teammates ({teammates.length})
                      </div>
                      <div className="text-[11px] text-[#7E9DA7]">
                        Separate digital pass and QR generated for each person.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={addTeammate}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[#00F5B8] text-xs font-semibold border border-white/10 transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>+ Add Teammate</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {teammates.map((tm, index) => (
                      <div
                        key={tm.id}
                        className="p-4 rounded-xl bg-[#03090C] border border-white/10 space-y-3 text-xs"
                      >
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                          <span className="font-bold text-[#00F5B8]">Teammate #{index + 2}</span>
                          <button
                            type="button"
                            onClick={() => removeTeammate(index)}
                            className="text-[#F87171] hover:text-[#EF4444] inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2 space-y-1">
                            <label className="text-[11px] text-[#94ACB5]">Full Name *</label>
                            <input
                              type="text"
                              required
                              value={tm.fullName}
                              onChange={(e) => updateTeammate(index, 'fullName', e.target.value)}
                              placeholder="Teammate full name"
                              className="w-full h-10 px-3 rounded-lg border border-white/10 bg-[#061015] text-[#F0FDF9] text-xs focus:border-[#00F5B8] focus:outline-none"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-[#94ACB5]">Mobile Number *</label>
                            <input
                              type="tel"
                              required
                              value={tm.phone}
                              onChange={(e) => updateTeammate(index, 'phone', e.target.value)}
                              placeholder="10-digit mobile"
                              className="w-full h-10 px-3 rounded-lg border border-white/10 bg-[#061015] text-[#F0FDF9] text-xs focus:border-[#00F5B8] focus:outline-none"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-[#94ACB5]">Email Address *</label>
                            <input
                              type="email"
                              required
                              value={tm.email}
                              onChange={(e) => updateTeammate(index, 'email', e.target.value)}
                              placeholder="teammate@college.ac.in"
                              className="w-full h-10 px-3 rounded-lg border border-white/10 bg-[#061015] text-[#F0FDF9] text-xs focus:border-[#00F5B8] focus:outline-none"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-[#94ACB5]">Hostel Block *</label>
                            <div className="grid grid-cols-2 gap-1.5 h-10">
                              <button
                                type="button"
                                onClick={() => updateTeammate(index, 'gender', 'Male')}
                                className={`h-10 px-2 rounded-lg border text-xs font-medium flex items-center justify-center transition-all ${
                                  tm.gender === 'Male'
                                    ? 'bg-[#00F5B8]/15 text-[#F0FDF9] border-[#00F5B8]'
                                    : 'bg-[#061015] text-[#7E9DA7] border-white/10'
                                }`}
                              >
                                Boys
                              </button>
                              <button
                                type="button"
                                onClick={() => updateTeammate(index, 'gender', 'Female')}
                                className={`h-10 px-2 rounded-lg border text-xs font-medium flex items-center justify-center transition-all ${
                                  tm.gender === 'Female'
                                    ? 'bg-[#00F5B8]/15 text-[#F0FDF9] border-[#00F5B8]'
                                    : 'bg-[#061015] text-[#7E9DA7] border-white/10'
                                }`}
                              >
                                Girls
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] text-[#94ACB5]">Emergency Contact</label>
                            <input
                              type="text"
                              value={tm.emergencyContact}
                              onChange={(e) => updateTeammate(index, 'emergencyContact', e.target.value)}
                              placeholder="Guardian phone"
                              className="w-full h-10 px-3 rounded-lg border border-white/10 bg-[#061015] text-[#F0FDF9] text-xs focus:border-[#00F5B8] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* DPDP Consent Checkbox */}
              <label className="flex items-start gap-2.5 pt-2 text-[11px] text-[#7E9DA7] cursor-pointer select-none leading-relaxed">
                <input
                  type="checkbox"
                  required
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-white/20 text-[#00F5B8] focus:ring-[#00F5B8] accent-[#00F5B8] cursor-pointer flex-shrink-0"
                />
                <span>
                  I consent to GM University &amp; IGNITRON 2K26 collecting my registration details for hostel room allotment and check-in pass issuance under the DPDP Act 2023.
                </span>
              </label>

              {/* Primary Action Button */}
              <div>
                <button
                  type="submit"
                  id="register-submit-btn"
                  disabled={isSubmitting || safeNights <= 0 || !consentAccepted}
                  className="w-full h-12 rounded-xl bg-[#00F5B8] hover:bg-[#1BF8C3] active:scale-[0.99] text-[#041116] font-bold text-sm flex items-center justify-center gap-2 transition-all disabled:bg-white/5 disabled:text-[#6A948C] disabled:border disabled:border-white/10 disabled:cursor-not-allowed shadow-[0_4px_24px_rgba(0,245,184,0.2)] disabled:shadow-none"
                >
                  <span>
                    {isSubmitting
                      ? 'Creating Reservation...'
                      : settings.payments_enabled
                      ? isTeamMode
                        ? `Continue to Payment (${formatINR(grandTotal)})`
                        : `Continue to Payment (${formatINR(grandTotal)})`
                      : 'Confirm Booking'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

            </form>
          </div>

        </motion.div>

        {/* REFINED BRAND FOOTER */}
        <footer className="pt-4 text-center space-y-2 text-xs text-[#7E9DA7]">
          <p>
            GM University &bull; PB Road, Davangere, Karnataka 577006 &bull; IGNITRON 2K26 Annual National Technical Fest
          </p>
          <div className="flex items-center justify-center gap-3 text-[11px]">
            <span>&copy; 2026 GM University &amp; Ignitron. All rights reserved.</span>
            <span>&bull;</span>
            <Link to="/admin/login" className="text-[#00F5B8] hover:underline">
              Staff Portal
            </Link>
          </div>
        </footer>

      </div>

      {/* STICKY MOBILE SUMMARY CTA BAR */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-[#050E13]/95 backdrop-blur-md border-t border-white/10 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#94ACB5] font-medium">
            Total ({safeNights}n &times; {totalMembersCount}p)
          </div>
          <div className="text-lg font-extrabold text-[#00F5B8] font-mono tabular-nums leading-tight">
            {formatINR(grandTotal)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            const btn = document.getElementById('register-submit-btn');
            if (btn) {
              btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
              if (!btn.hasAttribute('disabled')) btn.click();
            }
          }}
          className="h-10 px-5 rounded-xl bg-[#00F5B8] hover:bg-[#1BF8C3] active:scale-[0.98] text-[#041116] font-bold text-xs flex items-center gap-1.5 shadow-[0_0_20px_rgba(0,245,184,0.25)] transition-all"
        >
          <span>Continue</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ALREADY REGISTERED MODAL */}
      <Modal
        isOpen={showDuplicateModal}
        onClose={() => { setShowDuplicateModal(false); setDuplicatePaidError(null); }}
        title="Already Registered & Confirmed"
        maxWidth="sm"
      >
        <div className="text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#00F5B8]/15 border border-[#00F5B8]/30 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6 text-[#00F5B8]" />
          </div>
          <div>
            <p className="text-xs sm:text-sm text-[#94ACB5] leading-relaxed">
              A confirmed accommodation registration already exists for this phone or email.
            </p>
            {(() => {
              const duplicateRefId = duplicatePaidError?.match(/\(HST-[^)]+\)/)?.[0]?.replace(/[()]/g, '') || null;
              return duplicateRefId ? (
                <>
                  <div className="mt-3 p-3 rounded-xl bg-[#00F5B8]/10 border border-[#00F5B8]/30">
                    <span className="text-[11px] text-[#94ACB5]">Your Reference ID</span>
                    <div className="font-mono text-base font-bold text-[#00F5B8] mt-0.5">{duplicateRefId}</div>
                  </div>
                  <div className="space-y-2 pt-4">
                    <a
                      href={`/confirmation/${duplicateRefId}`}
                      className="w-full h-11 rounded-xl bg-[#00F5B8] hover:bg-[#1BF8C3] text-[#041116] font-bold text-xs flex items-center justify-center gap-2 transition-colors"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>View My Check-in Pass</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                    <button
                      onClick={() => { setShowDuplicateModal(false); setDuplicatePaidError(null); }}
                      className="text-xs text-[#94ACB5] hover:text-[#00F5B8] transition-colors w-full text-center py-1.5"
                    >
                      Register someone else &rarr;
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-2 pt-4">
                  <p className="text-xs text-[#94ACB5]">
                    Need to retrieve your digital check-in QR code? Contact desk staff or check your confirmation email.
                  </p>
                  <button
                    onClick={() => { setShowDuplicateModal(false); setDuplicatePaidError(null); }}
                    className="w-full h-11 rounded-xl bg-[#00F5B8] hover:bg-[#1BF8C3] text-[#041116] font-bold text-xs flex items-center justify-center gap-2 transition-colors mt-2"
                  >
                    <span>OK, Got It</span>
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      </Modal>
    </div>
  );
};
