import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation, useParams, Navigate } from 'react-router-dom';
import {
  Activity, CheckCircle2, UserCheck, Layers, FileText, CalendarDays, Clock, DollarSign, Users, Plus, Search, X, Printer, Pencil, Trash2,
  LayoutGrid, List, ChevronRight, ChevronLeft, User, Wallet, Coins, Settings, Hash, Construction, IndianRupee, XCircle, Receipt, BookOpen, Gift, Flag, RotateCcw, Sparkles, ShoppingBag, FileSpreadsheet,
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import { Alert, useFinanceMeta, useAccounts, today, fmtDate } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { useLookups } from '../inventory/ProcurementPages.jsx';
import { errText, IN, LB, inr, num, Chip, PageHead, downloadExcel, printTable } from '../inventory/skuKit.jsx';
import { CustomerPicker, CustomerWizard } from '../sales/salesKit.jsx';
import { SCHEME_TABS, schemeItem } from '../../components/layout/schemeMenu.js';

// Schemes module: customer savings plans paid in installments.

const EMI = { FIXED: ['Fixed EMI', 'Fixed periodic payment.', IndianRupee], FLEXIBLE: ['Flexible EMI', 'User decides amount.', Coins], MULTIPLIER: ['Multiplier', 'Multiples of base EMI.', X], SINGLE: ['Single EMI', 'One-time deposit.', Wallet] };
const EMI_TONE = { FIXED: 'bg-emerald-50 text-emerald-700 border-emerald-200', FLEXIBLE: 'bg-sky-50 text-sky-700 border-sky-200', MULTIPLIER: 'bg-violet-50 text-violet-700 border-violet-200', SINGLE: 'bg-amber-50 text-amber-700 border-amber-200' };
const ST_TONE = { PENDING: 'bg-amber-50 text-amber-700 border-amber-200', ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200', MATURED: 'bg-violet-50 text-violet-700 border-violet-200',
  CLOSED: 'bg-gray-100 text-gray-600 border-gray-200', CANCELLED: 'bg-red-50 text-red-600 border-red-200', REJECTED: 'bg-red-50 text-red-600 border-red-200', PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
const ST_LABEL = { MATURED: 'REDEEMABLE' };
const SChip = ({ s }) => <Chip s={ST_LABEL[s] || s} tone={ST_TONE[s]} />;
const BENEFITS = [['MC_DISCOUNT_PCT', 'Making Charge (MC) Discount %', 'MC %'], ['DIAMOND_DISCOUNT_PCT', 'Diamond Value Discount %', 'Diamond %'], ['STONE_DISCOUNT_PCT', 'Stone Value Discount %', 'Stone %'],
  ['BONUS_PCT', 'Bonus % of Amount Paid', 'Bonus %'], ['BONUS_AMOUNT', 'Bonus Amount ₹', '₹ Bonus']];
const benefitShort = (t, v) => { const b = BENEFITS.find(([k]) => k === t); return t === 'BONUS_AMOUNT' ? `₹${v} Bonus` : `${v} ${b?.[2] || t}`; };
const freqLabel = (s) => (s ? `${s.frequencyValue} ${String(s.frequencyUnit).toLowerCase()}` : '');
const Th = ({ children, right }) => <th className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const DarkBtn = ({ icon: Icon, children, ...p }) => <button {...p} className={`flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50 ${p.className || ''}`}><Icon className="w-4 h-4" /> {children}</button>;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function printHtml(title, body) {
  const w = window.open('', '_blank', 'width=820,height=900');
  if (!w) { alert('Allow pop-ups to print'); return; }
  w.document.write(`<!doctype html><html><head><title>${esc(title)}</title><style>body{font-family:Arial,sans-serif;font-size:10pt;margin:14mm}h1{font-size:15pt;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#f3f4f6;font-size:8pt}.r{text-align:right}.muted{color:#666}.sig{margin-top:40px;display:flex;justify-content:space-between}</style></head><body>${body}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}
const printReceipt = (p) => printHtml(p.receiptNo, `<h1>Scheme Installment Receipt</h1><p><b>${esc(p.receiptNo)}</b> · ${fmtDate(p.date)}</p>
  <p>Received from <b>${esc(p.customer?.name)}</b>${p.customer?.phone ? ` (${esc(p.customer.phone)})` : ''}<br>Account ${esc(p.account?.accountNo)} · ${esc(p.account?.scheme?.name)} · ${esc(p.account?.branch)}</p>
  <table><tr><th>Installment</th><th>Mode</th><th class="r">Amount</th><th class="r">Gold rate</th><th class="r">Gold (g)</th></tr><tr><td>${p.installmentFrom}${p.installmentTo > p.installmentFrom ? `–${p.installmentTo}` : ''} of ${p.account?.installments}</td><td>${esc(p.method)}${p.reference ? ` · ${esc(p.reference)}` : ''}</td><td class="r">${inr(p.amount)}</td><td class="r">${p.rate ? inr(p.rate) : '—'}</td><td class="r">${p.goldWt ?? '—'}</td></tr></table>
  ${p.status === 'CANCELLED' ? '<p><b>CANCELLED</b></p>' : ''}<div class="sig"><span>Customer</span><span>Received by ${esc(p.handledBy || '')}</span></div>`);
const printLedger = (a) => printHtml(a.accountNo, `<h1>Scheme Passbook</h1><p><b>${esc(a.accountNo)}</b> · ${esc(a.scheme?.name)} · ${esc(a.branch)}</p>
  <p>${esc(a.customer?.name)} · ${esc(a.customer?.phone || '')}<br>${esc(a.customer?.address || '')}</p><p>Start ${fmtDate(a.startDate)} · Maturity ${fmtDate(a.maturityDate)} · EMI ${inr(a.emiAmount)} · ${a.paidCount}/${a.installments} paid</p>
  <table><tr><th>Receipt</th><th>Date</th><th>Installment</th><th>Mode</th><th class="r">Amount</th><th class="r">Gold (g)</th><th>Status</th></tr>${(a.payments || []).slice().reverse().map((p) => `<tr><td>${esc(p.receiptNo)}</td><td>${fmtDate(p.date)}</td><td>${p.installmentFrom}${p.installmentTo > p.installmentFrom ? `–${p.installmentTo}` : ''}</td><td>${esc(p.method)}</td><td class="r">${inr(p.amount)}</td><td class="r">${p.goldWt ?? '—'}</td><td>${esc(p.status)}</td></tr>`).join('')}</table>
  <p class="r"><b>Total paid ${inr(a.paidAmount)} · Gold ${a.goldWt} g</b></p>`);
const printAppForm = (a) => printHtml(`Application ${a.accountNo}`, `<h1>Scheme Application Form</h1><p class="muted">${esc(a.branch)}</p>
  <table><tr><th>Account no</th><td>${esc(a.accountNo)}</td><th>Scheme</th><td>${esc(a.scheme?.name)} (${esc(EMI[a.scheme?.emiType]?.[0] || '')})</td></tr>
  <tr><th>Customer</th><td>${esc(a.customer?.name)}</td><th>Phone</th><td>${esc(a.customer?.phone || '')}</td></tr><tr><th>Address</th><td colspan="3">${esc(a.customer?.address || '')}</td></tr>
  <tr><th>EMI</th><td>${inr(a.emiAmount)}</td><th>Installments</th><td>${a.installments}</td></tr><tr><th>Commencement</th><td>${fmtDate(a.startDate)}</td><th>Maturity</th><td>${fmtDate(a.maturityDate)}</td></tr>
  <tr><th>Nominee</th><td>${esc(a.nomineeName || '')}${a.nomineeRelation ? ` (${esc(a.nomineeRelation)})` : ''}</td><th>Representative</th><td>${esc(a.staff || '')}</td></tr></table>
  ${a.scheme?.terms ? `<p><b>Terms & Conditions</b></p><ol>${a.scheme.terms.split('\n').filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}
  <div class="sig"><span>Customer signature</span><span>Authorised signatory</span></div>`);

function useGo() {
  const navigate = useNavigate();
  const { openTab } = useTabs();
  return (page, search = '') => { const it = schemeItem(page); openTab({ id: it.id, label: it.label, path: it.path }); navigate(`${it.path}${search}`); };
}
function SchemeHead({ icon, title, badge, subtitle, onRefresh, children }) {
  const go = useGo();
  const { pathname } = useLocation();
  return (
    <div className="space-y-3">
      <PageHead icon={icon} title={title} badge={badge} subtitle={subtitle} onRefresh={onRefresh}>{children}</PageHead>
      <div className="inline-flex flex-wrap gap-1 rounded-xl border border-gray-200 bg-white p-1">
        {SCHEME_TABS.map((t) => { const on = pathname === t.path; const I = t.icon; return (
          <button key={t.id} onClick={() => go(t.path.split('/').pop())} aria-pressed={on} className={`flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold ${on ? 'bg-gray-100 text-gray-900' : 'text-gray-600 hover:text-gray-900'}`}><I className="w-3.5 h-3.5" /> {t.label}</button>
        ); })}
      </div>
    </div>
  );
}
function Modal({ title, subtitle, onClose, children, footer, size = 'max-w-2xl' }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${size} max-h-[92vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-gray-100"><div><h2 className="text-lg font-bold">{title}</h2>{subtitle && <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">{subtitle}</p>}</div><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-6 py-3 border-t border-gray-100">{footer}</div>}
      </div>
    </div>
  );
}
const Steps = ({ steps, at }) => (
  <div className="flex items-center gap-2 mb-5">{steps.map(([l, I], i) => (
    <div key={l} className="flex items-center gap-2 flex-1 last:flex-none">
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center border ${i <= at ? 'bg-brand-500 border-brand-500 text-white' : 'border-gray-200 text-gray-400'}`}><I className="w-4 h-4" /></span>
      <span className={`text-[10px] font-bold uppercase tracking-wider ${i === at ? 'text-gray-900' : 'text-gray-400'}`}>{l}</span>
      {i < steps.length - 1 && <span className="flex-1 h-px bg-gray-200" />}
    </div>))}</div>
);
const usePlans = (reload = 0, all = false) => {
  const [rows, setRows] = useState([]);
  useEffect(() => { api.get('/schemes/plans', { params: all ? {} : { status: 'ACTIVE' } }).then((r) => setRows(r.data)).catch(() => setRows([])); }, [reload, all]);
  return rows;
};
const useStaff = () => {
  const [rows, setRows] = useState([]);
  useEffect(() => { api.get('/users/staff').then((r) => setRows(Array.isArray(r.data) ? r.data : r.data.data || [])).catch(() => setRows([])); }, []);
  return rows;
};

// ── Dashboard ────────────────────────────────────────────

export function SchemeDashboardPage() {
  const first = useMemo(() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return d.toLocaleDateString('en-CA'); }, []);
  const [range, setRange] = useState({ from: first, to: today() });
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => { setError(''); api.get('/schemes/dashboard', { params: range }).then((r) => setD(r.data)).catch((e) => setError(errText(e, 'Could not load the dashboard'))); }, [range, reload]);
  const COLORS = ['#6366f1', '#10b981', '#ec4899', '#f59e0b', '#0ea5e9', '#8b5cf6'];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={Activity} title="Scheme Analytics & Dashboard" badge="Schemes" subtitle="Real-time intelligence on customer enrollments, collections, maturity and performance" onRefresh={() => setReload((n) => n + 1)} />
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={`${IN.replace('w-full ', '')} w-40`} aria-label="From" /><span className="text-xs text-gray-400">to</span>
        <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className={`${IN.replace('w-full ', '')} w-40`} aria-label="To" />
        <span className="ml-auto flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Live</span>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_1.1fr] gap-3">
        <div className="rounded-2xl p-5 text-white bg-gradient-to-br from-brand-500 to-brand-700 shadow-soft">
          <div className="flex justify-between"><Users className="w-6 h-6 opacity-80" /><span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">{d?.active ?? '…'} ACTIVE</span></div>
          <p className="text-4xl font-bold mt-3">{d?.accounts ?? '…'}</p><p className="text-[11px] opacity-80">Total accounts listed{d?.pending ? ` · ${d.pending} awaiting approval` : ''}</p>
        </div>
        {[['Total Collection', inr(d?.totalCollection), 'All-time accumulated', DollarSign, 'bg-indigo-50 text-indigo-600'], ['Accumulated Gold', `${(d?.goldWt ?? 0).toFixed(3)} g`, 'Pure weight equivalent', Layers, 'bg-amber-50 text-amber-600'],
          ["Today's Pulse", inr(d?.today), `${(d?.todayGold ?? 0).toFixed(3)} g collected`, Activity, 'bg-emerald-50 text-emerald-600']].map(([l, v, s, I, t]) => (
          <div key={l} className="bg-white rounded-2xl shadow-soft p-5"><div className="flex justify-between"><span className={`w-10 h-10 rounded-xl flex items-center justify-center ${t}`}><I className="w-5 h-5" /></span><span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{l}</span></div>
            <p className="text-2xl font-bold font-mono mt-3 text-gray-900">{d ? v : '…'}</p><p className="text-[10px] uppercase tracking-wider text-gray-400">{s}</p></div>
        ))}
        <div className="grid grid-cols-2 gap-2">{[['Redeemable', d?.matured, 'text-violet-600'], ['Closed', d?.closed, 'text-amber-600'], ['Cancelled', d?.cancelled, 'text-red-600'], ['Rejected', d?.rejected, 'text-gray-500']].map(([l, v, c]) => (
          <div key={l} className="bg-white rounded-xl shadow-soft p-3"><p className="text-[9px] font-bold uppercase tracking-wider text-gray-400">{l}</p><p className={`text-lg font-bold ${c}`}>{v ?? '…'}</p></div>))}</div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-[2fr_1fr] gap-4">
        <div className="bg-white rounded-2xl shadow-soft p-5">
          <div className="flex justify-between"><div><p className="text-sm font-bold uppercase text-gray-900">Collection Trajectory</p><p className="text-[10px] uppercase tracking-wider text-gray-400">Daily payment flow · {inr(d?.rangeCollection)} in range</p></div><span className="flex items-center gap-1 text-[10px] font-semibold text-indigo-600"><span className="w-2 h-2 rounded-full bg-indigo-500" /> Amount</span></div>
          <div className="h-72 mt-3">{d && <ResponsiveContainer><AreaChart data={d.series}><defs><linearGradient id="schg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity={0.25} /><stop offset="100%" stopColor="#6366f1" stopOpacity={0} /></linearGradient></defs>
            <XAxis dataKey="date" tickFormatter={(v) => v.slice(5)} tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} width={70} /><Tooltip formatter={(v) => inr(v)} labelFormatter={fmtDate} />
            <Area type="monotone" dataKey="amount" stroke="#6366f1" strokeWidth={2.5} fill="url(#schg)" /></AreaChart></ResponsiveContainer>}</div>
        </div>
        <div className="bg-white rounded-2xl shadow-soft p-5">
          <p className="text-sm font-bold uppercase text-gray-900">Scheme Popularity</p>
          {d && !d.popularity.length && <p className="text-xs text-gray-400 mt-10 text-center">No enrollments yet</p>}
          {d && d.popularity.length > 0 && <>
            <div className="h-52"><ResponsiveContainer><PieChart><Pie data={d.popularity} dataKey="accounts" nameKey="name" innerRadius={60} outerRadius={80} paddingAngle={3}>{d.popularity.map((p, i) => <Cell key={p.schemeId} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
            <ul className="space-y-1.5">{d.popularity.map((p, i) => <li key={p.schemeId} className="flex items-center gap-2 text-xs"><span className="w-2.5 h-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} /><span className="flex-1 font-semibold text-gray-700">{p.name}</span><span className="text-gray-500">{p.accounts} a/c</span><span className="font-mono text-gray-900">{inr(p.collected)}</span></li>)}</ul>
          </>}
        </div>
      </div>
    </div>
  );
}

// ── Scheme Management ────────────────────────────────────

const TABS = [['ACTIVE', 'Active'], ['MATURED', 'Redeemable'], ['CLOSED', 'Closed'], ['CANCELLED', 'Cancelled']];
export function SchemeManagementPage() {
  const meta = useFinanceMeta();
  const staff = useStaff();
  const plans = usePlans(0, true);
  const [f, setF] = useState({ search: '', branchId: '', staffId: '', schemeId: '', status: 'ACTIVE' });
  const [q, setQ] = useState('');
  const [view, setView] = useState('grid');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [enrolling, setEnrolling] = useState(() => new URLSearchParams(window.location.search).get('new') === '1');
  const [paying, setPaying] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [editing, setEditing] = useState(null);
  const [settling, setSettling] = useState(null);
  const refresh = useCallback(() => setReload((n) => n + 1), []);
  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, search: q.trim() })), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [f]);
  useEffect(() => {
    setError('');
    api.get('/schemes/enrollments', { params: { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load accounts')); setData({ data: [], counts: {}, pages: 1 }); });
  }, [f, page, reload]);
  const rows = data?.data || [];
  const sel = `${IN.replace('w-full ', '')}`;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={CheckCircle2} title="Scheme Management & Accounts" badge="Maturity & Settlement" subtitle="Manage customer scheme enrollments, collect installments, and process maturity or closures" onRefresh={refresh}>
        <DarkBtn icon={Plus} onClick={() => setEnrolling(true)}>New Enrollment</DarkBtn>
      </SchemeHead>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[12rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer, account…" className={`${IN} pl-9`} aria-label="Search accounts" /></div>
        <select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })} className={`${sel} w-44`} aria-label="Branch"><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <select value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })} className={`${sel} w-40`} aria-label="Staff"><option value="">All Staff</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select value={f.schemeId} onChange={(e) => setF({ ...f, schemeId: e.target.value })} className={`${sel} w-40`} aria-label="Scheme"><option value="">All Schemes</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <div className="inline-flex rounded-lg border border-gray-200 p-0.5">{TABS.map(([v, l]) => <button key={v} onClick={() => setF({ ...f, status: v })} aria-pressed={f.status === v} className={`h-8 px-3 rounded-md text-[11px] font-bold uppercase ${f.status === v ? 'bg-brand-50 text-brand-700' : 'text-gray-500'}`}>{l}{data?.counts?.[v] ? <span className="ml-1 text-[10px] text-gray-400">{data.counts[v]}</span> : null}</button>)}</div>
        <div className="flex rounded-lg border border-gray-200 p-0.5">{[['grid', LayoutGrid], ['list', List]].map(([v, I]) => <button key={v} onClick={() => setView(v)} aria-pressed={view === v} aria-label={`${v} view`} className={`w-8 h-8 rounded-md flex items-center justify-center ${view === v ? 'bg-gray-900 text-white' : 'text-gray-500'}`}><I className="w-4 h-4" /></button>)}</div>
        <DarkBtn icon={Plus} onClick={() => setEnrolling(true)} className="rounded-lg">Enroll Customer</DarkBtn>
      </div>
      {error && <Alert>{error}</Alert>}
      {data?.counts?.PENDING > 0 && <Alert tone="amber">{data.counts.PENDING} enrollment(s) are awaiting approval in Enrollment Approvals.</Alert>}
      {!data && <p className="text-sm text-gray-400">Loading…</p>}
      {data && !rows.length && <div className="bg-white rounded-2xl shadow-soft py-14 text-center text-sm text-gray-400">No {TABS.find(([v]) => v === f.status)?.[1].toLowerCase()} accounts.</div>}
      {view === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">{rows.map((a) => <AccountCard key={a.id} a={a} onPay={() => setPaying(a)} onLedger={() => setLedger(a.id)} onEdit={() => setEditing(a)} onFinish={() => setSettling({ a, mode: 'finish' })} onRepay={() => setSettling({ a, mode: 'repay' })} />)}</div>
      ) : rows.length > 0 && (
        <div className="bg-white rounded-2xl shadow-soft overflow-x-auto"><table className="w-full"><thead className="border-b border-gray-100"><tr>{['Account', 'Customer', 'Scheme', 'Branch', 'Paid', 'Next Due', 'Status', ''].map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
          <tbody>{rows.map((a) => (
            <tr key={a.id} className="border-b border-gray-50 text-xs">
              <td className="px-3 py-2.5 font-mono font-semibold text-brand-600">{a.accountNo}</td><td className="px-3 py-2.5"><b>{a.customer?.name}</b><span className="block text-[10px] text-gray-400">{a.customer?.phone}</span></td>
              <td className="px-3 py-2.5">{a.scheme?.name}</td><td className="px-3 py-2.5">{a.branch}</td><td className="px-3 py-2.5 font-mono">{inr(a.paidAmount)} · {a.paidCount}/{a.installments}</td>
              <td className={`px-3 py-2.5 ${a.overdue ? 'text-red-600 font-semibold' : ''}`}>{fmtDate(a.nextDueDate)}</td><td className="px-3 py-2.5"><SChip s={a.status} /></td>
              <td className="px-3 py-2.5"><div className="flex gap-1 justify-end">{a.status === 'ACTIVE' && <button onClick={() => setPaying(a)} className="h-8 px-3 rounded-lg bg-brand-500 text-white text-[10px] font-bold uppercase">Payment</button>}<button onClick={() => setLedger(a.id)} className="h-8 px-3 rounded-lg border border-gray-200 text-[10px] font-bold uppercase">Ledger</button></div></td>
            </tr>))}</tbody></table></div>
      )}
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={24} onPage={setPage} />}
      {enrolling && <EnrollWizard onClose={() => setEnrolling(false)} onSaved={(a) => { setEnrolling(false); refresh(); printAppForm(a); }} />}
      {paying && <PaymentDialog account={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); refresh(); }} />}
      {ledger && <LedgerDialog id={ledger} onClose={() => setLedger(null)} />}
      {editing && <EditDialog account={editing} staff={staff} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      {settling && <SettleDialog account={settling.a} mode={settling.mode} onClose={() => setSettling(null)} onDone={() => { setSettling(null); refresh(); }} />}
    </div>
  );
}

function AccountCard({ a, onPay, onLedger, onEdit, onFinish, onRepay }) {
  return (
    <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-col gap-3 text-xs">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center shrink-0"><User className="w-4 h-4 text-gray-500" /></span>
        <div className="min-w-0 flex-1"><p className="text-sm font-bold text-gray-900 truncate">{a.customer?.name}</p><p className="text-[10px] text-gray-500 truncate"><span className="font-mono">{a.accountNo}</span> · <span className="text-brand-600 font-semibold">{a.customer?.phone}</span></p>
          <p className="text-[10px] text-gray-400 truncate">{a.branch}{a.staff ? ` · ${a.staff}` : ''}</p></div>
        <SChip s={a.status} />
      </div>
      <div className="flex justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Next Due Date</span><span className={`font-bold ${a.overdue ? 'text-red-600' : 'text-brand-600'}`}>{a.nextDueDate ? fmtDate(a.nextDueDate) : '—'}</span></div>
      {a.customer?.address && <div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Address</p><p className="text-gray-600 line-clamp-2">{a.customer.address}</p></div>}
      <div className="grid grid-cols-2 gap-2"><span><span className="block text-[10px] uppercase text-gray-400">Start Date</span>{fmtDate(a.startDate)}</span><span><span className="block text-[10px] uppercase text-gray-400">End Date</span>{fmtDate(a.maturityDate)}</span></div>
      <div><div className="flex justify-between text-[10px] font-bold uppercase tracking-wider"><span className="text-gray-400">Installment Journey</span><span className="text-brand-600">{a.paidCount} / {a.installments} {a.scheme?.emiType === 'SINGLE' ? 'payment' : 'installments'}</span></div>
        <div className="mt-1.5 h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className="h-full bg-brand-500" style={{ width: `${Math.min(100, (a.paidCount / a.installments) * 100)}%` }} /></div></div>
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-gray-50 p-3"><span><span className="block text-[10px] uppercase text-gray-400">Total Paid</span><b className="text-base font-mono">{inr(a.paidAmount)}</b></span><span><span className="block text-[10px] uppercase text-gray-400">Scheme</span><b className="uppercase">{a.scheme?.name}</b><span className="block text-[10px] text-amber-600">{a.goldWt?.toFixed(3)} g gold</span></span></div>
      {a.lastPayments.length > 0 && <div><div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-gray-400"><span>Payment History</span><button onClick={onLedger} className="text-brand-600">Show all</button></div>
        <ul className="mt-1 space-y-0.5">{a.lastPayments.map((p) => <li key={p.receiptNo} className="flex justify-between text-[11px] text-gray-600"><span>{fmtDate(p.date)}</span><span className="font-mono">{inr(p.amount)}</span></li>)}</ul></div>}
      <div className="mt-auto space-y-2">
        {a.status === 'ACTIVE' && <button onClick={onPay} className="w-full h-9 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-bold uppercase">Payment</button>}
        <div className="grid grid-cols-3 gap-2">{[['Ledger', onLedger], ['App Form', () => printAppForm(a)], ['Edit', onEdit]].map(([l, fn]) => <button key={l} onClick={fn} className="h-8 rounded-lg border border-gray-200 bg-gray-50 text-[10px] font-bold uppercase text-gray-600 hover:text-gray-900">{l}</button>)}</div>
        {['ACTIVE', 'MATURED'].includes(a.status) && a.paidAmount > 0 && <div className="grid grid-cols-2 gap-2"><button onClick={onFinish} className="flex items-center justify-center gap-1 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold uppercase"><Flag className="w-3.5 h-3.5" /> Finish</button><button onClick={onRepay} className="flex items-center justify-center gap-1 h-9 rounded-lg bg-red-50 border border-red-200 text-red-600 text-[10px] font-bold uppercase"><RotateCcw className="w-3.5 h-3.5" /> Repay</button></div>}
        {a.closeType && <p className={`rounded-lg px-3 py-2 text-[11px] ${a.closeType === 'REDEEMED' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-50 text-gray-600'}`}>{a.closeType === 'REDEEMED' ? `Redeemed into advance ${a.advanceNo || ''}${a.bonusAmount ? ` (bonus ${inr(a.bonusAmount)})` : ''}` : `Refunded ${inr(a.refundAmount)}${a.deduction ? ` after ${inr(a.deduction)} deduction` : ''}`}</p>}
      </div>
    </div>
  );
}

function EnrollWizard({ onClose, onSaved }) {
  const meta = useFinanceMeta();
  const staff = useStaff();
  const plans = usePlans();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ branchId: '', schemeId: '', customer: null, staffId: '', startDate: today(), emiAmount: '', multiplier: '1', nomineeName: '', nomineeRelation: '', remarks: '' });
  const [adding, setAdding] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const plan = plans.find((p) => p.id === f.schemeId);
  const offered = plans.filter((p) => !p.branchId || !f.branchId || p.branchId === f.branchId);
  const emi = !plan ? 0 : plan.emiType === 'MULTIPLIER' ? plan.baseEmi * (num(f.multiplier) || 1) : ['FLEXIBLE', 'SINGLE'].includes(plan.emiType) ? (num(f.emiAmount) || plan.baseEmi) : plan.baseEmi;
  const next = () => {
    setError('');
    if (step === 0) {
      if (!f.branchId) return setError('Choose the enrollment branch');
      if (!plan) return setError('Choose the scheme');
      if (!f.customer) return setError('Choose or create the customer');
      if (['FLEXIBLE', 'SINGLE'].includes(plan.emiType) && f.emiAmount && num(f.emiAmount) < plan.baseEmi) return setError(`The amount cannot be less than ${inr(plan.baseEmi)}`);
    }
    setStep((s) => s + 1);
  };
  const save = async () => {
    setError(''); setBusy(true);
    try {
      const { data } = await api.post('/schemes/enrollments', { schemeId: f.schemeId, branchId: f.branchId, customerId: f.customer.id, staffId: f.staffId || null, startDate: f.startDate,
        emiAmount: f.emiAmount || undefined, multiplier: plan.emiType === 'MULTIPLIER' ? f.multiplier : undefined, nomineeName: f.nomineeName, nomineeRelation: f.nomineeRelation, remarks: f.remarks });
      onSaved(data);
    } catch (e) { setError(errText(e, 'Could not enroll')); setBusy(false); }
  };
  const S = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="New Scheme Enrollment" subtitle="Register a new customer for a monthly installment scheme" onClose={onClose} size="max-w-3xl"
      footer={<><button onClick={step ? () => setStep((s) => s - 1) : onClose} className="h-11 px-6 rounded-xl border border-gray-200 text-xs font-bold uppercase tracking-wider text-gray-600">{step ? 'Back' : 'Dismiss'}</button>
        {step < 2 ? <DarkBtn icon={ChevronRight} onClick={next} className="h-11 rounded-xl px-8">Proceed</DarkBtn> : <DarkBtn icon={CheckCircle2} onClick={save} disabled={busy} className="h-11 rounded-xl px-8">{busy ? 'Saving…' : 'Enroll & Print Form'}</DarkBtn>}</>}>
      <Steps steps={[['Details', User], ['Documentation', FileText], ['Review', CheckCircle2]]} at={step} />
      {step === 0 && <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4">
          <label><span className={LB}>Enrollment Branch</span><select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value, schemeId: '' })} className={IN}><option value="">Choose Branch…</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LB}>Scheme Selection</span><select value={f.schemeId} onChange={S('schemeId')} className={IN}><option value="">Select Scheme…</option>{offered.map((p) => <option key={p.id} value={p.id}>{p.name} · {EMI[p.emiType][0]} · {inr(p.baseEmi)}</option>)}</select></label>
          {plan && <p className="md:col-span-2 text-[11px] text-gray-600">{EMI[plan.emiType][0]} · {plan.emiType === 'SINGLE' ? `one payment, matures in ${plan.duration} month(s)` : `${plan.duration} installments every ${freqLabel(plan)}`} · {plan.requiresApproval ? 'needs approval before the first payment' : 'active straight away'}</p>}
        </div>
        <div><div className="flex items-center justify-between"><span className={LB}>Customer Identification</span><button onClick={() => setAdding({ name: '' })} className="flex items-center gap-1 h-7 px-3 rounded-full border border-brand-200 text-[10px] font-bold uppercase text-brand-600"><Plus className="w-3 h-3" /> Create New</button></div>
          <div className="md:w-1/2"><CustomerPicker value={f.customer} onPick={(c) => setF({ ...f, customer: c })} onNew={(name) => setAdding({ name })} type="B2C" placeholder="Search customer by name, phone, or ID…" /></div></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-gray-100 pt-4">
          <label><span className={LB}>Assign Representative</span><select value={f.staffId} onChange={S('staffId')} className={IN}><option value="">Select Staff…</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label><span className={LB}>Commencement Date</span><input type="date" value={f.startDate} onChange={S('startDate')} className={IN} /></label>
          {plan?.emiType === 'MULTIPLIER' && <label><span className={LB}>Multiplier (× {inr(plan.baseEmi)})</span><input value={f.multiplier} onChange={S('multiplier')} inputMode="numeric" className={IN} /></label>}
          {['FLEXIBLE', 'SINGLE'].includes(plan?.emiType) && <label><span className={LB}>{plan.emiType === 'SINGLE' ? 'Deposit Amount ₹' : 'Monthly Amount ₹'} (min {inr(plan.baseEmi)})</span><input value={f.emiAmount} onChange={S('emiAmount')} inputMode="decimal" placeholder={String(plan.baseEmi)} className={IN} /></label>}
        </div>
      </div>}
      {step === 1 && <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label><span className={LB}>Nominee Name</span><input value={f.nomineeName} onChange={S('nomineeName')} className={IN} /></label>
        <label><span className={LB}>Relation</span><input value={f.nomineeRelation} onChange={S('nomineeRelation')} placeholder="e.g. Spouse" className={IN} /></label>
        <label className="md:col-span-2"><span className={LB}>Remarks</span><textarea value={f.remarks} onChange={S('remarks')} rows={3} className={`${IN} h-auto py-2`} /></label>
        <p className="md:col-span-2 text-[11px] text-gray-400">The application form prints after saving, with the scheme's terms, for the customer to sign.</p>
      </div>}
      {step === 2 && plan && <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {[['Customer', `${f.customer.name} · ${f.customer.phone || ''}`], ['Branch', meta.branches.find((b) => b.id === f.branchId)?.name], ['Scheme', `${plan.name} (${EMI[plan.emiType][0]})`], ['EMI', inr(emi)],
          ['Installments', plan.emiType === 'SINGLE' ? '1' : plan.duration], ['Commencement', fmtDate(f.startDate)], ['Representative', staff.find((s) => s.id === f.staffId)?.name || '—'], ['Nominee', f.nomineeName ? `${f.nomineeName}${f.nomineeRelation ? ` (${f.nomineeRelation})` : ''}` : '—'],
          ['Target', inr(plan.emiType === 'SINGLE' ? emi : emi * plan.duration)], ['Status after saving', plan.requiresApproval ? 'Awaiting approval' : 'Active']].map(([l, v]) => <div key={l} className="flex justify-between border-b border-gray-50 py-1.5"><span className="text-gray-500">{l}</span><b className="text-gray-900 text-right">{v}</b></div>)}
      </div>}
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      {adding && <CustomerWizard initialName={adding.name} partyType="B2C" onClose={() => setAdding(null)} onSaved={(c) => { setAdding(null); setF((x) => ({ ...x, customer: c })); }} />}
    </Modal>
  );
}

