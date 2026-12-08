import { useState, useEffect, useCallback } from 'react';
import { Package, Plus, RefreshCw, Search, Pencil, Trash2, LayoutGrid, Layers, Boxes, Tag } from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import ProductWizard from './ProductWizard.jsx';

const LIMIT = 20;
const FILTER = 'h-10 rounded-xl border border-gray-200 bg-white pl-9 pr-6 text-sm text-gray-700 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 w-full';

const pct = (v) => `${+(+v || 0).toFixed(2)}%`;

export default function ProductCatalogPage() {
  const [lookups, setLookups] = useState({ categories: [], purities: [], brands: [] });
  const [filters, setFilters] = useState({ search: '', categoryId: '', purityId: '', stockStatus: '', stockType: '' });
  const [search, setSearch]   = useState('');
  const [page, setPage]       = useState(1);
  const [result, setResult]   = useState({ data: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [wizard, setWizard]   = useState({ open: false, id: null });
  const [confirm, setConfirm] = useState(null);   // product to delete
  const [notice, setNotice]   = useState('');

  // Dropdown data for filters and the form
  const loadLookups = useCallback(() => {
    const get = (e) => api.get(`/masters/${e}`, { params: { limit: 100 } }).then((r) => r.data.data || []).catch(() => []);
    Promise.all([get('categories'), get('purities'), get('brands')])
      .then(([categories, purities, brands]) => setLookups({ categories, purities, brands }));
  }, []);
  useEffect(() => { loadLookups(); }, [loadLookups]);

  // Search waits for a pause in typing
  useEffect(() => {
    const t = setTimeout(() => { setFilters((f) => (f.search === search.trim() ? f : { ...f, search: search.trim() })); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params = { page, limit: LIMIT };
      for (const [k, v] of Object.entries(filters)) if (v) params[k] = v;
      const { data } = await api.get('/products', { params });
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load products');
    } finally { setLoading(false); }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);

  const setFilter = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value })); setPage(1); };

  const flash = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 3000); };

  const onSaved = (p) => {
    setWizard({ open: false, id: null });
    flash(`${p.name} saved (code ${p.code})`);
    load();
  };

  const doDelete = async () => {
    const p = confirm;
    setConfirm(null);
    try {
      await api.delete(`/products/${p.id}`);
      flash(`${p.name} deleted`);
      if (result.data.length === 1 && page > 1) setPage(page - 1); else load();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not delete the product');
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1>Product Master</h1>
              <span className="text-[10px] font-bold tracking-wider uppercase text-brand-700 bg-brand-50 border border-brand-100 px-2 py-0.5 rounded-md">Catalog</span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">Manage your product inventory, barcodes, purity and tax rules</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { loadLookups(); load(); }} title="Refresh"
            className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-brand-600 hover:border-brand-200">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={() => setWizard({ open: true, id: null })}
            className="flex items-center gap-2 h-10 px-5 rounded-full bg-gray-900 hover:bg-black text-white text-xs font-bold uppercase tracking-wider">
            <Plus className="w-4 h-4" /> Create Product
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl shadow-soft p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1.3fr_repeat(4,minmax(0,1fr))] gap-3">
        <Filter icon={Search}>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, code or SKU…" className={`${FILTER} pr-3`} />
        </Filter>
        <Filter icon={LayoutGrid}>
          <select value={filters.categoryId} onChange={setFilter('categoryId')} className={FILTER}>
            <option value="">All Categories</option>
            {lookups.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Filter>
        <Filter icon={Layers}>
          <select value={filters.purityId} onChange={setFilter('purityId')} className={FILTER}>
            <option value="">All Purities</option>
            {lookups.purities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Filter>
        <Filter icon={Boxes}>
          <select value={filters.stockStatus} onChange={setFilter('stockStatus')} className={FILTER}>
            <option value="">All Stock Status</option>
            <option value="current">Current Stock</option>
            <option value="old">Old Stock</option>
          </select>
        </Filter>
        <Filter icon={Tag}>
          <select value={filters.stockType} onChange={setFilter('stockType')} className={FILTER}>
            <option value="">All Stock Types</option>
            <option value="barcode">Barcode</option>
            <option value="nonbarcode">Non-Barcode</option>
          </select>
        </Filter>
      </div>

      {error  && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm px-4 py-2.5">{notice}</div>}

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table-tight w-full text-sm">
            <thead>
              <tr>
                <th className="text-left">Product Name</th>
                <th className="text-left">Product Code</th>
                <th className="text-left">Category</th>
                <th className="text-center">Purity</th>
                <th className="text-center">Base Touch</th>
                <th className="text-center">HSN Code</th>
                <th className="text-center">Stock Type</th>
                <th className="text-right">Default Tag Wt</th>
                <th className="text-center">GST %</th>
                <th className="text-center">Unit Qty</th>
                <th className="text-right sticky-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && result.data.length === 0 && <tr><td colSpan={11} className="text-center !py-14 text-gray-400">Loading…</td></tr>}
              {!loading && result.data.length === 0 && (
                <tr><td colSpan={11} className="text-center !py-14 text-gray-400">
                  {Object.values(filters).some(Boolean) ? 'No products match these filters' : 'No products yet. Click "Create Product" to add one.'}
                </td></tr>
              )}
              {result.data.map((p) => (
                <tr key={p.id}>
                  <td className="font-semibold !text-gray-900 uppercase">{p.name}</td>
                  <td className="font-mono text-xs !text-gray-500">{p.code}</td>
                  <td>{p.category ? <Chip className="bg-gray-100 text-gray-700 uppercase">{p.category.name}</Chip> : '—'}</td>
                  <td className="text-center">{p.purity ? <Chip className="bg-indigo-50 text-indigo-700">{p.purity.name}</Chip> : <span className="text-gray-300">—</span>}</td>
                  <td className="text-center">{pct(p.baseTouch)}</td>
                  <td className="text-center font-mono text-xs">{p.hsnCode || <span className="text-gray-300">—</span>}</td>
                  <td className="text-center">
                    <div className="flex flex-col items-center gap-1">
                      {p.nonBarcode
                        ? <Chip className="bg-amber-50 text-amber-700 border border-amber-200">Non-Barcode</Chip>
                        : <Chip className="bg-emerald-50 text-emerald-700 border border-emerald-200">Barcode</Chip>}
                      {p.showInRetailPos && <Chip className="bg-sky-50 text-sky-700 border border-sky-200">Retail POS</Chip>}
                      {p.oldStock && <Chip className="bg-gray-100 text-gray-600 border border-gray-200">Old Stock</Chip>}
                    </div>
                  </td>
                  <td className="text-right font-mono text-xs">
                    {p.defaultTagWeightEnabled && p.defaultTagWeight != null
                      ? `${(+p.defaultTagWeight).toFixed(3)}g`
                      : <span className="italic text-gray-400 font-sans">Disabled</span>}
                  </td>
                  <td className="text-center">{pct(p.gstRate)}</td>
                  <td className="text-center font-semibold">{p.unitQty}</td>
                  <td className="text-right sticky-end">
                    <div className="inline-flex gap-1.5">
                      <button onClick={() => setWizard({ open: true, id: p.id })} title="Edit"
                        className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-brand-600 hover:border-brand-200">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setConfirm(p)} title="Delete"
                        className="w-8 h-8 rounded-lg border border-red-100 flex items-center justify-center text-red-400 hover:text-red-600 hover:bg-red-50">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between gap-3 text-xs text-gray-500">
          <span>{result.total.toLocaleString('en-IN')} product{result.total === 1 ? '' : 's'}</span>
          <Pagination page={page} pages={result.pages} total={result.total} limit={LIMIT} onPage={setPage} />
        </div>
      </div>

      <ProductWizard open={wizard.open} productId={wizard.id} lookups={lookups}
        onClose={() => setWizard({ open: false, id: null })} onSaved={onSaved} />

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-base font-bold text-gray-900">Delete product?</h3>
            <p className="text-sm text-gray-500 mt-2">
              <span className="font-semibold text-gray-800">{confirm.name}</span> ({confirm.code}) will be removed permanently. This cannot be undone.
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

function Filter({ icon: Icon, children }) {
  return (
    <div className="relative">
      <Icon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
      {children}
    </div>
  );
}

const Chip = ({ className = '', children }) => (
  <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide uppercase whitespace-nowrap ${className}`}>{children}</span>
);
