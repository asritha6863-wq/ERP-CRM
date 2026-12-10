import { useState, useEffect, useMemo } from 'react';
import {
  LayoutGrid, Layers, Settings, Lock, Unlock, Plus, Search, X, Save, Loader2, ChevronRight, ChevronDown, Folder, FileText, Pencil, Trash2, Download, Upload, RefreshCw, Network, List as ListIcon, CheckCircle2,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert } from './financeUi.jsx';
import { errText, IN, LB, inr, PageHead } from '../inventory/skuKit.jsx';

// Finance → Master (backend /api/finance-masters)

const SEL = IN.replace('w-full ', '');
const NATURES = [['ASSETS', 'Assets'], ['LIABILITIES', 'Liabilities'], ['EQUITY', 'Equity'], ['INCOME', 'Income'], ['EXPENSES', 'Expenses']];
const NATURE_TONE = { ASSETS: 'bg-sky-50 text-sky-700 border-sky-200', LIABILITIES: 'bg-rose-50 text-rose-700 border-rose-200', EQUITY: 'bg-violet-50 text-violet-700 border-violet-200', INCOME: 'bg-emerald-50 text-emerald-700 border-emerald-200', EXPENSES: 'bg-amber-50 text-amber-700 border-amber-200' };
const Chip = ({ children, tone = 'bg-gray-50 text-gray-600 border-gray-200' }) => <span className={`inline-block whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase ${tone}`}>{children}</span>;
const Stat = ({ label, value, icon: Icon }) => <span className="flex items-center gap-2 h-11 px-3 rounded-xl border border-gray-200 bg-white"><span><span className="block text-[9px] font-bold uppercase text-gray-400">{label}</span><b className="font-mono text-sm">{value}</b></span>{Icon && <Icon className="w-4 h-4 text-gray-400" />}</span>;
function Modal({ title, subtitle, onClose, children, footer, wide }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[92vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-gray-100"><div><h2 className="text-lg font-bold text-gray-900">{title}</h2>{subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}</div><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-6 py-3 border-t border-gray-100">{footer}</div>}
      </div>
    </div>
  );
}
const useGroups = (reload) => {
  const [g, setG] = useState(null);
  useEffect(() => { api.get('/finance-masters/groups').then((r) => setG(r.data.data)).catch(() => setG([])); }, [reload]);
  return g;
};

// ── Finance Groups ───────────────────────────────────────

function GroupDialog({ group, groups, onClose, onSaved }) {
  const sys = !!group?.isSystem;
  const [f, setF] = useState({ name: group?.name || '', nature: group?.nature || 'ASSETS', parentId: group?.parentId || '', description: group?.description || '', isActive: group?.isActive ?? true });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const roots = (groups || []).filter((g) => g.isNature);
  // A parent must be of the same nature (and not the group itself); the nature root is "None (primary)"
  const parents = (groups || []).filter((g) => g.nature === f.nature && !g.isNature && g.id !== group?.id);
  const rootOf = roots.find((r) => r.nature === f.nature);
  const save = async () => {
    setError(''); setBusy(true);
    try { const body = { ...f, parentId: f.parentId || rootOf?.id || null }; const { data } = group?.id ? await api.put(`/finance-masters/groups/${group.id}`, body) : await api.post('/finance-masters/groups', body); onSaved(data); }
    catch (e) { setError(errText(e, 'Could not save the group')); setBusy(false); }
  };
  return (
    <Modal title={group?.id ? 'Edit Account Group' : 'New Account Group'} subtitle={sys ? 'A system group: only the description and status can change' : undefined} onClose={onClose}
      footer={<><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button><button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {group?.id ? 'Save Group' : 'Create Group'}</button></>}>
      {error && <Alert>{error}</Alert>}
      <label className="block"><span className={LB}>Group Name *</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} disabled={sys} placeholder="e.g. Current Assets, Bank Accounts" className={IN} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className={LB}>Nature *</span><select value={f.nature} onChange={(e) => setF({ ...f, nature: e.target.value, parentId: '' })} disabled={sys} className={IN}>{NATURES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="block"><span className={LB}>Parent Group</span><select value={f.parentId === rootOf?.id ? '' : f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })} disabled={sys} className={IN}><option value="">None (primary)</option>{parents.map((g) => <option key={g.id} value={g.id}>{g.path}</option>)}</select></label>
      </div>
      <label className="block"><span className={LB}>Description</span><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} placeholder="Add notes about this group…" className={`${IN} h-auto py-2`} /></label>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3"><span><b className="block text-xs uppercase">Active Status</b><span className="text-[10px] uppercase text-gray-400">Enable or disable this group for selection</span></span>
        <input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} className="w-4 h-4 accent-brand-500" /></label>
      {!sys && <p className="text-[11px] text-gray-500">Ledgers in a custom group appear in reports under the standard group it belongs to.</p>}
    </Modal>
  );
}