function PaymentDialog({ account: a, onClose, onDone }) {
  const [f, setF] = useState({ amount: String(a.emiAmount), method: 'CASH', accountId: '', date: today(), reference: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cash = useAccounts('CASH_IN_HAND'), bank = useAccounts('BANK_ACCOUNTS');
  const accs = f.method === 'CASH' ? cash : bank;
  useEffect(() => { if (accs.length === 1 && !f.accountId) setF((x) => ({ ...x, accountId: accs[0].id })); }, [accs, f.accountId]);
  const multi = ['FIXED', 'MULTIPLIER'].includes(a.scheme?.emiType);
  const left = a.installments - a.paidCount;
  const save = async () => {
    setError('');
    if (!f.accountId) return setError(`Choose the ${f.method === 'CASH' ? 'cash' : 'bank'} account`);
    setBusy(true);
    try { const { data } = await api.post(`/schemes/enrollments/${a.id}/payments`, f); printReceipt(data.payment); onDone(data); }
    catch (e) { setError(errText(e, 'Could not take the payment')); setBusy(false); }
  };
  return (
    <Modal title={`Collect Installment ${a.nextInstallment}`} subtitle={`${a.accountNo} · ${a.customer?.name}`} onClose={onClose} size="max-w-md"
      footer={<><button onClick={onClose} className="px-4 h-10 rounded-lg text-sm text-gray-600">Cancel</button><DarkBtn icon={Receipt} onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Receive & Print'}</DarkBtn></>}>
      <div className="space-y-3">
        <div className="rounded-xl bg-gray-50 p-3 text-xs grid grid-cols-2 gap-2"><span>Scheme<b className="block">{a.scheme?.name}</b></span><span>EMI<b className="block font-mono">{inr(a.emiAmount)}</b></span><span>Paid<b className="block">{a.paidCount}/{a.installments} · {inr(a.paidAmount)}</b></span><span>Due date<b className={`block ${a.overdue ? 'text-red-600' : ''}`}>{fmtDate(a.nextDueDate)}</b></span></div>
        {multi && left > 1 && <div className="flex flex-wrap gap-1">{Array.from({ length: Math.min(left, 6) }, (_, i) => i + 1).map((k) => <button key={k} onClick={() => setF({ ...f, amount: String(a.emiAmount * k) })} className={`h-7 px-2.5 rounded-full border text-[11px] font-semibold ${num(f.amount) === a.emiAmount * k ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600'}`}>{k} EMI{k > 1 ? 's' : ''}</button>)}</div>}
        <label className="block"><span className={LB}>Amount ₹</span><input value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} inputMode="decimal" readOnly={a.scheme?.emiType === 'SINGLE'} className={`${IN} font-mono text-lg`} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label><span className={LB}>Mode</span><select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value, accountId: '' })} className={IN}><option value="CASH">Cash</option><option value="BANK">Bank / UPI / Card</option></select></label>
          <label><span className={LB}>Account *</span><select value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })} className={IN}><option value="">Choose…</option>{accs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label><span className={LB}>Date</span><input type="date" value={f.date} max={today()} onChange={(e) => setF({ ...f, date: e.target.value })} className={IN} /></label>
          <label><span className={LB}>Reference</span><input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="UPI / cheque no" className={IN} /></label>
        </div>
        {error && <Alert>{error}</Alert>}
        <p className="text-[10px] text-gray-400">Posts a receipt voucher: cash / bank to Customer Scheme Deposits. The gold equivalent uses today's rate for the scheme's purity.</p>
      </div>
    </Modal>
  );
}

