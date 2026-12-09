import { useState, useEffect, useMemo, useCallback, Fragment } from 'react';
import {
  ShoppingBag, RotateCcw, Plus, History, RefreshCw, Maximize2, Minimize2, Trash2, Save, Search, ChevronDown, ChevronRight, X, Receipt, Layers, Link2,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert, useFinanceMeta, useAccounts, useFullscreen, today, fmtDate, INPUT, LABEL } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { StatusChip, useLookups, money, g3, num } from './ProcurementPages.jsx';
import { Scanner, Picker, PieceRow } from './StockPages.jsx';

// ── Valuation (same rules as the server, which has the final say) ──

const ri = (v, f) => Math.round(num(v) * f);           // typed value → integer (milli / paise)
const div = (a, b) => Math.round(a / b);
/** net, pure, metal, making, taxable and GST for one line; weights in mg, money in paise */
function calc(l, { touchwise, purchaseType, taxFree }) {
  const qty = Math.max(0, Math.floor(num(l.qty)));
  const gross = ri(l.grossWt, 1000), stone = ri(l.stoneWt, 1000), other = ri(l.otherWt, 1000);
  const net = gross - stone - other;
  const touch = ri(l.touch, 1000);
  const pure = div(net * touch, 100000);
  const rate = ri(l.rate, 100);
  const metal = purchaseType === 'UNFIX' ? 0 : div(rate * (touchwise ? pure : net), 1000);
  const making = div(metal * ri(l.mkPct, 100), 10000) + div(ri(l.mkPerG, 100) * net, 1000) + qty * ri(l.pcRate, 100);
  const stoneValue = ri(l.stoneValue, 100);
  const taxable = metal + making + stoneValue;
  const tax = taxFree ? 0 : div(taxable * Math.round(num(l.gstRate ?? 3) * 100), 10000);
  return { qty, gross, stone, other, net, pure, metal, making, stoneValue, taxable, tax };
}
/** "22K" → 91.667, "916" → 91.6, "999" → 99.9 */
export function touchFromPurity(name = '') {
  const k = /(\d+(?:\.\d+)?)\s*K/i.exec(name);
  if (k) return String(Math.round((Number(k[1]) / 24) * 100000) / 1000);
  const f = /\b(\d{3})\b/.exec(name);
  return f ? String(Number(f[1]) / 10) : '';
}

const CFG = {
  'WHOLESALE:PURCHASE': { title: 'Wholesale Purchase Entry', badge: 'B2B Purchase', icon: ShoppingBag, subtitle: 'Manage wholesale inventory purchase entries, invoice calculations, and supplier bills' },
  'WHOLESALE:RETURN': { title: 'Wholesale Purchase Return', badge: 'Debit Note', icon: RotateCcw, subtitle: 'Manage wholesale purchase returns, debit notes, and supplier refunds' },
  'RETAIL:PURCHASE': { title: 'Retail Purchase Entry', badge: 'B2C Purchase', icon: ShoppingBag, subtitle: 'Inward stock and valuation entry from suppliers' },
  'RETAIL:RETURN': { title: 'Retail Purchase Return', badge: 'B2C Return', icon: RotateCcw, subtitle: 'Manage retail jewellery returns to suppliers, debit notes, and inventory sync' },
};
const W = (v) => `${g3(v / 1000)}`;
const M = (p) => money(p / 100);

export const WholesalePurchasePage = () => <BillScreen kind="WHOLESALE" direction="PURCHASE" />;
export const WholesaleReturnPage = () => <BillScreen kind="WHOLESALE" direction="RETURN" />;
export const RetailPurchasePage = () => <BillScreen kind="RETAIL" direction="PURCHASE" />;
export const RetailReturnPage = () => <BillScreen kind="RETAIL" direction="RETURN" />;

