import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wrench, Activity, Truck, ClipboardList, Plus, History, Trash2, User, Clock, CheckCircle2, AlertCircle, Eye, Printer, Search, LayoutGrid, List, X, Play, PackageCheck, Layers,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import { Alert, useFinanceMeta, useAccounts, today, fmtDate } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { useLookups } from './ProcurementPages.jsx';
import { Picker } from './StockPages.jsx';
import { errText, IN, LB, g3, inr, num, dt, Chip, PageHead } from './skuKit.jsx';

const TYPES = [['POLISH', 'Polish'], ['REPAIR', 'Repair'], ['RESIZE', 'Resize'], ['STONE_SETTING', 'Stone Setting'], ['RHODIUM', 'Rhodium'], ['SOLDERING', 'Soldering'], ['CLEANING', 'Cleaning'], ['OTHER', 'Other']];
const typeLabel = (t) => TYPES.find(([v]) => v === t)?.[1] || t;
const STAGES = ['RECEIVED', 'IN_PROGRESS', 'READY', 'DELIVERED'];
const TONE = { RECEIVED: 'bg-sky-50 text-sky-700 border-sky-200', IN_PROGRESS: 'bg-amber-50 text-amber-700 border-amber-200', READY: 'bg-emerald-50 text-emerald-700 border-emerald-200', DELIVERED: 'bg-gray-100 text-gray-600 border-gray-200', CANCELLED: 'bg-red-50 text-red-600 border-red-200' };
const SChip = ({ s }) => <Chip s={s} tone={TONE[s]} />;
const CELL = 'h-8 w-full rounded-md border border-gray-200 px-2 text-xs focus:outline-none focus:border-brand-300';
const Th = ({ children, right }) => <th className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const Btn = ({ icon: Icon, children, dark, ...p }) => (
  <button {...p} className={`flex items-center gap-1.5 h-10 px-4 rounded-full text-xs font-bold ${dark ? 'bg-gray-900 hover:bg-brand-600 text-white uppercase tracking-wide' : 'bg-white border border-gray-200 text-gray-700 hover:text-gray-900'} disabled:opacity-50`}><Icon className="w-4 h-4" /> {children}</button>
);
function useGo() {
  const navigate = useNavigate();
  const { openTab } = useTabs();
  return (id, label, path) => { openTab({ id: `inv-customer-repairs-${id}`, label, path }); navigate(path); };
}
const NAV = { inward: ['repair-inward', 'Customer Repair Inward', '/inventory/repair-inward'], tracking: ['repair-tracking', 'Customer Repair Tracking', '/inventory/repair-tracking'],
  outward: ['repair-outward', 'Customer Repair Outward', '/inventory/repair-outward'], register: ['repair-register', 'Customer Repair Register', '/inventory/repair-register'] };
const useMasters = () => {
  const [m, setM] = useState({ categories: [], products: [] });
  useEffect(() => {
    Promise.all([api.get('/masters/categories', { params: { limit: 200 } }).then((r) => r.data.data || []).catch(() => []), api.get('/products', { params: { limit: 100 } }).then((r) => r.data.data || []).catch(() => [])])
      .then(([categories, products]) => setM({ categories, products }));
  }, []);
  return m;
};

/** Printable job card / delivery slip */
function printJob(j) {
  const w = window.open('', '_blank', 'width=800,height=900');
  if (!w) { alert('Allow pop-ups to print'); return; }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const rows = j.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(typeLabel(l.type))}</td><td>${esc([l.category, l.product].filter(Boolean).join(' · '))}</td><td>${esc(l.purity || '')}</td><td>${l.qty}</td><td>${g3(l.grossWt)}</td><td>${esc(l.condition || '')}</td><td>${esc(l.issue || '')}</td><td style="text-align:right">${inr(l.total)}</td></tr>`).join('');
  w.document.write(`<!doctype html><html><head><title>${esc(j.jobNo)}</title><style>body{font-family:Arial,sans-serif;font-size:10pt;margin:14mm}h1{font-size:15pt;margin:0}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#f3f4f6;font-size:8pt}.r{text-align:right}.box{display:flex;justify-content:space-between;margin-top:8px}.sig{margin-top:40px;display:flex;justify-content:space-between}</style></head><body>
    <h1>Customer Repair ${j.status === 'DELIVERED' ? 'Delivery Slip' : 'Job Card'}</h1><div class="box"><div><b>${esc(j.jobNo)}</b><br>${esc(j.branch)}</div><div class="r">Inward: ${fmtDate(j.date)}<br>Expected: ${fmtDate(j.expectedDate)}</div></div>
    <p><b>Customer:</b> ${esc(j.customerName)} ${j.customerPhone ? `· ${esc(j.customerPhone)}` : ''}${j.workerName ? `<br><b>Worker:</b> ${esc(j.workerName)}` : ''}${j.remarks ? `<br><b>Remarks:</b> ${esc(j.remarks)}` : ''}</p>
    <table><thead><tr><th>#</th><th>Type</th><th>Item</th><th>Purity</th><th>Qty</th><th>Gross (g)</th><th>Condition</th><th>Issue / repair</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="r">Estimate ${inr(j.total)} (GST ${inr(j.gst)}) · Advance ${inr(j.advance)}${j.finalTotal !== null ? `<br><b>Bill ${inr(j.finalTotal)} · Paid now ${inr(j.collected)}</b>` : `<br><b>Balance ${inr(j.total - j.advance)}</b>`}</p>
    <div class="sig"><span>Customer signature</span><span>For ${esc(j.branch)}</span></div><script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

