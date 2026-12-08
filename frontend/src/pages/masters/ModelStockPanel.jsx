import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Boxes } from 'lucide-react';
import api from '../../services/api.js';

const STATUS = {
  IN_STOCK: ['In Stock', 'bg-emerald-50 text-emerald-700'],
  RESERVED: ['Reserved', 'bg-amber-50 text-amber-700'],
  SOLD:     ['Sold', 'bg-gray-100 text-gray-600'],
};
const INPUT = 'h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100';
const g = (v) => (v === null || v === undefined ? '—' : `${(+v).toFixed(3)} g`);

/** Stock pieces of one model: add pieces, change status / branch, remove unsold pieces. */
export default function ModelStockPanel({ modelId, branches, labs = [], defaultBranchId, onChanged }) {
  const [pieces, setPieces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');
  const [notice, setNotice] = useState('');
  const [add, setAdd]       = useState({ qty: '1', branchId: defaultBranchId || '', grossWeight: '', netWeight: '', barcode: '', labId: '', certificateNo: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setPieces((await api.get(`/design-models/${modelId}/stock`)).data); }
    catch (err) { setError(err.response?.data?.error || 'Could not load stock'); }
    finally { setLoading(false); }
  }, [modelId]);
  useEffect(() => { load(); }, [load]);

  const changed = () => { load(); onChanged?.(); };

  const addPieces = async () => {
    const qty = Number(add.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 500) return setError('Quantity must be a whole number from 1 to 500');
    if (add.grossWeight !== '' && add.netWeight !== '' && +add.netWeight > +add.grossWeight) return setError('Net weight cannot be more than gross weight');
    if (add.certificateNo.trim() && !add.labId) return setError('Choose the lab for the certificate number');
    setSaving(true); setError(''); setNotice('');
    try {
      const piece = { branchId: add.branchId || null, grossWeight: add.grossWeight, netWeight: add.netWeight, labId: add.labId || null };
      // A certificate number belongs to one piece, so it is only sent when adding a single piece
      const list = qty === 1 ? [{ ...piece, barcode: add.barcode.trim(), certificateNo: add.certificateNo.trim() }] : Array.from({ length: qty }, () => ({ ...piece }));
      const { data } = await api.post(`/design-models/${modelId}/stock`, { pieces: list });
      setNotice(`${data.added} piece${data.added === 1 ? '' : 's'} added: ${data.barcodes.slice(0, 3).join(', ')}${data.barcodes.length > 3 ? '…' : ''}`);
      setAdd((a) => ({ ...a, qty: '1', barcode: '', certificateNo: '' }));
      changed();
    } catch (err) { setError(err.response?.data?.error || 'Could not add stock'); } finally { setSaving(false); }
  };

  const patch = async (p, data) => {
    setError('');
    try { await api.patch(`/design-models/${modelId}/stock/${p.id}`, data); changed(); }
    catch (err) { setError(err.response?.data?.error || 'Could not update the piece'); }
  };

  const remove = async (p) => {
    if (!window.confirm(`Remove piece ${p.barcode}? This cannot be undone.`)) return;
    setError('');
    try { await api.delete(`/design-models/${modelId}/stock/${p.id}`); changed(); }
    catch (err) { setError(err.response?.data?.error || 'Could not remove the piece'); }
  };

  const counts = Object.fromEntries(Object.keys(STATUS).map((s) => [s, pieces.filter((p) => p.status === s).length]));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-800"><Boxes className="w-4 h-4 text-gray-400" /> Stock pieces</h3>
        <div className="flex gap-1.5 text-[11px] font-semibold">
          {Object.entries(STATUS).map(([k, [l, c]]) => <span key={k} className={`rounded-full px-2.5 py-0.5 ${c}`}>{counts[k]} {l}</span>)}
        </div>
      </div>

      {/* Add pieces */}
      <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 grid grid-cols-2 sm:grid-cols-[4.5rem_1.4fr_1fr_1fr_1.3fr_auto] gap-2 items-end">
        <label className="text-[11px] font-bold uppercase text-gray-500">Qty
          <input value={add.qty} onChange={(e) => setAdd((a) => ({ ...a, qty: e.target.value.replace(/\D/g, '').slice(0, 3) }))} inputMode="numeric" className={`${INPUT} w-full mt-1`} />
        </label>
        <label className="text-[11px] font-bold uppercase text-gray-500">Branch
          <select value={add.branchId} onChange={(e) => setAdd((a) => ({ ...a, branchId: e.target.value }))} className={`${INPUT} w-full mt-1`}>
            <option value="">No branch</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="text-[11px] font-bold uppercase text-gray-500">Gross wt (g)
          <input type="number" min="0" step="0.001" value={add.grossWeight} onChange={(e) => setAdd((a) => ({ ...a, grossWeight: e.target.value }))} className={`${INPUT} w-full mt-1`} />
        </label>
        <label className="text-[11px] font-bold uppercase text-gray-500">Net wt (g)
          <input type="number" min="0" step="0.001" value={add.netWeight} onChange={(e) => setAdd((a) => ({ ...a, netWeight: e.target.value }))} className={`${INPUT} w-full mt-1`} />
        </label>
        <label className="text-[11px] font-bold uppercase text-gray-500">Barcode
          <input value={add.barcode} onChange={(e) => setAdd((a) => ({ ...a, barcode: e.target.value.toUpperCase() }))} disabled={add.qty !== '1'}
            placeholder={add.qty === '1' ? 'Auto if empty' : 'Auto for several'} maxLength={40} className={`${INPUT} w-full mt-1 disabled:bg-gray-100`} />
        </label>
        <button onClick={addPieces} disabled={saving}
          className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1 h-10 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold uppercase disabled:opacity-60">
          <Plus className="w-4 h-4" /> {saving ? 'Adding…' : 'Add'}
        </button>
        <label className="col-span-2 sm:col-span-2 text-[11px] font-bold uppercase text-gray-500">Lab (certificate)
          <select value={add.labId} onChange={(e) => setAdd((a) => ({ ...a, labId: e.target.value }))} className={`${INPUT} w-full mt-1`}>
            <option value="">{labs.length ? 'No certificate' : 'No labs in Lab Master'}</option>
            {labs.filter((l) => l.isActive !== false).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="col-span-2 sm:col-span-2 text-[11px] font-bold uppercase text-gray-500">Certificate No.
          <input value={add.certificateNo} onChange={(e) => setAdd((a) => ({ ...a, certificateNo: e.target.value }))} disabled={add.qty !== '1' || !add.labId}
            placeholder={add.qty !== '1' ? 'One piece at a time' : add.labId ? 'e.g. LG12345678' : 'Choose a lab first'} maxLength={60} className={`${INPUT} w-full mt-1 disabled:bg-gray-100`} />
        </label>
      </div>

      {error  && <p className="text-xs text-red-600">{error}</p>}
      {notice && <p className="text-xs text-emerald-700">{notice}</p>}

      {loading ? <p className="py-4 text-center text-sm text-gray-400">Loading…</p> : pieces.length === 0 ? (
        <p className="py-4 text-center text-sm text-gray-400">No stock pieces yet.</p>
      ) : (
        <div className="rounded-xl border border-gray-100 overflow-hidden">
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 sticky top-0">
                <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500">
                  <th className="px-3 py-2">Barcode</th><th className="px-3 py-2">Branch</th><th className="px-3 py-2">Lab</th><th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">Net</th><th className="px-3 py-2">Status</th><th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {pieces.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">{p.barcode}</td>
                    <td className="px-3 py-2">
                      <select value={p.branchId || ''} onChange={(e) => patch(p, { branchId: e.target.value })} className="h-8 max-w-[11rem] rounded-md border border-gray-200 bg-white px-2 text-xs" aria-label={`Branch of ${p.barcode}`}>
                        <option value="">No branch</option>
                        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      {p.lab ? <span className="font-semibold text-indigo-700">{p.lab.name}</span> : <span className="text-gray-300">—</span>}
                      {p.certificateNo && <span className="block font-mono text-[10px] text-gray-500">{p.certificateNo}</span>}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs whitespace-nowrap">{g(p.grossWeight)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs whitespace-nowrap">{g(p.netWeight)}</td>
                    <td className="px-3 py-2">
                      <select value={p.status} onChange={(e) => patch(p, { status: e.target.value })}
                        className={`h-8 rounded-md border-0 px-2 text-xs font-semibold ${STATUS[p.status][1]}`} aria-label={`Status of ${p.barcode}`}>
                        {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {p.status !== 'SOLD' && (
                        <button onClick={() => remove(p)} title="Remove piece" className="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
