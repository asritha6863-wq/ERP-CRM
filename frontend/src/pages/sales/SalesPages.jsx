import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  TrendingUp, LayoutGrid, FileText, DollarSign, Clock, Scale, Wallet, Eye, Pencil, Printer, XCircle, ArrowRight, Undo2, Banknote, Plus, Trash2, X, Check, Loader2,
  Heart, Truck, Store, Package, MapPin, Filter, Boxes, CreditCard, Users as UsersIcon, RotateCcw, Save, Send,
} from 'lucide-react';
import api from '../../services/api.js';
import { useTabs } from '../../context/TabContext.jsx';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';
import { Alert } from '../finance/financeUi.jsx';
import { errText, IN, LB, inr, g3, PageHead, ScanBox } from '../inventory/skuKit.jsx';
import { CustomerPicker, CustomerWizard, Tag, STATUS_TONE, STATUS_LABEL, printBill, time, useList } from './salesKit.jsx';

const today = () => new Date().toLocaleDateString('en-CA');

export function useBranches() {
  const rows = useList('/masters/branches', { limit: 100 });
  return rows;
}
export function useGo() {
  const navigate = useNavigate();
  const { openTab } = useTabs();
  return (id, label, path) => { openTab({ id, label, path: path.split('?')[0] }); navigate(path); };
}
export const Stat = ({ icon: Icon, label, value, tone = 'bg-gray-50 text-gray-500' }) => (
  <div className="flex items-center gap-2.5 h-12 px-3 rounded-xl border border-gray-200 bg-white"><span className={`w-8 h-8 rounded-lg flex items-center justify-center ${tone}`}><Icon className="w-4 h-4" /></span>
    <span><span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">{label}</span><span className="block text-sm font-bold font-mono text-gray-900">{value}</span></span></div>
);

// ── Bill detail ──────────────────────────────────────────

