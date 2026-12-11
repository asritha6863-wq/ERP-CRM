import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wrench, Activity, CheckCircle2, ClipboardList, Plus, Trash2, Clock, Eye, Printer, Search, X, Play, Layers, LayoutGrid, ArrowUpRight, ArrowDownLeft,
  Database, User, AlertCircle, PackageCheck,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import { Alert, useFinanceMeta, today, fmtDate } from '../finance/financeUi.jsx';
import { ReasonDialog } from '../finance/TransactionPages.jsx';
import { useLookups } from './ProcurementPages.jsx';
import { errText, IN, LB, g3, inr, num, dt, Chip, PageHead, ScanBox, useScale, ScaleButton } from './skuKit.jsx';

// Inventory → Own Stock Repairs: send pieces from our own stock for repair (ON_REPAIR) and receive them back.

const TYPES = [['POLISH', 'Polish'], ['REPAIR', 'Repair'], ['RESIZE', 'Resize'], ['STONE_SETTING', 'Stone Setting'], ['RHODIUM', 'Rhodium'], ['SOLDERING', 'Soldering'], ['CLEANING', 'Cleaning'], ['OTHER', 'Other']];
const typeLabel = (t) => TYPES.find(([v]) => v === t)?.[1] || t;
const STAGES = ['PENDING', 'IN_PROGRESS', 'COMPLETED'];
const OPEN = ['PENDING', 'IN_PROGRESS'];
const TONE = { PENDING: 'bg-amber-50 text-amber-700 border-amber-200', IN_PROGRESS: 'bg-sky-50 text-sky-700 border-sky-200', COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200', CANCELLED: 'bg-red-50 text-red-600 border-red-200' };
const SChip = ({ s }) => <Chip s={s} tone={TONE[s]} />;
const CELL = 'h-8 w-full rounded-md border border-gray-200 px-2 text-xs focus:outline-none focus:border-brand-300';
const Th = ({ children, right }) => <th className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const Btn = ({ icon: Icon, children, dark, ...p }) => (
  <button {...p} className={`flex items-center gap-1.5 h-10 px-4 rounded-full text-xs font-bold ${dark ? 'bg-gray-900 hover:bg-brand-600 text-white uppercase tracking-wide' : 'bg-white border border-gray-200 text-gray-700 hover:text-gray-900'} disabled:opacity-50`}><Icon className="w-4 h-4" /> {children}</button>
);
const NAV = {
  dashboard: ['own-repair-dashboard', 'Repair Dashboard', '/inventory/own-repair-dashboard'],
  inward:    ['own-repair-inward', 'Repair Inward', '/inventory/own-repair-inward'],
  tracking:  ['own-repair-tracking', 'Repair Tracking', '/inventory/own-repair-tracking'],
  outward:   ['own-repair-outward', 'Repair Receipt (Outward)', '/inventory/own-repair-outward'],
  register:  ['own-repair-register', 'Repair Register', '/inventory/own-repair-register'],
};
function useGo() {
  const navigate = useNavigate();
  const { openTab } = useTabs();
  return (id, label, path) => { openTab({ id: `inv-own-repairs-${id}`, label, path }); navigate(path); };
}
/** Header buttons: every page except the current one */
function NavButtons({ current }) {
  const go = useGo();
  const btn = { dashboard: [LayoutGrid, 'Dashboard'], inward: [Plus, 'New Repair Inward'], tracking: [Activity, 'Tracking'], outward: [CheckCircle2, 'Outward'], register: [ClipboardList, 'Register'] };
  return Object.entries(btn).filter(([k]) => k !== current).map(([k, [I, l]]) => <Btn key={k} icon={I} dark={k === 'inward'} onClick={() => go(...NAV[k])}>{l}</Btn>);
}
const outwardFor = (go, j) => go(NAV.outward[0], NAV.outward[1], `${NAV.outward[2]}?job=${encodeURIComponent(j.jobNo)}`);

/** Printable issue voucher / receipt */
function printJob(j) {
  const w = window.open('', '_blank', 'width=900,height=900');
  if (!w) { alert('Allow pop-ups to print'); return; }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const rows = j.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.barcode)}</td><td>${esc([l.model, l.category].filter(Boolean).join(' · '))}</td><td>${esc(l.purity || '')}</td><td class="r">${g3(l.grossWt)}</td><td class="r">${g3(l.netWt)}</td><td>${esc(typeLabel(l.type))}${l.description ? ` · ${esc(l.description)}` : ''}</td><td class="r">${l.received ? g3(l.outGrossWt) : ''}</td><td class="r">${inr(l.total)}</td></tr>`).join('');
  w.document.write(`<!doctype html><html><head><title>${esc(j.jobNo)}</title><style>body{font-family:Arial,sans-serif;font-size:10pt;margin:14mm}h1{font-size:15pt;margin:0}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#f3f4f6;font-size:8pt}.r{text-align:right}.box{display:flex;justify-content:space-between;margin-top:8px}.sig{margin-top:40px;display:flex;justify-content:space-between}</style></head><body>
    <h1>Own Stock Repair ${j.status === 'COMPLETED' ? 'Receipt' : 'Issue Voucher'}</h1><div class="box"><div><b>${esc(j.jobNo)}</b><br>${esc(j.branch)}</div><div class="r">Issued: ${fmtDate(j.date)}<br>Expected: ${fmtDate(j.expectedDate)}</div></div>
    <p>${j.workerName ? `<b>Worker:</b> ${esc(j.workerName)}<br>` : ''}${j.remarks ? `<b>Remarks:</b> ${esc(j.remarks)}` : ''}</p>
    <table><thead><tr><th>#</th><th>Barcode</th><th>Item</th><th>Purity</th><th class="r">Gross (g)</th><th class="r">Net (g)</th><th>Repair</th><th class="r">Gross back (g)</th><th class="r">Value</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="r">Pieces ${j.qty} · Gross ${g3(j.grossWt)} g · Net ${g3(j.netWt)} g · Valuation ${inr(j.valuation)}${j.receivedQty ? `<br>Received ${j.receivedQty} · loss ${g3(j.lossWt)} g · added ${g3(j.addedWt)} g · charges ${inr(j.charges)}` : ''}</p>
    <div class="sig"><span>Issued by</span><span>Received by (worker)</span></div><script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

