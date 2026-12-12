import { useCallback, useEffect, useRef, useState } from 'react';
import api from './api/client';
import Drawer from './components/Drawer';
import Modal from './components/Modal';
import NewRequestModal from './components/NewRequestModal';
import SheetDrawerContent from './components/SheetDrawerContent';
import ToastContainer from './components/ToastContainer';
import AdminPage from './pages/AdminPage';
import BookingsPage from './pages/BookingsPage';
import DashboardPage from './pages/DashboardPage';
import EmployeeHubPage from './pages/EmployeeHubPage';
import HrPage from './pages/HrPage';
import LeadsPage from './pages/LeadsPage';
import LoginPage from './pages/LoginPage';
import NotificationsPage from './pages/NotificationsPage';
import PaymentsPage from './pages/PaymentsPage';
import VoyageSearchPage from './pages/VoyageSearchPage';
import { formatMoney } from './utils/format';

const PRIMARY_NAV_ITEMS = [
  {
    id: 'bookings',
    label: 'Booking Management',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  },
  {
    id: 'approvals',
    label: 'Remittance Requests',
    icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    id: 'finance',
    label: 'Finance Dashboard',
    icon: 'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z',
  },
  {
    id: 'employee-hub',
    label: 'Employee Hub',
    icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  },
];

const MORE_ADMIN_ITEMS = [
  {
    id: 'voyages',
    label: 'Voyage & Cabin Search',
    icon: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z',
  },
  {
    id: 'leads',
    label: 'Lead Generation',
    icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  },
  {
    id: 'hr',
    label: 'Employees & HR',
    icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  },
  {
    id: 'admin',
    label: 'Admin Panel',
    icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z',
  },
];

const QUICK_SWITCH_ACCOUNTS = [
  { username: 'kzt', label: 'KZT (Super User / Admin)', password: 'CPI2026!' },
  { username: 'agent1', label: 'Agent 1 (Reservation Team)', password: 'CPI2026!' },
  { username: 'agent2', label: 'Agent 2 (Booking Team)', password: 'CPI2026!' },
  { username: 'nancy', label: 'Nancy VP (Approver)', password: 'CPI2026!' },
  { username: 'teesh', label: 'Teesh (Finance)', password: 'CPI2026!' },
];

