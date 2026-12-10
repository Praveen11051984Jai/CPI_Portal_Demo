import { useEffect, useState } from 'react';
import api from '../api/client';
import { formatPhp, formatPhpRaw, formatUsd } from '../utils/format';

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

const DEFAULT_BANKS = [
  { bank: 'BPI', branch: 'Salcedo Tordesillas', account_name: 'CRUISE PROFESSIONALS, INC', account_number: '0364-0106-05', currency: 'USD / PHP' },
  { bank: 'BDO', branch: 'La Fuerza Branch', account_name: 'CRUISE PROFESSIONALS, INC', account_number: '1048-8004-9231', currency: 'USD / PHP' },
];

export default function SheetDrawerContent({
  sheet,
  bookings,
  passengerRows = [],
  paymentHistory = [],
  princessPayments = [],
  cpiPayments = [],
  settings,
  userRole,
  onClose,
  onRecordPayment,
  onRefreshSheet,
  onShowToast,
}) {
  const [viewMode, setViewMode] = useState('agent'); // 'agent' | 'passenger'
  const [hideEmptyCols, setHideEmptyCols] = useState(true);
  const [editingRowId, setEditingRowId] = useState(null);
  const [rowDraft, setRowDraft] = useState({});
  const [sheetRoe, setSheetRoe] = useState(sheet?.roe || 55);
  const [taxRoundoff, setTaxRoundoff] = useState(sheet?.govt_tax_roundoff ?? 265);
  const [lessRemitAol, setLessRemitAol] = useState(sheet?.less_remit_aol ?? 0);

  // Card 1: Manual CPI Payment / Adjustment form
  const [showCpiForm, setShowCpiForm] = useState(false);
  const [cpiEntryType, setCpiEntryType] = useState('Manual');
  const [cpiOr, setCpiOr] = useState('');
  const [cpiDesc, setCpiDesc] = useState('');
  const [cpiDate, setCpiDate] = useState(new Date().toISOString().slice(0, 10));
  const [cpiAmt, setCpiAmt] = useState('');

  // Card 2: Payment to Princess
  const [showPrincessForm, setShowPrincessForm] = useState(false);
  const [ppDate, setPpDate] = useState(new Date().toISOString().slice(0, 10));
  const [ppCode, setPpCode] = useState(bookings[0]?.code || '');
  const [ppRmtnce, setPpRmtnce] = useState('');
  const [ppCc, setPpCc] = useState('');
  const [ppFloating, setPpFloating] = useState('');
  const [ppAmount, setPpAmount] = useState('');
  const [ppNotes, setPpNotes] = useState('');

  // Card 3 & 4: Editable Cancellation Schedule & Bank Accounts
  const [cancRows, setCancRows] = useState([]);
  const [bankRows, setBankRows] = useState([]);
  const [savingPolicy, setSavingPolicy] = useState(false);

  useEffect(() => {
    if (!sheet) return;
    setSheetRoe(sheet.roe || 55);
    setTaxRoundoff(sheet.govt_tax_roundoff ?? 0);
    setLessRemitAol(sheet.less_remit_aol ?? 0);
    try {
      const c = JSON.parse(sheet.cancellation_schedule_json || '[]');
      setCancRows(Array.isArray(c) ? c : []);
    } catch {
      setCancRows([]);
    }
    try {
      const b = JSON.parse(sheet.bank_accounts_json || '[]');
      setBankRows(Array.isArray(b) && b.length ? b : DEFAULT_BANKS);
    } catch {
      setBankRows(DEFAULT_BANKS);
    }
  }, [
    sheet?.id,
    sheet?.roe,
    sheet?.govt_tax_roundoff,
    sheet?.less_remit_aol,
    sheet?.cancellation_schedule_json,
    sheet?.bank_accounts_json,
  ]);

  if (!sheet) return null;

  const isPassengerView = viewMode === 'passenger';
  const pct =
    sheet.total_due > 0
      ? Math.min(100, Math.round((sheet.paid / sheet.total_due) * 100))
      : 0;
  const roe = sheet.roe || settings?.roe || 55;
  const canEdit = userRole !== 'Finance' && !isPassengerView;

  // Optional charge column visibility checks (based on column totals / non-zero values)
  const hasPromo = passengerRows.some((p) => Math.abs(toNum(p.promo_discount, 0)) > 0.004);
  const hasFcc = passengerRows.some((p) => Math.abs(toNum(p.fcc_goodwill, 0)) > 0.004);
  const hasCfw = passengerRows.some((p) => Math.abs(toNum(p.cfw, 0)) > 0.004);
  const hasTrfs = passengerRows.some((p) => Math.abs(toNum(p.trfs, 0)) > 0.004);
  const hasPckgs = passengerRows.some((p) => Math.abs(toNum(p.pckgs, 0)) > 0.004);
  const hasFlight = passengerRows.some((p) => Math.abs(toNum(p.flight_choice, 0)) > 0.004);
  const hasAir = passengerRows.some((p) => Math.abs(toNum(p.air_fees, 0)) > 0.004);
  const hasSpecial = passengerRows.some((p) => Math.abs(toNum(p.special_services, 0)) > 0.004);
  const hasPort = passengerRows.some((p) => Math.abs(toNum(p.port_expenses, 0)) > 0.004);
  const hasNcf = passengerRows.some((p) => Math.abs(toNum(p.ncf_amount, 0)) > 0.004);
  const hasDep = passengerRows.some((p) => Math.abs(toNum(p.dep_fcd, 0)) > 0.004);
  const hasFull = passengerRows.some((p) => Math.abs(toNum(p.full_paid, 0)) > 0.004);

  const showPromo = !hideEmptyCols || hasPromo;
  const showFcc = !hideEmptyCols || hasFcc;
  const showCfw = !hideEmptyCols || hasCfw;
  const showTrfs = !hideEmptyCols || hasTrfs;
  const showPckgs = !hideEmptyCols || hasPckgs;
  const showFlight = !hideEmptyCols || hasFlight;
  const showAir = !hideEmptyCols || hasAir;
  const showSpecial = !hideEmptyCols || hasSpecial;
  const showPort = !hideEmptyCols || hasPort;
  const showNcf = !hideEmptyCols || hasNcf;
  const showDep = !hideEmptyCols || hasDep;
  const showFull = !hideEmptyCols || hasFull;
  const hiddenZeroCount = [hasPromo, hasFcc, hasCfw, hasTrfs, hasPckgs, hasFlight, hasAir, hasSpecial, hasPort, hasNcf, hasDep, hasFull].filter((v) => !v).length;

  const rmtPerBooking = {};
  passengerRows.forEach((p) => {
    rmtPerBooking[p.booking_code] = round2((rmtPerBooking[p.booking_code] || 0) + Number(p.ttl_rmt_to_pcla || 0));
  });

  const totalObc = round2(passengerRows.reduce((s, p) => s + Number(p.onboard_credit || 0), 0));
  const paxCopyTotals = passengerRows.reduce(
    (acc, p) => {
      const addons =
        Number(p.cfw || 0) +
        Number(p.trfs || 0) +
        Number(p.pckgs || 0) +
        Number(p.flight_choice || 0) +
        Number(p.air_fees || 0) +
        Number(p.special_services || 0);
      const promo = Number(p.promo_discount || 0);
      const grossCruise = Math.max(0, round2(p.cruise_rate - promo));
      const grossDue = round2(grossCruise + p.fcc_goodwill + addons + p.port_expenses + toNum(p.ncf_amount, 0) + p.govt_taxes);
      const paidP = Math.abs(p.dep_fcd + p.full_paid);
      const grossBal = round2(grossDue - paidP);
      acc.totalDue = round2(acc.totalDue + grossDue);
      acc.paid = round2(acc.paid + paidP);
      acc.balance = round2(acc.balance + grossBal);
      return acc;
    },
    { totalDue: 0, paid: 0, balance: 0 }
  );

  // Payment History to CPI reconciliation (Posted OR + Manual/Adjustment CPI Ledger rows)
  const combinedCpiRows = [
    ...paymentHistory.map((r) => ({
      key: `pr-${r.id}`,
      isManual: false,
      or_number: r.or_number || r.id,
      description: `${r.type} · ${r.booking_code} (${r.mode})`,
      pay_date: r.payment_date || r.date,
      amount_usd: r.is_refund ? -Math.abs(r.amount_usd) : Number(r.amount_usd || 0),
    })),
    ...cpiPayments.map((cp) => ({
      key: `cp-${cp.id}`,
      id: cp.id,
      isManual: true,
      or_number: cp.or_number || '—',
      description: cp.description,
      pay_date: cp.pay_date,
      amount_usd: Number(cp.amount_usd || 0),
    })),
  ];
  const cpiHistoryTotal = round2(combinedCpiRows.reduce((s, x) => s + Number(x.amount_usd || 0), 0));
  const remitPcLax = round2(-Number(sheet.ttl_rmt_to_pcla || 0));
  const remitAol = round2(-Number(sheet.less_remit_aol || 0));
  const balanceOwed = round2(Number(sheet.balance || 0));
  const reconciledGsa = round2(cpiHistoryTotal + remitPcLax + remitAol + balanceOwed);
  const gsaVariance = round2(reconciledGsa - Number(sheet.gsa_rev_usd || 0));
  const gsaReconciledOk = Math.abs(gsaVariance) < 0.05;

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
      special_services: p.special_services || 0,
      port_expenses: p.port_expenses,
      ncf_amount: p.ncf_amount || 0,
      govt_taxes: p.govt_taxes,
    });
  };

  const saveRow = async (paxId) => {
    try {
      const payload = {};
      Object.entries(rowDraft).forEach(([k, v]) => {
        payload[k] = k === 'agent_comm_pct' ? toNum(v, 15) : toNum(v, 0);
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
        roe: Math.max(1, toNum(sheetRoe, 55)),
        govt_tax_roundoff: toNum(taxRoundoff, 0),
        less_remit_aol: toNum(lessRemitAol, 0),
      });
      onShowToast?.(`Sheet ROE (₱${toNum(sheetRoe, 55)}), Tax Z13 & AOL updated`);
      onRefreshSheet?.(sheet.id);
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Update failed', 'error');
    }
  };

  const handleAddCpiPayment = async (e) => {
    e.preventDefault();
    try {
      const raw = Number(cpiAmt || 0);
      const signedAmt = cpiEntryType === 'Adjustment' && raw > 0 ? -raw : raw;
      await api.post(`/api/dashboard/sheets/${sheet.id}/cpi-payments`, {
        or_number: cpiOr,
        description: cpiDesc,
        pay_date: cpiDate,
        amount_usd: signedAmt,
        entry_type: cpiEntryType,
      });
      setCpiOr('');
      setCpiDesc('');
      setCpiAmt('');
      setShowCpiForm(false);
      onShowToast?.(`${cpiEntryType} CPI row added`);
      onRefreshSheet?.(sheet.id);
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Failed to add CPI payment row', 'error');
    }
  };

  const handleDeleteCpiPayment = async (id) => {
    try {
      await api.delete(`/api/dashboard/cpi-payments/${id}`);
      onShowToast?.('CPI payment row deleted');
      onRefreshSheet?.(sheet.id);
    } catch {
      onShowToast?.('Delete failed', 'error');
    }
  };

  const handleAddPrincessPayment = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/dashboard/sheets/${sheet.id}/princess-payments`, {
        pay_date: ppDate,
        booking_code: ppCode || bookings[0]?.code || '',
        rmtnce: Number(ppRmtnce || 0),
        cc: Number(ppCc || 0),
        floating: Number(ppFloating || 0),
        amount: Number(ppAmount || 0),
        notes: ppNotes,
      });
      setPpRmtnce('');
      setPpCc('');
      setPpFloating('');
      setPpAmount('');
      setPpNotes('');
      setShowPrincessForm(false);
      onShowToast?.('Princess ledger entry recorded');
      onRefreshSheet?.(sheet.id);
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Failed to record entry', 'error');
    }
  };

  const handleCreatePrincessFromBookings = async () => {
    try {
      const { data } = await api.post(`/api/dashboard/sheets/${sheet.id}/princess-payments/from-bookings`);
      onShowToast?.(data.length ? `Created ${data.length} Princess remittance row(s)` : 'All bookings already have Princess rows');
      onRefreshSheet?.(sheet.id);
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Failed to auto-create rows', 'error');
    }
  };

  const handleDeletePrincessPayment = async (id) => {
    try {
      await api.delete(`/api/dashboard/princess-payments/${id}`);
      onShowToast?.('Princess payment row deleted');
      onRefreshSheet?.(sheet.id);
    } catch {
      onShowToast?.('Delete failed', 'error');
    }
  };

  const handleSaveScheduleAndBanks = async () => {
    setSavingPolicy(true);
    try {
      await api.patch(`/api/dashboard/sheets/${sheet.id}`, {
        cancellation_schedule_json: JSON.stringify(cancRows),
        bank_accounts_json: JSON.stringify(bankRows),
      });
      onShowToast?.('Saved Cancellation Schedule & Bank Accounts for this sheet');
      onRefreshSheet?.(sheet.id);
    } catch (err) {
      onShowToast?.(err.response?.data?.detail || 'Save failed', 'error');
    } finally {
      setSavingPolicy(false);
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
                  <label className="text-[11px] text-slate-500">
                    Less AOL:
                    <input
                      type="number"
                      step="0.01"
                      value={lessRemitAol}
                      onChange={(e) => setLessRemitAol(e.target.value)}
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

        {/* Per-Passenger Pricing Breakdown + Column Visibility Toggle + Per-Booking Passenger Copy Shortcut */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-bold uppercase tracking-wider text-slate-500">
              {isPassengerView
                ? `Passenger Copy Breakdown (${passengerRows.length} Pax — Agent Commission Strictly Hidden)`
                : `Agent Sheet Breakdown (${passengerRows.length} Pax)`}
            </h3>
            <button
              type="button"
              onClick={() => setHideEmptyCols(!hideEmptyCols)}
              className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-navy-900 font-semibold text-[11px] cursor-pointer"
            >
              {hideEmptyCols ? `Unhide 0 Columns (${hiddenZeroCount} hidden)` : 'Hide 0 Columns'}
            </button>
          </div>
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-50 border-b text-slate-500 font-bold uppercase">
                  <th className="py-2 px-2">BOOKING NUMBER · Pax</th>
                  <th className="py-2 px-2 text-right">Cruise Rate</th>
                  {showPromo && <th className="py-2 px-2 text-right">Promo</th>}
                  {!isPassengerView && (
                    <>
                      {showFcc && <th className="py-2 px-2 text-right">FCC</th>}
                      <th className="py-2 px-2 text-right">AGT %</th>
                      <th className="py-2 px-2 text-right">Less AGT</th>
                      <th className="py-2 px-2 text-right">Net Cruise</th>
                    </>
                  )}
                  {showCfw && <th className="py-2 px-2 text-right">CFW</th>}
                  {showTrfs && <th className="py-2 px-2 text-right">TRFS</th>}
                  {showPckgs && <th className="py-2 px-2 text-right">PCKGS</th>}
                  {showFlight && <th className="py-2 px-2 text-right">FLIGHT CHOICE</th>}
                  {showAir && <th className="py-2 px-2 text-right">AIR FEES</th>}
                  {showSpecial && <th className="py-2 px-2 text-right">SPECIAL SERVICES</th>}
                  {showPort && <th className="py-2 px-2 text-right">Port Exp (R)</th>}
                  {showNcf && <th className="py-2 px-2 text-right">NCF</th>}
                  <th className="py-2 px-2 text-right">Taxes</th>
                  <th className="py-2 px-2 text-right">Total Due</th>
                  {showDep && <th className="py-2 px-2 text-right">DEP</th>}
                  {showFull && <th className="py-2 px-2 text-right">FULL</th>}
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
                  const addons =
                    Number(p.cfw || 0) +
                    Number(p.trfs || 0) +
                    Number(p.pckgs || 0) +
                    Number(p.flight_choice || 0) +
                    Number(p.air_fees || 0) +
                    Number(p.special_services || 0);
                  const paidAmt = Math.abs(p.dep_fcd + p.full_paid);
                  const promoAmt = Number(p.promo_discount || 0);
                  const grossTotal = round2(Math.max(0, p.cruise_rate - promoAmt) + p.fcc_goodwill + addons + p.port_expenses + toNum(p.ncf_amount, 0) + p.govt_taxes);
                  const grossBal = round2(grossTotal - paidAmt);
                  const isFirstOfBooking = idx === 0 || passengerRows[idx - 1].booking_code !== p.booking_code;

                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sky-700">{p.booking_code}</span>
                          {isFirstOfBooking && (
                            <button
                              type="button"
                              onClick={() => downloadBlob(`/api/bookings/generate-confirmation-pdf?codes=${p.booking_code}&copy_type=passenger`, `CPI_${p.booking_code}_Passenger_Copy.pdf`)}
                              className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[9px] font-semibold cursor-pointer"
                            >
                              Passenger copy
                            </button>
                          )}
                        </div>
                        <div className="text-slate-700 font-medium max-w-[150px] truncate">{p.full_name}</div>
                      </td>
                      <td className="py-2 px-2 text-right">
                        {isEditing ? (
                          <input type="number" step="0.01" value={rowDraft.cruise_rate} onChange={(e) => setRowDraft({ ...rowDraft, cruise_rate: e.target.value })} className="w-16 px-1 py-0.5 border rounded text-right" />
                        ) : formatAccUsd(p.cruise_rate)}
                      </td>
                      {showPromo && (
                        <td className="py-2 px-2 text-right text-emerald-700">
                          {promoAmt > 0 ? formatAccUsd(-promoAmt) : '—'}
                        </td>
                      )}
                      {!isPassengerView && (
                        <>
                          {showFcc && (
                            <td className="py-2 px-2 text-right">
                              {isEditing ? (
                                <input type="number" step="0.01" value={rowDraft.fcc_goodwill} onChange={(e) => setRowDraft({ ...rowDraft, fcc_goodwill: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" />
                              ) : formatAccUsd(p.fcc_goodwill)}
                            </td>
                          )}
                          <td className="py-2 px-2 text-right">
                            {isEditing ? (
                              <input type="number" step="0.25" value={rowDraft.agent_comm_pct} onChange={(e) => setRowDraft({ ...rowDraft, agent_comm_pct: e.target.value })} className="w-12 px-1 py-0.5 border rounded text-right" />
                            ) : `${p.agent_comm_pct}%`}
                          </td>
                          <td className="py-2 px-2 text-right text-amber-700">
                            {formatAccUsd(p.less_agt)}
                          </td>
                          <td className="py-2 px-2 text-right font-medium">{formatAccUsd(p.net_cruise)}</td>
                        </>
                      )}
                      {showCfw && (
                        <td className="py-2 px-2 text-right">
                          {isEditing ? <input type="number" step="0.01" value={rowDraft.cfw} onChange={(e) => setRowDraft({ ...rowDraft, cfw: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" /> : formatAccUsd(p.cfw)}
                        </td>
                      )}
                      {showTrfs && (
                        <td className="py-2 px-2 text-right">
                          {isEditing ? <input type="number" step="0.01" value={rowDraft.trfs} onChange={(e) => setRowDraft({ ...rowDraft, trfs: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" /> : formatAccUsd(p.trfs)}
                        </td>
                      )}
                      {showPckgs && (
                        <td className="py-2 px-2 text-right">
                          {isEditing ? <input type="number" step="0.01" value={rowDraft.pckgs} onChange={(e) => setRowDraft({ ...rowDraft, pckgs: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" /> : formatAccUsd(p.pckgs)}
                        </td>
                      )}
                      {showFlight && (
                        <td className="py-2 px-2 text-right">
                          {isEditing ? <input type="number" step="0.01" value={rowDraft.flight_choice} onChange={(e) => setRowDraft({ ...rowDraft, flight_choice: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" /> : formatAccUsd(p.flight_choice)}
                        </td>
                      )}
                      {showAir && (
                        <td className="py-2 px-2 text-right">
                          {isEditing ? <input type="number" step="0.01" value={rowDraft.air_fees} onChange={(e) => setRowDraft({ ...rowDraft, air_fees: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" /> : formatAccUsd(p.air_fees)}
                        </td>
                      )}
                      {showSpecial && (
                        <td className="py-2 px-2 text-right">
                          {isEditing ? <input type="number" step="0.01" value={rowDraft.special_services} onChange={(e) => setRowDraft({ ...rowDraft, special_services: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" /> : formatAccUsd(p.special_services || 0)}
                        </td>
                      )}
                      {showPort && (
                        <td className="py-2 px-2 text-right">
                          {isEditing ? (
                            <input type="number" step="0.01" value={rowDraft.port_expenses} onChange={(e) => setRowDraft({ ...rowDraft, port_expenses: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" />
                          ) : formatAccUsd(p.port_expenses)}
                        </td>
                      )}
                      {showNcf && (
                        <td className="py-2 px-2 text-right">
                          {isEditing ? (
                            <input type="number" step="0.01" value={rowDraft.ncf_amount} onChange={(e) => setRowDraft({ ...rowDraft, ncf_amount: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" />
                          ) : formatAccUsd(p.ncf_amount || 0)}
                        </td>
                      )}
                      <td className="py-2 px-2 text-right">
                        {isEditing ? (
                          <input type="number" step="0.01" value={rowDraft.govt_taxes} onChange={(e) => setRowDraft({ ...rowDraft, govt_taxes: e.target.value })} className="w-14 px-1 py-0.5 border rounded text-right" />
                        ) : formatAccUsd(p.govt_taxes)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {formatAccUsd(isPassengerView ? grossTotal : p.total_due)}
                      </td>
                      {showDep && (
                        <td className="py-2 px-2 text-right text-emerald-700">{p.dep_fcd ? formatAccUsd(p.dep_fcd) : '—'}</td>
                      )}
                      {showFull && (
                        <td className="py-2 px-2 text-right text-emerald-700">{p.full_paid ? formatAccUsd(p.full_paid) : '—'}</td>
                      )}
                      <td className="py-2 px-2 text-right font-bold text-navy-900">
                        {formatAccUsd(isPassengerView ? grossBal : p.balance_due)}
                      </td>
                      <td className="py-2 px-2 text-right text-indigo-700 font-medium">
                        {Number(p.onboard_credit || 0) > 0 ? formatAccUsd(p.onboard_credit) : '—'}
                      </td>
                      {!isPassengerView && (
                        <>
                          <td className="py-2 px-2 text-right text-slate-600">{formatAccUsd(p.comm_fare)}</td>
                          <td className="py-2 px-2 text-right text-slate-600">{formatAccUsd(p.ttl_rmt_to_pcla)}</td>
                          <td className="py-2 px-2 text-right font-bold text-emerald-700">{formatAccUsd(p.gsa_rev)}</td>
                          <td className="py-2 px-2 text-right font-semibold text-navy-900">
                            {isFirstOfBooking ? formatAccUsd(rmtPerBooking[p.booking_code]) : ''}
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
              <tfoot>
                <tr className="bg-navy-900 text-white font-bold text-[11px]">
                  <td className="py-2 px-2">TOTALS ({passengerRows.length} Pax)</td>
                  <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.cruise_rate), 0))}</td>
                  {showPromo && <td className="py-2 px-2 text-right">{formatAccUsd(-passengerRows.reduce((s, p) => s + toNum(p.promo_discount), 0))}</td>}
                  {!isPassengerView && (
                    <>
                      {showFcc && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.fcc_goodwill), 0))}</td>}
                      <td className="py-2 px-2 text-right">—</td>
                      <td className="py-2 px-2 text-right text-amber-300">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.less_agt), 0))}</td>
                      <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.net_cruise), 0))}</td>
                    </>
                  )}
                  {showCfw && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.cfw), 0))}</td>}
                  {showTrfs && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.trfs), 0))}</td>}
                  {showPckgs && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.pckgs), 0))}</td>}
                  {showFlight && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.flight_choice), 0))}</td>}
                  {showAir && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.air_fees), 0))}</td>}
                  {showSpecial && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.special_services), 0))}</td>}
                  {showPort && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.port_expenses), 0))}</td>}
                  {showNcf && <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.ncf_amount), 0))}</td>}
                  <td className="py-2 px-2 text-right">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.govt_taxes), 0))}</td>
                  <td className="py-2 px-2 text-right bg-sky-800">{formatAccUsd(isPassengerView ? paxCopyTotals.totalDue : sheet.total_due)}</td>
                  {showDep && <td className="py-2 px-2 text-right text-emerald-300">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.dep_fcd), 0))}</td>}
                  {showFull && <td className="py-2 px-2 text-right text-emerald-300">{formatAccUsd(passengerRows.reduce((s, p) => s + toNum(p.full_paid), 0))}</td>}
                  <td className="py-2 px-2 text-right text-amber-200">{formatAccUsd(isPassengerView ? paxCopyTotals.balance : sheet.balance)}</td>
                  <td className="py-2 px-2 text-right text-indigo-200">{formatAccUsd(totalObc)}</td>
                  {!isPassengerView && (
                    <>
                      <td className="py-2 px-2 text-right">{formatAccUsd(sheet.comm_fare_total)}</td>
                      <td className="py-2 px-2 text-right">{formatAccUsd(sheet.ttl_rmt_to_pcla)}</td>
                      <td className="py-2 px-2 text-right text-emerald-300">{formatAccUsd(sheet.gsa_rev_usd)}</td>
                      <td className="py-2 px-2 text-right">{formatAccUsd(sheet.ttl_rmt_to_pcla)}</td>
                    </>
                  )}
                  {canEdit && <td className="py-2 px-2"></td>}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Bottom 4 Finance & Policy Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Card 1: Payment History to CPI */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold uppercase tracking-wider text-slate-500">
                1. Payment History to CPI
              </h3>
              {canEdit && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCpiEntryType('Manual');
                      setShowCpiForm(true);
                    }}
                    className="px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-semibold text-[11px] cursor-pointer"
                  >
                    + Manual payment row
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCpiEntryType('Adjustment');
                      setShowCpiForm(true);
                    }}
                    className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-[11px] cursor-pointer"
                  >
                    + Refund / adjustment line
                  </button>
                </div>
              )}
            </div>

            {showCpiForm && (
              <form onSubmit={handleAddCpiPayment} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input required value={cpiDesc} onChange={(e) => setCpiDesc(e.target.value)} placeholder="OR # and description" className="px-2 py-1 border rounded bg-white" />
                  <input value={cpiOr} onChange={(e) => setCpiOr(e.target.value)} placeholder="OR #" className="px-2 py-1 border rounded bg-white" />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input required value={cpiDate} onChange={(e) => setCpiDate(e.target.value)} placeholder="Date paid" className="px-2 py-1 border rounded bg-white" />
                  <input type="number" step="0.01" required value={cpiAmt} onChange={(e) => setCpiAmt(e.target.value)} placeholder={cpiEntryType === 'Adjustment' ? 'Refund/Adj USD' : 'USD'} className="px-2 py-1 border rounded bg-white" />
                </div>
                <div className="flex justify-end gap-1.5">
                  <button type="button" onClick={() => setShowCpiForm(false)} className="px-2 py-1 border rounded text-[11px] cursor-pointer">Cancel</button>
                  <button type="submit" className="px-3 py-1 bg-navy-900 text-white rounded font-semibold text-[11px] cursor-pointer">Save Line</button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto border border-slate-100 rounded-xl">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-50 border-b text-slate-500 font-bold">
                    <th className="py-1.5 px-2">OR # and description</th>
                    <th className="py-1.5 px-2">OR #</th>
                    <th className="py-1.5 px-2">Date paid</th>
                    <th className="py-1.5 px-2 text-right">USD</th>
                    {canEdit && <th className="py-1.5 px-1"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {combinedCpiRows.length === 0 ? (
                    <tr><td colSpan="5" className="py-3 text-center text-slate-400">No CPI payment rows yet.</td></tr>
                  ) : (
                    combinedCpiRows.map((row) => (
                      <tr key={row.key}>
                        <td className="py-1.5 px-2 font-medium text-navy-900">{row.description}</td>
                        <td className="py-1.5 px-2 font-mono">{row.or_number}</td>
                        <td className="py-1.5 px-2 text-slate-500">{row.pay_date}</td>
                        <td className={`py-1.5 px-2 text-right font-semibold ${row.amount_usd < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                          {formatUsd(row.amount_usd)}
                        </td>
                        {canEdit && (
                          <td className="py-1.5 px-1 text-right">
                            {row.isManual && (
                              <button type="button" onClick={() => handleDeleteCpiPayment(row.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer" title="Delete row">✕</button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!isPassengerView && (
              <div className="bg-slate-50 rounded-xl p-2.5 space-y-1 text-[11px] border border-slate-200/80">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-600">TOTAL</span>
                  <strong>{formatUsd(cpiHistoryTotal)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Less: Remittances to PC-LAX</span>
                  <strong className="text-rose-700">({formatUsd(Math.abs(remitPcLax))})</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Less: Remittances to AOL</span>
                  <strong>{remitAol ? `(${formatUsd(Math.abs(remitAol))})` : '$0.00'}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Overpayment / Balance owed to CPI</span>
                  <strong>{formatUsd(balanceOwed)}</strong>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-200">
                  <span className="font-bold text-navy-900">GSA REVENUE (Reconciled): {formatUsd(reconciledGsa)}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${gsaReconciledOk ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {gsaReconciledOk ? 'GSA REVENUE OK - equals GSA REV total' : `Variance ${formatUsd(gsaVariance)}`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Payment to Princess */}
          {!isPassengerView && (
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold uppercase tracking-wider text-slate-500">
                  2. Payment to Princess
                </h3>
                {canEdit && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={handleCreatePrincessFromBookings}
                      className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-[11px] cursor-pointer"
                    >
                      Create rows from bookings
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPrincessForm(!showPrincessForm)}
                      className="px-2 py-1 rounded-lg bg-navy-900 text-white font-semibold text-[11px] cursor-pointer"
                    >
                      + Row
                    </button>
                  </div>
                )}
              </div>
              {showPrincessForm && (
                <form onSubmit={handleAddPrincessPayment} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    <input type="date" required value={ppDate} onChange={(e) => setPpDate(e.target.value)} className="px-2 py-1 border rounded bg-white" />
                    <input required value={ppCode} onChange={(e) => setPpCode(e.target.value)} placeholder="Bkg. no." className="px-2 py-1 border rounded bg-white" />
                    <input value={ppNotes} onChange={(e) => setPpNotes(e.target.value)} placeholder="Remark" className="px-2 py-1 border rounded bg-white" />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <input type="number" step="0.01" value={ppRmtnce} onChange={(e) => setPpRmtnce(e.target.value)} placeholder="RMTNCE" className="px-2 py-1 border rounded bg-white" />
                    <input type="number" step="0.01" value={ppCc} onChange={(e) => setPpCc(e.target.value)} placeholder="CC" className="px-2 py-1 border rounded bg-white" />
                    <input type="number" step="0.01" value={ppFloating} onChange={(e) => setPpFloating(e.target.value)} placeholder="FLOATING" className="px-2 py-1 border rounded bg-white" />
                    <input type="number" step="0.01" required value={ppAmount} onChange={(e) => setPpAmount(e.target.value)} placeholder="AMOUNT" className="px-2 py-1 border rounded bg-white" />
                  </div>
                  <button type="submit" className="w-full py-1 bg-navy-900 text-white rounded font-semibold cursor-pointer">Save Princess Row</button>
                </form>
              )}
              <div className="overflow-x-auto border border-slate-100 rounded-xl">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b text-slate-500 font-bold">
                      <th className="py-1.5 px-2">Date</th>
                      <th className="py-1.5 px-2">Bkg. no.</th>
                      <th className="py-1.5 px-2 text-right">RMTNCE</th>
                      <th className="py-1.5 px-2 text-right">CC</th>
                      <th className="py-1.5 px-2 text-right">FLOATING</th>
                      <th className="py-1.5 px-2 text-right">AMOUNT</th>
                      <th className="py-1.5 px-2">Remark</th>
                      {canEdit && <th className="py-1.5 px-1"></th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {princessPayments.length === 0 ? (
                      <tr><td colSpan="8" className="py-3 text-center text-slate-400">No Princess remittance rows yet.</td></tr>
                    ) : (
                      princessPayments.map((pp) => (
                        <tr key={pp.id}>
                          <td className="py-1.5 px-2">{pp.pay_date}</td>
                          <td className="py-1.5 px-2 font-bold text-navy-900">{pp.booking_code}</td>
                          <td className="py-1.5 px-2 text-right">{pp.rmtnce ? formatUsd(pp.rmtnce) : '—'}</td>
                          <td className="py-1.5 px-2 text-right">{pp.cc ? formatUsd(pp.cc) : '—'}</td>
                          <td className="py-1.5 px-2 text-right">{pp.floating ? formatUsd(pp.floating) : '—'}</td>
                          <td className="py-1.5 px-2 text-right font-bold">{formatUsd(pp.amount)}</td>
                          <td className="py-1.5 px-2 text-slate-500">{pp.notes}</td>
                          {canEdit && (
                            <td className="py-1.5 px-1 text-right">
                              <button type="button" onClick={() => handleDeletePrincessPayment(pp.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer">✕</button>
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

          {/* Card 3: Cancellation Schedule (This Sheet) */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold uppercase tracking-wider text-slate-500">
                3. Cancellation Schedule (This Sheet)
              </h3>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setCancRows([...cancRows, { days: '', fee: '' }])}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy-900 font-semibold text-[11px] cursor-pointer"
                >
                  + Tier
                </button>
              )}
            </div>
            <div className="space-y-1.5">
              {cancRows.length === 0 ? (
                <div className="text-slate-400">No cancellation tiers recorded.</div>
              ) : (
                cancRows.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      disabled={!canEdit}
                      value={c.days ?? c.date ?? ''}
                      onChange={(e) => {
                        const next = [...cancRows];
                        next[idx] = { ...c, days: e.target.value };
                        setCancRows(next);
                      }}
                      placeholder="Days prior to sailing date"
                      className="col-span-6 px-2 py-1 border border-slate-200 rounded-lg bg-slate-50"
                    />
                    <input
                      disabled={!canEdit}
                      value={c.fee || ''}
                      onChange={(e) => {
                        const next = [...cancRows];
                        next[idx] = { ...c, fee: e.target.value };
                        setCancRows(next);
                      }}
                      placeholder="Cancellation fee"
                      className="col-span-5 px-2 py-1 border border-slate-200 rounded-lg bg-slate-50"
                    />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setCancRows(cancRows.filter((_, i) => i !== idx))}
                        className="col-span-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Card 4: Bank Accounts (This Sheet) */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold uppercase tracking-wider text-slate-500">
                4. Bank Accounts (This Sheet)
              </h3>
              {canEdit && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBankRows([...bankRows, { bank: '', branch: '', account_name: 'CRUISE PROFESSIONALS, INC', account_number: '', currency: 'USD / PHP' }])}
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy-900 font-semibold text-[11px] cursor-pointer"
                  >
                    + Bank
                  </button>
                  <button
                    type="button"
                    disabled={savingPolicy}
                    onClick={handleSaveScheduleAndBanks}
                    className="px-3 py-1 rounded-lg bg-navy-900 text-white font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    {savingPolicy ? 'Saving...' : 'Save schedule & banks'}
                  </button>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              {bankRows.map((bk, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1 items-center">
                  <input disabled={!canEdit} value={bk.bank || ''} onChange={(e) => { const n = [...bankRows]; n[idx] = { ...bk, bank: e.target.value }; setBankRows(n); }} placeholder="Bank" className="col-span-2 px-1.5 py-1 border border-slate-200 rounded bg-slate-50 font-semibold" />
                  <input disabled={!canEdit} value={bk.branch || ''} onChange={(e) => { const n = [...bankRows]; n[idx] = { ...bk, branch: e.target.value }; setBankRows(n); }} placeholder="Branch" className="col-span-3 px-1.5 py-1 border border-slate-200 rounded bg-slate-50" />
                  <input disabled={!canEdit} value={bk.account_name || ''} onChange={(e) => { const n = [...bankRows]; n[idx] = { ...bk, account_name: e.target.value }; setBankRows(n); }} placeholder="Account Name" className="col-span-3 px-1.5 py-1 border border-slate-200 rounded bg-slate-50" />
                  <input disabled={!canEdit} value={bk.account_number || ''} onChange={(e) => { const n = [...bankRows]; n[idx] = { ...bk, account_number: e.target.value }; setBankRows(n); }} placeholder="Account #" className="col-span-3 px-1.5 py-1 border border-slate-200 rounded bg-slate-50 font-mono" />
                  {canEdit && (
                    <button type="button" onClick={() => setBankRows(bankRows.filter((_, i) => i !== idx))} className="col-span-1 text-rose-500 hover:text-rose-700 cursor-pointer">✕</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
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
