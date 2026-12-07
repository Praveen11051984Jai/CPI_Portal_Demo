import { useState } from 'react';
import api from '../api/client';

export default function NotificationsPage({
  notifications,
  onAction,
  onRefresh,
  onShowToast,
}) {
  const [filter, setFilter] = useState('All');
  const filters = ['All', 'Unread', 'Payments', 'Leads', 'HR'];

  const filtered = notifications.filter((n) => {
    if (filter === 'All') return true;
    if (filter === 'Unread') return !n.read;
    return n.category === filter;
  });

  const markAllRead = async () => {
    try {
      await api.post('/api/notifications/mark-all-read');
      onShowToast('All notifications marked read');
      onRefresh();
    } catch {
      onShowToast('Failed to mark read', 'error');
    }
  };

  const toggleRead = async (id) => {
    try {
      await api.patch(`/api/notifications/${id}/toggle-read`);
      onRefresh();
    } catch {
      onShowToast('Failed to update notification', 'error');
    }
  };

  return (
    <div className="animate-fade-in space-y-5 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">
            Notifications
          </h1>
          <p className="text-sm text-slate-500">
            Alerts for Overdue Payments, Approvals, New Leads &amp; HR Leave
          </p>
        </div>
        <button
          onClick={markAllRead}
          className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
        >
          Mark all read
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              filter === f
                ? 'bg-navy-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-slate-400 text-sm">
            No notifications.
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                n.read ? '' : 'bg-sky-50/30'
              }`}
            >
              <div className="flex items-start gap-3">
                <button
                  onClick={() => toggleRead(n.id)}
                  title="Toggle read status"
                  className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 cursor-pointer ${
                    n.read ? 'bg-slate-300' : 'bg-sky-500'
                  }`}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {n.category}
                    </span>
                    <span className="text-xs text-slate-400">
                      {n.time_label}
                    </span>
                  </div>
                  <div className="font-bold text-sm text-navy-900 mt-1">
                    {n.title}
                  </div>
                  <div className="text-xs text-slate-600">{n.message}</div>
                </div>
              </div>
              <button
                onClick={() => onAction(n)}
                className="px-3.5 py-1.5 bg-navy-900 text-white rounded-xl text-xs font-semibold shrink-0 cursor-pointer"
              >
                {n.action_label} →
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