function LedgerDialog({ id, onClose }) {
  const [a, setA] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/schemes/enrollments/${id}`).then((r) => setA(r.data)).catch((e) => setError(errText(e, 'Could not load the account'))); }, [id]);
  return (
    <Modal title={a ? `${a.accountNo} · ${a.customer?.name}` : 'Ledger'} subtitle="Scheme passbook" onClose={onClose} size="max-w-3xl"
      footer={a && <button onClick={() => printLedger(a)} className="flex items-center gap-1 px-4 h-9 rounded-lg border border-gray-200 text-sm"><Printer className="w-4 h-4" /> Print Passbook</button>}>
      {error && <Alert>{error}</Alert>}
      {!a ? <p className="text-sm text-gray-400">Loading…</p> : <>
        <div className="flex flex-wrap gap-4 text-xs text-gray-600 mb-3"><SChip s={a.status} /><span>{a.scheme?.name}</span><span>Start {fmtDate(a.startDate)} · maturity {fmtDate(a.maturityDate)}</span><span>EMI {inr(a.emiAmount)}</span><span>{a.paidCount}/{a.installments} paid · {inr(a.paidAmount)} · {a.goldWt?.toFixed(3)} g</span></div>
        <table className="w-full text-xs"><thead><tr className="text-[10px] uppercase text-gray-400 border-b border-gray-100"><th className="text-left py-1.5">Receipt</th><th className="text-left">Date</th><th className="text-left">Inst.</th><th className="text-left">Mode</th><th className="text-right">Amount</th><th className="text-right">Rate</th><th className="text-right">Gold (g)</th><th className="text-left pl-3">Status</th></tr></thead>
          <tbody>{!a.payments.length && <tr><td colSpan={8} className="py-6 text-center text-gray-400">No payments yet</td></tr>}
            {a.payments.map((p) => <tr key={p.id} className={`border-b border-gray-50 ${p.status === 'CANCELLED' ? 'text-gray-400 line-through' : ''}`}><td className="py-1.5 font-mono">{p.receiptNo}</td><td>{fmtDate(p.date)}</td><td>{p.installmentFrom}{p.installmentTo > p.installmentFrom ? `–${p.installmentTo}` : ''}</td><td>{p.method}</td><td className="text-right font-mono">{inr(p.amount)}</td><td className="text-right font-mono">{p.rate ? inr(p.rate) : '—'}</td><td className="text-right font-mono">{p.goldWt ?? '—'}</td><td className="pl-3"><SChip s={p.status} /></td></tr>)}</tbody></table>
      </>}
    </Modal>
  );
}

function EditDialog({ account: a, staff, onClose, onSaved }) {
  const [f, setF] = useState({ staffId: a.staffId || '', nomineeName: a.nomineeName || '', nomineeRelation: a.nomineeRelation || '', remarks: a.remarks || '' });
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const save = async () => { setError(''); try { await api.put(`/schemes/enrollments/${a.id}`, f); onSaved(); } catch (e) { setError(errText(e, 'Could not save')); } };
  return (
    <Modal title={`Edit ${a.accountNo}`} subtitle={a.customer?.name} onClose={onClose} size="max-w-md"
      footer={<>{['PENDING', 'ACTIVE'].includes(a.status) && a.paidCount === 0 && <button onClick={() => setCancelling(true)} className="mr-auto px-3 h-9 rounded-lg text-sm text-red-600">Cancel account</button>}<button onClick={onClose} className="px-4 h-9 rounded-lg text-sm text-gray-600">Close</button><DarkBtn icon={CheckCircle2} onClick={save}>Save</DarkBtn></>}>
      <div className="space-y-3">
        <label className="block"><span className={LB}>Representative</span><select value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })} className={IN}><option value="">—</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-2"><label><span className={LB}>Nominee</span><input value={f.nomineeName} onChange={(e) => setF({ ...f, nomineeName: e.target.value })} className={IN} /></label><label><span className={LB}>Relation</span><input value={f.nomineeRelation} onChange={(e) => setF({ ...f, nomineeRelation: e.target.value })} className={IN} /></label></div>
        <label className="block"><span className={LB}>Remarks</span><input value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} className={IN} /></label>
        <p className="text-[10px] text-gray-400">The scheme, EMI and dates cannot change after enrollment.</p>
        {error && <Alert>{error}</Alert>}
      </div>
      {cancelling && <ReasonDialog title={`Cancel ${a.accountNo}?`} label="Reason *" confirm="Cancel account" onClose={() => setCancelling(false)} onSubmit={async (reason) => { await api.post(`/schemes/enrollments/${a.id}/cancel`, { reason }); setCancelling(false); onSaved(); }} />}
    </Modal>
  );
}

// ── Enrollment Approvals ─────────────────────────────────

export function EnrollmentApprovalsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [rejecting, setRejecting] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { api.get('/schemes/enrollments', { params: { status: 'PENDING', limit: 100 } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load')); setData({ data: [] }); }); }, [reload]);
  const approve = async (a) => { setError(''); setBusy(a.id); try { await api.post(`/schemes/enrollments/${a.id}/approve`); setReload((n) => n + 1); } catch (e) { setError(errText(e, 'Could not approve')); } finally { setBusy(''); } };
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={UserCheck} title="Enrollment Approvals" badge="Verification" subtitle="Review new scheme enrollments before collections start" onRefresh={() => setReload((n) => n + 1)} />
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="border-b border-gray-100"><tr>{['Account', 'Customer', 'Scheme', 'EMI', 'Commencement', 'Branch / Staff', 'Enrolled By', ''].map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={8} className="px-4 py-14 text-center"><CheckCircle2 className="w-6 h-6 mx-auto text-emerald-300 mb-2" /><p className="text-sm text-gray-500">No enrollments waiting for approval</p></td></tr>}
            {rows.map((a) => (
              <tr key={a.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2.5 font-mono font-semibold text-brand-600">{a.accountNo}</td><td className="px-3 py-2.5"><b>{a.customer?.name}</b><span className="block text-[10px] text-gray-400">{a.customer?.phone}</span></td>
                <td className="px-3 py-2.5">{a.scheme?.name} <Chip s={a.scheme?.emiType} tone={EMI_TONE[a.scheme?.emiType]} /></td><td className="px-3 py-2.5 font-mono">{inr(a.emiAmount)} × {a.installments}</td>
                <td className="px-3 py-2.5">{fmtDate(a.startDate)}</td><td className="px-3 py-2.5">{a.branch}<span className="block text-[10px] text-gray-400">{a.staff || '—'}</span></td><td className="px-3 py-2.5">{a.createdBy || '—'}</td>
                <td className="px-3 py-2.5"><div className="flex justify-end gap-1"><button onClick={() => printAppForm(a)} aria-label="Print form" className="p-1.5 text-gray-500"><Printer className="w-4 h-4" /></button>
                  <button onClick={() => setRejecting(a)} className="h-8 px-3 rounded-lg border border-red-200 text-red-600 text-[10px] font-bold uppercase">Reject</button>
                  <button onClick={() => approve(a)} disabled={busy === a.id} className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-[10px] font-bold uppercase disabled:opacity-50">Approve</button></div></td>
              </tr>
            ))}
          </tbody></table>
      </div>
      {rejecting && <ReasonDialog title={`Reject ${rejecting.accountNo}?`} label="Reason *" confirm="Reject" onClose={() => setRejecting(null)} onSubmit={async (reason) => { await api.post(`/schemes/enrollments/${rejecting.id}/reject`, { reason }); setRejecting(null); setReload((n) => n + 1); }} />}
    </div>
  );
}

// ── Scheme Master ────────────────────────────────────────

export function SchemeMasterPage() {
  const meta = useFinanceMeta();
  const [f, setF] = useState({ search: '', branchId: '', emiType: '', status: '' });
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  useEffect(() => { const t = setTimeout(() => { api.get('/schemes/plans', { params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).then((r) => setRows(r.data)).catch((e) => { setError(errText(e, 'Could not load schemes')); setRows([]); }); }, 250); return () => clearTimeout(t); }, [f, reload]);
  const del = async (p) => { setError(''); try { await api.delete(`/schemes/plans/${p.id}`); setDeleting(null); setReload((n) => n + 1); } catch (e) { setDeleting(null); setError(errText(e, 'Could not delete')); } };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={Layers} title="Scheme Master Configurations" badge="Scheme Master" subtitle="Define baseline structural parameters, durations, and bonus rules for customer schemes" onRefresh={() => setReload((n) => n + 1)}>
        <DarkBtn icon={Plus} onClick={() => setEditing({})}>New Scheme</DarkBtn>
      </SchemeHead>
      <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 md:grid-cols-[2fr_1fr_1fr_1fr] gap-3">
        <label><span className={LB}>Search Schemes</span><div className="relative"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} placeholder="Find by scheme name or description…" className={`${IN} pl-9`} /></div></label>
        <label><span className={LB}>By Branch</span><select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })} className={IN}><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label><span className={LB}>EMI Type</span><select value={f.emiType} onChange={(e) => setF({ ...f, emiType: e.target.value })} className={IN}><option value="">All EMI Types</option>{Object.entries(EMI).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label><span className={LB}>Status</span><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={IN}><option value="">All Status</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></label>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="border-b border-gray-100"><tr>{['Scheme Details', 'Branch', 'Attributes', 'Numbering', 'Actions'].map((h) => <Th key={h} right={h === 'Actions'}>{h}</Th>)}</tr></thead>
          <tbody>
            {!rows && <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {rows && !rows.length && <tr><td colSpan={5} className="px-4 py-14 text-center text-sm text-gray-400">No schemes yet. Use + New Scheme.</td></tr>}
            {rows?.map((p) => (
              <tr key={p.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-3"><div className="flex items-start gap-3">{p.logo ? <img src={p.logo} alt="" className="w-9 h-9 rounded-lg object-cover" /> : <span className="w-9 h-9 rounded-lg bg-brand-50 flex items-center justify-center"><Layers className="w-4 h-4 text-brand-500" /></span>}
                  <div className="min-w-0"><p className="font-bold uppercase text-gray-900">{p.name}{!p.isActive && <span className="ml-2 text-[10px] text-red-500">INACTIVE</span>}</p><p className="text-gray-500 truncate max-w-[22rem]">{p.description || '—'}</p>
                    <div className="flex gap-1 mt-1"><Chip s={EMI[p.emiType][0].toUpperCase()} tone={EMI_TONE[p.emiType]} /><Chip s={`${p.agreements} agreement(s) linked`} tone="bg-indigo-50 text-indigo-700 border-indigo-200" />{p.enrollments > 0 && <Chip s={`${p.enrollments} account(s)`} />}</div></div></div></td>
                <td className="px-3 py-3 font-bold uppercase">{p.branch}</td>
                <td className="px-3 py-3 text-[11px]"><span className="text-gray-400">DURATION:</span> {p.duration} {p.emiType === 'SINGLE' ? 'MONTHS' : 'INSTALLMENTS'} · <span className="text-gray-400">EMI:</span> {inr(p.baseEmi)}<br /><span className="text-gray-400">CHECK IN:</span> {p.emiType === 'SINGLE' ? '—' : freqLabel(p).toUpperCase()} · <span className="text-gray-400">GOLD:</span> {p.purity || '—'} · {p.requiresApproval ? 'approval' : 'auto-active'}</td>
                <td className="px-3 py-3 font-mono text-[11px]">{p.accountPrefix}/…<br /><span className="text-gray-400">{p.receiptPrefix}/…</span></td>
                <td className="px-3 py-3"><div className="flex justify-end gap-1"><button onClick={() => setEditing(p)} aria-label="Edit" className="p-1.5 text-gray-400 hover:text-gray-900"><Pencil className="w-4 h-4" /></button><button onClick={() => setDeleting(p)} aria-label="Delete" className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></div></td>
              </tr>
            ))}
          </tbody></table>
      </div>
      {editing && <SchemeForm plan={editing} branches={meta.branches} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload((n) => n + 1); }} />}
      {deleting && <Modal title={`Delete ${deleting.name}?`} onClose={() => setDeleting(null)} size="max-w-sm" footer={<><button onClick={() => setDeleting(null)} className="px-4 h-9 rounded-lg text-sm text-gray-600">Keep</button><button onClick={() => del(deleting)} className="px-4 h-9 rounded-lg bg-red-600 text-white text-sm font-semibold">Delete</button></>}><p className="text-sm text-gray-600">Its agreements are deleted too. A scheme with enrollments cannot be deleted; mark it inactive instead.</p></Modal>}
    </div>
  );
}

function SchemeForm({ plan, branches, onClose, onSaved }) {
  const { purities } = useLookups();
  const initials = (s) => s.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 4);
  const [f, setF] = useState(() => ({ name: '', description: '', terms: '', logo: '', branchId: '', emiType: 'FIXED', duration: '11', baseEmi: '', frequencyValue: '1', frequencyUnit: 'MONTHS', purityId: '', accountPrefix: '', receiptPrefix: '', requiresApproval: true, isActive: true,
    ...Object.fromEntries(Object.entries(plan).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, typeof v === 'number' ? String(v) : v])) }));
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const S = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pickLogo = (file) => { if (!file) return; if (file.size > 150000) return setError('The logo must be under 150 KB'); const r = new FileReader(); r.onload = () => setF((x) => ({ ...x, logo: r.result })); r.readAsDataURL(file); };
  const next = () => {
    setError('');
    if (step === 0) {
      if (!f.name.trim()) return setError('Enter the scheme name');
      if (!(num(f.baseEmi) > 0)) return setError('Enter the base EMI amount');
      if (!(Number(f.duration) >= 1)) return setError('Enter the duration');
      setF((x) => ({ ...x, accountPrefix: x.accountPrefix || `${initials(x.name)}AC`, receiptPrefix: x.receiptPrefix || `${initials(x.name)}RC` }));
    }
    if (step === 1 && (!f.accountPrefix.trim() || !f.receiptPrefix.trim())) return setError('Enter both number prefixes');
    setStep((s) => s + 1);
  };
  const save = async () => {
    setError(''); setBusy(true);
    try { const body = { ...f, logo: f.logo || null }; if (plan.id) await api.put(`/schemes/plans/${plan.id}`, body); else await api.post('/schemes/plans', body); onSaved(); }
    catch (e) { setError(errText(e, 'Could not save the scheme')); setBusy(false); }
  };
  const year = (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${String(y + 1).slice(2)}`; })();
  return (
    <Modal title={plan.id ? `Edit ${plan.name}` : 'New Scheme'} subtitle="Configure rules & parameters" onClose={onClose} size="max-w-xl"
      footer={<>{step > 0 && <button onClick={() => setStep((s) => s - 1)} className="flex items-center gap-1 px-4 h-11 rounded-xl border border-gray-200 text-xs font-bold uppercase"><ChevronLeft className="w-4 h-4" /> Back</button>}
        {step < 2 ? <DarkBtn icon={ChevronRight} onClick={next} className="h-11 rounded-xl flex-1">Next</DarkBtn> : <DarkBtn icon={CheckCircle2} onClick={save} disabled={busy} className="h-11 rounded-xl flex-1">{busy ? 'Saving…' : 'Save Scheme'}</DarkBtn>}</>}>
      <Steps steps={[['Structure', Settings], ['Sequences', Hash], ['Activation', CheckCircle2]]} at={step} />
      {step === 0 && <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3"><label><span className={LB}>Scheme Name</span><input value={f.name} onChange={S('name')} placeholder="e.g. Monthly Savings" className={IN} /></label>
          <label><span className={LB}>Branch Availability</span><select value={f.branchId} onChange={S('branchId')} className={IN}><option value="">Global (All Branches)</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label></div>
        <label className="block"><span className={LB}>Description</span><textarea value={f.description} onChange={S('description')} rows={2} placeholder="Short summary of this savings scheme…" className={`${IN} h-auto py-2`} /></label>
        <label className="block"><span className={LB}>Terms & Conditions</span><textarea value={f.terms} onChange={S('terms')} rows={2} placeholder="Enter terms and guidelines, each on a new line…" className={`${IN} h-auto py-2`} /></label>
        <label className="block"><span className={LB}>Scheme Logo</span><div className="flex items-center gap-3">{f.logo && <img src={f.logo} alt="" className="w-10 h-10 rounded-lg object-cover" />}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => pickLogo(e.target.files?.[0])} className="text-xs" />{f.logo && <button type="button" onClick={() => setF({ ...f, logo: '' })} className="text-xs text-red-600">Remove</button>}</div></label>
        <div><span className={LB}>EMI Scheme Type</span><div className="grid grid-cols-2 md:grid-cols-4 gap-2">{Object.entries(EMI).map(([k, [l, d, I]]) => (
          <button key={k} type="button" onClick={() => setF({ ...f, emiType: k })} aria-pressed={f.emiType === k} className={`text-left rounded-xl border p-3 ${f.emiType === k ? 'border-brand-400 ring-2 ring-brand-100' : 'border-gray-200'}`}><I className="w-4 h-4 text-brand-500" /><p className="mt-2 text-[11px] font-bold uppercase">{l}</p><p className="text-[10px] text-gray-400">{d}</p></button>))}</div></div>
        <div className="grid grid-cols-2 gap-3"><label><span className={LB}>{f.emiType === 'SINGLE' ? 'Lock-in (months)' : 'Duration (installments)'}</span><input value={f.duration} onChange={S('duration')} inputMode="numeric" className={IN} /></label>
          <label><span className={LB}>{f.emiType === 'FIXED' ? 'Base EMI Amount ₹' : f.emiType === 'MULTIPLIER' ? 'Unit EMI ₹ (× multiplier)' : 'Minimum Amount ₹'}</span><input value={f.baseEmi} onChange={S('baseEmi')} inputMode="decimal" placeholder="0" className={IN} /></label></div>
        {f.emiType !== 'SINGLE' && <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50 p-3"><div><p className="text-[11px] font-bold uppercase">Installment Frequency</p><p className="text-[10px] text-gray-400">Set the period between installment checks</p></div>
          <div className="flex gap-2"><input value={f.frequencyValue} onChange={S('frequencyValue')} inputMode="numeric" className={`${IN.replace('w-full ', '')} w-16 text-center`} aria-label="Frequency" /><select value={f.frequencyUnit} onChange={S('frequencyUnit')} className={`${IN.replace('w-full ', '')} w-28`} aria-label="Unit"><option value="DAYS">Days</option><option value="WEEKS">Weeks</option><option value="MONTHS">Months</option></select></div></div>}
        <label className="block"><span className={LB}>Gold Conversion Purity</span><select value={f.purityId} onChange={S('purityId')} className={IN}><option value="">— No gold conversion —</option>{purities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><span className="text-[10px] text-gray-400">Each payment shows its gold weight at this purity's rate for the branch on that day.</span></label>
      </div>}
      {step === 1 && <div className="space-y-3">
        <label className="block"><span className={LB}>Account Number Prefix</span><input value={f.accountPrefix} onChange={(e) => setF({ ...f, accountPrefix: e.target.value.toUpperCase() })} placeholder="e.g. NMJ01/GFAP" className={`${IN} font-mono`} /><span className="text-[11px] text-gray-500 font-mono">Next: {f.accountPrefix || 'PREFIX'}/{year}/0001</span></label>
        <label className="block"><span className={LB}>Receipt Number Prefix</span><input value={f.receiptPrefix} onChange={(e) => setF({ ...f, receiptPrefix: e.target.value.toUpperCase() })} placeholder="e.g. NMJ01/GF" className={`${IN} font-mono`} /><span className="text-[11px] text-gray-500 font-mono">Next: {f.receiptPrefix || 'PREFIX'}/{year}/0001</span></label>
        <p className="text-[11px] text-gray-400">Numbers restart at 0001 each financial year.</p>
      </div>}
      {step === 2 && <div className="space-y-3">
        {[['requiresApproval', 'Enrollment needs approval', 'New accounts wait in Enrollment Approvals before the first payment.'], ['isActive', 'Scheme is active', 'Inactive schemes cannot take new enrollments; existing accounts continue.']].map(([k, l, d]) => (
          <label key={k} className="flex items-start gap-3 rounded-xl border border-gray-200 p-3"><input type="checkbox" checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} className="mt-1" /><span><b className="text-sm">{l}</b><span className="block text-[11px] text-gray-500">{d}</span></span></label>))}
        <div className="rounded-xl bg-gray-50 p-3 text-xs text-gray-600">{f.name} · {EMI[f.emiType][0]} · {inr(f.baseEmi)} · {f.emiType === 'SINGLE' ? `${f.duration} month lock-in` : `${f.duration} installments every ${f.frequencyValue} ${f.frequencyUnit.toLowerCase()}`}</div>
      </div>}
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
    </Modal>
  );
}

