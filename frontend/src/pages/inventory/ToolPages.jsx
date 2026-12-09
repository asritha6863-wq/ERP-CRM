import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search, Barcode, FileSpreadsheet, FileDown, Printer, Filter, RotateCcw, Calculator, Settings2, Trash2, Activity, ScanLine, Plus, Save,
  Undo2, ArrowLeft, Flame, SlidersHorizontal, Boxes, Tag, Pencil, CheckCircle2, AlertTriangle, X, Layers,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert } from '../finance/financeUi.jsx';
import { Picker } from './StockPages.jsx';
import {
  errText, IN, LB, g3, inr, num, dt, Chip, STATUSES, PageHead, StatBox, HeadBtn, ScanBox, useScale, ScaleButton,
  printLabels, printTable, downloadExcel, rangeOf, ymd,
} from './skuKit.jsx';

const Card = ({ title, icon: Icon, right, children, className = '' }) => (
  <div className={`bg-white rounded-2xl shadow-soft ${className}`}>
    {(title || right) && <div className="flex items-center justify-between gap-2 px-4 pt-4">{title && <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800">{Icon && <Icon className="w-4 h-4" />}{title}</p>}{right}</div>}
    <div className="p-4">{children}</div>
  </div>
);
const Th = ({ children, right }) => <th className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const Empty = ({ cols, icon: Icon = Boxes, title, sub }) => (
  <tr><td colSpan={cols} className="px-4 py-12 text-center">
    <span className="mx-auto mb-2 flex w-10 h-10 items-center justify-center rounded-xl bg-gray-50 text-gray-400"><Icon className="w-5 h-5" /></span>
    <p className="text-sm font-medium text-gray-700">{title}</p>{sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
  </td></tr>
);
const Sel = ({ label, value, onChange, options, all = 'All', className = '' }) => (
  <label className={className}><span className={LB}>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} className={IN}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  </label>
);
const Field = ({ label, className = '', ...p }) => <label className={className}><span className={LB}>{label}</span><input {...p} className={`${IN} ${p.mono ? 'font-mono' : ''}`} /></label>;
const useFilters = (enabled = true) => {
  const [f, setF] = useState({ suppliers: [], categories: [], purities: [], products: [], models: [], invoices: [], onlineReceipts: [] });
  useEffect(() => { if (enabled) api.get('/inventory/sku/enquiry/filters').then((r) => setF(r.data)).catch(() => {}); }, [enabled]);
  return f;
};
const useBranches = () => {
  const [b, setB] = useState([]);
  useEffect(() => { api.get('/masters/branches', { params: { limit: 100 } }).then((r) => setB(r.data.data || [])).catch(() => {}); }, []);
  return b;
};
const opt = (rows, label = (x) => x.name) => (rows || []).map((x) => [x.id, label(x)]);

// ── SKU Enquiry ──────────────────────────────────────────

const ENQ_EMPTY = { from: '', to: '', supplierId: '', status: '', categoryId: '', purityId: '', productId: '', modelId: '', minWt: '', maxWt: '', cert: '', invoiceNo: '', onlineNo: '', search: '' };
const ENQ_HEAD = ['Barcode', 'Product', 'Category', 'Design', 'Model', 'Supplier', 'Gross', 'Net', 'Stone', 'Tag', 'Purity', 'Lab', 'HUID', 'Cert No', 'Purchase Inv', 'User', 'Age (days)', 'Status', 'Branch', 'Date'];
const enqRow = (p) => [p.barcode, p.product || '', p.category || '', p.designCode || '', p.model, p.supplier || '', g3(p.grossWt), g3(p.netWt), g3(p.stoneWt), g3(p.tagWt), p.purity || '', p.lab || '', p.huid || '', p.certificateNo || '', p.purchaseInvoiceNo || p.purchaseBillNo || '', p.createdBy || '', p.ageDays, p.status, p.branch, new Date(p.createdAt).toLocaleDateString('en-GB')];

export function SkuEnquiryPage() {
  const lists = useFilters();
  const [draft, setDraft] = useState(ENQ_EMPTY);
  const [applied, setApplied] = useState(ENQ_EMPTY);
  const [quick, setQuick] = useState('all');
  const [show, setShow] = useState(true);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(new Map());
  const [reload, setReload] = useState(0);
  const params = useMemo(() => Object.fromEntries(Object.entries(applied).filter(([, v]) => v !== '')), [applied]);
  useEffect(() => {
    setError('');
    api.get('/inventory/sku/enquiry', { params: { ...params, page } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load stock')); setData({ data: [], total: 0, pages: 1, totals: {} }); });
  }, [params, page, reload]);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const apply = (next = draft) => { setApplied(next); setPage(1); };
  const pickQuick = (k) => { setQuick(k); const r = rangeOf(k); const next = { ...draft, ...r }; setDraft(next); apply(next); };
  const reset = () => { setDraft(ENQ_EMPTY); setQuick('all'); apply(ENQ_EMPTY); };
  const fetchAll = async () => (await api.get('/inventory/sku/enquiry', { params: { ...params, export: 'true', limit: 5000 } })).data.data;
  const rows = data?.data || [];
  const t = data?.totals || {};
  const togglePick = (p) => setPicked((m) => { const n = new Map(m); if (n.has(p.id)) n.delete(p.id); else n.set(p.id, p); return n; });
  const allOnPage = rows.length > 0 && rows.every((p) => picked.has(p.id));

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Search} title="SKU Enquiry" badge="Stock" subtitle="Search, filter, inspect lifecycle and reprint jewellery barcodes" onRefresh={() => setReload((n) => n + 1)}>
        <StatBox label="Total Barcodes" value={data ? data.all?.toLocaleString('en-IN') : '…'} icon={Barcode} />
        <HeadBtn icon={FileSpreadsheet} onClick={async () => downloadExcel(`sku-enquiry-${ymd(new Date())}.xlsx`, ENQ_HEAD, (await fetchAll()).map(enqRow))}>Excel</HeadBtn>
        <HeadBtn icon={FileDown} onClick={async () => printTable('SKU Enquiry', ENQ_HEAD, (await fetchAll()).map(enqRow), `${t.count ?? 0} barcodes · gross ${g3(t.grossWt)} g · net ${g3(t.netWt)} g`)}>PDF</HeadBtn>
        <button onClick={() => printLabels([...picked.values()])} disabled={!picked.size}
          className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide disabled:bg-gray-300"><Printer className="w-4 h-4" /> Reprint Selected ({picked.size})</button>
      </PageHead>

      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[16rem] max-w-xl"><ScanBox button="Search Barcode" placeholder="Enter barcode or scan…" onScan={(c) => { const next = { ...draft, search: c }; setDraft(next); apply(next); }} /></div>
        {applied.search && <button onClick={() => { const next = { ...draft, search: '' }; setDraft(next); apply(next); }} className="flex items-center gap-1 rounded-full bg-brand-50 px-3 h-8 text-xs font-semibold text-brand-700">“{applied.search}” <X className="w-3.5 h-3.5" /></button>}
        <button onClick={() => setShow((s) => !s)} className="ml-auto flex items-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 text-white text-xs font-bold uppercase tracking-wide"><Filter className="w-4 h-4" /> {show ? 'Hide' : 'Show'} Filters</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Total Barcodes', t.count?.toLocaleString('en-IN'), '#'], ['Gross Weight', `${g3(t.grossWt)} g`, 'GW'], ['Net Weight', `${g3(t.netWt)} g`, 'NW'], ['Stone Weight', `${g3(t.stoneWt)} g`, 'SW']].map(([l, v, b]) => (
          <div key={l} className="bg-white rounded-2xl shadow-soft p-4 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{l}</p><p className="text-lg font-bold font-mono text-gray-900">{data ? v : '…'}</p></div>
            <span className="w-9 h-9 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center text-[10px] font-bold text-gray-500">{b}</span></div>
        ))}
      </div>

      {show && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="inline-flex rounded-full border border-gray-200 bg-gray-50 p-1">
              {[['all', 'All Time'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This Week'], ['month', 'This Month'], ['30', 'Last 30D']].map(([k, l]) => (
                <button key={k} onClick={() => pickQuick(k)} aria-pressed={quick === k} className={`h-7 px-3 rounded-full text-[11px] font-semibold ${quick === k ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}>{l}</button>
              ))}
            </div>
            <button onClick={reset} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-900"><RotateCcw className="w-3.5 h-3.5" /> Reset</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Field label="Date From" type="date" value={draft.from} onChange={(e) => { setQuick(''); set('from', e.target.value); }} />
            <Field label="Date To" type="date" value={draft.to} onChange={(e) => { setQuick(''); set('to', e.target.value); }} />
            <Sel label="Supplier" value={draft.supplierId} onChange={(v) => set('supplierId', v)} options={opt(lists.suppliers)} all="All Suppliers" />
            <Sel label="Status" value={draft.status} onChange={(v) => set('status', v)} options={STATUSES.map((s) => [s, s.replace(/_/g, ' ')])} all="All Statuses" />
            <Sel label="Category" value={draft.categoryId} onChange={(v) => set('categoryId', v)} options={opt(lists.categories)} all="All Categories" />
            <Sel label="Purity" value={draft.purityId} onChange={(v) => set('purityId', v)} options={opt(lists.purities)} all="All Purities" />
            <Sel label="Product" value={draft.productId} onChange={(v) => set('productId', v)} options={opt(lists.products)} all="All Products" />
            <Sel label="Design (Model)" value={draft.modelId} onChange={(v) => set('modelId', v)} options={opt(lists.models, (m) => `${m.designCode} · ${m.name}`)} all="All Designs" />
            <div><span className={LB}>Weight Range (g)</span><div className="flex items-center gap-2"><input value={draft.minWt} onChange={(e) => set('minWt', e.target.value)} placeholder="Min" inputMode="decimal" className={IN} /><span className="text-gray-400">–</span><input value={draft.maxWt} onChange={(e) => set('maxWt', e.target.value)} placeholder="Max" inputMode="decimal" className={IN} /></div></div>
            <Field label="Certification Info" value={draft.cert} onChange={(e) => set('cert', e.target.value)} placeholder="HUID or certificate no…" />
            <Sel label="Supplier Purchase Inv No" value={draft.invoiceNo} onChange={(v) => set('invoiceNo', v)} options={(lists.invoices || []).map((i) => [i.billNo, i.invoiceNo ? `${i.invoiceNo} (${i.billNo})` : i.billNo])} all="All Purchase Inv Nos" />
            <Sel label="Online Sale Receive No" value={draft.onlineNo} onChange={(v) => set('onlineNo', v)} options={(lists.onlineReceipts || []).map((n) => [n, n])} all="All Online Receive Nos" />
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            <p className="text-xs text-gray-500">{Object.keys(params).length ? `${Object.keys(params).length} filter(s) applied` : 'Showing all records'}</p>
            <div className="flex gap-2">
              <button onClick={reset} className="flex items-center gap-1 h-10 px-4 text-xs font-semibold text-gray-600"><RotateCcw className="w-3.5 h-3.5" /> Reset All</button>
              <button onClick={() => apply()} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide"><Search className="w-4 h-4" /> Apply Filters</button>
            </div>
          </div>
        </Card>
      )}

      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr>
            <th className="pl-4 py-2.5"><input type="checkbox" className="accent-brand-500" checked={allOnPage} aria-label="Select page"
              onChange={() => setPicked((m) => { const n = new Map(m); rows.forEach((p) => (allOnPage ? n.delete(p.id) : n.set(p.id, p))); return n; })} /></th>
            {['Barcode', 'Product / Category', 'Design / Model', 'Supplier'].map((h) => <Th key={h}>{h}</Th>)}
            {['Gross', 'Net', 'Stone', 'Tag Wt'].map((h) => <Th key={h} right>{h}</Th>)}
            {['Purity', 'Lab', 'HUID', 'Cert No', 'User', 'Age', 'Status', 'Branch', 'Date', ''].map((h, i) => <Th key={h || i}>{h}</Th>)}
          </tr></thead>
          <tbody>
            {!data && <Empty cols={19} title="Loading…" />}
            {data && !rows.length && <Empty cols={19} icon={Search} title="No barcodes found" sub="Change the filters or scan another barcode." />}
            {rows.map((p) => (
              <tr key={p.id} className={`border-b border-gray-50 text-xs ${picked.has(p.id) ? 'bg-brand-50/40' : 'hover:bg-gray-50/60'}`}>
                <td className="pl-4"><input type="checkbox" className="accent-brand-500" checked={picked.has(p.id)} onChange={() => togglePick(p)} aria-label={`Select ${p.barcode}`} /></td>
                <td className="px-3 py-2.5 font-mono font-semibold text-gray-900 whitespace-nowrap">{p.barcode}</td>
                <td className="px-3 py-2.5"><span className="block text-gray-900">{p.product || '—'}</span><span className="text-[11px] text-gray-400">{p.category || ''}</span></td>
                <td className="px-3 py-2.5"><span className="block font-mono text-gray-900">{p.designCode || '—'}</span><span className="text-[11px] text-gray-400">{p.model}</span></td>
                <td className="px-3 py-2.5 max-w-[10rem] truncate" title={p.supplier || ''}>{p.supplier || '—'}</td>
                {[p.grossWt, p.netWt, p.stoneWt, p.tagWt].map((v, i) => <td key={i} className="px-3 py-2.5 text-right font-mono">{g3(v)}</td>)}
                <td className="px-3 py-2.5">{p.purity || '—'}</td>
                <td className="px-3 py-2.5">{p.lab || '—'}</td>
                <td className="px-3 py-2.5 font-mono">{p.huid || '—'}</td>
                <td className="px-3 py-2.5 font-mono">{p.certificateNo || '—'}</td>
                <td className="px-3 py-2.5">{p.createdBy || '—'}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{p.ageDays} d</td>
                <td className="px-3 py-2.5"><Chip s={p.status} /></td>
                <td className="px-3 py-2.5 whitespace-nowrap">{p.branch}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{new Date(p.createdAt).toLocaleDateString('en-GB')}</td>
                <td className="px-3 py-2.5"><button onClick={() => printLabels([p])} title="Print label" aria-label={`Print ${p.barcode}`} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"><Printer className="w-4 h-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>
    </div>
  );
}

// ── SKU Price Check ──────────────────────────────────────

export function SkuPriceCheckPage() {
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [rates, setRates] = useState(false);
  const scan = async (code) => {
    if (items.some((i) => i.barcode === code)) return setMsg({ tone: 'amber', text: `${code} is already in the list.` });
    setBusy(true); setMsg(null);
    try {
      const { data } = await api.get(`/inventory/sku/price/${encodeURIComponent(code)}`);
      setItems((l) => [data, ...l]);
      if (data.rateMissing) setMsg({ tone: 'amber', text: `No rate saved for ${data.purity || 'this purity'}. Set today's rates to price the metal.` });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); } finally { setBusy(false); }
  };
  const refresh = async () => {
    const codes = items.map((i) => i.barcode); setItems([]);
    for (const c of codes) { try { const { data } = await api.get(`/inventory/sku/price/${encodeURIComponent(c)}`); setItems((l) => [...l, data]); } catch { /* skip */ } }
  };
  const sum = (k) => items.reduce((s, i) => s + num(i[k]), 0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Calculator} title="SKU Price Check" badge="Read-only" subtitle="Scan SKU barcodes with a gun or camera for real-time pricing and making charge breakdown" onRefresh={refresh}>
        <StatBox label="Scanned Items" value={items.length} icon={ScanLine} />
        <HeadBtn icon={Settings2} onClick={() => setRates(true)}>Today's Rates</HeadBtn>
      </PageHead>
      <Card title="Scan SKU QR Code / Barcode Number" icon={ScanLine} right={<span className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-mono text-gray-500">Items scanned: {items.length}</span>}>
        <ScanBox onScan={scan} busy={busy} button="Add SKU" placeholder="Scan QR with gun / camera or type barcode…" />
        {msg && <div className="mt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      </Card>
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr>
            <Th>#</Th><Th>Barcode No</Th><Th>Product Details</Th><Th>Making Specification</Th>
            <Th right>Metal Value (₹)</Th><Th right>Making (₹)</Th><Th right>Stone + HM (₹)</Th><Th right>Taxable (₹)</Th><Th right>GST 3% (₹)</Th><Th right>Net Amount (₹)</Th><Th>Action</Th>
          </tr></thead>
          <tbody>
            {!items.length && <Empty cols={11} icon={ScanLine} title="No SKU items scanned yet." sub="Scan or type an SKU barcode above to view the price breakdown." />}
            {items.map((i, n) => (
              <tr key={i.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2.5 text-gray-400">{n + 1}</td>
                <td className="px-3 py-2.5 font-mono font-semibold text-gray-900">{i.barcode}{i.status !== 'IN_STOCK' && <span className="ml-1"><Chip s={i.status} /></span>}</td>
                <td className="px-3 py-2.5"><span className="block text-gray-900">{i.model} <span className="text-gray-400 font-mono">{i.designCode}</span></span><span className="text-[11px] text-gray-500">{i.purity || '—'} · G {g3(i.grossWt)} · N {g3(i.netWt)} g{i.ratePerGram ? ` · @ ${inr(i.ratePerGram)}/g` : ''}</span></td>
                <td className="px-3 py-2.5">{i.makingSpec}</td>
                <td className="px-3 py-2.5 text-right font-mono">{i.rateMissing ? <span className="text-amber-600">No rate</span> : inr(i.metalValue)}</td>
                <td className="px-3 py-2.5 text-right font-mono">{inr(i.making)}</td>
                <td className="px-3 py-2.5 text-right font-mono">{inr(i.stone + i.hm)}</td>
                <td className="px-3 py-2.5 text-right font-mono">{inr(i.taxable)}</td>
                <td className="px-3 py-2.5 text-right font-mono">{inr(i.gst)}</td>
                <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">{inr(i.total)}{i.mrp && <span className="block text-[10px] text-gray-400">MRP</span>}</td>
                <td className="px-3 py-2.5"><button onClick={() => setItems((l) => l.filter((x) => x.id !== i.id))} aria-label={`Remove ${i.barcode}`} className="p-1.5 rounded-lg text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
              </tr>
            ))}
          </tbody>
          {items.length > 1 && <tfoot><tr className="bg-gray-50 text-xs font-bold">
            <td colSpan={4} className="px-3 py-2.5 text-right">Total ({items.length} items)</td>
            {['metalValue', 'making'].map((k) => <td key={k} className="px-3 py-2.5 text-right font-mono">{inr(sum(k))}</td>)}
            <td className="px-3 py-2.5 text-right font-mono">{inr(sum('stone') + sum('hm'))}</td>
            {['taxable', 'gst'].map((k) => <td key={k} className="px-3 py-2.5 text-right font-mono">{inr(sum(k))}</td>)}
            <td className="px-3 py-2.5 text-right font-mono text-emerald-700">{inr(sum('total'))}</td><td />
          </tr></tfoot>}
        </table>
      </div>
      {rates && <RatesDialog onClose={() => setRates(false)} onSaved={() => { setRates(false); refresh(); }} />}
    </div>
  );
}

function RatesDialog({ onClose, onSaved }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/inventory/sku/rates').then((r) => setRows(r.data.map((x) => ({ ...x, value: x.ratePerGram ?? '' })))).catch((e) => setError(errText(e, 'Could not load rates'))); }, []);
  const save = async () => {
    setBusy(true); setError('');
    try { await api.put('/inventory/sku/rates', { rates: rows.filter((r) => r.value !== '').map((r) => ({ purityId: r.purityId, ratePerGram: r.value })) }); onSaved(); }
    catch (e) { setError(errText(e, 'Could not save rates')); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" role="dialog" aria-modal="true" aria-label="Today's rates">
        <div className="flex items-center justify-between px-5 pt-5 pb-2"><h2 className="text-lg font-bold">Today's Metal Rates</h2><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <p className="px-5 text-xs text-gray-500">Rate per gram for each purity (from Purity Master). Price Check uses these for the metal value.</p>
        <div className="max-h-[50vh] overflow-y-auto px-5 py-3 space-y-2">
          {!rows && !error && <p className="text-sm text-gray-400">Loading…</p>}
          {rows && !rows.length && <p className="text-sm text-gray-500">Add purities in Master → Purity Master first.</p>}
          {rows?.map((r) => (
            <label key={r.purityId} className="flex items-center gap-3">
              <span className="w-28 text-sm font-semibold text-gray-800">{r.purity}</span>
              <span className="relative flex-1"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">₹</span>
                <input value={r.value} onChange={(e) => setRows((l) => l.map((x) => (x.purityId === r.purityId ? { ...x, value: e.target.value } : x)))} inputMode="decimal" placeholder="per gram" className={`${IN} pl-7 font-mono`} aria-label={`${r.purity} rate`} /></span>
              <span className="w-24 text-[10px] text-gray-400">{r.updatedAt ? new Date(r.updatedAt).toLocaleDateString('en-GB') : 'not set'}</span>
            </label>
          ))}
          {error && <Alert>{error}</Alert>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-100">
          <button onClick={onClose} className="px-4 h-9 rounded-lg text-sm text-gray-600 hover:bg-gray-100">Cancel</button>
          <button onClick={save} disabled={busy || !rows?.length} className="px-5 h-9 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? 'Saving…' : 'Save Rates'}</button>
        </div>
      </div>
    </div>
  );
}

// ── SKU Activity History ─────────────────────────────────

const ACTIONS = { CREATED: 'Created', TRANSFER_SENT: 'Transfer Sent', TRANSFER_RECEIVED: 'Transfer Received', APPROVAL_ISSUED: 'Approval Issued', PURCHASE_RETURN: 'Purchase Return',
  ALTERED: 'Altered', TAG_WEIGHT: 'Tag Weight Set', TAG_WEIGHT_CLEARED: 'Tag Weight Cleared', REVERSED: 'Reversed', HALLMARK_ISSUED: 'Sent for Hallmark', HALLMARK_RECEIVED: 'Hallmark Received', DESIGN_CHANGED: 'Design Code Changed' };
const ACTION_TONE = { CREATED: 'bg-emerald-50 text-emerald-700 border-emerald-200', REVERSED: 'bg-orange-50 text-orange-700 border-orange-200', ALTERED: 'bg-violet-50 text-violet-700 border-violet-200', PURCHASE_RETURN: 'bg-red-50 text-red-600 border-red-200' };
const ACT_EMPTY = { from: '', to: '', barcode: '', action: '', status: '', userId: '' };

export function SkuActivityPage() {
  const [draft, setDraft] = useState(ACT_EMPTY);
  const [applied, setApplied] = useState(ACT_EMPTY);
  const [open, setOpen] = useState(true);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [staff, setStaff] = useState([]);
  const [reload, setReload] = useState(0);
  useEffect(() => { api.get('/users/staff').then((r) => setStaff(r.data.data || [])).catch(() => {}); }, []);
  const params = useMemo(() => Object.fromEntries(Object.entries(applied).filter(([, v]) => v !== '')), [applied]);
  useEffect(() => {
    setData(null); setError('');
    api.get('/inventory/sku/activity', { params: { ...params, page } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load activity')); setData({ data: [], total: 0, pages: 1 }); });
  }, [params, page, reload]);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const rows = data?.data || [];
  const HEAD = ['Date & Time', 'Barcode', 'Action', 'From', 'To', 'Details', 'Performed By'];
  const all = async () => (await api.get('/inventory/sku/activity', { params: { ...params, limit: 100, page: 1 } })).data.data.map((a) => [dt(a.at), a.barcode, ACTIONS[a.action] || a.action, a.fromStatus || '', a.toStatus || '', a.note || '', a.user || '']);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Activity} title="SKU Activity History" badge="Audit Log" subtitle="Audit trail, lifecycle logs and status changes for inventory barcodes" onRefresh={() => setReload((n) => n + 1)}>
        <StatBox label="Total Records" value={data ? data.total.toLocaleString('en-IN') : '…'} icon={Activity} />
        <HeadBtn icon={FileSpreadsheet} onClick={async () => downloadExcel(`sku-activity-${ymd(new Date())}.xlsx`, HEAD, await all())}>Excel</HeadBtn>
        <HeadBtn icon={FileDown} onClick={async () => printTable('SKU Activity History', HEAD, await all())}>PDF</HeadBtn>
      </PageHead>
      <Card title="Search & Filters" icon={Filter} right={<button onClick={() => setOpen((o) => !o)} className="text-xs text-gray-500">{open ? 'Collapse' : 'Expand'}</button>}>
        {open && <>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <Field label="Date From" type="date" value={draft.from} onChange={(e) => set('from', e.target.value)} />
            <Field label="Date To" type="date" value={draft.to} onChange={(e) => set('to', e.target.value)} />
            <Field label="Barcode No" value={draft.barcode} onChange={(e) => set('barcode', e.target.value)} placeholder="Search barcode…" />
            <Sel label="Action Type" value={draft.action} onChange={(v) => set('action', v)} options={Object.entries(ACTIONS)} all="All Actions" />
            <Sel label="Barcode Status" value={draft.status} onChange={(v) => set('status', v)} options={STATUSES.map((s) => [s, s.replace(/_/g, ' ')])} all="All Statuses" />
            <Sel label="Performed By" value={draft.userId} onChange={(v) => set('userId', v)} options={opt(staff)} all="Anyone" />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button onClick={() => { setDraft(ACT_EMPTY); setApplied(ACT_EMPTY); setPage(1); }} className="flex items-center gap-1 h-10 px-4 rounded-full border border-gray-200 text-xs font-bold uppercase text-gray-600"><RotateCcw className="w-3.5 h-3.5" /> Reset</button>
            <button onClick={() => { setApplied(draft); setPage(1); }} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide"><Search className="w-4 h-4" /> Apply Filters</button>
          </div>
        </>}
      </Card>
      {error && <Alert>{error}</Alert>}
      {data?.capped && <Alert tone="amber">Showing the newest 1,000 events per source. Narrow the dates or enter a barcode for the full history.</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr>{HEAD.map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
          <tbody>
            {!data && <Empty cols={7} icon={Activity} title="Loading activities…" />}
            {data && !rows.length && <Empty cols={7} icon={Activity} title="No activity found" sub="Change the filters or the date range." />}
            {rows.map((a) => (
              <tr key={a.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{dt(a.at)}</td>
                <td className="px-3 py-2.5 font-mono font-semibold text-gray-900"><button onClick={() => { const n = { ...ACT_EMPTY, barcode: a.barcode }; setDraft(n); setApplied(n); setPage(1); }} className="hover:text-brand-600">{a.barcode}</button></td>
                <td className="px-3 py-2.5"><Chip s={ACTIONS[a.action] || a.action} tone={ACTION_TONE[a.action] || 'bg-sky-50 text-sky-700 border-sky-200'} /></td>
                <td className="px-3 py-2.5">{a.fromStatus ? <Chip s={a.fromStatus} /> : '—'}</td>
                <td className="px-3 py-2.5">{a.toStatus ? <Chip s={a.toStatus} /> : '—'}</td>
                <td className="px-3 py-2.5 text-gray-700 max-w-md">{a.note || '—'}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{a.user || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>
    </div>
  );
}

// ── SKU Generation & Barcoding ───────────────────────────

const PIECE_EMPTY = { grossWt: '', stoneWt: '', tagWeight: '', hmCharge: '', stoneValue: '', labId: '', huid: '', certificateNo: '' };
let seq = 0;

export function SkuGenerationPage() {
  const branches = useBranches();
  const [bills, setBills] = useState(null);
  const [billId, setBillId] = useState('');
  const [bill, setBill] = useState(null);
  const [lineId, setLineId] = useState('');
  const [model, setModel] = useState(null);
  const [picking, setPicking] = useState(false);
  const [f, setF] = useState(PIECE_EMPTY);
  const [labs, setLabs] = useState([]);
  const [manual, setManual] = useState(false);
  const [autoPrint, setAutoPrint] = useState(false);
  const [prefix, setPrefix] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [next, setNext] = useState('');
  const [session, setSession] = useState([]);
  const [saved, setSaved] = useState([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const scale = useScale();
  const loadBills = useCallback(() => api.get('/inventory/sku/taggable-bills').then((r) => setBills(r.data)).catch((e) => { setBills([]); setMsg({ tone: 'red', text: errText(e, 'Could not load purchases') }); }), []);
  useEffect(() => { loadBills(); api.get('/masters/labs', { params: { limit: 100 } }).then((r) => setLabs(r.data.data || [])).catch(() => {}); }, [loadBills]);
  useEffect(() => {
    setBill(null); setLineId(''); setSession([]);
    if (billId) api.get(`/inventory/sku/bills/${billId}/lines`).then((r) => setBill(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load the purchase') }));
  }, [billId]);
  const line = bill?.lines.find((l) => l.id === lineId);
  useEffect(() => {
    if (!line) return;
    const d = new Date();
    setPrefix((p) => p || `${(line.category || line.product || 'S')[0].toUpperCase()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getFullYear()).slice(2)}`);
    setF((x) => ({ ...x, tagWeight: x.tagWeight || (line.defaultTagWeight ?? '') }));
  }, [line]); // eslint-disable-line react-hooks/exhaustive-deps
  const taken = useMemo(() => new Set(session.map((s) => s.barcode)), [session]);
  const refreshNext = useCallback(async () => {
    if (!prefix) return;
    try { const { data } = await api.get('/inventory/sku/next-barcodes', { params: { prefix, count: session.length + 1 } }); setNext(data.barcodes.find((b) => !taken.has(b)) || ''); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not get the next barcode') }); }
  }, [prefix, session.length, taken]);
  useEffect(() => { if (!manual) refreshNext(); }, [refreshNext, manual]);

  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const net = Math.max(0, num(f.grossWt) - num(f.stoneWt));
  const sessionOf = (id) => session.filter((s) => s.billLineId === id);
  const left = line ? { qty: line.balQty - sessionOf(line.id).length, gross: line.balGross - sessionOf(line.id).reduce((s, x) => s + num(x.grossWt), 0) } : null;

  const addPiece = () => {
    setMsg(null);
    if (!line) return setMsg({ tone: 'red', text: 'Select a purchase line first' });
    if (!model) return setMsg({ tone: 'red', text: 'Choose the design (model)' });
    if (num(f.grossWt) <= 0) return setMsg({ tone: 'red', text: 'Enter the gross weight' });
    if (num(f.stoneWt) >= num(f.grossWt)) return setMsg({ tone: 'red', text: 'Stone weight must be less than gross weight' });
    if (left.qty < 1) return setMsg({ tone: 'red', text: 'All pieces of this line are tagged' });
    if (num(f.grossWt) > left.gross + 0.0005) return setMsg({ tone: 'red', text: `Only ${g3(left.gross)} g gross is left on this line` });
    const barcode = (manual ? manualCode : next).trim().toUpperCase();
    if (!barcode) return setMsg({ tone: 'red', text: manual ? 'Type the barcode' : 'Set a barcode prefix' });
    if (taken.has(barcode)) return setMsg({ tone: 'red', text: `${barcode} is already in this session` });
    setSession((s) => [...s, { key: ++seq, billLineId: line.id, barcode, modelId: model.id, model: model.name, designCode: model.designCode, product: line.product, category: line.category, purity: line.purity,
      ...f, netWt: net.toFixed(3) }]);
    setF((x) => ({ ...PIECE_EMPTY, tagWeight: x.tagWeight, labId: x.labId })); setManualCode('');
  };
  const addToStock = async () => {
    setMsg(null);
    const groups = [...new Set(session.map((s) => s.billLineId))];
    if (!groups.length) return setMsg({ tone: 'red', text: 'Generate at least one piece' });
    setBusy(true);
    try {
      const made = [];
      for (const id of groups) {
        const { data } = await api.post('/inventory/sku/generate', { billLineId: id, pieces: sessionOf(id).map(({ barcode, modelId, grossWt, stoneWt, tagWeight, hmCharge, stoneValue, labId, huid, certificateNo }) => ({ barcode, modelId, grossWt, stoneWt, tagWeight, hmCharge, stoneValue, labId: labId || null, huid, certificateNo })) });
        made.push(...data.pieces);
        setBill((b) => (b ? { ...b, lines: data.lines } : b));
        setSession((s) => s.filter((x) => x.billLineId !== id));
      }
      setSaved((s) => [...made, ...s]);
      setMsg({ tone: 'green', text: `${made.length} piece(s) added to stock.` });
      if (autoPrint) printLabels(made);
      loadBills();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not add the pieces to stock') }); } finally { setBusy(false); }
  };
  const shown = [...session.map((s) => ({ ...s, pending: true })), ...saved.map((p) => ({ ...p, key: p.id }))].filter((r) => !q || r.barcode.includes(q.toUpperCase()));
  const branchName = branches.find((b) => b.id === bill?.branchId)?.name;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={ScanLine} title="SKU Generation & Barcoding" subtitle="Piece tracking, weight allocation and barcode tag generation from purchase invoices">
        <StatBox label="Tags Generated" value={saved.length} icon={Barcode} />
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 md:grid-cols-[2fr_1.2fr_2fr] gap-3 items-end">
        <label><span className={LB}>Purchase Invoice</span>
          <select value={billId} onChange={(e) => setBillId(e.target.value)} className={IN}>
            <option value="">{bills === null ? 'Loading…' : bills.length ? 'Select a purchase invoice…' : 'No purchases with barcoded items left to tag'}</option>
            {bills?.map((b) => <option key={b.id} value={b.id}>{b.billNo}{b.invoiceNo ? ` · Inv ${b.invoiceNo}` : ''} · {b.supplier} · {b.pendingLines} line(s)</option>)}
          </select></label>
        <label><span className={LB}>Branch</span><input value={branchName || ''} readOnly placeholder="From the purchase" className={IN} /></label>
        <div className="h-10 rounded-lg border border-dashed border-gray-200 flex items-center justify-center text-[11px] text-gray-500 px-3 text-center">
          {line ? <>Line balance: <b className="mx-1 font-mono text-gray-900">{left.qty}</b> pcs · <b className="mx-1 font-mono text-gray-900">{g3(left.gross)}</b> g gross</> : 'Select a line item below to see its balance'}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[22rem_1fr] gap-4 items-start">
        <div className="bg-white rounded-2xl shadow-soft p-4 space-y-4">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><Plus className="w-4 h-4" /> Product Information</p>
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3 grid grid-cols-2 gap-2">
            <Field label="Category" value={line?.category || ''} readOnly placeholder="From the line" />
            <Field label="Product" value={line?.product || ''} readOnly placeholder="From the line" />
            <div className="col-span-2"><span className={LB}>Model Name (Design Code) *</span>
              <button type="button" onClick={() => setPicking(true)} disabled={!line} className={`${IN} text-left truncate ${model ? 'text-gray-900' : 'text-gray-400'}`}>{model ? `${model.designCode} · ${model.name}` : 'Select design…'}</button></div>
          </div>
          <div className="rounded-xl border border-gray-100 p-3 space-y-2">
            <div className="flex items-center justify-between"><span className={LB}>Weight Data Entry</span><ScaleButton scale={scale} onUse={(w) => set('grossWt', w.toFixed(3))} /></div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Gross Wt" value={f.grossWt} onChange={(e) => set('grossWt', e.target.value)} inputMode="decimal" mono />
              <Field label="Stone Wt" value={f.stoneWt} onChange={(e) => set('stoneWt', e.target.value)} inputMode="decimal" mono />
              <Field label="Tag Weight" value={f.tagWeight} onChange={(e) => set('tagWeight', e.target.value)} inputMode="decimal" mono />
              <Field label="Stone Chg ₹" value={f.stoneValue} onChange={(e) => set('stoneValue', e.target.value)} inputMode="decimal" mono />
              <Field label="HM Chg ₹" value={f.hmCharge} onChange={(e) => set('hmCharge', e.target.value)} inputMode="decimal" mono />
              <div><span className={LB}>Qty</span><input value="1" readOnly className={IN} /></div>
            </div>
            <div className="h-10 rounded-lg bg-brand-500 text-white flex items-center justify-between px-3"><span className="text-[10px] font-bold uppercase">Net</span><span className="font-mono font-bold">{net.toFixed(3)} g</span></div>
          </div>
          <div className="rounded-xl border border-gray-100 p-3 space-y-2">
            <span className={LB}>Certification Information</span>
            <div className="grid grid-cols-3 gap-2">
              <label><span className={LB}>Lab</span><select value={f.labId} onChange={(e) => set('labId', e.target.value)} className={IN}><option value="">—</option>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
              <Field label="HUID" value={f.huid} onChange={(e) => set('huid', e.target.value.toUpperCase())} maxLength={6} mono />
              <Field label="Cert No." value={f.certificateNo} onChange={(e) => set('certificateNo', e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} className="accent-brand-500" /> Manual SKU</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} className="accent-brand-500" /> Auto print</label>
              {!manual && <button type="button" onClick={refreshNext} className="ml-auto text-[10px] font-bold uppercase text-brand-600">Regenerate Sequence</button>}
            </div>
            {manual
              ? <input value={manualCode} onChange={(e) => setManualCode(e.target.value.toUpperCase())} placeholder="Type the barcode" className={`${IN} font-mono`} aria-label="Manual barcode" />
              : <div className="flex gap-2"><input value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={12} placeholder="Prefix" className={`${IN} w-28 font-mono`} aria-label="Barcode prefix" />
                <input value={next} readOnly placeholder="Next barcode" className={`${IN} font-mono bg-gray-50`} aria-label="Next barcode" /></div>}
            <button onClick={addPiece} className="w-full flex items-center justify-center gap-1.5 h-11 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide"><Plus className="w-4 h-4" /> Generate Piece Barcode</button>
          </div>
        </div>

        <div className="space-y-4 min-w-0">
          <Card title="Select Purchase Line" icon={Search} right={<span className="text-[10px] text-gray-400 uppercase">Barcoded items only</span>} className="overflow-hidden">
            <div className="-mx-4 -mb-4 overflow-x-auto">
              <table className="w-full"><thead className="bg-gray-50"><tr>{['Item', 'Category', 'Purity', 'Gross', 'Stone', 'Net', 'Bal Gross', 'Qty (left)', ''].map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
                <tbody>
                  {!bill && <Empty cols={9} title="No purchase invoice selected" sub="Select a posted purchase invoice above." />}
                  {bill && !bill.lines.length && <Empty cols={9} title="This purchase has no barcoded items" />}
                  {bill?.lines.map((l) => (
                    <tr key={l.id} className={`border-b border-gray-50 text-xs ${lineId === l.id ? 'bg-brand-50/50' : ''}`}>
                      <td className="px-3 py-2"><span className="font-medium text-gray-900">{l.product}</span><span className="block text-[10px] text-gray-400 font-mono">{l.productCode}</span></td>
                      <td className="px-3 py-2">{l.category || '—'}</td><td className="px-3 py-2">{l.purity || '—'}</td>
                      <td className="px-3 py-2 font-mono">{g3(l.grossWt)}</td><td className="px-3 py-2 font-mono">{g3(l.stoneWt)}</td><td className="px-3 py-2 font-mono">{g3(l.netWt)}</td>
                      <td className="px-3 py-2 font-mono font-semibold">{g3(l.balGross)}</td><td className="px-3 py-2 font-mono">{l.balQty} / {l.qty}</td>
                      <td className="px-3 py-2">{l.balQty > 0 ? <button onClick={() => { setLineId(l.id); setModel(null); }} className={`h-7 px-3 rounded-full text-[10px] font-bold uppercase ${lineId === l.id ? 'bg-brand-500 text-white' : 'bg-gray-900 text-white'}`}>{lineId === l.id ? 'Selected' : 'Select'}</button> : <Chip s="Done" tone="bg-emerald-50 text-emerald-700 border-emerald-200" />}</td>
                    </tr>
                  ))}
                </tbody></table>
            </div>
          </Card>
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 p-4">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800 mr-2"><CheckCircle2 className="w-4 h-4" /> Generated Pieces</p>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search barcode…" className={`${IN} w-40 h-9`} />
              <button onClick={addToStock} disabled={busy || !session.length} className="flex items-center gap-1.5 h-9 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : `Add to Stock (${session.length})`}</button>
              <HeadBtn icon={FileSpreadsheet} disabled={!shown.length} onClick={() => downloadExcel(`sku-session-${ymd(new Date())}.xlsx`, ['Barcode', 'Product', 'Design', 'Gross', 'Stone', 'Net', 'Tag', 'HUID', 'Status'], shown.map((r) => [r.barcode, r.product, r.designCode, g3(r.grossWt), g3(r.stoneWt), g3(r.netWt), g3(r.tagWeight ?? r.tagWt), r.huid || '', r.pending ? 'Not saved' : 'In stock']))}>Export Session</HeadBtn>
              <HeadBtn icon={Printer} disabled={!saved.length} onClick={() => printLabels(saved)}>Batch Print ({saved.length})</HeadBtn>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full"><thead className="bg-gray-50"><tr>{['Barcode No', 'Product', 'Design', 'Purity', 'Gross', 'Stone', 'Net Wt', 'Tag Wt', 'HM Chg', 'HUID', 'Status', ''].map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
                <tbody>
                  {!shown.length && <Empty cols={12} icon={ScanLine} title="No pieces generated yet" sub="Select a purchase line, enter the weights and generate barcodes." />}
                  {shown.map((r) => (
                    <tr key={r.key} className="border-b border-gray-50 text-xs">
                      <td className="px-3 py-2 font-mono font-semibold text-gray-900">{r.barcode}</td><td className="px-3 py-2">{r.product}</td><td className="px-3 py-2 font-mono">{r.designCode}</td><td className="px-3 py-2">{r.purity || '—'}</td>
                      <td className="px-3 py-2 font-mono">{g3(r.grossWt)}</td><td className="px-3 py-2 font-mono">{g3(r.stoneWt)}</td><td className="px-3 py-2 font-mono">{g3(r.netWt)}</td><td className="px-3 py-2 font-mono">{g3(r.tagWeight ?? r.tagWt)}</td>
                      <td className="px-3 py-2 font-mono">{r.hmCharge ? inr(r.hmCharge) : '—'}</td><td className="px-3 py-2 font-mono">{r.huid || '—'}</td>
                      <td className="px-3 py-2">{r.pending ? <Chip s="Not saved" tone="bg-amber-50 text-amber-700 border-amber-200" /> : <Chip s="IN_STOCK" />}</td>
                      <td className="px-3 py-2">{r.pending ? <button onClick={() => setSession((s) => s.filter((x) => x.key !== r.key))} aria-label={`Remove ${r.barcode}`} className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                        : <button onClick={() => printLabels([r])} aria-label={`Print ${r.barcode}`} className="p-1 text-gray-400 hover:text-gray-900"><Printer className="w-4 h-4" /></button>}</td>
                    </tr>
                  ))}
                </tbody></table>
            </div>
          </div>
        </div>
      </div>
      {picking && <Picker title="Choose design (model)" placeholder="Search design code or name…" onClose={() => setPicking(false)}
        fetch={(s) => api.get('/design-models', { params: { search: s || undefined, status: 'active', limit: 30 } }).then((r) => r.data.data || [])}
        render={(m) => <span><span className="text-sm font-medium">{m.name}</span><span className="block text-[11px] text-gray-400 font-mono">{m.designCode}</span></span>}
        onPick={([m]) => { setModel(m); setPicking(false); }} />}
    </div>
  );
}

// ── SKU Reverse ──────────────────────────────────────────

const TOUCH_OF = (purity) => { const k = String(purity || '').match(/(\d{2})\s*K/i)?.[1]; return { 24: '99.9', 22: '91.6', 20: '83.3', 18: '75', 14: '58.5', 9: '37.5' }[Number(k)] || ''; };

export function SkuReversePage() {
  const today = ymd(new Date());
  const [piece, setPiece] = useState(null);
  const [mode, setMode] = useState('RETURN_TO_STOCK');
  const [bulk, setBulk] = useState([]);
  const [productId, setProductId] = useState('');
  const [touch, setTouch] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState({ from: today, to: today, barcode: '' });
  const [applied, setApplied] = useState(filter);
  const [hist, setHist] = useState(null);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    api.get('/inventory/sku/reversals', { params: { from: applied.from || undefined, to: applied.to || undefined, barcode: applied.barcode || undefined, page } }).then((r) => setHist(r.data)).catch(() => setHist({ data: [], total: 0, pages: 1, summary: {} }));
  }, [applied, page, reload]);
  const scan = async (code) => {
    setMsg(null); setBusy(true);
    try {
      const { data } = await api.get(`/inventory/sku/piece/${encodeURIComponent(code)}`);
      setPiece(data); setTouch(TOUCH_OF(data.purity)); setReason('');
      if (data.status !== 'IN_STOCK') setMsg({ tone: 'amber', text: `${data.barcode} is ${data.status.replace(/_/g, ' ').toLowerCase()}. Only pieces in stock can be reversed.` });
      const b = await api.get('/inventory/sku/bulk-products', { params: { branchId: data.branchId } }); setBulk(b.data);
    } catch (e) { setPiece(null); setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); } finally { setBusy(false); }
  };
  const execute = async () => {
    setMsg(null);
    if (mode === 'RETURN_TO_STOCK' && !productId) return setMsg({ tone: 'red', text: 'Choose the bulk product the weight goes back to' });
    if (mode === 'OLD_GOLD' && !(num(touch) > 0)) return setMsg({ tone: 'red', text: 'Enter the touch %' });
    if (reason.trim().length < 3) return setMsg({ tone: 'red', text: 'Enter a reason' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/sku/reversals', { barcode: piece.barcode, mode, productId: mode === 'RETURN_TO_STOCK' ? productId : undefined, touch: mode === 'OLD_GOLD' ? touch : undefined, reason });
      setMsg({ tone: 'green', text: `${data.reversalNo}: ${piece.barcode} reversed ${mode === 'OLD_GOLD' ? `to old gold (${g3(data.pureWt)} g pure)` : 'back to bulk stock'}.` });
      setPiece(null); setReload((n) => n + 1);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not reverse') }); } finally { setBusy(false); }
  };
  const s = hist?.summary || {};
  const pure = num(touch) > 0 && piece ? (num(piece.netWt) * num(touch)) / 100 : 0;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Undo2} title="SKU Reversal / Barcode Return" subtitle="Scan tagged items to reverse them back into bulk stock or convert them to old gold scrap" onRefresh={() => setReload((n) => n + 1)}>
        <StatBox label="Total Reversals" value={s.count ?? '…'} icon={Layers} />
      </PageHead>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[['Total Reversals', s.count ?? '…', Layers, 'bg-gray-50 text-gray-600'], ['Returned to Stock', `${g3(s.returnedGross)}g`, ArrowLeft, 'bg-emerald-50 text-emerald-600'], ['Converted to Old Gold', `${g3(s.oldGoldGross)}g`, Flame, 'bg-amber-50 text-amber-600']].map(([l, v, I, t]) => (
          <div key={l} className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3"><span className={`w-10 h-10 rounded-xl flex items-center justify-center ${t}`}><I className="w-5 h-5" /></span><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{l}</p><p className="text-lg font-bold font-mono text-gray-900">{v}</p></div></div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-4 items-start">
        <div className="bg-white rounded-2xl shadow-soft p-4 space-y-4">
          <ScanBox onScan={scan} busy={busy} button="Fetch SKU" placeholder="Scan or enter barcode / SKU…" />
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          {!piece ? (
            <div className="py-10 text-center"><span className="mx-auto mb-2 flex w-10 h-10 items-center justify-center rounded-xl bg-gray-50 text-gray-400"><Tag className="w-5 h-5" /></span><p className="text-sm font-medium text-gray-700">Waiting for barcode scan…</p><p className="text-xs text-gray-400">Scan or enter an in-stock barcode to view its details and reverse it.</p></div>
          ) : <>
            <PieceSummary p={piece} />
            {piece.status === 'IN_STOCK' && <>
              <div className="grid grid-cols-2 gap-2">
                {[['RETURN_TO_STOCK', 'Return to Bulk Stock', 'Weight goes back to a non-barcode product', ArrowLeft], ['OLD_GOLD', 'Convert to Old Gold', 'Weight goes into the old gold pool for melting', Flame]].map(([v, l, d, I]) => (
                  <button key={v} onClick={() => setMode(v)} aria-pressed={mode === v} className={`text-left rounded-xl border-2 p-3 ${mode === v ? 'border-brand-400 bg-brand-50/50' : 'border-gray-200'}`}>
                    <span className="flex items-center gap-2 text-sm font-semibold text-gray-900"><I className="w-4 h-4" /> {l}</span><span className="block text-[11px] text-gray-500 mt-0.5">{d}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mode === 'RETURN_TO_STOCK'
                  ? <label><span className={LB}>Bulk product *</span><select value={productId} onChange={(e) => setProductId(e.target.value)} className={IN}><option value="">Choose non-barcode product…</option>{bulk.map((b) => <option key={b.id} value={b.id}>{b.name} · {g3(b.grossWt)} g in stock</option>)}</select></label>
                  : <div className="grid grid-cols-2 gap-2"><Field label="Touch % *" value={touch} onChange={(e) => setTouch(e.target.value)} inputMode="decimal" mono /><div><span className={LB}>Pure</span><p className="h-10 flex items-center px-3 rounded-lg bg-gray-50 font-mono text-sm font-semibold">{pure.toFixed(3)} g</p></div></div>}
                <Field label="Reason *" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Damaged, re-design, melting" />
              </div>
              <div className="flex justify-end"><button onClick={execute} disabled={busy} className="flex items-center gap-1.5 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide disabled:opacity-50"><Undo2 className="w-4 h-4" /> {busy ? 'Working…' : 'Execute Reversal'}</button></div>
            </>}
          </>}
        </div>
        <Card title="Filter Reversal History" icon={Filter}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2"><Field label="From" type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} /><Field label="To" type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} /></div>
            <Field label="Search barcode" value={filter.barcode} onChange={(e) => setFilter({ ...filter, barcode: e.target.value })} placeholder="e.g. G0126…" />
            <button onClick={() => { setApplied(filter); setPage(1); }} className="w-full flex items-center justify-center gap-1.5 h-10 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase"><Search className="w-4 h-4" /> Filter Records</button>
          </div>
        </Card>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="flex items-center justify-between p-4"><p className="text-xs font-bold uppercase tracking-wider text-gray-800">Reversal History Log</p>
          <span className="flex gap-1.5"><Chip s="Return to stock" tone="bg-emerald-50 text-emerald-700 border-emerald-200" /><Chip s="Old gold scrap" tone="bg-amber-50 text-amber-700 border-amber-200" /></span></div>
        <div className="overflow-x-auto"><table className="w-full"><thead className="bg-gray-50"><tr>{['No', 'Barcode', 'Product', 'Mode / Target', 'Gross / Net (g)', 'Pure (g)', 'Reason', 'Date', 'Operator'].map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
          <tbody>
            {!hist && <Empty cols={9} title="Loading…" />}
            {hist && !hist.data.length && <Empty cols={9} icon={Undo2} title="No reversals in this period" />}
            {hist?.data.map((r) => (
              <tr key={r.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2 font-mono">{r.reversalNo}</td><td className="px-3 py-2 font-mono font-semibold text-gray-900">{r.barcode}</td><td className="px-3 py-2">{r.product}</td>
                <td className="px-3 py-2"><Chip s={r.mode === 'OLD_GOLD' ? 'Old gold' : r.target} tone={r.mode === 'OLD_GOLD' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'} /></td>
                <td className="px-3 py-2 font-mono">{g3(r.grossWt)} / {g3(r.netWt)}</td><td className="px-3 py-2 font-mono">{r.pureWt === null ? '—' : `${g3(r.pureWt)} @ ${r.touch}%`}</td>
                <td className="px-3 py-2 max-w-xs truncate" title={r.reason}>{r.reason}</td><td className="px-3 py-2 whitespace-nowrap">{dt(r.createdAt)}</td><td className="px-3 py-2">{r.operator || '—'}</td>
              </tr>
            ))}
          </tbody></table></div>
        {hist?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={hist.pages} total={hist.total} limit={50} onPage={setPage} /></div>}
      </div>
    </div>
  );
}

function PieceSummary({ p }) {
  return (
    <div className="rounded-xl border border-gray-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="col-span-2"><p className="font-mono text-lg font-bold text-gray-900">{p.barcode} <Chip s={p.status} /></p><p className="text-xs text-gray-500">{p.model} · <span className="font-mono">{p.designCode}</span>{p.product ? ` · ${p.product}` : ''}</p><p className="text-[11px] text-gray-400">{p.branch}{p.purity ? ` · ${p.purity}` : ''}{p.huid ? ` · HUID ${p.huid}` : ''} · stone {g3(p.stoneWt)} g · tag {g3(p.tagWt)} g</p></div>
      {[['Gross', p.grossWt], ['Net', p.netWt]].map(([l, v]) => <div key={l}><p className={LB}>{l}</p><p className="font-mono text-base font-semibold">{g3(v)} g</p></div>)}
    </div>
  );
}

// ── SKU Alteration / Weight Transfer ─────────────────────

export function SkuAlterationPage() {
  const [piece, setPiece] = useState(null);
  const [bulk, setBulk] = useState([]);
  const [f, setF] = useState({ grossWt: '', stoneWt: '', productId: '', reason: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(null);
  const scale = useScale();
  useEffect(() => { api.get('/inventory/sku/bulk-products').then((r) => setCount(r.data.length)).catch(() => {}); }, []);
  const scan = async (code) => {
    setMsg(null); setBusy(true);
    try {
      const { data } = await api.get(`/inventory/sku/piece/${encodeURIComponent(code)}`);
      setPiece(data); setF({ grossWt: g3(data.grossWt), stoneWt: g3(data.stoneWt ?? 0), productId: '', reason: '' });
      if (data.status !== 'IN_STOCK') setMsg({ tone: 'amber', text: `${data.barcode} is ${data.status.replace(/_/g, ' ').toLowerCase()}. Only pieces in stock can be altered.` });
      const b = await api.get('/inventory/sku/bulk-products', { params: { branchId: data.branchId } }); setBulk(b.data);
    } catch (e) { setPiece(null); setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); } finally { setBusy(false); }
  };
  const dGross = piece ? num(f.grossWt) - num(piece.grossWt) : 0;
  const dStone = piece ? num(f.stoneWt) - num(piece.stoneWt) : 0;
  const prod = bulk.find((b) => b.id === f.productId);
  const save = async () => {
    setMsg(null);
    if (!f.productId) return setMsg({ tone: 'red', text: 'Choose the bulk product' });
    if (f.reason.trim().length < 3) return setMsg({ tone: 'red', text: 'Enter a reason' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/sku/alterations', { barcode: piece.barcode, ...f });
      setPiece(data.piece); setF({ grossWt: g3(data.piece.grossWt), stoneWt: g3(data.piece.stoneWt ?? 0), productId: '', reason: '' });
      const b = await api.get('/inventory/sku/bulk-products', { params: { branchId: data.piece.branchId } }); setBulk(b.data);
      setMsg({ tone: 'green', text: `${data.piece.barcode} updated: ${g3(data.piece.grossWt)} g gross, ${g3(data.piece.netWt)} g net.` });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the alteration') }); } finally { setBusy(false); }
  };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={SlidersHorizontal} title="SKU Alteration / Weight Transfer" subtitle="Transfer gross and stone weight between in-stock barcodes and the loose bulk stock balance">
        <StatBox label="Bulk Products" value={count ?? '…'} icon={Layers} />
        <HeadBtn icon={RotateCcw} onClick={() => { setPiece(null); setMsg(null); }}>Reset Form</HeadBtn>
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-4"><ScanBox onScan={scan} busy={busy} button="Fetch Barcode" placeholder="Scan or enter barcode / SKU (in-stock barcodes only)…" /></div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft p-4">
        {!piece ? (
          <div className="py-12 text-center"><span className="mx-auto mb-2 flex w-10 h-10 items-center justify-center rounded-xl bg-gray-50 text-gray-400"><Boxes className="w-5 h-5" /></span><p className="text-sm font-medium text-gray-700">No SKU scanned</p><p className="text-xs text-gray-400">Scan or enter an in-stock barcode above to load its weights.</p></div>
        ) : <div className="space-y-4">
          <PieceSummary p={piece} />
          {piece.status === 'IN_STOCK' && <>
            <div className="flex items-center justify-between"><p className={LB}>New weights</p><ScaleButton scale={scale} onUse={(w) => setF({ ...f, grossWt: w.toFixed(3) })} /></div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Field label="New gross (g)" value={f.grossWt} onChange={(e) => setF({ ...f, grossWt: e.target.value })} inputMode="decimal" mono />
              <Field label="New stone (g)" value={f.stoneWt} onChange={(e) => setF({ ...f, stoneWt: e.target.value })} inputMode="decimal" mono />
              <div><span className={LB}>New net</span><p className="h-10 flex items-center px-3 rounded-lg bg-gray-50 font-mono text-sm font-semibold">{(num(f.grossWt) - num(f.stoneWt)).toFixed(3)} g</p></div>
              <div><span className={LB}>Change</span><p className={`h-10 flex items-center px-3 rounded-lg font-mono text-sm font-semibold ${dGross > 0 ? 'bg-amber-50 text-amber-700' : dGross < 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-50'}`}>{dGross >= 0 ? '+' : ''}{dGross.toFixed(3)} g gross{dStone ? ` · ${dStone >= 0 ? '+' : ''}${dStone.toFixed(3)} stone` : ''}</p></div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label><span className={LB}>Bulk product (loose stock) *</span><select value={f.productId} onChange={(e) => setF({ ...f, productId: e.target.value })} className={IN}><option value="">Choose non-barcode product…</option>{bulk.map((b) => <option key={b.id} value={b.id}>{b.name} · {g3(b.grossWt)} g gross</option>)}</select></label>
              <Field label="Reason *" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. Resized, stone replaced" />
            </div>
            {prod && (dGross || dStone) ? <p className="text-xs text-gray-600">{dGross > 0 ? <>Takes <b>{dGross.toFixed(3)} g</b> from</> : <>Returns <b>{Math.abs(dGross).toFixed(3)} g</b> to</>} {prod.name} (now {g3(prod.grossWt)} g at this branch).{dGross > prod.grossWt && <span className="text-red-600"> Not enough bulk stock.</span>}</p> : null}
            <div className="flex justify-end"><button onClick={save} disabled={busy || (!dGross && !dStone)} className="flex items-center gap-1.5 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save Alteration'}</button></div>
          </>}
        </div>}
      </div>
    </div>
  );
}

// ── Tag Weight Settings ──────────────────────────────────

export function TagWeightPage() {
  const lists = useFilters();
  const branches = useBranches();
  const [f, setF] = useState({ categoryId: '', productId: '', branchId: '', from: '', to: '', search: '' });
  const [pending, setPending] = useState(null);
  const [verified, setVerified] = useState(null);
  const [pp, setPp] = useState(1);
  const [vp, setVp] = useState(1);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(null); // { id, value }
  const [msg, setMsg] = useState(null);
  const scale = useScale();
  const params = useMemo(() => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '')), [f]);
  useEffect(() => { api.get('/inventory/sku/tag-weights', { params: { ...params, tab: 'pending', page: pp } }).then((r) => setPending(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load') })); }, [params, pp, reload]);
  useEffect(() => { api.get('/inventory/sku/tag-weights', { params: { ...params, tab: 'verified', page: vp } }).then((r) => setVerified(r.data)).catch(() => {}); }, [params, vp, reload]);
  const counts = pending?.counts || {};
  const save = async (p, value) => {
    setMsg(null);
    try { await api.put(`/inventory/sku/tag-weights/${p.id}`, { tagWeight: value }); setEditing(null); setReload((n) => n + 1); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the tag weight') }); }
  };
  const begin = (p) => setEditing({ id: p.id, value: scale.connected && scale.weight !== null ? Math.max(0, scale.weight - num(p.grossWt)).toFixed(3) : String(p.tagWt ?? p.defaultTagWeight ?? '') });
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setPp(1); setVp(1); };
  const Editor = ({ p }) => (
    <form onSubmit={(e) => { e.preventDefault(); save(p, editing.value); }} className="flex items-center justify-end gap-1">
      <input autoFocus value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} inputMode="decimal" className="h-8 w-20 rounded-md border border-gray-200 px-2 text-right text-xs font-mono" aria-label="Tag weight" />
      <button className="h-8 px-2 rounded-md bg-gray-900 text-white text-[10px] font-bold">SAVE</button>
      <button type="button" onClick={() => setEditing(null)} className="h-8 px-1 text-gray-400" aria-label="Cancel"><X className="w-4 h-4" /></button>
    </form>
  );
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Tag} title="Tag Weight Settings" subtitle="Calibrate and assign barcode tag weights using a digital scale or manual entry" onRefresh={() => setReload((n) => n + 1)}>
        <StatBox label="Pending / Verified" value={pending ? `${counts.pending} / ${counts.verified}` : '…'} icon={Tag} />
        <ScaleButton scale={scale} />
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Sel label="Category" value={f.categoryId} onChange={(v) => set('categoryId', v)} options={opt(lists.categories)} all="All Categories" />
        <Sel label="Product" value={f.productId} onChange={(v) => set('productId', v)} options={opt(lists.products)} all="All Products" />
        <Sel label="Branch" value={f.branchId} onChange={(v) => set('branchId', v)} options={opt(branches)} all="All Branches" />
        <Field label="From Date" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} />
        <Field label="To Date" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} />
        <Field label="Scan / Search Barcode" value={f.search} onChange={(e) => set('search', e.target.value)} placeholder="Scan or enter…" />
      </div>
      {scale.connected && <Alert tone="green">Scale connected. Put the tagged piece on the scale and press Assign: the tag weight is filled as scale reading − gross weight.</Alert>}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
          <div className="flex items-center justify-between gap-2 p-4">
            <div className="flex items-center gap-2"><span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center"><AlertTriangle className="w-4 h-4" /></span><div><p className="text-xs font-bold uppercase tracking-wider text-gray-800">Pending Tag Weights</p><p className="text-[11px] text-gray-400">Awaiting scale calibration</p></div></div>
            <span className="flex gap-1.5"><Chip s={`${counts.pending ?? 0} items`} tone="bg-amber-50 text-amber-700 border-amber-200" /><Chip s={`${g3(counts.pendingGross)}g`} tone="bg-gray-50 text-gray-600 border-gray-200" /></span>
          </div>
          <div className="overflow-x-auto max-h-[60vh] overflow-y-auto"><table className="w-full"><thead className="bg-gray-50 sticky top-0"><tr><Th>Barcode</Th><Th>Product</Th><Th right>Gross Wt</Th><Th right>Action</Th></tr></thead>
            <tbody>
              {pending && !pending.data.length && <Empty cols={4} icon={CheckCircle2} title="No pending tag weights" />}
              {pending?.data.map((p) => (
                <tr key={p.id} className="border-b border-gray-50 text-xs">
                  <td className="px-3 py-2"><span className="font-mono font-semibold text-gray-900">{p.barcode}</span><span className="block text-[10px] font-bold text-red-500">REQUIRED</span></td>
                  <td className="px-3 py-2"><span className="block text-gray-900">{p.product || p.model}</span><span className="text-[10px] text-gray-400">{p.category || p.purity || ''}</span></td>
                  <td className="px-3 py-2 text-right font-mono">{g3(p.grossWt)}g</td>
                  <td className="px-3 py-2 text-right">{editing?.id === p.id ? <Editor p={p} /> : <button onClick={() => begin(p)} className="h-7 px-3 rounded-full bg-gray-900 text-white text-[10px] font-bold uppercase">Assign</button>}</td>
                </tr>
              ))}
            </tbody></table></div>
          {pending?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={pp} pages={pending.pages} total={counts.pending} limit={50} onPage={setPp} /></div>}
        </div>
        <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
          <div className="flex items-center justify-between gap-2 p-4">
            <div className="flex items-center gap-2"><span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><CheckCircle2 className="w-4 h-4" /></span><div><p className="text-xs font-bold uppercase tracking-wider text-gray-800">Verified Tag Weights</p><p className="text-[11px] text-gray-400">Completed assignments</p></div></div>
            <span className="flex gap-1.5"><Chip s={`${counts.verified ?? 0} verified`} tone="bg-emerald-50 text-emerald-700 border-emerald-200" /><Chip s={`Tot: ${g3(counts.verifiedGross)}g`} tone="bg-gray-50 text-gray-600 border-gray-200" /></span>
          </div>
          <div className="overflow-x-auto max-h-[60vh] overflow-y-auto"><table className="w-full"><thead className="bg-gray-50 sticky top-0"><tr><Th>Barcode</Th><Th right>Gross</Th><Th right>Tag</Th><Th right>Total</Th><Th right>Net</Th><Th right>Actions</Th></tr></thead>
            <tbody>
              {verified && !verified.data.length && <Empty cols={6} icon={Tag} title="No verified tag weights yet" />}
              {verified?.data.map((p) => (
                <tr key={p.id} className="border-b border-gray-50 text-xs">
                  <td className="px-3 py-2"><span className="font-mono font-semibold text-emerald-700">{p.barcode}</span><span className="block text-[10px] text-gray-400">{p.product || p.model}</span></td>
                  <td className="px-3 py-2 text-right font-mono">{g3(p.grossWt)}g</td><td className="px-3 py-2 text-right font-mono text-amber-600">{g3(p.tagWt)}g</td>
                  <td className="px-3 py-2 text-right font-mono">{(num(p.grossWt) + num(p.tagWt)).toFixed(3)}g</td><td className="px-3 py-2 text-right font-mono text-emerald-700">{g3(p.netWt)}g</td>
                  <td className="px-3 py-2">{editing?.id === p.id ? <Editor p={p} /> : <div className="flex justify-end gap-1">
                    <button onClick={() => begin(p)} aria-label={`Edit ${p.barcode}`} className="w-7 h-7 rounded-lg bg-gray-50 flex items-center justify-center text-gray-500"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => save(p, '')} aria-label={`Clear ${p.barcode}`} title="Move back to pending" className="w-7 h-7 rounded-lg bg-red-50 flex items-center justify-center text-red-500"><ArrowLeft className="w-3.5 h-3.5" /></button>
                  </div>}</td>
                </tr>
              ))}
            </tbody></table></div>
          {verified?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={vp} pages={verified.pages} total={counts.verified} limit={50} onPage={setVp} /></div>}
        </div>
      </div>
    </div>
  );
}

