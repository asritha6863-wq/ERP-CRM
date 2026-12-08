import { useState, useEffect, useRef } from 'react';
import {
  X, Check, Box, Layers, Hash, LayoutGrid, Percent, IndianRupee, ImagePlus, Trash2, CheckCircle2,
} from 'lucide-react';
import api from '../../services/api.js';

const STEPS = ['General', 'Pricing', 'Specs', 'Settings'];
const TAX_ON = [
  { value: 'TAXABLE_VALUE',  label: 'Taxable Value' },
  { value: 'METAL_VALUE',    label: 'Metal Value' },
  { value: 'MAKING_CHARGES', label: 'Making Charges' },
];

const EMPTY = {
  photo: '', name: '', code: '', sku: '', hsnCode: '', brandId: '', categoryId: '', unitQty: '1',
  gstRate: '0', taxOn: 'TAXABLE_VALUE', costPrice: '0',
  purityId: '', baseTouch: '0', defaultTagWeightEnabled: false, minTagWeight: '0', maxTagWeight: '0', defaultTagWeight: '0',
  nonBarcode: false, oldStock: false, showInRetailPos: false,
};

const INPUT = 'w-full h-11 rounded-xl border border-gray-200 bg-white px-3.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 disabled:bg-gray-50 disabled:text-gray-400';

// Shrinks an image file to at most 500px on its longest side and returns a JPEG data URL
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 500 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}

const str = (v) => (v === null || v === undefined ? '' : String(v));

/**
 * New / edit product piece in four steps.
 * Props: open, productId (null = new), lookups { categories, purities, brands }, onClose, onSaved(product)
 */
