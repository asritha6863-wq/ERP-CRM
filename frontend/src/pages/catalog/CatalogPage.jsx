import { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Heart, Gem, Filter, ChevronDown, Star, Sparkles, Truck, X, SlidersHorizontal, Package } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import CatalogItemView from './CatalogItemView.jsx';

const LIMIT = 24;
export const inr = (n) => (n === null || n === undefined ? null : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

const PRICES = [
  ['', 'Price'], ['0-10000', 'Under ₹10,000'], ['10000-25000', '₹10,000 – ₹25,000'], ['25000-50000', '₹25,000 – ₹50,000'],
  ['50000-100000', '₹50,000 – ₹1 lakh'], ['100000-200000', '₹1 lakh – ₹2 lakh'], ['200000-', 'Above ₹2 lakh'],
];
const WEIGHTS = [
  ['', 'Gross Weight'], ['0-5', 'Under 5 g'], ['5-10', '5 – 10 g'], ['10-20', '10 – 20 g'], ['20-50', '20 – 50 g'], ['50-', 'Above 50 g'],
];
const SORTS = [['newest', 'Newest'], ['popular', 'Most popular'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['name', 'Name A–Z']];
export const BADGES = {
  NEW:        { label: 'New',        icon: Sparkles, cls: 'bg-amber-500' },
  BESTSELLER: { label: 'Bestseller', icon: Star,     cls: 'bg-emerald-600' },
  SHIPS_FAST: { label: 'Ships Fast', icon: Truck,    cls: 'bg-sky-600' },
};
// Stock tab colours by category name (gold, silver, others)
const tabTone = (name = '') => {
  const n = name.toLowerCase();
  if (n.includes('gold')) return 'bg-amber-50 text-amber-700 border-amber-200 data-[on=true]:bg-amber-400 data-[on=true]:text-white data-[on=true]:border-amber-400';
  if (n.includes('silver')) return 'bg-slate-50 text-slate-600 border-slate-200 data-[on=true]:bg-slate-500 data-[on=true]:text-white data-[on=true]:border-slate-500';
  if (n.includes('diamond') || n.includes('platinum')) return 'bg-sky-50 text-sky-700 border-sky-200 data-[on=true]:bg-sky-500 data-[on=true]:text-white data-[on=true]:border-sky-500';
  return 'bg-brand-50 text-brand-700 border-brand-200 data-[on=true]:bg-brand-600 data-[on=true]:text-white data-[on=true]:border-brand-600';
};
const range = (v) => { const [a, b] = String(v || '').split('-'); return { min: a || undefined, max: b || undefined }; };

/** Favourite product ids, kept in this browser per user */
export function useFavourites(userId) {
  const key = `catalogFav:${userId || 'anon'}`;
  const [fav, setFav] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); } });
  useEffect(() => {
    const sync = (e) => { if (e.key === key) { try { setFav(new Set(JSON.parse(e.newValue || '[]'))); } catch { /* ignore bad data */ } } };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);
  const toggle = (id) => setFav((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    localStorage.setItem(key, JSON.stringify([...next].slice(-500)));
    return next;
  });
  return [fav, toggle];
}

const EMPTY = { productCategoryId: '', categoryId: '', name: '', price: '', purityId: '', weight: '', sizeId: '', collectionId: '', brandId: '', genderId: '', inStock: false };

