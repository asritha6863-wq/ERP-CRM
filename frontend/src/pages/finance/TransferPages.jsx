import { useState, useEffect, useCallback, useRef } from 'react';
import { RefreshCw, IndianRupee, List, Search, Eye, Ban, Info, Save, Lock, Paperclip, X, AlertTriangle, ArrowRight } from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import {
  FinanceHeader, DateRange, Alert, CancelDialog, useFinanceMeta, useAccounts,
  INPUT, LABEL, today, inr, fmtDate, paise,
} from './financeUi.jsx';
import VoucherView from './VoucherView.jsx';

const LIMIT = 25;
const CASH_BANK = 'CASH_IN_HAND,BANK_ACCOUNTS';
const isCashBank = (a) => a.group === 'CASH_IN_HAND' || a.group === 'BANK_ACCOUNTS';
const MAX_FILE = 5 * 1024 * 1024;

const CONTRA = {
  type: 'CONTRA', icon: RefreshCw, title: 'Contra Entry', badge: 'Internal Transfers',
  subtitle: 'Internal fund transfers between cash and bank accounts', counterLabel: 'Total Contras', newLabel: 'New Contra',
  countLabel: 'Total Transactions', totalLabel: 'Grand Total Value', search: 'Search by voucher no or narration…',
  detailHead: 'Transfer Detail', statusColumn: true,
  emptyTitle: 'No Contra Entries Found', emptyText: 'No cash or bank transfers matching the selected criteria',
};
const PAYMENT = {
  type: 'PAYMENT', icon: IndianRupee, title: 'Payment Voucher', badge: 'Disbursement',
  subtitle: 'Record outgoing cash and bank disbursements', counterLabel: 'Total Payments', newLabel: 'New Payment',
  countLabel: 'Active Disbursements', totalLabel: 'Grand Total Value (Active)', search: 'Search by voucher no, party, or narration…',
  detailHead: 'Transaction Detail', statusColumn: false,
  emptyTitle: 'No Payment Vouchers Found', emptyText: 'No payment disbursements matching the selected criteria',
};

export function ContraPage() { return <TransferScreen cfg={CONTRA} Form={ContraForm} />; }
export function PaymentPage() { return <TransferScreen cfg={PAYMENT} Form={PaymentForm} />; }