export default function App() {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('cpi_user');
    return raw ? JSON.parse(raw) : null;
  });

  const [currentTab, setCurrentTab] = useState('bookings');
  const [moreAdminOpen, setMoreAdminOpen] = useState(false);
  const [adminSubTab, setAdminSubTab] = useState('users');
  const [hrSubTab, setHrSubTab] = useState('directory');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [currencyMode, setCurrencyMode] = useState('USD');

  const [overview, setOverview] = useState(null);
  const [sheets, setSheets] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [paymentRequests, setPaymentRequests] = useState([]);
  const [leads, setLeads] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [onboarding, setOnboarding] = useState([]);
  const [notifications, setNotifications] = useState([]);

  const [dashboardFilterOverdue, setDashboardFilterOverdue] = useState(false);
  const [dashboardSearch, setDashboardSearch] = useState('');
  const [bookingSearch, setBookingSearch] = useState('');
  const [selectedBookingCode, setSelectedBookingCode] = useState(null);
  const [sheetDrawerData, setSheetDrawerData] = useState(null);
  const [newRequestOpen, setNewRequestOpen] = useState(false);
  const [preSheetId, setPreSheetId] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [selectedEmpId, setSelectedEmpId] = useState(null);

  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalResults, setGlobalResults] = useState(null);
  const [toasts, setToasts] = useState([]);
  const headerRef = useRef(null);

  // Strict 3-Minute Inactivity Auto-Logout (Concept Doc Sec 9 & Q G3)
  const [idleWarningSec, setIdleWarningSec] = useState(null);
  const lastActivityRef = useRef(Date.now());

  const showToast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const performLogout = useCallback(
    async (reason = 'Manual logout') => {
      try {
        await api.post('/api/auth/logout', null, { params: { reason } });
      } catch {
        // ignore
      }
      localStorage.removeItem('cpi_token');
      localStorage.removeItem('cpi_user');
      setUser(null);
      setProfileOpen(false);
      setIdleWarningSec(null);
      if (reason !== 'Manual logout') {
        showToast(`Session closed: ${reason}`, 'info');
      }
    },
    [showToast]
  );

  // Only mouse, keyboard, or touch resets the idle timer (background polling does NOT)
  useEffect(() => {
    if (!user) return;
    lastActivityRef.current = Date.now();

    const resetTimer = () => {
      lastActivityRef.current = Date.now();
      setIdleWarningSec((prev) => (prev !== null ? null : prev));
    };

    const events = ['mousemove', 'keydown', 'touchstart', 'click'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    const idleMinutes = overview?.settings?.idle_logout_minutes ?? 3;
    const totalMs = idleMinutes * 60 * 1000;
    const warnMs = Math.max(15000, totalMs - 30000);

    const interval = setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= totalMs) {
        performLogout(`Idle timeout (${idleMinutes} min)`);
      } else if (elapsed >= warnMs) {
        setIdleWarningSec(Math.ceil((totalMs - elapsed) / 1000));
      } else {
        setIdleWarningSec(null);
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
      clearInterval(interval);
    };
  }, [user, overview?.settings?.idle_logout_minutes, performLogout]);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('cpi:unauthorized', onUnauthorized);
    return () => window.removeEventListener('cpi:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) {
        setBellOpen(false);
        setProfileOpen(false);
        setGlobalResults(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!user) return;
    try {
      const [ovRes, shRes, bkRes, prRes, ldRes, emRes, lvRes, obRes, ntRes] =
        await Promise.all([
          api.get('/api/dashboard/overview', {
            params: {
              overdue_only: dashboardFilterOverdue,
              search: dashboardSearch || undefined,
            },
          }),
          api.get('/api/dashboard/sheets'),
          api.get('/api/bookings'),
          api.get('/api/payments/requests'),
          api.get('/api/leads'),
          api.get('/api/hr/employees'),
          api.get('/api/hr/leaves'),
          api.get('/api/hr/onboarding'),
          api.get('/api/notifications'),
        ]);
      setOverview(ovRes.data);
      setSheets(shRes.data);
      setBookings(bkRes.data);
      setPaymentRequests(prRes.data);
      setLeads(ldRes.data);
      setEmployees(emRes.data);
      setLeaves(lvRes.data);
      setOnboarding(obRes.data);
      setNotifications(ntRes.data);
    } catch (err) {
      if (err.response?.status !== 401) {
        showToast('Failed to refresh portal data', 'error');
      }
    }
  }, [user, dashboardFilterOverdue, dashboardSearch, showToast]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!user) return;
    const timer = setInterval(async () => {
      try {
        const { data } = await api.get('/api/notifications');
        setNotifications(data);
      } catch {
        // ignore
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [user]);

  useEffect(() => {
    if (!globalSearch.trim() || !user) {
      setGlobalResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/api/search', {
          params: { q: globalSearch.trim() },
        });
        setGlobalResults(data);
      } catch {
        setGlobalResults(null);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [globalSearch, user]);

  if (!user) {
    return (
      <>
        <LoginPage
          onLoginSuccess={(loggedInUser) => {
            lastActivityRef.current = Date.now();
            setUser(loggedInUser);
            setCurrentTab('bookings');
            setMoreAdminOpen(false);
            showToast(`Signed in as ${loggedInUser.name}`);
          }}
        />
        <ToastContainer toasts={toasts} />
      </>
    );
  }

  const settings = overview?.settings;
  const roe = settings?.roe || 55;

  const switchTab = (tab, subTab = null) => {
    setCurrentTab(tab);
    if (tab === 'admin' && subTab) setAdminSubTab(subTab);
    if (tab === 'hr' && subTab) setHrSubTab(subTab);
    setMobileSidebarOpen(false);
  };

  const openSheetDrawer = async (sheetId) => {
    try {
      const { data } = await api.get(`/api/dashboard/sheets/${sheetId}`);
      setSheetDrawerData(data);
    } catch {
      showToast('Failed to load sheet detail', 'error');
    }
  };

  const handleOpenNewRequest = (sheetId = '') => {
    setPreSheetId(sheetId);
    setNewRequestOpen(true);
  };

  const handleExportCsv = async () => {
    try {
      const res = await api.get('/api/dashboard/sheets/export/csv', {
        responseType: 'blob',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(res.data);
      a.download = 'CPI_Payment_Sheets.csv';
      a.click();
      showToast('Exported Payment Sheets CSV');
    } catch {
      showToast('Failed to export CSV', 'error');
    }
  };

  const handleNotificationAction = async (n) => {
    try {
      await api.patch(`/api/notifications/${n.id}/toggle-read`, null, {
        params: { mark_read: true },
      });
    } catch {
      // ignore
    }
    setBellOpen(false);
    refreshAll();
    if (n.action_type === 'sheet') {
      switchTab('dashboard');
      openSheetDrawer(n.action_target);
    } else if (n.action_type === 'lead') {
      switchTab('leads');
      setSelectedLeadId(n.action_target);
    } else if (n.action_type === 'hr') {
      switchTab('hr', n.action_target);
    } else {
      switchTab(n.action_target || 'dashboard');
    }
  };

  const handleMarkAllRead = async () => {
    await api.post('/api/notifications/mark-all-read');
    showToast('All notifications marked read');
    refreshAll();
  };

  const handleQuickRoleSwitch = async (acc) => {
    try {
      const { data } = await api.post('/api/auth/login', {
        username: acc.username,
        password: acc.password || 'CPI2026!',
      });
      localStorage.setItem('cpi_token', data.access_token);
      localStorage.setItem('cpi_user', JSON.stringify(data.user));
      lastActivityRef.current = Date.now();
      setSelectedBookingCode(null);
      setSheetDrawerData(null);
      setUser(data.user);
      setCurrentTab('bookings');
      setMoreAdminOpen(false);
      setProfileOpen(false);
      showToast(`Switched active user to ${data.user.name} (${data.user.role})`, 'info');
    } catch {
      showToast('Could not switch account', 'error');
    }
  };

  const pendingBookingApprovals = bookings.filter(
    (b) => b.status === 'Pending Approver' || b.status === 'Pending Re-Approval'
  ).length;
  const pendingApprovals =
    paymentRequests.filter((r) => r.status === 'Pending').length + pendingBookingApprovals;
  const toPostCount = paymentRequests.filter((r) => r.status === 'Approved · To Post').length;
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const canSeeMoreAdmin = ['Super User / Admin', 'Admin', 'HR'].includes(user.role);

  const getBadge = (id) => {
    if (id === 'approvals' && pendingApprovals > 0)
      return <span className="ml-auto px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/20 text-amber-300">{pendingApprovals}</span>;
    if (id === 'finance' && toPostCount > 0)
      return <span className="ml-auto px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/20 text-emerald-300">{toPostCount}</span>;
    return null;
  };

  return (
    <div className="flex h-screen overflow-hidden">
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 bg-navy-950/60 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 bg-navy-900 text-slate-300 flex flex-col transition-all duration-300 shrink-0 border-r border-white/10 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        } ${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-sky-600 flex items-center justify-center text-white shadow-lg shadow-sky-950/50 shrink-0">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v18m0-18a2 2 0 100 4 2 2 0 000-4zm-7 9h14M5 12c0 4.5 3.134 8 7 8s7-3.5 7-8" />
              </svg>
            </div>
            {!sidebarCollapsed && (
              <div className="truncate">
                <div className="text-white font-display font-bold text-sm tracking-wide leading-tight">CRUISE PRO, INC</div>
                <div className="text-[11px] text-amber-300/90 font-medium truncate">Princess Cruises PH</div>
              </div>
            )}
          </div>
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title="Collapse sidebar"
          >
            <svg className={`w-4 h-4 transition-transform ${sidebarCollapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
            </svg>
          </button>
          <button onClick={() => setMobileSidebarOpen(false)} className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10">✕</button>
        </div>

        <nav className="flex-1 overflow-y-auto sidebar-scroll py-4 px-3 space-y-2">
          <div className="space-y-1">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const active = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => switchTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                    active
                      ? 'bg-sky-500/15 text-white border border-sky-400/25'
                      : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <svg className={`w-4 h-4 shrink-0 ${active ? 'text-sky-400' : 'text-slate-400'}`} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d={item.icon} />
                  </svg>
                  {!sidebarCollapsed && (
                    <>
                      <span className="truncate">{item.label}</span>
                      {getBadge(item.id)}
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {canSeeMoreAdmin && (
            <div className="pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setMoreAdminOpen(!moreAdminOpen)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  ['voyages', 'leads', 'hr', 'admin'].includes(currentTab)
                    ? 'text-white bg-white/10'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <svg className="w-4 h-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h7" />
                </svg>
                {!sidebarCollapsed && (
                  <>
                    <span className="truncate flex-1 text-left">More / Admin</span>
                    <svg className={`w-3.5 h-3.5 transition-transform ${moreAdminOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </>
                )}
              </button>
              {moreAdminOpen && !sidebarCollapsed && (
                <div className="mt-1 pl-3 space-y-0.5">
                  {MORE_ADMIN_ITEMS.map((sub) => {
                    const active = currentTab === sub.id;
                    return (
                      <button
                        key={sub.id}
                        onClick={() => switchTab(sub.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'bg-sky-500/15 text-white border border-sky-400/25'
                            : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                        }`}
                      >
                        <svg className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-sky-400' : 'text-slate-400'}`} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d={sub.icon} />
                        </svg>
                        <span className="truncate">{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </nav>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header ref={headerRef} className="h-16 bg-white border-b border-slate-200/80 flex items-center justify-between px-4 lg:px-6 shrink-0 z-30">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button onClick={() => setMobileSidebarOpen(true)} className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <div className="relative flex-1 max-w-md">
              <svg className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search bookings, leads, sheets, employees..."
                className="w-full pl-10 pr-4 py-2 bg-slate-100/80 hover:bg-slate-100 focus:bg-white border border-transparent focus:border-sky-500 rounded-xl text-sm text-slate-800 placeholder-slate-400 outline-none transition"
              />
              {globalResults && (
                <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-xl shadow-xl border border-slate-200 max-h-96 overflow-y-auto z-50 divide-y divide-slate-100">
                  {!globalResults.sheets?.length && !globalResults.leads?.length && !globalResults.bookings?.length && !globalResults.employees?.length ? (
                    <div className="p-4 text-xs text-slate-500 text-center">No results found for "{globalSearch}".</div>
                  ) : (
                    <>
                      {globalResults.sheets?.length > 0 && (
                        <>
                          <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">Payment Sheets</div>
                          {globalResults.sheets.map((s) => (
                            <div key={s.id} onClick={() => { openSheetDrawer(s.id); setGlobalResults(null); }} className="px-3.5 py-2 hover:bg-slate-50 cursor-pointer flex justify-between text-xs">
                              <span className="font-bold text-navy-900">{s.name}</span>
                              <span className="text-slate-500">{formatMoney(s.balance, currencyMode, roe)} due</span>
                            </div>
                          ))}
                        </>
                      )}
                      {globalResults.leads?.length > 0 && (
                        <>
                          <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">CRM Leads</div>
                          {globalResults.leads.map((l) => (
                            <div key={l.id} onClick={() => { switchTab('leads'); setSelectedLeadId(l.id); setGlobalResults(null); }} className="px-3.5 py-2 hover:bg-slate-50 cursor-pointer flex justify-between text-xs">
                              <span className="font-bold text-sky-700">{l.name}</span>
                              <span className="text-slate-500">{l.stage}</span>
                            </div>
                          ))}
                        </>
                      )}
                      {globalResults.bookings?.length > 0 && (
                        <>
                          <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">Bookings</div>
                          {globalResults.bookings.map((b) => (
                            <div key={b.code} onClick={() => { setSelectedBookingCode(b.code); switchTab('bookings'); setGlobalResults(null); }} className="px-3.5 py-2 hover:bg-slate-50 cursor-pointer text-xs">
                              <span className="font-bold text-navy-900">{b.code}</span>{' '}
                              <span className="text-slate-500 truncate">· {b.passengers}</span>
                            </div>
                          ))}
                        </>
                      )}
                      {globalResults.employees?.length > 0 && (
                        <>
                          <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">Employees</div>
                          {globalResults.employees.map((e) => (
                            <div key={e.id} onClick={() => { switchTab('hr', 'directory'); setSelectedEmpId(e.id); setGlobalResults(null); }} className="px-3.5 py-2 hover:bg-slate-50 cursor-pointer flex justify-between text-xs">
                              <span className="font-bold text-navy-900">{e.name}</span>
                              <span className="text-slate-500">{e.dept}</span>
                            </div>
                          ))}
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 ml-3">
            <div className="relative">
              <button onClick={() => { setBellOpen(!bellOpen); setProfileOpen(false); }} className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition cursor-pointer" title="Notifications">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
                {unreadNotifs > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-white">{unreadNotifs}</span>
                )}
              </button>
              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                    <span className="font-display font-bold text-sm text-navy-900">Notifications</span>
                    <button onClick={handleMarkAllRead} className="text-xs font-medium text-sky-600 hover:text-sky-700 cursor-pointer">Mark all read</button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.slice(0, 5).map((n) => (
                      <div key={n.id} onClick={() => handleNotificationAction(n)} className={`p-3.5 hover:bg-slate-50 cursor-pointer transition flex gap-3 ${n.read ? 'opacity-65' : 'bg-sky-50/30'}`}>
                        <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${n.read ? 'bg-slate-300' : 'bg-sky-500'}`} />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-navy-900 leading-snug">{n.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{n.message}</div>
                          <div className="text-[10px] text-slate-400 mt-1">{n.time_label}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="p-2.5 bg-slate-50 border-t border-slate-100 text-center">
                    <button onClick={() => { switchTab('notifications'); setBellOpen(false); }} className="text-xs font-semibold text-navy-900 hover:text-sky-600 cursor-pointer">View all notifications →</button>
                  </div>
                </div>
              )}
            </div>

            <div className="relative pl-2 border-l border-slate-200">
              <button onClick={() => { setProfileOpen(!profileOpen); setBellOpen(false); }} className="flex items-center gap-2.5 p-1 rounded-xl hover:bg-slate-100 transition cursor-pointer text-left">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-navy-900 to-sky-600 text-white font-display font-bold text-xs flex items-center justify-center shadow-xs shrink-0">{user.initials}</div>
                <div className="hidden sm:block leading-tight">
                  <div className="text-xs font-bold text-navy-900">{user.name}</div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                    <span className="text-sky-700 font-medium">{user.role}</span>
                    <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 p-2">
                  <div className="px-3 py-2 border-b border-slate-100 mb-1">
                    <div className="text-xs font-bold text-navy-900">Demo Role Switcher (JWT)</div>
                    <div className="text-[11px] text-slate-500">Test permissions across modules</div>
                  </div>
                  <div className="space-y-0.5">
                    {QUICK_SWITCH_ACCOUNTS.map((acc) => (
                      <button key={acc.username} onClick={() => handleQuickRoleSwitch(acc)} className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium hover:bg-slate-50 transition cursor-pointer">
                        <span>{acc.label}</span>
                        {user.username === acc.username && <span className="text-sky-600 font-bold">✓</span>}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 pt-2 border-t border-slate-100">
                    <button onClick={() => performLogout('Manual logout')} className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer">Sign Out</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-6">
          {currentTab === 'dashboard' && (
            <DashboardPage
              overview={overview}
              currencyMode={currencyMode}
              filterOverdue={dashboardFilterOverdue}
              setFilterOverdue={setDashboardFilterOverdue}
              search={dashboardSearch}
              setSearch={setDashboardSearch}
              onSwitchTab={switchTab}
              onOpenSheet={openSheetDrawer}
              onOpenBooking={(code) => {
                setSelectedBookingCode(code);
                switchTab('bookings');
              }}
              onOpenNewRequest={handleOpenNewRequest}
              onExportCsv={handleExportCsv}
            />
          )}

          {currentTab === 'voyages' && <VoyageSearchPage onShowToast={showToast} />}

          {currentTab === 'leads' && (
            <LeadsPage
              leads={leads}
              sheets={sheets}
              currencyMode={currencyMode}
              roe={roe}
              selectedLeadId={selectedLeadId}
              setSelectedLeadId={setSelectedLeadId}
              onRefresh={refreshAll}
              onShowToast={showToast}
            />
          )}

          {currentTab === 'bookings' && (
            <BookingsPage
              bookings={bookings}
              sheets={sheets}
              settings={settings}
              search={bookingSearch}
              setSearch={setBookingSearch}
              selectedBookingCode={selectedBookingCode}
              setSelectedBookingCode={setSelectedBookingCode}
              userRole={user.role}
              userApprover={user.approver}
              onOpenSheet={openSheetDrawer}
              onOpenNewRequest={handleOpenNewRequest}
              onRefresh={refreshAll}
              onShowToast={showToast}
            />
          )}

          {(currentTab === 'requests' || currentTab === 'approvals' || currentTab === 'finance') && (
            <PaymentsPage
              mode={currentTab}
              requests={paymentRequests}
              bookings={bookings}
              currencyMode={currencyMode}
              roe={roe}
              userRole={user.role}
              userApprover={user.approver}
              onOpenNewRequest={handleOpenNewRequest}
              onOpenSheet={openSheetDrawer}
              onOpenBooking={(code) => {
                setSelectedBookingCode(code);
                switchTab('bookings');
              }}
              onRefresh={refreshAll}
              onShowToast={showToast}
            />
          )}

          {currentTab === 'employee-hub' && (
            <EmployeeHubPage
              user={user}
              onRefreshPortal={refreshAll}
              onShowToast={showToast}
            />
          )}

          {currentTab === 'hr' && (
            <HrPage
              hrSubTab={hrSubTab}
              setHrSubTab={setHrSubTab}
              employees={employees}
              leaves={leaves}
              onboarding={onboarding}
              selectedEmpId={selectedEmpId}
              setSelectedEmpId={setSelectedEmpId}
              onRefresh={refreshAll}
              onShowToast={showToast}
            />
          )}

          {currentTab === 'notifications' && (
            <NotificationsPage
              notifications={notifications}
              onAction={handleNotificationAction}
              onRefresh={refreshAll}
              onShowToast={showToast}
            />
          )}

          {currentTab === 'admin' && (
            <AdminPage
              adminSubTab={adminSubTab}
              setAdminSubTab={setAdminSubTab}
              settings={settings}
              onRefresh={refreshAll}
              onShowToast={showToast}
            />
          )}
        </main>
      </div>

      <Drawer open={Boolean(sheetDrawerData)} onClose={() => setSheetDrawerData(null)}>
        {sheetDrawerData && (
          <SheetDrawerContent
            sheet={sheetDrawerData.sheet}
            bookings={sheetDrawerData.bookings}
            passengerRows={sheetDrawerData.passenger_rows}
            paymentHistory={sheetDrawerData.payment_history}
            princessPayments={sheetDrawerData.princess_payments}
            cpiPayments={sheetDrawerData.cpi_payments || []}
            settings={settings}
            userRole={user.role}
            onClose={() => setSheetDrawerData(null)}
            onRecordPayment={(sid) => {
              setSheetDrawerData(null);
              handleOpenNewRequest(sid);
            }}
            onRefreshSheet={(sid) => {
              openSheetDrawer(sid);
              refreshAll();
            }}
            onShowToast={showToast}
          />
        )}
      </Drawer>

      <NewRequestModal
        open={newRequestOpen}
        onClose={() => setNewRequestOpen(false)}
        bookings={bookings}
        preSheetId={preSheetId}
        onCreated={(pr) => {
          showToast(`Request ${pr.id} submitted!`);
          refreshAll();
        }}
        onError={(msg) => showToast(msg, 'error')}
      />

      {/* Idle Timeout Warning Modal */}
      <Modal open={idleWarningSec !== null} onClose={() => { lastActivityRef.current = Date.now(); setIdleWarningSec(null); }} maxWidth="max-w-sm">
        <div className="p-5 space-y-3 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-xl">⏱</div>
          <h3 className="font-display font-bold text-base text-navy-900">Session Inactivity Warning</h3>
          <p className="text-xs text-slate-600">
            For security, you will be automatically logged out in{' '}
            <strong className="text-rose-600">{idleWarningSec}s</strong> due to inactivity.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <button
              onClick={() => performLogout('Manual logout')}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer"
            >
              Sign Out
            </button>
            <button
              onClick={() => {
                lastActivityRef.current = Date.now();
                setIdleWarningSec(null);
              }}
              className="px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-semibold cursor-pointer"
            >
              Stay Signed In
            </button>
          </div>
        </div>
      </Modal>

      <ToastContainer toasts={toasts} />
    </div>
  );
}