export default function CatalogPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const search = params.get('q') || '';
  const favOnly = params.get('fav') === '1';

  const [opts, setOpts] = useState({ categories: [], productCategories: [], sizes: [], collections: [], brands: [], genders: [], purities: [], names: [] });
  const [f, setF] = useState(EMPTY);
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ data: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [fav, toggleFav] = useFavourites(user?.id);

  useEffect(() => { api.get('/catalog/filters').then((r) => setOpts(r.data)).catch(() => {}); }, []);
  useEffect(() => { setPage(1); }, [search, favOnly]);

  const set = (k, v) => { setF((s) => ({ ...s, [k]: v })); setPage(1); };
  const setParam = (k, v) => {
    const p = new URLSearchParams(location.search);
    if (v) p.set(k, v); else p.delete(k);
    navigate({ search: p.toString() ? `?${p}` : '' }, { replace: true });
  };

  const favKey = favOnly ? [...fav].sort().join(',') : '';
  const load = useCallback(async () => {
    setLoading(true); setError('');
    const pr = range(f.price), wr = range(f.weight);
    try {
      const { data } = await api.get('/catalog', { params: {
        search: search || undefined, productCategoryId: f.productCategoryId || undefined, categoryId: f.categoryId || undefined,
        name: f.name || undefined, purityId: f.purityId || undefined, sizeId: f.sizeId || undefined, collectionId: f.collectionId || undefined,
        brandId: f.brandId || undefined, genderId: f.genderId || undefined, inStock: f.inStock ? 'true' : undefined,
        priceMin: pr.min, priceMax: pr.max, weightMin: wr.min, weightMax: wr.max,
        ids: favOnly ? favKey : undefined, sort, page, limit: LIMIT,
      } });
      setResult(data);
    } catch (err) { setError(err.response?.data?.error || 'Could not load the catalog'); } finally { setLoading(false); }
  }, [f, sort, page, search, favOnly, favKey]);
  useEffect(() => { load(); }, [load]);

  const heading = favOnly ? 'Favourites'
    : opts.productCategories.find((c) => c.id === f.productCategoryId)?.name
    || opts.categories.find((c) => c.id === f.categoryId)?.name || 'All Products';
  const moreCount = ['collectionId', 'brandId', 'genderId', 'inStock'].filter((k) => f[k]).length;
  const anyFilter = Object.entries(f).some(([k, v]) => v && k !== 'productCategoryId') || search || favOnly;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {/* Product group and stock tabs */}
      <div className="flex items-center gap-3 flex-wrap">
        <Dropdown value={f.productCategoryId} onChange={(v) => set('productCategoryId', v)} label="Product category" wide
          options={[['', 'All Products'], ...opts.productCategories.map((c) => [c.id, c.name])]} />
        <div className="flex items-center gap-2 flex-wrap" role="tablist" aria-label="Stock">
          <button role="tab" aria-selected={!f.categoryId} data-on={!f.categoryId} onClick={() => set('categoryId', '')}
            className={`h-9 px-4 rounded-lg border text-sm font-semibold transition-colors ${tabTone('')}`}>All Stocks</button>
          {opts.categories.map((c) => (
            <button key={c.id} role="tab" aria-selected={f.categoryId === c.id} data-on={f.categoryId === c.id} onClick={() => set('categoryId', c.id)}
              className={`h-9 px-4 rounded-lg border text-sm font-semibold transition-colors ${tabTone(c.name)}`}>{c.name} Stocks</button>
          ))}
        </div>
        <button onClick={() => setParam('fav', favOnly ? '' : '1')} aria-pressed={favOnly}
          className={`ml-auto flex items-center gap-1.5 h-9 px-3 rounded-lg border text-sm font-semibold ${favOnly ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-200 text-gray-600 hover:border-brand-200 hover:text-brand-600'}`}>
          <Heart className={`w-4 h-4 ${favOnly ? 'fill-white' : ''}`} /> Favourites{fav.size ? ` (${fav.size})` : ''}
        </button>
      </div>

      {/* Filter bar */}
      <div className="bg-white rounded-2xl shadow-soft p-3 flex items-center gap-2 flex-wrap">
        <span className="flex items-center gap-1.5 px-2 text-sm font-semibold text-gray-600"><Filter className="w-4 h-4" /> Filters</span>
        <Dropdown value={f.name} onChange={(v) => set('name', v)} label="Product name" options={[['', 'Product Name'], ...opts.names.map((n) => [n, n])]} />
        <Dropdown value={f.price} onChange={(v) => set('price', v)} label="Price" options={PRICES} />
        <Dropdown value={f.purityId} onChange={(v) => set('purityId', v)} label="Material type" options={[['', 'Material Type'], ...opts.purities.map((p) => [p.id, p.name])]} />
        <Dropdown value={f.weight} onChange={(v) => set('weight', v)} label="Gross weight" options={WEIGHTS} />
        <Dropdown value={f.sizeId} onChange={(v) => set('sizeId', v)} label="Size" options={[['', 'Size'], ...opts.sizes.map((s) => [s.id, s.name])]} />
        <button onClick={() => setMore((m) => !m)} aria-expanded={more}
          className="flex items-center gap-1.5 h-9 px-4 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold">
          <SlidersHorizontal className="w-4 h-4" /> More Filter{moreCount ? ` (${moreCount})` : ''}
        </button>
        {anyFilter && (
          <button onClick={() => { setF((s) => ({ ...EMPTY, productCategoryId: s.productCategoryId })); setPage(1); navigate({ search: '' }, { replace: true }); }}
            className="text-xs font-semibold text-gray-500 hover:text-brand-600 px-2">Clear all</button>
        )}
        {more && (
          <div className="w-full flex items-center gap-2 flex-wrap pt-2 mt-1 border-t border-gray-100">
            <Dropdown value={f.collectionId} onChange={(v) => set('collectionId', v)} label="Collection" options={[['', 'Collection'], ...opts.collections.map((x) => [x.id, x.name])]} />
            <Dropdown value={f.brandId} onChange={(v) => set('brandId', v)} label="Brand" options={[['', 'Brand'], ...opts.brands.map((x) => [x.id, x.name])]} />
            <Dropdown value={f.genderId} onChange={(v) => set('genderId', v)} label="Gender" options={[['', 'Gender'], ...opts.genders.map((x) => [x.id, x.name])]} />
            <label className="flex items-center gap-2 h-9 px-3 rounded-lg bg-gray-100 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" checked={f.inStock} onChange={(e) => set('inStock', e.target.checked)} className="w-4 h-4 accent-brand-600" /> In stock only
            </label>
          </div>
        )}
      </div>

      {/* Heading and sort */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-xl font-semibold text-gray-800">{heading} <span className="text-gray-500 font-normal">( {result.total.toLocaleString('en-IN')} item{result.total === 1 ? '' : 's'} )</span></h2>
          {search && (
            <span className="flex items-center gap-1 rounded-full bg-brand-50 text-brand-700 text-xs font-semibold pl-3 pr-1 py-1">
              “{search}”
              <button onClick={() => setParam('q', '')} className="p-0.5 rounded-full hover:bg-brand-100" aria-label="Clear search"><X className="w-3.5 h-3.5" /></button>
            </span>
          )}
        </div>
        <Dropdown value={sort} onChange={(v) => { setSort(v); setPage(1); }} label="Sort by" plain
          options={SORTS.map(([v, l]) => [v, v === sort ? `Sort by: ${l}` : l])} />
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">{error}</div>}

      {/* Cards */}
      {loading && result.data.length === 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="bg-white rounded-xl border border-gray-100 aspect-[4/5] animate-pulse" />)}
        </div>
      ) : result.data.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-soft py-16 flex flex-col items-center gap-2 text-center">
          <span className="w-12 h-12 rounded-xl bg-gray-50 flex items-center justify-center"><Package className="w-5 h-5 text-gray-400" /></span>
          <p className="font-semibold text-gray-800">{favOnly ? 'No favourites yet' : 'No products found'}</p>
          <p className="text-xs text-gray-400">{favOnly ? 'Tap the heart on a product to keep it here.' : 'Try clearing some filters. Products come from Model Master.'}</p>
        </div>
      ) : (
        <div className={`grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 ${loading ? 'opacity-60' : ''}`}>
          {result.data.map((p) => (
            <ProductCard key={p.id} p={p} fav={fav.has(p.id)} onFav={() => toggleFav(p.id)} onOpen={() => setViewing(p.id)} />
          ))}
        </div>
      )}

      {result.pages > 1 && (
        <div className="bg-white rounded-2xl shadow-soft px-4 py-3">
          <Pagination page={page} pages={result.pages} total={result.total} limit={LIMIT} onPage={(n) => { setPage(n); document.querySelector('.app-main')?.scrollTo({ top: 0, behavior: 'smooth' }); }} />
        </div>
      )}

      {viewing && (
        <CatalogItemView id={viewing} isAdmin={user?.role === 'ADMIN'} fav={fav.has(viewing)} onFav={() => toggleFav(viewing)} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

function ProductCard({ p, fav, onFav, onOpen }) {
  const badge = BADGES[p.badge];
  return (
    <div className="group bg-white rounded-xl border border-gray-100 shadow-card hover:shadow-card-hover hover:border-brand-100 transition-all overflow-hidden flex flex-col">
      <div className="relative">
        <button onClick={onOpen} className="block w-full aspect-[4/3] bg-gradient-to-b from-gray-50 to-white" aria-label={`View ${p.name}`}>
          {p.thumb
            ? <img src={p.thumb} alt={p.name} loading="lazy" className="w-full h-full object-contain p-3 group-hover:scale-105 transition-transform duration-300" />
            : <span className="w-full h-full flex items-center justify-center"><Gem className="w-12 h-12 text-gray-200" /></span>}
        </button>
        {badge && (
          <span className={`absolute top-2 left-2 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white ${badge.cls}`}>
            <badge.icon className="w-3 h-3" /> {badge.label}
          </span>
        )}
        <button onClick={onFav} aria-pressed={fav} aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center text-gray-400 hover:text-brand-600 shadow-sm">
          <Heart className={`w-4 h-4 ${fav ? 'fill-brand-600 text-brand-600' : ''}`} />
        </button>
        {p.purity && <span className="absolute bottom-2 right-2 rounded-full bg-white/90 border border-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">{p.purity}</span>}
      </div>
      <button onClick={onOpen} className="text-left px-3 pb-3 pt-2 flex-1 flex flex-col">
        <p className="text-sm font-medium text-gray-900 truncate" title={p.name}>{p.name}</p>
        <p className="text-[11px] text-gray-400 mt-0.5">Product Code: {p.designCode}</p>
        <div className="mt-1.5 flex items-end justify-between gap-2">
          <span className={`text-base font-bold ${p.price !== null ? 'text-brand-600' : 'text-gray-400 text-sm font-medium'}`}>{inr(p.price) || 'Price on request'}</span>
          <span className={`text-[10px] font-semibold ${p.inStock ? 'text-emerald-600' : 'text-gray-400'}`}>{p.inStock ? `${p.inStock} in stock` : 'Out of stock'}</span>
        </div>
      </button>
    </div>
  );
}

/** Filter select styled as a pill, like the reference design */
function Dropdown({ value, onChange, options, label, wide, plain }) {
  const on = !!value && !plain;
  return (
    <div className="relative">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
        className={`appearance-none h-9 pl-3 pr-8 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer ${wide ? 'min-w-[11rem]' : 'min-w-[8.5rem] max-w-[12rem]'} ${
          plain ? 'bg-white border border-gray-200 text-gray-700'
          : wide ? 'bg-white border border-gray-200 text-gray-800 font-medium'
          : on ? 'bg-brand-50 border border-brand-200 text-brand-700 font-semibold' : 'bg-gray-100 border border-transparent text-gray-700'}`}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <ChevronDown className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-500" />
    </div>
  );
}
