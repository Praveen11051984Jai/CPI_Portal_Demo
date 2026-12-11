import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { openProtectedFile } from '../utils/files';
import { formatPhpRaw } from '../utils/format';

const ALL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function calcInclusiveDays(startStr, endStr) {
  if (!startStr || !endStr) return 1;
  const s = new Date(`${startStr}T00:00:00`);
  const e = new Date(`${endStr}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 1;
  return Math.round((e - s) / 86400000) + 1;
}

export default function EmployeeHubPage({ user, onRefreshPortal, onShowToast }) {
  const [hubTab, setHubTab] = useState('attendance');
  const [year, setYear] = useState(2026);
  const [hub, setHub] = useState(null);
  const [loading, setLoading] = useState(true);

  // Attendance tracker state
  const [attNotes, setAttNotes] = useState('Makati Office');
  const [attSaving, setAttSaving] = useState(false);

  // Leave request form state
  const todayIso = new Date().toISOString().slice(0, 10);
  const [lvType, setLvType] = useState('Vacation');
  const [lvStart, setLvStart] = useState(todayIso);
  const [lvEnd, setLvEnd] = useState(todayIso);
  const [lvDays, setLvDays] = useState(1);
  const [lvReason, setLvReason] = useState('');
  const [lvSubmitting, setLvSubmitting] = useState(false);

  // Payslip modal state
  const [viewPayslip, setViewPayslip] = useState(null);

  // Policies / Memos state
  const [polSearch, setPolSearch] = useState('');
  const [polCat, setPolCat] = useState('All');
  const [viewPolicy, setViewPolicy] = useState(null);
  const [newPolOpen, setNewPolOpen] = useState(false);
  const [npTitle, setNpTitle] = useState('');
  const [npCategory, setNpCategory] = useState('Company Policy');
  const [npSummary, setNpSummary] = useState('');
  const [npContent, setNpContent] = useState('');
  const [npFile, setNpFile] = useState(null);
  const [npSaving, setNpSaving] = useState(false);

  // HR Payroll generator state
  const [genMonth, setGenMonth] = useState(5);
  const [genCutoff, setGenCutoff] = useState(1);
  const [generatingPay, setGeneratingPay] = useState(false);

  const loadHub = useCallback(async () => {
    try {
      const { data } = await api.get('/api/employee-hub/overview', {
        params: { year },
      });
      setHub(data);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to load Employee Hub', 'error');
    } finally {
      setLoading(false);
    }
  }, [year, onShowToast]);

  useEffect(() => {
    loadHub();
  }, [loadHub, user?.username]);

  const handleTimeAction = async (action) => {
    setAttSaving(true);
    try {
      await api.post(`/api/employee-hub/attendance/${action}`, { notes: attNotes });
      onShowToast(action === 'time-in' ? 'Time In recorded!' : 'Time Out recorded!');
      await loadHub();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Attendance update failed', 'error');
    } finally {
      setAttSaving(false);
    }
  };

  const handleStartOrEndChange = (nextStart, nextEnd, currentType = lvType) => {
    setLvStart(nextStart);
    setLvEnd(nextEnd);
    if (currentType === 'Undertime') {
      setLvDays(0.5);
    } else {
      setLvDays(calcInclusiveDays(nextStart, nextEnd));
    }
  };

  const handleSubmitLeave = async (e) => {
    e.preventDefault();
    const avail = hub?.leave_summary?.available_balance ?? 0;
    const reqDays = Number(lvDays);
    if (!Number.isFinite(reqDays) || reqDays <= 0) {
      onShowToast('Please enter a valid number of days (e.g. 1 or 0.5)', 'error');
      return;
    }
    if (reqDays > avail + 1e-6) {
      onShowToast(`Requested ${reqDays} day(s) exceeds Available Leave Balance (${avail} days).`, 'error');
      return;
    }
    setLvSubmitting(true);
    try {
      await api.post('/api/employee-hub/leaves', {
        leave_type: lvType,
        start_date: lvStart,
        end_date: lvEnd,
        days_requested: reqDays,
        reason: lvReason,
      });
      onShowToast(`Leave request submitted (${lvType} · ${reqDays} day(s), Status: Pending)`);
      setLvReason('');
      await Promise.all([loadHub(), onRefreshPortal?.()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Leave request failed', 'error');
    } finally {
      setLvSubmitting(false);
    }
  };

  const handleDecideLeave = async (leaveId, decision) => {
    try {
      await api.post(`/api/employee-hub/leaves/${leaveId}/decide`, { decision });
      onShowToast(`Leave ${leaveId} ${decision.toLowerCase()} — leave balance recalculated!`);
      await Promise.all([loadHub(), onRefreshPortal?.()]);
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Decision failed', 'error');
    }
  };

  const handleDownloadPayslipPdf = async (ps) => {
    try {
      const res = await api.get(`/api/employee-hub/payslips/${ps.id}/pdf`, {
        responseType: 'blob',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(res.data);
      a.download = `CPI_Payslip_${ps.id}.pdf`;
      a.click();
      onShowToast(`Downloaded ${ps.month_name} Cutoff #${ps.cutoff_number} PDF payslip`);
    } catch {
      onShowToast('Failed to download payslip PDF', 'error');
    }
  };

  const handleGeneratePayslips = async (e) => {
    e.preventDefault();
    setGeneratingPay(true);
    try {
      const { data } = await api.post('/api/employee-hub/hr/payslips/generate', {
        year,
        month_num: Number(genMonth),
        cutoff_number: Number(genCutoff),
      });
      onShowToast(
        `Generated ${data.created_count} payslip(s) for ${data.month_name} ${year} Cutoff #${data.cutoff_number}`
      );
      await loadHub();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Payroll generation failed', 'error');
    } finally {
      setGeneratingPay(false);
    }
  };

  const handlePublishPolicy = async (e) => {
    e.preventDefault();
    setNpSaving(true);
    try {
      const fd = new FormData();
      fd.append('title', npTitle);
      fd.append('category', npCategory);
      fd.append('summary', npSummary);
      fd.append('content', npContent);
      if (npFile) fd.append('attachment', npFile);
      await api.post('/api/employee-hub/policies', fd);
      onShowToast(`Published ${npCategory}: ${npTitle}`);
      setNewPolOpen(false);
      setNpTitle('');
      setNpSummary('');
      setNpContent('');
      setNpFile(null);
      await loadHub();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Publish failed', 'error');
    } finally {
      setNpSaving(false);
    }
  };

  if (loading || !hub) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center text-sm text-slate-500">
        Loading Employee Hub...
      </div>
    );
  }

  const emp = hub.employee || {};
  const ls = hub.leave_summary || { total_credits: 10, used_days: 0, available_balance: 10, summary_text: '10 days total | 0 days used | 10 days remaining' };
  const todayAtt = hub.today_attendance;
  const attLogs = hub.attendance_logs || [];
  const myLeaves = hub.leave_requests || [];
  const payslips = hub.payslips || [];
  const policies = hub.policies || [];
  const isHrAdmin = Boolean(hub.is_hr_admin);
  const hrMgmt = hub.hr_management;
  const pendingHrCount = hrMgmt?.pending_leaves?.length || 0;

  const filteredPolicies = policies.filter((p) => {
    if (polCat !== 'All' && p.category !== polCat) return false;
    if (polSearch.trim()) {
      const q = polSearch.trim().toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const tabs = [
    { id: 'attendance', label: 'Attendance & Leave' },
    { id: 'leaves', label: 'Leave Request & History' },
    { id: 'payslips', label: 'Payslip' },
    { id: 'policies', label: 'Company Policies & Memos' },
    ...(isHrAdmin
      ? [{ id: 'hr-admin', label: 'HR Management', badge: pendingHrCount }]
      : []),
  ];

  return (
    <div className="animate-fade-in space-y-5">
      {/* Header */}
      <div className="bg-navy-900 text-white rounded-2xl p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-sky-300 font-bold">
            CPI Makati City, Philippines · Personal HR Self-Service
          </div>
          <h1 className="text-2xl font-display font-bold mt-0.5">
            Employee Hub — {emp.name}
          </h1>
          <p className="text-xs text-slate-300 mt-0.5">
            {emp.role} · {emp.dept} · Employee ID: <strong className="font-mono">{emp.id}</strong> · Semi-Monthly Payroll (15-Day Cutoffs)
          </p>
        </div>
        <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-xs">
          <div className="text-sky-300 font-semibold uppercase text-[10px]">Personal Leave Balance</div>
          <div className="font-bold text-white mt-0.5">{ls.summary_text}</div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setHubTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer inline-flex items-center gap-2 transition ${
              hubTab === t.id
                ? 'bg-navy-900 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span>{t.label}</span>
            {t.badge > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ==================== TAB 1: ATTENDANCE & LEAVE ==================== */}
      {hubTab === 'attendance' && (
        <div className="space-y-5">
          {/* Leave Balance Summary Banner + Cards */}
          <div className="bg-gradient-to-r from-sky-50 to-emerald-50 border border-sky-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-800">
                Leave Balance Summary
              </div>
              <div className="text-base sm:text-lg font-display font-extrabold text-navy-900 mt-0.5">
                {ls.summary_text}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setHubTab('leaves')}
              className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
            >
              + File Leave Request →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
              <div className="text-xs font-bold uppercase text-slate-500">Total Leave Credits</div>
              <div className="text-3xl font-display font-extrabold text-navy-900 mt-1.5">
                {ls.total_credits} <span className="text-sm font-medium text-slate-400">days</span>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-amber-200 shadow-card">
              <div className="text-xs font-bold uppercase text-amber-700">Used Leave</div>
              <div className="text-3xl font-display font-extrabold text-amber-700 mt-1.5">
                {ls.used_days} <span className="text-sm font-medium text-amber-500">days</span>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-emerald-200 shadow-card">
              <div className="text-xs font-bold uppercase text-emerald-700">Available Leave Balance</div>
              <div className="text-3xl font-display font-extrabold text-emerald-700 mt-1.5">
                {ls.available_balance} <span className="text-sm font-medium text-emerald-500">days</span>
              </div>
            </div>
          </div>

          {/* Daily Time In / Time Out Tracker */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-bold text-navy-900">
                  Daily Attendance Tracker ({todayIso})
                </h2>
                <p className="text-xs text-slate-500">
                  Today: Time In <strong>{todayAtt?.time_in || 'Not yet logged'}</strong> · Time Out <strong>{todayAtt?.time_out || '—'}</strong>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={attNotes}
                  onChange={(e) => setAttNotes(e.target.value)}
                  placeholder="Shift note (e.g. Makati Office / WFH)"
                  className="px-3 py-2 border border-slate-200 rounded-xl text-xs w-48"
                />
                <button
                  type="button"
                  disabled={attSaving || Boolean(todayAtt?.time_in)}
                  onClick={() => handleTimeAction('time-in')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {todayAtt?.time_in ? `✓ In (${todayAtt.time_in})` : 'Time In'}
                </button>
                <button
                  type="button"
                  disabled={attSaving}
                  onClick={() => handleTimeAction('time-out')}
                  className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {todayAtt?.time_out ? `✓ Out (${todayAtt.time_out})` : 'Time Out'}
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Time In</th>
                    <th className="py-2.5 px-4">Time Out</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attLogs.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-semibold">{a.work_date}</td>
                      <td className="py-2.5 px-4 text-emerald-700 font-semibold">{a.time_in || '—'}</td>
                      <td className="py-2.5 px-4 text-navy-900 font-semibold">{a.time_out || '—'}</td>
                      <td className="py-2.5 px-4"><StatusBadge status={a.status} /></td>
                      <td className="py-2.5 px-4 text-slate-500">{a.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: LEAVE REQUEST & HISTORY ==================== */}
      {hubTab === 'leaves' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-display font-bold text-navy-900">File Leave Request</h2>
                <p className="text-xs text-slate-500">
                  Available Leave Balance: <strong className="text-emerald-700">{ls.available_balance} days</strong> ({ls.summary_text})
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitLeave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-navy-900 mb-1">Leave Type</label>
                  <select
                    value={lvType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      setLvType(nextType);
                      if (nextType === 'Undertime') {
                        setLvDays(0.5);
                      } else {
                        setLvDays(calcInclusiveDays(lvStart, lvEnd));
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                  >
                    <option value="Vacation">Vacation</option>
                    <option value="Sick">Sick</option>
                    <option value="Emergency">Emergency</option>
                    <option value="Undertime">Undertime</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-navy-900 mb-1">Leave Start Date</label>
                  <input
                    type="date"
                    required
                    value={lvStart}
                    onChange={(e) => {
                      const ns = e.target.value;
                      const ne = lvEnd < ns ? ns : lvEnd;
                      handleStartOrEndChange(ns, ne);
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-navy-900 mb-1">Leave End Date</label>
                  <input
                    type="date"
                    required
                    min={lvStart}
                    value={lvEnd}
                    onChange={(e) => handleStartOrEndChange(lvStart, e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-navy-900 mb-1">
                    Number of Days Requested
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    value={lvDays}
                    onChange={(e) => setLvDays(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-navy-900"
                  />
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Supports decimals (e.g. 0.5 for Undertime / half-day)
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-navy-900 mb-1">Reason / Remarks (Optional)</label>
                <input
                  value={lvReason}
                  onChange={(e) => setLvReason(e.target.value)}
                  placeholder="Optional details for HR / Team Lead..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={lvSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-sky-700 text-white font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {lvSubmitting ? 'Submitting...' : 'Submit Leave Request'}
                </button>
              </div>
            </form>
          </div>

          {/* Personal Leave History */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h2 className="text-base font-display font-bold text-navy-900">
                My Leave History ({myLeaves.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4">Request ID</th>
                    <th className="py-3 px-4">Leave Type</th>
                    <th className="py-3 px-4">Start Date</th>
                    <th className="py-3 px-4">End Date</th>
                    <th className="py-3 px-4 text-center">Days Requested</th>
                    <th className="py-3 px-4">Submitted On</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myLeaves.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="py-8 text-center text-slate-400">
                        No leave requests filed yet.
                      </td>
                    </tr>
                  ) : (
                    myLeaves.map((lv) => (
                      <tr key={lv.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-bold text-navy-900">{lv.id}</td>
                        <td className="py-3 px-4 font-semibold">{lv.type}</td>
                        <td className="py-3 px-4 font-mono">{lv.start_date || lv.dates}</td>
                        <td className="py-3 px-4 font-mono">{lv.end_date || lv.dates}</td>
                        <td className="py-3 px-4 text-center font-bold">{lv.days_requested ?? lv.days}</td>
                        <td className="py-3 px-4 font-mono text-slate-500">{lv.submitted_on || '—'}</td>
                        <td className="py-3 px-4 text-slate-600">{lv.reason}</td>
                        <td className="py-3 px-4"><StatusBadge status={lv.status} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: PAYSLIP (MONTH-WISE + 15-DAY CUTOFFS) ==================== */}
      {hubTab === 'payslips' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-navy-900">
                Philippines Semi-Monthly Payslips (Every 15 Days)
              </h2>
              <p className="text-xs text-slate-500">
                Two cutoffs per month: <strong>1st Cutoff (1st – 15th)</strong> and <strong>2nd Cutoff (16th – End of Month)</strong> · Confidential to {emp.name}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <label className="font-semibold text-slate-600">Payroll Year:</label>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="px-3 py-1.5 border border-slate-200 rounded-xl bg-white font-bold text-navy-900"
              >
                <option value={2026}>2026</option>
                <option value={2025}>2025</option>
                <option value={2027}>2027</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ALL_MONTHS.map((mName, idx) => {
              const mNum = idx + 1;
              const c1 = payslips.find((p) => p.month_num === mNum && p.cutoff_number === 1);
              const c2 = payslips.find((p) => p.month_num === mNum && p.cutoff_number === 2);
              const hasAny = Boolean(c1 || c2);
              return (
                <div
                  key={mName}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    hasAny ? 'bg-white border-slate-200/90 shadow-card' : 'bg-slate-50/70 border-slate-200/60 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="font-display font-bold text-sm text-navy-900">
                      {mName} {year}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        hasAny ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {hasAny ? 'Semi-Monthly Issued' : 'Upcoming'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      { num: 1, title: '1st Cutoff (1st – 15th)', ps: c1, payLbl: 'Pay Date: 15th' },
                      { num: 2, title: '2nd Cutoff (16th – End of Month)', ps: c2, payLbl: 'Pay Date: 30th/31st' },
                    ].map((slot) => (
                      <div
                        key={slot.num}
                        className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${
                          slot.ps ? 'bg-slate-50/70 border-slate-200' : 'bg-white border-dashed border-slate-200'
                        }`}
                      >
                        <div>
                          <div className="font-bold text-navy-900 text-[11px]">{slot.title}</div>
                          <div className="text-[10px] text-slate-500">
                            {slot.ps ? `Pay Date: ${slot.ps.pay_date}` : slot.payLbl}
                          </div>
                          {slot.ps ? (
                            <div className="text-base font-display font-extrabold text-emerald-700 mt-1.5">
                              {formatPhpRaw(slot.ps.net_pay_php)}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400 mt-2 italic">Not yet generated</div>
                          )}
                        </div>
                        {slot.ps && (
                          <div className="flex gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => setViewPayslip(slot.ps)}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-navy-900 hover:bg-sky-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              View Payslip
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPayslipPdf(slot.ps)}
                              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-navy-900 text-[11px] font-semibold cursor-pointer"
                            >
                              Download PDF
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: COMPANY POLICIES & MEMOS ==================== */}
      {hubTab === 'policies' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <input
                type="text"
                value={polSearch}
                onChange={(e) => setPolSearch(e.target.value)}
                placeholder="Search policies, memos, announcements..."
                className="flex-1 min-w-[200px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              />
              {['All', 'Company Policy', 'Announcement', 'Internal Memo'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPolCat(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    polCat === cat
                      ? 'bg-navy-900 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-600'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            {isHrAdmin && (
              <button
                type="button"
                onClick={() => setNewPolOpen(true)}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                + New Policy / Memo
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPolicies.map((pol) => (
              <div
                key={pol.id}
                onClick={() => setViewPolicy(pol)}
                className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card hover:border-sky-300 transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                      {pol.category}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">{pol.published_date}</span>
                  </div>
                  <h3 className="text-sm font-display font-bold text-navy-900">{pol.title}</h3>
                  <p className="text-xs text-slate-600 line-clamp-2">{pol.summary}</p>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                  <span>Published by {pol.published_by}</span>
                  <span className="font-semibold text-sky-700">Read Full Memo →</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: HR MANAGEMENT (ADMIN / HR ONLY) ==================== */}
      {hubTab === 'hr-admin' && isHrAdmin && hrMgmt && (
        <div className="space-y-5">
          {/* Leave Approval Queue */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-display font-bold text-navy-900">
                  HR Management — Employee Leave Approvals ({pendingHrCount} Pending)
                </h2>
                <p className="text-xs text-slate-500">
                  Approving automatically increments Used Leave and deducts from the employee&apos;s Available Leave Balance in real time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewPolOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer"
              >
                + Publish Policy / Memo
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Dates</th>
                    <th className="py-3 px-4 text-center">Days</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {hrMgmt.all_leaves.map((lv) => (
                    <tr key={lv.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold">{lv.id}</td>
                      <td className="py-3 px-4 font-semibold text-navy-900">{lv.emp_name}</td>
                      <td className="py-3 px-4">{lv.type}</td>
                      <td className="py-3 px-4 font-mono">{lv.dates}</td>
                      <td className="py-3 px-4 text-center font-bold">{lv.days_requested ?? lv.days}</td>
                      <td className="py-3 px-4 text-slate-600">{lv.reason}</td>
                      <td className="py-3 px-4"><StatusBadge status={lv.status} /></td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {lv.status === 'Pending' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDecideLeave(lv.id, 'Approved')}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDecideLeave(lv.id, 'Rejected')}
                              className="px-3 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <span className="text-[11px] text-slate-400">{lv.decided_by || 'Decided'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Generate Semi-Monthly Payslips */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card">
            <h3 className="text-sm font-display font-bold text-navy-900 mb-2">
              Generate Semi-Monthly Payroll Payslips (All Staff)
            </h3>
            <form onSubmit={handleGeneratePayslips} className="flex flex-wrap items-end gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Month ({year})</label>
                <select
                  value={genMonth}
                  onChange={(e) => setGenMonth(Number(e.target.value))}
                  className="px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  {ALL_MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">15-Day Cutoff</label>
                <select
                  value={genCutoff}
                  onChange={(e) => setGenCutoff(Number(e.target.value))}
                  className="px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value={1}>1st Cutoff (1st – 15th)</option>
                  <option value={2}>2nd Cutoff (16th – End of Month)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={generatingPay}
                className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {generatingPay ? 'Generating...' : 'Generate Semi-Monthly Payslips'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* View Payslip Modal */}
      <Modal open={Boolean(viewPayslip)} onClose={() => setViewPayslip(null)} maxWidth="max-w-lg">
        {viewPayslip && (
          <>
            <div className="p-5 bg-navy-900 text-white rounded-t-2xl flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-sky-300 font-bold">
                  CRUISE PROFESSIONALS, INC · Makati City, PH
                </div>
                <h3 className="font-display font-bold text-base mt-0.5">
                  Semi-Monthly Payslip · {viewPayslip.month_name} {viewPayslip.year}
                </h3>
              </div>
              <button onClick={() => setViewPayslip(null)} className="text-slate-300 hover:text-white cursor-pointer">✕</button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div><span className="text-slate-500 block">Employee Name</span><strong className="text-navy-900">{viewPayslip.emp_name}</strong></div>
                <div><span className="text-slate-500 block">Position</span><strong>{viewPayslip.position}</strong></div>
                <div><span className="text-slate-500 block">Cutoff Period</span><strong>{viewPayslip.cutoff_label}</strong></div>
                <div><span className="text-slate-500 block">Pay Date</span><strong>{viewPayslip.pay_date}</strong></div>
              </div>

              <div className="space-y-1.5 border border-slate-200 rounded-xl p-3">
                <div className="font-bold text-navy-900 uppercase text-[10px]">Earnings (PHP)</div>
                <div className="flex justify-between"><span>Semi-Monthly Basic Salary</span><strong>{formatPhpRaw(viewPayslip.basic_salary_php)}</strong></div>
                <div className="flex justify-between"><span>Overtime / Allowances</span><strong className="text-emerald-700">+{formatPhpRaw(viewPayslip.overtime_allowances_php)}</strong></div>
              </div>

              <div className="space-y-1.5 border border-slate-200 rounded-xl p-3">
                <div className="font-bold text-rose-700 uppercase text-[10px]">Philippine Statutory Deductions (PHP)</div>
                <div className="flex justify-between"><span>SSS</span><span className="text-rose-600">-{formatPhpRaw(viewPayslip.sss_php)}</span></div>
                <div className="flex justify-between"><span>PhilHealth</span><span className="text-rose-600">-{formatPhpRaw(viewPayslip.philhealth_php)}</span></div>
                <div className="flex justify-between"><span>Pag-IBIG</span><span className="text-rose-600">-{formatPhpRaw(viewPayslip.pagibig_php)}</span></div>
                <div className="flex justify-between"><span>Withholding Tax</span><span className="text-rose-600">-{formatPhpRaw(viewPayslip.withholding_tax_php)}</span></div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <span className="font-bold text-navy-900 text-sm">NET PAY (PHP)</span>
                <strong className="text-xl font-display font-extrabold text-emerald-700">
                  {formatPhpRaw(viewPayslip.net_pay_php)}
                </strong>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setViewPayslip(null)} className="px-4 py-2 border rounded-xl cursor-pointer">Close</button>
                <button
                  type="button"
                  onClick={() => handleDownloadPayslipPdf(viewPayslip)}
                  className="px-4 py-2 rounded-xl bg-navy-900 text-white font-bold cursor-pointer"
                >
                  Download PDF
                </button>
              </div>
            </div>
          </>
        )}
      </Modal>

      {/* Policy / Memo Reader Modal */}
      <Modal open={Boolean(viewPolicy)} onClose={() => setViewPolicy(null)} maxWidth="max-w-lg">
        {viewPolicy && (
          <>
            <div className="p-5 border-b border-slate-100 flex justify-between items-start gap-3">
              <div>
                <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-bold">
                  {viewPolicy.category}
                </span>
                <h3 className="font-display font-bold text-base text-navy-900 mt-1">{viewPolicy.title}</h3>
                <div className="text-[11px] text-slate-400">
                  {viewPolicy.published_date} · {viewPolicy.published_by}
                </div>
              </div>
              <button onClick={() => setViewPolicy(null)} className="cursor-pointer">✕</button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="whitespace-pre-line text-slate-700 leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-200">
                {viewPolicy.content}
              </div>
              {viewPolicy.attachment_url && (
                <button
                  type="button"
                  onClick={() => openProtectedFile(viewPolicy.attachment_url, (msg) => onShowToast(msg, 'error'))}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white font-semibold cursor-pointer"
                >
                  Download Attachment ({viewPolicy.attachment_name || 'Document'}) ↗
                </button>
              )}
            </div>
          </>
        )}
      </Modal>

      {/* Publish New Policy / Memo Modal (HR/Admin) */}
      <Modal open={newPolOpen} onClose={() => setNewPolOpen(false)} maxWidth="max-w-lg">
        <div className="p-5 border-b border-slate-100 flex justify-between items-center">
          <h3 className="font-display font-bold text-base text-navy-900">Publish New Policy / Internal Memo</h3>
          <button onClick={() => setNewPolOpen(false)} className="cursor-pointer">✕</button>
        </div>
        <form onSubmit={handlePublishPolicy} className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Title</label>
            <input required value={npTitle} onChange={(e) => setNpTitle(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Category</label>
              <select value={npCategory} onChange={(e) => setNpCategory(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                <option value="Company Policy">Company Policy</option>
                <option value="Announcement">Announcement</option>
                <option value="Internal Memo">Internal Memo</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Attachment (Optional)</label>
              <input type="file" onChange={(e) => setNpFile(e.target.files?.[0] || null)} className="w-full px-2 py-1.5 border border-slate-200 rounded-xl bg-white" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Short Summary</label>
            <input value={npSummary} onChange={(e) => setNpSummary(e.target.value)} placeholder="Brief summary shown in feed" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Full Policy / Memo Content</label>
            <textarea required rows="4" value={npContent} onChange={(e) => setNpContent(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewPolOpen(false)} className="px-4 py-2 border rounded-xl cursor-pointer">Cancel</button>
            <button type="submit" disabled={npSaving} className="px-4 py-2 bg-navy-900 text-white rounded-xl font-bold cursor-pointer">
              {npSaving ? 'Publishing...' : 'Publish Policy / Memo'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
