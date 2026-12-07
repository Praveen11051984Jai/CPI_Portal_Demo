import { useState } from 'react';
import api from '../api/client';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { openProtectedFile } from '../utils/files';
import { formatMoney } from '../utils/format';

export default function PaymentsPage({
  mode, // 'requests' | 'approvals' | 'finance'
  requests,
  currencyMode,
  roe,
  userRole,
  onOpenNewRequest,
  onRefresh,
  onShowToast,
}) {
  const [reqFilter, setReqFilter] = useState('Pending');
  const [financeTab, setFinanceTab] = useState('To Post');
  const [rejectId, setRejectId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // Post payment modal (records OR # and Payment Date per Concept Doc Sec 7)
  const [postReq, setPostReq] = useState(null);
  const [orNumber, setOrNumber] = useState('');
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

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

  if (mode === 'approvals') {
    const pending = requests.filter((r) => r.status === 'Pending');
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
                      <a
                        href={`${API_BASE_URL}${r.proof_url}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block text-[10px] font-sans font-medium text-sky-600 hover:underline"
                      >
                        Proof ↗
                      </a>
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
