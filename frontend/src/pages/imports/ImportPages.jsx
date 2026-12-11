import { useState, useEffect, useCallback } from 'react';
import { Download, Users, UserSquare2, ScanBarcode, Gem, Hexagon, Truck, ListChecks, Activity, HandCoins, Database, ShoppingBag, Upload, ChevronRight, History, CloudUpload, Layers, Plus, Trash2, X, Save, Box, Percent, Eye, XCircle } from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import ImportModal, { LEAD_FIELDS } from '../leads/ImportModal.jsx';
import { Alert, useFinanceMeta, today, fmtDate } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { errText, IN, LB, g3, num, dt, Chip, PageHead } from '../inventory/skuKit.jsx';

// Excel Import module: the Import Hub and Bulk Stock Import (non-barcode stock and old gold).

const f = (key, label, aliases) => ({ key, label, aliases });
const CUSTOMER_FIELDS = [
  f('name', 'Customer Name *', ['name', 'customername', 'fullname', 'customer']), f('phone', 'Phone *', ['phone', 'mobile', 'mobileno', 'contact', 'phoneno']),
  f('title', 'Title (Mr/Ms/Mrs/Dr/M/s)', ['title', 'salutation']), f('partyType', 'Party Type (B2C/B2B)', ['partytype', 'type']), f('email', 'Email', ['email', 'emailid']),
  f('gstin', 'GSTIN', ['gstin', 'gst', 'gstno']), f('pan', 'PAN', ['pan', 'panno']), f('address', 'Address', ['address', 'addr']), f('area', 'Area', ['area']),
  f('city', 'City', ['city', 'town']), f('district', 'District', ['district']), f('state', 'State', ['state']), f('pincode', 'Pincode', ['pincode', 'pin', 'zip']),
  f('branch', 'Branch (name or code)', ['branch', 'store', 'showroom']), f('dateOfBirth', 'Date of Birth', ['dob', 'dateofbirth', 'birthday']), f('anniversary', 'Anniversary', ['anniversary', 'weddingdate']), f('notes', 'Notes', ['notes', 'remarks']),
];
const SUPPLIER_FIELDS = [
  f('name', 'Supplier Name *', ['name', 'suppliername', 'supplier', 'vendor']), f('contactPerson', 'Contact Person', ['contactperson', 'contact']), f('phone', 'Phone', ['phone', 'mobile']),
  f('email', 'Email', ['email']), f('gstin', 'GSTIN', ['gstin', 'gst', 'gstno']), f('pan', 'PAN', ['pan']), f('address', 'Address', ['address']), f('city', 'City', ['city']),
  f('state', 'State', ['state']), f('pincode', 'Pincode', ['pincode', 'pin']), f('creditDays', 'Credit Days', ['creditdays', 'credit']), f('bankName', 'Bank Name', ['bank', 'bankname']),
  f('bankAccountNo', 'Bank Account No', ['accountno', 'bankaccount', 'accountnumber']), f('bankIfsc', 'IFSC', ['ifsc', 'ifsccode']),
];
const SKU_FIELDS = [
  f('designCode', 'Design Code *', ['designcode', 'design', 'model', 'modelcode']), f('branch', 'Branch (name or code) *', ['branch', 'store']), f('grossWt', 'Gross Wt (g) *', ['grosswt', 'gross', 'grossweight']),
  f('netWt', 'Net Wt (g)', ['netwt', 'net', 'netweight']), f('stoneWt', 'Stone Wt (g)', ['stonewt', 'stone', 'stoneweight']), f('barcode', 'Barcode (blank = generate)', ['barcode', 'tag', 'sku', 'tagno']), f('cost', 'Cost ₹', ['cost', 'purchasecost', 'value']),
];
// [kind, title, text, icon, fields | null (next batch)]
const CARDS = [
  ['leads', 'CRM Leads Import Ingest', 'Bulk import CRM leads directly into the system, including contact details, wedding dates, assignees, and stages.', Users, LEAD_FIELDS],
  ['customers', 'Customer Migration Hub', 'Bulk import your existing customer directory including contact details, GSTIN, and branch assignment.', UserSquare2, CUSTOMER_FIELDS],
  ['sku', 'SKU / Barcode Onboarding', 'Upload your barcode inventory as opening stock: multi-branch assignment, weights and costs. Purity comes from the design model.', ScanBarcode, SKU_FIELDS],
  [null, 'Barcode Stone Splitup Ingest', 'Bulk import stone splitup details for existing barcodes. Links stones to barcodes by barcode number.', Gem, null],
  [null, 'Barcode Other Metal Splitup Ingest', 'Bulk import other metal splitup details for existing barcodes (platinum, silver, etc.).', Hexagon, null],
  ['suppliers', 'Supplier Directory Ingest', 'Bulk import your existing suppliers, vendors, and goldsmiths including contact and tax identifiers.', Truck, SUPPLIER_FIELDS],
  [null, 'Enrollment Migration Hub', 'Migrate active customer scheme enrollments. Links customers to schemes and sets current balances.', ListChecks, null],
  [null, 'EMI History Ingestion', 'Import historical payment records for active schemes. Updates account balances and ledger entries.', Activity, null],
  [null, 'Customer Advances Ingest', 'Bulk import customer advances, booking weights, and gold rate details.', HandCoins, null],
  [null, 'Customer Credits Ingest', 'Bulk import customer credit bills and outstanding balances, with historical paid history.', Database, null],
  [null, 'Retail Purchase Ingest', 'Bulk import retail purchase invoices including stone specifications, purity, weights and charges.', ShoppingBag, null],
  [null, 'Payment Voucher Ingestion', 'Bulk import legacy payment vouchers with balanced double-entry posting.', Upload, null],
];
const KIND_LABEL = { LEADS: 'CRM Leads', CUSTOMERS: 'Customers', SUPPLIERS: 'Suppliers', SKU: 'SKU / Barcode' };

