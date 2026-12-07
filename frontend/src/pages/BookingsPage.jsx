import { useState } from 'react';
import api from '../api/client';
import Drawer from '../components/Drawer';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { openProtectedFile } from '../utils/files';
import { formatUsd } from '../utils/format';

export default function BookingsPage({
  bookings,
  sheets,
  search,
  setSearch,
  userRole,
  onOpenSheet,
  onRefresh,
  onShowToast,
}) {
  const [sourceFilter, setSourceFilter] = useState('all');
  const [shipFilter, setShipFilter] = useState('all');
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [autoImporting, setAutoImporting] = useState(false);

  // Upload confirmation modal state
  const [nbCode, setNbCode] = useState('');
  const [nbSheet, setNbSheet] = useState('AUTO');
  const [nbSource, setNbSource] = useState('Agent');
  const [nbCabin, setNbCabin] = useState('');
  const [nbPass, setNbPass] = useState('');
  const [nbPax, setNbPax] = useState(2);
  const [nbDue, setNbDue] = useState(4800);
  const [nbReceived, setNbReceived] = useState(0);
  const [nbAgentComm, setNbAgentComm] = useState(15);
  const [nbPromoCode, setNbPromoCode] = useState('');
  const [nbPromoTerms, setNbPromoTerms] = useState('');
  const [nbFile, setNbFile] = useState(null);
  const [parsedPreview, setParsedPreview] = useState(null);
  const [parsedPaxItems, setParsedPaxItems] = useState([]);
  const [parsedCancellations, setParsedCancellations] = useState([]);

  // Edit Booking Drawer state
  const [editBooking, setEditBooking] = useState(null);
  const [editPaxList, setEditPaxList] = useState([]);
  const [changeLogs, setChangeLogs] = useState([]);
  const [bSheetId, setBSheetId] = useState('');
  const [bSource, setBSource] = useState('Agent');
  const [bVoyage, setBVoyage] = useState('');
  const [bShip, setBShip] = useState('');
  const [bSailing, setBSailing] = useState('');
  const [bCabin, setBCabin] = useState('');
  const [bDueDate, setBDueDate] = useState('');
  const [bStatus, setBStatus] = useState('Open');
  const [bCancelled, setBCancelled] = useState(false);
  const [bAgentComm, setBAgentComm] = useState(15);
  const [bPromoCode, setBPromoCode] = useState('');
  const [bPromoTerms, setBPromoTerms] = useState('');
  const [newPaxName, setNewPaxName] = useState('');
  const [newPaxRate, setNewPaxRate] = useState('');

  const isFinance = userRole === 'Finance';
  const ships = [...new Set(bookings.map((b) => b.ship))];
  const filtered = bookings.filter((b) => {
    if (sourceFilter !== 'all' && b.source !== sourceFilter) return false;
    if (shipFilter !== 'all' && b.ship !== shipFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        b.code.toLowerCase().includes(q) ||
        b.passengers.toLowerCase().includes(q) ||
        b.sheet_name.toLowerCase().includes(q) ||
        b.voyage.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const adjustVisa = async (code, delta) => {
    try {
      await api.patch(`/api/bookings/${code}/visa`, { delta });
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to update Visa Ready', 'error');
    }
  };

  const toggleSelectCode = (code) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const downloadConfirmationCopy = async (codes, copyType) => {
    try {
      const res = await api.get('/api/bookings/generate-confirmation-pdf', {
        params: { codes: codes.join(','), copy_type: copyType },
        responseType: 'blob',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(res.data);
      a.download = `CPI_${codes.join('_')}_${copyType}.pdf`;
      a.click();
      onShowToast(`Generated CPI ${copyType} copy PDF!`);
    } catch {
      onShowToast('Failed to generate confirmation PDF', 'error');
    }
  };

  const openManageDrawer = async (b) => {
    setEditBooking(b);
    setBSheetId(b.sheet_id);
    setBSource(b.source);
    setBVoyage(b.voyage);
    setBShip(b.ship);
    setBSailing(b.sailing);
    setBCabin(b.cabin);
    setBDueDate(b.due_date);
    setBStatus(b.status);
    setBCancelled(Boolean(b.cancelled));
    setBAgentComm(b.agent_comm_pct ?? 15);
    setBPromoCode(b.promo_code || '');
    setBPromoTerms(b.promo_terms || '');
    try {
      const [paxRes, histRes] = await Promise.all([
        api.get(`/api/bookings/${b.code}/passengers`),
        api.get(`/api/bookings/${b.code}/history`),
      ]);
      setEditPaxList(paxRes.data);
      setChangeLogs(histRes.data);
    } catch {
      setEditPaxList([]);
      setChangeLogs([]);
    }
  };

  const saveBookingMeta = async (e) => {
    e.preventDefault();
    if (!editBooking) return;
    try {
      const { data } = await api.patch(`/api/bookings/${editBooking.code}`, {
        sheet_id: bSheetId,
        source: bSource,
        voyage: bVoyage,
        ship: bShip,
        sailing: bSailing,
        cabin: bCabin,
        due_date: bDueDate,
        status: bStatus,
        cancelled: bCancelled,
        agent_comm_pct: Number(bAgentComm),
        promo_code: bPromoCode,
        promo_terms: bPromoTerms,
      });
      onShowToast(`Saved changes for ${editBooking.code}`);
      onRefresh();
      openManageDrawer(data);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Save failed', 'error');
    }
  };

  const savePassengerFull = async (p) => {
    try {
      await api.patch(`/api/bookings/passengers/${p.id}`, {
        full_name: p.full_name,
        dob: p.dob,
        address: p.address,
        email: p.email,
        phone: p.phone,
        visa_ready: Boolean(p.visa_ready),
        cruise_rate: Number(p.cruise_rate || 0),
        fcc_goodwill: Number(p.fcc_goodwill || 0),
        agent_comm_pct: Number(p.agent_comm_pct || 0),
        cfw: Number(p.cfw || 0),
        port_expenses: Number(p.port_expenses || 0),
        govt_taxes: Number(p.govt_taxes || 0),
        dep_fcd: Number(p.dep_fcd || 0),
        full_paid: Number(p.full_paid || 0),
      });
      onShowToast(`Updated ${p.full_name} & recalculated totals`);
      onRefresh();
      if (editBooking) openManageDrawer(editBooking);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Save failed', 'error');
    }
  };

  const handleAddPassenger = async (e) => {
    e.preventDefault();
    if (!editBooking || !newPaxName.trim()) return;
    try {
      await api.post(`/api/bookings/${editBooking.code}/passengers`, null, {
        params: {
          full_name: newPaxName.trim(),
          cruise_rate: Number(newPaxRate || 0),
        },
      });
      setNewPaxName('');
      setNewPaxRate('');
      onShowToast('Passenger added to booking');
      onRefresh();
      openManageDrawer(editBooking);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to add passenger', 'error');
    }
  };

  // 1-Click PDF Auto-Import -> Create Booking -> Open Edit Drawer immediately!
  const handleOneClickPdfAutoCreate = async (file) => {
    if (!file) return;
    setAutoImporting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('source', nbSource);
      formData.append('sheet_id', nbSheet || 'AUTO');
      formData.append('agent_comm_pct', String(nbAgentComm));
      const { data: created } = await api.post('/api/bookings/auto-import-pdf', formData);
      setUploadOpen(false);
      setNbFile(null);
      setParsedPreview(null);
      onShowToast(
        `Auto-imported Booking ${created.code} (${created.pax} pax, ${formatUsd(created.total_due)}) from PDF!`
      );
      await onRefresh();
      openManageDrawer(created);
    } catch (err) {
      // If duplicate or error, fall back to preview so user sees exact extracted details
      onShowToast(err.response?.data?.detail || 'Could not auto-create; check extracted fields below', 'error');
    } finally {
      setAutoImporting(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    setNbFile(file || null);
    if (!file) return;
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post('/api/bookings/parse-pdf', formData);
      setParsedPreview(data);
      if (data.code) setNbCode(data.code);
      if (data.cabin) setNbCabin(data.cabin);
      if (data.passengers) setNbPass(data.passengers);
      if (data.pax) setNbPax(data.pax);
      if (data.total_due) setNbDue(data.total_due);
      if (data.amount_received !== undefined) setNbReceived(data.amount_received);
      if (data.passenger_items) setParsedPaxItems(data.passenger_items);
      if (data.cancellations) setParsedCancellations(data.cancellations);
      onShowToast(`PDF parsed: ${data.code} (${data.pax} pax) — review or click Auto-Create`, 'info');
    } catch {
      onShowToast(`PDF attached: ${file.name}`, 'info');
    }
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    try {
      const formData = new FormData();
      formData.append('code', nbCode);
      formData.append('sheet_id', nbSheet || 'AUTO');
      formData.append('source', nbSource);
      formData.append('cabin', nbCabin);
      formData.append('passengers', nbPass);
      formData.append('pax', String(nbPax));
      formData.append('total_due', String(nbDue));
      formData.append('amount_received', String(nbReceived || 0));
      formData.append('agent_comm_pct', String(nbAgentComm));
      formData.append('promo_code', nbPromoCode);
      formData.append('promo_terms', nbPromoTerms);
      formData.append('passenger_items_json', JSON.stringify(parsedPaxItems));
      formData.append('cancellations_json', JSON.stringify(parsedCancellations));
      if (nbFile) {
        formData.append('file', nbFile);
      }
      const { data: created } = await api.post('/api/bookings/upload-confirmation', formData);
      setUploadOpen(false);
      setNbCode('');
      setNbCabin('');
      setNbPass('');
      setNbFile(null);
      setParsedPreview(null);
      setParsedPaxItems([]);
      onShowToast(`Booking ${created.code} created!`);
      await onRefresh();
      openManageDrawer(created);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to create booking', 'error');
    }
  };

  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">
            Manage Booking &amp; Confirmations
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {bookings.length} reservations · Upload Princess ticket PDF to auto-create booking, or click <strong>Edit</strong> on any row
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedCodes.length > 0 && (
            <>
              <button
                onClick={() => downloadConfirmationCopy(selectedCodes, 'agent')}
                className="px-3.5 py-2 bg-white border border-sky-300 text-sky-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Agent Copy PDF ({selectedCodes.length})
              </button>
              <button
                onClick={() => downloadConfirmationCopy(selectedCodes, 'passenger')}
                className="px-3.5 py-2 bg-white border border-emerald-300 text-emerald-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Passenger Copy PDF ({selectedCodes.length})
              </button>
            </>
          )}
          {!isFinance && (
            <button
              onClick={() => {
                setNbSheet('AUTO');
                setParsedPreview(null);
                setNbFile(null);
                setUploadOpen(true);
              }}
              className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-sm cursor-pointer"
            >
              + Upload Confirmation PDF
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-card flex flex-wrap gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search booking code, passenger, voyage..."
          className="flex-1 min-w-[200px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none"
        />
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="all">All Sources</option>
          <option value="Direct">Direct</option>
          <option value="Lead">Lead</option>
          <option value="Agent">Agent</option>
        </select>
        <select
          value={shipFilter}
          onChange={(e) => setShipFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
        >
          <option value="all">All Ships</option>
          {ships.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-3 w-8"></th>
                <th className="py-3 px-3">Booking &amp; Edit</th>
                <th className="py-3 px-3">Handling Agent / Sheet</th>
                <th className="py-3 px-3">Voyage / Ship</th>
                <th className="py-3 px-3">Cabin</th>
                <th className="py-3 px-3">Passengers</th>
                <th className="py-3 px-3 text-right">Due / Bal</th>
                {!isFinance && <th className="py-3 px-3 text-center">Visa Ready</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((b) => (
                <tr
                  key={b.code}
                  className={`hover:bg-slate-50/80 ${
                    b.cancelled ? 'opacity-65 bg-slate-50' : ''
                  }`}
                >
                  <td className="py-3 px-3">
                    <input
                      type="checkbox"
                      checked={selectedCodes.includes(b.code)}
                      onChange={() => toggleSelectCode(b.code)}
                      className="cursor-pointer"
                    />
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => openManageDrawer(b)}
                        className="font-bold text-sm text-sky-700 hover:underline cursor-pointer"
                      >
                        {b.code}
                      </button>
                      <button
                        onClick={() => openManageDrawer(b)}
                        className="px-2 py-0.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {b.source}
                      {b.cancelled && <span className="ml-1 text-rose-600 font-semibold">· Cancelled</span>}
                    </div>
                    {b.confirmation_pdf_url && (
                      <button
                        type="button"
                        onClick={() => openProtectedFile(b.confirmation_pdf_url, (msg) => onShowToast(msg, 'error'))}
                        className="block text-[10px] font-medium text-emerald-600 hover:underline cursor-pointer"
                      >
                        Uploaded PDF ↗
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <button
                      onClick={() => onOpenSheet(b.sheet_id)}
                      className="font-medium text-navy-900 hover:text-sky-700 text-left cursor-pointer"
                    >
                      {b.sheet_name}
                    </button>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-mono font-bold text-navy-900">{b.voyage} · {b.sailing}</div>
                    <div className="text-[11px] text-slate-500">{b.ship}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">{b.cabin}</td>
                  <td className="py-3 px-3 text-slate-600 max-w-[220px]">{b.passengers}</td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <div className="font-bold text-navy-900">{formatUsd(b.balance)}</div>
                    <div className="text-[10px] text-slate-400">of {formatUsd(b.total_due)}</div>
                  </td>
                  {!isFinance && (
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 bg-slate-100 rounded-lg p-1">
                        <button
                          onClick={() => adjustVisa(b.code, -1)}
                          className="w-5 h-5 rounded bg-white text-slate-700 font-bold hover:bg-slate-200 cursor-pointer"
                        >
                          -
                        </button>
                        <span
                          className={`px-1.5 text-xs font-bold ${
                            b.visa_ready === b.visa_total && b.visa_total > 0
                              ? 'text-emerald-600'
                              : 'text-navy-900'
                          }`}
                        >
                          {b.visa_ready}/{b.visa_total}
                        </span>
                        <button
                          onClick={() => adjustVisa(b.code, 1)}
                          className="w-5 h-5 rounded bg-white text-slate-700 font-bold hover:bg-slate-200 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Booking & Passengers Drawer */}
      <Drawer open={Boolean(editBooking)} onClose={() => setEditBooking(null)}>
        {editBooking && (
          <div className="flex flex-col h-full">
            <div className="p-5 bg-navy-900 text-white flex items-start justify-between shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[11px] font-bold">
                    {editBooking.code} · {editBooking.voyage} · {editBooking.ship}
                  </span>
                  <StatusBadge status={editBooking.status} />
                </div>
                <h2 className="text-lg font-display font-bold mt-1.5">
                  Edit Booking ({editBooking.sheet_name})
                </h2>
              </div>
              <button onClick={() => setEditBooking(null)} className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 cursor-pointer">✕</button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {!isFinance && (
                <form onSubmit={saveBookingMeta} className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="font-bold uppercase tracking-wider text-slate-500">Booking Details, Sheet &amp; Commission</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Payment Sheet</label>
                      <select value={bSheetId} onChange={(e) => setBSheetId(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white">
                        {sheets.map((s) => (
                          <option key={s.id} value={s.id}>{s.name} ({s.voyage})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Source</label>
                      <select value={bSource} onChange={(e) => setBSource(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white">
                        <option value="Agent">Agent</option>
                        <option value="Direct">Direct</option>
                        <option value="Lead">Lead</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Agent Comm %</label>
                      <input type="number" step="0.5" value={bAgentComm} onChange={(e) => setBAgentComm(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Voyage #</label>
                      <input value={bVoyage} onChange={(e) => setBVoyage(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Ship</label>
                      <input value={bShip} onChange={(e) => setBShip(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Sailing Date</label>
                      <input value={bSailing} onChange={(e) => setBSailing(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Cabin / Stateroom</label>
                      <input value={bCabin} onChange={(e) => setBCabin(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Full Payment Due</label>
                      <input value={bDueDate} onChange={(e) => setBDueDate(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Status</label>
                      <select value={bStatus} onChange={(e) => setBStatus(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white">
                        <option>Open</option>
                        <option>Deposit paid</option>
                        <option>Full payment due soon</option>
                        <option>Fully Paid</option>
                        <option>Cancelled</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Promo Code</label>
                      <input value={bPromoCode} onChange={(e) => setBPromoCode(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Promo Terms</label>
                      <input value={bPromoTerms} onChange={(e) => setBPromoTerms(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <label className="inline-flex items-center gap-2 font-semibold text-rose-700 cursor-pointer">
                      <input type="checkbox" checked={bCancelled} onChange={(e) => { setBCancelled(e.target.checked); if (e.target.checked) setBStatus('Cancelled'); }} />
                      Mark Booking Cancelled (zeroes fares, keeps deposits)
                    </label>
                    <button type="submit" className="px-4 py-1.5 bg-navy-900 text-white rounded-lg font-semibold cursor-pointer">Save Booking Changes</button>
                  </div>
                </form>
              )}

              {/* Passengers & Pricing Editor */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold uppercase tracking-wider text-slate-500">
                    Passengers &amp; Pricing ({editPaxList.length}) {isFinance ? '· PII Masked for Finance Role' : ''}
                  </div>
                </div>

                {editPaxList.map((p, idx) => (
                  <div key={p.id} className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-navy-900">Pax #{idx + 1}: {p.full_name}</span>
                      <span className="text-[11px] text-slate-500">
                        Total Due: <strong className="text-navy-900">{formatUsd(p.total_due)}</strong> · Bal: <strong className="text-rose-600">{formatUsd(p.balance_due)}</strong> · GSA: <strong className="text-emerald-700">{formatUsd(p.gsa_rev)}</strong>
                      </span>
                    </div>
                    {!isFinance && (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-500">Full Name</label>
                            <input
                              value={p.full_name}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, full_name: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1 border rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">DOB</label>
                            <input
                              value={p.dob}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, dob: e.target.value }; setEditPaxList(next); }}
                              placeholder="YYYY-MM-DD"
                              className="w-full px-2 py-1 border rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">Email</label>
                            <input
                              value={p.email}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, email: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1 border rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">Phone</label>
                            <input
                              value={p.phone}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, phone: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1 border rounded-lg"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[10px] text-slate-500">Address</label>
                            <input
                              value={p.address}
                              onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, address: e.target.value }; setEditPaxList(next); }}
                              className="w-full px-2 py-1 border rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 bg-slate-50 p-2 rounded-lg">
                          <div>
                            <label className="block text-[10px] text-slate-500">Cruise Rate</label>
                            <input type="number" step="0.01" value={p.cruise_rate} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, cruise_rate: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-white" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">FCC</label>
                            <input type="number" step="0.01" value={p.fcc_goodwill} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, fcc_goodwill: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-white" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">AGT %</label>
                            <input type="number" step="0.5" value={p.agent_comm_pct} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, agent_comm_pct: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-white" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">Port / NCF</label>
                            <input type="number" step="0.01" value={p.port_expenses} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, port_expenses: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-white" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">Taxes</label>
                            <input type="number" step="0.01" value={p.govt_taxes} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, govt_taxes: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-white" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">DEP (FCD)</label>
                            <input type="number" step="0.01" value={p.dep_fcd} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, dep_fcd: e.target.value }; setEditPaxList(next); }} className="w-full px-1.5 py-1 border rounded bg-white" />
                          </div>
                        </div>

                        <div className="flex items-center justify-between">
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                            <input type="checkbox" checked={Boolean(p.visa_ready)} onChange={(e) => { const next = [...editPaxList]; next[idx] = { ...p, visa_ready: e.target.checked }; setEditPaxList(next); }} />
                            Visa Ready
                          </label>
                          <button onClick={() => savePassengerFull(p)} className="px-3 py-1 bg-sky-600 text-white rounded-lg font-semibold cursor-pointer">Save Passenger &amp; Recalculate</button>
                        </div>
                      </>
                    )}
                  </div>
                ))}

                {!isFinance && (
                  <form onSubmit={handleAddPassenger} className="flex gap-2 p-2.5 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                    <input value={newPaxName} onChange={(e) => setNewPaxName(e.target.value)} placeholder="Add passenger name (e.g. DELA CRUZ, JUAN MR)" className="flex-1 px-2.5 py-1.5 border rounded-lg bg-white" />
                    <input type="number" step="0.01" value={newPaxRate} onChange={(e) => setNewPaxRate(e.target.value)} placeholder="Cruise Rate $" className="w-28 px-2.5 py-1.5 border rounded-lg bg-white" />
                    <button type="submit" className="px-3 py-1.5 bg-navy-900 text-white rounded-lg font-semibold cursor-pointer">+ Add Pax</button>
                  </form>
                )}
              </div>

              {/* Field Change History */}
              <div className="space-y-2">
                <div className="font-bold uppercase tracking-wider text-slate-500">Field Change History</div>
                {changeLogs.length === 0 ? (
                  <div className="text-slate-400">No field edits recorded yet.</div>
                ) : (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {changeLogs.slice(0, 15).map((cl) => (
                      <div key={cl.id} className="p-2.5 flex justify-between text-[11px]">
                        <div>
                          <span className="font-bold text-navy-900">{cl.field_name}</span>:{' '}
                          <span className="line-through text-rose-500">{cl.old_value}</span> →{' '}
                          <span className="text-emerald-700 font-semibold">{cl.new_value}</span>
                        </div>
                        <div className="text-slate-400">{cl.changed_by} · {cl.changed_at}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-between gap-2 shrink-0">
              <div className="flex gap-2">
                <button onClick={() => downloadConfirmationCopy([editBooking.code], 'agent')} className="px-3.5 py-2 bg-white border border-sky-200 text-sky-700 rounded-xl text-xs font-semibold cursor-pointer">CPI Agent Copy PDF</button>
                <button onClick={() => downloadConfirmationCopy([editBooking.code], 'passenger')} className="px-3.5 py-2 bg-white border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold cursor-pointer">CPI Passenger Copy PDF</button>
              </div>
              <button onClick={() => setEditBooking(null)} className="px-4 py-2 bg-navy-900 text-white rounded-xl text-xs font-semibold cursor-pointer">Done</button>
            </div>
          </div>
        )}
      </Drawer>

      {/* Upload Confirmation PDF Modal */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} maxWidth="max-w-xl">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-navy-900">
            Upload Princess Ticket / Confirmation PDF
          </h3>
          <button onClick={() => setUploadOpen(false)} className="text-slate-400 cursor-pointer">✕</button>
        </div>
        <div className="p-5 space-y-4 text-xs">
          {/* 1-Click Auto-Import Dropzone */}
          <div className="border-2 border-dashed border-sky-300 bg-sky-50/40 rounded-2xl p-4 space-y-3">
            <div>
              <div className="font-bold text-sm text-navy-900">
                Select Princess Booking Confirmation PDF
              </div>
              <div className="text-slate-500 mt-0.5">
                Automatically extracts Booking Code, Agent/Sheet, Voyage, Ship, Cabin, Passengers, Fares, NCF &amp; Payment Received.
              </div>
            </div>
            <input
              type="file"
              accept=".pdf"
              onChange={handleFileChange}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            />
            {nbFile && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-emerald-700 font-semibold">
                  Extracted: {parsedPreview?.code || nbCode} · {parsedPreview?.voyage} · {parsedPreview?.pax} Pax · {formatUsd(parsedPreview?.total_due || nbDue)}
                </span>
                <button
                  type="button"
                  disabled={autoImporting}
                  onClick={() => handleOneClickPdfAutoCreate(nbFile)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {autoImporting ? 'Importing...' : 'Auto-Create Booking & Edit →'}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleCreateBooking} className="space-y-3">
            <div className="text-[11px] font-bold uppercase text-slate-400">
              Or Review / Edit Extracted Fields Before Creating
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Booking Code</label>
                <input required value={nbCode} onChange={(e) => setNbCode(e.target.value)} placeholder="e.g. ML5N6J" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Source</label>
                <select value={nbSource} onChange={(e) => setNbSource(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                  <option value="Agent">Agent</option>
                  <option value="Direct">Direct</option>
                  <option value="Lead">Lead</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Sheet</label>
                <select value={nbSheet} onChange={(e) => setNbSheet(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                  <option value="AUTO">Auto-Match / Create from PDF</option>
                  {sheets.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Cabin</label>
                <input required value={nbCabin} onChange={(e) => setNbCabin(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Agent Comm %</label>
                <input type="number" step="0.5" value={nbAgentComm} onChange={(e) => setNbAgentComm(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Passengers</label>
              <input required value={nbPass} onChange={(e) => setNbPass(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold mb-1">Pax</label>
                <input type="number" min="1" required value={nbPax} onChange={(e) => setNbPax(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Total Fare ($)</label>
                <input type="number" step="0.01" required value={nbDue} onChange={(e) => setNbDue(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Paid ($)</label>
                <input type="number" step="0.01" value={nbReceived} onChange={(e) => setNbReceived(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Promo Code</label>
                <input value={nbPromoCode} onChange={(e) => setNbPromoCode(e.target.value)} placeholder="e.g. NLW" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setUploadOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-navy-900 text-white font-semibold cursor-pointer">Create &amp; Edit Booking</button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
