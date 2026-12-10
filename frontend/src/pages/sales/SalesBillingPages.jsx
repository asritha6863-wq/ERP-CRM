import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  LayoutGrid, Layers, History, Trash2, RotateCcw, CheckCircle2, Loader2, Boxes, Printer, Eye, MessageCircle, FileSpreadsheet, FileText, Search, Scale, Wallet, IndianRupee, TrendingUp, Clock,
} from 'lucide-react';
import api from '../../services/api.js';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';
import { Alert } from '../finance/financeUi.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { errText, IN, LB, inr, g3, ScanBox, downloadExcel } from '../inventory/skuKit.jsx';

const SEL = IN.replace('w-full ', '');
import { CustomerPicker, CustomerWizard, Tag, STATUS_TONE, STATUS_LABEL, printBill, time, useList } from './salesKit.jsx';
import { BillView, Stat, useBranches, useGo } from './SalesPages.jsx';

const today = () => new Date().toLocaleDateString('en-CA');
const KIND_LABEL = { RETAIL: 'Retail', B2B: 'B2B', WHOLESALE: 'Wholesale' };

// ── B2B Sales POS and Wholesale Billing ──────────────────

/**
 * Both are invoiced in one step on the party's account. kind B2B prices like the retail POS (rate, making, discount);
 * kind WHOLESALE prices by touch against a gold rate typed in the header.
 */
