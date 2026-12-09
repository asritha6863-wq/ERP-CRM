import { useState, useEffect, useMemo, useCallback, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Truck, BadgeCheck, ClipboardList, Plus, History, Trash2, Search, Layers, Clock, CheckCircle2, Scale, ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, Save, AlertTriangle,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import { Alert, useFinanceMeta, today, fmtDate } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { useLookups } from './ProcurementPages.jsx';
import { errText, IN, LB, g3, inr, num, Chip, PageHead, ScanBox } from './skuKit.jsx';

const CELL = 'h-8 w-full min-w-[4.5rem] rounded-md border border-gray-200 px-2 text-right text-xs font-mono focus:outline-none focus:border-brand-300';
const TONE = { ISSUED: 'bg-amber-50 text-amber-700 border-amber-200', PARTIAL: 'bg-sky-50 text-sky-700 border-sky-200', COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200', CANCELLED: 'bg-red-50 text-red-600 border-red-200' };
const VChip = ({ s, overdue }) => <span className="inline-flex items-center gap-1"><Chip s={s} tone={TONE[s]} />{overdue && <Chip s="Overdue" tone="bg-red-50 text-red-600 border-red-200" />}</span>;
const Th = ({ children, right }) => <th className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const Empty = ({ cols, children }) => <tr><td colSpan={cols} className="px-4 py-10 text-center text-sm text-gray-400">{children}</td></tr>;
const Tabs = ({ value, onChange, options }) => (
  <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">
    {options.map(([v, l, I]) => <button key={v} onClick={() => onChange(v)} aria-pressed={value === v} className={`flex items-center gap-1.5 h-8 px-4 rounded-full text-xs font-semibold ${value === v ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'}`}><I className="w-3.5 h-3.5" /> {l}</button>)}
  </div>
);
const Btn = ({ icon: Icon, children, dark, ...p }) => (
  <button {...p} className={`flex items-center gap-1.5 h-10 px-4 rounded-full text-xs font-bold ${dark ? 'bg-gray-900 hover:bg-brand-600 text-white uppercase tracking-wide' : 'bg-white border border-gray-200 text-gray-700 hover:text-gray-900'} disabled:opacity-50`}><Icon className="w-4 h-4" /> {children}</button>
);
function useGo() {
  const navigate = useNavigate();
  const { openTab } = useTabs();
  return (id, label, path) => { openTab({ id: `inv-hallmarking-${id}`, label, path }); navigate(path); };
}
const NAV = { issue: ['hallmark-issue', 'Hallmark Issue', '/inventory/hallmark-issue'], receipt: ['hallmark-receipt', 'Hallmark Receipt', '/inventory/hallmark-receipt'], register: ['hallmark-register', 'Tracking Register', '/inventory/hallmark-register'] };

// ── Hallmark Issue ───────────────────────────────────────

let k = 0;
const MANUAL = () => ({ key: ++k, billId: '', billLineId: '', purityId: '', pieces: '1', grossWt: '', stoneWt: '', netWt: '' });

export function HallmarkIssuePage() {
  const go = useGo();
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  const [totals, setTotals] = useState({ pieces: 0, gross: 0, net: 0 });
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Truck} title="Hallmark Issue Voucher" badge="Assaying Outward" subtitle="Dispatch jewellery items and samples to registered assaying & hallmarking centres" onRefresh={() => setReload((n) => n + 1)}>
        <span className="flex items-center gap-3 h-10 px-4 rounded-full bg-white border border-gray-200 text-[11px] font-mono text-gray-600">PCS: <b className="text-gray-900">{totals.pieces}</b> GROSS: <b className="text-gray-900">{g3(totals.gross)}g</b> NET: <b className="text-emerald-700">{g3(totals.net)}g</b></span>
        <Btn icon={Plus} dark onClick={() => { setTab('new'); setReload((n) => n + 1); }}>New Voucher</Btn>
        <Btn icon={ClipboardList} onClick={() => go(...NAV.register)}>Register</Btn>
        <Btn icon={BadgeCheck} onClick={() => go(...NAV.receipt)}>Hallmark Receipt</Btn>
      </PageHead>
      <Tabs value={tab} onChange={setTab} options={[['new', 'Voucher Entry', Plus], ['history', 'History', History]]} />
      {tab === 'new' ? <IssueForm key={reload} onTotals={setTotals} onSaved={() => setReload((n) => n + 1)} /> : <IssueList reload={reload} cancel />}
    </div>
  );
}

