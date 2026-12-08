import { useState, useEffect, useCallback, useMemo } from 'react';
import { FileText, Search, Plus, Trash2, Save, Eye, Ban, Info } from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import {
  FinanceHeader, DateRange, Alert, CancelDialog, useFinanceMeta, useAccounts,
  INPUT, LABEL, today, inr, fmtDate, paise,
} from './financeUi.jsx';
import VoucherView from './VoucherView.jsx';

const LIMIT = 25;
const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
const EMPTY_ITEM = { description: '', hsnSac: '', qty: '1', rate: '', gstRate: '3' };

// Party Type → account groups sent to /finance/accounts
const PARTY_TYPES = [
  ['', 'All Ledgers'],
  ['SUNDRY_CREDITORS', 'Suppliers (Sundry Creditors)'],
  ['SUNDRY_DEBTORS', 'Customers (Sundry Debtors)'],
  ['DIRECT_EXPENSES,INDIRECT_EXPENSES', 'Expense Ledgers'],
  ['DIRECT_INCOMES,INDIRECT_INCOMES', 'Income Ledgers'],
];

const ENTRY_TYPES = {
  DEBIT: [['PURCHASE', 'Purchase (Debit Balance)'], ['SALES', 'Sales (Debit Balance)']],
  CREDIT: [['SALES', 'Sales (Credit Balance)'], ['PURCHASE', 'Purchase (Credit Balance)']],
};
const ENTRY_LABEL = { DEBIT_NOTE: 'Debit Note', CREDIT_NOTE: 'Credit Note' };

// Quantity in thousandths, matching the server's rounding
const milli = (v) => {
  const s = String(v ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return 0;
  const [w, f = ''] = s.split('.');
  const four = (f + '0000').slice(0, 4);
  return Number(w) * 1000 + Number(four.slice(0, 3)) + (Number(four[3]) >= 5 ? 1 : 0);
};
const roundDiv = (a, b) => Math.floor((a * 2 + b) / (b * 2)); // half up for non-negative integers

/** Line and note totals in paise, computed the same way as the server */
function computeTotals(items, intra, reverseCharge) {
  let taxable = 0, cgst = 0, sgst = 0, igst = 0;
  const rows = items.map((it) => {
    const t = roundDiv(paise(it.rate) * milli(it.qty), 1000);
    const tax = roundDiv(t * Math.round(Number(it.gstRate || 0) * 100), 10000);
    if (intra) { const half = Math.floor(tax / 2); cgst += half; sgst += tax - half; } else igst += tax;
    taxable += t;
    return t + tax;
  });
  const tax = cgst + sgst + igst;
  return { rows, taxable, cgst, sgst, igst, tax, total: taxable + (reverseCharge ? 0 : tax) };
}

export default function NoteConsolePage() {
  const meta = useFinanceMeta();
  const [mode, setMode] = useState('history');
  const [branchId, setBranchId] = useState('');
  const [summary, setSummary] = useState({ postedCount: 0, postedTotal: 0, allTime: 0 });
  const [reload, setReload] = useState(0);

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <FinanceHeader icon={FileText} title="Advanced Note Console" badge="Debit & Credit"
        subtitle="Debit & Credit Notes with automated tax posting"
        counterLabel="Total Notes" counter={summary.allTime} branches={meta.branches} branchId={branchId} onBranch={setBranchId}
        mode={mode} onMode={setMode} newLabel="New Note" />
      {mode === 'history'
        ? <History branchId={branchId} onSummary={setSummary} reload={reload} />
        : <NoteForm meta={meta} branchId={branchId} onPosted={() => { setReload((n) => n + 1); setMode('history'); }} />}
    </div>
  );
}