export function BillView({ id, onClose }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/sales/bills/${id}`).then((r) => setS(r.data)).catch((e) => setError(errText(e, 'Could not open the bill'))); }, [id]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col" role="dialog" aria-modal="true" aria-label="Bill">
        <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-gray-100">
          <div><h2 className="text-lg font-bold text-gray-900 font-mono">{s ? s.invoiceNo || s.estimateNo : '…'}</h2>
            {s && <p className="text-xs text-gray-500">{s.date} · {s.branch} · {s.customerName}{s.customerPhone ? ` · ${s.customerPhone}` : ''} · <Tag tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Tag></p>}</div>
          <div className="flex gap-2">{s && <button onClick={() => printBill(s)} className="flex items-center gap-1 h-9 px-3 rounded-lg border border-gray-200 text-xs font-semibold"><Printer className="w-3.5 h-3.5" /> Print</button>}
            <button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        </div>
        <div className="flex-1 overflow-auto px-6 py-4">
          {error && <Alert>{error}</Alert>}
          {s && <>
            <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Item', 'Barcode', 'G.Wt', 'N.Wt', 'Rate', 'Metal', 'Making', 'Stone', 'Discount', 'Taxable', 'GST', 'Total'].map((h) => <th key={h} className="px-2 py-2 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
              <tbody>{s.lines.map((l) => <tr key={l.barcode} className="border-b border-gray-50"><td className="px-2 py-2 font-semibold">{l.name}<span className="block text-[10px] font-normal text-gray-400">{l.priceSpec}</span></td><td className="px-2 py-2 font-mono">{l.barcode}</td>
                <td className="px-2 py-2 font-mono">{g3(l.grossWt)}</td><td className="px-2 py-2 font-mono">{g3(l.netWt)}</td><td className="px-2 py-2 font-mono">{l.mrp ? 'MRP' : inr(l.rate)}</td><td className="px-2 py-2 font-mono">{inr(l.metalValue)}</td><td className="px-2 py-2 font-mono">{inr(l.making)}</td>
                <td className="px-2 py-2 font-mono">{inr(l.stoneValue + l.hmCharge)}</td><td className="px-2 py-2 font-mono text-red-500">{l.discount ? `-${inr(l.discount)}` : '—'}</td><td className="px-2 py-2 font-mono">{inr(l.taxable)}</td><td className="px-2 py-2 font-mono">{inr(l.gst)}</td><td className="px-2 py-2 font-mono font-bold">{inr(l.total)}</td></tr>)}</tbody></table>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="text-xs text-gray-600 space-y-1">{s.salesman && <p>Salesman: <b>{s.salesman}</b></p>}{s.deliveryAddress && <p>Deliver to: {s.deliveryAddress}</p>}{s.cancelReason && <p className="text-red-600">Cancelled: {s.cancelReason}</p>}
                {s.payments.map((p) => <p key={p.id}>{p.label}{p.reference ? ` (${p.reference})` : ''}: <b className="font-mono">{inr(p.amount)}</b></p>)}{s.balance > 0 && <p className="text-amber-700">Balance due: <b className="font-mono">{inr(s.balance)}</b>{s.dueDate ? ` by ${s.dueDate}` : ''}</p>}</div>
              <table className="text-xs ml-auto w-72"><tbody>{[['Taxable', s.taxable], ...(s.igst ? [['IGST', s.igst]] : [['CGST', s.cgst], ['SGST', s.sgst]]), ['Round off', s.roundOff]].map(([l, v]) => <tr key={l}><td className="py-1 text-gray-500">{l}</td><td className="py-1 text-right font-mono">{inr(v)}</td></tr>)}
                <tr className="border-t border-gray-200"><td className="py-1.5 font-bold">Total</td><td className="py-1.5 text-right font-mono font-bold text-brand-600">{inr(s.total)}</td></tr></tbody></table>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

// ── Retail POS ───────────────────────────────────────────

const MODES = [['COUNTER', 'Counter Pickup', Store], ['DELIVERY', 'Delivery', Truck], ['SHIPMENT', 'Shipment', Package], ['BILL_TO_SHIP_TO', 'Bill-To / Ship-To', MapPin]];

export function RetailPosPage() {
  const go = useGo();
  const [params, setParams] = useSearchParams();
  const editId = params.get('edit');
  const branches = useBranches();
  const staff = useList('/users/staff');
  const { branchId: globalBranch } = useGlobalFilter();
  const [branchId, setBranchId] = useState('');
  const [salesmanId, setSalesmanId] = useState('');
  const [customer, setCustomer] = useState(null);
  const [marriage, setMarriage] = useState(false);
  const [mode, setMode] = useState('COUNTER');
  const [address, setAddress] = useState('');
  const [lines, setLines] = useState([]);
  const [quote, setQuote] = useState(null);
  const [bill, setBill] = useState(null); // the saved estimate being edited
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(null);
  useEffect(() => { if (!branchId && !editId && branches.length) setBranchId(globalBranch && branches.some((b) => b.id === globalBranch) ? globalBranch : branches[0].id); }, [branches, globalBranch, branchId, editId]);
  useEffect(() => {
    if (!editId) return;
    api.get(`/sales/bills/${editId}`).then(({ data: s }) => {
      if (s.status !== 'ESTIMATE') { setMsg({ tone: 'red', text: `${s.estimateNo} is ${STATUS_LABEL[s.status].toLowerCase()} and cannot be changed` }); return; }
      setBill(s); setBranchId(s.branchId); setSalesmanId(s.salesmanId || ''); setMarriage(s.marriagePurchase); setMode(s.deliveryMode); setAddress(s.deliveryAddress || '');
      setCustomer(s.customerId ? { id: s.customerId, name: s.customerName, phone: s.customerPhone, gstin: s.customerGstin } : null);
      setLines(s.lines.map((l) => ({ barcode: l.barcode, discount: l.discount || '' })));
    }).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not open the estimate') }));
  }, [editId]);

  const body = useCallback((ls) => ({ branchId, customerId: customer?.id || null, salesmanId: salesmanId || null, marriagePurchase: marriage, deliveryMode: mode, deliveryAddress: address, lines: ls.map((l) => ({ barcode: l.barcode, discount: l.discount || 0 })) }), [branchId, customer, salesmanId, marriage, mode, address]);
  // Prices come from the server, so the screen always shows what the bill will charge
  const reprice = useCallback(async (ls) => {
    if (!ls.length) { setQuote(null); return true; }
    try { const { data } = await api.post('/sales/quote', body(ls)); setQuote(data); return true; }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not price the bill') }); return false; }
  }, [body]);
  useEffect(() => { if (lines.length && branchId) reprice(lines); }, [branchId, customer]); // eslint-disable-line react-hooks/exhaustive-deps

  const scan = async (code) => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    setMsg(null);
    if (lines.some((l) => l.barcode === c)) return setMsg({ tone: 'amber', text: `${c} is already on the bill` });
    const next = [...lines, { barcode: c, discount: '' }];
    if (await reprice(next)) setLines(next);
  };
  const remove = async (code) => { const next = lines.filter((l) => l.barcode !== code); setLines(next); setMsg(null); await reprice(next); };
  const setDisc = (code, v) => setLines((ls) => ls.map((l) => (l.barcode === code ? { ...l, discount: v } : l)));
  const clear = () => { setLines([]); setQuote(null); setCustomer(null); setMarriage(false); setMode('COUNTER'); setAddress(''); setMsg(null); setBill(null); if (editId) setParams({}); };
  const save = async (andPush) => {
    setMsg(null);
    if (!lines.length) return setMsg({ tone: 'red', text: 'Add at least one item' });
    setBusy(true);
    try {
      const { data: s } = bill ? await api.put(`/sales/bills/${bill.id}`, body(lines)) : await api.post('/sales/bills', body(lines));
      if (andPush) { await api.post(`/sales/bills/${s.id}/push`); clear(); setMsg({ tone: 'green', text: `${s.estimateNo} sent to the cash counter.` }); }
      else { clear(); setMsg({ tone: 'green', text: `Estimate ${s.estimateNo} saved.`, print: s }); }
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save') }); } finally { setBusy(false); }
  };
  const q = quote;
  const byCode = useMemo(() => new Map((q?.lines || []).map((l) => [l.barcode, l])), [q]);
  return (
    <div className="flex flex-col min-h-[calc(100dvh-8rem)]">
      <div className="p-4 sm:p-6 space-y-3 flex-1">
        <div className="flex items-center gap-2"><span className="w-9 h-9 rounded-xl bg-gray-900 text-white flex items-center justify-center"><LayoutGrid className="w-4 h-4" /></span>
          <h1 className="text-lg font-bold text-gray-900">Retail POS</h1><Tag tone="bg-emerald-50 text-emerald-700 border-emerald-200">Sale</Tag>{bill && <Tag>{bill.estimateNo}</Tag>}<span className="text-xs text-gray-500">· {customer ? customer.name : 'Walk-in Customer'}</span>
          <button onClick={() => go('sal-transactions-estimates', 'Sale (Estimates)', '/sales/estimates')} className="ml-auto flex items-center gap-1 h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold"><FileText className="w-3.5 h-3.5" /> Estimates</button></div>
        <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="block"><span className={LB}>Voucher Type</span><input value="Sales" disabled className={IN} /></label>
          <label className="block"><span className={LB}>Branch</span><select value={branchId} onChange={(e) => setBranchId(e.target.value)} disabled={!!lines.length} className={IN} title={lines.length ? 'Clear the items to change branch' : ''}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="block"><span className={LB}>Date</span><input value={new Date().toLocaleDateString('en-GB')} disabled className={IN} /></label>
          <label className="block"><span className={LB}>No.</span><input value={bill?.estimateNo || 'New estimate'} disabled className={`${IN} font-mono`} /></label>
          <label className="block"><span className={LB}>Salesman</span><select value={salesmanId} onChange={(e) => setSalesmanId(e.target.value)} className={IN}><option value="">Staff</option>{staff.filter((u) => u.isActive).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <div className="md:col-span-2"><span className={`${LB} flex items-center justify-between`}>Party Account <button onClick={() => setAdding({ name: '' })} className="rounded-full bg-gray-900 px-2.5 py-0.5 text-[10px] font-bold text-white normal-case">+ NEW</button></span>
            <CustomerPicker value={customer} onPick={setCustomer} onNew={(name) => setAdding({ name })} /></div>
          <div><span className={`${LB} text-brand-600`}><Heart className="inline w-3 h-3" /> Marriage Purchase</span>
            <button onClick={() => setMarriage((m) => !m)} aria-pressed={marriage} className="flex items-center gap-2 h-10 text-sm text-gray-700"><span className={`relative w-10 h-5 rounded-full ${marriage ? 'bg-brand-500' : 'bg-gray-200'}`}><span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${marriage ? 'translate-x-5' : ''}`} /></span>{marriage ? 'Yes' : 'No'}</button></div>
          <div className="md:col-span-4 rounded-xl border border-gray-100 p-3 flex flex-wrap items-center gap-2">
            <span className={`${LB} mb-0 flex items-center gap-1`}><Truck className="w-3.5 h-3.5" /> Fulfilment / Delivery Mode</span>
            <div className="ml-auto flex flex-wrap gap-1">{MODES.map(([v, l, I]) => <button key={v} onClick={() => setMode(v)} aria-pressed={mode === v} className={`flex items-center gap-1 h-8 px-3 rounded-lg text-[11px] font-semibold border ${mode === v ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-200 text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l}</button>)}</div>
            {mode !== 'COUNTER' && <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} placeholder={customer ? 'Delivery address (leave empty to use the customer address)' : 'Delivery address'} className={`${IN} h-auto py-2 w-full resize-none`} />}
          </div>
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}{msg.print && <button onClick={async () => { const { data } = await api.get(`/sales/bills/${msg.print.id}`); printBill(data); }} className="ml-2 font-semibold underline">Print estimate</button>}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[16rem]"><ScanBox onScan={scan} placeholder="Scan / search SKU (F2)…" button="Add" /></div>
          <button onClick={clear} className="flex items-center gap-1 h-10 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold"><RotateCcw className="w-3.5 h-3.5" /> Clear Form</button>
          <button onClick={() => save(false)} disabled={busy || !lines.length} className="flex items-center gap-1 h-10 px-4 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-bold disabled:opacity-40"><Save className="w-3.5 h-3.5" /> {bill ? 'Save Estimate' : 'Estimate'}</button>
          <button onClick={() => save(true)} disabled={busy || !lines.length} className="flex items-center gap-1 h-10 px-4 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-40">{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Send to Cash Counter</button>
        </div>
        <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
          <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['#', 'Item Name', 'Barcode', 'G.Wt', 'Price Spec', 'Stone Chg', 'N.Wt', 'Metal Rate', 'Taxable', 'GST', 'Discount ₹', 'Total', ''].map((h) => <th key={h} className="px-2.5 py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>
              {!lines.length && <tr><td colSpan={13} className="py-12 text-center text-gray-400"><Boxes className="w-6 h-6 mx-auto mb-2 text-gray-300" />Scan a barcode or type it above to add jewellery items</td></tr>}
              {lines.map((l, i) => { const p = byCode.get(l.barcode); return (
                <tr key={l.barcode} className="border-b border-gray-50">
                  <td className="px-2.5 py-2 text-gray-400">{i + 1}</td><td className="px-2.5 py-2 font-semibold text-gray-900">{p?.name || '…'}<span className="block text-[10px] font-normal text-gray-400">{p?.purity}{p?.designCode ? ` · ${p.designCode}` : ''}</span></td>
                  <td className="px-2.5 py-2 font-mono">{l.barcode}</td><td className="px-2.5 py-2 font-mono">{g3(p?.grossWt)}</td><td className="px-2.5 py-2 text-[11px]">{p?.priceSpec}</td><td className="px-2.5 py-2 font-mono">{p ? inr(p.stoneValue + p.hmCharge) : ''}</td>
                  <td className="px-2.5 py-2 font-mono">{g3(p?.netWt)}</td><td className="px-2.5 py-2 font-mono">{p ? (p.mrp ? 'MRP' : inr(p.rate)) : ''}</td><td className="px-2.5 py-2 font-mono">{p ? inr(p.taxable) : ''}</td><td className="px-2.5 py-2 font-mono">{p ? inr(p.gst) : ''}</td>
                  <td className="px-2.5 py-2"><input value={l.discount} onChange={(e) => setDisc(l.barcode, e.target.value)} onBlur={() => reprice(lines)} onKeyDown={(e) => e.key === 'Enter' && reprice(lines)} inputMode="decimal" placeholder="0" className="w-24 h-8 rounded-md border border-gray-200 px-2 text-right font-mono" aria-label={`Discount on ${l.barcode}`} title={p ? `Up to ${inr(p.maxDiscount)}` : ''} /></td>
                  <td className="px-2.5 py-2 font-mono font-bold">{p ? inr(p.total) : ''}</td><td className="px-2.5 py-2"><button onClick={() => remove(l.barcode)} aria-label={`Remove ${l.barcode}`} className="text-red-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                </tr>); })}
            </tbody></table>
        </div>
      </div>
      <div className="sticky bottom-0 bg-gray-900 text-white px-4 sm:px-6 py-3 flex flex-wrap items-center gap-3">
        <div className="flex gap-4 rounded-xl border border-white/10 px-3 py-2 text-[10px] font-bold uppercase">{[['Gross', g3(q?.grossWt || 0)], ['Net Wt', g3(q?.netWt || 0)], ['Stone', g3(q?.stoneWt || 0)]].map(([l, v]) => <span key={l}><span className="block text-white/50">{l}</span><span className="font-mono text-sm">{v}g</span></span>)}</div>
        <div className="flex gap-4 rounded-xl border border-white/10 px-3 py-2 text-[10px] font-bold uppercase">{[['Taxable', inr(q?.taxable || 0)], ['GST', inr(q?.gst || 0)], ['Discount', inr(q?.discount || 0)]].map(([l, v]) => <span key={l}><span className="block text-white/50">{l}</span><span className="font-mono text-sm">{v}</span></span>)}</div>
        {q && <span className="text-[10px] text-white/50">{q.intra ? 'CGST + SGST' : 'IGST'} · Round off {inr(q.roundOff)}</span>}
        <div className="ml-auto text-right"><span className="block text-[10px] font-bold uppercase text-white/50">Net Payable</span><span className="text-2xl font-bold font-mono">{inr(q?.total || 0)}</span></div>
      </div>
      {adding && <CustomerWizard initialName={adding.name} onClose={() => setAdding(null)} onSaved={(c) => { setAdding(null); setCustomer(c); }} />}
    </div>
  );
}

// ── Estimates queue ──────────────────────────────────────

function BillCard({ s, children }) {
  return (
    <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><Tag>{s.estimateNo}</Tag><Tag tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Tag></span><span className="text-[11px] text-gray-400"><Clock className="inline w-3 h-3" /> {time(s.createdAt)}</span></div>
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-bold text-gray-900 truncate uppercase">{s.customerName}</p><p className="text-[11px] text-gray-500">{s.customerPhone ? `${s.customerPhone} · ` : ''}By {s.salesman || s.createdBy || '—'}</p></div>
        <p className="text-right"><span className="block text-lg font-bold font-mono text-brand-600">{inr(s.total)}</span><span className="text-[10px] text-gray-400">(NET PAYABLE)</span></p></div>
      <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-2.5 text-[11px] grid grid-cols-2 gap-1"><span><b>{s.items}</b> items</span><span className="text-right font-mono">GW {g3(s.grossWt)}g · NW {g3(s.netWt)}g</span><span>Taxable {inr(s.taxable)}</span><span className="text-right">Tax {inr(s.cgst + s.sgst + s.igst)}</span></div>
      {children}
    </div>
  );
}
function useQueue(status) {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { api.get('/sales/bills', { params: { status, search: search || undefined, limit: 100 } }).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load'))); }, [status, search, reload]);
  return { q, setQ, data, error, again: () => setReload((n) => n + 1) };
}
const ask = (label) => { const r = window.prompt(label); return r === null ? null : r.trim(); };

export function EstimatesPage() {
  const go = useGo();
  const { q, setQ, data, error, again } = useQueue('ESTIMATE');
  const [view, setView] = useState(null);
  const [msg, setMsg] = useState(null);
  const act = async (fn, ok) => { setMsg(null); try { await fn(); setMsg({ tone: 'green', text: ok }); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not update') }); } };
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Clock} title="Estimates & Returns" badge="Active Queue" subtitle="Sale estimates waiting to be sent to the cash counter" onRefresh={again}>
        <Stat icon={Clock} label="Queue" value={`${data?.summary.count ?? 0} items`} tone="bg-indigo-50 text-indigo-600" /><Stat icon={Scale} label="Est. Weight" value={`${g3(data?.summary.netWt ?? 0)}g`} tone="bg-amber-50 text-amber-600" />
        <Stat icon={Wallet} label="Total Amount" value={inr(data?.summary.total ?? 0)} tone="bg-emerald-50 text-emerald-600" />
        <button onClick={() => go('sal-transactions-retail-pos', 'Retail POS', '/sales/retail-pos')} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 text-white text-xs font-bold"><Plus className="w-4 h-4" /> New Estimate</button>
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-3"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by estimate #, customer or phone…" className={IN} aria-label="Search estimates" /></div>
      {error && <Alert>{error}</Alert>}{msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!data ? <p className="text-sm text-gray-400">Loading…</p> : !rows.length ? <div className="bg-white rounded-2xl shadow-soft py-14 text-center text-sm text-gray-400"><FileText className="w-7 h-7 mx-auto mb-2 text-gray-300" />No estimates waiting{q ? ' for this search' : ''}.</div> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{rows.map((s) => (
          <BillCard key={s.id} s={s}>
            <button onClick={() => act(() => api.post(`/sales/bills/${s.id}/push`), `${s.estimateNo} sent to the cash counter.`)} className="flex items-center justify-center gap-1.5 h-10 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-bold"><ArrowRight className="w-4 h-4" /> Push to Cash Counter</button>
            <div className="grid grid-cols-4 gap-1.5">
              <button onClick={() => setView(s.id)} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-gray-200 text-[11px] font-semibold"><Eye className="w-3.5 h-3.5" /> View</button>
              <button onClick={() => go('sal-transactions-retail-pos', 'Retail POS', `/sales/retail-pos?edit=${s.id}`)} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-gray-200 text-[11px] font-semibold"><Pencil className="w-3.5 h-3.5" /> Edit</button>
              <button onClick={async () => printBill((await api.get(`/sales/bills/${s.id}`)).data)} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-gray-200 text-[11px] font-semibold"><Printer className="w-3.5 h-3.5" /> Print</button>
              <button onClick={() => { const r = ask(`Why cancel ${s.estimateNo}?`); if (r !== null) act(() => api.post(`/sales/bills/${s.id}/cancel`, { reason: r }), `${s.estimateNo} cancelled.`); }} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-red-200 text-red-600 text-[11px] font-semibold"><XCircle className="w-3.5 h-3.5" /> Cancel</button>
            </div>
          </BillCard>
        ))}</div>
      )}
      {view && <BillView id={view} onClose={() => setView(null)} />}
    </div>
  );
}

// ── Cash Counter ─────────────────────────────────────────

/**
 * Take payment for a bill or an advance. mode 'sale' allows credit (with a saved customer) and the customer's open advances;
 * mode 'advance' takes only cash, card, UPI, bank or cheque.
 */
function PayDialog({ bill, mode = 'sale', onClose, onDone }) {
  const methods = useList('/sales/payment-methods');
  const usable = methods.filter((m) => m.ready && (mode === 'sale' || m.type !== 'CREDIT') && !['CONVERT_TO_ADVANCE', 'CONVERT_TO_BALANCE'].includes(m.type));
  const openAdv = useList(mode === 'sale' && bill.customerId ? '/sales/advances' : null, { customerId: bill.customerId, status: 'OPEN' });
  const [rows, setRows] = useState([]);
  const [adv, setAdv] = useState({});
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const total = mode === 'sale' ? bill.total : bill.amount;
  useEffect(() => { if (usable.length && !rows.length) { const cash = usable.find((m) => m.type === 'CASH') || usable[0]; setRows([{ methodId: cash.id, amount: String(total), reference: '' }]); } }, [methods]); // eslint-disable-line react-hooks/exhaustive-deps
  const advTotal = Object.values(adv).reduce((s, v) => s + (Number(v) || 0), 0);
  const paid = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0) + advTotal;
  const left = Math.round((total - paid) * 100) / 100;
  const set = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const hasCredit = rows.some((r) => methods.find((m) => m.id === r.methodId)?.type === 'CREDIT');
  // Using an advance takes that amount off the first payment row
  const toggleAdv = (a, on) => {
    const amt = on ? Math.min(a.balance, Math.max(0, total - advTotal)) : 0;
    setAdv((x) => ({ ...x, [a.id]: on ? String(amt) : '' }));
    if (rows[0]) set(0, 'amount', String(Math.max(0, Math.round((Number(rows[0].amount || 0) - (on ? amt : -Number(adv[a.id] || 0))) * 100) / 100)));
  };
  const settle = async () => {
    setError('');
    if (left !== 0) return setError(left > 0 ? `${inr(left)} is still to be collected` : `Payments are ${inr(-left)} more than the ${mode === 'sale' ? 'bill' : 'advance'}`);
    setBusy(true);
    const payments = [...rows.filter((r) => Number(r.amount)), ...Object.entries(adv).filter(([, v]) => Number(v)).map(([advanceId, amount]) => ({ advanceId, amount }))];
    try {
      const { data } = mode === 'sale' ? await api.post(`/sales/bills/${bill.id}/settle`, { payments, dueDate: hasCredit ? dueDate || undefined : undefined }) : await api.post(`/sales/advances/${bill.id}/pay`, { payments });
      onDone(data);
    } catch (e) { setError(errText(e, 'Could not take the payment')); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col" role="dialog" aria-modal="true" aria-label="Take payment">
        <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-gray-100"><div><h2 className="text-lg font-bold text-gray-900">{mode === 'sale' ? 'Take Payment' : 'Receive Advance'}</h2><p className="text-xs text-gray-500">{mode === 'sale' ? bill.estimateNo : bill.advanceNo} · {bill.customerName}</p></div>
          <div className="text-right"><span className="block text-[10px] font-bold uppercase text-gray-400">{mode === 'sale' ? 'Bill total' : 'Advance'}</span><span className="text-xl font-bold font-mono text-brand-600">{inr(total)}</span></div></div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {error && <Alert>{error}</Alert>}
          {methods.some((m) => !m.ready) && <Alert tone="amber">Some payment methods have no ledger and cannot be used: {methods.filter((m) => !m.ready).map((m) => m.name).join(', ')}. Link ledgers in Master → Finance & Rates → Payment Method.</Alert>}
          {!methods.length && <Alert tone="amber">No payment methods yet. Add them in Master → Finance & Rates → Payment Method.</Alert>}
          {openAdv.length > 0 && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">Customer advances</p>
              {openAdv.map((a) => (
                <div key={a.id} className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={!!Number(adv[a.id])} onChange={(e) => toggleAdv(a, e.target.checked)} className="w-4 h-4 accent-violet-600" aria-label={`Use advance ${a.advanceNo}`} />
                  <span className="flex-1"><b className="font-mono">{a.advanceNo}</b> · {inr(a.balance)} left{a.expired && <span className="text-red-600"> · expired {a.expiresAt}</span>}</span>
                  <input value={adv[a.id] || ''} onChange={(e) => setAdv((x) => ({ ...x, [a.id]: e.target.value }))} inputMode="decimal" placeholder="0" className="w-28 h-8 rounded-md border border-gray-200 px-2 text-right font-mono" aria-label={`Amount from ${a.advanceNo}`} />
                </div>
              ))}
            </div>
          )}
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_9rem_8rem_2rem] gap-2 items-end">
              <label className="block"><span className={LB}>Method</span><select value={r.methodId} onChange={(e) => set(i, 'methodId', e.target.value)} className={IN}>{usable.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
              <label className="block"><span className={LB}>Amount ₹</span><input value={r.amount} onChange={(e) => set(i, 'amount', e.target.value)} inputMode="decimal" className={`${IN} text-right font-mono`} /></label>
              <label className="block"><span className={LB}>Ref / Txn #</span><input value={r.reference} onChange={(e) => set(i, 'reference', e.target.value)} className={IN} /></label>
              <button onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label="Remove payment" className="h-10 text-red-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <button onClick={() => setRows((rs) => [...rs, { methodId: usable[0]?.id || '', amount: left > 0 ? String(left) : '', reference: '' }])} className="flex items-center gap-1 text-xs font-bold text-brand-600"><Plus className="w-3.5 h-3.5" /> Split payment</button>
          {hasCredit && <label className="block"><span className={LB}>Credit due date</span><input type="date" value={dueDate} min={today()} onChange={(e) => setDueDate(e.target.value)} className={IN} /></label>}
          <div className={`flex justify-between rounded-xl px-4 py-3 text-sm font-semibold ${left === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}><span>{left === 0 ? 'Fully allocated' : left > 0 ? 'Still to collect' : 'Over by'}</span><span className="font-mono">{inr(Math.abs(left))}</span></div>
          <p className="text-[11px] text-gray-500">{mode === 'sale' ? 'Settling issues the GST tax invoice number, marks the items sold and posts the sale to accounts. It cannot be undone here; use a credit note for returns.' : 'The advance is held on the customer\'s account until it is used on a bill or refunded.'}</p>
        </div>
        <div className="flex justify-end gap-2 px-6 py-3 border-t border-gray-100"><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button>
          <button onClick={settle} disabled={busy || (!rows.length && !advTotal)} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {mode === 'sale' ? 'Settle & Invoice' : 'Receive Advance'}</button></div>
      </div>
    </div>
  );
}

export function CashCounterPage() {
  const [tab, setTab] = useState('');
  const { q, setQ, data, error, again: againBills } = useQueue('PENDING');
  const [adv, setAdv] = useState(null);
  const [reload, setReload] = useState(0);
  const [view, setView] = useState(null);
  const [paying, setPaying] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api.get('/sales/advances', { params: { status: 'PENDING', search: q.trim() || undefined, limit: 100 } }).then((r) => setAdv(r.data)).catch(() => setAdv({ data: [] })); }, [q, reload]);
  const again = () => { againBills(); setReload((n) => n + 1); };
  const bills = data?.data || [];
  const advances = adv?.data || [];
  const back = async (s) => { setMsg(null); try { await api.post(`/sales/bills/${s.id}/unpush`); setMsg({ tone: 'green', text: `${s.estimateNo} sent back to estimates.` }); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not update') }); } };
  const cancelAdv = async (a) => { const why = window.prompt(`Why cancel advance ${a.advanceNo}?`); if (why === null) return; try { await api.post(`/sales/advances/${a.id}/cancel`, { reason: why }); setMsg({ tone: 'green', text: `${a.advanceNo} cancelled.` }); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not cancel') }); } };
  const queue = (data?.summary.count ?? 0) + advances.length;
  const payable = (data?.summary.total ?? 0) + advances.reduce((s, a) => s + a.amount, 0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Banknote} title="Cash Counter" badge="Live Settlements" subtitle="Payments for bills sent from the POS and customer advances" onRefresh={again}>
        <Stat icon={Clock} label="Queue" value={`${queue} bills`} tone="bg-indigo-50 text-indigo-600" /><Stat icon={Scale} label="Net Weight" value={`${g3(data?.summary.netWt ?? 0)}g`} tone="bg-amber-50 text-amber-600" />
        <Stat icon={Wallet} label="Total Payable" value={inr(payable)} tone="bg-emerald-50 text-emerald-600" />
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by bill #, customer or phone…" className={`${IN} flex-1 min-w-[14rem]`} aria-label="Search bills" />
        <div className="flex gap-1 rounded-full bg-gray-100 p-1">{[['', 'All', queue], ['sales', 'Sales', bills.length], ['advances', 'Advances', advances.length]].map(([v, l, c]) => <button key={l} onClick={() => setTab(v)} aria-pressed={tab === v} className={`h-8 px-3 rounded-full text-xs font-semibold ${tab === v ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}>{l} <span className="text-[10px] text-gray-400">{c}</span></button>)}</div>
      </div>
      {error && <Alert>{error}</Alert>}
      {msg && <Alert tone={msg.tone}>{msg.text}{msg.bill && <button onClick={() => printBill(msg.bill)} className="ml-2 font-semibold underline">Print invoice</button>}</Alert>}
      {!data || !adv ? <p className="text-sm text-gray-400">Loading…</p> : !(tab !== 'advances' && bills.length) && !(tab !== 'sales' && advances.length) ? <div className="bg-white rounded-2xl shadow-soft py-14 text-center text-sm text-gray-400"><Banknote className="w-7 h-7 mx-auto mb-2 text-gray-300" />Nothing waiting at the counter.</div> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tab !== 'sales' && advances.map((a) => (
            <div key={a.id} className="bg-white rounded-2xl shadow-soft p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between"><span className="flex gap-1.5"><Tag>{a.advanceNo}</Tag><Tag tone="bg-violet-50 text-violet-700 border-violet-200">{a.kind === 'TOPUP' ? 'Top-up' : 'Advance'}</Tag></span><span className="text-[11px] text-gray-400"><Clock className="inline w-3 h-3" /> {time(a.createdAt)}</span></div>
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-bold text-gray-900 uppercase truncate">{a.customerName}</p><p className="text-[11px] text-gray-500">{a.customerPhone ? `${a.customerPhone} · ` : ''}By {a.salesman || '—'}</p></div><span className="text-lg font-bold font-mono text-brand-600">{inr(a.amount)}</span></div>
              <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-2.5 text-[11px] flex justify-between"><span className="font-bold uppercase text-violet-700">Customer Advance</span><span>{a.plan ? `${a.plan} · ${g3(a.bookedWt)}g ${a.purity || ''} @ ${inr(a.boardRate)}` : 'General Deposit'}</span></div>
              <button onClick={() => setPaying({ mode: 'advance', bill: a })} className="flex items-center justify-center gap-1.5 h-10 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"><Banknote className="w-4 h-4" /> Pay Now</button>
              <button onClick={() => cancelAdv(a)} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-red-200 text-red-600 text-[11px] font-semibold"><XCircle className="w-3.5 h-3.5" /> Cancel Advance</button>
            </div>
          ))}
          {tab !== 'advances' && bills.map((s) => (
            <BillCard key={s.id} s={s}>
              <button onClick={() => setPaying({ mode: 'sale', bill: s })} className="flex items-center justify-center gap-1.5 h-10 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"><Banknote className="w-4 h-4" /> Pay Now</button>
              <div className="grid grid-cols-2 gap-1.5"><button onClick={() => setView(s.id)} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-gray-200 text-[11px] font-semibold"><Eye className="w-3.5 h-3.5" /> View</button>
                <button onClick={() => back(s)} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-amber-200 text-amber-700 text-[11px] font-semibold"><Undo2 className="w-3.5 h-3.5" /> Back to Estimates</button></div>
            </BillCard>
          ))}
        </div>
      )}
      {view && <BillView id={view} onClose={() => setView(null)} />}
      {paying && <PayDialog bill={paying.bill} mode={paying.mode} onClose={() => setPaying(null)} onDone={(b) => {
        setPaying(null);
        setMsg(paying.mode === 'sale' ? { tone: 'green', text: `Invoice ${b.invoiceNo} issued for ${inr(b.total)}${b.balance ? `, ${inr(b.balance)} on credit` : ''}.`, bill: b } : { tone: 'green', text: `Advance ${b.advanceNo} received: ${inr(b.amount)}.` });
        again();
      }} />}
    </div>
  );
}

// ── Sales Dashboard ──────────────────────────────────────

export function SalesDashboardPage() {
  const branches = useBranches();
  const [branchId, setBranchId] = useState('');
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toLocaleDateString('en-CA'); });
  const [to, setTo] = useState(today());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => { api.get('/sales/dashboard', { params: { branchId: branchId || undefined, from, to } }).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load'))); }, [branchId, from, to, reload]);
  const Table = ({ icon: Icon, title, head, rows, foot }) => (
    <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
      <p className="flex items-center gap-2 px-4 py-3 text-xs font-bold uppercase tracking-wider text-gray-700 border-b border-gray-100"><span className="w-7 h-7 rounded-lg bg-gray-50 flex items-center justify-center"><Icon className="w-4 h-4 text-gray-500" /></span>{title}</p>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-gray-50/60"><tr>{head.map(([h, a]) => <th key={h} className={`px-4 py-2 text-[10px] font-bold uppercase text-gray-500 ${a ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
        <tbody>{!rows.length && <tr><td colSpan={head.length} className="px-4 py-8 text-center text-gray-400">No invoiced sales in this period</td></tr>}{rows}</tbody>{foot && rows.length > 0 && <tfoot className="bg-gray-50 font-bold">{foot}</tfoot>}</table></div>
    </div>
  );
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={TrendingUp} title="Sales Cockpit" subtitle="Invoiced sales, weight analytics and collections" onRefresh={() => setReload((n) => n + 1)}>
        <Stat icon={DollarSign} label="Revenue" value={inr(data?.revenue ?? 0)} tone="bg-emerald-50 text-emerald-600" /><Stat icon={FileText} label="Invoices" value={data?.bills ?? 0} tone="bg-indigo-50 text-indigo-600" />
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-4">
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700"><Filter className="w-3.5 h-3.5" /> Filter Parameters</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block"><span className={LB}>Branch</span><select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={IN}><option value="">All Branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="block"><span className={LB}>From Date</span><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={IN} /></label>
          <label className="block"><span className={LB}>To Date</span><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={IN} /></label>
        </div>
      </div>
      {error && <Alert>{error}</Alert>}
      {data && <>
        <Table icon={Boxes} title="Category Wise Sales" head={[['Category'], ['Pieces', 1], ['Sales Weight (g)', 1], ['Stone Weight (g)', 1], ['Total Amount', 1]]}
          rows={data.categories.map((c) => <tr key={c.category} className="border-t border-gray-50"><td className="px-4 py-2 font-semibold uppercase">{c.category}</td><td className="px-4 py-2 text-right font-mono">{c.pieces}</td><td className="px-4 py-2 text-right font-mono text-sky-700">{g3(c.netWt)}</td><td className="px-4 py-2 text-right font-mono">{g3(c.stoneWt)}</td><td className="px-4 py-2 text-right font-mono">{inr(c.total)}</td></tr>)}
          foot={<tr><td className="px-4 py-2">TOTAL</td><td className="px-4 py-2 text-right font-mono">{data.categoryTotal.pieces}</td><td className="px-4 py-2 text-right font-mono">{g3(data.categoryTotal.netWt)}</td><td className="px-4 py-2 text-right font-mono">{g3(data.categoryTotal.stoneWt)}</td><td className="px-4 py-2 text-right font-mono">{inr(data.categoryTotal.total)}</td></tr>} />
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Table icon={CreditCard} title="Payment Wise Collections" head={[['Method'], ['Payments', 1], ['Amount', 1]]}
            rows={data.payments.map((p) => <tr key={p.label} className="border-t border-gray-50"><td className="px-4 py-2 font-semibold">{p.label}{p.type === 'CREDIT' && <span className="ml-1 text-[10px] text-amber-600">(due)</span>}</td><td className="px-4 py-2 text-right font-mono">{p.count}</td><td className="px-4 py-2 text-right font-mono">{inr(p.total)}</td></tr>)} />
          <Table icon={UsersIcon} title="Salesman Wise Sales" head={[['Salesman'], ['Invoices', 1], ['Amount', 1]]}
            rows={data.salesmen.map((m) => <tr key={m.salesman} className="border-t border-gray-50"><td className="px-4 py-2 font-semibold">{m.salesman}</td><td className="px-4 py-2 text-right font-mono">{m.bills}</td><td className="px-4 py-2 text-right font-mono">{inr(m.total)}</td></tr>)} />
        </div>
      </>}
    </div>
  );
}
