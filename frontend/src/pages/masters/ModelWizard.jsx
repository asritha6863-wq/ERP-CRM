import { useState, useEffect, useRef } from 'react';
import {
  X, CheckCircle2, LayoutGrid, Layers, Percent, Hash, Maximize2, GitBranch, ImageIcon, Plus, Trash2, Gem, User,
} from 'lucide-react';
import api from '../../services/api.js';
import MultiSelect from '../../components/ui/MultiSelect.jsx';
import { resizeImage } from '../../utils/images.js';

const STEPS = ['General', 'Pricing', 'Specs', 'Image'];
const MAX_IMAGES = 3;
const MAX_FILE_MB = 10;

const EMPTY = {
  name: '', designCode: '', vendorCode: '',
  categoryId: '', productCategoryId: '', subCategoryId: '', brandId: '', genderId: '', collectionId: '',
  workstyleId: '', articleId: '', formId: '', subCollectionId: '', metalColorId: '', supplierId: '', purityId: '',
  designNameId: '', touchCode: '',
  productIds: [],
  mcMode: 'MANUAL', mcPercent: '', mcPerGram: '', pieceRate: '', mcTouchRates: [], mrpRate: '', taxType: 'INCLUSIVE',
  minWeight: '', maxWeight: '', sizeText: '', sizeIds: [], ownerBranchId: '', allowedBranchIds: [], stones: [],
  images: [],
};
const EMPTY_STONE = { stone: '', shape: '', pieces: '', weight: '', ratePerCt: '' };

const INPUT = 'w-full h-11 rounded-xl border border-gray-200 bg-white px-3.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed';
const str = (v) => (v === null || v === undefined ? '' : String(v));
const active = (list, keep) => (list || []).filter((o) => o.isActive !== false || o.id === keep);

/**
 * Register / edit a design model in four steps.
 * Props: open, modelId (null = new), lookups (from useCatalogLookups), defaultBranchId, onClose, onSaved(model)
 */
