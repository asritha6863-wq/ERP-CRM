import { useState, useEffect, useMemo, useRef, Fragment } from 'react';
import {
  ShoppingCart, Truck, Plus, History, RefreshCw, Maximize2, Minimize2, Trash2, Search, Layers, Clock, CheckCircle2, Save, Send, X,
  ChevronDown, ChevronRight, Package, Pencil,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert, useFinanceMeta, useFullscreen, today, fmtDate, INPUT, LABEL } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';

export const money = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const g3 = (n) => (Number(n) || 0).toFixed(3);
export const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;

// ── Shared ───────────────────────────────────────────────

export function Header({ icon: Icon, title, badge, subtitle, newLabel, onNew, onRefresh }) {
  const [full, toggleFull] = useFullscreen();
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-white" /></div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1>{title}</h1>
            <span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">{badge}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button onClick={onRefresh} title="Refresh" className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><RefreshCw className="w-4 h-4" /></button>
        <button onClick={toggleFull} title={full ? 'Exit full screen' : 'Full screen'} className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900">
          {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        <button onClick={onNew} className="flex items-center gap-2 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide"><Plus className="w-4 h-4" /> {newLabel}</button>
      </div>
    </div>
  );
}
export const Tabs = ({ value, onChange, options }) => (
  <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">
    {options.map(([v, l, I]) => (
      <button key={v} onClick={() => onChange(v)} aria-pressed={value === v}
        className={`flex items-center gap-1.5 h-8 px-4 rounded-full text-xs font-semibold ${value === v ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'}`}><I className="w-3.5 h-3.5" /> {l}</button>
    ))}
  </div>
);
export const Stat = ({ label, value, icon: Icon, tone }) => (
  <div className="bg-white rounded-2xl shadow-soft p-5 flex items-center gap-4">
    <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${tone}`}><Icon className="w-5 h-5" /></span>
    <div><p className="text-xs text-gray-500">{label}</p><p className="text-xl font-bold font-mono text-gray-900">{value}</p></div>
  </div>
);
export const Chips = ({ value, onChange, options }) => (
  <div className="flex gap-2 flex-wrap">
    {options.map(([v, l]) => (
      <button key={l} onClick={() => onChange(v)} aria-pressed={value === v}
        className={`h-8 px-3.5 rounded-full border text-xs font-semibold ${value === v ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-200 text-gray-600 hover:text-gray-900'}`}>{l}</button>
    ))}
  </div>
);
export const STATUS_TONE = {
  DRAFT: 'bg-gray-100 text-gray-600', ORDERED: 'bg-sky-50 text-sky-700', PARTIAL: 'bg-amber-50 text-amber-700', COMPLETED: 'bg-emerald-50 text-emerald-700',
  CANCELLED: 'bg-red-50 text-red-600', PENDING: 'bg-amber-50 text-amber-700', CONVERTED: 'bg-emerald-50 text-emerald-700',
  FINALIZED: 'bg-emerald-50 text-emerald-700', IN_TRANSIT: 'bg-amber-50 text-amber-700', RECEIVED: 'bg-emerald-50 text-emerald-700', OPEN: 'bg-sky-50 text-sky-700', CLOSED: 'bg-gray-100 text-gray-600', DISPATCHED: 'bg-amber-50 text-amber-700',
};
export const StatusChip = ({ s }) => <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${STATUS_TONE[s] || ''}`}>{s.replace('_', ' ')}</span>;

/** Suppliers and purities from the masters */
export function useLookups() {
  const [l, setL] = useState({ suppliers: [], purities: [] });
  useEffect(() => {
    Promise.all([
      api.get('/masters/suppliers', { params: { limit: 500 } }).then((r) => r.data.data || []).catch(() => []),
      api.get('/masters/purities', { params: { limit: 200 } }).then((r) => r.data.data || []).catch(() => []),
    ]).then(([suppliers, purities]) => setL({ suppliers: suppliers.filter((s) => s.isActive !== false), purities }));
  }, []);
  return l;
}

/** Search box that finds products in Product Master */
function ProductPicker({ onPick, onClose }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      api.get('/products', { params: { search: q.trim() || undefined, limit: 20 } }).then((r) => setRows(r.data.data || [])).catch(() => setRows([])).finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-24" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-100">
          <Search className="w-4 h-4 text-gray-400" />
          <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product name, code or SKU…" className="flex-1 text-sm focus:outline-none" onKeyDown={(e) => e.key === 'Escape' && onClose()} />
          <button onClick={onClose} className="p-1 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-gray-400">{loading ? 'Searching…' : 'No products found. Add them in Master → Product Master.'}</p>}
          {rows.map((p) => (
            <button key={p.id} onClick={() => onPick(p)} className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-brand-50 border-b border-gray-50">
              <span><span className="text-sm font-medium text-gray-900">{p.name}</span><span className="block text-[11px] text-gray-400 font-mono">{p.code}{p.category?.name ? ` · ${p.category.name}` : ''}</span></span>
              {p.purity?.name && <span className="text-xs font-semibold text-amber-700 bg-amber-50 rounded px-1.5 py-0.5">{p.purity.name}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Purchase orders ──────────────────────────────────────

const EMPTY_ORDER = () => ({ id: null, branchId: '', supplierId: '', orderDate: today(), expectedDate: '', remarks: '', lines: [] });

export function PurchaseOrdersPage() {
  const meta = useFinanceMeta();
  const lookups = useLookups();
  const [tab, setTab] = useState('create');
  const [form, setForm] = useState(EMPTY_ORDER);
  const [reload, setReload] = useState(0);
  const startNew = () => { setForm(EMPTY_ORDER()); setTab('create'); };
  const edit = (o) => {
    setForm({ id: o.id, branchId: o.branchId, supplierId: o.supplierId, orderDate: o.orderDate, expectedDate: o.expectedDate || '', remarks: o.remarks || '',
      lines: o.lines.map((l) => ({ key: l.id, productId: l.productId, product: l.product, productCode: l.productCode, purityId: l.purityId || '', qty: String(l.qty), avgGross: String(l.avgGross), avgNet: String(l.avgNet), unitCost: String(l.unitCost) })) });
    setTab('create');
  };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={ShoppingCart} title="Purchase Orders" badge="Procurement" subtitle="Manage supplier procurement orders, track expected receipt dates, and streamline inventory restocking"
        newLabel="New Order" onNew={startNew} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['create', form.id ? 'Edit Draft' : 'Create Order', Plus], ['history', 'Order History', History]]} />
      {tab === 'create'
        ? <OrderForm meta={meta} lookups={lookups} form={form} setForm={setForm} onSaved={() => { setForm(EMPTY_ORDER()); setReload((n) => n + 1); setTab('history'); }} />
        : <OrderHistory reload={reload} onEdit={edit} />}
    </div>
  );
}

function OrderForm({ meta, lookups, form, setForm, onSaved }) {
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setLine = (key, k, v) => setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, [k]: v } : l)) }));
  const add = (p) => {
    setPicking(false);
    setForm((f) => ({ ...f, lines: [...f.lines, { key: `${p.id}-${Date.now()}`, productId: p.id, product: p.name, productCode: p.code, purityId: p.purityId || p.purity?.id || '',
      qty: '1', avgGross: p.defaultTagWeight ? String(p.defaultTagWeight) : '', avgNet: p.defaultTagWeight ? String(p.defaultTagWeight) : '', unitCost: p.costPrice ? String(p.costPrice) : '' }] }));
  };
  const totals = form.lines.reduce((s, l) => ({ qty: s.qty + num(l.qty), value: s.value + num(l.qty) * num(l.unitCost) }), { qty: 0, value: 0 });

  const save = async (place) => {
    setError('');
    if (!form.branchId) return setError('Choose the source branch');
    if (!form.supplierId) return setError('Choose the supplier');
    if (!form.lines.length) return setError('Add at least one product to the order');
    const bad = form.lines.findIndex((l) => !Number.isInteger(num(l.qty)) || num(l.qty) < 1 || num(l.avgNet) > num(l.avgGross));
    if (bad >= 0) return setError(`Line ${bad + 1}: quantity must be a whole number of 1 or more, and net weight cannot be more than gross`);
    setSaving(true);
    const body = { ...form, expectedDate: form.expectedDate || null, place,
      lines: form.lines.map((l) => ({ productId: l.productId, purityId: l.purityId || null, qty: num(l.qty), avgGross: l.avgGross || 0, avgNet: l.avgNet || 0, unitCost: l.unitCost || 0 })) };
    try {
      if (form.id) await api.put(`/inventory/purchase-orders/${form.id}`, body); else await api.post('/inventory/purchase-orders', body);
      onSaved();
    } catch (err) { setError(err.response?.data?.error || 'Could not save the order'); setSaving(false); }
  };

  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-5 space-y-4">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Order Configuration &amp; Supplier</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label><span className={LABEL}>Source Branch *</span>
            <select value={form.branchId} onChange={(e) => set('branchId', e.target.value)} className={INPUT}><option value="">Select branch…</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>Select Supplier *</span>
            <select value={form.supplierId} onChange={(e) => set('supplierId', e.target.value)} className={INPUT}>
              <option value="">{lookups.suppliers.length ? 'Search supplier…' : 'Add suppliers in Master → Supplier Master'}</option>
              {lookups.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></label>
          <label><span className={LABEL}>Order Date</span><input type="date" value={form.orderDate} onChange={(e) => e.target.value && set('orderDate', e.target.value)} className={INPUT} /></label>
          <label><span className={LABEL}>Expected Receipt</span><input type="date" value={form.expectedDate} min={form.orderDate} onChange={(e) => set('expectedDate', e.target.value)} className={INPUT} /></label>
        </div>
        <label className="block"><span className={LABEL}>Internal Remarks / Special Instructions</span>
          <input value={form.remarks} onChange={(e) => set('remarks', e.target.value)} maxLength={500} placeholder="Enter any additional details for this procurement order…" className={INPUT} /></label>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-gray-900">Order Items List <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500">{form.lines.length} items</span></p>
        <button onClick={() => setPicking(true)} className="flex items-center gap-1.5 h-9 px-4 rounded-full border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:border-brand-200 hover:text-brand-600"><Plus className="w-3.5 h-3.5" /> Add Product to Order</button>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead><tr>
              <th className="text-left">Product / SKU</th><th className="text-left">Purity</th><th className="text-right">Quantity</th><th className="text-right">Avg Gross (g)</th>
              <th className="text-right">Avg Net (g)</th><th className="text-right">Est. Unit Cost (₹)</th><th className="text-right">Total Est. (₹)</th><th className="text-center">Action</th>
            </tr></thead>
            <tbody>
              {form.lines.length === 0 && (
                <tr><td colSpan={8} className="!py-14 text-center">
                  <ShoppingCart className="w-6 h-6 text-gray-300 mx-auto mb-2" />
                  <p className="text-xs text-gray-400">No items added yet. Click “Add Product to Order” to start creating this purchase order.</p>
                </td></tr>
              )}
              {form.lines.map((l) => (
                <tr key={l.key}>
                  <td><p className="font-medium text-gray-900">{l.product}</p><p className="text-[11px] font-mono text-gray-400">{l.productCode}</p></td>
                  <td><select value={l.purityId} onChange={(e) => setLine(l.key, 'purityId', e.target.value)} className="h-9 rounded-lg border border-gray-200 px-2 text-xs" aria-label="Purity">
                    <option value="">—</option>{lookups.purities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
                  {[['qty', '1'], ['avgGross', '0.001'], ['avgNet', '0.001'], ['unitCost', '0.01']].map(([k, step]) => (
                    <td key={k} className="text-right"><input type="number" min="0" step={step} value={l[k]} onChange={(e) => setLine(l.key, k, e.target.value)} aria-label={k}
                      className={`h-9 w-24 rounded-lg border px-2 text-right text-sm focus:outline-none focus:border-brand-300 ${k === 'avgNet' && num(l.avgNet) > num(l.avgGross) ? 'border-red-300 bg-red-50' : 'border-gray-200'}`} /></td>
                  ))}
                  <td className="text-right font-mono font-semibold">{money(num(l.qty) * num(l.unitCost))}</td>
                  <td className="text-center"><button onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((x) => x.key !== l.key) }))} title="Remove" className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error && <div className="px-4 pt-3"><Alert>{error}</Alert></div>}
        <div className="flex items-center justify-between gap-4 flex-wrap px-5 py-4 border-t border-gray-100">
          <div className="flex items-center gap-6">
            <div><p className="text-[11px] text-gray-500">Total Quantity</p><p className="text-lg font-bold font-mono">{totals.qty}</p></div>
            <div className="border-l border-gray-200 pl-6"><p className="text-[11px] text-gray-500">Est. Order Value</p><p className="text-lg font-bold font-mono text-brand-600">{money(totals.value)}</p></div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => save(false)} disabled={saving} className="flex items-center gap-2 h-11 px-5 rounded-full border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"><Save className="w-4 h-4" /> Save Draft</button>
            <button onClick={() => save(true)} disabled={saving} className="flex items-center gap-2 h-11 px-6 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Send className="w-4 h-4" /> {saving ? 'Saving…' : 'Place Order'}</button>
          </div>
        </div>
      </div>
      {picking && <ProductPicker onPick={add} onClose={() => setPicking(false)} />}
    </>
  );
}

function OrderHistory({ reload, onEdit }) {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  useEffect(() => {
    api.get('/inventory/purchase-orders', { params: { status: status || undefined, page, limit: 25 } })
      .then((r) => { setData(r.data); setError(''); }).catch((e) => setError(e.response?.data?.error || 'Could not load orders'));
  }, [status, page, reload, refresh]);
  const s = data?.summary;
  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Stat label="Total Orders" value={s ? s.totalOrders : '…'} icon={Layers} tone="bg-gray-100 text-gray-600" />
        <Stat label="Pending Orders" value={s ? s.pendingOrders : '…'} icon={Clock} tone="bg-amber-50 text-amber-600" />
        <Stat label="Total Procurement Value" value={s ? money(s.totalValue) : '…'} icon={ShoppingCart} tone="bg-emerald-50 text-emerald-600" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Chips value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[['', 'All Orders'], ['DRAFT', 'Draft'], ['ORDERED', 'Ordered'], ['PARTIAL', 'Partial'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled']]} />
        <button onClick={() => setRefresh((n) => n + 1)} title="Refresh" className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="text-left">Order Reference</th><th className="text-left">Supplier / Party</th><th className="text-left">Branch</th><th className="text-left">Items</th><th className="text-right">Value (₹)</th><th className="text-left">Status</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {data?.data.length === 0 && <tr><td colSpan={7} className="text-center !py-12 text-gray-400 text-xs">No procurement records found matching filter.</td></tr>}
              {data?.data.map((o) => (
                <Fragment key={o.id}>
                  <tr>
                    <td><button onClick={() => setOpen(open === o.id ? null : o.id)} className="flex items-center gap-1 font-mono text-xs font-semibold text-gray-900">
                      {open === o.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{o.orderNo}</button>
                      <p className="text-[11px] text-gray-400 pl-5">{fmtDate(o.orderDate)}{o.expectedDate ? ` · due ${fmtDate(o.expectedDate)}` : ''}</p></td>
                    <td className="font-medium">{o.supplier}</td>
                    <td className="text-xs">{o.branch}</td>
                    <td className="text-xs">{o.items} item{o.items === 1 ? '' : 's'} · {o.totalQty} pcs{o.receivedQty ? <span className="text-emerald-700"> · {o.receivedQty} received</span> : ''}</td>
                    <td className="text-right font-mono">{money(o.value)}</td>
                    <td><StatusChip s={o.status} />{o.cancelReason && <p className="text-[11px] text-gray-400">{o.cancelReason}</p>}</td>
                    <td className="text-right whitespace-nowrap">
                      {o.status === 'DRAFT' && <button onClick={() => onEdit(o)} title="Edit draft" className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50"><Pencil className="w-4 h-4" /></button>}
                      {['DRAFT', 'ORDERED'].includes(o.status) && <button onClick={() => setCancelling(o)} className="text-xs font-semibold text-red-600 hover:underline ml-2">Cancel</button>}
                    </td>
                  </tr>
                  {open === o.id && (
                    <tr><td colSpan={7} className="!p-0 bg-gray-50/60">
                      <table className="w-full text-xs">
                        <thead><tr className="text-gray-500"><th className="text-left !py-2">Product</th><th className="text-left">Purity</th><th className="text-right">Ordered</th><th className="text-right">Received</th><th className="text-right">Pending</th><th className="text-right">Avg Gross</th><th className="text-right">Avg Net</th><th className="text-right">Unit Cost</th><th className="text-right">Total</th></tr></thead>
                        <tbody>{o.lines.map((l) => (
                          <tr key={l.id}><td>{l.product} <span className="font-mono text-gray-400">{l.productCode}</span></td><td>{l.purity || '—'}</td><td className="text-right">{l.qty}</td><td className="text-right text-emerald-700">{l.receivedQty}</td>
                            <td className="text-right font-semibold">{l.pendingQty}</td><td className="text-right font-mono">{g3(l.avgGross)}</td><td className="text-right font-mono">{g3(l.avgNet)}</td><td className="text-right font-mono">{money(l.unitCost)}</td><td className="text-right font-mono">{money(l.total)}</td></tr>
                        ))}</tbody>
                      </table>
                      {o.remarks && <p className="px-4 py-2 text-[11px] text-gray-500">Remarks: {o.remarks}</p>}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
      {cancelling && <ReasonDialog title={`Cancel ${cancelling.orderNo}?`} label="Reason *" confirm="Cancel order" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/purchase-orders/${cancelling.id}/cancel`, { reason }); setCancelling(null); setRefresh((n) => n + 1); }} />}
    </>
  );
}

