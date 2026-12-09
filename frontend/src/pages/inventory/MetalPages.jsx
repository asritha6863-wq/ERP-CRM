import { useState, useEffect, useCallback } from 'react';
import {
  ArrowDownLeft, BadgeCheck, IndianRupee, Hammer, Flame, Boxes, Plus, History, Trash2, Save, Clock, CheckCircle2, XCircle, Coins, Scale, TrendingDown, Percent,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert, useFinanceMeta, useAccounts, today, fmtDate, INPUT, LABEL } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { Header, Tabs, Stat, Chips, StatusChip, useLookups, money, g3, num } from './ProcurementPages.jsx';
import { Picker } from './StockPages.jsx';

const errText = (e, f) => e.response?.data?.error || f;
const CELL = 'h-8 w-full min-w-[4.5rem] rounded-md border border-gray-200 px-2 text-right text-xs font-mono focus:outline-none focus:border-brand-300';
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;
const pureOf = (net, touch) => r3(num(net) * num(touch) / 100);
const METAL = { OLD_GOLD: 'Old Gold', FINE_GOLD: 'Fine Gold' };
const PROCESS = { MAKING: 'Making', REPAIR: 'Repair', POLISHING: 'Polishing', STONE_SETTING: 'Stone Setting', PLATING: 'Plating', OTHER: 'Other' };
const TONE = { APPROVED: 'bg-emerald-50 text-emerald-700', REJECTED: 'bg-red-50 text-red-600', POSTED: 'bg-emerald-50 text-emerald-700', ISSUED: 'bg-amber-50 text-amber-700' };
const Chip = ({ s }) => (TONE[s] ? <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${TONE[s]}`}>{s}</span> : <StatusChip s={s} />);
const netOf = (l) => (l.netWt !== '' && l.netWt !== undefined ? num(l.netWt) : Math.max(0, num(l.grossWt) - num(l.stoneWt)));
let k = 0;

function useBranch() {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  useEffect(() => { if (!branchId && meta.branches.length) setBranchId(meta.branches[0].id); }, [meta.branches]); // eslint-disable-line react-hooks/exhaustive-deps
  return [meta.branches, branchId, setBranchId];
}
const BranchSelect = ({ branches, value, onChange }) => (
  <label><span className={LABEL}>Branch</span><select value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
);
const DateField = ({ label, value, onChange, future }) => (
  <label><span className={LABEL}>{label}</span><input type="date" value={value} max={future ? undefined : today()} onChange={(e) => onChange(e.target.value)} className={INPUT} /></label>
);

/** Old gold and fine gold held at a branch */
function PoolCards({ branchId, reload }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { if (branchId) api.get('/inventory/metal-pool', { params: { branchId } }).then((r) => setRows(r.data)).catch(() => setRows([])); }, [branchId, reload]);
  const of = (m) => rows?.find((r) => r.metal === m);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {['OLD_GOLD', 'FINE_GOLD'].map((m) => (
        <Stat key={m} label={`${METAL[m]} in hand · gross / pure`} icon={m === 'OLD_GOLD' ? Coins : Scale} tone={m === 'OLD_GOLD' ? 'bg-amber-50 text-amber-700' : 'bg-brand-50 text-brand-600'}
          value={rows ? `${g3(of(m)?.grossWt)} g / ${g3(of(m)?.pureWt)} g` : '…'} />
      ))}
    </div>
  );
}

function PaymentFields({ value, onChange, credit }) {
  const cash = useAccounts('CASH_IN_HAND');
  const bank = useAccounts('BANK_ACCOUNTS');
  const list = value.paymentMethod === 'CASH' ? cash : bank;
  return (
    <>
      <label><span className={LABEL}>Payment</span>
        <select value={value.paymentMethod} onChange={(e) => onChange({ paymentMethod: e.target.value, paymentAccountId: '' })} className={INPUT}>
          {credit && <option value="CREDIT">Credit</option>}<option value="CASH">Cash</option><option value="BANK">Bank</option>
        </select>
      </label>
      {value.paymentMethod !== 'CREDIT' && (
        <label><span className={LABEL}>{value.paymentMethod === 'CASH' ? 'Cash account' : 'Bank account'} *</span>
          <select value={value.paymentAccountId} onChange={(e) => onChange({ ...value, paymentAccountId: e.target.value })} className={INPUT}>
            <option value="">Choose…</option>{list.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      )}
    </>
  );
}

const Card = ({ title, children, right }) => (
  <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
    <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold uppercase tracking-wider text-gray-800">{title}</p>{right}</div>
    {children}
  </div>
);
const Th = ({ children, right }) => <th className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const Td = ({ children, right, mono, className = '' }) => <td className={`px-3 py-2.5 text-xs text-gray-700 ${right ? 'text-right' : ''} ${mono ? 'font-mono' : ''} ${className}`}>{children}</td>;
const Empty = ({ cols, children }) => <tr><td colSpan={cols} className="px-4 py-10 text-center text-sm text-gray-400">{children}</td></tr>;

/** Paged list loader shared by the history tables */
function useList(url, params, reload) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const key = JSON.stringify(params);
  useEffect(() => { setPage(1); }, [key]);
  useEffect(() => { api.get(url, { params: { ...JSON.parse(key), page } }).then((r) => setData(r.data)).catch(() => setData({ data: [], total: 0, pages: 1 })); }, [url, key, page, reload, refresh]);
  return { data, page, setPage, again: useCallback(() => setRefresh((n) => n + 1), []) };
}
const Pager = ({ list }) => (list.data?.pages > 1 ? <div className="px-4 py-3 border-t border-gray-100"><Pagination page={list.page} pages={list.data.pages} total={list.data.total} limit={25} onPage={list.setPage} /></div> : null);

// ── Old gold purchase ────────────────────────────────────

const OG_LINE = () => ({ key: ++k, description: '', purityId: '', qty: '1', grossWt: '', stoneWt: '', netWt: '', touch: '', rate: '' });

export function OldGoldPurchasePage() {
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={ArrowDownLeft} title="Old Gold Purchase" badge="Customer Buy-back" subtitle="Buy old gold from customers by touch and pure weight. Entries wait for approval before they reach stock and accounts."
        newLabel="New Purchase" onNew={() => setTab('new')} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', 'New Purchase', Plus], ['history', 'Purchase History', History]]} />
      {tab === 'new' ? <OldGoldForm onSaved={() => setReload((n) => n + 1)} /> : <PurchaseList reload={reload} statuses="" cancel />}
    </div>
  );
}

function OldGoldForm({ onSaved }) {
  const [branches, branchId, setBranchId] = useBranch();
  const { purities } = useLookups();
  const [date, setDate] = useState(today());
  const [cust, setCust] = useState({ customerId: '', customerName: '', customerPhone: '', idProof: '' });
  const [pay, setPay] = useState({ paymentMethod: 'CASH', paymentAccountId: '' });
  const [lines, setLines] = useState([OG_LINE()]);
  const [deduction, setDeduction] = useState('');
  const [remarks, setRemarks] = useState('');
  const [picking, setPicking] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key, f, v) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [f]: v } : l)));
  const calc = (l) => { const net = netOf(l); const pure = pureOf(net, l.touch); return { net, pure, amount: r2(pure * num(l.rate)) }; };
  const tot = lines.reduce((s, l) => { const c = calc(l); return { gross: s.gross + num(l.grossWt), net: s.net + c.net, pure: s.pure + c.pure, value: s.value + c.amount }; }, { gross: 0, net: 0, pure: 0, value: 0 });
  const payable = r2(tot.value - num(deduction));
  const save = async () => {
    setMsg(null);
    if (!cust.customerName.trim()) return setMsg({ tone: 'red', text: 'Enter the customer name' });
    if (!pay.paymentAccountId) return setMsg({ tone: 'red', text: `Choose the ${pay.paymentMethod === 'CASH' ? 'cash' : 'bank'} account` });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/old-gold-purchases', { branchId, date, ...cust, ...pay, deduction: deduction || 0, remarks,
        lines: lines.map(({ description, purityId, qty, grossWt, stoneWt, netWt, touch, rate }) => ({ description, purityId: purityId || null, qty, grossWt, stoneWt: stoneWt || 0, netWt: netWt === '' ? undefined : netWt, touch, rate })) });
      setMsg({ tone: 'green', text: `${data.purchaseNo} saved: ${g3(data.pureWt)} g pure, ${money(data.total)}. It is waiting in Old Gold Approval.` });
      setLines([OG_LINE()]); setDeduction(''); setRemarks(''); setCust({ customerId: '', customerName: '', customerPhone: '', idProof: '' }); onSaved();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the purchase') }); } finally { setBusy(false); }
  };
  return (
    <>
      <PoolCards branchId={branchId} reload={0} />
      <Card title="Customer & Payment">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <BranchSelect branches={branches} value={branchId} onChange={setBranchId} />
          <DateField label="Purchase date" value={date} onChange={setDate} />
          <PaymentFields value={pay} onChange={setPay} />
          <div className="md:col-span-2"><span className={LABEL}>Customer name *</span>
            <div className="flex gap-2">
              <input value={cust.customerName} onChange={(e) => setCust({ ...cust, customerName: e.target.value, customerId: '' })} placeholder="Walk-in customer name" className={INPUT} aria-label="Customer name" />
              <button onClick={() => setPicking(true)} className="h-10 px-3 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:text-gray-900 whitespace-nowrap">From CRM</button>
            </div>
          </div>
          <label><span className={LABEL}>Phone</span><input value={cust.customerPhone} onChange={(e) => setCust({ ...cust, customerPhone: e.target.value })} className={INPUT} /></label>
          <label><span className={LABEL}>ID proof no.</span><input value={cust.idProof} onChange={(e) => setCust({ ...cust, idProof: e.target.value })} placeholder="Aadhaar / PAN" className={INPUT} /></label>
        </div>
      </Card>
      <Card title="Old Gold Items" right={<button onClick={() => setLines((ls) => [...ls, OG_LINE()])} className="flex items-center gap-1 text-xs font-semibold text-brand-600"><Plus className="w-3.5 h-3.5" /> Add item</button>}>
        <div className="overflow-x-auto -mx-4">
          <table className="w-full">
            <thead className="bg-gray-50"><tr><Th>#</Th><Th>Description</Th><Th>Purity</Th><Th right>Qty</Th><Th right>Gross (g)</Th><Th right>Stone (g)</Th><Th right>Net (g)</Th><Th right>Touch %</Th><Th right>Pure (g)</Th><Th right>Rate / g pure</Th><Th right>Amount</Th><Th /></tr></thead>
            <tbody>
              {lines.map((l, i) => { const c = calc(l); return (
                <tr key={l.key} className="border-b border-gray-50">
                  <Td>{i + 1}</Td>
                  <Td><input value={l.description} onChange={(e) => set(l.key, 'description', e.target.value)} placeholder="e.g. Old chain" className="h-8 w-40 rounded-md border border-gray-200 px-2 text-xs" aria-label={`Description ${i + 1}`} /></Td>
                  <Td><select value={l.purityId} onChange={(e) => set(l.key, 'purityId', e.target.value)} className="h-8 rounded-md border border-gray-200 px-1 text-xs"><option value="">—</option>{purities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Td>
                  {['qty', 'grossWt', 'stoneWt'].map((f) => <Td key={f}><input value={l[f]} onChange={(e) => set(l.key, f, e.target.value)} inputMode="decimal" className={CELL} aria-label={`${f} ${i + 1}`} /></Td>)}
                  <Td><input value={l.netWt} onChange={(e) => set(l.key, 'netWt', e.target.value)} placeholder={g3(c.net)} inputMode="decimal" className={CELL} aria-label={`netWt ${i + 1}`} /></Td>
                  <Td><input value={l.touch} onChange={(e) => set(l.key, 'touch', e.target.value)} placeholder="91.6" inputMode="decimal" className={CELL} aria-label={`touch ${i + 1}`} /></Td>
                  <Td right mono>{g3(c.pure)}</Td>
                  <Td><input value={l.rate} onChange={(e) => set(l.key, 'rate', e.target.value)} inputMode="decimal" className={CELL} aria-label={`rate ${i + 1}`} /></Td>
                  <Td right mono className="font-semibold text-gray-900">{money(c.amount)}</Td>
                  <Td>{lines.length > 1 && <button onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="p-1 text-gray-400 hover:text-red-600" aria-label="Remove"><Trash2 className="w-4 h-4" /></button>}</Td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-gray-400">Pure = net × touch ÷ 100. The rate is per gram of pure (24K) gold.</p>
      </Card>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-wrap items-end gap-3">
        <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks…" className={`${INPUT} flex-1 min-w-[12rem]`} />
        <label className="w-36"><span className={LABEL}>Deduction (₹)</span><input value={deduction} onChange={(e) => setDeduction(e.target.value)} inputMode="decimal" className={INPUT} /></label>
        <div className="text-xs text-gray-500 text-right">{g3(tot.gross)} g gross · {g3(tot.pure)} g pure<br />Value {money(tot.value)} · <b className="text-gray-900 text-sm">Pay {money(payable)}</b></div>
        <button onClick={save} disabled={busy} className="flex items-center gap-2 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save for Approval'}</button>
      </div>
      {picking && <Picker title="Choose customer" placeholder="Search name or phone…" onClose={() => setPicking(false)}
        fetch={(q) => api.get('/customers', { params: { search: q || undefined, limit: 30 } }).then((r) => r.data.data || [])}
        render={(c) => <span><span className="text-sm font-medium">{c.firstName} {c.lastName}</span><span className="block text-[11px] text-gray-400">{c.phone || ''}</span></span>}
        onPick={([c]) => { setCust({ ...cust, customerId: c.id, customerName: `${c.firstName} ${c.lastName}`.trim(), customerPhone: c.phone || cust.customerPhone }); setPicking(false); }} />}
    </>
  );
}

/** Old gold purchases table. statuses: comma list to show; actions: cancel and/or approve */
function PurchaseList({ reload, statuses, cancel, decide, onChanged }) {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const list = useList('/inventory/old-gold-purchases', { status: status || statuses || undefined, search: q || undefined }, reload);
  const [open, setOpen] = useState(null);
  const [closing, setClosing] = useState(null);
  const [error, setError] = useState('');
  const act = async (p, decision, note) => {
    setError('');
    try { await api.post(`/inventory/old-gold-purchases/${p.id}/decide`, { decision, note }); list.again(); onChanged?.(); } catch (e) { setError(errText(e, 'Could not update')); throw e; }
  };
  const rows = list.data?.data || [];
  const counts = list.data?.counts || {};
  return (
    <>
      {!decide && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Chips value={status} onChange={setStatus} options={[['', 'All'], ['PENDING', `Pending (${counts.PENDING || 0})`], ['APPROVED', `Approved (${counts.APPROVED || 0})`], ['REJECTED', 'Rejected'], ['CANCELLED', 'Cancelled']].filter(([v]) => !statuses || !v || statuses.includes(v))} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search no., customer or phone…" className={`${INPUT} sm:w-72`} />
        </div>
      )}
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50"><tr><Th>Purchase no.</Th><Th>Customer</Th><Th>Branch</Th><Th right>Gross / Pure (g)</Th><Th right>Payable</Th><Th>Status</Th><Th>{decide === 'history' ? 'Decided by' : 'Payment'}</Th><Th right>Actions</Th></tr></thead>
          <tbody>
            {!list.data && <Empty cols={8}>Loading…</Empty>}
            {list.data && !rows.length && <Empty cols={8}>{decide === 'queue' ? 'Nothing waiting for approval.' : 'No purchases yet.'}</Empty>}
            {rows.map((p) => (
              <FragmentRow key={p.id} open={open === p.id} cols={8} detail={<PurchaseLines p={p} />}>
                <Td><button onClick={() => setOpen(open === p.id ? null : p.id)} className="font-mono font-semibold text-gray-900 hover:text-brand-600">{p.purchaseNo}</button><span className="block text-[11px] text-gray-400">{fmtDate(p.date)}</span></Td>
                <Td><span className="font-medium text-gray-900">{p.customerName}</span><span className="block text-[11px] text-gray-400">{p.customerPhone || ''}{p.idProof ? ` · ${p.idProof}` : ''}</span></Td>
                <Td>{p.branch}</Td>
                <Td right mono>{g3(p.grossWt)} / {g3(p.pureWt)}</Td>
                <Td right mono className="font-semibold text-gray-900">{money(p.total)}</Td>
                <Td><Chip s={p.status} /></Td>
                <Td>{decide === 'history'
                  ? <span>{p.decidedBy || '—'}<span className="block text-[11px] text-gray-400">{p.decidedAt ? new Date(p.decidedAt).toLocaleString('en-IN') : ''}{p.decisionNote ? ` · ${p.decisionNote}` : ''}</span></span>
                  : <span>{p.paymentMethod === 'CASH' ? 'Cash' : 'Bank'} · {p.paymentAccount}{p.voucherNo && <span className="block text-[11px] text-gray-400 font-mono">{p.voucherNo}</span>}</span>}</Td>
                <Td right className="whitespace-nowrap space-x-3">
                  {decide === 'queue' && <>
                    <button onClick={() => act(p, 'APPROVE').catch(() => {})} className="text-xs font-semibold text-emerald-700 hover:underline">Approve</button>
                    <button onClick={() => setClosing({ p, mode: 'reject' })} className="text-xs font-semibold text-red-600 hover:underline">Reject</button>
                  </>}
                  {cancel && ['PENDING', 'APPROVED'].includes(p.status) && <button onClick={() => setClosing({ p, mode: 'cancel' })} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}
                </Td>
              </FragmentRow>
            ))}
          </tbody>
        </table>
        <Pager list={list} />
      </div>
      {closing && <ReasonDialog title={`${closing.mode === 'reject' ? 'Reject' : 'Cancel'} ${closing.p.purchaseNo}?`} confirm={closing.mode === 'reject' ? 'Reject' : 'Cancel purchase'}
        label={closing.mode === 'reject' ? 'Reason *' : `Reason *${closing.p.status === 'APPROVED' ? ' (the gold leaves stock and the voucher is cancelled)' : ''}`}
        onClose={() => setClosing(null)}
        onSubmit={async (reason) => {
          if (closing.mode === 'reject') await act(closing.p, 'REJECT', reason);
          else { await api.post(`/inventory/old-gold-purchases/${closing.p.id}/cancel`, { reason }); list.again(); onChanged?.(); }
          setClosing(null);
        }} />}
    </>
  );
}
function FragmentRow({ open, cols, detail, children }) {
  return (
    <>
      <tr className="border-b border-gray-50 hover:bg-gray-50/50">{children}</tr>
      {open && <tr className="bg-gray-50/70"><td colSpan={cols} className="px-4 py-3">{detail}</td></tr>}
    </>
  );
}
const PurchaseLines = ({ p }) => (
  <table className="w-full text-xs">
    <thead><tr className="text-[10px] uppercase text-gray-400"><th className="text-left py-1">Item</th><th className="text-left">Purity</th><th className="text-right">Qty</th><th className="text-right">Gross</th><th className="text-right">Net</th><th className="text-right">Touch</th><th className="text-right">Pure</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
    <tbody className="font-mono">
      {p.lines.map((l) => <tr key={l.id}><td className="py-1 font-sans">{l.description}</td><td className="font-sans">{l.purity || '—'}</td><td className="text-right">{l.qty}</td><td className="text-right">{g3(l.grossWt)}</td><td className="text-right">{g3(l.netWt)}</td><td className="text-right">{l.touch}%</td><td className="text-right">{g3(l.pureWt)}</td><td className="text-right">{money(l.rate)}</td><td className="text-right">{money(l.amount)}</td></tr>)}
      {p.deduction > 0 && <tr><td colSpan={8} className="text-right font-sans text-gray-500 pt-1">Deduction</td><td className="text-right pt-1">−{money(p.deduction)}</td></tr>}
    </tbody>
  </table>
);

// ── Old gold approval ────────────────────────────────────

export function OldGoldApprovalPage() {
  const [tab, setTab] = useState('queue');
  const [reload, setReload] = useState(0);
  const [counts, setCounts] = useState({});
  useEffect(() => { api.get('/inventory/old-gold-purchases', { params: { limit: 1 } }).then((r) => setCounts(r.data.counts || {})).catch(() => {}); }, [reload]);
  const bump = () => setReload((n) => n + 1);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={BadgeCheck} title="Old Gold Approval" badge="Audit" subtitle="Check old gold purchases before the gold enters stock and the payment is posted to accounts"
        newLabel="Pending Queue" onNew={() => setTab('queue')} onRefresh={bump} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Stat label="Waiting for approval" value={counts.PENDING || 0} icon={Clock} tone="bg-amber-50 text-amber-700" />
        <Stat label="Approved" value={counts.APPROVED || 0} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-700" />
        <Stat label="Rejected" value={counts.REJECTED || 0} icon={XCircle} tone="bg-red-50 text-red-600" />
      </div>
      <Tabs value={tab} onChange={setTab} options={[['queue', `Approval Queue (${counts.PENDING || 0})`, Clock], ['history', 'Audit History', History]]} />
      {tab === 'queue'
        ? <PurchaseList key="q" reload={reload} statuses="PENDING" decide="queue" onChanged={bump} />
        : <PurchaseList key="h" reload={reload} statuses="APPROVED,REJECTED,CANCELLED" decide="history" />}
    </div>
  );
}

// ── Old gold metal sale ──────────────────────────────────

const LOT = () => ({ key: ++k, metal: 'OLD_GOLD', grossWt: '', stoneWt: '', netWt: '', touch: '', rate: '' });

export function OldGoldSalePage() {
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={IndianRupee} title="Old Gold Metal Sale" badge="B2B · Refiners" subtitle="Sell old gold or melted fine gold to refiners. Intra-state GST: CGST 1.5% + SGST 1.5%."
        newLabel="New Sale" onNew={() => setTab('new')} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', 'New Sale', Plus], ['history', 'Sale History', History]]} />
      {tab === 'new' ? <SaleForm onSaved={() => setReload((n) => n + 1)} /> : <SaleList reload={reload} />}
    </div>
  );
}

function SaleForm({ onSaved }) {
  const [branches, branchId, setBranchId] = useBranch();
  const { suppliers } = useLookups();
  const [refinerId, setRefinerId] = useState('');
  const [date, setDate] = useState(today());
  const [pay, setPay] = useState({ paymentMethod: 'CREDIT', paymentAccountId: '' });
  const [lines, setLines] = useState([LOT()]);
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [poolKey, setPoolKey] = useState(0);
  const set = (key, f, v) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [f]: v } : l)));
  const calc = (l) => { const net = netOf(l); const pure = pureOf(net, l.touch); return { net, pure, amount: r2(pure * num(l.rate)) }; };
  const taxable = r2(lines.reduce((s, l) => s + calc(l).amount, 0));
  const half = r2(taxable * 0.015);
  const save = async () => {
    setMsg(null);
    if (!refinerId) return setMsg({ tone: 'red', text: 'Choose the refiner' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/old-gold-sales', { branchId, refinerId, date, ...pay, paymentAccountId: pay.paymentMethod === 'CREDIT' ? null : pay.paymentAccountId, remarks,
        lines: lines.map(({ metal, grossWt, stoneWt, netWt, touch, rate }) => ({ metal, grossWt, stoneWt: stoneWt || 0, netWt: netWt === '' ? undefined : netWt, touch, rate })) });
      setMsg({ tone: 'green', text: `${data.saleNo} posted to ${data.refiner}: ${g3(data.pureWt)} g pure, ${money(data.total)} (voucher ${data.voucherNo}).` });
      setLines([LOT()]); setRemarks(''); setPoolKey((n) => n + 1); onSaved();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not post the sale') }); } finally { setBusy(false); }
  };
  return (
    <>
      <PoolCards branchId={branchId} reload={poolKey} />
      <Card title="Refiner & Invoice">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <BranchSelect branches={branches} value={branchId} onChange={setBranchId} />
          <label><span className={LABEL}>Refiner *</span><select value={refinerId} onChange={(e) => setRefinerId(e.target.value)} className={INPUT}><option value="">Choose refiner…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <DateField label="Sale date" value={date} onChange={setDate} />
          <PaymentFields value={pay} onChange={setPay} credit />
        </div>
      </Card>
      <Card title="Metal Lots" right={<button onClick={() => setLines((ls) => [...ls, LOT()])} className="flex items-center gap-1 text-xs font-semibold text-brand-600"><Plus className="w-3.5 h-3.5" /> Add lot</button>}>
        <div className="overflow-x-auto -mx-4">
          <table className="w-full">
            <thead className="bg-gray-50"><tr><Th>#</Th><Th>Metal</Th><Th right>Gross (g)</Th><Th right>Stone (g)</Th><Th right>Net (g)</Th><Th right>Touch %</Th><Th right>Pure (g)</Th><Th right>Rate / g pure</Th><Th right>Amount</Th><Th /></tr></thead>
            <tbody>
              {lines.map((l, i) => { const c = calc(l); return (
                <tr key={l.key} className="border-b border-gray-50">
                  <Td>{i + 1}</Td>
                  <Td><select value={l.metal} onChange={(e) => set(l.key, 'metal', e.target.value)} className="h-8 rounded-md border border-gray-200 px-1 text-xs"><option value="OLD_GOLD">Old Gold</option><option value="FINE_GOLD">Fine Gold (melted)</option></select></Td>
                  {['grossWt', 'stoneWt'].map((f) => <Td key={f}><input value={l[f]} onChange={(e) => set(l.key, f, e.target.value)} inputMode="decimal" className={CELL} aria-label={`${f} ${i + 1}`} /></Td>)}
                  <Td><input value={l.netWt} onChange={(e) => set(l.key, 'netWt', e.target.value)} placeholder={g3(c.net)} inputMode="decimal" className={CELL} aria-label={`netWt ${i + 1}`} /></Td>
                  <Td><input value={l.touch} onChange={(e) => set(l.key, 'touch', e.target.value)} inputMode="decimal" className={CELL} aria-label={`touch ${i + 1}`} /></Td>
                  <Td right mono>{g3(c.pure)}</Td>
                  <Td><input value={l.rate} onChange={(e) => set(l.key, 'rate', e.target.value)} inputMode="decimal" className={CELL} aria-label={`rate ${i + 1}`} /></Td>
                  <Td right mono className="font-semibold text-gray-900">{money(c.amount)}</Td>
                  <Td>{lines.length > 1 && <button onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="p-1 text-gray-400 hover:text-red-600" aria-label="Remove"><Trash2 className="w-4 h-4" /></button>}</Td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      </Card>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-wrap items-center gap-4">
        <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks…" className={`${INPUT} flex-1 min-w-[12rem]`} />
        <div className="text-xs text-gray-500 text-right font-mono">Taxable {money(taxable)} · CGST 1.5% {money(half)} · SGST 1.5% {money(half)}<br /><b className="text-sm text-gray-900">Total {money(taxable + 2 * half)}</b></div>
        <button onClick={save} disabled={busy} className="flex items-center gap-2 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Posting…' : 'Post Sale'}</button>
      </div>
    </>
  );
}

function SaleList({ reload }) {
  const [status, setStatus] = useState('');
  const list = useList('/inventory/old-gold-sales', { status: status || undefined }, reload);
  const [closing, setClosing] = useState(null);
  const rows = list.data?.data || [];
  return (
    <>
      <Chips value={status} onChange={setStatus} options={[['', 'All'], ['POSTED', 'Posted'], ['CANCELLED', 'Cancelled']]} />
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50"><tr><Th>Sale no.</Th><Th>Refiner</Th><Th>Branch</Th><Th right>Gross / Pure (g)</Th><Th right>Taxable</Th><Th right>GST</Th><Th right>Total</Th><Th>Status</Th><Th right>Actions</Th></tr></thead>
          <tbody>
            {!list.data && <Empty cols={9}>Loading…</Empty>}
            {list.data && !rows.length && <Empty cols={9}>No metal sales yet.</Empty>}
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-gray-50">
                <Td><span className="font-mono font-semibold text-gray-900">{s.saleNo}</span><span className="block text-[11px] text-gray-400">{fmtDate(s.date)}{s.voucherNo ? ` · ${s.voucherNo}` : ''}</span></Td>
                <Td><span className="font-medium text-gray-900">{s.refiner}</span><span className="block text-[11px] text-gray-400">{s.lines.map((l) => METAL[l.metal]).filter((v, i, a) => a.indexOf(v) === i).join(', ')}</span></Td>
                <Td>{s.branch}</Td>
                <Td right mono>{g3(s.grossWt)} / {g3(s.pureWt)}</Td>
                <Td right mono>{money(s.taxable)}</Td>
                <Td right mono>{money(s.cgst + s.sgst)}</Td>
                <Td right mono className="font-semibold text-gray-900">{money(s.total)}</Td>
                <Td><Chip s={s.status} />{s.cancelReason && <span className="block text-[11px] text-gray-400">{s.cancelReason}</span>}</Td>
                <Td right>{s.status === 'POSTED' && <button onClick={() => setClosing(s)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}</Td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager list={list} />
      </div>
      {closing && <ReasonDialog title={`Cancel ${closing.saleNo}?`} label="Reason * (the metal comes back and the voucher is cancelled)" confirm="Cancel sale" onClose={() => setClosing(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/old-gold-sales/${closing.id}/cancel`, { reason }); setClosing(null); list.again(); }} />}
    </>
  );
}

