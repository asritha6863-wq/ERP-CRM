import { useState, useEffect } from 'react';
import {
  RotateCcw, Clock, Scale, Wallet, Plus, Search, X, Check, Loader2, Eye, CheckCircle2, XCircle, FileMinus, RefreshCw, Download, Printer, ArrowLeft, Truck, Package, Trash2,
} from 'lucide-react';
import api from '../../services/api.js';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Alert } from '../finance/financeUi.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { errText, IN, LB, inr, g3, PageHead } from '../inventory/skuKit.jsx';
import { Tag, useList, CustomerPicker, printWithTemplate } from './salesKit.jsx';
import { Stat, useBranches } from './SalesPages.jsx';

const today = () => new Date().toLocaleDateString('en-CA');
const dmy = (s) => (s ? s.split('-').reverse().join('/') : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n2 = (v) => (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function printHtml(title, body) {
  const w = window.open('', '_blank', 'width=900,height=800');
  if (!w) return alert('Allow pop-ups to print');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:12px system-ui,Arial,sans-serif;margin:24px;color:#111} h1{font-size:18px;margin:0 0 4px}
    table{border-collapse:collapse;width:100%;margin-top:10px} th,td{border:1px solid #ddd;padding:5px 7px;text-align:left} th{background:#f5f5f5;font-size:10px;text-transform:uppercase} .r{text-align:right} .m{color:#666;font-size:11px}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:10px 0} .box{border:1px solid #ddd;border-radius:6px;padding:8px}</style></head><body>${body}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}
const KIND = { RETURN: 'Goods returned', DISCOUNT: 'Discount', RATE_DIFFERENCE: 'Rate difference', OTHER: 'Other' };
export function printNote(n) {
  printWithTemplate('invoice.creditNote', n.noteNo, (c) => `<h1 class="accent">${esc(c.headerTitle)}</h1><div class="m">Section 34 CGST Act · ${esc(n.noteNo)} · ${esc(dmy(n.date))}</div>
    <div class="grid"><div class="box"><div class="m">Customer</div><b>${esc(n.customerName)}</b>${n.customerGstin ? `<div>GSTIN ${esc(n.customerGstin)}</div>` : ''}<div class="m">Place of supply ${esc(n.placeOfSupply)}</div></div>
    <div class="box"><div class="m">Against invoice</div><b>${esc(n.originalInvoiceNo)}</b> dated ${esc(dmy(n.originalInvoiceDate))}<div class="m">${esc(KIND[n.kind])}${n.reason ? ` · ${esc(n.reason)}` : ''}</div><div class="m">Settled: ${n.settlement === 'ACCOUNT' ? 'to customer account' : 'refunded'}</div></div></div>
    <table><thead><tr><th>Item</th><th>Barcode</th><th class="r">Taxable</th><th class="r">GST</th><th class="r">Total</th></tr></thead><tbody>${(n.lines || []).map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.barcode)}</td><td class="r">${n2(l.taxable)}</td><td class="r">${n2(l.gst)}</td><td class="r">${n2(l.total)}</td></tr>`).join('')}</tbody></table>
    <table style="width:300px;margin-left:auto"><tr><td>Taxable</td><td class="r">${n2(n.taxable)}</td></tr>${n.igst ? `<tr><td>IGST</td><td class="r">${n2(n.igst)}</td></tr>` : `<tr><td>CGST</td><td class="r">${n2(n.cgst)}</td></tr><tr><td>SGST</td><td class="r">${n2(n.sgst)}</td></tr>`}<tr><td><b>Total ₹</b></td><td class="r"><b>${n2(n.total)}</b></td></tr></table>`);
}

/** Refund / account choice used when approving a return or issuing a credit note */
function Settlement({ value, onChange, canAccount, due }) {
  const methods = useList('/sales/payment-methods');
  const refundable = methods.filter((m) => m.ready && ['CASH', 'CARD', 'UPI', 'BANK', 'CHEQUE'].includes(m.type));
  useEffect(() => { if (!value.settlement) onChange({ settlement: canAccount ? 'ACCOUNT' : 'REFUND', refundMethodId: '' }); }, [canAccount]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-2">
      <span className={LB}>Settle the credit</span>
      <div className="grid grid-cols-2 gap-2">
        {[['ACCOUNT', 'To customer account', canAccount ? (due > 0 ? `Reduces the ${inr(due)} still due first` : 'Kept as credit for the next purchase') : 'Walk-in bill: no customer account'], ['REFUND', 'Refund now', due > 0 ? 'Not allowed while the invoice has a balance due' : 'Paid out through a payment method']].map(([v, l, h]) => {
          const off = (v === 'ACCOUNT' && !canAccount) || (v === 'REFUND' && due > 0);
          return <button key={v} type="button" disabled={off} onClick={() => onChange({ ...value, settlement: v })} aria-pressed={value.settlement === v} className={`text-left rounded-xl border p-3 disabled:opacity-40 ${value.settlement === v ? 'border-brand-400 bg-brand-50' : 'border-gray-200'}`}><b className="block text-sm">{l}</b><span className="text-[11px] text-gray-500">{h}</span></button>;
        })}
      </div>
      {value.settlement === 'REFUND' && <label className="block"><span className={LB}>Refund through</span><select value={value.refundMethodId} onChange={(e) => onChange({ ...value, refundMethodId: e.target.value })} className={IN}><option value="">Choose…</option>{refundable.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
    </div>
  );
}

function Dialog({ title, subtitle, onClose, children, footer, wide }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[92vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-gray-100"><div><h2 className="text-lg font-bold text-gray-900">{title}</h2>{subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}</div><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-6 py-3 border-t border-gray-100">{footer}</div>}
      </div>
    </div>
  );
}

// ── Sales Return Approval ────────────────────────────────

function NewReturn({ onClose, onDone }) {
  const [no, setNo] = useState('');
  const [inv, setInv] = useState(null);
  const [pick, setPick] = useState([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const find = async () => { setError(''); setInv(null); setPick([]); try { setInv((await api.get(`/sales/invoices/${encodeURIComponent(no.trim())}/credit`)).data); } catch (e) { setError(errText(e, 'Invoice not found')); } };
  const save = async () => {
    setError(''); setBusy(true);
    try { const { data } = await api.post('/sales/returns', { saleId: inv.id, lines: pick, reason }); onDone(data); } catch (e) { setError(errText(e, 'Could not save')); setBusy(false); }
  };
  const total = (inv?.lines || []).filter((l) => pick.includes(l.id)).reduce((s, l) => s + l.creditable * (1 + l.gstRate / 100), 0);
  return (
    <Dialog title="New Sales Return" subtitle="Customer brings back items from an invoice; a manager approves it" onClose={onClose} wide
      footer={<><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button><button onClick={save} disabled={busy || !pick.length || !reason.trim()} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Send for Approval</button></>}>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2"><input value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && find()} placeholder="Invoice number, e.g. 20KLSI2627001942" className={`${IN} font-mono`} aria-label="Invoice number" /><button onClick={find} disabled={!no.trim()} className="flex items-center gap-1 h-10 px-4 rounded-lg bg-brand-500 text-white text-xs font-bold disabled:opacity-40"><Search className="w-4 h-4" /> Find</button></div>
      {inv && <>
        <p className="text-xs text-gray-600"><b>{inv.customerName}</b>{inv.customerPhone ? ` · ${inv.customerPhone}` : ''} · {dmy(inv.date)} · {inr(inv.total)}{inv.balance > 0 && <span className="text-amber-700"> · {inr(inv.balance)} due</span>}</p>
        <div className="rounded-xl border border-gray-200 divide-y divide-gray-100">{inv.lines.map((l) => {
          const off = l.creditable <= 0 || !!l.pendingReturn;
          return (
            <label key={l.id} className={`flex items-center gap-3 px-3 py-2 text-xs ${off ? 'opacity-50' : 'cursor-pointer'}`}>
              <input type="checkbox" disabled={off} checked={pick.includes(l.id)} onChange={() => setPick((p) => (p.includes(l.id) ? p.filter((x) => x !== l.id) : [...p, l.id]))} className="w-4 h-4 accent-brand-500" />
              <span className="flex-1"><b>{l.name}</b> <span className="font-mono text-gray-500">{l.barcode}</span><span className="block text-gray-400">{g3(l.netWt)}g net</span></span>
              <span className="text-right font-mono">{l.pendingReturn ? <span className="text-amber-700">On {l.pendingReturn}</span> : l.creditable <= 0 ? 'Already credited' : inr(l.creditable * (1 + l.gstRate / 100))}</span>
            </label>
          );
        })}</div>
        <label className="block"><span className={LB}>Reason for return *</span><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Size issue, design not liked" className={IN} /></label>
        {pick.length > 0 && <p className="text-right text-sm">Return value <b className="font-mono text-brand-600">{inr(total)}</b></p>}
      </>}
    </Dialog>
  );
}

function ApproveReturn({ r, onClose, onDone }) {
  const [inv, setInv] = useState(null);
  const [s, setS] = useState({ settlement: '', refundMethodId: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/sales/invoices/${encodeURIComponent(r.invoiceNo)}/credit`).then((x) => setInv(x.data)).catch((e) => setError(errText(e, 'Could not load the invoice'))); }, [r.invoiceNo]);
  const save = async () => { setError(''); setBusy(true); try { onDone((await api.post(`/sales/returns/${r.id}/approve`, s)).data); } catch (e) { setError(errText(e, 'Could not approve')); setBusy(false); } };
  return (
    <Dialog title={`Approve ${r.returnNo}`} subtitle={`${r.customerName} · invoice ${r.invoiceNo} · ${inr(r.total)}`} onClose={onClose}
      footer={<><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button><button onClick={save} disabled={busy || !inv || (s.settlement === 'REFUND' && !s.refundMethodId)} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-emerald-600 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Approve & Issue Credit Note</button></>}>
      {error && <Alert>{error}</Alert>}
      <ul className="text-xs space-y-1">{r.lines.map((l) => <li key={l.id} className="flex justify-between"><span>{l.name} <span className="font-mono text-gray-500">{l.barcode}</span></span><b className="font-mono">{inr(l.total)}</b></li>)}</ul>
      {inv && <Settlement value={s} onChange={setS} canAccount={!!inv.customerId} due={inv.balance} />}
      <p className="text-[11px] text-gray-500">Approving puts the items back in stock, issues a GST credit note from the Credit Note series and posts it to accounts. It cannot be undone.</p>
    </Dialog>
  );
}

