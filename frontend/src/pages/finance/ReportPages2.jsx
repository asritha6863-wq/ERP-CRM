import { useState, useEffect, useMemo, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3, TrendingDown, TrendingUp, LineChart, FileText, Calendar, CheckCircle2, AlertTriangle, ChevronRight, Folder, FolderOpen,
  FileSpreadsheet, IndianRupee, Search, Save, Wallet, ArrowDownLeft, ArrowUpRight, Layers, RefreshCw, Building2, GitBranch, Banknote, Info,
} from 'lucide-react';
import api from '../../services/api.js';
import { downloadRows } from '../../utils/excel.js';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';
import { Alert, useFinanceMeta, today, fmtDate } from './financeUi.jsx';
import { money, plain, drCr, TYPE, BTN, SELECT, ReportHeader, Range, Card, useLoad } from './ReportPages.jsx';

// ── Helpers ──────────────────────────────────────────────

const fyStartOf = (isoDate) => { const [y, m] = isoDate.split('-').map(Number); return `${m >= 4 ? y : y - 1}-04-01`; };
const addDays = (isoDate, n) => { const d = new Date(`${isoDate}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const g3 = (g) => `${Number(g || 0).toFixed(3)}g`;
const dash = (n, f = plain) => (n ? f(n) : '-');
const tone = (n) => (n < 0 ? 'text-red-600' : 'text-gray-900');
const NATURE_BADGE = { ASSETS: 'Assets', LIABILITIES: 'Liabilities', EQUITY: 'Equity', INCOME: 'Income', EXPENSES: 'Expenses' };
const Badge = ({ children }) => <span className="rounded-md bg-gray-100 text-gray-500 px-1.5 py-0.5 text-[10px] font-bold uppercase">{children}</span>;
const Expanders = ({ onAll }) => (
  <div className="no-print flex justify-end gap-3 text-xs font-semibold">
    <button onClick={() => onAll(true)} className="text-brand-600 hover:underline">Expand All</button>
    <span className="text-gray-300">|</span>
    <button onClick={() => onAll(false)} className="text-gray-500 hover:underline">Collapse All</button>
  </div>
);
const SearchBox = ({ value, onChange, placeholder }) => (
  <div className="relative flex-1 min-w-[14rem]">
    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
      className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-gray-300" />
  </div>
);
const Toggle = ({ value, onChange, options }) => (
  <div className="no-print flex rounded-xl border border-gray-200 bg-gray-50 p-1">
    {options.map(([v, l]) => (
      <button key={v} onClick={() => onChange(v)} aria-pressed={value === v}
        className={`h-8 px-3 rounded-lg text-xs font-semibold ${value === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>{l}</button>
    ))}
  </div>
);
const FolderCell = ({ open, onClick, label, depth = 0, bold }) => (
  <button onClick={onClick} aria-expanded={open} className="flex items-center gap-2 text-left" style={{ paddingLeft: depth * 20 }}>
    <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform shrink-0 ${open ? 'rotate-90' : ''}`} />
    {open ? <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" /> : <Folder className="w-4 h-4 text-amber-500 shrink-0" />}
    <span className={bold ? 'font-bold text-gray-900' : 'font-semibold text-gray-800'}>{label}</span>
  </button>
);
const LeafCell = ({ label, depth }) => (
  <span className="flex items-center gap-2 text-gray-600" style={{ paddingLeft: depth * 20 + 24 }}>
    <FileText className="w-3.5 h-3.5 text-gray-300 shrink-0" />{label}
  </span>
);

// ── Trial balance ────────────────────────────────────────

export function TrialBalancePage() {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [range, setRange] = useState(() => ({ from: fyStartOf(today()), to: today() }));
  const [search, setSearch] = useState('');
  const [showOC, setShowOC] = useState(true);
  const [open, setOpen] = useState({ ASSETS: true, LIABILITIES: true, EQUITY: true, INCOME: true, EXPENSES: true });
  const { data, loading, error } = useLoad(() => api.get('/finance/reports/trial-balance', { params: { ...range, branchId: branchId || undefined } }).then((r) => r.data), [range, branchId]);

  const q = search.trim().toLowerCase();
  const natures = useMemo(() => (data?.natures || []).map((n) => ({
    ...n, groups: n.groups.map((g) => ({ ...g, accounts: q && !g.label.toLowerCase().includes(q) ? g.accounts.filter((a) => a.name.toLowerCase().includes(q)) : g.accounts }))
      .filter((g) => !q || g.accounts.length || g.label.toLowerCase().includes(q)),
  })).filter((n) => n.groups.length), [data, q]);
  const isOpen = (k) => !!q || !!open[k];
  const toggle = (k) => setOpen((s) => ({ ...s, [k]: !s[k] }));
  const setAll = (v) => setOpen(Object.fromEntries((data?.natures || []).flatMap((n) => [[n.id, v], ...n.groups.map((g) => [g.group, v])])));
  const t = data?.totals;

  const exportXlsx = () => {
    if (!data) return;
    const rows = [];
    data.natures.forEach((n) => {
      rows.push({ Account: n.label, Level: 'Nature', Opening: n.opening, Debit: n.debit, Credit: n.credit, Closing: n.closing });
      n.groups.forEach((g) => {
        rows.push({ Account: `  ${g.label}`, Level: 'Group', Opening: g.opening, Debit: g.debit, Credit: g.credit, Closing: g.closing });
        g.accounts.forEach((a) => rows.push({ Account: `    ${a.name}`, Level: 'Ledger', Opening: a.opening, Debit: a.debit, Credit: a.credit, Closing: a.closing }));
      });
    });
    rows.push({ Account: 'Total', Opening: t.opening, Debit: t.debit, Credit: t.credit, Closing: `Dr ${t.closingDebit} / Cr ${t.closingCredit}` });
    downloadRows(rows, `trial-balance-${data.from}-to-${data.to}.xlsx`, 'Trial Balance');
  };
  const Nums = ({ r, strong }) => (
    <>
      {showOC && <td className={`text-right font-mono whitespace-nowrap ${strong ? 'font-semibold' : ''} ${tone(r.opening)}`}>{plain(r.opening)}</td>}
      <td className={`text-right font-mono whitespace-nowrap text-emerald-700 ${strong ? 'font-semibold' : ''}`}>{dash(r.debit)}</td>
      <td className={`text-right font-mono whitespace-nowrap text-red-600 ${strong ? 'font-semibold' : ''}`}>{dash(r.credit)}</td>
      {showOC && <td className={`text-right font-mono whitespace-nowrap ${strong ? 'font-bold' : 'font-semibold'} ${tone(r.closing)}`}>{plain(r.closing)}</td>}
    </>
  );

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <ReportHeader icon={BarChart3} title="Trial Balance" badge="Audit Reconciliation" subtitle="Double-entry accounting balance verification and trial balance reconciliation"
        counterLabel="Total Debit / Credit" counter={t ? money(t.debit) : '…'} branches={meta.branches} branchId={branchId} onBranch={setBranchId} onExport={exportXlsx}>
        <Range from={range.from} to={range.to} onChange={setRange} />
      </ReportHeader>
      {error && <Alert>{error}</Alert>}
      {t && (
        <div className={`flex items-center justify-between gap-3 flex-wrap rounded-xl border px-4 py-3 text-sm ${t.balanced ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
          <span className="flex items-center gap-2 font-semibold">
            {t.balanced ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {t.balanced ? 'Trial Balance Equilibrium Maintained — Total Debits Equal Credits' : 'Trial Balance does not tally — check the entries'}
          </span>
          <span className="text-xs font-semibold font-mono">Opening: {money(t.opening)} &nbsp; Debits: {money(t.debit)} &nbsp; Credits: {money(t.credit)} &nbsp; Closing: Dr {money(t.closingDebit)} / Cr {money(t.closingCredit)}</span>
        </div>
      )}
      <div className="no-print bg-white rounded-2xl shadow-soft p-4"><SearchBox value={search} onChange={setSearch} placeholder="Search ledger accounts or groups…" /></div>
      <div className="flex items-center justify-between">
        <button onClick={() => setShowOC((v) => !v)} className="no-print text-xs font-semibold text-gray-600 hover:text-gray-900">{showOC ? 'Hide' : 'Show'} Opening &amp; Closing Columns</button>
        <Expanders onAll={setAll} />
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">Account / Group Name</th><th className="text-left">Type</th>
              {showOC && <th className="text-right">Opening (₹)</th>}<th className="text-right">Debit (₹)</th><th className="text-right">Credit (₹)</th>
              {showOC && <th className="text-right">Closing Balance (₹)</th>}
            </tr></thead>
            <tbody>
              {natures.length === 0 && <tr><td colSpan={6} className="text-center !py-10 text-gray-400">{loading ? 'Loading…' : 'No entries in this period'}</td></tr>}
              {natures.map((n) => (
                <Fragment key={n.id}>
                  <tr className="bg-gray-50/70">
                    <td><FolderCell open={isOpen(n.id)} onClick={() => toggle(n.id)} label={n.label} bold /></td><td><Badge>{NATURE_BADGE[n.id]}</Badge></td><Nums r={n} strong />
                  </tr>
                  {isOpen(n.id) && n.groups.map((g) => (
                    <Fragment key={g.group}>
                      <tr>
                        <td><FolderCell open={isOpen(g.group)} onClick={() => toggle(g.group)} label={g.label} depth={1} /></td><td><Badge>{NATURE_BADGE[n.id]}</Badge></td><Nums r={g} strong />
                      </tr>
                      {isOpen(g.group) && g.accounts.map((a) => (
                        <tr key={a.id}><td><LeafCell label={a.name} depth={2} /></td><td><Badge>{NATURE_BADGE[n.id]}</Badge></td><Nums r={a} /></tr>
                      ))}
                    </Fragment>
                  ))}
                </Fragment>
              ))}
            </tbody>
            {t && natures.length > 0 && (
              <tfoot><tr className="border-t-2 border-gray-200 font-bold bg-gray-50 [&>td]:px-4 [&>td]:py-3 [&>td]:whitespace-nowrap">
                <td colSpan={2}>Grand Total</td>
                {showOC && <td className="text-right font-mono">{plain(t.opening)}</td>}
                <td className="text-right font-mono text-emerald-700">{plain(t.debit)}</td><td className="text-right font-mono text-red-700">{plain(t.credit)}</td>
                {showOC && <td className="text-right font-mono text-xs">Dr {plain(t.closingDebit)}<br />Cr {plain(t.closingCredit)}</td>}
              </tr></tfoot>
            )}
          </table>
        </div>
      </div>
      <p className="text-[11px] text-gray-400">Closing balance: positive = debit, negative = credit.</p>
    </div>
  );
}