function DirectBill({ kind }) {
  const go = useGo();
  const wholesale = kind === 'WHOLESALE';
  const branches = useBranches();
  const staff = useList('/users/staff');
  const { branchId: globalBranch } = useGlobalFilter();
  const [branchId, setBranchId] = useState('');
  const [salesmanId, setSalesmanId] = useState('');
  const [party, setParty] = useState(null);
  const [dueDate, setDueDate] = useState('');
  const [rate, setRate] = useState('');
  const [refPurity, setRefPurity] = useState('99.5');
  const [gstRate, setGstRate] = useState('3');
  const [lines, setLines] = useState([]);
  const [quote, setQuote] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(null);
  useEffect(() => { if (!branchId && branches.length) setBranchId(globalBranch && branches.some((b) => b.id === globalBranch) ? globalBranch : branches[0].id); }, [branches, globalBranch, branchId]);

  const body = useCallback((ls) => ({ kind, branchId, customerId: party?.id || null, salesmanId: salesmanId || null, dueDate: dueDate || undefined,
    ...(wholesale && { rate, refPurity, gstRate }), lines: ls.map((l) => (wholesale ? { barcode: l.barcode, touch: l.touch } : { barcode: l.barcode, discount: l.discount || 0 })) }), [kind, wholesale, branchId, party, salesmanId, dueDate, rate, refPurity, gstRate]);
  // Wholesale lines can't be priced until the rate and every touch are filled in
  const ready = (ls) => party && ls.length && (!wholesale || (Number(rate) > 0 && ls.every((l) => Number(l.touch) > 0)));
  const reprice = useCallback(async (ls) => {
    if (!ready(ls)) { setQuote(null); return true; }
    try { const { data } = await api.post('/sales/quote', body(ls)); setQuote(data); return true; }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not price the bill') }); return false; }
  }, [body]); // eslint-disable-line react-hooks/exhaustive-deps
  // Reprice shortly after any change to the party, rates, touch or discounts
  const sig = JSON.stringify([party?.id, branchId, rate, refPurity, gstRate, lines]);
  useEffect(() => { const h = setTimeout(() => reprice(lines), 400); return () => clearTimeout(h); }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const scan = async (code) => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    setMsg(null);
    if (lines.some((l) => l.barcode === c)) return setMsg({ tone: 'amber', text: `${c} is already on the bill` });
    // Check the barcode is in this branch's stock before adding it
    try { await api.get(`/sales/pieces/${encodeURIComponent(c)}`, { params: { branchId } }); }
    catch (e) { if (!/rate/i.test(errText(e, ''))) return setMsg({ tone: 'red', text: errText(e, 'Barcode not found') }); }
    setLines([...lines, { barcode: c, discount: '', touch: '' }]);
  };
  const setLine = (code, k, v) => setLines((ls) => ls.map((l) => (l.barcode === code ? { ...l, [k]: v } : l)));
  const remove = async (code) => { const next = lines.filter((l) => l.barcode !== code); setLines(next); await reprice(next); };
  const clearItems = () => { setLines([]); setQuote(null); setMsg(null); };
  const clearForm = () => { clearItems(); setParty(null); setDueDate(''); setSalesmanId(''); };
  const save = async () => {
    setMsg(null);
    if (!party) return setMsg({ tone: 'red', text: wholesale ? 'Choose the party account' : 'Choose the B2B party' });
    if (!lines.length) return setMsg({ tone: 'red', text: 'Add at least one item' });
    if (wholesale && !(Number(rate) > 0)) return setMsg({ tone: 'red', text: 'Enter the gold rate' });
    if (!window.confirm(`Issue a tax invoice for ${inr(quote?.total || 0)} on ${party.name}'s account? It cannot be changed afterwards.`)) return;
    setBusy(true);
    try {
      const { data } = await api.post('/sales/invoices', body(lines));
      clearForm();
      setMsg({ tone: 'green', text: `Invoice ${data.invoiceNo} issued for ${inr(data.total)} on ${data.customerName}'s account.`, bill: data });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the invoice') }); } finally { setBusy(false); }
  };
  const byCode = useMemo(() => new Map((quote?.lines || []).map((l) => [l.barcode, l])), [quote]);
  const q = quote;
  const head = wholesale ? ['#', 'Item Name', 'Barcode', 'Qty', 'G.Wt', 'Touch %', 'N.Wt', 'Metal Value', 'Stone', 'Taxable', 'GST', 'Total', ''] : ['#', 'Item Name', 'Barcode', 'Qty', 'G.Wt', 'Price Spec', 'Stone Chg', 'N.Wt', 'Metal Rate', 'Taxable', 'GST', 'Discount ₹', 'Total', ''];
  return (
    <div className="flex flex-col min-h-[calc(100dvh-8rem)]">
      <div className="p-4 sm:p-6 space-y-3 flex-1">
        <div className="flex items-center gap-2"><span className="w-9 h-9 rounded-xl bg-gray-900 text-white flex items-center justify-center">{wholesale ? <Layers className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}</span>
          <h1 className="text-lg font-bold text-gray-900">{wholesale ? 'Wholesale Billing' : 'B2B Sales POS'}</h1><Tag tone="bg-indigo-50 text-indigo-700 border-indigo-200">{wholesale ? 'Wholesale' : 'B2B'}</Tag><span className="text-xs text-gray-500">· {party ? party.name : wholesale ? 'Walk-in client' : 'Select a B2B party'}</span>
          <button onClick={() => go('sal-reports-sales-history', 'Sales History', '/sales/sales-history')} className="ml-auto flex items-center gap-1 h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold"><History className="w-3.5 h-3.5" /> History</button></div>
        <div className={`grid grid-cols-1 ${wholesale ? 'xl:grid-cols-[1fr_24rem]' : ''} gap-3`}>
          <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="block"><span className={LB}>Voucher Type</span><input value="Sales" disabled className={IN} /></label>
            <label className="block"><span className={LB}>Branch</span><select value={branchId} onChange={(e) => setBranchId(e.target.value)} disabled={!!lines.length} className={IN} title={lines.length ? 'Clear the items to change branch' : ''}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label className="block"><span className={LB}>Date</span><input value={new Date().toLocaleDateString('en-GB')} disabled className={IN} /></label>
            <label className="block"><span className={LB}>No.</span><input value="Issued on save" disabled className={`${IN} font-mono`} /></label>
            <label className="block"><span className={LB}>Salesman</span><select value={salesmanId} onChange={(e) => setSalesmanId(e.target.value)} className={IN}><option value="">Staff</option>{staff.filter((u) => u.isActive).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <div className="md:col-span-2"><span className={`${LB} flex items-center justify-between`}>{wholesale ? 'Party Account' : 'B2B Party'} <button onClick={() => setAdding({ name: '' })} className="rounded-full bg-gray-900 px-2.5 py-0.5 text-[10px] font-bold text-white normal-case">+ NEW</button></span>
              <CustomerPicker value={party} onPick={setParty} type={wholesale ? undefined : 'B2B'} placeholder={wholesale ? 'Party (F4)…' : 'Select B2B party by name, phone or GSTIN…'} onNew={(name) => setAdding({ name })} /></div>
            <label className="block"><span className={LB}>Payment Due Date</span><input type="date" value={dueDate} min={today()} onChange={(e) => setDueDate(e.target.value)} className={IN} /></label>
            {party && <p className="md:col-span-4 rounded-lg bg-gray-50 px-3 py-2 text-[11px] text-gray-600">{party.gstin ? <>GSTIN <b className="font-mono">{party.gstin}</b> · </> : ''}{[party.address, party.city, party.state].filter(Boolean).join(', ') || 'No address saved'} · Phone {party.phone}</p>}
          </div>
          {wholesale && (
            <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800"><TrendingUp className="w-3.5 h-3.5" /> Gold & GST Rate</p>
              <div className="grid grid-cols-3 gap-2">
                <label className="block"><span className={LB}>Gold ₹ / g</span><input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" placeholder="0.00" className={`${IN} text-right font-mono`} /></label>
                <label className="block"><span className={LB}>Of purity</span><input value={refPurity} onChange={(e) => setRefPurity(e.target.value)} inputMode="decimal" className={`${IN} text-right font-mono`} /></label>
                <label className="block"><span className={LB}>GST %</span><select value={gstRate} onChange={(e) => setGstRate(e.target.value)} className={IN}>{[0, 0.25, 3, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
              </div>
              <p className="mt-2 text-[11px] text-amber-800">Metal value = net weight × touch ÷ {refPurity || '99.5'} × gold rate. Stone and hallmark are added from the piece; there is no making charge.</p>
            </div>
          )}
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}{msg.bill && <button onClick={() => printBill(msg.bill)} className="ml-2 font-semibold underline">Print invoice</button>}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[16rem]"><ScanBox onScan={scan} placeholder="Scan SKU (F2)…" button="Add" /></div>
          <button onClick={clearItems} disabled={!lines.length} className="flex items-center gap-1 h-10 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold disabled:opacity-40"><Trash2 className="w-3.5 h-3.5" /> Clear Items</button>
          <button onClick={clearForm} className="flex items-center gap-1 h-10 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold"><RotateCcw className="w-3.5 h-3.5" /> Clear Form</button>
          <button onClick={save} disabled={busy || !q} className="flex items-center gap-1 h-10 px-4 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-40">{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} {wholesale ? 'Save Invoice' : 'Approve & Save'}</button>
        </div>
        {!party && lines.length > 0 && <Alert tone="amber">Choose the party to price the items.</Alert>}
        <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
          <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{head.map((h) => <th key={h} className="px-2.5 py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>
              {!lines.length && <tr><td colSpan={head.length} className="py-12 text-center text-gray-400"><Boxes className="w-6 h-6 mx-auto mb-2 text-gray-300" />Scan a barcode or type it above to add jewellery items</td></tr>}
              {lines.map((l, i) => { const p = byCode.get(l.barcode); return (
                <tr key={l.barcode} className="border-b border-gray-50">
                  <td className="px-2.5 py-2 text-gray-400">{i + 1}</td><td className="px-2.5 py-2 font-semibold text-gray-900">{p?.name || '—'}</td><td className="px-2.5 py-2 font-mono">{l.barcode}</td><td className="px-2.5 py-2">1</td><td className="px-2.5 py-2 font-mono">{g3(p?.grossWt)}</td>
                  {wholesale ? <>
                    <td className="px-2.5 py-2"><input value={l.touch} onChange={(e) => setLine(l.barcode, 'touch', e.target.value)} inputMode="decimal" placeholder="e.g. 92" className="w-20 h-8 rounded-md border border-gray-200 px-2 text-right font-mono" aria-label={`Touch for ${l.barcode}`} /></td>
                    <td className="px-2.5 py-2 font-mono">{g3(p?.netWt)}</td><td className="px-2.5 py-2 font-mono">{p ? inr(p.metalValue) : ''}</td><td className="px-2.5 py-2 font-mono">{p ? inr(p.stoneValue + p.hmCharge) : ''}</td>
                  </> : <>
                    <td className="px-2.5 py-2 text-[11px]">{p?.priceSpec}</td><td className="px-2.5 py-2 font-mono">{p ? inr(p.stoneValue + p.hmCharge) : ''}</td><td className="px-2.5 py-2 font-mono">{g3(p?.netWt)}</td><td className="px-2.5 py-2 font-mono">{p ? (p.mrp ? 'MRP' : inr(p.rate)) : ''}</td>
                  </>}
                  <td className="px-2.5 py-2 font-mono">{p ? inr(p.taxable) : ''}</td><td className="px-2.5 py-2 font-mono">{p ? inr(p.gst) : ''}</td>
                  {!wholesale && <td className="px-2.5 py-2"><input value={l.discount} onChange={(e) => setLine(l.barcode, 'discount', e.target.value)} inputMode="decimal" placeholder="0" className="w-24 h-8 rounded-md border border-gray-200 px-2 text-right font-mono" aria-label={`Discount on ${l.barcode}`} title={p ? `Up to ${inr(p.maxDiscount)}` : ''} /></td>}
                  <td className="px-2.5 py-2 font-mono font-bold">{p ? inr(p.total) : ''}</td><td className="px-2.5 py-2"><button onClick={() => remove(l.barcode)} aria-label={`Remove ${l.barcode}`} className="text-red-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                </tr>); })}
            </tbody></table>
        </div>
      </div>
      <div className={`sticky bottom-0 ${wholesale ? 'bg-brand-500' : 'bg-gray-900'} text-white px-4 sm:px-6 py-3 flex flex-wrap items-center gap-3`}>
        <div className="flex gap-4 rounded-xl border border-white/20 px-3 py-2 text-[10px] font-bold uppercase">{[['Gross', g3(q?.grossWt || 0)], ['Net Wt', g3(q?.netWt || 0)], ['Stone', g3(q?.stoneWt || 0)]].map(([l, v]) => <span key={l}><span className="block text-white/60">{l}</span><span className="font-mono text-sm">{v}g</span></span>)}</div>
        <div className="flex gap-4 rounded-xl border border-white/20 px-3 py-2 text-[10px] font-bold uppercase">{[['Taxable', inr(q?.taxable || 0)], ['GST', inr(q?.gst || 0)]].map(([l, v]) => <span key={l}><span className="block text-white/60">{l}</span><span className="font-mono text-sm">{v}</span></span>)}</div>
        {q && <span className="text-[10px] text-white/70">{q.intra ? 'CGST + SGST' : 'IGST'} · Round off {inr(q.roundOff)} · On party account</span>}
        <div className="ml-auto text-right"><span className="block text-[10px] font-bold uppercase text-white/60">Net Balance Due</span><span className="text-2xl font-bold font-mono">{inr(q?.total || 0)}</span></div>
      </div>
      {adding && <CustomerWizard initialName={adding.name} partyType={wholesale ? undefined : 'B2B'} onClose={() => setAdding(null)} onSaved={(c) => { setAdding(null); setParty(c); }} />}
    </div>
  );
}
export const B2bPosPage = () => <DirectBill kind="B2B" />;
export const WholesaleBillingPage = () => <DirectBill kind="WHOLESALE" />;

// ── Sales History and Estimate History ───────────────────

const share = (s) => {
  const phone = (s.customerPhone || '').replace(/\D/g, '');
  const msg = `Dear ${s.customerName}, thank you for shopping with us. ${s.invoiceNo ? `Invoice ${s.invoiceNo}` : `Estimate ${s.estimateNo}`} dated ${s.date}: ${inr(s.total)}.${s.balance ? ` Balance due ${inr(s.balance)}.` : ''}`;
  window.open(`https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
};

function BillHistory({ mode }) {
  const go = useGo();
  const sales = mode === 'sales';
  const TABS = sales
    ? [['INVOICED,PENDING', 'All Transactions'], ['INVOICED', 'Completed'], ['PENDING', 'Pending at Counter']]
    : [['ESTIMATE,PENDING,INVOICED,CANCELLED', 'All Estimates'], ['ESTIMATE', 'Active Draft'], ['PENDING', 'Pending at Counter'], ['INVOICED', 'Completed / Finalized'], ['CANCELLED', 'Cancelled']];
  const branches = useBranches();
  const [status, setStatus] = useState(TABS[0][0]);
  const [kind, setKind] = useState(sales ? '' : 'RETAIL');
  const [branchId, setBranchId] = useState('');
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [view, setView] = useState(null);
  const params = useMemo(() => ({ status, kind: kind || undefined, branchId: branchId || undefined, from, to, search: search || undefined }), [status, kind, branchId, from, to, search]);
  useEffect(() => { api.get('/sales/bills', { params: { ...params, page } }).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load'))); }, [params, page, reload]);
  const run = () => { setSearch(q.trim()); setPage(1); setReload((n) => n + 1); };
  const exportXls = async () => {
    const { data: all } = await api.get('/sales/bills', { params: { ...params, export: 'true', limit: 5000 } });
    downloadExcel(`${sales ? 'sales' : 'estimates'}-${from}-to-${to}`, ['Date', sales ? 'Invoice No' : 'Estimate No', sales ? 'Estimate No' : 'Invoice No', 'Type', 'Customer', 'Phone', 'GSTIN', 'Branch', 'Salesman', 'Items', 'Gross Wt', 'Net Wt', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total', 'Balance', 'Status'],
      all.data.map((s) => [s.date, sales ? s.invoiceNo || '' : s.estimateNo, sales ? s.estimateNo : s.invoiceNo || '', KIND_LABEL[s.kind], s.customerName, s.customerPhone || '', s.customerGstin || '', s.branch, s.salesman || '', s.items, s.grossWt, s.netWt, s.taxable, s.cgst, s.sgst, s.igst, s.total, s.balance, STATUS_LABEL[s.status]]));
  };
  const rows = data?.data || [];
  const sum = data?.summary;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`w-10 h-10 rounded-xl ${sales ? 'bg-gray-900' : 'bg-brand-500'} text-white flex items-center justify-center`}>{sales ? <FileText className="w-5 h-5" /> : <Clock className="w-5 h-5" />}</span>
        <div className="mr-auto"><div className="flex items-center gap-2"><h1 className="text-lg font-bold text-gray-900">{sales ? 'Sales History' : 'Estimate History'}</h1><Tag tone="bg-brand-50 text-brand-700 border-brand-200">{sales ? 'Invoices' : 'Estimates & Quotes'}</Tag></div>
          <p className="text-xs text-gray-500">{sales ? 'Past sales invoices and bills at the cash counter' : 'Past estimates, drafts and what became of them'}</p></div>
        <button onClick={exportXls} className="flex items-center gap-1.5 h-10 px-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold"><FileSpreadsheet className="w-4 h-4" /> Export Excel</button>
        <button onClick={() => (sales ? go('sal-reports-estimate-history', 'Estimate History', '/sales/estimate-history') : go('sal-reports-sales-history', 'Sales History', '/sales/sales-history'))} className="flex items-center gap-1.5 h-10 px-3 rounded-xl border border-gray-200 bg-white text-xs font-semibold"><History className="w-4 h-4" /> {sales ? 'Estimate History' : 'Sales History'}</button>
        <Stat icon={FileText} label={sales ? 'Invoices' : 'Estimates'} value={sum?.count ?? 0} tone="bg-indigo-50 text-indigo-600" /><Stat icon={Scale} label="Sale Weight" value={`${g3(sum?.grossWt ?? 0)}g`} tone="bg-amber-50 text-amber-600" />
        <Stat icon={IndianRupee} label="Taxable" value={inr(sum?.taxable ?? 0)} /><Stat icon={Wallet} label="Total Net Revenue" value={inr(sum?.total ?? 0)} tone="bg-emerald-50 text-emerald-600" />
      </div>
      <div className="flex flex-wrap gap-2">{TABS.map(([v, l]) => <button key={v} onClick={() => { setStatus(v); setPage(1); }} aria-pressed={status === v} className={`h-9 px-4 rounded-full border text-xs font-semibold ${status === v ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-200 text-gray-600'}`}>{l}</button>)}</div>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} placeholder="Search by invoice #, estimate #, customer or phone…" className={`${IN} pl-9`} aria-label="Search" /></div>
        <label className="flex items-center gap-1 text-[10px] font-bold uppercase text-gray-400">From <input type="date" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={`${SEL} w-40`} /></label>
        <label className="flex items-center gap-1 text-[10px] font-bold uppercase text-gray-400">To <input type="date" value={to} min={from} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={`${SEL} w-40`} /></label>
        {sales && <select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} className={`${SEL} w-36`} aria-label="Bill type"><option value="">All Types</option>{Object.entries(KIND_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
        <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setPage(1); }} className={`${SEL} w-48`} aria-label="Branch"><option value="">All Branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <button onClick={run} className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-gray-900 text-white text-xs font-bold"><Search className="w-3.5 h-3.5" /> Search</button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['#', 'Date', sales ? 'Invoice No' : 'Estimate No', 'Customer', sales ? 'Branch' : 'Sales Person', 'Items', 'Gross Wt', 'Amount', 'Status', 'Actions'].map((h) => <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={10} className="py-10 text-center text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={10} className="py-12 text-center text-gray-400">No {sales ? 'invoices' : 'estimates'} in this period.</td></tr>}
            {rows.map((s, i) => (
              <tr key={s.id} className={`border-b border-gray-50 ${s.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                <td className="px-3 py-2.5 text-gray-400">{(page - 1) * 50 + i + 1}</td>
                <td className="px-3 py-2.5 whitespace-nowrap"><b>{s.date.split('-').reverse().join('/')}</b><span className="block text-[10px] text-gray-400">{time(s.invoicedAt || s.createdAt)}</span></td>
                <td className="px-3 py-2.5"><b className="font-mono">{sales ? s.invoiceNo || '—' : s.estimateNo}</b>
                  {sales ? <span className="block mt-0.5"><Tag tone="bg-amber-50 text-amber-700 border-amber-200">{s.kind === 'RETAIL' ? `Est: ${s.estimateNo}` : `Ref: ${s.estimateNo}`}</Tag></span>
                    : s.invoiceNo && <span className="block mt-0.5"><Tag tone="bg-brand-50 text-brand-700 border-brand-200">Billed: {s.invoiceNo}</Tag></span>}</td>
                <td className="px-3 py-2.5"><span className="flex items-center gap-1">{s.kind !== 'RETAIL' && <Tag tone="bg-indigo-50 text-indigo-700 border-indigo-200">{KIND_LABEL[s.kind]}</Tag>}<b className="uppercase">{s.customerName}</b></span><span className="block text-[10px] text-gray-400 font-mono">{s.customerGstin || s.customerPhone || ''}</span></td>
                <td className="px-3 py-2.5 max-w-[12rem] truncate">{sales ? s.branch : s.salesman || '—'}</td>
                <td className="px-3 py-2.5"><span className="rounded-md bg-gray-100 px-2 py-0.5 font-semibold">{s.items}</span></td>
                <td className="px-3 py-2.5 font-mono whitespace-nowrap">{g3(s.grossWt)}g<span className="block text-[10px] text-gray-400">Net {g3(s.netWt)}g</span></td>
                <td className="px-3 py-2.5 font-mono whitespace-nowrap"><b>{inr(s.total)}</b><span className="block text-[10px] text-gray-400">GST {inr(s.cgst + s.sgst + s.igst)}</span>{s.balance > 0 && <span className="block text-[10px] text-amber-600">Due {inr(s.balance)}</span>}</td>
                <td className="px-3 py-2.5"><Tag tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Tag></td>
                <td className="px-3 py-2.5"><span className="flex gap-1.5">
                  <button onClick={() => setView(s.id)} aria-label={`View ${s.invoiceNo || s.estimateNo}`} title="View" className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500"><Eye className="w-3.5 h-3.5" /></button>
                  <button onClick={async () => printBill((await api.get(`/sales/bills/${s.id}`)).data)} aria-label="Print" title="Print" className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500"><Printer className="w-3.5 h-3.5" /></button>
                  {sales && s.customerPhone && <button onClick={() => share(s)} aria-label="Share on WhatsApp" title="Share on WhatsApp" className="w-8 h-8 rounded-lg border border-emerald-200 flex items-center justify-center text-emerald-600"><MessageCircle className="w-3.5 h-3.5" /></button>}
                </span></td>
              </tr>
            ))}
          </tbody>
          {rows.length > 0 && <tfoot className="bg-gray-50 font-bold"><tr><td colSpan={5} className="px-3 py-2.5 uppercase text-[11px]">Total summary</td><td className="px-3 py-2.5" /><td className="px-3 py-2.5 font-mono">{g3(sum.grossWt)}g</td><td className="px-3 py-2.5 font-mono text-emerald-700">{inr(sum.total)}</td><td colSpan={2} className="px-3 py-2.5 text-[11px] text-gray-500">{sum.count} records</td></tr></tfoot>}
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>
      {view && <BillView id={view} onClose={() => setView(null)} />}
    </div>
  );
}
export const SalesHistoryPage = () => <BillHistory mode="sales" />;
export const EstimateHistoryPage = () => <BillHistory mode="estimates" />;
