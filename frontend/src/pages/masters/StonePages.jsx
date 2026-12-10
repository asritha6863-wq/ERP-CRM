import { useState, useEffect, useMemo, useCallback } from 'react';
import { Hexagon, Layers, Search, Plus, Pencil, Trash2, X, Download, Upload, RefreshCw, Circle, Sparkles, Ruler, Palette, FileSpreadsheet, CheckCircle2 } from 'lucide-react';
import * as XLSX from 'xlsx';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert } from '../finance/financeUi.jsx';
import { errText, IN, LB, inr, PageHead } from '../inventory/skuKit.jsx';

// Attribute kinds, the Stone field each one fills, and where it shows
const KIND = {
  TYPE: ['Stone Types', 'typeId'], SHAPE: ['Stone Shapes', 'shapeId'], COLOR: ['Stone Colors', 'colorId'], CLARITY: ['Stone Clarities', 'clarityId'], CARAT: ['Stone Carats', 'caratId'], CUT: ['Stone Cuts', 'cutId'],
  POLISH: ['Polish', 'polishId'], SYMMETRY: ['Symmetry', 'symmetryId'], FLUORESCENCE: ['Fluorescence', 'fluorescenceId'], LUSTER: ['Luster', 'lusterId'], MILKY: ['Milky', 'milkyId'],
  TABLE: ['Table', 'tableId'], DEPTH: ['Depth', 'depthId'], GIRDLE: ['Girdle', 'girdleId'], CULET: ['Culet', 'culetId'], SIEVE_SIZE: ['Sieve Sizes', 'sieveSizeId'],
  COLOR_SHADE: ['Color Shades', 'colorShadeId'], SYMBOL: ['Symbols', 'symbolId'],
};
const TABS = [
  ['primary', 'Primary Specs', ['TYPE', 'SHAPE', 'COLOR', 'CLARITY', 'CARAT', 'CUT'], Hexagon],
  ['finish', 'Finish & Quality', ['POLISH', 'SYMMETRY', 'FLUORESCENCE', 'LUSTER', 'MILKY'], Sparkles],
  ['sizes', 'Proportions & Sizes', ['TABLE', 'DEPTH', 'GIRDLE', 'CULET', 'SIEVE_SIZE'], Ruler],
  ['shades', 'Shades & Markings', ['COLOR_SHADE', 'SYMBOL'], Palette],
];
const SINGULAR = { TYPE: 'Type', SHAPE: 'Shape', COLOR: 'Color', CLARITY: 'Clarity', CARAT: 'Carat', CUT: 'Cut', SIEVE_SIZE: 'Sieve Size', COLOR_SHADE: 'Color Shade', SYMBOL: 'Symbol' };
const label = (k) => SINGULAR[k] || KIND[k][0];
const Chip = ({ children, tone = 'bg-gray-100 text-gray-700 border-gray-200' }) => <span className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${tone}`}>{children}</span>;

function useAttributes(reload) {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/stones/attributes').then((r) => setRows(r.data)).catch(() => setRows([])); }, [reload]);
  return useMemo(() => {
    const by = Object.fromEntries(Object.keys(KIND).map((k) => [k, []]));
    for (const a of rows || []) by[a.kind]?.push(a);
    return { loaded: rows !== null, by };
  }, [rows]);
}

// ── Stone Attributes ─────────────────────────────────────

export function StoneAttributesPage() {
  const [tab, setTab] = useState('primary');
  const [reload, setReload] = useState(0);
  const { by } = useAttributes(reload);
  const kinds = TABS.find((t) => t[0] === tab)[2];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Layers} title="Stone Attributes" badge="Gemology" subtitle="Classification parameters: cuts, clarities, colors, shapes and grading standards" onRefresh={() => setReload((n) => n + 1)} />
      <div className="inline-flex flex-wrap rounded-full border border-gray-200 bg-white p-1">
        {TABS.map(([v, l]) => <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} className={`h-8 px-4 rounded-full text-xs font-semibold ${tab === v ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'}`}>{l}</button>)}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {kinds.map((k) => <AttributeCard key={k} kind={k} rows={by[k]} onChanged={() => setReload((n) => n + 1)} />)}
      </div>
    </div>
  );
}