export function FinanceGroupsPage() {
  const [reload, setReload] = useState(0);
  const all = useGroups(reload);
  const [view, setView] = useState('tree');
  const [q, setQ] = useState('');
  const [nature, setNature] = useState('');
  const [closed, setClosed] = useState({});
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState(null);
  const kids = useMemo(() => { const m = new Map(); for (const g of all || []) m.set(g.parentId || null, [...(m.get(g.parentId || null) || []), g]); return m; }, [all]);
  const s = q.trim().toLowerCase();
  const shown = (all || []).filter((g) => (!nature || g.nature === nature) && (!s || g.name.toLowerCase().includes(s)));
  const del = async (g) => { if (!window.confirm(`Delete group ${g.name}?`)) return; try { await api.delete(`/finance-masters/groups/${g.id}`); setReload((n) => n + 1); } catch (e) { setMsg(errText(e, 'Could not delete')); } };
  const rows = [];
  const walk = (g, depth) => {
    rows.push({ g, depth });
    if (!closed[g.id]) for (const c of kids.get(g.id) || []) walk(c, depth + 1);
  };
  if (all && !s) for (const r of (kids.get(null) || []).filter((g) => !nature || g.nature === nature)) walk(r, 0);
  const row = (g, depth) => {
    const has = (kids.get(g.id) || []).length > 0;
    return (
      <div key={g.id} className="group flex items-center gap-2 border-b border-gray-50 px-4 py-2.5 hover:bg-gray-50/60" style={{ paddingLeft: 16 + depth * 28 }}>
        <button onClick={() => has && setClosed((c) => ({ ...c, [g.id]: !c[g.id] }))} className="w-4 text-gray-400" aria-label={has ? (closed[g.id] ? `Expand ${g.name}` : `Collapse ${g.name}`) : undefined}>{has ? (closed[g.id] ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />) : null}</button>
        <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${has ? 'bg-amber-50 text-amber-500' : 'bg-gray-50 text-gray-400'}`}>{has ? <Folder className="w-4 h-4" /> : <FileText className="w-4 h-4" />}</span>
        <span className="flex-1 min-w-0"><span className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">{g.name}{g.isSystem && <Chip>System</Chip>}{!g.isActive && <Chip tone="bg-gray-100 text-gray-400 border-gray-200">Inactive</Chip>}</span>
          <span className="text-[10px] uppercase text-gray-400"><span className="text-brand-600">{g.natureLabel}</span> · {g.ledgers} ledgers</span></span>
        {!g.isNature && <span className="flex gap-1 opacity-0 group-hover:opacity-100"><button onClick={() => setEditing(g)} aria-label={`Edit ${g.name}`} className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center"><Pencil className="w-3.5 h-3.5" /></button>
          {!g.isSystem && <button onClick={() => del(g)} aria-label={`Delete ${g.name}`} className="w-7 h-7 rounded-lg border border-red-100 text-red-400 flex items-center justify-center"><Trash2 className="w-3.5 h-3.5" /></button>}</span>}
      </div>
    );
  };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={LayoutGrid} title="Finance Groups" badge="Chart Hierarchy" subtitle="Hierarchy and categories for the chart of accounts">
        <Stat label="Total Groups" value={all?.length ?? '…'} icon={LayoutGrid} />
        <div className="inline-flex rounded-full border border-gray-200 bg-white p-1">{[['tree', 'Tree View', Network], ['table', 'Table View', ListIcon]].map(([v, l, I]) => <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`flex items-center gap-1 h-8 px-3 rounded-full text-xs font-semibold ${view === v ? 'bg-gray-900 text-white' : 'text-gray-600'}`}><I className="w-3.5 h-3.5" /> {l}</button>)}</div>
        <button onClick={() => setEditing({})} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"><Plus className="w-4 h-4" /> Add Group</button>
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[14rem]"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search accounting groups by name…" className={`${IN} pl-9`} aria-label="Search groups" /></div>
        <select value={nature} onChange={(e) => setNature(e.target.value)} className={`${SEL} w-44`} aria-label="Nature"><option value="">All Natures</option>{NATURES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button onClick={() => setReload((n) => n + 1)} aria-label="Refresh" className="w-10 h-10 rounded-lg border border-gray-200 flex items-center justify-center"><RefreshCw className="w-4 h-4" /></button>
      </div>
      {msg && <Alert>{msg}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        {view === 'tree' && !s ? <>
          <div className="flex justify-between px-4 py-2.5 border-b border-gray-100 text-xs"><b>Hierarchical Structure</b><span className="flex gap-3 font-semibold text-gray-600"><button onClick={() => setClosed({})}>Expand All</button><button onClick={() => setClosed(Object.fromEntries((all || []).map((g) => [g.id, true])))}>Collapse All</button></span></div>
          {!all ? <p className="p-6 text-sm text-gray-400">Loading…</p> : rows.map(({ g, depth }) => row(g, depth))}
        </> : (
          <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Group', 'Parent', 'Nature', 'Ledgers', 'Status', ''].map((h) => <th key={h} className="px-4 py-2.5 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
            <tbody>{shown.map((g) => <tr key={g.id} className="border-b border-gray-50"><td className="px-4 py-2 font-semibold">{g.name} {g.isSystem && <Chip>System</Chip>}</td><td className="px-4 py-2 text-gray-500">{g.parent || '—'}</td>
              <td className="px-4 py-2"><Chip tone={NATURE_TONE[g.nature]}>{g.natureLabel}</Chip></td><td className="px-4 py-2">{g.ledgers}</td><td className="px-4 py-2">{g.isActive ? 'Active' : 'Inactive'}</td>
              <td className="px-4 py-2">{!g.isNature && <span className="flex gap-1"><button onClick={() => setEditing(g)} aria-label={`Edit ${g.name}`}><Pencil className="w-3.5 h-3.5 text-gray-500" /></button>{!g.isSystem && <button onClick={() => del(g)} aria-label={`Delete ${g.name}`}><Trash2 className="w-3.5 h-3.5 text-red-400" /></button>}</span>}</td></tr>)}</tbody></table>
        )}
      </div>
      {editing && <GroupDialog group={editing.id ? editing : null} groups={all} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload((n) => n + 1); }} />}
    </div>
  );
}

// ── Chart of Accounts ────────────────────────────────────

function LedgerDialog({ ledger, groups, onClose, onSaved }) {
  const [branches, setBranches] = useState([]);
  const [f, setF] = useState(() => ({ name: ledger?.name || '', code: ledger?.code || '', groupId: ledger?.groupId || '', description: ledger?.description || '', openingSide: ledger?.openingSide || 'DR',
    gstin: ledger?.gstin || '', state: ledger?.state || '', pincode: ledger?.pincode || '', address: ledger?.address || '', openingWeight: ledger?.openingWeight ? String(ledger.openingWeight) : '' }));
  const [total, setTotal] = useState(() => String(ledger?.openings?.find((o) => !o.branchId)?.amount || (ledger?.openings?.length ? '' : ledger?.opening || 0)));
  const [byBranch, setByBranch] = useState(() => Object.fromEntries((ledger?.openings || []).filter((o) => o.branchId).map((o) => [o.branchId, String(o.amount)])));
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/masters/branches', { params: { limit: 100 } }).then((r) => setBranches(r.data.data || [])).catch(() => {}); }, []);
  const branchSum = Object.values(byBranch).reduce((s, v) => s + (Number(v) || 0), 0);
  const usesBranches = branchSum > 0;
  const options = (groups || []).filter((g) => !g.isNature && g.isActive).sort((a, b) => a.path.localeCompare(b.path));
  const save = async () => {
    setError(''); setBusy(true);
    // Branch-wise amounts replace the single opening balance
    const openings = usesBranches ? Object.entries(byBranch).filter(([, v]) => Number(v)).map(([branchId, amount]) => ({ branchId, amount })) : Number(total) ? [{ branchId: null, amount: total }] : [];
    try { const { data } = ledger?.id ? await api.put(`/finance-masters/ledgers/${ledger.id}`, { ...f, openings }) : await api.post('/finance-masters/ledgers', { ...f, openings }); onSaved(data); }
    catch (e) { setError(errText(e, 'Could not save the ledger')); setBusy(false); }
  };
  return (
    <Modal wide title={ledger?.id ? 'Edit Ledger Account' : 'Add New Ledger Account'} onClose={onClose}
      footer={<><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button><button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Ledger</button></>}>
      {error && <Alert>{error}</Alert>}
      <label className="block"><span className={LB}>Ledger Name *</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} disabled={ledger?.isSystem} placeholder="Enter ledger account name" className={IN} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className={LB}>Ledger Code</span><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="Optional code (e.g. LDG-001)" className={`${IN} font-mono`} /></label>
        <label className="block"><span className={LB}>Account Group *</span><select value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })} disabled={ledger?.isSystem} className={IN}><option value="">Select account group…</option>{options.map((g) => <option key={g.id} value={g.id}>{g.path}</option>)}</select></label>
        <label className="block"><span className={LB}>Opening Balance (₹)</span><input value={usesBranches ? branchSum.toFixed(2) : total} onChange={(e) => setTotal(e.target.value)} disabled={usesBranches} inputMode="decimal" className={`${IN} text-right font-mono`} title={usesBranches ? 'Total of the branch-wise balances' : ''} /></label>
        <label className="block"><span className={LB}>Balance Type</span><select value={f.openingSide} onChange={(e) => setF({ ...f, openingSide: e.target.value })} className={IN}><option value="DR">Debit (Asset / Expense)</option><option value="CR">Credit (Liability / Income)</option></select></label>
      </div>
      {branches.length > 0 && <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-3"><p className="mb-2 text-xs font-bold text-gray-700">Branch-wise Opening Balances (₹)</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{branches.map((b) => <label key={b.id} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-2 py-1.5"><span className="flex-1 min-w-0 truncate text-xs text-gray-600" title={b.name}>{b.name}</span>
          <input value={byBranch[b.id] || ''} onChange={(e) => setByBranch((x) => ({ ...x, [b.id]: e.target.value }))} inputMode="decimal" placeholder="0" className="w-28 h-8 rounded-md border border-gray-200 px-2 text-right font-mono text-xs" aria-label={`Opening at ${b.name}`} /></label>)}</div>
        <p className="mt-1.5 text-[10px] text-gray-400">Fill these to keep the opening per branch; the total above then follows them.</p></div>}
      <button onClick={() => setMore((x) => !x)} className="flex w-full items-center justify-between text-xs font-semibold text-gray-600">Opening Metal Weight & Other Details (optional) <ChevronDown className={`w-4 h-4 transition-transform ${more ? 'rotate-180' : ''}`} /></button>
      {more && <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className={LB}>Opening Metal Weight (g)</span><input value={f.openingWeight} onChange={(e) => setF({ ...f, openingWeight: e.target.value })} inputMode="decimal" placeholder="0.000" className={`${IN} text-right font-mono`} /></label>
        <label className="block"><span className={LB}>GSTIN</span><input value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} maxLength={15} className={`${IN} font-mono`} /></label>
        <label className="block"><span className={LB}>State</span><input value={f.state} onChange={(e) => setF({ ...f, state: e.target.value.toUpperCase() })} className={IN} /></label>
        <label className="block"><span className={LB}>Pincode</span><input value={f.pincode} onChange={(e) => setF({ ...f, pincode: e.target.value })} maxLength={6} className={IN} /></label>
        <label className="block col-span-2"><span className={LB}>Address</span><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} className={IN} /></label>
      </div>}
      <label className="block"><span className={LB}>Description / Narration</span><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={2} placeholder="Optional description" className={`${IN} h-auto py-2`} /></label>
      <p className="text-[11px] text-gray-500">Opening balances are posted as opening entries on the first day of the books, against "Difference in Opening Balances", so every report includes them.</p>
    </Modal>
  );
}

function ImportDialog({ onClose, onDone }) {
  const [rows, setRows] = useState(null);
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const template = () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['name', 'code', 'group', 'opening', 'side'], ['Anjali Menon', 'LDG-001', 'Sundry Debtors', '1500', 'Dr']]), 'Ledgers'); XLSX.writeFile(wb, 'ledger-import.csv', { bookType: 'csv' }); };
  const read = async (file) => {
    setError(''); setCheck(null);
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim().toLowerCase(), String(v).trim()])));
      setRows(data);
      const { data: c } = await api.post('/finance-masters/ledgers/import', { rows: data });
      setCheck(c);
    } catch (e) { setError(errText(e, 'Could not read the file')); }
  };
  const commit = async () => { setBusy(true); try { const { data } = await api.post('/finance-masters/ledgers/import?commit=true', { rows }); onDone(data); } catch (e) { setError(errText(e, 'Import failed')); setBusy(false); } };
  return (
    <Modal wide title="Import Ledgers" subtitle="CSV or Excel with columns name, code, group, opening, side" onClose={onClose}
      footer={<><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button><button onClick={commit} disabled={busy || !check || check.errors === check.results.length} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-40">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Import</button></>}>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2"><input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => e.target.files[0] && read(e.target.files[0])} className="text-sm" aria-label="Ledger file" /><button onClick={template} className="ml-auto text-xs font-semibold text-brand-600">Download template</button></div>
      <p className="text-[11px] text-gray-500">The group must match a group name in Finance Groups. Ledgers that already exist are skipped. Rows with errors are not imported.</p>
      {check && <div className="max-h-72 overflow-y-auto rounded-lg border border-gray-100"><table className="w-full text-xs"><tbody>{check.results.map((r) => <tr key={r.row} className="border-b border-gray-50"><td className="px-2 py-1 text-gray-400">{r.row}</td><td className="px-2 py-1">{r.name}</td>
        <td className={`px-2 py-1 font-semibold ${r.status === 'ERROR' ? 'text-red-600' : r.status === 'SKIPPED' ? 'text-amber-600' : 'text-emerald-600'}`}>{r.status}</td><td className="px-2 py-1 text-gray-500">{r.message || ''}</td></tr>)}</tbody></table></div>}
    </Modal>
  );
}

export function ChartOfAccountsPage() {
  const [reload, setReload] = useState(0);
  const groups = useGroups(reload);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [editing, setEditing] = useState(null);
  const [addingGroup, setAddingGroup] = useState(false);
  const [importing, setImporting] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { api.get('/finance-masters/ledgers', { params: { search: search || undefined, page } }).then((r) => setData(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load') })); }, [search, page, reload]);
  const del = async (a) => { if (!window.confirm(`Delete ledger ${a.name}?`)) return; try { await api.delete(`/finance/accounts/${a.id}`); setReload((n) => n + 1); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not delete') }); } };
  const exportCsv = async () => {
    const { data: all } = await api.get('/finance-masters/ledgers', { params: { search: search || undefined, export: 'true', limit: 10000 } });
    const ws = XLSX.utils.aoa_to_sheet([['name', 'code', 'group', 'nature', 'opening', 'side', 'balance', 'balanceSide'], ...all.data.map((a) => [a.name, a.code || '', a.groupPath.split(' > ').pop(), a.natureLabel, a.opening, a.openingSide === 'CR' ? 'Cr' : 'Dr', a.balance, a.side === 'CR' ? 'Cr' : 'Dr'])]);
    const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([XLSX.utils.sheet_to_csv(ws)], { type: 'text/csv;charset=utf-8' })); el.download = `chart-of-accounts-${new Date().toLocaleDateString('en-CA')}.csv`; el.click();
  };
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Layers} title="Chart of Accounts" badge="General Ledger" subtitle="Ledger accounts, opening balances and metal weights, and their groups">
        <Stat label="Total Ledgers" value={data?.total ?? '…'} icon={Layers} />
        <button onClick={exportCsv} className="flex items-center gap-1.5 h-10 px-3 rounded-full border border-gray-200 bg-white text-xs font-semibold"><Download className="w-4 h-4" /> Export CSV</button>
        <button onClick={() => setImporting(true)} className="flex items-center gap-1.5 h-10 px-3 rounded-full border border-gray-200 bg-white text-xs font-semibold"><Upload className="w-4 h-4" /> Import CSV</button>
        <button onClick={() => setAddingGroup(true)} className="flex items-center gap-1.5 h-10 px-3 rounded-full border border-gray-200 bg-white text-xs font-semibold"><Plus className="w-4 h-4" /> Add Group</button>
        <button onClick={() => setEditing({})} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"><Plus className="w-4 h-4" /> Add Ledger</button>
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex items-center gap-2">
        <div className="relative flex-1"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ledgers by name, code or group…" className={`${IN} pl-9`} aria-label="Search ledgers" /></div>
        <span className="text-xs text-gray-500 whitespace-nowrap">{data?.total ?? 0} ledgers found</span>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['#', 'Ledger Name', 'Group Mapping', 'Nature', 'Opening Balance (₹)', 'Current Balance (₹)', 'Dr/Cr', 'Actions'].map((h, i) => <th key={h} className={`px-3 py-2.5 text-[10px] font-bold uppercase text-gray-500 ${[4, 5].includes(i) ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={8} className="py-10 text-center text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={8} className="py-12 text-center text-gray-400">No ledgers found.</td></tr>}
            {rows.map((a, i) => (
              <tr key={a.id} className={`border-b border-gray-50 ${a.isActive ? '' : 'opacity-50'}`}>
                <td className="px-3 py-2 text-gray-400">{(page - 1) * 50 + i + 1}</td>
                <td className="px-3 py-2"><b className="uppercase text-gray-900">{a.name}</b> {a.code && <Chip>{a.code}</Chip>} {a.isSystem && <Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200">System</Chip>}</td>
                <td className="px-3 py-2 text-gray-600">{a.groupPath}</td><td className="px-3 py-2"><Chip tone={NATURE_TONE[a.nature]}>{a.natureLabel}</Chip></td>
                <td className="px-3 py-2 text-right font-mono">{a.opening ? `${inr(a.opening).replace('₹', '')} ${a.openingSide === 'CR' ? 'Cr' : 'Dr'}` : '0.00'}{a.openingWeight ? <span className="block text-[10px] text-amber-600">{a.openingWeight.toFixed(3)} g</span> : null}</td>
                <td className="px-3 py-2 text-right font-mono font-bold">{inr(a.balance).replace('₹', '')}</td>
                <td className="px-3 py-2"><Chip tone={a.side === 'CR' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}>{a.side === 'CR' ? 'Cr' : 'Dr'}</Chip></td>
                <td className="px-3 py-2"><span className="flex gap-2"><button onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`}><Pencil className="w-3.5 h-3.5 text-gray-500" /></button>{!a.isSystem && <button onClick={() => del(a)} aria-label={`Delete ${a.name}`}><Trash2 className="w-3.5 h-3.5 text-red-400" /></button>}</span></td>
              </tr>
            ))}
          </tbody></table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>
      {editing && <LedgerDialog ledger={editing.id ? editing : null} groups={groups} onClose={() => setEditing(null)} onSaved={(a) => { setEditing(null); setMsg({ tone: 'green', text: `${a.name} saved.` }); setReload((n) => n + 1); }} />}
      {addingGroup && <GroupDialog groups={groups} onClose={() => setAddingGroup(false)} onSaved={() => { setAddingGroup(false); setReload((n) => n + 1); }} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={(r) => { setImporting(false); setMsg({ tone: 'green', text: `${r.created} ledgers imported${r.errors ? `, ${r.errors} rows had errors` : ''}.` }); setReload((n) => n + 1); }} />}
    </div>
  );
}

// ── Ledger Posting Setup ─────────────────────────────────

const TXN = { SALES: 'Sales invoice', SALES_RETURN: 'Sales return / credit note' };
function RuleDialog({ rule, roles, ledgers, categories, onClose, onSaved }) {
  const [f, setF] = useState({ label: rule?.label || '', txnType: rule?.txnType || 'SALES', roleKey: rule?.roleKey || 'SALES', categoryId: rule?.categoryId || '', ledgerId: rule?.ledgerId || '', isActive: rule?.isActive ?? true });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const role = roles[f.txnType]?.find((r) => r[0] === f.roleKey);
  const splittable = ['SALES', 'SALES_RETURNS'].includes(f.roleKey);
  const save = async () => { setError(''); setBusy(true); try { const { data } = rule?.id ? await api.put(`/finance-masters/posting-rules/${rule.id}`, f) : await api.post('/finance-masters/posting-rules', f); onSaved(data); } catch (e) { setError(errText(e, 'Could not save')); setBusy(false); } };
  return (
    <Modal title={rule?.id ? 'Edit Posting Rule' : 'New Posting Rule Mapping'} subtitle="Which ledger a posting role uses" onClose={onClose}
      footer={<><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button><button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Rule</button></>}>
      {error && <Alert>{error}</Alert>}
      <label className="block"><span className={LB}>Friendly Label</span><input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder={role?.[2] || 'e.g. Gold Sales'} className={IN} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className={LB}>Transaction Type</span><select value={f.txnType} onChange={(e) => { const t = e.target.value; setF({ ...f, txnType: t, roleKey: roles[t][0][0], categoryId: '' }); }} className={IN}>{Object.entries(TXN).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="block"><span className={LB}>Posting Role</span><select value={f.roleKey} onChange={(e) => setF({ ...f, roleKey: e.target.value, categoryId: '' })} className={IN}>{(roles[f.txnType] || []).map(([k, , l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="block"><span className={LB}>Product Category</span><select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} disabled={!splittable} className={IN}><option value="">Global (all categories)</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="block"><span className={LB}>Ledger Posting Side</span><input value={role?.[1] || ''} disabled className={IN} /></label>
      </div>
      <label className="block"><span className={LB}>Link GL Ledger Account</span><select value={f.ledgerId} onChange={(e) => setF({ ...f, ledgerId: e.target.value })} className={IN}><option value="">Select ledger…</option>{ledgers.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.groupLabel}</option>)}</select></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} className="accent-brand-500" /> Active</label>
    </Modal>
  );
}

export function LedgerPostingSetupPage() {
  const [reload, setReload] = useState(0);
  const [data, setData] = useState(null);
  const [ledgers, setLedgers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api.get('/finance-masters/posting-rules', { params: { search: q.trim() || undefined } }).then((r) => setData(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load') })); }, [q, reload]);
  useEffect(() => { api.get('/finance/accounts', { params: { active: 'true' } }).then((r) => setLedgers(r.data || [])).catch(() => {}); api.get('/masters/categories', { params: { limit: 200 } }).then((r) => setCategories(r.data.data || [])).catch(() => {}); }, []);
  const relink = async (r, ledgerId) => { try { await api.put(`/finance-masters/posting-rules/${r.id}`, { ...r, ledgerId }); setReload((n) => n + 1); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not update') }); } };
  const del = async (r) => { if (!window.confirm(`Delete rule ${r.label}? Postings go back to the system ledger.`)) return; try { await api.delete(`/finance-masters/posting-rules/${r.id}`); setReload((n) => n + 1); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not delete') }); } };
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Settings} title="Finance Ledger Posting Setup" badge="Mapping Engine" subtitle="Rules that choose the ledgers sales invoices and credit notes post to">
        <Stat label="Total Rules" value={data?.total ?? '…'} icon={Settings} />
        <button onClick={() => setEditing({})} disabled={!data} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-40"><Plus className="w-4 h-4" /> Add Posting Rule</button>
      </PageHead>
      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-800">Sales invoices and credit notes use these rules. A rule for a product category (for example Gold) sends that category's sales value to its own ledger; other categories use the global rule. With no rule, the system ledger for the role is used (Sales, Output CGST / SGST / IGST, Round Off, Sales Returns). Purchases and receipts still use their system ledgers.</div>
      <div className="bg-white rounded-2xl shadow-soft p-3 flex items-center gap-2"><div className="relative flex-1"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search posting rules, labels or roles…" className={`${IN} pl-9`} aria-label="Search rules" /></div><span className="text-xs text-gray-500">{rows.length} posting rules configured</span></div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Mapping Label', 'Type / Role', 'Category', 'Linked Ledger', 'Side', 'Status', 'Actions'].map((h) => <th key={h} className="px-3 py-2.5 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
          <tbody>
            {data && !rows.length && <tr><td colSpan={7} className="py-12 text-center text-gray-400">No rules yet: every posting uses its system ledger.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-50">
                <td className="px-3 py-2 font-semibold text-gray-900">{r.label}</td>
                <td className="px-3 py-2"><Chip>{r.txnType}</Chip> <span className="text-gray-600">{r.roleKey}</span></td>
                <td className="px-3 py-2 text-gray-500">{r.category || 'Global'}</td>
                <td className="px-3 py-2"><select value={r.ledgerId} onChange={(e) => relink(r, e.target.value)} className={`${SEL} w-60 h-9`} aria-label={`Ledger for ${r.label}`}>{ledgers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                <td className="px-3 py-2"><Chip tone={r.side === 'CREDIT' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}>{r.side}</Chip></td>
                <td className="px-3 py-2">{r.isActive ? <span className="text-emerald-600 font-semibold">Active</span> : <span className="text-gray-400">Inactive</span>}</td>
                <td className="px-3 py-2"><span className="flex gap-2"><button onClick={() => setEditing(r)} aria-label={`Edit ${r.label}`}><Pencil className="w-3.5 h-3.5 text-gray-500" /></button><button onClick={() => del(r)} aria-label={`Delete ${r.label}`}><Trash2 className="w-3.5 h-3.5 text-red-400" /></button></span></td>
              </tr>
            ))}
          </tbody></table>
      </div>
      {editing && data && <RuleDialog rule={editing.id ? editing : null} roles={data.roles} ledgers={ledgers} categories={categories} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload((n) => n + 1); }} />}
    </div>
  );
}

// ── Financial Year Settings ──────────────────────────────

const dmy = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
function YearDialog({ onClose, onSaved }) {
  const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const [f, setF] = useState({ name: `FY ${y}-${String((y + 1) % 100).padStart(2, '0')}`, startDate: `${y}-04-01`, endDate: `${y + 1}-03-31` });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => { setError(''); setBusy(true); try { onSaved((await api.post('/finance-masters/years', f)).data); } catch (e) { setError(errText(e, 'Could not create the year')); setBusy(false); } };
  return (
    <Modal title="Create Financial Year" onClose={onClose} footer={<><button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">Cancel</button><button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Create Year</button></>}>
      {error && <Alert>{error}</Alert>}
      <label className="block"><span className={LB}>Financial Year Name</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. FY 2026-27" className={IN} /></label>
      <div className="grid grid-cols-2 gap-3"><label className="block"><span className={LB}>Start Date</span><input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} className={IN} /></label>
        <label className="block"><span className={LB}>End Date</span><input type="date" value={f.endDate} min={f.startDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} className={IN} /></label></div>
    </Modal>
  );
}

export function FinancialYearSettingsPage() {
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { api.get('/finance-masters/years').then((r) => setData(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load') })); }, [reload]);
  const act = async (y, action) => {
    const warn = action === 'close' ? `Close ${y.name}? Nothing dated ${dmy(y.startDate)} – ${dmy(y.endDate)} can then be posted, changed or cancelled until it is reopened.` : `Reopen ${y.name}? Entries in it can be posted and cancelled again.`;
    if (!window.confirm(warn)) return;
    setBusy(y.id); setMsg(null);
    try { setData((await api.post(`/finance-masters/years/${y.id}/${action}`)).data); setMsg({ tone: 'green', text: `${y.name} ${action === 'close' ? 'closed' : 'reopened'}.` }); }
    catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not update') }); } finally { setBusy(''); }
  };
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Lock} title="Financial Year Settings" badge="Fiscal Audit" subtitle="Financial year periods, year-end profit and locking closed years" onRefresh={() => setReload((n) => n + 1)}>
        <Stat label="Fiscal Years" value={data?.total ?? '…'} />
        <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"><Plus className="w-4 h-4" /> New Financial Year</button>
      </PageHead>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full text-xs"><thead className="border-b border-gray-100"><tr>{['Fiscal Year Name', 'Start Date', 'End Date', 'Net Profit', 'Status', 'Actions'].map((h) => <th key={h} className="px-4 py-2.5 text-left text-[10px] font-bold uppercase text-gray-500">{h}</th>)}</tr></thead>
          <tbody>
            {data && !rows.length && <tr><td colSpan={6} className="py-12 text-center text-gray-400">No financial years yet. Add the current one; the first year's start date is also the date of opening balances.</td></tr>}
            {rows.map((y) => (
              <tr key={y.id} className="border-b border-gray-50">
                <td className="px-4 py-3 font-bold text-gray-900">{y.name}</td><td className="px-4 py-3">{dmy(y.startDate)}</td><td className="px-4 py-3">{dmy(y.endDate)}</td>
                <td className="px-4 py-3 font-mono">{y.status === 'CLOSED' && y.netProfit !== null ? <span className={y.netProfit < 0 ? 'text-red-600' : 'text-emerald-700'}>{inr(y.netProfit)}</span> : '—'}</td>
                <td className="px-4 py-3">{y.status === 'OPEN' ? <Chip tone="bg-emerald-50 text-emerald-700 border-emerald-200"><CheckCircle2 className="inline w-3 h-3" /> Open</Chip> : <Chip tone="bg-gray-100 text-gray-600 border-gray-200"><Lock className="inline w-3 h-3" /> Closed{y.closedBy ? ` · ${y.closedBy}` : ''}</Chip>}</td>
                <td className="px-4 py-3">{y.status === 'OPEN'
                  ? <button onClick={() => act(y, 'close')} disabled={busy === y.id} className="flex items-center gap-1 h-8 px-3 rounded-lg border border-red-200 text-red-600 font-semibold disabled:opacity-50"><Lock className="w-3.5 h-3.5" /> Close Year</button>
                  : <button onClick={() => act(y, 'reopen')} disabled={busy === y.id} className="flex items-center gap-1 h-8 px-3 rounded-lg border border-gray-200 font-semibold disabled:opacity-50"><Unlock className="w-3.5 h-3.5" /> Reopen</button>}</td>
              </tr>
            ))}
          </tbody></table>
      </div>
      <p className="text-[11px] text-gray-500">Closing a year records its net profit (Profit & Loss for its dates) and locks it: vouchers, sales invoices and credit notes dated inside it can no longer be posted or cancelled. Only an admin can reopen a year, starting from the latest closed one.</p>
      {adding && <YearDialog onClose={() => setAdding(false)} onSaved={(d) => { setAdding(false); setData(d); }} />}
    </div>
  );
}
