import { useState, useEffect, useCallback } from 'react';
import { BookOpen, Book, List, Search, Plus, Trash2, AlertCircle, CheckCircle2, Info, Save, Eye, Ban } from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import {
  FinanceHeader, DateRange, Alert, CancelDialog, useFinanceMeta, useAccounts,
  INPUT, LABEL, today, inr, fmtDate, paise,
} from './financeUi.jsx';
import VoucherView from './VoucherView.jsx';

const EMPTY_LINE = { accountId: '', debit: '', credit: '', weight: '', narration: '' };
const LIMIT = 25;

const CAPITAL = {
  type: 'CAPITAL_JOURNAL', endpoint: '/finance/capital-journals', icon: BookOpen, title: 'Capital Journal Voucher', badge: 'Partner Equity',
  subtitle: 'Post partner equity, metal capital introductions, and capital adjustments', counterLabel: 'Total Vouchers', newLabel: 'New Capital Journal',
  emptyTitle: 'No Capital Journals Found', emptyText: 'No partner capital vouchers matching the selected criteria',
  tableTitle: 'Capital Double Entry Particulars', weight: true, refPlaceholder: 'Ex: CJV-2024-001', linePlaceholder: 'Optional note…',
  narrationPlaceholder: 'Enter capital adjustment or partner contribution details…', postLabel: 'Post Capital Journal',
};
const GENERAL = {
  type: 'JOURNAL', endpoint: '/finance/journals', icon: Book, title: 'Journal Voucher', badge: 'General Ledger',
  subtitle: 'Post multi-entry double-entry adjustments and ledger transfers', counterLabel: 'Total Journals', newLabel: 'New Journal',
  emptyTitle: 'No Journal Entries Found', emptyText: 'No journal vouchers matching the selected criteria',
  tableTitle: 'Double Entry Particulars', weight: false, refPlaceholder: 'Ex: JRN-2024-001', linePlaceholder: 'Optional line note…',
  narrationPlaceholder: 'Enter full justification or voucher remarks…', postLabel: 'Post Journal Voucher',
};

export default function CapitalJournalPage() { return <JournalScreen cfg={CAPITAL} />; }
export function JournalVoucherPage() { return <JournalScreen cfg={GENERAL} />; }

function JournalScreen({ cfg }) {
  const meta = useFinanceMeta();
  const [mode, setMode] = useState('history');
  const [branchId, setBranchId] = useState('');
  const [summary, setSummary] = useState({ postedCount: 0, postedTotal: 0, allTime: 0 });
  const [reload, setReload] = useState(0);

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <FinanceHeader icon={cfg.icon} title={cfg.title} badge={cfg.badge} subtitle={cfg.subtitle}
        counterLabel={cfg.counterLabel} counter={summary.allTime} branches={meta.branches} branchId={branchId} onBranch={setBranchId}
        mode={mode} onMode={setMode} newLabel={cfg.newLabel} />
      {mode === 'history'
        ? <History cfg={cfg} branchId={branchId} onSummary={setSummary} reload={reload} />
        : <JournalForm cfg={cfg} branchId={branchId} onPosted={() => { setReload((n) => n + 1); setMode('history'); }} />}
    </div>
  );
}

