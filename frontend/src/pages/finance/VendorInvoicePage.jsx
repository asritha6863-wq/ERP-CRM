import { useState, useEffect, useCallback, useMemo } from 'react';
import { FileText, List, Search, Plus, Trash2, Save, Eye, Ban, Info } from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import {
  FinanceHeader, DateRange, Alert, CancelDialog, useFinanceMeta, useAccounts,
  INPUT, LABEL, today, inr, fmtDate, paise, milli, roundDiv,
} from './financeUi.jsx';
import VoucherView from './VoucherView.jsx';

const LIMIT = 25;
const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
const EMPTY_ITEM = { description: '', hsnSac: '', qty: '1', rate: '', gstRate: '5', accountId: '', tdsSection: 'NONE' };
const NOT_POSTABLE = ['CASH_IN_HAND', 'BANK_ACCOUNTS', 'DUTIES_TAXES'];

// Quick picks for common jewellery-store bills; they only fill the description
const SERVICES = [
  'Hallmarking Charges', 'Making / Job Work Charges', 'Polishing Charges', 'Repair Charges', 'Certification Charges',
  'Courier Charges', 'Transport / Freight', 'Packing Material', 'Shop Rent', 'Electricity Charges',
  'Advertisement', 'Professional Fees', 'Maintenance', 'Stationery',
];
// Suggestions only; any 4–8 digit code can be typed
const HSN_HINTS = [
  ['7113', 'Jewellery'], ['7108', 'Gold'], ['7106', 'Silver'], ['7102', 'Diamonds'], ['9988', 'Job work / manufacturing services'],
  ['9965', 'Goods transport'], ['9968', 'Courier'], ['9972', 'Rent (real estate)'], ['9982', 'Legal & accounting'],
  ['9983', 'Professional / technical services'], ['9987', 'Maintenance & repair'],
];

function computeTotals(items, intra, tdsRates) {
  let taxable = 0, tax = 0, tds = 0, cgst = 0; // GST split per line, same as the server
  const rows = items.map((it) => {
    const t = roundDiv(paise(it.rate) * milli(it.qty), 1000);
    const g = roundDiv(t * Math.round(Number(it.gstRate || 0) * 100), 10000);
    const rate = tdsRates[it.tdsSection] || 0;
    tds += rate ? roundDiv(t * Math.round(rate * 100), 10000) : 0;
    taxable += t; tax += g; cgst += Math.floor(g / 2);
    return t + g;
  });
  if (!intra) cgst = 0;
  return { rows, taxable, tax, cgst, sgst: intra ? tax - cgst : 0, igst: intra ? 0 : tax, tds, total: taxable + tax };
}

export default function VendorInvoicePage() {
  const meta = useFinanceMeta();
  const [mode, setMode] = useState('history');
  const [branchId, setBranchId] = useState('');
  const [summary, setSummary] = useState({ postedCount: 0, postedTotal: 0, allTime: 0 });
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <FinanceHeader icon={FileText} title="Vendor Invoice Voucher" badge="Accounts Payable"
        subtitle="Record inward vendor bills, service charges, GST input, and TDS deductions"
        counterLabel="Total Invoices" counter={summary.allTime} branches={meta.branches} branchId={branchId} onBranch={setBranchId}
        mode={mode} onMode={setMode} newLabel="New Invoice" />
      {mode === 'history'
        ? <History branchId={branchId} onSummary={setSummary} reload={reload} />
        : <InvoiceForm meta={meta} branchId={branchId} onPosted={() => { setReload((n) => n + 1); setMode('history'); }} />}
    </div>
  );
}

