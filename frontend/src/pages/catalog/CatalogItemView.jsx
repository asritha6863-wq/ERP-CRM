import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Heart, Gem, ExternalLink } from 'lucide-react';
import api from '../../services/api.js';
import { inr, BADGES } from './CatalogPage.jsx';

/** Product detail: photos, details and the pieces in stock */
export default function CatalogItemView({ id, isAdmin, fav, onFav, onClose }) {
  const navigate = useNavigate();
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [img, setImg] = useState(0);

  useEffect(() => {
    setP(null); setImg(0);
    api.get(`/catalog/${id}`).then((r) => setP(r.data)).catch((e) => setError(e.response?.data?.error || 'Could not load the product'));
  }, [id]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const weight = p && (p.minWeight || p.maxWeight)
    ? (p.minWeight && p.maxWeight && p.minWeight !== p.maxWeight ? `${p.minWeight} – ${p.maxWeight} g` : `${p.minWeight || p.maxWeight} g`) : null;
  const details = p ? [
    ['Category', p.category], ['Product Category', p.productCategory], ['Material / Purity', p.purity], ['Metal Colour', p.metalColor],
    ['Collection', p.collection], ['Brand', p.brand], ['Gender', p.gender], ['Weight', weight],
    ['Sizes', [p.sizes?.join(', '), p.sizeText].filter(Boolean).join(' · ')],
  ].filter(([, v]) => v) : [];
  const badge = p && BADGES[p.badge];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden" role="dialog" aria-modal="true" aria-label={p?.name || 'Product'}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <p className="text-xs text-gray-400">Product Code: <span className="font-mono text-gray-700">{p?.designCode || '…'}</span></p>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {error && <p className="p-6 text-sm text-red-600">{error}</p>}
          {!p && !error && <p className="py-16 text-center text-sm text-gray-400">Loading…</p>}
          {p && (
            <div className="grid md:grid-cols-2 gap-6 p-5">
              <div>
                <div className="relative aspect-square rounded-xl bg-gradient-to-b from-gray-50 to-white border border-gray-100 flex items-center justify-center overflow-hidden">
                  {p.images[img] ? <img src={p.images[img]} alt={p.name} className="w-full h-full object-contain p-4" /> : <Gem className="w-16 h-16 text-gray-200" />}
                  {badge && <span className={`absolute top-3 left-3 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold text-white ${badge.cls}`}><badge.icon className="w-3 h-3" /> {badge.label}</span>}
                </div>
                {p.images.length > 1 && (
                  <div className="flex gap-2 mt-2">
                    {p.images.map((src, i) => (
                      <button key={i} onClick={() => setImg(i)} aria-label={`Photo ${i + 1}`}
                        className={`w-16 h-16 rounded-lg border overflow-hidden bg-gray-50 ${i === img ? 'border-brand-500 ring-2 ring-brand-100' : 'border-gray-200'}`}>
                        <img src={src} alt="" className="w-full h-full object-contain" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-xl font-semibold text-gray-900">{p.name}</h2>
                  <button onClick={onFav} aria-pressed={fav} aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
                    className="w-10 h-10 rounded-full border border-gray-200 flex items-center justify-center text-gray-400 hover:text-brand-600 shrink-0">
                    <Heart className={`w-5 h-5 ${fav ? 'fill-brand-600 text-brand-600' : ''}`} />
                  </button>
                </div>
                <div>
                  <p className="text-2xl font-bold text-brand-600">{inr(p.price) || 'Price on request'}</p>
                  {p.price !== null && <p className="text-xs text-gray-400">{p.taxType === 'EXCLUSIVE' ? 'Plus GST' : 'Including GST'}</p>}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {details.map(([k, v]) => (<div key={k}><dt className="text-[11px] text-gray-400">{k}</dt><dd className="font-medium text-gray-800">{v}</dd></div>))}
                </dl>
                {p.stones.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">Stones</h3>
                    <ul className="text-sm text-gray-700 space-y-0.5">
                      {p.stones.map((s, i) => <li key={i}>{[s.stone, s.shape].filter(Boolean).join(' · ')}{s.pieces ? ` — ${s.pieces} pcs` : ''}{s.weight ? `, ${s.weight} ct` : ''}</li>)}
                    </ul>
                  </div>
                )}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">In stock ({p.inStock})</h3>
                  {p.pieces.length === 0 ? <p className="text-sm text-gray-400">No pieces in stock.</p> : (
                    <div className="rounded-xl border border-gray-100 overflow-hidden max-h-56 overflow-y-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50 sticky top-0"><tr className="text-left text-[11px] uppercase text-gray-500">
                          <th className="px-3 py-1.5">Barcode</th><th className="px-3 py-1.5 text-right">Gross</th><th className="px-3 py-1.5 text-right">Net</th><th className="px-3 py-1.5">Branch</th>
                        </tr></thead>
                        <tbody className="divide-y divide-gray-50">
                          {p.pieces.map((s) => (
                            <tr key={s.id}><td className="px-3 py-1.5 font-mono text-xs">{s.barcode}</td>
                              <td className="px-3 py-1.5 text-right">{s.grossWeight ?? '—'}{s.grossWeight ? ' g' : ''}</td>
                              <td className="px-3 py-1.5 text-right">{s.netWeight ?? '—'}{s.netWeight ? ' g' : ''}</td>
                              <td className="px-3 py-1.5 text-xs">{s.branch}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                {isAdmin && (
                  <button onClick={() => { onClose(); navigate('/masters/items/models'); }} className="flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline">
                    <ExternalLink className="w-4 h-4" /> Manage in Model Master
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
