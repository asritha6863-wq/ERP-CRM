import { useState, useEffect, useRef, useCallback, Fragment } from 'react';
import {
  Download, ScanBarcode, Clock, CheckCircle2, Save, Trash2, Plus, Search, X, Truck, History, Send, Boxes, RefreshCw, ChevronDown, ChevronRight,
  ArrowLeftRight, ShieldCheck, XCircle, AlertTriangle, Layers, Filter, PackageOpen, Pencil,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert, useFinanceMeta, today, fmtDate, INPUT, LABEL } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { Header, Tabs, Stat, Chips, StatusChip, useLookups, money, g3, num } from './ProcurementPages.jsx';

const SMALL = 'h-9 rounded-lg border border-gray-200 px-2 text-sm focus:outline-none focus:border-brand-300';
const errText = (e, fallback) => e.response?.data?.error || fallback;
const sumW = (rows, k) => Math.round(rows.reduce((s, r) => s + num(r[k]) * 1000, 0)) / 1000;

/** Picks the first branch once the branches have loaded */
function useDefaultBranch(branches, [value, set]) {
  useEffect(() => { if (!value && branches.length === 1) set(branches[0].id); }, [branches, value, set]);
}

/** Barcode / code input. Calls onCode with the trimmed text and keeps focus for the next scan. */
export function Scanner({ onCode, placeholder = 'Enter barcode or scan…', busy, children }) {
  const [v, setV] = useState('');
  const ref = useRef(null);
  const submit = async (e) => {
    e.preventDefault();
    const code = v.trim();
    if (!code) return;
    setV('');
    await onCode(code);
    ref.current?.focus();
  };
  return (
    <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
      <span className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center"><ScanBarcode className="w-5 h-5 text-gray-600" /></span>
      <form onSubmit={submit} className="relative flex-1 min-w-[16rem] max-w-md">
        <span className={`absolute left-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full ${busy ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500'}`} />
        <input ref={ref} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} autoFocus aria-label="Barcode or code"
          className="w-full h-10 pl-7 pr-3 rounded-xl border border-gray-200 bg-gray-50 font-mono text-sm focus:outline-none focus:bg-white focus:border-brand-300 focus:ring-2 focus:ring-brand-100" />
      </form>
      <div className="flex items-center gap-2 ml-auto flex-wrap">{children}</div>
    </div>
  );
}

