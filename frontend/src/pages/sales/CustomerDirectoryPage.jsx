import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, User, Building2, ShieldCheck, Phone, Mail, MapPin, Pencil, Clock, Activity, Plus, Search, LayoutGrid, List, X } from 'lucide-react';
import api from '../../services/api.js';
import { useTabs } from '../../context/TabContext.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert } from '../finance/financeUi.jsx';
import { errText, IN, inr } from '../inventory/skuKit.jsx';
import { CustomerWizard, Tag, STATUS_TONE, STATUS_LABEL } from './salesKit.jsx';

const TABS = [['', 'All Customers', Users, 'all'], ['B2C', 'Retail (B2C)', User, 'b2c'], ['B2B', 'Business (B2B)', Building2, 'b2b'], ['GST', 'GST Verified', ShieldCheck, 'gst']];

function History({ customer, onClose }) {
  const [data, setData] = useState(null);
  useEffect(() => { api.get(`/sales/customers/${customer.id}`).then((r) => setData(r.data)).catch(() => setData({ sales: [] })); }, [customer.id]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-md h-full bg-white shadow-2xl flex flex-col" role="dialog" aria-modal="true" aria-label="Purchase history">
        <div className="flex items-start justify-between px-5 py-4 border-b border-gray-100"><div><h2 className="text-lg font-bold text-gray-900">{customer.name}</h2><p className="text-xs text-gray-500">{customer.phone} · purchase history</p></div><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto p-5 space-y-2">
          {!data ? <p className="text-sm text-gray-400">Loading…</p> : !data.sales.length ? <p className="text-sm text-gray-400">No bills yet.</p> : data.sales.map((s) => (
            <div key={s.id} className="rounded-xl border border-gray-100 p-3 text-xs flex items-center justify-between"><span><b className="font-mono">{s.invoiceNo || s.estimateNo}</b><span className="block text-gray-400">{s.date}</span></span>
              <span className="text-right"><Tag tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Tag><b className="block mt-1 font-mono">{inr(s.total)}</b>{s.balance > 0 && <span className="text-amber-600">Due {inr(s.balance)}</span>}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CustomerDirectoryPage() {
  const navigate = useNavigate();
  const { openTab } = useTabs();
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState('cards');
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { api.get('/sales/customers', { params: { type: type || undefined, search: search || undefined, page } }).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load customers'))); }, [type, search, page, reload]);
  const open360 = (c) => { openTab({ id: `customer-${c.id}`, label: c.name, path: `/customers/${c.id}` }); navigate(`/customers/${c.id}`); };
  const s = data?.summary;
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <span className="w-10 h-10 rounded-xl bg-gray-900 text-white flex items-center justify-center"><Users className="w-5 h-5" /></span>
        <div className="mr-auto"><h1 className="text-lg font-bold text-gray-900">Customer Directory</h1><p className="text-xs text-gray-500">Customers for billing, with GST details and purchase history</p></div>
        <div className="relative w-72"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, GST…" className={`${IN} pl-9`} aria-label="Search customers" /></div>
        <div className="flex rounded-lg border border-gray-200 p-0.5">{[['cards', LayoutGrid], ['table', List]].map(([v, I]) => <button key={v} onClick={() => setView(v)} aria-label={`${v} view`} aria-pressed={view === v} className={`w-8 h-8 rounded-md flex items-center justify-center ${view === v ? 'bg-gray-900 text-white' : 'text-gray-500'}`}><I className="w-4 h-4" /></button>)}</div>
        <button onClick={() => setEditing({})} className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"><Plus className="w-4 h-4" /> New Customer</button>
      </div>
      <div className="flex flex-wrap gap-2">{TABS.map(([v, l, I, k]) => <button key={l} onClick={() => { setType(v); setPage(1); }} aria-pressed={type === v} className={`flex items-center gap-1.5 h-9 px-3 rounded-full border text-xs font-semibold ${type === v ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-200 text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l} <span className={`rounded-full px-1.5 text-[10px] ${type === v ? 'bg-white/20' : 'bg-gray-100'}`}>{s?.[k] ?? 0}</span></button>)}</div>
      {error && <Alert>{error}</Alert>}{msg && <Alert tone="green">{msg}</Alert>}
      {!data ? <p className="text-sm text-gray-400">Loading…</p> : !rows.length ? <div className="bg-white rounded-2xl shadow-soft py-14 text-center text-sm text-gray-400">No customers {search ? 'match this search' : 'yet'}.</div> : view === 'cards' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">{rows.map((c) => (
          <div key={c.id} className="bg-white rounded-2xl shadow-soft p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2"><span className="flex items-center gap-2.5 min-w-0"><span className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center font-bold">{c.name[0]?.toUpperCase()}</span>
              <span className="min-w-0"><span className="block font-bold text-gray-900 truncate uppercase">{c.title ? `${c.title} ` : ''}{c.name}</span><span className="flex gap-1"><Tag tone={c.partyType === 'B2B' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : undefined}>{c.partyType}</Tag>{c.gstVerified && <Tag tone="bg-emerald-50 text-emerald-700 border-emerald-200">GST</Tag>}</span></span></span>
              <button onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`} className="text-gray-400 hover:text-gray-700"><Pencil className="w-4 h-4" /></button></div>
            <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-2.5 space-y-1 text-[11px] text-gray-600">
              <p className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-gray-400" /> {c.phone || '—'}</p>
              <p className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-gray-400" /> {c.email || <i className="text-gray-400">No email</i>}</p>
              <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" /> <span className="truncate">{[c.address, c.city, c.district, c.state, c.pincode].filter(Boolean).join(', ') || <i className="text-gray-400">No address</i>}</span></p>
              {c.gstin && <p className="font-mono text-emerald-700">{c.gstin}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2 mt-auto"><button onClick={() => setHistory(c)} className="flex items-center justify-center gap-1 h-9 rounded-lg bg-gray-100 text-xs font-semibold text-gray-700"><Clock className="w-3.5 h-3.5" /> History</button>
              <button onClick={() => open360(c)} className="flex items-center justify-center gap-1 h-9 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold"><Activity className="w-3.5 h-3.5" /> 360 View</button></div>
          </div>
        ))}</div>
      ) : (
        <div className="bg-white rounded-2xl shadow-soft overflow-x-auto"><table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Customer', 'Type', 'Phone', 'Email', 'GSTIN', 'City / State', ''].map((h) => <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
          <tbody>{rows.map((c) => <tr key={c.id} className="border-b border-gray-50"><td className="px-3 py-2 font-semibold uppercase">{c.title ? `${c.title} ` : ''}{c.name}</td><td className="px-3 py-2"><Tag>{c.partyType}</Tag></td><td className="px-3 py-2 font-mono">{c.phone}</td><td className="px-3 py-2">{c.email || '—'}</td>
            <td className="px-3 py-2 font-mono text-emerald-700">{c.gstin || '—'}</td><td className="px-3 py-2">{[c.city, c.state].filter(Boolean).join(', ') || '—'}</td>
            <td className="px-3 py-2"><span className="flex justify-end gap-1.5"><button onClick={() => setHistory(c)} className="h-8 px-2 rounded-lg border border-gray-200 font-semibold">History</button><button onClick={() => open360(c)} className="h-8 px-2 rounded-lg border border-brand-200 text-brand-600 font-semibold">360</button><button onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`} className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center"><Pencil className="w-3.5 h-3.5" /></button></span></td></tr>)}</tbody></table></div>
      )}
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={48} onPage={setPage} />}
      {editing && <CustomerWizard customer={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={(c) => { setEditing(null); setMsg(`${c.name} saved.`); setReload((n) => n + 1); }} />}
      {history && <History customer={history} onClose={() => setHistory(null)} />}
    </div>
  );
}