function IssueForm({ onTotals, onSaved }) {
  const meta = useFinanceMeta();
  const { suppliers, purities } = useLookups();
  const [branchId, setBranchId] = useState('');
  const [centerId, setCenterId] = useState('');
  const [expected, setExpected] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toLocaleDateString('en-CA'); });
  const [remarks, setRemarks] = useState('');
  const [pieces, setPieces] = useState([]);
  const [manual, setManual] = useState([]);
  const [avail, setAvail] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!branchId && meta.branches.length) setBranchId(meta.branches[0].id); }, [meta.branches]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPieces([]); setManual([]); if (branchId) api.get('/inventory/hallmark/available-lines', { params: { branchId } }).then((r) => setAvail(r.data)).catch(() => setAvail([])); }, [branchId]);
  const bills = useMemo(() => [...new Map(avail.map((l) => [l.billId, l])).values()], [avail]);
  const lineOf = (id) => avail.find((l) => l.id === id);
  const net = (m) => (m.netWt !== '' ? num(m.netWt) : Math.max(0, num(m.grossWt) - num(m.stoneWt)));
  const totals = useMemo(() => ({
    pieces: pieces.length + manual.reduce((s, m) => s + num(m.pieces), 0),
    gross: pieces.reduce((s, p) => s + num(p.grossWt), 0) + manual.reduce((s, m) => s + num(m.grossWt), 0),
    net: pieces.reduce((s, p) => s + num(p.netWt), 0) + manual.reduce((s, m) => s + net(m), 0),
  }), [pieces, manual]);
  useEffect(() => { onTotals(totals); }, [totals, onTotals]);
  const scan = async (code) => {
    setMsg(null);
    if (pieces.some((p) => p.barcode === code)) return setMsg({ tone: 'amber', text: `${code} is already on the voucher.` });
    try {
      const { data } = await api.get('/inventory/stock/lookup', { params: { code } });
      if (data.kind !== 'PIECE') return setMsg({ tone: 'amber', text: 'Scan a piece barcode. For untagged stock, use Add Item.' });
      const p = data.piece;
      if (p.status !== 'IN_STOCK' || p.branchId !== branchId) return setMsg({ tone: 'red', text: `${p.barcode} is not in stock at this branch (${p.status.replace(/_/g, ' ').toLowerCase()}).` });
      setPieces((l) => [...l, { ...p, purityId: '' }]);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Lookup failed') }); }
  };
  const setM = (key, f, v) => setManual((l) => l.map((m) => (m.key === key ? { ...m, [f]: v, ...(f === 'billId' && { billLineId: '' }), ...(f === 'billLineId' && { purityId: lineOf(v)?.purityId || '' }) } : m)));
  const save = async () => {
    setMsg(null);
    if (!centerId) return setMsg({ tone: 'red', text: 'Choose the hallmark centre' });
    const ms = manual.filter((m) => m.billLineId);
    if (!pieces.length && !ms.length) return setMsg({ tone: 'red', text: 'Scan a barcode or add an item' });
    if (manual.some((m) => !m.billLineId)) return setMsg({ tone: 'red', text: 'Choose the invoice line on every item, or remove empty rows' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/hallmark/issues', { branchId, centerId, expectedDate: expected || null, remarks,
        lines: [...pieces.map((p) => ({ pieceId: p.id, purityId: p.purityId || undefined })), ...ms.map((m) => ({ billLineId: m.billLineId, purityId: m.purityId || undefined, pieces: m.pieces, grossWt: m.grossWt, stoneWt: m.stoneWt || 0, netWt: m.netWt === '' ? undefined : m.netWt }))] });
      setMsg({ tone: 'green', text: `${data.issueNo} issued to ${data.center}: ${data.pieces} pcs, ${g3(data.grossWt)} g gross.` });
      setTimeout(onSaved, 1500);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the voucher') }); setBusy(false); }
  };
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><Truck className="w-4 h-4" /> Logistics & Centre Information</p>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label><span className={LB}>Branch *</span><select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={IN}>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label><span className={LB}>Hallmark Centre (Supplier) *</span><select value={centerId} onChange={(e) => setCenterId(e.target.value)} className={IN}><option value="">Select assaying centre…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label><span className={LB}>Expected Return</span><input type="date" value={expected} min={today()} onChange={(e) => setExpected(e.target.value)} className={IN} /></label>
          <label><span className={LB}>Remarks / Instructions</span><input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Urgent priority batch…" className={IN} /></label>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-wrap items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center"><Search className="w-5 h-5" /></span>
        <div className="mr-auto"><p className="text-xs font-bold uppercase tracking-wider text-gray-800">Scan / Enter Tag Barcode</p><p className="text-[11px] text-gray-500">Scan a tag barcode to fetch the item; it leaves stock until the receipt</p></div>
        <div className="w-full sm:w-[28rem]"><ScanBox onScan={scan} button="Add Barcode" placeholder="Scan or type barcode no…" camera={false} /></div>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="flex items-center justify-between p-4">
          <div><p className="text-xs font-bold uppercase tracking-wider text-gray-800">Items for Hallmarking</p><p className="text-[11px] text-gray-500">Scanned pieces, or untagged weight from a barcoded purchase line</p></div>
          <button onClick={() => setManual((l) => [...l, MANUAL()])} disabled={!avail.length} title={avail.length ? '' : 'No untagged purchase weight at this branch'} className="flex items-center gap-1 h-9 px-4 rounded-full border border-gray-200 text-xs font-semibold disabled:opacity-40"><Plus className="w-3.5 h-3.5" /> Add Item</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50"><tr>{['#', 'Supplier Invoice / Barcode', 'Invoice Line', 'Category', 'Target Purity', 'Product', 'Available Wt'].map((h) => <Th key={h}>{h}</Th>)}<Th right>Gross Wt (g) *</Th><Th right>Stone Wt (g)</Th><Th right>Net Wt (g)</Th><Th right>Pieces</Th><Th /></tr></thead>
            <tbody>
              {!pieces.length && !manual.length && <Empty cols={12}>Scan a barcode or press Add Item.</Empty>}
              {pieces.map((p, i) => (
                <tr key={p.id} className="border-b border-gray-50 text-xs">
                  <td className="px-3 py-2 text-gray-400">{i + 1}</td>
                  <td className="px-3 py-2 font-mono font-semibold text-gray-900">{p.barcode}</td>
                  <td className="px-3 py-2 text-gray-400">Tagged piece</td>
                  <td className="px-3 py-2">{p.category || '—'}</td>
                  <td className="px-3 py-2"><select value={p.purityId} onChange={(e) => setPieces((l) => l.map((x) => (x.id === p.id ? { ...x, purityId: e.target.value } : x)))} className="h-8 rounded-md border border-gray-200 px-1 text-xs"><option value="">{p.purity || 'As tagged'}</option>{purities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
                  <td className="px-3 py-2">{p.model}</td>
                  <td className="px-3 py-2 text-gray-400">Tag</td>
                  <td className="px-3 py-2 text-right font-mono">{g3(p.grossWt)}</td><td className="px-3 py-2 text-right font-mono">{g3(p.stoneWt ?? 0)}</td><td className="px-3 py-2 text-right font-mono">{g3(p.netWt ?? p.grossWt)}</td>
                  <td className="px-3 py-2 text-right font-mono">1</td>
                  <td className="px-3 py-2"><button onClick={() => setPieces((l) => l.filter((x) => x.id !== p.id))} aria-label={`Remove ${p.barcode}`} className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              ))}
              {manual.map((m, i) => { const l = lineOf(m.billLineId); return (
                <tr key={m.key} className="border-b border-gray-50 text-xs">
                  <td className="px-3 py-2 text-gray-400">{pieces.length + i + 1}</td>
                  <td className="px-3 py-2"><select value={m.billId} onChange={(e) => setM(m.key, 'billId', e.target.value)} className="h-8 rounded-md border border-gray-200 px-1 text-xs max-w-[11rem]" aria-label="Supplier invoice"><option value="">-- Select Invoice --</option>{bills.map((b) => <option key={b.billId} value={b.billId}>{b.invoiceNo ? `${b.invoiceNo} (${b.billNo})` : b.billNo}</option>)}</select></td>
                  <td className="px-3 py-2"><select value={m.billLineId} onChange={(e) => setM(m.key, 'billLineId', e.target.value)} disabled={!m.billId} className="h-8 rounded-md border border-gray-200 px-1 text-xs max-w-[12rem]" aria-label="Invoice line"><option value="">-- Select Line --</option>{avail.filter((x) => x.billId === m.billId).map((x) => <option key={x.id} value={x.id}>{x.product} · {g3(x.freeGross)} g free</option>)}</select></td>
                  <td className="px-3 py-2">{l?.category || '—'}</td>
                  <td className="px-3 py-2"><select value={m.purityId} onChange={(e) => setM(m.key, 'purityId', e.target.value)} className="h-8 rounded-md border border-gray-200 px-1 text-xs"><option value="">—</option>{purities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
                  <td className="px-3 py-2">{l?.product || '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-500">{l ? `${g3(l.freeGross)} g · ${l.freeQty} pcs` : 'Manual entry'}</td>
                  {['grossWt', 'stoneWt'].map((f) => <td key={f} className="px-2 py-2"><input value={m[f]} onChange={(e) => setM(m.key, f, e.target.value)} inputMode="decimal" placeholder="0.000" className={CELL} aria-label={`${f} ${i + 1}`} /></td>)}
                  <td className="px-2 py-2"><input value={m.netWt} onChange={(e) => setM(m.key, 'netWt', e.target.value)} inputMode="decimal" placeholder={g3(net(m))} className={CELL} aria-label={`netWt ${i + 1}`} /></td>
                  <td className="px-2 py-2"><input value={m.pieces} onChange={(e) => setM(m.key, 'pieces', e.target.value)} inputMode="numeric" className={`${CELL} min-w-[3.5rem]`} aria-label={`pieces ${i + 1}`} /></td>
                  <td className="px-3 py-2"><button onClick={() => setManual((x) => x.filter((y) => y.key !== m.key))} aria-label="Remove item" className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
        {msg && <div className="px-4 pt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-gray-500">
          <span>VOUCHER TOTALS: Pieces <b className="text-gray-900">{totals.pieces}</b> · Gross Wt <b className="font-mono text-gray-900">{g3(totals.gross)}g</b> · Net Wt <b className="font-mono text-gray-900">{g3(totals.net)}g</b></span>
          <button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50"><CheckCircle2 className="w-4 h-4" /> {busy ? 'Saving…' : 'Generate Issue Voucher'}</button>
        </div>
      </div>
    </>
  );
}

/** Issue vouchers table, shared by the Issue history and the Tracking Register */
function IssueList({ reload, cancel, onSummary, status = '', search = '' }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [closing, setClosing] = useState(null);
  const [again, setAgain] = useState(0);
  useEffect(() => { setPage(1); }, [status, search]);
  useEffect(() => {
    api.get('/inventory/hallmark/issues', { params: { status: status || undefined, search: search || undefined, page } }).then((r) => { setData(r.data); onSummary?.(r.data.summary); }).catch(() => setData({ data: [], total: 0, pages: 1 }));
  }, [status, search, page, reload, again]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = data?.data || [];
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr><Th /><Th>Voucher No</Th><Th>Date & Expected</Th><Th>Assaying Centre</Th><Th right>Total Items</Th><Th right>Gross Wt (g)</Th><Th right>Net Wt (g)</Th><Th>Status</Th>{cancel && <Th />}</tr></thead>
          <tbody>
            {!data && <Empty cols={9}>Loading…</Empty>}
            {data && !rows.length && <Empty cols={9}>No hallmark vouchers yet.</Empty>}
            {rows.map((v) => (
              <Fragment key={v.id}>
                <tr className="border-b border-gray-50 text-xs hover:bg-gray-50/60">
                  <td className="pl-3"><button onClick={() => setOpen(open === v.id ? null : v.id)} aria-label="Show items" className="p-1 text-gray-400">{open === v.id ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</button></td>
                  <td className="px-3 py-2.5"><span className="font-mono font-semibold text-gray-900">{v.issueNo}</span><span className="block text-[10px] text-gray-400">BY {v.createdBy || '—'} · {v.branch}</span></td>
                  <td className="px-3 py-2.5"><span className="block">Out: {fmtDate(v.date)}</span><span className={`text-[11px] ${v.overdue ? 'text-red-600 font-semibold' : 'text-gray-400'}`}>Exp: {fmtDate(v.expectedDate)}</span></td>
                  <td className="px-3 py-2.5"><span className="block font-semibold text-gray-900">{v.center}</span><span className="text-[10px] text-gray-400 uppercase">{v.centerState || ''}</span></td>
                  <td className="px-3 py-2.5 text-right"><span className="rounded-md bg-gray-100 px-2 py-0.5 font-mono">{v.receivedPieces ? `${v.receivedPieces}/` : ''}{v.pieces} Pcs</span></td>
                  <td className="px-3 py-2.5 text-right font-mono">{g3(v.grossWt)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-emerald-700">{g3(v.netWt)}g</td>
                  <td className="px-3 py-2.5"><VChip s={v.status} overdue={v.overdue} />{v.cancelReason && <span className="block text-[10px] text-gray-400">{v.cancelReason}</span>}</td>
                  {cancel && <td className="px-3 py-2.5 text-right">{v.status === 'ISSUED' && <button onClick={() => setClosing(v)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>}</td>}
                </tr>
                {open === v.id && (
                  <tr className="bg-gray-50/70"><td colSpan={9} className="px-6 py-3">
                    <table className="w-full text-xs"><thead><tr className="text-[10px] uppercase text-gray-400"><th className="text-left py-1">Item</th><th className="text-left">Purity</th><th className="text-right">Pcs</th><th className="text-right">Gross sent</th><th className="text-right">Received</th><th className="text-right">Rejected</th><th className="text-right">Gross back</th><th className="text-right">Variation</th></tr></thead>
                      <tbody className="font-mono">{v.lines.map((l) => (
                        <tr key={l.id}><td className="py-1 font-sans">{l.barcode || `${l.product || '—'} · ${l.invoiceNo || l.billNo}`}</td><td className="font-sans">{l.purity || '—'}</td><td className="text-right">{l.pieces}</td><td className="text-right">{g3(l.grossWt)}</td>
                          <td className="text-right">{l.receivedPieces}</td><td className="text-right">{l.rejectedPieces || '—'}</td><td className="text-right">{l.receivedPieces ? g3(l.receivedGross) : '—'}</td>
                          <td className={`text-right ${l.receivedGross - l.grossWt < 0 ? 'text-red-600' : ''}`}>{l.pendingPieces === 0 ? `${(l.receivedGross - l.grossWt).toFixed(3)}` : '—'}</td></tr>
                      ))}</tbody></table>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
      {closing && <ReasonDialog title={`Cancel ${closing.issueNo}?`} label="Reason * (tagged pieces come back into stock)" confirm="Cancel voucher" onClose={() => setClosing(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/hallmark/issues/${closing.id}/cancel`, { reason }); setClosing(null); setAgain((n) => n + 1); }} />}
    </>
  );
}

// ── Hallmark Receipt & HUID allocation ───────────────────

export function HallmarkReceiptPage() {
  const go = useGo();
  const [tab, setTab] = useState('new');
  const [reload, setReload] = useState(0);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={BadgeCheck} title="Hallmark Receipt & HUID Allocation" badge="Assaying Inward" subtitle="Receive assayed items, record weight variations and allocate HUID numbers" onRefresh={() => setReload((n) => n + 1)}>
        <Btn icon={Plus} dark onClick={() => { setTab('new'); setReload((n) => n + 1); }}>New Receipt</Btn>
        <Btn icon={ClipboardList} onClick={() => go(...NAV.register)}>Register</Btn>
        <Btn icon={ArrowUpRight} onClick={() => go(...NAV.issue)}>Hallmark Issue</Btn>
      </PageHead>
      <Tabs value={tab} onChange={setTab} options={[['new', 'Receipt Entry', Plus], ['history', 'History', History]]} />
      {tab === 'new' ? <ReceiptForm key={reload} onSaved={() => setReload((n) => n + 1)} /> : <ReceiptList reload={reload} />}
    </div>
  );
}

function ReceiptForm({ onSaved }) {
  const { suppliers } = useLookups();
  const [centerId, setCenterId] = useState('');
  const [vouchers, setVouchers] = useState(null);
  const [issueId, setIssueId] = useState('');
  const [issue, setIssue] = useState(null);
  const [rows, setRows] = useState({});
  const [date, setDate] = useState(today());
  const [charge, setCharge] = useState('');
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setVouchers(null); setIssueId('');
    if (centerId) api.get('/inventory/hallmark/issues', { params: { centerId, open: 'true', limit: 100 } }).then((r) => setVouchers(r.data.data)).catch(() => setVouchers([]));
  }, [centerId]);
  useEffect(() => {
    setIssue(null); setRows({});
    if (issueId) api.get(`/inventory/hallmark/issues/${issueId}`).then((r) => setIssue(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load the voucher') }));
  }, [issueId]);
  const pending = issue?.lines.filter((l) => l.pendingPieces > 0) || [];
  const set = (id, f, v) => setRows((r) => ({ ...r, [id]: { ...r[id], [f]: v } }));
  const fillAll = () => setRows(Object.fromEntries(pending.map((l) => [l.id, { pieces: String(l.pendingPieces), grossWt: g3(l.grossWt - l.receivedGross), rejected: '0', huids: rows[l.id]?.huids || '', charge: rows[l.id]?.charge || '' }])));
  const picked = pending.filter((l) => num(rows[l.id]?.pieces) > 0);
  const huidCount = (l) => String(rows[l.id]?.huids || '').split(/[\s,]+/).filter(Boolean).length;
  const save = async () => {
    setMsg(null);
    if (!picked.length) return setMsg({ tone: 'red', text: 'Enter the pieces received on at least one line' });
    if (picked.some((l) => !(num(rows[l.id]?.grossWt) > 0))) return setMsg({ tone: 'red', text: 'Enter the gross weight received on each line' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/hallmark/receipts', { issueId, date, remarks,
        lines: picked.map((l) => { const r = rows[l.id]; return { issueLineId: l.id, pieces: r.pieces, rejectedPieces: r.rejected || 0, grossWt: r.grossWt, netWt: r.netWt || undefined, huids: r.huids || '', chargePerPiece: r.charge || charge || 0 }; }) });
      setMsg({ tone: 'green', text: `${data.receiptNo}: ${data.pieces} pcs received from ${data.center}${data.rejected ? `, ${data.rejected} rejected` : ''}, ${data.huids} HUID(s) allocated${data.charges ? `, charges ${inr(data.charges)}` : ''}.` });
      setTimeout(onSaved, 1500);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the receipt') }); setBusy(false); }
  };
  return (
    <>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><Search className="w-4 h-4" /> Select Assaying Centre & Issue Voucher</p>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="md:col-span-2"><span className={LB}>Hallmark Centre (Supplier) *</span><select value={centerId} onChange={(e) => setCenterId(e.target.value)} className={IN}><option value="">Select assaying centre…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="md:col-span-2"><span className={LB}>Pending Issue Voucher *</span>
            <select value={issueId} onChange={(e) => setIssueId(e.target.value)} disabled={!centerId} className={IN}>
              <option value="">{!centerId ? 'Select assaying centre first…' : vouchers === null ? 'Loading…' : vouchers.length ? 'Select voucher…' : 'No pending vouchers for this centre'}</option>
              {vouchers?.map((v) => <option key={v.id} value={v.id}>{v.issueNo} · {fmtDate(v.date)} · {v.pieces - v.receivedPieces} pcs pending{v.overdue ? ' · OVERDUE' : ''}</option>)}
            </select></label>
        </div>
      </div>
      {issue && (
        <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
          <div className="flex flex-wrap items-end gap-3 p-4">
            <div className="mr-auto"><p className="text-xs font-bold uppercase tracking-wider text-gray-800">{issue.issueNo} · {issue.branch}</p><p className="text-[11px] text-gray-500">Sent {fmtDate(issue.date)} · expected {fmtDate(issue.expectedDate)}{issue.remarks ? ` · ${issue.remarks}` : ''}</p></div>
            <label className="w-36"><span className={LB}>Receipt date</span><input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} className={IN} /></label>
            <label className="w-36"><span className={LB}>Charge / piece ₹</span><input value={charge} onChange={(e) => setCharge(e.target.value)} inputMode="decimal" placeholder="e.g. 45" className={IN} /></label>
            <button onClick={fillAll} className="h-10 px-4 rounded-full border border-gray-200 text-xs font-semibold">Receive all as sent</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50"><tr><Th>Item</Th><Th>Purity</Th><Th right>Pending</Th><Th right>Sent Gross</Th><Th right>Pcs Received</Th><Th right>Rejected</Th><Th right>Gross Back (g)</Th><Th right>Net Back</Th><Th right>Variation</Th><Th>HUIDs (comma separated)</Th><Th right>Charge/pc</Th></tr></thead>
              <tbody>
                {!pending.length && <Empty cols={11}>Everything on this voucher has been received.</Empty>}
                {pending.map((l) => { const r = rows[l.id] || {}; const sent = l.grossWt - l.receivedGross; const v = num(r.grossWt) ? num(r.grossWt) - sent : null; const passed = num(r.pieces) - num(r.rejected); return (
                  <tr key={l.id} className="border-b border-gray-50 text-xs">
                    <td className="px-3 py-2"><span className="font-mono font-semibold text-gray-900">{l.barcode || l.product}</span><span className="block text-[10px] text-gray-400">{l.barcode ? l.product || '' : l.invoiceNo || l.billNo}</span></td>
                    <td className="px-3 py-2">{l.purity || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono">{l.pendingPieces}</td>
                    <td className="px-3 py-2 text-right font-mono">{g3(sent)}</td>
                    <td className="px-2 py-2"><input value={r.pieces || ''} onChange={(e) => set(l.id, 'pieces', e.target.value)} inputMode="numeric" placeholder="0" className={`${CELL} min-w-[3.5rem]`} aria-label={`Pieces ${l.barcode || l.product}`} /></td>
                    <td className="px-2 py-2"><input value={r.rejected || ''} onChange={(e) => set(l.id, 'rejected', e.target.value)} inputMode="numeric" placeholder="0" className={`${CELL} min-w-[3.5rem]`} aria-label="Rejected" /></td>
                    <td className="px-2 py-2"><input value={r.grossWt || ''} onChange={(e) => set(l.id, 'grossWt', e.target.value)} inputMode="decimal" placeholder={g3(sent)} className={CELL} aria-label="Gross back" /></td>
                    <td className="px-2 py-2"><input value={r.netWt || ''} onChange={(e) => set(l.id, 'netWt', e.target.value)} inputMode="decimal" placeholder="auto" className={CELL} aria-label="Net back" /></td>
                    <td className={`px-3 py-2 text-right font-mono ${v < 0 ? 'text-red-600' : v > 0 ? 'text-amber-600' : 'text-gray-400'}`}>{v === null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(3)}`}</td>
                    <td className="px-2 py-2"><input value={r.huids || ''} onChange={(e) => set(l.id, 'huids', e.target.value.toUpperCase())} placeholder={l.barcode ? 'e.g. AB12CD' : 'Scan HUIDs…'} className={`h-8 w-full min-w-[10rem] rounded-md border px-2 text-xs font-mono ${huidCount(l) > passed && passed >= 0 ? 'border-red-300' : 'border-gray-200'}`} aria-label="HUIDs" />
                      {num(r.pieces) > 0 && <span className="block text-[10px] text-gray-400">{huidCount(l)} / {Math.max(0, passed)} passed</span>}</td>
                    <td className="px-2 py-2"><input value={r.charge || ''} onChange={(e) => set(l.id, 'charge', e.target.value)} inputMode="decimal" placeholder={charge || '0'} className={`${CELL} min-w-[4rem]`} aria-label="Charge per piece" /></td>
                  </tr>
                ); })}
              </tbody>
            </table>
          </div>
          {msg && <div className="px-4 pt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
          <div className="flex flex-wrap items-center gap-3 p-4">
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks…" className={`${IN} flex-1 min-w-[12rem]`} />
            <span className="text-xs text-gray-500">{picked.length} line(s) · {picked.reduce((s, l) => s + num(rows[l.id]?.pieces), 0)} pcs</span>
            <button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save Receipt'}</button>
          </div>
        </div>
      )}
      {!issue && msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </>
  );
}

function ReceiptList({ reload }) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  useEffect(() => { const t = setTimeout(() => api.get('/inventory/hallmark/receipts', { params: { search: q || undefined, page } }).then((r) => setData(r.data)).catch(() => setData({ data: [], pages: 1 })), 250); return () => clearTimeout(t); }, [q, page, reload]);
  const rows = data?.data || [];
  return (
    <>
      <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search receipt or voucher no…" className={`${IN} max-w-sm`} />
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr><Th /><Th>Receipt No</Th><Th>Date</Th><Th>Issue Voucher</Th><Th>Centre</Th><Th right>Pcs</Th><Th right>Rejected</Th><Th right>Gross (g)</Th><Th right>HUIDs</Th><Th right>Charges</Th><Th>By</Th></tr></thead>
          <tbody>
            {!data && <Empty cols={11}>Loading…</Empty>}
            {data && !rows.length && <Empty cols={11}>No hallmark receipts yet.</Empty>}
            {rows.map((r) => (
              <Fragment key={r.id}>
                <tr className="border-b border-gray-50 text-xs">
                  <td className="pl-3"><button onClick={() => setOpen(open === r.id ? null : r.id)} aria-label="Show lines" className="p-1 text-gray-400">{open === r.id ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</button></td>
                  <td className="px-3 py-2.5 font-mono font-semibold text-gray-900">{r.receiptNo}</td><td className="px-3 py-2.5">{fmtDate(r.date)}</td><td className="px-3 py-2.5 font-mono">{r.issueNo}</td><td className="px-3 py-2.5">{r.center}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{r.pieces}</td><td className="px-3 py-2.5 text-right font-mono">{r.rejected || '—'}</td><td className="px-3 py-2.5 text-right font-mono">{g3(r.grossWt)}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{r.huids}</td><td className="px-3 py-2.5 text-right font-mono">{inr(r.charges)}</td><td className="px-3 py-2.5">{r.createdBy || '—'}</td>
                </tr>
                {open === r.id && <tr className="bg-gray-50/70"><td colSpan={11} className="px-6 py-3"><table className="w-full text-xs"><tbody className="font-mono">{r.lines.map((l) => (
                  <tr key={l.id}><td className="py-1 font-sans">{l.barcode || l.product}</td><td>{l.pieces} pcs{l.rejectedPieces ? ` (${l.rejectedPieces} rejected)` : ''}</td><td>{g3(l.grossWt)} g</td><td className="break-all">{l.huids.join(', ') || '—'}</td><td className="text-right">{inr(l.chargePerPiece)}/pc</td></tr>
                ))}</tbody></table></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>
    </>
  );
}

// ── Tracking Register ────────────────────────────────────

export function HallmarkRegisterPage() {
  const go = useGo();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [applied, setApplied] = useState({ q: '', status: '' });
  const [reload, setReload] = useState(0);
  const [s, setS] = useState(null);
  const onSummary = useCallback((x) => setS(x), []);
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={ClipboardList} title="Hallmark Tracking Register" badge="Assaying Logs" subtitle="Monitor assaying centre dispatches, receipts and the live status of hallmark vouchers" onRefresh={() => setReload((n) => n + 1)}>
        <Btn icon={Plus} onClick={() => go(...NAV.issue)}>Issue Outward</Btn>
        <Btn icon={ArrowDownLeft} dark onClick={() => go(...NAV.receipt)}>Receive Inward</Btn>
      </PageHead>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Total Vouchers', s?.total, Layers, 'bg-gray-50 text-gray-600', 'text-gray-900'], ['Pending Return', s?.pending, Clock, 'bg-amber-50 text-amber-600', 'text-amber-600'], ['Completed', s?.completed, CheckCircle2, 'bg-emerald-50 text-emerald-600', 'text-emerald-600'], ['Total Net Weight', s ? `${g3(s.netWt)}g` : undefined, Scale, 'bg-sky-50 text-sky-600', 'text-gray-900']].map(([l, v, I, t, c]) => (
          <div key={l} className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3"><span className={`w-11 h-11 rounded-xl flex items-center justify-center ${t}`}><I className="w-5 h-5" /></span><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{l}</p><p className={`text-xl font-bold font-mono ${c}`}>{v ?? '…'}</p></div></div>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); setApplied({ q: q.trim(), status }); }} className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72"><span className="absolute left-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-emerald-500" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search voucher no or barcode…" className={`${IN} pl-7`} aria-label="Search voucher" /></div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${IN.replace('w-full ', '')} w-44`} aria-label="Status"><option value="">All Statuses</option>{['ISSUED', 'PARTIAL', 'COMPLETED', 'CANCELLED'].map((x) => <option key={x} value={x}>{x[0] + x.slice(1).toLowerCase()}</option>)}</select>
        <button className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase"><Search className="w-4 h-4" /> Filter</button>
        {s?.pending > 0 && <span className="ml-auto flex items-center gap-1 text-xs text-amber-700"><AlertTriangle className="w-4 h-4" /> {s.pending} voucher(s) awaiting return</span>}
      </form>
      <IssueList reload={reload} status={applied.status} search={applied.q} onSummary={onSummary} />
    </div>
  );
}