export function ImportHubPage() {
  const [tab, setTab] = useState('upload');
  const [open, setOpen] = useState(null);
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Download} title="Excel Import Hub" badge="Data Migration" subtitle="Centralized data migration, batch verification, and bulk inventory onboarding management" onRefresh={() => setReload((n) => n + 1)} />
      <div className="inline-flex rounded-xl border border-gray-200 bg-white p-1">
        {[['upload', 'Upload Files', CloudUpload], ['history', 'Import History', History]].map(([v, l, I]) => <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} className={`flex items-center gap-1.5 h-8 px-4 rounded-lg text-xs font-semibold ${tab === v ? 'bg-gray-100 text-gray-900' : 'text-gray-500'}`}><I className="w-3.5 h-3.5" /> {l}</button>)}
      </div>
      {tab === 'upload' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {CARDS.map(([kind, title, textLine, I, fields]) => (
            <div key={title} className={`bg-white rounded-2xl border border-gray-100 shadow-soft p-5 flex flex-col gap-3 ${kind ? 'hover:border-brand-200' : 'opacity-70'}`}>
              <span className="w-10 h-10 rounded-xl border border-gray-200 flex items-center justify-center text-gray-600"><I className="w-5 h-5" /></span>
              <div className="flex-1"><p className="text-sm font-bold text-gray-900">{title}</p><p className="mt-1 text-[11px] leading-relaxed text-gray-500">{textLine}</p></div>
              <div className="pt-3 border-t border-gray-50">{kind ? <button onClick={() => setOpen({ kind, title, fields })} className="flex items-center gap-1 text-xs font-bold text-gray-800 hover:text-brand-600">Start Import <ChevronRight className="w-3.5 h-3.5" /></button>
                : <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Coming in the next batch</span>}</div>
            </div>
          ))}
        </div>
      ) : <ImportHistory reload={reload} />}
      {open && <ImportModal open onClose={() => setOpen(null)} onDone={() => setReload((n) => n + 1)} title={open.title} endpoint={`/imports/run/${open.kind}`} fields={open.fields} templateName={`${open.kind}_template`} />}
    </div>
  );
}

