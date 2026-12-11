import { useState, useEffect, useMemo, Fragment } from 'react';
import { Box, Archive, BookOpen, List, Activity, TrendingUp, Hexagon, ArrowDownLeft, DollarSign, ScanLine, RefreshCw, FileSpreadsheet, Printer, ChevronDown, ChevronRight, Truck, Shield, Users, Building2, Gem } from 'lucide-react';
import api from '../../services/api.js';
import { Alert, useFinanceMeta, today, fmtDate } from '../finance/financeUi.jsx';
import { useLookups } from '../inventory/ProcurementPages.jsx';
import { errText, IN, LB, g3, inr, Chip, PageHead, downloadExcel, printTable } from '../inventory/skuKit.jsx';

// Reports module → Stock reports. Data: /api/report-center/stock/*

const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA'); };
const KIND = { BARCODE: 'Barcoded', NON_BARCODE: 'Non-barcode' };
const n3 = (v) => g3(v ?? 0);

/** Lookups for filters: branches, categories, purities, products */
function useFilterData() {
  const meta = useFinanceMeta();
  const { purities } = useLookups();
  const [cats, setCats] = useState([]);
  const [products, setProducts] = useState([]);
  useEffect(() => {
    api.get('/masters/categories', { params: { limit: 200 } }).then((r) => setCats(r.data.data || [])).catch(() => {});
    api.get('/products', { params: { limit: 500 } }).then((r) => setProducts(r.data.data || [])).catch(() => {});
  }, []);
  return { branches: meta.branches, cats, purities, products };
}
/** Filter bar: fields = list of keys among branchId, categoryId, purityId, productId, stockType, from, to, asOf, search */
function Filters({ fields, value, onChange, onRun, busy, data, labels = {} }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const sel = (k, label, opts, all) => <label key={k}><span className={LB}>{label}</span><select value={value[k] || ''} onChange={set(k)} className={IN}><option value="">{all}</option>{opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>;
  const prods = data.products.filter((p) => !value.categoryId || p.categoryId === value.categoryId);
  const F = {
    branchId: () => sel('branchId', 'Branch Location', data.branches, 'All Branches'),
    categoryId: () => sel('categoryId', labels.categoryId || 'Product Category', data.cats, 'All Categories'),
    purityId: () => sel('purityId', 'Purity', data.purities, 'All Purities'),
    productId: () => sel('productId', labels.productId || 'Specific Product', prods, labels.productAll || 'All Products'),
    stockType: () => <label key="st"><span className={LB}>Stock Type</span><select value={value.stockType || ''} onChange={set('stockType')} className={IN}><option value="">All Items</option><option value="BARCODE">Barcoded</option><option value="NON_BARCODE">Non-barcode</option></select></label>,
    from: () => <label key="from"><span className={LB}>From Date</span><input type="date" value={value.from || ''} onChange={set('from')} className={IN} /></label>,
    to: () => <label key="to"><span className={LB}>To Date</span><input type="date" value={value.to || ''} onChange={set('to')} className={IN} /></label>,
    asOf: () => <label key="asOf"><span className={LB}>As Of Date</span><input type="date" value={value.asOf || ''} max={today()} onChange={set('asOf')} className={IN} /></label>,
    type: () => <label key="type"><span className={LB}>Movement Type</span><select value={value.type || ''} onChange={set('type')} className={IN}><option value="">All Movement Types</option><option value="IN">Inward</option><option value="OUT">Outward</option></select></label>,
    search: () => <label key="search"><span className={LB}>Search</span><input value={value.search || ''} onChange={set('search')} placeholder={labels.search || 'Product, barcode…'} className={IN} /></label>,
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); onRun(); }} className="bg-white rounded-2xl shadow-soft p-4">
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-3">Filter Criteria</p>
      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
        {fields.map((k) => F[k]())}
        <button disabled={busy} className="flex items-center justify-center gap-1.5 h-10 rounded-xl bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-50"><RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} /> {busy ? 'Loading…' : 'Refresh Report'}</button>
      </div>
    </form>
  );
}
/** Runs a report endpoint with the filter values (empty values dropped) */
function useReport(url, initial, { auto = true } = {}) {
  const [f, setF] = useState(initial);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = (v = f) => { setBusy(true); setError(''); api.get(url, { params: Object.fromEntries(Object.entries(v).filter(([, x]) => x)) }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not build the report')); }).finally(() => setBusy(false)); };
  useEffect(() => { if (auto) run(initial); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { f, setF, data, error, busy, run };
}
function Shell({ icon, title, badge, subtitle, stats = [], exportRows, children }) {
  const x = exportRows?.();
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={icon} title={title} badge={badge} subtitle={subtitle}>
        {stats.map(([l, v]) => <div key={l} className="flex flex-col justify-center h-12 px-4 rounded-2xl bg-white border border-gray-200"><span className="text-[9px] font-bold uppercase tracking-wider text-gray-400">{l}</span><span className="text-sm font-bold font-mono">{v}</span></div>)}
        {x && <>
          <button onClick={() => downloadExcel(`${title.toLowerCase().replace(/\W+/g, '-')}.xlsx`, x.headers, x.rows)} disabled={!x.rows.length} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-emerald-600 text-white text-xs font-bold disabled:opacity-40"><FileSpreadsheet className="w-4 h-4" /> Excel</button>
          <button onClick={() => printTable(title, x.headers, x.rows, x.subtitle || '')} disabled={!x.rows.length} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 text-white text-xs font-bold disabled:opacity-40"><Printer className="w-4 h-4" /> Print</button>
        </>}
      </PageHead>
      {children}
    </div>
  );
}
/** cols: [{ h, k | v(row), right?, cls? }] */
function Table({ cols, rows, empty = 'No records found', total, onRow }) {
  return (
    <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
      <table className="w-full"><thead className="bg-gray-50 border-b border-gray-100"><tr>{cols.map((c) => <th key={c.h} className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${c.right ? 'text-right' : 'text-left'}`}>{c.h}</th>)}</tr></thead>
        <tbody>
          {!rows.length && <tr><td colSpan={cols.length} className="px-4 py-14 text-center"><Box className="w-6 h-6 mx-auto text-gray-300 mb-2" /><p className="text-sm text-gray-500">{empty}</p></td></tr>}
          {rows.map((r, i) => <tr key={r.key || r.id || i} onClick={onRow ? () => onRow(r) : undefined} className={`border-b border-gray-50 text-xs ${onRow ? 'cursor-pointer hover:bg-gray-50' : ''}`}>{cols.map((c) => <td key={c.h} className={`px-3 py-2 whitespace-nowrap ${c.right ? 'text-right font-mono' : ''} ${c.cls || ''}`}>{c.v ? c.v(r, i) : r[c.k]}</td>)}</tr>)}
        </tbody>
        {total && rows.length > 0 && <tfoot><tr className="bg-gray-900 text-white text-xs font-bold">{cols.map((c, i) => <td key={c.h} className={`px-3 py-2.5 ${c.right ? 'text-right font-mono' : ''}`}>{i === 0 ? 'TOTALS' : c.t ? c.t(total) : ''}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}
const Card = ({ label, value, sub, tone = 'border-gray-100', icon: Icon }) => (
  <div className={`bg-white rounded-2xl shadow-soft border ${tone} p-4`}><div className="flex justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{label}</span>{Icon && <Icon className="w-4 h-4 text-gray-400" />}</div>
    <p className="text-xl font-bold font-mono text-gray-900 mt-1">{value}</p>{sub && <p className="text-[10px] text-gray-500 font-mono">{sub}</p>}</div>
);
const Wt = ({ b }) => <><b>{n3(b?.gross)}</b><span className="text-gray-400"> / {n3(b?.net)}</span></>;

// ── Daily closing ────────────────────────────────────────

export function DailyClosingPage() {
  const d = useFilterData();
  const r = useReport('/report-center/stock/daily', { asOf: today(), branchId: '' });
  const t = r.data?.summary?.totals, c = r.data?.current;
  const B = (b) => `Net: ${n3(b?.net)}g · Pcs: ${b?.qty ?? 0}`;
  return (
    <Shell icon={Archive} title="Daily Closing Stock Report" badge="Reconciliation" subtitle="Daily stock reconciliation, custody tracking, and balance verification" stats={[['Total Net Wt', `${n3(t?.closing.net)}g`], ['Total Items', t?.closing.qty ?? '…']]}
      exportRows={() => r.data && { headers: ['Branch', 'Opening Qty', 'Opening Gross', 'In Qty', 'In Gross', 'Out Qty', 'Out Gross', 'Closing Qty', 'Closing Gross', 'Closing Net'], subtitle: `As of ${fmtDate(r.data.asOf)}`,
        rows: r.data.summary.rows.map((x) => [x.label, x.opening.qty, x.opening.gross, x.barcodedIn.qty + x.looseIn.qty, x.barcodedIn.gross + x.looseIn.gross, x.sales.qty + x.otherOut.qty, x.sales.gross + x.otherOut.gross, x.closing.qty, x.closing.gross, x.closing.net]) }}>
      <Filters fields={['branchId', 'asOf']} value={r.f} onChange={r.setF} onRun={() => r.run()} busy={r.busy} data={d} />
      {r.error && <Alert>{r.error}</Alert>}
      {t && <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <Card label="Opening Physical Stock" value={`${n3(t.opening.gross)} g`} sub={B(t.opening)} icon={Archive} />
        <Card label="Total Inward Movements" value={`+${n3(t.barcodedIn.gross + t.looseIn.gross)} g`} sub={`Net: +${n3(t.barcodedIn.net + t.looseIn.net)}g · Pcs: ${t.barcodedIn.qty + t.looseIn.qty}`} tone="border-emerald-100" icon={TrendingUp} />
        <Card label="Total Outward Movements" value={`-${n3(t.sales.gross + t.otherOut.gross)} g`} sub={`Net: -${n3(t.sales.net + t.otherOut.net)}g · Pcs: ${t.sales.qty + t.otherOut.qty}`} tone="border-red-100" icon={Activity} />
        <Card label="Closing Stock" value={`${n3(t.closing.gross)} g`} sub={B(t.closing)} tone="border-indigo-100" icon={Box} />
      </div>}
      {c && <><p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 px-1">Where barcoded stock is now</p>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          <Card label="In Showroom" value={`${n3(c.showroom.gross)} g`} sub={B(c.showroom)} icon={Building2} />
          <Card label="Company External Custody" value={`${n3(c.custody.gross)} g`} sub={`${B(c.custody)} · hallmark, repair, approval`} tone="border-amber-100" icon={Shield} />
          <Card label="Stock in Transit" value={`${n3(c.transit.gross)} g`} sub={B(c.transit)} icon={Truck} />
          <Card label="Total Company-Owned" value={`${n3(c.owned.gross)} g`} sub={B(c.owned)} tone="border-violet-100" icon={Gem} />
          <Card label="Customer Items Custody" value={`${n3(c.customerItems.gross)} g`} sub={`Net: ${n3(c.customerItems.net)}g · Pcs: ${c.customerItems.qty} · not our stock`} tone="border-dashed border-amber-300" icon={Users} />
        </div></>}
      {r.data && <Table rows={r.data.summary.rows} cols={[{ h: 'Branch', k: 'label' }, { h: 'Opening (g / net)', right: true, v: (x) => <Wt b={x.opening} /> }, { h: 'Inward', right: true, v: (x) => n3(x.barcodedIn.gross + x.looseIn.gross) },
        { h: 'Outward', right: true, v: (x) => n3(x.sales.gross + x.otherOut.gross) }, { h: 'Closing (g / net)', right: true, v: (x) => <Wt b={x.closing} /> }, { h: 'Closing Pcs', right: true, v: (x) => x.closing.qty }]} />}
    </Shell>
  );
}

// ── Current stock ────────────────────────────────────────

export function CurrentStockPage() {
  const d = useFilterData();
  const r = useReport('/report-center/stock/current', { search: '', branchId: '', categoryId: '' });
  const rows = r.data?.rows || [];
  return (
    <Shell icon={Box} title="Current Stock Balance" subtitle="Real-time inventory levels and low-stock warnings" stats={[['Total Stock', `${r.data?.totals.qty ?? 0} pcs`], ['Low Stock', r.data?.totals.low ?? 0]]}
      exportRows={() => ({ headers: ['Product', 'Category', 'Type', 'Barcodes', 'Status', 'Qty', 'Gross', 'Net'], rows: rows.map((x) => [x.product, x.category, KIND[x.kind], x.barcodes.join(' '), x.status, x.qty, x.gross, x.net]) })}>
      <Filters fields={['search', 'branchId', 'categoryId']} value={r.f} onChange={r.setF} onRun={() => r.run()} busy={r.busy} data={d} labels={{ search: 'Search product name or barcode…' }} />
      {r.error && <Alert>{r.error}</Alert>}
      <Table rows={rows} empty="No stock records found. Try adjusting your category or branch filters." cols={[{ h: '#', v: (_, i) => i + 1 }, { h: 'Product Details', v: (x) => <b>{x.product}<span className="block text-[10px] font-normal text-gray-400">{x.purity}</span></b> },
        { h: 'Category', k: 'category' }, { h: 'Type', v: (x) => KIND[x.kind] }, { h: 'Barcode', v: (x) => <span className="font-mono text-[10px] text-gray-500">{x.barcodes.join(', ')}{x.qty > x.barcodes.length && x.kind === 'BARCODE' ? '…' : ''}</span> },
        { h: 'Status', v: (x) => <Chip s={x.status === 'OK' ? 'IN STOCK' : x.status === 'LOW' ? 'LOW' : 'OUT'} tone={x.status === 'OK' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'} /> },
        { h: 'Gross (g)', right: true, v: (x) => n3(x.gross) }, { h: 'Stock Qty', right: true, k: 'qty' }]} />
    </Shell>
  );
}

// ── Stock balance / counting ─────────────────────────────

const GROUPS = [['stockType', 'Stock Type'], ['branch', 'Branch'], ['category', 'Category'], ['stockType+branch', 'Stock Type + Branch'], ['', 'None (Flat)']];
function Grouped({ rows, by, cols, totalsOf }) {
  const [closed, setClosed] = useState(new Set());
  const keyOf = (r) => (by === 'stockType+branch' ? `${KIND[r.stockType]} · ${r.branch}` : by === 'stockType' ? KIND[r.stockType] : by ? r[by] : '');
  const groups = useMemo(() => { const m = new Map(); for (const r of rows) { const k = keyOf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return [...m]; }, [rows, by]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!by) return <Table rows={rows} cols={cols} total={totalsOf(rows)} />;
  return groups.map(([k, list]) => { const t = totalsOf(list), open = !closed.has(k); return (
    <div key={k} className="bg-white rounded-2xl shadow-soft overflow-hidden">
      <button onClick={() => { const n = new Set(closed); if (open) n.add(k); else n.delete(k); setClosed(n); }} className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 text-left">
        <span className="flex items-center gap-2 text-sm font-bold">{open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />} {k} <span className="text-[10px] font-normal text-gray-500">{list.length} items</span></span>
        <span className="text-[11px] font-mono text-gray-600">Qty: {t.qty} · Net: {n3(t.net)}g · Pure: {n3(t.pure)}g</span>
      </button>
      {open && <Table rows={list} cols={cols} total={t} />}
    </div>
  ); });
}
const sumRows = (list) => Object.fromEntries(['qty', 'gross', 'stone', 'tag', 'total', 'net', 'pure', 'cost'].map((k) => [k, k === 'qty' ? list.reduce((s, r) => s + (r[k] || 0), 0) : Math.round(list.reduce((s, r) => s + Math.round((r[k] || 0) * 1000), 0)) / 1000]));
const countCols = [{ h: 'Product', v: (x) => <b>{x.product}<span className="font-normal text-gray-400"> ({x.purity})</span></b> }, { h: 'Category', k: 'category' }, { h: 'Qty', right: true, k: 'qty', t: (t) => t.qty },
  ...['gross', 'stone', 'tag', 'total', 'net', 'pure'].map((k) => ({ h: `${k === 'total' ? 'Total' : k[0].toUpperCase() + k.slice(1)} Wt (g)`, right: true, v: (x) => n3(x[k]), t: (t) => n3(t[k]) }))];
function CountingReport({ title, badge, subtitle, defaultGroup }) {
  const d = useFilterData();
  const r = useReport('/report-center/stock/counting', { branchId: '', categoryId: '', purityId: '', productId: '', stockType: '' });
  const [by, setBy] = useState(defaultGroup);
  const rows = r.data?.rows || [], t = r.data?.totals || {};
  return (
    <Shell icon={Box} title={title} badge={badge} subtitle={subtitle} stats={[['Total Net Wt', `${n3(t.net)}g`], ['Total Items', t.qty ?? '…']]}
      exportRows={() => ({ headers: ['Stock Type', 'Branch', 'Category', 'Product', 'Purity', 'Qty', 'Gross', 'Stone', 'Tag', 'Total', 'Net', 'Pure'], rows: rows.map((x) => [KIND[x.stockType], x.branch, x.category, x.product, x.purity, x.qty, x.gross, x.stone, x.tag, x.total, x.net, x.pure]) })}>
      <Filters fields={['branchId', 'categoryId', 'purityId', 'productId', 'stockType']} value={r.f} onChange={r.setF} onRun={() => r.run()} busy={r.busy} data={d} />
      {r.error && <Alert>{r.error}</Alert>}
      <div className="flex flex-wrap items-center gap-2"><span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Group by:</span>{GROUPS.map(([k, l]) => <button key={l} onClick={() => setBy(k)} aria-pressed={by === k} className={`h-8 px-3 rounded-full border text-[11px] font-semibold ${by === k ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-200 text-gray-600 bg-white'}`}>{l}</button>)}</div>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">{[['Total Qty', t.qty], ['Gross Wt (g)', n3(t.gross)], ['Stone Wt (g)', n3(t.stone)], ['Tag Wt (g)', n3(t.tag)], ['Total Wt (g)', n3(t.total)], ['Net Wt (g)', n3(t.net)], ['Pure Wt (g)', n3(t.pure)]].map(([l, v]) => <Card key={l} label={l} value={v ?? '…'} />)}</div>
      {r.data && <Grouped rows={rows} by={by} cols={countCols} totalsOf={sumRows} />}
    </Shell>
  );
}
export const StockBalancePage = () => <CountingReport title="Stock Balance Report" subtitle="Breakdown of barcoded and non-barcode stock now, with pure weight" defaultGroup="stockType" />;
export const StockCountingPage = () => <CountingReport title="Stock Counting Report" badge="Approved Stock Summary" subtitle="Counting sheet by stock type, branch and category" defaultGroup="stockType" />;

// ── Carat-wise ───────────────────────────────────────────

function CaratReport({ sales }) {
  const d = useFilterData();
  const r = useReport('/report-center/stock/carat', { mode: sales ? 'SALES' : 'STOCK', from: sales ? monthStart() : '', to: sales ? today() : '', branchId: '', categoryId: '', purityId: '', productId: '', search: '' });
  const rows = r.data?.rows || [], t = r.data?.totals || {};
  return (
    <Shell icon={Gem} title={sales ? 'Sales Stock Carat-Wise Report' : 'Stock Carat-Wise Report'} badge={sales ? 'Sales Summary View' : 'Stock Summary View'} subtitle={`Category → Purity → Product → Stone details${sales ? ' (invoiced sales only)' : ''}`}
      exportRows={() => ({ headers: ['Category', 'Purity', 'Product', 'Stone', 'Shape', 'Qty', 'Stone Pcs', 'Carat', 'Gross', 'Net'], rows: rows.map((x) => [x.category, x.purity, x.product, x.stone, x.shape, x.qty, x.stonePcs, x.carat, x.gross, x.net]) })}>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">{[[sales ? 'Total Sold Items' : 'Total Stock Items', t.items], ['Total Stone Pcs', t.stonePcs], ['Total Stone Carat', t.carat?.toFixed(3)], ['Total Gross Wt', n3(t.gross)], ['Total Net Wt', n3(t.net)]].map(([l, v]) => <Card key={l} label={l} value={v ?? '…'} />)}</div>
      <Filters fields={['from', 'to', 'categoryId', 'purityId', 'productId', 'branchId', 'search']} value={r.f} onChange={r.setF} onRun={() => r.run()} busy={r.busy} data={d} labels={{ search: 'Search product, stone…' }} />
      {r.error && <Alert>{r.error}</Alert>}
      <Table rows={rows} cols={[{ h: '#', v: (_, i) => i + 1 }, { h: 'Category', k: 'category' }, { h: 'Purity', v: (x) => <Chip s={x.purity} tone="bg-amber-50 text-amber-700 border-amber-200" /> }, { h: 'Product', v: (x) => <b>{x.product}</b> },
        { h: 'Stone Name / Type', v: (x) => <span className="text-indigo-700 font-semibold">{x.stone}</span> }, { h: 'Shape / Cut', k: 'shape' }, { h: 'Color / Clarity', v: () => '—' },
        { h: 'Stock Qty (Pcs)', right: true, k: 'qty' }, { h: 'Total Stone Pcs', right: true, k: 'stonePcs' }, { h: 'Total Stone Carat (Ct)', right: true, v: (x) => x.carat.toFixed(3) }, { h: 'Total Gross Wt (g)', right: true, v: (x) => n3(x.gross) }, { h: 'Total Net Wt (g)', right: true, v: (x) => n3(x.net) }]} />
      <p className="text-[10px] text-gray-400">Stones come from each piece's design model. Colour and clarity are not recorded on models yet.</p>
    </Shell>
  );
}
export const CaratStockPage = () => <CaratReport />;
export const CaratSalesPage = () => <CaratReport sales />;

// ── Touch-wise ───────────────────────────────────────────

export function TouchWisePage() {
  const d = useFilterData();
  const r = useReport('/report-center/stock/touch', { branchId: '', categoryId: '', purityId: '', productId: '', stockType: '' });
  const [open, setOpen] = useState(null);
  const rows = r.data?.rows || [];
  const byType = useMemo(() => { const m = new Map(); rows.forEach((x) => { if (!m.has(x.stockType)) m.set(x.stockType, []); m.get(x.stockType).push(x); }); return [...m]; }, [rows]);
  return (
    <Shell icon={Box} title="Touch Wise Stock Balance Report" subtitle="Barcoded and non-barcode stock by touch (purity)" stats={[['Total Net Wt', `${n3(r.data?.totals.net)}g`], ['Total Items', r.data?.totals.qty ?? '…']]}
      exportRows={() => ({ headers: ['Stock Type', 'Purity', 'Touch %', 'Qty', 'Gross', 'Stone', 'Net', 'Tag', 'Total', 'Pure'], rows: rows.map((x) => [KIND[x.stockType], x.purity, x.touch, x.qty, x.gross, x.stone, x.net, x.tag, x.total, x.pure]) })}>
      <Filters fields={['branchId', 'categoryId', 'purityId', 'productId', 'stockType']} value={r.f} onChange={r.setF} onRun={() => r.run()} busy={r.busy} data={d} />
      {r.error && <Alert>{r.error}</Alert>}
      {r.data && !rows.length && <div className="bg-white rounded-2xl shadow-soft py-12 text-center text-sm text-gray-400">No stock.</div>}
      {byType.map(([type, list]) => (
        <div key={type} className="space-y-2"><p className="flex items-center gap-2 text-sm font-bold uppercase"><span className="w-1.5 h-5 rounded bg-brand-500" /> {KIND[type]}</p>
          <div className="bg-white rounded-2xl shadow-soft overflow-x-auto"><table className="w-full"><thead className="border-b border-gray-100"><tr>{['', 'Purity', 'Touch', 'Quantity', 'Gross Weight', 'Stone Weight', 'Net Weight', 'Tag Weight', 'Total Weight', 'Pure Weight'].map((h, i) => <th key={h || i} className={`px-3 py-2.5 text-[10px] font-bold uppercase text-gray-500 ${i > 1 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
            <tbody>{list.map((x) => (<Fragment key={x.key}>
              <tr className="border-b border-gray-50 text-xs cursor-pointer hover:bg-gray-50" onClick={() => setOpen(open === x.key ? null : x.key)}><td className="px-3 py-2">{open === x.key ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</td><td className="px-3 py-2 font-bold">{x.purity}</td>
                {[`${x.touch.toFixed(2)}%`, x.qty, n3(x.gross), n3(x.stone), n3(x.net), n3(x.tag), n3(x.total), n3(x.pure)].map((v, i) => <td key={i} className="px-3 py-2 text-right font-mono">{v}</td>)}</tr>
              {open === x.key && x.items.map((it) => <tr key={it.key} className="bg-gray-50/70 text-[11px] text-gray-600"><td /><td className="px-3 py-1.5">{it.product} · {it.category} · {it.branch}</td><td />{[it.qty, n3(it.gross), n3(it.stone), n3(it.net), n3(it.tag), n3(it.total), n3(it.pure)].map((v, i) => <td key={i} className="px-3 py-1.5 text-right font-mono">{v}</td>)}</tr>)}
            </Fragment>))}</tbody></table></div></div>
      ))}
    </Shell>
  );
}

// ── Ledgers ──────────────────────────────────────────────

export function StockLedgerPage() {
  const d = useFilterData();
  const r = useReport('/report-center/stock/ledger', { productId: '', from: monthStart(), to: today(), branchId: '', filter: '' }, { auto: false });
  const x = r.data, rows = x?.rows || [];
  return (
    <Shell icon={BookOpen} title="Stock Ledger" subtitle="Chronological receipts, sales and running balance for one product"
      exportRows={() => ({ headers: ['Date', 'Reference', 'Type', 'Party', 'Barcode', 'In Qty', 'In Wt', 'Out Qty', 'Out Wt', 'Balance Qty', 'Balance Wt'], rows: rows.map((e) => [e.date, e.ref, e.type, e.party || '', e.barcode || '', e.inQty, e.inWt, e.outQty, e.outWt, e.balanceQty, e.balanceWt]) })}>
      {x && <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Card label="Opening Balance" value={`${n3(x.opening.wt)} g`} sub={`${x.opening.qty} pcs before ${fmtDate(x.from)}`} /><Card label="Total Inward" value={`+${n3(x.inward.wt)} g`} sub={`+${x.inward.qty} pcs in`} tone="border-emerald-100" />
        <Card label="Total Outward" value={`-${n3(x.outward.wt)} g`} sub={`-${x.outward.qty} pcs out`} tone="border-red-100" /><Card label="Closing Balance" value={`${n3(x.closing.wt)} g`} sub={`${x.closing.qty} pcs`} /></div>}
      <Filters fields={['productId', 'from', 'to', 'branchId']} value={r.f} onChange={r.setF} onRun={() => r.f.productId && r.run()} busy={r.busy} data={d} labels={{ productId: 'Select Product *', productAll: 'Choose a product…' }} />
      {r.error && <Alert>{r.error}</Alert>}
      {!x ? <div className="bg-white rounded-2xl shadow-soft py-14 text-center text-sm text-gray-500">Select a product and press Refresh Report to see its opening balance and movements.</div>
        : <Table rows={rows} empty="No movements in this period" cols={[{ h: 'Date', v: (e) => fmtDate(e.date) }, { h: 'Reference / Voucher', v: (e) => <span className="font-mono">{e.ref}</span> }, { h: 'Type', k: 'type' }, { h: 'Party', v: (e) => e.party || '—' }, { h: 'Barcode', v: (e) => <span className="font-mono">{e.barcode || '—'}</span> },
          { h: 'In Qty', right: true, k: 'inQty' }, { h: 'In Wt (g)', right: true, v: (e) => n3(e.inWt) }, { h: 'Out Qty', right: true, k: 'outQty' }, { h: 'Out Wt (g)', right: true, v: (e) => n3(e.outWt) }, { h: 'Balance Qty', right: true, k: 'balanceQty' }, { h: 'Balance Wt (g)', right: true, v: (e) => <b>{n3(e.balanceWt)}</b> }]} />}
    </Shell>
  );
}

export function BulkLedgerPage() {
  const d = useFilterData();
  const r = useReport('/report-center/stock/bulk-ledger', { productId: '', categoryId: '', type: '', branchId: '', from: monthStart(), to: today(), search: '' });
  const t = r.data?.totals, rows = r.data?.rows || [];
  return (
    <Shell icon={List} title="Bulk Stock Ledger" subtitle="Movement audit trail for non-barcode stock, old gold and loose metal"
      exportRows={() => ({ headers: ['Date', 'Source', 'Product', 'Category', 'Purity', 'Branch', 'Type', 'In Qty', 'In Wt', 'Out Qty', 'Out Wt', 'Running Bal'], rows: rows.map((e) => [e.date, e.ref, e.product, e.category, e.purity, e.branch, e.type, e.inQty, e.inWt, e.outQty, e.outWt, e.balanceWt]) })}>
      {t && <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Card label="Total Inward" value={`+${n3(t.inWt)} g`} sub={`+${t.inQty} pcs`} tone="border-emerald-100" /><Card label="Total Outward" value={`-${n3(t.outWt)} g`} sub={`-${t.outQty} pcs`} tone="border-red-100" />
        <Card label="Net Movement" value={`${t.net >= 0 ? '+' : ''}${n3(t.net)} g`} /><Card label="Transactions Audited" value={t.records} sub="Records" /></div>}
      <Filters fields={['productId', 'categoryId', 'type', 'branchId', 'from', 'to']} value={r.f} onChange={r.setF} onRun={() => r.run()} busy={r.busy} data={{ ...d, products: d.products.filter((p) => p.nonBarcode) }} />
      {r.error && <Alert>{r.error}</Alert>}
      <Table rows={rows} empty="No stock ledger records found" cols={[{ h: 'Date', v: (e) => fmtDate(e.date) }, { h: 'Voucher / Source', k: 'ref' }, { h: 'Product Name', v: (e) => <b>{e.product}</b> }, { h: 'Category', k: 'category' }, { h: 'Purity', k: 'purity' }, { h: 'Branch', k: 'branch' },
        { h: 'Type', v: (e) => <Chip s={e.type} tone={e.type === 'IN' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'} /> }, { h: 'In Qty', right: true, k: 'inQty' }, { h: 'In Wt (g)', right: true, v: (e) => n3(e.inWt) },
        { h: 'Out Qty', right: true, k: 'outQty' }, { h: 'Out Wt (g)', right: true, v: (e) => n3(e.outWt) }, { h: 'Running Bal (g)', right: true, v: (e) => <b>{n3(e.balanceWt)}</b> }]} />
    </Shell>
  );
}

// ── Period summaries (summary engine) ────────────────────

const Pair = (k, label, tone = '', value = false) => [
  { h: `${label} Qty`, right: true, cls: tone, v: (x) => x[k].qty, t: (t) => t[k].qty },
  value ? { h: `${label} Value`, right: true, cls: tone, v: (x) => inr(x[k].cost), t: (t) => inr(t[k].cost) } : { h: `${label} Gross`, right: true, cls: tone, v: (x) => n3(x[k].gross), t: (t) => n3(t[k].gross) },
  { h: `${label} Net`, right: true, cls: tone, v: (x) => n3(x[k].net), t: (t) => n3(t[k].net) },
];
function SummaryReport({ icon, title, badge, subtitle, groupBy = 'product', fields, variant, requireCategory }) {
  const d = useFilterData();
  const r = useReport('/report-center/stock/summary', { from: monthStart(), to: today(), groupBy, branchId: '', categoryId: '', purityId: '', productId: '', search: '' }, { auto: !requireCategory });
  const rows = r.data?.rows || [], t = r.data?.totals;
  const value = variant === 'value';
  const cols = [{ h: '#', v: (_, i) => i + 1 }, { h: groupBy === 'category' ? 'Category' : 'Product Details', v: (x) => <b>{x.label}{groupBy === 'product' && <span className="block text-[10px] font-normal text-gray-400">{x.category} · {x.purity} · {KIND[x.kind]}</span>}</b> },
    ...Pair('opening', 'Opening', '', value),
    ...(variant === 'average' ? [{ h: 'In Qty', right: true, cls: 'text-emerald-700', v: (x) => x.barcodedIn.qty + x.looseIn.qty }, { h: 'In Net', right: true, cls: 'text-emerald-700', v: (x) => n3(x.barcodedIn.net + x.looseIn.net) },
      { h: 'Out Qty', right: true, cls: 'text-red-600', v: (x) => x.sales.qty + x.otherOut.qty }, { h: 'Out Net', right: true, cls: 'text-red-600', v: (x) => n3(x.sales.net + x.otherOut.net) }]
      : [...Pair('barcodedIn', 'Barcoded In', 'text-emerald-700', value), ...(value ? [] : Pair('looseIn', 'Non-barcode In', 'text-emerald-700')), ...Pair('sales', 'Sales', 'text-red-600', value), ...Pair('otherOut', 'Other Out', 'text-red-600', value)]),
    ...Pair('closing', 'Closing', 'font-bold', value),
    ...(variant === 'average' ? [{ h: 'Avg Qty', right: true, cls: 'bg-indigo-50/50', v: (x) => x.average.qty, t: (tt) => tt.average.qty }, { h: 'Avg Net (g)', right: true, cls: 'bg-indigo-50/50', v: (x) => n3(x.average.net), t: (tt) => n3(tt.average.net) }] : [])];
  const headers = cols.map((c) => c.h).filter((h) => h !== '#');
  return (
    <Shell icon={icon} title={title} badge={badge} subtitle={subtitle} stats={t ? [['Closing Stock', `${t.closing.qty} pcs`], [value ? 'Closing Value' : 'Closing Weight', value ? inr(t.closing.cost) : `${n3(t.closing.net)}g`]] : []}
      exportRows={() => ({ headers, subtitle: r.data ? `${fmtDate(r.data.from)} – ${fmtDate(r.data.to)}` : '', rows: rows.map((x) => cols.filter((c) => c.h !== '#').map((c) => { const v = c.v ? c.v(x) : x[c.k]; return typeof v === 'object' ? x.label : v; })) })}>
      <Filters fields={fields} value={r.f} onChange={r.setF} onRun={() => (!requireCategory || r.f.categoryId) && r.run()} busy={r.busy} data={d} labels={requireCategory ? { categoryId: 'Category *' } : {}} />
      {r.error && <Alert>{r.error}</Alert>}
      {t && <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card label="Opening Balance" value={`${t.opening.qty} pcs`} sub={value ? inr(t.opening.cost) : `Gross ${n3(t.opening.gross)} · Net ${n3(t.opening.net)}`} />
        <Card label="Total Inward" value={`${t.barcodedIn.qty + t.looseIn.qty} pcs`} sub={value ? inr(t.barcodedIn.cost) : `Gross ${n3(t.barcodedIn.gross + t.looseIn.gross)}`} tone="border-emerald-100" />
        <Card label="Total Outward" value={`${t.sales.qty + t.otherOut.qty} pcs`} sub={value ? inr(t.sales.cost + t.otherOut.cost) : `Gross ${n3(t.sales.gross + t.otherOut.gross)}`} tone="border-red-100" />
        <Card label="Closing Balance" value={`${t.closing.qty} pcs`} sub={value ? inr(t.closing.cost) : `Gross ${n3(t.closing.gross)} · Net ${n3(t.closing.net)}`} /></div>}
      {!r.data ? <div className="bg-white rounded-2xl shadow-soft py-14 text-center text-sm text-gray-500">{requireCategory ? 'Select a category and press Refresh Report.' : 'Loading…'}</div> : <Table rows={rows} cols={cols} total={t} empty="No stock movement in this period" />}
      {value && <p className="text-[10px] text-gray-400">Values are the purchase cost of barcoded pieces. Non-barcode stock has no cost on record and is not valued.</p>}
    </Shell>
  );
}
export const StockSummaryPage = () => <SummaryReport icon={Activity} title="Stock Summary Report" badge="Stock & Reconciliation" subtitle="Period opening, movement in and out, and closing balance by product" fields={['from', 'to', 'branchId', 'categoryId', 'purityId', 'productId', 'search']} />;
export const AverageStockPage = () => <SummaryReport icon={TrendingUp} title="Average Stock Report" subtitle="Average of opening and closing stock for the period" variant="average" fields={['from', 'to', 'branchId', 'categoryId', 'search']} />;
export const CategoryRegisterPage = () => <SummaryReport icon={Hexagon} title="Category-Wise Stock Register" subtitle="Category-level inward, outward and balance register" groupBy="category" fields={['from', 'to', 'branchId']} />;
export const ProductRegisterPage = () => <SummaryReport icon={Box} title="Product-Wise Stock Register" subtitle="Product-level movement across stock channels" fields={['categoryId', 'branchId', 'from', 'to', 'search']} requireCategory />;
export const StockValuePage = () => <SummaryReport icon={DollarSign} title="Stock Valuation Report" subtitle="Valued inventory across opening, inward, outward and closing stock" variant="value" fields={['from', 'to', 'categoryId', 'branchId', 'search']} />;

// ── Old gold register ────────────────────────────────────

export function OldGoldRegisterPage() {
  const d = useFilterData();
  const fy = useMemo(() => { const x = new Date(); return new Date(x.getMonth() >= 3 ? x.getFullYear() : x.getFullYear() - 1, 3, 1).toLocaleDateString('en-CA'); }, []);
  const r = useReport('/report-center/stock/old-gold', { from: fy, to: today(), branchId: '' });
  const rows = r.data?.rows || [], types = r.data?.types || [];
  const W = (b) => [n3(b.gross), n3(b.net), n3(b.pure)];
  return (
    <Shell icon={ArrowDownLeft} title="Old Gold Stock Register" subtitle="Old gold and fine gold pools: purchases, melting, sales and job work with pure weight" stats={[['Opening Pure Wt', `${n3(rows.reduce((s, x) => s + x.opening.pure, 0))}g`], ['Closing Pure Wt', `${n3(rows.reduce((s, x) => s + x.closing.pure, 0))}g`]]}
      exportRows={() => ({ headers: ['Pool', 'Opening GW', 'Opening NW', 'Opening PW', ...types.flatMap((t) => [`${t.label} GW`, `${t.label} NW`, `${t.label} PW`]), 'Closing GW', 'Closing NW', 'Closing PW'], rows: rows.map((x) => [x.label, ...W(x.opening), ...types.flatMap((t) => W(x.moves[t.type])), ...W(x.closing)]) })}>
      <Filters fields={['from', 'to', 'branchId']} value={r.f} onChange={r.setF} onRun={() => r.run()} busy={r.busy} data={d} />
      {r.error && <Alert>{r.error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto"><table className="w-full text-xs">
        <thead><tr className="text-[10px] font-bold uppercase text-gray-500 bg-gray-50"><th className="px-3 py-2 text-left" rowSpan={2}>Pool</th><th colSpan={3} className="px-3 py-2">Opening Balance</th>{types.map((t) => <th key={t.type} colSpan={3} className="px-3 py-2 bg-emerald-50 text-emerald-700">{t.label}</th>)}<th colSpan={3} className="px-3 py-2 bg-indigo-50 text-indigo-700">Closing Balance</th></tr>
          <tr className="text-[10px] text-gray-400 border-b border-gray-100">{[...Array(types.length + 2)].flatMap((_, i) => ['GW', 'NW', 'PW'].map((h) => <th key={`${i}${h}`} className="px-3 py-1 text-right">{h}</th>))}</tr></thead>
        <tbody>{!rows.length && <tr><td colSpan={7 + types.length * 3} className="px-4 py-12 text-center text-gray-400">No old gold movement</td></tr>}
          {rows.map((x) => <tr key={x.metal} className="border-b border-gray-50"><td className="px-3 py-2 font-bold">{x.label}</td>{[...W(x.opening), ...types.flatMap((t) => W(x.moves[t.type])), ...W(x.closing)].map((v, i) => <td key={i} className="px-3 py-2 text-right font-mono">{v}</td>)}</tr>)}</tbody>
      </table></div>
      <p className="text-[10px] text-gray-400">Weights come from the metal pools in Inventory (old gold purchase, metal sale, job work issue, melting). Cancelled entries net off against their type.</p>
    </Shell>
  );
}

// ── Date-wise barcoding ──────────────────────────────────

const BC_GROUPS = [['date', 'Date'], ['category', 'Category'], ['product', 'Product'], ['status', 'Status'], ['user', 'User'], ['branch', 'Branch'], ['', 'None']];
export function BarcodingPage() {
  const d = useFilterData();
  const r = useReport('/report-center/stock/barcoding', { from: today(), to: today(), branchId: '', categoryId: '', purityId: '', productId: '', search: '' });
  const [by, setBy] = useState('date');
  const rows = r.data?.rows || [], t = r.data?.totals || {};
  const groups = useMemo(() => { if (!by) return [['', rows]]; const m = new Map(); rows.forEach((x) => { const k = x[by] || '—'; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return [...m]; }, [rows, by]);
  const cols = [{ h: 'Sl.', v: (_, i) => i + 1 }, { h: 'Barcode No', v: (x) => <span className="font-mono font-bold">{x.barcode}{x.huid && <span className="ml-1 rounded bg-amber-50 px-1 text-[9px] text-amber-700">HUID: {x.huid}</span>}</span> },
    { h: 'Date', v: (x) => fmtDate(x.date) }, { h: 'Category', k: 'category' }, { h: 'Product', k: 'product' }, { h: 'Purity', k: 'purity' }, { h: 'Qty', right: true, k: 'qty', t: (s) => s.qty },
    ...[['gross', 'Gross (g)'], ['stone', 'Stone (g)'], ['net', 'Net (g)'], ['tag', 'Tag Wt (g)'], ['total', 'Total Wt (g)'], ['pure', 'Pure Wt (g)']].map(([k, h]) => ({ h, right: true, v: (x) => n3(x[k]), t: (s) => n3(s[k]) })),
    { h: 'User', k: 'user' }, { h: 'Status', v: (x) => <Chip s={x.status} /> }];
  return (
    <Shell icon={ScanLine} title="Date Wise Barcoding Report" badge="Barcode Register" subtitle="Barcodes created, their weights and who tagged them"
      exportRows={() => ({ headers: ['Barcode', 'HUID', 'Date', 'Branch', 'Category', 'Product', 'Purity', 'Gross', 'Stone', 'Net', 'Tag', 'Total', 'Pure', 'User', 'Status'], rows: rows.map((x) => [x.barcode, x.huid || '', x.date, x.branch, x.category, x.product, x.purity, x.gross, x.stone, x.net, x.tag, x.total, x.pure, x.user, x.status]) })}>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">{[['Total Quantity', t.qty], ['Gross Weight', `${n3(t.gross)}g`], ['Stone Weight', `${n3(t.stone)}g`], ['Net Weight', `${n3(t.net)}g`], ['Tag Weight', `${n3(t.tag)}g`], ['Total Weight', `${n3(t.total)}g`], ['Pure Weight', `${n3(t.pure)}g`]].map(([l, v]) => <Card key={l} label={l} value={v ?? '…'} />)}</div>
      <Filters fields={['branchId', 'from', 'to', 'categoryId', 'productId', 'purityId', 'search']} value={r.f} onChange={r.setF} onRun={() => r.run()} busy={r.busy} data={d} labels={{ search: 'Search barcode, product…' }} />
      <div className="flex flex-wrap items-center gap-2"><span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Group by:</span>{BC_GROUPS.map(([k, l]) => <button key={l} onClick={() => setBy(k)} aria-pressed={by === k} className={`h-8 px-3 rounded-full border text-[11px] font-semibold ${by === k ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-200 text-gray-600 bg-white'}`}>{l}</button>)}</div>
      {r.error && <Alert>{r.error}</Alert>}
      {groups.map(([k, list]) => <div key={k || 'all'} className="space-y-1">{by && <p className="text-xs font-bold text-gray-700 px-1">{by === 'date' ? fmtDate(k) : k} <span className="font-normal text-gray-400">· {list.length} items</span></p>}<Table rows={list} cols={cols} total={sumRows(list)} empty="No barcodes created in this period" /></div>)}
    </Shell>
  );
}