// ── Payables / receivables ───────────────────────────────

const PARTY = {
  PAYABLES: {
    path: 'payables', icon: TrendingDown, title: 'Accounts Payable (Creditors)', badge: 'Accounts Payable', typeLabel: 'Liabilities',
    subtitle: 'Outstanding supplier liabilities, pure metal balance, and vendor accounts summary', counterLabel: 'Total Payable',
    search: 'Search payable accounts or supplier groups…', nameHead: 'Account / Vendor Name', weight: true,
  },
  RECEIVABLES: {
    path: 'receivables', icon: TrendingUp, title: 'Accounts Receivable (Debtors)', badge: 'Accounts Receivable', typeLabel: 'Assets',
    subtitle: 'Customer outstanding receivables, debtor accounts, and ledger collections summary', counterLabel: 'Total Receivable',
    search: 'Search receivable accounts or customer groups…', nameHead: 'Account / Customer Name', weight: false,
  },
};
export const PayablesPage = () => <PartyPage kind="PAYABLES" />;
export const ReceivablesPage = () => <PartyPage kind="RECEIVABLES" />;

function PartyPage({ kind }) {
  const cfg = PARTY[kind];
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [range, setRange] = useState(() => ({ from: today(), to: today() }));
  const [search, setSearch] = useState('');
  const [view, setView] = useState('financial');
  const [open, setOpen] = useState(true);
  const [hideZero, setHideZero] = useState(false);
  const { data, loading, error } = useLoad(() => api.get(`/finance/reports/${cfg.path}`, { params: { ...range, branchId: branchId || undefined } }).then((r) => r.data), [range, branchId, cfg.path]);

  const q = search.trim().toLowerCase();
  const rows = (data?.accounts || []).filter((a) => (!q || a.name.toLowerCase().includes(q)) && (!hideZero || a.closing || a.weight.closing || a.debit || a.credit));
  const t = data?.totals;
  const showMoney = view !== 'weight';
  const showWeight = cfg.weight && view !== 'financial';

  const exportXlsx = () => {
    if (!data) return;
    downloadRows([
      ...data.accounts.map((a) => ({
        [cfg.nameHead]: a.name, 'Opening (₹)': a.opening, 'Debit (₹)': a.debit, 'Credit (₹)': a.credit, 'Closing (₹)': a.closing,
        ...(cfg.weight && { 'Opening (g)': a.weight.opening, 'Weight In (g)': a.weight.in, 'Weight Out (g)': a.weight.out, 'Weight Balance (g)': a.weight.closing }),
      })),
      { [cfg.nameHead]: 'Total', 'Opening (₹)': t.opening, 'Debit (₹)': t.debit, 'Credit (₹)': t.credit, 'Closing (₹)': t.closing,
        ...(cfg.weight && { 'Opening (g)': t.weight.opening, 'Weight In (g)': t.weight.in, 'Weight Out (g)': t.weight.out, 'Weight Balance (g)': t.weight.closing }) },
    ], `${cfg.path}-${data.to}.xlsx`, cfg.badge);
  };
  const Cols = ({ r, strong }) => {
    const cls = `text-right font-mono whitespace-nowrap ${strong ? 'font-semibold' : ''}`;
    return (
      <>
        {showMoney && view === 'financial' && <>
          <td className={`${cls} ${tone(r.opening)}`}>{plain(r.opening)}</td>
          <td className={`${cls} text-emerald-700`}>{dash(r.debit)}</td><td className={`${cls} text-red-600`}>{dash(r.credit)}</td>
        </>}
        {showMoney && <td className={`${cls} font-bold ${r.closing < 0 ? 'text-red-600' : 'text-gray-900'}`}>{plain(r.closing)}</td>}
        {showWeight && <>
          {view === 'weight' && <>
            <td className={`${cls} text-gray-600`}>{r.weight.opening ? g3(r.weight.opening) : '-'}</td>
            <td className={`${cls} text-emerald-700`}>{r.weight.in ? g3(r.weight.in) : '-'}</td>
            <td className={`${cls} text-red-600`}>{r.weight.out ? g3(r.weight.out) : '-'}</td>
          </>}
          <td className={`${cls} font-bold text-amber-700 bg-amber-50/40`}>{g3(r.weight.closing)}</td>
        </>}
      </>
    );
  };
  const colCount = 2 + (showMoney ? (view === 'financial' ? 4 : 1) : 0) + (showWeight ? (view === 'weight' ? 4 : 1) : 0);

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <ReportHeader icon={cfg.icon} title={cfg.title} badge={cfg.badge} subtitle={cfg.subtitle}
        counterLabel={cfg.counterLabel} counter={t ? money(t.closing) : '…'} branches={meta.branches} branchId={branchId} onBranch={setBranchId} onExport={exportXlsx}
        counterExtra={cfg.weight && t && (
          <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5">
            <div className="text-right">
              <p className="text-[9px] font-bold uppercase tracking-wider text-amber-600 leading-none">Weight Balance</p>
              <p className="text-sm font-bold text-amber-800 leading-tight font-mono">{g3(t.weight.closing)}</p>
            </div>
            <span className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center text-[10px] font-bold text-amber-700">Au</span>
          </div>
        )}>
        <Range from={range.from} to={range.to} onChange={setRange} />
      </ReportHeader>
      {error && <Alert>{error}</Alert>}
      <div className="no-print bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <SearchBox value={search} onChange={setSearch} placeholder={cfg.search} />
        <label className="flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} className="w-4 h-4 accent-brand-600" /> Hide zero balances</label>
        {cfg.weight && <Toggle value={view} onChange={setView} options={[['financial', 'Financial'], ['weight', 'Weight'], ['consolidated', 'Consolidated']]} />}
      </div>
      <Expanders onAll={setOpen} />
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">{cfg.nameHead}</th><th className="text-left">Type</th>
              {showMoney && view === 'financial' && <><th className="text-right">Opening (₹)</th><th className="text-right">Debit (₹)</th><th className="text-right">Credit (₹)</th></>}
              {showMoney && <th className="text-right">Closing Balance (₹)</th>}
              {showWeight && view === 'weight' && <><th className="text-right">Opening (g)</th><th className="text-right">Pure Dr (g)</th><th className="text-right">Pure Cr (g)</th></>}
              {showWeight && <th className="text-right">Weight Bal</th>}
            </tr></thead>
            <tbody>
              {t && (
                <tr className="bg-gray-50/70">
                  <td><FolderCell open={open} onClick={() => setOpen((o) => !o)} label={data.label} bold /></td><td><Badge>{cfg.typeLabel}</Badge></td><Cols r={t} strong />
                </tr>
              )}
              {open && rows.map((a) => (<tr key={a.id}><td><LeafCell label={a.name} depth={1} /></td><td><Badge>{cfg.typeLabel}</Badge></td><Cols r={a} /></tr>))}
              {data && rows.length === 0 && <tr><td colSpan={colCount} className="text-center !py-10 text-gray-400">{q ? `No account matches “${search}”` : `No ${data.label} accounts yet. Add them in Chart of Accounts.`}</td></tr>}
              {!data && <tr><td colSpan={colCount} className="text-center !py-10 text-gray-400">{loading ? 'Loading…' : ''}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {cfg.weight && <p className="text-[11px] text-gray-400">Weight comes from metal grams entered on voucher lines (e.g. capital journals). Pure Dr = metal given to the vendor, Pure Cr = metal received from the vendor.</p>}
    </div>
  );
}