function BillScreen({ kind, direction }) {
  const cfg = CFG[`${kind}:${direction}`];
  const [tab, setTab] = useState('entry');
  const [count, setCount] = useState(0);
  const [reload, setReload] = useState(0);
  const [formKey, setFormKey] = useState(0);
  const [estimate, setEstimate] = useState(0);
  const [full, toggleFull] = useFullscreen();
  const isReturn = direction === 'RETURN';
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center"><cfg.icon className="w-5 h-5 text-white" /></div>
          <div>
            <div className="flex items-center gap-2 flex-wrap"><h1>{cfg.title}</h1><span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">{cfg.badge}</span></div>
            <p className="text-xs text-gray-500 mt-0.5">{cfg.subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">
            <button onClick={() => { setTab('entry'); }} className={`flex items-center gap-1.5 h-8 px-4 rounded-full text-xs font-bold ${tab === 'entry' ? 'bg-gray-900 text-white' : 'text-gray-600'}`}><Plus className="w-3.5 h-3.5" /> {isReturn ? 'NEW RETURN' : 'NEW ENTRY'}</button>
            <button onClick={() => setTab('history')} className={`flex items-center gap-1.5 h-8 px-4 rounded-full text-xs font-bold ${tab === 'history' ? 'bg-gray-900 text-white' : 'text-gray-600'}`}><History className="w-3.5 h-3.5" /> HISTORY <span className="rounded-full bg-gray-100 text-gray-600 px-1.5 text-[10px]">{count}</span></button>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-right">
            <p className="text-[9px] font-bold uppercase text-gray-400">{isReturn ? 'Grand Refund' : 'Estimate Total'}</p>
            <p className={`text-sm font-bold font-mono ${isReturn ? 'text-red-600' : 'text-gray-900'}`}>{M(estimate)}</p>
          </div>
          <button onClick={() => { setReload((n) => n + 1); }} title="Refresh" className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500"><RefreshCw className="w-4 h-4" /></button>
          <button onClick={toggleFull} title="Full screen" className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500">{full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
        </div>
      </div>
      {tab === 'entry'
        ? <BillForm key={formKey} kind={kind} direction={direction} onTotal={setEstimate} onSaved={() => { setReload((n) => n + 1); setFormKey((n) => n + 1); }} />
        : <BillHistory kind={kind} direction={direction} reload={reload} onCount={setCount} />}
      {tab === 'entry' && <CountLoader kind={kind} direction={direction} reload={reload} onCount={setCount} />}
    </div>
  );
}
function CountLoader({ kind, direction, reload, onCount }) {
  useEffect(() => { api.get('/inventory/purchase-bills', { params: { kind, direction, limit: 1 } }).then((r) => onCount(r.data.all)).catch(() => {}); }, [kind, direction, reload, onCount]);
  return null;
}

let key = 0;
const blankLine = (o = {}) => ({ key: ++key, qty: '1', grossWt: '', stoneWt: '', otherWt: '', touch: '', rate: '', rateTyped: false, mkPct: '', mkPerG: '', pcRate: '', stoneValue: '', gstRate: '3', hsn: '', ...o });
const Toggle = ({ label, on, onChange }) => (
  <label className="flex items-center gap-2 text-[11px] font-bold uppercase text-gray-500 cursor-pointer select-none">
    {label}
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`relative w-9 h-5 rounded-full transition-colors ${on ? 'bg-brand-600' : 'bg-gray-200'}`}>
      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  </label>
);

