import { useEffect, useState } from 'react';
import api, { API_BASE_URL } from '../api/client';
import { formatUsd } from '../utils/format';

export default function AdminPage({
  adminSubTab,
  setAdminSubTab,
  settings,
  onRefresh,
  onShowToast,
}) {
  const [users, setUsers] = useState([]);
  const [ncfRates, setNcfRates] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logSearch, setLogSearch] = useState('');

  // Settings form state
  const [commCruise, setCommCruise] = useState(25);
  const [remitCruise, setRemitCruise] = useState(75);
  const [defaultAgentComm, setDefaultAgentComm] = useState(15);
  const [roe, setRoe] = useState(55);
  const [idleMinutes, setIdleMinutes] = useState(3);

  // NCF form
  const [ncfVoyage, setNcfVoyage] = useState('');
  const [ncfUsd, setNcfUsd] = useState('');
  const [excelFile, setExcelFile] = useState(null);

  // Retention result
  const [retentionResult, setRetentionResult] = useState(null);

  const tabs = [
    { id: 'users', label: 'Users & Access' },
    { id: 'settings', label: 'Settings (ROE & Comm)' },
    { id: 'ncf', label: 'NCF per Voyage' },
    { id: 'retention', label: 'Data Retention' },
    { id: 'logs', label: 'Audit Logs' },
  ];

  const loadAdminData = async () => {
    try {
      const [uRes, nRes, lRes] = await Promise.all([
        api.get('/api/admin/users').catch(() => ({ data: [] })),
        api.get('/api/admin/ncf').catch(() => ({ data: [] })),
        api.get('/api/admin/logs', { params: { search: logSearch || undefined } }).catch(() => ({ data: [] })),
      ]);
      setUsers(uRes.data);
      setNcfRates(nRes.data);
      setLogs(lRes.data);
    } catch {
      // handled per-request
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [adminSubTab, logSearch]);

  useEffect(() => {
    if (settings) {
      setCommCruise(settings.comm_cruise);
      setRemitCruise(settings.remit_cruise);
      setDefaultAgentComm(settings.default_agent_comm);
      setRoe(settings.roe);
      setIdleMinutes(settings.idle_logout_minutes ?? 3);
    }
  }, [settings]);

  const toggleUserActive = async (u) => {
    try {
      await api.patch(`/api/admin/users/${u.id}`, { active: !u.active });
      onShowToast('User access updated');
      loadAdminData();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Admin access required', 'error');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.put('/api/admin/settings', {
        comm_cruise: Number(commCruise),
        remit_cruise: Number(remitCruise),
        default_agent_comm: Number(defaultAgentComm),
        roe: Number(roe),
        idle_logout_minutes: Number(idleMinutes),
      });
      onShowToast(`Settings saved (ROE: ₱${roe})`);
      onRefresh();
      loadAdminData();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to save settings', 'error');
    }
  };

  const handleAddNcf = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/ncf', {
        voyage: ncfVoyage,
        ncf_usd: Number(ncfUsd),
      });
      setNcfVoyage('');
      setNcfUsd('');
      onShowToast(`Saved NCF for ${ncfVoyage.toUpperCase()}`);
      loadAdminData();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to save NCF', 'error');
    }
  };

  const handleUploadExcel = async (e) => {
    e.preventDefault();
    if (!excelFile) return;
    try {
      const formData = new FormData();
      formData.append('file', excelFile);
      const { data } = await api.post('/api/admin/ncf/upload', formData);
      setExcelFile(null);
      onShowToast(`Imported ${data.updated} NCF rate(s) from Excel`);
      loadAdminData();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Excel upload failed', 'error');
    }
  };

  const handleRunRetention = async () => {
    try {
      const { data } = await api.post('/api/admin/retention/run');
      setRetentionResult(data);
      onShowToast(
        `Retention check complete: ${data.purged_passengers_count} passenger PII purged`
      );
      loadAdminData();
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Retention check failed', 'error');
    }
  };

  return (
    <div className="animate-fade-in space-y-5">
      <div>
        <h1 className="text-2xl font-display font-bold text-navy-900">
          Admin Panel
        </h1>
        <p className="text-sm text-slate-500">
          System configuration, ROE, NCF, retention &amp; live audit trail
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setAdminSubTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              adminSubTab === t.id
                ? 'bg-navy-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {adminSubTab === 'users' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4 text-center">Approver</th>
                <th className="py-3 px-4 text-center">Active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-8 text-center text-slate-400">
                    Super User / Admin access required to view users.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-semibold">{u.name}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500">
                      {u.username}
                    </td>
                    <td className="py-3 px-4">{u.role}</td>
                    <td className="py-3 px-4 text-center">
                      {u.approver ? 'Yes' : '—'}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <input
                        type="checkbox"
                        checked={u.active}
                        onChange={() => toggleUserActive(u)}
                        className="cursor-pointer"
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {adminSubTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4 text-xs"
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-semibold mb-1">
                Comm on Cruise %
              </label>
              <input
                type="number"
                value={commCruise}
                onChange={(e) => setCommCruise(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Remit on Cruise %
              </label>
              <input
                type="number"
                value={remitCruise}
                onChange={(e) => setRemitCruise(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Default Agent Comm %
              </label>
              <input
                type="number"
                value={defaultAgentComm}
                onChange={(e) => setDefaultAgentComm(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-amber-700 mb-1">
                Default Fallback ROE (PHP / USD)
              </label>
              <input
                type="number"
                step="0.1"
                value={roe}
                onChange={(e) => setRoe(e.target.value)}
                className="w-full px-3 py-2 border border-amber-300 bg-amber-50/40 rounded-xl font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Idle Auto-Logout (Minutes)
              </label>
              <input
                type="number"
                min="1"
                max="30"
                value={idleMinutes}
                onChange={(e) => setIdleMinutes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 bg-navy-900 text-white rounded-xl font-semibold cursor-pointer"
            >
              Save Settings
            </button>
          </div>
        </form>
      )}

      {adminSubTab === 'ncf' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                  <th className="py-3 px-4">Voyage</th>
                  <th className="py-3 px-4 text-right">NCF USD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ncfRates.map((n) => (
                  <tr key={n.voyage}>
                    <td className="py-3 px-4 font-mono font-bold">
                      {n.voyage}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold">
                      {formatUsd(n.ncf_usd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-4">
            <form
              onSubmit={handleAddNcf}
              className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-3"
            >
              <div className="font-bold text-sm text-navy-900">
                Add / Update Voyage NCF
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  value={ncfVoyage}
                  onChange={(e) => setNcfVoyage(e.target.value)}
                  placeholder="Voyage (e.g. E627)"
                  className="px-3 py-2 border border-slate-200 rounded-xl"
                />
                <input
                  type="number"
                  required
                  value={ncfUsd}
                  onChange={(e) => setNcfUsd(e.target.value)}
                  placeholder="USD"
                  className="px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-navy-900 text-white rounded-xl font-semibold cursor-pointer"
              >
                Save NCF
              </button>
            </form>

            <form
              onSubmit={handleUploadExcel}
              className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm text-navy-900">
                  Bulk Upload NCF Excel (.xlsx)
                </div>
                <a
                  href={`${API_BASE_URL}/api/admin/ncf/template`}
                  className="text-sky-600 font-semibold hover:underline"
                >
                  Download Template
                </a>
              </div>
              <input
                type="file"
                accept=".xlsx"
                onChange={(e) => setExcelFile(e.target.files?.[0] || null)}
                className="w-full px-3 py-1.5 border border-slate-200 rounded-xl bg-slate-50"
              />
              <button
                type="submit"
                disabled={!excelFile}
                className="px-4 py-2 bg-sky-600 text-white rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              >
                Import Excel Rates
              </button>
            </form>
          </div>
        </div>
      )}

      {adminSubTab === 'retention' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-card space-y-4 text-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="font-bold text-navy-900">
                90-Day Personal Data / 10-Year Financial Records
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Purges passenger PII for sailings &gt;{' '}
                {settings?.delete_personal_data_days ?? 90} days ago while retaining financial payment records for{' '}
                {settings?.keep_records_years ?? 10} years.
              </p>
            </div>
            <button
              onClick={handleRunRetention}
              className="px-4 py-2 bg-navy-900 text-white rounded-xl text-xs font-semibold cursor-pointer shrink-0"
            >
              Run Retention Check
            </button>
          </div>
          {retentionResult && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              Retention run completed: purged{' '}
              <strong>{retentionResult.purged_passengers_count}</strong>{' '}
              overdue booking passenger PII record(s); expired 10-year payments:{' '}
              <strong>{retentionResult.expired_payments_count}</strong>.
            </div>
          )}
        </div>
      )}

      {adminSubTab === 'logs' && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl p-3 border border-slate-200/80 shadow-card">
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter audit logs by user, category, action..."
              className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none"
            />
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {l.time}
                    </td>
                    <td className="py-2.5 px-4 font-semibold">{l.user}</td>
                    <td className="py-2.5 px-4">{l.category}</td>
                    <td className="py-2.5 px-4 font-semibold text-sky-700">
                      {l.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
