import { useState, useEffect, useMemo, useCallback, Fragment } from 'react';
import {
  FileOutput, FileInput, Send, PackageCheck, Building2, Plus, History, Trash2, Save, ScanBarcode, Layers, ChevronDown, ChevronRight, Search, RefreshCw,
  CheckCircle2, Boxes, Zap, ListChecks, ArrowLeft, Truck, X, LayoutGrid, List,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert, useFinanceMeta, today, fmtDate, INPUT, LABEL } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { Header, Tabs, Stat, StatusChip, useLookups, money, g3, num } from './ProcurementPages.jsx';
import { Scanner, Picker, PieceRow } from './StockPages.jsx';

const errText = (e, f) => e.response?.data?.error || f;
const SMALL = 'h-8 rounded-md border border-gray-200 px-2 text-right text-xs font-mono focus:outline-none focus:border-brand-300';
const r2 = (n) => Math.round(n * 100) / 100;
const gst3 = (v) => r2(v * 0.03);
let k = 0;

/** Supplier or customer, chosen from the masters / customer list */
function PartyField({ value, onChange, label = 'Select Supplier / Party' }) {
  const lookups = useLookups();
  const [picking, setPicking] = useState(false);
  return (
    <div>
      <span className={LABEL}>{label} *</span>
      <div className="flex gap-2">
        <select value={value.partyType} onChange={(e) => onChange({ partyType: e.target.value, partyId: '', partyName: '' })} className="h-10 rounded-xl border border-gray-200 bg-white px-2 text-xs font-semibold" aria-label="Party type">
          <option value="CUSTOMER">Customer</option><option value="SUPPLIER">Supplier</option>
        </select>
        {value.partyType === 'SUPPLIER' ? (
          <select value={value.partyId} onChange={(e) => onChange({ ...value, partyId: e.target.value, partyName: lookups.suppliers.find((s) => s.id === e.target.value)?.name || '' })} className={INPUT} aria-label="Party">
            <option value="">Search supplier / party…</option>{lookups.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        ) : (
          <button onClick={() => setPicking(true)} className={`${INPUT} text-left ${value.partyName ? 'text-gray-900' : 'text-gray-400'}`}>{value.partyName || 'Search customer…'}</button>
        )}
      </div>
      {picking && <Picker title="Choose customer" placeholder="Search name or phone…" onClose={() => setPicking(false)}
        fetch={(q) => api.get('/customers', { params: { search: q || undefined, limit: 30 } }).then((r) => r.data.data || [])}
        render={(c) => <span><span className="text-sm font-medium">{c.firstName} {c.lastName}</span><span className="block text-[11px] text-gray-400">{c.phone || ''}</span></span>}
        onPick={([c]) => { onChange({ ...value, partyId: c.id, partyName: `${c.firstName} ${c.lastName}`.trim() }); setPicking(false); }} />}
    </div>
  );
}
const useBranchDefault = (branches, value, set) => { useEffect(() => { if (!value && branches.length) set(branches[0].id); }, [branches]); }; // eslint-disable-line react-hooks/exhaustive-deps

// ── Approval issue ───────────────────────────────────────

export function ApprovalIssuePage() {
  const [tab, setTab] = useState('new');
  const [count, setCount] = useState(0);
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={FileOutput} title="Approval Issue" badge="Memo Outward" subtitle="Issue jewellery on an approval memo from the main inventory stock"
        newLabel="New Issue" onNew={() => setTab('new')} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', 'New Issue', Plus], ['history', `Issue History (${count})`, History]]} />
      {tab === 'new' ? <IssueForm onSaved={() => setReload((n) => n + 1)} /> : null}
      <MemoHistory hidden={tab !== 'history'} reload={reload} onCount={setCount} />
    </div>
  );
}