function BillForm({ kind, direction, onTotal, onSaved }) {
  const isReturn = direction === 'RETURN';
  const meta = useFinanceMeta();
  const lookups = useLookups();
  const ledgers = useAccounts('PURCHASE_ACCOUNTS,DIRECT_EXPENSES');
  const cash = useAccounts('CASH_IN_HAND');
  const bank = useAccounts('BANK_ACCOUNTS');
  const [h, setH] = useState({ supplierId: '', branchId: '', date: today(), invoiceNo: '', invoiceDate: '', purchaseType: 'FIX', paymentMethod: 'CREDIT', paymentAccountId: '',
    ledgerAccountId: '', touchwise: false, taxFree: false, globalRate: '', prnId: '', originalBillId: '', remarks: '' });
  const [lines, setLines] = useState([]);
  const [charges, setCharges] = useState([]);
  const [chargesOpen, setChargesOpen] = useState(false);
  const [picker, setPicker] = useState(null);
  const [prns, setPrns] = useState([]);
  const [originals, setOriginals] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setH((s) => ({ ...s, [k]: v }));
  useEffect(() => { if (!h.branchId && meta.branches.length) set('branchId', meta.branches[0].id); }, [meta.branches]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (kind === 'RETAIL' && !isReturn) api.get('/inventory/purchase-receipts', { params: { status: 'PENDING', limit: 100 } }).then((r) => setPrns(r.data.data || [])).catch(() => {});
  }, [kind, isReturn]);
  useEffect(() => {
    if (!isReturn || !h.supplierId) return setOriginals([]);
    api.get('/inventory/purchase-bills', { params: { kind, direction: 'PURCHASE', status: 'POSTED', supplierId: h.supplierId, limit: 100 } }).then((r) => setOriginals(r.data.data || [])).catch(() => setOriginals([]));
  }, [isReturn, kind, h.supplierId]);

  // 995 (pure) rate: the global rate without 3% GST, unless tax free
  const rate995 = num(h.globalRate) ? Math.round((h.taxFree ? num(h.globalRate) : num(h.globalRate) / 1.03) * 100) / 100 : 0;
  const defaultRate = useCallback((touch) => (rate995 ? String(h.touchwise ? rate995 : Math.round(rate995 * num(touch)) / 100) : ''), [rate995, h.touchwise]);
  // Lines with a rate not typed by hand follow the global rate
  useEffect(() => { setLines((ls) => ls.map((l) => (l.rateTyped ? l : { ...l, rate: defaultRate(l.touch) }))); }, [defaultRate]);
  const setLine = (k, f, v) => setLines((ls) => ls.map((l) => {
    if (l.key !== k) return l;
    const next = { ...l, [f]: v };
    if (f === 'rate') next.rateTyped = true;
    if (f === 'touch' && !l.rateTyped) next.rate = defaultRate(v);
    return next;
  }));
  const addProduct = (p) => {
    const touch = num(p.baseTouch) ? String(p.baseTouch) : touchFromPurity(p.purity?.name || p.purity || '');
    setLines((ls) => [...ls, blankLine({ productId: p.id, item: p.name, code: p.code, purity: p.purity?.name || p.purity || null, hsn: p.hsnCode || '', touch, rate: defaultRate(touch), gstRate: String(p.gstRate || 3), barcoded: !p.nonBarcode })]);
  };
  const addPiece = (p) => {
    if (lines.some((l) => l.pieceId === p.id)) return false;
    const touch = touchFromPurity(p.purity || '');
    setLines((ls) => [...ls, blankLine({ pieceId: p.id, item: p.model, code: p.barcode, category: p.category, purity: p.purity, grossWt: String(p.grossWt ?? ''), stoneWt: String(p.stoneWt ?? 0), touch, rate: defaultRate(touch) })]);
    return true;
  };
  const linkPrn = (id) => {
    set('prnId', id);
    const prn = prns.find((p) => p.id === id);
    if (!prn) return;
    setH((s) => ({ ...s, prnId: id, supplierId: prn.supplierId, branchId: prn.branchId || s.branchId }));
    setLines(prn.lines.map((l) => blankLine({ productId: l.productId, item: l.product, qty: String(l.qty), grossWt: String(l.grossWt), stoneWt: String(Math.max(0, Math.round((l.grossWt - l.netWt) * 1000) / 1000)) })));
    setMsg({ tone: 'green', text: `Loaded ${prn.lines.length} line${prn.lines.length === 1 ? '' : 's'} from ${prn.receiptNo}. Enter the touch and rate.` });
  };

  const onCode = async (code) => {
    setMsg(null);
    try {
      const { data } = await api.get('/inventory/stock/lookup', { params: { code } });
      if (data.kind === 'PRODUCT') {
        if (isReturn && !data.product.nonBarcode) return setMsg({ tone: 'amber', text: `${data.product.name} is barcoded. Scan the barcode of the piece being returned.` });
        addProduct(data.product);
      } else if (data.kind === 'PIECE') {
        if (!isReturn) return setMsg({ tone: 'amber', text: `${data.piece.barcode} is a stock piece. Purchase entries take product codes.` });
        if (data.piece.status !== 'IN_STOCK' || data.piece.branchId !== h.branchId) return setMsg({ tone: 'red', text: `${data.piece.barcode} is not in stock at this branch.` });
        if (!addPiece(data.piece)) setMsg({ tone: 'amber', text: `${data.piece.barcode} is already on this return.` });
      } else setMsg({ tone: 'amber', text: `“${code}” is a design code. ${isReturn ? 'Scan the piece barcode.' : 'Scan or pick a product code.'}` });
    } catch (e) { setMsg({ tone: 'red', text: e.response?.data?.error || 'Lookup failed' }); }
  };

  const opts = { touchwise: h.touchwise, purchaseType: h.purchaseType, taxFree: h.taxFree };
  const vals = lines.map((l) => calc(l, opts));
  const chargeSum = charges.reduce((s, c) => s + ri(c.amount, 100), 0);
  const T = vals.reduce((s, v) => { Object.keys(s).forEach((k) => { s[k] += v[k] || 0; }); return s; }, { gross: 0, stone: 0, other: 0, net: 0, pure: 0, metal: 0, making: 0, stoneValue: 0, taxable: 0, tax: 0 });
  const taxable = T.taxable + chargeSum;
  const tax = T.tax + (h.taxFree ? 0 : div(chargeSum * 300, 10000));
  const total = taxable + tax;
  useEffect(() => { onTotal(total); }, [total, onTotal]);

  const reset = () => { setLines([]); setCharges([]); setMsg(null); setH((s) => ({ ...s, invoiceNo: '', invoiceDate: '', prnId: '', originalBillId: '', remarks: '' })); };
  const save = async () => {
    setMsg(null);
    if (!h.supplierId) return setMsg({ tone: 'red', text: 'Choose the supplier' });
    if (!isReturn && !h.invoiceNo.trim()) return setMsg({ tone: 'red', text: 'Enter the supplier invoice number' });
    if (h.paymentMethod !== 'CREDIT' && !h.paymentAccountId) return setMsg({ tone: 'red', text: `Choose the ${h.paymentMethod === 'CASH' ? 'cash' : 'bank'} account` });
    if (!lines.length) return setMsg({ tone: 'red', text: isReturn ? 'Scan or add at least one item to return' : 'Add at least one item' });
    const bad = lines.findIndex((l, i) => vals[i].gross <= 0 || vals[i].net < 0 || num(l.touch) <= 0 || num(l.touch) > 100 || (h.purchaseType === 'FIX' && num(l.rate) <= 0) || !Number.isInteger(num(l.qty)) || num(l.qty) < 1);
    if (bad >= 0) return setMsg({ tone: 'red', text: `Line ${bad + 1}: check the quantity, gross weight (more than stone + other metal), touch (0–100)${h.purchaseType === 'FIX' ? ' and rate' : ''}` });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/purchase-bills', {
        kind, direction, ...h, paymentAccountId: h.paymentMethod === 'CREDIT' ? null : h.paymentAccountId, prnId: h.prnId || null, originalBillId: h.originalBillId || null,
        ledgerAccountId: h.ledgerAccountId || null, invoiceDate: h.invoiceDate || null, otherCharges: charges.filter((c) => c.label || c.amount),
        lines: lines.map(({ key: k, item, code, purity, category, rateTyped, barcoded, ...l }) => l),
      });
      setMsg({ tone: 'green', text: `${data.billNo} saved for ${money(data.total)}. Finance voucher ${data.voucherNo || '—'} posted.` });
      setTimeout(onSaved, 1500);
    } catch (e) { setMsg({ tone: 'red', text: e.response?.data?.error || 'Could not save' }); setBusy(false); }
  };

  const NUM = 'h-8 w-[4.5rem] rounded-md border border-gray-200 px-1.5 text-right text-xs font-mono focus:outline-none focus:border-brand-300';
  const cols = [['qty', 'Qty', 1], ['grossWt', 'Gross', 0.001], ['stoneWt', 'Stone', 0.001], ['otherWt', 'Other Metal', 0.001]];
  const after = [['mkPct', 'Mk %', 0.01], ['mkPerG', 'Mk/g', 0.01], ['pcRate', 'PC Rate', 0.01], ['stoneValue', 'St Val', 0.01]];

  return (
    <>
      {kind === 'WHOLESALE' || isReturn ? (
        <Scanner onCode={onCode} placeholder={isReturn ? 'Scan piece barcode or loose product code…' : 'Enter product code or scan…'}>
          {!isReturn && <Toggle label="Touchwise" on={h.touchwise} onChange={(v) => set('touchwise', v)} />}
          {!isReturn && <Toggle label="Tax Free" on={h.taxFree} onChange={(v) => set('taxFree', v)} />}
          {isReturn && <button onClick={() => setPicker('pieces')} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-indigo-200 bg-indigo-50 text-xs font-bold text-indigo-700"><Layers className="w-3.5 h-3.5" /> BULK ADD</button>}
          <button onClick={() => setPicker('product')} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-200 text-xs font-bold text-gray-700"><Plus className="w-3.5 h-3.5" /> PRODUCT</button>
          <button onClick={() => setChargesOpen(true)} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-amber-200 bg-amber-50 text-xs font-bold text-amber-700"><Receipt className="w-3.5 h-3.5" /> OTHER CHARGES ({charges.length})</button>
          <button onClick={reset} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-200 text-xs font-bold text-gray-600"><RefreshCw className="w-3.5 h-3.5" /> {isReturn ? 'CLEAR' : 'RESET'}</button>
          <button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50"><Save className="w-3.5 h-3.5" /> {busy ? 'SAVING…' : isReturn ? 'FINALIZE' : 'COMPLETE SAVE'}</button>
        </Scanner>
      ) : (
        <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
          <button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-9 px-4 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50"><Save className="w-3.5 h-3.5" /> {busy ? 'SAVING…' : 'COMPLETE SAVE'}</button>
          <button onClick={reset} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-200 text-xs font-bold text-gray-600"><RefreshCw className="w-3.5 h-3.5" /> RESET</button>
          <button onClick={() => setPicker('product')} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-200 text-xs font-bold text-gray-700"><Plus className="w-3.5 h-3.5" /> PRODUCT</button>
          <button onClick={() => setChargesOpen(true)} className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-brand-200 text-xs font-bold text-brand-600"><Receipt className="w-3.5 h-3.5" /> CHARGES ({charges.length})</button>
          <div className="ml-auto flex items-center gap-4">
            <Toggle label="Touchwise" on={h.touchwise} onChange={(v) => set('touchwise', v)} />
            <Toggle label="Tax Free" on={h.taxFree} onChange={(v) => set('taxFree', v)} />
            <div className="border-l border-gray-200 pl-4 text-right"><p className="text-[9px] font-bold uppercase text-gray-400">Pure Rate</p><p className="text-sm font-bold font-mono text-brand-600">₹ {rate995 || 0}</p></div>
          </div>
        </div>
      )}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        {kind === 'RETAIL' && !isReturn && (
          <label className="flex items-center gap-3 rounded-xl bg-sky-50/60 border border-sky-100 px-3 py-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-sky-700"><Link2 className="w-4 h-4" /> Link PRN</span>
            <select value={h.prnId} onChange={(e) => linkPrn(e.target.value)} className="flex-1 h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm">
              <option value="">{prns.length ? 'Link purchase receipt…' : 'No pending purchase receipts'}</option>
              {prns.map((p) => <option key={p.id} value={p.id}>{p.receiptNo} · {p.supplier} · {p.units} units · {money(p.value)}</option>)}
            </select>
          </label>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label><span className={LABEL}>Supplier *</span><select value={h.supplierId} onChange={(e) => set('supplierId', e.target.value)} className={INPUT}><option value="">Select supplier</option>{lookups.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          {!isReturn && <label><span className={LABEL}>Invoice Number *</span><input value={h.invoiceNo} onChange={(e) => set('invoiceNo', e.target.value)} maxLength={40} placeholder="Enter invoice no" className={INPUT} /></label>}
          {isReturn && kind === 'RETAIL' && <label><span className={LABEL}>Purchase Voucher</span><select value={h.originalBillId} onChange={(e) => set('originalBillId', e.target.value)} disabled={!h.supplierId} className={INPUT}><option value="">{h.supplierId ? 'Select voucher (optional)' : 'Choose the supplier first'}</option>{originals.map((o) => <option key={o.id} value={o.id}>{o.billNo} · {o.invoiceNo} · {money(o.total)}</option>)}</select></label>}
          <label><span className={LABEL}>{isReturn ? 'Return Date' : 'Entry Date'}</span><input type="date" value={h.date} max={today()} onChange={(e) => e.target.value && set('date', e.target.value)} className={INPUT} /></label>
          {!isReturn && <label><span className={LABEL}>Supplier Invoice Date</span><input type="date" value={h.invoiceDate} max={h.date} onChange={(e) => set('invoiceDate', e.target.value)} className={INPUT} /></label>}
          <label><span className={LABEL}>{isReturn ? 'Note / Method' : 'Payment Method'}</span>
            <select value={h.paymentMethod} onChange={(e) => { set('paymentMethod', e.target.value); set('paymentAccountId', ''); }} className={INPUT}>
              <option value="CREDIT">{isReturn ? 'Debit Note' : 'Credit Transaction'}</option><option value="CASH">{isReturn ? 'Cash Refund' : 'Cash'}</option><option value="BANK">{isReturn ? 'Bank Refund' : 'Bank'}</option>
            </select></label>
          {h.paymentMethod !== 'CREDIT' && <label><span className={LABEL}>{h.paymentMethod === 'CASH' ? 'Cash' : 'Bank'} Account *</span><select value={h.paymentAccountId} onChange={(e) => set('paymentAccountId', e.target.value)} className={INPUT}><option value="">Select…</option>{(h.paymentMethod === 'CASH' ? cash : bank).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
          <label><span className={LABEL}>Branch / Store</span><select value={h.branchId} onChange={(e) => { set('branchId', e.target.value); if (isReturn) setLines((ls) => ls.filter((l) => !l.pieceId)); }} className={INPUT}>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LABEL}>Purchase Type</span><select value={h.purchaseType} onChange={(e) => set('purchaseType', e.target.value)} className={INPUT}><option value="FIX">Fix Purchase (rate fixed)</option><option value="UNFIX">Unfix (metal on account)</option></select></label>
          <label><span className={LABEL}>Transaction Setup</span><select value={h.ledgerAccountId} onChange={(e) => set('ledgerAccountId', e.target.value)} className={INPUT}><option value="">{isReturn ? 'Purchase Returns (default)' : 'Purchase (default)'}</option>{ledgers.filter((a) => !a.systemKey).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label><span className={LABEL}>Global Rate (inc. tax)</span><input type="number" min="0" step="0.01" value={h.globalRate} onChange={(e) => set('globalRate', e.target.value)} placeholder="₹ 0" className={INPUT} />
            <span className="text-[11px] text-gray-400">995 rate: ₹{rate995 || 0}{h.taxFree ? ' (tax free)' : ' (without 3% GST)'}</span></label>
          {isReturn && <div className="flex items-center gap-4 pt-5"><Toggle label="Touchwise" on={h.touchwise} onChange={(v) => set('touchwise', v)} /><Toggle label="Tax Free" on={h.taxFree} onChange={(v) => set('taxFree', v)} /></div>}
        </div>
        {h.purchaseType === 'UNFIX' && <p className="text-xs text-amber-700">Unfix: no metal value is charged now. The pure weight is recorded as metal owed to the supplier (see Payables → Weight). Making, stone value, charges and GST on them are posted in rupees.</p>}
      </div>

      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[1500px]">
            <thead><tr className="[&>th]:!px-2">
              <th className="text-left">#</th><th className="text-left">{isReturn ? 'Barcode / Product' : 'Product'}</th><th className="text-left">Purity</th><th className="text-left">HSN</th>
              {cols.map(([k, l]) => <th key={k} className="text-right">{l}</th>)}<th className="text-right">Net</th><th className="text-right">Touch</th><th className="text-right">Pure</th>
              <th className="text-right">Rate</th>{after.map(([k, l]) => <th key={k} className="text-right">{l}</th>)}<th className="text-right">GST%</th><th className="text-right">Taxable</th><th />
            </tr></thead>
            <tbody>
              {lines.length === 0 && <tr><td colSpan={20} className="!py-14 text-center"><p className="font-semibold text-gray-800">{isReturn ? 'Return Table is Empty' : 'Purchase Table is Empty'}</p><p className="text-gray-400">{isReturn ? 'Scan a barcode or loose product code, or use Bulk Add' : 'Scan a product code or click + Product'}</p></td></tr>}
              {lines.map((l, i) => {
                const v = vals[i];
                return (
                  <tr key={l.key} className="[&>td]:!px-2">
                    <td className="text-gray-400">{i + 1}</td>
                    <td className="min-w-[10rem]"><p className="font-medium text-gray-900">{l.item}</p><p className="font-mono text-[10px] text-gray-400">{l.code}{l.category ? ` · ${l.category}` : ''}{l.barcoded && !isReturn ? ' · tag in Stock Receipt' : ''}</p></td>
                    <td>{l.purity || '—'}</td>
                    <td><input value={l.hsn} onChange={(e) => setLine(l.key, 'hsn', e.target.value.replace(/\D/g, '').slice(0, 8))} className={`${NUM} !w-16 !text-left`} aria-label="HSN" /></td>
                    {cols.map(([k, , step]) => <td key={k} className="text-right"><input type="number" min="0" step={step} value={l[k]} disabled={k === 'qty' && !!l.pieceId} onChange={(e) => setLine(l.key, k, e.target.value)} className={NUM} aria-label={k} /></td>)}
                    <td className={`text-right font-mono ${v.net < 0 ? 'text-red-600' : ''}`}>{W(v.net)}</td>
                    <td className="text-right"><input type="number" min="0" max="100" step="0.001" value={l.touch} onChange={(e) => setLine(l.key, 'touch', e.target.value)} className={`${NUM} !text-brand-600`} aria-label="Touch" /></td>
                    <td className="text-right font-mono text-sky-700">{W(v.pure)}</td>
                    <td className="text-right"><input type="number" min="0" step="0.01" value={l.rate} onChange={(e) => setLine(l.key, 'rate', e.target.value)} disabled={h.purchaseType === 'UNFIX'} className={`${NUM} !w-20`} aria-label="Rate" /></td>
                    {after.map(([k, , step]) => <td key={k} className="text-right"><input type="number" min="0" step={step} value={l[k]} onChange={(e) => setLine(l.key, k, e.target.value)} className={NUM} aria-label={k} /></td>)}
                    <td className="text-right"><select value={h.taxFree ? '0' : l.gstRate} disabled={h.taxFree} onChange={(e) => setLine(l.key, 'gstRate', e.target.value)} className="h-8 rounded-md border border-gray-200 px-1 text-xs" aria-label="GST %">{[0, 0.25, 3, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}</option>)}</select></td>
                    <td className="text-right font-mono font-semibold whitespace-nowrap">{M(v.taxable)}</td>
                    <td><button onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} title="Remove" className="p-1 rounded text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-gray-100"><input value={h.remarks} onChange={(e) => set('remarks', e.target.value)} maxLength={500} placeholder="Remarks…" className={INPUT} /></div>
      </div>

      <div className="rounded-2xl bg-gradient-to-r from-brand-600 to-brand-700 text-white px-4 py-3 flex flex-wrap gap-x-6 gap-y-2 text-[11px] font-bold uppercase">
        {[['Gross', `${W(T.gross)}g`], ['Stone', `${W(T.stone)}g`], ['Other Metal', `${W(T.other)}g`], ['Net', `${W(T.net)}g`], ['Pure', `${W(T.pure)}g`], ['Metal Val', M(T.metal)],
          ['Charges', M(chargeSum)], ['Mk Amt', M(T.making)], ['St Val', M(T.stoneValue)], ['Taxable', M(taxable)], ['GST', M(tax)]].map(([l, v]) => (
          <span key={l} className="flex items-center gap-1.5"><span className="text-white/70">{l}</span><span className="font-mono rounded bg-white/15 px-1.5 py-0.5">{v}</span></span>
        ))}
        <span className="flex items-center gap-1.5 ml-auto"><span className="text-white/80">Total Value</span><span className="font-mono rounded bg-white text-brand-700 px-2 py-0.5 text-sm">{M(total)}</span></span>
      </div>

      {chargesOpen && <ChargesDialog charges={charges} onClose={() => setChargesOpen(false)} onSave={(c) => { setCharges(c); setChargesOpen(false); }} />}
      {picker === 'product' && <Picker title={isReturn ? 'Add loose (non-barcode) product' : 'Add product'} placeholder="Search product name or code…" onClose={() => setPicker(null)} multi
        fetch={(q) => api.get('/products', { params: { search: q || undefined, stockType: isReturn ? 'nonbarcode' : undefined, limit: 30 } }).then((r) => r.data.data || [])}
        render={(p) => <span><span className="font-mono text-xs font-semibold">{p.code}</span> <span className="text-sm">{p.name}</span><span className="block text-[11px] text-gray-400">{[p.category?.name, p.purity?.name, p.nonBarcode ? 'loose' : 'barcoded'].filter(Boolean).join(' · ')}</span></span>}
        onPick={(list) => { list.forEach(addProduct); setPicker(null); }} />}
      {picker === 'pieces' && <Picker multi title="Pick pieces in stock to return" placeholder="Search barcode or model…" onClose={() => setPicker(null)}
        fetch={(q) => api.get('/inventory/stock/pieces', { params: { branchId: h.branchId, search: q || undefined, limit: 100 } }).then((r) => r.data.filter((p) => !lines.some((l) => l.pieceId === p.id)))}
        render={(p) => <PieceRow p={p} />} onPick={(list) => { list.forEach(addPiece); setPicker(null); }} />}
    </>
  );
}

function ChargesDialog({ charges, onClose, onSave }) {
  const [rows, setRows] = useState(charges.length ? charges : [{ label: '', amount: '' }]);
  const set = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-3">
        <div className="flex items-center justify-between"><h3 className="text-base font-bold">Other Charges</h3><button onClick={onClose} className="p-1 rounded-full text-gray-400 hover:bg-gray-100"><X className="w-4 h-4" /></button></div>
        <p className="text-xs text-gray-500">Freight, hallmarking, insurance and similar charges on the bill. They are taxable at 3% unless the bill is tax free.</p>
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input value={r.label} onChange={(e) => set(i, 'label', e.target.value)} maxLength={60} placeholder="e.g. Hallmarking" className={INPUT} />
            <input type="number" min="0" step="0.01" value={r.amount} onChange={(e) => set(i, 'amount', e.target.value)} placeholder="₹" className={`${INPUT} w-32 text-right`} />
            <button onClick={() => setRows((s) => s.filter((_, j) => j !== i))} className="p-2 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
        <button onClick={() => setRows((s) => (s.length < 10 ? [...s, { label: '', amount: '' }] : s))} className="text-xs font-semibold text-brand-600">+ Add charge</button>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 h-10 rounded-xl border border-gray-200 text-sm">Cancel</button>
          <button onClick={() => onSave(rows.filter((r) => r.label || r.amount))} className="px-5 h-10 rounded-xl bg-gray-900 text-white text-sm font-semibold">Save</button>
        </div>
      </div>
    </div>
  );
}

function BillHistory({ kind, direction, reload, onCount }) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => {
    api.get('/inventory/purchase-bills', { params: { kind, direction, status: status || undefined, search: q || undefined, page } })
      .then((r) => { setData(r.data); onCount(r.data.all); setError(''); }).catch((e) => setError(e.response?.data?.error || 'Could not load'));
  }, [kind, direction, status, q, page, reload, refresh, onCount]);
  const rows = useMemo(() => data?.data || [], [data]);
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[14rem] max-w-md"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bill no, invoice no or supplier…" className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white" /></div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-10 rounded-xl border border-gray-200 px-3 text-xs"><option value="">All</option><option value="POSTED">Posted</option><option value="CANCELLED">Cancelled</option></select>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="text-left">Bill</th><th className="text-left">Supplier</th><th className="text-left">Invoice</th><th className="text-right">Gross / Pure</th><th className="text-right">Taxable</th><th className="text-right">GST</th><th className="text-right">Total</th><th className="text-left">Status</th><th className="text-right">Action</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={9} className="text-center !py-12 text-xs text-gray-400">No entries yet.</td></tr>}
              {rows.map((b) => (
                <Fragment key={b.id}>
                  <tr>
                    <td><button onClick={() => setOpen(open === b.id ? null : b.id)} className="flex items-center gap-1 font-mono text-xs font-semibold">{open === b.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{b.billNo}</button>
                      <p className="text-[11px] text-gray-400 pl-5">{fmtDate(b.date)} · {b.branch}</p></td>
                    <td className="font-medium">{b.supplier}<p className="text-[11px] text-gray-400">{b.purchaseType === 'UNFIX' ? 'Unfix' : 'Fix'} · {b.paymentMethod.toLowerCase()}</p></td>
                    <td className="text-xs">{b.invoiceNo || b.originalBillNo || '—'}{b.prnNo && <p className="text-[11px] text-sky-600">{b.prnNo}</p>}</td>
                    <td className="text-right font-mono text-xs">{g3(b.grossWt)} g<span className="block text-sky-700">{g3(b.pureWt)} g</span></td>
                    <td className="text-right font-mono">{money(b.taxable)}</td><td className="text-right font-mono">{money(b.cgst + b.sgst)}</td><td className="text-right font-mono font-semibold">{money(b.total)}</td>
                    <td><StatusChip s={b.status} />{b.voucherNo && <p className="text-[10px] font-mono text-gray-400">{b.voucherNo}</p>}{b.cancelReason && <p className="text-[10px] text-gray-400">{b.cancelReason}</p>}</td>
                    <td className="text-right">{b.status === 'POSTED' && <button onClick={() => setCancelling(b)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}</td>
                  </tr>
                  {open === b.id && (
                    <tr><td colSpan={9} className="!p-0 bg-gray-50/60">
                      <table className="w-full text-xs"><thead><tr className="text-gray-500"><th className="text-left !py-2">Item</th><th className="text-right">Qty</th><th className="text-right">Gross</th><th className="text-right">Net</th><th className="text-right">Touch</th><th className="text-right">Pure</th><th className="text-right">Rate</th><th className="text-right">Metal</th><th className="text-right">Making</th><th className="text-right">GST</th><th className="text-right">Taxable</th></tr></thead>
                        <tbody>{b.lines.map((l) => <tr key={l.id}><td>{l.item} <span className="font-mono text-gray-400">{l.code}</span></td><td className="text-right">{l.qty}</td><td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{g3(l.netWt)}</td><td className="text-right font-mono">{l.touch}</td><td className="text-right font-mono">{g3(l.pureWt)}</td><td className="text-right font-mono">{money(l.rate)}</td><td className="text-right font-mono">{money(l.metalValue)}</td><td className="text-right font-mono">{money(l.making)}</td><td className="text-right">{l.gstRate}%</td><td className="text-right font-mono">{money(l.taxable)}</td></tr>)}</tbody>
                      </table>
                      {b.otherCharges.length > 0 && <p className="px-4 py-2 text-[11px] text-gray-500">Charges: {b.otherCharges.map((c) => `${c.label} ${money(c.amount)}`).join(' · ')}</p>}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
      {cancelling && <ReasonDialog title={`Cancel ${cancelling.billNo}?`} label="Reason * (the Finance voucher is cancelled and stock goes back)" confirm="Cancel bill" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/purchase-bills/${cancelling.id}/cancel`, { reason }); setCancelling(null); setRefresh((n) => n + 1); }} />}
    </>
  );
}