function ImportHistory({ reload }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState(null);
  useEffect(() => { api.get('/imports/jobs', { params: { page } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load the history')); setData({ data: [], pages: 1 }); }); }, [page, reload]);
  const rows = data?.data || [];
  return (
    <>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="bg-gray-50 border-b border-gray-100"><tr>{['Date', 'Import', 'File', 'Rows', 'Imported', 'Skipped', 'Failed', 'By', ''].map((h) => <th key={h} className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500">{h}</th>)}</tr></thead>
          <tbody>
            {data && !rows.length && <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-gray-400">No imports yet.</td></tr>}
            {rows.map((j) => (
              <tr key={j.id} className="border-b border-gray-50 text-xs">
                <td className="px-4 py-3">{dt(j.createdAt)}</td><td className="px-4 py-3 font-semibold">{KIND_LABEL[j.kind] || j.kind}</td><td className="px-4 py-3 text-gray-500 truncate max-w-[14rem]">{j.fileName || '—'}</td>
                <td className="px-4 py-3 font-mono">{j.rows}</td><td className="px-4 py-3 font-mono text-emerald-700">{j.imported}</td><td className="px-4 py-3 font-mono text-amber-700">{j.skipped}</td><td className="px-4 py-3 font-mono text-red-600">{j.failed}</td>
                <td className="px-4 py-3">{j.user || '—'}</td>
                <td className="px-4 py-3">{j.errors?.length > 0 && <button onClick={() => setView(j)} className="text-[11px] font-semibold text-brand-600">Errors</button>}</td>
              </tr>
            ))}
          </tbody></table>
      </div>
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} />}
      {view && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && setView(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col" role="dialog" aria-modal="true">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100"><h2 className="font-bold">{KIND_LABEL[view.kind]} · row errors</h2><button onClick={() => setView(null)} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
            <ul className="flex-1 overflow-y-auto px-5 py-3 space-y-1 text-xs">{view.errors.map((e, i) => <li key={i} className="flex gap-3"><span className="font-mono text-gray-400 w-14 shrink-0">Row {e.row}</span><span className="text-red-600">{e.error}</span></li>)}</ul>
          </div>
        </div>
      )}
    </>
  );
}

// ── Bulk Stock Import ────────────────────────────────────

export function BulkStockImportPage() {
  const meta = useFinanceMeta();
  const [tab, setTab] = useState('ACTIVE');
  const [fl, setFl] = useState({ from: '', to: '', branchId: '', search: '' });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const refresh = useCallback(() => setReload((n) => n + 1), []);
  useEffect(() => { const t = setTimeout(() => setFl((x) => ({ ...x, search: q.trim() })), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [fl, tab]);
  useEffect(() => { setError(''); api.get('/imports/bulk', { params: { ...Object.fromEntries(Object.entries(fl).filter(([, v]) => v)), status: tab, page } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load imports')); setData({ data: [], totals: {}, pages: 1 }); }); }, [fl, tab, page, reload]);
  const t = data?.totals || {};
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Layers} title="Bulk Stock Import" badge="Non-Barcode & Old Gold" subtitle="Manually import bulk stock entries with automatic product stock and loose stock ledger posting" onRefresh={refresh}>
        {[['Total Gross', `${g3(t.grossWt ?? 0)}g`, Box, 'text-amber-500'], ['Total Pure Wt', `${g3(t.pureWt ?? 0)}g`, Percent, 'text-emerald-500']].map(([l, v, I, c]) => (
          <div key={l} className="flex items-center gap-3 h-12 px-4 rounded-2xl bg-white border border-gray-200"><span><span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">{l}</span><span className="block text-sm font-bold font-mono">{v}</span></span><I className={`w-5 h-5 ${c}`} /></div>))}
        <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase"><Plus className="w-4 h-4" /> Add Bulk Stock Import</button>
      </PageHead>
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-xl border border-gray-200 bg-white p-1">{[['ACTIVE', `Active Imports (${t.active ?? 0})`], ['ALL', `Import History (${t.all ?? 0})`]].map(([v, l]) => <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} className={`h-8 px-4 rounded-lg text-xs font-semibold ${tab === v ? 'bg-gray-100 text-gray-900' : 'text-gray-500'}`}>{l}</button>)}</div>
        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Showing {rows.length} {tab === 'ACTIVE' ? 'active' : ''} records</span>
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 md:grid-cols-[1fr_1fr_1fr_1.3fr_1fr] gap-3 items-end">
        <label><span className={LB}>Start Date</span><input type="date" value={fl.from} onChange={(e) => setFl({ ...fl, from: e.target.value })} className={IN} /></label>
        <label><span className={LB}>End Date</span><input type="date" value={fl.to} onChange={(e) => setFl({ ...fl, to: e.target.value })} className={IN} /></label>
        <label><span className={LB}>Branch</span><select value={fl.branchId} onChange={(e) => setFl({ ...fl, branchId: e.target.value })} className={IN}><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label><span className={LB}>Search</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ref #, remarks…" className={IN} /></label>
        <button onClick={() => { setQ(''); setFl({ from: '', to: '', branchId: '', search: '' }); }} className="h-10 rounded-lg border border-red-200 bg-red-50 text-red-600 text-xs font-semibold">Reset Filters</button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="bg-gray-50 border-b border-gray-100"><tr>{['Import Ref', 'Date', 'Branch', 'Product / Item', 'Quantity', 'Base Touch', 'Gross Wt (g)', 'Stone Wt (g)', 'Net Wt (g)', 'Pure Wt (g)', 'Created By', 'Status', 'Actions'].map((h) => <th key={h} className="px-3 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={13} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={13} className="px-4 py-14 text-center"><Box className="w-6 h-6 mx-auto text-gray-300 mb-2" /><p className="text-sm font-semibold text-gray-700">No records found</p><p className="text-xs text-gray-400">Click "+ Add Bulk Stock Import" to record new bulk stock entries.</p></td></tr>}
            {rows.map((r) => { const touches = [...new Set(r.lines.map((l) => l.touch))]; return (
              <tr key={r.id} className={`border-b border-gray-50 text-xs ${r.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                <td className="px-3 py-3 font-mono font-semibold text-brand-600">{r.importNo}</td><td className="px-3 py-3">{fmtDate(r.date)}</td><td className="px-3 py-3">{r.branch}</td>
                <td className="px-3 py-3">{r.lines[0]?.label || r.lines[0]?.product}{r.lines.length > 1 && <span className="text-gray-400"> +{r.lines.length - 1} more</span>}</td>
                <td className="px-3 py-3 font-mono">{r.qty}</td><td className="px-3 py-3 font-mono">{touches.length === 1 ? `${touches[0]}%` : 'Mixed'}</td>
                <td className="px-3 py-3 font-mono">{g3(r.grossWt)}</td><td className="px-3 py-3 font-mono">{g3(r.stoneWt)}</td><td className="px-3 py-3 font-mono text-emerald-700">{g3(r.netWt)}</td><td className="px-3 py-3 font-mono text-amber-700">{g3(r.pureWt)}</td>
                <td className="px-3 py-3">{r.createdBy || '—'}</td><td className="px-3 py-3"><Chip s={r.status} tone={r.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'} /></td>
                <td className="px-3 py-3"><div className="flex gap-1"><button onClick={() => setViewing(r)} aria-label="View" className="p-1.5 text-gray-400 hover:text-gray-900"><Eye className="w-4 h-4" /></button>{r.status === 'ACTIVE' && <button onClick={() => setCancelling(r)} aria-label="Cancel import" className="p-1.5 text-gray-400 hover:text-red-600"><XCircle className="w-4 h-4" /></button>}</div></td>
              </tr>
            ); })}
          </tbody></table>
      </div>
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} />}
      {adding && <BulkForm branches={meta.branches} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setTab('ACTIVE'); refresh(); }} />}
      {viewing && <BulkView imp={viewing} onClose={() => setViewing(null)} />}
      {cancelling && <ReasonDialog title={`Cancel ${cancelling.importNo}?`} label="Reason * (the stock is taken back out, if it is still at the branch)" confirm="Cancel import" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/imports/bulk/${cancelling.id}/cancel`, { reason }); setCancelling(null); refresh(); }} />}
    </div>
  );
}

let key = 0;
const blankLine = () => ({ key: ++key, productId: '', label: '', qty: '1', touch: '91.6', grossWt: '', stoneWt: '0' });
function BulkForm({ branches, onClose, onSaved }) {
  const [no, setNo] = useState('');
  const [products, setProducts] = useState([]);
  const [h, setH] = useState({ date: today(), branchId: '', remarks: '' });
  const [lines, setLines] = useState([blankLine()]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/imports/bulk/next-no').then((r) => setNo(r.data.importNo)).catch(() => {}); api.get('/imports/bulk/products').then((r) => setProducts(r.data)).catch(() => {}); }, []);
  useEffect(() => { if (!h.branchId && branches.length) setH((x) => ({ ...x, branchId: branches[0].id })); }, [branches, h.branchId]);
  const calc = (l) => { const net = Math.max(0, num(l.grossWt) - num(l.stoneWt)); return { net, pure: (net * num(l.touch)) / 100 }; };
  const set = (k, field, v) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, [field]: v } : l)));
  const tot = lines.reduce((s, l) => { const c = calc(l); return { qty: s.qty + (num(l.qty) || 0), gross: s.gross + num(l.grossWt), stone: s.stone + num(l.stoneWt), net: s.net + c.net, pure: s.pure + c.pure }; }, { qty: 0, gross: 0, stone: 0, net: 0, pure: 0 });
  const save = async () => {
    setError('');
    if (!h.branchId) return setError('Choose the branch');
    setBusy(true);
    try { await api.post('/imports/bulk', { ...h, lines: lines.map(({ key: _k, ...l }) => l) }); onSaved(); }
    catch (e) { setError(errText(e, 'Could not save the import')); setBusy(false); }
  };
  const CELL = 'h-9 w-full rounded-lg border border-gray-200 px-2 text-xs text-right font-mono focus:outline-none focus:border-brand-300';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col" role="dialog" aria-modal="true" aria-label="Add Bulk Stock Import">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100"><div className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-brand-50 flex items-center justify-center text-brand-500"><Layers className="w-5 h-5" /></span><div><h2 className="text-lg font-bold">Add Bulk Stock Import</h2><p className="text-[11px] font-mono text-gray-400">Ref: {no || '…'}</p></div></div><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Header Information</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4">
            <label><span className={LB}>Import Number</span><input value={no} readOnly className={`${IN} bg-gray-100 font-mono`} /></label>
            <label><span className={LB}>Import Date *</span><input type="date" value={h.date} max={today()} onChange={(e) => setH({ ...h, date: e.target.value })} className={IN} /></label>
            <label><span className={LB}>Branch *</span><select value={h.branchId} onChange={(e) => setH({ ...h, branchId: e.target.value })} className={IN}><option value="">Choose…</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          </div>
          <div className="flex justify-between"><p className="text-xs font-bold uppercase tracking-wider text-gray-800">Stock Entry Items</p><span className="rounded-lg border border-gray-200 px-2 py-0.5 text-[10px] font-semibold">{lines.length} Row{lines.length > 1 ? 's' : ''}</span></div>
          <div className="rounded-2xl border border-gray-200 overflow-x-auto">
            <table className="w-full"><thead className="bg-gray-50"><tr>{['Product / Item Name *', 'Quantity *', 'Base Touch (%)', 'Gross Wt (g) *', 'Stone Wt (g)', 'Net Wt (g)', 'Pure Wt (g)', 'Action'].map((x) => <th key={x} className="px-2 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500">{x}</th>)}</tr></thead>
              <tbody>{lines.map((l) => { const c = calc(l); return (
                <tr key={l.key} className="border-t border-gray-100">
                  <td className="px-2 py-2 min-w-[14rem]"><select value={l.productId} onChange={(e) => set(l.key, 'productId', e.target.value)} className="h-9 w-full rounded-lg border border-gray-200 px-2 text-xs" aria-label="Product"><option value="">Select Product / Item</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.code ? ` (${p.code})` : ''}</option>)}</select>
                    <input value={l.label} onChange={(e) => set(l.key, 'label', e.target.value)} placeholder="Custom item label (e.g. Scrap 22K)…" className="mt-1 h-8 w-full rounded-lg border border-gray-200 px-2 text-[11px]" aria-label="Label" /></td>
                  <td className="px-2 py-2 w-20"><input value={l.qty} onChange={(e) => set(l.key, 'qty', e.target.value)} inputMode="numeric" className={CELL} aria-label="Quantity" /></td>
                  <td className="px-2 py-2 w-24"><input value={l.touch} onChange={(e) => set(l.key, 'touch', e.target.value)} inputMode="decimal" className={CELL} aria-label="Touch" /></td>
                  <td className="px-2 py-2 w-24"><input value={l.grossWt} onChange={(e) => set(l.key, 'grossWt', e.target.value)} inputMode="decimal" placeholder="0.000" className={CELL} aria-label="Gross weight" /></td>
                  <td className="px-2 py-2 w-24"><input value={l.stoneWt} onChange={(e) => set(l.key, 'stoneWt', e.target.value)} inputMode="decimal" className={CELL} aria-label="Stone weight" /></td>
                  <td className="px-2 py-2 w-24"><div className="h-9 rounded-lg border border-emerald-200 bg-emerald-50 px-2 flex items-center justify-end font-mono text-xs text-emerald-700">{c.net.toFixed(3)}</div></td>
                  <td className="px-2 py-2 w-24"><div className="h-9 rounded-lg border border-amber-200 bg-amber-50 px-2 flex items-center justify-end font-mono text-xs text-amber-700">{c.pure.toFixed(3)}</div></td>
                  <td className="px-2 py-2 text-center"><button onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [blankLine()]))} aria-label="Remove row" className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                </tr>); })}</tbody></table>
            <div className="border-t border-gray-100 p-3"><button onClick={() => setLines((ls) => [...ls, { ...blankLine(), touch: ls.at(-1)?.touch || '91.6' }])} className="flex items-center gap-1 h-9 px-3 rounded-lg border border-gray-200 text-xs font-semibold"><Plus className="w-3.5 h-3.5" /> Add Item</button></div>
          </div>
          {!products.length && <Alert tone="amber">No non-barcode products yet. Create one in Master → Products (tick "Non-barcode") to import loose stock or old gold.</Alert>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label><span className={LB}>Remarks / Inward Notes</span><textarea value={h.remarks} onChange={(e) => setH({ ...h, remarks: e.target.value })} rows={5} placeholder="Enter any supplier, batch, or inward verification notes…" className={`${IN} h-auto py-2`} /></label>
            <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 space-y-1.5 text-xs">
              <div className="flex justify-between items-center"><span className="font-bold uppercase tracking-wider text-gray-700">Import Summary</span><span className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 text-[10px]">{tot.qty} total pieces</span></div>
              <div className="flex justify-between border-t border-gray-200 pt-2"><span>Total Gross Weight</span><b className="font-mono">{tot.gross.toFixed(3)}g</b></div>
              <div className="flex justify-between text-gray-500"><span>Total Stone Weight</span><span className="font-mono">{tot.stone.toFixed(3)}g</span></div>
              <div className="flex justify-between text-emerald-700"><span>Total Net Weight</span><b className="font-mono">{tot.net.toFixed(3)}g</b></div>
              <div className="flex justify-between border-t border-gray-200 pt-2 text-amber-700"><b className="uppercase">Total Pure Weight</b><b className="font-mono text-sm">{tot.pure.toFixed(3)}g</b></div>
            </div>
          </div>
          {error && <Alert>{error}</Alert>}
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100"><button onClick={onClose} className="px-4 h-11 text-sm text-gray-600">Cancel</button><button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-11 px-6 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save Import'}</button></div>
      </div>
    </div>
  );
}

function BulkView({ imp: r, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col" role="dialog" aria-modal="true">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100"><div><h2 className="font-bold">{r.importNo} · {r.branch}</h2><p className="text-[11px] text-gray-500">{fmtDate(r.date)} · {r.createdBy || ''}{r.cancelReason ? ` · cancelled: ${r.cancelReason}` : ''}</p></div><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-5 py-3">
          <table className="w-full text-xs"><thead><tr className="text-[10px] uppercase text-gray-400">{['Item', 'Qty', 'Touch', 'Gross', 'Stone', 'Net', 'Pure'].map((x) => <th key={x} className={`py-1 ${x === 'Item' ? 'text-left' : 'text-right'}`}>{x}</th>)}</tr></thead>
            <tbody>{r.lines.map((l, i) => <tr key={i} className="border-t border-gray-50"><td className="py-1.5">{l.label || l.product}{l.label && <span className="block text-[10px] text-gray-400">{l.product}</span>}</td><td className="text-right font-mono">{l.qty}</td><td className="text-right font-mono">{l.touch}%</td><td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{g3(l.stoneWt)}</td><td className="text-right font-mono">{g3(l.netWt)}</td><td className="text-right font-mono">{g3(l.pureWt)}</td></tr>)}</tbody></table>
          {r.remarks && <p className="mt-3 text-xs text-gray-600">{r.remarks}</p>}
        </div>
      </div>
    </div>
  );
}