function AttributeCard({ kind, rows, onChanged }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const add = async (e) => {
    e.preventDefault();
    if (!v.trim()) return;
    setBusy(true); setError('');
    try { await api.post('/stones/attributes', { kind, name: v }); setV(''); onChanged(); } catch (err) { setError(errText(err, 'Could not add')); } finally { setBusy(false); }
  };
  const remove = async (a) => { setError(''); try { await api.delete(`/stones/attributes/${a.id}`); onChanged(); } catch (err) { setError(errText(err, 'Could not delete')); } };
  return (
    <div className="bg-white rounded-2xl shadow-soft p-4 flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-gray-900 text-white flex items-center justify-center"><Circle className="w-4 h-4" /></span>
          <div><p className="text-sm font-bold text-gray-900">{KIND[kind][0]}</p><p className="text-[11px] text-gray-400">{rows.length} options defined</p></div></div>
        <button onClick={onChanged} aria-label="Refresh" className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-400"><RefreshCw className="w-3.5 h-3.5" /></button>
      </div>
      <form onSubmit={add} className="flex gap-2 mb-3">
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder={`Add new ${KIND[kind][0].toLowerCase()}…`} className={IN} aria-label={`New ${KIND[kind][0]}`} />
        <button disabled={busy || !v.trim()} className="flex items-center gap-1 h-10 px-4 rounded-lg bg-gray-900 text-white text-xs font-bold disabled:bg-gray-300"><Plus className="w-3.5 h-3.5" /> ADD</button>
      </form>
      {error && <p className="mb-2 text-xs text-red-600">{error}</p>}
      <div className="space-y-1.5 max-h-64 overflow-y-auto">
        {!rows.length && <p className="py-4 text-center text-xs text-gray-400">No options yet</p>}
        {rows.map((a) => (
          <div key={a.id} className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2">
            <span className="text-xs font-semibold text-gray-800">{a.name}</span>
            <span className="flex items-center gap-2">{a.stones > 0 && <span className="text-[10px] text-gray-400">{a.stones} stone{a.stones === 1 ? '' : 's'}</span>}
              <button onClick={() => remove(a)} aria-label={`Delete ${a.name}`} className="text-gray-300 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button></span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Stone Master ─────────────────────────────────────────

const FILTERS = [['typeId', 'TYPE', 'All Types'], ['cutId', 'CUT', 'All Cuts'], ['colorId', 'COLOR', 'All Colors'], ['clarityId', 'CLARITY', 'All Clarities'], ['shapeId', 'SHAPE', 'All Shapes'], ['sieveSizeId', 'SIEVE_SIZE', 'All Sieve Sizes']];
const HEAD = ['Stone Name', 'Branch', 'Type', 'Attributes', 'Carat From', 'Carat To', 'Default Rate', 'Description'];
const IMPORT_COLS = ['name', 'type', 'branch', 'rate', 'caratFrom', 'caratTo', 'description', 'cut', 'shape', 'color', 'colorShade', 'clarity', 'carat', 'polish', 'symmetry', 'fluorescence', 'table', 'depth', 'milky', 'luster', 'girdle', 'culet', 'symbol', 'sieveSize'];

export function StoneMasterPage() {
  const [reload, setReload] = useState(0);
  const attrs = useAttributes(reload);
  const [branches, setBranches] = useState([]);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [f, setF] = useState({ branchId: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null);
  const [importing, setImporting] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api.get('/masters/branches', { params: { limit: 100 } }).then((r) => setBranches(r.data.data || [])).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const params = useMemo(() => ({ search: search || undefined, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }), [search, f]);
  useEffect(() => { api.get('/stones', { params: { ...params, page } }).then((r) => setData(r.data)).catch((e) => { setMsg({ tone: 'red', text: errText(e, 'Could not load stones') }); setData({ data: [], total: 0, pages: 1 }); }); }, [params, page, reload]);
  const again = useCallback(() => setReload((n) => n + 1), []);
  const exportCsv = async () => {
    const { data: all } = await api.get('/stones', { params: { ...params, export: 'true', limit: 5000 } });
    const rows = all.data.map((s) => [s.name, s.branch, s.type, s.attributes.map((a) => `${label(a.kind)}: ${a.name}`).join('; '), s.caratFrom ?? '', s.caratTo ?? '', s.defaultRate, s.description || '']);
    const ws = XLSX.utils.aoa_to_sheet([HEAD, ...rows]);
    const blob = new Blob([XLSX.utils.sheet_to_csv(ws)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `stones-${new Date().toLocaleDateString('en-CA')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const remove = async (s) => { if (!window.confirm(`Delete ${s.name}?`)) return; try { await api.delete(`/stones/${s.id}`); again(); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not delete') }); } };
  const rows = data?.data || [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Hexagon} title="Stone Master" badge="Gemology" subtitle="Natural diamonds, lab-grown diamonds, precious gemstones and multi-attribute grading" onRefresh={again}>
        <button onClick={exportCsv} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700"><Download className="w-4 h-4" /> Export CSV</button>
        <button onClick={() => setImporting(true)} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700"><Upload className="w-4 h-4" /> Import Hub</button>
        <button onClick={() => setEditing({})} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide"><Plus className="w-4 h-4" /> Add Stone</button>
      </PageHead>
      <div className="bg-white rounded-2xl shadow-soft p-3 space-y-3">
        <div className="relative"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by stone name or type…" className={`${IN} pl-9`} aria-label="Search stones" /></div>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2">
          <select value={f.branchId} onChange={(e) => { setF({ ...f, branchId: e.target.value }); setPage(1); }} className={IN} aria-label="Branch"><option value="">All Branches</option><option value="GLOBAL">Global</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          {FILTERS.map(([k, kind, all]) => (
            <select key={k} value={f[k] || ''} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setPage(1); }} className={IN} aria-label={all}><option value="">{all}</option>{attrs.by[kind].map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          ))}
        </div>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr>{HEAD.map((h) => <th key={h} className={`px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-500 whitespace-nowrap ${['Carat From', 'Carat To', 'Default Rate'].includes(h) ? 'text-right' : 'text-left'}`}>{h}</th>)}<th className="px-3 py-2.5 text-right text-[10px] font-bold uppercase text-gray-500">Actions</th></tr></thead>
          <tbody>
            {!data && <tr><td colSpan={9} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-gray-400">{search || Object.values(f).some(Boolean) ? 'No stones match.' : 'No stones yet. Add stone types in Stone Attributes, then add your first stone.'}</td></tr>}
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-gray-50 text-xs hover:bg-gray-50/60">
                <td className="px-3 py-2.5 font-semibold text-gray-900">{s.name}</td>
                <td className="px-3 py-2.5"><Chip>{s.branch}</Chip></td>
                <td className="px-3 py-2.5"><Chip tone="bg-sky-50 text-sky-700 border-sky-200">{s.type}</Chip></td>
                <td className="px-3 py-2.5"><div className="flex flex-wrap gap-1">{s.attributes.length ? s.attributes.map((a) => <span key={a.kind} className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] text-violet-700" title={label(a.kind)}>{label(a.kind)}: <b>{a.name}</b></span>) : <span className="text-gray-300">—</span>}</div></td>
                <td className="px-3 py-2.5 text-right font-mono">{s.caratFrom ?? '—'}</td>
                <td className="px-3 py-2.5 text-right font-mono">{s.caratTo ?? '—'}</td>
                <td className="px-3 py-2.5 text-right font-mono">{inr(s.defaultRate)}</td>
                <td className="px-3 py-2.5 text-gray-500 max-w-[14rem] truncate" title={s.description || ''}>{s.description || '—'}</td>
                <td className="px-3 py-2.5"><div className="flex justify-end gap-1.5">
                  <button onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`} className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><Pencil className="w-3.5 h-3.5" /></button>
                  <button onClick={() => remove(s)} aria-label={`Delete ${s.name}`} className="w-8 h-8 rounded-lg border border-red-100 flex items-center justify-center text-red-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={50} onPage={setPage} /></div>}
      </div>
      {editing && <StoneDialog stone={editing} attrs={attrs.by} branches={branches} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); again(); }} />}
      {importing && <ImportHub onClose={() => setImporting(false)} onDone={again} />}
    </div>
  );
}

const STEPS = [['core', 'Core Details'], ['grading', 'Diamond Grading'], ['clarity', 'Clarity Details']];
const GRADING = ['CUT', 'SHAPE', 'COLOR', 'COLOR_SHADE', 'CLARITY', 'CARAT', 'POLISH', 'SYMMETRY', 'FLUORESCENCE', 'TABLE', 'DEPTH'];
const CLARITY = ['MILKY', 'LUSTER', 'GIRDLE', 'CULET', 'SYMBOL'];

function StoneDialog({ stone, attrs, branches, onClose, onSaved }) {
  const isNew = !stone.id;
  const [step, setStep] = useState(0);
  const [f, setF] = useState(() => ({ name: stone.name || '', typeId: stone.typeId || '', defaultRate: stone.defaultRate ?? '', branchId: stone.branchId || '', caratFrom: stone.caratFrom ?? '', caratTo: stone.caratTo ?? '', description: stone.description || '',
    ...Object.fromEntries(Object.values(KIND).map(([, fld]) => [fld, stone[fld] || ''])) }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setError(''); };
  const sel = (kind, ph) => (
    <label key={kind}><span className={LB}>{label(kind)}</span>
      <select value={f[KIND[kind][1]]} onChange={(e) => set(KIND[kind][1], e.target.value)} className={IN}><option value="">{ph || `Select ${label(kind)}`}</option>{attrs[kind].map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
    </label>
  );
  const next = () => {
    if (step === 0 && !f.name.trim()) return setError('Enter the stone name');
    if (step === 0 && !f.typeId) return setError('Choose the stone type');
    setStep((s) => s + 1);
  };
  const save = async () => {
    if (!f.name.trim() || !f.typeId) { setStep(0); return setError(!f.name.trim() ? 'Enter the stone name' : 'Choose the stone type'); }
    setBusy(true); setError('');
    try {
      if (isNew) await api.post('/stones', f); else await api.put(`/stones/${stone.id}`, f);
      onSaved();
    } catch (e) { setError(errText(e, 'Could not save the stone')); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl" role="dialog" aria-modal="true" aria-label={isNew ? 'Add new stone' : 'Edit stone'}>
        <div className="flex items-start justify-between px-6 pt-5 pb-3 bg-gray-50 rounded-t-2xl"><div><h2 className="text-xl font-bold text-gray-900">{isNew ? 'Add New Stone' : `Edit ${stone.name}`}</h2><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Master Records Management</p></div>
          <button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex gap-2 px-6 py-3 border-b border-gray-100">{STEPS.map(([v, l], i) => <button key={v} onClick={() => (i <= step || f.name.trim() && f.typeId) && setStep(i)} aria-pressed={step === i} className={`h-9 px-4 rounded-lg text-xs font-bold uppercase ${step === i ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-900'}`}>{l}</button>)}</div>
        <div className="px-6 py-5">
          {error && <div className="mb-3"><Alert>{error}</Alert></div>}
          {step === 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <label className="col-span-2"><span className={LB}>Stone Name *</span><input autoFocus value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Diamond, Ruby" className={IN} /></label>
              <label><span className={LB}>Type *</span><select value={f.typeId} onChange={(e) => set('typeId', e.target.value)} className={IN}><option value="">{attrs.TYPE.length ? 'Select Type' : 'Add types in Stone Attributes'}</option>{attrs.TYPE.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
              <label><span className={LB}>Default Rate</span><input value={f.defaultRate} onChange={(e) => set('defaultRate', e.target.value)} inputMode="decimal" placeholder="0.00" className={`${IN} text-right`} /></label>
              <label><span className={LB}>Branch</span><select value={f.branchId} onChange={(e) => set('branchId', e.target.value)} className={IN}><option value="">Global</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
              {sel('SIEVE_SIZE', 'Select Sieve')}
              <label><span className={LB}>Carat From</span><input value={f.caratFrom} onChange={(e) => set('caratFrom', e.target.value)} inputMode="decimal" placeholder="0.000" className={IN} /></label>
              <label><span className={LB}>Carat To</span><input value={f.caratTo} onChange={(e) => set('caratTo', e.target.value)} inputMode="decimal" placeholder="0.000" className={IN} /></label>
              <label className="col-span-2 md:col-span-4"><span className={LB}>Description</span><textarea value={f.description} onChange={(e) => set('description', e.target.value)} rows={2} placeholder="Optional details…" className={`${IN} h-auto py-2 resize-none`} /></label>
            </div>
          )}
          {step === 1 && <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{GRADING.map((k) => sel(k))}</div>}
          {step === 2 && <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{CLARITY.map((k) => sel(k))}</div>}
        </div>
        <div className="flex items-center justify-between px-6 pb-5">
          {step > 0 ? <button onClick={() => setStep((s) => s - 1)} className="h-11 px-5 rounded-xl border border-gray-200 text-xs font-bold uppercase text-gray-600">Previous</button> : <span />}
          <div className="flex gap-2">
            <button onClick={onClose} className="h-11 px-5 rounded-xl border border-gray-200 text-xs font-bold uppercase text-gray-600">Cancel</button>
            {step < 2 ? <button onClick={next} className="h-11 px-6 rounded-xl bg-gradient-to-r from-brand-500 to-gray-800 text-white text-xs font-bold uppercase">Next</button>
              : <button onClick={save} disabled={busy} className="h-11 px-6 rounded-xl bg-gradient-to-r from-brand-500 to-gray-800 text-white text-xs font-bold uppercase disabled:opacity-60">{busy ? 'Saving…' : isNew ? 'Create Stone' : 'Save Stone'}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

function ImportHub({ onClose, onDone }) {
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [check, setCheck] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const template = () => {
    const ws = XLSX.utils.aoa_to_sheet([IMPORT_COLS, ['RUBY', 'PRECIOUS STONE', 'Global', 1500, 0.5, 1, 'Pigeon blood', '', 'ROUND', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Stones'); XLSX.writeFile(wb, 'stone-import-template.xlsx');
  };
  const read = async (file) => {
    setError(''); setCheck(null); setResult(null);
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const json = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      if (!json.length) return setError('The file has no rows');
      setRows(json); setFileName(file.name); setBusy(true);
      const { data } = await api.post('/stones/import', { rows: json });
      setCheck(data);
    } catch (e) { setError(errText(e, 'Could not read the file')); } finally { setBusy(false); }
  };
  const commit = async () => {
    setBusy(true); setError('');
    try { const { data } = await api.post('/stones/import?commit=true', { rows }); setResult(data); onDone(); } catch (e) { setError(errText(e, 'Import failed')); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col" role="dialog" aria-modal="true" aria-label="Import stones">
        <div className="flex items-center justify-between px-6 pt-5 pb-3"><h2 className="text-lg font-bold">Stone Import Hub</h2><button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-6 pb-4 space-y-3">
          <p className="text-xs text-gray-600">Upload an Excel or CSV file with one stone per row. Columns: <span className="font-mono text-[11px]">{IMPORT_COLS.join(', ')}</span>. Type and attribute values must already exist in Stone Attributes; branch is a branch name or "Global".</p>
          <button onClick={template} className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-gray-200 text-xs font-semibold"><FileSpreadsheet className="w-4 h-4" /> Download template</button>
          <label className="block rounded-xl border-2 border-dashed border-gray-200 p-6 text-center cursor-pointer hover:border-brand-300">
            <Upload className="w-6 h-6 mx-auto text-gray-400 mb-1" /><span className="text-sm text-gray-700">{fileName || 'Choose a .xlsx or .csv file'}</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
          </label>
          {busy && <p className="text-xs text-gray-500">Working…</p>}
          {error && <Alert>{error}</Alert>}
          {check && !result && <>
            <Alert tone={check.errors.length ? 'amber' : 'green'}>{check.valid} of {check.total} rows are ready to import{check.errors.length ? `; ${check.errors.length} have problems and will be skipped` : ''}.</Alert>
            {check.errors.length > 0 && <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-100 text-xs">{check.errors.map((e) => <p key={e.row} className="px-3 py-1.5 border-b border-gray-50"><b>Row {e.row}</b> {e.name}: <span className="text-red-600">{e.error}</span></p>)}</div>}
          </>}
          {result && <Alert tone="green"><CheckCircle2 className="inline w-4 h-4 mr-1" />{result.created} stone(s) imported{result.errors.length ? `, ${result.errors.length} skipped` : ''}.</Alert>}
        </div>
        <div className="flex justify-end gap-2 px-6 py-3 border-t border-gray-100">
          <button onClick={onClose} className="h-10 px-4 rounded-lg border border-gray-200 text-sm">{result ? 'Close' : 'Cancel'}</button>
          {!result && <button onClick={commit} disabled={busy || !check?.valid} className="h-10 px-5 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">Import {check?.valid || 0} Stone(s)</button>}
        </div>
      </div>
    </div>
  );
}