// ── Purchase receipt notes ───────────────────────────────

export function PurchaseReceiptPage() {
  const [tab, setTab] = useState('generate');
  const [reload, setReload] = useState(0);
  const [formKey, setFormKey] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={Truck} title="Purchase Receipt Note (PRN)" badge="Receipt Note" subtitle="Inward goods receipt processing linked to open purchase orders and supplier consignments"
        newLabel="New PRN" onNew={() => { setFormKey((n) => n + 1); setTab('generate'); }} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['generate', 'Generate PRN', Package], ['history', 'Receipt History', History]]} />
      {tab === 'generate'
        ? <ReceiptForm key={formKey} reload={reload} onSaved={() => { setReload((n) => n + 1); setTab('history'); }} />
        : <ReceiptHistory reload={reload} />}
    </div>
  );
}

function ReceiptForm({ reload, onSaved }) {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [orders, setOrders] = useState([]);
  const [orderId, setOrderId] = useState('');
  const [date, setDate] = useState(today());
  const [remarks, setRemarks] = useState('');
  const [rows, setRows] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get('/inventory/purchase-orders', { params: { open: 'true', branchId: branchId || undefined, limit: 100 } })
      .then((r) => setOrders(r.data.data || [])).catch(() => setOrders([]));
  }, [branchId, reload]);
  const order = orders.find((o) => o.id === orderId);
  useEffect(() => { setRows({}); setError(''); }, [orderId]);

  // Weight and value follow the quantity until the user types their own
  const row = (l) => {
    const r = rows[l.id] || {};
    const qty = r.qty ?? '';
    const q = num(qty);
    return { qty, grossWt: r.grossWt ?? (q ? String(r3(q * l.avgGross)) : ''), netWt: r.netWt ?? (q ? String(r3(q * l.avgNet)) : ''), value: r.value ?? (q ? String(r2(q * l.unitCost)) : '') };
  };
  const setRow = (l, k, v) => setRows((s) => {
    const cur = s[l.id] || {};
    const next = { ...cur, [k]: v };
    if (k === 'qty') { delete next.grossWt; delete next.netWt; delete next.value; }
    return { ...s, [l.id]: next };
  });
  const lines = order ? order.lines.filter((l) => l.pendingQty > 0) : [];
  const totals = lines.reduce((s, l) => { const r = row(l); return { units: s.units + num(r.qty), value: s.value + num(r.value) }; }, { units: 0, value: 0 });

  const submit = async () => {
    setError('');
    const items = lines.map((l) => ({ l, r: row(l) })).filter(({ r }) => num(r.qty) > 0);
    if (!items.length) return setError('Enter the quantity received on at least one line');
    const over = items.find(({ l, r }) => num(r.qty) > l.pendingQty || !Number.isInteger(num(r.qty)));
    if (over) return setError(`${over.l.product}: receive a whole number up to ${over.l.pendingQty}`);
    setSaving(true);
    try {
      await api.post('/inventory/purchase-receipts', { orderId, receiptDate: date, remarks,
        lines: items.map(({ l, r }) => ({ orderLineId: l.id, qty: num(r.qty), grossWt: r.grossWt || 0, netWt: r.netWt || 0, value: r.value || 0 })) });
      onSaved();
    } catch (err) { setError(err.response?.data?.error || 'Could not generate the PRN'); setSaving(false); }
  };

  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-5 space-y-4">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Select Purchase Order for Inward Receipt</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label><span className={LABEL}>Source Branch</span>
            <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setOrderId(''); }} className={INPUT}><option value="">All branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>Open Purchase Order</span>
            <select value={orderId} onChange={(e) => setOrderId(e.target.value)} className={INPUT}>
              <option value="">{orders.length ? 'Select order # or supplier…' : 'No open purchase orders'}</option>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNo} · {o.supplier} · {o.totalQty - o.receivedQty} pending</option>)}
            </select></label>
          <label><span className={LABEL}>Receipt Date</span><input type="date" value={date} max={today()} min={order?.orderDate} onChange={(e) => e.target.value && setDate(e.target.value)} className={INPUT} /></label>
        </div>
        {order && <p className="text-xs text-gray-500">Supplier <b className="text-gray-800">{order.supplier}</b> · branch {order.branch} · ordered {fmtDate(order.orderDate)}{order.expectedDate ? `, due ${fmtDate(order.expectedDate)}` : ''}</p>}
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead><tr><th className="text-left">Product Description</th><th className="text-right">Pending Qty</th><th className="text-right">Receiving Qty</th><th className="text-right">Gross Wt (g)</th><th className="text-right">Net Wt (g)</th><th className="text-right">Line Valuation (₹)</th></tr></thead>
            <tbody>
              {!order && <tr><td colSpan={6} className="!py-14 text-center"><Package className="w-6 h-6 text-gray-300 mx-auto mb-2" /><p className="text-xs text-gray-400">Select an open purchase order above to load items for receipt.</p></td></tr>}
              {lines.map((l) => {
                const r = row(l);
                return (
                  <tr key={l.id}>
                    <td><p className="font-medium">{l.product}</p><p className="text-[11px] text-gray-400">{l.purity || '—'} · ordered {l.qty}, received {l.receivedQty}</p></td>
                    <td className="text-right font-semibold">{l.pendingQty}</td>
                    {['qty', 'grossWt', 'netWt', 'value'].map((k) => (
                      <td key={k} className="text-right"><input type="number" min="0" step={k === 'qty' ? 1 : k === 'value' ? 0.01 : 0.001} max={k === 'qty' ? l.pendingQty : undefined} value={r[k]} placeholder="0"
                        onChange={(e) => setRow(l, k, e.target.value)} aria-label={`${k} for ${l.product}`}
                        className={`h-9 w-28 rounded-lg border px-2 text-right text-sm focus:outline-none focus:border-brand-300 ${k === 'qty' && num(r.qty) > l.pendingQty ? 'border-red-300 bg-red-50' : 'border-gray-200'}`} /></td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {order && (
          <div className="px-5 pt-3"><label className="block"><span className={LABEL}>Remarks</span>
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} placeholder="Delivery challan no., condition of goods…" className={INPUT} /></label></div>
        )}
        {error && <div className="px-5 pt-3"><Alert>{error}</Alert></div>}
        <div className="flex items-center justify-between gap-4 flex-wrap px-5 py-4 border-t border-gray-100 mt-3">
          <div className="flex items-center gap-6">
            <div><p className="text-[11px] text-gray-500">Received Units</p><p className="text-lg font-bold font-mono">{totals.units}</p></div>
            <div className="border-l border-gray-200 pl-6"><p className="text-[11px] text-gray-500">Total Receipt Value</p><p className="text-lg font-bold font-mono text-brand-600">{money(totals.value)}</p></div>
          </div>
          <button onClick={submit} disabled={!order || saving || !totals.units} className="flex items-center gap-2 h-11 px-6 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-40">
            <CheckCircle2 className="w-4 h-4" /> {saving ? 'Saving…' : 'Confirm & Generate PRN'}
          </button>
        </div>
      </div>
    </>
  );
}

function ReceiptHistory({ reload }) {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  useEffect(() => {
    api.get('/inventory/purchase-receipts', { params: { status: status || undefined, page, limit: 25 } })
      .then((r) => { setData(r.data); setError(''); }).catch((e) => setError(e.response?.data?.error || 'Could not load receipts'));
  }, [status, page, reload, refresh]);
  const s = data?.summary;
  const rows = useMemo(() => data?.data || [], [data]);
  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Stat label="Total PRN Notes" value={s ? s.totalReceipts : '…'} icon={Layers} tone="bg-gray-100 text-gray-600" />
        <Stat label="Pending Conversion" value={s ? s.pendingConversion : '…'} icon={Clock} tone="bg-amber-50 text-amber-600" />
        <Stat label="Total Inward Value" value={s ? money(s.totalValue) : '…'} icon={Package} tone="bg-emerald-50 text-emerald-600" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Chips value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[['', 'All Receipts'], ['PENDING', 'Pending'], ['CONVERTED', 'Converted'], ['CANCELLED', 'Cancelled']]} />
        <button onClick={() => setRefresh((n) => n + 1)} title="Refresh" className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="text-left">PRN Reference</th><th className="text-left">Supplier</th><th className="text-left">Linked PO</th><th className="text-right">Units</th><th className="text-right">Receipt Value (₹)</th><th className="text-left">Status</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} className="text-center !py-12 text-gray-400 text-xs">No goods receipt records found matching filter.</td></tr>}
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr>
                    <td><button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex items-center gap-1 font-mono text-xs font-semibold">
                      {open === r.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{r.receiptNo}</button>
                      <p className="text-[11px] text-gray-400 pl-5">{fmtDate(r.receiptDate)} · {r.branch}</p></td>
                    <td className="font-medium">{r.supplier}</td>
                    <td className="font-mono text-xs">{r.orderNo}</td>
                    <td className="text-right">{r.units}</td>
                    <td className="text-right font-mono">{money(r.value)}</td>
                    <td><StatusChip s={r.status} />{r.cancelReason && <p className="text-[11px] text-gray-400">{r.cancelReason}</p>}</td>
                    <td className="text-right">{r.status === 'PENDING' && <button onClick={() => setCancelling(r)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}</td>
                  </tr>
                  {open === r.id && (
                    <tr><td colSpan={7} className="!p-0 bg-gray-50/60">
                      <table className="w-full text-xs">
                        <thead><tr className="text-gray-500"><th className="text-left !py-2">Product</th><th className="text-right">Qty</th><th className="text-right">Gross (g)</th><th className="text-right">Net (g)</th><th className="text-right">Value</th></tr></thead>
                        <tbody>{r.lines.map((l) => <tr key={l.id}><td>{l.product}</td><td className="text-right">{l.qty}</td><td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{g3(l.netWt)}</td><td className="text-right font-mono">{money(l.value)}</td></tr>)}</tbody>
                      </table>
                      {r.remarks && <p className="px-4 py-2 text-[11px] text-gray-500">Remarks: {r.remarks}</p>}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
      {cancelling && <ReasonDialog title={`Cancel ${cancelling.receiptNo}?`} label="Reason * (the quantity goes back onto the order)" confirm="Cancel PRN" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/purchase-receipts/${cancelling.id}/cancel`, { reason }); setCancelling(null); setRefresh((n) => n + 1); }} />}
    </>
  );
}
