import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Layers, BookOpen, CheckCircle2, AlertTriangle, ChevronRight, Folder, FolderOpen, Download, Printer,
  Maximize2, Minimize2, Calendar, IndianRupee, Search, Scale,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { downloadRows } from '../../utils/excel.js';
import { Alert, useFinanceMeta, useAccounts, useFullscreen, today, fmtDate } from './financeUi.jsx';
import VoucherView from './VoucherView.jsx';

// ── Shared bits ──────────────────────────────────────────

export const money = (n) => `${n < 0 ? '-' : ''}₹${Math.abs(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const plain = (n) => `${n < 0 ? '-' : ''}${Math.abs(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const drCr = (n) => `${money(Math.abs(n))} ${n < 0 ? 'Cr' : 'Dr'}`;
export const grams = (g) => (g ? `${Number(g).toFixed(3)}g` : '-');
export const TYPE = {
  CAPITAL_JOURNAL: ['Capital', 'bg-violet-50 text-violet-700'], JOURNAL: ['Journal', 'bg-indigo-50 text-indigo-700'],
  CONTRA: ['Contra', 'bg-sky-50 text-sky-700'], PAYMENT: ['Payment', 'bg-red-50 text-red-700'], RECEIPT: ['Receipt', 'bg-emerald-50 text-emerald-700'],
  PETTY_CASH: ['Petty Cash', 'bg-amber-50 text-amber-700'], VENDOR_INVOICE: ['Vendor Bill', 'bg-orange-50 text-orange-700'],
  PURCHASE: ['Purchase', 'bg-amber-50 text-amber-800'], PURCHASE_RETURN: ['Purchase Return', 'bg-rose-50 text-rose-700'], SALES: ['Sales', 'bg-emerald-50 text-emerald-700'],
  DEBIT_NOTE: ['Debit Note', 'bg-brand-50 text-brand-700'], CREDIT_NOTE: ['Credit Note', 'bg-teal-50 text-teal-700'],
};
export const TypeBadge = ({ type }) => (type ? <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${TYPE[type]?.[1] || 'bg-gray-100 text-gray-600'}`}>{TYPE[type]?.[0] || type}</span> : null);
export const BTN = 'no-print flex items-center gap-1.5 h-10 px-3 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:text-gray-900 hover:border-gray-300';
export const SELECT = 'h-10 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 focus:outline-none';

export function ReportHeader({ icon: Icon, title, badge, subtitle, counterLabel, counter, counterExtra, branches, branchId, onBranch, onExport, children, actions }) {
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
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-1.5">
          <div className="text-right">
            <p className="text-[9px] font-bold uppercase tracking-wider text-gray-400 leading-none">{counterLabel}</p>
            <p className="text-sm font-bold text-gray-900 leading-tight font-mono">{counter}</p>
          </div>
          <span className="w-7 h-7 rounded-lg bg-gray-50 flex items-center justify-center"><Icon className="w-3.5 h-3.5 text-gray-500" /></span>
        </div>
        <select value={branchId} onChange={(e) => onBranch(e.target.value)} aria-label="Branch" className={`${SELECT} max-w-[14rem] no-print`}>
          <option value="">All Branches</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        {counterExtra}
        {children}
        {onExport && <button onClick={onExport} className={BTN}><Download className="w-4 h-4" /> Export</button>}
        {actions}
        <button onClick={() => window.print()} className={BTN}><Printer className="w-4 h-4" /> Print</button>
        <button onClick={toggleFull} title={full ? 'Exit full screen' : 'Full screen'}
          className="no-print w-10 h-10 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900">
          {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

export function DateBox({ label, value, onChange, min, max }) {
  return (
    <label className="no-print flex items-center gap-2 h-10 rounded-xl border border-gray-200 bg-white px-3">
      <Calendar className="w-4 h-4 text-gray-400" />
      {label && <span className="text-xs text-gray-500">{label}</span>}
      <input type="date" value={value} min={min} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} className="text-xs bg-transparent focus:outline-none" aria-label={label || 'Date'} />
    </label>
  );
}
export function Range({ from, to, onChange }) {
  return (
    <div className="no-print flex items-center gap-2 h-10 rounded-xl border border-gray-200 bg-white px-3">
      <Calendar className="w-4 h-4 text-gray-400" />
      <input type="date" value={from} max={to} onChange={(e) => e.target.value && onChange({ from: e.target.value, to })} className="text-xs bg-transparent focus:outline-none" aria-label="From date" />
      <span className="text-xs text-gray-400">to</span>
      <input type="date" value={to} min={from} onChange={(e) => e.target.value && onChange({ from, to: e.target.value })} className="text-xs bg-transparent focus:outline-none" aria-label="To date" />
    </div>
  );
}
export function Card({ label, value, tone = 'gray', icon: Icon, suffix }) {
  const color = { gray: 'text-gray-900', green: 'text-emerald-600', red: 'text-red-600', pink: 'text-brand-600' }[tone];
  const bg = { gray: 'bg-gray-50 text-gray-500', green: 'bg-emerald-50 text-emerald-600', red: 'bg-red-50 text-red-600', pink: 'bg-brand-50 text-brand-600' }[tone];
  return (
    <div className="bg-white rounded-2xl shadow-soft p-5 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs text-gray-500">{label}</p>
        <p className={`text-xl font-bold mt-1 truncate ${color}`}>{value}{suffix && <span className="text-xs font-semibold text-gray-400 ml-1">{suffix}</span>}</p>
      </div>
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${bg}`}><Icon className="w-4 h-4" /></span>
    </div>
  );
}
export const useLoad = (fn, deps) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await fn()); } catch (err) { setError(err.response?.data?.error || 'Could not load the report'); } finally { setLoading(false); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { data, loading, error };
};