function History({ cfg, branchId, onSummary, reload }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [range, setRange] = useState({ from: today(), to: today() });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ data: [], total: 0, pages: 1, summary: { postedCount: 0, postedTotal: 0, allTime: 0 } });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [cancelling, setCancelling] = useState(null);

  useEffect(() => { const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data } = await api.get('/finance/vouchers', { params: {
        types: cfg.type, search: query || undefined, from: range.from || undefined, to: range.to || undefined,
        branchId: branchId || undefined, page, limit: LIMIT,
      } });
      setResult(data); onSummary(data.summary);
    } catch (err) { setError(err.response?.data?.error || 'Could not load vouchers'); } finally { setLoading(false); }
  }, [cfg.type, query, range, branchId, page, onSummary]);
  useEffect(() => { load(); }, [load, reload]);

  const s = result.summary;
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Stat label="Total Transactions" value={s.postedCount.toLocaleString('en-IN')} icon={List} />
        <Stat label="Grand Total Value" value={inr(s.postedTotal)} icon={cfg.icon} pink />
      </div>

      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by voucher no, party, or narration…"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-gray-300" />
        </div>
        <DateRange from={range.from} to={range.to} onChange={(r) => { setRange(r); setPage(1); }} />
        <button onClick={() => { setSearch(''); setRange({ from: '', to: '' }); setPage(1); }} className="text-xs font-semibold text-gray-500 hover:text-gray-900 px-2">Clear</button>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">Date</th><th className="text-left">Voucher No</th><th className="text-left">Branch</th>
              <th className="text-left">Journal Particulars</th><th className="text-right">Total (₹)</th><th className="text-right">Actions</th>
            </tr></thead>
            <tbody>
              {result.data.length === 0 && (
                <tr><td colSpan={6} className="!py-14">
                  <div className="flex flex-col items-center gap-2 text-center">
                    <span className="w-12 h-12 rounded-xl bg-gray-50 flex items-center justify-center"><cfg.icon className="w-5 h-5 text-gray-400" /></span>
                    <p className="font-semibold text-gray-800">{loading ? 'Loading…' : cfg.emptyTitle}</p>
                    {!loading && <p className="text-xs text-gray-400">{cfg.emptyText}</p>}
                  </div>
                </td></tr>
              )}
              {result.data.map((v) => (
                <tr key={v.id} className={v.status === 'CANCELLED' ? 'opacity-60' : ''}>
                  <td className="whitespace-nowrap">{fmtDate(v.date)}</td>
                  <td className="font-mono text-xs whitespace-nowrap">{v.voucherNo}{v.status === 'CANCELLED' && <span className="ml-2 rounded bg-red-50 text-red-600 px-1.5 py-0.5 text-[10px] font-bold font-sans">CANCELLED</span>}</td>
                  <td className="text-xs">{v.branch || '—'}</td>
                  <td className="text-xs max-w-md truncate" title={v.particulars}>{v.particulars}{v.narration ? ` — ${v.narration}` : ''}</td>
                  <td className="text-right font-semibold whitespace-nowrap">{inr(v.total)}</td>
                  <td className="text-right whitespace-nowrap">
                    <button onClick={() => setViewing(v.id)} title="View" className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50"><Eye className="w-4 h-4" /></button>
                    {v.status === 'POSTED' && <button onClick={() => setCancelling(v)} title="Cancel voucher" className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"><Ban className="w-4 h-4" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {result.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={result.pages} total={result.total} limit={LIMIT} onPage={setPage} /></div>}
      </div>

      {viewing && <VoucherView id={viewing} onClose={() => setViewing(null)} />}
      {cancelling && <CancelDialog voucher={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); load(); }} />}
    </>
  );
}

function Stat({ label, value, icon: Icon, pink }) {
  return (
    <div className="bg-white rounded-2xl shadow-soft p-5 flex items-center justify-between">
      <div>
        <p className="text-xs text-gray-500">{label}</p>
        <p className={`text-2xl font-bold mt-1 ${pink ? 'text-brand-600' : 'text-gray-900'}`}>{value}</p>
      </div>
      <span className="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center"><Icon className="w-4 h-4 text-gray-500" /></span>
    </div>
  );
}

