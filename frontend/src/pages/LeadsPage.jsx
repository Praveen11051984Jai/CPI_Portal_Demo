import { useState } from 'react';
import api from '../api/client';
import Drawer from '../components/Drawer';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { formatMoney, formatPhp, formatUsd } from '../utils/format';

const CRM_STAGES = [
  'New Inquiry',
  'Contacted',
  'Quote Sent',
  'Negotiating',
  'Converted',
  'Lost',
];

export default function LeadsPage({
  leads,
  sheets,
  currencyMode,
  roe,
  selectedLeadId,
  setSelectedLeadId,
  onRefresh,
  onShowToast,
}) {
  const [crmView, setCrmView] = useState('kanban');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [repFilter, setRepFilter] = useState('all');
  const [addOpen, setAddOpen] = useState(false);
  const [noteText, setNoteText] = useState('');

  // New lead form state
  const [nlName, setNlName] = useState('');
  const [nlEmail, setNlEmail] = useState('');
  const [nlPhone, setNlPhone] = useState('');
  const [nlSource, setNlSource] = useState('Website');
  const [nlTemp, setNlTemp] = useState('Hot');
  const [nlSheet, setNlSheet] = useState(sheets[0]?.id || '');
  const [nlRep, setNlRep] = useState('Booking 1');
  const [nlPax, setNlPax] = useState(2);
  const [nlVal, setNlVal] = useState(4800);

  const activeLeads = leads.filter(
    (l) => l.stage !== 'Converted' && l.stage !== 'Lost'
  );
  const hotLeads = activeLeads.filter((l) => l.temp === 'Hot');
  const pipelineUsd = activeLeads.reduce((s, l) => s + l.est_value_usd, 0);
  const convertedCount = leads.filter((l) => l.stage === 'Converted').length;
  const convRate = leads.length ? Math.round((convertedCount / leads.length) * 100) : 0;

  const filtered = leads.filter((l) => {
    if (sourceFilter !== 'all' && l.source !== sourceFilter) return false;
    if (repFilter !== 'all' && l.assigned_rep !== repFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        l.name.toLowerCase().includes(q) ||
        l.voyage.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const reps = [...new Set(leads.map((l) => l.assigned_rep))];
  const selectedLead = leads.find((l) => l.id === selectedLeadId) || null;

  const handleAddLead = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/leads', {
        name: nlName,
        email: nlEmail,
        phone: nlPhone,
        source: nlSource,
        temp: nlTemp,
        sheet_id: nlSheet || sheets[0]?.id,
        assigned_rep: nlRep,
        pax: Number(nlPax),
        est_value_usd: Number(nlVal),
      });
      setAddOpen(false);
      setNlName('');
      setNlEmail('');
      setNlPhone('');
      onShowToast(`Lead ${nlName} added to pipeline`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to add lead', 'error');
    }
  };

  const handleStageChange = async (leadId, stage) => {
    try {
      await api.patch(`/api/leads/${leadId}/stage`, { stage });
      onShowToast(`Lead moved to ${stage}`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to update stage', 'error');
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!selectedLead || !noteText.trim()) return;
    try {
      await api.post(`/api/leads/${selectedLead.id}/notes`, { text: noteText.trim() });
      setNoteText('');
      onShowToast('Follow-up note saved');
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to save note', 'error');
    }
  };

  const handleConvert = async (leadId) => {
    try {
      const { data } = await api.post(`/api/leads/${leadId}/convert`);
      setSelectedLeadId(null);
      onShowToast(`Converted lead to Booking ${data.booking_code}!`);
      onRefresh();
    } catch (err) {
      onShowToast(err.response?.data?.detail || 'Failed to convert lead', 'error');
    }
  };

  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-navy-900">
            Lead Generation (CRM)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track cruise inquiries, manage sales pipeline, and convert directly into Bookings
          </p>
        </div>
        <button
          onClick={() => {
            setNlSheet(sheets[0]?.id || '');
            setAddOpen(true);
          }}
          className="inline-flex items-center gap-1.5 bg-navy-900 hover:bg-navy-800 text-white text-xs sm:text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm cursor-pointer"
        >
          + Add New Lead
        </button>
      </div>

      {/* CRM KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Total Active Leads
          </div>
          <div className="text-2xl font-display font-extrabold text-navy-900 mt-1">
            {activeLeads.length}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Hot Leads
          </div>
          <div className="text-2xl font-display font-extrabold text-rose-600 mt-1">
            {hotLeads.length}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Est. Pipeline Value
          </div>
          <div className="text-2xl font-display font-extrabold text-sky-700 mt-1">
            {formatUsd(pipelineUsd)}
          </div>
          <div className="text-[11px] text-slate-400">
            ≈ {formatPhp(pipelineUsd, roe)}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-card">
          <div className="text-xs font-semibold text-slate-500 uppercase">
            Conversion Rate
          </div>
          <div className="text-2xl font-display font-extrabold text-emerald-600 mt-1">
            {convRate}%
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lead name, voyage, email..."
            className="flex-1 min-w-[180px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-sky-500"
          />
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none"
          >
            <option value="all">All Sources</option>
            {['Website', 'Facebook Ads', 'Travel Agent', 'Referral', 'Walk-in'].map(
              (s) => (
                <option key={s}>{s}</option>
              )
            )}
          </select>
          <select
            value={repFilter}
            onChange={(e) => setRepFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none"
          >
            <option value="all">All Reps</option>
            {reps.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-semibold">
          <button
            onClick={() => setCrmView('kanban')}
            className={`px-3 py-1 rounded-lg cursor-pointer ${
              crmView === 'kanban'
                ? 'bg-white text-navy-900 shadow-xs'
                : 'text-slate-500'
            }`}
          >
            Kanban Board
          </button>
          <button
            onClick={() => setCrmView('table')}
            className={`px-3 py-1 rounded-lg cursor-pointer ${
              crmView === 'table'
                ? 'bg-white text-navy-900 shadow-xs'
                : 'text-slate-500'
            }`}
          >
            Table View
          </button>
        </div>
      </div>

      {crmView === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-3">
          {CRM_STAGES.map((stage) => {
            const items = filtered.filter((l) => l.stage === stage);
            const stageSum = items.reduce((s, l) => s + l.est_value_usd, 0);
            return (
              <div
                key={stage}
                className="w-72 shrink-0 bg-slate-100/80 rounded-2xl p-3 border border-slate-200/70 flex flex-col max-h-[65vh]"
              >
                <div className="flex items-center justify-between px-1 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-display font-bold text-navy-900">
                      {stage}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-white text-[10px] font-bold text-slate-600 border border-slate-200">
                      {items.length}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {formatUsd(stageSum)}
                  </span>
                </div>
                <div className="space-y-2.5 overflow-y-auto pr-0.5">
                  {items.length === 0 ? (
                    <div className="text-center py-6 text-[11px] text-slate-400 border border-dashed border-slate-300 rounded-xl">
                      No leads
                    </div>
                  ) : (
                    items.map((l) => (
                      <div
                        key={l.id}
                        onClick={() => setSelectedLeadId(l.id)}
                        className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-xs hover:shadow-md hover:border-sky-300 transition cursor-pointer space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-xs text-navy-900 leading-snug">
                            {l.name}
                          </div>
                          <StatusBadge status={l.temp} />
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {l.voyage} · <strong>{l.pax} pax</strong>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                            {l.source}
                          </span>
                          <span className="font-bold text-navy-900">
                            {formatMoney(l.est_value_usd, currencyMode, roe)}
                          </span>
                        </div>
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                          <span>
                            Rep:{' '}
                            <strong className="text-slate-600">
                              {l.assigned_rep}
                            </strong>
                          </span>
                          <span>Follow-up: {l.next_follow_up}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Lead</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Target Voyage &amp; Pax</th>
                  <th className="py-3 px-4 text-right">Est. Value</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4">Temp</th>
                  <th className="py-3 px-4">Assigned Rep</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => setSelectedLeadId(l.id)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-navy-900">{l.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {l.email} · {l.phone}
                      </div>
                    </td>
                    <td className="py-3 px-4">{l.source}</td>
                    <td className="py-3 px-4">
                      {l.voyage} ({l.pax} pax)
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-navy-900">
                      {formatMoney(l.est_value_usd, currencyMode, roe)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={l.stage} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={l.temp} />
                    </td>
                    <td className="py-3 px-4 text-slate-600">{l.assigned_rep}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Lead Slide-Over Drawer */}
      <Drawer
        open={Boolean(selectedLead)}
        onClose={() => setSelectedLeadId(null)}
      >
        {selectedLead && (
          <div className="flex flex-col h-full">
            <div className="p-5 bg-navy-900 text-white flex items-start justify-between shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[11px] font-bold">
                    {selectedLead.id} · {selectedLead.source}
                  </span>
                  <StatusBadge status={selectedLead.temp} />
                </div>
                <h2 className="text-lg font-display font-bold mt-1.5">
                  {selectedLead.name}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  {selectedLead.email} · {selectedLead.phone}
                </p>
              </div>
              <button
                onClick={() => setSelectedLeadId(null)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                <div>
                  <span className="text-slate-500 block">Target Voyage</span>
                  <strong className="text-navy-900">{selectedLead.voyage}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Est. Value &amp; Pax</span>
                  <strong className="text-navy-900">
                    {formatUsd(selectedLead.est_value_usd)} ({selectedLead.pax} pax)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">
                    Pipeline Stage
                  </span>
                  <select
                    value={selectedLead.stage}
                    onChange={(e) =>
                      handleStageChange(selectedLead.id, e.target.value)
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold text-navy-900"
                  >
                    {CRM_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">
                    Next Follow-up
                  </span>
                  <strong className="text-navy-900">
                    {selectedLead.next_follow_up} · Rep: {selectedLead.assigned_rep}
                  </strong>
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="font-bold uppercase tracking-wider text-slate-500">
                  Follow-up Notes &amp; Call Logs
                </h3>
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    required
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add call log or follow-up note..."
                    className="flex-1 px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-navy-900 text-white rounded-xl font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </form>
                <div className="space-y-2">
                  {selectedLead.notes?.map((n) => (
                    <div
                      key={n.id}
                      className="p-3 bg-slate-50 rounded-xl border border-slate-200/60"
                    >
                      <div className="text-[10px] font-bold text-slate-400">
                        {n.date} · {n.author}
                      </div>
                      <div className="text-slate-700 mt-0.5">{n.text}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs text-slate-500">
                Ready to confirm reservation?
              </span>
              {selectedLead.stage !== 'Converted' ? (
                <button
                  onClick={() => handleConvert(selectedLead.id)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  ★ Convert to Booking
                </button>
              ) : (
                <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200">
                  ✓ Already Converted{' '}
                  {selectedLead.converted_booking_code
                    ? `(${selectedLead.converted_booking_code})`
                    : ''}
                </span>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Add Lead Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)}>
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-navy-900">
            Add New CRM Lead
          </h3>
          <button
            onClick={() => setAddOpen(false)}
            className="text-slate-400 cursor-pointer"
          >
            ✕
          </button>
        </div>
        <form onSubmit={handleAddLead} className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Lead / Client Name
            </label>
            <input
              required
              value={nlName}
              onChange={(e) => setNlName(e.target.value)}
              placeholder="e.g. Carlos & Sofia Mendoza"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={nlEmail}
                onChange={(e) => setNlEmail(e.target.value)}
                placeholder="client@email.com"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Phone
              </label>
              <input
                required
                value={nlPhone}
                onChange={(e) => setNlPhone(e.target.value)}
                placeholder="+63 917 ..."
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Source
              </label>
              <select
                value={nlSource}
                onChange={(e) => setNlSource(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option>Website</option>
                <option>Facebook Ads</option>
                <option>Travel Agent</option>
                <option>Referral</option>
                <option>Walk-in</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Temperature
              </label>
              <select
                value={nlTemp}
                onChange={(e) => setNlTemp(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option>Hot</option>
                <option>Warm</option>
                <option>Cold</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Target Sheet / Voyage
              </label>
              <select
                value={nlSheet}
                onChange={(e) => setNlSheet(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                {sheets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.voyage} · {s.ship}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Assigned Rep
              </label>
              <select
                value={nlRep}
                onChange={(e) => setNlRep(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option>Booking 1</option>
                <option>Booking 2</option>
                <option>Booking 3</option>
                <option>Booking 4</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Pax Count
              </label>
              <input
                type="number"
                min="1"
                required
                value={nlPax}
                onChange={(e) => setNlPax(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Est. Value (USD)
              </label>
              <input
                type="number"
                min="100"
                required
                value={nlVal}
                onChange={(e) => setNlVal(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-navy-900 text-white font-semibold cursor-pointer"
            >
              Create Lead
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
