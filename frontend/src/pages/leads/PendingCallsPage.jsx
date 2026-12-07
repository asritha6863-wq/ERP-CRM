import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PhoneCall, Phone, Filter, Plus, X, Search, RefreshCw } from 'lucide-react';
import api from '../../services/api.js';
import useLeads, { EMPTY_FILTERS } from '../../hooks/useLeads.js';
import useLookups from '../../hooks/useLookups.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import Pagination from '../../components/ui/Pagination.jsx';

const INPUT = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400';

const localDay = (d = new Date()) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in the user's timezone
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return localDay(d); };
const fullName = (l) => `${l.firstName || ''} ${l.lastName || ''}`.trim();

// Why a lead is on the list
function reasonOf(lead, today) {
  const due = lead.followUpDate ? String(lead.followUpDate).slice(0, 10) : '';
  if (!due)          return { label: 'Not contacted', cls: 'bg-gray-100 text-gray-600' };
  if (due < today)   return { label: `Overdue · ${due}`, cls: 'bg-red-50 text-red-600' };
  return { label: 'Due today', cls: 'bg-amber-50 text-amber-700' };
}

export default function PendingCallsPage() {
  const { user }    = useAuth();
  const { openTab } = useTabs();
  const navigate    = useNavigate();
  const { lookups } = useLookups();
  const {
    data, total, pages, page, setPage, search, setSearch,
    filters, applyFilters, clearFilters, loading, error, limit, refetch,
  } = useLeads('', 'pendingCalls');

  const today = localDay();
  const [draft, setDraft]       = useState({ ...EMPTY_FILTERS, ...filters });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [logging, setLogging]   = useState(null);   // lead being called
  const [adding, setAdding]     = useState(false);

  useEffect(() => { setDraft({ ...EMPTY_FILTERS, ...filters }); }, [filters]);
  const setD = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const openLead = (l) => {
    const path = `/leads/${l.id}`;
    openTab({ id: `lead-${l.id}`, label: fullName(l), path });
    navigate(path);
  };

  const dateRangeBad = draft.followUpFrom && draft.followUpTo && draft.followUpFrom > draft.followUpTo;

  return (
    <div className="p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-600 flex items-center justify-center shrink-0">
            <PhoneCall className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">Pending Calls</h1>
            <p className="text-xs text-gray-400 mt-0.5">Follow-ups due today or overdue, and leads nobody has contacted yet</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none min-w-[10rem]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or phone…"
              className="pl-9 pr-3 py-2 rounded-lg border border-gray-200 text-sm w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-brand-400" />
          </div>
          <button onClick={() => setFiltersOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm ${
              filtersOpen ? 'bg-indigo-50 border-indigo-300 text-indigo-600' : 'border-gray-200 hover:bg-gray-50 text-gray-600'
            }`}>
            <Filter className="w-4 h-4" /> Filters
          </button>
          <button onClick={refetch} className="p-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-500" title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
          <button onClick={() => setAdding(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium">
            <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Add Pending Call</span><span className="sm:hidden">Add</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      {filtersOpen && (
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <Label text="Area">
              <select value={draft.area} onChange={setD('area')} className={INPUT}>
                <option value="">All Areas</option>
                {lookups.areas.filter((a) => a.isActive !== false).map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
              </select>
            </Label>
            <Label text="Follow-up From Date">
              <input type="date" value={draft.followUpFrom} onChange={setD('followUpFrom')} className={INPUT} />
            </Label>
            <Label text="Follow-up To Date">
              <input type="date" value={draft.followUpTo} onChange={setD('followUpTo')} className={INPUT} min={draft.followUpFrom || undefined} />
            </Label>
            {user?.role !== 'SALES' && (
              <Label text="Assigned To">
                <select value={draft.assignedToId} onChange={setD('assignedToId')} className={INPUT}>
                  <option value="">All Staff</option>
                  {lookups.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Label>
            )}
          </div>
          {dateRangeBad && <p className="mt-2 text-xs text-red-600">"From" date must be on or before the "To" date.</p>}
          {(draft.followUpFrom || draft.followUpTo) && (
            <p className="mt-2 text-xs text-gray-400">A follow-up date filter hides leads that have no follow-up date ("Not contacted").</p>
          )}
          <div className="flex items-center gap-3 mt-4">
            <button disabled={dateRangeBad} onClick={() => applyFilters(draft)}
              className="px-8 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-50">Apply</button>
            <button onClick={() => { setDraft({ ...EMPTY_FILTERS }); clearFilters(); }}
              className="px-5 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Clear</button>
          </div>
        </div>
      )}

      {error && <div className="rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3">{error}</div>}

      {/* List */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 text-sm text-gray-600">
          <span className="font-semibold text-gray-900">{total.toLocaleString('en-IN')}</span> pending call{total === 1 ? '' : 's'}
        </div>
        {/* Phones: one card per lead */}
        <ul className="md:hidden divide-y divide-gray-100">
          {loading && data.length === 0 && <li className="px-4 py-10 text-center text-sm text-gray-400">Loading…</li>}
          {!loading && data.length === 0 && <li className="px-4 py-10 text-center text-sm text-gray-400">No pending calls</li>}
          {data.map((l) => {
            const r = reasonOf(l, today);
            return (
              <li key={l.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <button onClick={() => openLead(l)} className="min-w-0 text-left">
                    <p className="font-semibold text-gray-900 truncate">{fullName(l)}</p>
                    <p className="text-xs text-gray-500 truncate">
                      #{l.leadNo}{l.area ? ` · ${l.area}` : ''}{l.assignedTo?.name ? ` · ${l.assignedTo.name}` : ''}
                    </p>
                  </button>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${r.cls}`}>{r.label}</span>
                </div>
                <div className="flex gap-2 mt-2.5">
                  {l.phone ? (
                    <a href={`tel:${l.phone}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-sm font-semibold">
                      <Phone className="w-4 h-4" /> {l.phone}
                    </a>
                  ) : (
                    <span className="flex-1 py-2.5 text-center rounded-lg bg-gray-50 text-gray-400 text-sm">No phone</span>
                  )}
                  <button onClick={() => setLogging(l)}
                    className="flex-1 py-2.5 rounded-lg bg-brand-600 text-white text-sm font-semibold">Log Call</button>
                </div>
              </li>
            );
          })}
        </ul>

        {/* Tablets and desktop: table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
              <tr>
                <th className="text-left px-4 py-2.5">Lead</th>
                <th className="text-left px-4 py-2.5">Customer</th>
                <th className="text-left px-4 py-2.5">Phone</th>
                <th className="text-left px-4 py-2.5">Area</th>
                <th className="text-left px-4 py-2.5">Assigned To</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-right px-4 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && data.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
              )}
              {!loading && data.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No pending calls</td></tr>
              )}
              {data.map((l) => {
                const r = reasonOf(l, today);
                return (
                  <tr key={l.id} className="hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-mono text-xs text-gray-500">#{l.leadNo}</td>
                    <td className="px-4 py-2.5">
                      <button onClick={() => openLead(l)} className="font-medium text-gray-900 hover:text-brand-600 text-left">{fullName(l)}</button>
                    </td>
                    <td className="px-4 py-2.5">
                      {l.phone
                        ? <a href={`tel:${l.phone}`} className="inline-flex items-center gap-1.5 text-emerald-700 hover:underline"><Phone className="w-3.5 h-3.5" />{l.phone}</a>
                        : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-gray-600">{l.area || '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600">{l.assignedTo?.name || <span className="text-gray-400">Unassigned</span>}</td>
                    <td className="px-4 py-2.5"><span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${r.cls}`}>{r.label}</span></td>
                    <td className="px-4 py-2.5 text-right">
                      <button onClick={() => setLogging(l)}
                        className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold">Log Call</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-gray-100">
          <Pagination page={page} pages={pages} total={total} limit={limit} onPage={setPage} />
        </div>
      </div>

      {logging && <LogCallModal lead={logging} onClose={() => setLogging(null)} onDone={() => { setLogging(null); refetch(); }} />}
      {adding  && <AddPendingCallModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); refetch(); }} />}
    </div>
  );
}

