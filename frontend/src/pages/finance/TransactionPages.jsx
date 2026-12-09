import { useState, useEffect, useRef, useMemo } from 'react';
import {
  CircleCheck, CreditCard, RefreshCw, Play, Square, Cpu, Activity, CheckCircle2, AlertTriangle, List, Search, Eye, Files,
  LayoutDashboard, ArrowUpRight, ArrowDownLeft, History, Send, Clock, X, Save, CalendarCheck, Maximize2, Minimize2,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert, useFinanceMeta, useAccounts, useFullscreen, today, fmtDate, INPUT, LABEL } from './financeUi.jsx';
import { money, plain, TYPE, TypeBadge, SELECT, Range, Card, useLoad } from './ReportPages.jsx';
import VoucherView from './VoucherView.jsx';

const monthStart = () => `${today().slice(0, 7)}-01`;
const dash = (n) => (n ? plain(n) : '-');

function Header({ icon: Icon, title, badge, subtitle, children }) {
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
        {children}
        <button onClick={toggleFull} title={full ? 'Exit full screen' : 'Full screen'}
          className="no-print w-10 h-10 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900">
          {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
const Empty = ({ icon: Icon, title, text }) => (
  <div className="py-14 flex flex-col items-center gap-2 text-center">
    <span className="w-12 h-12 rounded-xl bg-gray-50 flex items-center justify-center"><Icon className="w-5 h-5 text-gray-400" /></span>
    <p className="font-semibold text-gray-800">{title}</p>
    {text && <p className="text-xs text-gray-400 max-w-sm">{text}</p>}
  </div>
);

// ── Bank reconciliation ──────────────────────────────────

export function BankReconciliationPage() {
  const accounts = useAccounts('BANK_ACCOUNTS,CASH_IN_HAND');
  const [accountId, setAccountId] = useState('');
  const [range, setRange] = useState(() => ({ from: monthStart(), to: today() }));
  const [status, setStatus] = useState('all');
  const [reload, setReload] = useState(0);
  const [edits, setEdits] = useState({});
  const [statement, setStatement] = useState('');
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState(null);
  const { data, loading, error } = useLoad(
    () => (accountId ? api.get('/finance/bank-reconciliation', { params: { accountId, ...range, status } }).then((r) => r.data) : Promise.resolve(null)),
    [accountId, range, status, reload]);
  useEffect(() => { setEdits({}); }, [accountId, range, status, reload]);

  const s = data?.summary;
  const changed = Object.keys(edits).length;
  const value = (r, k) => (edits[r.id] && k in edits[r.id] ? edits[r.id][k] : (k === 'bankDate' ? r.bankDate : r.bankReference) || '');
  const edit = (r, k, v) => setEdits((e) => ({ ...e, [r.id]: { bankDate: value(r, 'bankDate'), bankReference: value(r, 'bankReference'), ...e[r.id], [k]: v } }));
  const statementDiff = statement !== '' && s ? Math.round((Number(statement) - s.bankBalance) * 100) / 100 : null;

  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      const items = Object.entries(edits).map(([id, x]) => ({ id, bankDate: x.bankDate || null, bankReference: x.bankReference || null }));
      await api.put('/finance/bank-reconciliation', { items });
      setMsg({ tone: 'green', text: `Saved ${items.length} entr${items.length === 1 ? 'y' : 'ies'}.` }); setReload((n) => n + 1);
    } catch (err) { setMsg({ tone: 'red', text: err.response?.data?.error || 'Could not save' }); } finally { setSaving(false); }
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={CircleCheck} title="Bank Reconciliation" badge="Banking" subtitle="Match system accounting vouchers with bank statement clearances and statements">
        <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Bank account" className={`${SELECT} min-w-[15rem]`}>
          <option value="">{accounts.length ? 'Select Bank Account…' : 'Add bank accounts in Chart of Accounts first'}</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.group === 'CASH_IN_HAND' ? ' (Cash)' : ''}</option>)}
        </select>
      </Header>

      {!accountId ? (
        <div className="bg-white rounded-2xl shadow-soft"><Empty icon={CreditCard} title="No Bank Account Selected" text="Please select a bank or cash ledger from the dropdown above to start matching system vouchers with bank statement clearances." /></div>
      ) : (
        <>
          <div className="no-print bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
            <Range from={range.from} to={range.to} onChange={setRange} />
            <div className="flex rounded-xl border border-gray-200 bg-gray-50 p-1">
              {[['all', 'All'], ['uncleared', 'Not Cleared'], ['cleared', 'Cleared']].map(([v, l]) => (
                <button key={v} onClick={() => setStatus(v)} aria-pressed={status === v}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold ${status === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>{l}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-gray-500 ml-auto">Bank statement balance on {fmtDate(range.to)}
              <input type="number" step="0.01" value={statement} onChange={(e) => setStatement(e.target.value)} placeholder="₹ 0.00" className={`${SELECT} w-36 text-right`} />
            </label>
          </div>
          {error && <Alert>{error}</Alert>}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card label="Balance as per Books" value={s ? money(s.bookBalance) : '…'} icon={CreditCard} />
            <Card label="Deposits not yet in Bank (−)" value={s ? money(s.pendingDeposits) : '…'} tone="green" icon={ArrowDownLeft} />
            <Card label="Payments not yet in Bank (+)" value={s ? money(s.pendingPayments) : '…'} tone="red" icon={ArrowUpRight} />
            <Card label="Balance as per Bank" value={s ? money(s.bankBalance) : '…'} tone="pink" icon={CircleCheck} />
          </div>
          {statementDiff !== null && (
            <Alert tone={statementDiff === 0 ? 'green' : 'amber'}>
              {statementDiff === 0 ? 'Reconciled: the bank statement agrees with the books.' : `Difference with the bank statement: ${money(statementDiff)}. Look for entries missing from the books or not yet marked as cleared.`}
            </Alert>
          )}
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
            <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3 border-b border-gray-100">
              <p className="text-sm font-semibold text-gray-800">{data?.account.name} <span className="text-xs font-normal text-gray-400">· {s?.unclearedCount ?? 0} not cleared</span></p>
              <button onClick={save} disabled={!changed || saving} className="no-print flex items-center gap-2 h-9 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold disabled:opacity-40">
                <Save className="w-4 h-4" /> {saving ? 'Saving…' : changed ? `Save ${changed} change${changed === 1 ? '' : 's'}` : 'No changes'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr>
                  <th className="text-left">Date</th><th className="text-left">Voucher No</th><th className="text-left">Particulars</th><th className="text-left">Reference</th>
                  <th className="text-right">Deposit (Dr)</th><th className="text-right">Withdrawal (Cr)</th><th className="text-left">Bank Date</th><th className="text-left">Bank Ref</th>
                </tr></thead>
                <tbody>
                  {data?.rows.length === 0 && <tr><td colSpan={8} className="text-center !py-10 text-gray-400">No entries for this account and filter</td></tr>}
                  {!data && <tr><td colSpan={8} className="text-center !py-10 text-gray-400">{loading ? 'Loading…' : ''}</td></tr>}
                  {data?.rows.map((r) => {
                    const bd = value(r, 'bankDate');
                    const dirty = !!edits[r.id];
                    return (
                      <tr key={r.id} className={dirty ? 'bg-amber-50/50' : bd ? '' : 'bg-red-50/30'}>
                        <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
                        <td className="whitespace-nowrap">
                          <button onClick={() => setViewing(r.voucherId)} className="font-mono text-xs hover:text-brand-600 hover:underline">{r.voucherNo}</button>
                          <p className="text-[10px] text-gray-400">{TYPE[r.type]?.[0]}</p>
                        </td>
                        <td><p>{r.particulars}</p>{r.narration && <p className="text-[11px] italic text-gray-400 truncate max-w-xs">{r.narration}</p>}</td>
                        <td className="text-xs">{r.reference || '-'}</td>
                        <td className="text-right font-mono text-emerald-700 whitespace-nowrap">{dash(r.deposit)}</td>
                        <td className="text-right font-mono text-red-600 whitespace-nowrap">{dash(r.withdrawal)}</td>
                        <td className="whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <input type="date" value={bd} min={r.date} max={today()} onChange={(e) => edit(r, 'bankDate', e.target.value)} aria-label={`Bank date for ${r.voucherNo}`}
                              className="h-8 rounded-lg border border-gray-200 px-2 text-xs focus:outline-none focus:border-brand-300" />
                            {!bd && <button onClick={() => edit(r, 'bankDate', r.date)} title="Cleared on the voucher date" className="no-print p-1 rounded text-gray-400 hover:text-emerald-600"><CalendarCheck className="w-4 h-4" /></button>}
                            {bd && <button onClick={() => edit(r, 'bankDate', '')} title="Mark as not cleared" className="no-print p-1 rounded text-gray-400 hover:text-red-600"><X className="w-4 h-4" /></button>}
                          </div>
                        </td>
                        <td><input value={value(r, 'bankReference')} onChange={(e) => edit(r, 'bankReference', e.target.value)} maxLength={60} placeholder="UTR / Chq" disabled={!bd}
                          className="h-8 w-28 rounded-lg border border-gray-200 px-2 text-xs focus:outline-none focus:border-brand-300 disabled:bg-gray-50" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-[11px] text-gray-400">Enter the date each entry appears on the bank statement. Entries without a bank date are shown in red and explain the gap between the books and the bank.</p>
        </>
      )}
      {viewing && <VoucherView id={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

// ── Bulk posting utility (posting check) ─────────────────

export function BulkPostingPage() {
  const [range, setRange] = useState(() => ({ from: today(), to: today() }));
  const [run, setRun] = useState(null); // { state: running|done|stopped|error, total, checked, issues, error }
  const [viewing, setViewing] = useState(null);
  const stop = useRef(false);

  const start = async () => {
    stop.current = false;
    let page = 1, pages = 1, checked = 0, total = 0;
    const issues = [];
    setRun({ state: 'running', total: 0, checked: 0, issues: [] });
    try {
      do {
        const { data } = await api.post('/finance/posting-check', { ...range, page });
        total = data.total; pages = data.pages; checked += data.checked; issues.push(...data.issues);
        setRun({ state: 'running', total, checked, issues: [...issues] });
        page += 1;
      } while (page <= pages && !stop.current);
      setRun({ state: stop.current ? 'stopped' : 'done', total, checked, issues });
    } catch (err) {
      setRun({ state: 'error', total, checked, issues, error: err.response?.data?.error || 'The check stopped because of an error' });
    }
  };
  const pct = run?.total ? Math.round((run.checked / run.total) * 100) : run?.state === 'done' ? 100 : 0;
  const running = run?.state === 'running';

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={RefreshCw} title="Bulk Posting Utility" badge="Batch Engine" subtitle="Ledger posting check for every voucher in a period" />
      <div className="grid lg:grid-cols-3 gap-4 items-start">
        <div className="space-y-4">
          <div className="bg-white rounded-2xl shadow-soft p-5 space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900"><CalendarCheck className="w-4 h-4 text-gray-400" /> Posting Parameters</h3>
            <label className="block"><span className={LABEL}>From Date</span><input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} disabled={running} className={INPUT} /></label>
            <label className="block"><span className={LABEL}>To Date</span><input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} disabled={running} className={INPUT} /></label>
            {running
              ? <button onClick={() => { stop.current = true; }} className="w-full flex items-center justify-center gap-2 h-11 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50"><Square className="w-4 h-4" /> Stop</button>
              : <button onClick={start} className="w-full flex items-center justify-center gap-2 h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"><RefreshCw className="w-4 h-4" /> Start Manual Sync</button>}
          </div>
          <div className="bg-white rounded-2xl shadow-soft p-5 space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Cpu className="w-4 h-4 text-gray-400" /> Posting Engine Overview</h3>
            <p className="text-xs text-gray-600">Every voucher posts its ledger entries the moment it is saved. This run re-checks all posted vouchers in the period:</p>
            <ul className="text-xs text-gray-600 list-disc pl-4 space-y-0.5">
              <li>debits equal credits</li><li>at least two ledger lines, each with a debit or a credit</li>
              <li>the voucher number belongs to the voucher date's financial year</li><li>no inactive accounts</li>
            </ul>
            <p className="text-xs text-gray-400">It only reads. Nothing is changed or re-posted.</p>
          </div>
        </div>
        <div className="lg:col-span-2 bg-white rounded-2xl shadow-soft p-5 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Activity className="w-4 h-4 text-brand-500" /> Sync Status</h3>
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mt-0.5">
                {!run ? 'Ready to process' : running ? `Checking ${run.checked} of ${run.total || '…'} vouchers` : run.state === 'done' ? 'Completed' : run.state === 'stopped' ? 'Stopped' : 'Error'}
              </p>
            </div>
            <span className="text-3xl font-bold text-brand-600">{pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-gray-100 overflow-hidden"><div className="h-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} /></div>
          {!run && <Empty icon={Play} title="" text="Select the date range on the left and click Start Manual Sync." />}
          {run?.error && <Alert>{run.error}</Alert>}
          {run && !running && !run.error && (
            run.issues.length === 0
              ? <Alert tone="green"><span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> {run.checked} voucher{run.checked === 1 ? '' : 's'} checked. All postings are in order.</span></Alert>
              : <Alert tone="amber"><span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {run.checked} checked, {run.issues.length} need attention. Cancel and re-enter the vouchers listed below.</span></Alert>
          )}
          {run?.issues.length > 0 && (
            <div className="rounded-xl border border-gray-100 overflow-hidden">
              <table className="w-full text-sm">
                <thead><tr><th className="text-left">Date</th><th className="text-left">Voucher</th><th className="text-left">Problem</th></tr></thead>
                <tbody>
                  {run.issues.map((i) => (
                    <tr key={i.voucherId}>
                      <td className="whitespace-nowrap">{fmtDate(i.date)}</td>
                      <td className="whitespace-nowrap"><button onClick={() => setViewing(i.voucherId)} className="font-mono text-xs hover:text-brand-600 hover:underline">{i.voucherNo}</button> <TypeBadge type={i.type} /></td>
                      <td className="text-xs text-red-700">{i.problems.join('; ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {viewing && <VoucherView id={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

// ── Posted entries ───────────────────────────────────────

const LIMIT = 50;

export function PostedEntriesPage() {
  const meta = useFinanceMeta();
  const [f, setF] = useState(() => ({ search: '', branchId: '', type: '', from: today(), to: today() }));
  const [applied, setApplied] = useState(f);
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState(null);
  const { data, loading, error } = useLoad(() => api.get('/finance/posted-entries', { params: {
    ...applied, search: applied.search.trim() || undefined, branchId: applied.branchId || undefined, type: applied.type || undefined, page, limit: LIMIT,
  } }).then((r) => r.data), [applied, page]);
  const apply = () => { setApplied({ ...f }); setPage(1); };
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const t = data?.totals;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={List} title="Posted Entries" badge="Audit Trail" subtitle="Detailed audit trail and double-entry transaction posting log">
        <div className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-right"><p className="text-[9px] font-bold uppercase text-gray-400">Total Debit</p><p className="text-sm font-bold font-mono text-emerald-700">{t ? money(t.debit) : '…'}</p></div>
        <div className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-right"><p className="text-[9px] font-bold uppercase text-gray-400">Total Credit</p><p className="text-sm font-bold font-mono text-red-600">{t ? money(t.credit) : '…'}</p></div>
      </Header>
      <div className="no-print bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={f.search} onChange={(e) => set('search', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} placeholder="Search voucher #, ledger, ref…"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-gray-300" />
        </div>
        <select value={f.branchId} onChange={(e) => set('branchId', e.target.value)} aria-label="Branch" className={`${SELECT} min-w-[12rem]`}>
          <option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select value={f.type} onChange={(e) => set('type', e.target.value)} aria-label="Voucher type" className={SELECT}>
          <option value="">All Types</option>{Object.entries(TYPE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <Range from={f.from} to={f.to} onChange={(r) => setF((s) => ({ ...s, ...r }))} />
        <button onClick={apply} className="flex items-center gap-1.5 h-10 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Filter</button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">#</th><th className="text-left">Date</th><th className="text-left">Voucher No</th><th className="text-left">Branch</th>
              <th className="text-left">Ledger Particulars</th><th className="text-left">Reference</th><th className="text-right">Debit (₹)</th><th className="text-right">Credit (₹)</th>
              <th className="text-left">Created By</th><th className="text-center">Split</th>
            </tr></thead>
            <tbody>
              {data?.data.length === 0 && <tr><td colSpan={10} className="text-center !py-10 text-gray-400">No posted entries for these filters</td></tr>}
              {!data && <tr><td colSpan={10} className="text-center !py-10 text-gray-400">{loading ? 'Loading…' : ''}</td></tr>}
              {data?.data.map((r, i) => (
                <tr key={r.id}>
                  <td className="text-xs text-gray-400">{(page - 1) * LIMIT + i + 1}</td>
                  <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
                  <td className="whitespace-nowrap"><TypeBadge type={r.type} /> <span className="font-mono text-xs font-semibold ml-1">{r.voucherNo}</span></td>
                  <td>{r.branch ? <span className="rounded-md border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[11px] font-medium text-gray-600">{r.branch}</span> : <span className="text-gray-400">-</span>}</td>
                  <td>
                    <span className="flex items-start gap-2">
                      <span className={`mt-0.5 rounded px-1 text-[10px] font-bold ${r.debit ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{r.debit ? 'DR' : 'CR'}</span>
                      <span><span className="font-medium text-gray-900">{r.account}</span>{r.narration && <span className="block text-[11px] text-gray-400">{r.narration}</span>}</span>
                    </span>
                  </td>
                  <td className="text-xs font-mono">{r.reference || '-'}</td>
                  <td className="text-right font-mono whitespace-nowrap text-emerald-700">{dash(r.debit)}</td>
                  <td className="text-right font-mono whitespace-nowrap text-red-600">{dash(r.credit)}</td>
                  <td className="text-xs uppercase text-gray-500">{r.createdBy || '-'}</td>
                  <td className="text-center"><button onClick={() => setViewing(r.voucherId)} title="Transaction split-up" className="p-1.5 rounded-lg bg-gray-50 text-gray-500 hover:text-brand-600"><Eye className="w-4 h-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pages > 1 && <div className="no-print px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={LIMIT} onPage={setPage} /></div>}
      </div>
      {viewing && <VoucherView id={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

// ── Cash transactions (inter-branch transfers) ───────────

const DENOMS = [2000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
const countTotal = (q) => DENOMS.reduce((s, d) => s + d * (Number(q?.[d]) || 0), 0);
const STATUS = {
  PENDING: 'bg-amber-50 text-amber-700', RECEIVED: 'bg-emerald-50 text-emerald-700', REJECTED: 'bg-red-50 text-red-700', CANCELLED: 'bg-gray-100 text-gray-500',
};
const StatusChip = ({ s }) => <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${STATUS[s]}`}>{s === 'PENDING' ? 'IN TRANSIT' : s}</span>;

function DenomGrid({ qty, onChange, expected }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      {DENOMS.map((d) => (
        <label key={d} className="rounded-xl border border-gray-100 p-2.5 space-y-1.5">
          <span className="flex justify-between text-xs"><b className="text-gray-900">₹{d}</b>
            {expected ? <span className="text-gray-400">sent {expected[d] || 0}</span> : <span className="text-gray-400 font-mono">{plain(d * (Number(qty[d]) || 0))}</span>}</span>
          <input type="number" min="0" step="1" inputMode="numeric" value={qty[d] ?? ''} placeholder="Qty" aria-label={`Number of ₹${d}`}
            onChange={(e) => onChange({ ...qty, [d]: e.target.value.replace(/[^\d]/g, '').slice(0, 6) })}
            className={`w-full h-9 rounded-lg border px-2 text-sm focus:outline-none focus:border-brand-300 ${expected && (Number(qty[d]) || 0) !== (expected[d] || 0) && qty[d] !== undefined ? 'border-red-300 bg-red-50' : 'border-gray-200'}`} />
        </label>
      ))}
    </div>
  );
}

export function ReasonDialog({ title, label, confirm, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    if (reason.trim().length < 3) return setError('Enter a reason');
    setBusy(true); setError('');
    try { await onSubmit(reason.trim()); } catch (err) { setError(err.response?.data?.error || 'Could not save'); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-3">
        <h3 className="text-base font-bold text-gray-900">{title}</h3>
        {error && <Alert>{error}</Alert>}
        <label className="block"><span className={LABEL}>{label}</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} autoFocus className={`${INPUT} h-auto py-2 resize-none`} /></label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Back</button>
          <button onClick={go} disabled={busy} className="px-5 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-60">{busy ? 'Saving…' : confirm}</button>
        </div>
      </div>
    </div>
  );
}

function TransferTable({ rows, actions, audit, empty = 'No cash transactions found for the selected branch' }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr>
          <th className="text-left">Transfer No</th><th className="text-left">Date</th><th className="text-left">From → To Branch</th>
          <th className="text-right">Amount (₹)</th><th className="text-left">Status</th>{audit && <th className="text-left">Sent / Received By</th>}{actions && <th className="text-right">Actions</th>}
        </tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={7}><Empty icon={Clock} title="No Transfers" text={empty} /></td></tr>}
          {rows.map((t) => (
            <tr key={t.id}>
              <td className="font-mono text-xs font-semibold whitespace-nowrap">{t.transferNo}</td>
              <td className="whitespace-nowrap">{fmtDate(t.date)}</td>
              <td className="text-xs"><span className="font-medium">{t.fromBranch}</span> <span className="text-gray-400">→</span> <span className="font-medium">{t.toBranch}</span>
                {(t.note || t.closeReason) && <p className="text-[11px] text-gray-400">{[t.note, t.closeReason].filter(Boolean).join(' · ')}</p>}</td>
              <td className="text-right font-mono whitespace-nowrap">{plain(t.amount)}
                {t.receivedAmount !== null && t.receivedAmount !== t.amount && <p className="text-[11px] text-red-600">received {plain(t.receivedAmount)}</p>}</td>
              <td><StatusChip s={t.status} /></td>
              {audit && <td className="text-xs">{t.sentBy || '—'} → {t.receivedBy || '—'}{t.receivedAt && <p className="text-[11px] text-gray-400">{new Date(t.receivedAt).toLocaleString('en-IN')}</p>}</td>}
              {actions && <td className="text-right whitespace-nowrap">{actions(t)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CashTransactionsPage() {
  const meta = useFinanceMeta();
  const [tab, setTab] = useState('dashboard');
  const [branchId, setBranchId] = useState('');
  const [reload, setReload] = useState(0);
  const refresh = () => setReload((n) => n + 1);
  const TABS = [['dashboard', 'Dashboard', LayoutDashboard], ['outgoing', 'New / Outgoing', ArrowUpRight], ['incoming', 'Incoming', ArrowDownLeft], ['history', 'History & Audit', History]];

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Header icon={Files} title="Cash Transactions" badge="Vault Transfers" subtitle="Inter-branch cash transfers: dispatch, verify on receipt, and audit">
        <div className="no-print flex rounded-xl border border-gray-200 bg-gray-50 p-1 flex-wrap">
          {TABS.map(([v, l, I]) => (
            <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v}
              className={`flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold ${tab === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}><I className="w-3.5 h-3.5" /> {l}</button>
          ))}
        </div>
      </Header>
      {meta.branches.length < 2 && <Alert tone="amber">Add at least two branches in Master → Branches to transfer cash between them.</Alert>}
      {tab === 'dashboard' && <TransferDashboard meta={meta} branchId={branchId} setBranchId={setBranchId} reload={reload} refresh={refresh} onTab={setTab} />}
      {tab === 'outgoing' && <Outgoing meta={meta} reload={reload} refresh={refresh} />}
      {tab === 'incoming' && <Incoming meta={meta} reload={reload} refresh={refresh} />}
      {tab === 'history' && <TransferHistory meta={meta} reload={reload} />}
    </div>
  );
}

function TransferDashboard({ meta, branchId, setBranchId, reload, refresh, onTab }) {
  const { data, loading, error } = useLoad(() => api.get('/finance/cash-transfers', { params: { branchId: branchId || undefined, limit: 8 } }).then((r) => r.data), [branchId, reload]);
  const s = data?.summary;
  const Action = ({ icon: I, title, text, link, tone, to }) => (
    <div className="bg-white rounded-2xl shadow-soft p-5 space-y-2">
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tone}`}><I className="w-4 h-4" /></span>
      <p className="text-sm font-semibold text-gray-900">{title}</p><p className="text-xs text-gray-500">{text}</p>
      <button onClick={() => onTab(to)} className="text-xs font-semibold text-brand-600 hover:underline">{link} ›</button>
    </div>
  );
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm font-semibold text-gray-800">Inter-Branch Cash Flow Overview</p>
        <div className="flex items-center gap-2">
          <select value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Branch" className={SELECT}>
            <option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button onClick={refresh} title="Refresh" className="w-10 h-10 rounded-xl border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card label="Pending Outgoing · awaiting receipt" value={s ? s.pendingOutgoing : '…'} icon={Send} />
        <Card label="Pending Incoming · in transit" value={s ? s.pendingIncoming : '…'} icon={Clock} />
        <Card label="Completed Transfers" value={s ? s.completed : '…'} tone="green" icon={CheckCircle2} />
        <Card label="Total Transferred" value={s ? money(s.totalTransferred) : '…'} tone="pink" icon={ArrowUpRight} />
      </div>
      <div className="grid md:grid-cols-3 gap-4">
        <Action icon={ArrowUpRight} tone="bg-brand-50 text-brand-600" title="New Outgoing Transfer" text="Send cash from a branch vault with the note and coin counts." link="Create Transfer" to="outgoing" />
        <Action icon={ArrowDownLeft} tone="bg-emerald-50 text-emerald-600" title="Incoming Transfers" text="Count the cash that arrived, note any difference, and accept it." link="Verify & Receive" to="incoming" />
        <Action icon={History} tone="bg-gray-100 text-gray-600" title="History & Audit Logs" text="Every transfer with who sent and received it, and any difference." link="View Transfer History" to="history" />
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Clock className="w-4 h-4 text-gray-400" /> Recent Transfers</h3>
          <button onClick={() => onTab('history')} className="text-xs font-semibold text-brand-600 hover:underline">View All History</button>
        </div>
        <TransferTable rows={data?.data || []} />
      </div>
    </>
  );
}

function Outgoing({ meta, reload, refresh }) {
  const [f, setF] = useState({ fromBranchId: '', toBranchId: '', note: '' });
  const [qty, setQty] = useState({});
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(null);
  const { data } = useLoad(() => api.get('/finance/cash-transfers', { params: { branchId: f.fromBranchId || undefined, direction: 'outgoing', status: 'PENDING', limit: 50 } }).then((r) => r.data), [f.fromBranchId, reload]);
  const total = countTotal(qty);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  const send = async () => {
    if (!f.fromBranchId || !f.toBranchId) return setMsg({ tone: 'red', text: 'Choose both branches' });
    if (f.fromBranchId === f.toBranchId) return setMsg({ tone: 'red', text: 'Sending and receiving branches must be different' });
    if (!total) return setMsg({ tone: 'red', text: 'Enter the notes and coins being sent' });
    setSaving(true); setMsg(null);
    try {
      const { data: t } = await api.post('/finance/cash-transfers', { ...f, counts: Object.fromEntries(DENOMS.map((d) => [d, qty[d] || 0])) });
      setMsg({ tone: 'green', text: `${t.transferNo} sent: ${money(t.amount)} from ${t.fromBranch} to ${t.toBranch}. It shows as in transit until ${t.toBranch} receives it.` });
      setQty({}); set('note', ''); refresh();
    } catch (err) { setMsg({ tone: 'red', text: err.response?.data?.error || 'Could not send the transfer' }); } finally { setSaving(false); }
  };

  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-5 space-y-4">
        <h3 className="text-sm font-semibold text-gray-900">New Outgoing Transfer</h3>
        <div className="grid sm:grid-cols-3 gap-3">
          <label><span className={LABEL}>From Branch (sending) *</span>
            <select value={f.fromBranchId} onChange={(e) => set('fromBranchId', e.target.value)} className={INPUT}><option value="">Select branch…</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>To Branch (receiving) *</span>
            <select value={f.toBranchId} onChange={(e) => set('toBranchId', e.target.value)} className={INPUT}><option value="">Select branch…</option>{meta.branches.filter((b) => b.id !== f.fromBranchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>Note</span><input value={f.note} onChange={(e) => set('note', e.target.value)} maxLength={300} placeholder="e.g. Sent with Ravi, sealed bag 14" className={INPUT} /></label>
        </div>
        <div><span className={LABEL}>Notes &amp; coins being sent</span><DenomGrid qty={qty} onChange={setQty} /></div>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="flex items-center justify-between gap-3 flex-wrap border-t border-gray-100 pt-4">
          <p className="text-sm">Total to send: <b className="font-mono text-brand-600 text-lg">{money(total)}</b></p>
          <button onClick={send} disabled={saving} className="flex items-center gap-2 h-11 px-6 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-50"><Send className="w-4 h-4" /> {saving ? 'Sending…' : 'Dispatch Transfer'}</button>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <p className="px-4 py-3 border-b border-gray-100 text-sm font-semibold text-gray-900">In transit{f.fromBranchId ? ` from ${meta.branches.find((b) => b.id === f.fromBranchId)?.name}` : ''}</p>
        <TransferTable rows={data?.data || []} empty="Nothing in transit" actions={(t) => <button onClick={() => setCancelling(t)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>} />
      </div>
      {cancelling && <ReasonDialog title={`Cancel ${cancelling.transferNo}?`} label="Reason *" confirm="Cancel transfer" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/finance/cash-transfers/${cancelling.id}/cancel`, { reason }); setCancelling(null); refresh(); }} />}
    </>
  );
}

function Incoming({ meta, reload, refresh }) {
  const [branchId, setBranchId] = useState('');
  const [open, setOpen] = useState(null);
  const [qty, setQty] = useState({});
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [rejecting, setRejecting] = useState(null);
  const { data } = useLoad(() => api.get('/finance/cash-transfers', { params: { branchId: branchId || undefined, direction: 'incoming', status: 'PENDING', limit: 50 } }).then((r) => r.data), [branchId, reload]);
  const counted = countTotal(qty);
  const diff = open ? Math.round((counted - open.amount) * 100) / 100 : 0;
  const start = (t) => { setOpen(t); setQty({}); setNote(''); setMsg(null); };

  const accept = async () => {
    if (diff !== 0 && note.trim().length < 3) return setMsg({ tone: 'red', text: 'The counted cash differs from the amount sent. Explain the difference.' });
    setSaving(true); setMsg(null);
    try {
      const { data: t } = await api.post(`/finance/cash-transfers/${open.id}/receive`, { counts: Object.fromEntries(DENOMS.map((d) => [d, qty[d] || 0])), note });
      setMsg({ tone: 'green', text: `${t.transferNo} received: ${money(t.receivedAmount)}.` }); setOpen(null); refresh();
    } catch (err) { setMsg({ tone: 'red', text: err.response?.data?.error || 'Could not receive the transfer' }); } finally { setSaving(false); }
  };

  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <span className="text-sm font-semibold text-gray-800">Receiving branch</span>
        <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setOpen(null); }} aria-label="Receiving branch" className={SELECT}>
          <option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      {msg && !open && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <p className="px-4 py-3 border-b border-gray-100 text-sm font-semibold text-gray-900">Waiting to be received</p>
        <TransferTable rows={data?.data || []} empty="No incoming transfers waiting" actions={(t) => (
          <span className="flex justify-end gap-3">
            <button onClick={() => start(t)} className="text-xs font-semibold text-emerald-700 hover:underline">Verify &amp; Receive</button>
            <button onClick={() => setRejecting(t)} className="text-xs font-semibold text-red-600 hover:underline">Reject</button>
          </span>
        )} />
      </div>
      {open && (
        <div className="bg-white rounded-2xl shadow-soft p-5 space-y-4 border-2 border-emerald-100">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">Verify {open.transferNo}</h3>
              <p className="text-xs text-gray-500">{open.fromBranch} → {open.toBranch} · sent {fmtDate(open.date)} by {open.sentBy || '—'}{open.note ? ` · ${open.note}` : ''}</p>
            </div>
            <button onClick={() => setOpen(null)} className="p-1 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
          <div><span className={LABEL}>Count the notes and coins that arrived (the amount sent is shown on each)</span><DenomGrid qty={qty} onChange={setQty} expected={open.counts} /></div>
          <div className="grid sm:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-500">Amount sent</p><p className="font-bold font-mono">{money(open.amount)}</p></div>
            <div className="rounded-xl bg-sky-50 p-3"><p className="text-xs text-gray-500">Counted</p><p className="font-bold font-mono">{money(counted)}</p></div>
            <div className={`rounded-xl p-3 ${diff === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}><p className="text-xs">Difference</p><p className="font-bold font-mono">{diff > 0 ? '+' : ''}{money(diff)}</p></div>
          </div>
          <label className="block"><span className={LABEL}>Note {diff !== 0 && <span className="text-red-600">* required when there is a difference</span>}</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={INPUT} placeholder="e.g. One ₹500 note short" /></label>
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <div className="flex justify-end">
            <button onClick={accept} disabled={saving || !counted} className="flex items-center gap-2 h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"><CheckCircle2 className="w-4 h-4" /> {saving ? 'Saving…' : 'Accept into Vault'}</button>
          </div>
        </div>
      )}
      {rejecting && <ReasonDialog title={`Reject ${rejecting.transferNo}?`} label="Reason *" confirm="Reject transfer" onClose={() => setRejecting(null)}
        onSubmit={async (reason) => { await api.post(`/finance/cash-transfers/${rejecting.id}/reject`, { reason }); setRejecting(null); refresh(); }} />}
    </>
  );
}

function TransferHistory({ meta, reload }) {
  const [f, setF] = useState({ branchId: '', status: '', search: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const params = useMemo(() => Object.fromEntries(Object.entries(f).filter(([, v]) => v)), [f]);
  const { data, error } = useLoad(() => api.get('/finance/cash-transfers', { params: { ...params, page, limit: 25 } }).then((r) => r.data), [params, page, reload]);
  const set = (k, v) => { setF((s) => ({ ...s, [k]: v })); setPage(1); };
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[12rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={f.search} onChange={(e) => set('search', e.target.value)} placeholder="Search transfer no or note…" className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white" />
        </div>
        <select value={f.branchId} onChange={(e) => set('branchId', e.target.value)} aria-label="Branch" className={SELECT}><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <select value={f.status} onChange={(e) => set('status', e.target.value)} aria-label="Status" className={SELECT}>
          <option value="">All Statuses</option><option value="PENDING">In transit</option><option value="RECEIVED">Received</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option>
        </select>
        <input type="date" value={f.from} onChange={(e) => set('from', e.target.value)} aria-label="From date" className={SELECT} />
        <input type="date" value={f.to} onChange={(e) => set('to', e.target.value)} aria-label="To date" className={SELECT} />
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <TransferTable rows={data?.data || []} audit />
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
    </>
  );
}