/** Search-and-pick list in a popup */
export function Picker({ title, placeholder, fetch, render, onPick, onClose, multi }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState([]);
  useEffect(() => {
    const t = setTimeout(() => { setLoading(true); fetch(q.trim()).then(setRows).catch(() => setRows([])).finally(() => setLoading(false)); }, 250);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (r) => setPicked((p) => (p.some((x) => x.id === r.id) ? p.filter((x) => x.id !== r.id) : [...p, r]));
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-20" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <p className="text-sm font-semibold text-gray-900">{title}</p>
          <button onClick={onClose} className="p-1 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-100">
          <Search className="w-4 h-4 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} autoFocus className="flex-1 h-9 text-sm focus:outline-none" />
        </div>
        <div className="max-h-[55vh] overflow-y-auto">
          {rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-gray-400">{loading ? 'Searching…' : 'Nothing found'}</p>}
          {rows.map((r) => {
            const on = picked.some((x) => x.id === r.id);
            return (
              <button key={r.id} onClick={() => (multi ? toggle(r) : onPick([r]))}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left border-b border-gray-50 ${on ? 'bg-brand-50' : 'hover:bg-gray-50'}`}>
                {multi && <input type="checkbox" readOnly checked={on} className="w-4 h-4 accent-brand-600" />}
                <span className="flex-1 min-w-0">{render(r)}</span>
              </button>
            );
          })}
        </div>
        {multi && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
            <span className="text-xs text-gray-500">{picked.length} selected</span>
            <button onClick={() => onPick(picked)} disabled={!picked.length} className="h-9 px-4 rounded-full bg-gray-900 text-white text-xs font-semibold disabled:opacity-40">Add selected</button>
          </div>
        )}
      </div>
    </div>
  );
}

export const PieceRow = ({ p }) => (
  <span className="flex items-center justify-between gap-3">
    <span><span className="font-mono text-xs font-semibold">{p.barcode}</span> <span className="text-sm text-gray-700">{p.model}</span>
      <span className="block text-[11px] text-gray-400">{[p.category, p.purity].filter(Boolean).join(' · ')}</span></span>
    <span className="text-xs font-mono text-gray-500 whitespace-nowrap">{g3(p.grossWt)} g / {g3(p.netWt)} g</span>
  </span>
);

// ── Stock receipt ────────────────────────────────────────

const RECEIPT_TYPES = [['PURCHASE', 'Purchase Inward'], ['OPENING', 'Opening Stock'], ['BRANCH_RETURN', 'Return from Branch'], ['REPAIR_RETURN', 'Return from Repair'], ['OTHER', 'Other Inward']];
const EMPTY_RECEIPT = () => ({ id: null, type: 'PURCHASE', supplierId: '', branchId: '', date: today(), reference: '', remarks: '', lines: [] });
let lineKey = 0;

export function StockReceiptPage() {
  const [tab, setTab] = useState('new');
  const [form, setForm] = useState(EMPTY_RECEIPT);
  const [reload, setReload] = useState(0);
  const open = (r) => {
    setForm({ id: r.id, type: r.type, supplierId: r.supplierId || '', branchId: r.branchId, date: r.date, reference: r.reference || '', remarks: r.remarks || '',
      lines: r.lines.map((l) => ({ key: ++lineKey, kind: l.kind, modelId: l.modelId, productId: l.productId, item: l.item, code: l.code, purity: l.purity, barcode: l.barcode || '', qty: String(l.qty),
        grossWt: String(l.grossWt), stoneWt: String(l.stoneWt), netWt: String(l.netWt), rate: String(l.rate || ''), cost: String(l.cost || '') })) });
    setTab('new');
  };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={Download} title="Stock Receipt" badge="Stock Inward" subtitle="Inward stock movement and verification from suppliers, opening stock and returns"
        newLabel="New Receipt" onNew={() => { setForm(EMPTY_RECEIPT()); setTab('new'); }} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', form.id ? 'Edit Draft' : 'New Receipt', Plus], ['drafts', 'Pending / Drafts', Clock], ['history', 'Received History', CheckCircle2]]} />
      {tab === 'new' && <ReceiptForm form={form} setForm={setForm} onSaved={() => setReload((n) => n + 1)} />}
      {tab === 'drafts' && <ReceiptList status="DRAFT" reload={reload} onOpen={open} />}
      {tab === 'history' && <ReceiptList status="FINALIZED" reload={reload} />}
    </div>
  );
}

function ReceiptForm({ form, setForm, onSaved }) {
  const meta = useFinanceMeta();
  const lookups = useLookups();
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setBranch = useCallback((v) => set('branchId', v), []); // eslint-disable-line react-hooks/exhaustive-deps
  useDefaultBranch(meta.branches, [form.branchId, setBranch]);
  const setLine = (key, k, v) => setForm((f) => ({ ...f, lines: f.lines.map((l) => {
    if (l.key !== key) return l;
    const next = { ...l, [k]: v };
    // Stone weight follows gross − net until it is typed
    if ((k === 'grossWt' || k === 'netWt') && !l.stoneTyped) next.stoneWt = String(Math.max(0, Math.round((num(next.grossWt) - num(next.netWt)) * 1000) / 1000));
    if (k === 'stoneWt') next.stoneTyped = true;
    return next;
  }) }));
  const addModel = (m) => setForm((f) => ({ ...f, lines: [...f.lines, { key: ++lineKey, kind: 'MODEL', modelId: m.id, item: m.name, code: m.designCode, purity: m.purity || m.purity?.name || null,
    barcode: '', qty: '1', grossWt: m.minWeight ? String(m.minWeight) : '', stoneWt: '0', netWt: m.minWeight ? String(m.minWeight) : '', rate: '', cost: '' }] }));
  const addProduct = (p) => setForm((f) => ({ ...f, lines: [...f.lines, { key: ++lineKey, kind: 'PRODUCT', productId: p.id, item: p.name, code: p.code, purity: p.purity?.name || p.purity || null,
    barcode: '', qty: '1', grossWt: '', stoneWt: '0', netWt: '', rate: '', cost: '' }] }));

  const onCode = async (code) => {
    setMsg(null); setBusy(true);
    try {
      const { data } = await api.get('/inventory/stock/lookup', { params: { code } });
      if (data.kind === 'MODEL') { addModel(data.model); setMsg({ tone: 'green', text: `Added ${data.model.name} (${data.model.designCode}). A barcode is generated on finalise unless you type one.` }); }
      else if (data.kind === 'PRODUCT' && data.product.nonBarcode) { addProduct(data.product); setMsg({ tone: 'green', text: `Added ${data.product.name} (loose stock).` }); }
      else if (data.kind === 'PRODUCT') setMsg({ tone: 'amber', text: `${data.product.name} is a barcoded product. Scan the design code of its model instead.` });
      else setMsg({ tone: 'red', text: `Barcode ${data.piece.barcode} is already in stock (${data.piece.model}, ${data.piece.branch || 'no branch'}).` });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); } finally { setBusy(false); }
  };

  const save = async (finalize) => {
    setMsg(null);
    if (!form.branchId) return setMsg({ tone: 'red', text: 'Choose the branch receiving the stock' });
    if (form.type === 'PURCHASE' && !form.supplierId) return setMsg({ tone: 'red', text: 'Choose the supplier' });
    if (!form.lines.length) return setMsg({ tone: 'red', text: 'Scan or add at least one item' });
    const bad = form.lines.findIndex((l) => num(l.grossWt) <= 0 || num(l.netWt) > num(l.grossWt) || (l.kind === 'PRODUCT' && (!Number.isInteger(num(l.qty)) || num(l.qty) < 1)));
    if (bad >= 0) return setMsg({ tone: 'red', text: `Line ${bad + 1}: enter the gross weight; net cannot be more than gross${form.lines[bad].kind === 'PRODUCT' ? '; quantity must be a whole number' : ''}` });
    setBusy(true);
    const body = { ...form, supplierId: form.supplierId || null, finalize,
      lines: form.lines.map((l) => ({ modelId: l.modelId || null, productId: l.productId || null, barcode: l.barcode || null, qty: num(l.qty) || 1, grossWt: l.grossWt || 0, stoneWt: l.stoneWt === '' ? null : l.stoneWt, netWt: l.netWt || 0, rate: l.rate || 0, cost: l.cost || 0 })) };
    try {
      const { data } = form.id ? await api.put(`/inventory/stock-receipts/${form.id}`, body) : await api.post('/inventory/stock-receipts', body);
      setForm(EMPTY_RECEIPT());
      onSaved();
      setMsg({ tone: 'green', text: finalize
        ? `${data.receiptNo} finalised: ${data.pieces} piece${data.pieces === 1 ? '' : 's'} added to stock at ${data.branch}. Barcodes: ${data.lines.map((l) => l.barcode).filter(Boolean).join(', ') || '—'}`
        : `${data.receiptNo} saved as a draft. Open it from Pending / Drafts to finish.` });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the receipt') }); } finally { setBusy(false); }
  };
  const t = { gross: sumW(form.lines, 'grossWt'), net: sumW(form.lines, 'netWt'), cost: form.lines.reduce((s, l) => s + num(l.cost), 0) };

  return (
    <>
      <Scanner onCode={onCode} busy={busy} placeholder="Scan or type a design code or non-barcode product code…">
        <button onClick={() => setPicker('model')} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-200 text-xs font-semibold text-gray-700 hover:text-brand-600"><Plus className="w-3.5 h-3.5" /> Model</button>
        <button onClick={() => setPicker('product')} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-200 text-xs font-semibold text-gray-700 hover:text-brand-600"><Plus className="w-3.5 h-3.5" /> Loose Product</button>
        <button onClick={() => save(false)} disabled={busy} className="flex items-center gap-1.5 h-9 px-4 rounded-full border border-gray-200 text-xs font-bold text-gray-700 disabled:opacity-50"><Save className="w-3.5 h-3.5" /> DRAFT</button>
        <button onClick={() => save(true)} disabled={busy} className="flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50"><CheckCircle2 className="w-3.5 h-3.5" /> FINALIZE</button>
      </Scanner>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <label><span className={LABEL}>Receipt Type</span><select value={form.type} onChange={(e) => set('type', e.target.value)} className={INPUT}>{RECEIPT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label><span className={LABEL}>Supplier{form.type === 'PURCHASE' && ' *'}</span><select value={form.supplierId} onChange={(e) => set('supplierId', e.target.value)} className={INPUT}><option value="">Select supplier</option>{lookups.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label><span className={LABEL}>Branch *</span><select value={form.branchId} onChange={(e) => set('branchId', e.target.value)} className={INPUT}><option value="">Select branch…</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label><span className={LABEL}>Receipt Date</span><input type="date" value={form.date} max={today()} onChange={(e) => e.target.value && set('date', e.target.value)} className={INPUT} /></label>
        <label><span className={LABEL}>Invoice / Reference</span><input value={form.reference} onChange={(e) => set('reference', e.target.value)} maxLength={60} placeholder="INV-2026-001" className={INPUT} /></label>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <p className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 text-xs font-bold uppercase tracking-wider text-gray-700"><Boxes className="w-4 h-4 text-gray-400" /> Receipt Items</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1000px]">
            <thead><tr><th className="text-left">#</th><th className="text-left">SKU / Model</th><th className="text-left">Barcode / Qty</th><th className="text-left">Purity</th><th className="text-right">Gross Wt</th><th className="text-right">Stone Wt</th><th className="text-right">Net Wt</th><th className="text-right">Gold Rate</th><th className="text-right">Cost</th><th className="text-center">Action</th></tr></thead>
            <tbody>
              {form.lines.length === 0 && <tr><td colSpan={10} className="!py-14 text-center"><ScanBarcode className="w-6 h-6 text-gray-300 mx-auto mb-2" /><p className="font-semibold text-gray-800">Receipt Table is Empty</p><p className="text-xs text-gray-400">Scan a design code or product code above, or add a model / loose product</p></td></tr>}
              {form.lines.map((l, i) => (
                <tr key={l.key}>
                  <td className="text-xs text-gray-400">{i + 1}</td>
                  <td><p className="font-medium">{l.item}</p><p className="text-[11px] font-mono text-gray-400">{l.code} · {l.kind === 'MODEL' ? 'barcoded' : 'loose'}</p></td>
                  <td>{l.kind === 'MODEL'
                    ? <input value={l.barcode} onChange={(e) => setLine(l.key, 'barcode', e.target.value.toUpperCase())} placeholder="Auto" maxLength={40} className={`${SMALL} w-32 font-mono uppercase placeholder:normal-case`} aria-label="Barcode" />
                    : <input type="number" min="1" step="1" value={l.qty} onChange={(e) => setLine(l.key, 'qty', e.target.value)} className={`${SMALL} w-20 text-right`} aria-label="Quantity" />}</td>
                  <td className="text-xs">{l.purity || '—'}</td>
                  {['grossWt', 'stoneWt', 'netWt'].map((k) => (
                    <td key={k} className="text-right"><input type="number" min="0" step="0.001" value={l[k]} onChange={(e) => setLine(l.key, k, e.target.value)} aria-label={k}
                      className={`${SMALL} w-24 text-right ${k === 'netWt' && num(l.netWt) > num(l.grossWt) ? '!border-red-300 bg-red-50' : ''}`} /></td>
                  ))}
                  {['rate', 'cost'].map((k) => <td key={k} className="text-right"><input type="number" min="0" step="0.01" value={l[k]} onChange={(e) => setLine(l.key, k, e.target.value)} placeholder="0" aria-label={k} className={`${SMALL} w-28 text-right`} /></td>)}
                  <td className="text-center"><button onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((x) => x.key !== l.key) }))} title="Remove" className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              ))}
            </tbody>
            {form.lines.length > 0 && (
              <tfoot><tr className="bg-gray-50 font-bold [&>td]:px-4 [&>td]:py-3">
                <td colSpan={4}>{form.lines.length} item{form.lines.length === 1 ? '' : 's'}</td>
                <td className="text-right font-mono">{g3(t.gross)}</td><td /><td className="text-right font-mono">{g3(t.net)}</td><td /><td className="text-right font-mono">{money(t.cost)}</td><td />
              </tr></tfoot>
            )}
          </table>
        </div>
        <div className="px-4 py-3 border-t border-gray-100"><input value={form.remarks} onChange={(e) => set('remarks', e.target.value)} maxLength={500} placeholder="Remarks…" className={INPUT} /></div>
      </div>
      {picker === 'model' && <Picker title="Add model (barcoded)" placeholder="Search model name or design code…" onClose={() => setPicker(null)}
        fetch={(q) => api.get('/design-models', { params: { search: q || undefined, status: 'active', limit: 30 } }).then((r) => r.data.data || [])}
        render={(m) => <span><span className="font-mono text-xs font-semibold">{m.designCode}</span> <span className="text-sm">{m.name}</span><span className="block text-[11px] text-gray-400">{[m.category?.name, m.purity?.name].filter(Boolean).join(' · ')}</span></span>}
        onPick={(list) => { list.forEach((m) => addModel({ ...m, purity: m.purity?.name })); setPicker(null); }} />}
      {picker === 'product' && <Picker title="Add loose (non-barcode) product" placeholder="Search product…" onClose={() => setPicker(null)}
        fetch={(q) => api.get('/products', { params: { search: q || undefined, stockType: 'nonbarcode', limit: 30 } }).then((r) => r.data.data || [])}
        render={(p) => <span><span className="font-mono text-xs font-semibold">{p.code}</span> <span className="text-sm">{p.name}</span><span className="block text-[11px] text-gray-400">{[p.category?.name, p.purity?.name].filter(Boolean).join(' · ')}</span></span>}
        onPick={(list) => { list.forEach(addProduct); setPicker(null); }} />}
    </>
  );
}

function ReceiptList({ status, reload, onOpen }) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => {
    api.get('/inventory/stock-receipts', { params: { status, search: q || undefined, page } }).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load receipts')));
  }, [status, q, page, reload, refresh]);
  const discard = async (r) => {
    if (!window.confirm(`Discard draft ${r.receiptNo}?`)) return;
    try { await api.post(`/inventory/stock-receipts/${r.id}/cancel`); setRefresh((n) => n + 1); } catch (e) { setError(errText(e, 'Could not discard')); }
  };
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center justify-between gap-3">
        <div className="relative w-full max-w-sm"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search receipts by number, supplier, or invoice…" className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white" /></div>
        <span className="text-xs text-gray-500">Showing {data?.total ?? 0} receipts</span>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="text-left">Receipt Info</th><th className="text-left">Source</th><th className="text-left">Details</th><th className="text-right">Total Weight</th><th className="text-left">Status</th><th className="text-right">Action</th></tr></thead>
            <tbody>
              {data?.data.length === 0 && <tr><td colSpan={6} className="!py-14 text-center"><PackageOpen className="w-6 h-6 text-gray-300 mx-auto mb-2" /><p className="font-semibold text-gray-800">No stock receipts found</p><p className="text-xs text-gray-400">Click “New Receipt” to create an inward stock receipt</p></td></tr>}
              {data?.data.map((r) => (
                <Fragment key={r.id}>
                  <tr>
                    <td><button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex items-center gap-1 font-mono text-xs font-semibold">{open === r.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{r.receiptNo}</button>
                      <p className="text-[11px] text-gray-400 pl-5">{fmtDate(r.date)}{r.reference ? ` · ${r.reference}` : ''}</p></td>
                    <td><p className="text-xs font-semibold">{r.typeLabel}</p><p className="text-[11px] text-gray-500">{r.supplier || '—'} → {r.branch}</p></td>
                    <td className="text-xs">{r.items} line{r.items === 1 ? '' : 's'} · {r.pieces} pcs · {money(r.cost)}</td>
                    <td className="text-right font-mono text-xs">{g3(r.grossWt)} g<span className="block text-gray-400">net {g3(r.netWt)} g</span></td>
                    <td><StatusChip s={r.status} /></td>
                    <td className="text-right whitespace-nowrap">
                      {r.status === 'DRAFT' && onOpen && <button onClick={() => onOpen(r)} title="Open draft" className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50"><Pencil className="w-4 h-4" /></button>}
                      {r.status === 'DRAFT' && <button onClick={() => discard(r)} className="text-xs font-semibold text-red-600 hover:underline ml-2">Discard</button>}
                    </td>
                  </tr>
                  {open === r.id && (
                    <tr><td colSpan={6} className="!p-0 bg-gray-50/60">
                      <table className="w-full text-xs"><thead><tr className="text-gray-500"><th className="text-left !py-2">Item</th><th className="text-left">Barcode</th><th className="text-right">Qty</th><th className="text-right">Gross</th><th className="text-right">Stone</th><th className="text-right">Net</th><th className="text-right">Cost</th></tr></thead>
                        <tbody>{r.lines.map((l) => <tr key={l.id}><td>{l.item} <span className="font-mono text-gray-400">{l.code}</span></td><td className="font-mono">{l.barcode || (l.kind === 'MODEL' ? 'auto on finalise' : 'loose')}</td><td className="text-right">{l.qty}</td><td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{g3(l.stoneWt)}</td><td className="text-right font-mono">{g3(l.netWt)}</td><td className="text-right font-mono">{money(l.cost)}</td></tr>)}</tbody>
                      </table>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
    </>
  );
}

// ── Stock transfer ───────────────────────────────────────

const TRANSFER_TYPES = ['NORMAL', 'REPAIR', 'EXHIBITION', 'APPROVAL'];

export function StockTransferPage() {
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  const [formKey, setFormKey] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={Truck} title="Stock Transfer" badge="Branch Transfer" subtitle="SKU-level stock movement between branches"
        newLabel="New Transfer" onNew={() => { setFormKey((n) => n + 1); setTab('new'); }} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', 'New Transfer', Plus], ['history', 'Transfer History', History]]} />
      {tab === 'new' ? <TransferForm key={formKey} onSent={() => setReload((n) => n + 1)} /> : <TransferHistory reload={reload} />}
    </div>
  );
}

function TransferForm({ onSent }) {
  const meta = useFinanceMeta();
  const [f, setF] = useState({ fromBranchId: '', toBranchId: '', type: 'NORMAL', remarks: '' });
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const setFrom = useCallback((v) => set('fromBranchId', v), []);
  useDefaultBranch(meta.branches, [f.fromBranchId, setFrom]);
  useEffect(() => { setItems([]); }, [f.fromBranchId]);
  const add = (pieces) => {
    const fresh = pieces.filter((p) => !items.some((x) => x.id === p.id));
    if (fresh.length) setItems((s) => [...s, ...fresh]);
    return fresh.length;
  };
  const onCode = async (code) => {
    setMsg(null);
    if (!f.fromBranchId) return setMsg({ tone: 'red', text: 'Choose the sending branch first' });
    setBusy(true);
    try {
      const { data } = await api.get('/inventory/stock/lookup', { params: { code } });
      if (data.kind !== 'PIECE') return setMsg({ tone: 'amber', text: `“${code}” is a ${data.kind === 'MODEL' ? 'design code' : 'product code'}. Scan the piece barcode, or use + From Stock.` });
      const p = data.piece;
      if (p.status !== 'IN_STOCK') return setMsg({ tone: 'red', text: `${p.barcode} is ${p.status.replace('_', ' ').toLowerCase()}, not in stock.` });
      if (p.branchId !== f.fromBranchId) return setMsg({ tone: 'red', text: `${p.barcode} is at ${p.branch || 'no branch'}, not the sending branch.` });
      if (!add([p])) setMsg({ tone: 'amber', text: `${p.barcode} is already on this transfer.` });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); } finally { setBusy(false); }
  };
  const submit = async () => {
    setMsg(null);
    if (!f.fromBranchId || !f.toBranchId) return setMsg({ tone: 'red', text: 'Choose both branches' });
    if (f.fromBranchId === f.toBranchId) return setMsg({ tone: 'red', text: 'Sending and receiving branches must be different' });
    if (!items.length) return setMsg({ tone: 'red', text: 'Scan or pick at least one piece' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/stock-transfers', { ...f, pieceIds: items.map((p) => p.id) });
      setItems([]); set('remarks', '');
      setMsg({ tone: 'green', text: `${data.transferNo} sent: ${data.items} piece${data.items === 1 ? '' : 's'} from ${data.fromBranch} to ${data.toBranch}. They show as in transit until received.` });
      onSent();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not send the transfer') }); } finally { setBusy(false); }
  };
  const tot = { gross: sumW(items, 'grossWt'), net: sumW(items, 'netWt'), stone: sumW(items, 'stoneWt'), value: items.reduce((s, p) => s + num(p.cost), 0) };

  return (
    <>
      <Scanner onCode={onCode} busy={busy} placeholder="Scan piece barcode…">
        <button onClick={() => (f.fromBranchId ? setPicking(true) : setMsg({ tone: 'red', text: 'Choose the sending branch first' }))} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-indigo-200 bg-indigo-50 text-xs font-bold text-indigo-700"><Layers className="w-3.5 h-3.5" /> + FROM STOCK</button>
        <button onClick={submit} disabled={busy} className="flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50"><Send className="w-3.5 h-3.5" /> SUBMIT TRANSFER</button>
      </Scanner>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-700"><ArrowLeftRight className="w-4 h-4 text-gray-400" /> Transfer Details</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label><span className={LABEL}>From Branch *</span><select value={f.fromBranchId} onChange={(e) => set('fromBranchId', e.target.value)} className={INPUT}><option value="">Select branch…</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>To Branch *</span><select value={f.toBranchId} onChange={(e) => set('toBranchId', e.target.value)} className={INPUT}><option value="">Select destination…</option>{meta.branches.filter((b) => b.id !== f.fromBranchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>Transfer Type</span><select value={f.type} onChange={(e) => set('type', e.target.value)} className={INPUT}>{TRANSFER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
          <label><span className={LABEL}>Remarks</span><input value={f.remarks} onChange={(e) => set('remarks', e.target.value)} maxLength={300} placeholder="Internal notes…" className={INPUT} /></label>
        </div>
        {meta.branches.length < 2 && <p className="text-xs text-amber-700">Add a second branch in Master → Branches to transfer stock.</p>}
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <p className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 text-xs font-bold uppercase tracking-wider text-gray-700"><Boxes className="w-4 h-4 text-gray-400" /> Transfer Items</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="text-left">SKU / Model</th><th className="text-left">Category</th><th className="text-left">Purity</th><th className="text-right">Gr.Wt</th><th className="text-right">Net.Wt</th><th className="text-right">St.Wt</th><th className="text-right">Value</th><th className="text-center">Action</th></tr></thead>
            <tbody>
              {items.length === 0 && <tr><td colSpan={8} className="!py-14 text-center"><ScanBarcode className="w-6 h-6 text-gray-300 mx-auto mb-2" /><p className="font-semibold text-gray-800">No Transfer Items Added</p><p className="text-xs text-gray-400">Scan a barcode or click “+ From Stock” to add transfer items</p></td></tr>}
              {items.map((p) => (
                <tr key={p.id}>
                  <td><span className="font-mono text-xs font-semibold">{p.barcode}</span><p className="text-[11px] text-gray-500">{p.model}</p></td>
                  <td className="text-xs">{p.category || '—'}</td><td className="text-xs">{p.purity || '—'}</td>
                  <td className="text-right font-mono">{g3(p.grossWt)}</td><td className="text-right font-mono">{g3(p.netWt)}</td><td className="text-right font-mono">{g3(p.stoneWt)}</td>
                  <td className="text-right font-mono">{p.cost ? money(p.cost) : '—'}</td>
                  <td className="text-center"><button onClick={() => setItems((s) => s.filter((x) => x.id !== p.id))} title="Remove" className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 border-t border-gray-100">
          {[['Pieces', items.length], ['Gross Wt', `${g3(tot.gross)}g`], ['Net Wt', `${g3(tot.net)}g`], ['Stone Wt', `${g3(tot.stone)}g`]].map(([l, v]) => (
            <div key={l} className="rounded-xl border border-gray-100 px-3 py-2 text-center"><p className="text-[10px] font-bold uppercase text-gray-400">{l}</p><p className="font-bold font-mono">{v}</p></div>
          ))}
          <div className="rounded-xl bg-gray-900 text-white px-3 py-2 text-center"><p className="text-[10px] font-bold uppercase text-white/60">Total Value</p><p className="font-bold font-mono">{money(tot.value)}</p></div>
        </div>
      </div>
      {picking && <Picker multi title="Pick pieces in stock at the sending branch" placeholder="Search barcode, model or design code…" onClose={() => setPicking(false)}
        fetch={(q) => api.get('/inventory/stock/pieces', { params: { branchId: f.fromBranchId, search: q || undefined, limit: 100 } }).then((r) => r.data.filter((p) => !items.some((x) => x.id === p.id)))}
        render={(p) => <PieceRow p={p} />} onPick={(list) => { add(list); setPicking(false); }} />}
    </>
  );
}

function TransferHistory({ reload }) {
  const meta = useFinanceMeta();
  const [direction, setDirection] = useState('outgoing');
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [closing, setClosing] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => {
    api.get('/inventory/stock-transfers', { params: { channel: 'BRANCH', direction, branchId: branchId || undefined, status: status || undefined, search: q || undefined, page } })
      .then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load transfers')));
  }, [direction, branchId, status, q, page, reload, refresh]);
  const receive = async (t) => {
    if (!window.confirm(`Receive all ${t.items} piece${t.items === 1 ? '' : 's'} of ${t.transferNo} into ${t.toBranch}?`)) return;
    try { await api.post(`/inventory/stock-transfers/${t.id}/receive`); setRefresh((n) => n + 1); } catch (e) { setError(errText(e, 'Could not receive')); }
  };
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="inline-flex rounded-full border border-gray-200 bg-gray-50 p-1">
          {[['outgoing', 'Outgoing Transfers'], ['incoming', 'Incoming Transfers']].map(([v, l]) => (
            <button key={v} onClick={() => { setDirection(v); setPage(1); }} className={`h-8 px-4 rounded-full text-xs font-semibold ${direction === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`}>{l}</button>
          ))}
        </div>
        <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setPage(1); }} aria-label="Branch" className="h-9 rounded-lg border border-gray-200 px-2 text-xs"><option value="">All branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status" className="h-9 rounded-lg border border-gray-200 px-2 text-xs ml-auto"><option value="">All Statuses</option><option value="IN_TRANSIT">In transit</option><option value="RECEIVED">Received</option><option value="CANCELLED">Cancelled</option></select>
        <div className="relative"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Transfer No / SKU…" className="h-9 w-56 pl-9 pr-3 rounded-lg border border-gray-200 bg-gray-50 text-xs focus:outline-none" /></div>
        <button onClick={() => setRefresh((n) => n + 1)} title="Refresh" className="w-9 h-9 rounded-full border border-gray-200 flex items-center justify-center text-gray-500"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="text-left">Transfer No</th><th className="text-left">Date</th><th className="text-left">From → To</th><th className="text-right">Items</th><th className="text-right">Gross Wt</th><th className="text-right">Net Wt</th><th className="text-right">Value</th><th className="text-left">Status</th><th className="text-right">Action</th></tr></thead>
            <tbody>
              {data?.data.length === 0 && <tr><td colSpan={9} className="!py-14 text-center"><Truck className="w-6 h-6 text-gray-300 mx-auto mb-2" /><p className="font-semibold text-gray-800">No transfer records found</p><p className="text-xs text-gray-400">Transfers will appear here once submitted or received</p></td></tr>}
              {data?.data.map((t) => (
                <Fragment key={t.id}>
                  <tr>
                    <td><button onClick={() => setOpen(open === t.id ? null : t.id)} className="flex items-center gap-1 font-mono text-xs font-semibold">{open === t.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{t.transferNo}</button><p className="text-[11px] text-gray-400 pl-5">{t.type}</p></td>
                    <td className="whitespace-nowrap">{fmtDate(t.date)}</td>
                    <td className="text-xs">{t.fromBranch} <span className="text-gray-400">→</span> {t.toBranch}{(t.remarks || t.closeReason) && <p className="text-[11px] text-gray-400">{[t.remarks, t.closeReason].filter(Boolean).join(' · ')}</p>}</td>
                    <td className="text-right">{t.items}</td><td className="text-right font-mono">{g3(t.grossWt)}</td><td className="text-right font-mono">{g3(t.netWt)}</td><td className="text-right font-mono">{money(t.value)}</td>
                    <td><StatusChip s={t.status} />{t.receivedBy && <p className="text-[10px] text-gray-400">{t.receivedBy}</p>}</td>
                    <td className="text-right whitespace-nowrap">
                      {t.status === 'IN_TRANSIT' && direction === 'incoming' && <><button onClick={() => receive(t)} className="text-xs font-semibold text-emerald-700 hover:underline">Receive</button><button onClick={() => setClosing({ t, label: 'Reject' })} className="text-xs font-semibold text-red-600 hover:underline ml-3">Reject</button></>}
                      {t.status === 'IN_TRANSIT' && direction === 'outgoing' && <button onClick={() => setClosing({ t, label: 'Cancel' })} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}
                    </td>
                  </tr>
                  {open === t.id && (
                    <tr><td colSpan={9} className="!p-0 bg-gray-50/60">
                      <table className="w-full text-xs"><thead><tr className="text-gray-500"><th className="text-left !py-2">Barcode</th><th className="text-left">Model</th><th className="text-left">Category</th><th className="text-right">Gross</th><th className="text-right">Net</th><th className="text-right">Value</th></tr></thead>
                        <tbody>{t.lines.map((l) => <tr key={l.id}><td className="font-mono">{l.barcode}</td><td>{l.model}</td><td>{l.category || '—'}</td><td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{g3(l.netWt)}</td><td className="text-right font-mono">{l.value ? money(l.value) : '—'}</td></tr>)}</tbody>
                      </table>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
      {closing && <ReasonDialog title={`${closing.label} ${closing.t.transferNo}?`} label="Reason * (the pieces go back into stock at the sending branch)" confirm={`${closing.label} transfer`} onClose={() => setClosing(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/stock-transfers/${closing.t.id}/cancel`, { reason }); setClosing(null); setRefresh((n) => n + 1); }} />}
    </>
  );
}

// ── Internal stock transfer ──────────────────────────────

export function InternalTransferPage() {
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={RefreshCw} title="Internal Stock Transfer" badge="Metal Conversion" subtitle="Transfer non-barcoded metal stock between products in the same category"
        newLabel="New Transfer" onNew={() => setTab('new')} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', 'New Transfer', Plus], ['history', 'Transfer History', History]]} />
      {tab === 'new' ? <InternalForm reload={reload} onSaved={() => { setReload((n) => n + 1); setTab('history'); }} /> : <InternalHistory reload={reload} />}
    </div>
  );
}

const EMPTY_LINE = { fromProductId: '', toProductId: '', qty: '', grossWt: '', stoneWt: '', netWt: '' };

function InternalForm({ reload, onSaved }) {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [date, setDate] = useState(today());
  const [remarks, setRemarks] = useState('');
  const [balances, setBalances] = useState([]);
  const [line, setLine] = useState(EMPTY_LINE);
  const [lines, setLines] = useState([]);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  useDefaultBranch(meta.branches, [branchId, setBranchId]);
  useEffect(() => {
    setLines([]); setLine(EMPTY_LINE);
    if (!branchId) return setBalances([]);
    api.get('/inventory/stock/loose', { params: { branchId } }).then((r) => setBalances(r.data)).catch(() => setBalances([]));
  }, [branchId, reload]);
  const categoryId = lines[0] ? balances.find((b) => b.productId === lines[0].fromProductId)?.categoryId : balances.find((b) => b.productId === line.fromProductId)?.categoryId;
  const category = balances.find((b) => b.categoryId === categoryId)?.category;
  // What is left after the lines already added
  const avail = (id) => {
    const b = balances.find((x) => x.productId === id);
    if (!b) return null;
    const used = lines.filter((l) => l.fromProductId === id);
    return { qty: b.qty - used.reduce((s, l) => s + num(l.qty), 0), grossWt: b.grossWt - sumW(used, 'grossWt'), netWt: b.netWt - sumW(used, 'netWt') };
  };
  const from = avail(line.fromProductId);
  const addLine = () => {
    setMsg(null);
    if (!line.fromProductId || !line.toProductId) return setMsg({ tone: 'red', text: 'Choose both products' });
    if (line.fromProductId === line.toProductId) return setMsg({ tone: 'red', text: 'The two products must be different' });
    if (num(line.grossWt) <= 0) return setMsg({ tone: 'red', text: 'Enter the gross weight' });
    if (num(line.netWt) > num(line.grossWt)) return setMsg({ tone: 'red', text: 'Net weight cannot be more than gross weight' });
    if (num(line.grossWt) > from.grossWt + 1e-9 || num(line.netWt) > from.netWt + 1e-9 || num(line.qty) > from.qty) return setMsg({ tone: 'red', text: `Only ${g3(from.grossWt)} g gross / ${g3(from.netWt)} g net / ${from.qty} pcs available` });
    setLines((s) => [...s, { ...line, key: ++lineKey }]); setLine(EMPTY_LINE);
  };
  const submit = async () => {
    setMsg(null);
    if (remarks.trim().length < 3) return setMsg({ tone: 'red', text: 'Enter the reason for the transfer' });
    setSaving(true);
    try {
      const { data } = await api.post('/inventory/internal-transfers', { branchId, date, remarks, lines: lines.map(({ key, ...l }) => ({ ...l, qty: num(l.qty) })) });
      setMsg({ tone: 'green', text: `${data.transferNo} saved.` }); setRemarks(''); onSaved();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the transfer') }); } finally { setSaving(false); }
  };
  const name = (id) => balances.find((b) => b.productId === id)?.name || '—';
  const sources = balances.filter((b) => (b.grossWt > 0 || b.qty > 0) && (!categoryId || b.categoryId === categoryId));
  const targets = balances.filter((b) => b.productId !== line.fromProductId && b.categoryId === (categoryId || balances.find((x) => x.productId === line.fromProductId)?.categoryId));

  return (
    <div className="grid lg:grid-cols-3 gap-4 items-start">
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-white rounded-2xl shadow-soft p-5 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Voucher Configuration</p>
          <div className="grid sm:grid-cols-3 gap-3">
            <label><span className={LABEL}>Branch</span><select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={INPUT}><option value="">Select branch</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label><span className={LABEL}>Category (auto-detected)</span><input value={category || 'Auto-set from product'} readOnly className={`${INPUT} bg-gray-50 text-gray-500`} /></label>
            <label><span className={LABEL}>Transfer Date</span><input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} className={INPUT} /></label>
          </div>
          <label className="block"><span className={LABEL}>Remarks / Reason <span className="text-red-500">*</span></span><input value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} placeholder="Enter transfer justification or internal remarks…" className={INPUT} /></label>
        </div>
        <div className="bg-white rounded-2xl shadow-soft p-5">
          {!branchId ? <div className="py-10 text-center"><PackageOpen className="w-6 h-6 text-gray-300 mx-auto mb-2" /><p className="text-xs text-gray-400">Please select a branch at the top to start adding transfer lines.</p></div>
            : balances.length === 0 ? <p className="py-10 text-center text-xs text-gray-400">No non-barcode products yet. Mark products as non-barcode in Product Master and receive their stock in Stock Receipt.</p>
            : (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <label><span className={LABEL}>From product</span><select value={line.fromProductId} onChange={(e) => setLine({ ...EMPTY_LINE, fromProductId: e.target.value })} className={INPUT}>
                    <option value="">Select source…</option>{sources.map((b) => <option key={b.productId} value={b.productId}>{b.name} · {g3(b.grossWt)} g</option>)}</select>
                    {from && <p className="text-[11px] text-gray-500 mt-1">Available: {g3(from.grossWt)} g gross · {g3(from.netWt)} g net · {from.qty} pcs</p>}</label>
                  <label><span className={LABEL}>To product</span><select value={line.toProductId} onChange={(e) => setLine((l) => ({ ...l, toProductId: e.target.value }))} disabled={!line.fromProductId} className={INPUT}>
                    <option value="">Select target…</option>{targets.map((b) => <option key={b.productId} value={b.productId}>{b.name}</option>)}</select></label>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                  {[['qty', 'Qty', 1], ['grossWt', 'Gross (g)', 0.001], ['stoneWt', 'Stone (g)', 0.001], ['netWt', 'Net (g)', 0.001]].map(([k, l, step]) => (
                    <label key={k}><span className={LABEL}>{l}</span><input type="number" min="0" step={step} value={line[k]} onChange={(e) => setLine((s) => ({ ...s, [k]: e.target.value }))} className={INPUT} /></label>
                  ))}
                  <button onClick={addLine} className="h-10 rounded-xl bg-gray-900 hover:bg-brand-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /> Add Line</button>
                </div>
              </div>
            )}
          {msg && <div className="mt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
        </div>
      </div>
      <div className="space-y-4">
        <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100"><p className="text-xs font-bold uppercase tracking-wider text-gray-800">Transfer Lines</p><span className="rounded-full bg-gray-900 text-white text-[10px] font-bold px-2 py-0.5">{lines.length} Lines</span></div>
          {lines.length === 0 ? <div className="py-10 text-center"><Layers className="w-5 h-5 text-gray-300 mx-auto mb-1" /><p className="text-xs text-gray-400">No lines added yet.</p></div> : (
            <div className="divide-y divide-gray-50">{lines.map((l) => (
              <div key={l.key} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <span><span className="font-semibold">{name(l.fromProductId)}</span> → <span className="font-semibold">{name(l.toProductId)}</span><span className="block text-gray-500 font-mono">{g3(l.grossWt)} g · net {g3(l.netWt)} g{num(l.qty) ? ` · ${l.qty} pcs` : ''}</span></span>
                <button onClick={() => setLines((s) => s.filter((x) => x.key !== l.key))} className="p-1 rounded text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}</div>
          )}
        </div>
        <div className="bg-white rounded-2xl shadow-soft p-4 space-y-2 text-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Voucher Summary</p>
          {[['Total Items', lines.reduce((s, l) => s + num(l.qty), 0)], ['Total Gross Wt', `${g3(sumW(lines, 'grossWt'))}g`], ['Total Stone Wt', `${g3(sumW(lines, 'stoneWt'))}g`], ['Total Net Wt', `${g3(sumW(lines, 'netWt'))}g`]].map(([l, v]) => (
            <div key={l} className="flex justify-between"><span className="text-gray-500">{l}</span><b className="font-mono">{v}</b></div>
          ))}
          <button onClick={submit} disabled={!lines.length || saving} className="w-full mt-2 flex items-center justify-center gap-2 h-11 rounded-xl bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-40"><Send className="w-4 h-4" /> {saving ? 'Saving…' : 'Submit Internal Transfer'}</button>
        </div>
      </div>
    </div>
  );
}

function InternalHistory({ reload }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/inventory/internal-transfers', { params: { page } }).then((r) => setData(r.data)).catch((e) => setError(errText(e, 'Could not load transfers'))); }, [page, reload]);
  return (
    <>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr><th className="text-left">Transfer No</th><th className="text-left">Date</th><th className="text-left">Branch / Category</th><th className="text-left">Lines</th><th className="text-right">Gross</th><th className="text-right">Net</th><th className="text-left">By</th></tr></thead>
          <tbody>
            {data?.data.length === 0 && <tr><td colSpan={7} className="text-center !py-12 text-xs text-gray-400">No internal transfers yet.</td></tr>}
            {data?.data.map((t) => (
              <tr key={t.id} className="align-top">
                <td className="font-mono text-xs font-semibold">{t.transferNo}</td><td className="whitespace-nowrap">{fmtDate(t.date)}</td>
                <td className="text-xs">{t.branch}<p className="text-gray-400">{t.category}</p></td>
                <td className="text-xs">{t.lines.map((l) => <p key={l.id}>{l.from} → {l.to} <span className="font-mono text-gray-500">{g3(l.grossWt)} g</span></p>)}<p className="text-[11px] italic text-gray-400">{t.remarks}</p></td>
                <td className="text-right font-mono">{g3(t.grossWt)}</td><td className="text-right font-mono">{g3(t.netWt)}</td><td className="text-xs">{t.createdBy || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
    </>
  );
}

// ── Stock verification & audit ───────────────────────────

/** Categories and products for filters */
function useCatalog() {
  const [c, setC] = useState({ categories: [], products: [] });
  useEffect(() => {
    Promise.all([
      api.get('/masters/categories', { params: { limit: 200 } }).then((r) => r.data.data || []).catch(() => []),
      api.get('/products', { params: { limit: 100 } }).then((r) => r.data.data || []).catch(() => []),
    ]).then(([categories, products]) => setC({ categories, products }));
  }, []);
  return c;
}
const RESULT_TONE = { VERIFIED: 'bg-emerald-50 text-emerald-700', OTHER_BRANCH: 'bg-amber-50 text-amber-700', NOT_IN_STOCK: 'bg-red-50 text-red-700', NOT_IN_FILTER: 'bg-sky-50 text-sky-700', UNKNOWN: 'bg-gray-100 text-gray-600' };

export function StockVerificationPage() {
  const meta = useFinanceMeta();
  const lookups = useLookups();
  const catalog = useCatalog();
  const [f, setF] = useState({ branchId: '', categoryId: '', purityId: '', productId: '' });
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(false);
  const [last, setLast] = useState(null);
  const [error, setError] = useState('');
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const setBranch = useCallback((v) => set('branchId', v), []);
  useDefaultBranch(meta.branches, [f.branchId, setBranch]);

  const load = useCallback(async (id) => {
    setLoading(true);
    try { setAudit((await api.get(`/inventory/stock-audits/${id}`)).data); } catch (e) { setError(errText(e, 'Could not load the audit')); } finally { setLoading(false); }
  }, []);
  // Continue the open session for the chosen branch, if there is one
  useEffect(() => {
    setAudit(null); setLast(null);
    if (!f.branchId) return;
    api.get('/inventory/stock-audits', { params: { branchId: f.branchId, status: 'OPEN' } }).then((r) => { if (r.data[0]) load(r.data[0].id); }).catch(() => {});
  }, [f.branchId, load]);

  const start = async () => {
    setError('');
    try { const { data } = await api.post('/inventory/stock-audits', { branchId: f.branchId, categoryId: f.categoryId || null, purityId: f.purityId || null, productId: f.productId || null }); setAudit(data); }
    catch (e) { setError(errText(e, 'Could not start the audit')); }
  };
  const scan = async (code) => {
    setError('');
    try { const { data } = await api.post(`/inventory/stock-audits/${audit.id}/scan`, { code }); setLast(data); await load(audit.id); }
    catch (e) { setError(errText(e, 'Scan failed')); }
  };
  const unscan = async (s) => { try { await api.delete(`/inventory/stock-audits/${audit.id}/scans/${s.id}`); await load(audit.id); } catch (e) { setError(errText(e, 'Could not remove')); } };
  const close = async () => {
    if (!window.confirm(`Close ${audit.auditNo}? ${audit.pendingCount} piece${audit.pendingCount === 1 ? '' : 's'} not yet scanned will be reported as missing. Stock is not changed.`)) return;
    try { const { data } = await api.post(`/inventory/stock-audits/${audit.id}/close`); setAudit(data); } catch (e) { setError(errText(e, 'Could not close')); }
  };
  const open = audit?.status === 'OPEN';
  const SEL = 'h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm focus:outline-none disabled:bg-gray-50';

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center"><ShieldCheck className="w-5 h-5 text-white" /></div>
          <div>
            <div className="flex items-center gap-2"><h1>Stock Verification &amp; Audit</h1><span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">Physical Audit</span></div>
            <p className={`text-xs mt-0.5 ${open ? 'text-emerald-600' : 'text-gray-500'}`}>{open ? `● Session ${audit.auditNo} active · started ${new Date(audit.startedAt).toLocaleString('en-IN')}` : audit ? `Session ${audit.auditNo} closed ${new Date(audit.closedAt).toLocaleString('en-IN')}` : 'Count the pieces in a branch by scanning their barcodes'}</p>
          </div>
        </div>
        {open && (
          <div className="flex gap-2">
            <button onClick={() => load(audit.id)} className="flex items-center gap-1.5 h-10 px-4 rounded-full border border-gray-200 bg-white text-xs font-bold"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> SYNC DATA</button>
            <button onClick={close} className="flex items-center gap-1.5 h-10 px-4 rounded-full border border-red-200 bg-red-50 text-red-600 text-xs font-bold"><XCircle className="w-4 h-4" /> CLOSE SESSION</button>
          </div>
        )}
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-4">
        <div className="flex items-end gap-3 flex-wrap">
          <label className="w-56"><span className={LABEL}>Branch</span><select value={f.branchId} onChange={(e) => set('branchId', e.target.value)} className={SEL}><option value="">Select branch</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          {open ? (
            <p className="text-xs text-gray-500 pb-2">Filters: {[audit.filters.category, audit.filters.purity, audit.filters.product].filter(Boolean).join(' · ') || 'all pieces in the branch'}</p>
          ) : (
            <>
              <label className="w-44"><span className={LABEL}>Category Filter</span><select value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)} className={SEL}><option value="">All Categories</option>{catalog.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label className="w-40"><span className={LABEL}>Purity Filter</span><select value={f.purityId} onChange={(e) => set('purityId', e.target.value)} className={SEL}><option value="">All Purities</option>{lookups.purities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label className="w-48"><span className={LABEL}>Product Filter</span><select value={f.productId} onChange={(e) => set('productId', e.target.value)} className={SEL}><option value="">All Products</option>{catalog.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <button onClick={start} disabled={!f.branchId} className="h-10 px-5 rounded-xl bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-40">{audit ? 'Start New Session' : 'Start Session'}</button>
            </>
          )}
          {audit && (
            <div className="ml-auto flex gap-2">
              {[['Gross Wt', audit.totals.grossWt], ['Stone Wt', audit.totals.stoneWt]].map(([l, v]) => <div key={l} className="rounded-xl border border-gray-200 px-3 py-1.5 text-center"><p className="font-bold font-mono text-sm">{g3(v)}g</p><p className="text-[9px] font-bold uppercase text-gray-400">{l}</p></div>)}
              <div className="rounded-xl bg-gray-900 text-white px-3 py-1.5 text-center"><p className="font-bold font-mono text-sm">{g3(audit.totals.netWt)}g</p><p className="text-[9px] font-bold uppercase text-white/60">Net Wt</p></div>
            </div>
          )}
        </div>
        {open && (
          <div className="max-w-xl mx-auto">
            <p className="text-center text-xs font-semibold text-brand-600 mb-1">Active Barcode Scanner</p>
            <form onSubmit={(e) => { e.preventDefault(); const v = e.target.code.value.trim(); e.target.code.value = ''; if (v) scan(v); }} className="flex items-center gap-2 rounded-xl border-2 border-gray-900 px-3 h-12">
              <ScanBarcode className="w-5 h-5 text-gray-400" />
              <input name="code" autoFocus placeholder="SCAN BARCODE OR ENTER CODE…" className="flex-1 font-mono text-sm uppercase focus:outline-none placeholder:text-gray-400" aria-label="Scan barcode" />
              <button className="text-[10px] font-bold border border-gray-200 rounded px-2 py-1">ENTER</button>
            </form>
            {last && (
              <p className={`mt-2 text-center text-xs font-semibold rounded-lg px-3 py-1.5 ${last.duplicate ? 'bg-gray-100 text-gray-600' : RESULT_TONE[last.result]}`}>
                {last.barcode}: {last.duplicate ? 'already scanned in this session' : last.resultLabel}{last.piece ? ` · ${last.piece.model}${last.result === 'OTHER_BRANCH' ? ` (at ${last.piece.branch})` : ''}` : ''}
              </p>
            )}
          </div>
        )}
      </div>

      {audit?.summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Stat label="Expected in stock" value={audit.summary.expected} icon={Boxes} tone="bg-gray-100 text-gray-600" />
          <Stat label="Verified" value={audit.summary.verified} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" />
          <Stat label="Missing (not scanned)" value={audit.summary.missing} icon={AlertTriangle} tone="bg-red-50 text-red-600" />
          <Stat label="Extra / problem scans" value={audit.summary.extra} icon={XCircle} tone="bg-amber-50 text-amber-600" />
        </div>
      )}

      {audit && (
        <div className="grid lg:grid-cols-2 gap-4">
          {open && (
            <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                <p className="flex items-center gap-2 text-xs font-bold uppercase text-amber-700"><AlertTriangle className="w-4 h-4" /> Pending Verification <span className="normal-case font-normal text-gray-400">{audit.pendingCount} items remaining</span></p>
              </div>
              <div className="max-h-[28rem] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-white"><tr><th className="text-left">Barcode</th><th className="text-left">Product</th><th className="text-right">G.Wt</th><th className="text-right">St.Wt</th><th className="text-right">N.Wt</th></tr></thead>
                  <tbody>
                    {audit.pending.length === 0 && <tr><td colSpan={5} className="text-center !py-8 text-emerald-600 font-semibold">Everything expected has been scanned.</td></tr>}
                    {audit.pending.map((p) => <tr key={p.id}><td className="font-mono font-semibold">{p.barcode}</td><td>{p.model}</td><td className="text-right font-mono">{g3(p.grossWt)}</td><td className="text-right font-mono">{g3(p.stoneWt)}</td><td className="text-right font-mono">{g3(p.netWt)}</td></tr>)}
                  </tbody>
                </table>
                {audit.pendingCount > audit.pending.length && <p className="px-4 py-2 text-[11px] text-gray-400">Showing the first {audit.pending.length} of {audit.pendingCount}.</p>}
              </div>
            </div>
          )}
          <div className={`bg-white rounded-2xl shadow-soft overflow-hidden ${open ? '' : 'lg:col-span-2'}`}>
            <p className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 text-xs font-bold uppercase text-emerald-700"><CheckCircle2 className="w-4 h-4" /> Verified Stock <span className="normal-case font-normal text-gray-400">{audit.verified.length} items scanned</span></p>
            <div className="max-h-[28rem] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-white"><tr><th className="text-left">Barcode</th><th className="text-left">Product</th><th className="text-right">G.Wt</th><th className="text-right">St.Wt</th><th className="text-right">N.Wt</th>{open && <th className="text-center">Action</th>}</tr></thead>
                <tbody>
                  {audit.verified.length === 0 && <tr><td colSpan={6} className="text-center !py-8 text-gray-400">Nothing scanned yet.</td></tr>}
                  {audit.verified.map((s) => <tr key={s.id}><td className="font-mono font-semibold">{s.barcode}</td><td>{s.model}</td><td className="text-right font-mono">{g3(s.grossWt)}</td><td className="text-right font-mono">{g3(s.stoneWt)}</td><td className="text-right font-mono text-emerald-700">{g3(s.netWt)}</td>
                    {open && <td className="text-center"><button onClick={() => unscan(s)} title="Undo scan" className="p-1 rounded text-gray-400 hover:text-red-600"><X className="w-3.5 h-3.5" /></button></td>}</tr>)}
                </tbody>
              </table>
            </div>
          </div>
          {audit.issues.length > 0 && (
            <div className="bg-white rounded-2xl shadow-soft overflow-hidden lg:col-span-2">
              <p className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 text-xs font-bold uppercase text-red-600"><XCircle className="w-4 h-4" /> Problem Scans <span className="normal-case font-normal text-gray-400">{audit.issues.length}</span></p>
              <table className="w-full text-xs">
                <thead><tr><th className="text-left">Barcode</th><th className="text-left">Product</th><th className="text-left">Result</th><th className="text-left">Scanned</th>{open && <th className="text-center">Action</th>}</tr></thead>
                <tbody>{audit.issues.map((s) => <tr key={s.id}><td className="font-mono font-semibold">{s.barcode}</td><td>{s.model || '—'}</td><td><span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${RESULT_TONE[s.result]}`}>{s.resultLabel}</span></td><td>{s.scannedBy} · {new Date(s.scannedAt).toLocaleTimeString('en-IN')}</td>
                  {open && <td className="text-center"><button onClick={() => unscan(s)} title="Remove" className="p-1 rounded text-gray-400 hover:text-red-600"><X className="w-3.5 h-3.5" /></button></td>}</tr>)}</tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Verification history ─────────────────────────────────

export function StockVerificationHistoryPage() {
  const meta = useFinanceMeta();
  const catalog = useCatalog();
  const [users, setUsers] = useState([]);
  const [f, setF] = useState({ from: today(), to: today(), branchId: '', userId: '', categoryId: '', productId: '', result: '' });
  const [applied, setApplied] = useState(f);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/users', { params: { limit: 200 } }).then((r) => setUsers(r.data.data || r.data.users || [])).catch(() => {}); }, []);
  useEffect(() => {
    const params = Object.fromEntries(Object.entries(applied).filter(([, v]) => v));
    api.get('/inventory/stock-audits/scans', { params: { ...params, page } }).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load records')));
  }, [applied, page]);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const SEL = 'h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm focus:outline-none';
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center"><History className="w-5 h-5 text-white" /></div>
          <div><div className="flex items-center gap-2"><h1>Stock Verification History</h1><span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">Audit Log</span></div>
            <p className="text-xs text-gray-500 mt-0.5">View and filter verified physical inventory audit records and scan logs</p></div>
        </div>
        <button onClick={() => { setApplied({ ...f }); setPage(1); }} className="flex items-center gap-2 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold"><Search className="w-4 h-4" /> SEARCH</button>
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="flex items-center gap-2 text-xs font-bold uppercase text-gray-700"><Filter className="w-4 h-4" /> Filters</p>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          <label><span className={LABEL}>Start Date</span><input type="date" value={f.from} max={f.to} onChange={(e) => e.target.value && set('from', e.target.value)} className={SEL} /></label>
          <label><span className={LABEL}>End Date</span><input type="date" value={f.to} min={f.from} onChange={(e) => e.target.value && set('to', e.target.value)} className={SEL} /></label>
          <label><span className={LABEL}>Branch</span><select value={f.branchId} onChange={(e) => set('branchId', e.target.value)} className={SEL}><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>User</span><select value={f.userId} onChange={(e) => set('userId', e.target.value)} className={SEL}><option value="">All Users</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <label><span className={LABEL}>Category</span><select value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)} className={SEL}><option value="">All Categories</option>{catalog.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label><span className={LABEL}>Product</span><select value={f.productId} onChange={(e) => set('productId', e.target.value)} className={SEL}><option value="">All Products</option>{catalog.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span className={LABEL}>Status</span><select value={f.result} onChange={(e) => set('result', e.target.value)} className={SEL}><option value="">All</option><option value="VERIFIED">Verified</option><option value="OTHER_BRANCH">Other branch</option><option value="NOT_IN_STOCK">Not in stock</option><option value="NOT_IN_FILTER">Outside filter</option><option value="UNKNOWN">Unknown</option></select></label>
        </div>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100"><p className="text-sm font-semibold text-gray-900">Verification Records</p><span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[10px] font-bold text-gray-600">{data?.total ?? 0} Records</span></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="text-left">Date &amp; Time</th><th className="text-left">Barcode</th><th className="text-left">Product &amp; Category</th><th className="text-left">Branch &amp; User</th><th className="text-right">G.Wt</th><th className="text-right">St.Wt</th><th className="text-right">N.Wt</th><th className="text-left">Status</th></tr></thead>
            <tbody>
              {data?.data.length === 0 && <tr><td colSpan={8} className="text-center !py-12 text-xs text-gray-400">No records found for the selected filters.</td></tr>}
              {data?.data.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap text-xs">{new Date(r.scannedAt).toLocaleString('en-IN')}<p className="text-[10px] text-gray-400 font-mono">{r.auditNo}</p></td>
                  <td className="font-mono text-xs font-semibold">{r.barcode}</td>
                  <td className="text-xs">{r.product || '—'}<p className="text-gray-400">{r.category || ''}</p></td>
                  <td className="text-xs">{r.branch}<p className="text-gray-400">{r.user || '—'}</p></td>
                  <td className="text-right font-mono text-xs">{g3(r.grossWt)}</td><td className="text-right font-mono text-xs">{g3(r.stoneWt)}</td><td className="text-right font-mono text-xs">{g3(r.netWt)}</td>
                  <td><span className={`rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${RESULT_TONE[r.result]}`}>{r.resultLabel}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>
    </div>
  );
}