function IssueForm({ onSaved }) {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [p, setP] = useState({ partyType: 'CUSTOMER', partyId: '', partyName: '' });
  const [date, setDate] = useState(today());
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState([]);
  const [loose, setLoose] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useBranchDefault(meta.branches, branchId, setBranchId);
  useEffect(() => {
    setLines([]);
    if (branchId) api.get('/inventory/stock/loose', { params: { branchId } }).then((r) => setLoose(r.data.filter((b) => b.grossWt > 0))).catch(() => setLoose([]));
  }, [branchId]);
  const addPiece = (pc) => setLines((ls) => (ls.some((l) => l.pieceId === pc.id) ? ls : [...ls, { key: ++k, pieceId: pc.id, item: pc.barcode, sub: pc.model, category: pc.category, purity: pc.purity, qty: '1', grossWt: pc.grossWt, stoneWt: pc.stoneWt ?? 0, netWt: pc.netWt ?? pc.grossWt, rate: '', gstRate: 3 }]));
  const addLoose = (id) => {
    const b = loose.find((x) => x.productId === id);
    if (b) setLines((ls) => [...ls, { key: ++k, productId: b.productId, item: b.name, sub: b.code, category: b.category, purity: b.purity, avail: b, qty: '1', grossWt: '', stoneWt: '', netWt: '', rate: '', gstRate: 3 }]);
  };
  const onCode = async (code) => {
    setMsg(null);
    try {
      const { data } = await api.get('/inventory/stock/lookup', { params: { code } });
      if (data.kind !== 'PIECE') return setMsg({ tone: 'amber', text: data.kind === 'PRODUCT' && data.product.nonBarcode ? `${data.product.name} is loose stock. Pick it from the non-barcode list.` : 'Scan a piece barcode.' });
      if (data.piece.status !== 'IN_STOCK' || data.piece.branchId !== branchId) return setMsg({ tone: 'red', text: `${data.piece.barcode} is not in stock at this branch (${data.piece.status.replace('_', ' ').toLowerCase()}).` });
      addPiece(data.piece);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); }
  };
  const set = (key, f, v) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [f]: v } : l)));
  const val = (l) => { const taxable = r2(num(l.netWt) * num(l.rate)); const tax = r2(taxable * num(l.gstRate) / 100); return { taxable, tax, total: taxable + tax }; };
  const tot = lines.reduce((s, l) => { const v = val(l); return { gross: s.gross + num(l.grossWt), net: s.net + num(l.netWt), total: s.total + v.total }; }, { gross: 0, net: 0, total: 0 });
  const save = async () => {
    setMsg(null);
    if (!p.partyId) return setMsg({ tone: 'red', text: 'Choose the party' });
    if (!lines.length) return setMsg({ tone: 'red', text: 'Scan or add at least one item' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/approval-memos', { branchId, ...p, date, remarks, lines: lines.map(({ pieceId, productId, qty, grossWt, stoneWt, netWt, rate, gstRate }) => ({ pieceId, productId, qty: num(qty), grossWt, stoneWt, netWt, rate: rate || 0, gstRate })) });
      setMsg({ tone: 'green', text: `${data.memoNo} issued to ${data.partyName}: ${data.items} item${data.items === 1 ? '' : 's'}, ${money(data.total)}.` });
      setLines([]); setRemarks(''); onSaved();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the memo') }); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Voucher &amp; Branch Details <span className="ml-2 rounded-md bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] normal-case">Source: Main Inventory Stock</span></p>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label><span className={LABEL}>Branch Selection</span><select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={INPUT}>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <div className="md:col-span-2"><PartyField value={p} onChange={setP} /></div>
          <label><span className={LABEL}>Voucher Date</span><input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} className={INPUT} /></label>
        </div>
      </div>
      <div className="rounded-2xl bg-gray-900 text-white p-4 space-y-3">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider"><Zap className="w-4 h-4 text-amber-400" /> Stock Selection &amp; Barcode Scan</p>
        <div className="grid md:grid-cols-2 gap-3">
          <form onSubmit={(e) => { e.preventDefault(); const v = e.target.code.value.trim(); e.target.code.value = ''; if (v) onCode(v); }} className="flex gap-2">
            <input name="code" placeholder="Scan or enter barcode no…" className="flex-1 h-10 rounded-lg bg-white/10 border border-white/20 px-3 font-mono text-sm placeholder:text-white/40 focus:outline-none" aria-label="Barcode" />
            <button className="h-10 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-bold">Load Barcode</button>
          </form>
          <select value="" onChange={(e) => e.target.value && addLoose(e.target.value)} className="h-10 rounded-lg bg-white text-gray-900 px-3 text-sm" aria-label="Non-barcode stock">
            <option value="">{loose.length ? 'Select non-barcode stock item…' : 'No loose stock at this branch'}</option>
            {loose.map((b) => <option key={b.productId} value={b.productId}>{b.name} · {g3(b.grossWt)} g · {b.qty} pcs</option>)}
          </select>
        </div>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1100px]">
            <thead><tr><th className="text-left">#</th><th className="text-left">Category</th><th className="text-left">Purity</th><th className="text-left">Product / Barcode</th><th className="text-left">Avail Stock (G/N)</th><th className="text-right">Qty</th><th className="text-right">Gross (g)</th><th className="text-right">Stone (g)</th><th className="text-right">Net (g)</th><th className="text-right">Rate (₹)</th><th className="text-right">Taxable (₹)</th><th className="text-right">GST</th><th className="text-right">Total (₹)</th><th /></tr></thead>
            <tbody>
              {lines.length === 0 && <tr><td colSpan={14} className="!py-12 text-center text-xs text-gray-400">No memo items added yet. Use stock selection or barcode scan above to add items.</td></tr>}
              {lines.map((l, i) => {
                const v = val(l); const isPiece = !!l.pieceId;
                return (
                  <tr key={l.key}>
                    <td className="text-xs text-gray-400">{i + 1}</td><td className="text-xs">{l.category || '—'}</td><td className="text-xs">{l.purity || '—'}</td>
                    <td><p className="font-mono text-xs font-semibold">{l.item}</p><p className="text-[11px] text-gray-400">{l.sub}</p></td>
                    <td className="text-xs text-gray-500">{l.avail ? `${g3(l.avail.grossWt)} / ${g3(l.avail.netWt)} · ${l.avail.qty} pcs` : '-'}</td>
                    {['qty', 'grossWt', 'stoneWt', 'netWt'].map((f) => <td key={f} className="text-right">{isPiece ? <span className="font-mono text-xs">{f === 'qty' ? 1 : g3(l[f])}</span> : <input type="number" min="0" step={f === 'qty' ? 1 : 0.001} value={l[f]} onChange={(e) => set(l.key, f, e.target.value)} className={`${SMALL} w-20`} aria-label={f} />}</td>)}
                    <td className="text-right"><input type="number" min="0" step="0.01" value={l.rate} onChange={(e) => set(l.key, 'rate', e.target.value)} placeholder="0" className={`${SMALL} w-24`} aria-label="Rate" /></td>
                    <td className="text-right font-mono text-xs">{money(v.taxable)}</td><td className="text-right text-[11px] text-gray-500">({l.gstRate}%)<br />{money(v.tax)}</td><td className="text-right font-mono font-semibold">{money(v.total)}</td>
                    <td><button onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex items-center gap-4 flex-wrap px-4 py-3 border-t border-gray-100">
          <input value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} placeholder="Remarks…" className={`${INPUT} flex-1 min-w-[14rem]`} />
          <span className="text-xs text-gray-500">{lines.length} items · {g3(tot.gross)} g · <b className="text-gray-900 font-mono">{money(tot.total)}</b></span>
          <button onClick={save} disabled={busy} className="flex items-center gap-2 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save Issue'}</button>
        </div>
      </div>
    </>
  );
}

function MemoHistory({ hidden, reload, onCount }) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => { api.get('/inventory/approval-memos', { params: { status: status || undefined, search: q || undefined, page } }).then((r) => { setData(r.data); onCount(r.data.all); }).catch(() => {}); }, [status, q, page, reload, refresh, onCount]);
  if (hidden) return null;
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex gap-3 flex-wrap items-center">
        <div className="relative flex-1 max-w-md"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search memo no, party or barcode…" className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none" /></div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-10 rounded-xl border border-gray-200 px-3 text-xs"><option value="">All</option><option value="OPEN">Open</option><option value="PARTIAL">Partial</option><option value="CLOSED">Closed</option><option value="CANCELLED">Cancelled</option></select>
        <span className="text-xs text-gray-500">{data?.open ?? 0} memos still out</span>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr><th className="text-left">Memo</th><th className="text-left">Party</th><th className="text-right">Items (pending)</th><th className="text-right">Gross</th><th className="text-right">Value</th><th className="text-left">Status</th><th className="text-right">Action</th></tr></thead>
          <tbody>
            {data?.data.length === 0 && <tr><td colSpan={7} className="text-center !py-12 text-xs text-gray-400">No approval memos yet.</td></tr>}
            {data?.data.map((m) => (
              <Fragment key={m.id}>
                <tr>
                  <td><button onClick={() => setOpen(open === m.id ? null : m.id)} className="flex items-center gap-1 font-mono text-xs font-semibold">{open === m.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{m.memoNo}</button><p className="text-[11px] text-gray-400 pl-5">{fmtDate(m.date)} · {m.branch}</p></td>
                  <td>{m.partyName}<p className="text-[11px] text-gray-400">{m.partyType.toLowerCase()}</p></td>
                  <td className="text-right">{m.items} <span className="text-amber-700">({m.pendingItems})</span></td><td className="text-right font-mono">{g3(m.grossWt)}</td><td className="text-right font-mono">{money(m.total)}</td>
                  <td><StatusChip s={m.status} /></td>
                  <td className="text-right">{m.status === 'OPEN' && <button onClick={() => setCancelling(m)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}</td>
                </tr>
                {open === m.id && <tr><td colSpan={7} className="!p-0 bg-gray-50/60"><table className="w-full text-xs"><thead><tr className="text-gray-500"><th className="text-left !py-2">Item</th><th className="text-right">Qty</th><th className="text-right">Gross</th><th className="text-right">Net</th><th className="text-right">Returned</th><th className="text-right">Sold</th><th className="text-right">Pending</th><th className="text-right">Total</th></tr></thead>
                  <tbody>{m.lines.map((l) => <tr key={l.id}><td><span className="font-mono">{l.barcode || ''}</span> {l.item}</td><td className="text-right">{l.qty}</td><td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{g3(l.netWt)}</td><td className="text-right text-emerald-700">{l.returnedQty}</td><td className="text-right text-sky-700">{l.soldQty}</td><td className="text-right font-semibold text-amber-700">{l.pendingQty} · {g3(l.pendingGrossWt)} g</td><td className="text-right font-mono">{money(l.total)}</td></tr>)}</tbody></table></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
      {cancelling && <ReasonDialog title={`Cancel ${cancelling.memoNo}?`} label="Reason * (everything goes back into stock)" confirm="Cancel memo" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/approval-memos/${cancelling.id}/cancel`, { reason }); setCancelling(null); setRefresh((n) => n + 1); }} />}
    </>
  );
}

// ── Approval receipt ─────────────────────────────────────

export function ApprovalReceiptPage() {
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={FileInput} title="Approval Receipt" badge="Memo Inward" subtitle="Receive items back from approval memos into the main inventory stock, or mark them sold"
        newLabel="New Receipt" onNew={() => setTab('new')} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', 'New Receipt', Plus], ['history', 'Receipt History', History]]} />
      {tab === 'new' ? <ReceiptForm onSaved={() => setReload((n) => n + 1)} /> : <ReceiptHistory reload={reload} />}
    </div>
  );
}

function ReceiptForm({ onSaved }) {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [p, setP] = useState({ partyType: 'CUSTOMER', partyId: '', partyName: '' });
  const [date, setDate] = useState(today());
  const [memos, setMemos] = useState(null);
  const [sel, setSel] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useBranchDefault(meta.branches, branchId, setBranchId);
  useEffect(() => { setMemos(null); setSel({}); }, [branchId, p.partyId]);
  const load = async () => {
    setMsg(null);
    if (!p.partyId) return setMsg({ tone: 'red', text: 'Choose the party first' });
    try { const { data } = await api.get('/inventory/approval-memos', { params: { partyType: p.partyType, partyId: p.partyId, branchId, open: 'true', limit: 100 } }); setMemos(data.data); if (!data.data.length) setMsg({ tone: 'amber', text: `No open approval memos for ${p.partyName} at this branch.` }); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not load memos') }); }
  };
  const lines = useMemo(() => (memos || []).flatMap((m) => m.lines.filter((l) => l.pendingQty > 0 || l.pendingGrossWt > 0).map((l) => ({ ...l, memoNo: m.memoNo }))), [memos]);
  const toggle = (l) => setSel((s) => (s[l.id] ? Object.fromEntries(Object.entries(s).filter(([x]) => x !== l.id)) : { ...s, [l.id]: { action: 'RETURN', qty: String(l.pendingQty), grossWt: String(l.pendingGrossWt), netWt: String(l.pendingNetWt) } }));
  const setS = (id, f, v) => setSel((s) => ({ ...s, [id]: { ...s[id], [f]: v } }));
  const picked = Object.entries(sel);
  const save = async () => {
    setMsg(null);
    if (!picked.length) return setMsg({ tone: 'red', text: 'Tick at least one memo item' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/approval-receipts', { branchId, ...p, date, lines: picked.map(([memoLineId, x]) => ({ memoLineId, ...x, qty: num(x.qty) })) });
      setMsg({ tone: 'green', text: `${data.receiptNo} saved: ${data.returned} returned to stock, ${data.sold} marked sold.` });
      setSel({}); onSaved(); load();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the receipt') }); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Receipt &amp; Branch Details <span className="ml-2 rounded-md bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] normal-case">Stock Mode: Return to Main Inventory Stock</span></p>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label><span className={LABEL}>Branch Selection</span><select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={INPUT}>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <div className="md:col-span-2"><PartyField value={p} onChange={setP} /></div>
          <label><span className={LABEL}>Receipt Date</span><input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} className={INPUT} /></label>
        </div>
      </div>
      <div className="rounded-2xl bg-gray-900 text-white p-4 flex items-center justify-between gap-3 flex-wrap">
        <div><p className="text-xs font-bold uppercase tracking-wider">Select Issued Approval Memos for Return</p><p className="text-[11px] text-white/60">Fetch the items issued to this party on memo (full and part returns)</p></div>
        <button onClick={load} className="flex items-center gap-2 h-10 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-bold"><ListChecks className="w-4 h-4" /> Select Issued Memos</button>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[950px]">
            <thead><tr><th /><th className="text-left">Memo</th><th className="text-left">Product / Memo Line</th><th className="text-right">Pending</th><th className="text-left">Action</th><th className="text-right">Qty</th><th className="text-right">Gross (g)</th><th className="text-right">Net (g)</th><th className="text-right">Value</th></tr></thead>
            <tbody>
              {lines.length === 0 && <tr><td colSpan={9} className="!py-12 text-center text-xs text-gray-400">No memo return items added yet. Click “Select Issued Memos” above to pick items.</td></tr>}
              {lines.map((l) => {
                const s = sel[l.id];
                return (
                  <tr key={l.id} className={s ? 'bg-brand-50/30' : ''}>
                    <td><input type="checkbox" checked={!!s} onChange={() => toggle(l)} className="w-4 h-4 accent-brand-600" aria-label={`Select ${l.item}`} /></td>
                    <td className="font-mono text-xs">{l.memoNo}</td>
                    <td><p className="text-sm">{l.item}</p>{l.barcode && <p className="font-mono text-[11px] text-gray-400">{l.barcode}</p>}</td>
                    <td className="text-right text-xs">{l.pendingQty} pcs · {g3(l.pendingGrossWt)} g</td>
                    <td>{s ? <select value={s.action} onChange={(e) => setS(l.id, 'action', e.target.value)} className="h-8 rounded-md border border-gray-200 px-2 text-xs"><option value="RETURN">Return to stock</option><option value="SOLD">Sold to party</option></select> : '—'}</td>
                    {['qty', 'grossWt', 'netWt'].map((f) => <td key={f} className="text-right">{s && !l.pieceId ? <input type="number" min="0" step={f === 'qty' ? 1 : 0.001} value={s[f]} onChange={(e) => setS(l.id, f, e.target.value)} className={`${SMALL} w-20`} aria-label={f} /> : <span className="font-mono text-xs">{f === 'qty' ? l.pendingQty : g3(f === 'grossWt' ? l.pendingGrossWt : l.pendingNetWt)}</span>}</td>)}
                    <td className="text-right font-mono text-xs">{money(l.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
          <span className="text-xs text-gray-500">{picked.length} selected · {picked.filter(([, x]) => x.action === 'RETURN').length} return, {picked.filter(([, x]) => x.action === 'SOLD').length} sold</span>
          <button onClick={save} disabled={busy || !picked.length} className="flex items-center gap-2 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-40"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save Receipt'}</button>
        </div>
      </div>
    </>
  );
}

function ReceiptHistory({ reload }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  useEffect(() => { api.get('/inventory/approval-receipts', { params: { page } }).then((r) => setData(r.data)).catch(() => {}); }, [page, reload]);
  return (
    <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
      <table className="w-full text-sm">
        <thead><tr><th className="text-left">Receipt</th><th className="text-left">Party</th><th className="text-left">Items</th><th className="text-left">By</th></tr></thead>
        <tbody>
          {data?.data.length === 0 && <tr><td colSpan={4} className="text-center !py-12 text-xs text-gray-400">No approval receipts yet.</td></tr>}
          {data?.data.map((r) => (
            <tr key={r.id} className="align-top">
              <td><p className="font-mono text-xs font-semibold">{r.receiptNo}</p><p className="text-[11px] text-gray-400">{fmtDate(r.date)} · {r.branch}</p></td>
              <td>{r.partyName}</td>
              <td className="text-xs">{r.lines.map((l) => <p key={l.id}><span className={`font-bold ${l.action === 'RETURN' ? 'text-emerald-700' : 'text-sky-700'}`}>{l.action === 'RETURN' ? 'Returned' : 'Sold'}</span> {l.barcode || l.item} · {l.qty} pcs · {g3(l.grossWt)} g <span className="text-gray-400">({l.memoNo})</span></p>)}</td>
              <td className="text-xs">{r.createdBy || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
    </div>
  );
}

// ── Online sale & B2B transfer ───────────────────────────

export function OnlineSalePage() {
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={Send} title="Online Sale & B2B Transfer" badge="B2B Transfer" subtitle="Inter-branch B2B transfer, online order fulfilment and shipment dispatch"
        newLabel="New Sale" onNew={() => setTab('new')} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', 'New Sale', Plus], ['history', 'Sale History', History]]} />
      {tab === 'new' ? <OnlineForm onSent={() => setReload((n) => n + 1)} /> : <ShipmentList direction="outgoing" reload={reload} />}
    </div>
  );
}

function OnlineForm({ onSent }) {
  const meta = useFinanceMeta();
  const [f, setF] = useState({ fromBranchId: '', toBranchId: '', date: today(), type: 'NORMAL', remarks: '', metalRate: '' });
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const set = (key, v) => setF((s) => ({ ...s, [key]: v }));
  const setFrom = useCallback((v) => set('fromBranchId', v), []);
  useBranchDefault(meta.branches, f.fromBranchId, setFrom);
  useEffect(() => { setItems([]); }, [f.fromBranchId]);
  const add = (list) => setItems((s) => [...s, ...list.filter((p) => !s.some((x) => x.id === p.id)).map((p) => ({ ...p, hsn: '7113', making: '', stoneCost: '', margin: '' }))]);
  const onCode = async (code) => {
    setMsg(null);
    try {
      const { data } = await api.get('/inventory/stock/lookup', { params: { code } });
      if (data.kind !== 'PIECE') return setMsg({ tone: 'amber', text: 'Scan a piece barcode (SKU).' });
      if (data.piece.status !== 'IN_STOCK' || data.piece.branchId !== f.fromBranchId) return setMsg({ tone: 'red', text: `${data.piece.barcode} is not in stock at the sending branch.` });
      add([data.piece]);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); }
  };
  const setI = (id, key, v) => setItems((s) => s.map((p) => (p.id === id ? { ...p, [key]: v } : p)));
  const metal = (p) => r2(num(p.netWt ?? p.grossWt) * num(f.metalRate));
  const total = (p) => r2(metal(p) + num(p.making) + num(p.stoneCost) + num(p.margin));
  const sum = items.reduce((s, p) => s + total(p), 0);
  const submit = async () => {
    setMsg(null);
    if (!f.toBranchId) return setMsg({ tone: 'red', text: 'Choose the destination branch' });
    if (num(f.metalRate) <= 0) return setMsg({ tone: 'red', text: 'Enter the metal rate per gram' });
    if (!items.length) return setMsg({ tone: 'red', text: 'Scan or pick at least one piece' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/stock-transfers', { channel: 'ONLINE', ...f, pieceIds: items.map((p) => p.id), values: Object.fromEntries(items.map((p) => [p.id, { hsn: p.hsn, making: p.making || 0, stoneCost: p.stoneCost || 0, margin: p.margin || 0 }])) });
      setMsg({ tone: 'green', text: `${data.transferNo} dispatched to ${data.toBranch}: ${data.items} piece${data.items === 1 ? '' : 's'}, ${money(data.invoiceTotal)}. It waits in Online Sale Receive.` });
      setItems([]); onSent();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not dispatch') }); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Stock Transfer Details</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label><span className={LABEL}>From Branch *</span><select value={f.fromBranchId} onChange={(e) => set('fromBranchId', e.target.value)} className={INPUT}>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>Sale Date</span><input type="date" value={f.date} max={today()} onChange={(e) => e.target.value && set('date', e.target.value)} className={INPUT} /></label>
          <label><span className={LABEL}>To Branch *</span><select value={f.toBranchId} onChange={(e) => set('toBranchId', e.target.value)} className={INPUT}><option value="">Select destination…</option>{meta.branches.filter((b) => b.id !== f.fromBranchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>Sale Type</span><select value={f.type} onChange={(e) => set('type', e.target.value)} className={INPUT}><option value="NORMAL">NORMAL</option><option value="APPROVAL">APPROVAL</option><option value="EXHIBITION">EXHIBITION</option></select></label>
          <label><span className={LABEL}>Remarks</span><input value={f.remarks} onChange={(e) => set('remarks', e.target.value)} maxLength={300} placeholder="Internal notes…" className={INPUT} /></label>
        </div>
      </div>
      <Scanner onCode={onCode} placeholder="Type SKU and press Enter…">
        <button onClick={() => setPicking(true)} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-brand-200 bg-brand-50 text-xs font-bold text-brand-700"><Layers className="w-3.5 h-3.5" /> + FROM STOCK</button>
        <label className="flex items-center gap-2 text-[11px] font-bold uppercase text-gray-500">Metal Rate (per gram) *<input type="number" min="0" step="0.01" value={f.metalRate} onChange={(e) => set('metalRate', e.target.value)} placeholder="₹ Rate per gram…" className="h-9 w-36 rounded-lg border border-gray-200 px-2 text-sm font-mono" /></label>
      </Scanner>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <p className="px-4 py-3 border-b border-gray-100 text-xs font-bold uppercase tracking-wider text-gray-700">Sale Items</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1150px]">
            <thead><tr><th className="text-left">SKU / Product</th><th className="text-left">HSN</th><th className="text-left">Category</th><th className="text-left">Purity</th><th className="text-right">Gr.Wt</th><th className="text-right">Net.Wt</th><th className="text-right">St.Wt</th><th className="text-right">Stone Cost</th><th className="text-right">Metal Value</th><th className="text-right">Making Cost</th><th className="text-right">Margin</th><th className="text-right">Total Cost</th><th /></tr></thead>
            <tbody>
              {items.length === 0 && <tr><td colSpan={13} className="!py-12 text-center text-xs text-gray-400">Scan a SKU or click “+ From Stock”.</td></tr>}
              {items.map((p) => (
                <tr key={p.id}>
                  <td><span className="font-mono text-xs font-semibold">{p.barcode}</span><p className="text-[11px] text-gray-500">{p.model}</p></td>
                  <td><input value={p.hsn} onChange={(e) => setI(p.id, 'hsn', e.target.value.replace(/\D/g, '').slice(0, 8))} className={`${SMALL} w-16 !text-left`} aria-label="HSN" /></td>
                  <td className="text-xs">{p.category || '—'}</td><td className="text-xs">{p.purity || '—'}</td>
                  <td className="text-right font-mono text-xs">{g3(p.grossWt)}</td><td className="text-right font-mono text-xs">{g3(p.netWt)}</td><td className="text-right font-mono text-xs">{g3(p.stoneWt)}</td>
                  <td className="text-right"><input type="number" min="0" step="0.01" value={p.stoneCost} onChange={(e) => setI(p.id, 'stoneCost', e.target.value)} className={`${SMALL} w-24`} aria-label="Stone cost" /></td>
                  <td className="text-right font-mono text-xs">{money(metal(p))}</td>
                  {['making', 'margin'].map((key) => <td key={key} className="text-right"><input type="number" min="0" step="0.01" value={p[key]} onChange={(e) => setI(p.id, key, e.target.value)} className={`${SMALL} w-24`} aria-label={key} /></td>)}
                  <td className="text-right font-mono font-semibold">{money(total(p))}</td>
                  <td><button onClick={() => setItems((s) => s.filter((x) => x.id !== p.id))} className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
          <span className="text-xs text-gray-500">{items.length} pieces · {g3(items.reduce((s, p) => s + num(p.grossWt), 0))} g</span>
          <div className="flex items-center gap-3"><span className="text-sm">Total: <b className="font-mono text-brand-600">{money(sum)}</b></span>
            <button onClick={submit} disabled={busy} className="flex items-center gap-2 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Truck className="w-4 h-4" /> {busy ? 'Dispatching…' : 'Dispatch Shipment'}</button></div>
        </div>
      </div>
      {picking && <Picker multi title="Pick pieces at the sending branch" placeholder="Search barcode or model…" onClose={() => setPicking(false)}
        fetch={(q) => api.get('/inventory/stock/pieces', { params: { branchId: f.fromBranchId, search: q || undefined, limit: 100 } }).then((r) => r.data.filter((p) => !items.some((x) => x.id === p.id)))}
        render={(p) => <PieceRow p={p} />} onPick={(list) => { add(list); setPicking(false); }} />}
    </>
  );
}

/** Online shipments: outgoing history, or incoming list for the receive screen */
function ShipmentList({ direction, reload, status, branchId, onOpen }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  useEffect(() => {
    api.get('/inventory/stock-transfers', { params: { channel: 'ONLINE', direction, branchId: branchId || undefined, status: status || undefined, page } }).then((r) => setData(r.data)).catch(() => {});
  }, [direction, branchId, status, page, reload]);
  return (
    <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
      <table className="w-full text-sm">
        <thead><tr><th className="text-left">Shipment</th><th className="text-left">From → To</th><th className="text-right">Items</th><th className="text-right">Gross</th><th className="text-right">Metal Rate</th><th className="text-right">Value</th><th className="text-left">Status</th>{onOpen && <th />}</tr></thead>
        <tbody>
          {data?.data.length === 0 && <tr><td colSpan={8} className="text-center !py-12 text-xs text-gray-400">No shipments.</td></tr>}
          {data?.data.map((t) => (
            <tr key={t.id}>
              <td><p className="font-mono text-xs font-semibold">{t.transferNo}</p><p className="text-[11px] text-gray-400">{fmtDate(t.date)} · {t.type}</p></td>
              <td className="text-xs">{t.fromBranch} → {t.toBranch}</td><td className="text-right">{t.items}</td><td className="text-right font-mono">{g3(t.grossWt)}</td>
              <td className="text-right font-mono text-xs">{t.metalRate ? money(t.metalRate) : '—'}</td><td className="text-right font-mono">{money(t.invoiceTotal)}</td>
              <td><StatusChip s={t.status} />{t.receivedBy && <p className="text-[10px] text-gray-400">{t.receivedBy}</p>}</td>
              {onOpen && <td className="text-right">{t.status === 'IN_TRANSIT' && <button onClick={() => onOpen(t)} className="text-xs font-semibold text-emerald-700 hover:underline">Verify</button>}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
    </div>
  );
}

// ── Online sale receive ──────────────────────────────────

export function OnlineSaleReceivePage() {
  const meta = useFinanceMeta();
  const [tab, setTab] = useState('pending');
  const [branchId, setBranchId] = useState('');
  const [view, setView] = useState('grid');
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState(null);
  const [verifying, setVerifying] = useState(null);
  const [history, setHistory] = useState(0);
  useEffect(() => {
    api.get('/inventory/stock-transfers', { params: { channel: 'ONLINE', direction: 'incoming', branchId: branchId || undefined, status: 'IN_TRANSIT', limit: 100 } }).then((r) => setPending(r.data.data)).catch(() => setPending([]));
    api.get('/inventory/stock-transfers', { params: { channel: 'ONLINE', direction: 'incoming', branchId: branchId || undefined, status: 'RECEIVED', limit: 1 } }).then((r) => setHistory(r.data.total)).catch(() => {});
  }, [branchId, reload]);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-brand-600 flex items-center justify-center"><PackageCheck className="w-5 h-5 text-white" /></div>
          <div><div className="flex items-center gap-2"><h1>Online Sale Receive</h1><span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">Inward Acceptance</span></div>
            <p className="text-xs text-gray-500 mt-0.5">Stock verification and inward acceptance for inter-branch shipments</p></div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">
            {[['pending', 'Pending Shipments'], ['history', 'History Log']].map(([v, l]) => <button key={v} onClick={() => setTab(v)} className={`h-8 px-4 rounded-full text-xs font-bold ${tab === v ? 'bg-brand-600 text-white' : 'text-gray-600'}`}>{l}</button>)}
          </div>
          <select value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Branch" className="h-10 rounded-full border border-gray-200 bg-white px-3 text-xs"><option value="">Branch: All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <button onClick={() => setReload((n) => n + 1)} className="w-10 h-10 rounded-full border border-gray-200 bg-white flex items-center justify-center text-gray-500"><RefreshCw className="w-4 h-4" /></button>
        </div>
      </div>
      {tab === 'pending' ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Stat label="Pending Shipments" value={pending ? pending.length : '…'} icon={Boxes} tone="bg-gray-100 text-gray-600" />
            <Stat label="Total Incoming Items" value={pending ? pending.reduce((s, t) => s + t.items, 0) : '…'} icon={Zap} tone="bg-brand-50 text-brand-600" />
            <Stat label="Verified in History" value={history} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" />
          </div>
          <div className="flex items-center justify-between"><p className="text-sm font-semibold text-gray-700">Available Inward Transits</p>
            <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">{[['grid', LayoutGrid], ['list', List]].map(([v, I]) => <button key={v} onClick={() => setView(v)} className={`w-8 h-8 rounded-md flex items-center justify-center ${view === v ? 'bg-gray-900 text-white' : 'text-gray-500'}`}><I className="w-4 h-4" /></button>)}</div></div>
          {pending?.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-soft py-14 text-center"><Boxes className="w-6 h-6 text-gray-300 mx-auto mb-2" /><p className="font-semibold text-gray-800">No Pending Shipments</p><p className="text-xs text-gray-400">All inward dispatches have been verified and processed.</p></div>
          ) : view === 'grid' ? (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {pending?.map((t) => (
                <button key={t.id} onClick={() => setVerifying(t)} className="text-left bg-white rounded-2xl shadow-soft p-4 hover:ring-2 hover:ring-brand-100 space-y-2">
                  <div className="flex items-center justify-between"><span className="font-mono text-xs font-bold">{t.transferNo}</span><StatusChip s={t.status} /></div>
                  <p className="text-sm font-semibold">{t.fromBranch} → {t.toBranch}</p>
                  <p className="text-xs text-gray-500">{fmtDate(t.date)} · {t.items} items · {g3(t.grossWt)} g · {money(t.invoiceTotal)}</p>
                  <p className="text-xs font-semibold text-emerald-700">Verify &amp; accept ›</p>
                </button>
              ))}
            </div>
          ) : <ShipmentList direction="incoming" status="IN_TRANSIT" branchId={branchId} reload={reload} onOpen={setVerifying} />}
        </>
      ) : <ShipmentList direction="incoming" branchId={branchId} reload={reload} />}
      {verifying && <VerifyShipment t={verifying} onClose={() => setVerifying(null)} onDone={() => { setVerifying(null); setReload((n) => n + 1); }} />}
    </div>
  );
}

function VerifyShipment({ t, onClose, onDone }) {
  const [seen, setSeen] = useState(new Set());
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const all = seen.size === t.lines.length;
  const scan = (code) => {
    const c = code.trim().toUpperCase();
    const l = t.lines.find((x) => x.barcode === c);
    if (!l) return setMsg({ tone: 'red', text: `${c} is not on this shipment.` });
    setSeen((s) => new Set(s).add(l.id)); setMsg({ tone: 'green', text: `${c} verified.` });
  };
  const accept = async () => {
    if (!all && !window.confirm(`${t.lines.length - seen.size} piece(s) not scanned. Accept the whole shipment anyway?`)) return;
    setBusy(true);
    try { await api.post(`/inventory/stock-transfers/${t.id}/receive`); onDone(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not accept') }); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <div><p className="font-semibold">Verify {t.transferNo}</p><p className="text-xs text-gray-500">{t.fromBranch} → {t.toBranch} · {t.items} items · {money(t.invoiceTotal)}</p></div>
          <button onClick={onClose} className="p-1 rounded-full text-gray-400 hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-3 overflow-y-auto">
          <form onSubmit={(e) => { e.preventDefault(); const v = e.target.code.value; e.target.code.value = ''; if (v.trim()) scan(v); }} className="flex items-center gap-2 rounded-xl border-2 border-gray-900 px-3 h-11">
            <ScanBarcode className="w-5 h-5 text-gray-400" /><input name="code" autoFocus placeholder="Scan each piece to verify…" className="flex-1 font-mono text-sm focus:outline-none" />
          </form>
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <table className="w-full text-xs">
            <thead><tr><th className="text-left">Barcode</th><th className="text-left">Product</th><th className="text-right">Gross</th><th className="text-right">Net</th><th className="text-right">Value</th><th className="text-center">Verified</th></tr></thead>
            <tbody>{t.lines.map((l) => <tr key={l.id} className={seen.has(l.id) ? 'bg-emerald-50/60' : ''}><td className="font-mono font-semibold">{l.barcode}</td><td>{l.model}</td><td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{g3(l.netWt)}</td><td className="text-right font-mono">{money(l.total)}</td><td className="text-center">{seen.has(l.id) ? <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto" /> : '—'}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100">
          <span className="text-xs text-gray-500">{seen.size} of {t.lines.length} verified</span>
          <div className="flex gap-2">
            <button onClick={() => setRejecting(true)} className="h-10 px-4 rounded-xl border border-red-200 text-red-600 text-sm font-semibold">Reject</button>
            <button onClick={accept} disabled={busy} className="flex items-center gap-2 h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"><CheckCircle2 className="w-4 h-4" /> {busy ? 'Accepting…' : 'Accept Shipment'}</button>
          </div>
        </div>
      </div>
      {rejecting && <ReasonDialog title={`Reject ${t.transferNo}?`} label="Reason * (pieces go back to the sending branch)" confirm="Reject shipment" onClose={() => setRejecting(false)}
        onSubmit={async (reason) => { await api.post(`/inventory/stock-transfers/${t.id}/cancel`, { reason }); onDone(); }} />}
    </div>
  );
}

// ── Inter-company transactions ───────────────────────────

export function InterCompanyPage() {
  const [mode, setMode] = useState('list');
  const [reload, setReload] = useState(0);
  return mode === 'list'
    ? <InterCompanyList reload={reload} onNew={() => setMode('new')} onChanged={() => setReload((n) => n + 1)} />
    : <InterCompanyForm onBack={() => setMode('list')} onSaved={() => { setReload((n) => n + 1); setMode('list'); }} />;
}

function InterCompanyList({ reload, onNew, onChanged }) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [closing, setClosing] = useState(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => { api.get('/inventory/inter-company', { params: { status: status || undefined, search: q || undefined, page } }).then((r) => setData(r.data)).catch((e) => setError(errText(e, 'Could not load'))); }, [status, q, page, reload, refresh]);
  const act = async (t, action) => {
    if (!window.confirm(`${action === 'dispatch' ? 'Dispatch' : 'Receive'} ${t.txnNo}?`)) return;
    try { await api.post(`/inventory/inter-company/${t.id}/${action}`); setRefresh((n) => n + 1); onChanged(); } catch (e) { setError(errText(e, 'Could not update')); }
  };
  const s = data?.summary;
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div className="bg-white rounded-2xl shadow-soft p-5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3"><span className="w-11 h-11 rounded-xl bg-brand-50 flex items-center justify-center"><Building2 className="w-5 h-5 text-brand-600" /></span>
          <div><h1>Legal Inter-Company Transactions</h1><p className="text-xs text-gray-500">Cross-company sale → purchase with statutory tax invoices</p></div></div>
        <div className="flex gap-2"><button onClick={() => setRefresh((n) => n + 1)} className="w-10 h-10 rounded-xl border border-gray-200 flex items-center justify-center text-gray-500"><RefreshCw className="w-4 h-4" /></button>
          <button onClick={onNew} className="flex items-center gap-2 h-10 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold"><Plus className="w-4 h-4" /> New Inter-Company Transfer</button></div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Total Records', s?.all, 'text-gray-900'], ['In Transit / Dispatched', s?.transit, 'text-amber-600'], ['Completed / Received', s?.received, 'text-emerald-600'], ['Drafts Pending', s?.drafts, 'text-gray-900']].map(([l, v, c]) => (
          <div key={l} className="bg-white rounded-xl border border-gray-100 p-4"><p className={`text-[10px] font-bold uppercase ${c}`}>{l}</p><p className="text-2xl font-bold mt-1">{v ?? '…'}</p></div>
        ))}
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-xl border border-gray-100 p-3 flex items-center gap-3">
        <div className="relative w-72"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by txn #, invoice or barcode…" className="w-full h-9 pl-9 pr-3 rounded-lg border border-gray-200 text-sm focus:outline-none" /></div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="ml-auto h-9 rounded-lg border border-gray-200 px-2 text-xs"><option value="">All Statuses</option><option value="DRAFT">Draft</option><option value="DISPATCHED">Dispatched</option><option value="RECEIVED">Received</option><option value="CANCELLED">Cancelled</option></select>
      </div>
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr><th className="text-left">Txn Number</th><th className="text-left">Source (Seller)</th><th className="text-left">Destination (Buyer)</th><th className="text-right">Items / Wt</th><th className="text-left">Statutory Invoice</th><th className="text-right">Grand Total</th><th className="text-left">Status</th><th className="text-right">Actions</th></tr></thead>
          <tbody>
            {data?.data.length === 0 && <tr><td colSpan={8} className="text-center !py-10 text-xs text-gray-400">No inter-company transactions found.</td></tr>}
            {data?.data.map((t) => (
              <tr key={t.id}>
                <td><p className="font-mono text-xs font-semibold">{t.txnNo}</p><p className="text-[11px] text-gray-400">{fmtDate(t.date)}</p></td>
                <td className="text-xs"><b>{t.sourceCompany}</b><p className="text-gray-400">{t.sourceBranch}</p></td>
                <td className="text-xs"><b>{t.destCompany}</b><p className="text-gray-400">{t.destBranch}</p></td>
                <td className="text-right text-xs">{t.items} · {g3(t.grossWt)} g</td>
                <td className="font-mono text-xs">{t.invoiceNo || '—'}{t.ewayBillNo && <p className="text-[10px] text-gray-400">EWB {t.ewayBillNo}</p>}</td>
                <td className="text-right font-mono font-semibold">{money(t.total)}</td>
                <td><StatusChip s={t.status} />{t.closeReason && <p className="text-[10px] text-gray-400">{t.closeReason}</p>}</td>
                <td className="text-right whitespace-nowrap">
                  {t.status === 'DRAFT' && <button onClick={() => act(t, 'dispatch')} className="text-xs font-semibold text-brand-600 hover:underline">Dispatch</button>}
                  {t.status === 'DISPATCHED' && <button onClick={() => act(t, 'receive')} className="text-xs font-semibold text-emerald-700 hover:underline">Receive</button>}
                  {['DRAFT', 'DISPATCHED'].includes(t.status) && <button onClick={() => setClosing(t)} className="text-xs font-semibold text-red-600 hover:underline ml-3">Cancel</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
      <p className="text-[11px] text-gray-400">The CRM keeps one set of books, so no ledger voucher is posted here. Each company records the sale and purchase in its own accounts using the tax invoice number.</p>
      {closing && <ReasonDialog title={`Cancel ${closing.txnNo}?`} label="Reason *" confirm="Cancel transaction" onClose={() => setClosing(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/inter-company/${closing.id}/cancel`, { reason }); setClosing(null); setRefresh((n) => n + 1); }} />}
    </div>
  );
}

function InterCompanyForm({ onBack, onSaved }) {
  const meta = useFinanceMeta();
  const [companies, setCompanies] = useState([]);
  const [f, setF] = useState({ sourceCompanyId: '', sourceBranchId: '', destCompanyId: '', destBranchId: '', transportMode: 'ROAD', vehicleNo: '', ewayBillNo: '', ewayBillDate: '' });
  const [items, setItems] = useState([]);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/masters/companies', { params: { limit: 100 } }).then((r) => setCompanies(r.data.data || [])).catch(() => {}); }, []);
  const set = (key, v) => setF((s) => ({ ...s, [key]: v }));
  const branchesOf = (cid) => meta.branches.filter((b) => b.companyId === cid);
  const add = async () => {
    setMsg(null);
    const c = code.trim(); setCode('');
    if (!c) return;
    if (!f.sourceBranchId) return setMsg({ tone: 'red', text: 'Choose the dispatch branch first' });
    try {
      const { data } = await api.get('/inventory/stock/lookup', { params: { code: c } });
      if (data.kind !== 'PIECE') return setMsg({ tone: 'amber', text: 'Scan a piece barcode.' });
      const p = data.piece;
      if (p.status !== 'IN_STOCK' || p.branchId !== f.sourceBranchId) return setMsg({ tone: 'red', text: `${p.barcode} is not in stock at the dispatch branch.` });
      if (items.some((x) => x.id === p.id)) return setMsg({ tone: 'amber', text: `${p.barcode} is already added.` });
      setItems((s) => [...s, { ...p, ratePerG: '', making: '' }]);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); }
  };
  const setI = (id, key, v) => setItems((s) => s.map((p) => (p.id === id ? { ...p, [key]: v } : p)));
  const lineTotal = (p) => { const t = r2(num(p.netWt ?? p.grossWt) * num(p.ratePerG) + num(p.making)); return { taxable: t, gst: gst3(t), total: r2(t + gst3(t)) }; };
  const grand = items.reduce((s, p) => s + lineTotal(p).total, 0);
  const save = async (dispatch) => {
    setMsg(null);
    if (!f.sourceBranchId || !f.destBranchId) return setMsg({ tone: 'red', text: 'Choose the dispatch and receiving branches' });
    if (!items.length) return setMsg({ tone: 'red', text: 'Scan at least one barcode' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/inter-company', { ...f, ewayBillDate: f.ewayBillDate || null, dispatch, lines: items.map((p) => ({ pieceId: p.id, ratePerG: p.ratePerG || 0, making: p.making || 0 })) });
      setMsg({ tone: 'green', text: dispatch ? `${data.txnNo} dispatched with tax invoice ${data.invoiceNo}.` : `${data.txnNo} saved as a draft.` });
      setTimeout(onSaved, 1200);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save') }); setBusy(false); }
  };
  const SEL = 'h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm focus:outline-none disabled:bg-gray-50';
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="w-10 h-10 rounded-xl border border-gray-200 bg-white flex items-center justify-center"><ArrowLeft className="w-4 h-4" /></button>
        <div><h1>Initiate Inter-Company Transaction</h1><p className="text-xs text-gray-500">Statutory sale → purchase workflow across distinct legal entities</p></div>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {[['SOURCE ENTITY (SELLER / CONSIGNOR)', 'text-brand-600', 'Tax Invoice Source', 'source', 'Dispatch Branch'], ['DESTINATION ENTITY (BUYER / CONSIGNEE)', 'text-emerald-600', 'Purchase / GRN Destination', 'dest', 'Receiving Branch']].map(([title, tone, tag, side, blabel]) => (
          <div key={side} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
            <div className="flex items-center justify-between"><p className={`text-xs font-bold ${tone}`}>{title}</p><span className="rounded-md bg-gray-50 px-2 py-0.5 text-[10px] font-semibold text-gray-500">{tag}</span></div>
            <label className="block"><span className={LABEL}>Company</span><select value={f[`${side}CompanyId`]} onChange={(e) => { set(`${side}CompanyId`, e.target.value); set(`${side}BranchId`, ''); if (side === 'source') setItems([]); }} className={SEL}>
              <option value="">Select {side === 'source' ? 'Source' : 'Destination'} Company</option>{companies.filter((c) => side === 'source' || c.id !== f.sourceCompanyId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="block"><span className={LABEL}>{blabel}</span><select value={f[`${side}BranchId`]} disabled={!f[`${side}CompanyId`]} onChange={(e) => { set(`${side}BranchId`, e.target.value); if (side === 'source') setItems([]); }} className={SEL}>
              <option value="">Select {blabel}</option>{branchesOf(f[`${side}CompanyId`]).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
        <p className="flex items-center gap-2 text-sm font-semibold"><Truck className="w-4 h-4" /> Logistics &amp; E-Way Bill Details</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <label><span className={LABEL}>Transport Mode</span><select value={f.transportMode} onChange={(e) => set('transportMode', e.target.value)} className={SEL}><option value="ROAD">Road</option><option value="AIR">Air</option><option value="COURIER">Courier</option><option value="HAND">Hand delivery</option></select></label>
          <label><span className={LABEL}>Vehicle Number</span><input value={f.vehicleNo} onChange={(e) => set('vehicleNo', e.target.value.toUpperCase())} maxLength={20} placeholder="E.G. KL-11-AZ-1234" className={SEL} /></label>
          <label><span className={LABEL}>E-Way Bill Number</span><input value={f.ewayBillNo} onChange={(e) => set('ewayBillNo', e.target.value.replace(/\D/g, '').slice(0, 12))} inputMode="numeric" placeholder="12-digit EWB" className={SEL} /></label>
          <label><span className={LABEL}>E-Way Bill Date</span><input type="date" value={f.ewayBillDate} onChange={(e) => set('ewayBillDate', e.target.value)} className={SEL} /></label>
        </div>
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3">
          <div><p className="text-sm font-semibold">Inventory Barcodes</p><p className="text-xs text-gray-500">Scan or enter source barcodes to transfer</p></div>
          <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex gap-2"><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan / Enter Barcode No…" className="h-9 w-56 rounded-lg border border-gray-200 px-3 text-sm font-mono" aria-label="Barcode" />
            <button className="flex items-center gap-1 h-9 px-4 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold"><Plus className="w-3.5 h-3.5" /> Add</button></form>
        </div>
        {msg && <div className="px-4 pb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
        <table className="w-full text-sm">
          <thead><tr><th className="text-left">#</th><th className="text-left">Barcode No</th><th className="text-left">Product</th><th className="text-right">Gross Wt (g)</th><th className="text-right">Net Wt (g)</th><th className="text-right">Rate / g</th><th className="text-right">Making</th><th className="text-right">GST (3%)</th><th className="text-right">Line Total</th><th /></tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={10} className="text-center !py-10 text-xs text-gray-400">No barcodes added yet. Scan or enter barcodes from the source branch above.</td></tr>}
            {items.map((p, i) => { const v = lineTotal(p); return (
              <tr key={p.id}><td className="text-xs text-gray-400">{i + 1}</td><td className="font-mono text-xs font-semibold">{p.barcode}</td><td className="text-xs">{p.model}</td><td className="text-right font-mono text-xs">{g3(p.grossWt)}</td><td className="text-right font-mono text-xs">{g3(p.netWt)}</td>
                {['ratePerG', 'making'].map((key) => <td key={key} className="text-right"><input type="number" min="0" step="0.01" value={p[key]} onChange={(e) => setI(p.id, key, e.target.value)} className={`${SMALL} w-24`} aria-label={key} /></td>)}
                <td className="text-right font-mono text-xs">{money(v.gst)}</td><td className="text-right font-mono font-semibold">{money(v.total)}</td>
                <td><button onClick={() => setItems((s) => s.filter((x) => x.id !== p.id))} className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td></tr>
            ); })}
          </tbody>
        </table>
        <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3 border-t border-gray-100">
          <span className="text-sm">Grand total: <b className="font-mono text-brand-700">{money(grand)}</b></span>
          <div className="flex gap-2">
            <button onClick={() => save(false)} disabled={busy} className="flex items-center gap-2 h-10 px-4 rounded-xl border border-gray-200 text-sm font-semibold disabled:opacity-50"><Save className="w-4 h-4" /> Save Draft</button>
            <button onClick={() => save(true)} disabled={busy} className="flex items-center gap-2 h-10 px-5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Truck className="w-4 h-4" /> Dispatch with Tax Invoice</button>
          </div>
        </div>
      </div>
    </div>
  );
}