// ── Agreement ────────────────────────────────────────────

export function SchemeAgreementPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(null);
  useEffect(() => { api.get('/schemes/agreements').then((r) => setRows(r.data)).catch((e) => { setError(errText(e, 'Could not load agreements')); setRows([]); }); }, [reload]);
  const del = async (a) => { if (!window.confirm(`Delete ${a.label}?`)) return; try { await api.delete(`/schemes/agreements/${a.id}`); setReload((n) => n + 1); } catch (e) { setError(errText(e, 'Could not delete')); } };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={FileText} title="Scheme Agreement & Rules" badge="Agreement & Rules" subtitle="Define category-specific installment rules, making-charge discounts, and bonus benefits" onRefresh={() => setReload((n) => n + 1)}>
        <DarkBtn icon={Plus} onClick={() => setEditing({})}>New Agreement</DarkBtn>
      </SchemeHead>
      {error && <Alert>{error}</Alert>}
      {rows && !rows.length && <div className="bg-white rounded-2xl shadow-soft py-14 text-center text-sm text-gray-400">No agreements yet. Use + New Agreement.</div>}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {rows?.map((a) => (
          <div key={a.id} className="bg-white rounded-2xl shadow-soft p-5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2"><p className="flex items-center gap-2 font-bold uppercase text-gray-900"><FileText className="w-4 h-4 text-brand-500" /> {a.label}</p><Chip s={a.isActive ? 'ACTIVE' : 'INACTIVE'} tone={a.isActive ? ST_TONE.ACTIVE : ST_TONE.CLOSED} /></div>
            <p className="text-[10px] font-semibold uppercase text-gray-400"><span className="rounded border border-gray-200 px-1.5 py-0.5 font-mono">{a.code || 'NO_CODE'}</span> · {a.scheme?.name}</p>
            <div className="flex flex-wrap gap-1">{a.categories.length ? a.categories.map((c) => <Chip key={c} s={c.toUpperCase()} tone="bg-indigo-50 text-indigo-700 border-indigo-200" />) : <span className="text-[10px] text-gray-400">All categories</span>}</div>
            <div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">Rules Summary</p>
              <ul className="rounded-xl bg-gray-50 p-3 space-y-1.5">{a.rules.map((r, i) => <li key={i} className="flex justify-between text-xs"><span className="text-gray-600">• {r.minInstallments} Installments{r.minDays ? ` · ${r.minDays} days` : ''}</span><b className="text-gray-900">{benefitShort(r.benefitType, r.value)}</b></li>)}</ul></div>
            <div className="mt-auto flex items-center justify-between pt-2 border-t border-gray-50"><span className="text-[10px] uppercase text-gray-400">Last updated: {new Date(a.updatedAt).toLocaleDateString('en-GB')}</span>
              <span className="flex gap-1"><button onClick={() => setEditing(a)} aria-label="Edit" className="p-1.5 text-gray-400 hover:text-gray-900"><Pencil className="w-4 h-4" /></button><button onClick={() => del(a)} aria-label="Delete" className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></span></div>
          </div>
        ))}
      </div>
      {editing && <AgreementForm agreement={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload((n) => n + 1); }} />}
    </div>
  );
}

