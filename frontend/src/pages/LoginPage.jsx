import { useState } from 'react';
import api, { API_BASE_URL } from '../api/client';

const DEMO_USERS = [
  { username: 'kzt', label: 'KZT · Super User / Admin', role: 'Super User / Admin', password: 'CPI2026!' },
  { username: 'agent1', label: 'Agent 1 · Reservation Team', role: 'Reservation Team', password: 'CPI2026!' },
  { username: 'agent2', label: 'Agent 2 · Booking Team', role: 'Booking Team', password: 'CPI2026!' },
  { username: 'nancy', label: 'Nancy (VP) · Approver', role: 'Approver', password: 'CPI2026!' },
  { username: 'teesh', label: 'Teesh · Finance', role: 'Finance', password: 'CPI2026!' },
];

export default function LoginPage({ onLoginSuccess }) {
  const [username, setUsername] = useState('kzt');
  const [password, setPassword] = useState('CPI2026!');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const doLogin = async (u, p) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/api/auth/login', {
        username: u,
        password: p,
      });
      localStorage.setItem('cpi_token', data.access_token);
      localStorage.setItem('cpi_user', JSON.stringify(data.user));
      onLoginSuccess(data.user);
    } catch (err) {
      if (!err.response) {
        setError(`Cannot reach Backend API (${API_BASE_URL || window.location.origin}). Make sure backend server is running.`);
      } else {
        setError(err.response?.data?.detail || `Server error (${err.response.status}). Check backend logs / run seed.py.`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    doLogin(username, password);
  };

  return (
    <div className="min-h-screen bg-navy-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden animate-fade-in">
        <div className="p-6 bg-navy-900 text-white flex items-center gap-3 border-b border-white/10">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-400 to-sky-600 flex items-center justify-center text-white shadow-lg shrink-0">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v18m0-18a2 2 0 100 4 2 2 0 000-4zm-7 9h14M5 12c0 4.5 3.134 8 7 8s7-3.5 7-8" />
            </svg>
          </div>
          <div>
            <div className="font-display font-bold text-base tracking-wide">CRUISE PROFESSIONALS, INC</div>
            <div className="text-xs text-amber-300 font-medium">Princess Cruises PH · Enterprise Suite</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500"
              placeholder="e.g. kzt, agent1, agent2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:border-sky-500"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-navy-900 hover:bg-navy-800 text-white font-semibold rounded-xl text-sm shadow-sm cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In with JWT'}
          </button>

          <div className="pt-3 border-t border-slate-100">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Quick Demo Role Sign-In (Password: CPI2026!)
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {DEMO_USERS.map((u) => (
                <button
                  key={u.username}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setUsername(u.username);
                    setPassword(u.password);
                    doLogin(u.username, u.password);
                  }}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200/80 text-xs font-medium text-navy-900 transition cursor-pointer"
                >
                  <span>{u.label}</span>
                  <span className="text-[10px] font-mono text-slate-500">{u.username}</span>
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
