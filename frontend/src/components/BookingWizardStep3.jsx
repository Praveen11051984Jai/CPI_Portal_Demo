import { useState } from 'react';
import { formatPhpRaw, formatUsd } from '../utils/format';

const round2 = (n) => Math.round((Number.isFinite(Number(n)) ? Number(n) : 0) * 100) / 100;
const toNum = (v, fallback = 0) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const DEFAULT_BANKS = [
  { bank: 'BPI', branch: 'Salcedo Tordesillas', account_name: 'CRUISE PROFESSIONALS, INC', account_number: '0364-0106-05', currency: 'USD / PHP' },
  { bank: 'BDO', branch: 'La Fuerza Branch', account_name: 'CRUISE PROFESSIONALS, INC', account_number: '1048-8004-9231', currency: 'USD / PHP' },
];

export default function BookingWizardStep3({
  editBooking,
  editPaxList,
  computedRows,
  bAgentComm,
  bPromoCode,
  bSheetRoe,
  bHandlingAgent,
  bCabin,
  bStateroomType,
  bDueDate,
  cancelList,
  bankList,
  changeLogs,
  settings,
  isFinance,
  submittingWizard,
  onPrevStep,
  onDownloadPdf,
  onExportExcel,
  onSubmitBookingAndPayment,
}) {
  const [previewTab, setPreviewTab] = useState('agent'); // 'agent' | 'passenger'
  const banks = bankList?.length ? bankList : DEFAULT_BANKS;
  const liveRoe = Math.max(1, toNum(bSheetRoe, 55));

  const agentTotalDue = round2(computedRows.reduce((s, r) => s + r.total_due, 0));
  const totalPaid = round2(computedRows.reduce((s, r) => s + r.paid, 0));
  const agentBalance = round2(computedRows.reduce((s, r) => s + r.balance_due, 0));
  const totalRmt = round2(computedRows.reduce((s, r) => s + r.ttl_rmt_to_pcla, 0));
  const totalGsa = round2(computedRows.reduce((s, r) => s + r.gsa_rev, 0));
  const totalObc = round2(computedRows.reduce((s, r) => s + r.obc, 0));

  const passengerRetailRows = editPaxList.map((p, idx) => {
    const live = computedRows[idx];
    const cruise = toNum(p.cruise_rate, 0);
    const fcc = toNum(p.fcc_goodwill, 0);
    const addons =
      toNum(p.cfw, 0) +
      toNum(p.trfs, 0) +
      toNum(p.pckgs, 0) +
      toNum(p.flight_choice, 0) +
      toNum(p.air_fees, 0) +
      toNum(p.special_services, 0);
    const portAndNcf = round2(toNum(p.port_expenses, 0) + toNum(p.ncf_amount, 0));
    const taxes = toNum(p.govt_taxes, 0);
    const retailCruise = Math.max(0, round2(cruise - live.promo_discount));
    const retailTotal = round2(retailCruise + fcc + addons + portAndNcf + taxes);
    const retailBalance = round2(retailTotal - live.paid);
    return { p, live, portAndNcf, addons, taxes, retailTotal, retailBalance };
  });
  const paxRetailTotalDue = round2(passengerRetailRows.reduce((s, x) => s + x.retailTotal, 0));
  const paxRetailBalance = round2(passengerRetailRows.reduce((s, x) => s + x.retailBalance, 0));

  const [payType, setPayType] = useState(totalPaid > 0 ? 'Final Payment' : 'Deposit');
  const [payMode, setPayMode] = useState('FCD');
  const [payAmount, setPayAmount] = useState(
    totalPaid > 0 ? Math.max(0, agentBalance) : Math.max(100, round2(agentTotalDue * 0.3))
  );
  const [payNotes, setPayNotes] = useState('Verified via CPI 3-Step Guided Wizard');

  const isAgentPreview = previewTab === 'agent';

  return (
    <div className="space-y-5 text-xs">
      {/* Top Action & Preview Mode Bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px]">
            STEP 3 · PREVIEW, CHANGE LOG &amp; SUBMIT
          </span>
          <div className="inline-flex bg-slate-100 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setPreviewTab('agent')}
              className={`px-3.5 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                isAgentPreview ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              Agent Copy Preview
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('passenger')}
              className={`px-3.5 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                !isAgentPreview ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              Passenger Copy Preview
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onPrevStep}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 font-semibold cursor-pointer"
          >
            ← Back to Step 2
          </button>
          <button
            type="button"
            onClick={onExportExcel}
            className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
          >
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => onDownloadPdf('agent')}
            className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold cursor-pointer"
          >
            Agent Copy PDF
          </button>
          <button
            type="button"
            onClick={() => onDownloadPdf('passenger')}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
          >
            Passenger Copy PDF
          </button>
        </div>
      </div>

      {/* Interactive Copy Document Preview Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-card space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-navy-900 pb-4">
          <div>
            <h2 className="text-lg font-display font-bold text-navy-900">
              CRUISE PROFESSIONALS, INC (CPI)
            </h2>
            <p className="text-[11px] text-slate-500">
              General Sales Agent — Princess Cruises PH · Makati City, Philippines
            </p>
          </div>
          <div className="text-right">
            <span className="inline-block px-3.5 py-1 rounded-md bg-rose-600 text-white font-bold text-[11px] tracking-wider">
              {isAgentPreview ? 'AGENT COPY' : `PASSENGER COPY - ${editBooking.code}`}
            </span>
            <div className="text-[11px] font-bold text-navy-900 mt-1">BOOKING CONFIRMATION</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          <div>
            <span className="text-slate-500 block">Booking Code</span>
            <strong className="font-mono text-navy-900">{editBooking.code}</strong>
          </div>
          <div>
            <span className="text-slate-500 block">Handling Agent / Sheet</span>
            <strong>{bHandlingAgent || editBooking.sheet_name}</strong>
          </div>
          <div>
            <span className="text-slate-500 block">Voyage / Ship / Sailing</span>
            <strong>{editBooking.voyage} · {editBooking.ship} · {editBooking.sailing}</strong>
          </div>
          <div>
            <span className="text-slate-500 block">Cabin / Full Due Date</span>
            <strong>{bCabin} ({bStateroomType || 'Standard'}) · Due {bDueDate}</strong>
          </div>
        </div>

        {/* Copy Pricing Preview Table */}
        <div className="border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-navy-900 text-white font-bold uppercase text-[10px]">
                <th className="py-2 px-2.5">Passenger</th>
                <th className="py-2 px-2.5 text-right">Cruise Rate</th>
                <th className="py-2 px-2.5 text-right">{isAgentPreview ? 'Promo / FCC' : 'Promo Disc.'}</th>
                {isAgentPreview ? (
                  <>
                    <th className="py-2 px-2.5 text-right">Less AGT %</th>
                    <th className="py-2 px-2.5 text-right">NET CRUISE</th>
                  </>
                ) : (
                  <th className="py-2 px-2.5 text-right">Add-ons</th>
                )}
                <th className="py-2 px-2.5 text-right">Port Exp + NCF</th>
                <th className="py-2 px-2.5 text-right">Govt Taxes</th>
                <th className="py-2 px-2.5 text-right bg-sky-800">TOTAL DUE</th>
                <th className="py-2 px-2.5 text-right">Paid</th>
                <th className="py-2 px-2.5 text-right">Balance</th>
                <th className="py-2 px-2.5 text-right">OBC (Info Only)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {passengerRetailRows.map(({ p, live, portAndNcf, addons, taxes, retailTotal, retailBalance }, idx) => (
                <tr key={p.id || idx} className="hover:bg-slate-50">
                  <td className="py-2 px-2.5 font-semibold text-navy-900">{p.full_name}</td>
                  <td className="py-2 px-2.5 text-right">{formatUsd(p.cruise_rate)}</td>
                  <td className="py-2 px-2.5 text-right text-emerald-700">
                    {isAgentPreview
                      ? (live.adj_i !== 0 ? formatUsd(live.adj_i) : '—')
                      : (live.promo_discount > 0 ? `-${formatUsd(live.promo_discount)}` : '—')}
                  </td>
                  {isAgentPreview ? (
                    <>
                      <td className="py-2 px-2.5 text-right text-amber-700">
                        {live.pct}% ({formatUsd(Math.abs(live.less_agt))})
                      </td>
                      <td className="py-2 px-2.5 text-right font-semibold">{formatUsd(live.net_cruise)}</td>
                    </>
                  ) : (
                    <td className="py-2 px-2.5 text-right">{formatUsd(addons)}</td>
                  )}
                  <td className="py-2 px-2.5 text-right">{formatUsd(portAndNcf)}</td>
                  <td className="py-2 px-2.5 text-right">{formatUsd(taxes)}</td>
                  <td className="py-2 px-2.5 text-right font-bold bg-sky-50/70 text-navy-900">
                    {formatUsd(isAgentPreview ? live.total_due : retailTotal)}
                  </td>
                  <td className="py-2 px-2.5 text-right text-emerald-700">{formatUsd(live.paid)}</td>
                  <td className="py-2 px-2.5 text-right font-bold text-rose-600">
                    {formatUsd(isAgentPreview ? live.balance_due : retailBalance)}
                  </td>
                  <td className="py-2 px-2.5 text-right text-indigo-700 font-medium">
                    {live.obc > 0 ? formatUsd(live.obc) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold text-navy-900">
                <td className="py-2 px-2.5" colSpan={isAgentPreview ? 7 : 6}>
                  {isAgentPreview ? 'AGENT COPY TOTALS' : 'PASSENGER RETAIL TOTALS (Commission Hidden)'}
                </td>
                <td className="py-2 px-2.5 text-right">
                  {formatUsd(isAgentPreview ? agentTotalDue : paxRetailTotalDue)}
                </td>
                <td className="py-2 px-2.5 text-right text-emerald-700">{formatUsd(totalPaid)}</td>
                <td className="py-2 px-2.5 text-right text-rose-600">
                  {formatUsd(isAgentPreview ? agentBalance : paxRetailBalance)}
                </td>
                <td className="py-2 px-2.5 text-right text-indigo-700">{formatUsd(totalObc)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Agent Internal Margin Bar vs Passenger Info Note */}
        {isAgentPreview ? (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-amber-50 border border-amber-200 p-3.5 rounded-xl">
            <div>
              <span className="text-amber-800 block">Less AGT % (K6)</span>
              <strong className="text-navy-900">{bAgentComm === '' ? 15 : bAgentComm}%</strong>
            </div>
            <div>
              <span className="text-amber-800 block">TTL RMT TO PC-LA</span>
              <strong className="text-navy-900">{formatUsd(totalRmt)}</strong>
            </div>
            <div>
              <span className="text-amber-800 block">GSA REV (USD)</span>
              <strong className="text-emerald-700">{formatUsd(totalGsa)}</strong>
            </div>
            <div>
              <span className="text-amber-800 block">GSA REV in PHP (ROE {liveRoe})</span>
              <strong className="text-amber-900">{formatPhpRaw(round2(totalGsa * liveRoe))}</strong>
            </div>
            <div>
              <span className="text-indigo-700 block">OBC (Info Only)</span>
              <strong className="text-indigo-900">{formatUsd(totalObc)}</strong>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900">
            <strong>Onboard Credit (Informational Only):</strong> {formatUsd(totalObc)} shipboard credit applies onboard and is never deducted from Total Due. Agent commission and CPI margins are omitted from Passenger Copy.
          </div>
        )}

        {/* Cancellation Schedule, Dining/Deadline Notes & BPI/BDO Bank Accounts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-slate-200 rounded-xl p-3 space-y-2">
            <h3 className="font-bold uppercase tracking-wider text-slate-600">Cancellation Schedule &amp; Dining / Deadline</h3>
            <p className="text-slate-600">
              <strong>Dining:</strong> {settings?.dining_text || 'Use the Princess Cruises App to select dining options.'}
            </p>
            <p className="text-rose-700 font-semibold">
              Deadline: Full payment due {bDueDate} ({bPromoCode || 'Standard Booking'}).
            </p>
            <table className="w-full text-[11px] border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-50 border-b font-bold text-slate-500">
                  <th className="py-1 px-2">Days Prior to Sailing</th>
                  <th className="py-1 px-2">Cancellation Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(cancelList?.length ? cancelList : [{ days: 'Standard Princess Policy', fee: 'Per sailing tier' }]).map((c, ci) => (
                  <tr key={ci}>
                    <td className="py-1 px-2">{c.days || c.date}</td>
                    <td className="py-1 px-2 font-semibold">{c.fee}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border border-slate-200 rounded-xl p-3 space-y-2">
            <h3 className="font-bold uppercase tracking-wider text-slate-600">CPI Bank Accounts (BPI &amp; BDO)</h3>
            <table className="w-full text-[11px] border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-50 border-b font-bold text-slate-500">
                  <th className="py-1 px-2">Bank / Branch</th>
                  <th className="py-1 px-2">Account Name</th>
                  <th className="py-1 px-2">Account #</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {banks.map((bk, bi) => (
                  <tr key={bi}>
                    <td className="py-1 px-2 font-semibold">{bk.bank} · {bk.branch}</td>
                    <td className="py-1 px-2">{bk.account_name}</td>
                    <td className="py-1 px-2 font-mono">{bk.account_number}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Change Log Panel */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-3">
        <div>
          <h3 className="text-sm font-display font-bold text-navy-900">
            Change Log (Original PDF vs. Current Values)
          </h3>
          <p className="text-[11px] text-slate-500">
            Audit trail of every modification against the uploaded Princess PDF confirmation.
          </p>
        </div>
        <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-50 border-b text-[10px] font-bold uppercase text-slate-500 sticky top-0">
                <th className="py-2 px-3">Field</th>
                <th className="py-2 px-3">Original PDF Value</th>
                <th className="py-2 px-3">Current Value</th>
                <th className="py-2 px-3">Changed By</th>
                <th className="py-2 px-3">Timestamp</th>
                <th className="py-2 px-3">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {changeLogs.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-4 text-center text-slate-400">
                    No modifications recorded yet — values match Original PDF baseline.
                  </td>
                </tr>
              ) : (
                changeLogs.map((cl) => (
                  <tr key={cl.id} className="hover:bg-slate-50">
                    <td className="py-1.5 px-3 font-bold text-sky-800">{cl.field_name}</td>
                    <td className="py-1.5 px-3 text-slate-500">{cl.orig_pdf_value || cl.old_value || '—'}</td>
                    <td className="py-1.5 px-3 text-emerald-700 font-semibold">{cl.new_value || '—'}</td>
                    <td className="py-1.5 px-3 font-medium text-navy-900">{cl.changed_by}</td>
                    <td className="py-1.5 px-3 font-mono text-slate-500">{cl.changed_at}</td>
                    <td className="py-1.5 px-3 text-slate-600">{cl.reason || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Final Submit Action Card */}
      {!isFinance && (
        <div className="bg-navy-900 text-white rounded-2xl p-5 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-display font-bold">
                Final Submission — Route to Approver (Nancy / KZT) &amp; Finance (Teesh)
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Creates an approval-locked Payment Request so Approvers can sign off and Finance receives full tax &amp; remittance totals.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Payment Type</label>
              <select
                value={payType}
                onChange={(e) => setPayType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white text-navy-900 font-semibold"
              >
                <option value="Deposit">Deposit</option>
                <option value="Final Payment">Final Payment</option>
                <option value="Additional Payment">Additional Payment</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Payment Mode</label>
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white text-navy-900 font-semibold"
              >
                <option value="FCD">FCD</option>
                <option value="FCC">FCC</option>
                <option value="Cash">Cash</option>
                <option value="Credit Card">Credit Card</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Amount (USD)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white text-navy-900 font-bold"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Submission Note</label>
              <input
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white text-navy-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-between items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onPrevStep}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
            >
              ← Back to Step 2
            </button>
            <button
              type="button"
              disabled={submittingWizard}
              onClick={() =>
                onSubmitBookingAndPayment({
                  type: payType,
                  mode: payMode,
                  column: payType === 'Deposit' ? 'U' : 'V',
                  amount_usd: Math.max(0.01, toNum(payAmount, 100)),
                  notes: payNotes,
                })
              }
              className="px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-navy-950 font-bold shadow-sm cursor-pointer disabled:opacity-50"
            >
              {submittingWizard ? 'Submitting...' : 'Submit Booking & Payment Request'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