function JournalForm({ cfg, branchId, onPosted }) {
  const accounts = useAccounts();
  const [date, setDate] = useState(today());
  const [referenceNo, setReferenceNo] = useState('');
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState([{ ...EMPTY_LINE }, { ...EMPTY_LINE }]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const setLine = (i, k, v) => {
    setLines((ls) => ls.map((l, j) => {
      if (j !== i) return l;
      const next = { ...l, [k]: v };
      if (k === 'debit' && v) next.credit = '';   // a line is either a debit or a credit
      if (k === 'credit' && v) next.debit = '';
      return next;
    }));
    setErrors((e) => (e[i] ? { ...e, [i]: undefined } : e));
  };

  const dr = lines.reduce((s, l) => s + paise(l.debit), 0);
  const cr = lines.reduce((s, l) => s + paise(l.credit), 0);
  const weight = lines.reduce((s, l) => s + (Number(l.weight) || 0), 0);
  const diff = dr - cr;
  const balanced = dr > 0 && diff === 0;

  const post = async () => {
    const e = {};
    const used = lines.filter((l) => l.accountId || l.debit || l.credit);
    lines.forEach((l, i) => {
      if (!(l.accountId || l.debit || l.credit)) return;
      if (!l.accountId) e[i] = 'Choose an account';
      else if (!paise(l.debit) && !paise(l.credit)) e[i] = 'Enter a debit or a credit';
      else if (l.weight !== '' && !(Number(l.weight) >= 0)) e[i] = 'Weight must be 0 or more';
    });
    setErrors(e);
    if (Object.keys(e).length) return setError('Please fix the highlighted lines');
    if (used.length < 2) return setError('A journal needs at least two lines');
    if (!balanced) return setError('Total debits must equal total credits');
    if (!date) return setError('Choose the voucher date');
    setSaving(true); setError('');
    try {
      const { data } = await api.post(cfg.endpoint, { date, branchId: branchId || null, referenceNo, narration, lines: cfg.weight ? used : used.map(({ weight, ...l }) => l) });
      onPosted(data);
    } catch (err) { setError(err.response?.data?.error || 'Could not post the journal'); setSaving(false); }
  };

  const options = accounts.filter((a) => !a.systemKey);
  return (
    <div className="bg-white rounded-2xl shadow-soft p-5 space-y-4">
      <div className={`flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm ${balanced ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
        <span className="flex items-center gap-2 font-medium">
          {balanced ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {balanced ? 'Balanced entry' : `Unbalanced Entry — Difference: ${inr(Math.abs(diff) / 100)}`}
        </span>
        <span className="text-xs font-semibold">Debit: {inr(dr / 100)} &nbsp; Credit: {inr(cr / 100)}</span>
      </div>
      {error && <Alert>{error}</Alert>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label><span className={LABEL}>Voucher Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} /></label>
        <label><span className={LABEL}>Reference No. <span className="text-sky-600">(Optional)</span></span>
          <input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} maxLength={40} className={INPUT} placeholder={cfg.refPlaceholder} /></label>
      </div>

      <div className="rounded-2xl border border-gray-100 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-gray-50">
          <h3 className="text-sm font-semibold text-gray-800">{cfg.tableTitle}</h3>
          <span className="text-xs text-gray-400">{lines.length} line items</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead><tr className="text-left text-xs text-gray-600">
              <th className="px-4 py-2 font-semibold">Account Particulars</th><th className="px-2 py-2 font-semibold text-right">Debit (Dr) ₹</th>
              <th className="px-2 py-2 font-semibold text-right">Credit (Cr) ₹</th>{cfg.weight && <th className="px-2 py-2 font-semibold text-right">Weight (g)</th>}
              <th className="px-2 py-2 font-semibold">Line Narration</th><th className="w-10" />
            </tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="align-top">
                  <td className="px-4 py-2">
                    <select value={l.accountId} onChange={(e) => setLine(i, 'accountId', e.target.value)} className={`${INPUT} ${errors[i] ? '!border-red-400' : ''}`} aria-label={`Account, line ${i + 1}`}>
                      <option value="">{options.length ? 'Select Account…' : 'Add accounts in Chart of Accounts first'}</option>
                      {options.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.groupLabel}</option>)}
                    </select>
                    {errors[i] && <p className="text-xs text-red-600 mt-1">{errors[i]}</p>}
                  </td>
                  <td className="px-2 py-2"><input type="number" min="0" step="0.01" value={l.debit} onChange={(e) => setLine(i, 'debit', e.target.value)} placeholder="0.00" className={`${INPUT} text-right`} aria-label={`Debit, line ${i + 1}`} /></td>
                  <td className="px-2 py-2"><input type="number" min="0" step="0.01" value={l.credit} onChange={(e) => setLine(i, 'credit', e.target.value)} placeholder="0.00" className={`${INPUT} text-right`} aria-label={`Credit, line ${i + 1}`} /></td>
                  {cfg.weight && <td className="px-2 py-2"><input type="number" min="0" step="0.001" value={l.weight} onChange={(e) => setLine(i, 'weight', e.target.value)} placeholder="-" className={`${INPUT} text-right`} aria-label={`Weight, line ${i + 1}`} /></td>}
                  <td className="px-2 py-2"><input value={l.narration} onChange={(e) => setLine(i, 'narration', e.target.value)} maxLength={200} placeholder={cfg.linePlaceholder} className={INPUT} aria-label={`Narration, line ${i + 1}`} /></td>
                  <td className="px-2 py-2">
                    <button onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} disabled={lines.length <= 2} title="Remove line"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 disabled:hover:bg-transparent disabled:hover:text-gray-300 disabled:cursor-not-allowed"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t border-gray-100">
              <td className="px-4 py-3">
                <button onClick={() => setLines((ls) => [...ls, { ...EMPTY_LINE }])} disabled={lines.length >= 100}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-gray-200 text-xs font-semibold text-brand-600 hover:bg-brand-50"><Plus className="w-3.5 h-3.5" /> Add Line Entry</button>
              </td>
              <td className="px-2 py-3 text-right font-bold text-brand-600">{inr(dr / 100)}</td>
              <td className="px-2 py-3 text-right font-bold text-emerald-600">{inr(cr / 100)}</td>
              {cfg.weight && <td className="px-2 py-3 text-right text-gray-500">{weight ? `${weight.toFixed(3)} g` : '-'}</td>}
              <td colSpan={2} />
            </tr></tfoot>
          </table>
        </div>
      </div>

      <label className="block"><span className={LABEL}>General Narration / Remarks</span>
        <textarea value={narration} onChange={(e) => setNarration(e.target.value)} rows={3} maxLength={500} className={`${INPUT} h-auto py-2 resize-y`} placeholder={cfg.narrationPlaceholder} />
      </label>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="flex items-center gap-1.5 text-xs text-indigo-600"><Info className="w-4 h-4" /> Total debits must equal total credits before saving.</p>
        <button onClick={post} disabled={!balanced || saving}
          className="flex items-center gap-2 h-11 px-6 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed">
          <Save className="w-4 h-4" /> {saving ? 'Posting…' : cfg.postLabel}
        </button>
      </div>
    </div>
  );
}
