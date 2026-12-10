import { useState, useEffect, useRef } from 'react';
import { User, X, Search, Plus, Check, ArrowLeft, ArrowRight, Info, Clock, Loader2, ShieldCheck, Maximize2, Minimize2 } from 'lucide-react';
import api from '../../services/api.js';
import { Alert } from '../finance/financeUi.jsx';
import { errText, IN, LB, inr, g3 } from '../inventory/skuKit.jsx';

export const STATES = ['ANDAMAN AND NICOBAR ISLANDS', 'ANDHRA PRADESH', 'ARUNACHAL PRADESH', 'ASSAM', 'BIHAR', 'CHANDIGARH', 'CHHATTISGARH', 'DADRA AND NAGAR HAVELI AND DAMAN AND DIU',
  'DELHI', 'GOA', 'GUJARAT', 'HARYANA', 'HIMACHAL PRADESH', 'JAMMU AND KASHMIR', 'JHARKHAND', 'KARNATAKA', 'KERALA', 'LADAKH', 'LAKSHADWEEP', 'MADHYA PRADESH', 'MAHARASHTRA', 'MANIPUR',
  'MEGHALAYA', 'MIZORAM', 'NAGALAND', 'ODISHA', 'PUDUCHERRY', 'PUNJAB', 'RAJASTHAN', 'SIKKIM', 'TAMIL NADU', 'TELANGANA', 'TRIPURA', 'UTTAR PRADESH', 'UTTARAKHAND', 'WEST BENGAL'];
export const TITLES = ['Mr', 'Ms', 'Mrs', 'Dr', 'M/s'];