export default function ProductWizard({ open, productId, lookups, onClose, onSaved }) {
  const [step, setStep]     = useState(0);
  const [form, setForm]     = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError]   = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  // Reset, and load the full product (including its photo) when editing
  useEffect(() => {
    if (!open) return;
    setStep(0); setErrors({}); setError('');
    if (!productId) { setForm(EMPTY); return; }
    setLoading(true);
    api.get(`/products/${productId}`)
      .then(({ data: p }) => setForm({
        ...EMPTY,
        ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, typeof EMPTY[k] === 'boolean' ? !!p[k] : str(p[k])])),
      }))
      .catch((err) => setError(err.response?.data?.error || 'Could not load this product'))
      .finally(() => setLoading(false));
  }, [open, productId]);

  if (!open) return null;

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please choose an image file');
    if (file.size > 10 * 1024 * 1024) return setError('Image is larger than 10 MB');
    try { set('photo', await resizeImage(file)); setError(''); } catch (err) { setError(err.message); }
  };

  // Client-side checks mirror the server rules so problems show next to the field
  const check = (n) => {
    const e = {};
    const numIn = (k, label, min, max) => {
      const v = form[k];
      if (v === '') return;
      const x = Number(v);
      if (!Number.isFinite(x)) e[k] = `${label} must be a number`;
      else if (x < min) e[k] = `${label} cannot be less than ${min}`;
      else if (max !== undefined && x > max) e[k] = `${label} cannot be more than ${max}`;
    };
    if (n === 0) {
      if (!form.name.trim()) e.name = 'Product name is required';
      if (form.code && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(form.code.trim())) e.code = 'Use letters, numbers, - and _ only';
      if (form.hsnCode && !/^\d{4,8}$/.test(form.hsnCode.trim())) e.hsnCode = 'HSN code must be 4 to 8 digits';
      if (!form.categoryId) e.categoryId = 'Category is required';
      if (!/^\d+$/.test(form.unitQty) || +form.unitQty < 1) e.unitQty = 'Enter a whole number of 1 or more';
    }
    if (n === 1) { numIn('gstRate', 'GST rate', 0, 100); numIn('costPrice', 'Cost price', 0); }
    if (n === 2) {
      numIn('baseTouch', 'Base touch', 0, 100);
      if (form.defaultTagWeightEnabled) {
        numIn('minTagWeight', 'Min tag weight', 0); numIn('maxTagWeight', 'Max tag weight', 0); numIn('defaultTagWeight', 'Default tag weight', 0);
        const [mn, mx, df] = [+form.minTagWeight || 0, +form.maxTagWeight || 0, +form.defaultTagWeight || 0];
        if (!e.defaultTagWeight && !(df > 0)) e.defaultTagWeight = 'Enter the default tag weight';
        if (!e.minTagWeight && mn && mx && mn > mx) e.minTagWeight = 'Min cannot be more than max';
        if (!e.defaultTagWeight && mn && df < mn) e.defaultTagWeight = 'Below the min tag weight';
        if (!e.defaultTagWeight && mx && df > mx) e.defaultTagWeight = 'Above the max tag weight';
      }
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = () => { if (check(step)) setStep((s) => s + 1); };
  const back = () => { setErrors({}); setStep((s) => s - 1); };

  const save = async () => {
    for (let n = 0; n < STEPS.length; n++) if (!check(n)) { setStep(n); return; }
    setSaving(true); setError('');
    try {
      const body = { ...form, name: form.name.trim(), code: form.code.trim(), sku: form.sku.trim(), hsnCode: form.hsnCode.trim() };
      const { data } = productId ? await api.put(`/products/${productId}`, body) : await api.post('/products', body);
      onSaved(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save the product');
    } finally { setSaving(false); }
  };

  const toggles = [
    ['nonBarcode', 'Non-Barcode Stock', 'Enable this for items sold without unique barcodes (e.g. loose stones)'],
    ['oldStock', 'Old Stock Item', 'Mark this item as old inventory for better categorization'],
    ['defaultTagWeightEnabled', 'Enable Default Tag Weight', 'Require default tag weight calculation for barcodes of this product'],
    ['showInRetailPos', 'Show in Retail POS', 'Make this product visible in Retail POS Customer Old Metal / Buy Back'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4">
      <div className="bg-gray-50 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900">{productId ? 'Edit Product Piece' : 'New Product Piece'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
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
                    done || current ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-gray-200 text-gray-400'
                  }`}>
                    {done ? <CheckCircle2 className="w-5 h-5" /> : i + 1}
                  </span>
                  <span className={`text-[11px] font-bold uppercase tracking-wider ${done || current ? 'text-brand-600' : 'text-gray-400'}`}>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-2.5">{error}</div>}
          {loading ? <p className="py-16 text-center text-sm text-gray-400">Loading…</p> : (
            <section className="bg-white rounded-2xl border border-gray-100 p-5">
              <h3 className="flex items-center gap-2 mb-5 text-xs font-bold uppercase tracking-wider text-gray-800">
                <span className="w-1 h-4 rounded-full bg-brand-500" />
                {['Basic Information', 'Tax & Pricing', 'Product Specifications', 'Configuration'][step]}
              </h3>

              {step === 0 && (
                <div className="space-y-4">
                  <div className="flex justify-center">
                    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
                    {form.photo ? (
                      <div className="relative">
                        <img src={form.photo} alt="Product" className="w-32 h-32 object-cover rounded-2xl border border-gray-200" />
                        <button type="button" onClick={() => set('photo', '')} title="Remove photo"
                          className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-white border border-gray-200 shadow flex items-center justify-center text-red-500 hover:bg-red-50">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => fileRef.current?.click()}
                        className="w-32 h-32 rounded-2xl border-2 border-dashed border-gray-200 hover:border-brand-300 hover:bg-brand-50/40 flex flex-col items-center justify-center gap-2 text-gray-400 hover:text-brand-600 transition-colors">
                        <ImagePlus className="w-7 h-7" />
                        <span className="text-[10px] font-bold uppercase tracking-wide">Add Photo</span>
                      </button>
                    )}
                  </div>

                  <F label="Product Name" icon={Layers} required error={errors.name}>
                    <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={120} className={INPUT} placeholder="e.g. Gold Ring" autoFocus />
                  </F>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <F label="Product Code" icon={Hash} error={errors.code}>
                      <input value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} maxLength={30} className={INPUT} placeholder="Auto-generated if empty" />
                    </F>
                    <F label="SKU / Ref No" icon={Hash}>
                      <input value={form.sku} onChange={(e) => set('sku', e.target.value)} maxLength={50} className={INPUT} placeholder="e.g. RING-001" />
                    </F>
                    <F label="HSN Code" icon={Hash} error={errors.hsnCode}>
                      <input value={form.hsnCode} onChange={(e) => set('hsnCode', e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" className={INPUT} placeholder="e.g. 7113" />
                    </F>
                    <F label="Brand" icon={Layers}>
                      <MasterSelect value={form.brandId} onChange={(v) => set('brandId', v)} options={lookups.brands} placeholder="Select Brand" empty="Add brands in Brand Master" />
                    </F>
                  </div>
                  <F label="Category" icon={LayoutGrid} required error={errors.categoryId}>
                    <MasterSelect value={form.categoryId} onChange={(v) => set('categoryId', v)} options={lookups.categories} placeholder="Select Category" empty="Add categories in Category Master" />
                  </F>
                  <F label="Unit Quantity" icon={Box} error={errors.unitQty}>
                    <input value={form.unitQty} onChange={(e) => set('unitQty', e.target.value.replace(/\D/g, ''))} inputMode="numeric" className={INPUT} />
                  </F>
                </div>
              )}

              {step === 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <F label="GST Rate (%)" icon={Percent} error={errors.gstRate}>
                    <input type="number" min="0" max="100" step="0.01" value={form.gstRate} onChange={(e) => set('gstRate', e.target.value)} className={INPUT} />
                  </F>
                  <F label="Tax On" icon={Percent}>
                    <select value={form.taxOn} onChange={(e) => set('taxOn', e.target.value)} className={INPUT}>
                      {TAX_ON.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </F>
                  <F label="Cost Price" icon={IndianRupee} error={errors.costPrice}>
                    <input type="number" min="0" step="0.01" value={form.costPrice} onChange={(e) => set('costPrice', e.target.value)} className={INPUT} />
                  </F>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <F label="Purity" icon={Layers}>
                      <MasterSelect value={form.purityId} onChange={(v) => set('purityId', v)} options={lookups.purities} placeholder="Select Purity" empty="Add purities in Purity Master" />
                    </F>
                    <F label="Base Touch" icon={Percent} error={errors.baseTouch}>
                      <input type="number" min="0" max="100" step="0.01" value={form.baseTouch} onChange={(e) => set('baseTouch', e.target.value)} className={INPUT} />
                    </F>
                  </div>
                  <Toggle checked={form.defaultTagWeightEnabled} onChange={(v) => set('defaultTagWeightEnabled', v)}
                    title="Enable Default Tag Weight" text="Require default tag weight calculation for barcodes of this product" />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {[['minTagWeight', 'Min Tag Weight'], ['maxTagWeight', 'Max Tag Weight'], ['defaultTagWeight', 'Default Tag Weight']].map(([k, label]) => (
                      <F key={k} label={`${label} (g)`} error={errors[k]}>
                        <input type="number" min="0" step="0.001" value={form[k]} onChange={(e) => set(k, e.target.value)}
                          disabled={!form.defaultTagWeightEnabled} className={INPUT} />
                      </F>
                    ))}
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-3">
                  {toggles.map(([k, title, text]) => (
                    <Toggle key={k} checked={form[k]} onChange={(v) => set(k, v)} title={title} text={text} />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 bg-white border-t border-gray-100">
          <button onClick={onClose} className="text-xs font-bold uppercase tracking-wider text-gray-400 hover:text-gray-600 px-2 py-2">Cancel</button>
          <div className="flex gap-3">
            {step > 0 && (
              <button onClick={back} className="px-6 h-11 rounded-xl border-2 border-brand-500 text-brand-600 text-xs font-bold uppercase tracking-wider hover:bg-brand-50">Back</button>
            )}
            {step < STEPS.length - 1 ? (
              <button onClick={next} disabled={loading}
                className="px-7 h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold uppercase tracking-wider shadow-sm disabled:opacity-60">Next Step</button>
            ) : (
              <button onClick={save} disabled={saving || loading}
                className="flex items-center gap-2 px-7 h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold uppercase tracking-wider shadow-sm disabled:opacity-60">
                <CheckCircle2 className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Piece'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function F({ label, icon: Icon, required, error, children }) {
  return (
    <div>
      <label className="flex items-center gap-1.5 mb-2 text-xs font-bold uppercase tracking-wide text-gray-600">
        {Icon && <Icon className="w-3.5 h-3.5 text-gray-400" />}
        {label}{required && <span className="text-red-500">*</span>}
      </label>
      <div className={error ? '[&_input]:!border-red-400 [&_select]:!border-red-400' : ''}>{children}</div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function MasterSelect({ value, onChange, options, placeholder, empty }) {
  const list = (options || []).filter((o) => o.isActive !== false || o.id === value);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>
      <option value="">{list.length ? placeholder : empty}</option>
      {list.map((o) => <option key={o.id} value={o.id}>{o.name}{o.isActive === false ? ' (inactive)' : ''}</option>)}
    </select>
  );
}

function Toggle({ checked, onChange, title, text }) {
  return (
    <label className={`flex items-start gap-3 rounded-xl border px-4 py-3 cursor-pointer transition-colors ${checked ? 'border-brand-200 bg-brand-50/50' : 'border-gray-200 hover:bg-gray-50'}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
      <span className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-200 ${
        checked ? 'bg-brand-600 border-brand-600' : 'bg-white border-gray-300'
      }`}>
        {checked && <Check className="w-3.5 h-3.5 text-white" />}
      </span>
      <span>
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        <span className="block text-xs text-gray-500 mt-0.5">{text}</span>
      </span>
    </label>
  );
}