function Label({ text, children }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-gray-600 mb-1.5">{text}</span>
      {children}
    </label>
  );
}

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4">
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-gray-100">
          <h2 className="text-base font-bold text-gray-900">{title}</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-5 space-y-4">{children}</div>
      </div>
    </div>
  );
}

const OUTCOMES = ['Answered', 'Not answered', 'Busy', 'Switched off', 'Call back later', 'Wrong number'];

// Records the call on the lead's activity log and sets the next follow-up date.
// Both steps move the lead off the pending list until the new date arrives.
function LogCallModal({ lead, onClose, onDone }) {
  const [outcome, setOutcome] = useState('Answered');
  const [notes, setNotes]     = useState('');
  const [next, setNext]       = useState(tomorrow());
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState('');

  const save = async () => {
    if (!next) return setError('Choose the next follow-up date');
    if (next <= localDay()) return setError('Next follow-up date must be after today');
    if (outcome === 'Answered' && !notes.trim()) return setError('Add a short note about the conversation');
    setSaving(true); setError('');
    try {
      await api.post(`/leads/${lead.id}/activities`, {
        type: 'CALL',
        description: [outcome, notes.trim()].filter(Boolean).join(' — '),
      });
      await api.put(`/leads/${lead.id}`, { followUpDate: next });
      onDone();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save the call');
      setSaving(false);
    }
  };

  return (
    <Modal title={`Log call · ${fullName(lead)}`} onClose={onClose}>
      {error && <div className="bg-red-50 text-red-600 text-sm rounded-lg px-3 py-2 border border-red-200">{error}</div>}
      <Label text="Outcome">
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className={INPUT}>
          {OUTCOMES.map((o) => <option key={o}>{o}</option>)}
        </select>
      </Label>
      <Label text={`Notes${outcome === 'Answered' ? ' *' : ''}`}>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={500}
          className={`${INPUT} resize-none`} placeholder="What did the customer say?" />
      </Label>
      <Label text="Next Follow-up Date *">
        <input type="date" value={next} min={tomorrow()} onChange={(e) => setNext(e.target.value)} className={INPUT} />
      </Label>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
        <button onClick={save} disabled={saving}
          className="px-5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-60">
          {saving ? 'Saving…' : 'Save Call'}
        </button>
      </div>
    </Modal>
  );
}

