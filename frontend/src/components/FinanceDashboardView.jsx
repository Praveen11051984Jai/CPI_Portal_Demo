import { useEffect, useState } from 'react';
import api from '../api/client';
import Modal from './Modal';
import StatusBadge from './StatusBadge';
import { formatPhpRaw, formatUsd } from '../utils/format';

const round2 = (n) => Math.round((Number.isFinite(Number(n)) ? Number(n) : 0) * 100) / 100;

const formatAccUsd = (v) => {
  const n = round2(v);
  if (n < -0.004) return `(${formatUsd(Math.abs(n))})`;
  return formatUsd(n);
};

export default function FinanceDashboardView({
  financeOverview,
  onOpenSheet,
  onOpenBooking,
  onRefreshFinance,
  onRefreshApp,
  onShowToast,
}) {
  const bookings = financeOverview?.approved_bookings || [];
  const totals = financeOverview?.totals || {};

  const [expandedCode, setExpandedCode] = useState(null);
  const [dateEdits, setDateEdits] = useState({});
  const [savingDatesCode, setSavingDatesCode] = useState(null);

  // Payment Modal State ('deposit' | 'final')
  const [payModal, setPayModal] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('Bank Transfer');
  const [payBank, setPayBank] = useState('BPI');
  const [payOrNum, setPayOrNum] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  // Remit to PC-LA Modal State
  const [remitBooking, setRemitBooking] = useState(null);
  const [remitDate, setRemitDate] = useState(new Date().toISOString().slice(0, 10));
  const [remitRef, setRemitRef] = useState('');
  const [remitChannel, setRemitChannel] = useState('RMTNCE');
  const [remitAmt, setRemitAmt] = useState('');
  const [remitNotes, setRemitNotes] = useState('');
  const [submittingRemit, setSubmittingRemit] = useState(false);

  useEffect(() => {
    const next = {};
    bookings.forEach((b) => {
      next[b.code] = {
        final_payment_due_date: b.final_payment_due_date || '',
        deposit_due_amount: b.deposit_due_amount ?? 0,
        deposit_due_date: b.deposit_due_date || '',
      };
    });
    setDateEdits(next);
  }, [financeOverview]);

  const openReceiveModal = (b, stage) => {
    const defaultAmt = stage === 'deposit' ? b.deposit_due_amount : Math.max(0, b.final_due_payment);
    setPayModal({ booking: b, stage });
    setPayAmount(String(round2(defaultAmt)));
    setPayMode(stage === 'deposit' ? 'FCD' : 'Bank Transfer');
    setPayBank('BPI');
    setPayOrNum(`OR-2026-${Math.floor(100 + Math.random() * 900)}`);
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayNotes('');
  };

  const handleSaveDates = async (code) => {
    const rowEdit = dateEdits[code];
    if (!rowEdit) return;
    setSavingDatesCode(code);
    try {
      await api.patch(`/api/payments/finance/bookings/${code}/dates`, {
        final_payment_due_date: rowEdit.final_payment_due_date,
        deposit_due_amount: Number(rowEdit.deposit_due_amount) || 0,
        deposit_due_date: rowEdit.deposit_due_date,
      });
      onShowToast(`Saved Finance schedule & 30% deposit for ${code}`);
      await onRefreshFinance();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to save dates', 'error');
    } finally {
      setSavingDatesCode(null);
    }
  };

  const handleSubmitReceivePayment = async (e) => {
    e.preventDefault();
    if (!payModal) return;
    setSubmittingPay(true);
    try {
      const { data } = await api.post(
        `/api/payments/finance/bookings/${payModal.booking.code}/receive-payment`,
        {
          payment_stage: payModal.stage,
          amount_received: Number(payAmount) || 0,
          payment_mode: payMode,
          bank_account: payBank,
          or_number: payOrNum,
          date_paid: payDate,
          notes: payNotes,
        }
      );
      onShowToast(
        `${payModal.stage === 'deposit' ? 'Deposit' : 'Final Payment'} posted (${formatUsd(
          data.amount_received
        )}, OR# ${payOrNum})! Remaining balance: ${formatUsd(data.new_balance)}`
      );
      setPayModal(null);
      await Promise.all([onRefreshFinance(), onRefreshApp()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to record payment', 'error');
    } finally {
      setSubmittingPay(false);
    }
  };

  const openRemitModal = (b) => {
    setRemitBooking(b);
    setRemitDate(new Date().toISOString().slice(0, 10));
    setRemitRef(`PCLA-${b.code}-${Math.floor(100 + Math.random() * 900)}`);
    setRemitChannel('RMTNCE');
    setRemitAmt(String(round2(b.ttl_rmt_to_pcla)));
    setRemitNotes(`Includes Govt Taxes/Z13 (${formatUsd(b.z13_roundoff || b.govt_taxes)})`);
  };

  const handleConfirmRemit = async (e) => {
    e.preventDefault();
    if (!remitBooking) return;
    setSubmittingRemit(true);
    try {
      await api.post(`/api/payments/finance/bookings/${remitBooking.code}/remit-pcla`, {
        remittance_date: remitDate,
        reference_number: remitRef,
        channel: remitChannel,
        amount_usd: Number(remitAmt) || remitBooking.ttl_rmt_to_pcla,
        notes: remitNotes,
      });
      onShowToast(`Marked ${remitBooking.code} remitted to Princess PC-LA (${remitRef})`);
      setRemitBooking(null);
      await Promise.all([onRefreshFinance(), onRefreshApp()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Remittance failed', 'error');
    } finally {
      setSubmittingRemit(false);
    }
  };

  const expandedBooking = bookings.find((b) => b.code === expandedCode) || null;

  return (
    <div className="space-y-5">
      {/* 1. Top Financial KPI Summary Cards (Finance Dashboard Only) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Final Due Receivable
          </div>
          <div className="text-2xl font-display font-extrabold text-navy-900 mt-1.5">
            {formatUsd(totals.total_final_due_receivable ?? 0)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Remaining balance (SUM W)
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-sky-200 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
            Total Deposit Due (30%)
          </div>
          <div className="text-2xl font-display font-extrabold text-sky-800 mt-1.5">
            {formatUsd(totals.total_deposit_due ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Unpaid Deposit: {formatUsd(totals.total_deposit_unpaid ?? 0)}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Comm Fare
          </div>
          <div className="text-2xl font-display font-extrabold text-navy-900 mt-1.5">
            {formatUsd(totals.total_comm_fare ?? 0)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Commissionable Base SUM(X)
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-rose-200 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
            Total Remittance to PC-LA
          </div>
          <div className="text-2xl font-display font-extrabold text-rose-700 mt-1.5">
            {formatUsd(totals.ttl_rmt_to_pcla ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Incl. Taxes &amp; Z13: {formatUsd(totals.govt_taxes_and_z13 ?? 0)}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-emerald-200 shadow-card">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Total GSA Revenue
          </div>
          <div className="text-2xl font-display font-extrabold text-emerald-700 mt-1.5">
            {formatUsd(totals.gsa_rev_usd ?? 0)}
          </div>
          <div className="text-[11px] text-amber-800 font-semibold mt-0.5">
            PHP: {formatPhpRaw(totals.gsa_rev_php ?? 0)}
          </div>
        </div>
      </div>

      {/* 2. Main Finance Table — Aggregated by Approved Booking ID */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-bold text-navy-900">
              Approved Bookings Financial Ledger (Aggregated by Booking ID)
            </h2>
            <p className="text-xs text-slate-500">
              Click any blue <strong>Booking ID</strong> to inspect passenger-level Excel formulas (H–Z), CPI OR# history, and Princess PC-LA remittance.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-slate-100 text-navy-900 text-xs font-bold">
            {bookings.length} Approved Booking ID(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                <th className="py-3 px-3">Booking ID</th>
                <th className="py-3 px-3 text-right">Final Due Payment</th>
                <th className="py-3 px-3">Final Payment Due Date</th>
                <th className="py-3 px-3 text-right">Deposit Due (30%)</th>
                <th className="py-3 px-3">Deposit Due Date</th>
                <th className="py-3 px-3 text-right">COMM FARE</th>
                <th className="py-3 px-3 text-right">TTL RMT to PC-LA</th>
                <th className="py-3 px-3 text-right">GSA REV</th>
                <th className="py-3 px-3 text-right">Payment Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan="9" className="py-10 text-center text-slate-400">
                    No Approved bookings in Finance yet. Approve a booking in Approvals first.
                  </td>
                </tr>
              ) : (
                bookings.map((b) => {
                  const rowEdit = dateEdits[b.code] || {
                    final_payment_due_date: b.final_payment_due_date,
                    deposit_due_amount: b.deposit_due_amount,
                    deposit_due_date: b.deposit_due_date,
                  };
                  const isExpanded = expandedCode === b.code;
                  return (
                    <tr
                      key={b.code}
                      className={`hover:bg-sky-50/40 transition ${isExpanded ? 'bg-sky-50/60' : ''}`}
                    >
                      <td className="py-3 px-3 align-top">
                        <button
                          type="button"
                          onClick={() => setExpandedCode(isExpanded ? null : b.code)}
                          className="font-bold text-sm text-sky-700 hover:underline cursor-pointer inline-flex items-center gap-1"
                        >
                          {b.code}
                          <span className="text-[10px] text-slate-400">{isExpanded ? '▲' : '▼'}</span>
                        </button>
                        <div className="text-[11px] font-semibold text-navy-900 mt-0.5">
                          {b.travel_agency}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {b.pax} pax · {b.voyage}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                        <div className={`font-bold text-sm ${b.final_payment_paid ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {formatUsd(b.final_due_payment)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          of {formatUsd(b.total_due)}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="flex items-center gap-1">
                          <input
                            value={rowEdit.final_payment_due_date}
                            onChange={(e) =>
                              setDateEdits((prev) => ({
                                ...prev,
                                [b.code]: { ...rowEdit, final_payment_due_date: e.target.value },
                              }))
                            }
                            onBlur={() => handleSaveDates(b.code)}
                            className="w-28 px-2 py-1 border border-slate-200 rounded-lg bg-white text-[11px]"
                          />
                        </div>
                        <div className="mt-1 flex items-center gap-1">
                          <StatusBadge status={b.final_due_badge} />
                          {savingDatesCode === b.code && <span className="text-[10px] text-sky-600">Saving...</span>}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right align-top">
                        <input
                          type="number"
                          step="0.01"
                          value={rowEdit.deposit_due_amount}
                          onChange={(e) =>
                            setDateEdits((prev) => ({
                              ...prev,
                              [b.code]: { ...rowEdit, deposit_due_amount: e.target.value },
                            }))
                          }
                          onBlur={() => handleSaveDates(b.code)}
                          className="w-24 px-2 py-1 border border-slate-200 rounded-lg bg-white text-right font-semibold text-[11px]"
                        />
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Paid U: {formatAccUsd(b.dep_fcd_total)}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <input
                          value={rowEdit.deposit_due_date}
                          onChange={(e) =>
                            setDateEdits((prev) => ({
                              ...prev,
                              [b.code]: { ...rowEdit, deposit_due_date: e.target.value },
                            }))
                          }
                          onBlur={() => handleSaveDates(b.code)}
                          className="w-28 px-2 py-1 border border-slate-200 rounded-lg bg-white text-[11px]"
                        />
                        <div className="mt-1">
                          <StatusBadge status={b.deposit_due_badge} />
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right align-top font-semibold text-navy-900 whitespace-nowrap">
                        {formatUsd(b.comm_fare)}
                      </td>

                      <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                        <div className="font-semibold text-rose-700">{formatUsd(b.ttl_rmt_to_pcla)}</div>
                        <div className="text-[10px] text-slate-400">
                          {b.remitted_to_pcla ? `✓ Remitted (${b.remittance_ref})` : 'Pending PC-LA'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                        <div className="font-bold text-emerald-700">{formatUsd(b.gsa_rev)}</div>
                        <div className="text-[10px] font-semibold text-amber-800">
                          {formatPhpRaw(b.gsa_rev_php)} (ROE {b.roe})
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right align-top space-y-1.5 whitespace-nowrap">
                        <div>
                          <button
                            type="button"
                            onClick={() => openReceiveModal(b, 'deposit')}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                              b.deposit_received
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100'
                                : 'bg-sky-600 hover:bg-sky-700 text-white'
                            }`}
                          >
                            {b.deposit_received ? '✓ Deposit Received' : 'Due Deposit Received'}
                          </button>
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => openReceiveModal(b, 'final')}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                              b.final_payment_paid
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-navy-900 hover:bg-navy-800 text-white'
                            }`}
                          >
                            {b.final_payment_paid ? '✓ Final Payment Paid' : 'Due Final Payment Received'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Expandable Booking ID Detail Panel — Passenger Excel Breakdown & Remittance Ledger */}
      {expandedBooking && (
        <div className="bg-white rounded-2xl border-2 border-sky-300 shadow-card p-5 space-y-5 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-display font-bold text-navy-900">
                  Booking {expandedBooking.code} — Passenger Excel Breakdown &amp; Remittance Ledger
                </h3>
                <StatusBadge status={expandedBooking.status} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Travel Agency: <strong>{expandedBooking.travel_agency}</strong> · {expandedBooking.voyage} · {expandedBooking.ship} · Sailing {expandedBooking.sailing} · Sheet ROE ₱{expandedBooking.roe}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenBooking?.(expandedBooking.code)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                Open 3-Step Wizard
              </button>
              <button
                type="button"
                onClick={() => onOpenSheet?.(expandedBooking.sheet_id)}
                className="px-3 py-1.5 rounded-xl bg-navy-900 text-white text-xs font-semibold cursor-pointer"
              >
                Full Payment Sheet
              </button>
              <button
                type="button"
                onClick={() => setExpandedCode(null)}
                className="px-2.5 py-1.5 rounded-xl text-slate-500 hover:bg-slate-100 text-xs font-bold cursor-pointer"
              >
                ✕ Close
              </button>
            </div>
          </div>

          {/* Passenger-by-Passenger Excel Table */}
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
              <thead>
                <tr className="bg-navy-900 text-white font-bold uppercase text-[10px]">
                  <th className="py-2 px-2.5"># PAX</th>
                  <th className="py-2 px-2.5">Passenger Name</th>
                  <th className="py-2 px-2.5">Cabin</th>
                  <th className="py-2 px-2.5 text-right">Cruise Rate (H)</th>
                  <th className="py-2 px-2.5 text-right">Less AGT % (K)</th>
                  <th className="py-2 px-2.5 text-right">Net Cruise (L)</th>
                  <th className="py-2 px-2.5 text-right">NCF (R+)</th>
                  <th className="py-2 px-2.5 text-right">Govt Taxes (S)</th>
                  <th className="py-2 px-2.5 text-right bg-sky-800">Total Due (T)</th>
                  <th className="py-2 px-2.5 text-right">DEP (FCD) (U)</th>
                  <th className="py-2 px-2.5 text-right">FULL (V)</th>
                  <th className="py-2 px-2.5 text-right bg-rose-900">Balance (W)</th>
                  <th className="py-2 px-2.5 text-right bg-amber-800">Comm Fare (X)</th>
                  <th className="py-2 px-2.5 text-right bg-amber-800">TTL RMT (Y)</th>
                  <th className="py-2 px-2.5 text-right bg-emerald-800">GSA REV (Z)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expandedBooking.passengers.map((p, idx) => (
                  <tr key={p.id || idx} className="hover:bg-slate-50">
                    <td className="py-2 px-2.5 font-mono text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-2.5 font-semibold text-navy-900">{p.full_name}</td>
                    <td className="py-2 px-2.5">{p.stateroom_type || expandedBooking.cabin}</td>
                    <td className="py-2 px-2.5 text-right">{formatUsd(p.cruise_rate)}</td>
                    <td className="py-2 px-2.5 text-right text-amber-700">
                      {p.agent_comm_pct}% {formatAccUsd(p.less_agt)}
                    </td>
                    <td className="py-2 px-2.5 text-right font-semibold">{formatUsd(p.net_cruise)}</td>
                    <td className="py-2 px-2.5 text-right">{formatUsd((p.port_expenses || 0) + (p.ncf_amount || 0))}</td>
                    <td className="py-2 px-2.5 text-right">{formatUsd(p.govt_taxes)}</td>
                    <td className="py-2 px-2.5 text-right font-bold bg-sky-50/70">{formatUsd(p.total_due)}</td>
                    <td className="py-2 px-2.5 text-right text-emerald-700">{formatAccUsd(p.dep_fcd)}</td>
                    <td className="py-2 px-2.5 text-right text-emerald-700">{formatAccUsd(p.full_paid)}</td>
                    <td className="py-2 px-2.5 text-right font-bold text-rose-700 bg-rose-50/50">{formatUsd(p.balance_due)}</td>
                    <td className="py-2 px-2.5 text-right bg-amber-50/40">{formatUsd(p.comm_fare)}</td>
                    <td className="py-2 px-2.5 text-right bg-amber-50/40 font-semibold">{formatUsd(p.ttl_rmt_to_pcla)}</td>
                    <td className="py-2 px-2.5 text-right bg-emerald-50/50 font-bold text-emerald-700">{formatUsd(p.gsa_rev)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-navy-900">
                  <td colSpan="3" className="py-2 px-2.5">BOOKING TOTALS ({expandedBooking.code})</td>
                  <td className="py-2 px-2.5 text-right">{formatUsd(expandedBooking.cruise_fare)}</td>
                  <td className="py-2 px-2.5 text-right">—</td>
                  <td className="py-2 px-2.5 text-right">—</td>
                  <td className="py-2 px-2.5 text-right">{formatUsd(expandedBooking.port_ncf)}</td>
                  <td className="py-2 px-2.5 text-right">{formatUsd(expandedBooking.govt_taxes)}</td>
                  <td className="py-2 px-2.5 text-right">{formatUsd(expandedBooking.total_due)}</td>
                  <td className="py-2 px-2.5 text-right text-emerald-700">{formatAccUsd(expandedBooking.dep_fcd_total)}</td>
                  <td className="py-2 px-2.5 text-right text-emerald-700">{formatAccUsd(expandedBooking.full_paid_total)}</td>
                  <td className="py-2 px-2.5 text-right text-rose-700">{formatUsd(expandedBooking.final_due_payment)}</td>
                  <td className="py-2 px-2.5 text-right">{formatUsd(expandedBooking.comm_fare)}</td>
                  <td className="py-2 px-2.5 text-right">{formatUsd(expandedBooking.ttl_rmt_to_pcla)}</td>
                  <td className="py-2 px-2.5 text-right text-emerald-700">{formatUsd(expandedBooking.gsa_rev)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* CPI OR# Ledger & Princess PC-LA Remittance Split */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            {/* Payment History to CPI */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-navy-900 uppercase tracking-wider text-[11px]">
                  Payment History to CPI (OR # Ledger)
                </h4>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                  GSA REVENUE OK · {formatUsd(expandedBooking.gsa_rev)}
                </span>
              </div>
              <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-48 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b text-[10px] font-bold uppercase text-slate-500">
                      <th className="py-1.5 px-2.5">OR #</th>
                      <th className="py-1.5 px-2.5">Description</th>
                      <th className="py-1.5 px-2.5">Date</th>
                      <th className="py-1.5 px-2.5 text-right">USD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expandedBooking.cpi_payments.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="py-4 text-center text-slate-400">
                          No OR # receipts posted yet. Use Due Deposit / Final Payment Received above.
                        </td>
                      </tr>
                    ) : (
                      expandedBooking.cpi_payments.map((cp) => (
                        <tr key={cp.id}>
                          <td className="py-1.5 px-2.5 font-mono font-bold text-navy-900">{cp.or_number || '—'}</td>
                          <td className="py-1.5 px-2.5">{cp.description}</td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">{cp.pay_date}</td>
                          <td className="py-1.5 px-2.5 text-right font-semibold text-emerald-700">{formatUsd(cp.amount_usd)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Remittance & Tax Payment to Princess (PC-LA) */}
            <div className="border border-rose-200 bg-rose-50/20 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-navy-900 uppercase tracking-wider text-[11px]">
                    Remittance &amp; Tax Payment to Princess (PC-LA)
                  </h4>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    TTL RMT Due: <strong className="text-rose-700">{formatUsd(expandedBooking.ttl_rmt_to_pcla)}</strong> · Govt Taxes: <strong>{formatUsd(expandedBooking.govt_taxes)}</strong> · Z13 Roundoff: <strong>{formatUsd(expandedBooking.z13_roundoff)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openRemitModal(expandedBooking)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    expandedBooking.remitted_to_pcla
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-rose-600 hover:bg-rose-700 text-white'
                  }`}
                >
                  {expandedBooking.remitted_to_pcla ? '✓ Remitted to PC-LA (Add Row)' : 'Mark Remitted to PC-LA'}
                </button>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto max-h-40 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b text-[10px] font-bold uppercase text-slate-500">
                      <th className="py-1.5 px-2.5">Date</th>
                      <th className="py-1.5 px-2.5">Bkg #</th>
                      <th className="py-1.5 px-2.5 text-right">RMTNCE</th>
                      <th className="py-1.5 px-2.5 text-right">CC</th>
                      <th className="py-1.5 px-2.5 text-right">FLOATING</th>
                      <th className="py-1.5 px-2.5 text-right">Amount</th>
                      <th className="py-1.5 px-2.5">Ref / Remark</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expandedBooking.princess_payments.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="py-4 text-center text-slate-400">
                          No PC-LA remittances recorded yet.
                        </td>
                      </tr>
                    ) : (
                      expandedBooking.princess_payments.map((pp) => (
                        <tr key={pp.id}>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">{pp.pay_date}</td>
                          <td className="py-1.5 px-2.5 font-mono font-bold">{pp.booking_code}</td>
                          <td className="py-1.5 px-2.5 text-right">{formatUsd(pp.rmtnce)}</td>
                          <td className="py-1.5 px-2.5 text-right">{formatUsd(pp.cc)}</td>
                          <td className="py-1.5 px-2.5 text-right">{formatUsd(pp.floating)}</td>
                          <td className="py-1.5 px-2.5 text-right font-bold text-rose-700">{formatUsd(pp.amount)}</td>
                          <td className="py-1.5 px-2.5">{pp.notes}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Receive Deposit / Final Payment Modal */}
      <Modal open={Boolean(payModal)} onClose={() => setPayModal(null)}>
        {payModal && (
          <>
            <div className="p-5 border-b border-slate-100 flex justify-between items-center">
              <div>
                <h3 className="font-display font-bold text-base text-navy-900">
                  {payModal.stage === 'deposit' ? 'Due Deposit Received' : 'Due Final Payment Received'} · {payModal.booking.code}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Posts negative payment into {payModal.stage === 'deposit' ? 'DEP (FCD) (U)' : 'FULL (V)'} &amp; logs OR # in CPI History
                </p>
              </div>
              <button onClick={() => setPayModal(null)} className="cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleSubmitReceivePayment} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Amount Received (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-navy-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Mode</label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="FCD">FCD</option>
                    <option value="FCC">FCC</option>
                    <option value="Cash">Cash</option>
                    <option value="Credit Card">Credit Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Bank Account</label>
                  <select
                    value={payBank}
                    onChange={(e) => setPayBank(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    {(payModal.booking.bank_accounts || []).map((bk, i) => (
                      <option key={i} value={bk.bank}>{bk.bank} ({bk.account_number})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">OR #</label>
                  <input
                    required
                    value={payOrNum}
                    onChange={(e) => setPayOrNum(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Date Paid</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes (Optional)</label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Reference / deposit confirmation note"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 border rounded-xl cursor-pointer">Cancel</button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50"
                >
                  {submittingPay ? 'Recording...' : 'Record Payment & Update Sheet'}
                </button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* Mark Remitted to PC-LA Modal */}
      <Modal open={Boolean(remitBooking)} onClose={() => setRemitBooking(null)}>
        {remitBooking && (
          <>
            <div className="p-5 border-b border-slate-100 flex justify-between items-center">
              <h3 className="font-display font-bold text-base text-navy-900">
                Mark Remitted to Princess (PC-LA) · {remitBooking.code}
              </h3>
              <button onClick={() => setRemitBooking(null)} className="cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleConfirmRemit} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Remittance Date</label>
                  <input
                    type="date"
                    required
                    value={remitDate}
                    onChange={(e) => setRemitDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Channel</label>
                  <select
                    value={remitChannel}
                    onChange={(e) => setRemitChannel(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="RMTNCE">RMTNCE</option>
                    <option value="CC">CC</option>
                    <option value="FLOATING">FLOATING</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Reference Number</label>
                  <input
                    required
                    value={remitRef}
                    onChange={(e) => setRemitRef(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Amount (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={remitAmt}
                    onChange={(e) => setRemitAmt(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Remarks</label>
                <input
                  value={remitNotes}
                  onChange={(e) => setRemitNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRemitBooking(null)} className="px-4 py-2 border rounded-xl cursor-pointer">Cancel</button>
                <button
                  type="submit"
                  disabled={submittingRemit}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50"
                >
                  {submittingRemit ? 'Saving...' : 'Confirm Remitted to PC-LA'}
                </button>
              </div>
            </form>
          </>
        )}
      </Modal>
    </div>
  );
}
