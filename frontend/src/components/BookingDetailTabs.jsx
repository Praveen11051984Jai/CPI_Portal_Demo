import { useRef, useState } from 'react';
import api from '../api/client';
import { openProtectedFile } from '../utils/files';
import { formatUsd } from '../utils/format';

const round2 = (n) => Math.round((Number.isFinite(Number(n)) ? Number(n) : 0) * 100) / 100;
const round2Fixed = round2;

const formatPhp2 = (php) =>
  '₱' +
  Number(php || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const toNum = (v, fallback = 0) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const STANDARD_CPI_CANCELLATIONS = [
  { days: '75 Days or More Prior to Sailing', fee: 'NONE (Full Refund less Admin Fee)' },
  { days: '74 to 60 Days Prior to Sailing', fee: 'Deposit / 20% of Total Charges' },
  { days: '59 to 30 Days Prior to Sailing', fee: '50% of Total Charges' },
  { days: '29 to 15 Days Prior to Sailing', fee: '75% of Total Charges' },
  { days: '14 Days or Less Prior to Sailing', fee: '100% of Total Charges (Non-Refundable)' },
];

export const DEFAULT_CHECKLIST_ITEMS = [
  { id: 'chk-1', label: 'Passport Copy Uploaded', done: false },
  { id: 'chk-2', label: 'Visa Copy Verified', done: false },
  { id: 'chk-3', label: 'Deposit Payment Collected', done: false },
  { id: 'chk-4', label: 'Remitted to PCLAX', done: false },
  { id: 'chk-5', label: 'Final Payment Collected', done: false },
  { id: 'chk-6', label: 'E-Docs Sent to Passenger', done: false },
];

const TABS = [
  { id: 'passenger-details', label: 'PASSENGER DETAILS' },
  { id: 'payment-info', label: 'PAYMENT INFO' },
  { id: 'itinerary', label: 'ITINERARY' },
  { id: 'cancellation', label: 'CANCELLATION SCHEDULE' },
  { id: 'internal-calc', label: 'INTERNAL CALCULATION' },
  { id: 'payment-cpi', label: 'PAYMENT HISTORY TO CPI' },
  { id: 'payment-pclax', label: 'PAYMENT HISTORY TO PCLAX' },
  { id: 'notes', label: 'ADDITIONAL NOTES' },
  { id: 'checklist', label: 'CHECKLIST' },
];

export default function BookingDetailTabs({
  editBooking,
  editPaxList,
  setEditPaxList,
  bHandlingAgent,
  setBHandlingAgent,
  bVoyage,
  setBVoyage,
  bShip,
  setBShip,
  bSailing,
  setBSailing,
  bCabin,
  setBCabin,
  bEmbarkation,
  setBEmbarkation,
  bDisembarkation,
  setBDisembarkation,
  bDepositDueDate,
  setBDepositDueDate,
  bDueDate,
  setBDueDate,
  bCancelled,
  setBCancelled,
  bAgentComm,
  onApplyCommToAll,
  bInternalRoe,
  setBInternalRoe,
  bItinerary,
  setBItinerary,
  bCancellations,
  setBCancellations,
  bAdditionalNotes,
  setBAdditionalNotes,
  bPromoTerms,
  setBPromoTerms,
  bChecklist,
  setBChecklist,
  cpiLedger,
  pclaxLedger,
  savingFull,
  isFinance,
  onSaveAll,
  onAddPassenger,
  onRemovePassenger,
  onRefreshLedgers,
  onRefreshPortal,
  onShowToast,
  onOpenExcelModal,
}) {
  const [activeTab, setActiveTab] = useState('passenger-details');
  const [uploadingDocKey, setUploadingDocKey] = useState(null);
  const [uploadingProofKey, setUploadingProofKey] = useState(null);

  // Tab 6 CPI payment add row state
  const todayIso = new Date().toISOString().slice(0, 10);
  const [cpiDate, setCpiDate] = useState(todayIso);
  const [cpiDesc, setCpiDesc] = useState('Deposit Payment');
  const [cpiMode, setCpiMode] = useState('Bank Deposit');
  const [cpiAmt, setCpiAmt] = useState('');
  const [cpiProofFile, setCpiProofFile] = useState(null);
  const cpiFileRef = useRef(null);
  const [savingCpi, setSavingCpi] = useState(false);

  // Tab 7 PCLAX payment add row state
  const [pcDate, setPcDate] = useState(todayIso);
  const [pcDesc, setPcDesc] = useState('Remittance to Princess PCLAX');
  const [pcMode, setPcMode] = useState('Company CC - GJN');
  const [pcAmt, setPcAmt] = useState('');
  const [pcProofFile, setPcProofFile] = useState(null);
  const pcFileRef = useRef(null);
  const [savingPc, setSavingPc] = useState(false);

  // Tab 9 Checklist add task state
  const [newTaskLabel, setNewTaskLabel] = useState('');

  // Tab 2 Payment Info calculations (backed by full Excel values)
  const commPct = toNum(bAgentComm === '' ? 15 : bAgentComm, 15);
  const tab2Rows = editPaxList.map((p) => {
    const cruiseFare = toNum(p.cruise_rate, 0);
    const paxPct =
      p.agent_comm_pct !== '' && p.agent_comm_pct !== null && p.agent_comm_pct !== undefined
        ? toNum(p.agent_comm_pct, commPct)
        : commPct;
    const agentComm = round2Fixed(-cruiseFare * (paxPct / 100));
    const netCruiseFare = round2Fixed(cruiseFare + agentComm);
    const portCharges = round2Fixed(toNum(p.port_expenses, 0) + toNum(p.ncf_amount, 0));
    const govtTax = toNum(p.govt_taxes, 0);
    const addOns = round2Fixed(
      toNum(p.cfw, 0) +
        toNum(p.trfs, 0) +
        toNum(p.pckgs, 0) +
        toNum(p.flight_choice, 0) +
        toNum(p.air_fees, 0) +
        toNum(p.special_services, 0)
    );
    const total = round2Fixed(netCruiseFare + portCharges + govtTax + addOns);
    const pclaxRmt = round2Fixed(cruiseFare * 0.75 + portCharges + govtTax);
    // Net CPI Revenue = (Cruise Fare - Agent Comm + Port Charges + Govt Tax) - Total Remittance to PCLAX
    const cpiRev = round2Fixed(netCruiseFare + portCharges + govtTax - pclaxRmt);
    return {
      p,
      cruiseFare,
      paxPct,
      agentComm,
      netCruiseFare,
      portCharges,
      govtTax,
      addOns,
      total,
      pclaxRmt,
      cpiRev,
    };
  });

  const totCruiseFare = round2Fixed(tab2Rows.reduce((s, r) => s + r.cruiseFare, 0));
  const totAgentComm = round2Fixed(tab2Rows.reduce((s, r) => s + r.agentComm, 0));
  const totNetCruise = round2Fixed(tab2Rows.reduce((s, r) => s + r.netCruiseFare, 0));
  const totPortCharges = round2Fixed(tab2Rows.reduce((s, r) => s + r.portCharges, 0));
  const totGovtTax = round2Fixed(tab2Rows.reduce((s, r) => s + r.govtTax, 0));
  const totAddOns = round2Fixed(tab2Rows.reduce((s, r) => s + r.addOns, 0));
  const totalDueCabin = round2Fixed(tab2Rows.reduce((s, r) => s + r.total, 0));

  const depositPaymentDue = round2Fixed(totalDueCabin * 0.3);
  const cpiLedgerTotal = round2Fixed(cpiLedger.reduce((s, r) => s + toNum(r.amount_usd, 0), 0));
  const excelPaidFallback = round2Fixed(
    editPaxList.reduce((s, p) => s + Math.abs(toNum(p.dep_fcd, 0) + toNum(p.full_paid, 0)), 0)
  );
  const recordedDownpayments = cpiLedgerTotal > 0 ? cpiLedgerTotal : excelPaidFallback;
  const finalPaymentDue =
    recordedDownpayments > 0
      ? Math.max(0, round2Fixed(totalDueCabin - recordedDownpayments))
      : round2Fixed(totalDueCabin * 0.7);

  // Tab 5 Internal Calculation totals
  const totPclaxRemit = round2Fixed(tab2Rows.reduce((s, r) => s + r.pclaxRmt, 0));
  const totGross25Comm = round2Fixed(tab2Rows.reduce((s, r) => s + r.cruiseFare * 0.25, 0));
  const totCpiRevUsd = round2Fixed(tab2Rows.reduce((s, r) => s + r.cpiRev, 0));
  const roeVal = Math.max(1, toNum(bInternalRoe, 60));
  const totCpiRevPhp = round2Fixed(totCpiRevUsd * roeVal);

  const pclaxLedgerTotal = round2Fixed(pclaxLedger.reduce((s, r) => s + toNum(r.amount_usd, 0), 0));

  const handleUploadPaxDoc = async (pax, idx, docType, file) => {
    if (!file) return;
    if (!pax.id) {
      onShowToast('Please click Save Changes first before uploading files for a newly added passenger.', 'info');
      return;
    }
    const key = `${pax.id}-${docType}`;
    setUploadingDocKey(key);
    try {
      const fd = new FormData();
      fd.append('doc_type', docType);
      fd.append('file', file);
      const { data: updatedPax } = await api.post(`/api/bookings/passengers/${pax.id}/upload-doc`, fd);
      setEditPaxList((prev) => prev.map((row, i) => (i === idx ? { ...row, ...updatedPax } : row)));
      onShowToast(`Uploaded ${docType} copy for ${pax.full_name}`);
      await onRefreshPortal?.();
    } catch (err) {
      onShowToast(err.response?.data?.detail || `Failed to upload ${docType} copy`, 'error');
    } finally {
      setUploadingDocKey(null);
    }
  };

  const handleUploadLedgerProof = async (ledgerType, rowId, file) => {
    if (!file) return;
    const key = `${ledgerType}-${rowId}`;
    setUploadingProofKey(key);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const endpoint =
        ledgerType === 'cpi'
          ? `/api/bookings/${editBooking.code}/cpi-payments/${rowId}/upload-proof`
          : `/api/bookings/${editBooking.code}/pclax-payments/${rowId}/upload-proof`;
      await api.post(endpoint, fd);
      onShowToast('Payment proof uploaded cleanly');
      await Promise.all([onRefreshLedgers?.(), onRefreshPortal?.()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to upload payment proof', 'error');
    } finally {
      setUploadingProofKey(null);
    }
  };

  const handleAddCpiPayment = async (e) => {
    e.preventDefault();
    const amt = toNum(cpiAmt, 0);
    if (amt <= 0) {
      onShowToast('Enter a positive payment amount', 'error');
      return;
    }
    setSavingCpi(true);
    try {
      const { data: created } = await api.post(`/api/bookings/${editBooking.code}/cpi-payments`, {
        pay_date: cpiDate,
        description: cpiDesc,
        mode_of_payment: cpiMode,
        amount_usd: amt,
      });
      if (cpiProofFile && created?.id) {
        const fd = new FormData();
        fd.append('file', cpiProofFile);
        await api.post(`/api/bookings/${editBooking.code}/cpi-payments/${created.id}/upload-proof`, fd);
      }
      setCpiAmt('');
      setCpiProofFile(null);
      if (cpiFileRef.current) cpiFileRef.current.value = '';
      onShowToast(`Added CPI payment ($${amt.toFixed(2)}) — status & Final Due updated`);
      await Promise.all([onRefreshLedgers?.(), onRefreshPortal?.()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to add CPI payment', 'error');
    } finally {
      setSavingCpi(false);
    }
  };

  const handleDeleteCpiPayment = async (rowId) => {
    try {
      await api.delete(`/api/bookings/${editBooking.code}/cpi-payments/${rowId}`);
      onShowToast('Removed CPI payment row');
      await Promise.all([onRefreshLedgers?.(), onRefreshPortal?.()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to delete row', 'error');
    }
  };

  const handleAddPclaxPayment = async (e) => {
    e.preventDefault();
    const amt = toNum(pcAmt, 0);
    if (amt <= 0) {
      onShowToast('Enter a positive remittance amount', 'error');
      return;
    }
    setSavingPc(true);
    try {
      const { data: created } = await api.post(`/api/bookings/${editBooking.code}/pclax-payments`, {
        pay_date: pcDate,
        description: pcDesc,
        mode_of_payment: pcMode,
        amount_usd: amt,
      });
      if (pcProofFile && created?.id) {
        const fd = new FormData();
        fd.append('file', pcProofFile);
        await api.post(`/api/bookings/${editBooking.code}/pclax-payments/${created.id}/upload-proof`, fd);
      }
      setPcAmt('');
      setPcProofFile(null);
      if (pcFileRef.current) pcFileRef.current.value = '';
      onShowToast(`Added PCLAX remittance ($${amt.toFixed(2)})`);
      await Promise.all([onRefreshLedgers?.(), onRefreshPortal?.()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to add PCLAX remittance', 'error');
    } finally {
      setSavingPc(false);
    }
  };

  const handleDeletePclaxPayment = async (rowId) => {
    try {
      await api.delete(`/api/bookings/${editBooking.code}/pclax-payments/${rowId}`);
      onShowToast('Removed PCLAX remittance row');
      await Promise.all([onRefreshLedgers?.(), onRefreshPortal?.()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to delete row', 'error');
    }
  };

  const toggleChecklistItem = async (id) => {
    const updated = bChecklist.map((c) => (c.id === id ? { ...c, done: !c.done } : c));
    setBChecklist(updated);
    await onSaveAll({ checklistOverride: updated });
  };

  const handleAddChecklistTask = async (e) => {
    e.preventDefault();
    const lbl = newTaskLabel.trim();
    if (!lbl) return;
    const updated = [...bChecklist, { id: `chk-${Date.now()}`, label: lbl, done: false }];
    setBChecklist(updated);
    setNewTaskLabel('');
    await onSaveAll({ checklistOverride: updated });
  };

  return (
    <div className="space-y-4 text-xs">
      {/* 9 Clickable Tabs Bar */}
      <div className="bg-white rounded-2xl p-2 border border-slate-200/80 shadow-card flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2 rounded-xl text-[11px] font-bold tracking-wide transition cursor-pointer ${
                active
                  ? 'bg-navy-900 text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-navy-900'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: PASSENGER DETAILS ==================== */}
      {activeTab === 'passenger-details' && (
        <div className="space-y-5">
          {/* Booking Details Card */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
                  Booking Details
                </h2>
                <p className="text-[11px] text-slate-500">
                  Deadlines entered here sync automatically with PAYMENT INFO and Booking Dashboard due alerts.
                </p>
              </div>
              {!isFinance && (
                <button
                  type="button"
                  disabled={savingFull}
                  onClick={() => onSaveAll()}
                  className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-sky-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingFull ? 'Saving...' : 'Save Changes'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold mb-1">Booking No</label>
                <div className="px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold text-navy-900">
                  {editBooking.code}
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Travel Agency</label>
                <input
                  disabled={isFinance}
                  value={bHandlingAgent}
                  onChange={(e) => setBHandlingAgent(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Sailing Date</label>
                <input
                  disabled={isFinance}
                  value={bSailing}
                  onChange={(e) => setBSailing(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Voyage No</label>
                <input
                  disabled={isFinance}
                  value={bVoyage}
                  onChange={(e) => setBVoyage(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-mono font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold mb-1">Ship Name</label>
                <input
                  disabled={isFinance}
                  value={bShip}
                  onChange={(e) => setBShip(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Stateroom / Category</label>
                <input
                  disabled={isFinance}
                  value={bCabin}
                  onChange={(e) => setBCabin(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Embark</label>
                <input
                  disabled={isFinance}
                  value={bEmbarkation}
                  onChange={(e) => setBEmbarkation(e.target.value)}
                  placeholder="Port & Date"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Disembark</label>
                <input
                  disabled={isFinance}
                  value={bDisembarkation}
                  onChange={(e) => setBDisembarkation(e.target.value)}
                  placeholder="Port & Date"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-sky-50/50 border border-sky-200/80 p-3.5 rounded-xl">
              <div>
                <label className="block font-bold text-navy-900 mb-1">Deposit Payment Due Date</label>
                <input
                  type="date"
                  disabled={isFinance}
                  value={bDepositDueDate || ''}
                  onChange={(e) => setBDepositDueDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-navy-900 mb-1">Final Payment Due Date</label>
                <input
                  type="date"
                  disabled={isFinance}
                  value={bDueDate || ''}
                  onChange={(e) => setBDueDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                />
              </div>
              <div className="flex items-end pb-1">
                {!isFinance && (
                  <label className="inline-flex items-center gap-2 font-semibold text-rose-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bCancelled}
                      onChange={(e) => setBCancelled(e.target.checked)}
                    />
                    Mark Booking Cancelled
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Editable Passenger Details + Passport / Visa Uploads */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
                  Passenger Details ({editPaxList.length} Traveler{editPaxList.length > 1 ? 's' : ''})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Edit passenger Name, Date of Birth, and upload Passport &amp; Visa copies.
                </p>
              </div>
              {!isFinance && (
                <button
                  type="button"
                  onClick={onAddPassenger}
                  className="px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-bold cursor-pointer"
                >
                  + Add Passenger
                </button>
              )}
            </div>

            <div className="space-y-3">
              {editPaxList.map((p, idx) => (
                <div
                  key={p.id || p._tempId || idx}
                  className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-navy-900 text-white font-bold text-[11px]">
                      Pax {idx + 1}
                    </span>
                    {!isFinance && editPaxList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onRemovePassenger(idx)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-semibold cursor-pointer"
                      >
                        Remove Passenger
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-4">
                      <label className="block font-semibold text-slate-600 mb-1">Name</label>
                      <input
                        disabled={isFinance}
                        value={p.full_name || ''}
                        onChange={(e) => {
                          const next = [...editPaxList];
                          next[idx] = { ...p, full_name: e.target.value };
                          setEditPaxList(next);
                        }}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block font-semibold text-slate-600 mb-1">Date of Birth</label>
                      <input
                        type="date"
                        disabled={isFinance}
                        value={p.dob || ''}
                        onChange={(e) => {
                          const next = [...editPaxList];
                          next[idx] = { ...p, dob: e.target.value };
                          setEditPaxList(next);
                        }}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                      />
                    </div>

                    {/* Upload Passport Copy */}
                    <div className="md:col-span-3 space-y-1">
                      <label className="block font-semibold text-slate-600">Passport Copy</label>
                      <div className="flex items-center gap-2">
                        {!isFinance && (
                          <label className="px-3 py-2 rounded-xl bg-white hover:bg-sky-50 border border-slate-300 text-navy-900 font-semibold cursor-pointer inline-flex items-center gap-1.5">
                            <span>
                              {uploadingDocKey === `${p.id}-passport` ? 'Uploading...' : 'Upload passport copy'}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png"
                              className="hidden"
                              onChange={(e) => handleUploadPaxDoc(p, idx, 'passport', e.target.files?.[0])}
                            />
                          </label>
                        )}
                        {p.passport_url && (
                          <button
                            type="button"
                            onClick={() => openProtectedFile(p.passport_url, (m) => onShowToast(m, 'error'))}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                          >
                            View ↗
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Upload Visa Copy */}
                    <div className="md:col-span-3 space-y-1">
                      <label className="block font-semibold text-slate-600">Visa Copy</label>
                      <div className="flex items-center gap-2">
                        {!isFinance && (
                          <label className="px-3 py-2 rounded-xl bg-white hover:bg-sky-50 border border-slate-300 text-navy-900 font-semibold cursor-pointer inline-flex items-center gap-1.5">
                            <span>
                              {uploadingDocKey === `${p.id}-visa` ? 'Uploading...' : 'Upload visa copy'}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png"
                              className="hidden"
                              onChange={(e) => handleUploadPaxDoc(p, idx, 'visa', e.target.files?.[0])}
                            />
                          </label>
                        )}
                        {p.visa_url ? (
                          <button
                            type="button"
                            onClick={() => openProtectedFile(p.visa_url, (m) => onShowToast(m, 'error'))}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                          >
                            Verified ↗
                          </button>
                        ) : p.visa_ready ? (
                          <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            Visa Ready
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {!isFinance && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={savingFull}
                  onClick={() => onSaveAll()}
                  className="px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-sky-700 text-white font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {savingFull ? 'Saving...' : 'Save Booking & Passenger Details'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: PAYMENT INFO (7-Column View Backed by Hidden Excel Sheet) ==================== */}
      {activeTab === 'payment-info' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
                Payment Info (Synced with CPI Excel Sheet)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
                <label className="font-bold text-amber-900">Agent Comm %:</label>
                <input
                  type="number"
                  step="0.25"
                  disabled={isFinance}
                  value={bAgentComm}
                  onChange={(e) => onApplyCommToAll(e.target.value)}
                  className="w-16 px-2 py-1 border border-amber-300 rounded-lg bg-white text-center font-bold text-navy-900"
                />
              </div>
              {!isFinance && (
                <button
                  type="button"
                  disabled={savingFull}
                  onClick={() => onSaveAll()}
                  className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-sky-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingFull ? 'Saving...' : 'Save Payment Info'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenExcelModal?.()}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                Excel Sheet
              </button>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-navy-900 text-white font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">Passenger</th>
                  <th className="py-2.5 px-3 text-right">Cruise Fare</th>
                  <th className="py-2.5 px-3 text-right">Agent Comm</th>
                  <th className="py-2.5 px-3 text-right">Net Cruise Fare</th>
                  <th className="py-2.5 px-3 text-right">Port Charges</th>
                  <th className="py-2.5 px-3 text-right">Govt Tax</th>
                  <th className="py-2.5 px-3 text-right">Add ons</th>
                  <th className="py-2.5 px-3 text-right bg-sky-800">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tab2Rows.map(({ p, cruiseFare, paxPct, agentComm, netCruiseFare, portCharges, govtTax, addOns, total }, idx) => (
                  <tr key={p.id || idx} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-semibold text-navy-900">
                      Pax {idx + 1}: {p.full_name}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        step="0.01"
                        disabled={isFinance}
                        value={p.cruise_rate}
                        onChange={(e) => {
                          const next = [...editPaxList];
                          next[idx] = { ...p, cruise_rate: e.target.value };
                          setEditPaxList(next);
                        }}
                        className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-right font-semibold bg-white"
                      />
                    </td>
                    <td className="py-2 px-3 text-right text-amber-800 font-semibold">
                      ({formatUsd(Math.abs(agentComm))}) <span className="text-[10px] text-slate-400">({paxPct}%)</span>
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-navy-900 bg-slate-50/70">
                      {formatUsd(netCruiseFare)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        step="0.01"
                        disabled={isFinance}
                        value={toNum(p.port_expenses, 0) + toNum(p.ncf_amount, 0)}
                        onChange={(e) => {
                          const next = [...editPaxList];
                          next[idx] = { ...p, port_expenses: e.target.value, ncf_amount: 0 };
                          setEditPaxList(next);
                        }}
                        className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-right bg-white"
                      />
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        step="0.01"
                        disabled={isFinance}
                        value={p.govt_taxes}
                        onChange={(e) => {
                          const next = [...editPaxList];
                          next[idx] = { ...p, govt_taxes: e.target.value };
                          setEditPaxList(next);
                        }}
                        className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-right bg-white"
                      />
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        step="0.01"
                        disabled={isFinance}
                        value={addOns}
                        onChange={(e) => {
                          const next = [...editPaxList];
                          next[idx] = {
                            ...p,
                            cfw: e.target.value,
                            trfs: 0,
                            pckgs: 0,
                            flight_choice: 0,
                            air_fees: 0,
                            special_services: 0,
                          };
                          setEditPaxList(next);
                        }}
                        className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-right bg-white"
                      />
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-navy-900 bg-sky-50/70">
                      {formatUsd(total)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-navy-900">
                  <td className="py-2.5 px-3 uppercase">Total Due per cabin</td>
                  <td className="py-2.5 px-3 text-right">{formatUsd(totCruiseFare)}</td>
                  <td className="py-2.5 px-3 text-right text-amber-800">({formatUsd(Math.abs(totAgentComm))})</td>
                  <td className="py-2.5 px-3 text-right">{formatUsd(totNetCruise)}</td>
                  <td className="py-2.5 px-3 text-right">{formatUsd(totPortCharges)}</td>
                  <td className="py-2.5 px-3 text-right">{formatUsd(totGovtTax)}</td>
                  <td className="py-2.5 px-3 text-right">{formatUsd(totAddOns)}</td>
                  <td className="py-2.5 px-3 text-right text-sm text-sky-800">{formatUsd(totalDueCabin)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Payment Due Summary Lines Below Table */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-navy-900">Deposit Payment Due (30% of Total Due per cabin):</span>
                <strong className="text-base text-sky-700">{formatUsd(depositPaymentDue)}</strong>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label className="font-semibold text-slate-600">Deposit Payment Deadline:</label>
                <input
                  type="date"
                  disabled={isFinance}
                  value={bDepositDueDate || ''}
                  onChange={(e) => setBDepositDueDate(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-xl bg-white font-semibold"
                />
              </div>
            </div>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-navy-900 block">Final Payment Due:</span>
                  <span className="text-[10px] text-slate-500">
                    {recordedDownpayments > 0
                      ? `Remaining balance after ${formatUsd(recordedDownpayments)} recorded CPI payments`
                      : '70% remaining balance after 30% deposit'}
                  </span>
                </div>
                <strong className="text-base text-rose-700">{formatUsd(finalPaymentDue)}</strong>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label className="font-semibold text-slate-600">Final Payment Deadline:</label>
                <input
                  type="date"
                  disabled={isFinance}
                  value={bDueDate || ''}
                  onChange={(e) => setBDueDate(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-xl bg-white font-semibold"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: ITINERARY ==================== */}
      {activeTab === 'itinerary' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
                Sailing Itinerary ({bVoyage} · {bShip})
              </h2>
              <p className="text-[11px] text-slate-500">
                Auto-copied from the uploaded Princess Confirmation PDF. Edit or add stops if needed.
              </p>
            </div>
            {!isFinance && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setBItinerary([...bItinerary, { date: '', port: '', arrival: '', departure: '' }])
                  }
                  className="px-3 py-1.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 font-semibold cursor-pointer"
                >
                  + Add Stop
                </button>
                <button
                  type="button"
                  disabled={savingFull}
                  onClick={() => onSaveAll()}
                  className="px-4 py-1.5 rounded-xl bg-navy-900 text-white font-bold cursor-pointer"
                >
                  {savingFull ? 'Saving...' : 'Save Itinerary'}
                </button>
              </div>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date / Day</th>
                  <th className="py-2.5 px-3">Port of Call</th>
                  <th className="py-2.5 px-3">Arrival</th>
                  <th className="py-2.5 px-3">Departure</th>
                  {!isFinance && <th className="py-2.5 px-3 w-16"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bItinerary.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-8 text-center text-slate-400">
                      No itinerary stops extracted yet. Click &quot;+ Add Stop&quot; to enter sailing dates &amp; ports.
                    </td>
                  </tr>
                ) : (
                  bItinerary.map((stop, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3">
                        <input
                          disabled={isFinance}
                          value={stop.date || stop.day || ''}
                          onChange={(e) => {
                            const next = [...bItinerary];
                            next[idx] = { ...stop, date: e.target.value };
                            setBItinerary(next);
                          }}
                          className="w-full px-2 py-1 border border-slate-200 rounded-lg"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          disabled={isFinance}
                          value={stop.port || stop.description || ''}
                          onChange={(e) => {
                            const next = [...bItinerary];
                            next[idx] = { ...stop, port: e.target.value, description: e.target.value };
                            setBItinerary(next);
                          }}
                          className="w-full px-2 py-1 border border-slate-200 rounded-lg font-semibold"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          disabled={isFinance}
                          value={stop.arrival || ''}
                          onChange={(e) => {
                            const next = [...bItinerary];
                            next[idx] = { ...stop, arrival: e.target.value };
                            setBItinerary(next);
                          }}
                          className="w-full px-2 py-1 border border-slate-200 rounded-lg"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          disabled={isFinance}
                          value={stop.departure || ''}
                          onChange={(e) => {
                            const next = [...bItinerary];
                            next[idx] = { ...stop, departure: e.target.value };
                            setBItinerary(next);
                          }}
                          className="w-full px-2 py-1 border border-slate-200 rounded-lg"
                        />
                      </td>
                      {!isFinance && (
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setBItinerary(bItinerary.filter((_, i) => i !== idx))}
                            className="text-rose-600 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: CANCELLATION SCHEDULE ==================== */}
      {activeTab === 'cancellation' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
                CPI Standard Cancellation Schedule
              </h2>
              <p className="text-[11px] text-slate-500">
                Pre-drafted CPI standard policy template (preserved independently of uploaded Princess PDFs). Editable if required.
              </p>
            </div>
            {!isFinance && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBCancellations(STANDARD_CPI_CANCELLATIONS)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 font-semibold cursor-pointer"
                >
                  Reset Standard Template
                </button>
                <button
                  type="button"
                  onClick={() => setBCancellations([...bCancellations, { days: '', fee: '' }])}
                  className="px-3 py-1.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 font-semibold cursor-pointer"
                >
                  + Add Tier
                </button>
                <button
                  type="button"
                  disabled={savingFull}
                  onClick={() => onSaveAll()}
                  className="px-4 py-1.5 rounded-xl bg-navy-900 text-white font-bold cursor-pointer"
                >
                  {savingFull ? 'Saving...' : 'Save Schedule'}
                </button>
              </div>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Days Prior to Sailing Date</th>
                  <th className="py-2.5 px-3">Cancellation Fee / Policy</th>
                  {!isFinance && <th className="py-2.5 px-3 w-16"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bCancellations.map((c, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3">
                      <input
                        disabled={isFinance}
                        value={c.days || c.date || ''}
                        onChange={(e) => {
                          const next = [...bCancellations];
                          next[idx] = { ...c, days: e.target.value };
                          setBCancellations(next);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-semibold"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        disabled={isFinance}
                        value={c.fee || ''}
                        onChange={(e) => {
                          const next = [...bCancellations];
                          next[idx] = { ...c, fee: e.target.value };
                          setBCancellations(next);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                      />
                    </td>
                    {!isFinance && (
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setBCancellations(bCancellations.filter((_, i) => i !== idx))}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: INTERNAL CALCULATION ==================== */}
      {activeTab === 'internal-calc' && (
        <div className="bg-white rounded-2xl p-5 border border-amber-200 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-3">
            <div>
              <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
                Internal Calculation (PCLAX Remittance &amp; CPI Revenue)
              </h2>
              <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                Gross 25% Comm ({formatUsd(totGross25Comm)}) − Agent Comm ({formatUsd(Math.abs(totAgentComm))}) ={' '}
                <strong className="text-emerald-700">Net CPI Revenue ({formatUsd(totCpiRevUsd)})</strong>
              </p>
            </div>
            {!isFinance && (
              <button
                type="button"
                disabled={savingFull}
                onClick={() => onSaveAll()}
                className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-sky-700 text-white font-bold cursor-pointer"
              >
                {savingFull ? 'Saving...' : 'Save ROE'}
              </button>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-amber-900 text-white font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">PASSENGER</th>
                  <th className="py-2.5 px-3 text-right">TOTAL REMITTANCE TO PCLAX</th>
                  <th className="py-2.5 px-3 text-right bg-emerald-800">CPI REVENUE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tab2Rows.map(({ p, pclaxRmt, cpiRev }, idx) => (
                  <tr key={p.id || idx} className="hover:bg-amber-50/30">
                    <td className="py-2.5 px-3 font-semibold text-navy-900">
                      Pax {idx + 1}: {p.full_name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-rose-700">
                      {formatUsd(pclaxRmt)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-700 bg-emerald-50/40">
                      {formatUsd(cpiRev)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-navy-900 border-t-2 border-slate-300">
                  <td className="py-2.5 px-3">TOTAL (USD)</td>
                  <td className="py-2.5 px-3 text-right text-rose-800">{formatUsd(totPclaxRemit)}</td>
                  <td className="py-2.5 px-3 text-right text-emerald-800">{formatUsd(totCpiRevUsd)} USD</td>
                </tr>
                <tr className="bg-amber-50/60 font-semibold text-navy-900">
                  <td className="py-2.5 px-3" colSpan="2">Rate of Exchange (PHP per 1 USD)</td>
                  <td className="py-2.5 px-3 text-right">
                    <input
                      type="number"
                      step="0.25"
                      min="1"
                      disabled={isFinance}
                      value={bInternalRoe}
                      onChange={(e) => setBInternalRoe(e.target.value)}
                      className="w-24 px-2 py-1 border border-amber-300 rounded-lg bg-white text-right font-bold text-navy-900"
                    />
                  </td>
                </tr>
                <tr className="bg-emerald-50 font-extrabold text-navy-900">
                  <td className="py-3 px-3 text-sm" colSpan="2">TOTAL (Revenue of CPI in PHP)</td>
                  <td className="py-3 px-3 text-right text-base text-emerald-700">
                    {formatPhp2(totCpiRevPhp)} PHP
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 6: PAYMENT HISTORY TO CPI ==================== */}
      {activeTab === 'payment-cpi' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
          <div>
            <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
              Payment History to CPI
            </h2>
            <p className="text-[11px] text-slate-500">
              Recording payments here automatically updates Final Payment Due balance and Booking Status (Open / Deposited / Fully Paid).
            </p>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Mode of Payment</th>
                  <th className="py-2.5 px-3 text-right">Total (USD)</th>
                  <th className="py-2.5 px-3">PROOF</th>
                  <th className="py-2.5 px-3 w-16"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cpiLedger.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-6 text-center text-slate-400">
                      No CPI payments recorded yet. Add a payment row below.
                    </td>
                  </tr>
                ) : (
                  cpiLedger.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3 font-mono">{r.pay_date}</td>
                      <td className="py-2.5 px-3 font-semibold text-navy-900">{r.description}</td>
                      <td className="py-2.5 px-3">{r.mode_of_payment}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-700">{formatUsd(r.amount_usd)}</td>
                      <td className="py-2.5 px-3">
                        {r.proof_url ? (
                          <button
                            type="button"
                            onClick={() => openProtectedFile(r.proof_url, (m) => onShowToast(m, 'error'))}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                          >
                            View Proof ↗
                          </button>
                        ) : (
                          <label className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-semibold text-[11px] cursor-pointer inline-block">
                            <span>{uploadingProofKey === `cpi-${r.id}` ? 'Uploading...' : '+ Upload Proof'}</span>
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png"
                              className="hidden"
                              onChange={(e) => handleUploadLedgerProof('cpi', r.id, e.target.files?.[0])}
                            />
                          </label>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteCpiPayment(r.id)}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-navy-900">
                  <td colSpan="3" className="py-2.5 px-3">Grand Total</td>
                  <td className="py-2.5 px-3 text-right text-emerald-700">{formatUsd(cpiLedgerTotal)}</td>
                  <td colSpan="2"></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <form onSubmit={handleAddCpiPayment} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200 items-end">
            <div>
              <label className="block font-semibold mb-1">Date</label>
              <input type="date" required value={cpiDate} onChange={(e) => setCpiDate(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Description</label>
              <input required value={cpiDesc} onChange={(e) => setCpiDesc(e.target.value)} placeholder="e.g. Deposit Payment" className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mode of Payment</label>
              <select value={cpiMode} onChange={(e) => setCpiMode(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white">
                <option value="Bank Deposit">Bank Deposit</option>
                <option value="Pax credit card">Pax credit card</option>
                <option value="Cash">Cash</option>
                <option value="FCD">FCD</option>
                <option value="FCC">FCC</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Total (USD)</label>
              <input type="number" step="0.01" min="0.01" required value={cpiAmt} onChange={(e) => setCpiAmt(e.target.value)} placeholder="0.00" className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white font-bold" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Proof / Receipt (PDF or Image)</label>
              <input
                ref={cpiFileRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setCpiProofFile(e.target.files?.[0] || null)}
                className="w-full text-[11px] file:mr-2 file:py-1.5 file:px-2.5 file:rounded-lg file:border-0 file:bg-sky-50 file:text-sky-700 file:font-semibold bg-white border border-slate-200 rounded-xl px-1.5 py-1"
              />
            </div>
            <button
              type="submit"
              disabled={savingCpi}
              className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {savingCpi ? 'Adding...' : '+ Add Payment Row'}
            </button>
          </form>
        </div>
      )}

      {/* ==================== TAB 7: PAYMENT HISTORY TO PCLAX ==================== */}
      {activeTab === 'payment-pclax' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
          <div>
            <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
              Payment History to PCLAX (Head Office Remittances)
            </h2>
            <p className="text-[11px] text-slate-500">
              Track remittances made to Princess Cruises Los Angeles (PCLAX).
            </p>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Mode of Payment</th>
                  <th className="py-2.5 px-3 text-right">Total (USD)</th>
                  <th className="py-2.5 px-3">PROOF</th>
                  <th className="py-2.5 px-3 w-16"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pclaxLedger.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-6 text-center text-slate-400">
                      No PCLAX remittances recorded yet. Add a remittance row below.
                    </td>
                  </tr>
                ) : (
                  pclaxLedger.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3 font-mono">{r.pay_date}</td>
                      <td className="py-2.5 px-3 font-semibold text-navy-900">{r.description}</td>
                      <td className="py-2.5 px-3">{r.mode_of_payment}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-rose-700">{formatUsd(r.amount_usd)}</td>
                      <td className="py-2.5 px-3">
                        {r.proof_url ? (
                          <button
                            type="button"
                            onClick={() => openProtectedFile(r.proof_url, (m) => onShowToast(m, 'error'))}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                          >
                            View Proof ↗
                          </button>
                        ) : (
                          <label className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-semibold text-[11px] cursor-pointer inline-block">
                            <span>{uploadingProofKey === `pclax-${r.id}` ? 'Uploading...' : '+ Upload Proof'}</span>
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png"
                              className="hidden"
                              onChange={(e) => handleUploadLedgerProof('pclax', r.id, e.target.files?.[0])}
                            />
                          </label>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeletePclaxPayment(r.id)}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-navy-900">
                  <td colSpan="3" className="py-2.5 px-3">Grand Total</td>
                  <td className="py-2.5 px-3 text-right text-rose-700">{formatUsd(pclaxLedgerTotal)}</td>
                  <td colSpan="2"></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <form onSubmit={handleAddPclaxPayment} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200 items-end">
            <div>
              <label className="block font-semibold mb-1">Date</label>
              <input type="date" required value={pcDate} onChange={(e) => setPcDate(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Description</label>
              <input required value={pcDesc} onChange={(e) => setPcDesc(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Mode of Payment</label>
              <select value={pcMode} onChange={(e) => setPcMode(e.target.value)} className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white">
                <option value="Company CC - GJN">Company CC - GJN</option>
                <option value="Holding Account">Holding Account</option>
                <option value="Wire / Bank Remittance">Wire / Bank Remittance</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Total (USD)</label>
              <input type="number" step="0.01" min="0.01" required value={pcAmt} onChange={(e) => setPcAmt(e.target.value)} placeholder="0.00" className="w-full px-2.5 py-2 border border-slate-200 rounded-xl bg-white font-bold" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Proof / Receipt (PDF or Image)</label>
              <input
                ref={pcFileRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setPcProofFile(e.target.files?.[0] || null)}
                className="w-full text-[11px] file:mr-2 file:py-1.5 file:px-2.5 file:rounded-lg file:border-0 file:bg-sky-50 file:text-sky-700 file:font-semibold bg-white border border-slate-200 rounded-xl px-1.5 py-1"
              />
            </div>
            <button
              type="submit"
              disabled={savingPc}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {savingPc ? 'Adding...' : '+ Add Remittance Row'}
            </button>
          </form>
        </div>
      )}

      {/* ==================== TAB 8: ADDITIONAL NOTES ==================== */}
      {activeTab === 'notes' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
                Additional Notes &amp; Promo Terms
              </h2>
              <p className="text-[11px] text-slate-500">
                Staff remarks, promo conditions, dining seating preferences, and special guest requests.
              </p>
            </div>
            {!isFinance && (
              <button
                type="button"
                disabled={savingFull}
                onClick={() => onSaveAll()}
                className="px-4 py-2 rounded-xl bg-navy-900 text-white font-bold cursor-pointer"
              >
                {savingFull ? 'Saving...' : 'Save Notes'}
              </button>
            )}
          </div>
          <div>
            <label className="block font-semibold mb-1">Promo Terms / Conditions</label>
            <input
              disabled={isFinance}
              value={bPromoTerms}
              onChange={(e) => setBPromoTerms(e.target.value)}
              placeholder="e.g. Non-refundable deposit, Princess Plus included"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Additional Staff Remarks &amp; Passenger Requests</label>
            <textarea
              disabled={isFinance}
              rows="6"
              value={bAdditionalNotes}
              onChange={(e) => setBAdditionalNotes(e.target.value)}
              placeholder="Enter wheelchair assistance, bed configuration, anniversary notes, or internal booking remarks..."
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white leading-relaxed"
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 9: CHECKLIST ==================== */}
      {activeTab === 'checklist' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-display font-bold text-navy-900 uppercase tracking-wide">
                Booking Completion Checklist
              </h2>
              <p className="text-[11px] text-slate-500">
                {bChecklist.filter((c) => c.done).length} of {bChecklist.length} operational steps completed
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {bChecklist.map((item) => (
              <label
                key={item.id}
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition ${
                  item.done ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50/60 border-slate-200 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={Boolean(item.done)}
                    onChange={() => toggleChecklistItem(item.id)}
                    className="w-4 h-4 cursor-pointer"
                  />
                  <span className={`font-semibold ${item.done ? 'line-through text-slate-500' : 'text-navy-900'}`}>
                    {item.label}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    item.done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {item.done ? 'Done' : 'Pending'}
                </span>
              </label>
            ))}
          </div>

          {!isFinance && (
            <form onSubmit={handleAddChecklistTask} className="flex gap-2 pt-2">
              <input
                value={newTaskLabel}
                onChange={(e) => setNewTaskLabel(e.target.value)}
                placeholder="Add custom checklist task..."
                className="flex-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-sky-700 text-white font-bold cursor-pointer"
              >
                + Add Task
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
