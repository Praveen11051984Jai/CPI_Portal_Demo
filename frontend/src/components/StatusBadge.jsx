export default function StatusBadge({ status }) {
  const s = (status || '').toLowerCase();
  if (
    s.includes('due soon') ||
    s.includes('overdue') ||
    s.includes('rejected') ||
    s.includes('revision') ||
    s.includes('cancelled') ||
    s.includes('lost') ||
    s.includes('hot')
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
        {status}
      </span>
    );
  }
  if (
    s.includes('pending') ||
    s.includes('warm') ||
    s.includes('on leave') ||
    s.includes('negotiating')
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
        {status}
      </span>
    );
  }
  if (
    s.includes('approved') ||
    s.includes('to post') ||
    s.includes('sent to finance') ||
    s.includes('deposited') ||
    s.includes('deposit paid') ||
    s.includes('quote') ||
    s.includes('remote') ||
    s.includes('contacted')
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
        {status}
      </span>
    );
  }
  if (
    s.includes('completed') ||
    s.includes('paid') ||
    s.includes('converted') ||
    s.includes('present') ||
    s.includes('active')
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
      {status}
    </span>
  );
}