export function SalesReturnApprovalPage() {
  const { user } = useAuth();
  const manager = ['ADMIN', 'MANAGER'].includes(user?.role);
  const [status, setStatus] = useState('PENDING');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [adding, setAdding] = useState(false);
  const [approving, setApproving] = useState(null);
  const [view, setView] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { api.get('/sales/returns', { params: { status: status || undefined, search: search || undefined, page } }).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load'))); }, [status, search, page, reload]);
  const again = () => setReload((n) => n + 1);
  const reject = async (r) => { const why = window.prompt(`Why reject ${r.returnNo}?`); if (why === null) return; try { await api.post(`/sales/returns/${r.id}/reject`, { reason: why }); setMsg({ tone: 'green', text: `${r.returnNo} rejected.` }); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not reject') }); } };
  const s = data?.summary;
  const rows = data?.data || [];
  const TONE = { PENDING: 'bg-amber-50 text-amber-700 border-amber-200', APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200', REJECTED: 'bg-red-50 text-red-600 border-red-200' };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={RotateCcw} title="Sales Return Approvals" badge="Manager Review" subtitle="Review returned items and issue GST credit notes" onRefresh={again}>
        <Stat icon={Clock} label="Queue" value={`${s?.pending ?? 0} returns`} tone="bg-indigo-50 text-indigo-600" /><Stat icon={Scale} label="Total Weight" value={`${g3(s?.queueWt ?? 0)}g`} tone="bg-amber-50 text-amber-600" />
        <Stat icon={Wallet} label="Total Refund" value={inr(s?.queueRefund ?? 0)} tone="bg-red-50 text-red-600" />
        <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 text-white text-xs font-bold"><Plus className="w-4 h-4" /> New Return</button>
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by return #, barcode or customer…" className={`${IN} pl-9`} aria-label="Search returns" /></div>
        <div className="flex gap-1 rounded-full bg-gray-100 p-1">{[['', 'All', s?.all], ['PENDING', 'Pending', s?.pending], ['APPROVED', 'Approved', s?.approved], ['REJECTED', 'Rejected', s?.rejected]].map(([v, l, c]) => <button key={l} onClick={() => { setStatus(v); setPage(1); }} aria-pressed={status === v} className={`h-8 px-3 rounded-full text-xs font-semibold ${status === v ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}>{l} <span className="text-[10px] text-gray-400">{c ?? 0}</span></button>)}</div>
      </div>
      {error && <Alert>{error}</Alert>}{msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!manager && <Alert tone="amber">You can request returns; a manager or admin approves them.</Alert>}
      {!data ? <p className="text-sm text-gray-400">Loading…</p> : !rows.length ? (
        <div className="bg-white rounded-2xl shadow-soft py-14 text-center"><RotateCcw className="w-7 h-7 mx-auto mb-2 text-gray-300" /><p className="font-semibold text-gray-800">{status === 'PENDING' ? 'Queue is Clear' : 'No returns'}</p><p className="text-sm text-gray-400">{status === 'PENDING' ? 'No sales return items awaiting manager approval.' : 'Nothing matches.'}</p>
          <div className="mt-3 flex justify-center gap-2 text-xs">{[['', 'View All', s?.all], ['APPROVED', 'View Approved', s?.approved], ['REJECTED', 'View Rejected', s?.rejected]].map(([v, l, c]) => <button key={l} onClick={() => setStatus(v)} className="rounded-full bg-gray-100 px-3 py-1 font-semibold">{l} ({c ?? 0})</button>)}</div></div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{rows.map((r) => (
          <div key={r.id} className="bg-white rounded-2xl shadow-soft p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between"><span className="flex gap-1.5"><Tag>{r.returnNo}</Tag><Tag tone={TONE[r.status]}>{r.status}</Tag></span><span className="text-[11px] text-gray-400">{dmy(r.date)}</span></div>
            <div className="flex justify-between gap-2"><div className="min-w-0"><p className="font-bold text-gray-900 uppercase truncate">{r.customerName}</p><p className="text-[11px] text-gray-500">Invoice <span className="font-mono">{r.invoiceNo}</span> · by {r.requestedBy || '—'}</p></div><p className="text-lg font-bold font-mono text-red-600">{inr(r.total)}</p></div>
            <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-2.5 text-[11px]"><p><b>{r.items}</b> items · NW {g3(r.netWt)}g · Taxable {inr(r.taxable)} · GST {inr(r.gst)}</p><p className="mt-1 text-gray-600">Reason: {r.reason}</p>
              {r.creditNoteNo && <p className="mt-1 text-emerald-700">Credit note <b className="font-mono">{r.creditNoteNo}</b>{r.decidedBy ? ` · by ${r.decidedBy}` : ''}</p>}{r.rejectReason && <p className="mt-1 text-red-600">Rejected: {r.rejectReason}</p>}</div>
            <div className="grid grid-cols-3 gap-1.5 mt-auto">
              <button onClick={() => setView(r)} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-gray-200 text-[11px] font-semibold"><Eye className="w-3.5 h-3.5" /> View</button>
              {r.status === 'PENDING' && manager && <><button onClick={() => setApproving(r)} className="flex items-center justify-center gap-1 h-8 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"><CheckCircle2 className="w-3.5 h-3.5" /> Approve</button>
                <button onClick={() => reject(r)} className="flex items-center justify-center gap-1 h-8 rounded-lg border border-red-200 text-red-600 text-[11px] font-semibold"><XCircle className="w-3.5 h-3.5" /> Reject</button></>}
            </div>
          </div>
        ))}</div>
      )}
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} />}
      {adding && <NewReturn onClose={() => setAdding(false)} onDone={(r) => { setAdding(false); setMsg({ tone: 'green', text: `${r.returnNo} sent for approval.` }); setStatus('PENDING'); again(); }} />}
      {approving && <ApproveReturn r={approving} onClose={() => setApproving(null)} onDone={(r) => { setApproving(null); setMsg({ tone: 'green', text: `${r.returnNo} approved; credit note ${r.creditNoteNo} issued and the items are back in stock.` }); again(); }} />}
      {view && <Dialog title={view.returnNo} subtitle={`${view.customerName} · invoice ${view.invoiceNo}`} onClose={() => setView(null)}>
        <table className="w-full text-xs"><thead><tr>{['Item', 'Barcode', 'Net Wt', 'Total'].map((h) => <th key={h} className="py-1 text-left text-[10px] uppercase text-gray-500">{h}</th>)}</tr></thead><tbody>{view.lines.map((l) => <tr key={l.id} className="border-t border-gray-50"><td className="py-1.5">{l.name}</td><td className="py-1.5 font-mono">{l.barcode}</td><td className="py-1.5 font-mono">{g3(l.netWt)}</td><td className="py-1.5 font-mono">{inr(l.total)}</td></tr>)}</tbody></table>
        <p className="text-xs text-gray-600">Reason: {view.reason}</p>
      </Dialog>}
    </div>
  );
}

// ── Credit Notes (GST) ───────────────────────────────────

function NoteWizard({ onClose, onDone }) {
  const [step, setStep] = useState(0);
  const [no, setNo] = useState('');
  const [inv, setInv] = useState(null);
  const [amt, setAmt] = useState({});
  const [kind, setKind] = useState('DISCOUNT');
  const [reason, setReason] = useState('');
  const [s, setS] = useState({ settlement: '', refundMethodId: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const find = async () => { setError(''); try { setInv((await api.get(`/sales/invoices/${encodeURIComponent(no.trim())}/credit`)).data); setAmt({}); setStep(1); } catch (e) { setError(errText(e, 'Invoice not found')); } };
  const lines = (inv?.lines || []).filter((l) => Number(amt[l.id]) > 0).map((l) => ({ ...l, credit: Number(amt[l.id]), gstOn: Math.round(Number(amt[l.id]) * l.gstRate) / 100 }));
  const taxable = lines.reduce((x, l) => x + l.credit, 0), gst = lines.reduce((x, l) => x + l.gstOn, 0);
  const toReview = () => {
    setError('');
    if (!lines.length) return setError('Enter the taxable value to credit on at least one line');
    const over = lines.find((l) => l.credit > l.creditable);
    if (over) return setError(`${over.barcode} can be credited at most ${inr(over.creditable)}`);
    if (!reason.trim()) return setError('Enter the reason');
    setStep(2);
  };
  const save = async () => { setError(''); setBusy(true); try { onDone((await api.post('/sales/credit-notes', { saleId: inv.id, kind, reason, ...s, lines: lines.map((l) => ({ saleLineId: l.id, taxable: l.credit })) })).data); } catch (e) { setError(errText(e, 'Could not issue the credit note')); setBusy(false); } };
  return (
    <div className="theme-dark bg-gray-900 min-h-[calc(100dvh-8rem)] p-4 sm:p-6 text-gray-100">
      <div className="max-w-4xl mx-auto space-y-4">
        <button onClick={onClose} className="flex items-center gap-1 text-sm text-gray-400 hover:text-white"><ArrowLeft className="w-4 h-4" /> Back to Credit Notes</button>
        <div className="flex items-center justify-between gap-2"><p className="text-sm text-gray-400">Issue a Section 34 GST credit note against an existing tax invoice. Returned goods go through Sales Return Approval instead.</p>
          <div className="flex items-center gap-1 text-[11px] font-bold">{['1. Validate', '2. Items & Tax', '3. Review'].map((l, i) => <span key={l} className="flex items-center gap-1">{i > 0 && <span className="text-gray-600">→</span>}<span className={`whitespace-nowrap rounded-full px-3 py-1 ${step === i ? 'bg-rose-600 text-white' : i < step ? 'bg-emerald-600 text-white' : 'bg-gray-700 text-gray-300'}`}>{l}</span></span>)}</div></div>
        {error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-200" role="alert">{error}</div>}
        <div className="rounded-2xl border border-gray-700 bg-gray-800 p-5">
          {step === 0 && <div className="flex gap-2"><input value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && find()} placeholder="Enter invoice number (e.g. 20KLSI2627000165)" className="flex-1 h-11 rounded-lg border border-gray-600 bg-gray-900 px-3 font-mono text-sm text-white placeholder-gray-500" aria-label="Invoice number" />
            <button onClick={find} disabled={!no.trim()} className="flex items-center gap-1.5 h-11 px-5 rounded-lg bg-rose-600 text-white text-sm font-semibold disabled:opacity-40"><Search className="w-4 h-4" /> Validate Invoice</button></div>}
          {step === 1 && inv && <div className="space-y-4">
            <p className="text-sm"><b className="font-mono">{inv.invoiceNo}</b> · {dmy(inv.date)} · <b>{inv.customerName}</b>{inv.customerGstin ? <span className="font-mono text-gray-400"> · {inv.customerGstin}</span> : ''} · {inr(inv.total)}</p>
            <table className="w-full text-xs"><thead className="text-gray-400"><tr>{['Item', 'Barcode', 'GST %', 'Invoice taxable', 'Already credited', 'Credit taxable ₹'].map((h) => <th key={h} className="py-2 text-left text-[10px] uppercase">{h}</th>)}</tr></thead>
              <tbody>{inv.lines.map((l) => <tr key={l.id} className="border-t border-gray-700"><td className="py-2">{l.name}</td><td className="py-2 font-mono">{l.barcode}</td><td className="py-2">{l.gstRate}%</td><td className="py-2 font-mono">{inr(l.taxable)}</td><td className="py-2 font-mono">{inr(l.credited)}</td>
                <td className="py-2">{l.pendingReturn ? <span className="text-amber-300">On {l.pendingReturn}</span> : <input value={amt[l.id] || ''} onChange={(e) => setAmt((a) => ({ ...a, [l.id]: e.target.value }))} disabled={l.creditable <= 0} inputMode="decimal" placeholder={l.creditable > 0 ? `up to ${l.creditable}` : 'Fully credited'} className="w-36 h-8 rounded-md border border-gray-600 bg-gray-900 px-2 text-right font-mono text-white disabled:opacity-40" aria-label={`Credit on ${l.barcode}`} />}</td></tr>)}</tbody></table>
            <div className="grid grid-cols-1 sm:grid-cols-[14rem_1fr] gap-3">
              <label className="block"><span className="block mb-1 text-[10px] font-bold uppercase text-gray-400">Type</span><select value={kind} onChange={(e) => setKind(e.target.value)} className="w-full h-10 rounded-lg border border-gray-600 bg-gray-900 px-2 text-sm"><option value="DISCOUNT">Discount</option><option value="RATE_DIFFERENCE">Rate difference</option><option value="OTHER">Other</option></select></label>
              <label className="block"><span className="block mb-1 text-[10px] font-bold uppercase text-gray-400">Reason *</span><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Post-sale loyalty discount" className="w-full h-10 rounded-lg border border-gray-600 bg-gray-900 px-3 text-sm" /></label>
            </div>
            <div className="flex items-center justify-between"><span className="text-sm text-gray-400">Taxable {inr(taxable)} · GST {inr(gst)} · <b className="text-white">Total {inr(taxable + gst)}</b></span>
              <span className="flex gap-2"><button onClick={() => setStep(0)} className="h-10 px-4 rounded-lg border border-gray-600 text-sm">Back</button><button onClick={toReview} className="h-10 px-5 rounded-lg bg-rose-600 text-sm font-semibold">Review</button></span></div>
          </div>}
          {step === 2 && inv && <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3 text-sm">{[['Taxable', taxable], ['GST reversed', gst], ['Credit note total', taxable + gst]].map(([l, v]) => <div key={l} className="rounded-xl bg-gray-900 p-3"><span className="block text-[10px] uppercase text-gray-400">{l}</span><b className="font-mono text-lg">{inr(v)}</b></div>)}</div>
            <div className="rounded-xl bg-white p-4 text-gray-900"><Settlement value={s} onChange={setS} canAccount={!!inv.customerId} due={inv.balance} /></div>
            <p className="text-[11px] text-gray-400">The credit note number comes from the Credit Note series of the branch's GSTIN. E-invoicing (IRN) is not connected, so the e-invoice status shows as not applicable.</p>
            <div className="flex justify-end gap-2"><button onClick={() => setStep(1)} className="h-10 px-4 rounded-lg border border-gray-600 text-sm">Back</button>
              <button onClick={save} disabled={busy || (s.settlement === 'REFUND' && !s.refundMethodId)} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-rose-600 text-sm font-semibold disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Issue Credit Note</button></div>
          </div>}
        </div>
      </div>
    </div>
  );
}

export function CreditNotesPage() {
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { api.get('/sales/credit-notes', { params: { kind: kind || undefined, search: search || undefined, page } }).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e, 'Could not load'))); }, [kind, search, page, reload]);
  // GSTR-1 table 9B (CDNR): credit notes issued to registered customers
  const cdnr = async () => {
    const { data: all } = await api.get('/sales/credit-notes', { params: { gstinOnly: 'true', status: 'APPROVED', export: 'true', limit: 5000 } });
    const rate = (n) => { const r = n.taxable ? ((n.cgst + n.sgst + n.igst) / n.taxable) * 100 : 0; return [0, 0.25, 3, 5, 12, 18, 28].reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a), 0); };
    const head = ['GSTIN/UIN of Recipient', 'Receiver Name', 'Note Number', 'Note Date', 'Note Type', 'Place Of Supply', 'Reverse Charge', 'Note Supply Type', 'Note Value', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount'];
    const rows = all.data.map((n) => [n.customerGstin, n.customerName, n.noteNo, new Date(n.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-'), 'C', n.placeOfSupply, 'N', 'Regular B2B', n.total.toFixed(2), '', rate(n), n.taxable.toFixed(2), '0']);
    const csv = [head, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `gstr1-cdnr-${today()}.csv`; a.click();
  };
  if (creating) return <NoteWizard onClose={() => setCreating(false)} onDone={(n) => { setCreating(false); setMsg({ text: `Credit note ${n.noteNo} issued for ${inr(n.total)}.`, note: n }); setReload((x) => x + 1); }} />;
  const s = data?.summary;
  const rows = data?.data || [];
  return (
    <div className="theme-dark bg-gray-900 min-h-[calc(100dvh-8rem)] p-4 sm:p-6 text-gray-100">
      <div className="max-w-7xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center gap-3"><span className="w-10 h-10 rounded-xl bg-rose-600/20 text-rose-400 flex items-center justify-center"><FileMinus className="w-5 h-5" /></span>
          <div className="mr-auto"><h1 className="text-lg font-bold text-white">Credit Notes (GST)</h1><p className="text-xs text-gray-400">Section 34 CGST Act credit note register with statutory numbering</p></div>
          <button onClick={() => setReload((x) => x + 1)} aria-label="Refresh" className="w-10 h-10 rounded-lg border border-gray-700 flex items-center justify-center text-gray-300"><RefreshCw className="w-4 h-4" /></button>
          <button onClick={cdnr} className="flex items-center gap-1.5 h-10 px-4 rounded-lg border border-gray-700 text-sm text-gray-200"><Download className="w-4 h-4" /> GSTR-1 CDNR Export</button>
          <button onClick={() => setCreating(true)} className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-rose-600 text-sm font-semibold text-white"><Plus className="w-4 h-4" /> New Credit Note</button></div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['Total Documents', s?.count ?? 0, 'text-white'], ['Total Credit Value', inr(s?.value ?? 0), 'text-rose-400'], ['Tax Reversed', inr(s?.taxReversed ?? 0), 'text-amber-400'], ['From Returns', s?.fromReturns ?? 0, 'text-sky-400']].map(([l, v, c]) => (
          <div key={l} className="rounded-xl border border-gray-700 bg-gray-800 p-4"><span className="block text-[10px] font-bold uppercase text-gray-400">{l}</span><span className={`text-2xl font-bold font-mono ${c}`}>{v}</span></div>))}</div>
        {msg && <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-200">{msg.text} <button onClick={() => printNote(msg.note)} className="underline font-semibold">Print</button></div>}
        {error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-200">{error}</div>}
        <div className="rounded-xl border border-gray-700 bg-gray-800 p-3 flex flex-wrap items-center gap-2">
          <div className="relative w-72"><Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search CN #, invoice #, customer…" className="w-full h-9 rounded-lg border border-gray-600 bg-gray-900 pl-9 pr-3 text-sm text-white placeholder-gray-500" aria-label="Search credit notes" /></div>
          <div className="ml-auto flex gap-1">{[['', 'All'], ['RETURN', 'Returns'], ['DISCOUNT', 'Discounts'], ['RATE_DIFFERENCE', 'Rate Diff.'], ['OTHER', 'Other']].map(([v, l]) => <button key={l} onClick={() => { setKind(v); setPage(1); }} aria-pressed={kind === v} className={`h-8 px-3 rounded-md text-[11px] font-bold uppercase ${kind === v ? 'bg-rose-600 text-white' : 'bg-gray-700 text-gray-300'}`}>{l}</button>)}</div>
        </div>
        <div className="rounded-xl border border-gray-700 bg-gray-800 overflow-x-auto">
          <table className="w-full text-xs"><thead className="text-gray-400 border-b border-gray-700"><tr>{['Credit Note #', 'Date', 'Original Invoice', 'Customer', 'Type', 'Branch', 'Taxable', 'Total (₹)', 'Status', 'E-Invoice', ''].map((h) => <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold uppercase">{h}</th>)}</tr></thead>
            <tbody>
              {!data && <tr><td colSpan={11} className="py-10 text-center text-gray-500">Loading…</td></tr>}
              {data && !rows.length && <tr><td colSpan={11} className="py-12 text-center text-gray-500">No credit notes yet.</td></tr>}
              {rows.map((n) => <tr key={n.id} className="border-b border-gray-700/60">
                <td className="px-3 py-3 font-mono font-bold text-rose-400">{n.noteNo}</td><td className="px-3 py-3">{dmy(n.date)}</td><td className="px-3 py-3 font-mono">{n.originalInvoiceNo}</td>
                <td className="px-3 py-3 font-semibold uppercase">{n.customerName}{n.customerGstin && <span className="block font-mono text-[10px] text-gray-400 normal-case">{n.customerGstin}</span>}</td><td className="px-3 py-3">{KIND[n.kind]}</td>
                <td className="px-3 py-3 max-w-[10rem] truncate text-gray-300">{n.branch}</td><td className="px-3 py-3 font-mono">{inr(n.taxable)}</td><td className="px-3 py-3 font-mono line-through decoration-rose-500/60">{inr(n.total)}</td>
                <td className="px-3 py-3"><span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">{n.status}</span></td><td className="px-3 py-3"><span className="rounded bg-gray-700 px-2 py-0.5 text-[10px] font-bold text-gray-300">NOT APPLICABLE</span></td>
                <td className="px-3 py-3"><button onClick={() => printNote(n)} aria-label={`Print ${n.noteNo}`} className="text-gray-300 hover:text-white"><Printer className="w-4 h-4" /></button></td></tr>)}
            </tbody></table>
          {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-700"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
        </div>
      </div>
    </div>
  );
}

// ── Delivery Challan ─────────────────────────────────────

const REASONS = { JOB_WORK: 'Job work', EXHIBITION: 'Exhibition', BRANCH_TRANSFER: 'Branch transfer', APPROVAL: 'Sent on approval', REPAIR: 'Repair', OTHER: 'Other' };
const MODES = { HAND: 'By hand', ROAD: 'Road', RAIL: 'Rail', AIR: 'Air', COURIER: 'Courier' };
function printChallan(c) {
  printHtml(c.challanNo, `<h1>DELIVERY CHALLAN</h1><div class="m">${esc(c.challanNo)} · ${esc(dmy(c.date))} · ${esc(c.branch)}${c.status === 'CANCELLED' ? ' · <b>CANCELLED</b>' : ''}</div>
    <div class="grid"><div class="box"><div class="m">Dispatch from</div>${esc(c.dispatchFrom || c.branchAddress || c.branch)}</div><div class="box"><div class="m">Dispatch to</div><b>${esc(c.partyName || 'Internal')}</b><div>${esc(c.dispatchTo || '')}</div></div></div>
    <div class="m">Reason: ${esc(c.reasonLabel)}${c.transportMode ? ` · Mode: ${esc(MODES[c.transportMode])}` : ''}${c.vehicleNo ? ` · Vehicle ${esc(c.vehicleNo)}` : ''}${c.transporter ? ` · ${esc(c.transporter)}` : ''}${c.transporterGstin ? ` (${esc(c.transporterGstin)})` : ''}</div>
    <table><thead><tr><th>#</th><th>Product</th><th>HSN</th><th class="r">Qty</th><th>Description</th></tr></thead><tbody>${c.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.name)}</td><td>${esc(i.hsn || '')}</td><td class="r">${i.qty}</td><td>${esc(i.description || '')}</td></tr>`).join('')}</tbody></table>
    <p class="m">Not a tax invoice. Goods sent for ${esc(c.reasonLabel.toLowerCase())}, not for sale.</p><br><br><div class="grid"><div>Prepared by ${esc(c.createdBy || '')}</div><div style="text-align:right">Receiver's signature</div></div>`);
}

function ChallanForm({ onBack, onSaved }) {
  const branches = useBranches();
  const { branchId: globalBranch } = useGlobalFilter();
  const [f, setF] = useState({ branchId: '', date: today(), reason: '', dispatchFrom: '', dispatchTo: '', transportMode: '', vehicleNo: '', transporter: '', transporterGstin: '' });
  const [party, setParty] = useState(null);
  const [items, setItems] = useState([]);
  const [pq, setPq] = useState('');
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!f.branchId && branches.length) setF((x) => ({ ...x, branchId: globalBranch && branches.some((b) => b.id === globalBranch) ? globalBranch : branches[0].id })); }, [branches, globalBranch, f.branchId]);
  useEffect(() => { const t = setTimeout(() => api.get('/products', { params: { search: pq.trim() || undefined, limit: 50 } }).then((r) => setProducts(r.data.data || [])).catch(() => setProducts([])), 250); return () => clearTimeout(t); }, [pq]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const add = (p) => setItems((list) => (list.some((i) => i.productId === p.id) ? list.map((i) => (i.productId === p.id ? { ...i, qty: String(Number(i.qty) + 1) } : i)) : [...list, { productId: p.id, name: p.name, hsn: p.hsnCode, qty: '1', description: '' }]));
  const setItem = (id, k, v) => setItems((list) => list.map((i) => (i.productId === id ? { ...i, [k]: v } : i)));
  const save = async () => {
    setError('');
    if (!f.reason) return setError('Choose the reason for movement');
    if (!items.length) return setError('Add products from the right panel');
    setBusy(true);
    try { const { data } = await api.post('/sales/challans', { ...f, customerId: party?.id || null, items }); printChallan(data); onSaved(data); } catch (e) { setError(errText(e, 'Could not save the challan')); setBusy(false); }
  };
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-gray-900 text-white flex items-center justify-center"><Truck className="w-5 h-5" /></span><div className="mr-auto"><h1 className="text-lg font-bold text-gray-900">Delivery Challan</h1><p className="text-xs text-gray-500">Goods transport challan for movement without a sale</p></div>
        <button onClick={onBack} className="h-9 px-4 rounded-lg border border-gray-200 bg-white text-xs font-semibold">Back to List</button></div>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_20rem] gap-4 items-start">
        <div className="space-y-4">
          <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block"><span className={LB}>Branch</span><select value={f.branchId} onChange={set('branchId')} className={IN}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label className="block"><span className={LB}>Challan Date</span><input type="date" value={f.date} max={today()} onChange={set('date')} className={IN} /></label>
            <label className="block"><span className={LB}>Reason for Movement *</span><select value={f.reason} onChange={set('reason')} className={IN}><option value="">Select reason</option>{Object.entries(REASONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <div className="sm:col-span-3"><span className={LB}>Party (optional)</span><CustomerPicker value={party} onPick={(c) => { setParty(c); if (c && !f.dispatchTo) setF((x) => ({ ...x, dispatchTo: [c.address, c.city, c.state, c.pincode].filter(Boolean).join(', ') })); }} placeholder="Walk-in / internal — or search a party" /></div>
            <label className="block sm:col-span-3 lg:col-span-1"><span className={LB}>Dispatch From</span><textarea value={f.dispatchFrom} onChange={set('dispatchFrom')} rows={2} placeholder="Address (defaults to the branch)" className={`${IN} h-auto py-2 resize-none`} /></label>
            <label className="block sm:col-span-3 lg:col-span-2"><span className={LB}>Dispatch To</span><textarea value={f.dispatchTo} onChange={set('dispatchTo')} rows={2} placeholder="Address" className={`${IN} h-auto py-2 resize-none`} /></label>
          </div>
          <div className="bg-white rounded-2xl shadow-soft p-4"><p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-gray-700"><Truck className="w-4 h-4" /> Transport Details</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="block"><span className={LB}>Mode</span><select value={f.transportMode} onChange={set('transportMode')} className={IN}><option value="">Select</option>{Object.entries(MODES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className="block"><span className={LB}>Vehicle No.</span><input value={f.vehicleNo} onChange={set('vehicleNo')} className={`${IN} uppercase`} /></label>
              <label className="block"><span className={LB}>Transporter</span><input value={f.transporter} onChange={set('transporter')} className={IN} /></label>
              <label className="block"><span className={LB}>Transporter GSTIN</span><input value={f.transporterGstin} onChange={(e) => setF((x) => ({ ...x, transporterGstin: e.target.value.toUpperCase() }))} maxLength={15} className={`${IN} font-mono`} /></label>
            </div></div>
          <div className="bg-white rounded-2xl shadow-soft overflow-hidden"><p className="flex items-center gap-1.5 px-4 py-3 text-xs font-bold text-gray-700 border-b border-gray-100"><Package className="w-4 h-4" /> Items</p>
            <table className="w-full text-xs"><thead className="bg-gray-50"><tr>{['Product', 'HSN', 'Qty', 'Description', ''].map((h) => <th key={h} className="px-3 py-2 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
              <tbody>{!items.length && <tr><td colSpan={5} className="py-8 text-center text-gray-400">Add products from the right panel</td></tr>}
                {items.map((i) => <tr key={i.productId} className="border-t border-gray-50"><td className="px-3 py-2 font-semibold">{i.name}</td><td className="px-3 py-2 font-mono">{i.hsn || '—'}</td>
                  <td className="px-3 py-2"><input value={i.qty} onChange={(e) => setItem(i.productId, 'qty', e.target.value.replace(/\D/g, ''))} inputMode="numeric" className="w-16 h-8 rounded-md border border-gray-200 px-2 text-right" aria-label={`Quantity of ${i.name}`} /></td>
                  <td className="px-3 py-2"><input value={i.description} onChange={(e) => setItem(i.productId, 'description', e.target.value)} className="w-full h-8 rounded-md border border-gray-200 px-2" aria-label={`Description of ${i.name}`} /></td>
                  <td className="px-3 py-2"><button onClick={() => setItems((l) => l.filter((x) => x.productId !== i.productId))} aria-label={`Remove ${i.name}`} className="text-red-400"><Trash2 className="w-4 h-4" /></button></td></tr>)}</tbody></table></div>
          <div className="flex justify-center"><button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-11 px-6 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} Save & Print</button></div>
        </div>
        <div className="bg-white rounded-2xl shadow-soft p-3 lg:sticky lg:top-4">
          <div className="relative mb-2"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search products…" className={`${IN} pl-9`} aria-label="Search products" /></div>
          <div className="max-h-[28rem] overflow-y-auto divide-y divide-gray-50">{products.map((p) => <button key={p.id} onClick={() => add(p)} className="w-full flex items-center justify-between px-2 py-2 text-left hover:bg-gray-50"><span><span className="block text-xs font-bold uppercase text-gray-800">{p.name}</span><span className="text-[10px] text-gray-400">HSN: {p.hsnCode || '—'}</span></span><Plus className="w-4 h-4 text-brand-500" /></button>)}
            {!products.length && <p className="px-2 py-4 text-xs text-gray-400">No products found</p>}</div>
        </div>
      </div>
    </div>
  );
}

export function DeliveryChallanPage() {
  const [form, setForm] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (!form) api.get('/sales/challans', { params: { page } }).then((r) => setData(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load') })); }, [page, reload, form]);
  const cancel = async (c) => { const why = window.prompt(`Why cancel ${c.challanNo}?`); if (why === null) return; try { await api.post(`/sales/challans/${c.id}/cancel`, { reason: why }); setReload((n) => n + 1); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not cancel') }); } };
  if (form) return <ChallanForm onBack={() => setForm(false)} onSaved={(c) => { setForm(false); setMsg({ tone: 'green', text: `Challan ${c.challanNo} saved.` }); }} />;
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-5xl mx-auto">
      <div className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-gray-900 text-white flex items-center justify-center"><Truck className="w-5 h-5" /></span><div className="mr-auto"><h1 className="text-lg font-bold text-gray-900">Delivery Challan</h1><p className="text-xs text-gray-500">Create and manage goods transport challans and transit registers</p></div>
        <button onClick={() => setForm(true)} className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-gray-900 text-white text-xs font-bold"><Plus className="w-4 h-4" /> New Challan</button></div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Challan No', 'Branch', 'Date', 'Party', 'Reason', 'Items', 'Status', 'Actions'].map((h) => <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={8} className="py-10 text-center text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={8} className="py-14 text-center"><Truck className="w-7 h-7 mx-auto mb-2 text-gray-300" /><p className="font-semibold text-gray-800">No challans found</p><p className="text-gray-400">Create delivery challans for goods transfer, exhibition transport or job work movement.</p>
              <button onClick={() => setForm(true)} className="mt-3 inline-flex items-center gap-1 h-9 px-4 rounded-lg bg-gray-900 text-white font-semibold"><Plus className="w-3.5 h-3.5" /> Create Challan</button></td></tr>}
            {rows.map((c) => <tr key={c.id} className={`border-b border-gray-50 ${c.status === 'CANCELLED' ? 'opacity-60' : ''}`}><td className="px-3 py-2.5 font-mono font-bold">{c.challanNo}</td><td className="px-3 py-2.5 max-w-[10rem] truncate">{c.branch}</td><td className="px-3 py-2.5">{dmy(c.date)}</td>
              <td className="px-3 py-2.5">{c.partyName || <i className="text-gray-400">Internal</i>}</td><td className="px-3 py-2.5">{c.reasonLabel}</td><td className="px-3 py-2.5">{c.itemCount}</td>
              <td className="px-3 py-2.5"><Tag tone={c.status === 'ISSUED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'}>{c.status}</Tag></td>
              <td className="px-3 py-2.5"><span className="flex gap-1.5"><button onClick={() => printChallan(c)} aria-label={`Print ${c.challanNo}`} className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center"><Printer className="w-3.5 h-3.5" /></button>
                {c.status === 'ISSUED' && <button onClick={() => cancel(c)} aria-label={`Cancel ${c.challanNo}`} className="w-8 h-8 rounded-lg border border-red-200 text-red-500 flex items-center justify-center"><XCircle className="w-3.5 h-3.5" /></button>}</span></td></tr>)}
          </tbody></table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>
    </div>
  );
}