// Puts an existing lead on the pending list by giving it a follow-up date (today or a past date).
function AddPendingCallModal({ onClose, onDone }) {
  const [query, setQuery]     = useState('');
  const [results, setResults] = useState([]);
  const [picked, setPicked]   = useState(null);
  const [date, setDate]       = useState(localDay());
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState('');

  // Debounced lead search by name or phone
  useEffect(() => {
    if (picked || query.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => {
      api.get('/leads', { params: { search: query.trim(), open: 'true', limit: 8 } })
        .then((r) => setResults(r.data.data || []))
        .catch(() => setError('Could not search leads'));
    }, 300);
    return () => clearTimeout(t);
  }, [query, picked]);

  const save = async () => {
    if (!picked) return setError('Select a lead');
    if (!date)   return setError('Choose a follow-up date');
    setSaving(true); setError('');
    try {
      await api.put(`/leads/${picked.id}`, { followUpDate: date });
      onDone();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not add the call');
      setSaving(false);
    }
  };

  return (
    <Modal title="Add Pending Call" onClose={onClose}>
      {error && <div className="bg-red-50 text-red-600 text-sm rounded-lg px-3 py-2 border border-red-200">{error}</div>}
      <Label text="Lead *">
        {picked ? (
          <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <span>{fullName(picked)}{picked.phone ? ` · ${picked.phone}` : ''}</span>
            <button onClick={() => { setPicked(null); setQuery(''); }} className="text-xs text-brand-600 font-semibold">Change</button>
          </div>
        ) : (
          <div>
            <input value={query} onChange={(e) => setQuery(e.target.value)} className={INPUT} placeholder="Type a name or phone number…" autoFocus />
            {results.length > 0 && (
              <ul className="mt-1 border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-48 overflow-y-auto">
                {results.map((l) => (
                  <li key={l.id}>
                    <button onClick={() => setPicked(l)} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50">
                      {fullName(l)} <span className="text-gray-400">{l.phone ? `· ${l.phone}` : ''}{l.area ? ` · ${l.area}` : ''}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Label>
      <Label text="Call On *">
        <input type="date" value={date} max={localDay()} onChange={(e) => setDate(e.target.value)} className={INPUT} />
        <span className="block mt-1 text-[11px] text-gray-400">Today or an earlier date puts the lead on the list now. Use the lead form for future follow-ups.</span>
      </Label>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
        <button onClick={save} disabled={saving}
          className="px-5 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-60">
          {saving ? 'Adding…' : 'Add to List'}
        </button>
      </div>
    </Modal>
  );
}
