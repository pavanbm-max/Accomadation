import React, { useState, useEffect, useMemo } from 'react';
import { PaymentStatusBadge } from '../../components/PaymentStatusBadge';
import { Modal } from '../../components/Modal';
import { CameraCaptureModal } from '../../components/CameraCaptureModal';
import { formatINR, formatDate } from '../../lib/formatters';
import { getRegistrations, reviewScreenshot, getSignedScreenshotUrl, getRegistrationImages } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import {
  extractMatchReportFromNote,
  extractDualProofPathsFromNote,
  runProofMatchingEngine,
  ProofMatchReport,
} from '../../lib/proofMatcher';
import { useToast } from '../../context/ToastContext';
import type { Registration, PaymentStatus, RegistrationImage } from '../../types';
import { 
  FileCheck, 
  CheckCircle, 
  XCircle, 
  Eye, 
  Inbox,
  Search,
  Filter,
  Camera,
  ExternalLink,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Sparkles,
  Phone,
  Mail,
  Building2,
  Calendar,
  ZoomIn,
  RefreshCw
} from 'lucide-react';

export const AdminScreenshotReviewPage: React.FC = () => {
  const { success: toastSuccess, error: toastError } = useToast();

  const [allRegistrations, setAllRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'under_review' | 'paid' | 'failed'>('under_review');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateSort, setDateSort] = useState<'desc' | 'asc'>('desc');

  // Signed URLs cache for loaded screenshots: { [storagePath]: signedUrl }
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  // Dual-proof images per registration ID
  const [regImagesMap, setRegImagesMap] = useState<Record<string, RegistrationImage[]>>({});
  // Live re-run match reports in admin session
  const [liveMatchReports, setLiveMatchReports] = useState<Record<string, ProofMatchReport>>({});
  const [matchingRegId, setMatchingRegId] = useState<string | null>(null);

  // Detect SHA-256 hash reuse across different registrations (anti-fraud check)
  const duplicateHashRegs = useMemo(() => {
    const hashToRegs: Record<string, Set<string>> = {};
    for (const [regId, imgs] of Object.entries(regImagesMap)) {
      for (const img of imgs) {
        if (img.sha256_hash) {
          if (!hashToRegs[img.sha256_hash]) hashToRegs[img.sha256_hash] = new Set();
          hashToRegs[img.sha256_hash].add(regId);
        }
      }
    }
    const flagged = new Set<string>();
    for (const regSet of Object.values(hashToRegs)) {
      if (regSet.size > 1) {
        regSet.forEach((id) => flagged.add(id));
      }
    }
    return flagged;
  }, [regImagesMap]);

  // Review Modals State
  const [activeReg, setActiveReg] = useState<Registration | null>(null);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [verifiedTxnId, setVerifiedTxnId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Lightbox Modal for Screenshot Zoom
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [lightboxTitle, setLightboxTitle] = useState('');

  // Camera Capture State
  const [cameraTargetReg, setCameraTargetReg] = useState<Registration | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      // Fetch all registrations that have a screenshot or are under review / failed / paid via screenshot
      const data = await getRegistrations();
      // Keep registrations that have a screenshot_path OR are under_review OR have review notes
      const proofSubmissions = data.filter(
        (r) => r.screenshot_path || r.payment_status === 'under_review' || (r.payment_status === 'failed' && r.screenshot_review_reason)
      );
      setAllRegistrations(proofSubmissions);

      // Pre-fetch signed URLs for registrations with screenshots, dual proofs & match reports
      const pathsToFetch: string[] = [];
      const folderDualPaths: Record<string, { receiptPath?: string; phonepePath?: string }> = {};

      await Promise.all(
        proofSubmissions.map(async (r) => {
          if (r.screenshot_path) pathsToFetch.push(r.screenshot_path);
          const { report } = extractMatchReportFromNote(r.admin_note);
          const dual = extractDualProofPathsFromNote(r.admin_note);

          if (report?.receiptPath) pathsToFetch.push(report.receiptPath);
          if (report?.phonepePath) pathsToFetch.push(report.phonepePath);
          if (dual.receiptPath) pathsToFetch.push(dual.receiptPath);
          if (dual.phonepePath) pathsToFetch.push(dual.phonepePath);

          // Storage folder listing fallback (recovers dual proofs even if registration_images insert failed)
          if (!dual.receiptPath && !report?.receiptPath && r.screenshot_path?.includes('student-uploads')) {
            try {
              const folder = `payment-proofs/student-uploads/${r.id}`;
              const { data: files } = await supabase.storage.from('accommodation-assets').list(folder);
              if (files && files.length > 0) {
                const receiptFiles = files.filter((f) => f.name.includes('_receipt')).sort((a, b) => b.name.localeCompare(a.name));
                const phonepeFiles = files.filter((f) => f.name.includes('_phonepe')).sort((a, b) => b.name.localeCompare(a.name));
                const rPath = receiptFiles[0] ? `${folder}/${receiptFiles[0].name}` : undefined;
                const pPath = phonepeFiles[0] ? `${folder}/${phonepeFiles[0].name}` : undefined;
                if (rPath) pathsToFetch.push(rPath);
                if (pPath) pathsToFetch.push(pPath);
                folderDualPaths[r.id] = { receiptPath: rPath, phonepePath: pPath };
              }
            } catch {}
          }
        })
      );

      const uniquePaths = Array.from(new Set(pathsToFetch));
      const [urlEntries, regImgEntries] = await Promise.all([
        Promise.all(
          uniquePaths.map(async (path) => {
            try {
              const url = await getSignedScreenshotUrl(path);
              return [path, url] as [string, string | null];
            } catch {
              return [path, null] as [string, string | null];
            }
          })
        ),
        Promise.all(
          proofSubmissions.map(async (r) => {
            try {
              const imgs = await getRegistrationImages(r.id);
              return [r.id, imgs] as [string, RegistrationImage[]];
            } catch {
              return [r.id, []] as [string, RegistrationImage[]];
            }
          })
        ),
      ]);

      const urlMap: Record<string, string> = {};
      for (const [path, url] of urlEntries) {
        if (url) urlMap[path] = url;
      }
      setSignedUrls(urlMap);

      const imgsMap: Record<string, RegistrationImage[]> = {};
      for (const [id, imgs] of regImgEntries) {
        if (imgs.length > 0) imgsMap[id] = imgs;
      }
      setRegImagesMap(imgsMap);

      // Auto-run Proof Matching Engine in Admin Panel for pending dual-proof submissions
      for (const r of proofSubmissions) {
        if (r.payment_status !== 'under_review') continue;
        const { report: existing } = extractMatchReportFromNote(r.admin_note);
        if (existing) continue;

        const imgs = imgsMap[r.id] || [];
        const dual = extractDualProofPathsFromNote(r.admin_note);
        const folderDual = folderDualPaths[r.id];
        const rImg = imgs.find((i) => i.image_type === 'payment_receipt' || i.storage_path.includes('_receipt'));
        const pImg = imgs.find((i) => i.image_type === 'phonepe_screenshot' || i.storage_path.includes('_phonepe'));
        const rPath = rImg?.storage_path || dual.receiptPath || folderDual?.receiptPath;
        const pPath = pImg?.storage_path || dual.phonepePath || folderDual?.phonepePath || r.screenshot_path;
        const rUrl = rImg?.signedUrl || (rPath ? urlMap[rPath] : undefined);
        const pUrl = pImg?.signedUrl || (pPath ? urlMap[pPath] : undefined);

        if (rUrl && pUrl) {
          // Ensure folder-recovered paths are also cached in liveMatchReports/regImagesMap
          if (!rImg && rPath && !imgsMap[r.id]?.some((x) => x.storage_path === rPath)) {
            imgsMap[r.id] = [
              ...(imgsMap[r.id] || []),
              {
                id: `folder-receipt-${r.id}`,
                registration_id: r.id,
                storage_bucket: 'accommodation-assets',
                storage_path: rPath,
                image_type: 'payment_receipt',
                upload_source: 'student',
                created_at: r.created_at,
                signedUrl: rUrl,
              },
            ];
            setRegImagesMap({ ...imgsMap });
          }
          runProofMatchingEngine({
            receiptImage: rUrl,
            phonepeImage: pUrl,
            receiptHash: rImg?.sha256_hash || undefined,
            phonepeHash: pImg?.sha256_hash || undefined,
            claimedTxnId: r.transaction_id || undefined,
            expectedAmount: r.amount,
          })
            .then((rep) => {
              setLiveMatchReports((prev) => ({ ...prev, [r.id]: rep }));
            })
            .catch(() => {});
        }
      }
    } catch (e: any) {
      toastError(e.message || 'Failed to load review queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Compute Dashboard Statistics
  const stats = useMemo(() => {
    let pending = 0;
    let confirmed = 0;
    let rejected = 0;

    for (const r of allRegistrations) {
      if (r.payment_status === 'under_review') pending++;
      else if (r.payment_status === 'paid' || r.payment_status === 'paid_at_desk') confirmed++;
      else if (r.payment_status === 'failed') rejected++;
    }

    return {
      pending,
      confirmed,
      rejected,
      total: allRegistrations.length,
    };
  }, [allRegistrations]);

  // Filter and sort list
  const filteredQueue = useMemo(() => {
    return allRegistrations
      .filter((reg) => {
        // Status filter
        if (statusFilter === 'under_review' && reg.payment_status !== 'under_review') return false;
        if (statusFilter === 'paid' && reg.payment_status !== 'paid' && reg.payment_status !== 'paid_at_desk') return false;
        if (statusFilter === 'failed' && reg.payment_status !== 'failed') return false;

        // Search query filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchRef = reg.reference_id?.toLowerCase().includes(q);
          const matchName = reg.full_name?.toLowerCase().includes(q);
          const matchPhone = reg.phone?.toLowerCase().includes(q);
          const matchEmail = reg.email?.toLowerCase().includes(q);
          const matchTxn = reg.transaction_id?.toLowerCase().includes(q);
          if (!matchRef && !matchName && !matchPhone && !matchEmail && !matchTxn) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const timeA = new Date(a.created_at).getTime();
        const timeB = new Date(b.created_at).getTime();
        return dateSort === 'desc' ? timeB - timeA : timeA - timeB;
      });
  }, [allRegistrations, statusFilter, searchQuery, dateSort]);

  const handleApprove = async () => {
    if (!activeReg) return;
    setIsSubmitting(true);
    try {
      await reviewScreenshot(activeReg.id, 'approve', undefined, verifiedTxnId);
      toastSuccess(`Approved ${activeReg.reference_id}. Registration confirmed and email pass queued.`);
      setShowApproveModal(false);
      setActiveReg(null);
      setVerifiedTxnId('');
      await loadData();
    } catch (e: any) {
      toastError(e.message || 'Approval failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!activeReg || !rejectReason.trim()) return;
    setIsSubmitting(true);
    try {
      await reviewScreenshot(activeReg.id, 'reject', rejectReason);
      toastSuccess(`Screenshot rejected for ${activeReg.reference_id}. Student can now re-upload.`);
      setShowRejectModal(false);
      setActiveReg(null);
      setRejectReason('');
      await loadData();
    } catch (e: any) {
      toastError(e.message || 'Rejection failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helper to determine upload source
  const getUploadSourceLabel = (reg: Registration) => {
    if (reg.screenshot_path?.includes('admin-captures') || reg.admin_note?.includes('[ADMIN]')) {
      return { label: 'Admin Camera', bg: 'bg-purple-500/10 text-purple-400 border-purple-500/25' };
    }
    if (reg.screenshot_path?.includes('staff-captures') || reg.admin_note?.includes('[STAFF]')) {
      return { label: 'Desk Staff Camera', bg: 'bg-blue-500/10 text-blue-400 border-blue-500/25' };
    }
    return { label: 'Student Upload', bg: 'bg-[#00F5B8]/10 text-[#00F5B8] border-[#00F5B8]/25' };
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto text-[#F0FDF9] pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-[#00F5B8]/20">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#00F5B8] animate-ping" />
            <span className="text-xs font-mono font-bold text-[#00F5B8] uppercase tracking-wider">
              Supabase Storage Integration
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F0FDF9] font-heading tracking-tight mt-1">
            Payment Verification Center
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Verify participant UPI debit proofs, view private WebP images via signed URLs, and confirm hostel passes.
          </p>
        </div>

        <button
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#061419] border border-[#00F5B8]/30 hover:bg-[#132A2F] text-xs font-semibold text-[#F0FDF9] transition-all self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#00F5B8] ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Dashboard Statistics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Pending Card */}
        <div 
          onClick={() => setStatusFilter('under_review')}
          className={`cursor-pointer rounded-xl p-4 transition-all border ${
            statusFilter === 'under_review'
              ? 'bg-[#F59E0B]/15 border-[#F59E0B] shadow-[0_0_20px_rgba(245,158,11,0.2)]'
              : 'bg-[#061419]/80 border-[#00F5B8]/20 hover:border-[#F59E0B]/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#94A3B8]">Pending Verification</span>
            <Clock className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#FCD34D] mt-2">
            {stats.pending}
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-1">Action required by committee</div>
        </div>

        {/* Confirmed Card */}
        <div 
          onClick={() => setStatusFilter('paid')}
          className={`cursor-pointer rounded-xl p-4 transition-all border ${
            statusFilter === 'paid'
              ? 'bg-[#00F5B8]/15 border-[#00F5B8] shadow-[0_0_20px_rgba(0,245,184,0.2)]'
              : 'bg-[#061419]/80 border-[#00F5B8]/20 hover:border-[#00F5B8]/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#94A3B8]">Confirmed Payments</span>
            <CheckCircle2 className="w-4 h-4 text-[#00F5B8]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#00F5B8] mt-2">
            {stats.confirmed}
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-1">QR passes issued & active</div>
        </div>

        {/* Rejected Card */}
        <div 
          onClick={() => setStatusFilter('failed')}
          className={`cursor-pointer rounded-xl p-4 transition-all border ${
            statusFilter === 'failed'
              ? 'bg-[#AB252C]/15 border-[#AB252C] shadow-[0_0_20px_rgba(171,37,44,0.2)]'
              : 'bg-[#061419]/80 border-[#00F5B8]/20 hover:border-[#AB252C]/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#94A3B8]">Rejected Payments</span>
            <XCircle className="w-4 h-4 text-[#F87171]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#F87171] mt-2">
            {stats.rejected}
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-1">Awaiting participant re-upload</div>
        </div>

        {/* Total Submissions Card */}
        <div 
          onClick={() => setStatusFilter('all')}
          className={`cursor-pointer rounded-xl p-4 transition-all border ${
            statusFilter === 'all'
              ? 'bg-[#132A2F] border-[#00F5B8] shadow-[0_0_20px_rgba(0,245,184,0.15)]'
              : 'bg-[#061419]/80 border-[#00F5B8]/20 hover:border-[#00F5B8]/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#94A3B8]">Total Submissions</span>
            <Layers className="w-4 h-4 text-[#00F5B8]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#F0FDF9] mt-2">
            {stats.total}
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-1">All payment proofs processed</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="rounded-xl bg-[#061419]/90 border border-[#00F5B8]/25 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        {/* Status Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {(
            [
              { id: 'under_review', label: 'Pending Review', count: stats.pending },
              { id: 'all', label: 'All Submissions', count: stats.total },
              { id: 'paid', label: 'Confirmed', count: stats.confirmed },
              { id: 'failed', label: 'Rejected', count: stats.rejected },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                statusFilter === tab.id
                  ? 'bg-[#00F5B8] text-[#0C1D18] shadow-[0_0_12px_rgba(0,245,184,0.3)]'
                  : 'bg-[#0B1518] text-[#94A3B8] hover:text-[#F0FDF9] border border-[#00F5B8]/15'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                statusFilter === tab.id ? 'bg-[#0C1D18]/30 text-[#0C1D18]' : 'bg-[#132A2F] text-[#94A3B8]'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Search & Sort Controls */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, student, UTR..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#0B1518] border border-[#00F5B8]/25 text-[#F0FDF9] placeholder:text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#00F5B8]"
            />
          </div>

          <button
            onClick={() => setDateSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0B1518] border border-[#00F5B8]/20 text-[#94A3B8] hover:text-[#F0FDF9] whitespace-nowrap flex items-center gap-1"
          >
            <Filter className="w-3 h-3 text-[#00F5B8]" />
            <span>{dateSort === 'desc' ? 'Newest first' : 'Oldest first'}</span>
          </button>
        </div>
      </div>

      {/* Main Review Grid */}
      {filteredQueue.length === 0 ? (
        <div className="rounded-xl bg-[#061419]/90 border border-[#00F5B8]/20 p-12 text-center text-[#94A3B8]">
          <Inbox className="w-12 h-12 mx-auto mb-3 opacity-40 text-[#00F5B8]" />
          <h3 className="text-base font-bold text-[#F0FDF9] font-heading tracking-tight">
            No submissions match current filters
          </h3>
          <p className="text-xs text-[#94A3B8] mt-1">
            {statusFilter === 'under_review'
              ? 'All payment screenshots have been verified by administrators.'
              : 'Try clearing your search query or selecting a different status filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredQueue.map((reg) => {
            const sourceInfo = getUploadSourceLabel(reg);
            const { cleanNote, report: storedReport } = extractMatchReportFromNote(reg.admin_note);
            const dualPaths = extractDualProofPathsFromNote(reg.admin_note);
            const matchReport = liveMatchReports[reg.id] || storedReport;
            const regImgs = regImagesMap[reg.id] || [];

            const receiptImgObj = regImgs.find((i) => i.image_type === 'payment_receipt' || i.storage_path.includes('_receipt'));
            const phonepeImgObj = regImgs.find((i) => i.image_type === 'phonepe_screenshot' || i.storage_path.includes('_phonepe'));

            const receiptUrl =
              receiptImgObj?.signedUrl ||
              (dualPaths.receiptPath ? signedUrls[dualPaths.receiptPath] : null) ||
              (matchReport?.receiptPath ? signedUrls[matchReport.receiptPath] : null);
            const phonepeUrl =
              phonepeImgObj?.signedUrl ||
              (dualPaths.phonepePath ? signedUrls[dualPaths.phonepePath] : null) ||
              (matchReport?.phonepePath ? signedUrls[matchReport.phonepePath] : null) ||
              (reg.screenshot_path ? signedUrls[reg.screenshot_path] : null);

            const handleReRunMatch = async () => {
              if (!receiptUrl || !phonepeUrl) return;
              setMatchingRegId(reg.id);
              try {
                const newReport = await runProofMatchingEngine({
                  receiptImage: receiptUrl,
                  phonepeImage: phonepeUrl,
                  receiptHash: receiptImgObj?.sha256_hash || undefined,
                  phonepeHash: phonepeImgObj?.sha256_hash || undefined,
                  claimedTxnId: reg.transaction_id || undefined,
                  expectedAmount: reg.amount,
                });
                setLiveMatchReports((prev) => ({ ...prev, [reg.id]: newReport }));
                toastSuccess(`Match engine completed: ${newReport.score}% (${newReport.verdict.replace('_', ' ')})`);
              } catch (err: any) {
                toastError(err.message || 'Failed to run match engine.');
              } finally {
                setMatchingRegId(null);
              }
            };

            return (
              <div
                key={reg.id}
                className="rounded-xl bg-[#061419]/90 border border-[#00F5B8]/25 shadow-[0_8px_32px_rgba(0,0,0,0.5)] overflow-hidden flex flex-col justify-between hover:border-[#00F5B8]/50 transition-all group"
              >
                <div>
                  {/* Card Header */}
                  <div className="p-4 border-b border-[#00F5B8]/15 bg-[#0B1518]/60 flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#00F5B8]">
                          {reg.reference_id}
                        </span>
                        <span className={`text-[10px] font-mono px-2 py-0.2 rounded-full border ${sourceInfo.bg}`}>
                          {sourceInfo.label}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#F0FDF9] font-heading mt-1">
                        {reg.full_name}
                      </h3>
                      {reg.college_or_organisation && (
                        <div className="flex items-center gap-1 text-[11px] text-[#94A3B8] mt-0.5 truncate max-w-[200px]">
                          <Building2 className="w-3 h-3 text-[#00F5B8] flex-shrink-0" />
                          <span className="truncate">{reg.college_or_organisation}</span>
                        </div>
                      )}
                    </div>
                    <PaymentStatusBadge status={reg.payment_status} size="sm" />
                  </div>

                  {/* Contact Info Row */}
                  <div className="px-4 py-2 border-b border-[#00F5B8]/10 bg-[#061419] flex items-center justify-between text-[11px] text-[#94A3B8]">
                    <span className="flex items-center gap-1">
                      <Phone className="w-3 h-3 text-[#00F5B8]" />
                      <a href={`tel:${reg.phone}`} className="hover:text-[#00F5B8]">{reg.phone}</a>
                    </span>
                    <span className="flex items-center gap-1 truncate max-w-[150px]">
                      <Mail className="w-3 h-3 text-[#00F5B8]" />
                      <a href={`mailto:${reg.email}`} className="truncate hover:text-[#00F5B8]">{reg.email}</a>
                    </span>
                  </div>

                  {/* Dual Proof Thumbnail / Preview Area */}
                  <div className="p-4 space-y-3">
                    {receiptUrl && phonepeUrl ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="relative rounded-lg bg-[#0B1518] p-1.5 border border-[#00F5B8]/20">
                          <div className="text-[10px] font-mono text-[#00F5B8] font-bold mb-1 text-center">
                            1. College Receipt
                          </div>
                          <div className="relative h-32 group/img flex items-center justify-center overflow-hidden rounded">
                            <img
                              src={receiptUrl}
                              alt="College Payment Receipt"
                              className="w-full h-full object-contain cursor-pointer transition-transform group-hover/img:scale-[1.03]"
                              onClick={() => {
                                setLightboxImageUrl(receiptUrl);
                                setLightboxTitle(`${reg.full_name} (${reg.reference_id}) — College Receipt`);
                              }}
                            />
                          </div>
                        </div>

                        <div className="relative rounded-lg bg-[#0B1518] p-1.5 border border-[#00F5B8]/20">
                          <div className="text-[10px] font-mono text-[#00F5B8] font-bold mb-1 text-center">
                            2. PhonePe / UPI
                          </div>
                          <div className="relative h-32 group/img flex items-center justify-center overflow-hidden rounded">
                            <img
                              src={phonepeUrl}
                              alt="PhonePe Payment Screenshot"
                              className="w-full h-full object-contain cursor-pointer transition-transform group-hover/img:scale-[1.03]"
                              onClick={() => {
                                setLightboxImageUrl(phonepeUrl);
                                setLightboxTitle(`${reg.full_name} (${reg.reference_id}) — PhonePe Screenshot`);
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="relative rounded-lg bg-[#0B1518] p-2 text-center border border-[#00F5B8]/20 flex flex-col items-center justify-center min-h-[160px] overflow-hidden">
                        {phonepeUrl ? (
                          <div className="relative w-full h-44 group/img flex items-center justify-center">
                            <img
                              src={phonepeUrl}
                              alt="Payment Proof"
                              className="w-full h-full object-contain rounded cursor-pointer transition-transform group-hover/img:scale-[1.02]"
                              onClick={() => {
                                setLightboxImageUrl(phonepeUrl);
                                setLightboxTitle(`${reg.full_name} (${reg.reference_id})`);
                              }}
                            />
                            <button
                              onClick={() => {
                                setLightboxImageUrl(phonepeUrl);
                                setLightboxTitle(`${reg.full_name} (${reg.reference_id})`);
                              }}
                              className="absolute bottom-2 right-2 p-1.5 rounded bg-black/80 hover:bg-black text-[#00F5B8] text-xs font-semibold flex items-center gap-1 border border-[#00F5B8]/30 shadow"
                            >
                              <ZoomIn className="w-3.5 h-3.5" />
                              <span className="text-[10px]">Inspect</span>
                            </button>
                          </div>
                        ) : reg.screenshot_path ? (
                          <div className="space-y-2 py-4">
                            <FileCheck className="w-8 h-8 text-[#00F5B8] mx-auto animate-pulse" />
                            <span className="text-xs font-mono font-medium text-[#F0FDF9] block truncate max-w-[200px]">
                              {reg.screenshot_path}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00F5B8] bg-[#00F5B8]/10 px-2.5 py-0.5 rounded-md border border-[#00F5B8]/25">
                              <Eye className="w-3 h-3" />
                              <span>Private object (loading URL...)</span>
                            </span>
                          </div>
                        ) : (
                          <div className="py-6 text-center space-y-2">
                            <span className="text-xs text-[#64748B] italic block">No proof attached yet</span>
                            <button
                              onClick={() => setCameraTargetReg(reg)}
                              className="inline-flex items-center gap-1.5 text-xs text-[#00F5B8] hover:underline bg-[#00F5B8]/10 px-3 py-1 rounded-md border border-[#00F5B8]/25"
                            >
                              <Camera className="w-3.5 h-3.5" />
                              <span>Take Desk Camera Photo</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Automated Proof Matching Engine Evidence */}
                    {(matchReport || (receiptUrl && phonepeUrl)) && (
                      <div className="rounded-lg bg-[#0B1518] border border-[#00F5B8]/25 p-3 space-y-2 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#F0FDF9] flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[#00F5B8]" />
                            <span>Proof Match Engine</span>
                          </span>
                          {matchReport ? (
                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                                matchReport.verdict === 'VERIFIED_MATCH'
                                  ? 'bg-[#00F5B8]/15 text-[#00F5B8] border-[#00F5B8]/40'
                                  : matchReport.verdict === 'MISMATCH'
                                  ? 'bg-[#AB252C]/20 text-[#F87171] border-[#AB252C]/40'
                                  : 'bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/40'
                              }`}
                            >
                              {matchReport.score}% · {matchReport.verdict.replace('_', ' ')}
                            </span>
                          ) : (
                            <button
                              onClick={handleReRunMatch}
                              disabled={matchingRegId === reg.id}
                              className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#00F5B8]/15 text-[#00F5B8] border border-[#00F5B8]/30 hover:bg-[#00F5B8]/25"
                            >
                              {matchingRegId === reg.id ? 'Matching...' : 'Run Match Engine'}
                            </button>
                          )}
                        </div>

                        {matchReport && (
                          <div className="space-y-1 pt-1 border-t border-white/5">
                            {matchReport.checks.map((chk) => (
                              <div key={chk.id} className="flex items-start justify-between gap-2 text-[10px]">
                                <span className="flex items-center gap-1.5 text-[#94A3B8]">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                      chk.status === 'pass'
                                        ? 'bg-[#00F5B8]'
                                        : chk.status === 'fail'
                                        ? 'bg-[#F87171]'
                                        : 'bg-[#F59E0B]'
                                    }`}
                                  />
                                  <span>{chk.label}</span>
                                </span>
                                <span className="font-mono text-[#F0FDF9] truncate max-w-[130px]" title={chk.evidence}>
                                  {chk.receiptValue && chk.phonepeValue
                                    ? `${chk.receiptValue} / ${chk.phonepeValue}`
                                    : chk.status.toUpperCase()}
                                </span>
                              </div>
                            ))}
                            {receiptUrl && phonepeUrl && (
                              <button
                                onClick={handleReRunMatch}
                                disabled={matchingRegId === reg.id}
                                className="text-[10px] text-[#00F5B8] hover:underline pt-1 inline-block"
                              >
                                {matchingRegId === reg.id ? 'Re-analyzing...' : '↻ Re-run Proof Match'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Booking Details */}
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#94A3B8]">Total Amount</span>
                        <span className="font-bold text-[#00F5B8] font-mono text-sm">
                          {formatINR(reg.amount)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#94A3B8]">Stay Window</span>
                        <span className="font-semibold text-[#F0FDF9]">
                          {formatDate(reg.check_in_date)} ({reg.nights} nights)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#94A3B8]">Claimed Txn / UTR</span>
                        <span className="font-mono text-[#F0FDF9] font-medium truncate max-w-[180px]">
                          {reg.transaction_id || 'Not specified by guest'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#94A3B8]">Submitted</span>
                        <span className="text-[#94A3B8] font-mono text-[11px]">
                          {new Date(reg.created_at).toLocaleString('en-IN', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>

                      {reg.screenshot_review_reason && (
                        <div className="p-2.5 rounded-lg bg-[#AB252C]/15 border border-[#AB252C]/30 text-[#FCA5A5] mt-2 text-[11px]">
                          <strong>Rejection reason:</strong> {reg.screenshot_review_reason}
                        </div>
                      )}

                      {duplicateHashRegs.has(reg.id) && (
                        <div className="p-2.5 rounded-lg bg-[#AB252C]/20 border border-[#AB252C]/40 text-[#F87171] mt-2 text-[11px] flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                          <span>Fraud Alert: This proof image (SHA-256) was also uploaded on another registration!</span>
                        </div>
                      )}

                      {cleanNote && (
                        <div className="p-2 rounded-lg bg-[#132A2F] border border-[#00F5B8]/20 text-[#00F5B8] mt-2 text-[11px] truncate">
                          <strong>Note:</strong> {cleanNote}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="p-3 border-t border-[#00F5B8]/15 bg-[#0B1518]/80 flex items-center gap-2">
                  <button
                    onClick={() => setCameraTargetReg(reg)}
                    className="p-2 rounded-lg bg-[#132A2F] hover:bg-[#1C3E44] text-[#00F5B8] border border-[#00F5B8]/25 transition-colors"
                    title="Capture live camera proof for this participant"
                  >
                    <Camera className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => {
                      const { report: stored } = extractMatchReportFromNote(reg.admin_note);
                      const activeReport = liveMatchReports[reg.id] || stored;
                      setActiveReg(reg);
                      setVerifiedTxnId(
                        activeReport?.matchedTxnId ||
                          reg.transaction_id ||
                          `UPI_VERIFIED_${Date.now()}`
                      );
                      setShowApproveModal(true);
                    }}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] font-bold text-xs shadow-[0_0_16px_rgba(0,245,184,0.25)] flex items-center justify-center gap-1.5 transition-all"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Confirm</span>
                  </button>

                  <button
                    onClick={() => {
                      setActiveReg(reg);
                      setShowRejectModal(true);
                    }}
                    className="py-2 px-3 rounded-lg bg-[#AB252C]/15 hover:bg-[#AB252C]/25 text-[#F87171] border border-[#AB252C]/30 font-medium text-xs flex items-center justify-center gap-1.5 transition-all"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* APPROVE / CONFIRM PAYMENT MODAL */}
      <Modal
        isOpen={showApproveModal}
        onClose={() => setShowApproveModal(false)}
        title="Confirm Payment Verification"
        description="Review the Proof Matching Engine evidence below. Confirming will issue their official check-in QR pass and send the automated confirmation email."
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div className="p-3 rounded-lg bg-[#00F5B8]/10 border border-[#00F5B8]/30 text-xs text-[#00F5B8] flex items-center justify-between">
            <div>
              <div className="font-bold">Student: {activeReg?.full_name} ({activeReg?.reference_id})</div>
              <div>Email: {activeReg?.email}</div>
            </div>
            <div className="text-right font-mono font-bold text-sm">
              {formatINR(activeReg?.amount || 0)}
            </div>
          </div>

          {activeReg && (() => {
            const { report: stored } = extractMatchReportFromNote(activeReg.admin_note);
            const modalDual = extractDualProofPathsFromNote(activeReg.admin_note);
            const modalReport = liveMatchReports[activeReg.id] || stored;
            const regImgs = regImagesMap[activeReg.id] || [];
            const modalReceiptUrl =
              regImgs.find((i) => i.image_type === 'payment_receipt' || i.storage_path.includes('_receipt'))?.signedUrl ||
              (modalDual.receiptPath ? signedUrls[modalDual.receiptPath] : null) ||
              (modalReport?.receiptPath ? signedUrls[modalReport.receiptPath] : null);
            const modalPhonepeUrl =
              regImgs.find((i) => i.image_type === 'phonepe_screenshot' || i.storage_path.includes('_phonepe'))?.signedUrl ||
              (modalDual.phonepePath ? signedUrls[modalDual.phonepePath] : null) ||
              (modalReport?.phonepePath ? signedUrls[modalReport.phonepePath] : null) ||
              (activeReg.screenshot_path ? signedUrls[activeReg.screenshot_path] : null);

            return (
              <div className="space-y-3">
                {(modalReceiptUrl || modalPhonepeUrl) && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {modalReceiptUrl && (
                      <div className="rounded-lg bg-[#061419] border border-[#00F5B8]/20 p-2 text-center">
                        <div className="text-[10px] font-mono text-[#00F5B8] mb-1">1. College Receipt</div>
                        <img
                          src={modalReceiptUrl}
                          alt="College Receipt"
                          className="h-28 mx-auto object-contain rounded cursor-pointer"
                          onClick={() => {
                            setLightboxImageUrl(modalReceiptUrl);
                            setLightboxTitle(`${activeReg.full_name} — College Receipt`);
                          }}
                        />
                      </div>
                    )}
                    {modalPhonepeUrl && (
                      <div className="rounded-lg bg-[#061419] border border-[#00F5B8]/20 p-2 text-center">
                        <div className="text-[10px] font-mono text-[#00F5B8] mb-1">2. PhonePe / UPI</div>
                        <img
                          src={modalPhonepeUrl}
                          alt="PhonePe Screenshot"
                          className="h-28 mx-auto object-contain rounded cursor-pointer"
                          onClick={() => {
                            setLightboxImageUrl(modalPhonepeUrl);
                            setLightboxTitle(`${activeReg.full_name} — PhonePe Screenshot`);
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {modalReport && (
                  <div className="rounded-lg bg-[#061419] border border-[#00F5B8]/25 p-3 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#F0FDF9] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#00F5B8]" />
                        <span>Proof Matching Engine Report (Tesseract OCR + SHA-256)</span>
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                          modalReport.verdict === 'VERIFIED_MATCH'
                            ? 'bg-[#00F5B8]/15 text-[#00F5B8] border-[#00F5B8]/40'
                            : modalReport.verdict === 'MISMATCH'
                            ? 'bg-[#AB252C]/20 text-[#F87171] border-[#AB252C]/40'
                            : 'bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/40'
                        }`}
                      >
                        {modalReport.score}% · {modalReport.verdict.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#94A3B8]">{modalReport.summary}</p>
                    <div className="space-y-1 pt-1 border-t border-white/5">
                      {modalReport.checks.map((chk) => (
                        <div key={chk.id} className="flex items-start justify-between gap-2 text-[10px]">
                          <span className="text-[#94A3B8]">
                            <strong className="text-[#F0FDF9]">{chk.label}:</strong> {chk.evidence}
                          </span>
                          {(chk.receiptValue || chk.phonepeValue) && (
                            <span className="font-mono text-[#00F5B8] flex-shrink-0">
                              R:{chk.receiptValue || '-'} | P:{chk.phonepeValue || '-'}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div>
            <label className="block text-xs font-semibold text-[#F0FDF9] mb-1">
              Confirmed Bank UTR / Transaction Reference ID *
            </label>
            <input
              type="text"
              required
              value={verifiedTxnId}
              onChange={(e) => setVerifiedTxnId(e.target.value)}
              placeholder="e.g. 984019283120"
              className="w-full text-xs font-mono p-2.5 rounded-lg border border-[#00F5B8]/30 bg-[#061419] text-[#F0FDF9] placeholder:text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#00F5B8]"
            />
            <span className="text-[10px] text-[#94A3B8] mt-1 block">
              This UTR will be recorded in the database audit log and sent in the confirmation email with their QR pass.
            </span>
          </div>

          <div className="pt-2 flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowApproveModal(false)}
              className="py-2 px-4 rounded-lg text-xs font-medium bg-[#132A2F] text-[#94A3B8] hover:text-[#F0FDF9]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApprove}
              disabled={isSubmitting || !verifiedTxnId.trim()}
              className="py-2.5 px-5 rounded-lg text-xs font-bold bg-[#00F5B8] hover:bg-[#48D9AD] text-[#0C1D18] shadow-[0_0_20px_rgba(0,245,184,0.3)] disabled:opacity-50 transition-colors"
            >
              {isSubmitting ? 'Confirming & Sending QR Email...' : 'Approve & Send QR Pass Email'}
            </button>
          </div>
        </div>
      </Modal>

      {/* REJECT PAYMENT MODAL */}
      <Modal
        isOpen={showRejectModal}
        onClose={() => setShowRejectModal(false)}
        title="Reject Payment Screenshot"
        description="The student will be prompted on their dashboard with your rejection reason to re-upload clear proof. No confirmation email or QR pass will be issued."
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-3 rounded-lg bg-[#AB252C]/10 border border-[#AB252C]/30 text-xs text-[#F87171]">
            <div className="font-bold">Student: {activeReg?.full_name} ({activeReg?.reference_id})</div>
            <div>Amount: {formatINR(activeReg?.amount || 0)}</div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#F0FDF9] mb-1">
              Rejection reason (displayed directly to student) *
            </label>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Transaction UTR does not appear in bank account statement. Amount was not credited."
              className="w-full text-xs p-2.5 rounded-lg border border-[#AB252C]/40 bg-[#061419] text-[#F0FDF9] placeholder:text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#AB252C]"
            />
          </div>

          <div className="pt-2 flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowRejectModal(false)}
              className="py-2 px-4 rounded-lg text-xs font-medium bg-[#132A2F] text-[#94A3B8] hover:text-[#F0FDF9]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleReject}
              disabled={isSubmitting || !rejectReason.trim()}
              className="py-2.5 px-5 rounded-lg text-xs font-bold bg-[#AB252C] hover:bg-[#C9323A] text-white shadow-soft disabled:opacity-50 transition-colors"
            >
              {isSubmitting ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </div>
        </div>
      </Modal>

      {/* LIGHTBOX MODAL FOR SCREENSHOT ZOOM */}
      {lightboxImageUrl && (
        <div 
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md cursor-zoom-out"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90vh] bg-[#061419] rounded-xl border border-[#00F5B8]/40 shadow-2xl p-4 flex flex-col items-center cursor-default"
          >
            <div className="w-full flex items-center justify-between pb-3 border-b border-[#00F5B8]/20">
              <span className="text-xs font-mono font-bold text-[#00F5B8]">{lightboxTitle}</span>
              <button
                onClick={() => setLightboxImageUrl(null)}
                className="p-1 rounded text-[#94A3B8] hover:text-white"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-3 overflow-auto max-h-[75vh] w-full flex items-center justify-center">
              <img
                src={lightboxImageUrl}
                alt="High-Res Payment Screenshot"
                className="max-h-[72vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* CAMERA CAPTURE MODAL */}
      {cameraTargetReg && (
        <CameraCaptureModal
          isOpen={Boolean(cameraTargetReg)}
          registrationId={cameraTargetReg.id}
          referenceId={cameraTargetReg.reference_id}
          studentName={cameraTargetReg.full_name}
          scanToken={cameraTargetReg.scan_token}
          userRole="admin"
          onClose={() => setCameraTargetReg(null)}
          onUploadComplete={() => {
            toastSuccess(`Payment proof captured for ${cameraTargetReg.full_name}`);
            setCameraTargetReg(null);
            loadData();
          }}
        />
      )}
    </div>
  );
};