// ── Trading and profit & loss ────────────────────────────

const PRESETS = [
  ['This FY', () => ({ from: fyStartOf(today()), to: today() })],
  ['This Month', () => ({ from: `${today().slice(0, 7)}-01`, to: today() })],
  ['Last FY', () => { const s = fyStartOf(today()); const y = Number(s.slice(0, 4)); return { from: `${y - 1}-04-01`, to: `${y}-03-31` }; }],
  ['Today', () => ({ from: today(), to: today() })],
];

export function ProfitLossPage() {
  const meta = useFinanceMeta();
  const { companies, companyId } = useGlobalFilter();
  const [branchId, setBranchId] = useState('');
  const [range, setRange] = useState(PRESETS[0][1]);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState({});
  const { data, loading, error } = useLoad(() => api.get('/finance/reports/profit-loss', { params: { ...range, branchId: branchId || undefined, search: search.trim() || undefined } }).then((r) => r.data), [range, branchId, search]);
  const t = data?.totals;
  const company = companies.find((c) => c.id === companyId)?.name || companies[0]?.name || '—';
  const branch = meta.branches.find((b) => b.id === branchId)?.name || 'All Authorized Branches';
  const allGroups = data ? [...data.trading.debit, ...data.trading.credit, ...data.profitLoss.debit, ...data.profitLoss.credit].map((g) => g.group) : [];
  const setAll = (v) => setOpen(Object.fromEntries(allGroups.map((g) => [g, v])));
  const pct = (x) => (x === null || x === undefined ? '—' : `${x.toFixed(2)}%`);

  const exportXlsx = () => {
    if (!data) return;
    const rows = [];
    const side = (section, s, list) => list.forEach((g) => { rows.push({ Section: section, Side: s, Particulars: g.label, 'Amount (₹)': g.amount }); g.accounts.forEach((a) => rows.push({ Section: section, Side: s, Particulars: `  ${a.name}`, 'Amount (₹)': a.amount })); });
    side('Trading', 'Debit', data.trading.debit); side('Trading', 'Credit', data.trading.credit);
    rows.push({ Section: 'Trading', Particulars: t.grossProfit >= 0 ? 'Gross Profit' : 'Gross Loss', 'Amount (₹)': t.grossProfit });
    side('Profit & Loss', 'Debit', data.profitLoss.debit); side('Profit & Loss', 'Credit', data.profitLoss.credit);
    rows.push({ Section: 'Profit & Loss', Particulars: t.netProfit >= 0 ? 'Net Profit' : 'Net Loss', 'Amount (₹)': t.netProfit });
    downloadRows(rows, `profit-loss-${data.from}-to-${data.to}.xlsx`, 'Profit & Loss');
  };

  const Group = ({ g }) => (
    <>
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-50 hover:bg-gray-50">
        <FolderCell open={!!open[g.group] || !!search.trim()} onClick={() => setOpen((s) => ({ ...s, [g.group]: !s[g.group] }))} label={g.label} />
        <span className={`font-mono font-semibold ${tone(g.amount)}`}>{money(g.amount)}</span>
      </div>
      {(open[g.group] || search.trim()) && (g.accounts.length ? g.accounts : [{ id: 'none', name: 'No entries', amount: 0 }]).map((a) => (
        <div key={a.id} className="flex items-center justify-between pl-14 pr-4 py-2 text-[13px] border-b border-gray-50 bg-gray-50/40">
          <span className="text-gray-600">{a.name}</span><span className={`font-mono ${a.amount < 0 ? 'text-red-600' : 'text-gray-700'}`}>{a.id === 'none' ? '-' : money(a.amount)}</span>
        </div>
      ))}
    </>
  );
  const Heading = ({ children }) => <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-gray-500">{children}</p>;
  const Line = ({ label, amount, tone: tn }) => (
    <div className={`flex items-center justify-between px-4 py-2.5 border-b border-gray-50 font-semibold ${tn === 'green' ? 'text-emerald-700 bg-emerald-50/50' : 'text-red-700 bg-red-50/50'}`}>
      <span>{label}</span><span className="font-mono">{money(amount)}</span>
    </div>
  );
  const Empty = ({ children }) => <p className="px-4 py-2 text-xs italic text-gray-400">{children}</p>;
  const Account = ({ title, subtitle, chip, left, right, total }) => (
    <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
      <div className="flex items-start justify-between gap-3 flex-wrap px-4 py-3 border-b border-gray-100">
        <div><h3 className="text-sm font-bold uppercase tracking-wide text-gray-900">{title}</h3><p className="text-xs text-gray-500">{subtitle}</p></div>
        {chip}
      </div>
      <div className="grid lg:grid-cols-2 lg:divide-x divide-gray-100">
        {[['Particulars (Debit)', left], ['Particulars (Credit)', right]].map(([h, body]) => (
          <div key={h} className="flex flex-col">
            <div className="flex justify-between px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-400 border-b border-gray-100 bg-gray-50"><span>{h}</span><span>Total (₹)</span></div>
            <div className="flex-1">{body}</div>
            <div className="flex justify-between px-4 py-3 border-t border-gray-200 bg-gray-50 text-sm font-bold"><span>Total</span><span className="font-mono">{money(total)}</span></div>
          </div>
        ))}
      </div>
    </div>
  );
  const gp = t?.grossProfit || 0, np = t?.netProfit || 0;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="bg-white rounded-2xl shadow-soft p-5 space-y-3">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center"><LineChart className="w-5 h-5 text-white" /></div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1>Trading &amp; Profit &amp; Loss Statement</h1>
                <span className="text-[10px] font-bold tracking-wider uppercase text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md">Income Statement</span>
                <span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">Accrual Basis</span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">Gross margins, direct and indirect revenue and expenses, and net profit for the period</p>
            </div>
          </div>
          <div className="no-print flex items-center gap-2">
            <button onClick={exportXlsx} className={`${BTN} !border-emerald-200 !text-emerald-700 !bg-emerald-50`}><FileSpreadsheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => window.print()} className={BTN}><FileText className="w-4 h-4" /> Print / PDF</button>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <span className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1"><Building2 className="w-3.5 h-3.5 text-gray-400" /> Company: <b>{company}</b></span>
          <span className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1"><GitBranch className="w-3.5 h-3.5 text-gray-400" /> Branch Scope: <b>{branch}</b></span>
          <span className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1"><Calendar className="w-3.5 h-3.5 text-gray-400" /> Period: <b>{fmtDate(range.from)} – {fmtDate(range.to)}</b></span>
          {t && <span className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold ${np >= 0 ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
            {np >= 0 ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />} {np >= 0 ? 'Net Operational Profit' : 'Net Operational Deficit'} ({pct(t.netMargin)})
          </span>}
        </div>
      </div>

      <div className="no-print bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-600">Filter Statement Parameters</p>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase text-gray-400 mr-1">Presets:</span>
            {PRESETS.map(([l, f]) => { const r = f(); const on = r.from === range.from && r.to === range.to; return (
              <button key={l} onClick={() => setRange(r)} className={`h-7 px-2.5 rounded-lg text-xs font-semibold ${on ? 'bg-brand-50 text-brand-700' : 'bg-gray-50 text-gray-600 hover:text-gray-900'}`}>{l}</button>
            ); })}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label><span className="block mb-1 text-[10px] font-bold uppercase text-gray-400">Branch</span>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={`${SELECT} w-full`}>
              <option value="">All Authorized Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select></label>
          <label><span className="block mb-1 text-[10px] font-bold uppercase text-gray-400">From Date</span>
            <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} className={`${SELECT} w-full`} /></label>
          <label><span className="block mb-1 text-[10px] font-bold uppercase text-gray-400">To Date</span>
            <input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} className={`${SELECT} w-full`} /></label>
          <label><span className="block mb-1 text-[10px] font-bold uppercase text-gray-400">Search Accounts</span>
            <SearchBox value={search} onChange={setSearch} placeholder="Filter particulars…" /></label>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card label="Total Sales Revenue" value={t ? money(t.sales) : '…'} icon={TrendingUp} tone="green" />
        <Card label="Total Purchases" value={t ? money(t.purchases) : '…'} icon={FileText} />
        <Card label={`Gross Profit / (Loss) · GP ${pct(t?.grossMargin)}`} value={t ? money(gp) : '…'} icon={TrendingUp} tone={gp >= 0 ? 'green' : 'red'} />
        <Card label={`Net Profit / (Loss) · NP ${pct(t?.netMargin)}`} value={t ? money(np) : '…'} icon={np >= 0 ? TrendingUp : TrendingDown} tone={np >= 0 ? 'green' : 'red'} />
      </div>
      <div className="flex items-center justify-between"><p className="text-xs text-gray-500">Double-entry accounts ledger statement {loading && '· loading…'}</p><Expanders onAll={setAll} /></div>

      {data && <>
        <Account title="Trading Account (Gross Margin Computation)" subtitle="Purchases and direct expenses matched against sales and direct incomes"
          chip={<span className={`text-xs font-semibold rounded-lg px-2.5 py-1 font-mono ${gp >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>Gross Margin: {money(gp)} ({pct(t.grossMargin)})</span>}
          total={t.tradingSide}
          left={<>
            <Heading>Opening Stock</Heading><Empty>No opening stock recorded</Empty>
            <Heading>Purchase &amp; Direct Expenses</Heading>{data.trading.debit.map((g) => <Group key={g.group} g={g} />)}
            {gp > 0 && <Line label="Gross Profit c/o" amount={gp} tone="green" />}
          </>}
          right={<>
            <Heading>Sales &amp; Direct Incomes</Heading>{data.trading.credit.map((g) => <Group key={g.group} g={g} />)}
            <Heading>Closing Stock</Heading><Empty>No closing stock recorded</Empty>
            {gp < 0 && <Line label="Gross Loss c/o" amount={-gp} tone="red" />}
          </>} />
        <Account title="Profit & Loss Account (Net Profit Computation)" subtitle="Indirect expenses and incomes applied to the gross result"
          chip={<span className={`text-xs font-semibold rounded-lg px-2.5 py-1 font-mono ${np >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{np >= 0 ? 'Net Profit' : 'Net Loss'}: {money(np)} ({pct(t.netMargin)})</span>}
          total={t.plSide}
          left={<>
            {gp < 0 && <Line label="Gross Loss b/f" amount={-gp} tone="red" />}
            <Heading>Indirect Expenses</Heading>{data.profitLoss.debit.map((g) => <Group key={g.group} g={g} />)}
            {np > 0 && <Line label="Net Profit" amount={np} tone="green" />}
          </>}
          right={<>
            {gp > 0 && <Line label="Gross Profit b/f" amount={gp} tone="green" />}
            <Heading>Indirect Incomes</Heading>{data.profitLoss.credit.map((g) => <Group key={g.group} g={g} />)}
            {np < 0 && <Line label="Net Loss" amount={-np} tone="red" />}
          </>} />
      </>}
      <p className="text-[11px] text-gray-400">Opening and closing stock are not valued automatically. Stock bought through Purchase accounts counts as an expense in the period it is posted.</p>
    </div>
  );
}

