import { useState, useEffect, useCallback } from 'react';
import { Layers, LayoutGrid, Plus, RefreshCw, Maximize2, Minimize2, Search, Pencil, Trash2, X, Eye, Download, Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import MultiSelect from '../../components/ui/MultiSelect.jsx';
import MasterImportDialog from './MasterImportDialog.jsx';

// Units a category can be measured in (keep in sync with UNIT_TYPES in the masters controller)
export const UNIT_TYPES = [
  ['G', 'G — Gram'], ['MG', 'MG — Milligram'], ['KG', 'KG — Kilogram'], ['CT', 'CT — Carat'],
  ['CENT', 'CENT — Cent'], ['PCS', 'PCS — Pieces'], ['PAIR', 'PAIR — Pair'],
];

const LIMIT = 50;
const INPUT = 'w-full h-11 rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-gray-900 focus:ring-2 focus:ring-gray-200';
const COUNT_LABEL = { models: 'Models', products: 'Products', barcodes: 'Barcodes', categories: 'Categories' };

/**
 * List screen for a simple product master (Brand, Lab, Product Category, Sub-Category, …).
 * config: { entity, title, singular, badge, subtitle, placeholder,
 *           count?: 'models'|'products'|'barcodes'|'categories', parent?: { entity, label }, showStatus?, withCode?,
 *           unitType?, labelDesign?, branches?, view?, exportImport?, searchHint? }
 */
export default function CatalogMasterScreen({ config }) {
  const [rows, setRows]       = useState([]);
  const [total, setTotal]     = useState(0);
  const [pages, setPages]     = useState(1);
  const [page, setPage]       = useState(1);
  const [search, setSearch]   = useState('');
  const [query, setQuery]     = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [notice, setNotice]   = useState('');
  const [editing, setEditing] = useState(null);   // null = closed, {} = new, row = edit
  const [confirm, setConfirm] = useState(null);
  const [parents, setParents] = useState([]);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [labelDesigns, setLabelDesigns] = useState([]);
  const [branches, setBranches] = useState([]);
  const [viewing, setViewing] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadRefs = useCallback(() => {
    const get = (e) => api.get(`/masters/${e}`, { params: { limit: 100 } }).then((r) => r.data.data || []).catch(() => []);
    if (config.labelDesign) get('label-designs').then(setLabelDesigns);
    if (config.branches) get('branches').then(setBranches);
  }, [config.labelDesign, config.branches]);
  useEffect(() => { loadRefs(); }, [loadRefs]);
  const branchName = (id) => branches.find((b) => b.id === id)?.name || 'Unknown branch';

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data } = await api.get(`/masters/${config.entity}`, { params: { page, limit: LIMIT, search: query || undefined, usage: config.count ? 'true' : undefined } });
      setRows(data.data || []); setTotal(data.total || 0); setPages(data.pages || 1);
    } catch (err) {
      setError(err.response?.data?.error || `Could not load ${config.title.toLowerCase()}`);
    } finally { setLoading(false); }
  }, [config.entity, config.count, config.title, page, query]);
  useEffect(() => { load(); }, [load]);

  // Parent list (e.g. categories for sub-categories)
  const loadParents = useCallback(() => {
    if (!config.parent) return;
    api.get(`/masters/${config.parent.entity}`, { params: { limit: 100 } }).then((r) => setParents(r.data.data || [])).catch(() => {});
  }, [config.parent]);
  useEffect(() => { loadParents(); }, [loadParents]);

  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFullscreen = () => {
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    p?.catch?.(() => {});
  };

  const flash = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 3000); };

  const exportCsv = async () => {
    setExporting(true); setError('');
    try {
      const all = [];
      for (let p = 1, pagesLeft = 1; p <= pagesLeft && p <= 100; p++) {
        const { data } = await api.get(`/masters/${config.entity}`, { params: { page: p, limit: 100, usage: config.count ? 'true' : undefined } });
        all.push(...(data.data || [])); pagesLeft = data.pages || 1;
      }
      const header = [`${config.singular} Name`, ...(config.unitType ? ['Unit Type'] : []), ...(config.labelDesign ? ['Default Label'] : []),
        ...(config.branches ? ['Allowed Branches'] : []), ...(config.count ? [`${COUNT_LABEL[config.count]} Linked`] : [])];
      const body = all.map((r) => [r.name, ...(config.unitType ? [r.unitType || ''] : []), ...(config.labelDesign ? [r.labelDesign?.name || 'Default'] : []),
        ...(config.branches ? [(r.branchIds || []).map(branchName).join('; ')] : []), ...(config.count ? [r.usage?.[config.count] ?? 0] : [])]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...body]), config.title.slice(0, 31));
      XLSX.writeFile(wb, `${config.entity}-${new Date().toISOString().slice(0, 10)}.csv`, { bookType: 'csv' });
    } catch { setError('Could not export'); } finally { setExporting(false); }
  };

  const doDelete = async () => {
    const r = confirm;
    setConfirm(null); setError('');
    try {
      await api.delete(`/masters/${config.entity}/${r.id}`);
      flash(`${r.name} deleted`);
      if (rows.length === 1 && page > 1) setPage(page - 1); else load();
    } catch (err) { setError(err.response?.data?.error || 'Could not delete'); }
  };

  const columns = 1 + (config.product ? 1 : 0) + (config.parent ? 1 : 0) + (config.withCode ? 1 : 0) + (config.unitType ? 1 : 0) + (config.labelDesign ? 1 : 0) + (config.showStatus ? 1 : 0) + (config.count ? 1 : 0) + 1;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0">{config.unitType ? <LayoutGrid className="w-5 h-5 text-white" /> : <Layers className="w-5 h-5 text-white" />}</div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1>{config.title}</h1>
              <span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">{config.badge}</span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">{config.subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {config.exportImport && (
            <>
              <button onClick={() => exportCsv()} disabled={exporting}
                className="flex items-center gap-2 h-9 px-4 rounded-full border border-gray-200 bg-white text-xs font-bold uppercase tracking-wider text-gray-700 hover:border-gray-300 disabled:opacity-60">
                <Download className="w-4 h-4" /> {exporting ? 'Exporting…' : 'Export CSV'}
              </button>
              <button onClick={() => setImportOpen(true)}
                className="flex items-center gap-2 h-9 px-4 rounded-full border border-gray-200 bg-white text-xs font-bold uppercase tracking-wider text-gray-700 hover:border-gray-300">
                <Upload className="w-4 h-4" /> Import CSV
              </button>
            </>
          )}
          <button onClick={() => { load(); loadParents(); loadRefs(); }} title="Refresh"
            className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={toggleFullscreen} title={fullscreen ? 'Exit full screen' : 'Full screen'}
            className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900">
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button onClick={() => setEditing({})}
            className="flex items-center gap-2 h-9 px-5 rounded-full bg-gray-900 hover:bg-black text-white text-xs font-bold uppercase tracking-wider">
            <Plus className="w-4 h-4" /> {config.addLabel || `Add ${config.singular}`}
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white rounded-2xl shadow-soft p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={config.searchHint || `Search ${config.plural || `${config.singular.toLowerCase()}s`}…`}
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-gray-300" />
        </div>
      </div>

      {error  && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm px-4 py-2.5">{notice}</div>}

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="text-left">{config.nameLabel || `${config.singular} Name`}</th>
                {config.parent && <th className="text-left">{config.parent.label}</th>}
                {config.product && <th className="text-left">Product Name</th>}
                {config.withCode && <th className="text-left">{config.codeLabel || 'Code'}</th>}
                {config.unitType && <th className="text-center">Unit Type</th>}
                {config.labelDesign && <th className="text-center">Default Label</th>}
                {config.showStatus && <th className="text-center">Status</th>}
                {config.count && <th className="text-center">{COUNT_LABEL[config.count]} Linked</th>}
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 && <tr><td colSpan={columns} className="text-center !py-12 text-gray-400">Loading…</td></tr>}
              {!loading && rows.length === 0 && (
                <tr><td colSpan={columns} className="text-center !py-12 text-gray-400">
                  {query ? `No ${config.singular.toLowerCase()} matches “${query}”` : `No ${config.plural || `${config.singular.toLowerCase()}s`} yet. Click "Add ${config.singular}".`}
                </td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium !text-gray-900">{r.name}</td>
                  {config.parent && (
                    <td>{r.parent ? <Chip className="bg-sky-50 text-sky-700">{r.parent.name}</Chip> : <span className="text-gray-300">—</span>}</td>
                  )}
                  {config.product && <td>{r.product?.name || <span className="text-gray-300">—</span>}</td>}
                  {config.withCode && <td className="font-mono text-xs">{r.code || <span className="text-gray-300">—</span>}</td>}
                  {config.unitType && (
                    <td className="text-center">{r.unitType ? <Chip className="bg-gray-100 text-gray-700">{r.unitType}</Chip> : <span className="text-gray-300">—</span>}</td>
                  )}
                  {config.labelDesign && (
                    <td className="text-center">
                      {r.labelDesign ? <Chip className="bg-sky-50 text-sky-700 normal-case">{r.labelDesign.name}</Chip> : <span className="text-xs italic text-gray-400">Default</span>}
                    </td>
                  )}
                  {config.showStatus && (
                    <td className="text-center">
                      <Chip className={r.isActive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-gray-100 text-gray-500 border border-gray-200'}>{r.isActive ? 'Active' : 'Inactive'}</Chip>
                    </td>
                  )}
                  {config.count && (
                    <td className="text-center">
                      <Chip className="bg-indigo-50 text-indigo-700 normal-case">{(r.usage?.[config.count] ?? 0).toLocaleString('en-IN')} {COUNT_LABEL[config.count]}</Chip>
                    </td>
                  )}
                  <td className="text-right">
                    <div className="inline-flex gap-1.5">
                      {config.view && (
                        <button onClick={() => setViewing(r)} title="View"
                          className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900 hover:border-gray-300"><Eye className="w-3.5 h-3.5" /></button>
                      )}
                      <button onClick={() => setEditing(r)} title="Edit"
                        className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900 hover:border-gray-300"><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => setConfirm(r)} title="Delete"
                        className="w-8 h-8 rounded-lg border border-red-100 flex items-center justify-center text-red-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={pages} total={total} limit={LIMIT} onPage={setPage} /></div>}
      </div>

      {editing && (
        <EditDialog config={config} row={editing} parents={parents} labelDesigns={labelDesigns} branches={branches}
          onClose={() => setEditing(null)}
          onSaved={(saved, isNew) => { setEditing(null); flash(`${saved.name} ${isNew ? 'created' : 'saved'}`); load(); }} />
      )}

      {viewing && (
        <ViewDialog config={config} row={viewing} branchName={branchName} onClose={() => setViewing(null)}
          onEdit={() => { setEditing(viewing); setViewing(null); }} />
      )}
      {importOpen && (
        <MasterImportDialog config={config} onClose={() => setImportOpen(false)} onImported={load}
          columns={[[`${config.singular} Name`, 'Gold'], ...(config.unitType ? [['Unit Type', 'G']] : []),
            ...(config.labelDesign ? [['Default Label', 'Gold SKU']] : []), ...(config.branches ? [['Allowed Branches', '']] : [])]} />
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-base font-bold text-gray-900">Delete {config.singular.toLowerCase()}?</h3>
            <p className="text-sm text-gray-500 mt-2">
              <span className="font-semibold text-gray-800">{confirm.name}</span> will be removed. This only works when nothing uses it.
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

function EditDialog({ config, row, parents, labelDesigns = [], branches = [], onClose, onSaved }) {
  const isNew = !row.id;
  const [form, setForm] = useState({
    name: row.name || '',
    parentId: row.parentId || '',
    code: row.code || '',
    isActive: row.isActive ?? true,
    unitType: row.unitType || '',
    labelDesignId: row.labelDesignId || '',
    branchIds: row.branchIds || [],
    productId: row.productId || '',
  });
  // Design names: products of the chosen category
  const [products, setProducts] = useState([]);
  useEffect(() => {
    if (config.product) api.get('/products', { params: { limit: 100 } }).then((r) => setProducts(r.data.data || [])).catch(() => setProducts([]));
  }, [config.product]);
  const catProducts = products.filter((p) => p.categoryId === form.parentId);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setError(''); };

  const save = async (e) => {
    e?.preventDefault();
    if (config.parent && !form.parentId) return setError(`${config.parent.label} is required`);
    if (config.product && !form.productId) return setError('Product name is required');
    if (!form.name.trim()) return setError(`${config.nameLabel || `${config.singular} name`} is required`);
    setSaving(true);
    try {
      const body = { name: form.name.trim() };
      if (config.parent) body.parentId = form.parentId;
      if (config.withCode) body.code = form.code.trim();
      if (config.product) body.productId = form.productId;
      if (config.showStatus) body.isActive = form.isActive;
      if (config.unitType) body.unitType = form.unitType;
      if (config.labelDesign) body.labelDesignId = form.labelDesignId;
      if (config.branches) body.branchIds = form.branchIds;
      const { data } = isNew ? await api.post(`/masters/${config.entity}`, body) : await api.put(`/masters/${config.entity}/${row.id}`, body);
      onSaved(data, isNew);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save');
    } finally { setSaving(false); }
  };

  const activeParents = parents.filter((p) => p.isActive !== false || p.id === form.parentId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={save} className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-gray-50 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900">{isNew ? `Add ${config.modalTitle || `${config.parent ? '' : 'New '}${config.singular}`}` : `Edit ${config.modalTitle || config.singular}`}</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {error && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-3 py-2">{error}</div>}
          {config.parent && (
            <label className="block">
              <span className="block mb-1.5 text-sm font-medium text-gray-700">{config.parent.label} <span className="text-red-500">*</span></span>
              <select value={form.parentId} onChange={(e) => { set('parentId', e.target.value); if (config.product) set('productId', ''); }} className={INPUT} autoFocus={isNew}>
                <option value="">{activeParents.length ? `Select ${config.parent.label}` : `Add a ${config.parent.label.toLowerCase()} first`}</option>
                {activeParents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {config.product && (
            <label className="block">
              <span className="block mb-1.5 text-sm font-medium text-gray-700">Product Name <span className="text-red-500">*</span></span>
              <select value={form.productId} onChange={(e) => set('productId', e.target.value)} disabled={!form.parentId} className={INPUT}>
                <option value="">{!form.parentId ? 'Please select a Category first' : catProducts.length ? 'Select Product' : 'No products in this category'}</option>
                {catProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          <label className="block">
            <span className="block mb-1.5 text-sm font-medium text-gray-700">{config.nameLabel || `${config.singular} Name`} <span className="text-red-500">*</span></span>
            <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={100} className={INPUT}
              placeholder={config.placeholder || `Enter ${config.singular.toLowerCase()} name`} autoFocus={!config.parent} />
          </label>
          {config.withCode && (
            <label className="block">
              <span className="block mb-1.5 text-sm font-medium text-gray-700">{config.codeLabel ? `${config.codeLabel} (Optional)` : 'Code'}</span>
              <input value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} maxLength={20} className={INPUT} placeholder={config.codePlaceholder || 'Short code, e.g. KEX'} />
            </label>
          )}
          {config.unitType && (
            <label className="block">
              <span className="block mb-1.5 text-sm font-medium text-gray-700">Default Unit Type</span>
              <select value={form.unitType} onChange={(e) => set('unitType', e.target.value)} className={INPUT}>
                <option value="">Select Unit</option>
                {UNIT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          )}
          {config.labelDesign && (
            <label className="block">
              <span className="block mb-1.5 text-sm font-medium text-gray-700">Default Label Design</span>
              <select value={form.labelDesignId} onChange={(e) => set('labelDesignId', e.target.value)} className={INPUT}>
                <option value="">System Default</option>
                {labelDesigns.filter((d) => d.isActive !== false || d.id === form.labelDesignId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <span className="block mt-1 text-xs text-gray-400">If set, new barcodes for this {config.singular.toLowerCase()} will use this label design.</span>
            </label>
          )}
          {config.branches && (
            <div>
              <MultiSelect options={branches.map((b) => ({ id: b.id, name: b.name }))} value={form.branchIds}
                onChange={(v) => set('branchIds', v)} placeholder="Select Allowed Branches" />
              <span className="block mt-1 text-xs text-gray-400">Select branches where this {config.singular.toLowerCase()} should be visible. Leave empty for all branches.</span>
            </div>
          )}
          {config.showStatus && (
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} className="w-4 h-4 accent-gray-900" />
              Active Status
            </label>
          )}
        </div>
        <div className={`px-6 pb-5 flex gap-3 ${config.parent ? '' : 'justify-end'}`}>
          <button type="button" onClick={onClose} className={`h-11 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 ${config.parent ? 'flex-1' : 'px-5'}`}>Cancel</button>
          <button type="submit" disabled={saving}
            className={`h-11 rounded-xl bg-gray-900 hover:bg-black text-white text-sm font-bold uppercase tracking-wider disabled:opacity-60 ${config.parent ? 'flex-1' : 'px-6'}`}>
            {saving ? 'Saving…' : isNew ? 'Create' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}

const Chip = ({ className = '', children }) => (
  <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide uppercase whitespace-nowrap ${className}`}>{children}</span>
);

// Read-only details of one entry
function ViewDialog({ config, row, branchName, onClose, onEdit }) {
  const line = (label, value) => (
    <div className="flex justify-between gap-4 py-2 border-b border-gray-50 text-sm">
      <span className="text-gray-500">{label}</span><span className="text-gray-900 font-medium text-right">{value}</span>
    </div>
  );
  const u = row.usage || {};
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-gray-50 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900 uppercase">{row.name}</h2>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-6 py-4">
          {config.unitType && line('Default Unit Type', row.unitType || '—')}
          {config.labelDesign && line('Default Label Design', row.labelDesign?.name || 'System Default')}
          {config.branches && line('Allowed Branches', row.branchIds?.length ? row.branchIds.map(branchName).join(', ') : 'All branches')}
          {line('Products Linked', (u.products ?? 0).toLocaleString('en-IN'))}
          {line('Models Linked', (u.models ?? 0).toLocaleString('en-IN'))}
          {u.children !== undefined && config.unitType && line('Sub-Categories', u.children)}
          {line('Created', new Date(row.createdAt).toLocaleDateString('en-IN'))}
          {line('Last Updated', new Date(row.updatedAt).toLocaleDateString('en-IN'))}
        </div>
        <div className="flex justify-end gap-2 px-6 pb-5">
          <button onClick={onClose} className="px-4 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Close</button>
          <button onClick={onEdit} className="px-5 h-10 rounded-xl bg-gray-900 hover:bg-black text-white text-sm font-semibold">Edit</button>
        </div>
      </div>
    </div>
  );
}
