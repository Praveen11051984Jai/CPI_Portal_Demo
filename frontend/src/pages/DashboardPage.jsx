import StatusBadge from '../components/StatusBadge';
import { formatMoney } from '../utils/format';

export default function DashboardPage({
  overview,
  currencyMode,
  filterOverdue,
  setFilterOverdue,
  search,
  setSearch,
  onSwitchTab,
  onOpenSheet,
  onOpenBooking,
  onOpenNewRequest,
  onExportCsv,
}) {
  const kpis = overview?.kpis || {};
  const sheets = overview?.sheets || [];
  const recentBookings = overview?.recent_bookings || [];
  const roe = overview?.settings?.roe || 55;
  const highlightDays = kpis.highlight_days ?? 15;
  const firstOverdue = sheets.find((s) => s.is_overdue);

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">
            Executive Dashboard
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Princess Cruises PH · Payment Sheets, CRM Pipeline &amp; Workforce Pulse
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
          >
            Export CSV
          </button>
          <button
            onClick={() => onOpenNewRequest('')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-navy-900 hover:bg-navy-800 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
          >
            + New Request
          </button>
        </div>
      </div>

      {/* 4 Interactive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          onClick={() => onSwitchTab('approvals')}
          className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card hover:shadow-card-hover hover:border-amber-300 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pending Approvals
            </span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-sm">
              !
            </span>
          </div>
          <div className="text-3xl font-display font-extrabold text-navy-900 mt-3">
            {kpis.pending_approvals ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Payment requests awaiting sign-off →
          </div>
        </div>

        <div
          onClick={() => setFilterOverdue(!filterOverdue)}
          className={`bg-white rounded-2xl p-5 border ${
            filterOverdue
              ? 'border-rose-400 ring-2 ring-rose-100'
              : 'border-slate-200/80'
          } shadow-card hover:shadow-card-hover hover:border-rose-300 transition cursor-pointer`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Full Payment Due ≤ {highlightDays}d
            </span>
            <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold text-sm">
              ⚠
            </span>
          </div>
          <div className="text-3xl font-display font-extrabold text-rose-600 mt-3">
            {kpis.due_soon_count ?? 0}
          </div>
          <div className="text-xs text-rose-600/80 font-medium mt-1">
            {filterOverdue
              ? 'Overdue filter active (click to reset)'
              : firstOverdue
              ? `${firstOverdue.id} · ${firstOverdue.due_note}`
              : 'Click to filter due sheets'}
          </div>
        </div>

        <div
          onClick={() => onSwitchTab('leads')}
          className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card hover:shadow-card-hover hover:border-sky-300 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active CRM Leads
            </span>
            <span className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center font-bold text-sm">
              ↗
            </span>
          </div>
          <div className="text-3xl font-display font-extrabold text-navy-900 mt-3">
            {kpis.active_leads_count ?? 0}
          </div>
          <div className="text-xs text-sky-700 font-semibold mt-1">
            Pipeline: {formatMoney(kpis.pipeline_usd ?? 0, currencyMode, roe)}
          </div>
        </div>

        <div
          onClick={() => onSwitchTab('hr', 'attendance')}
          className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card hover:shadow-card-hover hover:border-emerald-300 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Staff On Duty
            </span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-sm">
              ✓
            </span>
          </div>
          <div className="text-3xl font-display font-extrabold text-navy-900 mt-3">
            {kpis.on_duty_count ?? 0}{' '}
            <span className="text-base font-medium text-slate-400">
              / {kpis.total_employees ?? 0}
            </span>
          </div>
          <div className="text-xs text-amber-600 font-medium mt-1">
            {kpis.pending_leaves ?? 0} pending leave request(s) →
          </div>
        </div>
      </div>

      {/* Payment Sheets Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-navy-900">
              Payment Sheets
            </h2>
            <p className="text-xs text-slate-500">
              Click any sheet to inspect commission breakdown, progress bar, and linked bookings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter sheets..."
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-sky-500"
            />
            <label
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer select-none ${
                filterOverdue
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              <input
                type="checkbox"
                checked={filterOverdue}
                onChange={(e) => setFilterOverdue(e.target.checked)}
                className="rounded text-rose-600"
              />
              Only full payment due ≤ {highlightDays} days
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Sheet (Handling Agent · Voyage)</th>
                <th className="py-3 px-4">Sailing</th>
                <th className="py-3 px-3 text-center">Bookings</th>
                <th className="py-3 px-3 text-center">Pax</th>
                <th className="py-3 px-4 text-right">Total Due</th>
                <th className="py-3 px-4 text-right">Paid</th>
                <th className="py-3 px-4 text-right">Balance Due</th>
                <th className="py-3 px-4">Full Payment Due</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sheets.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => onOpenSheet(s.id)}
                  className={`cursor-pointer transition ${
                    s.is_overdue
                      ? 'bg-rose-50/50 hover:bg-rose-50'
                      : 'hover:bg-slate-50/90'
                  }`}
                >
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-navy-900">{s.name}</div>
                    <div className="text-xs text-slate-500">{s.subtitle}</div>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="font-medium text-slate-800">
                      {s.sailing_date}
                    </div>
                    <div className="text-xs text-slate-500">{s.ship}</div>
                  </td>
                  <td className="py-3.5 px-3 text-center">{s.bookings_count}</td>
                  <td className="py-3.5 px-3 text-center">{s.pax}</td>
                  <td className="py-3.5 px-4 text-right font-medium">
                    {formatMoney(s.total_due, currencyMode, roe)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-emerald-700 font-medium">
                    {s.paid > 0
                      ? `(${formatMoney(s.paid, currencyMode, roe)})`
                      : '—'}
                  </td>
                  <td className="py-3.5 px-4 text-right font-bold text-navy-900">
                    {formatMoney(s.balance, currencyMode, roe)}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="font-medium text-slate-800">
                      {s.full_payment_due}
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        s.is_overdue ? 'text-rose-600' : 'text-slate-500'
                      }`}
                    >
                      {s.due_note}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <StatusBadge status={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Bookings Summary */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-display font-bold text-navy-900">
            Recent Bookings
          </h2>
          <button
            onClick={() => onSwitchTab('bookings')}
            className="text-xs font-semibold text-sky-700 hover:text-sky-800 cursor-pointer"
          >
            View all {kpis.total_bookings ?? recentBookings.length} bookings →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Booking</th>
                <th className="py-3 px-4">Sheet</th>
                <th className="py-3 px-4">Passengers</th>
                <th className="py-3 px-4 text-right">Balance Due</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentBookings.map((b) => (
                <tr
                  key={b.code}
                  className={
                    b.is_overdue ? 'bg-rose-50/40' : 'hover:bg-slate-50/80'
                  }
                >
                  <td className="py-3 px-4 font-bold text-sky-700">
                    <button
                      type="button"
                      onClick={() => onOpenBooking?.(b.code)}
                      className="hover:underline cursor-pointer"
                    >
                      {b.code}
                    </button>
                  </td>
                  <td className="py-3 px-4 font-medium text-navy-900">
                    {b.sheet_name}
                  </td>
                  <td className="py-3 px-4 max-w-xs truncate text-slate-600">
                    {b.passengers}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-navy-900">
                    {formatMoney(b.balance, currencyMode, roe)}
                  </td>
                  <td className="py-3 px-4">
                    <StatusBadge status={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
