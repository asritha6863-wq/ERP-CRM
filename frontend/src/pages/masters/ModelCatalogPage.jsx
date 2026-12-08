import { useState, useEffect, useCallback } from 'react';
import useOpenOnNew from '../../hooks/useOpenOnNew.js';
import {
  Layers, Plus, RefreshCw, Search, SlidersHorizontal, LayoutGrid, List, Download, Eye, Pencil, Trash2, X, Gem, Database, Boxes, Maximize2, Minimize2,
} from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import useCatalogLookups from '../../hooks/useCatalogLookups.js';
import ModelWizard from './ModelWizard.jsx';
import ModelImportHub from './ModelImportHub.jsx';
import ModelStockPanel from './ModelStockPanel.jsx';

const LIMIT = 20;

// Filter panel: [query key, label, lookup list]
const FILTERS = [
  ['productId', 'Product Name', 'products'],
  ['name', 'Model Name', 'modelNames'],
  ['categoryId', 'Category', 'categories'],
  ['productCategoryId', 'Product Category', 'productCategories'],
  ['subCategoryId', 'Sub-Category', 'subCategories'],
  ['brandId', 'Brand', 'brands'],
  ['genderId', 'Gender', 'genders'],
  ['metalColorId', 'Metal Color', 'metalColors'],
  ['supplierId', 'Vendor', 'suppliers'],
  ['collectionId', 'Collection', 'collections'],
  ['subCollectionId', 'Sub Collection', 'subCollections'],
  ['workstyleId', 'Workstyle', 'workstyles'],
  ['articleId', 'Article', 'articles'],
  ['formId', 'Form', 'forms'],
  ['purityId', 'Gold Carat', 'purities'],
];
const EMPTY_FILTERS = Object.fromEntries([...FILTERS.map(([k]) => k), 'stockStatus', 'status'].map((k) => [k, '']));
const SELECT = 'w-full h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-700 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100';
const money = (v) => (v === null || v === undefined || v === '' ? '—' : `₹${(+v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
const grams = (v) => (v === null || v === undefined ? null : `${(+v).toFixed(3)} g`);

export default function ModelCatalogPage() {
  const { user } = useAuth();
  const { lookups, reload: reloadLookups } = useCatalogLookups();
  const [view, setView]         = useState(() => localStorage.getItem('modelView') || 'grid');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters]   = useState(EMPTY_FILTERS);
  const [search, setSearch]     = useState('');
  const [query, setQuery]       = useState('');
  const [page, setPage]         = useState(1);
  const [result, setResult]     = useState({ data: [], total: 0, active: 0, pages: 1 });
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [notice, setNotice]     = useState('');
  const [wizard, setWizard]     = useState({ open: false, id: null });
  useOpenOnNew(() => setWizard({ open: true, id: null }));
  const [viewing, setViewing]   = useState(null);
  const [confirm, setConfirm]   = useState(null);
  const [exporting, setExporting] = useState(false);
  const [modelNames, setModelNames] = useState([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => { localStorage.setItem('modelView', view); }, [view]);
  useEffect(() => { api.get('/design-models/names').then((r) => setModelNames(r.data || [])).catch(() => {}); }, [result.total]);
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {});

  // Search waits for a pause in typing
  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = useCallback(() => {
    const p = {};
    for (const [k, v] of Object.entries(filters)) if (v) p[k] = v;
    if (query) p.search = query;
    return p;
  }, [filters, query]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data } = await api.get('/design-models', { params: { ...params(), page, limit: LIMIT } });
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load models');
    } finally { setLoading(false); }
  }, [params, page]);
  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 3000); };
  const setFilter = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value })); setPage(1); };
  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const toggleActive = async (m) => {
    const isActive = !m.isActive;
    setResult((r) => ({ ...r, data: r.data.map((x) => (x.id === m.id ? { ...x, isActive } : x)) })); // optimistic
    try {
      await api.patch(`/design-models/${m.id}/active`, { isActive });
      setResult((r) => ({ ...r, active: r.active + (isActive ? 1 : -1) }));
    } catch (err) {
      setResult((r) => ({ ...r, data: r.data.map((x) => (x.id === m.id ? { ...x, isActive: m.isActive } : x)) }));
      setError(err.response?.data?.error || 'Could not change the status');
    }
  };

  const doDelete = async () => {
    const m = confirm;
    setConfirm(null);
    try {
      await api.delete(`/design-models/${m.id}`);
      flash(`${m.name} (${m.designCode}) deleted`);
      if (result.data.length === 1 && page > 1) setPage(page - 1); else load();
    } catch (err) { setError(err.response?.data?.error || 'Could not delete the model'); }
  };

  const exportCsv = async () => {
    setExporting(true); setError('');
    try {
      const res = await api.get('/design-models/export.csv', { params: params(), responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = Object.assign(document.createElement('a'), { href: url, download: `models-${new Date().toISOString().slice(0, 10)}.csv` });
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch { setError('Could not export models'); } finally { setExporting(false); }
  };

  const onSaved = (m) => {
    setWizard({ open: false, id: null });
    flash(`${m.name} saved (design code ${m.designCode})`);
    load();
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0"><Layers className="w-5 h-5 text-white" /></div>
          <div>
            <div className="flex items-center gap-2">
              <h1>Model Master</h1>
              <span className="text-[10px] font-bold tracking-wider uppercase text-brand-700 bg-brand-50 border border-brand-100 px-2 py-0.5 rounded-md">Design Catalog</span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Jewellery design registry, specs, stone details and stock tracking
              <span className="ml-2 text-gray-400">· {result.total.toLocaleString('en-IN')} models, {result.active.toLocaleString('en-IN')} active</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex rounded-full border border-gray-200 bg-white p-0.5">
            {[['list', 'List', List], ['grid', 'Grid', LayoutGrid]].map(([v, l, I]) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
                className={`flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold ${view === v ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-800'}`}>
                <I className="w-3.5 h-3.5" /> {l}
              </button>
            ))}
          </div>
          <button onClick={exportCsv} disabled={exporting}
            className="flex items-center gap-2 h-9 px-4 rounded-full border border-gray-200 bg-white text-xs font-bold uppercase tracking-wider text-gray-700 hover:border-brand-200 disabled:opacity-60">
            <Download className="w-4 h-4" /> {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button onClick={() => setImportOpen(true)}
            className="flex items-center gap-2 h-9 px-4 rounded-full border border-gray-200 bg-white text-xs font-bold uppercase tracking-wider text-gray-700 hover:border-brand-200">
            <Database className="w-4 h-4" /> Import Hub
          </button>
          <button onClick={toggleFullscreen} title={fullscreen ? 'Exit full screen' : 'Full screen'}
            className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-brand-600">
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button onClick={() => { reloadLookups(); load(); }} title="Refresh"
            className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-brand-600">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={() => setWizard({ open: true, id: null })}
            className="flex items-center gap-2 h-9 px-5 rounded-full bg-gray-900 hover:bg-black text-white text-xs font-bold uppercase tracking-wider">
            <Plus className="w-4 h-4" /> Add Model
          </button>
        </div>
      </div>

      {/* Search + filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[14rem] max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search models, design / vendor codes…"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100" />
        </div>
        <button onClick={() => setFiltersOpen((v) => !v)}
          className={`flex items-center gap-2 h-10 px-4 rounded-xl border text-sm font-medium ${filtersOpen || activeFilterCount ? 'border-brand-300 text-brand-700 bg-brand-50' : 'border-gray-200 bg-white text-gray-600'}`}>
          <SlidersHorizontal className="w-4 h-4" /> {filtersOpen ? 'Hide Filters' : 'Show Filters'}
          {activeFilterCount > 0 && <span className="rounded-full bg-brand-600 text-white text-[10px] font-bold px-1.5">{activeFilterCount}</span>}
        </button>
        {activeFilterCount > 0 && (
          <button onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }} className="text-xs font-semibold text-gray-500 hover:text-brand-600">Clear filters</button>
        )}
      </div>

      {filtersOpen && (
        <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3">
          {FILTERS.map(([k, label, list]) => (
            <label key={k} className="block">
              <span className="block mb-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">{label}</span>
              <select value={filters[k]} onChange={setFilter(k)} className={SELECT}>
                <option value="">All {label === 'Product Name' ? 'Products' : label === 'Model Name' ? 'Models' : `${label}s`.replace(/ys$/, 'ies')}</option>
                {list === 'modelNames'
                  ? modelNames.map((n) => <option key={n} value={n}>{n}</option>)
                  : (lookups[list] || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          ))}
          <label className="block">
            <span className="block mb-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Stock Status</span>
            <select value={filters.stockStatus} onChange={setFilter('stockStatus')} className={SELECT}>
              <option value="">All</option><option value="in">In stock</option><option value="out">Out of stock</option>
            </select>
          </label>
          <label className="block">
            <span className="block mb-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Status</span>
            <select value={filters.status} onChange={setFilter('status')} className={SELECT}>
              <option value="">All</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </select>
          </label>
        </div>
      )}

      {error  && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm px-4 py-2.5">{notice}</div>}

      {/* Results */}
      {result.data.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-soft py-16 text-center text-sm text-gray-400">
          {loading ? 'Loading…' : activeFilterCount || query ? 'No models match these filters' : 'No models yet. Click "Add Model" to register one.'}
        </div>
      ) : view === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
          {result.data.map((m) => (
            <ModelCard key={m.id} m={m} onView={() => setViewing(m.id)} onEdit={() => setWizard({ open: true, id: m.id })}
              onDelete={() => setConfirm(m)} onToggle={() => toggleActive(m)} />
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-tight w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">Model</th><th className="text-left">Design Code</th><th className="text-left">Category</th>
                  <th className="text-left">Product Category</th><th className="text-center">Carat</th><th className="text-left">Metal Color</th>
                  <th className="text-left">Vendor</th><th className="text-right">Weight</th><th className="text-right">MRP</th>
                  <th className="text-center">In Stock</th><th className="text-center">Status</th><th className="text-right sticky-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Thumb m={m} className="w-10 h-10 rounded-lg" />
                        <span className="font-semibold !text-gray-900 uppercase">{m.name}</span>
                      </div>
                    </td>
                    <td className="font-mono text-xs">{m.designCode}</td>
                    <td className="uppercase text-xs">{m.category?.name || '—'}</td>
                    <td className="uppercase text-xs">{m.productCategory?.name || '—'}</td>
                    <td className="text-center">{m.purity ? <Chip className="bg-indigo-50 text-indigo-700">{m.purity.name}</Chip> : '—'}</td>
                    <td>{m.metalColor ? <Chip className="bg-brand-50 text-brand-700">{m.metalColor.name}</Chip> : '—'}</td>
                    <td className="text-xs max-w-[12rem] truncate">{m.supplier?.name || '—'}</td>
                    <td className="text-right font-mono text-xs whitespace-nowrap">{weightRange(m) || '—'}</td>
                    <td className="text-right whitespace-nowrap">{money(m.mrpRate)}</td>
                    <td className="text-center"><StockBadge stock={m.stock} /></td>
                    <td className="text-center"><Switch on={m.isActive} onClick={() => toggleActive(m)} /></td>
                    <td className="text-right sticky-end"><Actions onView={() => setViewing(m.id)} onEdit={() => setWizard({ open: true, id: m.id })} onDelete={() => setConfirm(m)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Pagination page={page} pages={result.pages} total={result.total} limit={LIMIT} onPage={setPage} />

      <ModelWizard open={wizard.open} modelId={wizard.id} lookups={lookups} defaultBranchId={user?.branchId || lookups.branches[0]?.id}
        onClose={() => setWizard({ open: false, id: null })} onSaved={onSaved} />
      {importOpen && <ModelImportHub onClose={() => setImportOpen(false)} onImported={() => { load(); }} />}
      {viewing && <ModelDetails id={viewing} branches={lookups.branches} labs={lookups.labs} defaultBranchId={user?.branchId || lookups.branches[0]?.id} onStockChanged={load} onClose={() => setViewing(null)} onEdit={() => { setWizard({ open: true, id: viewing }); setViewing(null); }} />}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-base font-bold text-gray-900">Delete model?</h3>
            <p className="text-sm text-gray-500 mt-2">
              <span className="font-semibold text-gray-800">{confirm.name}</span> ({confirm.designCode}) and its images will be removed permanently.
              To hide it without deleting, switch it to inactive instead.
            </p>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setConfirm(null)} className="px-4 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
              <button onClick={doDelete} className="px-5 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const weightRange = (m) => {
  const a = grams(m.minWeight), b = grams(m.maxWeight);
  return a && b ? `${a} – ${b}` : a || b;
};

function ModelCard({ m, onView, onEdit, onDelete, onToggle }) {
  return (
    <div className={`bg-white rounded-2xl shadow-soft p-3 flex flex-col ${m.isActive ? '' : 'opacity-75'}`}>
      <div className="relative">
        <Thumb m={m} className="w-full aspect-[4/3] rounded-xl" big />
        <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
          <Chip className={m.isActive ? 'bg-brand-600 text-white' : 'bg-gray-500 text-white'}>{m.isActive ? 'Active' : 'Inactive'}</Chip>
          <Chip className="bg-brand-800 text-white font-mono">{m.designCode}</Chip>
        </div>
      </div>
      <div className="px-1 pt-3 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="font-bold text-gray-900 uppercase truncate">{m.name}</p>
          {m.purity && (
            <span className="text-right shrink-0 leading-tight">
              <span className="block text-sm font-bold text-gray-900">{m.purity.name}</span>
              {m.touchCode && <span className="block text-[10px] font-mono text-gray-400">{m.touchCode}</span>}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px] font-semibold uppercase">
          {m.category && <span className="text-gray-500">{m.category.name}</span>}
          {m.productCategory && <span className="text-indigo-600">• {m.productCategory.name}</span>}
          {m.metalColor && <Chip className="bg-brand-50 text-brand-700">{m.metalColor.name}</Chip>}
        </div>
        {m.supplier && <Chip className="mt-2 bg-amber-50 text-amber-700 border border-amber-200 max-w-full truncate">{m.supplier.name} ({m.supplier.code || 'N/A'})</Chip>}
        <div className="mt-2 flex justify-between text-xs text-gray-500">
          <span>{weightRange(m) || 'No weight range'}</span><span className="font-semibold text-gray-700">{money(m.mrpRate)}</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2">
          <div>
            <p className="text-[10px] font-bold uppercase text-gray-400">Stock Availability</p>
            <p className="text-sm"><span className="font-bold text-gray-900">{m.stock?.inStock ?? 0}</span> <span className="text-xs text-gray-500">Pieces</span></p>
          </div>
          <Breakdown stock={m.stock} />
        </div>
      </div>
      <div className="flex items-center justify-between px-1 pt-3 mt-3 border-t border-gray-100">
        <div className="flex items-center gap-2">
          <span className={`text-[10px] font-bold uppercase ${m.isActive ? 'text-emerald-600' : 'text-gray-400'}`}>{m.isActive ? 'Active' : 'Inactive'}</span>
          <Switch on={m.isActive} onClick={onToggle} />
        </div>
        <Actions onView={onView} onEdit={onEdit} onDelete={onDelete} />
      </div>
    </div>
  );
}

function Thumb({ m, className = '', big }) {
  return m.thumb
    ? <img src={m.thumb} alt={m.name} className={`${className} object-cover bg-gray-50`} loading="lazy" />
    : <div className={`${className} bg-gray-100 flex items-center justify-center`}><Layers className={`${big ? 'w-10 h-10' : 'w-4 h-4'} text-gray-300`} /></div>;
}

const Switch = ({ on, onClick }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={on ? 'Set inactive' : 'Set active'} onClick={onClick}
    className={`relative w-9 h-5 rounded-full transition-colors ${on ? 'bg-emerald-500' : 'bg-gray-300'}`}>
    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
  </button>
);

const Actions = ({ onView, onEdit, onDelete }) => (
  <div className="inline-flex gap-1">
    <button onClick={onView} title="View" className="w-8 h-8 rounded-lg flex items-center justify-center text-sky-500 hover:bg-sky-50"><Eye className="w-4 h-4" /></button>
    <button onClick={onEdit} title="Edit" className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50"><Pencil className="w-4 h-4" /></button>
    <button onClick={onDelete} title="Delete" className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
  </div>
);

const Chip = ({ className = '', children }) => (
  <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide uppercase whitespace-nowrap ${className}`}>{children}</span>
);

// Read-only view of one model, with its full-size images
function ModelDetails({ id, branches, labs, defaultBranchId, onStockChanged, onClose, onEdit }) {
  const [m, setM] = useState(null);
  const [err, setErr] = useState('');
  const [img, setImg] = useState(0);
  useEffect(() => {
    api.get(`/design-models/${id}`).then((r) => setM(r.data)).catch((e) => setErr(e.response?.data?.error || 'Could not load this model'));
  }, [id]);
  const row = (label, value) => (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) ? null : (
    <div className="flex justify-between gap-4 py-1.5 border-b border-gray-50 text-sm">
      <span className="text-gray-500">{label}</span><span className="text-gray-900 font-medium text-right">{Array.isArray(value) ? value.join(', ') : value}</span>
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-gray-900 uppercase">{m?.name || 'Model'}</h2>
            {m && <p className="text-xs font-mono text-gray-500">{m.designCode}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          {err && <p className="text-sm text-red-600">{err}</p>}
          {!m && !err && <p className="py-12 text-center text-sm text-gray-400">Loading…</p>}
          {m && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                {m.images?.length ? (
                  <>
                    <img src={m.images[img]} alt={m.name} className="w-full aspect-[4/3] object-cover rounded-xl border border-gray-100" />
                    {m.images.length > 1 && (
                      <div className="flex gap-2 mt-2">
                        {m.images.map((src, i) => (
                          <button key={i} onClick={() => setImg(i)} className={`w-16 h-12 rounded-lg overflow-hidden border-2 ${i === img ? 'border-brand-500' : 'border-transparent'}`}>
                            <img src={src} alt="" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : <div className="w-full aspect-[4/3] rounded-xl bg-gray-100 flex items-center justify-center"><Layers className="w-10 h-10 text-gray-300" /></div>}
              </div>
              <div>
                {row('Status', m.isActive ? 'Active' : 'Inactive')}
                {row('Category', m.category?.name)}{row('Product Category', m.productCategory?.name)}{row('Sub-Category', m.subCategory?.name)}
                {row('Brand', m.brand?.name)}{row('Gender', m.gender?.name)}{row('Collection', m.collection?.name)}{row('Sub Collection', m.subCollection?.name)}
                {row('Workstyle', m.workstyle?.name)}{row('Article', m.article?.name)}{row('Form', m.form?.name)}
                {row('Design Name', m.designName?.name)}{row('Metal Color', m.metalColor?.name)}{row('Gold Carat', m.purity?.name)}{row('Touch Code', m.touchCode)}
                {row('Vendor', m.supplier ? `${m.supplier.name} (${m.supplier.code || 'N/A'})` : null)}{row('Vendor Design Code', m.vendorCode)}
                {row('Linked Products', m.products.map((p) => p.name))}
                {row('Making Charges', m.mcMode === 'TOUCH_WISE' ? 'Touch wise' : 'Manual')}
                {m.mcMode === 'TOUCH_WISE' && m.mcTouchRates?.map((t) => <div key={t.purityId}>{row(`  ${t.purity?.name || 'Purity'}`, [t.mcPercent != null ? `${t.mcPercent}%` : null, t.mcPerGram != null ? `${money(t.mcPerGram)}/g` : null, t.pieceRate != null ? `${money(t.pieceRate)} fixed` : null].filter(Boolean).join(' · ') || '—')}</div>)}
                {m.mcMode !== 'TOUCH_WISE' && row('MC %', m.mcPercent != null ? `${m.mcPercent}%` : null)}{m.mcMode !== 'TOUCH_WISE' && row('MC per Gram', m.mcPerGram != null ? money(m.mcPerGram) : null)}
                {m.mcMode !== 'TOUCH_WISE' && row('Piece Rate', m.pieceRate != null ? money(m.pieceRate) : null)}
                {row('MRP', m.mrpRate != null ? `${money(m.mrpRate)} (${m.taxType === 'EXCLUSIVE' ? 'tax exclusive' : 'tax inclusive'})` : null)}
                {row('Weight', weightRange(m))}{row('Size', m.sizeText)}{row('Linked Sizes', m.sizes.map((s) => s.name))}
                {row('Owner Branch', m.ownerBranch?.name)}{row('Allowed Branches', m.allowedBranches.map((b) => b.name))}
              </div>
              {m.stones?.length > 0 && (
                <div className="md:col-span-2">
                  <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800 mb-2"><Gem className="w-4 h-4 text-gray-400" /> Stones</h3>
                  <table className="w-full text-sm">
                    <thead><tr><th className="text-left">Stone</th><th className="text-left">Shape</th><th className="text-right">Pcs</th><th className="text-right">Wt (ct)</th><th className="text-right">₹ / ct</th></tr></thead>
                    <tbody>
                      {m.stones.map((s, i) => (
                        <tr key={i}><td>{s.stone}</td><td>{s.shape || '—'}</td><td className="text-right">{s.pieces ?? '—'}</td>
                          <td className="text-right">{s.weight ?? '—'}</td><td className="text-right">{s.ratePerCt !== null && s.ratePerCt !== undefined ? money(s.ratePerCt) : '—'}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="md:col-span-2 pt-2 border-t border-gray-100">
                <ModelStockPanel modelId={m.id} branches={branches} labs={labs} defaultBranchId={defaultBranchId} onChanged={onStockChanged} />
              </div>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose} className="px-4 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Close</button>
          <button onClick={onEdit} className="px-5 h-10 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold">Edit</button>
        </div>
      </div>
    </div>
  );
}

// Pieces in stock, per branch, in a small pop-over
function Breakdown({ stock }) {
  const [open, setOpen] = useState(false);
  const rows = stock?.byBranch || [];
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="flex items-center gap-1 rounded-md border border-brand-200 bg-white px-2 py-1 text-[10px] font-bold uppercase text-brand-600 hover:bg-brand-50">
        <Boxes className="w-3 h-3" /> Breakdown
      </button>
      {open && (
        <div className="absolute right-0 bottom-full mb-1 z-20 w-56 rounded-xl border border-gray-200 bg-white shadow-xl p-3 text-xs">
          <p className="font-bold text-gray-800 mb-2">Pieces in stock by branch</p>
          {rows.length === 0 ? <p className="text-gray-400">No pieces in stock</p> : rows.map((b) => (
            <div key={b.branchId || 'none'} className="flex justify-between py-0.5"><span className="text-gray-600 truncate">{b.branch}</span><span className="font-semibold">{b.count}</span></div>
          ))}
          {(stock?.reserved || stock?.sold) ? (
            <p className="mt-2 pt-2 border-t border-gray-100 text-gray-500">{stock.reserved} reserved · {stock.sold} sold</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

const StockBadge = ({ stock }) => {
  const n = stock?.inStock ?? 0;
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold ${n ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>{n}</span>;
};
