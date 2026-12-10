import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Activity, Landmark, CreditCard, Percent, Layers, IndianRupee, FileText, Scale, Search, Plus, Pencil, Trash2, X, Save, Eye, EyeOff, Zap, History,
  LayoutGrid, List, Download, Upload, FileSpreadsheet, CheckCircle2, MapPin, Building2, ArrowLeftRight, Coins, BadgeCheck,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert } from '../finance/financeUi.jsx';
import { errText, IN, LB, inr, dt, PageHead } from '../inventory/skuKit.jsx';

const Chip = ({ children, tone = 'bg-gray-100 text-gray-700 border-gray-200' }) => <span className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${tone}`}>{children}</span>;
const Status = ({ on }) => <Chip tone={on ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'}>{on ? 'Active' : 'Inactive'}</Chip>;
const sel = IN.replace('w-full ', '');

// Dropdown data a screen needs; loaded once per screen
const LOOKUPS = {
  branches: () => api.get('/masters/branches', { params: { limit: 100 } }).then((r) => r.data.data || []),
  companies: () => api.get('/masters/companies', { params: { limit: 100 } }).then((r) => r.data.data || []),
  accounts: () => api.get('/finance/accounts', { params: { active: 'true' } }).then((r) => r.data || []),
  categories: () => api.get('/masters/categories', { params: { limit: 200 } }).then((r) => r.data.data || []),
  purities: () => api.get('/masters/purities', { params: { limit: 200 } }).then((r) => r.data.data || []),
  products: () => api.get('/products', { params: { limit: 100 } }).then((r) => r.data.data || []),
  productCategories: () => api.get('/masters/product-categories', { params: { limit: 200 } }).then((r) => r.data.data || []),
  brands: () => api.get('/masters/brands', { params: { limit: 200 } }).then((r) => r.data.data || []),
  collections: () => api.get('/masters/collections', { params: { limit: 200 } }).then((r) => r.data.data || []),
  models: () => api.get('/design-models', { params: { limit: 100, status: 'active' } }).then((r) => r.data.data || []),
  organizations: () => api.get('/org/organizations', { params: { limit: 100 } }).then((r) => r.data.data || []),
  orgCompanies: () => api.get('/org/companies', { params: { limit: 200 } }).then((r) => r.data.data || []),
  gstRegs: () => api.get('/org/gst', { params: { limit: 200 } }).then((r) => r.data.data || []),
  orgBranches: () => api.get('/org/branches', { params: { limit: 200 } }).then((r) => r.data.data || []),
  states: () => api.get('/org/states', { params: { limit: 200 } }).then((r) => r.data.data || []),
  banks: () => api.get('/fin-masters/banks', { params: { limit: 100 } }).then((r) => r.data.data || []),
  stoneTypes: () => api.get('/stones/attributes', { params: { kind: 'TYPE' } }).then((r) => r.data || []),
  stones: () => api.get('/stones', { params: { limit: 100 } }).then((r) => r.data.data || []),
};
export function useLookups(keys) {
  const [l, setL] = useState(() => Object.fromEntries(keys.map((k) => [k, []])));
  const sig = keys.join(',');
  useEffect(() => {
    const ks = sig ? sig.split(',') : [];
    Promise.all(ks.map((k) => LOOKUPS[k]().catch(() => []))).then((vals) => setL(Object.fromEntries(ks.map((k, i) => [k, vals[i]]))));
  }, [sig]);
  return l;
}
const opts = (rows, label = (x) => x.name) => (rows || []).map((x) => [x.id, label(x)]);

// ── Metal Rates ──────────────────────────────────────────

const METALS = [['GOLD', 'Gold (AU)'], ['SILVER', 'Silver (AG)'], ['PLATINUM', 'Platinum (PT)']];
const METAL_TONE = { GOLD: 'bg-amber-50 text-amber-700 border-amber-200', SILVER: 'bg-gray-100 text-gray-600 border-gray-200', PLATINUM: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
const EMPTY_RATE = { metal: 'GOLD', purityId: '', ratePerGram: '', showInFooter: true, branchIds: [] };

export function MetalRatesPage() {
  const L = useLookups(['branches', 'purities']);
  const [branchId, setBranchId] = useState('');
  const [tab, setTab] = useState('board');
  const [view, setView] = useState('grid');
  const [data, setData] = useState(null);
  const [log, setLog] = useState(null);
  const [logPage, setLogPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [f, setF] = useState(EMPTY_RATE);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!branchId && L.branches.length) { setBranchId(L.branches[0].id); setF((x) => ({ ...x, branchIds: x.branchIds.length ? x.branchIds : [L.branches[0].id] })); } }, [L.branches]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (branchId) api.get('/fin-masters/metal-rates', { params: { branchId } }).then((r) => setData(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load rates') })); }, [branchId, reload]);
  useEffect(() => { if (tab === 'log') api.get('/fin-masters/metal-rates/log', { params: { branchId: branchId || undefined, page: logPage } }).then((r) => setLog(r.data)).catch(() => setLog({ data: [], pages: 1 })); }, [tab, branchId, logPage, reload]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const toggleBranch = (id) => setF((x) => ({ ...x, branchIds: x.branchIds.includes(id) ? x.branchIds.filter((b) => b !== id) : [...x.branchIds, id] }));
  const save = async () => {
    setMsg(null);
    if (!f.purityId) return setMsg({ tone: 'red', text: 'Choose the purity' });
    if (!(Number(f.ratePerGram) > 0)) return setMsg({ tone: 'red', text: 'Enter the rate per gram' });
    if (!f.branchIds.length) return setMsg({ tone: 'red', text: 'Choose at least one branch' });
    setBusy(true);
    try {
      const { data: r } = await api.post('/fin-masters/metal-rates', f);
      setMsg({ tone: 'green', text: `Rate saved for ${r.saved} branch${r.saved === 1 ? '' : 'es'}.` });
      setF((x) => ({ ...x, ratePerGram: '' })); setReload((n) => n + 1);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the rate') }); } finally { setBusy(false); }
  };
  const edit = (r) => { setF({ metal: r.metal, purityId: r.purityId, ratePerGram: String(r.ratePerGram), showInFooter: r.showInFooter, branchIds: [r.branchId] }); setMsg(null); };
  const footer = async (r) => { try { await api.patch(`/fin-masters/metal-rates/${r.id}/footer`, { showInFooter: !r.showInFooter }); setReload((n) => n + 1); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not update') }); } };
  const s = data?.summary;
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Activity} title="Market Metal Rates" badge="Branch Scoped" subtitle="Configure and broadcast branch-specific daily market bullion rates" onRefresh={() => setReload((n) => n + 1)} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Total Rates', s?.total, Layers, 'text-gray-900', 'bg-gray-50 text-gray-500'], ['Active in Footer', s?.footer, Eye, 'text-emerald-600', 'bg-emerald-50 text-emerald-600'], ['Hidden from Footer', s?.hidden, EyeOff, 'text-amber-600', 'bg-amber-50 text-amber-600'],
          ['Gold / Silver', s ? `${s.gold} / ${s.silver}` : undefined, Zap, 'text-gray-900', 'bg-indigo-50 text-indigo-600']].map(([l, v, I, c, t]) => (
          <div key={l} className="bg-white rounded-2xl shadow-soft p-4 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{l}</p><p className={`text-2xl font-bold font-mono ${c}`}>{v ?? '…'}</p></div><span className={`w-10 h-10 rounded-xl flex items-center justify-center ${t}`}><I className="w-5 h-5" /></span></div>
        ))}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-[20rem_1fr] gap-4 items-start">
        <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
          <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><span className="w-2 h-4 rounded bg-brand-500" /> Update Market Rate</p><span className="text-[10px] uppercase text-gray-400">Manual entry</span></div>
          <label className="block"><span className={LB}>Metal Category</span><select value={f.metal} onChange={(e) => set('metal', e.target.value)} className={IN}>{METALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="block"><span className={LB}>Purity Specification</span><select value={f.purityId} onChange={(e) => set('purityId', e.target.value)} className={IN}><option value="">{L.purities.length ? 'Select purity' : 'Add purities in Purity Master'}</option>{L.purities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="block"><span className={LB}>Rate per Gram (₹)</span><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">₹</span><input value={f.ratePerGram} onChange={(e) => set('ratePerGram', e.target.value)} inputMode="decimal" placeholder="0.00" className={`${IN} pl-7 font-mono`} /></div></label>
          <label className="block"><span className={LB}>Footer Display</span><select value={f.showInFooter ? '1' : '0'} onChange={(e) => set('showInFooter', e.target.value === '1')} className={IN}><option value="1">Active (shown in footer ticker)</option><option value="0">Hidden</option></select></label>
          <div><span className={LB}>Target Branches <span className="text-brand-600 normal-case">{f.branchIds.length} selected</span></span>
            <div className="max-h-36 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-50">
              {L.branches.map((b) => <label key={b.id} className="flex items-center gap-2 px-3 py-2 text-xs cursor-pointer"><input type="checkbox" className="accent-brand-500" checked={f.branchIds.includes(b.id)} onChange={() => toggleBranch(b.id)} /><MapPin className="w-3.5 h-3.5 text-gray-400" /> {b.name}</label>)}
            </div>
            <button type="button" onClick={() => setF((x) => ({ ...x, branchIds: x.branchIds.length === L.branches.length ? [] : L.branches.map((b) => b.id) }))} className="mt-1 text-[11px] font-semibold text-brand-600">{f.branchIds.length === L.branches.length ? 'Clear all' : 'Select all branches'}</button>
          </div>
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <button onClick={save} disabled={busy} className="w-full flex items-center justify-center gap-1.5 h-11 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save & Broadcast Rate'}</button>
        </div>
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">{[['board', 'Active Rates Board', Zap], ['log', 'Rate Audit Log', History]].map(([v, l, I]) => <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} className={`flex items-center gap-1.5 h-8 px-4 rounded-full text-xs font-semibold ${tab === v ? 'bg-gray-900 text-white' : 'text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l}</button>)}</div>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={`${sel} w-64 ml-auto`} aria-label="Branch shown">{L.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
            {tab === 'board' && <div className="flex rounded-lg border border-gray-200 bg-white p-0.5">{[['grid', LayoutGrid], ['table', List]].map(([v, I]) => <button key={v} onClick={() => setView(v)} aria-label={`${v} view`} aria-pressed={view === v} className={`w-8 h-8 rounded-md flex items-center justify-center ${view === v ? 'bg-gray-900 text-white' : 'text-gray-500'}`}><I className="w-4 h-4" /></button>)}</div>}
          </div>
          {tab === 'board' && (!data ? <p className="text-sm text-gray-400">Loading…</p> : !rows.length ? <div className="bg-white rounded-2xl shadow-soft py-12 text-center text-sm text-gray-400">No rates for this branch yet. Enter one on the left.</div>
            : view === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {rows.map((r) => (
                  <div key={r.id} className="bg-white rounded-2xl shadow-soft p-4">
                    <div className="flex items-center justify-between"><Chip tone={METAL_TONE[r.metal]}>{r.metal}</Chip>
                      <span className="flex gap-1"><button onClick={() => edit(r)} className="flex items-center gap-1 rounded-md border border-gray-200 px-2 py-0.5 text-[10px] font-semibold"><Pencil className="w-3 h-3" /> EDIT</button>
                        <button onClick={() => footer(r)} title={r.showInFooter ? 'Hide from footer' : 'Show in footer'} className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${r.showInFooter ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-gray-200 text-gray-400'}`}>{r.showInFooter ? '● ACTIVE' : 'HIDDEN'}</button></span></div>
                    <div className="mt-3 flex items-end justify-between"><p className="text-lg font-bold text-gray-900">{r.purity}</p><p className="text-[10px] uppercase text-gray-400">Rate per gram</p></div>
                    <p className="text-2xl font-bold font-mono text-gray-900">{inr(r.ratePerGram)}</p>
                    <div className="mt-3 pt-2 border-t border-gray-50 flex justify-between text-[10px] text-gray-400"><span>Updated {dt(r.updatedAt)}{r.updatedBy ? ` · ${r.updatedBy}` : ''}</span>{r.showInFooter && <span className="text-emerald-600">● Footer Live</span>}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white rounded-2xl shadow-soft overflow-x-auto"><table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Metal', 'Purity', 'Rate / g', 'Footer', 'Updated', ''].map((h) => <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500">{h}</th>)}</tr></thead>
                <tbody>{rows.map((r) => <tr key={r.id} className="border-b border-gray-50"><td className="px-3 py-2"><Chip tone={METAL_TONE[r.metal]}>{r.metal}</Chip></td><td className="px-3 py-2 font-semibold">{r.purity}</td><td className="px-3 py-2 font-mono">{inr(r.ratePerGram)}</td>
                  <td className="px-3 py-2"><button onClick={() => footer(r)} className="text-[11px] font-semibold text-brand-600">{r.showInFooter ? 'Shown' : 'Hidden'}</button></td><td className="px-3 py-2 text-gray-500">{dt(r.updatedAt)}</td><td className="px-3 py-2"><button onClick={() => edit(r)} aria-label="Edit"><Pencil className="w-4 h-4 text-gray-500" /></button></td></tr>)}</tbody></table></div>
            ))}
          {tab === 'log' && (
            <div className="bg-white rounded-2xl shadow-soft overflow-x-auto"><table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Date & Time', 'Branch', 'Metal', 'Purity', 'Old Rate', 'New Rate', 'Footer', 'By'].map((h) => <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500">{h}</th>)}</tr></thead>
              <tbody>{!log && <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">Loading…</td></tr>}{log && !log.data.length && <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">No rate changes yet.</td></tr>}
                {log?.data.map((r) => <tr key={r.id} className="border-b border-gray-50"><td className="px-3 py-2 whitespace-nowrap">{dt(r.updatedAt)}</td><td className="px-3 py-2">{r.branch}</td><td className="px-3 py-2"><Chip tone={METAL_TONE[r.metal]}>{r.metal}</Chip></td><td className="px-3 py-2 font-semibold">{r.purity}</td>
                  <td className="px-3 py-2 font-mono text-gray-500">{r.oldRate === null ? '—' : inr(r.oldRate)}</td><td className="px-3 py-2 font-mono font-semibold">{inr(r.ratePerGram)}</td><td className="px-3 py-2">{r.showInFooter ? 'Shown' : 'Hidden'}</td><td className="px-3 py-2">{r.updatedBy || '—'}</td></tr>)}</tbody></table>
              {log?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={logPage} pages={log.pages} total={log.total} limit={50} onPage={setLogPage} /></div>}</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Config-driven master screen ──────────────────────────

/**
 * cfg: { entity, icon, title, badge, subtitle, addLabel, searchHint, lookups, columns: [[header, render(row, L), align?]],
 *        form: { title, wide?, sections: [{ title?, fields }], defaults, note?(f) }, filters?: [{ k, all, options(L) }],
 *        stats?: (summary) => [[label, value, icon, tone]], exportCsv?, importer?, seed?, noDelete?, numbered? }
 * field: { k, label, type: text|number|select|multi|check|textarea|date|derived, options(L, f)?, empty?, required?, placeholder?, span?, mono?, upper?, hint?, show(f)?, clears? }
 * cfg.toggle adds an Enable / Disable action (PATCH :id/active); cfg.onAdd / cfg.onEdit(row) replace the built-in form
 */
export function ConfigMaster({ cfg }) {
  const base = cfg.base || '/fin-masters';
  const [view, setView] = useState(cfg.card ? cfg.defaultView || 'cards' : 'table');
  const L = useLookups(cfg.lookups || []);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(null);
  const [importing, setImporting] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const params = useMemo(() => ({ search: search || undefined, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) }), [search, filters]);
  useEffect(() => { api.get(`${base}/${cfg.entity}`, { params: { ...params, page } }).then((r) => setData(r.data)).catch((e) => { setMsg({ tone: 'red', text: errText(e, 'Could not load') }); setData({ data: [], total: 0, pages: 1 }); }); }, [base, cfg.entity, params, page, reload]);
  const again = useCallback(() => setReload((n) => n + 1), []);
  const open = async (row) => {
    if (!row) return cfg.onAdd ? cfg.onAdd() : setEditing({});
    try { const { data: full } = await api.get(`${base}/${cfg.entity}/${row.id}`); if (cfg.onEdit) cfg.onEdit(full); else setEditing(full); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not open') }); }
  };
  const remove = async (row) => {
    if (!window.confirm('Delete this entry?')) return;
    setMsg(null);
    try { await api.delete(`${base}/${cfg.entity}/${row.id}`); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not delete') }); }
  };
  const flip = async (row) => {
    setMsg(null);
    try { await api.patch(`${base}/${cfg.entity}/${row.id}/active`, { isActive: !row.isActive }); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not update') }); }
  };
  const exportCsv = async () => {
    const { data: all } = await api.get(`${base}/${cfg.entity}`, { params: { ...params, export: 'true', limit: 5000 } });
    const ws = XLSX.utils.aoa_to_sheet([cfg.exportCsv.head, ...all.data.map((r) => cfg.exportCsv.row(r))]);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([XLSX.utils.sheet_to_csv(ws)], { type: 'text/csv;charset=utf-8' })); a.download = `${cfg.entity}-${new Date().toLocaleDateString('en-CA')}.csv`; a.click();
  };
  const rows = data?.data || [];
  const cols = cfg.columns.length + 1 + (cfg.numbered ? 1 : 0);
  const stats = cfg.stats && data?.summary ? cfg.stats(data.summary) : null;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={cfg.icon} title={cfg.title} badge={cfg.badge} subtitle={cfg.subtitle} onRefresh={again}>
        {cfg.card && <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">{[['cards', 'Cards', LayoutGrid], ['table', 'Table', List]].map(([v, l, I]) => <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`flex items-center gap-1 h-8 px-3 rounded-full text-xs font-semibold ${view === v ? 'bg-gray-900 text-white' : 'text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l}</button>)}</div>}
        {cfg.exportCsv && <button onClick={exportCsv} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700"><Download className="w-4 h-4" /> Export CSV</button>}
        {cfg.importer && <button onClick={() => setImporting(true)} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700"><Upload className="w-4 h-4" /> Excel Import</button>}
        <button onClick={() => open(null)} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide"><Plus className="w-4 h-4" /> {cfg.addLabel}</button>
      </PageHead>
      {cfg.banner}
      {stats && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{stats.map(([l, v, I, t]) => (
        <div key={l} className="bg-white rounded-2xl shadow-soft p-4 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{l}</p><p className="text-2xl font-bold font-mono text-gray-900">{v}</p></div><span className={`w-10 h-10 rounded-xl flex items-center justify-center ${t}`}><I className="w-5 h-5" /></span></div>
      ))}</div>}
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={cfg.searchHint} className={`${IN} pl-9`} aria-label="Search" /></div>
        {(cfg.filters || []).map((fl) => (
          <select key={fl.k} value={filters[fl.k] || ''} onChange={(e) => { setFilters((x) => ({ ...x, [fl.k]: e.target.value })); setPage(1); }} className={`${sel} w-48`} aria-label={fl.all}>
            <option value="">{fl.all}</option>{fl.options(L).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ))}
        {cfg.filters?.length > 0 && Object.values(filters).some(Boolean) && <button onClick={() => setFilters({})} className="h-10 px-3 rounded-lg border border-gray-200 text-xs font-semibold">Reset</button>}
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {view === 'cards' && cfg.card && (
        !data ? <p className="text-sm text-gray-400">Loading…</p> : !rows.length ? <div className="bg-white rounded-2xl shadow-soft py-12 text-center text-sm text-gray-400">{search ? 'Nothing matches' : `No ${cfg.plural} found`}</div> : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{rows.map((r) => <div key={r.id} className="bg-white rounded-2xl shadow-soft overflow-hidden"><div className="h-1 bg-gradient-to-r from-brand-400 to-sky-400" /><div className="p-4">{cfg.card(r, () => open(r))}</div></div>)}</div>
        )
      )}
      {view === 'table' && <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr>
            {cfg.numbered && <th className="px-3 py-2.5 text-left text-[10px] font-bold uppercase text-gray-500">#</th>}
            {cfg.columns.map(([h, , a]) => <th key={h} className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left'}`}>{h}</th>)}
            <th className="px-3 py-2.5 text-right text-[10px] font-bold uppercase text-gray-500">Actions</th>
          </tr></thead>
          <tbody>
            {!data && <tr><td colSpan={cols} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && (
              <tr><td colSpan={cols} className="px-4 py-12 text-center">
                <Layers className="w-6 h-6 mx-auto text-gray-300 mb-2" /><p className="text-sm font-medium text-gray-700">{search || Object.values(filters).some(Boolean) ? 'Nothing matches' : `No ${cfg.plural} found`}</p>
                {!search && cfg.seed && <button onClick={async () => { try { const { data: r } = await api.post(cfg.seed.url); setMsg({ tone: 'green', text: `${r.added} added.` }); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not add') }); } }}
                  className="mt-3 h-9 px-4 rounded-lg border border-gray-200 text-xs font-semibold">{cfg.seed.label}</button>}
              </td></tr>
            )}
            {rows.map((r, i) => (
              <tr key={r.id} className="border-b border-gray-50 text-xs hover:bg-gray-50/60">
                {cfg.numbered && <td className="px-3 py-2.5 text-gray-400">{(page - 1) * 50 + i + 1}</td>}
                {cfg.columns.map(([h, render, a]) => <td key={h} className={`px-3 py-2.5 ${a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : ''}`}>{render(r, L)}</td>)}
                <td className="px-3 py-2.5"><div className="flex justify-end gap-1.5">
                  {cfg.toggle && <button onClick={() => flip(r)} aria-label={r.isActive ? 'Disable' : 'Enable'} title={r.isActive ? 'Disable' : 'Enable'} className={`h-8 px-2.5 rounded-lg border text-[10px] font-bold uppercase ${r.isActive ? 'border-amber-200 text-amber-700 hover:bg-amber-50' : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'}`}>{r.isActive ? 'Disable' : 'Enable'}</button>}
                  <button onClick={() => open(r)} aria-label="Edit" className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><Pencil className="w-3.5 h-3.5" /></button>
                  {!cfg.noDelete && <button onClick={() => remove(r)} aria-label="Delete" className="w-8 h-8 rounded-lg border border-red-100 flex items-center justify-center text-red-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>}
      {editing && <FormDialog cfg={cfg} row={editing} L={L} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); again(); }} />}
      {importing && <ImportDialog cfg={cfg.importer} onClose={() => setImporting(false)} onDone={again} />}
    </div>
  );
}

function FormDialog({ cfg, row, L, onClose, onSaved }) {
  const isNew = !row.id;
  const fields = cfg.form.sections.flatMap((s) => s.fields);
  const defaults = typeof cfg.form.defaults === 'function' ? cfg.form.defaults(L) : cfg.form.defaults;
  const [f, setF] = useState(() => Object.fromEntries(fields.filter((x) => x.k).map((x) => [x.k, row[x.k] ?? defaults?.[x.k] ?? (x.type === 'check' ? (x.default ?? true) : x.type === 'multi' ? [] : '')])));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const byKey = Object.fromEntries(fields.filter((x) => x.k).map((x) => [x.k, x]));
  // x.clears: fields emptied when this one changes (e.g. the scope list when the scope type changes)
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v, ...Object.fromEntries((byKey[k]?.clears || []).map((c) => [c, byKey[c]?.type === 'multi' ? [] : ''])) })); setError(''); };
  const shown = (x) => !x.show || x.show(f);
  const save = async (e) => {
    e.preventDefault();
    const miss = fields.find((x) => x.k && x.required && shown(x) && (f[x.k] === '' || f[x.k] === null || f[x.k] === undefined));
    if (miss) return setError(`${miss.label} is required`);
    setBusy(true);
    const base = cfg.base || '/fin-masters';
    try { if (isNew) await api.post(`${base}/${cfg.entity}`, f); else await api.put(`${base}/${cfg.entity}/${row.id}`, f); onSaved(); }
    catch (err) { setError(errText(err, 'Could not save')); setBusy(false); }
  };
  const control = (x) => {
    if (!shown(x)) return null;
    const common = { 'aria-label': x.label };
    if (x.type === 'derived') return <div key={x.label} className={x.span || ''}><span className="block mb-1.5 text-xs font-medium text-gray-600">{x.label}</span><p className="h-10 flex items-center px-3 rounded-lg bg-gray-50 border border-gray-100 font-mono text-sm text-gray-700">{x.value(f, L) || '—'}</p></div>;
    if (x.type === 'check') return <label key={x.k} className={`flex items-center gap-2 text-sm text-gray-700 ${x.span || 'col-span-full'}`}><input type="checkbox" checked={!!f[x.k]} onChange={(e) => set(x.k, e.target.checked)} className="w-4 h-4 accent-gray-900" /> {x.label}</label>;
    const opt = x.options ? x.options(L, f) : [];
    return (
      <label key={x.k} className={`block ${x.span || ''}`}>
        <span className="block mb-1.5 text-xs font-medium text-gray-600">{x.label} {x.required && <span className="text-red-500">*</span>}</span>
        {x.type === 'select' ? <select {...common} value={f[x.k] ?? ''} onChange={(e) => set(x.k, e.target.value)} disabled={x.disabled?.(f)} className={IN}>{x.empty !== false && <option value="">{x.empty || `Select ${x.label}`}</option>}{opt.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          : x.type === 'multi' ? <div className="max-h-28 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-50">{opt.length ? opt.map(([v, l]) => <label key={v} className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer"><input type="checkbox" className="accent-brand-500" checked={(f[x.k] || []).includes(v)} onChange={() => set(x.k, (f[x.k] || []).includes(v) ? f[x.k].filter((y) => y !== v) : [...(f[x.k] || []), v])} /> {l}</label>) : <p className="px-3 py-2 text-xs text-gray-400">None</p>}</div>
          : x.type === 'textarea' ? <textarea {...common} value={f[x.k] ?? ''} onChange={(e) => set(x.k, e.target.value)} rows={2} placeholder={x.placeholder} className={`${IN} h-auto py-2 resize-none`} />
          : x.type === 'date' ? <input {...common} type="date" value={f[x.k] ?? ''} onChange={(e) => set(x.k, e.target.value)} className={IN} />
          : <input {...common} value={f[x.k] ?? ''} onChange={(e) => set(x.k, x.upper ? e.target.value.toUpperCase() : e.target.value)} inputMode={x.type === 'number' ? 'decimal' : undefined} placeholder={x.placeholder} className={`${IN} ${x.mono ? 'font-mono' : ''} ${x.type === 'number' ? 'text-right' : ''}`} />}
        {x.hint && <span className="block mt-1 text-[11px] text-gray-400">{x.hint}</span>}
      </label>
    );
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={save} className={`bg-white rounded-2xl shadow-2xl w-full ${cfg.form.wide ? 'max-w-4xl' : 'max-w-lg'} max-h-[92vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={cfg.form.title}>
        <div className="flex items-start justify-between px-6 pt-5 pb-3 bg-gray-50 rounded-t-2xl border-b border-gray-100"><div><h2 className="text-lg font-bold text-gray-900">{isNew ? cfg.form.title : cfg.form.title.replace(/^(Add New|Add|New|Create)/, 'Edit')}</h2>{cfg.form.subtitle && <p className="text-xs text-gray-500">{cfg.form.subtitle}</p>}</div>
          <button type="button" onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {error && <Alert>{error}</Alert>}
          {cfg.form.sections.map((s, i) => (
            <div key={i} className={s.title ? 'rounded-xl border border-gray-200 p-4' : ''}>
              {s.title && <p className="mb-3 text-xs font-bold uppercase tracking-wider text-gray-700">{s.title}</p>}
              <div className={`grid gap-3 ${s.cols || 'grid-cols-1 sm:grid-cols-2'}`}>{s.fields.map(control)}</div>
            </div>
          ))}
          {cfg.form.note?.(f, L)}
        </div>
        <div className="flex justify-end gap-2 px-6 py-3 border-t border-gray-100">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button>
          <button disabled={busy} className="h-10 px-5 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-60">{busy ? 'Saving…' : isNew ? cfg.form.submit : 'Save Changes'}</button>
        </div>
      </form>
    </div>
  );
}

function ImportDialog({ cfg, onClose, onDone }) {
  const [rows, setRows] = useState(null);
  const [name, setName] = useState('');
  const [check, setCheck] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const template = () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cfg.cols, cfg.sample]), 'Sheet1'); XLSX.writeFile(wb, cfg.file); };
  const read = async (file) => {
    setError(''); setCheck(null); setResult(null);
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const json = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      if (!json.length) return setError('The file has no rows');
      setRows(json); setName(file.name); setBusy(true);
      setCheck((await api.post(cfg.url, { rows: json })).data);
    } catch (e) { setError(errText(e, 'Could not read the file')); } finally { setBusy(false); }
  };
  const commit = async () => { setBusy(true); try { setResult((await api.post(`${cfg.url}?commit=true`, { rows })).data); onDone(); } catch (e) { setError(errText(e, 'Import failed')); } finally { setBusy(false); } };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col" role="dialog" aria-modal="true" aria-label="Import">
        <div className="flex items-center justify-between px-6 pt-5 pb-3"><h2 className="text-lg font-bold">{cfg.title}</h2><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-6 pb-4 space-y-3">
          <p className="text-xs text-gray-600">{cfg.help} Columns: <span className="font-mono text-[11px]">{cfg.cols.join(', ')}</span>.</p>
          <button onClick={template} className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-gray-200 text-xs font-semibold"><FileSpreadsheet className="w-4 h-4" /> Download template</button>
          <label className="block rounded-xl border-2 border-dashed border-gray-200 p-6 text-center cursor-pointer hover:border-brand-300"><Upload className="w-6 h-6 mx-auto text-gray-400 mb-1" /><span className="text-sm text-gray-700">{name || 'Choose a .xlsx or .csv file'}</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} /></label>
          {busy && <p className="text-xs text-gray-500">Working…</p>}
          {error && <Alert>{error}</Alert>}
          {check && !result && <><Alert tone={check.errors.length ? 'amber' : 'green'}>{check.valid} of {check.total} rows are ready{check.errors.length ? `; ${check.errors.length} have problems and will be skipped` : ''}.</Alert>
            {check.errors.length > 0 && <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-100 text-xs">{check.errors.map((e) => <p key={e.row} className="px-3 py-1.5 border-b border-gray-50"><b>Row {e.row}</b>: <span className="text-red-600">{e.error}</span></p>)}</div>}</>}
          {result && <Alert tone="green"><CheckCircle2 className="inline w-4 h-4 mr-1" />{result.created} imported{result.errors.length ? `, ${result.errors.length} skipped` : ''}.</Alert>}
        </div>
        <div className="flex justify-end gap-2 px-6 py-3 border-t border-gray-100">
          <button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">{result ? 'Close' : 'Cancel'}</button>
          {!result && <button onClick={commit} disabled={busy || !check?.valid} className="h-10 px-5 rounded-lg bg-gray-900 text-white text-sm font-semibold disabled:opacity-50">Import {check?.valid || 0} Row(s)</button>}
        </div>
      </div>
    </div>
  );
}

// ── The seven masters ────────────────────────────────────

const PAY = [['CASH', 'Cash'], ['CARD', 'Card'], ['UPI', 'UPI'], ['BANK', 'Bank'], ['CHEQUE', 'Cheque'], ['CREDIT', 'Credit'], ['CONVERT_TO_ADVANCE', 'Convert to Advance'], ['CONVERT_TO_BALANCE', 'Convert to Balance']];
const PLAN = { NORMAL: ['Normal Advance', 'bg-sky-50 text-sky-700 border-sky-200', 'Customers deposit an advance against a future jewellery purchase. The gold-rate benefit is limited to the weight the cash actually covers; a larger target weight does not increase the rate benefit.'],
  OFFER: ['Offer Advance', 'bg-emerald-50 text-emerald-700 border-emerald-200', 'A promotional advance: within the advance % range the customer gets the offer for the plan duration.'],
  OLD_GOLD: ['Old Gold', 'bg-amber-50 text-amber-700 border-amber-200', 'Old gold handed in is kept as an advance against a later purchase instead of being paid out.'],
  SALES_RETURN: ['Sales Return', 'bg-violet-50 text-violet-700 border-violet-200', 'The value of returned jewellery is kept as an advance for a later purchase.'] };
const MC = { PER_GRAM: 'Per Gram (₹/g)', PERCENT: 'Percent (%)', FIXED: 'Fixed per Piece (₹)' };
const mcText = (r) => (r.mcType === 'PERCENT' ? `${r.mcValue}%` : r.mcType === 'PER_GRAM' ? `₹${r.mcValue}/g` : `₹${r.mcValue}/pc`);
const BB_MODE = { CASH_PURCHASE: 'Cash Purchase', EXCHANGE: 'Exchange' };
const VAL = [['PREVAILING', 'Percentage of Prevailing Rate / Value'], ['INVOICE', 'Percentage of Invoice Value']];
const g3 = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(3));
const ledgerOpts = (groups) => (L) => opts(L.accounts.filter((a) => !groups || groups.includes(a.group)));

const BANK = {
  entity: 'banks', icon: Landmark, title: 'Bank Master', badge: 'Company-Owned', subtitle: 'Company-owned bank accounts, bank branches and showroom default banks', plural: 'bank accounts',
  addLabel: 'Add Bank Account', searchHint: 'Search by bank name, IFSC, account or bank branch…', lookups: ['companies', 'branches'], numbered: true,
  filters: [{ k: 'companyId', all: 'All Companies', options: (L) => opts(L.companies) }, { k: 'status', all: 'All Status', options: () => [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']] }],
  columns: [
    ['Bank Name', (r) => <><span className="block font-semibold text-gray-900">{r.bankName}</span><span className="text-[10px] text-gray-400">Ledger: {r.ledger}{r.ledgerCode ? ` [${r.ledgerCode}]` : ''}</span></>],
    ['A/C Number', (r) => <span className="font-mono">{r.accountNo || '—'}</span>], ['IFSC Code', (r) => <span className="font-mono">{r.ifsc || '—'}</span>], ['Bank Branch Name', (r) => r.bankBranch || '—'],
    ['Company / Legal Entity', (r) => <Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200"><Building2 className="inline w-3 h-3 mr-1" />{r.company}</Chip>],
    ['ERP Branch Default', (r) => (r.defaultForBranch ? <Chip tone="bg-brand-50 text-brand-700 border-brand-200">{r.defaultForBranch}</Chip> : <i className="text-gray-400">Company-wide (no default)</i>)],
    ['Status', (r) => <Status on={r.isActive} />],
  ],
  form: { title: 'Add New Bank Account', subtitle: 'Bank accounts are owned by legal entities (companies). A ledger is created under Bank Accounts in Finance.', submit: 'Create Bank Account', sections: [{ cols: 'grid-cols-1 sm:grid-cols-2', fields: [
    { k: 'companyId', label: 'Company / Legal Entity', type: 'select', required: true, empty: '-- Select owning company --', options: (L) => opts(L.companies), span: 'sm:col-span-2' },
    { k: 'bankName', label: 'Bank Name', required: true, placeholder: 'e.g. HDFC Bank, State Bank of India', span: 'sm:col-span-2' },
    { k: 'accountNo', label: 'Account Number', placeholder: '123456789012', mono: true, span: 'sm:col-span-2' },
    { k: 'ifsc', label: 'IFSC Code', placeholder: 'HDFC0001234', mono: true, upper: true },
    { k: 'bankBranch', label: 'Bank Branch Name', placeholder: 'e.g. Nadakkavu, Mavoor Road', hint: 'Branch of the bank' },
    { k: 'defaultForBranchId', label: 'Default Bank for ERP Branch (Optional)', type: 'select', empty: 'None / company-wide', options: (L, f) => opts(L.branches.filter((b) => !f.companyId || !b.companyId || b.companyId === f.companyId)), span: 'sm:col-span-2', hint: 'The default settlement bank for a showroom' },
    { k: 'address', label: 'Bank Address', type: 'textarea', placeholder: 'Full address of the bank branch…', span: 'sm:col-span-2' },
    { k: 'isActive', label: 'Active (available for payments)', type: 'check' },
  ] }] },
};

const PAYMENT = {
  entity: 'payment-methods', icon: CreditCard, title: 'Payment Method Master', badge: 'Payments', subtitle: 'Cash, card, UPI and bank settlement methods with their accounting ledgers', plural: 'payment methods',
  addLabel: 'Add Method', searchHint: 'Search by method name, short code or type…', lookups: ['accounts'], numbered: true, noDelete: true,
  seed: { url: '/fin-masters/payment-methods/defaults', label: 'Add the standard 8 methods' },
  columns: [['Method Name', (r) => <b className="text-gray-900">{r.name}</b>], ['Code', (r) => <span className="font-mono">{r.code}</span>], ['Type', (r) => <Chip>{r.type}</Chip>],
    ['Linked Ledger (COA)', (r) => (r.ledger ? <b>{r.ledger}</b> : <i className="text-gray-400">No ledger linked (default)</i>)], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add New Payment Method', submit: 'Create Method', sections: [{ fields: [
    { k: 'name', label: 'Method Name', required: true, placeholder: 'e.g. UPI / GooglePay' }, { k: 'code', label: 'Code (Short, Unique)', placeholder: 'e.g. GPAY', upper: true, mono: true, hint: 'Leave blank to make one from the name' },
    { k: 'type', label: 'Type', type: 'select', required: true, empty: false, options: () => PAY }, { k: 'ledgerAccountId', label: 'Linked Ledger (Accounts)', type: 'select', empty: '-- No ledger linked (uses default) --', options: ledgerOpts(['CASH_IN_HAND', 'BANK_ACCOUNTS', 'CURRENT_ASSETS', 'SUNDRY_DEBTORS']) },
    { k: 'isActive', label: 'Active Status', type: 'check' },
  ] }], defaults: { type: 'CASH' } },
};

const TDS = {
  entity: 'tds', icon: Percent, title: 'TDS Master', badge: 'Taxation', subtitle: 'Tax deduction sections, threshold limits and PAN / non-PAN rates', plural: 'TDS rules',
  addLabel: 'Add TDS Rule', searchHint: 'Search by section code or nature of payment…', lookups: ['accounts'], numbered: true,
  columns: [['Section', (r) => <b className="font-mono text-gray-900">{r.section}</b>], ['Nature of Payment', (r) => r.nature || '—'], ['Single Limit', (r) => (r.singleLimit === null ? '—' : inr(r.singleLimit)), 'right'],
    ['Aggr. Limit', (r) => (r.aggregateLimit === null ? '—' : inr(r.aggregateLimit)), 'right'], ['Rate (PAN)', (r) => `${r.ratePan}%`, 'right'], ['Rate (No PAN)', (r) => `${r.rateNoPan}%`, 'right'],
    ['Posting Ledger', (r) => r.ledger || <i className="text-gray-400">TDS Payable</i>], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add New TDS Rule', submit: 'Create Rule', sections: [{ fields: [
    { k: 'section', label: 'Section Code', required: true, placeholder: 'e.g. 194C, 194J', upper: true, mono: true }, { k: 'nature', label: 'Nature of Payment', placeholder: 'e.g. Contractors, Professional' },
    { k: 'singleLimit', label: 'Single Limit (₹)', type: 'number', placeholder: '30000' }, { k: 'aggregateLimit', label: 'Aggr. Limit (₹)', type: 'number', placeholder: '100000' },
    { k: 'ratePan', label: 'Rate with PAN (%)', type: 'number', required: true, placeholder: '1.00' }, { k: 'rateNoPan', label: 'Rate without PAN (%)', type: 'number', required: true, placeholder: '20.00' },
    { k: 'ledgerAccountId', label: 'Posting Ledger', type: 'select', empty: 'Default: TDS Payable', options: ledgerOpts(['DUTIES_TAXES', 'CURRENT_LIABILITIES']), span: 'sm:col-span-2', hint: 'TDS amounts are credited to this ledger.' },
    { k: 'isActive', label: 'Active Status', type: 'check' },
  ] }] },
};

const ADVANCE = {
  entity: 'advance-plans', icon: Layers, title: 'Advance Plan Master', badge: 'Savings Scheme', subtitle: 'Customer order advance booking percentage slabs and maturity duration', plural: 'advance plans',
  addLabel: 'Add New', searchHint: 'Search advance plans…', lookups: ['branches'],
  exportCsv: { head: ['Plan Name', 'Plan Type', 'Branches', 'Advance From %', 'Advance To %', 'Days', 'Status'], row: (r) => [r.name, PLAN[r.type][0], r.branches.join('; ') || 'Global', r.advanceFrom, r.advanceTo, r.days, r.isActive ? 'Active' : 'Inactive'] },
  columns: [['Plan Name', (r) => <b className="text-gray-900">{r.name}</b>], ['Plan Type', (r) => <Chip tone={PLAN[r.type][1]}>{PLAN[r.type][0]}</Chip>],
    ['Branch', (r) => (r.branches.length ? <span className="flex flex-wrap gap-1">{r.branches.map((b) => <Chip key={b} tone="bg-indigo-50 text-indigo-700 border-indigo-200">{b}</Chip>)}</span> : <Chip>Global</Chip>)],
    ['Advance From', (r) => <span className="font-mono">{r.advanceFrom}%</span>, 'center'], ['Advance To', (r) => <span className="font-mono">{r.advanceTo}%</span>, 'center'], ['Days', (r) => <span className="font-mono">{r.days} Days</span>, 'center'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'New Advance Plan', submit: 'Create Plan', sections: [{ cols: 'grid-cols-1 sm:grid-cols-2', fields: [
    { k: 'name', label: 'Plan Name', required: true, placeholder: 'e.g. Festival Advance' }, { k: 'type', label: 'Plan Type', type: 'select', required: true, empty: false, options: () => Object.entries(PLAN).map(([v, [l]]) => [v, l]) },
  ] }, { cols: 'grid-cols-1', fields: [{ k: 'branchIds', label: 'Branches (optional, none = all branches)', type: 'multi', options: (L) => opts(L.branches) }] },
  { cols: 'grid-cols-3', fields: [{ k: 'advanceFrom', label: 'Advance From (%)', type: 'number', required: true, placeholder: 'e.g. 10' }, { k: 'advanceTo', label: 'Advance To (%)', type: 'number', required: true, placeholder: 'e.g. 100' },
    { k: 'days', label: 'Duration (Days)', type: 'number', required: true, placeholder: 'e.g. 30' }, { k: 'isActive', label: 'Active', type: 'check' }] }],
  defaults: { type: 'NORMAL' }, note: (f) => <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800"><b>{PLAN[f.type || 'NORMAL'][0]} policy.</b> {PLAN[f.type || 'NORMAL'][2]}</div> },
};

const CHARGES = {
  entity: 'other-charges', icon: IndianRupee, title: 'Other Charges Master', badge: 'Fees & Charges', subtitle: 'Additional line charges: labour, certification and other invoice additions', plural: 'charges',
  addLabel: 'Add Charge', searchHint: 'Search by charge name or HSN/SAC code…',
  columns: [['Charge Name', (r) => <b className="text-gray-900">{r.name}</b>], ['GST %', (r) => <span className="font-mono">{r.gstRate.toFixed(2)}%</span>, 'center'], ['Default Rate', (r) => <span className="font-mono">{inr(r.defaultRate)}</span>, 'right'],
    ['HSN / SAC Code', (r) => <span className="font-mono">{r.hsn || '—'}</span>], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add Other Charge', submit: 'Create Charge', sections: [{ fields: [
    { k: 'name', label: 'Charge Name', required: true, placeholder: 'e.g. Labour Charges, Certification, Hallmarking', span: 'sm:col-span-2' },
    { k: 'gstRate', label: 'GST Percentage (%)', type: 'select', empty: false, options: () => [0, 0.25, 3, 5, 12, 18, 28].map((v) => [String(v), `${v}%`]) }, { k: 'defaultRate', label: 'Default Rate (₹)', type: 'number', placeholder: '0.00' },
    { k: 'hsn', label: 'HSN / SAC Code', placeholder: 'e.g. 998892', mono: true, span: 'sm:col-span-2' }, { k: 'isActive', label: 'Active Status', type: 'check' },
  ] }], defaults: { gstRate: '18' } },
};

const MAKING = {
  entity: 'making-charges', icon: FileText, title: 'Making Charges Agreement', badge: 'Labour Rates', subtitle: 'Customised making charges by branch, product and weight range', plural: 'agreements',
  addLabel: 'Add Agreement', searchHint: 'Search product, model or branch…', lookups: ['branches', 'categories', 'purities', 'products', 'productCategories', 'brands', 'collections', 'models'],
  filters: [{ k: 'branchId', all: 'All Branches', options: (L) => [['GLOBAL', 'Global / All'], ...opts(L.branches)] }, { k: 'status', all: 'All Status', options: () => [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']] },
    { k: 'purityId', all: 'All Purities', options: (L) => opts(L.purities) }, { k: 'mcType', all: 'All MC Types', options: () => Object.entries(MC) }],
  importer: { url: '/fin-masters/making-charges/import', title: 'Making Charges Excel Import', file: 'making-charges-template.xlsx', help: 'One agreement per row; names must match the masters (model = design code). Leave a column empty, or write "Any", for any value.',
    cols: ['branch', 'category', 'purity', 'product', 'productCategory', 'subBrand', 'collection', 'model', 'wtFrom', 'wtTo', 'mcType', 'mcValue'], sample: ['Global', 'GOLD', '22K', 'WAIST CHAIN', 'KERALA', 'GENERIC', 'REGULAR', '', 16.001, 120, 'percent', 8.8] },
  columns: [
    ['Branch', (r) => r.branch || 'Global / All'],
    ['Target Criteria', (r) => <span className="flex flex-wrap gap-1 max-w-lg">{[['Category', r.category], ['Purity', r.purity], ['Product', r.product], ['Product Category', r.productCategory], ['Sub Brand', r.subBrand], ['Collection', r.collection], ['Model', r.model]]
      .filter(([, v]) => v).map(([k, v]) => <span key={k} className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] text-gray-600">{k}: <b className="text-gray-900">{v}</b></span>)}</span>],
    ['Weight Range', (r) => <span className="font-mono">{g3(r.wtFrom)}g – {g3(r.wtTo)}g</span>, 'center'], ['Making Charge', (r) => <Chip tone="bg-sky-50 text-sky-700 border-sky-200">{mcText(r)}</Chip>, 'center'], ['Status', (r) => <Status on={r.isActive} />],
  ],
  form: { title: 'New Making Charges Agreement', subtitle: 'Define target criteria and customised making rates', submit: 'Save Agreement', wide: true, sections: [
    { title: 'Agreement Target Scope', cols: 'grid-cols-2 md:grid-cols-4', fields: [{ k: 'branchId', label: 'Branch', type: 'select', empty: 'Global / all branches', options: (L) => opts(L.branches) },
      { k: 'categoryId', label: 'Category', type: 'select', empty: 'Any Category', options: (L) => opts(L.categories) }, { k: 'purityId', label: 'Purity', type: 'select', required: true, options: (L) => opts(L.purities) },
      { k: 'productId', label: 'Product Name', type: 'select', empty: 'Any Product', options: (L, f) => opts(L.products.filter((p) => !f.categoryId || p.categoryId === f.categoryId)) }] },
    { title: 'Product Characteristics (Optional)', cols: 'grid-cols-2 md:grid-cols-4', fields: [{ k: 'productCategoryId', label: 'Product Category', type: 'select', empty: 'Any Product Category', options: (L) => opts(L.productCategories) },
      { k: 'subBrandId', label: 'Sub Brand', type: 'select', empty: 'Any Sub Brand', options: (L) => opts(L.brands) }, { k: 'collectionId', label: 'Collection', type: 'select', empty: 'Any Collection', options: (L) => opts(L.collections) },
      { k: 'modelId', label: 'Model / Design', type: 'select', empty: 'Any Model', options: (L) => opts(L.models, (m) => `${m.designCode} · ${m.name}`) }] },
    { title: 'Weight Rules & Making Rates', cols: 'grid-cols-2 md:grid-cols-4', fields: [{ k: 'wtFrom', label: 'WT From (g)', type: 'number', required: true, placeholder: '0.000' }, { k: 'wtTo', label: 'WT To (g)', type: 'number', required: true, placeholder: '0.000' },
      { k: 'mcType', label: 'MC Type', type: 'select', required: true, empty: false, options: () => Object.entries(MC) }, { k: 'mcValue', label: 'MC Value', type: 'number', required: true, placeholder: '0.00' }, { k: 'isActive', label: 'Active', type: 'check' }] },
  ], defaults: { mcType: 'PER_GRAM' } },
};

const BUYBACK = {
  entity: 'buyback', icon: Scale, title: 'Buy Back Policy Master', badge: 'Retail', subtitle: 'Retail buy back rules for metal and stones by branch, category and origin (own vs other metal)', plural: 'buy back rules',
  addLabel: 'Add Buy Back Rule', searchHint: 'Search category, branch…', lookups: ['branches', 'categories'], noDelete: false,
  stats: (s) => [['Total Rules', s.total, Layers, 'bg-sky-50 text-sky-600'], ['Own Metal Rules', s.own, ArrowLeftRight, 'bg-emerald-50 text-emerald-600'], ['Other Metal Rules', s.other, Coins, 'bg-amber-50 text-amber-600'], ['Active Rules', s.active, BadgeCheck, 'bg-indigo-50 text-indigo-600']],
  filters: [{ k: 'branchId', all: 'All Branches', options: (L) => opts(L.branches) }, { k: 'categoryId', all: 'All Categories', options: (L) => opts(L.categories) },
    { k: 'metalOrigin', all: 'All Metal Origins', options: () => [['OWN', 'Own Metal'], ['OTHER', 'Other Metal']] }, { k: 'mode', all: 'All Transaction Types', options: () => Object.entries(BB_MODE) }],
  columns: [['Branch', (r) => <b className="text-gray-900">{r.branch || 'All Branches'}</b>], ['Category', (r) => <b>{r.category || 'All'}</b>],
    ['Metal Origin', (r) => (r.metalOrigin ? <Chip tone={r.metalOrigin === 'OWN' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}>{r.metalOrigin === 'OWN' ? 'Own Metal' : 'Other Metal'}</Chip> : 'All')],
    ['Mode', (r) => (r.mode ? <Chip tone="bg-violet-50 text-violet-700 border-violet-200">{BB_MODE[r.mode]}</Chip> : 'All')],
    ['Metal Valuation', (r) => <><b className="block">{r.metalPct}%</b><span className="text-[10px] text-gray-400">{r.metalValuation === 'INVOICE' ? 'Invoice value' : 'Prevailing rate'}</span></>],
    ['Stone Valuation', (r) => <><b className="block">{r.stonePct}%</b><span className="text-[10px] text-gray-400">{r.stoneValuation === 'INVOICE' ? 'Invoice value' : 'Prevailing value'}</span></>], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Create Buy Back Rule', submit: 'Save Policy', sections: [
    { fields: [{ k: 'branchId', label: 'Branch', type: 'select', empty: 'All Branches', options: (L) => opts(L.branches) }, { k: 'categoryId', label: 'Category', type: 'select', empty: 'All Categories', options: (L) => opts(L.categories) },
      { k: 'metalOrigin', label: 'Metal Origin', type: 'select', empty: 'All Metal Origins', options: () => [['OWN', 'Own Metal (sold by us)'], ['OTHER', 'Other Metal']] }, { k: 'mode', label: 'Transaction Mode', type: 'select', empty: 'All Transaction Types', options: () => Object.entries(BB_MODE) }] },
    { title: 'Metal Valuation Settings', fields: [{ k: 'metalValuation', label: 'Valuation Type', type: 'select', empty: false, options: () => VAL }, { k: 'metalPct', label: 'Valuation %', type: 'number', required: true }] },
    { title: 'Stone Valuation Settings', fields: [{ k: 'stoneValuation', label: 'Valuation Type', type: 'select', empty: false, options: () => VAL }, { k: 'stonePct', label: 'Valuation %', type: 'number', required: true }] },
    { cols: 'grid-cols-1', fields: [{ k: 'description', label: 'Description / Remarks', placeholder: 'e.g. Diamond jewellery 90% prevailing diamond, 98% metal…' }, { k: 'isActive', label: 'Active policy rule', type: 'check' }] },
  ], defaults: { metalValuation: 'PREVAILING', stoneValuation: 'PREVAILING', metalPct: '100', stonePct: '100' } },
};

export const BankMasterPage = () => <ConfigMaster cfg={BANK} />;
export const PaymentMethodPage = () => <ConfigMaster cfg={PAYMENT} />;
export const TdsMasterPage = () => <ConfigMaster cfg={TDS} />;
export const AdvancePlanPage = () => <ConfigMaster cfg={ADVANCE} />;
export const OtherChargesPage = () => <ConfigMaster cfg={CHARGES} />;
export const MakingChargesPage = () => <ConfigMaster cfg={MAKING} />;
export const BuyBackPage = () => <ConfigMaster cfg={BUYBACK} />;