export const Tag = ({ children, tone = 'bg-gray-50 text-gray-600 border-gray-200' }) => <span className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${tone}`}>{children}</span>;
export const STATUS_TONE = { ESTIMATE: 'bg-amber-50 text-amber-700 border-amber-200', PENDING: 'bg-sky-50 text-sky-700 border-sky-200', INVOICED: 'bg-emerald-50 text-emerald-700 border-emerald-200', CANCELLED: 'bg-red-50 text-red-600 border-red-200' };
export const STATUS_LABEL = { ESTIMATE: 'Estimate', PENDING: 'At Cash Counter', INVOICED: 'Completed', CANCELLED: 'Cancelled' };
export const time = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');

export function useList(url, params) {
  const [rows, setRows] = useState([]);
  const key = JSON.stringify(params || {});
  // url null: nothing to load
  useEffect(() => { if (!url) { setRows([]); return; } api.get(url, { params: JSON.parse(key) }).then((r) => setRows(Array.isArray(r.data) ? r.data : r.data.data || [])).catch(() => setRows([])); }, [url, key]);
  return rows;
}

/** Type-ahead customer search (name, phone, GSTIN) with "+ New" */
/** type: limit the search to B2C or B2B parties */
export function CustomerPicker({ value, onPick, onNew, type, placeholder = 'Search party by name, phone or GSTIN…' }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => { setBusy(true); api.get('/sales/customers', { params: { search: q.trim() || undefined, type: type || undefined, limit: 12 } }).then((r) => setRows(r.data.data)).catch(() => setRows([])).finally(() => setBusy(false)); }, 250);
    return () => clearTimeout(t);
  }, [q, open, type]);
  useEffect(() => { const h = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  if (value) {
    return (
      <div className="flex items-center gap-2 h-10 px-3 rounded-lg border border-brand-200 bg-brand-50/50">
        <User className="w-4 h-4 text-brand-500" /><span className="flex-1 min-w-0 truncate text-sm font-semibold text-gray-900">{value.name} <span className="font-normal text-gray-500">· {value.phone}</span>{value.gstin && <span className="ml-1 font-mono text-[10px] text-emerald-700">{value.gstin}</span>}</span>
        <button onClick={() => onPick(null)} aria-label="Remove customer" className="text-gray-400 hover:text-gray-700"><X className="w-4 h-4" /></button>
      </div>
    );
  }
  return (
    <div className="relative" ref={box}>
      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={placeholder} className={`${IN} pl-9`} aria-label="Party account" />
      {open && (
        <div className="absolute z-30 mt-1 w-full max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-xl">
          {busy && <p className="px-3 py-2 text-xs text-gray-400">Searching…</p>}
          {!busy && !rows.length && <p className="px-3 py-2 text-xs text-gray-400">No customer found</p>}
          {rows.map((c) => (
            <button key={c.id} onClick={() => { onPick(c); setOpen(false); setQ(''); }} className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-gray-50">
              <span className="min-w-0"><span className="block text-sm font-semibold text-gray-900 truncate">{c.title ? `${c.title} ` : ''}{c.name}</span><span className="block text-[11px] text-gray-500">{c.phone}{c.city ? ` · ${c.city}` : ''}</span></span>
              <Tag tone={c.partyType === 'B2B' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : undefined}>{c.partyType}</Tag>
            </button>
          ))}
          {onNew && <button onClick={() => { setOpen(false); onNew(q); }} className="w-full flex items-center gap-1.5 px-3 py-2 border-t border-gray-100 text-xs font-bold text-brand-600 hover:bg-brand-50"><Plus className="w-3.5 h-3.5" /> New customer{q ? ` “${q}”` : ''}</button>}
        </div>
      )}
    </div>
  );
}

const EMPTY = { title: '', name: '', phone: '', partyType: 'B2C', email: '', gstin: '', address: '', pincode: '', city: '', district: '', state: '', area: '', dateOfBirth: '', anniversary: '', pan: '', notes: '' };
const STEPS = [['Basic & Address', User], ['Additional', Info], ['Timeline', Clock]];

/** Add / edit customer in three steps. onSaved(customer) gets the saved record. */
export function CustomerWizard({ customer, initialName = '', partyType, onClose, onSaved }) {
  const [f, setF] = useState(() => ({ ...EMPTY, ...(customer ? Object.fromEntries(Object.entries(customer).filter(([k]) => k in EMPTY).map(([k, v]) => [k, v ?? ''])) : {}), ...(customer ? {} : /^\d[\d\s+-]*$/.test(initialName) ? { phone: initialName } : { name: initialName }), ...(customer || !partyType ? {} : { partyType }) }));
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [gst, setGst] = useState(null);
  const [busy, setBusy] = useState(false);
  const [wide, setWide] = useState(false);
  const [history, setHistory] = useState(null);
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: ['gstin', 'pan', 'state'].includes(k) ? v.toUpperCase() : v })); setError(''); };
  useEffect(() => { if (customer?.id && step === 2 && !history) api.get(`/sales/customers/${customer.id}`).then((r) => setHistory(r.data.sales)).catch(() => setHistory([])); }, [customer, step, history]);
  const verify = async () => {
    setGst(null); setError('');
    try {
      const { data } = await api.get(`/sales/customers/gstin/${encodeURIComponent(f.gstin.trim())}`);
      if (!data.valid) return setError(data.error);
      setGst(data);
      setF((x) => ({ ...x, gstin: data.gstin, state: data.state, pan: data.pan, partyType: 'B2B' }));
    } catch (e) { setError(errText(e, 'Could not check the GSTIN')); }
  };
  const check = () => {
    if (!f.name.trim()) return 'Enter the customer name';
    if (!/^\d{10}$/.test(f.phone.replace(/[\s()-]/g, '').replace(/^(\+91|0091)/, '').replace(/^0(?=\d{10}$)/, ''))) return 'Phone must be a 10-digit number';
    if (f.partyType === 'B2B' && !f.gstin) return 'A B2B customer needs a GSTIN';
    if (f.pincode && !/^\d{6}$/.test(f.pincode)) return 'Pincode must be 6 digits';
    return '';
  };
  const next = () => { const e = check(); if (e) return setError(e); setError(''); setStep((s) => s + 1); };
  const save = async () => {
    const e = check(); if (e) { setStep(0); return setError(e); }
    setBusy(true); setError('');
    try { const { data } = customer?.id ? await api.put(`/sales/customers/${customer.id}`, f) : await api.post('/sales/customers', f); onSaved(data); }
    catch (err) { setError(errText(err, 'Could not save the customer')); setBusy(false); }
  };
  const field = (k, label, props = {}) => <label className={`block ${props.span || ''}`}><span className={LB}>{label}</span><input value={f[k]} onChange={set(k)} className={`${IN} ${props.mono ? 'font-mono' : ''}`} {...props.input} /></label>;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-5xl' : 'max-w-2xl'} max-h-[94vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={customer?.id ? 'Edit customer' : 'Add customer'}>
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <div className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-brand-500 text-white flex items-center justify-center"><User className="w-5 h-5" /></span>
            <div><h2 className="text-lg font-bold text-gray-900">{customer?.id ? 'Edit Customer' : 'Add Customer'}</h2><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Step {step + 1} of 3</p></div></div>
          <div className="flex gap-1.5"><button onClick={() => setWide((w) => !w)} aria-label={wide ? 'Smaller' : 'Wider'} className="w-9 h-9 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500">{wide ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
            <button onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500"><X className="w-4 h-4" /></button></div>
        </div>
        <div className="mx-6 mb-2 grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1">
          {STEPS.map(([l, I], i) => <button key={l} onClick={() => (i <= step || !check() ? setStep(i) : setError(check()))} aria-current={step === i ? 'step' : undefined} className={`flex items-center justify-center gap-1.5 h-9 rounded-lg text-xs font-semibold ${step === i ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`}><I className="w-3.5 h-3.5" /> {l}</button>)}
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {error && <Alert>{error}</Alert>}
          {step === 0 && <>
            <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-3">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-600">GST Number Lookup</p>
              <div className="flex gap-2"><input value={f.gstin} onChange={(e) => { set('gstin')(e); setGst(null); }} maxLength={15} placeholder="ENTER 15-DIGIT GSTIN" className={`${IN} font-mono`} aria-label="GSTIN" />
                <button onClick={verify} disabled={f.gstin.trim().length !== 15} className="h-10 px-5 rounded-lg bg-brand-500 text-white text-xs font-bold disabled:opacity-40">Verify</button></div>
              {gst && <p className="mt-1.5 text-[11px] text-emerald-700"><ShieldCheck className="inline w-3.5 h-3.5" /> Valid GSTIN · {gst.state} · PAN {gst.pan}{gst.existing ? <span className="text-amber-700"> · already saved for {gst.existing.name}</span> : ''}. This is an offline check of the format and check digit, not a GST portal lookup.</p>}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 border-b border-gray-100 pb-1">1. Basic Details</p>
                <label className="block"><span className={LB}>Business / Customer Name *</span>
                  <div className="flex"><select value={f.title} onChange={set('title')} className="h-10 rounded-l-lg border border-r-0 border-gray-200 bg-gray-50 px-2 text-sm" aria-label="Title"><option value="">Select</option>{TITLES.map((t) => <option key={t}>{t}</option>)}</select>
                    <input value={f.name} onChange={set('name')} placeholder="Enter name" className={`${IN} rounded-l-none`} aria-label="Name" /></div></label>
                <div className="grid grid-cols-2 gap-3">
                  {field('phone', 'Phone *', { input: { inputMode: 'tel', placeholder: '10-digit number' } })}
                  <label className="block"><span className={LB}>Party Type</span><select value={f.partyType} onChange={set('partyType')} className={IN}><option value="B2C">B2C (Consumer)</option><option value="B2B">B2B (Business)</option></select></label>
                </div>
                {field('email', 'Email (optional)', { input: { type: 'email', placeholder: 'customer@email.com' } })}
              </div>
              <div className="space-y-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 border-b border-gray-100 pb-1">2. Address & State</p>
                <label className="block"><span className={LB}>Permanent Address</span><textarea value={f.address} onChange={set('address')} rows={3} placeholder="Enter full address…" className={`${IN} h-auto py-2 resize-none`} /></label>
                <div className="grid grid-cols-2 gap-3">
                  {field('pincode', 'Pincode', { input: { inputMode: 'numeric', maxLength: 6, placeholder: '6-digit code' } })}
                  {field('city', 'City', { input: { placeholder: 'e.g. Kozhikode' } })}
                  {field('district', 'District', { input: { placeholder: 'e.g. Kozhikode' } })}
                  <label className="block"><span className={LB}>State</span><select value={f.state} onChange={set('state')} disabled={!!gst || !!(customer?.gstin && f.gstin === customer.gstin)} className={IN}><option value="">Select State</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
                </div>
                {field('area', 'Area / Locality', { input: { placeholder: 'e.g. Calicut Beach' } })}
              </div>
            </div>
          </>}
          {step === 1 && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {field('dateOfBirth', 'Date of Birth', { input: { type: 'date' } })}{field('anniversary', 'Wedding Anniversary', { input: { type: 'date' } })}
            {field('pan', 'PAN', { mono: true, input: { maxLength: 10, placeholder: 'ABCDE1234F', disabled: !!f.gstin } })}
            <label className="block sm:col-span-2"><span className={LB}>Notes</span><textarea value={f.notes} onChange={set('notes')} rows={3} className={`${IN} h-auto py-2 resize-none`} placeholder="Preferences, sizes, family details…" /></label>
          </div>}
          {step === 2 && (!customer?.id ? <p className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">The purchase timeline appears here after the customer's first bill.</p>
            : !history ? <p className="text-sm text-gray-400">Loading…</p> : !history.length ? <p className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">No bills yet.</p> : (
              <ol className="space-y-2">{history.map((s) => <li key={s.id} className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2 text-xs"><span><b className="font-mono">{s.invoiceNo || s.estimateNo}</b> · {s.date}</span><span className="flex items-center gap-2"><Tag tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Tag><b>{inr(s.total)}</b></span></li>)}</ol>))}
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-gray-100">
          {step === 0 ? <button onClick={onClose} className="h-10 px-3 text-sm text-gray-600">Cancel</button> : <button onClick={() => setStep((s) => s - 1)} className="flex items-center gap-1 h-10 px-3 text-sm text-gray-600"><ArrowLeft className="w-4 h-4" /> Back</button>}
          <div className="flex gap-2">
            {(customer?.id || step === 2) && <button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-brand-500 text-white text-sm font-semibold disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {customer?.id ? 'Save Changes' : 'Save Customer'}</button>}
            {step < 2 && <button onClick={next} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-gray-900 text-white text-sm font-semibold">Continue <ArrowRight className="w-4 h-4" /></button>}
          </div>
        </div>
      </div>
    </div>
  );
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n2 = (v) => (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Print templates from Master → System Configuration → Invoice Settings (read once per page load)
export const INVOICE_DEFAULTS = {
  'invoice.sales': { showLogo: true, headerTitle: 'TAX INVOICE', footerText: 'Thank you for your business!', terms: 'Goods once sold will not be taken back.', pageSize: 'A4', accentColor: '#10b981' },
  'invoice.creditNote': { showLogo: true, headerTitle: 'CREDIT NOTE', footerText: 'Thank you for your business!', terms: 'Issued under Section 34 of the CGST Act.', pageSize: 'A4', accentColor: '#e11d48' },
};
const cache = {};
export function invoiceSettings(key) {
  if (!cache[key]) cache[key] = api.get(`/sysconfig/settings/${key}`).then((r) => r.data).catch(() => { delete cache[key]; return INVOICE_DEFAULTS[key]; });
  return cache[key];
}
export const forgetInvoiceSettings = () => { for (const k of Object.keys(cache)) delete cache[k]; };
const PAGE_CSS = { A4: '@page{size:A4;margin:10mm}', A5: '@page{size:A5;margin:8mm} body{font-size:10px}', THERMAL_80: '@page{size:80mm auto;margin:3mm} body{width:74mm;font-size:9px;margin:0}' };
export const logoTag = (logo, show) => (show && typeof logo === 'string' && logo.startsWith('data:image/') ? `<img src="${esc(logo)}" alt="" style="max-height:56px;max-width:140px;object-fit:contain">` : '');
/**
 * Opens the print window at once (pop-up blockers allow that only straight after a click), then writes the page
 * when the template settings have loaded. build(cfg) returns the body HTML.
 */
export function printWithTemplate(key, title, build) {
  const w = window.open('', '_blank', 'width=1000,height=800');
  if (!w) return alert('Allow pop-ups to print');
  w.document.write('<p style="font:13px system-ui;margin:24px">Preparing…</p>');
  invoiceSettings(key).then((cfg) => {
    const c = { ...INVOICE_DEFAULTS[key], ...cfg };
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      body{font:12px system-ui,Arial,sans-serif;color:#111;margin:24px} h1{font-size:18px;margin:0} .accent{color:${c.accentColor}} .bar{height:4px;background:${c.accentColor};margin:-24px -24px 16px}
      .m{color:#666;font-size:10px} table{border-collapse:collapse;width:100%} .items th,.items td{border:1px solid #ddd;padding:4px 6px;text-align:left} .items th{background:#f6f6f6;font-size:10px;text-transform:uppercase}
      .r{text-align:right} .head{display:flex;justify-content:space-between;gap:24px;margin-bottom:12px} .box{border:1px solid #ddd;border-radius:6px;padding:8px;flex:1}
      .sum{width:320px;margin-left:auto;margin-top:8px} .sum td{padding:3px 6px} .tot td{font-weight:700;font-size:14px;border-top:2px solid ${c.accentColor}}
      .terms{margin-top:18px;text-align:center} .terms b{color:${c.accentColor}} .narrow .wide{display:none} ${PAGE_CSS[c.pageSize] || ''}</style></head>
      <body class="${c.pageSize === 'THERMAL_80' ? 'narrow' : ''}"><div class="bar"></div>${build(c)}
      ${c.terms ? `<div class="terms"><b>Terms &amp; Conditions</b><div class="m">${esc(c.terms).replace(/\n/g, '<br>')}</div></div>` : ''}${c.footerText ? `<p class="terms m">${esc(c.footerText)}</p>` : ''}
      <script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  });
}

/** Prints a tax invoice (or an estimate slip when the bill is not invoiced yet) with the Sales Invoice template */
export function printBill(s) {
  const invoice = s.status === 'INVOICED';
  const seller = s.seller || {};
  const rows = s.lines.map((l, i) => `<tr><td class="wide">${i + 1}</td><td>${esc(l.name)}<div class="m">${esc(l.barcode)}${l.priceSpec ? ` · MC ${esc(l.priceSpec)}` : ''}</div></td><td class="wide">${esc(l.hsn || '')}</td><td class="r wide">${g3(l.grossWt)}</td><td class="r">${g3(l.netWt)}</td>
    <td class="r wide">${l.mrp ? 'MRP' : n2(l.rate)}</td><td class="r wide">${n2(l.metalValue)}</td><td class="r wide">${n2(l.making)}</td><td class="r wide">${n2(l.stoneValue + l.hmCharge)}</td><td class="r wide">${n2(l.discount)}</td><td class="r wide">${n2(l.taxable)}</td><td class="r wide">${n2(l.gst)}</td><td class="r">${n2(l.total)}</td></tr>`).join('');
  const tax = s.igst ? `<tr><td>IGST 3%</td><td class="r">${n2(s.igst)}</td></tr>` : `<tr><td>CGST 1.5%</td><td class="r">${n2(s.cgst)}</td></tr><tr><td>SGST 1.5%</td><td class="r">${n2(s.sgst)}</td></tr>`;
  const pays = (s.payments || []).map((p) => `<tr><td>${esc(p.label)}${p.reference ? ` (${esc(p.reference)})` : ''}</td><td class="r">${n2(p.amount)}</td></tr>`).join('');
  printWithTemplate('invoice.sales', s.invoiceNo || s.estimateNo, (c) => `
    <div class="head"><div>${logoTag(seller.logo, c.showLogo)}<h1>${esc(seller.tradeName || seller.company || seller.branch || '')}</h1><div>${esc(seller.legalName || '')}</div><div class="m">${esc(seller.address || '')}</div>
      <div class="m">${seller.gstin ? `GSTIN ${esc(seller.gstin)} · ` : ''}${esc(seller.state || '')}${seller.stateCode ? ` (${esc(seller.stateCode)})` : ''}${seller.phone ? ` · ${esc(seller.phone)}` : ''}</div></div>
      <div style="text-align:right"><h1 class="accent">${esc(invoice ? c.headerTitle : 'ESTIMATE')}</h1><div><b>${esc(invoice ? s.invoiceNo : s.estimateNo)}</b></div><div class="m">Date ${esc(s.date)}${invoice ? ` · Est. ${esc(s.estimateNo)}` : ''}</div><div class="m">Branch ${esc(s.branch)}</div></div></div>
    <div class="head"><div class="box"><div class="m">Billed to</div><b>${esc(s.customerName)}</b>${s.customerPhone ? `<div>${esc(s.customerPhone)}</div>` : ''}${s.customerGstin ? `<div>GSTIN ${esc(s.customerGstin)}</div>` : ''}<div class="m">Place of supply: ${esc(s.placeOfSupply)}</div></div>
      ${s.deliveryAddress ? `<div class="box"><div class="m">Deliver to</div>${esc(s.deliveryAddress)}</div>` : ''}<div class="box wide"><div class="m">Salesman</div>${esc(s.salesman || '—')}</div></div>
    <table class="items"><thead><tr><th class="wide">#</th><th>Item</th><th class="wide">HSN</th><th class="r wide">Gross g</th><th class="r">Net g</th><th class="r wide">Rate/g</th><th class="r wide">Metal</th><th class="r wide">Making</th><th class="r wide">Stone+HM</th><th class="r wide">Disc.</th><th class="r wide">Taxable</th><th class="r wide">GST</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
    <table class="sum"><tr><td>Taxable value</td><td class="r">${n2(s.taxable)}</td></tr>${tax}<tr><td>Round off</td><td class="r">${n2(s.roundOff)}</td></tr><tr class="tot"><td>Total ₹</td><td class="r">${n2(s.total)}</td></tr>${pays}${s.balance ? `<tr><td><b>Balance due</b>${s.dueDate ? ` by ${esc(s.dueDate)}` : ''}</td><td class="r"><b>${n2(s.balance)}</b></td></tr>` : ''}</table>
    ${invoice ? '' : '<p class="m">This is an estimate, not a tax invoice.</p>'}`);
}