function AgreementForm({ agreement: ag, onClose, onSaved }) {
  const plans = usePlans(0, true);
  const [cats, setCats] = useState([]);
  useEffect(() => { api.get('/masters/categories', { params: { limit: 200 } }).then((r) => setCats(r.data.data || [])).catch(() => setCats([])); }, []);
  const blank = (n) => ({ minInstallments: String(n), minDays: '0', benefitType: 'MC_DISCOUNT_PCT', value: '', note: '' });
  const [f, setF] = useState(() => ({ schemeId: ag.schemeId || '', label: ag.label || '', code: ag.code || '', isActive: ag.isActive !== false, categoryIds: ag.categoryIds || [],
    rules: ag.rules?.length ? ag.rules.map((r) => ({ ...r, minInstallments: String(r.minInstallments), minDays: String(r.minDays), value: String(r.value), note: r.note || '' })) : [blank(11)] }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const plan = plans.find((p) => p.id === f.schemeId);
  useEffect(() => { if (plan && !ag.id && f.rules.length === 1 && !f.rules[0].value) setF((x) => ({ ...x, rules: [blank(plan.emiType === 'SINGLE' ? 1 : plan.duration)] })); }, [plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const setRule = (i, k, v) => setF((x) => ({ ...x, rules: x.rules.map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));
  const save = async () => {
    setError(''); setBusy(true);
    try { if (ag.id) await api.put(`/schemes/agreements/${ag.id}`, f); else await api.post('/schemes/agreements', f); onSaved(); }
    catch (e) { setError(errText(e, 'Could not save the agreement')); setBusy(false); }
  };
  const CELL = 'h-8 w-full rounded-md border border-gray-200 px-2 text-xs focus:outline-none focus:border-brand-300';
  return (
    <Modal title={ag.id ? `Edit ${ag.label}` : 'New Configuration'} subtitle="Configure rules for category-specific benefits" onClose={onClose} size="max-w-4xl"
      footer={<><p className="mr-auto text-[10px] italic text-gray-400 max-w-xs">Changes apply only to new bills or closures after saving. Historical data is unaffected.</p><button onClick={onClose} className="px-5 h-11 rounded-xl border border-gray-200 text-sm">Discard</button>
        <button onClick={save} disabled={busy} className="flex items-center gap-1.5 px-5 h-11 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><CheckCircle2 className="w-4 h-4" /> {busy ? 'Saving…' : 'Finalize Rule Set'}</button></>}>
      <div className="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-5">
        <div className="space-y-3"><p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Baseline Definition</p>
          <label className="block"><span className={LB}>Target Scheme</span><select value={f.schemeId} onChange={(e) => setF({ ...f, schemeId: e.target.value })} className={IN}><option value="">Select base scheme</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="block"><span className={LB}>Agreement Label</span><input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="e.g. Gold Premium 11 Months" className={IN} /></label>
          <div className="grid grid-cols-2 gap-2"><label><span className={LB}>Reference Code</span><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="GPA-11" className={IN} /></label>
            <label><span className={LB}>System Status</span><select value={f.isActive ? '1' : ''} onChange={(e) => setF({ ...f, isActive: !!e.target.value })} className={IN}><option value="1">Active</option><option value="">Inactive</option></select></label></div>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 space-y-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Inherited Attributes</p>
          {plan ? <p className="text-xs text-gray-700">{EMI[plan.emiType][0]} · {inr(plan.baseEmi)} · {plan.emiType === 'SINGLE' ? `${plan.duration} month lock-in` : `${plan.duration} installments every ${freqLabel(plan)}`} · {plan.branch}</p> : <p className="text-xs text-gray-400 text-center py-4">Select a scheme to view inherited settings</p>}
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Applicable Categories <span className="normal-case font-normal text-gray-400">(none = all)</span></p>
          <div className="flex flex-wrap gap-2">{cats.map((c) => { const on = f.categoryIds.includes(c.id); return <button key={c.id} type="button" onClick={() => setF({ ...f, categoryIds: on ? f.categoryIds.filter((x) => x !== c.id) : [...f.categoryIds, c.id] })} aria-pressed={on} className={`h-8 px-3 rounded-lg border text-[11px] font-bold uppercase ${on ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-gray-200 bg-white text-gray-500'}`}>{c.name}</button>; })}</div>
        </div>
      </div>
      <div className="mt-5"><div className="flex justify-between items-center"><p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Installment Benefit Rules</p><button onClick={() => setF({ ...f, rules: [...f.rules, blank(6)] })} className="text-xs font-semibold text-indigo-600">+ Add Rule Row</button></div>
        <div className="mt-2 rounded-xl border border-gray-200 overflow-x-auto"><table className="w-full"><thead className="bg-gray-50"><tr>{['Min. Installments', 'Min. Days', 'Benefit Type', 'Value', 'Public Note', ''].map((h) => <Th key={h}>{h}</Th>)}</tr></thead>
          <tbody>{f.rules.map((r, i) => (
            <tr key={i} className="border-t border-gray-100">
              <td className="px-2 py-2 w-28"><input value={r.minInstallments} onChange={(e) => setRule(i, 'minInstallments', e.target.value)} inputMode="numeric" className={CELL} aria-label="Minimum installments" /></td>
              <td className="px-2 py-2 w-24"><input value={r.minDays} onChange={(e) => setRule(i, 'minDays', e.target.value)} inputMode="numeric" className={CELL} aria-label="Minimum days" /></td>
              <td className="px-2 py-2"><select value={r.benefitType} onChange={(e) => setRule(i, 'benefitType', e.target.value)} className={CELL} aria-label="Benefit type">{BENEFITS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td className="px-2 py-2 w-28"><input value={r.value} onChange={(e) => setRule(i, 'value', e.target.value)} inputMode="decimal" placeholder="0" className={CELL} aria-label="Value" /></td>
              <td className="px-2 py-2"><input value={r.note} onChange={(e) => setRule(i, 'note', e.target.value)} placeholder="e.g. 50% MC discount" className={CELL} aria-label="Note" /></td>
              <td className="px-2 py-2 w-10">{f.rules.length > 1 && <button onClick={() => setF({ ...f, rules: f.rules.filter((_, j) => j !== i) })} aria-label="Remove rule" className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>}</td>
            </tr>))}</tbody></table></div></div>
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
    </Modal>
  );
}

// ── Payment Due ──────────────────────────────────────────

export function PaymentDuePage() {
  const nextMonth = useMemo(() => { const d = new Date(); d.setMonth(d.getMonth() + 1); return d.toLocaleDateString('en-CA'); }, []);
  const [f, setF] = useState({ from: today(), to: nextMonth, search: '' });
  const [applied, setApplied] = useState(f);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [paying, setPaying] = useState(null);
  useEffect(() => { setError(''); api.get('/schemes/dues', { params: { ...applied, search: applied.search || undefined } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load dues')); setData({ data: [] }); }); }, [applied, reload]);
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={Clock} title="Scheme Payments Due" badge="Installment Dues" subtitle="Monitor upcoming scheme installments, overdue accounts, and collect customer EMIs" onRefresh={() => setReload((n) => n + 1)} />
      <form onSubmit={(e) => { e.preventDefault(); setApplied(f); }} className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 md:grid-cols-[1fr_1fr_1.5fr_1fr] gap-3 items-end">
        <label><span className={LB}>Due From</span><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={IN} /></label>
        <label><span className={LB}>Due To</span><input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={IN} /></label>
        <label><span className={LB}>Search</span><input value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} placeholder="Customer, phone or account…" className={IN} /></label>
        <DarkBtn icon={Search} className="rounded-xl h-10">Filter Payments</DarkBtn>
      </form>
      {error && <Alert>{error}</Alert>}
      {data && <p className="text-xs text-gray-500 px-1">{rows.length} installment(s) due · {inr(data.totalDue)}</p>}
      {data && !rows.length && <div className="bg-white rounded-2xl shadow-soft py-14 text-center text-sm text-gray-400">No installments due in this period.</div>}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {rows.map((a) => (
          <div key={a.id} className="bg-white rounded-2xl shadow-soft p-4 space-y-3 text-xs">
            <div className="flex items-start gap-3"><span className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center"><User className="w-4 h-4 text-gray-500" /></span><div className="flex-1 min-w-0"><p className="text-sm font-bold uppercase truncate">{a.customer?.name}</p><p className="text-[10px] font-mono text-gray-400"># {a.accountNo}</p></div>
              <Chip s={a.overdue ? 'OVERDUE' : 'DUE'} tone="bg-red-50 text-red-600 border-red-200" /></div>
            {[['Scheme', a.scheme?.name], ['Installment', <span key="i" className="text-brand-600 font-bold">#{a.nextInstallment} of {a.installments}</span>], ['Due Date', fmtDate(a.nextDueDate)], ['Phone', a.customer?.phone || '—']].map(([l, v]) => <div key={l} className="flex justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{l}</span><b className="text-gray-900">{v}</b></div>)}
            <div className="flex justify-between items-end rounded-xl bg-gray-50 p-3"><span><span className="block text-[10px] uppercase text-gray-400">Amount Due</span><b className="text-xl font-mono">{inr(a.emiAmount)}</b></span><span className="text-right"><span className="block text-[10px] uppercase text-gray-400">Type</span><Chip s={a.scheme?.emiType} tone={EMI_TONE[a.scheme?.emiType]} /></span></div>
            <button onClick={() => setPaying(a)} className="w-full h-10 rounded-xl bg-gray-900 hover:bg-brand-600 text-white text-[11px] font-bold uppercase tracking-wider">Receive Payment →</button>
          </div>
        ))}
      </div>
      {paying && <PaymentDialog account={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); setReload((n) => n + 1); }} />}
    </div>
  );
}

// ── Collection History ───────────────────────────────────

export function CollectionHistoryPage() {
  const plans = usePlans(0, true);
  const first = useMemo(() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return d.toLocaleDateString('en-CA'); }, []);
  const [f, setF] = useState({ search: '', from: first, to: today(), schemeId: '' });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [cancelling, setCancelling] = useState(null);
  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, search: q.trim() })), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [f]);
  useEffect(() => { setError(''); api.get('/schemes/payments', { params: { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load receipts')); setData({ data: [], totals: {}, pages: 1 }); }); }, [f, page, reload]);
  const t = data?.totals || {};
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={DollarSign} title="Scheme Collection History & Audit" badge="Transaction Passbook" subtitle="Audit, reprint receipts, and track every scheme installment collection in detail" onRefresh={() => setReload((n) => n + 1)} />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[['Total Receipts', t.receipts ?? '…', Hash, 'text-gray-900', 'bg-gray-50 text-gray-500'], ['Total Volume', inr(t.amount), DollarSign, 'text-gray-900', 'bg-emerald-50 text-emerald-600'], ['Accrued Gold Weight', `${(t.goldWt ?? 0).toFixed(3)}g`, Clock, 'text-amber-600', 'bg-amber-50 text-amber-600']].map(([l, v, I, c, tone]) => (
          <div key={l} className="bg-white rounded-2xl shadow-soft p-5 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{l}</p><p className={`text-2xl font-bold font-mono ${c}`}>{v}</p></div><span className={`w-11 h-11 rounded-xl flex items-center justify-center ${tone}`}><I className="w-5 h-5" /></span></div>))}
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 md:grid-cols-[2fr_1fr_1fr_1fr] gap-3">
        <label><span className={LB}>Search Payment</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Receipt, customer, phone, A/c…" className={IN} /></label>
        <label><span className={LB}>From Date</span><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={IN} /></label>
        <label><span className={LB}>To Date</span><input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={IN} /></label>
        <label><span className={LB}>Scheme</span><select value={f.schemeId} onChange={(e) => setF({ ...f, schemeId: e.target.value })} className={IN}><option value="">All Schemes</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="border-b border-gray-100"><tr>{['Receipt Info', 'Customer', 'Account & Scheme', 'Payment', 'Status', 'Handled By', 'Actions'].map((h) => <Th key={h} right={['Payment', 'Actions'].includes(h)}>{h}</Th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={7} className="px-4 py-14 text-center text-sm text-gray-400">No receipts in this period.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} className={`border-b border-gray-50 text-xs ${p.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                <td className="px-3 py-3"><span className="flex items-center gap-2"><BookOpen className="w-4 h-4 text-brand-500" /><span><b className="font-mono">{p.receiptNo}</b><span className="block text-[10px] text-gray-400">{fmtDate(p.date)}</span></span></span></td>
                <td className="px-3 py-3"><b className="uppercase">{p.customer?.name}</b><span className="block text-[10px] text-gray-400">{p.customer?.phone}</span></td>
                <td className="px-3 py-3"><span className="font-mono text-[10px] rounded border border-gray-200 px-1.5 py-0.5">{p.account.accountNo}</span> <Chip s={p.account.scheme?.emiType} tone={EMI_TONE[p.account.scheme?.emiType]} /><span className="block font-bold uppercase mt-1">{p.account.scheme?.name}</span><span className="block text-[10px] text-gray-400">{p.account.branch} · inst. {p.installmentFrom}{p.installmentTo > p.installmentFrom ? `–${p.installmentTo}` : ''}</span></td>
                <td className="px-3 py-3 text-right"><b className="font-mono text-sm">{inr(p.amount)}</b><span className="block text-[10px] text-gray-400">{p.method}{p.goldWt !== null ? ` · ${p.goldWt.toFixed(3)} g` : ''}</span></td>
                <td className="px-3 py-3"><SChip s={p.status} />{p.cancelReason && <span className="block text-[10px] text-red-500 max-w-[10rem] truncate" title={p.cancelReason}>{p.cancelReason}</span>}</td>
                <td className="px-3 py-3">{p.handledBy || '—'}</td>
                <td className="px-3 py-3"><div className="flex justify-end gap-1"><button onClick={() => printReceipt(p)} aria-label="Print receipt" className="w-8 h-8 rounded-lg bg-brand-500 text-white flex items-center justify-center"><Printer className="w-4 h-4" /></button>
                  {p.status === 'PAID' && <button onClick={() => setCancelling(p)} aria-label="Cancel receipt" className="w-8 h-8 rounded-lg border border-gray-200 text-gray-400 hover:text-red-600 flex items-center justify-center"><XCircle className="w-4 h-4" /></button>}</div></td>
              </tr>
            ))}
          </tbody></table>
      </div>
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} />}
      {cancelling && <ReasonDialog title={`Cancel receipt ${cancelling.receiptNo}?`} label="Reason * (only the latest receipt of an account can be cancelled; its voucher is cancelled too)" confirm="Cancel receipt" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/schemes/payments/${cancelling.id}/cancel`, { reason }); setCancelling(null); setReload((n) => n + 1); }} />}
    </div>
  );
}

// ── Finish / Repay ───────────────────────────────────────

const printSettlement = (a, pv) => printHtml(`Settlement ${a.accountNo}`, `<h1>Scheme ${a.closeType === 'REDEEMED' ? 'Redemption' : 'Closure'} Slip</h1><p><b>${esc(a.accountNo)}</b> · ${esc(a.scheme?.name)} · ${esc(a.branch)}</p>
  <p>${esc(a.customer?.name)} · ${esc(a.customer?.phone || '')}</p><table><tr><th>Installments paid</th><td>${a.paidCount} / ${a.installments}</td></tr><tr><th>Amount paid</th><td>${inr(a.paidAmount)}</td></tr>
  ${a.closeType === 'REDEEMED' ? `<tr><th>Bonus</th><td>${inr(a.bonusAmount)}</td></tr><tr><th>Advance for purchase</th><td><b>${esc(a.advanceNo || '')} · ${inr(a.paidAmount + (a.bonusAmount || 0))}</b></td></tr>${(pv?.benefits || []).filter((b) => b.amount === null).map((b) => `<tr><th>Benefit</th><td>${esc(b.text)}${b.note ? ` · ${esc(b.note)}` : ''}</td></tr>`).join('')}`
    : `<tr><th>Deduction</th><td>${inr(a.deduction)}</td></tr><tr><th>Refunded</th><td><b>${inr(a.refundAmount)}</b></td></tr>`}</table><div class="sig"><span>Customer signature</span><span>Authorised signatory</span></div>`);

function SettleDialog({ account: a, mode, onClose, onDone }) {
  const [pv, setPv] = useState(null);
  const [f, setF] = useState({ deduction: '', method: 'CASH', accountId: '', reference: '', reason: '', note: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cash = useAccounts('CASH_IN_HAND'), bank = useAccounts('BANK_ACCOUNTS');
  const accs = f.method === 'CASH' ? cash : bank;
  useEffect(() => { api.get(`/schemes/enrollments/${a.id}/settlement`).then((r) => setPv(r.data)).catch((e) => setError(errText(e, 'Could not load the account'))); }, [a.id]);
  const finish = mode === 'finish';
  const back = Math.max(0, a.paidAmount - num(f.deduction));
  const save = async () => {
    setError('');
    if (!finish && back > 0 && !f.accountId) return setError(`Choose the ${f.method === 'CASH' ? 'cash' : 'bank'} account`);
    if (!finish && f.reason.trim().length < 3) return setError('Enter the reason for closing');
    setBusy(true);
    try {
      const { data } = await api.post(`/schemes/enrollments/${a.id}/${finish ? 'redeem' : 'refund'}`, finish ? { note: f.note } : f);
      printSettlement(data, pv); onDone(data);
    } catch (e) { setError(errText(e, 'Could not close the account')); setBusy(false); }
  };
  return (
    <Modal title={finish ? `Finish ${a.accountNo}` : `Repay ${a.accountNo}`} subtitle={finish ? 'Redeem for a purchase' : 'Close without purchase'} onClose={onClose} size="max-w-lg"
      footer={<><button onClick={onClose} className="px-4 h-10 rounded-lg text-sm text-gray-600">Cancel</button><button onClick={save} disabled={busy || !pv} className={`flex items-center gap-1.5 px-5 h-10 rounded-full text-white text-xs font-bold uppercase disabled:opacity-50 ${finish ? 'bg-emerald-600' : 'bg-red-600'}`}>{finish ? <Flag className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />} {busy ? 'Saving…' : finish ? 'Redeem to Advance' : 'Refund & Close'}</button></>}>
      {!pv ? <p className="text-sm text-gray-400">{error || 'Loading…'}</p> : <div className="space-y-3">
        <div className="rounded-xl bg-gray-50 p-3 grid grid-cols-2 gap-2 text-xs"><span>Customer<b className="block">{a.customer?.name}</b></span><span>Scheme<b className="block">{a.scheme?.name}</b></span><span>Installments<b className="block">{a.paidCount} / {a.installments}{pv.matured ? ' · matured' : ' · not matured yet'}</b></span><span>Amount paid<b className="block font-mono">{inr(pv.paid)}</b></span></div>
        {finish ? <>
          <div><p className={LB}>Agreement benefits earned</p>{!pv.benefits.length ? <p className="text-xs text-gray-400">None for {a.paidCount} installment(s).</p> : <ul className="space-y-1">{pv.benefits.map((b, i) => <li key={i} className="flex items-center gap-2 text-xs"><Sparkles className="w-3.5 h-3.5 text-amber-500" /><span className="flex-1">{b.text}{b.note ? <span className="text-gray-400"> · {b.note}</span> : null}<span className="block text-[10px] text-gray-400">{b.agreement}</span></span>{b.amount !== null && <b className="font-mono">{inr(b.amount)}</b>}</li>)}</ul>}</div>
          <div className="flex justify-between rounded-xl bg-emerald-600 text-white px-4 py-3"><span className="text-xs font-bold uppercase">Advance for purchase</span><b className="font-mono text-lg">{inr(pv.redeemValue)}</b></div>
          <label className="block"><span className={LB}>Note</span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Ring order #" className={IN} /></label>
          <p className="text-[10px] text-gray-400">Creates an open customer advance for this amount. Use it on the purchase bill at the Cash Counter. Discount benefits are printed on the slip and noted on the advance; apply them on the bill.</p>
        </> : <>
          <div className="grid grid-cols-2 gap-2">
            <label><span className={LB}>Deduction ₹</span><input value={f.deduction} onChange={(e) => setF({ ...f, deduction: e.target.value })} inputMode="decimal" placeholder="0" className={IN} /></label>
            <div className="rounded-xl bg-gray-900 text-white px-3 py-2"><span className="block text-[10px] uppercase opacity-70">Refund</span><b className="font-mono text-lg">{inr(back)}</b></div>
            {back > 0 && <><label><span className={LB}>Mode</span><select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value, accountId: '' })} className={IN}><option value="CASH">Cash</option><option value="BANK">Bank</option></select></label>
              <label><span className={LB}>Account *</span><select value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })} className={IN}><option value="">Choose…</option>{accs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label></>}
            <label><span className={LB}>Reference</span><input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} className={IN} /></label>
            <label><span className={LB}>Reason *</span><input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className={IN} /></label>
          </div>
          <p className="text-[10px] text-gray-400">Posts a payment voucher: Customer Scheme Deposits to cash / bank, and the deduction to Scheme Closure Deductions (income).</p>
        </>}
        {error && <Alert>{error}</Alert>}
      </div>}
    </Modal>
  );
}

// ── Advance Booking ──────────────────────────────────────

const EXPIRY = [['NORMAL_RATE', 'Apply Normal Rate'], ['BOOKED_RATE', 'Keep Booked Rate'], ['LOWER_RATE', 'Lower of Booked / Current Rate']];
export function AdvanceBookingPage() {
  const [ags, setAgs] = useState([]);
  const [rules, setRules] = useState(null);
  const blank = { id: null, name: '', agreementId: '', bookingPct: '10', validityDays: '30', minAdvance: '0', maxAdvance: '', postExpiry: 'NORMAL_RATE', remarks: '', isActive: true };
  const [f, setF] = useState(blank);
  const [pv, setPv] = useState({ ruleId: '', amount: '', rate: '' });
  const [result, setResult] = useState(null);
  const [msg, setMsg] = useState(null);
  const [reload, setReload] = useState(0);
  useEffect(() => { api.get('/schemes/agreements').then((r) => setAgs(r.data)).catch(() => {}); }, []);
  useEffect(() => { api.get('/schemes/booking-rules').then((r) => setRules(r.data)).catch((e) => { setMsg({ tone: 'red', text: errText(e, 'Could not load rules') }); setRules([]); }); }, [reload]);
  const save = async () => {
    setMsg(null);
    try { const { data } = f.id ? await api.put(`/schemes/booking-rules/${f.id}`, f) : await api.post('/schemes/booking-rules', f); setRules(data); setF(blank); setMsg({ tone: 'green', text: 'Rule saved.' }); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the rule') }); }
  };
  const del = async (r) => { if (!window.confirm(`Delete ${r.name}?`)) return; try { setRules((await api.delete(`/schemes/booking-rules/${r.id}`)).data); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not delete') }); } };
  const calc = async () => { setResult(null); setMsg(null); try { setResult((await api.get('/schemes/booking-rules/preview', { params: pv })).data); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not calculate') }); } };
  const S = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={CalendarDays} title="Advance Gold Booking Rules" badge="Advance Bookings" subtitle="Configure booking percentages, validity windows, expiry behaviors, and calculate booked weights" onRefresh={() => setReload((n) => n + 1)} />
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="grid grid-cols-1 xl:grid-cols-[22rem_1fr] gap-4 items-start">
        <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-800">{f.id ? 'Edit Rule' : 'New Rule'}</p>
          <label className="block"><span className={LB}>Rule Name</span><input value={f.name} onChange={S('name')} className={IN} /></label>
          <label className="block"><span className={LB}>Agreement</span><select value={f.agreementId} onChange={S('agreementId')} className={IN}><option value="">Global / No agreement</option>{ags.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2"><label><span className={LB}>Booking %</span><input value={f.bookingPct} onChange={S('bookingPct')} inputMode="decimal" className={IN} /></label><label><span className={LB}>Validity Days</span><input value={f.validityDays} onChange={S('validityDays')} inputMode="numeric" className={IN} /></label>
            <label><span className={LB}>Min Advance</span><input value={f.minAdvance} onChange={S('minAdvance')} inputMode="decimal" className={IN} /></label><label><span className={LB}>Max Advance</span><input value={f.maxAdvance} onChange={S('maxAdvance')} inputMode="decimal" placeholder="No limit" className={IN} /></label></div>
          <label className="block"><span className={LB}>Post Expiry</span><select value={f.postExpiry} onChange={S('postExpiry')} className={IN}>{EXPIRY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="block"><span className={LB}>Remarks</span><input value={f.remarks} onChange={S('remarks')} className={IN} /></label>
          <label className="flex items-center justify-between rounded-lg border border-gray-200 px-3 h-10 text-xs font-bold uppercase text-gray-600">Active<input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /></label>
          <div className="flex gap-2">{f.id && <button onClick={() => setF(blank)} className="h-10 px-4 rounded-xl border border-gray-200 text-xs font-semibold">Cancel</button>}<DarkBtn icon={CheckCircle2} onClick={save} className="flex-1 rounded-xl">{f.id ? 'Update Rule' : 'Save Rule'}</DarkBtn></div>
        </div>
        <div className="space-y-4">
          <div className="bg-white rounded-2xl shadow-soft overflow-x-auto"><p className="flex items-center gap-2 px-4 pt-4 text-xs font-bold uppercase text-gray-800"><CalendarDays className="w-4 h-4 text-brand-500" /> Configured Booking Rules</p>
            <table className="w-full mt-2"><thead className="border-b border-gray-100"><tr>{['Rule', 'Agreement', 'Booking', 'Validity', 'Expiry', 'Actions'].map((h) => <Th key={h} right={h === 'Actions'}>{h}</Th>)}</tr></thead>
              <tbody>{rules && !rules.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-gray-400">No rules yet</td></tr>}
                {rules?.map((r) => <tr key={r.id} className="border-b border-gray-50 text-xs"><td className="px-3 py-2.5"><b>{r.name}</b>{!r.isActive && <span className="ml-1 text-[10px] text-red-500">INACTIVE</span>}<span className="block text-[10px] text-gray-400">{inr(r.minAdvance)}{r.maxAdvance !== null ? ` – ${inr(r.maxAdvance)}` : '+'}</span></td><td className="px-3 py-2.5">{r.agreement || 'Global'}</td><td className="px-3 py-2.5 font-mono">{r.bookingPct}%</td><td className="px-3 py-2.5">{r.validityDays} days</td><td className="px-3 py-2.5">{EXPIRY.find(([k]) => k === r.postExpiry)?.[1]}</td>
                  <td className="px-3 py-2.5"><div className="flex justify-end gap-1"><button onClick={() => setF({ ...blank, ...r, agreementId: r.agreementId || '', bookingPct: String(r.bookingPct), validityDays: String(r.validityDays), minAdvance: String(r.minAdvance), maxAdvance: r.maxAdvance === null ? '' : String(r.maxAdvance), remarks: r.remarks || '' })} aria-label="Edit" className="p-1.5 text-gray-400 hover:text-gray-900"><Pencil className="w-4 h-4" /></button><button onClick={() => del(r)} aria-label="Delete" className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></div></td></tr>)}</tbody></table></div>
          <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3"><p className="text-xs font-bold uppercase text-gray-800">Booking Weight Preview</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3"><label><span className={LB}>Rule</span><select value={pv.ruleId} onChange={(e) => setPv({ ...pv, ruleId: e.target.value })} className={IN}><option value="">Select rule</option>{(rules || []).filter((r) => r.isActive).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
              <label><span className={LB}>Advance Amount</span><input value={pv.amount} onChange={(e) => setPv({ ...pv, amount: e.target.value })} inputMode="decimal" className={IN} /></label><label><span className={LB}>Current Rate (per g)</span><input value={pv.rate} onChange={(e) => setPv({ ...pv, rate: e.target.value })} inputMode="decimal" className={IN} /></label></div>
            <button onClick={calc} disabled={!pv.ruleId || !pv.amount || !pv.rate} className="h-10 px-5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-40">Calculate Booking</button>
            {result && <div className="grid grid-cols-2 md:grid-cols-4 gap-3 rounded-xl bg-gray-50 p-3 text-xs">{[['Booked value', inr(result.bookedValue)], ['Booked weight', `${result.bookedWt.toFixed(3)} g`], ['Valid until', fmtDate(result.validUntil)], ['After expiry', EXPIRY.find(([k]) => k === result.postExpiry)?.[1]]].map(([l, v]) => <span key={l}><span className="block text-[10px] uppercase text-gray-400">{l}</span><b className="text-sm">{v}</b></span>)}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Lifecycle Report ─────────────────────────────────────

const LC = [['NEW', '1. New Opening', 'bg-sky-50 text-sky-700 border-sky-200'], ['BALANCE_PENDING', '2. Balance Pending', 'bg-amber-50 text-amber-700 border-amber-200'], ['MATURED', '3. Matured (Ready)', 'bg-violet-50 text-violet-700 border-violet-200'],
  ['REDEEMED', '4. Purchased (Redeemed)', 'bg-emerald-50 text-emerald-700 border-emerald-200'], ['SETTLED', '5. Settled (No Purchase)', 'bg-gray-100 text-gray-600 border-gray-200']];
const lcName = (s) => LC.find(([k]) => k === s)?.[1].replace(/^\d\. /, '') || s;
export function LifecycleReportPage() {
  const meta = useFinanceMeta();
  const plans = usePlans(0, true);
  const ymd = (d) => d.toLocaleDateString('en-CA');
  const preset = (k) => { const d = new Date(); const t = ymd(d);
    if (k === 'today') return [t, t]; if (k === 'week') { const s = new Date(d); s.setDate(d.getDate() - d.getDay()); return [ymd(s), t]; }
    if (k === 'month') return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), t]; if (k === 'quarter') return [ymd(new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1)), t];
    if (k === 'fy') return [ymd(new Date(d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1, 3, 1)), t]; return ['2000-01-01', t]; };
  const [range, setRange] = useState(() => { const [from, to] = preset('month'); return { key: 'month', from, to }; });
  const [f, setF] = useState({ branchId: '', schemeId: '', search: '', stage: '' });
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [show, setShow] = useState(25);
  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, search: q.trim() })), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setError(''); api.get('/schemes/lifecycle', { params: { from: range.from, to: range.to, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) } }).then((r) => setData(r.data)).catch((e) => setError(errText(e, 'Could not build the report'))); }, [range, f, reload]);
  const s = data?.summary;
  const rows = data?.rows || [];
  const headers = ['Account', 'Customer', 'Phone', 'Scheme', 'Stage', 'Start', 'Maturity', 'Installments', 'Paid', 'Pending / Redeemed', 'Gold (g)', 'Branch'];
  const flat = rows.map((r) => [r.accountNo, r.customer, r.phone || '', r.scheme, lcName(r.stage), r.startDate, r.maturityDate, `${r.paidCount}/${r.installments}`, r.paid, r.stage === 'REDEEMED' ? r.redeemed : r.stage === 'SETTLED' ? r.refund : r.pending, r.goldWt, r.branch]);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Gift} title="Scheme Lifecycle Report" badge="5-Stage Audit" subtitle="Tracking of new opening, balance pending, matured (ready to buy) and purchased (redeemed) schemes" onRefresh={() => setReload((n) => n + 1)}>
        <button onClick={() => downloadExcel('scheme-lifecycle.xlsx', headers, flat)} disabled={!rows.length} className="flex items-center gap-1.5 h-10 px-4 rounded-full border border-gray-200 bg-white text-xs font-semibold disabled:opacity-40"><FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Excel</button>
        <button onClick={() => printTable('Scheme Lifecycle Report', headers, flat, `${fmtDate(range.from)} – ${fmtDate(range.to)}`)} disabled={!rows.length} className="flex items-center gap-1.5 h-10 px-4 rounded-full border border-gray-200 bg-white text-xs font-semibold disabled:opacity-40"><Printer className="w-4 h-4" /> Print</button>
      </PageHead>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl bg-gray-900 text-white p-4"><p className="text-[10px] font-bold uppercase tracking-wider opacity-70">All Portfolio</p><p className="text-3xl font-bold">{s?.all.count ?? '…'}</p><p className="text-[10px] opacity-70">Paid: {inr(s?.all.paid)}<br />Liability: {inr(s?.all.liability)}</p></div>
        {[['NEW', s && `Enrolled deposit ${inr(s.NEW.paid)}`, s && `Target ${inr(s.NEW.target)}`, Sparkles], ['BALANCE_PENDING', s && `Pending ${inr(s.BALANCE_PENDING.pending)}`, s && `Collected ${inr(s.BALANCE_PENDING.paid)}`, Clock],
          ['MATURED', s && `Liability ${inr(s.MATURED.paid)}`, s && `Gold ${s.MATURED.goldWt.toFixed(3)} g`, Gift], ['REDEEMED', s && `Redeemed ${inr(s.REDEEMED.redeemed)}`, 'Moved to advances', ShoppingBag], ['SETTLED', s && `Paid out ${inr(s.SETTLED.refund)}`, 'Cash / bank refund', Wallet]].map(([k, a, b, I]) => { const [, l, tone] = LC.find(([x]) => x === k); return (
          <button key={k} onClick={() => setF({ ...f, stage: f.stage === k ? '' : k })} className={`text-left bg-white rounded-2xl shadow-soft p-4 ${f.stage === k ? 'ring-2 ring-brand-200' : ''}`}><div className="flex justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">{l}</span><span className={`w-7 h-7 rounded-lg border flex items-center justify-center ${tone}`}><I className="w-3.5 h-3.5" /></span></div>
            <p className="text-2xl font-bold">{s?.[k].count ?? '…'}</p><p className="text-[10px] text-gray-500">{a}<br />{b}</p></button>); })}
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-gray-200 p-0.5">{[['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['quarter', 'Quarter'], ['fy', 'This FY'], ['all', 'All Time']].map(([k, l]) => <button key={k} onClick={() => { const [from, to] = preset(k); setRange({ key: k, from, to }); }} aria-pressed={range.key === k} className={`h-8 px-3 rounded-md text-xs font-semibold ${range.key === k ? 'bg-gray-900 text-white' : 'text-gray-600'}`}>{l}</button>)}</div>
          <div className="ml-auto inline-flex flex-wrap gap-1">{[['', 'All Stages'], ...LC.map(([k, l]) => [k, l.replace(/^\d\. /, '')])].map(([k, l]) => <button key={k || 'all'} onClick={() => setF({ ...f, stage: k })} aria-pressed={f.stage === k} className={`h-8 px-3 rounded-full border text-[11px] font-semibold ${f.stage === k ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-200 text-gray-600'}`}>{l}</button>)}</div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <label><span className={LB}>From Date</span><input type="date" value={range.from} onChange={(e) => setRange({ ...range, key: '', from: e.target.value })} className={IN} /></label>
          <label><span className={LB}>To Date</span><input type="date" value={range.to} onChange={(e) => setRange({ ...range, key: '', to: e.target.value })} className={IN} /></label>
          <label><span className={LB}>Branch</span><select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })} className={IN}><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LB}>Scheme Plan</span><select value={f.schemeId} onChange={(e) => setF({ ...f, schemeId: e.target.value })} className={IN}><option value="">All Schemes</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span className={LB}>Search A/C or Customer</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone, a/c…" className={IN} /></label>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <div className="flex items-center justify-between px-4 pt-3"><p className="text-xs font-bold text-gray-800">All Scheme Accounts <span className="ml-1 rounded-full bg-gray-100 px-2 text-[10px] text-gray-600">{rows.length} records</span></p>
          <label className="text-xs text-gray-500">Show <select value={show} onChange={(e) => setShow(+e.target.value)} className="ml-1 h-8 rounded-lg border border-gray-200 px-2">{[25, 50, 100, 500].map((n) => <option key={n}>{n}</option>)}</select></label></div>
        <table className="w-full mt-2"><thead className="border-b border-gray-100"><tr>{['Account #', 'Customer Info', 'Scheme Plan', 'Lifecycle Stage', 'Start / Maturity', 'Installments', 'Total Paid', 'Pending / Redeemed', 'Gold Accrued', 'Branch'].map((h) => <Th key={h} right={['Total Paid', 'Pending / Redeemed', 'Gold Accrued'].includes(h)}>{h}</Th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={10} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={10} className="px-4 py-12 text-center text-sm text-gray-400">No scheme accounts in this view.</td></tr>}
            {rows.slice(0, show).map((r) => (
              <tr key={r.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2.5 font-mono font-semibold">{r.accountNo}</td><td className="px-3 py-2.5"><b className="uppercase">{r.customer}</b><span className="block text-[10px] text-gray-400">{r.phone}</span></td>
                <td className="px-3 py-2.5"><b className="uppercase">{r.scheme}</b><span className="block text-[10px] text-gray-400">EMI {inr(r.emi)}</span></td>
                <td className="px-3 py-2.5"><Chip s={lcName(r.stage).toUpperCase()} tone={LC.find(([k]) => k === r.stage)?.[2]} /></td>
                <td className="px-3 py-2.5">{fmtDate(r.startDate)}<span className="block text-[10px] text-gray-400">Mat: {fmtDate(r.maturityDate)}</span></td>
                <td className="px-3 py-2.5">{r.paidCount} / {r.installments}<div className="mt-1 h-1 w-16 rounded-full bg-gray-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.min(100, (r.paidCount / r.installments) * 100)}%` }} /></div></td>
                <td className="px-3 py-2.5 text-right font-mono">{inr(r.paid)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-amber-700">{inr(r.stage === 'REDEEMED' ? r.redeemed : r.stage === 'SETTLED' ? r.refund : r.pending)}<span className="block text-[10px] text-gray-400">Target {inr(r.target)}</span></td>
                <td className="px-3 py-2.5 text-right font-mono text-amber-600">{r.goldWt.toFixed(3)}g</td><td className="px-3 py-2.5">{r.branch}</td>
              </tr>
            ))}
          </tbody></table>
      </div>
    </div>
  );
}

// ── Not built yet ────────────────────────────────────────

export function SchemePlaceholderPage() {
  const { page } = useParams();
  const item = schemeItem(page);
  if (!item) return <Navigate to="/schemes/scheme-dashboard" replace />;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <SchemeHead icon={item.icon || CalendarDays} title={item.label} badge="Schemes" subtitle="Customer savings schemes" />
      <div className="bg-white rounded-2xl shadow-soft py-16 flex flex-col items-center gap-3 text-center px-6">
        <Construction className="w-10 h-10 text-gray-300" /><p className="text-base font-semibold text-gray-800">{item.label} is coming in the next batch</p>
      </div>
    </div>
  );
}