// ── Shared dialogs ───────────────────────────────────────

function Modal({ title, onClose, children, footer, wide }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-4xl' : 'max-w-md'} max-h-[90vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between px-5 pt-5 pb-3"><h2 className="text-lg font-bold">{title}</h2><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-100">{footer}</div>}
      </div>
    </div>
  );
}
/** Karigar picker plus an "in-house worker" name */
function WorkerFields({ value, onChange, karigars, optional }) {
  return (
    <>
      <label className="block"><span className={LB}>Assigned Worker{optional ? ' (optional)' : ''}</span>
        <select value={value.workerId === '' && value.inHouse ? '__inhouse' : value.workerId} onChange={(e) => onChange(e.target.value === '__inhouse' ? { workerId: '', inHouse: true, workerName: '' } : { workerId: e.target.value, inHouse: false, workerName: '' })} className={IN} aria-label="Assigned worker">
          <option value="">Select Worker</option>
          {karigars.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          <option value="__inhouse">In-house worker…</option>
        </select></label>
      {value.inHouse && <label className="block mt-2"><span className={LB}>Worker name</span><input value={value.workerName} onChange={(e) => onChange({ ...value, workerName: e.target.value })} placeholder="e.g. Showroom smith" className={IN} /></label>}
    </>
  );
}
const workerBody = (w) => (w.workerId ? { workerId: w.workerId } : w.inHouse && w.workerName.trim() ? { workerName: w.workerName.trim() } : {});
function StartDialog({ job, karigars, onClose, onDone }) {
  const [w, setW] = useState({ workerId: '', inHouse: false, workerName: '' });
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const body = workerBody(w);
  const start = async () => { setError(''); try { await api.post(`/inventory/own-repairs/${job.id}/start`, { ...body, note }); onDone(); } catch (e) { setError(errText(e, 'Could not start the job')); } };
  return (
    <Modal title={`Assign ${job.jobNo}`} onClose={onClose} footer={<><button onClick={onClose} className="px-4 h-9 rounded-lg text-sm text-gray-600">Cancel</button>
      <button onClick={start} disabled={!body.workerId && !body.workerName} className="px-5 h-9 rounded-lg bg-sky-600 text-white text-sm font-semibold disabled:opacity-50">Start Work</button></>}>
      <div className="space-y-3">
        <WorkerFields value={w} onChange={setW} karigars={karigars} />
        <label className="block"><span className={LB}>Note</span><input value={note} onChange={(e) => setNote(e.target.value)} className={IN} /></label>
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
function JobDialog({ job: j, onClose, onCancel }) {
  return (
    <Modal wide title={`${j.jobNo} · ${j.branch}`} onClose={onClose} footer={<>{onCancel && <button onClick={onCancel} className="px-4 h-9 rounded-lg text-sm text-red-600 mr-auto">Cancel job</button>}<button onClick={() => printJob(j)} className="flex items-center gap-1 px-4 h-9 rounded-lg border border-gray-200 text-sm"><Printer className="w-4 h-4" /> Print</button></>}>
      <div className="flex flex-wrap gap-4 text-xs text-gray-600 mb-3"><SChip s={j.status} /><span>Issued {fmtDate(j.date)} · expected {fmtDate(j.expectedDate)}</span>{j.workerName && <span>Worker: {j.workerName}</span>}{j.cancelReason && <span className="text-red-600">Cancelled: {j.cancelReason}</span>}</div>
      <div className="overflow-x-auto"><table className="w-full text-xs mb-4"><thead><tr className="text-[10px] uppercase text-gray-400"><th className="text-left py-1">Barcode</th><th className="text-left">Item</th><th className="text-left">Repair</th><th className="text-right">Gross in</th><th className="text-right">Net in</th><th className="text-right">Gross back</th><th className="text-right">Net back</th><th className="text-right">Loss / added</th><th className="text-right">Charge</th></tr></thead>
        <tbody>{j.lines.map((l) => <tr key={l.id} className="border-t border-gray-50"><td className="py-1.5 font-mono">{l.barcode}</td><td>{[l.model, l.category, l.purity].filter(Boolean).join(' · ')}</td><td>{typeLabel(l.type)}{l.description ? <span className="block text-[10px] text-gray-400">{l.description}</span> : null}</td>
          <td className="text-right font-mono">{g3(l.grossWt)}</td><td className="text-right font-mono">{g3(l.netWt)}</td><td className="text-right font-mono">{l.received ? g3(l.outGrossWt) : '—'}</td><td className="text-right font-mono">{l.received ? g3(l.outNetWt) : '—'}</td>
          <td className={`text-right font-mono ${l.lossWt ? 'text-red-600' : l.addedWt ? 'text-amber-600' : 'text-gray-400'}`}>{!l.received ? '—' : l.lossWt ? `−${g3(l.lossWt)}` : l.addedWt ? `+${g3(l.addedWt)}` : '0.000'}</td><td className="text-right font-mono">{l.received ? inr(l.charge) : '—'}</td></tr>)}</tbody></table></div>
      <p className="text-right text-xs text-gray-600">Valuation {inr(j.valuation)} · received {j.receivedQty}/{j.qty}{j.receivedQty > 0 && ` · loss ${g3(j.lossWt)} g · added ${g3(j.addedWt)} g · charges ${inr(j.charges)}`}</p>
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mt-4 mb-2">Lifecycle</p>
      <ol className="space-y-2">{j.events.map((e, i) => <li key={i} className="flex gap-3 text-xs"><SChip s={e.status} /><span className="text-gray-500 w-36 shrink-0">{dt(e.at)}</span><span className="text-gray-700">{e.note}{e.user ? ` · ${e.user}` : ''}</span></li>)}</ol>
    </Modal>
  );
}
/** View / start / cancel dialogs shared by the dashboard and tracking */
function useJobActions(refresh) {
  const { suppliers } = useLookups();
  const [viewing, setViewing] = useState(null);
  const [starting, setStarting] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const dialogs = (
    <>
      {viewing && <JobDialog job={viewing} onClose={() => setViewing(null)} onCancel={OPEN.includes(viewing.status) && !viewing.receivedQty ? () => { setCancelling(viewing); setViewing(null); } : null} />}
      {starting && <StartDialog job={starting} karigars={suppliers} onClose={() => setStarting(null)} onDone={() => { setStarting(null); refresh(); }} />}
      {cancelling && <ReasonDialog title={`Cancel ${cancelling.jobNo}?`} label="Reason * (all pieces go back to stock unchanged)" confirm="Cancel job" onClose={() => setCancelling(null)}
        onSubmit={async (reason) => { await api.post(`/inventory/own-repairs/${cancelling.id}/cancel`, { reason }); setCancelling(null); refresh(); }} />}
    </>
  );
  return { setViewing, setStarting, dialogs };
}
const Progress = ({ j }) => (
  <div className="min-w-[7rem]"><div className="h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className={`h-full ${j.status === 'CANCELLED' ? 'bg-red-300' : 'bg-brand-500'}`} style={{ width: `${j.status === 'CANCELLED' ? 100 : j.progress}%` }} /></div>
    <span className="text-[10px] text-gray-500">{j.status === 'CANCELLED' ? 'Cancelled' : `${j.receivedQty}/${j.qty} received`}</span></div>
);

// ── Dashboard ────────────────────────────────────────────

export function OwnRepairDashboardPage() {
  const go = useGo();
  const meta = useFinanceMeta();
  const [f, setF] = useState({ branchId: '', status: '', search: '' });
  const [applied, setApplied] = useState(f);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((n) => n + 1), []);
  const { setViewing, setStarting, dialogs } = useJobActions(refresh);
  useEffect(() => {
    setError('');
    const st = applied.status === 'OVERDUE' ? undefined : applied.status || undefined;
    api.get('/inventory/own-repairs', { params: { branchId: applied.branchId || undefined, status: st, overdue: applied.status === 'OVERDUE' ? 'true' : undefined, search: applied.search.trim() || undefined, page } })
      .then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load repairs')); setData({ data: [], total: 0, pages: 1, summary: {} }); });
  }, [applied, page, reload]);
  const s = data?.summary || {};
  const apply = (next) => { setApplied(next); setPage(1); };
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Wrench} title="Own Stock Repair Dashboard" badge="Internal Repairs" subtitle="Workflow monitor, internal repair jobs queue and real-time status overview" onRefresh={refresh}>
        <NavButtons current="dashboard" />
      </PageHead>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Total Repair Jobs', s.total, Wrench, 'bg-gray-50 text-gray-600', 'text-gray-900', ''], ['Pending Jobs', s.pending, Clock, 'bg-amber-50 text-amber-600', 'text-amber-600', 'PENDING'],
          ['In Progress', s.inProgress, Activity, 'bg-sky-50 text-sky-600', 'text-sky-600', 'IN_PROGRESS'], ['Completed', s.completed, CheckCircle2, 'bg-emerald-50 text-emerald-600', 'text-emerald-600', 'COMPLETED']].map(([l, v, I, t, c, st]) => (
          <button key={l} onClick={() => { const n = { ...f, status: st }; setF(n); apply(n); }} className={`text-left bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 ${applied.status === st && st ? 'ring-2 ring-brand-200' : ''}`}>
            <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${t}`}><I className="w-5 h-5" /></span><div><p className="text-[11px] font-semibold text-gray-500">{l}</p><p className={`text-2xl font-bold font-mono ${c}`}>{v ?? '…'}</p></div></button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); apply(f); }} className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 md:grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end">
        <label><span className={LB}>Branch</span><select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })} className={IN}><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label><span className={LB}>Status</span><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={IN}><option value="">All Statuses</option><option value="OPEN">Active (pending or in progress)</option><option value="OVERDUE">Overdue</option>{[...STAGES, 'CANCELLED'].map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}</select></label>
        <label><span className={LB}>Search SKU / Job</span><div className="relative"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} placeholder="ORJ/… or barcode" className={`${IN} pl-9`} /></div></label>
        <div className="flex gap-2"><button className="h-10 px-4 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold">Apply Filters</button>
          <button type="button" onClick={() => { const n = { branchId: '', status: '', search: '' }; setF(n); apply(n); }} className="h-10 px-4 rounded-lg border border-gray-200 text-xs font-semibold">Reset</button></div>
      </form>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr>{['#', 'Job Details', 'Current Status', 'Branch', 'Items', 'Progress', 'Action'].map((h) => <Th key={h} right={h === 'Action'}>{h}</Th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={7} className="px-4 py-14 text-center"><Layers className="w-6 h-6 mx-auto text-gray-300 mb-2" /><p className="text-sm font-semibold text-gray-700">No repairs found</p><p className="text-xs text-gray-400">Try adjusting your filters or create a new inward repair job</p></td></tr>}
            {rows.map((j, i) => (
              <tr key={j.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2.5 text-gray-400">{(page - 1) * 20 + i + 1}</td>
                <td className="px-3 py-2.5"><button onClick={() => setViewing(j)} className="font-mono font-semibold text-brand-600">{j.jobNo}</button><span className="block text-[10px] text-gray-400">{fmtDate(j.date)}{j.workerName ? ` · ${j.workerName}` : ''}{j.expectedDate ? ` · due ${fmtDate(j.expectedDate)}` : ''}</span></td>
                <td className="px-3 py-2.5"><span className="flex flex-wrap gap-1"><SChip s={j.status} />{j.overdue && <Chip s="Overdue" tone="bg-red-50 text-red-600 border-red-200" />}</span></td>
                <td className="px-3 py-2.5">{j.branch}</td>
                <td className="px-3 py-2.5"><b>{j.qty}</b> pcs · <span className="font-mono">{g3(j.grossWt)} g</span><span className="block text-[10px] text-gray-400 truncate max-w-[16rem]">{j.lines.map((l) => l.barcode).join(', ')}</span></td>
                <td className="px-3 py-2.5"><Progress j={j} /></td>
                <td className="px-3 py-2.5"><div className="flex justify-end gap-1">
                  <button onClick={() => setViewing(j)} aria-label="View" className="p-1.5 text-gray-500 hover:text-gray-900"><Eye className="w-4 h-4" /></button>
                  {j.status === 'PENDING' && <button onClick={() => setStarting(j)} className="flex items-center gap-1 h-8 px-3 rounded-lg bg-sky-600 text-white text-[10px] font-bold uppercase"><Play className="w-3.5 h-3.5" /> Start</button>}
                  {OPEN.includes(j.status) && <button onClick={() => outwardFor(go, j)} className="flex items-center gap-1 h-8 px-3 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-[10px] font-bold uppercase"><PackageCheck className="w-3.5 h-3.5" /> Receive</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={20} onPage={setPage} />}
      {dialogs}
    </div>
  );
}

// ── Inward (issue voucher) ───────────────────────────────

export function OwnRepairInwardPage() {
  const meta = useFinanceMeta();
  const { suppliers } = useLookups();
  const [key, setKey] = useState(0);
  const [branchId, setBranchId] = useState('');
  const [w, setW] = useState({ workerId: '', inHouse: false, workerName: '' });
  const [expected, setExpected] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toLocaleDateString('en-CA'); });
  const [remarks, setRemarks] = useState('');
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const reset = () => { setItems([]); setRemarks(''); setW({ workerId: '', inHouse: false, workerName: '' }); setMsg(null); setBusy(false); setKey((n) => n + 1); };
  const scan = async (code) => {
    setMsg(null);
    if (!branchId) return setMsg({ tone: 'red', text: 'Choose the branch first' });
    if (items.some((x) => x.barcode === code)) return setMsg({ tone: 'amber', text: `${code} is already on this voucher` });
    setBusy(true);
    try {
      const { data } = await api.get('/inventory/own-repairs/piece', { params: { barcode: code, branchId } });
      setItems((l) => [...l, { ...data, type: 'REPAIR', description: '' }]);
      if (data.rateMissing) setMsg({ tone: 'amber', text: `No metal rate is set for ${data.purity || 'this purity'} at this branch, so the metal value of ${data.barcode} is ₹0.` });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Barcode not found') }); } finally { setBusy(false); }
  };
  const setRow = (id, f, v) => setItems((l) => l.map((x) => (x.id === id ? { ...x, [f]: v } : x)));
  const tot = items.reduce((s, r) => ({ gross: s.gross + num(r.grossWt), net: s.net + num(r.netWt), total: s.total + num(r.total) }), { gross: 0, net: 0, total: 0 });
  const save = async () => {
    setMsg(null);
    if (w.inHouse && !w.workerName.trim()) return setMsg({ tone: 'red', text: 'Enter the in-house worker name, or choose a karigar' });
    setBusy(true);
    try {
      const { data } = await api.post('/inventory/own-repairs', { branchId, ...workerBody(w), expectedDate: expected || null, remarks,
        lines: items.map((r) => ({ barcode: r.barcode, type: r.type, description: r.description })) });
      printJob(data);
      reset();
      setMsg({ tone: 'green', text: `${data.jobNo} issued: ${data.qty} piece(s), ${g3(data.grossWt)} g. The pieces are now marked "On Repair".` });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save the issue voucher') }); setBusy(false); }
  };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Wrench} title="Own Stock Repair Inward" badge="Internal Repairs" subtitle="Initiate internal inventory maintenance, barcode scanning, issue logging & valuation" onRefresh={reset}>
        <NavButtons current="inward" />
      </PageHead>
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_20rem] gap-4">
        <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><User className="w-4 h-4" /> Logistics & Branch Information</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label><span className={LB}>Branch *</span><select value={branchId} onChange={(e) => { if (items.length && !window.confirm('Changing the branch clears the scanned pieces. Continue?')) return; setBranchId(e.target.value); setItems([]); }} className={IN} aria-label="Branch"><option value="">Select Branch</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <div><WorkerFields value={w} onChange={setW} karigars={suppliers} optional /></div>
            <label><span className={LB}>Expected Completion</span><input type="date" value={expected} min={today()} onChange={(e) => setExpected(e.target.value)} className={IN} /></label>
            <label className="md:col-span-3"><span className={LB}>Project Remarks</span><input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Internal notes or special rework requirements…" className={IN} /></label>
          </div>
        </div>
        <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-col gap-3">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><Search className="w-4 h-4" /> Scan Barcode / SKU</p>
          <ScanBox key={key} onScan={scan} busy={busy} placeholder="E.G. BAR12345" button="Add" />
          <p className="text-[11px] text-gray-400 mt-auto">Scan pieces that are in stock at the chosen branch. Each one loads its weights and today's valuation.</p>
        </div>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50"><tr>{['#', 'Barcode / Tag', 'Product / Category', 'Purity', 'Gross (g)', 'Net (g)', 'Pure (g)', 'Purchase (₹)', 'Metal (₹)', 'Making (₹)', 'Tax (₹)', 'Total (₹)', 'Repair Type & Description', 'Op'].map((h, i) => <Th key={i} right={i >= 4 && i <= 11}>{h}</Th>)}</tr></thead>
          <tbody>
            {!items.length && <tr><td colSpan={14} className="px-4 py-14 text-center"><Layers className="w-6 h-6 mx-auto text-gray-300 mb-2" /><p className="text-sm text-gray-600">No stock items added for repair</p><p className="text-xs text-gray-400">Scan or enter barcodes in the scan card above</p></td></tr>}
            {items.map((r, i) => (
              <tr key={r.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2 text-gray-400">{i + 1}</td>
                <td className="px-3 py-2 font-mono font-semibold">{r.barcode}</td>
                <td className="px-3 py-2">{r.model}<span className="block text-[10px] text-gray-400">{[r.product, r.category].filter(Boolean).join(' · ')}</span></td>
                <td className="px-3 py-2">{r.purity || '—'}</td>
                <td className="px-3 py-2 text-right font-mono">{g3(r.grossWt)}</td><td className="px-3 py-2 text-right font-mono">{g3(r.netWt)}</td><td className="px-3 py-2 text-right font-mono">{g3(r.pureWt)}</td>
                <td className="px-3 py-2 text-right font-mono">{r.purchase === null ? '—' : inr(r.purchase)}</td><td className="px-3 py-2 text-right font-mono">{inr(r.metal)}</td>
                <td className="px-3 py-2 text-right font-mono">{inr(r.making)}</td><td className="px-3 py-2 text-right font-mono">{inr(r.tax)}</td><td className="px-3 py-2 text-right font-mono font-semibold">{inr(r.total)}</td>
                <td className="px-2 py-2"><div className="flex gap-1 min-w-[16rem]"><select value={r.type} onChange={(e) => setRow(r.id, 'type', e.target.value)} className={`${CELL} w-28`} aria-label="Repair type">{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  <input value={r.description} onChange={(e) => setRow(r.id, 'description', e.target.value)} placeholder="What needs fixing" className={CELL} aria-label="Description" /></div></td>
                <td className="px-2 py-2"><button onClick={() => setItems((l) => l.filter((x) => x.id !== r.id))} aria-label="Remove" className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-wrap items-center gap-4">
        <span className="text-[11px] font-bold uppercase tracking-wider text-gray-700">Voucher Totals:</span>
        <span className="text-xs text-gray-600">Pieces: <b className="font-mono">{items.length}</b></span>
        <span className="text-xs text-gray-600">Gross Wt: <b className="font-mono">{tot.gross.toFixed(3)}g</b></span>
        <span className="text-xs text-gray-600">Net Wt: <b className="font-mono">{tot.net.toFixed(3)}g</b></span>
        <span className="text-xs text-gray-600">Total Valuation: <b className="font-mono">{inr(tot.total)}</b></span>
        <button onClick={save} disabled={busy || !items.length || !branchId} className="ml-auto flex items-center gap-1.5 h-11 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-40"><CheckCircle2 className="w-4 h-4" /> {busy ? 'Saving…' : 'Generate Issue Voucher'}</button>
      </div>
    </div>
  );
}

// ── Tracking ─────────────────────────────────────────────

export function OwnRepairTrackingPage() {
  const go = useGo();
  const meta = useFinanceMeta();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('OPEN');
  const [branchId, setBranchId] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((n) => n + 1), []);
  const { setViewing, setStarting, dialogs } = useJobActions(refresh);
  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [search, status, branchId]);
  useEffect(() => {
    setError('');
    const st = status === 'OVERDUE' ? undefined : status || undefined;
    api.get('/inventory/own-repairs', { params: { search: search || undefined, status: st, overdue: status === 'OVERDUE' ? 'true' : undefined, branchId: branchId || undefined, page, limit: 24 } })
      .then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load repairs')); setData({ data: [], total: 0, pages: 1 }); });
  }, [search, status, branchId, page, reload]);
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Activity} title="Own Stock Repair Tracking" badge="Internal Repairs" subtitle="Worker assignment, stage progress and overdue follow-up of internal repairs" onRefresh={refresh}>
        <NavButtons current="tracking" />
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search job no, barcode or worker…" className={`${IN} pl-9`} aria-label="Search repairs" /></div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${IN.replace('w-full ', '')} w-48`} aria-label="Status"><option value="">All Statuses</option><option value="OPEN">Active</option><option value="OVERDUE">Overdue</option>{[...STAGES, 'CANCELLED'].map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}</select>
        <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={`${IN.replace('w-full ', '')} w-52`} aria-label="Branch"><option value="">All Branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      </div>
      {error && <Alert>{error}</Alert>}
      {!data && <p className="text-sm text-gray-400 px-1">Loading…</p>}
      {data && !rows.length && <div className="bg-white rounded-2xl shadow-soft py-12 text-center text-sm text-gray-400">No repair jobs found.</div>}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {rows.map((j) => { const stage = STAGES.indexOf(j.status); return (
          <div key={j.id} className="bg-white rounded-2xl shadow-soft p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{j.branch}</p><p className="font-mono text-sm font-bold text-brand-600">{j.jobNo}</p></div><span className="flex flex-col items-end gap-1"><SChip s={j.status} />{j.overdue && <Chip s="Overdue" tone="bg-red-50 text-red-600 border-red-200" />}</span></div>
            <div className="flex items-center gap-3"><span className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center"><User className="w-4 h-4 text-gray-500" /></span><div className="min-w-0"><p className="text-sm font-semibold text-gray-900 truncate">{j.workerName || 'No worker assigned'}</p><p className="text-[11px] text-gray-400 truncate">{j.lines.map((l) => l.barcode).join(', ')}</p></div></div>
            <div className="flex items-end justify-between text-xs"><span><span className="block text-[10px] uppercase text-gray-400">Pieces / gross</span><b className="font-mono">{j.qty} · {g3(j.grossWt)} g</b></span><span className="text-right"><span className="block text-[10px] uppercase text-gray-400">Est. completion</span><span className={j.overdue ? 'text-red-600 font-semibold' : ''}>{fmtDate(j.expectedDate)}</span></span></div>
            <div className="grid grid-cols-3 gap-1">{STAGES.map((st, i) => <span key={st} className={`h-1.5 rounded-full ${j.status === 'CANCELLED' ? 'bg-red-200' : i <= stage ? 'bg-brand-500' : 'bg-gray-200'}`} title={st} />)}</div>
            <Progress j={j} />
            <div className="flex gap-2 mt-auto">
              <button onClick={() => setViewing(j)} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg border border-gray-200 text-[11px] font-semibold uppercase"><Eye className="w-3.5 h-3.5" /> View</button>
              <button onClick={() => printJob(j)} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg border border-gray-200 text-[11px] font-semibold uppercase"><Printer className="w-3.5 h-3.5" /> Print</button>
              {j.status === 'PENDING' && <button onClick={() => setStarting(j)} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg bg-sky-600 text-white text-[11px] font-bold uppercase"><Play className="w-3.5 h-3.5" /> Start</button>}
              {j.status === 'IN_PROGRESS' && <button onClick={() => outwardFor(go, j)} className="flex-1 flex items-center justify-center gap-1 h-9 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-[11px] font-bold uppercase"><PackageCheck className="w-3.5 h-3.5" /> Receive</button>}
            </div>
          </div>
        ); })}
      </div>
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={24} onPage={setPage} />}
      {dialogs}
    </div>
  );
}