// ── Inward ───────────────────────────────────────────────

let k = 0;
const NEW_ROW = () => ({ key: ++k, categoryId: '', productId: '', type: 'POLISH', purityId: '', qty: '1', grossWt: '', netWt: '', condition: '', issue: '', baseCost: '', gstRate: '18' });

export function RepairInwardPage() {
  const go = useGo();
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  const [count, setCount] = useState(null);
  useEffect(() => { api.get('/inventory/repairs', { params: { limit: 1 } }).then((r) => setCount(r.data.total)).catch(() => {}); }, [reload]);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Wrench} title="Customer Repair Inward" badge="Repairs" subtitle="Log customer repair jobs, item specifications, condition inspection and valuation" onRefresh={() => setReload((n) => n + 1)}>
        <Btn icon={Activity} onClick={() => go(...NAV.tracking)}>Tracking</Btn>
        <Btn icon={Truck} onClick={() => go(...NAV.outward)}>Outward</Btn>
        <Btn icon={Plus} dark onClick={() => { setTab('new'); setReload((n) => n + 1); }}>New Inward</Btn>
      </PageHead>
      <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">
        {[['new', 'Voucher Entry', Plus], ['history', 'Repair History', History]].map(([v, l, I]) => (
          <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} className={`flex items-center gap-1.5 h-8 px-4 rounded-full text-xs font-semibold ${tab === v ? 'bg-gray-900 text-white' : 'text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l}{v === 'history' && count !== null && <span className="rounded-full bg-gray-100 px-1.5 text-[10px] text-gray-600">{count}</span>}</button>
        ))}
      </div>
      {tab === 'new' ? <InwardForm key={reload} onSaved={() => setReload((n) => n + 1)} /> : <JobList reload={reload} view="list" />}
    </div>
  );
}

function InwardForm({ onSaved }) {
  const meta = useFinanceMeta();
  const { purities } = useLookups();
  const { categories, products } = useMasters();
  const [cust, setCust] = useState({ customerId: '', customerName: '', customerPhone: '' });
  const [picking, setPicking] = useState(false);
  const [branchId, setBranchId] = useState('');
  const [expected, setExpected] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toLocaleDateString('en-CA'); });
  const [remarks, setRemarks] = useState('');
  const [advance, setAdvance] = useState('');
  const [entry, setEntry] = useState(NEW_ROW);
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const calc = (r) => { const base = num(r.baseCost); const gst = Math.round(base * num(r.gstRate)) / 100; return { base, gst, total: base + gst }; };
  const tot = items.reduce((s, r) => { const c = calc(r); return { base: s.base + c.base, gst: s.gst + c.gst, total: s.total + c.total }; }, { base: 0, gst: 0, total: 0 });
  const setE = (f, v) => setEntry((e) => ({ ...e, [f]: v, ...(f === 'categoryId' && { productId: '' }) }));
  const add = () => {
    setMsg(null);
    if (!(num(entry.grossWt) > 0)) return setMsg({ tone: 'red', text: 'Enter the gross weight of the item' });
    if (entry.netWt !== '' && num(entry.netWt) > num(entry.grossWt)) return setMsg({ tone: 'red', text: 'Net weight cannot be more than gross' });
    setItems((l) => [...l, entry]); setEntry({ ...NEW_ROW(), type: entry.type, purityId: entry.purityId, gstRate: entry.gstRate });
  };
  const save = async () => {
    setMsg(null);
    if (!cust.customerName.trim()) return setMsg({ tone: 'red', text: 'Choose or enter the customer' });
    if (!branchId) return setMsg({ tone: 'red', text: 'Choose the service branch' });
    if (!items.length) return setMsg({ tone: 'red', text: 'Add at least one repair item (use the entry row and press +)' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/repairs', { branchId, ...cust, customerId: cust.customerId || null, expectedDate: expected || null, remarks, advance: advance || 0,
        lines: items.map(({ categoryId, productId, type, purityId, qty, grossWt, netWt, condition, issue, baseCost, gstRate }) => ({ categoryId: categoryId || null, productId: productId || null, type, purityId: purityId || null, qty, grossWt, netWt: netWt || undefined, condition, issue, baseCost: baseCost || 0, gstRate })) });
      setMsg({ tone: 'green', text: `${data.jobNo} logged for ${data.customerName}: ${data.qty} item(s), estimate ${inr(data.total)}.` });
      printJob(data);
      setTimeout(onSaved, 1500);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the repair job') }); setBusy(false); }
  };
  const prodOpts = products.filter((p) => !entry.categoryId || p.categoryId === entry.categoryId);
  const name = (list, id) => list.find((x) => x.id === id)?.name || '—';
  return (
    <>
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_20rem] gap-4">
        <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><User className="w-4 h-4" /> Customer & Logistics Information</p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2"><span className={LB}>Party / Customer *</span>
              <div className="flex gap-2"><input value={cust.customerName} onChange={(e) => setCust({ ...cust, customerName: e.target.value, customerId: '' })} placeholder="Customer name" className={IN} aria-label="Customer name" />
                <button onClick={() => setPicking(true)} className="flex items-center gap-1 h-10 px-3 rounded-lg border border-gray-200 text-xs font-semibold whitespace-nowrap"><Search className="w-3.5 h-3.5" /> Find</button></div></div>
            <label><span className={LB}>Phone</span><input value={cust.customerPhone} onChange={(e) => setCust({ ...cust, customerPhone: e.target.value })} className={IN} /></label>
            <label><span className={LB}>Service Branch *</span><select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={IN}><option value="">Select branch</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label className="md:col-span-2"><span className={LB}>Project Remarks</span><input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Special instructions or notes…" className={IN} /></label>
            <label><span className={LB}>Expected Delivery</span><input type="date" value={expected} min={today()} onChange={(e) => setExpected(e.target.value)} className={IN} /></label>
            <label><span className={LB}>Advance Deposit ₹</span><input value={advance} onChange={(e) => setAdvance(e.target.value)} inputMode="decimal" placeholder="0" className={IN} /></label>
          </div>
        </div>
        <div className="rounded-2xl bg-gray-900 text-white p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-white/60">Est. Job Valuation</span><span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">{items.length} items</span></div>
          <p className="text-3xl font-bold font-mono my-4">{inr(tot.total)}</p>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-white/70"><span>BASE COST<b className="block text-white font-mono">{inr(tot.base)}</b></span><span>TAX (GST)<b className="block text-white font-mono">{inr(tot.gst)}</b></span>
            {num(advance) > 0 && <span className="col-span-2">BALANCE AFTER ADVANCE<b className="block text-white font-mono">{inr(tot.total - num(advance))}</b></span>}</div>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50"><tr>{['#', 'Category', 'Product', 'Type', 'Purity', 'Qty', 'Gross (g)', 'Net (g)', 'Condition', 'Issue / Repair', 'Base Cost', 'GST %', 'Total', ''].map((h, i) => <Th key={i} right={['Base Cost', 'Total'].includes(h)}>{h}</Th>)}</tr></thead>
            <tbody>
              <tr className="bg-brand-50/30 border-b border-gray-100">
                <td className="px-3 py-2 text-gray-400">…</td>
                <td className="px-2 py-2"><select value={entry.categoryId} onChange={(e) => setE('categoryId', e.target.value)} className={`${CELL} min-w-[8rem]`} aria-label="Category"><option value="">Select…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></td>
                <td className="px-2 py-2"><select value={entry.productId} onChange={(e) => setE('productId', e.target.value)} className={`${CELL} min-w-[8rem]`} aria-label="Product"><option value="">Select…</option>{prodOpts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
                <td className="px-2 py-2"><select value={entry.type} onChange={(e) => setE('type', e.target.value)} className={`${CELL} min-w-[7rem]`} aria-label="Type">{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
                <td className="px-2 py-2"><select value={entry.purityId} onChange={(e) => setE('purityId', e.target.value)} className={`${CELL} min-w-[5rem]`} aria-label="Purity"><option value="">—</option>{purities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
                {[['qty', 'w-14'], ['grossWt', 'w-20'], ['netWt', 'w-20']].map(([f, w]) => <td key={f} className="px-2 py-2"><input value={entry[f]} onChange={(e) => setE(f, e.target.value)} inputMode="decimal" placeholder={f === 'netWt' ? 'same' : '0'} className={`${CELL} ${w} text-right font-mono`} aria-label={f} /></td>)}
                <td className="px-2 py-2"><input value={entry.condition} onChange={(e) => setE('condition', e.target.value)} placeholder="Condition" className={`${CELL} min-w-[8rem]`} aria-label="Condition" /></td>
                <td className="px-2 py-2"><input value={entry.issue} onChange={(e) => setE('issue', e.target.value)} placeholder="Requirement" className={`${CELL} min-w-[9rem]`} aria-label="Issue" /></td>
                <td className="px-2 py-2"><input value={entry.baseCost} onChange={(e) => setE('baseCost', e.target.value)} inputMode="decimal" placeholder="0" className={`${CELL} w-20 text-right font-mono`} aria-label="Base cost" /></td>
                <td className="px-2 py-2"><select value={entry.gstRate} onChange={(e) => setE('gstRate', e.target.value)} className={`${CELL} w-16`} aria-label="GST %">{[0, 3, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}</select></td>
                <td className="px-3 py-2 text-right font-mono text-xs">{inr(calc(entry).total)}</td>
                <td className="px-2 py-2"><button onClick={add} aria-label="Add item" className="w-8 h-8 rounded-lg bg-gray-900 text-white flex items-center justify-center"><Plus className="w-4 h-4" /></button></td>
              </tr>
              {!items.length && <tr><td colSpan={14} className="px-4 py-10 text-center"><Layers className="w-6 h-6 mx-auto text-gray-300 mb-2" /><p className="text-sm text-gray-600">No repair items added yet</p><p className="text-xs text-gray-400">Use the entry row above to add items</p></td></tr>}
              {items.map((r, i) => { const c = calc(r); return (
                <tr key={r.key} className="border-b border-gray-50 text-xs">
                  <td className="px-3 py-2 text-gray-400">{i + 1}</td><td className="px-3 py-2">{name(categories, r.categoryId)}</td><td className="px-3 py-2">{name(products, r.productId)}</td>
                  <td className="px-3 py-2">{typeLabel(r.type)}</td><td className="px-3 py-2">{name(purities, r.purityId)}</td><td className="px-3 py-2 font-mono">{r.qty}</td>
                  <td className="px-3 py-2 font-mono">{g3(r.grossWt)}</td><td className="px-3 py-2 font-mono">{g3(r.netWt || r.grossWt)}</td><td className="px-3 py-2">{r.condition || '—'}</td><td className="px-3 py-2">{r.issue || '—'}</td>
                  <td className="px-3 py-2 text-right font-mono">{inr(c.base)}</td><td className="px-3 py-2">{r.gstRate}%</td><td className="px-3 py-2 text-right font-mono font-semibold">{inr(c.total)}</td>
                  <td className="px-2 py-2"><button onClick={() => setItems((l) => l.filter((x) => x.key !== r.key))} aria-label="Remove" className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
        {msg && <div className="px-4 pt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
        <div className="flex justify-end p-4"><button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-50"><CheckCircle2 className="w-4 h-4" /> {busy ? 'Saving…' : 'Save & Print Job Card'}</button></div>
      </div>
      {picking && <Picker title="Choose customer" placeholder="Search name or phone…" onClose={() => setPicking(false)}
        fetch={(q) => api.get('/customers', { params: { search: q || undefined, limit: 30 } }).then((r) => r.data.data || [])}
        render={(c) => <span><span className="text-sm font-medium">{c.firstName} {c.lastName}</span><span className="block text-[11px] text-gray-400">{c.phone || ''}</span></span>}
        onPick={([c]) => { setCust({ customerId: c.id, customerName: `${c.firstName} ${c.lastName}`.trim(), customerPhone: c.phone || '' }); setPicking(false); }} />}
    </>
  );
}

// ── Tracking ─────────────────────────────────────────────

export function RepairTrackingPage() {
  const go = useGo();
  const meta = useFinanceMeta();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [branchId, setBranchId] = useState('');
  const [view, setView] = useState('grid');
  const [reload, setReload] = useState(0);
  const [s, setS] = useState(null);
  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const onSummary = useCallback((x) => setS(x), []);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Activity} title="Customer Repair Tracking" badge="Repairs" subtitle="Live lifecycle monitoring, worker assignment and stage verification of customer repairs" onRefresh={() => setReload((n) => n + 1)}>
        <Btn icon={Plus} dark onClick={() => go(...NAV.inward)}>New Inward</Btn>
        <Btn icon={Truck} onClick={() => go(...NAV.outward)}>Outward</Btn>
        <Btn icon={ClipboardList} onClick={() => go(...NAV.register)}>Register</Btn>
      </PageHead>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Total Jobs', s?.total, Activity, 'bg-gray-50 text-gray-600', 'text-gray-900', ''], ['Active / Pending', s?.active, Clock, 'bg-amber-50 text-amber-600', 'text-amber-600', 'OPEN'], ['Ready for Delivery', s?.ready, CheckCircle2, 'bg-emerald-50 text-emerald-600', 'text-emerald-600', 'READY'], ['Overdue', s?.overdue, AlertCircle, 'bg-red-50 text-red-600', 'text-red-600', 'OVERDUE']].map(([l, v, I, t, c, f]) => (
          <button key={l} onClick={() => setStatus(f)} className={`text-left bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 ${status === f && f ? 'ring-2 ring-brand-200' : ''}`}><span className={`w-11 h-11 rounded-xl flex items-center justify-center ${t}`}><I className="w-5 h-5" /></span><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{l}</p><p className={`text-2xl font-bold font-mono ${c}`}>{v ?? '…'}</p></div></button>
        ))}
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search repair no, customer, phone…" className={`${IN} pl-9`} aria-label="Search repairs" /></div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${IN.replace('w-full ', '')} w-44`} aria-label="Status"><option value="">All Statuses</option><option value="OPEN">Active</option><option value="OVERDUE">Overdue</option>{[...STAGES, 'CANCELLED'].map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}</select>
        <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={`${IN.replace('w-full ', '')} w-52`} aria-label="Branch"><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <div className="flex rounded-lg border border-gray-200 p-0.5">{[['grid', LayoutGrid], ['list', List]].map(([v, I]) => <button key={v} onClick={() => setView(v)} aria-pressed={view === v} aria-label={`${v} view`} className={`w-8 h-8 rounded-md flex items-center justify-center ${view === v ? 'bg-gray-900 text-white' : 'text-gray-500'}`}><I className="w-4 h-4" /></button>)}</div>
      </div>
      <JobList reload={reload} view={view} search={search} status={status} branchId={branchId} onSummary={onSummary} actions onOutward={(j) => go(NAV.outward[0], NAV.outward[1], `${NAV.outward[2]}?job=${encodeURIComponent(j.jobNo)}`)} />
    </div>
  );
}