// ── Balance sheet ────────────────────────────────────────

export function BalanceSheetPage() {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [asOf, setAsOf] = useState(today());
  const [open, setOpen] = useState({});
  const { data, loading, error } = useLoad(
    () => api.get('/finance/reports/balance-sheet', { params: { asOf, branchId: branchId || undefined } }).then((r) => r.data), [asOf, branchId]);

  const t = data?.totals;
  const balanced = t && Math.abs(t.variance) < 0.005;
  const allGroups = data ? [...data.assets, ...data.liabilities, ...data.equity].map((g) => g.group) : [];
  const setAll = (v) => setOpen(Object.fromEntries(allGroups.map((g) => [g, v])));

  const exportXlsx = () => {
    if (!data) return;
    const rows = [];
    const add = (side, list) => list.forEach((g) => {
      rows.push({ Side: side, Group: g.label, Account: '', 'Amount (₹)': g.amount });
      g.accounts.forEach((a) => rows.push({ Side: side, Group: g.label, Account: a.name, 'Amount (₹)': a.amount }));
    });
    add('Assets', data.assets); add('Liabilities', data.liabilities); add('Equity', data.equity);
    rows.push({ Side: 'Total Assets', 'Amount (₹)': t.assets }, { Side: 'Total Liabilities & Equity', 'Amount (₹)': t.liabilitiesAndEquity });
    downloadRows(rows, `balance-sheet-${data.asOf}.xlsx`, 'Balance Sheet');
  };

  const Groups = ({ list }) => list.map((g) => {
    const isOpen = !!open[g.group];
    return (
      <div key={g.group}>
        <button onClick={() => setOpen((s) => ({ ...s, [g.group]: !s[g.group] }))} aria-expanded={isOpen}
          className="w-full flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-gray-50 border-b border-gray-50">
          <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
          {isOpen ? <FolderOpen className="w-4 h-4 text-amber-500" /> : <Folder className="w-4 h-4 text-amber-500" />}
          <span className="flex-1 text-left text-gray-800">{g.label}</span>
          <span className={`font-mono font-semibold ${g.amount < 0 ? 'text-red-600' : 'text-gray-900'}`}>{plain(g.amount)}</span>
        </button>
        {isOpen && g.accounts.map((a) => (
          <div key={a.id} className="flex items-center gap-2 pl-14 pr-4 py-2 text-[13px] border-b border-gray-50 bg-gray-50/40">
            <span className="flex-1 text-gray-600">{a.name}</span>
            <span className={`font-mono ${a.amount < 0 ? 'text-red-600' : 'text-gray-700'}`}>{plain(a.amount)}</span>
          </div>
        ))}
      </div>
    );
  });
  const Side = ({ title, total, children, footer }) => (
    <div className="bg-white rounded-2xl shadow-soft overflow-hidden flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        <span className="text-sm font-bold text-brand-600 font-mono">{money(total)}</span>
      </div>
      <div className="flex justify-between px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-400 border-b border-gray-100"><span>Account Name</span><span>Total (₹)</span></div>
      <div className="flex-1">{children}</div>
      <div className="flex justify-between px-4 py-3 border-t border-gray-200 bg-gray-50 text-sm font-bold"><span>{footer}</span><span className="font-mono">{money(total)}</span></div>
    </div>
  );
  const Empty = () => <p className="px-4 py-8 text-center text-xs text-gray-400">{loading ? 'Loading…' : 'No balances'}</p>;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <ReportHeader icon={Layers} title="Financial Balance Sheet" badge="Financial Statements" subtitle="Comprehensive statement of assets, liabilities, and retained equity"
        counterLabel="Total Assets" counter={t ? money(t.assets) : '…'} branches={meta.branches} branchId={branchId} onBranch={setBranchId} onExport={exportXlsx}>
        <DateBox label="As of:" value={asOf} onChange={setAsOf} max={meta.today || today()} />
      </ReportHeader>
      {error && <Alert>{error}</Alert>}
      {t && (
        <div className={`flex items-center justify-between gap-3 flex-wrap rounded-xl border px-4 py-3 text-sm ${balanced ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
          <span className="flex items-center gap-2 font-semibold">
            {balanced ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {balanced ? 'Equilibrium Maintained — Assets equal Liabilities + Equity' : 'Out of balance — check the entries'}
          </span>
          <span className="text-xs font-semibold font-mono">Assets: {money(t.assets)} &nbsp; Liabilities + Equity: {money(t.liabilitiesAndEquity)} &nbsp; Variance: {money(t.variance)}</span>
        </div>
      )}
      <div className="no-print flex justify-end gap-3 text-xs font-semibold">
        <button onClick={() => setAll(true)} className="text-brand-600 hover:underline">Expand All</button>
        <span className="text-gray-300">|</span>
        <button onClick={() => setAll(false)} className="text-gray-500 hover:underline">Collapse All</button>
      </div>
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <Side title="Assets" total={t?.assets || 0} footer="Total Assets">
          {data?.assets.length ? <Groups list={data.assets} /> : <Empty />}
        </Side>
        <Side title="Liabilities & Equity" total={t?.liabilitiesAndEquity || 0} footer="Total Liabilities & Equity">
          <p className="px-4 pt-3 pb-1 text-xs font-bold text-gray-700">Liabilities</p>
          {data?.liabilities.length ? <Groups list={data.liabilities} /> : <Empty />}
          <p className="px-4 pt-3 pb-1 text-xs font-bold text-gray-700">Equity &amp; Retained Earnings</p>
          {data?.equity.length ? <Groups list={data.equity} /> : <Empty />}
        </Side>
      </div>
      <p className="text-[11px] text-gray-400">Built from posted vouchers up to the as-of date. Closing stock is included only when it has been posted to a Stock-in-Hand account.</p>
    </div>
  );
}

// ── Cash book ────────────────────────────────────────────

export function CashBookPage() {
  const meta = useFinanceMeta();
  const cashAccounts = useAccounts('CASH_IN_HAND,BANK_ACCOUNTS');
  const [branchId, setBranchId] = useState('');
  const [range, setRange] = useState({ from: today(), to: today() });
  const [merge, setMerge] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [viewing, setViewing] = useState(null);
  const { data, loading, error } = useLoad(
    () => api.get('/finance/reports/cash-book', { params: { ...range, branchId: branchId || undefined, accountId: accountId || undefined, merge: merge ? 'daily' : undefined } }).then((r) => r.data),
    [range, branchId, accountId, merge]);

  const exportXlsx = () => {
    if (!data) return;
    downloadRows([
      { Date: data.from, 'Voucher No': '', Particulars: 'Opening Balance b/f', 'Receipt (Dr)': '', 'Payment (Cr)': '', Balance: data.opening },
      ...data.rows.map((r) => ({ Date: r.date, 'Voucher No': r.voucherNo || '', Type: TYPE[r.type]?.[0] || '', Particulars: r.particulars, Narration: r.narration || '',
        'Receipt (Dr)': r.receipt || '', 'Payment (Cr)': r.payment || '', Balance: r.balance })),
      { Date: data.to, Particulars: 'Closing Balance c/f', 'Receipt (Dr)': data.receipts, 'Payment (Cr)': data.payments, Balance: data.closing },
    ], `cash-book-${data.from}-to-${data.to}.xlsx`, 'Cash Book');
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <ReportHeader icon={BookOpen} title="Cash Book Report" badge="Cash Flow" subtitle="Daily chronological log of all cash receipts, payments, and running register balances"
        counterLabel="Closing Balance" counter={data ? drCr(data.closing) : '…'} branches={meta.branches} branchId={branchId} onBranch={setBranchId} onExport={exportXlsx}>
        <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Cash account" className={`${SELECT} no-print max-w-[13rem]`}>
          <option value="">All Cash Accounts</option>
          {cashAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.group === 'BANK_ACCOUNTS' ? ' (Bank)' : ''}</option>)}
        </select>
        <Range from={range.from} to={range.to} onChange={setRange} />
        <div className="no-print flex items-center gap-1 h-10 rounded-xl border border-gray-200 bg-white px-1.5">
          <span className="text-[10px] font-bold uppercase text-gray-400 px-1.5">Entries:</span>
          {[[false, 'All'], [true, 'Merge Daily']].map(([v, l]) => (
            <button key={l} onClick={() => setMerge(v)} aria-pressed={merge === v}
              className={`h-7 px-2.5 rounded-lg text-xs font-semibold ${merge === v ? 'bg-brand-50 text-brand-700' : 'text-gray-500 hover:text-gray-800'}`}>{l}</button>
          ))}
        </div>
      </ReportHeader>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card label="Opening Cash Balance" value={data ? money(data.opening) : '…'} icon={IndianRupee} />
        <Card label="Total Cash In (Receipts)" value={data ? `+${money(data.receipts)}` : '…'} tone="green" icon={IndianRupee} />
        <Card label="Total Cash Out (Payments)" value={data ? `-${money(data.payments)}` : '…'} tone="red" icon={IndianRupee} />
        <Card label="Closing Cash Balance" value={data ? money(Math.abs(data.closing)) : '…'} suffix={data ? (data.closing < 0 ? 'Cr' : 'Dr') : ''} tone="pink" icon={BookOpen} />
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">Date</th><th className="text-left">Voucher No</th><th className="text-left">Particulars</th>
              <th className="text-right">Receipt (Dr)</th><th className="text-right">Payment (Cr)</th><th className="text-right">Balance</th>
            </tr></thead>
            <tbody>
              {data && (
                <tr className="bg-gray-50/60"><td className="whitespace-nowrap">{fmtDate(data.from)}</td><td>-</td><td className="italic text-gray-600">Opening Balance b/f</td>
                  <td className="text-right text-gray-400">-</td><td className="text-right text-gray-400">-</td><td className="text-right font-semibold font-mono whitespace-nowrap">{drCr(data.opening)}</td></tr>
              )}
              {data?.rows.length === 0 && <tr><td colSpan={6} className="text-center !py-10 text-gray-400">{loading ? 'Loading…' : 'No cash entries in this period'}</td></tr>}
              {data?.rows.map((r, i) => (
                <tr key={`${r.voucherId || r.date}-${i}`}>
                  <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
                  <td className="whitespace-nowrap">
                    {r.voucherId ? <button onClick={() => setViewing(r.voucherId)} className="font-mono text-xs text-gray-800 hover:text-brand-600 hover:underline">{r.voucherNo}</button> : <span className="text-gray-400">-</span>}
                    {r.type && <p className="text-[10px] text-gray-400">{TYPE[r.type]?.[0]}</p>}
                  </td>
                  <td><p className="text-gray-900">{r.particulars}</p>{r.narration && <p className="text-[11px] italic text-gray-400 truncate max-w-md">{r.narration}</p>}</td>
                  <td className="text-right font-mono whitespace-nowrap text-emerald-600">{r.receipt ? money(r.receipt) : '-'}</td>
                  <td className="text-right font-mono whitespace-nowrap text-red-600">{r.payment ? money(r.payment) : '-'}</td>
                  <td className="text-right font-mono font-semibold whitespace-nowrap">{drCr(r.balance)}</td>
                </tr>
              ))}
            </tbody>
            {data && data.rows.length > 0 && (
              <tfoot><tr className="border-t-2 border-gray-200 font-bold bg-gray-50 [&>td]:px-4 [&>td]:py-3 [&>td]:whitespace-nowrap">
                <td colSpan={3}>Closing Balance c/f</td>
                <td className="text-right font-mono text-emerald-700">{money(data.receipts)}</td><td className="text-right font-mono text-red-700">{money(data.payments)}</td>
                <td className="text-right font-mono">{drCr(data.closing)}</td>
              </tr></tfoot>
            )}
          </table>
        </div>
      </div>
      {viewing && <VoucherView id={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

// ── Day book ─────────────────────────────────────────────

const LIMIT = 50;

export function DayBookPage() {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [range, setRange] = useState({ from: today(), to: today() });
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState('financial');
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => { setPage(1); }, [range, branchId, type]);

  const params = useMemo(() => ({ ...range, branchId: branchId || undefined, type: type || undefined, search: query || undefined }), [range, branchId, type, query]);
  const { data, loading, error } = useLoad(() => api.get('/finance/reports/day-book', { params: { ...params, page, limit: LIMIT } }).then((r) => r.data), [params, page]);

  const showMoney = view !== 'weight';
  const showWeight = view !== 'financial';
  const t = data?.totals;
  const diff = t ? Math.round((t.debit - t.credit) * 100) / 100 : 0;

  const exportXlsx = async () => {
    const { data: all } = await api.get('/finance/reports/day-book', { params: { ...params, page: 1, limit: 200 } });
    const rows = [];
    all.data.forEach((v) => v.lines.forEach((l, i) => rows.push({
      Date: i ? '' : v.date, 'Voucher No': i ? '' : v.voucherNo, Type: i ? '' : TYPE[v.type]?.[0], Particulars: i ? '' : (v.particulars || v.narration || ''),
      Ledger: l.account, 'Debit (₹)': l.debit || '', 'Credit (₹)': l.credit || '', 'Weight (g)': l.weight ?? '',
    })));
    if (all.total > 200) rows.push({ Date: `Showing the first 200 of ${all.total} vouchers. Narrow the dates to export the rest.` });
    downloadRows(rows, `day-book-${range.from}-to-${range.to}.xlsx`, 'Day Book');
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <ReportHeader icon={BookOpen} title="General Day Book" badge="Daily Register" subtitle="Daily chronological record of all accounting vouchers, cash flow, and metal movements"
        counterLabel="Total Transactions" counter={data ? data.total.toLocaleString('en-IN') : '…'} branches={meta.branches} branchId={branchId} onBranch={setBranchId} onExport={exportXlsx}>
        <Range from={range.from} to={range.to} onChange={setRange} />
      </ReportHeader>

      <div className="no-print bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Voucher type" className={`${SELECT} min-w-[11rem]`}>
          <option value="">All Transactions</option>
          {Object.entries(TYPE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by voucher no, particulars, narration…"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-gray-300" />
        </div>
        <div className="flex rounded-xl border border-gray-200 bg-gray-50 p-1">
          {[['financial', 'Financial'], ['weight', 'Weight'], ['combined', 'Combined']].map(([v, l]) => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
              className={`h-8 px-3 rounded-lg text-xs font-semibold ${view === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>{l}</button>
          ))}
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card label="Vouchers" value={data ? data.total.toLocaleString('en-IN') : '…'} icon={BookOpen} />
        {showMoney ? <>
          <Card label="Total Debit (In)" value={t ? `+${money(t.debit)}` : '…'} tone="green" icon={IndianRupee} />
          <Card label="Total Credit (Out)" value={t ? `-${money(t.credit)}` : '…'} tone="red" icon={IndianRupee} />
          <Card label="Difference (Dr − Cr)" value={t ? money(diff) : '…'} tone={diff === 0 ? 'green' : 'red'} icon={Scale} />
        </> : <>
          <Card label="Weight In" value={t ? grams(t.weightIn) : '…'} tone="green" icon={Scale} />
          <Card label="Weight Out" value={t ? grams(t.weightOut) : '…'} tone="red" icon={Scale} />
          <Card label="Net Weight" value={t ? grams(Math.round((t.weightIn - t.weightOut) * 1000) / 1000) : '…'} tone="pink" icon={Scale} />
        </>}
      </div>

      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">Date</th><th className="text-left">Voucher No</th><th className="text-left">Type</th>
              <th className="text-left">Particulars</th><th className="text-left">Ledger</th>
              {showMoney && <><th className="text-right">Debit (₹)</th><th className="text-right">Credit (₹)</th></>}
              {showWeight && <><th className="text-right">Wt In (g)</th><th className="text-right">Wt Out (g)</th></>}
            </tr></thead>
            <tbody>
              {data?.data.length === 0 && <tr><td colSpan={9} className="text-center !py-10 text-gray-400">{loading ? 'Loading…' : 'No vouchers in this period'}</td></tr>}
              {data?.data.map((v) => (
                <tr key={v.id} className="align-top">
                  <td className="whitespace-nowrap">{fmtDate(v.date)}</td>
                  <td className="whitespace-nowrap"><button onClick={() => setViewing(v.id)} className="font-mono text-xs font-semibold text-gray-800 hover:text-brand-600 hover:underline">{v.voucherNo}</button></td>
                  <td><TypeBadge type={v.type} /></td>
                  <td className="max-w-xs">
                    <p className="text-gray-900">{v.particulars || TYPE[v.type]?.[0]}</p>
                    {v.narration && <p className="text-[11px] italic text-gray-400 truncate">{v.narration}</p>}
                  </td>
                  <td className="text-xs">
                    {v.lines.map((l, i) => (
                      <p key={i} className="whitespace-nowrap leading-5">
                        <span className={`inline-block w-6 font-bold ${l.debit ? 'text-emerald-600' : 'text-red-500'}`}>{l.debit ? 'Dr' : 'Cr'}</span>{l.account}
                      </p>
                    ))}
                  </td>
                  {showMoney && <>
                    <td className="text-right font-mono text-xs">{v.lines.map((l, i) => <p key={i} className="leading-5 text-emerald-700">{l.debit ? plain(l.debit) : ''}&nbsp;</p>)}</td>
                    <td className="text-right font-mono text-xs">{v.lines.map((l, i) => <p key={i} className="leading-5 text-red-600">{l.credit ? plain(l.credit) : ''}&nbsp;</p>)}</td>
                  </>}
                  {showWeight && <>
                    <td className="text-right font-mono text-xs text-amber-700">{v.lines.map((l, i) => <p key={i} className="leading-5">{l.weight && l.debit ? grams(l.weight) : ''}&nbsp;</p>)}</td>
                    <td className="text-right font-mono text-xs text-amber-700">{v.lines.map((l, i) => <p key={i} className="leading-5">{l.weight && l.credit ? grams(l.weight) : ''}&nbsp;</p>)}</td>
                  </>}
                </tr>
              ))}
            </tbody>
            {t && data.data.length > 0 && (
              <tfoot><tr className="border-t-2 border-gray-200 font-bold bg-gray-50 [&>td]:px-4 [&>td]:py-3 [&>td]:whitespace-nowrap">
                <td colSpan={5}>Period total</td>
                {showMoney && <><td className="text-right font-mono text-emerald-700">{plain(t.debit)}</td><td className="text-right font-mono text-red-700">{plain(t.credit)}</td></>}
                {showWeight && <><td className="text-right font-mono">{grams(t.weightIn)}</td><td className="text-right font-mono">{grams(t.weightOut)}</td></>}
              </tr></tfoot>
            )}
          </table>
        </div>
        {data?.pages > 1 && <div className="no-print px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={LIMIT} onPage={setPage} /></div>}
      </div>
      {viewing && <VoucherView id={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