function History({ branchId, onSummary, reload }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [types, setTypes] = useState('DEBIT_NOTE,CREDIT_NOTE');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ data: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [cancelling, setCancelling] = useState(null);

  useEffect(() => { const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data } = await api.get('/finance/vouchers', { params: {
        types, search: query || undefined, from: range.from || undefined, to: range.to || undefined,
        branchId: branchId || undefined, page, limit: LIMIT,
      } });
      setResult(data); onSummary(data.summary);
    } catch (err) { setError(err.response?.data?.error || 'Could not load notes'); } finally { setLoading(false); }
  }, [types, query, range, branchId, page, onSummary]);
  useEffect(() => { load(); }, [load, reload]);

  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by voucher no, party, or remarks…"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-gray-300" />
        </div>
        <DateRange from={range.from} to={range.to} onChange={(r) => { setRange(r); setPage(1); }} />
        <select value={types} onChange={(e) => { setTypes(e.target.value); setPage(1); }} aria-label="Note type"
          className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm focus:outline-none">
          <option value="DEBIT_NOTE,CREDIT_NOTE">All Types</option>
          <option value="DEBIT_NOTE">Debit Notes</option>
          <option value="CREDIT_NOTE">Credit Notes</option>
        </select>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">Date</th><th className="text-left">Voucher No</th><th className="text-left">Branch</th>
              <th className="text-left">Party / Account</th><th className="text-left">Entry Type</th>
              <th className="text-right">Amount</th><th className="text-right">Actions</th>
            </tr></thead>
            <tbody>
              {result.data.length === 0 && (
                <tr><td colSpan={7} className="!py-14">
                  <div className="flex flex-col items-center gap-2 text-center">
                    <span className="w-12 h-12 rounded-xl bg-gray-50 flex items-center justify-center"><FileText className="w-5 h-5 text-gray-400" /></span>
                    <p className="font-semibold text-gray-800">{loading ? 'Loading…' : 'No Notes Found'}</p>
                    {!loading && <p className="text-xs text-gray-400">No debit or credit notes matching the selected criteria</p>}
                  </div>
                </td></tr>
              )}
              {result.data.map((v) => (
                <tr key={v.id} className={v.status === 'CANCELLED' ? 'opacity-60' : ''}>
                  <td className="whitespace-nowrap">{fmtDate(v.date)}</td>
                  <td className="font-mono text-xs whitespace-nowrap">{v.voucherNo}{v.status === 'CANCELLED' && <span className="ml-2 rounded bg-red-50 text-red-600 px-1.5 py-0.5 text-[10px] font-bold font-sans">CANCELLED</span>}</td>
                  <td className="text-xs">{v.branch || '—'}</td>
                  <td className="text-xs">{v.party || '—'}</td>
                  <td className="text-xs whitespace-nowrap">
                    <span className={`rounded-md px-2 py-0.5 font-semibold ${v.type === 'DEBIT_NOTE' ? 'bg-brand-50 text-brand-700' : 'bg-emerald-50 text-emerald-700'}`}>{ENTRY_LABEL[v.type]}</span>
                    <span className="ml-1.5 text-gray-500">{v.entryType === 'PURCHASE' ? 'Purchase' : 'Sales'}</span>
                  </td>
                  <td className="text-right font-semibold whitespace-nowrap">{inr(v.total)}</td>
                  <td className="text-right whitespace-nowrap">
                    <button onClick={() => setViewing(v.id)} title="View" className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50"><Eye className="w-4 h-4" /></button>
                    {v.status === 'POSTED' && <button onClick={() => setCancelling(v)} title="Cancel note" className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"><Ban className="w-4 h-4" /></button>}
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

function NoteForm({ meta, branchId, onPosted }) {
  const [noteType, setNoteType] = useState('DEBIT');
  const [entryType, setEntryType] = useState('PURCHASE');
  const [date, setDate] = useState(today());
  const [partyType, setPartyType] = useState('');
  const accounts = useAccounts(partyType);
  const [f, setF] = useState({ partyAccountId: '', partyGstin: '', originalInvoiceNo: '', originalInvoiceDate: '', placeOfSupply: '', partyPincode: '', partyAddress: '', reverseCharge: false, narration: '' });
  const [items, setItems] = useState([{ ...EMPTY_ITEM }]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const placeOfSupply = f.placeOfSupply || meta.companyState;
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const parties = accounts.filter((a) => !a.systemKey);

  const switchNote = (t) => { setNoteType(t); setEntryType(ENTRY_TYPES[t][0][0]); };
  const pickParty = (id) => {
    const a = parties.find((p) => p.id === id);
    setF((s) => ({
      ...s, partyAccountId: id,
      ...(a && { partyGstin: a.gstin || '', partyPincode: a.pincode || '', partyAddress: a.address || '', placeOfSupply: a.state || s.placeOfSupply }),
    }));
  };
  const setItem = (i, k, v) => setItems((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  const intra = placeOfSupply === meta.companyState;
  const t = useMemo(() => computeTotals(items, intra, f.reverseCharge), [items, intra, f.reverseCharge]);

  const post = async () => {
    if (!f.partyAccountId) return setError('Select the party / account');
    if (!date) return setError('Choose the note date');
    const used = items.filter((i) => i.description || i.rate || i.hsnSac);
    if (!used.length) return setError('Add at least one charge / service item');
    const bad = used.findIndex((i) => !i.description.trim() || !paise(i.rate) || !milli(i.qty));
    if (bad >= 0) return setError(`Item ${bad + 1}: enter the item, a quantity and a rate`);
    if (f.partyGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(f.partyGstin)) return setError('Party GSTIN must be 15 characters, e.g. 32ABCDE1234F1Z5');
    if (f.partyPincode && !/^[1-9]\d{5}$/.test(f.partyPincode)) return setError('PIN code must be 6 digits');
    if (t.total <= 0) return setError('The note total must be more than ₹0');
    setSaving(true); setError('');
    try {
      const { data } = await api.post('/finance/notes', {
        ...f, noteType, entryType, date, branchId: branchId || null, placeOfSupply,
        originalInvoiceDate: f.originalInvoiceDate || null, items: used,
      });
      onPosted(data);
    } catch (err) { setError(err.response?.data?.error || 'Could not save the note'); setSaving(false); }
  };

  return (
    <div className="bg-white rounded-2xl shadow-soft p-5 space-y-5">
      {error && <Alert>{error}</Alert>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <span className={LABEL}>Note Type</span>
          <div className="flex rounded-xl border border-gray-200 bg-gray-50 p-1 h-10">
            {[['DEBIT', 'Debit Note'], ['CREDIT', 'Credit Note']].map(([v, l]) => (
              <button key={v} onClick={() => switchNote(v)} aria-pressed={noteType === v}
                className={`flex-1 rounded-lg text-xs font-semibold ${noteType === v ? 'bg-brand-600 text-white shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>{l}</button>
            ))}
          </div>
        </div>
        <label><span className={LABEL}>Entry Reversal Type</span>
          <select value={entryType} onChange={(e) => setEntryType(e.target.value)} className={INPUT}>
            {ENTRY_TYPES[noteType].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></label>
        <label><span className={LABEL}>Note Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} /></label>
        <label><span className={LABEL}>Party Type</span>
          <select value={partyType} onChange={(e) => { setPartyType(e.target.value); set('partyAccountId', ''); }} className={INPUT}>
            {PARTY_TYPES.map(([v, l]) => <option key={l} value={v}>{l}</option>)}
          </select></label>

        <label className="sm:col-span-2"><span className={LABEL}>Select Party / Account *</span>
          <select value={f.partyAccountId} onChange={(e) => pickParty(e.target.value)} className={INPUT}>
            <option value="">{parties.length ? 'Select party or account…' : 'Add accounts in Chart of Accounts first'}</option>
            {parties.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.groupLabel}</option>)}
          </select></label>
        <label><span className={LABEL}>Party GSTIN</span>
          <input value={f.partyGstin} onChange={(e) => set('partyGstin', e.target.value.toUpperCase())} maxLength={15} className={`${INPUT} uppercase placeholder:normal-case`} placeholder="GST Number" /></label>
        <label><span className={LABEL}>Original Invoice No</span>
          <input value={f.originalInvoiceNo} onChange={(e) => set('originalInvoiceNo', e.target.value)} maxLength={40} className={INPUT} placeholder="Ex: INV-2024-001" /></label>

        <label><span className={LABEL}>Original Invoice Date</span>
          <input type="date" value={f.originalInvoiceDate} max={date || undefined} onChange={(e) => set('originalInvoiceDate', e.target.value)} className={INPUT} /></label>
        <label><span className={LABEL}>Place of Supply (State)</span>
          <select value={placeOfSupply} onChange={(e) => set('placeOfSupply', e.target.value)} className={INPUT}>
            {(meta.states.length ? meta.states : [meta.companyState]).map((s) => <option key={s} value={s}>{s}</option>)}
          </select></label>
        <label><span className={LABEL}>PIN Code</span>
          <input value={f.partyPincode} onChange={(e) => set('partyPincode', e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" className={INPUT} placeholder="PIN Code" /></label>
        <label className="flex items-center gap-2 self-end h-10 text-sm text-gray-700">
          <input type="checkbox" checked={f.reverseCharge} onChange={(e) => set('reverseCharge', e.target.checked)} className="w-4 h-4 accent-brand-600" /> Reverse Charge
        </label>

        <label className="sm:col-span-2 lg:col-span-4"><span className={LABEL}>Party Address</span>
          <textarea value={f.partyAddress} onChange={(e) => set('partyAddress', e.target.value)} rows={2} maxLength={300} className={`${INPUT} h-auto py-2 resize-none`} placeholder="Party full address…" /></label>
      </div>

      <div className="rounded-2xl border border-gray-100 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-gray-50">
          <h3 className="text-sm font-semibold text-gray-800">Charge &amp; Service Items</h3>
          <span className="text-xs text-gray-400">{items.length} item{items.length === 1 ? '' : 's'}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead><tr className="text-left text-xs text-gray-600">
              <th className="px-4 py-2 font-semibold">Charge / Service Item</th><th className="px-2 py-2 font-semibold">HSN / SAC</th>
              <th className="px-2 py-2 font-semibold text-right">Qty</th><th className="px-2 py-2 font-semibold text-right">Rate (₹)</th>
              <th className="px-2 py-2 font-semibold">GST %</th><th className="px-2 py-2 font-semibold text-right">Total (₹)</th><th className="w-10" />
            </tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i}>
                  <td className="px-4 py-2"><input value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} maxLength={120} placeholder="Search charge item…" className={INPUT} aria-label={`Item ${i + 1}`} /></td>
                  <td className="px-2 py-2 w-28"><input value={it.hsnSac} onChange={(e) => setItem(i, 'hsnSac', e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" placeholder="7113" className={INPUT} aria-label={`HSN/SAC, item ${i + 1}`} /></td>
                  <td className="px-2 py-2 w-24"><input type="number" min="0" step="0.001" value={it.qty} onChange={(e) => setItem(i, 'qty', e.target.value)} className={`${INPUT} text-right`} aria-label={`Quantity, item ${i + 1}`} /></td>
                  <td className="px-2 py-2 w-32"><input type="number" min="0" step="0.01" value={it.rate} onChange={(e) => setItem(i, 'rate', e.target.value)} placeholder="0.00" className={`${INPUT} text-right`} aria-label={`Rate, item ${i + 1}`} /></td>
                  <td className="px-2 py-2 w-24">
                    <select value={it.gstRate} onChange={(e) => setItem(i, 'gstRate', e.target.value)} className={INPUT} aria-label={`GST %, item ${i + 1}`}>
                      {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2 text-right font-semibold whitespace-nowrap">{inr(t.rows[i] / 100)}</td>
                  <td className="px-2 py-2">
                    <button onClick={() => setItems((ls) => ls.filter((_, j) => j !== i))} disabled={items.length <= 1} title="Remove item"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 disabled:hover:bg-transparent disabled:hover:text-gray-300 disabled:cursor-not-allowed"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-gray-100">
          <button onClick={() => setItems((ls) => [...ls, { ...EMPTY_ITEM }])} disabled={items.length >= 100}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-gray-200 text-xs font-semibold text-brand-600 hover:bg-brand-50"><Plus className="w-3.5 h-3.5" /> Add Line Entry</button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 lg:items-start">
        <label className="flex-1"><span className={LABEL}>Remarks</span>
          <textarea value={f.narration} onChange={(e) => set('narration', e.target.value)} rows={4} maxLength={500} className={`${INPUT} h-auto py-2 resize-y`} placeholder="Reason for the note…" /></label>
        <div className="lg:w-80 rounded-2xl border border-gray-100 p-4 space-y-2 text-sm">
          <Row label="Taxable Amount" value={inr(t.taxable / 100)} />
          {intra
            ? <Row label={`GST (CGST ${inr(t.cgst / 100)} + SGST ${inr(t.sgst / 100)})`} value={inr(t.tax / 100)} />
            : <Row label="GST (IGST)" value={inr(t.igst / 100)} />}
          {f.reverseCharge && t.tax > 0 && <p className="text-xs text-amber-700">Reverse charge: GST is payable by you and is not added to the party.</p>}
          <div className="flex items-center justify-between border-t border-gray-100 pt-2">
            <span className="font-semibold text-gray-800">Final Note Total</span>
            <span className="text-lg font-bold text-brand-600">{inr(t.total / 100)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="flex items-center gap-1.5 text-xs text-indigo-600"><Info className="w-4 h-4" /> Ledger and GST entries are posted automatically when you save.</p>
        <button onClick={post} disabled={saving}
          className="flex items-center gap-2 h-11 px-6 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-40">
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : `Save ${noteType === 'DEBIT' ? 'Debit' : 'Credit'} Note`}
        </button>
      </div>
    </div>
  );
}

const Row = ({ label, value }) => (
  <div className="flex items-center justify-between gap-3"><span className="text-gray-500 text-xs">{label}</span><span className="font-semibold text-gray-900">{value}</span></div>
);