// ── Receipt (outward) ────────────────────────────────────

export function OwnRepairOutwardPage() {
  const [job, setJob] = useState(null);
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get('job') || '');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const find = async (no) => {
    setMsg(null); setBusy(true);
    try { const { data } = await api.get('/inventory/own-repairs/find', { params: { no } }); setJob(data); if (!OPEN.includes(data.status)) setMsg({ tone: 'amber', text: `${data.jobNo} is already ${data.status.toLowerCase()}.` }); }
    catch (e) { setJob(null); setMsg({ tone: 'red', text: errText(e, 'Job not found') }); } finally { setBusy(false); }
  };
  useEffect(() => { if (code) find(code); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={ArrowUpRight} title="Own Stock Repair Outward" badge="Internal Repairs" subtitle="Receive repaired inventory, record process loss & additional metal, and update stock" onRefresh={() => job && find(job.jobNo)}>
        <NavButtons current="outward" />
      </PageHead>
      <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) find(code.trim()); }} className="bg-white rounded-2xl shadow-soft p-3 flex gap-2">
        <div className="relative flex-1"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="SCAN OR ENTER JOB ID OR BARCODE…" className={`${IN} pl-9 font-mono`} aria-label="Job number or barcode" /></div>
        <button disabled={busy || !code.trim()} className="h-10 px-5 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:bg-gray-400">Search Job</button>
      </form>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!job ? (
        <div className="bg-white rounded-2xl shadow-soft py-14 text-center"><span className="mx-auto mb-3 flex w-12 h-12 items-center justify-center rounded-xl bg-gray-50 text-gray-400"><Database className="w-6 h-6" /></span><p className="text-sm font-semibold text-gray-800">Awaiting Job Selection</p><p className="text-xs text-gray-500">Search for an active repair job or barcode above to begin receiving inventory.</p></div>
      ) : <Receive key={`${job.id}-${job.receivedQty}`} job={job} onDone={(j, n) => { setJob(j); setMsg({ tone: 'green', text: `${n} piece(s) received back into stock${j.status === 'COMPLETED' ? `. ${j.jobNo} is completed.` : `. ${j.qty - j.receivedQty} still out for repair.`}` }); }} />}
    </div>
  );
}