function History({ branchId, onSummary, reload }) {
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
        types: 'VENDOR_INVOICE', search: query || undefined, from: range.from || undefined, to: range.to || undefined,
        branchId: branchId || undefined, page, limit: LIMIT,
      } });
      setResult(data); onSummary(data.summary);
    } catch (err) { setError(err.response?.data?.error || 'Could not load invoices'); } finally { setLoading(false); }
  }, [query, range, branchId, page, onSummary]);
  useEffect(() => { load(); }, [load, reload]);

  const s = result.summary;
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Stat label="Total Transactions" value={s.postedCount.toLocaleString('en-IN')} icon={List} />
        <Stat label="Grand Total Value" value={inr(s.postedTotal)} icon={FileText} pink />
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by voucher no, vendor, bill no, or narration…"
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
              <th className="text-left">Vendor / Bill</th><th className="text-right">TDS (₹)</th><th className="text-right">Amount (₹)</th><th className="text-right">Actions</th>
            </tr></thead>
            <tbody>
              {result.data.length === 0 && (
                <tr><td colSpan={7} className="!py-14">
                  <div className="flex flex-col items-center gap-2 text-center">
                    <span className="w-12 h-12 rounded-xl bg-gray-50 flex items-center justify-center"><FileText className="w-5 h-5 text-gray-400" /></span>
                    <p className="font-semibold text-gray-800">{loading ? 'Loading…' : 'No Vendor Invoices Found'}</p>
                    {!loading && <p className="text-xs text-gray-400">No vendor bills matching the selected criteria</p>}
                  </div>
                </td></tr>
              )}
              {result.data.map((v) => (
                <tr key={v.id} className={v.status === 'CANCELLED' ? 'opacity-60' : ''}>
                  <td className="whitespace-nowrap">{fmtDate(v.date)}</td>
                  <td className="font-mono text-xs whitespace-nowrap">{v.voucherNo}{v.status === 'CANCELLED' && <span className="ml-2 rounded bg-red-50 text-red-600 px-1.5 py-0.5 text-[10px] font-bold font-sans">CANCELLED</span>}</td>
                  <td className="text-xs">{v.branch || '—'}</td>
                  <td className="text-xs"><p className="font-medium text-gray-900">{v.party}</p>{v.originalInvoiceNo && <p className="text-[11px] text-gray-400">Bill {v.originalInvoiceNo}</p>}</td>
                  <td className="text-right text-xs whitespace-nowrap">{v.tdsAmount ? inr(v.tdsAmount) : '—'}</td>
                  <td className="text-right font-semibold whitespace-nowrap">{inr(v.total)}</td>
                  <td className="text-right whitespace-nowrap">
                    <button onClick={() => setViewing(v.id)} title="View" className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50"><Eye className="w-4 h-4" /></button>
                    {v.status === 'POSTED' && <button onClick={() => setCancelling(v)} title="Cancel invoice" className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"><Ban className="w-4 h-4" /></button>}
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
      <div><p className="text-xs text-gray-500">{label}</p><p className={`text-2xl font-bold mt-1 ${pink ? 'text-brand-600' : 'text-gray-900'}`}>{value}</p></div>
      <span className="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center"><Icon className="w-4 h-4 text-gray-500" /></span>
    </div>
  );
}

function InvoiceForm({ meta, branchId, onPosted }) {
  const accounts = useAccounts();
  const vendors = accounts.filter((a) => a.group === 'SUNDRY_CREDITORS' && !a.systemKey);
  const ledgers = accounts.filter((a) => !NOT_POSTABLE.includes(a.group) && a.group !== 'SUNDRY_CREDITORS' && (!a.systemKey || a.systemKey === 'PURCHASE'));
  const [f, setF] = useState({ vendorAccountId: '', date: meta.today || today(), originalInvoiceNo: '', originalInvoiceDate: '', narration: '' });
  const [items, setItems] = useState([{ ...EMPTY_ITEM }]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const setItem = (i, k, v) => setItems((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  const vendor = vendors.find((a) => a.id === f.vendorAccountId);
  const intra = !vendor?.state || vendor.state === meta.companyState;
  const tdsRates = useMemo(() => Object.fromEntries(meta.tdsSections.map((t) => [t.value, t.rate])), [meta.tdsSections]);
  const t = useMemo(() => computeTotals(items, intra, tdsRates), [items, intra, tdsRates]);

  const post = async () => {
    if (!f.vendorAccountId) return setError('Select the vendor / supplier');
    if (!f.date) return setError('Choose the posting date');
    const used = items.filter((i) => i.description || paise(i.rate) || i.accountId);
    if (!used.length) return setError('Add at least one bill item');
    const bad = used.findIndex((i) => !i.description.trim() || !paise(i.rate) || !milli(i.qty) || !i.accountId);
    if (bad >= 0) return setError(`Item ${bad + 1}: enter the description, quantity, rate and posting ledger`);
    setSaving(true); setError('');
    try {
      await api.post('/finance/vendor-invoices', { ...f, branchId: branchId || null, originalInvoiceDate: f.originalInvoiceDate || null, items: used });
      onPosted();
    } catch (err) { setError(err.response?.data?.error || 'Could not record the invoice'); setSaving(false); }
  };

  return (
    <div className="bg-white rounded-2xl shadow-soft p-5 space-y-5">
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <label className="lg:col-span-1"><span className={LABEL}>Vendor / Supplier (Party)</span>
          <select value={f.vendorAccountId} onChange={(e) => set('vendorAccountId', e.target.value)} className={INPUT} aria-label="Vendor">
            <option value="">{vendors.length ? 'Select Vendor / Supplier…' : 'Add Sundry Creditors in Chart of Accounts first'}</option>
            {vendors.map((a) => <option key={a.id} value={a.id}>{a.name}{a.state ? ` — ${a.state}` : ''}</option>)}
          </select>
          {vendor && <p className="text-[11px] text-gray-400 mt-1">{vendor.gstin || 'No GSTIN'} · {intra ? 'CGST + SGST' : 'IGST'}</p>}
        </label>
        <label><span className={LABEL}>Posting Date</span><input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} className={INPUT} /></label>
        <label><span className={LABEL}>Original Bill Number</span>
          <input value={f.originalInvoiceNo} onChange={(e) => set('originalInvoiceNo', e.target.value)} maxLength={40} className={INPUT} placeholder="Ex: BILL-2024-001" /></label>
        <label><span className={LABEL}>Original Bill Date</span>
          <input type="date" value={f.originalInvoiceDate} max={f.date || undefined} onChange={(e) => set('originalInvoiceDate', e.target.value)} className={INPUT} /></label>
      </div>

      <div className="rounded-2xl border border-gray-100 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-gray-50">
          <h3 className="text-sm font-semibold text-gray-800">Bill Items &amp; Services</h3>
          <span className="text-xs text-gray-400">{items.length} line item{items.length === 1 ? '' : 's'}</span>
        </div>
        <datalist id="vi-hsn">{HSN_HINTS.map(([c, l], i) => <option key={i} value={c}>{l}</option>)}</datalist>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1240px]">
            <thead><tr className="text-left text-xs text-gray-600">
              <th className="px-4 py-2 font-semibold">Description / Service</th><th className="px-2 py-2 font-semibold">HSN / SAC</th>
              <th className="px-2 py-2 font-semibold text-right">Qty</th><th className="px-2 py-2 font-semibold text-right">Rate ₹</th>
              <th className="px-2 py-2 font-semibold">GST%</th><th className="px-2 py-2 font-semibold">Posting Ledger</th>
              <th className="px-2 py-2 font-semibold">TDS Sec</th><th className="px-2 py-2 font-semibold text-right">Total (₹)</th><th className="w-10" />
            </tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i} className="align-top">
                  <td className="px-4 py-2 w-64 space-y-1.5">
                    <select value="" onChange={(e) => e.target.value && setItem(i, 'description', e.target.value)} className={INPUT} aria-label={`Predefined service, item ${i + 1}`}>
                      <option value="">-- Predefined Service / Charge --</option>
                      {SERVICES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <input value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} maxLength={120} placeholder="Item / service description…" className={INPUT} aria-label={`Description, item ${i + 1}`} />
                  </td>
                  <td className="px-2 py-2 w-32"><input list="vi-hsn" value={it.hsnSac} onChange={(e) => setItem(i, 'hsnSac', e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" placeholder="Select HSN…" className={INPUT} aria-label={`HSN/SAC, item ${i + 1}`} /></td>
                  <td className="px-2 py-2 w-24"><input type="number" min="0" step="0.001" value={it.qty} onChange={(e) => setItem(i, 'qty', e.target.value)} className={`${INPUT} text-right`} aria-label={`Quantity, item ${i + 1}`} /></td>
                  <td className="px-2 py-2 w-32"><input type="number" min="0" step="0.01" value={it.rate} onChange={(e) => setItem(i, 'rate', e.target.value)} placeholder="0" className={`${INPUT} text-right`} aria-label={`Rate, item ${i + 1}`} /></td>
                  <td className="px-2 py-2 w-28">
                    <select value={it.gstRate} onChange={(e) => setItem(i, 'gstRate', e.target.value)} className={INPUT} aria-label={`GST %, item ${i + 1}`}>
                      {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2 w-56">
                    <select value={it.accountId} onChange={(e) => setItem(i, 'accountId', e.target.value)} className={INPUT} aria-label={`Posting ledger, item ${i + 1}`}>
                      <option value="">Select Ledger…</option>
                      {ledgers.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.groupLabel}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2 w-44">
                    <select value={it.tdsSection} onChange={(e) => setItem(i, 'tdsSection', e.target.value)} className={INPUT} aria-label={`TDS section, item ${i + 1}`}>
                      <option value="NONE">None</option>
                      {meta.tdsSections.map((s) => <option key={s.value} value={s.value} title={s.label}>{s.value.split('_')[0]} @ {s.rate}%</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2 text-right font-semibold whitespace-nowrap leading-10">{inr(t.rows[i] / 100)}</td>
                  <td className="px-2 py-2">
                    <button onClick={() => setItems((ls) => ls.filter((_, j) => j !== i))} disabled={items.length <= 1} title="Remove item"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 disabled:hover:bg-transparent disabled:hover:text-gray-300 disabled:cursor-not-allowed"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-4 flex-wrap px-4 py-3 border-t border-gray-100">
          <button onClick={() => setItems((ls) => [...ls, { ...EMPTY_ITEM }])} disabled={items.length >= 100}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-gray-200 text-xs font-semibold text-brand-600 hover:bg-brand-50"><Plus className="w-3.5 h-3.5" /> Add Line Item</button>
          <div className="flex items-center gap-5 flex-wrap text-xs text-gray-500">
            <span>Subtotal: <b className="text-gray-800">{inr(t.taxable / 100)}</b></span>
            <span title={intra ? `CGST ${inr(t.cgst / 100)} + SGST ${inr(t.sgst / 100)}` : 'IGST'}>GST{intra ? '' : ' (IGST)'}: <b className="text-gray-800">+{inr(t.tax / 100)}</b></span>
            {t.tds > 0 && <span>TDS: <b className="text-amber-700">−{inr(t.tds / 100)}</b></span>}
            <span className="text-sm font-bold text-gray-900">Total: {inr(t.total / 100)}</span>
            {t.tds > 0 && <span className="text-sm font-bold text-brand-600">Net Payable: {inr((t.total - t.tds) / 100)}</span>}
          </div>
        </div>
      </div>

      <label className="block"><span className={LABEL}>General Narration / Remarks</span>
        <textarea value={f.narration} onChange={(e) => set('narration', e.target.value)} rows={3} maxLength={500} className={`${INPUT} h-auto py-2 resize-y`}
          placeholder="Enter bill description, purchase order details, or vendor notes…" /></label>
      <div className="flex items-center justify-between gap-3 flex-wrap border-t border-gray-100 pt-4">
        <p className="flex items-center gap-1.5 text-xs text-indigo-600"><Info className="w-4 h-4" /> Vendor invoices automatically post GST input and vendor ledger balances.</p>
        <button onClick={post} disabled={saving} className="flex items-center gap-2 h-11 px-6 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-40">
          <Save className="w-4 h-4" /> {saving ? 'Recording…' : 'Record Vendor Invoice'}
        </button>
      </div>
    </div>
  );
}