export default function ModelWizard({ open, modelId, lookups, defaultBranchId, onClose, onSaved }) {
  const [step, setStep]       = useState(0);
  const [form, setForm]       = useState(EMPTY);
  const [errors, setErrors]   = useState({});
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving]   = useState(false);
  const [linkable, setLinkable] = useState([]);   // products matching the chosen category / carat filter
  const [linkedKnown, setLinkedKnown] = useState([]); // products already linked (kept even when outside the filter)
  const [caratFilter, setCaratFilter] = useState('');  // only narrows the Linked Products list; not saved
  const [codeMode, setCodeMode] = useState('auto');    // design code: auto-generated or typed
  const [codeNonce, setCodeNonce] = useState(0);       // bump to fetch a fresh automatic code
  const fileRefs = useRef([]);

  useEffect(() => {
    if (!open) return;
    setStep(0); setErrors({}); setError('');
    setCaratFilter(''); setLinkedKnown([]);
    // New models get an automatic code; an existing model keeps its code unless the user changes it
    setCodeMode(modelId ? 'manual' : 'auto');
    if (!modelId) { setForm({ ...EMPTY, ownerBranchId: defaultBranchId || '' }); return; }
    setLoading(true);
    api.get(`/design-models/${modelId}`)
      .then(({ data: m }) => { setLinkedKnown(m.products || []); return m; })
      .then((m) => setForm({
        ...EMPTY,
        ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, Array.isArray(EMPTY[k]) ? (m[k] || []) : str(m[k] ?? EMPTY[k])])),
        stones: (m.stones || []).map((s) => Object.fromEntries(Object.keys(EMPTY_STONE).map((k) => [k, str(s[k])]))),
        mcTouchRates: (m.mcTouchRates || []).map((t) => ({ purityId: t.purityId, mcPercent: str(t.mcPercent), mcPerGram: str(t.mcPerGram), pieceRate: str(t.pieceRate) })),
      }))
      .catch((err) => setError(err.response?.data?.error || 'Could not load this model'))
      .finally(() => setLoading(false));
  }, [open, modelId, defaultBranchId]);

  // Linked products follow the chosen category and the gold carat filter
  useEffect(() => {
    if (!open || !form.categoryId) { setLinkable([]); return; }
    const params = { limit: 100, categoryId: form.categoryId };
    if (caratFilter) params.purityId = caratFilter;
    api.get('/products', { params }).then((r) => setLinkable(r.data.data || [])).catch(() => setLinkable([]));
  }, [open, form.categoryId, caratFilter]);

  // "Auto" design code: ask the server for a free code that follows the naming rule
  useEffect(() => {
    if (!open || loading || codeMode !== 'auto') return undefined;
    const t = setTimeout(() => {
      api.get('/design-models/next-code', { params: { categoryId: form.categoryId, productCategoryId: form.productCategoryId, name: form.name } })
        .then((r) => setForm((f) => ({ ...f, designCode: r.data.designCode })))
        .catch(() => setForm((f) => ({ ...f, designCode: '' }))); // empty = server picks one when saving
    }, 400);
    return () => clearTimeout(t);
  }, [open, loading, codeMode, codeNonce, form.categoryId, form.productCategoryId, form.name]);

  if (!open) return null;

  const set = (k, v) => {
    setForm((f) => {
      const next = { ...f, [k]: v };
      // A new parent clears a child that no longer fits
      if (k === 'categoryId') {
        const sub = lookups.subCategories.find((s) => s.id === f.subCategoryId);
        if (sub?.parentId && sub.parentId !== v) next.subCategoryId = '';
      }
      if (k === 'collectionId') {
        const sub = lookups.subCollections.find((s) => s.id === f.subCollectionId);
        if (sub?.parentId && sub.parentId !== v) next.subCollectionId = '';
      }
      return next;
    });
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };

  // Linked products that are not in the current filter are dropped when the filter changes
  // Options: products matching the filter, plus any already linked so they stay visible and selected
  const linkedOptions = [...new Map([...linkedKnown, ...linkable].map((p) => [p.id, { id: p.id, name: p.name, hint: p.code }])).values()];
  const vendor = lookups.suppliers.find((s) => s.id === form.supplierId);

  // ── Validation (mirrors the server) ───────────────────
  const check = (n) => {
    const e = {};
    const numIn = (k, label, max) => {
      const v = form[k];
      if (v === '') return;
      const x = Number(v);
      if (!Number.isFinite(x)) e[k] = `${label} must be a number`;
      else if (x < 0) e[k] = `${label} cannot be negative`;
      else if (max !== undefined && x > max) e[k] = `${label} cannot be more than ${max}`;
    };
    if (n === 0) {
      if (!form.categoryId) e.categoryId = 'Category is required';
      if (!form.name.trim()) e.name = 'Model name is required';
      if (!form.purityId) e.purityId = 'Gold carat is required';
      if (codeMode === 'manual' && !form.designCode.trim()) e.designCode = 'Enter a design code, or switch to Auto';
      else if (form.designCode && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(form.designCode.trim())) e.designCode = 'Use letters, numbers, - and _ only';
      if (form.touchCode && !/^#?[A-Za-z0-9]+$/.test(form.touchCode.trim())) e.touchCode = 'Letters and numbers only, with an optional # in front';
    }
    if (n === 1) {
      numIn('mrpRate', 'MRP rate');
      if (form.mcMode === 'MANUAL') {
        numIn('mcPercent', 'MC percentage', 100); numIn('mcPerGram', 'MC per gram'); numIn('pieceRate', 'Piece rate');
      } else if (form.mcTouchRates.length === 0) {
        e.mcTouchRates = 'Add at least one purity row';
      } else {
        const bad = form.mcTouchRates.findIndex((r) => !r.purityId
          || [r.mcPercent, r.mcPerGram, r.pieceRate].some((v) => v !== '' && !(Number(v) >= 0))
          || (r.mcPercent !== '' && Number(r.mcPercent) > 100));
        if (bad >= 0) e.mcTouchRates = `Row ${bad + 1}: choose a purity; rates must be 0 or more (MC % at most 100)`;
      }
    }
    if (n === 2) {
      numIn('minWeight', 'Min weight'); numIn('maxWeight', 'Max weight');
      if (!e.minWeight && !e.maxWeight && form.minWeight !== '' && form.maxWeight !== '' && +form.minWeight > +form.maxWeight) {
        e.maxWeight = 'Max weight must be at least the min weight';
      }
      form.stones.forEach((s, i) => {
        if (!s.stone.trim()) e[`stone${i}`] = 'Stone name is required';
        else if (s.pieces !== '' && !/^\d+$/.test(s.pieces)) e[`stone${i}`] = 'Pieces must be a whole number';
        else if ([s.weight, s.ratePerCt].some((v) => v !== '' && !(Number(v) >= 0))) e[`stone${i}`] = 'Weight and rate must be 0 or more';
      });
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = () => { if (check(step)) setStep((s) => s + 1); };
  const back = () => { setErrors({}); setStep((s) => s - 1); };

  const save = async () => {
    for (let n = 0; n < 3; n++) if (!check(n)) { setStep(n); return; }
    setSaving(true); setError('');
    try {
      const thumb = form.images[0] ? await resizeImage(form.images[0], 320, 0.75) : null;
      const body = {
        ...form,
        name: form.name.trim(), designCode: form.designCode.trim(), vendorCode: form.vendorCode.trim(), touchCode: form.touchCode.trim(),
        productIds: form.productIds,
        stones: form.stones.map((s) => ({ ...s, stone: s.stone.trim(), shape: s.shape.trim() })),
        thumb,
      };
      const { data } = modelId ? await api.put(`/design-models/${modelId}`, body) : await api.post('/design-models', body);
      onSaved(data);
    } catch (err) {
      const msg = err.response?.data?.error || '';
      if (codeMode === 'auto' && /already used/.test(msg)) {
        // Someone took the suggested code in the meantime: get a fresh one and ask to save again
        setForm((f) => ({ ...f, designCode: '' }));
        setCodeNonce((n) => n + 1);
        setError('The automatic design code was just taken. A new one will be used; please press Save again.');
        setStep(0);
      } else {
        setError(err.response?.status === 413 ? 'Images are too large to upload together; try smaller photos' : (msg || 'Could not save the model'));
      }
    } finally { setSaving(false); }
  };

  // ── Images ────────────────────────────────────────────
  const pickImage = async (slot, file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please choose an image file');
    if (file.size > MAX_FILE_MB * 1024 * 1024) return setError(`Image is larger than ${MAX_FILE_MB} MB`);
    try {
      const url = await resizeImage(file, 1000, 0.8);
      setForm((f) => { const images = [...f.images]; images[slot] = url; return { ...f, images: images.filter(Boolean) }; });
      setError('');
    } catch (err) { setError(err.message); }
  };
  const removeImage = (slot) => setForm((f) => ({ ...f, images: f.images.filter((_, i) => i !== slot) }));

  // ── Stones ────────────────────────────────────────────
  const setStone = (i, k, v) => {
    setForm((f) => ({ ...f, stones: f.stones.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));
    setErrors((e) => (e[`stone${i}`] ? { ...e, [`stone${i}`]: undefined } : e));
  };

  const sel = (k, label, list, { icon = Layers, placeholder, disabled, disabledText, required } = {}) => (
    <F label={label} icon={icon} error={errors[k]} required={required || k === 'categoryId'}>
      <select value={form[k]} onChange={(e) => set(k, e.target.value)} disabled={disabled} className={INPUT}>
        <option value="">{disabled ? (disabledText || placeholder) : (list.length ? placeholder : `No ${label.toLowerCase()} in master yet`)}</option>
        {list.map((o) => <option key={o.id} value={o.id}>{o.name}{o.isActive === false ? ' (inactive)' : ''}</option>)}
      </select>
    </F>
  );

  const subCategories  = active(lookups.subCategories, form.subCategoryId).filter((s) => !s.parentId || s.parentId === form.categoryId);
  const subCollections = active(lookups.subCollections, form.subCollectionId).filter((s) => !s.parentId || s.parentId === form.collectionId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4">
      <div className="bg-gray-50 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900">{modelId ? 'Edit Model' : 'Register New Model'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        {/* Steps */}
        <div className="bg-white border-b border-gray-100 px-6 py-5">
          <div className="relative flex justify-between">
            <div className="absolute left-[12%] right-[12%] top-5 h-0.5 bg-gray-200" />
            <div className="absolute left-[12%] top-5 h-0.5 bg-brand-500 transition-all" style={{ width: `${(76 * step) / (STEPS.length - 1)}%` }} />
            {STEPS.map((label, i) => {
              const done = i < step, current = i === step;
              return (
                <button key={label} type="button" onClick={() => i < step && setStep(i)} disabled={i > step}
                  className="relative z-10 flex flex-col items-center gap-2 w-1/4">
                  <span className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-colors ${
                    done || current ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-gray-200 text-gray-400'}`}>
                    {done ? <CheckCircle2 className="w-5 h-5" /> : i + 1}
                  </span>
                  <span className={`text-[11px] font-bold uppercase tracking-wider ${done || current ? 'text-brand-600' : 'text-gray-400'}`}>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {error && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">{error}</div>}
          {loading ? <p className="py-16 text-center text-sm text-gray-400">Loading…</p> : (
            <>
              {step === 0 && (
                <>
                  <Section title="Product Classification">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {sel('categoryId', 'Category', active(lookups.categories, form.categoryId), { icon: LayoutGrid, placeholder: 'Select Category' })}
                      {sel('productCategoryId', 'Product Category', active(lookups.productCategories, form.productCategoryId), { icon: LayoutGrid, placeholder: 'Select Product Category' })}
                      {sel('subCategoryId', 'Sub-Category', subCategories, { placeholder: 'Select Sub-Category', disabled: !form.categoryId, disabledText: 'Select a category first' })}
                      {sel('brandId', 'Brand', active(lookups.brands, form.brandId), { placeholder: 'Select Brand' })}
                      {sel('genderId', 'Gender', active(lookups.genders, form.genderId), { placeholder: 'Select Gender' })}
                      {sel('collectionId', 'Collection', active(lookups.collections, form.collectionId), { placeholder: 'Select Collection' })}
                      {sel('workstyleId', 'Workstyle', active(lookups.workstyles, form.workstyleId), { placeholder: 'Select Workstyle' })}
                      {sel('articleId', 'Article', active(lookups.articles, form.articleId), { placeholder: 'Select Article' })}
                      {sel('formId', 'Form', active(lookups.forms, form.formId), { placeholder: 'Select Form' })}
                      {sel('subCollectionId', 'Sub Collection', subCollections, { placeholder: 'Select Sub Collection', disabled: !form.collectionId, disabledText: 'Select a collection first' })}
                    </div>
                  </Section>
                  <Section title="Model Details">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <F label="Gold Carat Filter (for products)" icon={Percent}>
                        <select value={caratFilter} onChange={(e) => setCaratFilter(e.target.value)} disabled={!form.categoryId} className={INPUT}>
                          <option value="">{form.categoryId ? 'All carats' : 'Filter by Gold Carat'}</option>
                          {active(lookups.purities).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </F>
                      <F label="Linked Products" icon={Layers}>
                        <MultiSelect options={linkedOptions} value={form.productIds} onChange={(v) => set('productIds', v)}
                          placeholder={linkedOptions.length ? 'Select products' : 'No products for this category / carat'}
                          disabled={!form.categoryId} disabledText="Please select a category first" />
                      </F>
                      <F label="Model Name" icon={Layers} required error={errors.name}>
                        <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={120} className={INPUT} placeholder="e.g. Moulding, Handmade" />
                      </F>
                      <F label="Design Code" icon={Hash} required error={errors.designCode}>
                        <div className="flex gap-2">
                          <div className="grid grid-cols-2 gap-0.5 rounded-xl border border-gray-200 bg-gray-50 p-1 shrink-0">
                            {[['auto', 'Auto'], ['manual', 'Manual']].map(([v, l]) => (
                              <button key={v} type="button" onClick={() => setCodeMode(v)} aria-pressed={codeMode === v}
                                className={`px-3 rounded-lg text-xs font-semibold ${codeMode === v ? 'bg-white text-brand-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>{l}</button>
                            ))}
                          </div>
                          <input value={form.designCode} readOnly={codeMode === 'auto'} maxLength={30}
                            onChange={(e) => set('designCode', e.target.value.toUpperCase())}
                            className={`${INPUT} font-mono ${codeMode === 'auto' ? 'bg-gray-50 text-gray-600' : ''}`}
                            placeholder={codeMode === 'auto' ? 'Generating…' : 'e.g. DPDGE-19562'} aria-label="Design code" />
                        </div>
                      </F>
                      {sel('supplierId', 'Vendor Name', active(lookups.suppliers, form.supplierId), { icon: User, placeholder: 'Select Vendor' })}
                      <F label="Vendor Code" icon={Hash}>
                        <input value={vendor?.code || ''} readOnly className={`${INPUT} bg-gray-50 text-gray-600`}
                          placeholder={vendor ? 'No code on this vendor (add it in Supplier Master)' : 'Auto-filled from Vendor'} />
                      </F>
                      <F label="Vendor Design Code" icon={Hash}>
                        <input value={form.vendorCode} onChange={(e) => set('vendorCode', e.target.value)} maxLength={50} className={INPUT} placeholder="Vendor Design Code" />
                      </F>
                      {sel('purityId', 'Gold Carat', active(lookups.purities, form.purityId), { icon: Percent, placeholder: 'Select Gold Carat', required: true })}
                      {sel('designNameId', 'Design Name', active(lookups.designNames, form.designNameId), { placeholder: 'Select Design Name' })}
                      {sel('metalColorId', 'Metal Color', active(lookups.metalColors, form.metalColorId), { placeholder: 'Select Metal Color' })}
                      <F label="Touch Code" icon={Hash} error={errors.touchCode} className="sm:col-span-2">
                        <input value={form.touchCode} onChange={(e) => set('touchCode', e.target.value.toUpperCase())} maxLength={20} className={INPUT} placeholder="e.g. #090500" />
                      </F>
                    </div>
                  </Section>
                </>
              )}

              {step === 1 && (
                <>
                  <Section title="Making Charges" right={
                    <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1">
                      <span className={`text-[10px] font-bold uppercase ${form.mcMode === 'MANUAL' ? 'text-brand-600' : 'text-gray-400'}`}>Manual</span>
                      <button type="button" role="switch" aria-checked={form.mcMode === 'TOUCH_WISE'} aria-label="Touch wise making charges"
                        onClick={() => set('mcMode', form.mcMode === 'MANUAL' ? 'TOUCH_WISE' : 'MANUAL')}
                        className={`relative w-9 h-5 rounded-full transition-colors ${form.mcMode === 'TOUCH_WISE' ? 'bg-brand-600' : 'bg-gray-300'}`}>
                        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${form.mcMode === 'TOUCH_WISE' ? 'left-[18px]' : 'left-0.5'}`} />
                      </button>
                      <span className={`text-[10px] font-bold uppercase ${form.mcMode === 'TOUCH_WISE' ? 'text-brand-600' : 'text-gray-400'}`}>Touch Wise</span>
                    </div>
                  }>
                    {form.mcMode === 'MANUAL' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <F label="MC Percentage (%)" error={errors.mcPercent}><Num value={form.mcPercent} onChange={(v) => set('mcPercent', v)} placeholder="0.00%" max="100" /></F>
                        <F label="MC per Gram (₹)" error={errors.mcPerGram}><Num value={form.mcPerGram} onChange={(v) => set('mcPerGram', v)} placeholder="₹ 0.00" /></F>
                        <F label="Piece Rate / Fixed (₹)" error={errors.pieceRate}><Num value={form.pieceRate} onChange={(v) => set('pieceRate', v)} placeholder="₹ 0.00" /></F>
                      </div>
                    ) : (
                      <TouchRates rows={form.mcTouchRates} purities={active(lookups.purities)} error={errors.mcTouchRates}
                        onChange={(rows) => set('mcTouchRates', rows)} />
                    )}
                  </Section>
                  <Section title="MRP Settings">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <F label="MRP Rate (₹)" error={errors.mrpRate}><Num value={form.mrpRate} onChange={(v) => set('mrpRate', v)} placeholder="₹ 0.00" /></F>
                      <F label="Tax Type">
                        <div className="grid grid-cols-2 gap-1 rounded-xl border border-gray-200 bg-white p-1 h-11">
                          {[['INCLUSIVE', 'Inclusive'], ['EXCLUSIVE', 'Exclusive']].map(([v, l]) => (
                            <button key={v} type="button" onClick={() => set('taxType', v)}
                              className={`rounded-lg text-xs font-semibold transition-colors ${form.taxType === v ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>{l}</button>
                          ))}
                        </div>
                      </F>
                    </div>
                  </Section>
                </>
              )}

              {step === 2 && (
                <>
                  <Section title="Weight Range" icon={Hash}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <F label="Min Weight (g)" error={errors.minWeight}><Num value={form.minWeight} onChange={(v) => set('minWeight', v)} placeholder="0.000" step="0.001" /></F>
                      <F label="Max Weight (g)" error={errors.maxWeight}><Num value={form.maxWeight} onChange={(v) => set('maxWeight', v)} placeholder="0.000" step="0.001" /></F>
                    </div>
                  </Section>
                  <Section title="Dimensions" icon={Maximize2}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <F label="Size / Dimensions (text)">
                        <input value={form.sizeText} onChange={(e) => set('sizeText', e.target.value)} maxLength={100} className={INPUT} placeholder="e.g. 12, 2.4, Free Size" />
                      </F>
                      <F label="Linked Master Sizes">
                        <MultiSelect options={active(lookups.sizes).map((s) => ({ id: s.id, name: s.name }))} value={form.sizeIds}
                          onChange={(v) => set('sizeIds', v)} placeholder={lookups.sizes.length ? 'Select Linked Sizes' : 'No sizes in Sizes Master yet'} />
                      </F>
                      <F label="Owner Branch" icon={GitBranch}>
                        <select value={form.ownerBranchId} onChange={(e) => set('ownerBranchId', e.target.value)} className={INPUT}>
                          <option value="">No owner branch</option>
                          {lookups.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                      </F>
                      <F label="Allowed Branches" icon={GitBranch} hint="Branches where this model should be visible">
                        <MultiSelect options={lookups.branches.map((b) => ({ id: b.id, name: b.name }))} value={form.allowedBranchIds}
                          onChange={(v) => set('allowedBranchIds', v)} placeholder="Select Allowed Branches" />
                      </F>
                    </div>
                  </Section>
                  <Section title="Stone Specifications" icon={Gem} right={
                    <button type="button" onClick={() => setForm((f) => ({ ...f, stones: [...f.stones, { ...EMPTY_STONE }] }))}
                      className="flex items-center gap-1 rounded-md bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold uppercase px-2.5 py-1">
                      <Plus className="w-3 h-3" /> Add Stone
                    </button>
                  }>
                    {form.stones.length === 0 ? <p className="py-3 text-center text-sm text-gray-400">No stones specified.</p> : (
                      <div className="space-y-3">
                        <div className="hidden sm:grid grid-cols-[1.4fr_1fr_0.8fr_0.9fr_1fr_2.75rem] gap-2 text-[11px] font-bold uppercase tracking-wide text-gray-500">
                          <span>Stone</span><span>Shape</span><span>Pieces</span><span>Weight (ct)</span><span>Rate / ct (₹)</span><span />
                        </div>
                        {form.stones.map((s, i) => (
                          <div key={i}>
                            <div className="grid grid-cols-2 sm:grid-cols-[1.4fr_1fr_0.8fr_0.9fr_1fr_auto] gap-2 items-center">
                              <input value={s.stone} onChange={(e) => setStone(i, 'stone', e.target.value)} placeholder="Stone (e.g. Diamond)" maxLength={60} className={INPUT} aria-label="Stone" />
                              <input value={s.shape} onChange={(e) => setStone(i, 'shape', e.target.value)} placeholder="Shape" maxLength={40} className={INPUT} aria-label="Shape" />
                              <input value={s.pieces} onChange={(e) => setStone(i, 'pieces', e.target.value.replace(/\D/g, ''))} placeholder="Pcs" inputMode="numeric" className={INPUT} aria-label="Pieces" />
                              <input value={s.weight} onChange={(e) => setStone(i, 'weight', e.target.value)} placeholder="Wt (ct)" type="number" min="0" step="0.001" className={INPUT} aria-label="Weight in carats" />
                              <input value={s.ratePerCt} onChange={(e) => setStone(i, 'ratePerCt', e.target.value)} placeholder="₹ / ct" type="number" min="0" step="0.01" className={INPUT} aria-label="Rate per carat" />
                              <button type="button" onClick={() => setForm((f) => ({ ...f, stones: f.stones.filter((_, j) => j !== i) }))} title="Remove stone"
                                className="w-11 h-11 rounded-xl border border-red-100 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                            {errors[`stone${i}`] && <p className="mt-1 text-xs text-red-600">{errors[`stone${i}`]}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </Section>
                </>
              )}

              {step === 3 && (
                <Section title={`Showcase Images (up to ${MAX_IMAGES})`} icon={ImageIcon}
                  right={<span className="text-[10px] font-bold uppercase text-gray-400">Photos are compressed automatically</span>}>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {Array.from({ length: MAX_IMAGES }).map((_, i) => {
                      const img = form.images[i];
                      const canAdd = i <= form.images.length;
                      return (
                        <div key={i} className="relative aspect-[4/3]">
                          <input ref={(el) => { fileRefs.current[i] = el; }} type="file" accept="image/*" className="hidden"
                            onChange={(e) => { pickImage(Math.min(i, form.images.length), e.target.files?.[0]); e.target.value = ''; }} />
                          {img ? (
                            <>
                              <img src={img} alt={`Model ${i + 1}`} className="w-full h-full object-cover rounded-2xl border border-gray-200" />
                              <button type="button" onClick={() => removeImage(i)} title="Remove image"
                                className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/95 shadow flex items-center justify-center text-red-500 hover:bg-red-50">
                                <Trash2 className="w-4 h-4" />
                              </button>
                              {i === 0 && <span className="absolute left-2 bottom-2 rounded-md bg-black/60 text-white text-[10px] font-bold uppercase px-2 py-0.5">Cover</span>}
                            </>
                          ) : (
                            <button type="button" disabled={!canAdd} onClick={() => fileRefs.current[i]?.click()}
                              className="w-full h-full rounded-2xl border-2 border-dashed border-gray-200 hover:border-brand-300 hover:bg-brand-50/40 disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:border-gray-200 flex flex-col items-center justify-center gap-3 text-gray-400">
                              <span className="w-11 h-11 rounded-full bg-white shadow flex items-center justify-center"><Plus className="w-5 h-5" /></span>
                              <span className="text-[10px] font-bold uppercase tracking-wide">Image {i + 1}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Section>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4 bg-white border-t border-gray-100">
          <button onClick={onClose} className="px-5 h-11 rounded-xl border border-gray-200 text-xs font-bold uppercase tracking-wider text-gray-400 hover:text-gray-600 hover:bg-gray-50">Cancel</button>
          <div className="flex gap-3">
            {step > 0 && <button onClick={back} className="px-6 h-11 rounded-xl border-2 border-brand-500 text-brand-600 text-xs font-bold uppercase tracking-wider hover:bg-brand-50">Back</button>}
            {step < STEPS.length - 1 ? (
              <button onClick={next} disabled={loading} className="px-7 h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold uppercase tracking-wider shadow-sm disabled:opacity-60">Next Step</button>
            ) : (
              <button onClick={save} disabled={saving || loading} className="flex items-center gap-2 px-7 h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold uppercase tracking-wider shadow-sm disabled:opacity-60">
                <CheckCircle2 className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Model'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Touch wise making charges: one row per purity / touch with its own MC %, MC per gram and piece rate
function TouchRates({ rows, purities, error, onChange }) {
  const used = new Set(rows.map((r) => r.purityId));
  const setRow = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const free = purities.find((p) => !used.has(p.id));
  return (
    <div className="space-y-2">
      <p className="text-xs text-gray-500">Set making charges for each touch / purity. The rate matching the piece's purity is used.</p>
      {rows.length > 0 && (
        <div className="hidden sm:grid grid-cols-[1.3fr_1fr_1fr_1fr_2.75rem] gap-2 text-[11px] font-bold uppercase tracking-wide text-gray-500">
          <span>Purity / Touch</span><span>MC %</span><span>MC / Gram (₹)</span><span>Piece Rate (₹)</span><span />
        </div>
      )}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-2 sm:grid-cols-[1.3fr_1fr_1fr_1fr_2.75rem] gap-2">
          <select value={r.purityId} onChange={(e) => setRow(i, 'purityId', e.target.value)} className={INPUT} aria-label="Purity">
            <option value="">Select purity</option>
            {purities.filter((p) => p.id === r.purityId || !used.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <Num value={r.mcPercent} onChange={(v) => setRow(i, 'mcPercent', v)} placeholder="0.00%" max="100" />
          <Num value={r.mcPerGram} onChange={(v) => setRow(i, 'mcPerGram', v)} placeholder="₹ 0.00" />
          <Num value={r.pieceRate} onChange={(v) => setRow(i, 'pieceRate', v)} placeholder="₹ 0.00" />
          <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} title="Remove row"
            className="w-11 h-11 rounded-xl border border-red-100 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <button type="button" disabled={!free} onClick={() => onChange([...rows, { purityId: free.id, mcPercent: '', mcPerGram: '', pieceRate: '' }])}
        className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-brand-600 hover:text-brand-700 disabled:text-gray-300">
        <Plus className="w-3.5 h-3.5" /> {purities.length === 0 ? 'Add purities in Purity Master first' : free ? 'Add purity row' : 'All purities added'}
      </button>
    </div>
  );
}

function Section({ title, icon: Icon, right, children }) {
  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800">
          {Icon ? <Icon className="w-4 h-4 text-gray-400" /> : <span className="w-1 h-4 rounded-full bg-brand-500" />}
          {title}
        </h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function F({ label, icon: Icon, required, error, hint, className = '', children }) {
  return (
    <div className={className}>
      <label className="flex items-center gap-1.5 mb-2 text-xs font-bold uppercase tracking-wide text-gray-600">
        {Icon && <Icon className="w-3.5 h-3.5 text-gray-400" />}
        {label}{required && <span className="text-red-500">*</span>}
      </label>
      <div className={error ? '[&_input]:!border-red-400 [&_select]:!border-red-400' : ''}>{children}</div>
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : hint ? <p className="mt-1 text-[11px] text-gray-400">{hint}</p> : null}
    </div>
  );
}

const Num = ({ value, onChange, placeholder, step = '0.01', max }) => (
  <input type="number" min="0" max={max} step={step} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={INPUT} />
);