function JobList({ reload, view, search = '', status = '', branchId = '', onSummary, actions, onOutward }) {
  const { suppliers } = useLookups();
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [again, setAgain] = useState(0);
  const [viewing, setViewing] = useState(null);
  const [starting, setStarting] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setPage(1); }, [search, status, branchId]);
  useEffect(() => {
    const st = status === 'OVERDUE' ? undefined : status || undefined;
    api.get('/inventory/repairs', { params: { search: search || undefined, status: st, overdue: status === 'OVERDUE' ? 'true' : undefined, branchId: branchId || undefined, page } })
      .then((r) => { setData(r.data); onSummary?.(r.data.summary); }).catch((e) => { setError(errText(e, 'Could not load repairs')); setData({ data: [], total: 0, pages: 1 }); });
  }, [search, status, branchId, page, reload, again]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (j, body) => { setError(''); try { await api.post(`/inventory/repairs/${j.id}/advance`, body); setStarting(null); setAgain((n) => n + 1); } catch (e) { setError(errText(e, 'Could not update the job')); } };
  const rows = data?.data || [];
  const next = (j) => {
    if (!actions) return null;
    if (j.status === 'RECEIVED') return <button onClick={() => setStarting(j)} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold uppercase"><Play className="w-3.5 h-3.5" /> Start</button>;
    if (j.status === 'IN_PROGRESS') return <button onClick={() => act(j, { action: 'ready' })} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold uppercase"><CheckCircle2 className="w-3.5 h-3.5" /> Mark Ready</button>;
    if (j.status === 'READY') return <button onClick={() => onOutward(j)} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-[11px] font-bold uppercase"><PackageCheck className="w-3.5 h-3.5" /> Deliver</button>;
    return null;
  };
  return (
    <>
      {error && <Alert>{error}</Alert>}
      {!data && <p className="text-sm text-gray-400 px-1">Loading…</p>}
      {data && !rows.length && <div className="bg-white rounded-2xl shadow-soft py-12 text-center text-sm text-gray-400">No repair jobs found.</div>}
      {view === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rows.map((j) => { const stage = Math.max(0, STAGES.indexOf(j.status)); return (
            <div key={j.id} className="bg-white rounded-2xl shadow-soft p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{j.branch}</p><p className="font-mono text-sm font-bold text-brand-600">{j.jobNo}</p></div><span className="flex flex-col items-end gap-1"><SChip s={j.status} />{j.overdue && <Chip s="Overdue" tone="bg-red-50 text-red-600 border-red-200" />}</span></div>
              <div className="flex items-center gap-3"><span className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center"><User className="w-4 h-4 text-gray-500" /></span><div className="min-w-0"><p className="text-sm font-semibold text-gray-900 truncate">{j.customerName}</p><p className="text-[11px] text-gray-400">{j.customerPhone ? `PH: ${j.customerPhone}` : '—'}{j.workerName ? ` · ${j.workerName}` : ''}</p></div></div>
              <div className="flex items-end justify-between text-xs"><span><span className="block text-[10px] uppercase text-gray-400">Valuation</span><b className="font-mono">{inr(j.finalTotal ?? j.total)}</b></span><span className="text-right"><span className="block text-[10px] uppercase text-gray-400">Est. completion</span><span className={j.overdue ? 'text-red-600 font-semibold' : ''}>{fmtDate(j.expectedDate)}</span></span></div>
              <div className="grid grid-cols-4 gap-1">{STAGES.map((st, i) => <span key={st} className={`h-1.5 rounded-full ${j.status === 'CANCELLED' ? 'bg-red-200' : i <= stage ? 'bg-brand-500' : 'bg-gray-200'}`} title={st} />)}</div>
              <div className="flex gap-2 mt-auto">
                <button onClick={() => setViewing(j)} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg border border-gray-200 text-[11px] font-semibold uppercase"><Eye className="w-3.5 h-3.5" /> View</button>
                <button onClick={() => printJob(j)} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg border border-gray-200 text-[11px] font-semibold uppercase"><Printer className="w-3.5 h-3.5" /> Print</button>
                {next(j)}
              </div>
            </div>
          ); })}
        </div>
      ) : rows.length > 0 && (
        <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
          <table className="w-full"><thead className="border-b border-gray-100"><tr>{['Repair No', 'Customer', 'Branch', 'Items', 'Gross (g)', 'Valuation', 'Expected', 'Worker', 'Status', ''].map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
            <tbody>{rows.map((j) => (
              <tr key={j.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2.5 font-mono font-semibold text-brand-600"><button onClick={() => setViewing(j)}>{j.jobNo}</button><span className="block text-[10px] text-gray-400">{fmtDate(j.date)}</span></td>
                <td className="px-3 py-2.5"><span className="block font-medium text-gray-900">{j.customerName}</span><span className="text-[10px] text-gray-400">{j.customerPhone || ''}</span></td>
                <td className="px-3 py-2.5">{j.branch}</td><td className="px-3 py-2.5">{j.qty}</td><td className="px-3 py-2.5 font-mono">{g3(j.grossWt)}</td><td className="px-3 py-2.5 font-mono">{inr(j.finalTotal ?? j.total)}</td>
                <td className={`px-3 py-2.5 ${j.overdue ? 'text-red-600 font-semibold' : ''}`}>{fmtDate(j.expectedDate)}</td><td className="px-3 py-2.5">{j.workerName || '—'}</td><td className="px-3 py-2.5"><SChip s={j.status} /></td>
                <td className="px-3 py-2.5"><div className="flex gap-1 justify-end"><button onClick={() => printJob(j)} aria-label="Print" className="p-1.5 text-gray-500"><Printer className="w-4 h-4" /></button>{actions && <div className="w-28 flex">{next(j)}</div>}</div></td>
              </tr>
            ))}</tbody></table>
        </div>
      )}
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={24} onPage={setPage} />}
      {viewing && <JobDialog job={viewing} onClose={() => setViewing(null)} onCancel={actions && ['RECEIVED', 'IN_PROGRESS', 'READY'].includes(viewing.status) ? () => { setCancelling(viewing); setViewing(null); } : null} />}
      {starting && <StartDialog job={starting} karigars={suppliers} onClose={() => setStarting(null)} onStart={(b) => act(starting, { action: 'start', ...b })} />}
      {cancelling && <ReasonDialog title={`Cancel ${cancelling.jobNo}?`} label="Reason * (items go back to the customer unrepaired)" confirm="Cancel job" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/repairs/${cancelling.id}/cancel`, { reason }); setCancelling(null); setAgain((n) => n + 1); }} />}
    </>
  );
}

function Modal({ title, onClose, children, footer, wide }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-3xl' : 'max-w-md'} max-h-[90vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between px-5 pt-5 pb-3"><h2 className="text-lg font-bold">{title}</h2><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-100">{footer}</div>}
      </div>
    </div>
  );
}
function StartDialog({ job, karigars, onClose, onStart }) {
  const [workerId, setWorkerId] = useState('');
  const [workerName, setWorkerName] = useState('');
  const [note, setNote] = useState('');
  return (
    <Modal title={`Start ${job.jobNo}`} onClose={onClose} footer={<><button onClick={onClose} className="px-4 h-9 rounded-lg text-sm text-gray-600">Cancel</button>
      <button onClick={() => onStart({ workerId: workerId || undefined, workerName: workerId ? undefined : workerName, note })} disabled={!workerId && !workerName.trim()} className="px-5 h-9 rounded-lg bg-amber-500 text-white text-sm font-semibold disabled:opacity-50">Start Work</button></>}>
      <div className="space-y-3">
        <label className="block"><span className={LB}>Karigar (supplier)</span><select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className={IN}><option value="">— In-house worker —</option>{karigars.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        {!workerId && <label className="block"><span className={LB}>Worker name</span><input value={workerName} onChange={(e) => setWorkerName(e.target.value)} placeholder="e.g. Showroom smith" className={IN} /></label>}
        <label className="block"><span className={LB}>Note</span><input value={note} onChange={(e) => setNote(e.target.value)} className={IN} /></label>
      </div>
    </Modal>
  );
}
function JobDialog({ job: j, onClose, onCancel }) {
  return (
    <Modal wide title={`${j.jobNo} · ${j.customerName}`} onClose={onClose} footer={<>{onCancel && <button onClick={onCancel} className="px-4 h-9 rounded-lg text-sm text-red-600 mr-auto">Cancel job</button>}<button onClick={() => printJob(j)} className="flex items-center gap-1 px-4 h-9 rounded-lg border border-gray-200 text-sm"><Printer className="w-4 h-4" /> Print</button></>}>
      <div className="flex flex-wrap gap-4 text-xs text-gray-600 mb-3"><SChip s={j.status} /><span>{j.branch}</span><span>In {fmtDate(j.date)} · expected {fmtDate(j.expectedDate)}</span>{j.workerName && <span>Worker: {j.workerName}</span>}{j.voucherNo && <span className="font-mono">{j.voucherNo}</span>}</div>
      <table className="w-full text-xs mb-4"><thead><tr className="text-[10px] uppercase text-gray-400"><th className="text-left py-1">Type</th><th className="text-left">Item</th><th className="text-right">Qty</th><th className="text-right">Gross in</th><th className="text-right">Gross out</th><th className="text-left pl-3">Condition / issue</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{j.lines.map((l) => <tr key={l.id} className="border-t border-gray-50"><td className="py-1.5">{typeLabel(l.type)}</td><td>{[l.category, l.product, l.purity].filter(Boolean).join(' · ') || '—'}</td><td className="text-right">{l.qty}</td><td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{l.outGrossWt === null ? '—' : g3(l.outGrossWt)}</td><td className="pl-3">{[l.condition, l.issue].filter(Boolean).join(' · ') || '—'}</td><td className="text-right font-mono">{inr(l.total)}</td></tr>)}</tbody></table>
      <p className="text-right text-xs text-gray-600">Estimate {inr(j.total)} · Advance {inr(j.advance)}{j.finalTotal !== null && <><br /><b>Bill {inr(j.finalTotal)} · collected {inr(j.collected)} ({j.paymentMethod?.toLowerCase()} · {j.paymentAccount})</b></>}</p>
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mt-4 mb-2">Lifecycle</p>
      <ol className="space-y-2">{j.events.map((e, i) => <li key={i} className="flex gap-3 text-xs"><SChip s={e.status} /><span className="text-gray-500 w-36 shrink-0">{dt(e.at)}</span><span className="text-gray-700">{e.note}{e.user ? ` · ${e.user}` : ''}</span></li>)}</ol>
    </Modal>
  );
}

// ── Outward ──────────────────────────────────────────────

export function RepairOutwardPage() {
  const go = useGo();
  const [job, setJob] = useState(null);
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get('job') || '');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const find = async (no) => {
    setMsg(null); setBusy(true);
    try { const { data } = await api.get('/inventory/repairs/find', { params: { no } }); setJob(data); if (!['RECEIVED', 'IN_PROGRESS', 'READY'].includes(data.status)) setMsg({ tone: 'amber', text: `${data.jobNo} is already ${data.status.toLowerCase()}.` }); }
    catch (e) { setJob(null); setMsg({ tone: 'red', text: errText(e, 'Job not found') }); } finally { setBusy(false); }
  };
  useEffect(() => { if (code) find(code); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Truck} title="Customer Repair Outward" badge="Repairs" subtitle="Final inspection, billing settlement, payment collection and customer job delivery">
        <Btn icon={Plus} onClick={() => go(...NAV.inward)}>Inward</Btn>
        <Btn icon={Activity} onClick={() => go(...NAV.tracking)}>Tracking</Btn>
        <Btn icon={ClipboardList} onClick={() => go(...NAV.register)}>Register</Btn>
      </PageHead>
      <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) find(code.trim()); }} className="bg-white rounded-2xl shadow-soft p-3 flex gap-2">
        <div className="relative flex-1"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Scan or enter repair job no (e.g. REP/2026-27/0001)…" className={`${IN} pl-9 font-mono`} aria-label="Repair job number" /></div>
        <button disabled={busy || !code.trim()} className="h-10 px-5 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:bg-gray-400">Find Job</button>
      </form>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!job ? (
        <div className="bg-white rounded-2xl shadow-soft py-14 text-center"><span className="mx-auto mb-3 flex w-12 h-12 items-center justify-center rounded-xl bg-gray-50 text-gray-400"><Truck className="w-6 h-6" /></span><p className="text-sm font-semibold text-gray-800">Awaiting Job Identification</p><p className="text-xs text-gray-500">Scan or enter the repair job number to load the repair and settle the delivery.</p></div>
      ) : <Delivery key={job.id} job={job} onDone={(j) => { setJob(j); setMsg({ tone: 'green', text: `${j.jobNo} delivered. Bill ${inr(j.finalTotal)}, collected ${inr(j.collected)}${j.voucherNo ? ` (voucher ${j.voucherNo})` : ''}.` }); printJob(j); }} />}
    </div>
  );
}

function Delivery({ job: j, onDone }) {
  const open = ['RECEIVED', 'IN_PROGRESS', 'READY'].includes(j.status);
  const [outs, setOuts] = useState(() => Object.fromEntries(j.lines.map((l) => [l.id, l.outGrossWt ?? l.grossWt])));
  const [extra, setExtra] = useState('');
  const [discount, setDiscount] = useState('');
  const [pay, setPay] = useState({ paymentMethod: 'CASH', paymentAccountId: '' });
  const [date, setDate] = useState(today());
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const cash = useAccounts('CASH_IN_HAND');
  const bank = useAccounts('BANK_ACCOUNTS');
  const final = Math.round((j.total + num(extra) - num(discount)) * 100) / 100;
  const due = Math.round((final - j.advance) * 100) / 100;
  const deliver = async () => {
    setMsg(null);
    if (final > 0 && !pay.paymentAccountId) return setMsg({ tone: 'red', text: `Choose the ${pay.paymentMethod === 'CASH' ? 'cash' : 'bank'} account` });
    setBusy(true);
    try {
      const { data } = await api.post(`/inventory/repairs/${j.id}/deliver`, { date, extraCharges: extra || 0, discount: discount || 0, ...pay, lines: j.lines.map((l) => ({ id: l.id, outGrossWt: outs[l.id] })) });
      onDone(data);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not deliver') }); setBusy(false); }
  };
  const acc = pay.paymentMethod === 'CASH' ? cash : bank;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_22rem] gap-4 items-start">
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="mr-auto"><p className="font-mono text-base font-bold text-brand-600">{j.jobNo}</p><p className="text-xs text-gray-600">{j.customerName}{j.customerPhone ? ` · ${j.customerPhone}` : ''} · {j.branch}</p><p className="text-[11px] text-gray-400">In {fmtDate(j.date)} · expected {fmtDate(j.expectedDate)}{j.workerName ? ` · ${j.workerName}` : ''}</p></div>
          <SChip s={j.status} />
        </div>
        <table className="w-full"><thead className="bg-gray-50"><tr>{['Type', 'Item', 'Qty', 'Gross In (g)', 'Gross Out (g)', 'Variation', 'Amount'].map((h) => <Th key={h} right={['Gross In (g)', 'Gross Out (g)', 'Variation', 'Amount'].includes(h)}>{h}</Th>)}</tr></thead>
          <tbody>{j.lines.map((l) => { const v = num(outs[l.id]) - l.grossWt; return (
            <tr key={l.id} className="border-b border-gray-50 text-xs">
              <td className="px-3 py-2">{typeLabel(l.type)}</td><td className="px-3 py-2">{[l.category, l.product, l.purity].filter(Boolean).join(' · ') || '—'}<span className="block text-[10px] text-gray-400">{[l.condition, l.issue].filter(Boolean).join(' · ')}</span></td>
              <td className="px-3 py-2">{l.qty}</td><td className="px-3 py-2 text-right font-mono">{g3(l.grossWt)}</td>
              <td className="px-3 py-2 text-right">{open ? <input value={outs[l.id]} onChange={(e) => setOuts((o) => ({ ...o, [l.id]: e.target.value }))} inputMode="decimal" className="h-8 w-24 rounded-md border border-gray-200 px-2 text-right text-xs font-mono" aria-label="Gross out" /> : <span className="font-mono">{g3(l.outGrossWt)}</span>}</td>
              <td className={`px-3 py-2 text-right font-mono ${Math.abs(v) > 0.0005 ? (v < 0 ? 'text-red-600' : 'text-amber-600') : 'text-gray-400'}`}>{v > 0 ? '+' : ''}{v.toFixed(3)}</td>
              <td className="px-3 py-2 text-right font-mono">{inr(l.total)}</td>
            </tr>
          ); })}</tbody></table>
        <p className="px-4 py-3 text-[11px] text-gray-400">Weigh each item before handing it back. A loss of weight shows in red.</p>
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Billing Settlement</p>
        {[['Estimate (incl. GST ' + inr(j.gst) + ')', inr(j.total)]].map(([l, v]) => <div key={l} className="flex justify-between text-sm"><span className="text-gray-500">{l}</span><b className="font-mono">{v}</b></div>)}
        {open ? <>
          <div className="grid grid-cols-2 gap-2"><label><span className={LB}>Extra charges ₹</span><input value={extra} onChange={(e) => setExtra(e.target.value)} inputMode="decimal" className={IN} /></label><label><span className={LB}>Discount ₹</span><input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" className={IN} /></label></div>
          <div className="flex justify-between text-sm"><span className="text-gray-500">Bill total</span><b className="font-mono">{inr(final)}</b></div>
          <div className="flex justify-between text-sm"><span className="text-gray-500">Advance paid</span><span className="font-mono">− {inr(j.advance)}</span></div>
          <div className={`flex justify-between rounded-xl px-3 py-2 ${due < 0 ? 'bg-red-50 text-red-700' : 'bg-gray-900 text-white'}`}><span className="text-xs font-bold uppercase">Collect now</span><b className="font-mono text-lg">{inr(due)}</b></div>
          {final > 0 && <div className="grid grid-cols-2 gap-2">
            <label><span className={LB}>Payment</span><select value={pay.paymentMethod} onChange={(e) => setPay({ paymentMethod: e.target.value, paymentAccountId: '' })} className={IN}><option value="CASH">Cash</option><option value="BANK">Bank / UPI</option></select></label>
            <label><span className={LB}>Account *</span><select value={pay.paymentAccountId} onChange={(e) => setPay({ ...pay, paymentAccountId: e.target.value })} className={IN}><option value="">Choose…</option>{acc.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          </div>}
          <label className="block"><span className={LB}>Delivery date</span><input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} className={IN} /></label>
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <button onClick={deliver} disabled={busy || due < 0} className="w-full flex items-center justify-center gap-1.5 h-11 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-50"><PackageCheck className="w-4 h-4" /> {busy ? 'Saving…' : 'Deliver & Print Slip'}</button>
          <p className="text-[10px] text-gray-400">Posts a sales voucher for the bill to the chosen account (Repair Income + output GST). The advance is counted as received on delivery.</p>
        </> : j.finalTotal !== null && <>
          <div className="flex justify-between text-sm"><span className="text-gray-500">Bill</span><b className="font-mono">{inr(j.finalTotal)}</b></div>
          <div className="flex justify-between text-sm"><span className="text-gray-500">Collected</span><b className="font-mono">{inr(j.collected)}</b></div>
          <button onClick={() => printJob(j)} className="w-full flex items-center justify-center gap-1.5 h-10 rounded-full border border-gray-200 text-xs font-bold uppercase"><Printer className="w-4 h-4" /> Reprint Slip</button>
        </>}
      </div>
    </div>
  );
}

// ── Register ─────────────────────────────────────────────

export function RepairRegisterPage() {
  const go = useGo();
  const meta = useFinanceMeta();
  const first = useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA'); }, []);
  const [f, setF] = useState({ branchId: '', from: first, to: today() });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const run = useCallback((p) => { setError(''); api.get('/inventory/repairs/register', { params: { ...p, branchId: p.branchId || undefined } }).then((r) => setData(r.data)).catch((e) => setError(errText(e, 'Could not build the register'))); }, []);
  useEffect(() => { run(f); }, [reload]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = data?.totals || {};
  const Pair = ({ q, w, tone = '' }) => <><td className={`px-3 py-2 text-right font-mono ${tone}`}>{q || 0}</td><td className={`px-3 py-2 text-right font-mono ${tone}`}>{g3(w || 0)}g</td></>;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={ClipboardList} title="Customer Repair Register" badge="Repairs" subtitle="Opening, inward, outward and closing movements of customer repair items" onRefresh={() => setReload((n) => n + 1)}>
        <Btn icon={Plus} onClick={() => go(...NAV.inward)}>Inward</Btn>
        <Btn icon={Activity} onClick={() => go(...NAV.tracking)}>Tracking</Btn>
        <Btn icon={CheckCircle2} onClick={() => go(...NAV.outward)}>Outward</Btn>
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-wrap items-end gap-3">
        <label className="w-56"><span className={LB}>Branch</span><select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })} className={IN}><option value="">All branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="w-40"><span className={LB}>From Date</span><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={IN} /></label>
        <label className="w-40"><span className={LB}>To Date</span><input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={IN} /></label>
        <button onClick={() => run(f)} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase"><Search className="w-4 h-4" /> Generate Report</button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-[10px] font-bold uppercase tracking-wider"><th className="px-3 py-2 text-left text-gray-500">Repair No / Customer / Item Details</th>
              <th colSpan={2} className="px-3 py-2 text-gray-500 bg-gray-50">Opening Balance</th><th colSpan={2} className="px-3 py-2 text-emerald-700 bg-emerald-50">Inward Movement</th>
              <th colSpan={2} className="px-3 py-2 text-amber-700 bg-amber-50">Outward Movement</th><th colSpan={2} className="px-3 py-2 text-gray-700 bg-sky-50">Closing Balance</th></tr>
            <tr className="border-b border-gray-100"><Th>Item details</Th>{Array.from({ length: 4 }).flatMap((_, i) => [<Th key={`q${i}`} right>Qty</Th>, <Th key={`w${i}`} right>Weight (g)</Th>])}</tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={9} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !data.rows.length && <tr><td colSpan={9} className="px-4 py-12 text-center"><Clock className="w-6 h-6 mx-auto text-gray-300 mb-2" /><p className="text-sm text-gray-500">No transaction history in this period</p></td></tr>}
            {data?.rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2"><span className="font-mono font-semibold text-gray-900">{r.jobNo}</span> <SChip s={r.status} /><span className="block text-[11px] text-gray-500">{r.customerName} · {fmtDate(r.date)} · {r.items}</span></td>
                <Pair q={r.openingQty} w={r.openingWt} /><Pair q={r.inwardQty} w={r.inwardWt} tone="text-emerald-700" /><Pair q={r.outwardQty} w={r.outwardWt} tone="text-amber-700" /><Pair q={r.closingQty} w={r.closingWt} />
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="bg-gray-900 text-white text-xs font-bold"><td className="px-3 py-3 uppercase tracking-wider text-[10px]">Period Summary Total</td>
            <Pair q={t.openingQty} w={t.openingWt} /><Pair q={t.inwardQty} w={t.inwardWt} tone="text-emerald-300" /><Pair q={t.outwardQty} w={t.outwardWt} tone="text-amber-300" /><Pair q={t.closingQty} w={t.closingWt} /></tr></tfoot>
        </table>
      </div>
    </div>
  );
}
