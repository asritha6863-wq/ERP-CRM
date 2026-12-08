import { useState, useEffect } from 'react';
import { Plus, List, Maximize2, Minimize2, Calendar, X } from 'lucide-react';
import api from '../../services/api.js';
import useOpenOnNew from '../../hooks/useOpenOnNew.js';

export const INPUT = 'w-full h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 disabled:bg-gray-50 disabled:text-gray-400';
export const LABEL = 'block mb-1.5 text-xs font-medium text-gray-600';

export const today = () => new Date().toLocaleDateString('en-CA');
export const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fmtDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB') : '—');

// Round to paise the same way the server does (half up), for display while typing
export const paise = (v) => {
  const s = String(v ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return 0;
  const [w, f = ''] = s.split('.');
  const three = (f + '000').slice(0, 3);
  return Number(w) * 100 + Number(three.slice(0, 2)) + (Number(three[2]) >= 5 ? 1 : 0);
};

// Quantity in thousandths, matching the server's rounding
export const milli = (v) => {
  const s = String(v ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return 0;
  const [w, f = ''] = s.split('.');
  const four = (f + '0000').slice(0, 4);
  return Number(w) * 1000 + Number(four.slice(0, 3)) + (Number(four[3]) >= 5 ? 1 : 0);
};
export const roundDiv = (a, b) => Math.floor((a * 2 + b) / (b * 2)); // half up for non-negative integers
/** Branches and finance settings (company state, states, account groups), loaded once per screen */
export function useFinanceMeta() {
  const [meta, setMeta] = useState({ companyState: 'KERALA', states: [], groups: [], tdsSections: [], branches: [] });
  useEffect(() => {
    Promise.all([
      api.get('/finance/meta').then((r) => r.data).catch(() => ({})),
      api.get('/masters/branches', { params: { limit: 100 } }).then((r) => r.data.data || []).catch(() => []),
    ]).then(([m, branches]) => setMeta((s) => ({ ...s, ...m, branches })));
  }, []);
  return meta;
}

/** Accounts for pickers; groups = comma list of FinanceGroup values (empty = all) */
export function useAccounts(groups = '', reloadKey = 0) {
  const [accounts, setAccounts] = useState([]);
  useEffect(() => {
    api.get('/finance/accounts', { params: { active: 'true', groups: groups || undefined } })
      .then((r) => setAccounts(r.data || [])).catch(() => setAccounts([]));
  }, [groups, reloadKey]);
  return accounts;
}

export function useFullscreen() {
  const [on, setOn] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {});
  return [on, toggle];
}

/** Page header: icon, title, badge, subtitle; counter, branch picker, New / History switch, full screen */
export function FinanceHeader({ icon: Icon, title, badge, subtitle, counterLabel, counter, branches, branchId, onBranch, branchPlaceholder = 'Select Branch', mode, onMode, newLabel }) {
  const [full, toggleFull] = useFullscreen();
  useOpenOnNew(() => onMode('new'));
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-white" /></div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1>{title}</h1>
            <span className="text-[10px] font-bold tracking-wider uppercase text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-md">{badge}</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-1.5">
          <div className="text-right">
            <p className="text-[9px] font-bold uppercase tracking-wider text-gray-400 leading-none">{counterLabel}</p>
            <p className="text-sm font-bold text-gray-900 leading-tight">{counter}</p>
          </div>
          <span className="w-7 h-7 rounded-lg bg-gray-50 flex items-center justify-center"><Icon className="w-3.5 h-3.5 text-gray-500" /></span>
        </div>
        <select value={branchId} onChange={(e) => onBranch(e.target.value)} aria-label="Branch"
          className="h-10 max-w-[16rem] rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold uppercase text-gray-700 focus:outline-none">
          <option value="">{branchPlaceholder}</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <div className="flex rounded-xl border border-gray-200 bg-gray-50 p-1">
          {[['new', newLabel, Plus], ['history', 'History', List]].map(([m, l, I]) => (
            <button key={m} onClick={() => onMode(m)} aria-pressed={mode === m}
              className={`flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold ${mode === m ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>
              <I className="w-3.5 h-3.5" /> {l}
            </button>
          ))}
        </div>
        <button onClick={toggleFull} title={full ? 'Exit full screen' : 'Full screen'}
          className="w-10 h-10 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900">
          {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

export function DateRange({ from, to, onChange }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 h-10">
      <Calendar className="w-4 h-4 text-gray-400 shrink-0" />
      <input type="date" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} className="text-xs bg-transparent focus:outline-none" aria-label="From date" />
      <span className="text-xs text-gray-400">to</span>
      <input type="date" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} className="text-xs bg-transparent focus:outline-none" aria-label="To date" />
    </div>
  );
}

export const Alert = ({ tone = 'red', children }) => (
  <div className={`rounded-xl border text-sm px-4 py-2.5 ${tone === 'red' ? 'border-red-200 bg-red-50 text-red-700' : tone === 'green' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>{children}</div>
);

/** Cancel-with-reason dialog for a posted voucher */
export function CancelDialog({ voucher, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (reason.trim().length < 3) return setError('Enter a reason for cancelling');
    setBusy(true); setError('');
    try { await api.post(`/finance/vouchers/${voucher.id}/cancel`, { reason: reason.trim() }); onDone(); }
    catch (err) { setError(err.response?.data?.error || 'Could not cancel'); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3 className="text-base font-bold text-gray-900">Cancel {voucher.voucherNo}?</h3>
          <button onClick={onClose} className="p-1 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-6 py-4 space-y-3">
          <p className="text-sm text-gray-500">Posted entries are not deleted. The voucher stays in history, marked cancelled, and is left out of totals.</p>
          {error && <Alert>{error}</Alert>}
          <label className="block">
            <span className={LABEL}>Reason *</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} className={`${INPUT} h-auto py-2 resize-none`} placeholder="e.g. Entered twice" autoFocus />
          </label>
        </div>
        <div className="flex justify-end gap-2 px-6 pb-5">
          <button onClick={onClose} className="px-4 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Keep</button>
          <button onClick={submit} disabled={busy} className="px-5 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-60">{busy ? 'Cancelling…' : 'Cancel voucher'}</button>
        </div>
      </div>
    </div>
  );
}