function TransferScreen({ cfg, Form }) {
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
        : <Form billDate={meta.today || today()} branchId={branchId} onPosted={() => { setReload((n) => n + 1); setMode('history'); }} />}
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
  const cols = cfg.statusColumn ? 7 : 6;
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Stat label={cfg.countLabel} value={s.postedCount.toLocaleString('en-IN')} icon={List} />
        <Stat label={cfg.totalLabel} value={inr(s.postedTotal)} icon={cfg.icon} pink />
      </div>

      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={cfg.search}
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
              <th className="text-left">{cfg.detailHead}</th><th className="text-right">Amount (₹)</th>
              {cfg.statusColumn && <th className="text-left">Entry Status</th>}
              <th className="text-right">Actions</th>
            </tr></thead>
            <tbody>
              {result.data.length === 0 && (
                <tr><td colSpan={cols} className="!py-14">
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
                  <td className="font-mono text-xs whitespace-nowrap">
                    {v.voucherNo}
                    {!cfg.statusColumn && v.status === 'CANCELLED' && <span className="ml-2 rounded bg-red-50 text-red-600 px-1.5 py-0.5 text-[10px] font-bold font-sans">CANCELLED</span>}
                  </td>
                  <td className="text-xs">{v.branch || '—'}</td>
                  <td className="text-xs max-w-md">
                    <span className="inline-flex items-center gap-1.5 flex-wrap">
                      <span className="text-gray-500">{v.from}</span><ArrowRight className="w-3 h-3 text-gray-400" /><span className="font-medium text-gray-900">{v.to}</span>
                      {v.attachment && <Paperclip className="w-3 h-3 text-gray-400" aria-label="Has attachment" />}
                    </span>
                    {(v.referenceNo || v.narration) && <p className="text-[11px] text-gray-400 truncate" title={v.narration || ''}>{[v.referenceNo, v.narration].filter(Boolean).join(' · ')}</p>}
                  </td>
                  <td className="text-right font-semibold whitespace-nowrap">{inr(v.total)}</td>
                  {cfg.statusColumn && <td>{v.status === 'POSTED'
                    ? <span className="rounded-md bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[11px] font-bold">POSTED</span>
                    : <span className="rounded-md bg-red-50 text-red-600 px-2 py-0.5 text-[11px] font-bold">CANCELLED</span>}</td>}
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

/** Current balance of an account from posted vouchers (positive = debit) */
function useBalance(accountId) {
  const [bal, setBal] = useState(null);
  useEffect(() => {
    setBal(null);
    if (!accountId) return;
    let live = true;
    api.get(`/finance/accounts/${accountId}/balance`).then((r) => live && setBal(r.data.balance)).catch(() => {});
    return () => { live = false; };
  }, [accountId]);
  return bal;
}
const balText = (b) => (b === null ? '' : `Balance: ${inr(Math.abs(b))} ${b < 0 ? 'Cr' : 'Dr'}`);

function LockedDate({ label, value }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-medium text-gray-600">{label}</span>
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 text-amber-700 px-1.5 py-0.5 text-[10px] font-bold"><Lock className="w-3 h-3" /> Bill Date</span>
      </div>
      <div className="relative">
        <input type="date" value={value} disabled className={`${INPUT} pr-9`} aria-label={label} />
        <Lock className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
      </div>
      <p className="text-[11px] text-gray-400 mt-1">Locked to today's billing date</p>
    </div>
  );
}

function AmountInput({ value, onChange }) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">₹</span>
      <input type="number" min="0" step="0.01" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0.00" className={`${INPUT} pl-7`} aria-label="Amount" />
    </div>
  );
}

const AccountSelect = ({ value, onChange, options, placeholder, label }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)} className={INPUT} aria-label={label}>
    <option value="">{options.length ? placeholder : 'Add accounts in Chart of Accounts first'}</option>
    {options.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.groupLabel}</option>)}
  </select>
);

