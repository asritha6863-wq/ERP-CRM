import { useState, useEffect } from 'react';
import {
  HandCoins, Plus, X, Check, Loader2, ArrowLeft, ArrowRight, Printer, ArrowUpCircle, Undo2, XCircle, Scale, Wallet, CheckCircle2, IndianRupee, Search, Wallet as WalletIcon,
  Users, Clock, Eye, MessageCircle, History, User, ClipboardList,
} from 'lucide-react';
import api from '../../services/api.js';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';
import { Alert } from '../finance/financeUi.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { errText, IN, LB, inr, g3 } from '../inventory/skuKit.jsx';
import { CustomerPicker, CustomerWizard, Tag, useList } from './salesKit.jsx';
import { useBranches } from './SalesPages.jsx';

const today = () => new Date().toLocaleDateString('en-CA');
const dmy = (s) => (s ? s.split('-').reverse().join('/') : '—');
const SEL = IN.replace('w-full ', '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS_TONE = { PENDING: 'bg-amber-50 text-amber-700 border-amber-200', OPEN: 'bg-sky-50 text-sky-700 border-sky-200', CLOSED: 'bg-emerald-50 text-emerald-700 border-emerald-200', CANCELLED: 'bg-gray-100 text-gray-500 border-gray-200' };
const STATUS_LABEL = { PENDING: 'At counter', OPEN: 'Open', CLOSED: 'Settled', CANCELLED: 'Cancelled' };

function printReceipt(a) {
  const w = window.open('', '_blank', 'width=700,height=700');
  if (!w) return alert('Allow pop-ups to print');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(a.advanceNo)}</title><style>body{font:13px system-ui,Arial,sans-serif;margin:28px} h1{font-size:18px;margin:0} td{padding:4px 8px} .m{color:#666;font-size:11px}</style></head><body>
    <h1>ADVANCE RECEIPT</h1><div class="m">${esc(a.advanceNo)}${a.parentNo ? ` · top-up of ${esc(a.parentNo)}` : ''} · ${esc(dmy(a.date))} · ${esc(a.branch || '')}</div><br>
    <table><tr><td>Received from</td><td><b>${esc(a.customerName)}</b> ${esc(a.customerPhone || '')}</td></tr><tr><td>Amount</td><td><b>₹ ${Number(a.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b></td></tr>
    <tr><td>Plan</td><td>${a.plan ? `${esc(a.plan)} · ${g3(a.bookedWt)} g ${esc(a.purity || '')} booked at ₹${esc(a.boardRate)}/g` : 'General deposit'}</td></tr>${a.expiresAt ? `<tr><td>Valid till</td><td>${esc(dmy(a.expiresAt))}</td></tr>` : ''}
    <tr><td>Balance</td><td>₹ ${Number(a.balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td></tr></table>
    <p class="m">${a.status === 'PENDING' ? 'Not yet paid — this slip is not a receipt.' : 'This advance is adjusted against future purchases. No GST is charged on advances for goods.'}</p><br><br><div>Authorised signatory</div><script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

function Modal({ title, subtitle, onClose, children, footer, header }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-label={title}>
        {header || <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-gray-100"><div><h2 className="text-lg font-bold text-gray-900">{title}</h2>{subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}</div><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">{children}</div>
        {footer && <div className="flex items-center justify-between gap-2 px-6 py-3 border-t border-gray-100 bg-gray-50/60">{footer}</div>}
      </div>
    </div>
  );
}

// ── Customer Advance ─────────────────────────────────────

function NewAdvance({ branchId, onClose, onDone }) {
  const staff = useList('/users/staff');
  const plans = useList('/sales/advance-plans');
  const purities = useList('/sales/purities');
  const [step, setStep] = useState(0);
  const [customer, setCustomer] = useState(null);
  const [adding, setAdding] = useState(null);
  const [f, setF] = useState({ salesmanId: '', planId: '', purityId: '', bookedWt: '', amount: '', note: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setError(''); };
  const plan = plans.find((p) => p.id === f.planId);
  const next = () => { if (!customer) return setError('Choose the customer'); setError(''); setStep(1); };
  const save = async () => {
    setError(''); setBusy(true);
    try { const { data } = await api.post('/sales/advances', { ...f, branchId, customerId: customer.id }); onDone(data); }
    catch (e) { setError(errText(e, 'Could not save the advance')); setBusy(false); }
  };
  return (
    <Modal title="New Customer Advance" onClose={onClose}
      header={<div className="bg-brand-500 text-white px-6 py-4 flex items-start justify-between"><div><h2 className="text-lg font-bold uppercase">New Customer Advance</h2><p className="text-[11px] font-semibold uppercase text-white/80">Step {step + 1} of 2: {step === 0 ? 'Customer & basic details' : 'Plan & amount'}</p></div><button onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button></div>}
      footer={<>
        <button onClick={step === 0 ? onClose : () => setStep(0)} className="flex items-center gap-1 h-10 px-3 text-xs font-bold uppercase text-gray-500"><ArrowLeft className="w-4 h-4" /> {step === 0 ? 'Cancel' : 'Back'}</button>
        {step === 0 ? <button onClick={next} className="flex items-center gap-1.5 h-10 px-6 rounded-full bg-brand-500 text-white text-xs font-bold uppercase">Continue <ArrowRight className="w-4 h-4" /></button>
          : <button onClick={save} disabled={busy || !f.amount} className="flex items-center gap-1.5 h-10 px-6 rounded-full bg-brand-500 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Send to Cash Counter</button>}
      </>}>
      <div className="h-1 rounded-full bg-gray-100 -mt-1 mb-2"><div className={`h-1 rounded-full bg-brand-500 ${step === 0 ? 'w-1/2' : 'w-full'}`} /></div>
      {error && <Alert>{error}</Alert>}
      {step === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-gray-100 bg-gray-50/50 p-4 space-y-3"><p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 border-b border-gray-100 pb-1"><User className="inline w-3.5 h-3.5" /> Customer Identity</p>
            <span className={`${LB} flex justify-between`}>Select Customer <button onClick={() => setAdding({ name: '' })} className="text-brand-600 normal-case">+ New Customer</button></span>
            <CustomerPicker value={customer} onPick={setCustomer} onNew={(name) => setAdding({ name })} placeholder="Choose a customer…" /></div>
          <div className="rounded-2xl border border-gray-100 bg-gray-50/50 p-4 space-y-3"><p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 border-b border-gray-100 pb-1"><ClipboardList className="inline w-3.5 h-3.5" /> Basic Details</p>
            <label className="block"><span className={LB}>Sales Man</span><select value={f.salesmanId} onChange={set('salesmanId')} className={IN}><option value="">Choose a salesman…</option>{staff.filter((u) => u.isActive).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="block"><span className={LB}>Advance Date</span><input value={new Date().toLocaleDateString('en-GB')} disabled className={IN} /></label></div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-gray-600">Customer: <b>{customer.name}</b> · {customer.phone}</p>
          <label className="block"><span className={LB}>Advance Plan</span><select value={f.planId} onChange={set('planId')} className={IN}><option value="">General deposit (no booking)</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {Number(p.advanceFrom)}–{Number(p.advanceTo)}% · {p.days} days</option>)}</select></label>
          {plan && <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className={LB}>Purity Booked</span><select value={f.purityId} onChange={set('purityId')} className={IN}><option value="">Select purity</option>{purities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="block"><span className={LB}>Booked Weight (g)</span><input value={f.bookedWt} onChange={set('bookedWt')} inputMode="decimal" placeholder="0.000" className={`${IN} text-right font-mono`} /></label>
            <p className="col-span-2 text-[11px] text-gray-500">The weight is booked at today's board rate for the purity. The amount must be {Number(plan.advanceFrom)}–{Number(plan.advanceTo)}% of its value; the booking is valid for {plan.days} days.</p>
          </div>}
          <label className="block"><span className={LB}>Advance Amount ₹ *</span><input value={f.amount} onChange={set('amount')} inputMode="decimal" placeholder="0.00" className={`${IN} text-right font-mono text-lg`} /></label>
          <label className="block"><span className={LB}>Note</span><input value={f.note} onChange={set('note')} className={IN} placeholder="Optional" /></label>
          <p className="text-[11px] text-gray-500">The advance goes to the Cash Counter, where it is paid. It is then held on the customer's account and can be used on their bills.</p>
        </div>
      )}
      {adding && <CustomerWizard initialName={adding.name} onClose={() => setAdding(null)} onSaved={(c) => { setAdding(null); setCustomer(c); }} />}
    </Modal>
  );
}

function MoneyDialog({ title, subtitle, max, cta, onClose, onSubmit }) {
  const methods = useList('/sales/payment-methods');
  const usable = methods.filter((m) => m.ready && ['CASH', 'CARD', 'UPI', 'BANK', 'CHEQUE'].includes(m.type));
  const [methodId, setMethodId] = useState('');
  const [amount, setAmount] = useState(max ? String(max) : '');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!methodId && usable.length) setMethodId(usable[0].id); }, [usable, methodId]);
  const go = async () => { setError(''); setBusy(true); try { await onSubmit({ methodId, amount, reference }); } catch (e) { setError(errText(e, 'Could not save')); setBusy(false); } };
  return (
    <Modal title={title} subtitle={subtitle} onClose={onClose} footer={<><span /><span className="flex gap-2"><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button>
      <button onClick={go} disabled={busy || !Number(amount) || !methodId} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {cta}</button></span></>}>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block"><span className={LB}>Method</span><select value={methodId} onChange={(e) => setMethodId(e.target.value)} className={IN}>{usable.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label className="block"><span className={LB}>Amount ₹</span><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={`${IN} text-right font-mono`} /></label>
        <label className="block"><span className={LB}>Ref / Txn #</span><input value={reference} onChange={(e) => setReference(e.target.value)} className={IN} /></label>
      </div>
      {max ? <p className="text-[11px] text-gray-500">Up to {inr(max)}.</p> : null}
    </Modal>
  );
}

export function CustomerAdvancePage() {
  const branches = useBranches();
  const { branchId: globalBranch } = useGlobalFilter();
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState(() => { const d = new Date(); d.setMonth(0, 1); return d.toLocaleDateString('en-CA'); });
  const [to, setTo] = useState(today());
  const [planId, setPlanId] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [msg, setMsg] = useState(null);
  const [adding, setAdding] = useState(false);
  const [topping, setTopping] = useState(null);
  const [repaying, setRepaying] = useState(null);
  const plans = useList('/sales/advance-plans');
  useEffect(() => { if (!branchId && branches.length) setBranchId(globalBranch && branches.some((b) => b.id === globalBranch) ? globalBranch : branches[0].id); }, [branches, globalBranch, branchId]);
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { api.get('/sales/advances', { params: { status: status || undefined, branchId: branchId || undefined, planId: planId || undefined, from, to, search: search || undefined, page } })
    .then((r) => setData(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load') })); }, [status, branchId, planId, from, to, search, page, reload]);
  const again = () => setReload((n) => n + 1);
  const cancel = async (a) => { const why = window.prompt(`Why cancel ${a.advanceNo}?`); if (why === null) return; try { await api.post(`/sales/advances/${a.id}/cancel`, { reason: why }); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not cancel') }); } };
  const s = data?.summary;
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-10 h-10 rounded-xl bg-gray-900 text-white flex items-center justify-center"><HandCoins className="w-5 h-5" /></span>
        <div className="mr-auto"><div className="flex items-center gap-2"><h1 className="text-lg font-bold text-gray-900">Customer Advance</h1><Tag>Bookings & Vouchers</Tag></div><p className="text-xs text-gray-500">Booking advances, rate fixing and refunds</p></div>
        <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setPage(1); }} className={`${SEL} w-64`} aria-label="Branch">{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <button onClick={() => setAdding(true)} disabled={!branchId} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 text-white text-xs font-bold disabled:opacity-40"><Plus className="w-4 h-4" /> New Advance</button>
      </div>
      <div className="flex flex-wrap gap-2">{[['', 'All Advances', s?.all], ['PENDING', 'At Counter', s?.pending], ['OPEN', 'Open', s?.open], ['CLOSED', 'Settled / Closed', s?.closed], ['CANCELLED', 'Cancelled', s?.cancelled]].map(([v, l, c]) => (
        <button key={l} onClick={() => { setStatus(v); setPage(1); }} aria-pressed={status === v} className={`h-9 px-4 rounded-full border text-xs font-semibold ${status === v ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-200 text-gray-600'}`}>{l} <span className={`ml-1 rounded-full px-1.5 text-[10px] ${status === v ? 'bg-brand-500' : 'bg-gray-100'}`}>{c ?? 0}</span></button>))}</div>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer, mobile or advance #…" className={`${IN} pl-9`} aria-label="Search advances" /></div>
        <label className="flex items-center gap-1 text-[10px] font-bold uppercase text-gray-400">From <input type="date" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={`${SEL} w-40`} /></label>
        <label className="flex items-center gap-1 text-[10px] font-bold uppercase text-gray-400">To <input type="date" value={to} min={from} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={`${SEL} w-40`} /></label>
        <select value={planId} onChange={(e) => { setPlanId(e.target.value); setPage(1); }} className={`${SEL} w-48`} aria-label="Plan"><option value="">All Plans</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['Booked Weight', `${g3(s?.bookedWt ?? 0)} g`, Scale, 'bg-gray-50 text-gray-600'], ['Total Advances', inr(s?.advances ?? 0), IndianRupee, 'bg-sky-50 text-sky-600', `From ${s?.receipts ?? 0} receipts`],
        ['Total Settled', inr(s?.settled ?? 0), CheckCircle2, 'bg-emerald-50 text-emerald-600', 'Used on bills or refunded'], ['Outstanding Balance', inr(s?.balance ?? 0), Wallet, 'bg-amber-50 text-amber-600', 'Held for customers']].map(([l, v, I, t, h]) => (
        <div key={l} className="bg-white rounded-2xl shadow-soft p-4 flex items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{l}</p><p className="text-xl font-bold font-mono text-gray-900">{v}</p>{h && <p className="text-[10px] text-gray-400">{h}</p>}</div><span className={`w-9 h-9 rounded-xl flex items-center justify-center ${t}`}><I className="w-4 h-4" /></span></div>))}</div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Advance Details', 'Customer Info', 'Booking Plan', 'Weight', 'Board Rate', 'Advance Amount', 'Settled Amount', 'Balance Amount', 'Status', 'Actions'].map((h) => <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold uppercase text-gray-500 whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={10} className="py-10 text-center text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={10} className="py-12 text-center text-gray-400">No advances in this period.</td></tr>}
            {rows.map((a) => (
              <tr key={a.id} className={`border-b border-gray-50 ${a.status === 'CANCELLED' ? 'opacity-50' : ''}`}>
                <td className="px-3 py-2.5"><span className="flex items-center gap-1 whitespace-nowrap"><b className="font-mono">{a.advanceNo}</b><Tag tone={a.kind === 'TOPUP' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : undefined}>{a.kind === 'TOPUP' ? 'Top-up' : 'Initial'}</Tag></span>
                  {a.parentNo && <span className="block text-[10px] text-gray-400">Parent: {a.parentNo}</span>}<span className="block text-[10px] text-gray-500">{dmy(a.date)}{a.expiresAt ? ` · Exp ${dmy(a.expiresAt)}` : ''}{a.expired && <b className="text-red-600"> · expired</b>}</span></td>
                <td className="px-3 py-2.5"><b className="uppercase">{a.customerName}</b><span className="block text-[10px] text-gray-400">{a.customerPhone}</span></td>
                <td className="px-3 py-2.5">{a.plan ? <Tag tone="bg-emerald-50 text-emerald-700 border-emerald-200">{a.plan}</Tag> : <span className="text-gray-400">General deposit</span>}</td>
                <td className="px-3 py-2.5 font-mono whitespace-nowrap">{a.bookedWt ? `${g3(a.bookedWt)} g` : '—'}{a.actualWt ? <span className="block text-[10px] text-gray-400">Act: {g3(a.actualWt)} g</span> : null}</td>
                <td className="px-3 py-2.5 font-mono">{a.boardRate ? inr(a.boardRate) : '—'}</td><td className="px-3 py-2.5 font-mono font-bold">{inr(a.amount)}</td><td className="px-3 py-2.5 font-mono">{inr(a.settled)}</td>
                <td className="px-3 py-2.5 font-mono font-bold text-brand-600">{inr(a.balance)}</td><td className="px-3 py-2.5"><Tag tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Tag></td>
                <td className="px-3 py-2.5"><span className="flex flex-wrap gap-1">
                  <button onClick={() => printReceipt(a)} aria-label={`Print ${a.advanceNo}`} title="Print receipt" className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center"><Printer className="w-3.5 h-3.5" /></button>
                  {a.status === 'OPEN' && !a.parentId && <button onClick={() => setTopping(a)} className="flex items-center gap-1 h-8 px-2 rounded-lg bg-indigo-600 text-white text-[10px] font-bold"><ArrowUpCircle className="w-3.5 h-3.5" /> TOP-UP</button>}
                  {a.status === 'OPEN' && a.balance > 0 && <button onClick={() => setRepaying(a)} className="flex items-center gap-1 h-8 px-2 rounded-lg bg-emerald-600 text-white text-[10px] font-bold"><Undo2 className="w-3.5 h-3.5" /> REPAY</button>}
                  {a.status === 'PENDING' && <button onClick={() => cancel(a)} aria-label={`Cancel ${a.advanceNo}`} title="Cancel" className="w-8 h-8 rounded-lg border border-red-200 text-red-500 flex items-center justify-center"><XCircle className="w-3.5 h-3.5" /></button>}
                </span></td>
              </tr>
            ))}
          </tbody></table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>
      {adding && <NewAdvance branchId={branchId} onClose={() => setAdding(false)} onDone={(a) => { setAdding(false); setMsg({ tone: 'green', text: `${a.advanceNo} for ${inr(a.amount)} sent to the cash counter.` }); again(); }} />}
      {topping && <MoneyTopUp a={topping} onClose={() => setTopping(null)} onDone={(a) => { setTopping(null); setMsg({ tone: 'green', text: `Top-up ${a.advanceNo} for ${inr(a.amount)} sent to the cash counter.` }); again(); }} />}
      {repaying && <MoneyDialog title={`Refund ${repaying.advanceNo}`} subtitle={`${repaying.customerName} · ${inr(repaying.balance)} left`} max={repaying.balance} cta="Refund"
        onClose={() => setRepaying(null)} onSubmit={async (p) => { const { data: a } = await api.post(`/sales/advances/${repaying.id}/refund`, { payments: [p] }); setRepaying(null); setMsg({ tone: 'green', text: `${inr(Number(p.amount))} refunded on ${a.advanceNo}.` }); again(); }} />}
    </div>
  );
}

function MoneyTopUp({ a, onClose, onDone }) {
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => { setError(''); setBusy(true); try { onDone((await api.post(`/sales/advances/${a.id}/topup`, { amount })).data); } catch (e) { setError(errText(e, 'Could not save')); setBusy(false); } };
  return (
    <Modal title={`Top-up ${a.advanceNo}`} subtitle={`${a.customerName} · ${a.plan || 'General deposit'}`} onClose={onClose}
      footer={<><span /><span className="flex gap-2"><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button><button onClick={go} disabled={busy || !Number(amount)} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-indigo-600 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpCircle className="w-4 h-4" />} Send to Cash Counter</button></span></>}>
      {error && <Alert>{error}</Alert>}
      <label className="block"><span className={LB}>Top-up amount ₹</span><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={`${IN} text-right font-mono text-lg`} /></label>
      <p className="text-[11px] text-gray-500">The top-up keeps the booking's rate and validity. It is paid at the Cash Counter like the first advance.</p>
    </Modal>
  );
}

// ── Credit Management ────────────────────────────────────

const remind = (d) => {
  const phone = (d.customerPhone || '').replace(/\D/g, '');
  const msg = `Dear ${d.customerName}, a balance of ${inr(d.outstanding)} is due on ${d.invoices} invoice${d.invoices > 1 ? 's' : ''}${d.nextDue ? `, the next by ${dmy(d.nextDue)}` : ''}. Kindly settle at your earliest convenience. Thank you.`;
  window.open(`https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
};

function DuesDialog({ d, settle, onClose, onDone }) {
  const [rows, setRows] = useState(null);
  const methods = useList(settle ? '/sales/payment-methods' : null);
  const usable = methods.filter((m) => m.ready && ['CASH', 'CARD', 'UPI', 'BANK', 'CHEQUE'].includes(m.type));
  const [methodId, setMethodId] = useState('');
  const [amount, setAmount] = useState(String(d.outstanding));
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/sales/credit/dues/${d.customerId}`).then((r) => setRows(r.data)).catch((e) => setError(errText(e, 'Could not load'))); }, [d.customerId]);
  useEffect(() => { if (!methodId && usable.length) setMethodId(usable[0].id); }, [usable, methodId]);
  // Oldest invoices are paid first
  let left = Math.round((Number(amount) || 0) * 100);
  const plan = (rows || []).map((r) => { const take = Math.min(left, Math.round(r.balance * 100)); left -= take; return { ...r, applied: take / 100 }; });
  const go = async () => { setError(''); setBusy(true); try { onDone((await api.post('/sales/credit/settlements', { customerId: d.customerId, methodId, amount, reference })).data); } catch (e) { setError(errText(e, 'Could not settle')); setBusy(false); } };
  return (
    <Modal title={settle ? `Settle — ${d.customerName}` : d.customerName} subtitle={`${d.customerPhone || ''} · ${inr(d.outstanding)} outstanding`} onClose={onClose}
      footer={settle ? <><span className="text-xs text-gray-500">Receipt is posted to accounts</span><span className="flex gap-2"><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button>
        <button onClick={go} disabled={busy || !Number(amount) || !methodId} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Record Payment</button></span></> : null}>
      {error && <Alert>{error}</Alert>}
      {settle && <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block"><span className={LB}>Method</span><select value={methodId} onChange={(e) => setMethodId(e.target.value)} className={IN}>{usable.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label className="block"><span className={LB}>Amount ₹</span><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={`${IN} text-right font-mono`} /></label>
        <label className="block"><span className={LB}>Ref / Txn #</span><input value={reference} onChange={(e) => setReference(e.target.value)} className={IN} /></label>
      </div>}
      <table className="w-full text-xs"><thead><tr>{['Invoice', 'Date', 'Due Date', 'Total', 'Balance', ...(settle ? ['Applied'] : [])].map((h) => <th key={h} className="py-1.5 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
        <tbody>{!rows ? <tr><td colSpan={6} className="py-6 text-center text-gray-400">Loading…</td></tr> : plan.map((r) => <tr key={r.id} className="border-t border-gray-50"><td className="py-2 font-mono font-semibold">{r.invoiceNo}</td><td className="py-2">{dmy(r.date)}</td>
          <td className="py-2">{dmy(r.dueDate)}{r.overdueDays > 0 && <span className="block text-[10px] text-red-600">Overdue by {r.overdueDays}d</span>}</td><td className="py-2 font-mono">{inr(r.total)}</td><td className="py-2 font-mono text-red-600">{inr(r.balance)}</td>
          {settle && <td className="py-2 font-mono text-emerald-700">{r.applied ? inr(r.applied) : '—'}</td>}</tr>)}</tbody></table>
    </Modal>
  );
}

export function CreditManagementPage() {
  const branches = useBranches();
  const staff = useList('/users/staff');
  const [tab, setTab] = useState('debtors');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [salesmanId, setSalesmanId] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [hist, setHist] = useState(null);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { api.get('/sales/credit/debtors', { params: { search: search || undefined, branchId: branchId || undefined, salesmanId: salesmanId || undefined, overdue: overdue ? 'true' : undefined, page } }).then((r) => setData(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load') })); }, [search, branchId, salesmanId, overdue, page, reload]);
  useEffect(() => { api.get('/sales/credit/settlements', { params: { branchId: branchId || undefined } }).then((r) => setHist(r.data)).catch(() => setHist({ data: [], total: 0 })); }, [branchId, reload]);
  const s = data?.summary;
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-gray-900 text-white flex items-center justify-center"><IndianRupee className="w-5 h-5" /></span>
        <div className="mr-auto"><div className="flex items-center gap-2"><h1 className="text-lg font-bold text-gray-900">Credit Management</h1><Tag>Debtors & Settlements</Tag></div><p className="text-xs text-gray-500">Track customer dues and record settlements</p></div>
        <button onClick={() => setReload((n) => n + 1)} className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold">Refresh</button></div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{[['Total Outstanding', inr(s?.outstanding ?? 0), 'Total receivable dues', WalletIcon, 'bg-red-50 text-red-500', 'text-gray-900'], ['Active Debtors', `${s?.debtors ?? 0} Customers`, 'Accounts with pending credit', Users, 'bg-sky-50 text-sky-600', 'text-gray-900'],
        ['Overdue Invoices', `${s?.overdueInvoices ?? 0} Invoices`, 'Past payment due date', Clock, 'bg-amber-50 text-amber-600', 'text-gray-900']].map(([l, v, h, I, t, c]) => (
        <div key={l} className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3"><span className={`w-11 h-11 rounded-xl flex items-center justify-center ${t}`}><I className="w-5 h-5" /></span><div><p className="text-[10px] font-bold uppercase text-gray-400">{l}</p><p className={`text-xl font-bold font-mono ${c}`}>{v}</p><p className="text-[10px] text-gray-400">{h}</p></div></div>))}</div>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer by name, phone or invoice…" className={`${IN} pl-9`} aria-label="Search debtors" /></div>
        <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setPage(1); }} className={`${SEL} w-48`} aria-label="Branch"><option value="">All Branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <select value={salesmanId} onChange={(e) => { setSalesmanId(e.target.value); setPage(1); }} className={`${SEL} w-48`} aria-label="Care of staff"><option value="">Filter by care of staff…</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        <label className="flex items-center gap-1.5 h-10 px-3 rounded-lg border border-gray-200 text-xs font-semibold cursor-pointer"><input type="checkbox" checked={overdue} onChange={(e) => { setOverdue(e.target.checked); setPage(1); }} className="accent-brand-500" /> Overdue only</label>
      </div>
      <div className="flex gap-2">{[['debtors', 'Outstanding Debtors', s?.debtors, Users], ['history', 'Settlement History', hist?.total, History]].map(([v, l, c, I]) => <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} className={`flex items-center gap-1.5 h-9 px-4 rounded-full border text-xs font-semibold ${tab === v ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-200 text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l} <span className="text-[10px] opacity-70">{c ?? 0}</span></button>)}</div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {tab === 'debtors' ? (
        <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
          <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Customer Details', 'Invoices & Care Of', 'Next Due Date', 'Total Outstanding', 'Actions'].map((h, i) => <th key={h} className={`px-4 py-2.5 text-[10px] font-bold uppercase text-gray-500 ${i === 3 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
            <tbody>
              {!data && <tr><td colSpan={5} className="py-10 text-center text-gray-400">Loading…</td></tr>}
              {data && !rows.length && <tr><td colSpan={5} className="py-12 text-center text-gray-400">No customers owe anything{search ? ' for this search' : ''}.</td></tr>}
              {rows.map((d) => (
                <tr key={d.customerId || d.customerName} className="border-b border-gray-50">
                  <td className="px-4 py-3"><span className="flex items-center gap-2.5"><span className="w-8 h-8 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-[11px] font-bold">{d.customerName.slice(0, 2).toUpperCase()}</span><span><b className="uppercase">{d.customerName}</b><span className="block text-[10px] text-gray-400">{d.customerPhone}</span></span></span></td>
                  <td className="px-4 py-3"><Tag tone="bg-amber-50 text-amber-700 border-amber-200">{d.invoices} invoice{d.invoices > 1 ? 's' : ''}</Tag>{d.careOf.length > 0 && <span className="block mt-1 text-[10px] text-gray-500">Care of: {d.careOf.join(', ')}</span>}</td>
                  <td className="px-4 py-3">{d.nextDue ? <><b>{dmy(d.nextDue)}</b>{d.overdueDays > 0 && <span className="block text-[10px] font-semibold text-red-600">Overdue by {d.overdueDays}d</span>}</> : <span className="text-gray-400">No due date set</span>}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-red-600">{inr(d.outstanding)}</td>
                  <td className="px-4 py-3"><span className="flex justify-end gap-1.5">
                    <button onClick={() => setOpen({ d, settle: false })} className="flex items-center gap-1 h-8 px-3 rounded-lg border border-gray-200 font-semibold"><Eye className="w-3.5 h-3.5" /> Details</button>
                    {d.customerId && <button onClick={() => setOpen({ d, settle: true })} className="flex items-center gap-1 h-8 px-3 rounded-lg bg-gray-900 text-white font-semibold"><IndianRupee className="w-3.5 h-3.5" /> Settle</button>}
                    {d.customerPhone && <button onClick={() => remind(d)} className="flex items-center gap-1 h-8 px-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold"><MessageCircle className="w-3.5 h-3.5" /> WhatsApp</button>}
                  </span></td>
                </tr>
              ))}
            </tbody></table>
          {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
          <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Settlement #', 'Date', 'Customer', 'Method', 'Invoices', 'Amount', 'By'].map((h) => <th key={h} className="px-4 py-2.5 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
            <tbody>{!hist?.data.length && <tr><td colSpan={7} className="py-12 text-center text-gray-400">No settlements yet.</td></tr>}
              {hist?.data.map((x) => <tr key={x.id} className="border-b border-gray-50"><td className="px-4 py-2.5 font-mono font-bold">{x.settlementNo}</td><td className="px-4 py-2.5">{dmy(x.date)}</td><td className="px-4 py-2.5 uppercase font-semibold">{x.customerName}</td>
                <td className="px-4 py-2.5">{x.method}{x.reference ? <span className="block text-[10px] text-gray-400">{x.reference}</span> : null}</td><td className="px-4 py-2.5 font-mono text-[10px]">{x.allocations.map((a) => `${a.invoiceNo} (${inr(a.amount)})`).join(', ')}</td>
                <td className="px-4 py-2.5 font-mono font-bold text-emerald-700">{inr(x.amount)}</td><td className="px-4 py-2.5">{x.by || '—'}</td></tr>)}</tbody></table>
        </div>
      )}
      {open && <DuesDialog d={open.d} settle={open.settle} onClose={() => setOpen(null)} onDone={(x) => { setOpen(null); setMsg({ tone: 'green', text: `${x.settlementNo}: ${inr(x.amount)} received from ${x.customerName}.` }); setReload((n) => n + 1); }} />}
    </div>
  );
}
