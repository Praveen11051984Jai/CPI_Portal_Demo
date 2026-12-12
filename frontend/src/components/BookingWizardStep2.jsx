import { formatPhpRaw, formatUsd } from '../utils/format';

const round2 = (n) => Math.round((Number.isFinite(Number(n)) ? Number(n) : 0) * 100) / 100;
const toNum = (v, fallback = 0) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const formatAccUsd = (v) => {
  const n = round2(v);
  if (n < -0.004) return `(${formatUsd(Math.abs(n))})`;
  return formatUsd(n);
};

export default function BookingWizardStep2({
  editBooking,
  editPaxList,
  setEditPaxList,
  computedRows,
  bAgentComm,
  handleApplyAgentCommToAllPax,
  bNcfPerPax,
  handleApplyNcfToAllPax,
  bPromoCode,
  setBPromoCode,
  bPromoType,
  setBPromoType,
  bPromoVal,
  setBPromoVal,
  bFillFcc,
  setBFillFcc,
  bSheetRoe,
  setBSheetRoe,
  bCruiseCommPct,
  setBCruiseCommPct,
  bCfwCommPct,
  setBCfwCommPct,
  bAirCommPct,
  setBAirCommPct,
  bNcfCommPct,
  setBNcfCommPct,
  bCancelled,
  isFinance,
  isApprover,
  k6Modified,
  changeReason,
  setChangeReason,
  hideZeroCols,
  setHideZeroCols,
  ackVerified,
  setAckVerified,
  savingFull,
  settings,
  onApplyAllRows,
  onPrevStep,
  onSaveOnly,
  onAckAndNext,
  onExportExcel,
  modalMode = false,
  onCloseModal,
}) {
  const liveRoe = Math.max(1, toNum(bSheetRoe, 55));
  const effCruiseComm = toNum(bCruiseCommPct, toNum(settings?.comm_cruise, 25));
  const effCfwComm = toNum(bCfwCommPct, toNum(settings?.comm_cfw, 10));
  const effAirComm = toNum(bAirCommPct, toNum(settings?.comm_air, 5));
  const effNcfComm = toNum(bNcfCommPct, toNum(settings?.comm_ncf, 0));

  const sumCruise = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.cruise_rate, 0)), 0));
  const sumFcc = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.fcc_goodwill, 0)), 0));
  const sumNewFare = round2(computedRows.reduce((s, r) => s + r.new_fare, 0));
  const sumLessAgt = round2(computedRows.reduce((s, r) => s + r.less_agt, 0));
  const sumNetCruise = round2(computedRows.reduce((s, r) => s + r.net_cruise, 0));
  const sumCfw = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.cfw, 0)), 0));
  const sumTrfs = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.trfs, 0)), 0));
  const sumPckgs = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.pckgs, 0)), 0));
  const sumFlight = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.flight_choice, 0)), 0));
  const sumAir = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.air_fees, 0)), 0));
  const sumPort = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.port_expenses, 0)), 0));
  const sumNcf = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.ncf_amount, 0)), 0));
  const sumTaxes = round2(editPaxList.reduce((s, p) => s + (bCancelled ? 0 : toNum(p.govt_taxes, 0)), 0));
  const sumTotalDue = round2(computedRows.reduce((s, r) => s + r.total_due, 0));
  const sumDep = round2(computedRows.reduce((s, r) => s + r.dep_neg, 0));
  const sumFull = round2(computedRows.reduce((s, r) => s + r.full_neg, 0));
  const sumBalance = round2(computedRows.reduce((s, r) => s + r.balance_due, 0));
  const sumCommFare = round2(computedRows.reduce((s, r) => s + r.comm_fare, 0));
  const sumRmt = round2(computedRows.reduce((s, r) => s + r.ttl_rmt_to_pcla, 0));
  const sumGsa = round2(computedRows.reduce((s, r) => s + r.gsa_rev, 0));
  const sumGsaPhp = round2(sumGsa * liveRoe);

  // Column totals check for Hide 0 Columns / Unhide 0 Columns toggle
  const hasFcc = Math.abs(sumFcc) > 0.004 || computedRows.some((r) => Math.abs(r.adj_i) > 0.004);
  const hasCfw = Math.abs(sumCfw) > 0.004;
  const hasTrfs = Math.abs(sumTrfs) > 0.004;
  const hasPckgs = Math.abs(sumPckgs) > 0.004;
  const hasFlight = Math.abs(sumFlight) > 0.004;
  const hasAir = Math.abs(sumAir) > 0.004;
  const hasPort = Math.abs(sumPort) > 0.004;
  const hasNcf = Math.abs(sumNcf) > 0.004;
  const hasFull = Math.abs(sumFull) > 0.004;

  const showFcc = !hideZeroCols || hasFcc;
  const showCfw = !hideZeroCols || hasCfw;
  const showTrfs = !hideZeroCols || hasTrfs;
  const showPckgs = !hideZeroCols || hasPckgs;
  const showFlight = !hideZeroCols || hasFlight;
  const showAir = !hideZeroCols || hasAir;
  const showPort = !hideZeroCols || hasPort;
  const showNcf = !hideZeroCols || hasNcf;
  const showFull = !hideZeroCols || hasFull;
  const hiddenCount = [hasFcc, hasCfw, hasTrfs, hasPckgs, hasFlight, hasAir, hasPort, hasNcf, hasFull].filter((x) => !x).length;

  const updateCell = (idx, field, val) => {
    const next = [...editPaxList];
    next[idx] = { ...next[idx], [field]: val };
    setEditPaxList(next);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSaveOnly();
      }}
      className="space-y-4 text-xs"
    >
      {/* Pinned Parameter Bar (Auto-Fill Across Multiple Travelers) */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur rounded-2xl p-4 border border-sky-200 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-navy-900 text-white font-bold text-[11px]">
              {modalMode
                ? `CPI EXCEL WORKBOOK SHEET (${editBooking.code})`
                : `STEP 2 · CPI EXCEL WORKBOOK SHEET (${editBooking.code})`}
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              White = Editable · Grey = Auto Formula · Amber = Internal CPI Margin/Remit
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {modalMode ? (
              <button
                type="button"
                onClick={onCloseModal}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 font-semibold cursor-pointer"
              >
                Close
              </button>
            ) : (
              <button
                type="button"
                onClick={onPrevStep}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 font-semibold cursor-pointer"
              >
                ← Back to Confirmation Details
              </button>
            )}
            <button
              type="button"
              onClick={onExportExcel}
              className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
            >
              Export Excel (.xlsx)
            </button>
            {!isFinance && (
              <button
                type="submit"
                disabled={savingFull}
                className="px-3.5 py-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {savingFull ? 'Saving...' : modalMode ? 'Save Excel Sheet' : 'Save Draft'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 items-end">
          <div>
            <label className="block text-[10px] font-bold uppercase text-sky-800 mb-1">Less AGT % (K6)</label>
            <input
              disabled={isFinance}
              type="number"
              step="0.25"
              min="0"
              max="100"
              placeholder="15"
              value={bAgentComm}
              onChange={(e) => handleApplyAgentCommToAllPax(e.target.value)}
              className="w-full px-2 py-1.5 border border-sky-300 bg-white rounded-lg font-bold text-navy-900"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-sky-800 mb-1">NCF ($/Pax)</label>
            <input
              disabled={isFinance}
              type="number"
              step="0.01"
              min="0"
              placeholder="0"
              value={bNcfPerPax}
              onChange={(e) => handleApplyNcfToAllPax(e.target.value)}
              className="w-full px-2 py-1.5 border border-sky-300 bg-white rounded-lg font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-emerald-800 mb-1">FCC ($/Pax)</label>
            <input
              disabled={isFinance}
              type="number"
              step="0.01"
              value={bFillFcc}
              onChange={(e) => setBFillFcc(e.target.value)}
              className="w-full px-2 py-1.5 border border-emerald-200 bg-white rounded-lg font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-emerald-800 mb-1">Promo ({bPromoCode || 'Code'})</label>
            <div className="flex gap-1">
              <input
                disabled={isFinance}
                value={bPromoCode}
                onChange={(e) => setBPromoCode?.(e.target.value)}
                placeholder="Code"
                className="w-14 px-1 py-1.5 border border-emerald-200 bg-white rounded-lg text-[10px]"
              />
              <select
                disabled={isFinance}
                value={bPromoType}
                onChange={(e) => setBPromoType(e.target.value)}
                className="w-12 px-0.5 py-1.5 border border-emerald-200 bg-white rounded-lg text-[10px]"
              >
                <option value="amount">$</option>
                <option value="percent">%</option>
              </select>
              <input
                disabled={isFinance}
                type="number"
                step="0.01"
                min="0"
                value={bPromoVal}
                onChange={(e) => setBPromoVal(e.target.value)}
                className="w-full px-1.5 py-1.5 border border-emerald-300 bg-white rounded-lg font-bold"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-amber-800 mb-1">Cruise Comm%</label>
            <input
              disabled={isFinance}
              type="number"
              step="0.5"
              value={bCruiseCommPct}
              onChange={(e) => setBCruiseCommPct(e.target.value)}
              className="w-full px-2 py-1.5 border border-amber-200 bg-white rounded-lg font-semibold"
              title={`Remits ${100 - effCruiseComm}% to PC-LA`}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-amber-800 mb-1">CFW Comm%</label>
            <input
              disabled={isFinance}
              type="number"
              step="0.5"
              value={bCfwCommPct}
              onChange={(e) => setBCfwCommPct(e.target.value)}
              className="w-full px-2 py-1.5 border border-amber-200 bg-white rounded-lg font-semibold"
              title={`Remits ${100 - effCfwComm}% to PC-LA`}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-amber-800 mb-1">Air/Pckg Comm%</label>
            <input
              disabled={isFinance}
              type="number"
              step="0.5"
              value={bAirCommPct}
              onChange={(e) => setBAirCommPct(e.target.value)}
              className="w-full px-2 py-1.5 border border-amber-200 bg-white rounded-lg font-semibold"
              title={`Remits ${100 - effAirComm}% to PC-LA`}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-amber-800 mb-1">NCF Comm%</label>
            <input
              disabled={isFinance}
              type="number"
              step="0.5"
              value={bNcfCommPct}
              onChange={(e) => setBNcfCommPct(e.target.value)}
              className="w-full px-2 py-1.5 border border-amber-200 bg-white rounded-lg font-semibold"
              title={`Remits ${100 - effNcfComm}% to PC-LA`}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-amber-800 mb-1">ROE (PHP/USD)</label>
            <input
              disabled={isFinance}
              type="number"
              step="0.01"
              min="1"
              value={bSheetRoe}
              onChange={(e) => setBSheetRoe(e.target.value)}
              className="w-full px-2 py-1.5 border border-amber-300 bg-white rounded-lg font-bold"
            />
          </div>
          <div>
            {!isFinance && (
              <button
                type="button"
                onClick={onApplyAllRows}
                className="w-full px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold cursor-pointer text-[11px]"
              >
                Apply to All Passengers
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-3 text-[10px] text-slate-500">
          <span>Remittance Split:</span>
          <span><strong>Cruise:</strong> {effCruiseComm}% Comm / {100 - effCruiseComm}% Remit</span>
          <span><strong>CFW:</strong> {effCfwComm}% Comm / {100 - effCfwComm}% Remit</span>
          <span><strong>Air &amp; Packages:</strong> {effAirComm}% Comm / {100 - effAirComm}% Remit</span>
          <span><strong>NCF:</strong> {effNcfComm}% Comm / {100 - effNcfComm}% Remit</span>
        </div>

        {isApprover && k6Modified && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center gap-2">
            <label className="font-bold text-amber-900 shrink-0">K6 Override Reason *:</label>
            <input
              required
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
              placeholder="Required audit reason when Approver overrides Less AGT % (K6)..."
              className="flex-1 px-3 py-1 border border-amber-300 rounded-lg bg-white"
            />
          </div>
        )}
      </div>

      {/* Excel Spreadsheet Table + Hide 0 Columns Toggle */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-display font-bold text-navy-900">
              AGENT Sheet Calculation Grid ({editPaxList.length} Travelers)
            </h2>
            <p className="text-[11px] text-slate-500">
              Exact CPI Excel Workbook formulas (`H`–`Z` + `NCF` + `PHP ROE`). Negative deposits/deductions show in parentheses.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHideZeroCols(!hideZeroCols)}
            className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-navy-900 font-bold text-xs cursor-pointer"
          >
            {hideZeroCols
              ? `Unhide 0 Columns (${hiddenCount} hidden)`
              : 'Hide 0 Columns'}
          </button>
        </div>

        <div className="border border-slate-300 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-navy-900 text-white text-[10px] font-bold uppercase border-b border-slate-300">
                <th className="py-2 px-2 text-center"># PAX (A)</th>
                <th className="py-2 px-2 sticky left-0 bg-navy-900 z-10 min-w-[150px]">PASSENGER NAME (B)</th>
                <th className="py-2 px-2">POLAR OPT (D)</th>
                <th className="py-2 px-2">STATE ROOM (E)</th>
                <th className="py-2 px-2">BOOKING NUMBER (F)</th>
                <th className="py-2 px-2">CAT / CAB NO (G)</th>
                <th className="py-2 px-2 text-right">CRUISE RATE (H)</th>
                {showFcc && <th className="py-2 px-2 text-right">FCC (I)</th>}
                <th className="py-2 px-2 text-right bg-slate-700">NEW FARE (J)</th>
                <th className="py-2 px-2 text-right bg-amber-900/60">Less AGT % (K6 / K)</th>
                <th className="py-2 px-2 text-right bg-slate-700">NET CRUISE (L)</th>
                {showCfw && <th className="py-2 px-2 text-right">CFW (M)</th>}
                {showTrfs && <th className="py-2 px-2 text-right">TRFS (N)</th>}
                {showPckgs && <th className="py-2 px-2 text-right">PCKGS (O)</th>}
                {showFlight && <th className="py-2 px-2 text-right">FLIGHT CHOICE (P)</th>}
                {showAir && <th className="py-2 px-2 text-right">AIR FEES (Q)</th>}
                {showPort && <th className="py-2 px-2 text-right">PORT EXPNSES (R)</th>}
                {showNcf && <th className="py-2 px-2 text-right bg-sky-900">NCF</th>}
                <th className="py-2 px-2 text-right">GOVT TAXES (S)</th>
                <th className="py-2 px-2 text-right bg-sky-700">TOTAL DUE (T)</th>
                <th className="py-2 px-2 text-right">PAYMENT DEP (FCD) (U)</th>
                {showFull && <th className="py-2 px-2 text-right">FULL (V)</th>}
                <th className="py-2 px-2 text-right bg-slate-700">TOTAL DUE BALANCE (W)</th>
                <th className="py-2 px-2 text-right bg-amber-900/60">COMM FARE (X)</th>
                <th className="py-2 px-2 text-right bg-amber-900/60">TTL RMT TO PC-LA (Y)</th>
                <th className="py-2 px-2 text-right bg-amber-900/60">GSA REV (Z)</th>
                <th className="py-2 px-2 text-right bg-amber-900/60">GSA REV IN PHP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {editPaxList.map((p, idx) => {
                const live = computedRows[idx];
                const rowKey = p.id || p._tempId || idx;
                const gsaPhpRow = round2(live.gsa_rev * liveRoe);
                return (
                  <tr key={rowKey} className="hover:bg-slate-50/70">
                    <td className="py-1.5 px-2 text-center font-mono bg-slate-100 text-slate-600">{idx + 1}</td>
                    <td className="py-1.5 px-2 sticky left-0 bg-white z-10 border-r border-slate-200 font-semibold text-navy-900 max-w-[160px] truncate">
                      {p.full_name}
                    </td>
                    <td className="py-1 px-1.5 bg-white">
                      {!isFinance ? (
                        <input value={p.polar_opt || ''} onChange={(e) => updateCell(idx, 'polar_opt', e.target.value)} className="w-16 px-1 py-0.5 border border-slate-200 rounded bg-white" />
                      ) : (p.polar_opt || '—')}
                    </td>
                    <td className="py-1.5 px-2 bg-slate-100 text-slate-700 whitespace-nowrap">{editBooking.stateroom_type || p.stateroom_type || '—'}</td>
                    <td className="py-1.5 px-2 bg-slate-100 font-mono font-bold text-sky-800">{editBooking.code}</td>
                    <td className="py-1.5 px-2 bg-slate-100 text-slate-700 whitespace-nowrap">{editBooking.cabin}</td>
                    <td className="py-1 px-1.5 text-right bg-white">
                      {!isFinance ? (
                        <input type="number" step="0.01" value={p.cruise_rate} onChange={(e) => updateCell(idx, 'cruise_rate', e.target.value)} className="w-20 px-1.5 py-1 border border-slate-300 rounded text-right bg-white font-medium" />
                      ) : formatAccUsd(p.cruise_rate)}
                    </td>
                    {showFcc && (
                      <td className="py-1 px-1.5 text-right bg-white">
                        {!isFinance ? (
                          <input type="number" step="0.01" value={p.fcc_goodwill} onChange={(e) => updateCell(idx, 'fcc_goodwill', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white" />
                        ) : formatAccUsd(p.fcc_goodwill)}
                      </td>
                    )}
                    <td className="py-1.5 px-2 text-right bg-slate-100 font-semibold">{formatAccUsd(live.new_fare)}</td>
                    <td className="py-1 px-1.5 text-right bg-amber-50/70">
                      <div className="flex items-center justify-end gap-1">
                        {!isFinance ? (
                          <input type="number" step="0.25" min="0" max="100" value={p.agent_comm_pct ?? bAgentComm} onChange={(e) => updateCell(idx, 'agent_comm_pct', e.target.value)} className="w-12 px-1 py-0.5 border border-amber-300 rounded text-right font-bold bg-white" />
                        ) : (
                          <span>{live.pct}%</span>
                        )}
                        <span className="text-amber-800 font-semibold">{formatAccUsd(live.less_agt)}</span>
                      </div>
                    </td>
                    <td className="py-1.5 px-2 text-right bg-slate-100 font-semibold">{formatAccUsd(live.net_cruise)}</td>
                    {showCfw && (
                      <td className="py-1 px-1.5 text-right bg-white">
                        {!isFinance ? <input type="number" step="0.01" value={p.cfw} onChange={(e) => updateCell(idx, 'cfw', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white" /> : formatAccUsd(p.cfw)}
                      </td>
                    )}
                    {showTrfs && (
                      <td className="py-1 px-1.5 text-right bg-white">
                        {!isFinance ? <input type="number" step="0.01" value={p.trfs || 0} onChange={(e) => updateCell(idx, 'trfs', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white" /> : formatAccUsd(p.trfs)}
                      </td>
                    )}
                    {showPckgs && (
                      <td className="py-1 px-1.5 text-right bg-white">
                        {!isFinance ? <input type="number" step="0.01" value={p.pckgs} onChange={(e) => updateCell(idx, 'pckgs', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white" /> : formatAccUsd(p.pckgs)}
                      </td>
                    )}
                    {showFlight && (
                      <td className="py-1 px-1.5 text-right bg-white">
                        {!isFinance ? <input type="number" step="0.01" value={p.flight_choice || 0} onChange={(e) => updateCell(idx, 'flight_choice', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white" /> : formatAccUsd(p.flight_choice)}
                      </td>
                    )}
                    {showAir && (
                      <td className="py-1 px-1.5 text-right bg-white">
                        {!isFinance ? <input type="number" step="0.01" value={p.air_fees || 0} onChange={(e) => updateCell(idx, 'air_fees', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white" /> : formatAccUsd(p.air_fees)}
                      </td>
                    )}
                    {showPort && (
                      <td className="py-1 px-1.5 text-right bg-white">
                        {!isFinance ? <input type="number" step="0.01" value={p.port_expenses} onChange={(e) => updateCell(idx, 'port_expenses', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white" /> : formatAccUsd(p.port_expenses)}
                      </td>
                    )}
                    {showNcf && (
                      <td className="py-1 px-1.5 text-right bg-sky-50/40">
                        {!isFinance ? <input type="number" step="0.01" value={p.ncf_amount ?? 0} onChange={(e) => updateCell(idx, 'ncf_amount', e.target.value)} className="w-16 px-1 py-1 border border-sky-300 rounded text-right bg-white font-semibold" /> : formatAccUsd(p.ncf_amount)}
                      </td>
                    )}
                    <td className="py-1 px-1.5 text-right bg-white">
                      {!isFinance ? <input type="number" step="0.01" value={p.govt_taxes} onChange={(e) => updateCell(idx, 'govt_taxes', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white" /> : formatAccUsd(p.govt_taxes)}
                    </td>
                    <td className="py-1.5 px-2 text-right bg-slate-100 font-bold text-navy-900">{formatAccUsd(live.total_due)}</td>
                    <td className="py-1 px-1.5 text-right bg-white">
                      {!isFinance ? (
                        <input type="number" step="0.01" value={p.dep_fcd} onChange={(e) => updateCell(idx, 'dep_fcd', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white text-emerald-700" title="Positive numbers auto-negate as FCD credit" />
                      ) : formatAccUsd(live.dep_neg)}
                    </td>
                    {showFull && (
                      <td className="py-1 px-1.5 text-right bg-white">
                        {!isFinance ? (
                          <input type="number" step="0.01" value={p.full_paid} onChange={(e) => updateCell(idx, 'full_paid', e.target.value)} className="w-16 px-1 py-1 border border-slate-300 rounded text-right bg-white text-emerald-700" />
                        ) : formatAccUsd(live.full_neg)}
                      </td>
                    )}
                    <td className={`py-1.5 px-2 text-right bg-slate-100 font-bold ${live.balance_due < 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {formatAccUsd(live.balance_due)}
                    </td>
                    <td className="py-1.5 px-2 text-right bg-amber-50/70 text-slate-700">{formatAccUsd(live.comm_fare)}</td>
                    <td className="py-1.5 px-2 text-right bg-amber-50/70 text-slate-700">{formatAccUsd(live.ttl_rmt_to_pcla)}</td>
                    <td className="py-1.5 px-2 text-right bg-amber-50/70 font-bold text-emerald-700">{formatAccUsd(live.gsa_rev)}</td>
                    <td className="py-1.5 px-2 text-right bg-amber-50/70 font-bold text-amber-800">{formatPhpRaw(gsaPhpRow)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-navy-900 text-white font-bold text-[11px]">
                <td className="py-2.5 px-2 text-center">{editPaxList.length}</td>
                <td className="py-2.5 px-2 sticky left-0 bg-navy-900 z-10">TOTALS</td>
                <td className="py-2.5 px-2" colSpan="4"></td>
                <td className="py-2.5 px-2 text-right">{formatAccUsd(sumCruise)}</td>
                {showFcc && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumFcc)}</td>}
                <td className="py-2.5 px-2 text-right">{formatAccUsd(sumNewFare)}</td>
                <td className="py-2.5 px-2 text-right text-amber-300">{formatAccUsd(sumLessAgt)}</td>
                <td className="py-2.5 px-2 text-right">{formatAccUsd(sumNetCruise)}</td>
                {showCfw && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumCfw)}</td>}
                {showTrfs && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumTrfs)}</td>}
                {showPckgs && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumPckgs)}</td>}
                {showFlight && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumFlight)}</td>}
                {showAir && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumAir)}</td>}
                {showPort && <td className="py-2.5 px-2 text-right">{formatAccUsd(sumPort)}</td>}
                {showNcf && <td className="py-2.5 px-2 text-right text-sky-300">{formatAccUsd(sumNcf)}</td>}
                <td className="py-2.5 px-2 text-right">{formatAccUsd(sumTaxes)}</td>
                <td className="py-2.5 px-2 text-right bg-sky-800">{formatAccUsd(sumTotalDue)}</td>
                <td className="py-2.5 px-2 text-right text-emerald-300">{formatAccUsd(sumDep)}</td>
                {showFull && <td className="py-2.5 px-2 text-right text-emerald-300">{formatAccUsd(sumFull)}</td>}
                <td className="py-2.5 px-2 text-right text-amber-200">{formatAccUsd(sumBalance)}</td>
                <td className="py-2.5 px-2 text-right">{formatAccUsd(sumCommFare)}</td>
                <td className="py-2.5 px-2 text-right">{formatAccUsd(sumRmt)}</td>
                <td className="py-2.5 px-2 text-right text-emerald-300">{formatAccUsd(sumGsa)}</td>
                <td className="py-2.5 px-2 text-right text-amber-300">{formatPhpRaw(sumGsaPhp)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {!modalMode && (
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <label className="inline-flex items-start gap-2.5 cursor-pointer font-semibold text-navy-900">
            <input
              type="checkbox"
              checked={ackVerified}
              onChange={(e) => setAckVerified(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-emerald-600 cursor-pointer"
            />
            <span>
              I acknowledge and verify that all passenger details, fares, NCF, and calculations are accurate
            </span>
          </label>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrevStep}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-navy-900 font-semibold cursor-pointer"
            >
              ← Back to Confirmation Details
            </button>
            <button
              type="button"
              disabled={!ackVerified || savingFull}
              onClick={onAckAndNext}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold shadow-sm cursor-pointer"
            >
              {savingFull ? 'Saving...' : 'Acknowledge & Next: Preview & Submit →'}
            </button>
          </div>
        </div>
        )}
      </div>
    </form>
  );
}
