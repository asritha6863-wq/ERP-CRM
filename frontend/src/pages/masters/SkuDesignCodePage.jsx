import { useState, useEffect } from 'react';
import { Layers, PencilLine, History, Filter, Search, X, CheckSquare, ChevronUp, ChevronDown } from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert } from '../finance/financeUi.jsx';
import { Picker } from '../inventory/StockPages.jsx';
import { errText, IN, LB, g3, inr, dt, Chip, PageHead } from '../inventory/skuKit.jsx';

const EMPTY = { barcode: '', modelId: '', categoryId: '', productId: '', pieceRate: '', mcPerGram: '', mcPercent: '', mrp: '', minWt: '', maxWt: '' };
const Th = ({ children, right }) => <th className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const fetchModels = (q) => api.get('/design-models', { params: { search: q || undefined, status: 'active', limit: 30 } }).then((r) => r.data.data || []);
const renderModel = (m) => <span><span className="text-sm font-medium font-mono">{m.designCode}</span><span className="block text-[11px] text-gray-400">{m.name}</span></span>;

/** Master → Products & Items → SKU Design Code Alteration: move in-stock SKUs to another design (model) */
export default function SkuDesignCodePage() {
  const [tab, setTab] = useState('work');
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Layers} title="SKU Design Code Alteration" badge="Catalog Tool" subtitle="Search and update design codes for multiple inventory SKUs, validated against Model Master" />
      <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">
        {[['work', 'Update Workspace', PencilLine], ['history', 'Audit History', History]].map(([v, l, I]) => (
          <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} className={`flex items-center gap-1.5 h-8 px-4 rounded-full text-xs font-semibold ${tab === v ? 'bg-gray-900 text-white' : 'text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l}</button>
        ))}
      </div>
      {tab === 'work' ? <Workspace /> : <AuditHistory />}
    </div>
  );
}

function Workspace() {
  const [f, setF] = useState(EMPTY);
  const [filterModel, setFilterModel] = useState(null);
  const [lists, setLists] = useState({ categories: [], products: [] });
  const [open, setOpen] = useState(true);
  const [applied, setApplied] = useState(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [target, setTarget] = useState(null);
  const [picking, setPicking] = useState(null); // 'filter' | 'target'
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([api.get('/masters/categories', { params: { limit: 200 } }).then((r) => r.data.data || []).catch(() => []), api.get('/products', { params: { limit: 100 } }).then((r) => r.data.data || []).catch(() => [])])
      .then(([categories, products]) => setLists({ categories, products }));
  }, []);
  useEffect(() => {
    if (!applied) return;
    setMsg(null);
    api.get('/design-models/sku-alter/search', { params: { ...applied, page } }).then((r) => setData(r.data)).catch((e) => { setData({ data: [], total: 0, pages: 1 }); setMsg({ tone: 'red', text: errText(e, 'Search failed') }); });
  }, [applied, page]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const search = () => { const p = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '')); if (!Object.keys(p).length) return setMsg({ tone: 'amber', text: 'Enter at least one filter.' }); setPicked(new Set()); setPage(1); setApplied(p); };
  const clear = () => { setF(EMPTY); setFilterModel(null); setApplied(null); setData(null); setPicked(new Set()); setMsg(null); };
  const rows = data?.data || [];
  const selectable = rows.filter((r) => r.status === 'IN_STOCK');
  const allPicked = selectable.length > 0 && selectable.every((r) => picked.has(r.id));
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const update = async () => {
    setMsg(null);
    if (!target) return setMsg({ tone: 'red', text: 'Select the target design' });
    setBusy(true);
    try {
      const { data: r } = await api.post('/design-models/sku-alter', { pieceIds: [...picked], modelId: target.id, reason });
      setMsg({ tone: 'green', text: `${r.updated} SKU(s) moved to ${r.target.designCode}${r.skipped ? ` (${r.skipped} were already on it)` : ''}.` });
      setPicked(new Set()); setReason(''); setApplied((a) => ({ ...a }));
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not update the design') }); } finally { setBusy(false); }
  };
  const num = (k, label, ph) => <label><span className={LB}>{label}</span><input value={f[k]} onChange={(e) => set(k, e.target.value)} inputMode="decimal" placeholder={ph} className={IN} /></label>;
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4">
        <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><Filter className="w-4 h-4" /> Search Filters</p>
          <button onClick={() => setOpen((o) => !o)} aria-label={open ? 'Collapse' : 'Expand'} className="text-gray-400">{open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</button></div>
        {open && <>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label><span className={LB}>Barcode Number</span><input value={f.barcode} onChange={(e) => set('barcode', e.target.value.toUpperCase())} placeholder="e.g. BAR1001" className={`${IN} font-mono`} /></label>
            <div><span className={LB}>Design Code</span>
              <div className="flex gap-1"><button type="button" onClick={() => setPicking('filter')} className={`${IN} text-left truncate ${filterModel ? 'text-gray-900 font-mono' : 'text-gray-400'}`}>{filterModel ? filterModel.designCode : 'All Designs'}</button>
                {filterModel && <button type="button" onClick={() => { setFilterModel(null); set('modelId', ''); }} aria-label="Clear design" className="px-2 text-gray-400"><X className="w-4 h-4" /></button>}</div></div>
            <label><span className={LB}>Category</span><select value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)} className={IN}><option value="">All Categories</option>{lists.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label><span className={LB}>Product</span><select value={f.productId} onChange={(e) => set('productId', e.target.value)} className={IN}><option value="">All Products</option>{lists.products.filter((p) => !f.categoryId || p.categoryId === f.categoryId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            {num('pieceRate', 'Fixed Making Charge', 'e.g. 15.00')}
            {num('mcPerGram', 'MC per Gram', 'e.g. 10.00')}
            {num('mcPercent', 'MC Percent (%)', 'e.g. 3.50')}
            {num('mrp', 'MRP', 'e.g. 2500')}
            {num('minWt', 'Weight From (g)', 'Min weight')}
            {num('maxWt', 'Weight To (g)', 'Max weight')}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button onClick={clear} className="h-10 px-4 rounded-lg border border-gray-200 text-xs font-semibold">Clear</button>
            <button onClick={search} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"><Search className="w-4 h-4" /> Search</button>
          </div>
        </>}
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 text-xs font-semibold text-gray-800"><CheckSquare className="w-4 h-4" /> Bulk Update Design Code: <Chip s={`${picked.size} SKU(s) selected`} tone="bg-gray-100 text-gray-600 border-gray-200" /></span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" className={`${IN.replace('w-full ', '')} w-56 ml-auto`} />
        <button type="button" onClick={() => setPicking('target')} className={`${IN.replace('w-full ', '')} w-60 text-left truncate ${target ? 'font-mono text-gray-900' : 'text-gray-400'}`}>{target ? `${target.designCode} · ${target.name}` : 'Select target design…'}</button>
        <button onClick={update} disabled={busy || !picked.size || !target} className="h-10 px-5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:bg-brand-200">{busy ? 'Updating…' : 'Bulk Update Design'}</button>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr>
            <th className="pl-4 py-2.5"><input type="checkbox" className="accent-brand-500" checked={allPicked} disabled={!selectable.length} aria-label="Select all in stock"
              onChange={() => setPicked((s) => { const n = new Set(s); selectable.forEach((r) => (allPicked ? n.delete(r.id) : n.add(r.id))); return n; })} /></th>
            <Th>Barcode</Th><Th>Current Design</Th><Th>Product / Category</Th><Th>Purity</Th><Th right>Gross</Th><Th right>Net</Th><Th right>MC %</Th><Th right>MC / g</Th><Th right>Fixed MC</Th><Th right>MRP</Th><Th>Status</Th><Th>Branch</Th>
          </tr></thead>
          <tbody>
            {!applied && <tr><td colSpan={13} className="px-4 py-12 text-center text-sm text-gray-400">Enter filters and press Search to find SKUs.</td></tr>}
            {applied && !data && <tr><td colSpan={13} className="px-4 py-10 text-center text-sm text-gray-400">Searching…</td></tr>}
            {data && !rows.length && <tr><td colSpan={13} className="px-4 py-10 text-center text-sm text-gray-400">No SKUs match these filters.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className={`border-b border-gray-50 text-xs ${picked.has(r.id) ? 'bg-brand-50/40' : ''}`}>
                <td className="pl-4"><input type="checkbox" className="accent-brand-500" checked={picked.has(r.id)} disabled={r.status !== 'IN_STOCK'} onChange={() => toggle(r.id)} aria-label={`Select ${r.barcode}`} /></td>
                <td className="px-3 py-2 font-mono font-semibold text-gray-900">{r.barcode}</td>
                <td className="px-3 py-2"><span className="block font-mono">{r.designCode}</span><span className="text-[10px] text-gray-400">{r.model}</span></td>
                <td className="px-3 py-2"><span className="block">{r.product || '—'}</span><span className="text-[10px] text-gray-400">{r.category || ''}</span></td>
                <td className="px-3 py-2">{r.purity || '—'}</td>
                <td className="px-3 py-2 text-right font-mono">{g3(r.grossWt)}</td><td className="px-3 py-2 text-right font-mono">{g3(r.netWt)}</td>
                <td className="px-3 py-2 text-right font-mono">{r.mcPercent ?? '—'}</td><td className="px-3 py-2 text-right font-mono">{r.mcPerGram ?? '—'}</td>
                <td className="px-3 py-2 text-right font-mono">{r.pieceRate ?? '—'}</td><td className="px-3 py-2 text-right font-mono">{r.mrp ? inr(r.mrp) : '—'}</td>
                <td className="px-3 py-2"><Chip s={r.status} /></td><td className="px-3 py-2 whitespace-nowrap">{r.branch}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={100} onPage={setPage} /></div>}
      </div>
      <p className="text-[11px] text-gray-400">Only SKUs in stock can change design. Each change is recorded in Audit History and SKU Activity.</p>
      {picking && <Picker title={picking === 'target' ? 'Choose target design' : 'Filter by design'} placeholder="Search design code or name…" onClose={() => setPicking(null)} fetch={fetchModels} render={renderModel}
        onPick={([m]) => { if (picking === 'target') setTarget(m); else { setFilterModel(m); set('modelId', m.id); } setPicking(null); }} />}
    </>
  );
}

function AuditHistory() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/design-models/sku-alter/history', { params: { page } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load history')); setData({ data: [], pages: 1 }); }); }, [page]);
  const rows = data?.data || [];
  return (
    <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
      {error && <div className="p-4"><Alert>{error}</Alert></div>}
      <table className="w-full">
        <thead className="border-b border-gray-100"><tr><Th>Date & Time</Th><Th>Barcode</Th><Th>From → To</Th><Th>Details</Th><Th>Changed By</Th></tr></thead>
        <tbody>
          {!data && <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
          {data && !rows.length && <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-gray-400">No design code changes yet.</td></tr>}
          {rows.map((a) => (
            <tr key={a.id} className="border-b border-gray-50 text-xs">
              <td className="px-3 py-2 whitespace-nowrap">{dt(a.at)}</td><td className="px-3 py-2 font-mono font-semibold">{a.barcode}</td>
              <td className="px-3 py-2 font-mono">{a.details?.from || '—'} → <b>{a.details?.to || '—'}</b></td><td className="px-3 py-2 text-gray-600">{a.note}</td><td className="px-3 py-2">{a.user || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
    </div>
  );
}