function ContraForm({ billDate, branchId, onPosted }) {
  const accounts = useAccounts(CASH_BANK).filter((a) => !a.systemKey);
  const [f, setF] = useState({ referenceNo: '', amount: '', fromAccountId: '', toAccountId: '', narration: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const fromBal = useBalance(f.fromAccountId);
  const toBal = useBalance(f.toAccountId);

  const post = async () => {
    if (!paise(f.amount)) return setError('Enter the transfer amount');
    if (!f.fromAccountId) return setError('Select the source account');
    if (!f.toAccountId) return setError('Select the destination account');
    if (f.fromAccountId === f.toAccountId) return setError('Source and destination must be different accounts');
    setSaving(true); setError('');
    try { await api.post('/finance/contras', { ...f, date: billDate, branchId: branchId || null }); onPosted(); }
    catch (err) { setError(err.response?.data?.error || 'Could not post the contra entry'); setSaving(false); }
  };

  return (
    <div className="bg-white rounded-2xl shadow-soft p-5 space-y-5">
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <LockedDate label="Bill Date" value={billDate} />
        <label><span className={LABEL}>Reference No. <span className="text-sky-600">(Optional)</span></span>
          <input value={f.referenceNo} onChange={(e) => set('referenceNo', e.target.value)} maxLength={40} className={INPUT} placeholder="Ex: BK-1002, IMPS, etc." /></label>
        <label><span className={LABEL}>Transfer Amount (₹)</span><AmountInput value={f.amount} onChange={(v) => set('amount', v)} /></label>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-gray-100 p-4">
          <span className={LABEL}>Transfer From (Credit / Source)</span>
          <AccountSelect value={f.fromAccountId} onChange={(v) => set('fromAccountId', v)} options={accounts.filter((a) => a.id !== f.toAccountId)} placeholder="Select Source Account…" label="Transfer from" />
          <p className="text-[11px] text-gray-400 mt-1.5">Funds will be deducted from this ledger. {balText(fromBal)}</p>
        </div>
        <div className="rounded-2xl border border-gray-100 p-4">
          <span className={LABEL}>Transfer To (Debit / Destination)</span>
          <AccountSelect value={f.toAccountId} onChange={(v) => set('toAccountId', v)} options={accounts.filter((a) => a.id !== f.fromAccountId)} placeholder="Select Destination Account…" label="Transfer to" />
          <p className="text-[11px] text-gray-400 mt-1.5">Funds will be deposited into this ledger. {balText(toBal)}</p>
        </div>
      </div>
      <label className="block"><span className={LABEL}>Narration / Detailed Remarks</span>
        <textarea value={f.narration} onChange={(e) => set('narration', e.target.value)} rows={3} maxLength={500} className={`${INPUT} h-auto py-2 resize-y`}
          placeholder="Enter reason for transfer (e.g. Cash deposit to bank, ATM withdrawal, inter-bank transfer)…" /></label>
      <div className="flex items-center justify-between gap-3 flex-wrap border-t border-gray-100 pt-4">
        <p className="flex items-center gap-1.5 text-xs text-indigo-600"><Info className="w-4 h-4" /> Contra entries only transfer funds internally between cash and bank ledgers.</p>
        <button onClick={post} disabled={saving} className="flex items-center gap-2 h-11 px-6 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-40">
          <Save className="w-4 h-4" /> {saving ? 'Posting…' : 'Post Contra Entry'}
        </button>
      </div>
    </div>
  );
}

function PaymentForm({ billDate, branchId, onPosted }) {
  const all = useAccounts().filter((a) => !a.systemKey);
  const sources = all.filter(isCashBank);
  const destinations = all.filter((a) => !isCashBank(a));
  const [f, setF] = useState({ sourceAccountId: '', destinationAccountId: '', amount: '', referenceNo: '', narration: '' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const bal = useBalance(f.sourceAccountId);

  const pickFile = (e) => {
    const fl = e.target.files?.[0];
    e.target.value = '';
    if (!fl) return;
    if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(fl.type)) return setError('Attachment must be a PDF, JPG, PNG or WEBP file');
    if (fl.size > MAX_FILE) return setError('Attachment must be 5 MB or smaller');
    setError(''); setFile(fl);
  };

  const openPreview = () => {
    if (!f.sourceAccountId) return setError('Select the payment source');
    if (!f.destinationAccountId) return setError('Select the destination');
    if (!paise(f.amount)) return setError('Enter the amount');
    setError(''); setPreview(true);
  };

  const post = async () => {
    setSaving(true); setError('');
    const body = new FormData();
    Object.entries({ ...f, date: billDate, branchId: branchId || '' }).forEach(([k, v]) => body.append(k, v));
    if (file) body.append('attachment', file);
    try { await api.post('/finance/payments', body, { headers: { 'Content-Type': 'multipart/form-data' } }); onPosted(); }
    catch (err) { setError(err.response?.data?.error || 'Could not post the payment'); setSaving(false); setPreview(false); }
  };

  const src = sources.find((a) => a.id === f.sourceAccountId);
  const dst = destinations.find((a) => a.id === f.destinationAccountId);
  const after = bal === null ? null : bal - paise(f.amount) / 100;

  return (
    <div className="bg-white rounded-2xl shadow-soft p-5 space-y-5">
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <LockedDate label="Voucher Date" value={billDate} />
        <label><span className={LABEL}>Payment Source (Cr)</span>
          <AccountSelect value={f.sourceAccountId} onChange={(v) => set('sourceAccountId', v)} options={sources} placeholder="Select Cash / Bank…" label="Payment source" />
          {bal !== null && <p className="text-[11px] text-gray-400 mt-1">{balText(bal)}</p>}
        </label>
        <label><span className={LABEL}>Destination (Dr)</span>
          <AccountSelect value={f.destinationAccountId} onChange={(v) => set('destinationAccountId', v)} options={destinations} placeholder="Select Expense / Party…" label="Destination" /></label>
        <label><span className={LABEL}>Amount (₹)</span><AmountInput value={f.amount} onChange={(v) => set('amount', v)} /></label>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <label><span className={LABEL}>Reference / Cheque No.</span>
          <input value={f.referenceNo} onChange={(e) => set('referenceNo', e.target.value)} maxLength={40} className={INPUT} placeholder="Ex: CHQ-1002, IMPS, etc." /></label>
        <div>
          <span className={LABEL}>Attachment File</span>
          <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={pickFile} className="hidden" />
          {file ? (
            <div className="flex items-center justify-between h-10 rounded-xl border border-gray-200 px-3 text-sm">
              <span className="flex items-center gap-2 truncate"><Paperclip className="w-4 h-4 text-gray-400 shrink-0" /><span className="truncate">{file.name}</span><span className="text-xs text-gray-400 shrink-0">{(file.size / 1024).toFixed(0)} KB</span></span>
              <button onClick={() => setFile(null)} className="p-1 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Remove attachment"><X className="w-4 h-4" /></button>
            </div>
          ) : (
            <button onClick={() => fileRef.current?.click()} className="w-full flex items-center gap-2 h-10 rounded-xl border border-dashed border-gray-300 px-3 text-sm text-gray-500 hover:border-brand-300 hover:text-brand-600">
              <Paperclip className="w-4 h-4" /> Choose file (PDF, Image)…
            </button>
          )}
        </div>
      </div>
      <label className="block"><span className={LABEL}>Narration / Detailed Remarks</span>
        <textarea value={f.narration} onChange={(e) => set('narration', e.target.value)} rows={3} maxLength={500} className={`${INPUT} h-auto py-2 resize-y`}
          placeholder="Enter detailed purpose of payment, invoice references, etc…" /></label>
      <div className="flex items-center justify-between gap-3 flex-wrap border-t border-gray-100 pt-4">
        <p className="flex items-center gap-1.5 text-xs text-amber-600"><AlertTriangle className="w-4 h-4" /> Payment postings immediately reduce available balance in selected source account.</p>
        <button onClick={openPreview} className="flex items-center gap-2 h-11 px-6 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold">
          <Eye className="w-4 h-4" /> Preview Payment
        </button>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">Confirm Payment</h3>
              <button onClick={() => setPreview(false)} className="p-1 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <div className="px-6 py-4 space-y-3 text-sm">
              <p className="text-3xl font-bold text-brand-600">{inr(paise(f.amount) / 100)}</p>
              <table className="w-full">
                <thead><tr className="text-[11px] uppercase text-gray-400 text-left"><th className="py-1">Account</th><th className="py-1 text-right">Dr</th><th className="py-1 text-right">Cr</th></tr></thead>
                <tbody className="divide-y divide-gray-50">
                  <tr><td className="py-1.5">{dst?.name}</td><td className="py-1.5 text-right">{inr(paise(f.amount) / 100)}</td><td /></tr>
                  <tr><td className="py-1.5">{src?.name}</td><td /><td className="py-1.5 text-right">{inr(paise(f.amount) / 100)}</td></tr>
                </tbody>
              </table>
              <div className="text-xs text-gray-500 space-y-1">
                <p>Date: {fmtDate(billDate)}{f.referenceNo && ` · Ref: ${f.referenceNo}`}</p>
                {file && <p>Attachment: {file.name}</p>}
                {f.narration && <p>Narration: {f.narration}</p>}
                {after !== null && <p className={after < 0 ? 'text-red-600 font-semibold' : ''}>{src?.name} after payment: {inr(Math.abs(after))} {after < 0 ? 'Cr (overdrawn)' : 'Dr'}</p>}
              </div>
            </div>
            <div className="flex justify-end gap-2 px-6 pb-5">
              <button onClick={() => setPreview(false)} className="px-4 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Edit</button>
              <button onClick={post} disabled={saving} className="flex items-center gap-2 px-5 h-10 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-60">
                <Save className="w-4 h-4" /> {saving ? 'Posting…' : 'Post Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