// ── Cash balance & denominations ─────────────────────────

const DENOMS = [2000, 500, 200, 100, 50, 20, 10, 5, 2, 1];

function useCashCount(date, branchId) {
  const [count, setCount] = useState(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    api.get('/finance/cash-counts', { params: { date, branchId: branchId || undefined } }).then((r) => live && setCount(r.data)).catch(() => live && setCount(null));
    return () => { live = false; };
  }, [date, branchId, reload]);
  return [count, () => setReload((n) => n + 1)];
}

export function CashDenominationsPage() {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [range, setRange] = useState(() => ({ from: today(), to: today() }));
  const [qty, setQty] = useState({});
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const { data, error } = useLoad(() => api.get('/finance/reports/cash-book', { params: { ...range, branchId: branchId || undefined } }).then((r) => r.data), [range, branchId]);
  const [saved, reloadCount] = useCashCount(range.to, branchId);
  useEffect(() => { setQty(saved?.counts ? Object.fromEntries(Object.entries(saved.counts).map(([k, v]) => [k, String(v)])) : {}); }, [saved]);

  const physical = DENOMS.reduce((s, d) => s + d * (Number(qty[d]) || 0), 0);
  const closing = data?.closing || 0;
  const variance = Math.round((physical - closing) * 100) / 100;
  const future = range.to > (meta.today || today());

  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      await api.put('/finance/cash-counts', { date: range.to, branchId: branchId || null, counts: Object.fromEntries(DENOMS.map((d) => [d, qty[d] || 0])) });
      setMsg({ tone: 'green', text: `Cash count saved for ${fmtDate(range.to)}.` }); reloadCount();
    } catch (err) { setMsg({ tone: 'red', text: err.response?.data?.error || 'Could not save the count' }); } finally { setSaving(false); }
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <ReportHeader icon={FileText} title="Cash Balance & Denominations Report" badge="Vault Register" subtitle="Daily cash drawer count, physical note denominations tally, and register audit"
        counterLabel="Closing Cash" counter={data ? money(closing) : '…'} branches={meta.branches} branchId={branchId} onBranch={setBranchId}>
        <Range from={range.from} to={range.to} onChange={setRange} />
      </ReportHeader>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card label="Opening Cash" value={data ? money(data.opening) : '…'} icon={IndianRupee} />
        <Card label="Cash Inflow" value={data ? `+${money(data.receipts)}` : '…'} tone="green" icon={IndianRupee} />
        <Card label="Cash Outflow" value={data ? `-${money(data.payments)}` : '…'} tone="red" icon={IndianRupee} />
        <Card label="System Closing Balance" value={data ? money(closing) : '…'} tone="pink" icon={Wallet} />
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Physical Cash Denominations Counter</h3>
            <p className="text-xs text-gray-500">Count the notes and coins in the cash box for {fmtDate(range.to)} and check them against the system balance</p>
          </div>
          <div className="text-right text-sm">
            <span className="font-semibold text-gray-700">Physical Total: <span className="font-mono">{money(physical)}</span></span>
            <span className={`ml-4 font-semibold ${variance === 0 ? 'text-emerald-600' : 'text-red-600'}`}>Variance: <span className="font-mono">{variance > 0 ? '+' : ''}{money(variance)}</span></span>
            {variance !== 0 && <p className="text-[11px] text-gray-400">{variance > 0 ? 'Excess cash in the drawer' : 'Cash short in the drawer'}</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {DENOMS.map((d) => (
            <label key={d} className="rounded-xl border border-gray-100 p-3 space-y-2">
              <span className="flex justify-between text-sm"><b className="text-gray-900">₹{d}</b><span className="text-xs text-gray-400 font-mono">{money(d * (Number(qty[d]) || 0))}</span></span>
              <input type="number" min="0" step="1" inputMode="numeric" value={qty[d] ?? ''} placeholder="Qty" aria-label={`Number of ₹${d}`}
                onChange={(e) => setQty((s) => ({ ...s, [d]: e.target.value.replace(/[^\d]/g, '').slice(0, 6) }))}
                className="w-full h-10 rounded-xl border border-gray-200 px-3 text-sm focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100" />
            </label>
          ))}
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="no-print flex items-center justify-between gap-3 flex-wrap border-t border-gray-100 pt-4">
          <p className="text-xs text-gray-500">{saved ? `Saved count for ${fmtDate(range.to)}: ${money(saved.total)} (last saved ${new Date(saved.updatedAt).toLocaleString('en-IN')})` : `No count saved for ${fmtDate(range.to)} yet.`}</p>
          <div className="flex gap-2">
            <button onClick={() => setQty({})} className="h-10 px-4 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Clear</button>
            <button onClick={save} disabled={saving || future} title={future ? 'You cannot count cash for a future date' : undefined}
              className="flex items-center gap-2 h-10 px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-50">
              <Save className="w-4 h-4" /> {saving ? 'Saving…' : `Save Count for ${fmtDate(range.to)}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Date-wise cash balance ───────────────────────────────

export function DateWiseCashPage() {
  const meta = useFinanceMeta();
  const [branchId, setBranchId] = useState('');
  const [range, setRange] = useState(() => ({ from: addDays(today(), -7), to: today() }));
  const [reload, setReload] = useState(0);
  const { data, loading, error } = useLoad(() => api.get('/finance/reports/date-wise-cash', { params: { ...range, branchId: branchId || undefined } }).then((r) => r.data), [range, branchId, reload]);
  const label = (t) => TYPE[t]?.[0] || t;

  const exportXlsx = () => {
    if (!data) return;
    downloadRows([
      ...data.days.map((d) => ({ Date: d.date, Opening: d.opening,
        ...Object.fromEntries(data.inTypes.map((t) => [`${label(t)} (+)`, d.in[t] || 0])),
        ...Object.fromEntries(data.outTypes.map((t) => [`${label(t)} (−)`, d.out[t] || 0])), Closing: d.closing })),
      { Date: 'Totals', ...Object.fromEntries(data.inTypes.map((t) => [`${label(t)} (+)`, data.totals.in[t]])), ...Object.fromEntries(data.outTypes.map((t) => [`${label(t)} (−)`, data.totals.out[t]])), Closing: data.closing },
    ], `date-wise-cash-${data.from}-to-${data.to}.xlsx`, 'Date-wise Cash');
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <ReportHeader icon={Calendar} title="Date-wise Cash Balance" badge="Chronological Audit" subtitle="Daily breakdown of cash receipts, payments, transfers and other finance entries"
        counterLabel="Closing Cash" counter={data ? money(data.closing) : '…'} branches={meta.branches} branchId={branchId} onBranch={setBranchId} onExport={exportXlsx}
        actions={<button onClick={() => setReload((n) => n + 1)} title="Refresh" className="no-print w-10 h-10 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>}>
        <Range from={range.from} to={range.to} onChange={setRange} />
      </ReportHeader>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card label="Period Opening Cash" value={data ? money(data.opening) : '…'} icon={IndianRupee} />
        <Card label="Total Inflows (Receipts)" value={data ? `+${money(data.totalIn)}` : '…'} tone="green" icon={ArrowDownLeft} />
        <Card label="Total Outflows (Payments)" value={data ? `-${money(data.totalOut)}` : '…'} tone="red" icon={ArrowUpRight} />
        <Card label="Closing Cash Balance" value={data ? money(data.closing) : '…'} tone="pink" icon={Layers} />
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-2"><Banknote className="w-4 h-4 text-gray-400" /> Daily Cash Movement Ledger</h3>
          <span className="text-[10px] font-bold uppercase text-gray-400 bg-gray-50 rounded-md px-2 py-0.5">{data?.days.length || 0} records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">Date</th><th className="text-right">Opening</th>
              {data?.inTypes.map((t) => <th key={`i${t}`} className="text-right text-emerald-700">{label(t)} (+)</th>)}
              {data?.outTypes.map((t) => <th key={`o${t}`} className="text-right text-red-600">{label(t)} (−)</th>)}
              <th className="text-right">Closing Balance</th>
            </tr></thead>
            <tbody>
              {!data && <tr><td colSpan={3} className="text-center !py-10 text-gray-400">{loading ? 'Loading…' : ''}</td></tr>}
              {data?.days.map((d) => (
                <tr key={d.date}>
                  <td className="whitespace-nowrap">{fmtDate(d.date)}</td>
                  <td className={`text-right font-mono text-xs whitespace-nowrap ${tone(d.opening)}`}>{money(d.opening)}</td>
                  {data.inTypes.map((t) => <td key={t} className="text-right font-mono text-xs whitespace-nowrap text-emerald-700">{d.in[t] ? `+${plain(d.in[t])}` : '-'}</td>)}
                  {data.outTypes.map((t) => <td key={t} className="text-right font-mono text-xs whitespace-nowrap text-red-600">{d.out[t] ? `-${plain(d.out[t])}` : '-'}</td>)}
                  <td className={`text-right font-mono font-semibold whitespace-nowrap ${tone(d.closing)}`}>{money(d.closing)}</td>
                </tr>
              ))}
            </tbody>
            {data && (
              <tfoot><tr className="border-t-2 border-gray-200 font-bold bg-gray-50 [&>td]:px-4 [&>td]:py-3 [&>td]:whitespace-nowrap">
                <td>Totals</td><td className="text-right">-</td>
                {data.inTypes.map((t) => <td key={t} className="text-right font-mono text-emerald-700">{plain(data.totals.in[t])}</td>)}
                {data.outTypes.map((t) => <td key={t} className="text-right font-mono text-red-700">{plain(data.totals.out[t])}</td>)}
                <td className="text-right font-mono">{money(data.closing)}</td>
              </tr></tfoot>
            )}
          </table>
        </div>
        {data && !data.inTypes.length && !data.outTypes.length && <p className="px-4 py-3 text-xs text-gray-400 border-t border-gray-100">No cash movement in this period. Columns appear for each kind of voucher that moved cash.</p>}
      </div>
    </div>
  );
}

// ── Cash tally ───────────────────────────────────────────

export function CashTallyPage() {
  const meta = useFinanceMeta();
  const navigate = useNavigate();
  const { companies, companyId } = useGlobalFilter();
  const [f, setF] = useState(() => ({ from: today(), to: today(), branchId: '', type: '', search: '' }));
  const [applied, setApplied] = useState(f);
  const { data, loading, error } = useLoad(() => api.get('/finance/reports/cash-book', { params: {
    from: applied.from, to: applied.to, branchId: applied.branchId || undefined, type: applied.type || undefined, search: applied.search.trim() || undefined,
  } }).then((r) => r.data), [applied]);
  const [count] = useCashCount(applied.to, applied.branchId);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const filtered = !!(applied.type || applied.search.trim());
  const company = companies.find((c) => c.id === companyId)?.name || companies[0]?.name || 'Company';
  const branch = meta.branches.find((b) => b.id === applied.branchId)?.name || 'All Branches';
  const physical = count?.total || 0;
  const variance = data ? Math.round((physical - data.closing) * 100) / 100 : 0;

  const exportXlsx = () => {
    if (!data) return;
    downloadRows([
      { Date: data.from, Module: '', Reference: '', Particulars: 'Opening Balance', 'Debit (In)': '', 'Credit (Out)': '', Balance: data.opening },
      ...data.rows.map((r) => ({ Date: r.date, Module: TYPE[r.type]?.[0] || '', Reference: r.voucherNo || '', Particulars: [r.particulars, r.narration].filter(Boolean).join(' · '),
        'Debit (In)': r.receipt || '', 'Credit (Out)': r.payment || '', Balance: r.balance })),
      { Date: data.to, Particulars: 'Closing Balance', 'Debit (In)': data.receipts, 'Credit (Out)': data.payments, Balance: data.closing },
    ], `cash-tally-${data.from}-to-${data.to}.xlsx`, 'Cash Tally');
  };
  const IN = 'h-10 rounded-xl border border-gray-200 bg-white px-3 text-xs focus:outline-none';

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="no-print bg-white rounded-2xl shadow-soft p-4 flex items-center gap-2 flex-wrap">
        <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-gray-400">From <input type="date" value={f.from} max={f.to} onChange={(e) => e.target.value && set('from', e.target.value)} className={IN} /></label>
        <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-gray-400">To <input type="date" value={f.to} min={f.from} onChange={(e) => e.target.value && set('to', e.target.value)} className={IN} /></label>
        <select value={f.branchId} onChange={(e) => set('branchId', e.target.value)} aria-label="Branch" className={`${IN} min-w-[11rem]`}>
          <option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select value={f.type} onChange={(e) => set('type', e.target.value)} aria-label="Module" className={`${IN} min-w-[9rem]`}>
          <option value="">All Modules</option>{Object.entries(TYPE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={f.search} onChange={(e) => set('search', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setApplied(f)} placeholder="Search transactions…" className={`${IN} pl-9 w-52`} />
        </div>
        <button onClick={() => setApplied({ ...f })} className="flex items-center gap-1.5 h-10 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Fetch
        </button>
        <div className="ml-auto flex gap-2">
          <button onClick={exportXlsx} className={BTN}><FileSpreadsheet className="w-4 h-4" /> Excel</button>
          <button onClick={() => window.print()} className={BTN}><FileText className="w-4 h-4" /> Print</button>
        </div>
      </div>
      {error && <Alert>{error}</Alert>}

      <div className="bg-white rounded-2xl shadow-soft p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-xl font-bold uppercase text-gray-900">{company}</h2>
            <p className="text-xs font-bold uppercase tracking-wider text-gray-600">Cash Tally Report</p>
            <p className="text-xs text-gray-500">Branch: {branch} | Period: {fmtDate(applied.from)} to {fmtDate(applied.to)}</p>
          </div>
          <p className="text-xs text-gray-500">Statement Date: {fmtDate(meta.today || today())}</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {[['Opening Balance', data?.opening, 'border-sky-100 bg-sky-50/60 text-sky-700'], ['Total Cash In', data?.receipts, 'border-emerald-100 bg-emerald-50/60 text-emerald-700'],
            ['Total Cash Out', data?.payments, 'border-red-100 bg-red-50/60 text-red-700'], ['Closing Balance', data?.closing, 'border-gray-200 bg-gray-50 text-gray-700']].map(([l, v, c]) => (
            <div key={l} className={`rounded-xl border p-4 ${c}`}>
              <p className="text-[10px] font-bold uppercase tracking-wider">{l}</p>
              <p className="text-xl font-bold text-gray-900 mt-1 font-mono">{v === undefined ? '…' : money(v)}</p>
            </div>
          ))}
        </div>
        {filtered && <p className="flex items-center gap-1.5 text-xs text-amber-700"><Info className="w-4 h-4" /> Filtered by module or search: only matching entries are listed, and the balance column counts only those.</p>}
      </div>

      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">Date</th><th className="text-left">Module</th><th className="text-left">Reference</th><th className="text-left">Particulars</th>
              <th className="text-right">Debit (In)</th><th className="text-right">Credit (Out)</th><th className="text-right">Balance</th>
            </tr></thead>
            <tbody>
              {data && <tr className="bg-gray-50/60"><td colSpan={6} className="text-right text-xs font-semibold text-gray-600">Opening Balance</td><td className="text-right font-mono font-semibold">{plain(data.opening)}</td></tr>}
              {data?.rows.length === 0 && <tr><td colSpan={7} className="text-center !py-10 text-gray-400">No cash transactions found for the selected criteria</td></tr>}
              {data?.rows.map((r, i) => (
                <tr key={`${r.voucherId}-${i}`}>
                  <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
                  <td className="text-xs">{TYPE[r.type]?.[0] || '-'}</td>
                  <td className="font-mono text-xs whitespace-nowrap">{r.voucherNo}</td>
                  <td><p>{r.particulars}</p>{r.narration && <p className="text-[11px] italic text-gray-400">{r.narration}</p>}</td>
                  <td className="text-right font-mono text-emerald-700 whitespace-nowrap">{dash(r.receipt)}</td>
                  <td className="text-right font-mono text-red-600 whitespace-nowrap">{dash(r.payment)}</td>
                  <td className={`text-right font-mono font-semibold whitespace-nowrap ${tone(r.balance)}`}>{plain(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-soft p-5 space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-brand-50 flex items-center justify-center"><Banknote className="w-5 h-5 text-brand-600" /></span>
          <div>
            <h3 className="text-sm font-bold uppercase text-gray-900">Physical Cash Denomination &amp; Reconciliation</h3>
            <p className="text-xs text-gray-500">Notes and coins counted in Cash Balance &amp; Denominations for {fmtDate(applied.to)} and {branch.toLowerCase() === 'all branches' ? 'all branches' : branch}.</p>
          </div>
        </div>
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-gray-100">
            <p className="px-4 py-2.5 text-xs font-bold uppercase text-gray-600 border-b border-gray-100">Physical Cash Notes &amp; Coins Breakdown</p>
            {count && Object.keys(count.counts).length ? (
              <table className="w-full text-sm">
                <tbody>
                  {DENOMS.filter((d) => count.counts[d]).map((d) => (
                    <tr key={d}><td>₹{d}</td><td className="text-right text-gray-500">× {count.counts[d]}</td><td className="text-right font-mono">{money(d * count.counts[d])}</td></tr>
                  ))}
                  <tr className="font-bold"><td colSpan={2}>Total</td><td className="text-right font-mono">{money(count.total)}</td></tr>
                </tbody>
              </table>
            ) : (
              <div className="py-8 flex flex-col items-center gap-2 text-center">
                <Info className="w-5 h-5 text-gray-300" />
                <p className="text-sm font-semibold text-gray-800">No Cash Denomination Entered</p>
                <p className="text-xs text-gray-400">The cashier has not counted the cash for this date.</p>
                <button onClick={() => navigate('/finance/cash-balance-report')} className="no-print text-xs font-semibold text-brand-600 hover:underline">Open the cash counter</button>
              </div>
            )}
          </div>
          <div className="rounded-xl border border-gray-100">
            <p className="px-4 py-2.5 text-xs font-bold uppercase text-gray-600 border-b border-gray-100">Cash Reconciliation Tally</p>
            <div className="p-4 space-y-2 text-sm">
              <div className="flex justify-between rounded-lg bg-gray-50 px-3 py-2.5"><span>System Expected Closing Balance:</span><b className="font-mono">{data ? money(data.closing) : '…'}</b></div>
              <div className="flex justify-between rounded-lg bg-sky-50 px-3 py-2.5"><span>Total Physical Cash Counted:</span><b className="font-mono">{money(physical)}</b></div>
              {count && data && !filtered && (
                <div className={`flex justify-between rounded-lg px-3 py-2.5 font-semibold ${variance === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                  <span>{variance === 0 ? 'Tallied — no difference' : variance > 0 ? 'Excess cash:' : 'Cash short:'}</span><b className="font-mono">{variance === 0 ? '' : money(Math.abs(variance))}</b>
                </div>
              )}
              {filtered && <p className="text-xs text-amber-700">Clear the module and search filters to reconcile the full cash balance.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
