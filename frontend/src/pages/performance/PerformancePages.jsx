import { useState, useEffect, useMemo, useCallback, Fragment } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Target, TrendingUp, Award, CreditCard, Plus, Search, X, Pencil, Trash2, CheckCircle2, Activity, Clock, Building2, BarChart3, Info, RefreshCw, ChevronDown, ChevronRight } from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import { Alert, useFinanceMeta, today, fmtDate } from '../finance/financeUi.jsx';
import { errText, IN, LB, inr, Chip, PageHead } from '../inventory/skuKit.jsx';
import { PERFORMANCE_ITEMS } from '../../components/layout/performanceMenu.js';

// Performance module: staff and branch targets, incentive rules and the incentives earned on invoices.

const METRICS = [['SALES_VALUE', 'Sales Value (₹)'], ['SALES_WEIGHT', 'Sales Weight (g)'], ['SALES_QTY', 'Quantity (pieces)'], ['INVOICE_COUNT', 'Invoices (count)']];
const BRANCH_METRICS = [['SALES_VALUE', 'Overall Sales Value (₹)'], ['SALES_WEIGHT', 'Sales Weight (g)'], ['SALES_QTY', 'Volume (pieces)'], ['INVOICE_COUNT', 'Invoices (count)']];
const CYCLES = [['MONTHLY', 'Monthly'], ['QUARTERLY', 'Quarterly'], ['YEARLY', 'Yearly (Apr–Mar)'], ['CUSTOM', 'Custom dates']];
const metricLabel = (m) => METRICS.find(([k]) => k === m)?.[1] || m;
const fmtGoal = (m, v) => (m === 'SALES_VALUE' ? inr(v) : m === 'SALES_WEIGHT' ? `${Number(v).toFixed(3)} g` : Number(v).toLocaleString('en-IN'));
const ST_TONE = { ACHIEVED: 'bg-emerald-50 text-emerald-700 border-emerald-200', IN_PROGRESS: 'bg-sky-50 text-sky-700 border-sky-200', PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  MISSED: 'bg-red-50 text-red-600 border-red-200', INACTIVE: 'bg-gray-100 text-gray-500 border-gray-200', PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200', CANCELLED: 'bg-gray-100 text-gray-500 border-gray-200' };
const SChip = ({ s }) => <Chip s={s} tone={ST_TONE[s]} />;
const Th = ({ children, right }) => <th className={`px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}>{children}</th>;
const DarkBtn = ({ icon: Icon, children, ...p }) => <button {...p} className={`flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50 ${p.className || ''}`}><Icon className="w-4 h-4" /> {children}</button>;
const PinkBtn = ({ children, ...p }) => <button {...p} className={`h-12 rounded-2xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wider shadow-lg shadow-brand-500/20 disabled:opacity-50 ${p.className || ''}`}>{children}</button>;
const SoftBtn = ({ children, ...p }) => <button {...p} className={`h-12 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-bold uppercase tracking-wider text-gray-500 ${p.className || ''}`}>{children}</button>;

function PerfHead({ icon, title, badge, subtitle, onRefresh, children }) {
  const navigate = useNavigate();
  const { openTab } = useTabs();
  const { pathname } = useLocation();
  return (
    <div className="space-y-3">
      <PageHead icon={icon} title={title} badge={badge} subtitle={subtitle} onRefresh={onRefresh}>{children}</PageHead>
      <div className="inline-flex flex-wrap gap-1 rounded-xl border border-gray-200 bg-white p-1">
        {PERFORMANCE_ITEMS.map((t) => { const on = pathname === t.path; const I = t.icon; return (
          <button key={t.id} onClick={() => { openTab({ id: t.id, label: t.label, path: t.path }); navigate(t.path); }} aria-pressed={on} className={`flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold ${on ? 'bg-gray-100 text-gray-900' : 'text-gray-600 hover:text-gray-900'}`}><I className="w-3.5 h-3.5" /> {t.label}</button>
        ); })}
      </div>
    </div>
  );
}
function Modal({ title, onClose, children, size = 'max-w-2xl' }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-3xl shadow-2xl w-full ${size} max-h-[92vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between px-7 py-5 border-b border-gray-100"><h2 className="text-base font-bold uppercase text-gray-900">{title}</h2><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-300 hover:text-gray-600" /></button></div>
        <div className="flex-1 overflow-y-auto px-7 py-6">{children}</div>
      </div>
    </div>
  );
}
const Stat = ({ label, value, icon: Icon, tone }) => (
  <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3"><span className={`w-11 h-11 rounded-xl flex items-center justify-center ${tone}`}><Icon className="w-5 h-5" /></span><div><p className="text-[11px] font-semibold text-gray-500">{label}</p><p className="text-xl font-bold font-mono text-gray-900">{value ?? '…'}</p></div></div>
);
const Empty = ({ icon: Icon, title, text, action }) => (
  <tr><td colSpan={9} className="px-4 py-14 text-center"><span className="mx-auto mb-3 flex w-12 h-12 items-center justify-center rounded-xl bg-gray-50 text-gray-400"><Icon className="w-6 h-6" /></span><p className="text-sm font-semibold text-gray-800">{title}</p><p className="text-xs text-gray-500 mb-4">{text}</p>{action}</td></tr>
);
const useStaff = () => {
  const [rows, setRows] = useState([]);
  useEffect(() => { api.get('/users/staff').then((r) => setRows((r.data.data || r.data || []).filter((u) => u.isActive !== false))).catch(() => setRows([])); }, []);
  return rows;
};
const Progress = ({ t }) => (
  <div className="min-w-[10rem]"><div className="flex justify-between text-[10px] text-gray-500"><span>{fmtGoal(t.metric, t.achieved)} of {fmtGoal(t.metric, t.goal)}</span><b className={t.percent >= 100 ? 'text-emerald-600' : 'text-gray-700'}>{t.percent}%</b></div>
    <div className="mt-1 h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className={`h-full ${t.percent >= 100 ? 'bg-emerald-500' : 'bg-brand-500'}`} style={{ width: `${Math.min(100, t.percent)}%` }} /></div></div>
);

// ── Staff / Branch targets ───────────────────────────────

function useTargets(kind) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setError(''); api.get('/performance/targets', { params: { kind, search: search || undefined } }).then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load targets')); setData({ data: [], summary: {} }); }); }, [kind, search, reload]);
  const refresh = useCallback(() => setReload((n) => n + 1), []);
  const del = async (t) => { if (!window.confirm('Delete this target?')) return; try { setData((await api.delete(`/performance/targets/${t.id}`)).data); } catch (e) { setError(errText(e, 'Could not delete')); } };
  return { data, setData, error, refresh, q, setQ, del };
}

export function StaffTargetsPage() {
  const { data, setData, error, refresh, q, setQ, del } = useTargets('STAFF');
  const [editing, setEditing] = useState(null);
  const s = data?.summary || {};
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PerfHead icon={Target} title="Staff Targets" badge="Sales Goals" subtitle="Set, track, and manage sales & weight target allocations for staff members" onRefresh={refresh}>
        <div className="flex items-center gap-3 h-12 px-4 rounded-2xl bg-white border border-gray-200"><span className="text-right"><span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">Active Targets</span><span className="block text-base font-bold font-mono">{s.active ?? '…'}</span></span><Target className="w-5 h-5 text-gray-400" /></div>
        <DarkBtn icon={Plus} onClick={() => setEditing({})}>New Target</DarkBtn>
      </PerfHead>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Total Assigned" value={s.total} icon={Target} tone="bg-gray-50 text-gray-600" /><Stat label="Achieved" value={s.achieved} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" />
        <Stat label="In Progress" value={s.inProgress} icon={Activity} tone="bg-sky-50 text-sky-600" /><Stat label="Pending" value={s.pending} icon={Clock} tone="bg-amber-50 text-amber-600" />
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4"><div className="relative w-full md:w-80"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search staff or target type…" className={`${IN} pl-9`} aria-label="Search targets" /></div></div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="bg-gray-50 border-b border-gray-100"><tr>{['Staff Member', 'Target Detail', 'Value', 'Period', 'Status', 'Actions'].map((h) => <Th key={h} right={['Value', 'Actions'].includes(h)}>{h}</Th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <Empty icon={Target} title="No targets assigned" text="Assign performance targets to your staff members to track their goals." action={<DarkBtn icon={Plus} onClick={() => setEditing({})} className="mx-auto">Assign Target</DarkBtn>} />}
            {rows.map((t) => (
              <tr key={t.id} className="border-b border-gray-50 text-xs">
                <td className="px-4 py-3"><b className="text-gray-900">{t.user}</b><span className="block text-[10px] text-gray-400">{t.role}</span></td>
                <td className="px-4 py-3"><p className="font-semibold text-gray-700 mb-1">{metricLabel(t.metric)}</p><Progress t={t} /></td>
                <td className="px-4 py-3 text-right font-mono font-semibold">{fmtGoal(t.metric, t.goal)}</td>
                <td className="px-4 py-3">{fmtDate(t.periodFrom)} – {fmtDate(t.periodTo)}<span className="block text-[10px] text-gray-400">{CYCLES.find(([k]) => k === t.cycle)?.[1]}{t.targetType === 'RECURRING' ? ' · repeats' : ''}</span></td>
                <td className="px-4 py-3"><SChip s={t.status} /></td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1"><button onClick={() => setEditing(t)} aria-label="Edit" className="p-1.5 text-gray-400 hover:text-gray-900"><Pencil className="w-4 h-4" /></button><button onClick={() => del(t)} aria-label="Delete" className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></div></td>
              </tr>
            ))}
          </tbody></table>
      </div>
      {editing && <StaffTargetForm target={editing} onClose={() => setEditing(null)} onSaved={(d) => { setEditing(null); setData(d); }} />}
    </div>
  );
}

function StaffTargetForm({ target: t, onClose, onSaved }) {
  const staff = useStaff();
  const [f, setF] = useState({ userId: t.userId || '', metric: t.metric || 'SALES_VALUE', goal: t.goal ? String(t.goal) : '', cycle: t.cycle || 'MONTHLY', targetType: t.targetType || 'FIXED', startDate: t.startDate || '', endDate: t.endDate || '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const S = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setError('');
    if (!f.userId) return setError('Choose the staff member');
    if (!(Number(f.goal) > 0)) return setError('Enter the goal');
    setBusy(true);
    const body = { ...f, kind: 'STAFF', ...(f.cycle !== 'CUSTOM' && !t.id && { startDate: undefined, endDate: undefined }) };
    try { onSaved((t.id ? await api.put(`/performance/targets/${t.id}`, body) : await api.post('/performance/targets', body)).data); }
    catch (e) { setError(errText(e, 'Could not save the target')); setBusy(false); }
  };
  return (
    <Modal title={t.id ? 'Edit Staff Target' : 'Initialize New Staff Target'} onClose={onClose}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <label><span className={LB}>Staff Member</span><select value={f.userId} onChange={S('userId')} className={IN}><option value="">Select individual…</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <label><span className={LB}>Performance Metric</span><select value={f.metric} onChange={S('metric')} className={IN}>{METRICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label><span className={LB}>Numerical Goal</span><input value={f.goal} onChange={S('goal')} inputMode="decimal" placeholder="0.00" className={IN} /></label>
        <label><span className={LB}>Review Cycle</span><select value={f.cycle} onChange={S('cycle')} className={IN}>{CYCLES.map(([k, l]) => <option key={k} value={k}>{k === 'CUSTOM' ? l : `${l} Assessment`}</option>)}</select></label>
        {(f.cycle === 'CUSTOM' || t.id) && <><label><span className={LB}>From</span><input type="date" value={f.startDate} onChange={S('startDate')} className={IN} /></label><label><span className={LB}>To</span><input type="date" value={f.endDate} onChange={S('endDate')} className={IN} /></label></>}
        {f.cycle !== 'CUSTOM' && <label className="md:col-span-2 flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" checked={f.targetType === 'RECURRING'} onChange={(e) => setF({ ...f, targetType: e.target.checked ? 'RECURRING' : 'FIXED' })} /> Repeat this goal every {f.cycle === 'MONTHLY' ? 'month' : f.cycle === 'QUARTERLY' ? 'quarter' : 'year'}</label>}
      </div>
      {!t.id && f.cycle !== 'CUSTOM' && <p className="mt-3 text-[11px] text-gray-400">Starts with the current {f.cycle === 'MONTHLY' ? 'month' : f.cycle === 'QUARTERLY' ? 'quarter' : 'financial year'}. Achievement counts the staff member's invoiced sales (pre-GST value).</p>}
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      <div className="grid grid-cols-[1fr_2fr] gap-4 mt-6 pt-6 border-t border-dashed border-gray-200"><SoftBtn onClick={onClose}>Dismiss</SoftBtn><PinkBtn onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Commit Goal'}</PinkBtn></div>
    </Modal>
  );
}

export function BranchTargetsPage() {
  const { data, setData, error, refresh, q, setQ, del } = useTargets('BRANCH');
  const [editing, setEditing] = useState(null);
  const s = data?.summary || {};
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PerfHead icon={TrendingUp} title="Branch Targets" badge="Branch Performance" subtitle="Define and monitor enterprise revenue, weight, and volume performance goals for branches" onRefresh={refresh}>
        <DarkBtn icon={Plus} onClick={() => setEditing({})}>Define Targets</DarkBtn>
      </PerfHead>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Active Targets" value={s.active} icon={Target} tone="bg-gray-50 text-gray-600" /><Stat label="Branches with Targets" value={s.branches} icon={Building2} tone="bg-sky-50 text-sky-600" />
        <Stat label="Achieved This Month" value={s.achievedThisMonth} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" /><Stat label="Total Target Volume" value={data ? inr(s.totalValue) : null} icon={BarChart3} tone="bg-amber-50 text-amber-600" />
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4"><div className="relative w-full md:w-80"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search branch or metric…" className={`${IN} pl-9`} aria-label="Search targets" /></div></div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="bg-gray-50 border-b border-gray-100"><tr>{['Branch', 'Performance Metric', 'Target Value', 'Achieved', 'Cycle', 'Status', 'Actions'].map((h) => <Th key={h} right={['Target Value', 'Achieved', 'Actions'].includes(h)}>{h}</Th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <Empty icon={TrendingUp} title="No targets defined" text="Define branch targets to start tracking performance milestones." action={<DarkBtn icon={Plus} onClick={() => setEditing({})} className="mx-auto">Define Targets</DarkBtn>} />}
            {rows.map((t) => (
              <tr key={t.id} className="border-b border-gray-50 text-xs">
                <td className="px-4 py-3 font-bold uppercase text-gray-900">{t.branch}</td>
                <td className="px-4 py-3"><p className="font-semibold text-gray-700 mb-1">{metricLabel(t.metric)}</p><Progress t={t} />{t.notes && <p className="mt-1 text-[10px] text-gray-400 truncate max-w-[18rem]" title={t.notes}>{t.notes}</p>}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold">{fmtGoal(t.metric, t.goal)}</td>
                <td className="px-4 py-3 text-right font-mono">{fmtGoal(t.metric, t.achieved)}</td>
                <td className="px-4 py-3">{CYCLES.find(([k]) => k === t.cycle)?.[1]}{t.targetType === 'RECURRING' ? ' · repeats' : ''}<span className="block text-[10px] text-gray-400">{fmtDate(t.periodFrom)} – {fmtDate(t.periodTo)}</span></td>
                <td className="px-4 py-3"><SChip s={t.status} /></td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1"><button onClick={() => setEditing(t)} aria-label="Edit" className="p-1.5 text-gray-400 hover:text-gray-900"><Pencil className="w-4 h-4" /></button><button onClick={() => del(t)} aria-label="Delete" className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></div></td>
              </tr>
            ))}
          </tbody></table>
      </div>
      {editing && <BranchTargetForm target={editing} onClose={() => setEditing(null)} onSaved={(d) => { setEditing(null); setData(d); }} />}
    </div>
  );
}

function cycleDates(cycle) {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth(), ymd = (x) => x.toLocaleDateString('en-CA');
  if (cycle === 'MONTHLY') return [ymd(new Date(y, m, 1)), ymd(new Date(y, m + 1, 0))];
  if (cycle === 'QUARTERLY') { const s = m - (((m + 9) % 12) % 3); return [ymd(new Date(y, s, 1)), ymd(new Date(y, s + 3, 0))]; }
  if (cycle === 'YEARLY') { const fy = m >= 3 ? y : y - 1; return [ymd(new Date(fy, 3, 1)), ymd(new Date(fy + 1, 3, 0))]; }
  return ['', ''];
}
function BranchTargetForm({ target: t, onClose, onSaved }) {
  const meta = useFinanceMeta();
  const [f, setF] = useState(() => { const [s, e] = cycleDates(t.cycle || 'MONTHLY'); return { branchIds: t.branchId ? [t.branchId] : [], metric: t.metric || 'SALES_VALUE', goal: t.goal ? String(t.goal) : '', cycle: t.cycle || 'MONTHLY', targetType: t.targetType || 'FIXED', startDate: t.startDate || s, endDate: t.endDate || e, notes: t.notes || '' }; });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const S = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setCycle = (cycle) => { const [s, e] = cycleDates(cycle); setF({ ...f, cycle, ...(cycle !== 'CUSTOM' && { startDate: s, endDate: e }), ...(cycle === 'CUSTOM' && { targetType: 'FIXED' }) }); };
  const all = meta.branches.length > 0 && f.branchIds.length === meta.branches.length;
  const save = async () => {
    setError('');
    if (!f.branchIds.length) return setError('Select at least one branch');
    if (!(Number(f.goal) > 0)) return setError('Enter the target value');
    setBusy(true);
    try { onSaved((t.id ? await api.put(`/performance/targets/${t.id}`, f) : await api.post('/performance/targets', { ...f, kind: 'BRANCH' })).data); }
    catch (e) { setError(errText(e, 'Could not save the targets')); setBusy(false); }
  };
  return (
    <Modal title={t.id ? `Edit Target · ${t.branch}` : 'Define New Branch Targets'} onClose={onClose} size="max-w-3xl">
      <div className="space-y-5">
        {!t.id && <div><div className="flex justify-between"><span className={LB}>Select Target Branches</span><button type="button" onClick={() => setF({ ...f, branchIds: all ? [] : meta.branches.map((b) => b.id) })} className="text-[10px] font-bold uppercase tracking-wider text-blue-600">{all ? 'Clear all' : 'Select all branches'}</button></div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-2xl border border-gray-200 bg-gray-50 p-4">{meta.branches.map((b) => <label key={b.id} className="flex items-center gap-2 text-xs font-semibold uppercase text-gray-600"><input type="checkbox" checked={f.branchIds.includes(b.id)} onChange={(e) => setF({ ...f, branchIds: e.target.checked ? [...f.branchIds, b.id] : f.branchIds.filter((x) => x !== b.id) })} /> {b.name}</label>)}</div></div>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <label><span className={LB}>Performance Metric</span><select value={f.metric} onChange={S('metric')} className={IN}>{BRANCH_METRICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label><span className={LB}>Target Value</span><input value={f.goal} onChange={S('goal')} inputMode="decimal" placeholder="0.00" className={IN} /></label>
          <label><span className={LB}>Review Cycle</span><select value={f.cycle} onChange={(e) => setCycle(e.target.value)} className={IN}>{CYCLES.map(([k, l]) => <option key={k} value={k}>{k === 'CUSTOM' ? l : `${l} Goal`}</option>)}</select></label>
          <label><span className={LB}>Target Type</span><select value={f.targetType} onChange={S('targetType')} disabled={f.cycle === 'CUSTOM'} className={IN}><option value="FIXED">Fixed Target (Static)</option><option value="RECURRING">Recurring (every cycle)</option></select></label>
          <label><span className={LB}>Commencement Date</span><input type="date" value={f.startDate} onChange={S('startDate')} className={IN} /></label>
          <label><span className={LB}>Completion Date</span><input type="date" value={f.endDate} onChange={S('endDate')} className={IN} /></label>
          <label className="md:col-span-2"><span className={LB}>Notes & Objectives</span><textarea value={f.notes} onChange={S('notes')} rows={3} placeholder="Add any specific instructions or business context…" className={`${IN} h-auto py-2`} /></label>
        </div>
        {error && <Alert>{error}</Alert>}
        <div className="grid grid-cols-[1fr_2fr] gap-4"><SoftBtn onClick={onClose}>Cancel</SoftBtn><PinkBtn onClick={save} disabled={busy}>{busy ? 'Saving…' : t.id ? 'Save Target' : 'Commit Branch Targets'}</PinkBtn></div>
      </div>
    </Modal>
  );
}

// ── Incentive Setup ──────────────────────────────────────

const SCOPES = [['GLOBAL', 'Global (Universal Application)'], ['BRANCH', 'Branch'], ['STAFF', 'Staff Member'], ['CATEGORY', 'Product Category']];
const METHODS = [['PERCENT', 'Percentage (%)'], ['PER_GRAM', 'Per Gram (₹/g)'], ['PER_PIECE', 'Per Piece (₹/pc)'], ['FORMULA', 'Formula (v, w, q)']];
const calcText = (r) => (r.method === 'PERCENT' ? `${r.rate}% of value` : r.method === 'PER_GRAM' ? `₹${r.rate} per gram` : r.method === 'PER_PIECE' ? `₹${r.rate} per piece` : r.formula);
export function IncentiveSetupPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(null);
  useEffect(() => { const t = setTimeout(() => { api.get('/performance/rules', { params: { search: q.trim() || undefined } }).then((r) => setRows(r.data)).catch((e) => { setError(errText(e, 'Could not load rules')); setRows([]); }); }, 250); return () => clearTimeout(t); }, [q, reload]);
  const del = async (r) => { if (!window.confirm(`Delete ${r.name}?`)) return; try { setRows((await api.delete(`/performance/rules/${r.id}`)).data); } catch (e) { setError(errText(e, 'Could not delete')); } };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PerfHead icon={Award} title="Incentive Setup" badge="Commission Rules" subtitle="Configure commission, bonus, and achievement tier rules for sales staff" onRefresh={() => setReload((n) => n + 1)}>
        <DarkBtn icon={Plus} onClick={() => setEditing({})}>Add Rule</DarkBtn>
      </PerfHead>
      <div className="flex gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4"><span className="w-9 h-9 rounded-full bg-white flex items-center justify-center text-blue-600"><Info className="w-5 h-5" /></span>
        <div><p className="text-xs font-bold uppercase text-gray-900">Calculation Intelligence</p><p className="text-xs text-blue-700">Each invoice line takes the first active rule by priority (1 first) whose scope matches. Formula syntax supports: v (sales value before GST), w (net weight g), q (quantity), + − × ÷, min(), max().</p></div></div>
      <div className="bg-white rounded-2xl shadow-soft p-4"><div className="relative w-full md:w-80"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search rules…" className={`${IN} pl-9`} aria-label="Search rules" /></div></div>
      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="bg-gray-50 border-b border-gray-100"><tr>{['Prio', 'Rule Name', 'Criterion', 'Calculation', 'Status', 'Actions'].map((h) => <Th key={h} right={h === 'Actions'}>{h}</Th>)}</tr></thead>
          <tbody>
            {!rows && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {rows && !rows.length && <Empty icon={Award} title="No rules configured" text="Create incentive rules to automate staff reward calculations." action={<DarkBtn icon={Plus} onClick={() => setEditing({})} className="mx-auto">New Rule</DarkBtn>} />}
            {rows?.map((r) => (
              <tr key={r.id} className="border-b border-gray-50 text-xs">
                <td className="px-4 py-3"><span className="inline-flex w-7 h-7 items-center justify-center rounded-lg bg-gray-100 font-mono font-bold">{r.priority}</span></td>
                <td className="px-4 py-3 font-bold text-gray-900">{r.name}</td>
                <td className="px-4 py-3">{SCOPES.find(([k]) => k === r.scope)?.[1].replace(' (Universal Application)', '')}{r.scope !== 'GLOBAL' && <span className="block text-[10px] text-gray-500">{r.scopeName}</span>}</td>
                <td className="px-4 py-3 font-mono">{calcText(r)}</td>
                <td className="px-4 py-3"><Chip s={r.isActive ? 'ACTIVE' : 'INACTIVE'} tone={r.isActive ? ST_TONE.ACHIEVED : ST_TONE.INACTIVE} /></td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1"><button onClick={() => setEditing(r)} aria-label="Edit" className="p-1.5 text-gray-400 hover:text-gray-900"><Pencil className="w-4 h-4" /></button><button onClick={() => del(r)} aria-label="Delete" className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button></div></td>
              </tr>
            ))}
          </tbody></table>
      </div>
      {editing && <RuleForm rule={editing} onClose={() => setEditing(null)} onSaved={(d) => { setEditing(null); setRows(d); }} />}
    </div>
  );
}

function RuleForm({ rule: r, onClose, onSaved }) {
  const meta = useFinanceMeta();
  const staff = useStaff();
  const [cats, setCats] = useState([]);
  useEffect(() => { api.get('/masters/categories', { params: { limit: 200 } }).then((x) => setCats(x.data.data || [])).catch(() => {}); }, []);
  const [f, setF] = useState({ name: r.name || '', scope: r.scope || 'GLOBAL', scopeId: r.scopeId || '', method: r.method || 'PERCENT', rate: r.rate ? String(r.rate) : '', formula: r.formula || '', priority: String(r.priority ?? 1), isActive: r.isActive !== false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const S = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const opts = f.scope === 'BRANCH' ? meta.branches : f.scope === 'STAFF' ? staff : f.scope === 'CATEGORY' ? cats : [];
  const save = async () => {
    setError(''); setBusy(true);
    try { onSaved((r.id ? await api.put(`/performance/rules/${r.id}`, f) : await api.post('/performance/rules', f)).data); }
    catch (e) { setError(errText(e, 'Could not save the rule')); setBusy(false); }
  };
  return (
    <Modal title={r.id ? 'Edit Incentive Rule' : 'Establish New Incentive Rule'} onClose={onClose}>
      <div className="space-y-5">
        <label className="block"><span className={LB}>Descriptive Rule Name</span><input value={f.name} onChange={S('name')} placeholder="e.g., Gold Category Festival Bonus" className={`${IN} text-center`} /></label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <label><span className={LB}>Scope of Application</span><select value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value, scopeId: '' })} className={IN}>{SCOPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label><span className={LB}>Calculation Method</span><select value={f.method} onChange={S('method')} className={IN}>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          {f.scope !== 'GLOBAL' && <label className="md:col-span-2"><span className={LB}>{SCOPES.find(([k]) => k === f.scope)?.[1]}</span><select value={f.scopeId} onChange={S('scopeId')} className={IN}><option value="">Choose…</option>{opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
          {f.method === 'FORMULA'
            ? <label><span className={LB}>Formula</span><input value={f.formula} onChange={S('formula')} placeholder="e.g. v*0.005 + w*10" className={`${IN} font-mono`} /></label>
            : <label><span className={LB}>Rate / Base Value {f.method === 'PERCENT' ? '(%)' : '(₹)'}</span><input value={f.rate} onChange={S('rate')} inputMode="decimal" className={IN} /></label>}
          <label><span className={LB}>Priority (Exec Order)</span><input value={f.priority} onChange={S('priority')} inputMode="numeric" className={IN} /></label>
          <label className="flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Rule is active</label>
        </div>
        {error && <Alert>{error}</Alert>}
        <div className="grid grid-cols-[1fr_2fr] gap-4 pt-5 border-t border-dashed border-gray-200"><SoftBtn onClick={onClose}>Cancel</SoftBtn><PinkBtn onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Commit Strategy'}</PinkBtn></div>
      </div>
    </Modal>
  );
}

// ── Staff Incentives Report ──────────────────────────────

export function StaffIncentivesPage() {
  const first = useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA'); }, []);
  const [f, setF] = useState({ search: '', status: '', from: first, to: today() });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [reload, setReload] = useState(0);
  const [sel, setSel] = useState(new Set());
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, search: q.trim() })), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [f]);
  useEffect(() => { api.get('/performance/incentives', { params: { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page } }).then((r) => { setData(r.data); setSel(new Set()); }).catch((e) => { setMsg({ tone: 'red', text: errText(e, 'Could not load incentives') }); setData({ data: [], totals: {}, pages: 1 }); }); }, [f, page, reload]);
  const process = async () => {
    setMsg(null); setBusy(true);
    try { const { data: r } = await api.post('/performance/incentives/process', { from: f.from, to: f.to }); setMsg({ tone: 'green', text: `Processed sales ${fmtDate(f.from)} – ${fmtDate(f.to)}: ${r.created} new incentive(s)${r.noIncentive ? `, ${r.noIncentive} invoice(s) matched no rule` : ''}${r.cancelled ? `, ${r.cancelled} cancelled with their invoice` : ''}.` }); setReload((n) => n + 1); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not process sales') }); } finally { setBusy(false); }
  };
  const pay = async () => {
    const reference = window.prompt(`Mark ${sel.size} incentive(s) as paid. Payment reference (optional):`, '');
    if (reference === null) return;
    try { const { data: r } = await api.post('/performance/incentives/mark-paid', { ids: [...sel], reference }); setMsg({ tone: 'green', text: `${r.paid} incentive(s) marked as paid.` }); setReload((n) => n + 1); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not mark as paid') }); }
  };
  const t = data?.totals || {};
  const rows = data?.data || [];
  const pending = rows.filter((r) => r.status === 'PENDING');
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PerfHead icon={CreditCard} title="Staff Incentives Report" badge="Commission" subtitle="Review staff reward earnings, payment statuses, and disbursement history" onRefresh={() => setReload((n) => n + 1)}>
        <DarkBtn icon={RefreshCw} onClick={process} disabled={busy}>{busy ? 'Processing…' : 'Process Sales'}</DarkBtn>
      </PerfHead>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Stat label="Total Earnings" value={data ? inr(t.earned) : null} icon={TrendingUp} tone="bg-gray-50 text-gray-600" /><Stat label="Pending Payout" value={data ? inr(t.pending) : null} icon={Clock} tone="bg-amber-50 text-amber-600" /><Stat label="Paid Rewards" value={data ? inr(t.paid) : null} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-600" />
      </div>
      <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-wrap items-end gap-3">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by staff or invoice…" className={`${IN} pl-9`} aria-label="Search incentives" /></div>
        <label><span className={LB}>From</span><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={`${IN.replace('w-full ', '')} w-40`} /></label>
        <label><span className={LB}>To</span><input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={`${IN.replace('w-full ', '')} w-40`} /></label>
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={`${IN.replace('w-full ', '')} w-40`} aria-label="Status"><option value="">All Statuses</option><option value="PENDING">Pending</option><option value="PAID">Paid</option><option value="CANCELLED">Cancelled</option></select>
        {sel.size > 0 && <button onClick={pay} className="h-10 px-4 rounded-full bg-emerald-600 text-white text-xs font-bold">Mark {sel.size} as Paid</button>}
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full"><thead className="bg-gray-50 border-b border-gray-100"><tr>
          <th className="px-4 py-3 w-8"><input type="checkbox" aria-label="Select all pending" checked={pending.length > 0 && pending.every((r) => sel.has(r.id))} onChange={(e) => setSel(e.target.checked ? new Set(pending.map((r) => r.id)) : new Set())} /></th>
          {['Transaction Date', 'Invoice #', 'Staff Member', 'Sales Value', 'Incentive', 'Payment Status', 'Actions'].map((h) => <Th key={h} right={['Sales Value', 'Incentive', 'Actions'].includes(h)}>{h}</Th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <Empty icon={CreditCard} title="No transaction records found" text="Incentive transactions appear here once sales are processed. Use Process Sales for the period." />}
            {rows.map((r) => (<Fragment key={r.id}>
              <tr className="border-b border-gray-50 text-xs">
                <td className="px-4 py-3">{r.status === 'PENDING' && <input type="checkbox" aria-label={`Select ${r.invoiceNo}`} checked={sel.has(r.id)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(r.id); else n.delete(r.id); setSel(n); }} />}</td>
                <td className="px-4 py-3">{fmtDate(r.date)}</td><td className="px-4 py-3 font-mono font-semibold">{r.invoiceNo}<span className="block text-[10px] font-sans text-gray-400">{r.branch}</span></td>
                <td className="px-4 py-3 font-semibold">{r.user}</td><td className="px-4 py-3 text-right font-mono">{inr(r.salesValue)}</td><td className="px-4 py-3 text-right font-mono font-bold text-gray-900">{inr(r.amount)}</td>
                <td className="px-4 py-3"><SChip s={r.status} />{r.status === 'PAID' && <span className="block text-[10px] text-gray-400">{r.paidRef || ''} {r.paidBy ? `· ${r.paidBy}` : ''}</span>}</td>
                <td className="px-4 py-3 text-right"><button onClick={() => setOpen(open === r.id ? null : r.id)} aria-label="Details" className="p-1.5 text-gray-400 hover:text-gray-900">{open === r.id ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</button></td>
              </tr>
              {open === r.id && <tr className="bg-gray-50/60"><td /><td colSpan={7} className="px-4 py-2"><ul className="space-y-1">{(r.details || []).map((d, i) => <li key={i} className="flex justify-between text-[11px] text-gray-600"><span><span className="font-mono">{d.barcode}</span> {d.name} · {d.rule} on {d.base}</span><b className="font-mono">{inr(d.amount)}</b></li>)}</ul></td></tr>}
            </Fragment>))}
          </tbody></table>
      </div>
      {data?.pages > 1 && <Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} />}
    </div>
  );
}