// ── Job work issue ───────────────────────────────────────

const JOB = () => ({ karigarId: '', processType: 'MAKING', metal: 'FINE_GOLD', grossWt: '', stoneWt: '', netWt: '', touch: '', rateFixing: 'UNFIX', rate: '', wastagePct: '', labourPerG: '', dueDate: '', remarks: '' });

export function JobWorkIssuePage() {
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={Hammer} title="Job Work Issue" badge="Karigar" subtitle="Issue metal to a karigar for making, repair or other work, with touch, pure weight and rate fixing"
        newLabel="New Issue" onNew={() => setTab('new')} onRefresh={() => setReload((n) => n + 1)} />
      <Tabs value={tab} onChange={setTab} options={[['new', 'New Issue', Plus], ['history', 'Issue History', History]]} />
      {tab === 'new' ? <JobForm onSaved={() => setReload((n) => n + 1)} /> : <JobList reload={reload} />}
    </div>
  );
}

function JobForm({ onSaved }) {
  const [branches, branchId, setBranchId] = useBranch();
  const { suppliers } = useLookups();
  const [date, setDate] = useState(today());
  const [f, setF] = useState(JOB);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [poolKey, setPoolKey] = useState(0);
  const set = (key, v) => setF((x) => ({ ...x, [key]: v }));
  const net = netOf(f);
  const pure = pureOf(net, f.touch);
  const save = async () => {
    setMsg(null);
    if (!f.karigarId) return setMsg({ tone: 'red', text: 'Choose the karigar' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/job-work', { branchId, date, ...f, stoneWt: f.stoneWt || 0, netWt: f.netWt === '' ? undefined : f.netWt, dueDate: f.dueDate || null, rate: f.rateFixing === 'FIX' ? f.rate : 0, wastagePct: f.wastagePct || 0, labourPerG: f.labourPerG || 0 });
      setMsg({ tone: 'green', text: `${data.issueNo}: ${g3(data.pureWt)} g pure issued to ${data.karigar} for ${PROCESS[data.processType].toLowerCase()}.` });
      setF(JOB()); setPoolKey((n) => n + 1); onSaved();
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the issue') }); } finally { setBusy(false); }
  };
  const field = (key, label, extra = {}) => <label><span className={LABEL}>{label}</span><input value={f[key]} onChange={(e) => set(key, e.target.value)} inputMode="decimal" className={INPUT} {...extra} /></label>;
  return (
    <>
      <PoolCards branchId={branchId} reload={poolKey} />
      <Card title="Karigar & Process">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <BranchSelect branches={branches} value={branchId} onChange={setBranchId} />
          <label><span className={LABEL}>Karigar *</span><select value={f.karigarId} onChange={(e) => set('karigarId', e.target.value)} className={INPUT}><option value="">Choose karigar…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label><span className={LABEL}>Process type</span><select value={f.processType} onChange={(e) => set('processType', e.target.value)} className={INPUT}>{Object.entries(PROCESS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <DateField label="Issue date" value={date} onChange={setDate} />
        </div>
      </Card>
      <Card title="Metal Issued">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <label className="col-span-2 md:col-span-1"><span className={LABEL}>Metal</span><select value={f.metal} onChange={(e) => set('metal', e.target.value)} className={INPUT}><option value="FINE_GOLD">Fine Gold</option><option value="OLD_GOLD">Old Gold</option></select></label>
          {field('grossWt', 'Gross (g) *')}{field('stoneWt', 'Stone (g)')}{field('netWt', 'Net (g)', { placeholder: g3(net) })}{field('touch', 'Touch % *', { placeholder: '99.5' })}
          <div><span className={LABEL}>Pure (g)</span><p className="h-10 flex items-center px-3 rounded-xl bg-gray-50 font-mono text-sm font-semibold">{g3(pure)}</p></div>
        </div>
      </Card>
      <Card title="Rate Fixing & Terms">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <label><span className={LABEL}>Rate fixing</span><select value={f.rateFixing} onChange={(e) => set('rateFixing', e.target.value)} className={INPUT}><option value="UNFIX">Unfix (metal account)</option><option value="FIX">Fix (rate now)</option></select></label>
          {f.rateFixing === 'FIX' ? field('rate', 'Rate / g pure *') : <div />}
          <div><span className={LABEL}>Metal value</span><p className="h-10 flex items-center px-3 rounded-xl bg-gray-50 font-mono text-sm">{f.rateFixing === 'FIX' ? money(r2(pure * num(f.rate))) : '—'}</p></div>
          {field('wastagePct', 'Wastage %')}{field('labourPerG', 'Labour / g (₹)')}
          <DateField label="Due date" value={f.dueDate} onChange={(v) => set('dueDate', v)} future />
        </div>
        <input value={f.remarks} onChange={(e) => set('remarks', e.target.value)} placeholder="Instructions / remarks…" className={INPUT} />
      </Card>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex justify-end"><button onClick={save} disabled={busy} className="flex items-center gap-2 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Issue to Karigar'}</button></div>
    </>
  );
}

function JobList({ reload }) {
  const [status, setStatus] = useState('');
  const list = useList('/inventory/job-work', { status: status || undefined }, reload);
  const [closing, setClosing] = useState(null);
  const rows = list.data?.data || [];
  return (
    <>
      <Chips value={status} onChange={setStatus} options={[['', 'All'], ['ISSUED', 'Issued'], ['CANCELLED', 'Cancelled']]} />
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50"><tr><Th>Issue no.</Th><Th>Karigar</Th><Th>Process</Th><Th>Metal</Th><Th right>Gross / Pure (g)</Th><Th>Rate</Th><Th>Due</Th><Th>Status</Th><Th right>Actions</Th></tr></thead>
          <tbody>
            {!list.data && <Empty cols={9}>Loading…</Empty>}
            {list.data && !rows.length && <Empty cols={9}>No job work issued yet.</Empty>}
            {rows.map((j) => (
              <tr key={j.id} className="border-b border-gray-50">
                <Td><span className="font-mono font-semibold text-gray-900">{j.issueNo}</span><span className="block text-[11px] text-gray-400">{fmtDate(j.date)} · {j.branch}</span></Td>
                <Td className="font-medium text-gray-900">{j.karigar}</Td>
                <Td>{PROCESS[j.processType]}</Td>
                <Td>{METAL[j.metal]} <span className="text-gray-400">{j.touch}%</span></Td>
                <Td right mono>{g3(j.grossWt)} / {g3(j.pureWt)}</Td>
                <Td>{j.rateFixing === 'FIX' ? <span className="font-mono">{money(j.rate)} <span className="block text-[11px] text-gray-400">{money(j.metalValue)}</span></span> : 'Unfix'}</Td>
                <Td>{fmtDate(j.dueDate)}</Td>
                <Td><Chip s={j.status} /></Td>
                <Td right>{j.status === 'ISSUED' && <button onClick={() => setClosing(j)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}</Td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager list={list} />
      </div>
      {closing && <ReasonDialog title={`Cancel ${closing.issueNo}?`} label="Reason * (the metal comes back to stock)" confirm="Cancel issue" onClose={() => setClosing(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/job-work/${closing.id}/cancel`, { reason }); setClosing(null); list.again(); }} />}
    </>
  );
}

// ── Melting ──────────────────────────────────────────────

export function MeltingIssuePage() {
  const [branches, branchId, setBranchId] = useBranch();
  const [reload, setReload] = useState(0);
  const [date, setDate] = useState(today());
  const [f, setF] = useState({ melterName: '', grossWt: '', stoneWt: '', netWt: '', touch: '', remarks: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key, v) => setF((x) => ({ ...x, [key]: v }));
  const net = netOf(f);
  const pure = pureOf(net, f.touch);
  const save = async () => {
    setMsg(null);
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/melting', { branchId, date, ...f, stoneWt: f.stoneWt || 0, netWt: f.netWt === '' ? undefined : f.netWt });
      setMsg({ tone: 'green', text: `${data.batchNo}: ${g3(data.issuedGross)} g old gold (${g3(data.issuedPure)} g pure) sent to ${data.melterName}.` });
      setF({ melterName: f.melterName, grossWt: '', stoneWt: '', netWt: '', touch: '', remarks: '' }); setReload((n) => n + 1);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the issue') }); } finally { setBusy(false); }
  };
  const field = (key, label, extra = {}) => <label><span className={LABEL}>{label}</span><input value={f[key]} onChange={(e) => set(key, e.target.value)} inputMode="decimal" className={INPUT} {...extra} /></label>;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={Flame} title="Melting Issue" badge="Refining" subtitle="Send old gold for melting. The bar comes back through Melting Receipt."
        newLabel="New Batch" onNew={() => setMsg(null)} onRefresh={() => setReload((n) => n + 1)} />
      <PoolCards branchId={branchId} reload={reload} />
      <Card title="Batch Details">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <BranchSelect branches={branches} value={branchId} onChange={setBranchId} />
          <label><span className={LABEL}>Melter / refinery *</span><input value={f.melterName} onChange={(e) => set('melterName', e.target.value)} placeholder="Who is melting the gold" className={INPUT} /></label>
          <DateField label="Issue date" value={date} onChange={setDate} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {field('grossWt', 'Old gold gross (g) *')}{field('stoneWt', 'Stone / dust (g)')}{field('netWt', 'Net (g)', { placeholder: g3(net) })}{field('touch', 'Average touch % *', { placeholder: '91.6' })}
          <div><span className={LABEL}>Pure (g)</span><p className="h-10 flex items-center px-3 rounded-xl bg-gray-50 font-mono text-sm font-semibold">{g3(pure)}</p></div>
        </div>
        <input value={f.remarks} onChange={(e) => set('remarks', e.target.value)} placeholder="Remarks…" className={INPUT} />
      </Card>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex justify-end"><button onClick={save} disabled={busy} className="flex items-center gap-2 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Flame className="w-4 h-4" /> {busy ? 'Saving…' : 'Issue for Melting'}</button></div>
      <BatchTable reload={reload} status="ISSUED" title="With the melter" cancel onChanged={() => setReload((n) => n + 1)} />
    </div>
  );
}

export function MeltingReceiptPage() {
  const [reload, setReload] = useState(0);
  const [picked, setPicked] = useState(null);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={ArrowDownLeft} title="Melting Receipt" badge="Bar Inward" subtitle="Receive the melted bar, enter its weight and touch, and see recovery and loss"
        newLabel="Pending Batches" onNew={() => setPicked(null)} onRefresh={() => setReload((n) => n + 1)} />
      {picked && <ReceiptForm batch={picked} onClose={() => setPicked(null)} onDone={() => { setPicked(null); setReload((n) => n + 1); }} />}
      <BatchTable reload={reload} status="ISSUED" title="Pending batches" onPick={setPicked} />
    </div>
  );
}

function ReceiptForm({ batch, onClose, onDone }) {
  const [date, setDate] = useState(today());
  const [wt, setWt] = useState('');
  const [touch, setTouch] = useState('');
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const pure = pureOf(wt, touch);
  const recovery = batch.issuedPure > 0 ? r3(pure / batch.issuedPure * 100) : 0;
  const loss = r3(batch.issuedPure - pure);
  const save = async () => {
    setMsg(null); setBusy(true);
    try { await api.post(`/inventory/melting/${batch.id}/receive`, { date, receivedWt: wt, touch, remarks: remarks || undefined }); onDone(); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not receive the batch') }); setBusy(false); }
  };
  return (
    <Card title={`Receive ${batch.batchNo} · ${batch.melterName}`} right={<button onClick={onClose} className="text-xs text-gray-500 hover:text-gray-900">Close</button>}>
      <p className="text-xs text-gray-500">Issued {fmtDate(batch.issueDate)}: <span className="font-mono">{g3(batch.issuedGross)} g gross · {batch.issuedTouch}% · {g3(batch.issuedPure)} g pure</span></p>
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <DateField label="Receipt date" value={date} onChange={setDate} />
        <label><span className={LABEL}>Bar weight (g) *</span><input value={wt} onChange={(e) => setWt(e.target.value)} inputMode="decimal" className={INPUT} /></label>
        <label><span className={LABEL}>Bar touch % *</span><input value={touch} onChange={(e) => setTouch(e.target.value)} placeholder="99.5" inputMode="decimal" className={INPUT} /></label>
        <div><span className={LABEL}>Received pure (g)</span><p className="h-10 flex items-center px-3 rounded-xl bg-gray-50 font-mono text-sm font-semibold">{g3(pure)}</p></div>
        <div><span className={LABEL}>Recovery</span><p className={`h-10 flex items-center px-3 rounded-xl font-mono text-sm font-semibold ${recovery >= 98 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{recovery.toFixed(3)}%</p></div>
        <div><span className={LABEL}>Loss (g pure)</span><p className={`h-10 flex items-center px-3 rounded-xl font-mono text-sm font-semibold ${loss < 0 ? 'bg-red-50 text-red-600' : 'bg-gray-50'}`}>{g3(loss)}</p></div>
      </div>
      <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks…" className={INPUT} />
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex justify-end"><button onClick={save} disabled={busy} className="flex items-center gap-2 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><CheckCircle2 className="w-4 h-4" /> {busy ? 'Saving…' : 'Receive Bar'}</button></div>
    </Card>
  );
}

export function MeltingBatchesPage() {
  const [reload, setReload] = useState(0);
  const [status, setStatus] = useState('');
  const [summary, setSummary] = useState(null);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={Boxes} title="Melting Batches" badge="Register" subtitle="Every melting batch with issued and received pure weight, recovery % and loss"
        newLabel="All Batches" onNew={() => setStatus('')} onRefresh={() => setReload((n) => n + 1)} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Pure issued (received batches)" value={summary ? `${g3(summary.issuedPure)} g` : '…'} icon={Flame} tone="bg-amber-50 text-amber-700" />
        <Stat label="Pure recovered" value={summary ? `${g3(summary.receivedPure)} g` : '…'} icon={Scale} tone="bg-emerald-50 text-emerald-700" />
        <Stat label="Melting loss" value={summary ? `${g3(summary.lossPure)} g` : '…'} icon={TrendingDown} tone="bg-red-50 text-red-600" />
        <Stat label="Overall recovery" value={summary ? `${summary.recoveryPct.toFixed(3)}%` : '…'} icon={Percent} tone="bg-brand-50 text-brand-600" />
      </div>
      <Chips value={status} onChange={setStatus} options={[['', 'All'], ['ISSUED', 'With melter'], ['RECEIVED', 'Received'], ['CANCELLED', 'Cancelled']]} />
      <BatchTable reload={reload} status={status} onSummary={setSummary} full />
    </div>
  );
}

function BatchTable({ reload, status, title, cancel, onPick, onSummary, onChanged, full }) {
  const list = useList('/inventory/melting', { status: status || undefined }, reload);
  const [closing, setClosing] = useState(null);
  useEffect(() => { if (list.data?.summary) onSummary?.(list.data.summary); }, [list.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = list.data?.data || [];
  const cols = full ? 9 : 6;
  return (
    <>
      {title && <p className="text-sm font-semibold text-gray-700">{title} ({list.data?.total ?? '…'})</p>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50"><tr><Th>Batch no.</Th><Th>Melter</Th><Th right>Issued gross / pure (g)</Th>
            {full && <><Th right>Bar wt / touch</Th><Th right>Received pure (g)</Th><Th right>Recovery / Loss</Th></>}<Th>Status</Th><Th>{full ? 'By' : 'Issued'}</Th><Th right>Actions</Th></tr></thead>
          <tbody>
            {!list.data && <Empty cols={cols}>Loading…</Empty>}
            {list.data && !rows.length && <Empty cols={cols}>{status === 'ISSUED' ? 'No batches with the melter.' : 'No melting batches yet.'}</Empty>}
            {rows.map((b) => (
              <tr key={b.id} className="border-b border-gray-50">
                <Td><span className="font-mono font-semibold text-gray-900">{b.batchNo}</span><span className="block text-[11px] text-gray-400">{b.branch}</span></Td>
                <Td className="font-medium text-gray-900">{b.melterName}</Td>
                <Td right mono>{g3(b.issuedGross)} / {g3(b.issuedPure)}<span className="block text-[11px] text-gray-400">{b.issuedTouch}%</span></Td>
                {full && <>
                  <Td right mono>{b.receivedWt === null ? '—' : <>{g3(b.receivedWt)}<span className="block text-[11px] text-gray-400">{b.receivedTouch}%</span></>}</Td>
                  <Td right mono>{b.receivedPure === null ? '—' : g3(b.receivedPure)}</Td>
                  <Td right mono>{b.recoveryPct === null ? '—' : <><span className={b.recoveryPct >= 98 ? 'text-emerald-700' : 'text-amber-700'}>{b.recoveryPct.toFixed(3)}%</span><span className="block text-[11px] text-red-600">−{g3(b.lossPure)} g</span></>}</Td>
                </>}
                <Td><Chip s={b.status} />{b.cancelReason && <span className="block text-[11px] text-gray-400">{b.cancelReason}</span>}</Td>
                <Td>{full ? <span>{b.createdBy || '—'}{b.receivedBy && <span className="block text-[11px] text-gray-400">Received: {b.receivedBy} · {fmtDate(b.receiptDate)}</span>}</span> : fmtDate(b.issueDate)}</Td>
                <Td right className="whitespace-nowrap space-x-3">
                  {onPick && b.status === 'ISSUED' && <button onClick={() => onPick(b)} className="text-xs font-semibold text-emerald-700 hover:underline">Receive bar ›</button>}
                  {cancel && b.status === 'ISSUED' && <button onClick={() => setClosing(b)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager list={list} />
      </div>
      {closing && <ReasonDialog title={`Cancel ${closing.batchNo}?`} label="Reason * (the old gold comes back to stock)" confirm="Cancel batch" onClose={() => setClosing(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/melting/${closing.id}/cancel`, { reason }); setClosing(null); list.again(); onChanged?.(); }} />}
    </>
  );
}
