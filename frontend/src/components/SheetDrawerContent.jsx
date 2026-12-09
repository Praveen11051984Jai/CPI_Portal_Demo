import { useEffect, useState } from 'react';
import api from '../api/client';
import { formatPhp, formatPhpRaw, formatUsd } from '../utils/format';

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

export default function SheetDrawerContent({
  sheet,
  bookings,
  passengerRows = [],
  paymentHistory = [],
  princessPayments = [],
  settings,
  userRole,
  onClose,
  onRecordPayment,
  onRefreshSheet,
  onShowToast,
}) {
  const [viewMode, setViewMode] = useState('agent'); // 'agent' | 'passenger'
  const [editingRowId, setEditingRowId] = useState(null);
  const [rowDraft, setRowDraft] = useState({});
  const [sheetRoe, setSheetRoe] = useState(sheet?.roe || 55);
  const [taxRoundoff, setTaxRoundoff] = useState(sheet?.govt_tax_roundoff ?? 265);
  const [showPrincessForm, setShowPrincessForm] = useState(false);
  const [ppDate, setPpDate] = useState(new Date().toISOString().slice(0, 10));
  const [ppCode, setPpCode] = useState(bookings[0]?.code || '');
  const [ppAmount, setPpAmount] = useState('');
  const [ppNotes, setPpNotes] = useState('');

  useEffect(() => {
    if (sheet) {
      setSheetRoe(sheet.roe || 55);
      setTaxRoundoff(sheet.govt_tax_roundoff ?? 265);
    }
  }, [sheet?.id, sheet?.roe, sheet?.govt_tax_roundoff]);

  if (!sheet) return null;

  const isPassengerView = viewMode === 'passenger';
  const pct =
    sheet.total_due > 0
      ? Math.min(100, Math.round((sheet.paid / sheet.total_due) * 100))
      : 0;
  const roe = sheet.roe || settings?.roe || 55;
  const canEdit = userRole !== 'Finance' && !isPassengerView;

  let cancSchedule = [];
  try {
    cancSchedule = JSON.parse(sheet.cancellation_schedule_json || '[]');
  } catch {
    cancSchedule = [];
  }

  // Per-booking RMT / CABIN totals
  const rmtPerBooking = {};
  passengerRows.forEach((p) => {
    rmtPerBooking[p.booking_code] = round2((rmtPerBooking[p.booking_code] || 0) + Number(p.ttl_rmt_to_pcla || 0));
  });

  // Passenger Copy totals & OBC (informational only)
  const totalObc = round2(passengerRows.reduce((s, p) => s + Number(p.onboard_credit || 0), 0));
  const paxCopyTotals = passengerRows.reduce(
    (acc, p) => {
      const addons = p.cfw + p.trfs + p.pckgs + p.flight_choice + p.air_fees;
      const promo = Number(p.promo_discount || 0);
      const grossCruise = Math.max(0, round2(p.cruise_rate - promo));
      const grossDue = round2(grossCruise + p.fcc_goodwill + addons + p.port_expenses + p.govt_taxes);
      const paidP = Math.abs(p.dep_fcd + p.full_paid);
      const grossBal = round2(grossDue - paidP);
      acc.totalDue = round2(acc.totalDue + grossDue);
      acc.paid = round2(acc.paid + paidP);
      acc.balance = round2(acc.balance + grossBal);
      return acc;
    },
    { totalDue: 0, paid: 0, balance: 0 }
  );

  const startEditRow = (p) => {
    setEditingRowId(p.id);
    setRowDraft({
      cruise_rate: p.cruise_rate,
      fcc_goodwill: p.fcc_goodwill,
      agent_comm_pct: p.agent_comm_pct,
      cfw: p.cfw,
      trfs: p.trfs,
      pckgs: p.pckgs,
      flight_choice: p.flight_choice,
      air_fees: p.air_fees,
      port_expenses: p.port_expenses,
      govt_taxes: p.govt_taxes,
    });
  };

  const saveRow = async (paxId) => {
    try {
      const payload = {};
      Object.entries(rowDraft).forEach(([k, v]) => {
        payload[k] = Number(v || 0);
      });
      await api.patch(`/api/bookings/passengers/${paxId}`, payload);
      setEditingRowId(null);
      onShowToast?.('Row recalculated & change logged');
      onRefreshSheet?.(sheet.id);
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Failed to save row', 'error');
    }
  };

  const saveSheetParams = async () => {
    try {
      await api.patch(`/api/dashboard/sheets/${sheet.id}`, {
        roe: Number(sheetRoe),
        govt_tax_roundoff: Number(taxRoundoff),
      });
      onShowToast?.(`Sheet ROE (₱${sheetRoe}) & Tax roundoff updated`);
      onRefreshSheet?.(sheet.id);
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Update failed', 'error');
    }
  };

  const handleAddPrincessPayment = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/dashboard/sheets/${sheet.id}/princess-payments`, {
        pay_date: ppDate,
        booking_code: ppCode || bookings[0]?.code || '',
        amount: Number(ppAmount),
        notes: ppNotes,
      });
      setPpAmount('');
      setPpNotes('');
      setShowPrincessForm(false);
      onShowToast?.('Princess ledger entry recorded');
      onRefreshSheet?.(sheet.id);
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Failed to record entry', 'error');
    }
  };

  const downloadBlob = async (url, filename) => {
    try {
      const res = await api.get(url, { responseType: 'blob' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(res.data);
      a.download = filename;
      a.click();
      onShowToast?.(`Downloaded ${filename}`);
    } catch {
      onShowToast?.('Download failed', 'error');
    }
  };

  const allBookingCodes = bookings.map((b) => b.code).join(',');
  const gsaPhp = round2(sheet.gsa_rev_usd * roe);

  return (
    <div className="flex flex-col h-full">
      <div className="p-5 bg-navy-900 text-white flex items-start justify-between shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[11px] font-bold">
              {sheet.voyage} · {sheet.ship} · TWID {sheet.twid}
            </span>
            <div className="inline-flex bg-white/10 rounded-lg p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('agent')}
                className={`px-2.5 py-0.5 rounded-md cursor-pointer transition ${
                  viewMode === 'agent' ? 'bg-sky-500 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Agent Copy View
              </button>
              <button
                type="button"
                onClick={() => setViewMode('passenger')}
                className={`px-2.5 py-0.5 rounded-md cursor-pointer transition ${
                  viewMode === 'passenger' ? 'bg-emerald-500 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Passenger Copy View
              </button>
            </div>
          </div>
          <h2 className="text-lg font-display font-bold mt-1.5">{sheet.name}</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {sheet.subtitle} · Prepared by {sheet.prepared_by}
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 cursor-pointer"
        >
          ✕
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
        {/* Progress & Totals */}
        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
          <div className="flex justify-between font-semibold mb-2">
            <span>{isPassengerView ? 'Passenger Copy Summary (Commission Hidden)' : 'Payment Progress & Agent Totals'}</span>
            <span>
              {pct}% Paid
              {totalObc > 0 && (
                <span className="ml-2 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px]">
                  OBC (Info Only): {formatUsd(totalObc)}
                </span>
              )}
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className={`grid grid-cols-2 ${isPassengerView ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-3 mt-4 text-center`}>
            <div className="bg-white p-2.5 rounded-xl border border-slate-200/60">
              <div className="text-slate-500">Total Due</div>
              <div className="text-sm font-bold text-navy-900 mt-0.5">
                {formatUsd(isPassengerView ? paxCopyTotals.totalDue : sheet.total_due)}
              </div>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-slate-200/60">
              <div className="text-slate-500">Paid</div>
              <div className="text-sm font-bold text-emerald-600 mt-0.5">
                {formatUsd(isPassengerView ? paxCopyTotals.paid : sheet.paid)}
              </div>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-slate-200/60">
              <div className="text-slate-500">Balance Due</div>
              <div className="text-sm font-bold text-rose-600 mt-0.5">
                {formatUsd(isPassengerView ? paxCopyTotals.balance : sheet.balance)}
              </div>
              {!isPassengerView && (
                <div className="text-[10px] text-slate-400">
                  {formatPhp(sheet.balance, roe)}
                </div>
              )}
            </div>
            {!isPassengerView && (
              <div className="bg-white p-2.5 rounded-xl border border-amber-200/80">
                <div className="text-amber-700 font-semibold">GSA REV</div>
                <div className="text-sm font-bold text-navy-900 mt-0.5">
                  {formatUsd(sheet.gsa_rev_usd)}
                </div>
                <div className="text-[10px] text-amber-700 font-semibold">
                  {formatPhpRaw(gsaPhp)} (ROE {roe})
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Excel Formula Parameters (Hidden in Passenger Copy View) */}
        {!isPassengerView && (
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold uppercase tracking-wider text-slate-500">
                CPI Excel Sheet Formulas &amp; Sheet ROE
              </h3>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-[11px] font-semibold text-amber-800">
                    ROE (PHP per USD):
                    <input
                      type="number"
                      step="0.1"
                      value={sheetRoe}
                      onChange={(e) => setSheetRoe(e.target.value)}
                      className="ml-1 w-20 px-2 py-1 border border-amber-300 bg-amber-50/40 rounded-lg font-bold"
                    />
                  </label>
                  <label className="text-[11px] text-slate-500">
                    Tax Z13:
                    <input
                      type="number"
                      step="1"
                      value={taxRoundoff}
                      onChange={(e) => setTaxRoundoff(e.target.value)}
                      className="ml-1 w-16 px-2 py-1 border border-slate-200 rounded-lg font-bold"
                    />
                  </label>
                  <button
                    onClick={saveSheetParams}
                    className="px-2.5 py-1 bg-navy-900 text-white rounded-lg font-semibold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 p-2.5 rounded-xl">
              <div>
                <span className="text-slate-500 block">COMM FARE Total</span>
                <strong className="text-navy-900">{formatUsd(sheet.comm_fare_total)}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">TTL RMT TO PC-LA</span>
                <strong className="text-rose-700">{formatUsd(sheet.ttl_rmt_to_pcla)}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">GSA REV (USD)</span>
                <strong className="text-emerald-700">{formatUsd(sheet.gsa_rev_usd)}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">GSA REV in PHP (× {roe})</span>
                <strong className="text-amber-700">{formatPhpRaw(gsaPhp)}</strong>
              </div>
            </div>
          </div>
        )}

        {/* Per-Passenger Pricing Breakdown (Agent View vs Passenger Copy View) */}
        <div>
          <h3 className="font-bold uppercase tracking-wider text-slate-500 mb-2">
            {isPassengerView
              ? `Passenger Copy Breakdown (${passengerRows.length} Pax — Agent Commission Strictly Hidden)`
              : `Agent Sheet Breakdown (${passengerRows.length} Pax)`}
          </h3>
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-50 border-b text-slate-500 font-bold uppercase">
                  <th className="py-2 px-2">Bkg · Passenger</th>
                  <th className="py-2 px-2 text-right">Cruise Rate</th>
                  <th className="py-2 px-2 text-right">Promo</th>
                  {!isPassengerView && (
                    <>
                      <th className="py-2 px-2 text-right">FCC</th>
                      <th className="py-2 px-2 text-right">AGT %</th>
                      <th className="py-2 px-2 text-right">Less AGT</th>
                      <th className="py-2 px-2 text-right">Net Cruise</th>
                    </>
                  )}
                  <th className="py-2 px-2 text-right">CFW/Add</th>
                  <th className="py-2 px-2 text-right">Port/NCF</th>
                  <th className="py-2 px-2 text-right">Taxes</th>
                  <th className="py-2 px-2 text-right">Total Due</th>
                  <th className="py-2 px-2 text-right">Paid</th>
                  <th className="py-2 px-2 text-right">Balance Due</th>
                  <th className="py-2 px-2 text-right">OBC (Info)</th>
                  {!isPassengerView && (
                    <>
                      <th className="py-2 px-2 text-right">COMM FARE</th>
                      <th className="py-2 px-2 text-right">TTL RMT</th>
                      <th className="py-2 px-2 text-right">GSA REV</th>
                      <th className="py-2 px-2 text-right">RMT/Cabin</th>
                    </>
                  )}
                  {canEdit && <th className="py-2 px-2">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {passengerRows.map((p, idx) => {
                  const isEditing = editingRowId === p.id;
                  const addons = p.cfw + p.trfs + p.pckgs + p.flight_choice + p.air_fees;
                  const paidAmt = Math.abs(p.dep_fcd + p.full_paid);
                  const promoAmt = Number(p.promo_discount || 0);
                  const grossTotal = round2(Math.max(0, p.cruise_rate - promoAmt) + p.fcc_goodwill + addons + p.port_expenses + p.govt_taxes);
                  const grossBal = round2(grossTotal - paidAmt);
                  const isFirstOfBooking = idx === 0 || passengerRows[idx - 1].booking_code !== p.booking_code;

                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2 px-2">
                        <div className="font-bold text-sky-700">{p.booking_code}</div>
                        <div className="text-slate-700 font-medium max-w-[140px] truncate">{p.full_name}</div>
                      </td>
                      <td className="py-2 px-2 text-right">
                        {isEditing ? (
                          <input type="number" step="0.01" value={rowDraft.cruise_rate} onChange={(e) => setRowDraft({ ...rowDraft, cruise_rate: e.target.value })} className="w-16 px-1 py-0.5 border rounded text-right" />
                        ) : formatUsd(p.cruise_rate)}
                      </td>
                      <td className="py-2 px-2 text-right text-emerald-700">
                        {promoAmt > 0 ? `-${formatUsd(promoAmt)}` : '—'}
                      </td>
                      {!isPassengerView && (
                        <>
                          <td className="py-2 px-2 text-right">
                            {isEditing ? (
                              <input type="number" step="0.01" value={rowDraft.fcc_goodwill} onChange={(e) => setRowDraft({ ...rowDraft, fcc_goodwill: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" />
                            ) : formatUsd(p.fcc_goodwill)}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {isEditing ? (
                              <input type="number" step="0.25" value={rowDraft.agent_comm_pct} onChange={(e) => setRowDraft({ ...rowDraft, agent_comm_pct: e.target.value })} className="w-12 px-1 py-0.5 border rounded text-right" />
                            ) : `${p.agent_comm_pct}%`}
                          </td>
                          <td className="py-2 px-2 text-right text-amber-700">
                            ({formatUsd(Math.abs(p.less_agt))})
                          </td>
                          <td className="py-2 px-2 text-right font-medium">{formatUsd(p.net_cruise)}</td>
                        </>
                      )}
                      <td className="py-2 px-2 text-right">
                        {isEditing ? (
                          <input type="number" step="0.01" value={rowDraft.cfw} onChange={(e) => setRowDraft({ ...rowDraft, cfw: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" title="CFW" />
                        ) : formatUsd(addons)}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {isEditing ? (
                          <input type="number" step="0.01" value={rowDraft.port_expenses} onChange={(e) => setRowDraft({ ...rowDraft, port_expenses: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" />
                        ) : formatUsd(p.port_expenses)}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {isEditing ? (
                          <input type="number" step="0.01" value={rowDraft.govt_taxes} onChange={(e) => setRowDraft({ ...rowDraft, govt_taxes: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" />
                        ) : formatUsd(p.govt_taxes)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {formatUsd(isPassengerView ? grossTotal : p.total_due)}
                      </td>
                      <td className="py-2 px-2 text-right text-emerald-700">{paidAmt ? `(${formatUsd(paidAmt)})` : '—'}</td>
                      <td className="py-2 px-2 text-right font-bold text-navy-900">
                        {formatUsd(isPassengerView ? grossBal : p.balance_due)}
                      </td>
                      <td className="py-2 px-2 text-right text-indigo-700 font-medium">
                        {Number(p.onboard_credit || 0) > 0 ? formatUsd(p.onboard_credit) : '—'}
                      </td>
                      {!isPassengerView && (
                        <>
                          <td className="py-2 px-2 text-right text-slate-600">{formatUsd(p.comm_fare)}</td>
                          <td className="py-2 px-2 text-right text-slate-600">{formatUsd(p.ttl_rmt_to_pcla)}</td>
                          <td className="py-2 px-2 text-right font-bold text-emerald-700">{formatUsd(p.gsa_rev)}</td>
                          <td className="py-2 px-2 text-right font-semibold text-navy-900">
                            {isFirstOfBooking ? formatUsd(rmtPerBooking[p.booking_code]) : ''}
                          </td>
                        </>
                      )}
                      {canEdit && (
                        <td className="py-2 px-2 whitespace-nowrap">
                          {isEditing ? (
                            <div className="flex gap-1">
                              <button onClick={() => saveRow(p.id)} className="px-1.5 py-0.5 bg-emerald-600 text-white rounded cursor-pointer">Save</button>
                              <button onClick={() => setEditingRowId(null)} className="px-1.5 py-0.5 border rounded cursor-pointer">✕</button>
                            </div>
                          ) : (
                            <button onClick={() => startEditRow(p)} className="px-2 py-0.5 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer">Edit</button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Two Separate Ledgers (Payment History visible to all, Princess Remittance hidden in Passenger Copy) */}
        <div className={`grid grid-cols-1 ${isPassengerView ? '' : 'md:grid-cols-2'} gap-4`}>
          <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 space-y-2">
            <h3 className="font-bold uppercase tracking-wider text-slate-500">
              Payment History to CPI
            </h3>
            {paymentHistory.length === 0 ? (
              <div className="text-slate-400 py-2">No posted OR receipts yet.</div>
            ) : (
              <div className="space-y-1.5">
                {paymentHistory.map((r) => (
                  <div key={r.id} className="flex justify-between py-1 border-b border-slate-100">
                    <div>
                      <span className="font-bold text-navy-900">{r.or_number || r.id}</span>
                      <span className="text-slate-500 block">{r.booking_code} · {r.payment_date || r.date}</span>
                    </div>
                    <strong className={r.is_refund ? 'text-rose-600' : 'text-emerald-700'}>
                      {r.is_refund ? '-' : ''}{formatUsd(r.amount_usd)}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          {!isPassengerView && (
            <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-bold uppercase tracking-wider text-slate-500">
                  Payment to Princess (Separate Ledger)
                </h3>
                {canEdit && (
                  <button
                    onClick={() => setShowPrincessForm(!showPrincessForm)}
                    className="text-sky-600 font-semibold cursor-pointer"
                  >
                    + Add
                  </button>
                )}
              </div>
              {showPrincessForm && (
                <form onSubmit={handleAddPrincessPayment} className="p-2 bg-slate-50 rounded-xl space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input type="date" required value={ppDate} onChange={(e) => setPpDate(e.target.value)} className="px-2 py-1 border rounded" />
                    <input required value={ppCode} onChange={(e) => setPpCode(e.target.value)} placeholder="Bkg #" className="px-2 py-1 border rounded" />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input type="number" step="0.01" required value={ppAmount} onChange={(e) => setPpAmount(e.target.value)} placeholder="Amount USD" className="px-2 py-1 border rounded" />
                    <input value={ppNotes} onChange={(e) => setPpNotes(e.target.value)} placeholder="Notes (e.g. FCD)" className="px-2 py-1 border rounded" />
                  </div>
                  <button type="submit" className="w-full py-1 bg-navy-900 text-white rounded font-semibold cursor-pointer">Save Princess Entry</button>
                </form>
              )}
              <div className="space-y-1.5">
                {princessPayments.map((pp) => (
                  <div key={pp.id} className="flex justify-between py-1 border-b border-slate-100">
                    <div>
                      <span className="font-bold text-navy-900">{pp.booking_code}</span> · {pp.pay_date}
                      <span className="text-slate-500 block">{pp.notes}</span>
                    </div>
                    <strong>{formatUsd(pp.amount)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Cancellation Schedule */}
        {cancSchedule.length > 0 && (
          <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80">
            <h3 className="font-bold uppercase tracking-wider text-slate-500 mb-2">
              Cancellation Schedule
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {cancSchedule.map((c, idx) => (
                <div key={idx} className="flex justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/60">
                  <span className="text-slate-600">{c.days || c.date}</span>
                  <strong className="text-navy-900">{c.fee}</strong>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions: Export Excel + Sheet PDF + CPI Agent/Passenger Copy + Record Payment */}
      <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap justify-between gap-2 shrink-0">
        <div className="flex flex-wrap gap-2">
          {!isPassengerView && (
            <>
              <button
                onClick={() => downloadBlob(`/api/dashboard/sheets/${sheet.id}/excel`, `CPI_Sheet_${sheet.id}.xlsx`)}
                className="px-3 py-2 bg-white border border-amber-300 hover:bg-amber-50 rounded-xl text-xs font-semibold text-amber-800 cursor-pointer"
              >
                Export Excel (.xlsx)
              </button>
              <button
                onClick={() => downloadBlob(`/api/dashboard/sheets/${sheet.id}/pdf`, `CPI_Sheet_${sheet.id}.pdf`)}
                className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl text-xs font-semibold text-navy-900 cursor-pointer"
              >
                Sheet PDF
              </button>
            </>
          )}
          {allBookingCodes && (
            <>
              {!isPassengerView && (
                <button
                  onClick={() => downloadBlob(`/api/bookings/generate-confirmation-pdf?codes=${allBookingCodes}&copy_type=agent`, `CPI_${sheet.id}_Agent_Copy.pdf`)}
                  className="px-3 py-2 bg-white border border-sky-200 hover:bg-sky-50 rounded-xl text-xs font-semibold text-sky-700 cursor-pointer"
                >
                  CPI Agent Copy PDF
                </button>
              )}
              <button
                onClick={() => downloadBlob(`/api/bookings/generate-confirmation-pdf?codes=${allBookingCodes}&copy_type=passenger`, `CPI_${sheet.id}_Passenger_Copy.pdf`)}
                className="px-3 py-2 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-xl text-xs font-semibold text-emerald-700 cursor-pointer"
              >
                CPI Passenger Copy PDF
              </button>
            </>
          )}
        </div>
        <button
          onClick={() => onRecordPayment(sheet.id)}
          className="px-4 py-2 bg-navy-900 text-white rounded-xl text-xs font-semibold cursor-pointer"
        >
          + Record Payment
        </button>
      </div>
    </div>
  );
}
