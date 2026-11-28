import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { BedDouble, Calendar, Clock, Mail, MapPin, Phone, ShieldCheck, Utensils } from 'lucide-react';
import { formatDate, formatINR } from '../lib/formatters';
import type { PublicRegistration } from '../types';

interface PrintablePassProps {
  registration: PublicRegistration;
  scanUrl: string;
}

export const PrintablePass: React.FC<PrintablePassProps> = ({ registration, scanUrl }) => {
  const isPaidAtDesk = registration.paymentStatus === 'paid_at_desk';
  const blockLabel = registration.gender === 'Female' ? 'Girls Hostel Block' : 'Boys Hostel Block';
  const hasMeals = Boolean(
    registration.meals?.breakfast || registration.meals?.lunch || registration.meals?.dinner
  );

  return (
    <div className="w-full max-w-[680px] mx-auto bg-white text-[#0F172A] font-sans border border-[#CBD5E1] rounded-2xl overflow-hidden print:break-inside-avoid">
      {/* A. Official Credential Header (Deep Navy with Gold & Emerald Accents) */}
      <div className="bg-[#0B1F2A] text-white px-7 py-5 border-b-[3px] border-[#059669]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/gmu-logo.png"
              alt="GM University"
              className="h-11 w-auto object-contain flex-shrink-0"
            />
            <div className="h-8 w-px bg-white/20 flex-shrink-0" />
            <div className="min-w-0">
              <img
                src="/ignitron-2k26-logo.png"
                alt="IGNITRON 2K26"
                className="h-6 w-auto object-contain"
              />
              <div className="text-[10px] uppercase tracking-[0.18em] text-[#D4AF37] font-semibold mt-1">
                GM University · Davangere
              </div>
            </div>
          </div>

          <div className="text-right flex-shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#059669]/25 border border-[#34D399]/50 text-[#A7F3D0] text-[10px] font-bold uppercase tracking-wider">
              <ShieldCheck className="w-3 h-3" />
              {isPaidAtDesk ? 'Paid at Desk' : 'Confirmed Pass'}
            </span>
            <div className="text-[11px] uppercase tracking-[0.14em] text-slate-300 font-semibold mt-1.5">
              Official Accommodation Pass
            </div>
          </div>
        </div>

        {/* Reference & Settlement Strip */}
        <div className="mt-4 pt-3.5 border-t border-white/15 flex items-end justify-between gap-4">
          <div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-300 font-medium">
              Pass Reference ID
            </div>
            <div className="font-mono text-2xl font-bold tracking-wider text-white mt-0.5">
              {registration.referenceId}
            </div>
          </div>

          <div className="text-right">
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-300 font-medium">
              Tariff Settled
            </div>
            <div className="text-xl font-bold text-[#34D399] font-mono mt-0.5">
              {formatINR(registration.amount)}
            </div>
          </div>
        </div>
      </div>

      {/* Main Credential Body */}
      <div className="relative overflow-hidden p-7 space-y-6 bg-white">
        {/* Subtle Security Watermark */}
        <img
          src="/ignitron-2k26-logo.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute right-6 bottom-6 w-56 opacity-[0.04] brightness-0 object-contain"
        />
        {/* B. QR Code & C. Participant Information */}
        <div className="relative z-10 grid grid-cols-12 gap-6 items-start">
          {/* QR Container */}
          <div className="col-span-5 flex flex-col items-center">
            <div className="p-3.5 bg-white border-2 border-[#0F172A]/15 rounded-xl flex flex-col items-center">
              <QRCodeSVG
                value={scanUrl}
                size={168}
                level="H"
                includeMargin={true}
              />
            </div>
            <div className="mt-2.5 text-center">
              <div className="font-mono text-xs font-bold tracking-wider text-[#0F172A]">
                {registration.referenceId}
              </div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#64748B] font-semibold mt-0.5">
                Scan at Reception Desk
              </div>
            </div>
          </div>

          {/* Participant Details Grid */}
          <div className="col-span-7 space-y-4">
            <div className="pb-3 border-b border-[#E2E8F0]">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#64748B] font-semibold">
                Participant Name
              </div>
              <div className="text-lg font-bold text-[#0F172A] leading-snug mt-0.5 break-words">
                {registration.fullName}
              </div>
              <div className="text-xs text-[#475569] mt-1 break-words">
                {registration.collegeOrOrganisation || 'Guest Participant'}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-3 pb-3 border-b border-[#E2E8F0]">
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#64748B] font-semibold flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#059669]" />
                  Check-in Date
                </div>
                <div className="text-xs font-bold text-[#0F172A] mt-0.5">
                  {formatDate(registration.checkInDate)}
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#64748B] font-semibold flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#059669]" />
                  Check-out Date
                </div>
                <div className="text-xs font-bold text-[#0F172A] mt-0.5">
                  {formatDate(registration.checkOutDate)}
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#64748B] font-semibold flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#059669]" />
                  Stay Duration
                </div>
                <div className="text-xs font-bold text-[#0F172A] font-mono mt-0.5">
                  {registration.nights} {registration.nights === 1 ? 'Night' : 'Nights'}
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#64748B] font-semibold">
                  Hostel Block
                </div>
                <div className="text-xs font-bold text-[#0F172A] mt-0.5">
                  {blockLabel}
                </div>
              </div>
            </div>

            {/* D. Accommodation / Room Status */}
            {registration.roomNumber ? (
              <div className="rounded-xl bg-[#ECFDF5] border border-[#059669]/40 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <BedDouble className="w-4 h-4 text-[#047857]" />
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.12em] text-[#047857] font-bold">
                      Room Allocated
                    </div>
                    <div className="text-[11px] text-[#065F46] font-medium">
                      {blockLabel}
                    </div>
                  </div>
                </div>
                <div className="font-mono text-lg font-black text-[#047857]">
                  {registration.roomNumber}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#FFFBEB] border border-[#D97706]/40 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BedDouble className="w-4 h-4 text-[#B45309]" />
                  <span className="text-xs font-bold text-[#92400E]">
                    Pending Allocation
                  </span>
                </div>
                <span className="text-[11px] font-medium text-[#B45309]">
                  Key &amp; room allotted at reception
                </span>
              </div>
            )}

            {/* Optional Mess Meals */}
            {hasMeals && (
              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-2.5 text-[11px] text-[#334155]">
                <span className="font-bold text-[#047857] uppercase tracking-wider text-[10px] inline-flex items-center gap-1 mr-2">
                  <Utensils className="w-3 h-3" />
                  Mess Meals:
                </span>
                {[
                  registration.meals?.breakfast && 'Breakfast',
                  registration.meals?.lunch && 'Lunch',
                  registration.meals?.dinner && 'Dinner',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </div>
        </div>

        {/* E. Important Instructions */}
        <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A] uppercase tracking-wider">
            <MapPin className="w-3.5 h-3.5 text-[#059669]" />
            <span>Check-In &amp; Reception Instructions</span>
          </div>
          <ul className="text-xs text-[#475569] space-y-1 leading-relaxed list-disc pl-4">
            <li>
              Reception desk opens at <strong className="text-[#0F172A]">8:00 AM</strong>. Present this QR pass along with Reference ID{' '}
              <strong className="font-mono text-[#0F172A]">{registration.referenceId}</strong> at the counter for room key allotment.
            </li>
            <li>
              Carry a valid physical <strong className="text-[#0F172A]">College ID</strong> or government photo ID for verification at check-in.
            </li>
          </ul>
          <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between text-[11px] text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="w-3 h-3 text-[#059669]" />
              <span>Desk Helpline: <strong className="font-mono text-[#0F172A]">+91 99807 45913</strong></span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Mail className="w-3 h-3 text-[#059669]" />
              <span>pavan.b.m1598@gmail.com</span>
            </span>
          </div>
        </div>
      </div>

      {/* F. Official Credential Footer */}
      <div className="bg-[#F1F5F9] border-t border-[#E2E8F0] px-7 py-3 flex items-center justify-between text-[10px] text-[#64748B]">
        <span className="font-semibold tracking-wide text-[#334155]">
          GM UNIVERSITY · IGNITRON 2K26 HOSTEL ACCOMMODATION DESK
        </span>
        <span className="font-mono">
          REF: {registration.referenceId} · TXN: {registration.transactionId || 'VERIFIED'}
        </span>
      </div>
    </div>
  );
};