function Receive({ job: j, onDone }) {
  const open = OPEN.includes(j.status);
  const pending = j.lines.filter((l) => !l.received);
  const [rows, setRows] = useState(() => Object.fromEntries(pending.map((l) => [l.id, { pick: true, gross: String(l.grossWt), net: '', charge: '', note: '' }])));
  const [date, setDate] = useState(today());
  const [focus, setFocus] = useState(pending[0]?.id || null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const scale = useScale();
  const set = (id, f, v) => setRows((r) => ({ ...r, [id]: { ...r[id], [f]: v } }));
  const netOf = (l) => { const r = rows[l.id]; return r.net !== '' ? num(r.net) : Math.max(0, num(r.gross) - (l.grossWt - l.netWt)); };
  const picked = pending.filter((l) => rows[l.id]?.pick);
  const tot = useMemo(() => picked.reduce((s, l) => { const d = netOf(l) - l.netWt; return { loss: s.loss + Math.max(0, -d), added: s.added + Math.max(0, d), charge: s.charge + num(rows[l.id].charge) }; }, { loss: 0, added: 0, charge: 0 }), [rows, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const receive = async () => {
    setMsg(null);
    if (!picked.length) return setMsg({ tone: 'red', text: 'Tick at least one piece to receive' });
    setBusy(true);
    try {
      const { data } = await api.post(`/inventory/own-repairs/${j.id}/receive`, { date, lines: picked.map((l) => ({ id: l.id, outGrossWt: rows[l.id].gross, outNetWt: rows[l.id].net || undefined, charge: rows[l.id].charge || 0, note: rows[l.id].note })) });
      onDone(data, picked.length);
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not receive the pieces') }); setBusy(false); }
  };
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_20rem] gap-4 items-start">
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="mr-auto"><p className="font-mono text-base font-bold text-brand-600">{j.jobNo}</p><p className="text-xs text-gray-600">{j.branch}{j.workerName ? ` · ${j.workerName}` : ''}</p><p className="text-[11px] text-gray-400">Issued {fmtDate(j.date)} · expected {fmtDate(j.expectedDate)} · {j.receivedQty}/{j.qty} received</p></div>
          {open && pending.length > 0 && <ScaleButton scale={scale} onUse={(wt) => focus && rows[focus] && set(focus, 'gross', wt.toFixed(3))} />}
          <SChip s={j.status} />
        </div>
        <div className="overflow-x-auto"><table className="w-full">
          <thead className="bg-gray-50"><tr>{['', 'Barcode / Item', 'Repair', 'Gross In', 'Net In', 'Gross Back', 'Net Back', 'Loss / Added', 'Charge ₹', 'Note'].map((h, i) => <Th key={i} right={i >= 3 && i <= 8}>{h}</Th>)}</tr></thead>
          <tbody>{j.lines.map((l) => {
            const r = rows[l.id];
            const net = r ? netOf(l) : l.outNetWt;
            const d = l.received ? (l.addedWt || 0) - (l.lossWt || 0) : net - l.netWt;
            return (
              <tr key={l.id} className={`border-b border-gray-50 text-xs ${focus === l.id ? 'bg-brand-50/40' : ''}`} onClick={() => r && setFocus(l.id)}>
                <td className="px-3 py-2">{r ? <input type="checkbox" checked={r.pick} onChange={(e) => set(l.id, 'pick', e.target.checked)} aria-label={`Receive ${l.barcode}`} /> : <CheckCircle2 className="w-4 h-4 text-emerald-500" />}</td>
                <td className="px-3 py-2"><span className="font-mono font-semibold">{l.barcode}</span><span className="block text-[10px] text-gray-400">{[l.model, l.category, l.purity].filter(Boolean).join(' · ')}</span></td>
                <td className="px-3 py-2">{typeLabel(l.type)}{l.description && <span className="block text-[10px] text-gray-400">{l.description}</span>}</td>
                <td className="px-3 py-2 text-right font-mono">{g3(l.grossWt)}</td><td className="px-3 py-2 text-right font-mono">{g3(l.netWt)}</td>
                <td className="px-2 py-2 text-right">{r ? <input value={r.gross} onFocus={() => setFocus(l.id)} onChange={(e) => set(l.id, 'gross', e.target.value)} inputMode="decimal" className={`${CELL} w-24 text-right font-mono`} aria-label={`Gross back ${l.barcode}`} /> : <span className="font-mono">{g3(l.outGrossWt)}</span>}</td>
                <td className="px-2 py-2 text-right">{r ? <input value={r.net} onFocus={() => setFocus(l.id)} onChange={(e) => set(l.id, 'net', e.target.value)} inputMode="decimal" placeholder={net.toFixed(3)} className={`${CELL} w-24 text-right font-mono`} aria-label={`Net back ${l.barcode}`} /> : <span className="font-mono">{g3(l.outNetWt)}</span>}</td>
                <td className={`px-3 py-2 text-right font-mono ${d < -0.0005 ? 'text-red-600' : d > 0.0005 ? 'text-amber-600' : 'text-gray-400'}`}>{d > 0.0005 ? '+' : ''}{d.toFixed(3)}</td>
                <td className="px-2 py-2 text-right">{r ? <input value={r.charge} onChange={(e) => set(l.id, 'charge', e.target.value)} inputMode="decimal" placeholder="0" className={`${CELL} w-20 text-right font-mono`} aria-label={`Charge ${l.barcode}`} /> : <span className="font-mono">{inr(l.charge)}</span>}</td>
                <td className="px-2 py-2">{r ? <input value={r.note} onChange={(e) => set(l.id, 'note', e.target.value)} className={`${CELL} min-w-[8rem]`} aria-label={`Note ${l.barcode}`} /> : <span className="text-gray-500">{l.receiptNote || `Received ${fmtDate(l.receivedAt)}`}</span>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <p className="px-4 py-3 text-[11px] text-gray-400">Weigh each piece as it comes back. Net weight defaults to the new gross minus the original stone weight. A loss shows in red, metal added in amber.</p>
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-800">Receipt Summary</p>
        {[['Pieces ticked', `${picked.length} of ${pending.length}`], ['Process loss', `${tot.loss.toFixed(3)} g`], ['Metal added', `${tot.added.toFixed(3)} g`], ['Repair charges', inr(tot.charge)]].map(([l, v]) => <div key={l} className="flex justify-between text-sm"><span className="text-gray-500">{l}</span><b className="font-mono">{v}</b></div>)}
        {open ? <>
          <label className="block"><span className={LB}>Receipt date</span><input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} className={IN} /></label>
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <button onClick={receive} disabled={busy || !picked.length} className="w-full flex items-center justify-center gap-1.5 h-11 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase disabled:opacity-50"><ArrowDownLeft className="w-4 h-4" /> {busy ? 'Saving…' : 'Receive & Update Stock'}</button>
          <p className="text-[10px] text-gray-400">Received pieces go back in stock with the new weights. The repair charge is recorded on the job; no accounting voucher is posted.</p>
        </> : <button onClick={() => printJob(j)} className="w-full flex items-center justify-center gap-1.5 h-10 rounded-full border border-gray-200 text-xs font-bold uppercase"><Printer className="w-4 h-4" /> Print Receipt</button>}
      </div>
    </div>
  );
}

// ── Register ─────────────────────────────────────────────

export function OwnRepairRegisterPage() {
  const meta = useFinanceMeta();
  const first = useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA'); }, []);
  const [f, setF] = useState({ branchId: '', from: first, to: today() });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const run = useCallback((p) => { setError(''); api.get('/inventory/own-repairs/register', { params: { ...p, branchId: p.branchId || undefined } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not build the register')); setData({ rows: [], totals: {} }); }); }, []);
  useEffect(() => { run(f); }, [reload]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = data?.totals || {};
  const Pair = ({ q, w, tone = '' }) => <><td className={`px-3 py-2 text-right font-mono ${tone}`}>{q || 0}</td><td className={`px-3 py-2 text-right font-mono ${tone}`}>{g3(w || 0)}g</td></>;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={ClipboardList} title="Own Stock Repair Register" badge="Internal Repairs" subtitle="Comprehensive stock reconciliation & opening/closing movements for internal repairs" onRefresh={() => setReload((n) => n + 1)}>
        <NavButtons current="register" />
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-wrap items-end gap-3">
        <label className="w-56"><span className={LB}>Branch</span><select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })} className={IN}><option value="">All branches</option>{meta.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="w-40"><span className={LB}>From Date</span><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={IN} /></label>
        <label className="w-40"><span className={LB}>To Date</span><input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={IN} /></label>
        <button onClick={() => run(f)} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase"><Search className="w-4 h-4" /> Generate Report</button>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-[10px] font-bold uppercase tracking-wider"><th className="px-3 py-2 text-left text-gray-500">SKU / Item Details</th>
              <th colSpan={2} className="px-3 py-2 text-gray-500 bg-gray-50">Opening Balance</th><th colSpan={2} className="px-3 py-2 text-emerald-700 bg-emerald-50">Inward Movement</th>
              <th colSpan={2} className="px-3 py-2 text-amber-700 bg-amber-50">Outward Movement</th><th colSpan={2} className="px-3 py-2 text-gray-700 bg-sky-50">Closing Balance</th></tr>
            <tr className="border-b border-gray-100"><Th>Item name</Th>{Array.from({ length: 4 }).flatMap((_, i) => [<Th key={`q${i}`} right>Qty</Th>, <Th key={`w${i}`} right>Weight (g)</Th>])}</tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={9} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !data.rows.length && <tr><td colSpan={9} className="px-4 py-12 text-center"><Clock className="w-6 h-6 mx-auto text-gray-300 mb-2" /><p className="text-sm text-gray-500">No transaction history in this period</p></td></tr>}
            {data?.rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-50 text-xs">
                <td className="px-3 py-2"><span className="font-mono font-semibold text-gray-900">{r.barcode}</span> <span className="text-gray-700">{r.item}</span><span className="block text-[11px] text-gray-500">{r.jobNo} · {fmtDate(r.date)} · {typeLabel(r.type)} · <SChip s={r.status} /></span></td>
                <Pair q={r.openingQty} w={r.openingWt} /><Pair q={r.inwardQty} w={r.inwardWt} tone="text-emerald-700" /><Pair q={r.outwardQty} w={r.outwardWt} tone="text-amber-700" /><Pair q={r.closingQty} w={r.closingWt} />
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="bg-gray-900 text-white text-xs font-bold"><td className="px-3 py-3 uppercase tracking-wider text-[10px]">Period Summary Total</td>
            <Pair q={t.openingQty} w={t.openingWt} /><Pair q={t.inwardQty} w={t.inwardWt} tone="text-emerald-300" /><Pair q={t.outwardQty} w={t.outwardWt} tone="text-amber-300" /><Pair q={t.closingQty} w={t.closingWt} /></tr></tfoot>
        </table>
      </div>
      {data?.rows.some((r) => r.closingQty) && <p className="flex items-center gap-1.5 text-[11px] text-gray-500"><AlertCircle className="w-3.5 h-3.5" /> Closing balance = pieces still out for repair at the end of the period.</p>}
    </div>
  );
}
