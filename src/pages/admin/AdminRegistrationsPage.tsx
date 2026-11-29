import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, Column } from '../../components/DataTable';
import { PaymentStatusBadge } from '../../components/PaymentStatusBadge';
import { PaymentDetailsPanel } from '../../components/PaymentDetailsPanel';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { formatINR, formatDate } from '../../lib/formatters';
import { 
  getRegistrations, 
  markPaidAtDesk, 
  deleteRegistration,
  updateRegistration,
  createAdminRegistration,
  toggleCheckIn,
  allotRoom,
  extractRoomNumber
} from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { Registration, PaymentStatus } from '../../types';
import { CameraCaptureModal } from '../../components/CameraCaptureModal';
import { 
  UserPlus, 
  Eye, 
  FileSpreadsheet,
  Upload,
  Download,
  AlertCircle,
  CheckCircle2,
  Edit3,
  Trash2,
  RefreshCw,
  UserCheck,
  Camera
} from 'lucide-react';
import {
  parseRegistrationsCsv,
  downloadSampleRegistrationsCsv,
  type CsvParseResult,
} from '../../lib/csvImport';

export const AdminRegistrationsPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();

  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Drawer state
  const [selectedReg, setSelectedReg] = useState<Registration | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Delete modal state
  const [regToDelete, setRegToDelete] = useState<Registration | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Camera capture state
  const [cameraTargetReg, setCameraTargetReg] = useState<Registration | null>(null);

  // Manual creation form state
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const dayAfter = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualFullName, setManualFullName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualCollege, setManualCollege] = useState('');
  const [manualGender, setManualGender] = useState('Male');
  const [manualEmergency, setManualEmergency] = useState('');
  const [manualRoomNumber, setManualRoomNumber] = useState('');
  const [manualCheckIn, setManualCheckIn] = useState(tomorrow);
  const [manualCheckOut, setManualCheckOut] = useState(dayAfter);
  const [manualStatus, setManualStatus] = useState<PaymentStatus>('paid_at_desk');
  const [manualPaymentMethod, setManualPaymentMethod] = useState('cash_desk');
  const [manualCustomAmount, setManualCustomAmount] = useState('');
  const [manualAdminNote, setManualAdminNote] = useState('');
  const [manualSubmitting, setManualSubmitting] = useState(false);

  // CSV Import state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [csvFileName, setCsvFileName] = useState('');
  const [csvParseResult, setCsvParseResult] = useState<CsvParseResult | null>(null);
  const [isImportingCsv, setIsImportingCsv] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [importFailures, setImportFailures] = useState<Array<{ rowNumber: number; message: string }>>([]);

  // Edit form state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [regToEdit, setRegToEdit] = useState<Registration | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editGender, setEditGender] = useState('Male');
  const [editCollege, setEditCollege] = useState('');
  const [editEmergency, setEditEmergency] = useState('');
  const [editRoomNumber, setEditRoomNumber] = useState('');
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editAmount, setEditAmount] = useState<number>(0);
  const [editStatus, setEditStatus] = useState<PaymentStatus>('paid');
  const [editPaymentMethod, setEditPaymentMethod] = useState('');
  const [editTransactionId, setEditTransactionId] = useState('');
  const [editAdminNote, setEditAdminNote] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await getRegistrations({
        status: selectedStatus,
        search: searchQuery,
      });
      setRegistrations(data);
    } catch (err: any) {
      toastError(err.message || 'Failed to load registrations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedStatus, searchQuery]);

  // CSV Export (UTF-8 BOM Blob for Excel, expands team members & includes origin)
  const handleExportCSV = async () => {
    if (registrations.length === 0) {
      toastError('No records to export.');
      return;
    }

    // Ensure all teammates in any exported TeamBatch are included, even if search/filter matched only the Team Lead
    let exportList = [...registrations];
    try {
      const batchIds = new Set<string>();
      for (const r of registrations) {
        const m = r.admin_note?.match(/\[TeamBatch:([^\]]+)\]/);
        if (m?.[1]) batchIds.add(m[1]);
      }

      if (batchIds.size > 0) {
        const allRegs = await getRegistrations({ status: 'all' });
        const existingIds = new Set(exportList.map((r) => r.id));
        for (const r of allRegs) {
          const m = r.admin_note?.match(/\[TeamBatch:([^\]]+)\]/);
          if (m?.[1] && batchIds.has(m[1]) && !existingIds.has(r.id)) {
            exportList.push(r);
            existingIds.add(r.id);
          }
        }
      }
    } catch {
      // Fallback to current list if full fetch fails
    }

    const csvEscape = (val: unknown): string => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };

    const parseMealsLabel = (note?: string | null): string => {
      const m = note?.match(/\[Meals:B=([01]),L=([01]),D=([01])\]/);
      if (!m) return '';
      return [m[1] === '1' && 'Breakfast', m[2] === '1' && 'Lunch', m[3] === '1' && 'Dinner']
        .filter(Boolean)
        .join(' / ');
    };

    const headers = [
      'Reference ID',
      'Booking Type',
      'Team Batch ID',
      'Full Name',
      'Phone',
      'Email',
      'Coming From (College / Organisation)',
      'Gender',
      'Room Number',
      'Mess Meals',
      'Emergency Contact',
      'Check-in Date',
      'Check-out Date',
      'Nights',
      'Amount (INR)',
      'Payment Status',
      'Payment Method',
      'Transaction ID',
      'Paid Timestamp',
      'Checked-in Timestamp',
      'Admin Note',
      'Created At',
    ];

    const rows = exportList.map((r) => {
      const batchMatch = r.admin_note?.match(/\[TeamBatch:([^\]]+)\]/);
      const batchId = batchMatch?.[1] || '';
      const isTeam = Boolean(batchId);
      const isLead = isTeam && /\[TeamLead\]|Leader/i.test(r.admin_note || '');
      const bookingType = isTeam ? (isLead ? 'Team Lead' : 'Team Member') : 'Individual';

      return [
        csvEscape(r.reference_id),
        csvEscape(bookingType),
        csvEscape(batchId),
        csvEscape(r.full_name),
        csvEscape(r.phone),
        csvEscape(r.email),
        csvEscape(r.college_or_organisation || ''),
        csvEscape(r.gender || ''),
        csvEscape(r.room_number || extractRoomNumber(r.admin_note) || ''),
        csvEscape(parseMealsLabel(r.admin_note)),
        csvEscape(r.emergency_contact || ''),
        csvEscape(r.check_in_date),
        csvEscape(r.check_out_date),
        csvEscape(r.nights),
        csvEscape(r.amount),
        csvEscape(r.payment_status),
        csvEscape(r.payment_method || ''),
        csvEscape(r.transaction_id || ''),
        csvEscape(r.paid_at || ''),
        csvEscape(r.checked_in_at || ''),
        csvEscape(r.admin_note || ''),
        csvEscape(r.created_at),
      ].join(',');
    });

    const csvString = [headers.map(csvEscape).join(','), ...rows].join('\r\n');
    const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ignitron_hostel_registrations_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toastSuccess(`Exported ${exportList.length} registration(s) to CSV.`);
  };

  const handleOpenDrawer = (reg: Registration) => {
    setSelectedReg(reg);
    setIsDrawerOpen(true);
  };

  const handleMarkPaidAtDesk = async (id: string, note: string, receipt?: string) => {
    try {
      await markPaidAtDesk(id, note, receipt);
      toastSuccess('Registration marked as paid at desk.');
      loadData();
      setIsDrawerOpen(false);
    } catch (e: any) {
      toastError(e.message || 'Failed to record desk payment.');
    }
  };

  const handleToggleCheckIn = async (id: string, currentlyCheckedIn: boolean) => {
    try {
      await toggleCheckIn(id, !currentlyCheckedIn);
      toastSuccess(!currentlyCheckedIn ? 'Guest marked as checked in.' : 'Check-in status removed.');
      loadData();
      if (selectedReg && selectedReg.id === id) {
        setSelectedReg((prev) => prev ? {
          ...prev,
          checked_in_at: !currentlyCheckedIn ? new Date().toISOString() : null
        } : null);
      }
    } catch (e: any) {
      toastError(e.message || 'Failed to update check-in state.');
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (reg: Registration) => {
    setRegToEdit(reg);
    setEditFullName(reg.full_name);
    setEditPhone(reg.phone);
    setEditEmail(reg.email);
    setEditGender(reg.gender || 'Male');
    setEditCollege(reg.college_or_organisation || '');
    setEditEmergency(reg.emergency_contact || '');
    setEditRoomNumber(reg.room_number || extractRoomNumber(reg.admin_note) || '');
    setEditCheckIn(reg.check_in_date);
    setEditCheckOut(reg.check_out_date);
    setEditAmount(reg.amount);
    setEditStatus(reg.payment_status);
    setEditPaymentMethod(reg.payment_method || '');
    setEditTransactionId(reg.transaction_id || '');
    setEditAdminNote(reg.admin_note || '');
    setIsEditModalOpen(true);
  };

  // Save Edit
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regToEdit) return;

    setEditSubmitting(true);
    try {
      const checkIn = new Date(editCheckIn);
      const checkOut = new Date(editCheckOut);
      const nights = Math.max(1, Math.ceil((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)));

      const isPaid = editStatus === 'paid' || editStatus === 'paid_at_desk';
      const paidAt = isPaid ? (regToEdit.paid_at || new Date().toISOString()) : null;

      await updateRegistration(regToEdit.id, {
        full_name: editFullName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim().toLowerCase(),
        gender: editGender,
        college_or_organisation: editCollege.trim(),
        emergency_contact: editEmergency.trim(),
        room_number: editRoomNumber.trim() || null,
        check_in_date: editCheckIn,
        check_out_date: editCheckOut,
        nights,
        amount: Number(editAmount),
        payment_status: editStatus,
        payment_method: editPaymentMethod.trim() || null,
        transaction_id: editTransactionId.trim() || null,
        paid_at: paidAt,
        admin_note: editAdminNote.trim() || null,
      });

      toastSuccess(`Registration ${regToEdit.reference_id} updated.`);
      setIsEditModalOpen(false);
      setRegToEdit(null);
      loadData();
    } catch (e: any) {
      toastError(e.message || 'Failed to update registration.');
    } finally {
      setEditSubmitting(false);
    }
  };

  // Confirm Delete
  const handleDeleteConfirm = async () => {
    if (!regToDelete) return;
    setIsDeleting(true);
    try {
      await deleteRegistration(regToDelete.id);
      toastSuccess(`Registration ${regToDelete.reference_id} deleted successfully.`);
      setRegToDelete(null);
      if (selectedReg?.id === regToDelete.id) {
        setIsDrawerOpen(false);
        setSelectedReg(null);
      }
      loadData();
    } catch (e: any) {
      toastError(e.message || 'Failed to delete registration.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Create Manual Registration
  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualSubmitting(true);
    try {
      const res = await createAdminRegistration({
        fullName: manualFullName,
        phone: manualPhone,
        email: manualEmail,
        collegeOrOrganisation: manualCollege,
        gender: manualGender,
        emergencyContact: manualEmergency,
        roomNumber: manualRoomNumber.trim() || undefined,
        checkInDate: manualCheckIn,
        checkOutDate: manualCheckOut,
        paymentStatus: manualStatus,
        paymentMethod: manualPaymentMethod,
        customAmount: manualCustomAmount ? Number(manualCustomAmount) : undefined,
        adminNote: manualAdminNote,
      });

      toastSuccess(`Registration ${res.reference_id} created successfully.`);
      setIsManualModalOpen(false);
      // Reset form
      setManualFullName('');
      setManualPhone('');
      setManualEmail('');
      setManualCollege('');
      setManualEmergency('');
      setManualRoomNumber('');
      setManualAdminNote('');
      setManualCustomAmount('');
      loadData();
    } catch (e: any) {
      toastError(e.message || 'Failed to create registration.');
    } finally {
      setManualSubmitting(false);
    }
  };

  // CSV Import Handlers
  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    setImportFailures([]);
    try {
      const text = await file.text();
      const parsed = parseRegistrationsCsv(text, tomorrow, dayAfter);
      setCsvParseResult(parsed);
    } catch (err: any) {
      toastError(err.message || 'Could not read CSV file.');
      setCsvParseResult(null);
    }
  };

  const handleImportCsvSubmit = async () => {
    if (!csvParseResult || csvParseResult.validRows.length === 0) return;

    setIsImportingCsv(true);
    setImportFailures([]);
    const total = csvParseResult.validRows.length;
    setImportProgress({ done: 0, total });

    let successCount = 0;
    const failures: Array<{ rowNumber: number; message: string }> = [];

    for (let i = 0; i < total; i++) {
      const row = csvParseResult.validRows[i];
      try {
        await createAdminRegistration({
          fullName: row.fullName,
          phone: row.phone,
          email: row.email,
          gender: row.gender,
          collegeOrOrganisation: row.collegeOrOrganisation,
          emergencyContact: row.emergencyContact,
          roomNumber: row.roomNumber,
          checkInDate: row.checkInDate,
          checkOutDate: row.checkOutDate,
          paymentStatus: row.paymentStatus,
          paymentMethod: row.paymentMethod,
          transactionId: row.transactionId,
          customAmount: row.customAmount,
          adminNote: row.adminNote,
        });
        successCount++;
      } catch (err: any) {
        failures.push({
          rowNumber: row.rowNumber,
          message: `${row.fullName}: ${err?.message || 'Failed to create'}`,
        });
      }
      setImportProgress({ done: i + 1, total });
    }

    setIsImportingCsv(false);
    setImportFailures(failures);

    if (successCount > 0) {
      toastSuccess(`Imported ${successCount} of ${total} registration(s) successfully.`);
      loadData();
    }
    if (failures.length === 0) {
      setIsImportModalOpen(false);
      setCsvParseResult(null);
      setCsvFileName('');
    } else {
      toastError(`${failures.length} row(s) failed during import. Review details below.`);
    }
  };

  // Allot Room & Notify User
  const handleAllotRoom = async (id: string, room: string, notifyUser: boolean) => {
    try {
      await allotRoom(id, room, notifyUser);
      toastSuccess(
        notifyUser
          ? `Room ${room} allotted and email dispatched to participant!`
          : `Room ${room} allotted successfully.`
      );
      loadData();
      if (selectedReg && selectedReg.id === id) {
        setSelectedReg((prev) =>
          prev
            ? {
                ...prev,
                room_number: room,
                admin_note: prev.admin_note ? `${prev.admin_note}\n[Room: ${room}]` : `[Room: ${room}]`,
              }
            : null
        );
      }
    } catch (e: any) {
      toastError(e.message || 'Failed to allot room.');
    }
  };

  // Table columns definition
  const columns: Column<Registration>[] = [
    {
      key: 'reference_id',
      header: 'Reference ID',
      render: (r) => (
        <span className="font-mono font-bold text-[#5EE5BC]">
          {r.reference_id}
        </span>
      ),
    },
    {
      key: 'full_name',
      header: 'Participant',
      render: (r) => (
        <div>
          <div className="font-semibold text-[#F7FAFC] flex items-center gap-1.5">
            <span>{r.full_name}</span>
            {r.gender && (
              <span className="text-[10px] text-[#94A3B8] font-normal">({r.gender[0]})</span>
            )}
          </div>
          <div className="text-[11px] text-[#94A3B8] font-mono">{r.phone}</div>
          {r.college_or_organisation && (
            <div className="text-[10px] text-[#64748B] truncate max-w-[160px]">
              {r.college_or_organisation}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'room',
      header: 'Room',
      render: (r) => {
        const room = r.room_number || extractRoomNumber(r.admin_note);
        return room ? (
          <span className="font-mono text-xs font-bold text-[#5EE5BC] bg-[#5EE5BC]/10 px-2 py-0.5 rounded border border-[#5EE5BC]/30">
            {room}
          </span>
        ) : (
          <span className="text-xs text-[#64748B] italic">Unallotted</span>
        );
      },
    },
    {
      key: 'stay',
      header: 'Stay Window',
      render: (r) => (
        <div className="text-xs">
          <div className="font-medium text-[#F7FAFC]">{formatDate(r.check_in_date)} → {formatDate(r.check_out_date)}</div>
          <div className="text-[#94A3B8] font-mono">{r.nights} night(s)</div>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount (₹)',
      render: (r) => (
        <span className="font-mono font-semibold text-[#F7FAFC]">
          {formatINR(r.amount)}
        </span>
      ),
    },
    {
      key: 'payment_status',
      header: 'Payment Status',
      render: (r) => (
        <div className="flex items-center gap-2">
          <PaymentStatusBadge status={r.payment_status} size="sm" />
          {isAdmin && (r.payment_status === 'under_review' || r.screenshot_path) && (
            <Link
              to="/admin/screenshots"
              onClick={(e) => e.stopPropagation()}
              className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#00F5B8]/15 text-[#00F5B8] border border-[#00F5B8]/30 hover:bg-[#00F5B8]/25 whitespace-nowrap"
            >
              Verify Proofs →
            </Link>
          )}
        </div>
      ),
    },
    {
      key: 'check_in',
      header: 'Check-in State',
      render: (r) =>
        r.checked_in_at ? (
          <span className="inline-flex items-center gap-1 text-xs text-[#5EE5BC] font-medium">
            <UserCheck className="w-3.5 h-3.5" />
            <span>In</span>
          </span>
        ) : (
          <span className="text-xs text-[#94A3B8]">Not checked in</span>
        ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto text-[#F7FAFC]">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#00F5B8]/15">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F7FAFC] font-heading tracking-tight">
            Hostel registrations &amp; allotments
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Create, edit, delete, inspect participant bookings, and manage reception check-ins.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin && (
            <Link
              to="/admin/screenshots"
              className="btn-secondary inline-flex items-center gap-1.5 py-2 px-3.5 text-xs font-semibold rounded-md border border-[#00F5B8]/30 text-[#00F5B8]"
            >
              <span>Payment Approvals</span>
              {registrations.filter((r) => r.payment_status === 'under_review').length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#F59E0B] text-[#0C1D18] text-[10px] font-mono font-bold">
                  {registrations.filter((r) => r.payment_status === 'under_review').length}
                </span>
              )}
            </Link>
          )}
          {isAdmin && (
            <>
              <button
                onClick={() => setIsManualModalOpen(true)}
                className="btn-primary inline-flex items-center gap-1.5 py-2 px-3.5 text-xs font-semibold rounded-md"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add registration</span>
              </button>

              <button
                onClick={() => {
                  setCsvFileName('');
                  setCsvParseResult(null);
                  setImportFailures([]);
                  setIsImportModalOpen(true);
                }}
                className="btn-secondary inline-flex items-center gap-1.5 py-2 px-3.5 text-xs font-semibold rounded-md"
              >
                <Upload className="w-3.5 h-3.5 text-[#5EE5BC]" />
                <span>Import CSV</span>
              </button>
            </>
          )}

          <button
            onClick={loadData}
            className="btn-secondary inline-flex items-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md"
            title="Refresh list"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#5EE5BC] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="btn-secondary inline-flex items-center gap-1.5 py-2 px-3.5 text-xs font-semibold rounded-md"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#5EE5BC]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        {[
          { label: 'All records', value: 'all' },
          { label: 'Paid', value: 'paid' },
          { label: 'Paid at desk', value: 'paid_at_desk' },
          { label: 'Checked In', value: 'checked_in' },
          { label: 'Pending', value: 'pending' },
          { label: 'Under review', value: 'under_review' },
          { label: 'Failed', value: 'failed' },
          { label: 'Expired', value: 'expired' },
        ].map((tab) => (
          <button
            key={tab.value}
            onClick={() => setSelectedStatus(tab.value)}
            className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-all duration-200 ${
              selectedStatus === tab.value
                ? 'bg-[#00F5B8]/15 text-[#00F5B8] border border-[#00F5B8]/35 font-bold shadow-[0_0_12px_rgba(0,245,184,0.2)]'
                : 'bg-[#061419]/80 text-[#9FB9C1] hover:bg-[#081B22] hover:text-[#F0FDF9] hover:border-[#00F5B8]/30 border border-[#00F5B8]/15'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Registrations Table */}
      <DataTable
        columns={columns}
        data={registrations}
        searchPlaceholder="Search reference, participant name, phone, email..."
        searchFilter={(item, q) =>
          item.full_name.toLowerCase().includes(q.toLowerCase()) ||
          item.reference_id.toLowerCase().includes(q.toLowerCase()) ||
          item.phone.includes(q) ||
          item.email.toLowerCase().includes(q.toLowerCase()) ||
          (item.college_or_organisation || '').toLowerCase().includes(q.toLowerCase())
        }
        actions={(r) => (
          <div className="flex items-center gap-1">
            <button
              onClick={() => setCameraTargetReg(r)}
              className="p-1.5 text-[#94A3B8] hover:text-[#00F5B8] hover:bg-[#132A2F] rounded-md transition-colors"
              title="Capture payment proof (Camera)"
            >
              <Camera className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleOpenDrawer(r)}
              className="p-1.5 text-[#94A3B8] hover:text-[#5EE5BC] hover:bg-[#24262A] rounded-md transition-colors"
              title="View details"
            >
              <Eye className="w-4 h-4" />
            </button>
            {isAdmin && (
              <>
                <button
                  onClick={() => handleOpenEdit(r)}
                  className="p-1.5 text-[#94A3B8] hover:text-[#5EE5BC] hover:bg-[#24262A] rounded-md transition-colors"
                  title="Edit registration"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setRegToDelete(r)}
                  className="p-1.5 text-[#94A3B8] hover:text-[#F87171] hover:bg-[#AB252C]/15 rounded-md transition-colors"
                  title="Delete registration"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        )}
        pageSize={12}
      />

      {/* Details Side Drawer */}
      <PaymentDetailsPanel
        registration={selectedReg}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onMarkPaidAtDesk={handleMarkPaidAtDesk}
        onAllotRoom={handleAllotRoom}
        onEdit={handleOpenEdit}
        onDelete={(r) => setRegToDelete(r)}
        onToggleCheckIn={handleToggleCheckIn}
        isAdmin={isAdmin}
      />

      {/* Manual Registration Modal (Admin Only) */}
      <Modal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        title="Add Registration Record"
        description="Manually record a spot booking, VIP allotment, or offline registration."
        maxWidth="lg"
      >
        <form onSubmit={handleCreateManual} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Full name *
              </label>
              <input
                type="text"
                required
                value={manualFullName}
                onChange={(e) => setManualFullName(e.target.value)}
                placeholder="e.g. Ramesh Chandra"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Phone number *
              </label>
              <input
                type="tel"
                required
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="+91 98401 00000"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Email address *
              </label>
              <input
                type="email"
                required
                value={manualEmail}
                onChange={(e) => setManualEmail(e.target.value)}
                placeholder="guest@domain.com"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Gender (hostel block)
              </label>
              <select
                value={manualGender}
                onChange={(e) => setManualGender(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              >
                <option value="Male">Male (Boys Hostel)</option>
                <option value="Female">Female (Girls Hostel)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Room allotment (Optional)
              </label>
              <input
                type="text"
                value={manualRoomNumber}
                onChange={(e) => setManualRoomNumber(e.target.value)}
                placeholder="e.g. B-204, G-102"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                College / organisation
              </label>
              <input
                type="text"
                value={manualCollege}
                onChange={(e) => setManualCollege(e.target.value)}
                placeholder="College or university name"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Emergency contact
              </label>
              <input
                type="tel"
                value={manualEmergency}
                onChange={(e) => setManualEmergency(e.target.value)}
                placeholder="Parent / Guardian phone"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Payment status
              </label>
              <select
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as PaymentStatus)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              >
                <option value="paid_at_desk">Paid at desk (Cash / POS)</option>
                <option value="paid">Paid (Online / Verified)</option>
                <option value="pending">Pending (Pay later at counter)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Check-in date
              </label>
              <input
                type="date"
                required
                value={manualCheckIn}
                onChange={(e) => setManualCheckIn(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Check-out date
              </label>
              <input
                type="date"
                required
                value={manualCheckOut}
                onChange={(e) => setManualCheckOut(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Payment method / Receipt ref
              </label>
              <input
                type="text"
                value={manualPaymentMethod}
                onChange={(e) => setManualPaymentMethod(e.target.value)}
                placeholder="e.g. cash_desk, UPI, DESK-402"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Override amount (₹) (Optional)
              </label>
              <input
                type="number"
                min="0"
                value={manualCustomAmount}
                onChange={(e) => setManualCustomAmount(e.target.value)}
                placeholder="Leave blank for automatic tariff"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Admin note
              </label>
              <input
                type="text"
                value={manualAdminNote}
                onChange={(e) => setManualAdminNote(e.target.value)}
                placeholder="e.g. Spot registration approved by Organizing Committee"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC] focus:border-[#5EE5BC]"
              />
            </div>
          </div>

          <div className="pt-3 flex gap-2 justify-end border-t border-[#2B2E32]">
            <button
              type="button"
              onClick={() => setIsManualModalOpen(false)}
              className="btn-secondary py-2 px-4 text-xs font-medium rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={manualSubmitting}
              className="btn-primary py-2 px-4 text-xs font-semibold disabled:opacity-50 rounded-md"
            >
              {manualSubmitting ? 'Creating...' : 'Create registration'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Registration Modal (Admin Only) */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={`Edit Registration - ${regToEdit?.reference_id || ''}`}
        description="Update participant details, stay window, tariffs, or payment status."
        maxWidth="lg"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Full name *
              </label>
              <input
                type="text"
                required
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Phone number *
              </label>
              <input
                type="tel"
                required
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Email address *
              </label>
              <input
                type="email"
                required
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Gender
              </label>
              <select
                value={editGender}
                onChange={(e) => setEditGender(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Room allotment
              </label>
              <input
                type="text"
                value={editRoomNumber}
                onChange={(e) => setEditRoomNumber(e.target.value)}
                placeholder="e.g. B-204"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                College / organisation
              </label>
              <input
                type="text"
                value={editCollege}
                onChange={(e) => setEditCollege(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Emergency contact
              </label>
              <input
                type="tel"
                value={editEmergency}
                onChange={(e) => setEditEmergency(e.target.value)}
                placeholder="Parent / Guardian phone"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Check-in date *
              </label>
              <input
                type="date"
                required
                value={editCheckIn}
                onChange={(e) => setEditCheckIn(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Check-out date *
              </label>
              <input
                type="date"
                required
                value={editCheckOut}
                onChange={(e) => setEditCheckOut(e.target.value)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Total amount (₹) *
              </label>
              <input
                type="number"
                min="0"
                required
                value={editAmount}
                onChange={(e) => setEditAmount(Number(e.target.value))}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] font-mono focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Payment status *
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as PaymentStatus)}
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              >
                <option value="paid">Paid (Online / Verified)</option>
                <option value="paid_at_desk">Paid at desk</option>
                <option value="pending">Pending</option>
                <option value="under_review">Under review</option>
                <option value="failed">Failed</option>
                <option value="expired">Expired</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Payment method
              </label>
              <input
                type="text"
                value={editPaymentMethod}
                onChange={(e) => setEditPaymentMethod(e.target.value)}
                placeholder="e.g. upi, cash_desk"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Transaction / Receipt ID
              </label>
              <input
                type="text"
                value={editTransactionId}
                onChange={(e) => setEditTransactionId(e.target.value)}
                placeholder="e.g. UPI-TXN-12345"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#F7FAFC] mb-1">
                Admin note
              </label>
              <textarea
                rows={2}
                value={editAdminNote}
                onChange={(e) => setEditAdminNote(e.target.value)}
                placeholder="Internal notes or room allocation info"
                className="w-full text-xs p-2.5 rounded-md border border-[#2B2E32] bg-[#24262A] text-[#F7FAFC] focus:outline-none focus:ring-2 focus:ring-[#5EE5BC]"
              />
            </div>
          </div>

          <div className="pt-3 flex gap-2 justify-end border-t border-[#2B2E32]">
            <button
              type="button"
              onClick={() => setIsEditModalOpen(false)}
              className="btn-secondary py-2 px-4 text-xs font-medium rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editSubmitting}
              className="btn-primary py-2 px-4 text-xs font-semibold disabled:opacity-50 rounded-md"
            >
              {editSubmitting ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(regToDelete)}
        onClose={() => setRegToDelete(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Registration Record"
        message={`Are you sure you want to permanently delete registration ${regToDelete?.reference_id} (${regToDelete?.full_name})? This record and its stay details will be removed from the hostel database.`}
        confirmLabel={isDeleting ? 'Deleting...' : 'Delete record'}
        cancelLabel="Keep record"
        isDestructive={true}
        isLoading={isDeleting}
      />

      {/* Camera Capture Modal */}
      {cameraTargetReg && (
        <CameraCaptureModal
          isOpen={Boolean(cameraTargetReg)}
          registrationId={cameraTargetReg.id}
          referenceId={cameraTargetReg.reference_id}
          studentName={cameraTargetReg.full_name}
          scanToken={cameraTargetReg.scan_token}
          userRole={isAdmin ? 'admin' : 'staff'}
          onClose={() => setCameraTargetReg(null)}
          onUploadComplete={() => {
            toastSuccess(`Payment proof captured for ${cameraTargetReg.full_name}`);
            setCameraTargetReg(null);
            loadData();
          }}
        />
      )}

      {/* Bulk CSV Import Modal */}
      <Modal
        isOpen={isImportModalOpen}
        onClose={() => {
          if (!isImportingCsv) setIsImportModalOpen(false);
        }}
        title="Import Registrations from CSV"
        description="Bulk-create participant registrations from a spreadsheet. Required columns: Full Name, Phone, Email."
        maxWidth="xl"
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-[#24262A] border border-[#2B2E32]">
            <span className="text-[#94A3B8]">
              Need the column format? Download a sample template with all supported headers.
            </span>
            <button
              type="button"
              onClick={() => downloadSampleRegistrationsCsv(tomorrow, dayAfter)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1B1D20] border border-[#5EE5BC]/30 text-[#5EE5BC] hover:bg-[#5EE5BC]/10 font-semibold whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Sample CSV</span>
            </button>
          </div>

          <label className="block border-2 border-dashed border-[#2B2E32] hover:border-[#5EE5BC]/50 rounded-xl p-5 text-center cursor-pointer bg-[#151618]/60 transition-colors">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileChange}
              disabled={isImportingCsv}
              className="hidden"
            />
            <Upload className="w-6 h-6 text-[#5EE5BC] mx-auto mb-2" />
            <div className="font-semibold text-[#F7FAFC]">
              {csvFileName ? csvFileName : 'Click to choose a .csv file'}
            </div>
            <div className="text-[11px] text-[#94A3B8] mt-1">
              Supports YYYY-MM-DD or DD/MM/YYYY dates, Gender, Room Number, Payment Status &amp; Amount
            </div>
          </label>

          {csvParseResult && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-lg bg-[#24262A] border border-[#2B2E32]">
                  <div className="text-[10px] text-[#94A3B8] uppercase">Total Rows</div>
                  <div className="text-base font-bold font-mono text-[#F7FAFC] mt-0.5">
                    {csvParseResult.totalRows}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#10B981]/10 border border-[#10B981]/30">
                  <div className="text-[10px] text-[#10B981] uppercase font-semibold">Valid Ready</div>
                  <div className="text-base font-bold font-mono text-[#10B981] mt-0.5">
                    {csvParseResult.validRows.length}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30">
                  <div className="text-[10px] text-[#F87171] uppercase font-semibold">Row Errors</div>
                  <div className="text-base font-bold font-mono text-[#F87171] mt-0.5">
                    {csvParseResult.errors.length}
                  </div>
                </div>
              </div>

              {csvParseResult.errors.length > 0 && (
                <div className="max-h-28 overflow-y-auto p-3 rounded-lg bg-[#AB252C]/15 border border-[#AB252C]/35 space-y-1 text-[11px] text-[#FCA5A5]">
                  {csvParseResult.errors.map((err, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-[#F87171] flex-shrink-0 mt-0.5" />
                      <span>
                        <strong>Row {err.rowNumber}:</strong> {err.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {csvParseResult.validRows.length > 0 && (
                <div className="rounded-lg border border-[#2B2E32] overflow-hidden">
                  <div className="px-3 py-2 bg-[#24262A] text-[11px] font-semibold text-[#F7FAFC] flex items-center justify-between">
                    <span>Preview (first {Math.min(5, csvParseResult.validRows.length)} valid rows)</span>
                    <span className="text-[#5EE5BC] font-mono">
                      {csvParseResult.validRows.length} total
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#151618] text-[#94A3B8] border-b border-[#2B2E32]">
                        <tr>
                          <th className="py-1.5 px-2.5">Name</th>
                          <th className="py-1.5 px-2.5">Phone</th>
                          <th className="py-1.5 px-2.5">Email</th>
                          <th className="py-1.5 px-2.5">Dates</th>
                          <th className="py-1.5 px-2.5">Status</th>
                          <th className="py-1.5 px-2.5">Room</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2B2E32]">
                        {csvParseResult.validRows.slice(0, 5).map((row) => (
                          <tr key={row.rowNumber} className="text-[#F7FAFC]">
                            <td className="py-1.5 px-2.5 font-medium">{row.fullName}</td>
                            <td className="py-1.5 px-2.5 font-mono">{row.phone}</td>
                            <td className="py-1.5 px-2.5 truncate max-w-[140px]">{row.email}</td>
                            <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                              {row.checkInDate} → {row.checkOutDate}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono">{row.paymentStatus}</td>
                            <td className="py-1.5 px-2.5 font-mono">{row.roomNumber || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {importFailures.length > 0 && (
            <div className="max-h-28 overflow-y-auto p-3 rounded-lg bg-[#AB252C]/15 border border-[#AB252C]/35 space-y-1 text-[11px] text-[#FCA5A5]">
              {importFailures.map((f, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-[#F87171] flex-shrink-0 mt-0.5" />
                  <span>
                    <strong>Row {f.rowNumber}:</strong> {f.message}
                  </span>
                </div>
              ))}
            </div>
          )}

          {isImportingCsv && (
            <div className="p-3 rounded-lg bg-[#5EE5BC]/10 border border-[#5EE5BC]/30 text-[#5EE5BC] font-mono text-center">
              Importing {importProgress.done} of {importProgress.total} registrations...
            </div>
          )}

          <div className="pt-3 flex justify-end gap-2 border-t border-[#2B2E32]">
            <button
              type="button"
              disabled={isImportingCsv}
              onClick={() => setIsImportModalOpen(false)}
              className="btn-secondary py-2 px-4 text-xs font-medium rounded-md disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isImportingCsv || !csvParseResult || csvParseResult.validRows.length === 0}
              onClick={handleImportCsvSubmit}
              className="btn-primary py-2 px-4 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {isImportingCsv
                  ? `Importing (${importProgress.done}/${importProgress.total})...`
                  : `Import ${csvParseResult?.validRows.length || 0} Registrations`}
              </span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
