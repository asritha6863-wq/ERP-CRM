import { useState, useEffect, useCallback } from 'react';
import { Landmark, Search, Plus, Pencil, Trash2, X, Lock } from 'lucide-react';
import api from '../../services/api.js';
import { Alert, useFinanceMeta, INPUT, LABEL } from './financeUi.jsx';

const EMPTY = { name: '', code: '', group: '', gstin: '', state: '', pincode: '', address: '', isActive: true };

export default function ChartOfAccountsPage() {
  const meta = useFinanceMeta();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data } = await api.get('/finance/accounts', { params: { search: query || undefined, groups: group || undefined } });
      setRows(data || []);
    } catch (err) { setError(err.response?.data?.error || 'Could not load accounts'); } finally { setLoading(false); }
  }, [query, group]);
  useEffect(() => { load(); }, [load]);

  const remove = async (a) => {
    if (!window.confirm(`Delete account "${a.name}"?`)) return;
    try { await api.delete(`/finance/accounts/${a.id}`); load(); }
    catch (err) { setError(err.response?.data?.error || 'Could not delete'); }
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center"><Landmark className="w-5 h-5 text-white" /></div>
          <div>
            <h1>Chart of Accounts</h1>
            <p className="text-xs text-gray-500 mt-0.5">Ledgers used by vouchers, notes and reports</p>
          </div>
        </div>
        <button onClick={() => setEditing({ ...EMPTY })} className="flex items-center gap-2 h-10 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold">
          <Plus className="w-4 h-4" /> New Account
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-soft p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by account name or code…"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-gray-300" />
        </div>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group" className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm focus:outline-none">
          <option value="">All Groups</option>
          {meta.groups.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
        </select>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="bg-white rounded-2xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>
              <th className="text-left">Account</th><th className="text-left">Code</th><th className="text-left">Group</th>
              <th className="text-left">GSTIN</th><th className="text-left">State</th><th className="text-right">Entries</th>
              <th className="text-left">Status</th><th className="text-right">Actions</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} className="text-center !py-12 text-gray-400">{loading ? 'Loading…' : 'No accounts yet. Add partners, suppliers, customers, banks and expenses here.'}</td></tr>}
              {rows.map((a) => (
                <tr key={a.id} className={a.isActive ? '' : 'opacity-60'}>
                  <td className="font-medium text-gray-900">
                    {a.name}
                    {a.systemKey && <span className="ml-2 inline-flex items-center gap-1 rounded bg-gray-100 text-gray-600 px-1.5 py-0.5 text-[10px] font-bold"><Lock className="w-3 h-3" />SYSTEM</span>}
                  </td>
                  <td className="font-mono text-xs">{a.code || '—'}</td>
                  <td className="text-xs">{a.groupLabel}</td>
                  <td className="font-mono text-xs">{a.gstin || '—'}</td>
                  <td className="text-xs">{a.state || '—'}</td>
                  <td className="text-right">{a.entries}</td>
                  <td>{a.isActive ? <span className="text-xs font-semibold text-emerald-600">Active</span> : <span className="text-xs font-semibold text-gray-400">Inactive</span>}</td>
                  <td className="text-right whitespace-nowrap">
                    <button onClick={() => setEditing({ ...EMPTY, ...a, code: a.code || '', gstin: a.gstin || '', state: a.state || '', pincode: a.pincode || '', address: a.address || '' })}
                      title="Edit" className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50"><Pencil className="w-4 h-4" /></button>
                    {!a.systemKey && (
                      <button onClick={() => remove(a)} disabled={a.entries > 0} title={a.entries ? 'Used in entries; set it inactive instead' : 'Delete'}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400 disabled:cursor-not-allowed"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && <AccountDialog account={editing} meta={meta} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function AccountDialog({ account, meta, onClose, onSaved }) {
  const [f, setF] = useState(account);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const locked = !!account.systemKey || account.entries > 0;

  const save = async () => {
    if (!f.name.trim()) return setError('Account name is required');
    if (!f.group) return setError('Choose an account group');
    if (f.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(f.gstin)) return setError('GSTIN must be 15 characters, e.g. 32ABCDE1234F1Z5');
    if (f.pincode && !/^[1-9]\d{5}$/.test(f.pincode)) return setError('Pincode must be 6 digits');
    setSaving(true); setError('');
    const body = { name: f.name, code: f.code, group: f.group, gstin: f.gstin, state: f.state, pincode: f.pincode, address: f.address, isActive: f.isActive };
    try {
      if (account.id) await api.put(`/finance/accounts/${account.id}`, body); else await api.post('/finance/accounts', body);
      onSaved();
    } catch (err) { setError(err.response?.data?.error || 'Could not save'); setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3 className="text-base font-bold text-gray-900">{account.id ? 'Edit Account' : 'New Account'}</h3>
          <button onClick={onClose} className="p-1 rounded-full text-gray-400 hover:bg-gray-100" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-6 py-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {error && <div className="sm:col-span-2"><Alert>{error}</Alert></div>}
          <label className="sm:col-span-2"><span className={LABEL}>Account Name *</span>
            <input value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={100} className={INPUT} placeholder="e.g. Partner A Capital" autoFocus /></label>
          <label><span className={LABEL}>Group *</span>
            <select value={f.group} onChange={(e) => set('group', e.target.value)} disabled={locked} className={INPUT}
              title={locked ? 'The group cannot be changed for system accounts or accounts with entries' : undefined}>
              <option value="">Select group…</option>
              {meta.groups.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select></label>
          <label><span className={LABEL}>Code</span>
            <input value={f.code} onChange={(e) => set('code', e.target.value.toUpperCase())} maxLength={20} className={`${INPUT} uppercase placeholder:normal-case`} placeholder="Optional" /></label>
          <label><span className={LABEL}>GSTIN</span>
            <input value={f.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} className={`${INPUT} uppercase placeholder:normal-case`} placeholder="GST Number" /></label>
          <label><span className={LABEL}>State</span>
            <select value={f.state} onChange={(e) => set('state', e.target.value)} className={INPUT}>
              <option value="">—</option>
              {meta.states.map((s) => <option key={s} value={s}>{s}</option>)}
            </select></label>
          <label><span className={LABEL}>Pincode</span>
            <input value={f.pincode} onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" className={INPUT} /></label>
          <label className="flex items-center gap-2 self-end h-10 text-sm text-gray-700">
            <input type="checkbox" checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} className="w-4 h-4 accent-brand-600" /> Active
          </label>
          <label className="sm:col-span-2"><span className={LABEL}>Address</span>
            <textarea value={f.address} onChange={(e) => set('address', e.target.value)} rows={2} maxLength={300} className={`${INPUT} h-auto py-2 resize-none`} /></label>
        </div>
        <div className="flex justify-end gap-2 px-6 pb-5">
          <button onClick={onClose} className="px-4 h-10 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button onClick={save} disabled={saving} className="px-5 h-10 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-60">{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}
