import { useEffect, useState } from 'react';
import api from '../api/client';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { openProtectedFile } from '../utils/files';
import { formatMoney, formatPhpRaw, formatUsd } from '../utils/format';

export default function PaymentsPage({
  mode, // 'requests' | 'approvals' | 'finance'
  requests,
  bookings = [],
  currencyMode,
  roe,
  userRole,
  userApprover,
  onOpenNewRequest,
  onOpenSheet,
  onOpenBooking,
  onRefresh,
  onShowToast,
}) {
  const [reqFilter, setReqFilter] = useState('Pending');
  const [financeTab, setFinanceTab] = useState('To Post');
  const [rejectId, setRejectId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [financeOverview, setFinanceOverview] = useState(null);

  // Post payment modal (records OR # and Payment Date per Concept Doc Sec 7)
  const [postReq, setPostReq] = useState(null);
  const [orNumber, setOrNumber] = useState('');
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

  const canSeeFinanceOverview =
    userRole === 'Finance' || userRole === 'Approver' || userRole === 'Super User / Admin';

  useEffect(() => {
    if (mode !== 'finance' || !canSeeFinanceOverview) {
      setFinanceOverview(null);
      return;
    }
    api
      .get('/api/payments/finance-overview')
      .then((res) => setFinanceOverview(res.data))
      .catch(() => setFinanceOverview(null));
  }, [mode, requests, canSeeFinanceOverview]);

  const handleApprove = async (id) => {
    try {
      await api.post(`/api/payments/requests/${id}/approve`);
      onShowToast(`${id} approved and sent to Finance!`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Approval failed', 'error');
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectId) return;
    try {
      await api.post(`/api/payments/requests/${rejectId}/reject`, {
        reason: rejectReason,
      });
      onShowToast(`${rejectId} rejected`, 'info');
      setRejectId(null);
      setRejectReason('');
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Rejection failed', 'error');
    }
  };

  const handleConfirmPost = async (e) => {
    e.preventDefault();
    if (!postReq) return;
    try {
      const { data } = await api.post(`/api/payments/requests/${postReq.id}/post`, {
        or_number: orNumber,
        payment_date: paymentDate,
      });
      onShowToast(
        `Posted ${data.is_refund ? '-' : ''}$${data.amount_usd.toFixed(2)} (OR# ${data.or_number}) to ${data.sheet_name}!`
      );
      setPostReq(null);
      setOrNumber('');
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Posting failed', 'error');
    }
  };

  if (mode === 'requests') {
    const statuses = ['Pending', 'Approved · To Post', 'Completed', 'Rejected'];
    const filtered = requests.filter((r) => r.status === reqFilter);
    return (
      <div className="animate-fade-in space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold text-navy-900">
              Payment Requests
            </h1>
            <p className="text-sm text-slate-500">
              Submit FCC, FCD, Cash, Credit Card payments &amp; refunds through Nancy/KZT Approval and Finance
            </p>
          </div>
          <button
            onClick={() => onOpenNewRequest('')}
            className="px-4 py-2.5 bg-navy-900 text-white rounded-xl text-xs font-semibold cursor-pointer"
          >
            + New Request
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {statuses.map((st) => {
            const cnt = requests.filter((r) => r.status === st).length;
            return (
              <button
                key={st}
                onClick={() => setReqFilter(st)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  reqFilter === st
                    ? 'bg-navy-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {st} ({cnt})
              </button>
            );
          })}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">Booking / Sheet</th>
                <th className="py-3 px-4">Type · Mode · Scope</th>
                <th className="py-3 px-4">Column</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Submitted By</th>
                <th className="py-3 px-4">Status / OR#</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-10 text-center text-slate-400">
                    Nothing here under "{reqFilter}".
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4 font-mono font-bold text-navy-900">
                      {r.id}
                      {r.proof_url && (
                        <button
                          type="button"
                          onClick={() => openProtectedFile(r.proof_url, (msg) => onShowToast(msg, 'error'))}
                          className="block text-[10px] font-sans font-medium text-sky-600 hover:underline cursor-pointer"
                        >
                          Proof ↗
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-sky-700">{r.booking_code}</div>
                      <div className="text-[11px] text-slate-500">{r.sheet_name}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      {r.type} · {r.mode}
                      <span className="block text-[10px] text-slate-400">{r.amount_scope}</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs">{r.column}</td>
                    <td className={`py-3.5 px-4 text-right font-bold ${r.is_refund ? 'text-rose-600' : ''}`}>
                      {r.is_refund ? '-' : ''}
                      {formatMoney(r.amount_usd, currencyMode, roe)}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{r.submitted_by}</td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={r.status} />
                      {r.or_number && (
                        <div className="text-[11px] font-mono text-emerald-700 mt-1">
                          {r.or_number} · {r.payment_date}
                        </div>
                      )}
                      {r.reject_reason && (
                        <div className="text-[11px] text-rose-600 mt-1">{r.reject_reason}</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const handleApproveBooking = async (code) => {
    try {
      await api.post(`/api/bookings/${code}/approve`);
      onShowToast(`Booking ${code} Approved!`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Booking approval failed', 'error');
    }
  };

  if (mode === 'approvals') {
    const pending = requests.filter((r) => r.status === 'Pending');
    const reapprovalBookings = bookings.filter((b) => b.status === 'Pending Re-Approval' || b.status === 'Open');
    const canApprove = Boolean(userApprover || userRole === 'Approver' || userRole === 'Super User / Admin');
    return (
      <div className="animate-fade-in space-y-5">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">
            Approvals (Nancy VP / KZT)
          </h1>
          <p className="text-sm text-slate-500">
            {pending.length} pending request(s) awaiting independent approval
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">Booking / Sheet</th>
                <th className="py-3 px-4">Type · Mode</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pending.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-12 text-center text-slate-400">
                    All caught up! No pending approvals.
                  </td>
                </tr>
              ) : (
                pending.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4 font-mono font-bold">
                      {r.id}
                      {r.proof_url && (
                        <button
                          type="button"
                          onClick={() => openProtectedFile(r.proof_url, (msg) => onShowToast(msg, 'error'))}
                          className="block text-[10px] font-sans font-medium text-sky-600 hover:underline cursor-pointer"
                        >
                          View Proof ↗
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-sky-700">{r.booking_code}</div>
                      <div className="text-[11px] text-slate-500">{r.sheet_name}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      {r.type} · {r.mode} ({r.amount_scope})
                    </td>
                    <td className={`py-3.5 px-4 text-right font-bold ${r.is_refund ? 'text-rose-600' : ''}`}>
                      {r.is_refund ? '-' : ''}
                      {formatMoney(r.amount_usd, currencyMode, roe)}
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => handleApprove(r.id)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => setRejectId(r.id)}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-semibold cursor-pointer"
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Modal open={Boolean(rejectId)} onClose={() => setRejectId(null)}>
          <div className="p-5 border-b border-slate-100 flex justify-between">
            <h3 className="font-display font-bold text-base">Reject {rejectId}</h3>
            <button onClick={() => setRejectId(null)} className="cursor-pointer">✕</button>
          </div>
          <form onSubmit={handleConfirmReject} className="p-5 space-y-3 text-xs">
            <textarea
              required
              rows="3"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter rejection reason..."
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectId(null)} className="px-4 py-2 border rounded-xl cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-rose-600 text-white rounded-xl font-semibold cursor-pointer">Reject</button>
            </div>
          </form>
        </Modal>

        {/* Bookings Awaiting Approval / Re-Approval */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-x-auto">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-display font-bold text-navy-900">
                Bookings Approval &amp; Re-Approval Queue ({reapprovalBookings.length})
              </h2>
              <p className="text-xs text-slate-500">
                Any financial edit (H:S, K6, promo, remittance) on an Approved booking automatically returns here as Pending Re-Approval.
              </p>
            </div>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-4">Booking</th>
                <th className="py-3 px-4">Sheet</th>
                <th className="py-3 px-3">Comm %</th>
                <th className="py-3 px-3 text-right">Total Due</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reapprovalBookings.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-slate-400">
                    No bookings pending approval or re-approval.
                  </td>
                </tr>
              ) : (
                reapprovalBookings.map((b) => (
                  <tr key={b.code} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenBooking?.(b.code)}
                        className="font-bold text-sky-700 hover:underline cursor-pointer"
                      >
                        {b.code}
                      </button>
                    </td>
                    <td className="py-3 px-4">{b.sheet_name}</td>
                    <td className="py-3 px-3 font-semibold">{b.agent_comm_pct}%</td>
                    <td className="py-3 px-3 text-right font-bold">{formatMoney(b.total_due, currencyMode, roe)}</td>
                    <td className="py-3 px-3"><StatusBadge status={b.status} /></td>
                    <td className="py-3 px-4 text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenBooking?.(b.code)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer"
                      >
                        Inspect / Edit K6
                      </button>
                      {canApprove && (
                        <button
                          type="button"
                          onClick={() => handleApproveBooking(b.code)}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Approve Booking
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Finance mode
  const toPost = requests.filter((r) => r.status === 'Approved · To Post');
  const completed = requests.filter((r) => r.status === 'Completed');
  const list = financeTab === 'To Post' ? toPost : completed;
  const canPost = userRole === 'Finance' || userRole === 'Super User / Admin';

  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">Finance</h1>
          <p className="text-sm text-slate-500">
            Verify evidence, record OR # &amp; date, and post exact approved amounts to Payment Sheets
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setFinanceTab('To Post')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              financeTab === 'To Post'
                ? 'bg-navy-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            To Post ({toPost.length})
          </button>
          <button
            onClick={() => setFinanceTab('Completed')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              financeTab === 'Completed'
                ? 'bg-navy-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            Completed ({completed.length})
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
              <th className="py-3 px-4">#</th>
              <th className="py-3 px-4">Booking / Sheet</th>
              <th className="py-3 px-4">Type · Mode</th>
              <th className="py-3 px-4 text-right">Amount</th>
              <th className="py-3 px-4 text-right">Action / OR #</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.length === 0 ? (
              <tr>
                <td colSpan="5" className="py-12 text-center text-slate-400">
                  Nothing here under "{financeTab}".
                </td>
              </tr>
            ) : (
              list.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-3.5 px-4 font-mono font-bold">
                    {r.id}
                    {r.proof_url && (
                      <button
                        type="button"
                        onClick={() => openProtectedFile(r.proof_url, (msg) => onShowToast(msg, 'error'))}
                        className="block text-[10px] font-sans font-medium text-sky-600 hover:underline cursor-pointer"
                      >
                        Proof ↗
                      </button>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-sky-700">{r.booking_code}</div>
                    <div className="text-[11px] text-slate-500">{r.sheet_name}</div>
                  </td>
                  <td className="py-3.5 px-4">{r.type} · {r.mode}</td>
                  <td className={`py-3.5 px-4 text-right font-bold ${r.is_refund ? 'text-rose-600' : ''}`}>
                    {r.is_refund ? '-' : ''}
                    {formatMoney(r.amount_usd, currencyMode, roe)}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    {financeTab === 'To Post' ? (
                      canPost ? (
                        <button
                          onClick={() => {
                            setPostReq(r);
                            setOrNumber(`OR-2026-${Math.floor(100 + Math.random() * 900)}`);
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Post Payment
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Finance only</span>
                      )
                    ) : (
                      <div className="inline-flex flex-col items-end">
                        <StatusBadge status="Completed" />
                        {r.or_number && (
                          <span className="text-[11px] font-mono text-slate-500 mt-1">
                            {r.or_number} · {r.payment_date}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Approved Bookings & Payment Sheets — Tax & Princess Remittance Breakdown */}
      {canSeeFinanceOverview && financeOverview && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-navy-900">
                Approved Bookings &amp; Payment Sheets — Tax &amp; Princess Remittance Queue
              </h2>
              <p className="text-xs text-slate-500">
                All approved requests automatically flow here with Govt Taxes, NCF, TTL RMT TO PC-LA &amp; Sheet ROE totals for Finance (Teesh).
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70">
                <span className="text-[10px] text-slate-500 block">GOVT TAXES</span>
                <strong className="text-navy-900">{formatUsd(financeOverview.totals?.govt_taxes)}</strong>
              </div>
              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70">
                <span className="text-[10px] text-slate-500 block">PORT / NCF</span>
                <strong className="text-navy-900">{formatUsd(financeOverview.totals?.port_expenses)}</strong>
              </div>
              <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200/70">
                <span className="text-[10px] text-rose-700 block">TTL RMT TO PC-LA</span>
                <strong className="text-rose-800">{formatUsd(financeOverview.totals?.ttl_rmt_to_pcla)}</strong>
              </div>
              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200/70">
                <span className="text-[10px] text-emerald-700 block">GSA REV (USD)</span>
                <strong className="text-emerald-800">{formatUsd(financeOverview.totals?.gsa_rev_usd)}</strong>
              </div>
              <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200/70">
                <span className="text-[10px] text-amber-800 block">GSA REV (PHP)</span>
                <strong className="text-amber-900">{formatPhpRaw(financeOverview.totals?.gsa_rev_php)}</strong>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Sheet · Bookings</th>
                  <th className="py-3 px-3">Agent</th>
                  <th className="py-3 px-3 text-right">Govt Taxes</th>
                  <th className="py-3 px-3 text-right">Port / NCF</th>
                  <th className="py-3 px-3 text-right">TTL RMT PC-LA</th>
                  <th className="py-3 px-3 text-right">GSA REV</th>
                  <th className="py-3 px-3 text-right">ROE / PHP</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {financeOverview.sheets.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="py-8 text-center text-slate-400">
                      No approved sheets awaiting Finance yet.
                    </td>
                  </tr>
                ) : (
                  financeOverview.sheets.map((s) => (
                    <tr key={s.sheet_id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-navy-900">{s.sheet_name}</div>
                        <div className="text-[11px] text-sky-700 font-semibold">
                          {s.voyage} · Approved Bookings: {s.booking_codes.join(', ')}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-600">{s.owner_agent}</td>
                      <td className="py-3 px-3 text-right font-semibold">{formatUsd(s.govt_taxes)}</td>
                      <td className="py-3 px-3 text-right">{formatUsd(s.port_expenses)}</td>
                      <td className="py-3 px-3 text-right font-semibold text-rose-700">{formatUsd(s.ttl_rmt_to_pcla)}</td>
                      <td className="py-3 px-3 text-right font-bold text-emerald-700">{formatUsd(s.gsa_rev_usd)}</td>
                      <td className="py-3 px-3 text-right">
                        <div className="font-bold text-amber-800">{formatPhpRaw(s.gsa_rev_php)}</div>
                        <div className="text-[10px] text-slate-400">ROE ₱{s.roe}</div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenSheet?.(s.sheet_id)}
                          className="px-2.5 py-1 rounded-lg bg-navy-900 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Sheet
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record OR # & Payment Date Modal */}
      <Modal open={Boolean(postReq)} onClose={() => setPostReq(null)}>
        {postReq && (
          <>
            <div className="p-5 border-b border-slate-100 flex justify-between">
              <h3 className="font-display font-bold text-base text-navy-900">
                Post {postReq.is_refund ? 'Refund' : 'Payment'} · {postReq.id}
              </h3>
              <button onClick={() => setPostReq(null)} className="cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleConfirmPost} className="p-5 space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between">
                <span>Approved Amount ({postReq.booking_code})</span>
                <strong className="text-navy-900">
                  {postReq.is_refund ? '-' : ''}${postReq.amount_usd.toFixed(2)} USD
                </strong>
              </div>
              <div>
                <label className="block font-semibold mb-1">Official Receipt (OR #)</label>
                <input
                  required
                  value={orNumber}
                  onChange={(e) => setOrNumber(e.target.value)}
                  placeholder="e.g. OR-2026-105"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Date</label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPostReq(null)} className="px-4 py-2 border rounded-xl cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-sky-600 text-white rounded-xl font-semibold cursor-pointer">Confirm &amp; Post</button>
              </div>
            </form>
          </>
        )}
      </Modal>
    </div>
  );
}
