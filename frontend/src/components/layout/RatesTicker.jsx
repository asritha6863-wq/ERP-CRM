import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, CalendarDays } from 'lucide-react';
import api from '../../services/api.js';
import { useGlobalFilter } from '../../context/GlobalFilterContext.jsx';

const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

/** Footer strip with today's metal rates (Master → Finance & Rates → Metal Rates, "shown in footer") */
export default function RatesTicker() {
  const { branchId } = useGlobalFilter();
  const [rates, setRates] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setBusy(true);
    api.get('/fin-masters/metal-rates/ticker', { params: { branchId: branchId || undefined } }).then((r) => setRates(r.data.data || [])).catch(() => setRates([])).finally(() => setBusy(false));
  }, [branchId]);
  useEffect(() => { load(); const t = setInterval(load, 5 * 60 * 1000); return () => clearInterval(t); }, [load]);
  if (!rates?.length) return null;
  return (
    <div className="no-print shrink-0 h-10 flex items-center gap-4 px-4 bg-white border-t border-gray-200 text-[11px] overflow-x-auto whitespace-nowrap">
      <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-gray-700"><span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" /> Live Rates</span>
      {rates.map((r) => (
        <span key={r.id} className="flex items-center gap-1.5"><span className="text-[10px] font-semibold uppercase text-gray-400">{r.metal} {r.purity}:</span><b className="font-mono text-gray-900">{inr(r.ratePerGram)}</b></span>
      ))}
      <span className="ml-auto flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-0.5 text-amber-700"><CalendarDays className="w-3.5 h-3.5" /> Bill date: <b>{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</b></span>
      <button onClick={load} disabled={busy} className="flex items-center gap-1 rounded-md border border-gray-200 px-2 py-0.5 font-semibold text-gray-600 hover:text-gray-900"><RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} /> Refresh</button>
    </div>
  );
}
