import { useState, useEffect } from 'react';
import { Plus, Pencil, ToggleLeft, ToggleRight, Eye, EyeOff, ShieldCheck, Users, Settings2, User, X, Check, ArrowLeft, ArrowRight, Grid3x3, Briefcase, Landmark, Save } from 'lucide-react';
import useUsers from '../../hooks/useUsers.js';
import Pagination from '../../components/ui/Pagination.jsx';
import Button from '../../components/ui/Button.jsx';
import api from '../../services/api.js';
import { ACCESS_MODULES, ALL_ACCESS_IDS, DEFAULT_ACCESS_IDS, moduleIds, sectionIds } from '../../utils/accessMenu.js';

const ROLE_META = {
  ADMIN:   { label: 'Admin',   desc: 'Full access to everything including Masters and User Management', color: 'bg-purple-100 text-purple-700 border-purple-200', icon: ShieldCheck },
  MANAGER: { label: 'Manager', desc: 'Access to leads, reports and team management. No Masters.', color: 'bg-blue-100 text-blue-700 border-blue-200',   icon: Users },
  SALES:   { label: 'Sales',   desc: 'Basic access to leads and tasks only.',                          color: 'bg-teal-100 text-teal-700 border-teal-200',     icon: User },
};

const IN = 'w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 focus:bg-white transition';
const LB = 'block text-xs font-semibold text-gray-600 mb-1.5';

const HRMS = { designation: '', department: '', joiningDate: '', employmentType: '', pan: '', emergencyContact: '', address: '' };
const BANK = { accountName: '', accountNo: '', ifsc: '', bankName: '', upiId: '' };
const EMPTY = { name: '', email: '', password: '', role: 'SALES', branchId: '', branchIds: [], employeeCode: '', phone: '', dateOfBirth: '', customAccess: false, permissions: [], hrms: HRMS, bankDetails: BANK };
const EMPLOYMENT = { FULL_TIME: 'Full time', PART_TIME: 'Part time', CONTRACT: 'Contract', INTERN: 'Intern' };
const STEPS = [['General & Scope', User], ['Access Matrix', Grid3x3], ['HRMS Profile', Briefcase], ['Bank Settlement', Landmark]];

// ── small helpers ──────────────────────────────────────────────────────────────
function RolePicker({ value, onChange }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {Object.entries(ROLE_META).map(([key, m]) => {
        const Icon = m.icon;
        const active = value === key;
        return (
          <button key={key} type="button" onClick={() => onChange(key)} aria-pressed={active}
            className={`flex flex-col items-center gap-1.5 rounded-xl border-2 py-3 px-2 text-center transition-all ${active ? m.color + ' border-current' : 'border-gray-200 text-gray-500 hover:border-gray-300 bg-white'}`}>
            <Icon className="w-5 h-5" />
            <span className="text-xs font-bold">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const MODULE_HINT = {
  crm: 'Leads, customers, engagement, reports and CRM masters',
  catalog: 'Product catalogue and favourites',
  master: 'Product, item, purity, supplier and organisation masters',
  finance: 'Vouchers, reports, transactions and chart of accounts',
  inventory: 'Purchases, stock movements, old gold, job work and melting',
};

/** Tick state of a set of page ids: 'all' | 'some' | 'none' */
const stateOf = (ids, perms) => { const n = ids.filter((i) => perms.includes(i)).length; return n === 0 ? 'none' : n === ids.length ? 'all' : 'some'; };

/**
 * Access matrix: each module is None, Full, or Full Except (ticked pages are taken away).
 * It edits the same page-id list the backend checks.
 */
function AccessMatrix({ permissions, onChange }) {
  const [except, setExcept] = useState({}); // modules opened in Except mode with nothing removed yet
  const modeOf = (m) => { const st = stateOf(moduleIds(m), permissions); return st === 'none' ? 'none' : st === 'some' || except[m.id] ? 'except' : 'full'; };
  const setMode = (m, mode) => {
    const ids = moduleIds(m);
    const rest = permissions.filter((p) => !ids.includes(p));
    setExcept((x) => ({ ...x, [m.id]: mode === 'except' }));
    onChange(mode === 'none' ? rest : [...rest, ...ids]);
  };
  const flip = (ids, removed) => { const rest = permissions.filter((p) => !ids.includes(p)); onChange(removed ? [...rest, ...ids] : rest); };
  const known = permissions.filter((i) => ALL_ACCESS_IDS.includes(i));
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <div className="grid grid-cols-[1fr_repeat(3,5.5rem)] items-center bg-gray-50 border-b border-gray-200 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-gray-500">
        <span>Module <span className="normal-case font-medium text-gray-400">· {known.length} / {ALL_ACCESS_IDS.length} pages</span></span><span className="text-center">None</span><span className="text-center">Except</span><span className="text-center">Full</span>
      </div>
      <div className="divide-y divide-gray-100">
        {ACCESS_MODULES.map((m) => {
          const mode = modeOf(m);
          const ids = moduleIds(m);
          const n = ids.filter((i) => permissions.includes(i)).length;
          return (
            <div key={m.id}>
              <div className={`grid grid-cols-[1fr_repeat(3,5.5rem)] items-center px-3 py-2.5 ${mode !== 'none' ? 'bg-brand-50/40' : ''}`}>
                <span className="min-w-0"><span className="block text-sm font-bold text-gray-900">{m.label} {mode === 'except' && <span className="ml-1 text-[10px] font-semibold text-brand-600">{n} / {ids.length} pages</span>}</span><span className="block text-[11px] text-gray-400 truncate">{MODULE_HINT[m.id]}</span></span>
                {['none', 'except', 'full'].map((v) => (
                  <label key={v} className="flex justify-center cursor-pointer"><input type="radio" name={`mode-${m.id}`} checked={mode === v} onChange={() => setMode(m, v)} className="w-4 h-4 accent-brand-500" aria-label={`${m.label}: ${v}`} /></label>
                ))}
              </div>
              {mode === 'except' && (
                <div className="bg-gray-50/60 px-3 pb-3 pt-1 space-y-2">
                  <p className="text-[11px] text-gray-500">Tick the pages this user must <b>not</b> open.</p>
                  {m.sections.map((s) => {
                    const sids = sectionIds(s);
                    const removed = sids.filter((i) => !permissions.includes(i)).length;
                    return (
                      <div key={s.id} className="rounded-lg bg-white border border-gray-100 px-3 py-2">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input type="checkbox" className="w-4 h-4 accent-red-500" checked={removed === sids.length} ref={(el) => { if (el) el.indeterminate = removed > 0 && removed < sids.length; }} onChange={() => flip(sids, removed === sids.length)} />
                          <span className="text-xs font-semibold text-gray-800">{s.label}</span>
                          {s.children && <span className="ml-auto text-[10px] text-gray-400">{removed ? `${removed} removed` : 'all allowed'}</span>}
                        </label>
                        {s.children && (
                          <div className="mt-2 ml-6 grid grid-cols-2 gap-x-4 gap-y-1.5">
                            {s.children.map((x) => {
                              const off = !permissions.includes(x.id);
                              return <label key={x.id} className="flex items-center gap-2 cursor-pointer select-none"><input type="checkbox" className="w-3.5 h-3.5 accent-red-500" checked={off} onChange={() => flip([x.id], off)} /><span className={`text-xs ${off ? 'text-red-500 line-through' : 'text-gray-600'}`}>{x.label}</span></label>;
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Short summary for a user card: modules they can open */
const accessSummary = (perms) => ACCESS_MODULES.filter((m) => stateOf(moduleIds(m), perms) !== 'none').map((m) => m.label);

const Field = ({ label, required, hint, children, className = '' }) => (
  <label className={`block ${className}`}><span className={LB}>{label} {required && <span className="text-red-500">*</span>}</span>{children}{hint && <span className="block mt-1 text-[11px] text-gray-400">{hint}</span>}</label>
);

// ── User Setup wizard ──────────────────────────────────────────────────────────
function UserWizard({ mode, initial, branches, onClose, onSave }) {
  const [form, setForm] = useState(initial);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e })); setError(''); };
  const setIn = (group, k, upper) => (e) => { const v = upper ? e.target.value.toUpperCase() : e.target.value; setForm((f) => ({ ...f, [group]: { ...f[group], [k]: v } })); setError(''); };
  const roleMeta = ROLE_META[form.role];

  // Steps are checked in order; the server checks everything again
  const check = (s) => {
    if (s === 0) {
      if (!form.name.trim()) return 'Enter the full name';
      if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return 'Enter a valid email address';
      if (mode === 'create' && form.password.length < 6) return 'Password must be at least 6 characters';
      if (mode === 'edit' && form.password && form.password.length < 6) return 'Password must be at least 6 characters';
      if (form.phone && !/^\+?\d{10,15}$/.test(form.phone.replace(/[\s-]/g, ''))) return 'Phone must be 10 to 15 digits';
    }
    if (s === 2 && form.hrms.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(form.hrms.pan)) return 'PAN must be 10 characters like ABCDE1234F';
    if (s === 3) {
      const b = form.bankDetails;
      if (b.accountNo && !/^\d{6,18}$/.test(b.accountNo.replace(/\s/g, ''))) return 'Account number must be 6 to 18 digits';
      if (b.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(b.ifsc)) return 'IFSC must look like SBIN0001234';
      if (b.accountNo && !b.ifsc) return 'Enter the IFSC for the bank account';
    }
    return '';
  };
  const go = (to) => {
    for (let s = 0; s < to; s++) { const e = check(s); if (e) { setStep(s); return setError(e); } }
    setError(''); setStep(to);
  };
  const save = async () => {
    for (let s = 0; s < STEPS.length; s++) { const e = check(s); if (e) { setStep(s); return setError(e); } }
    setSaving(true); setError('');
    const { customAccess, ...payload } = form;
    payload.permissions = customAccess && payload.role !== 'ADMIN' ? form.permissions : null;
    payload.branchIds = form.branchIds.filter((b) => b !== form.branchId);
    if (mode === 'edit' && !payload.password) delete payload.password;
    try { await onSave(payload); } catch (err) { setError(err.response?.data?.error || 'Save failed'); setSaving(false); }
  };
  const toggleBranch = (id) => setForm((f) => ({ ...f, branchIds: f.branchIds.includes(id) ? f.branchIds.filter((b) => b !== id) : [...f.branchIds, id] }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[94vh] flex flex-col" role="dialog" aria-modal="true" aria-label="User setup">
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div className="flex items-center gap-3"><span className="w-11 h-11 rounded-xl bg-gray-900 text-white flex items-center justify-center"><Users className="w-5 h-5" /></span>
            <div><h2 className="text-lg font-bold text-gray-900">{mode === 'edit' ? `Edit ${initial.name}` : 'New User Setup'}</h2><p className="text-xs text-gray-500">Account, branch scope, module access, HR profile and salary bank</p></div></div>
          <button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button>
        </div>
        <div className="flex items-center gap-1 px-6 pb-3 border-b border-gray-100">
          {STEPS.map(([l, I], i) => (
            <button key={l} type="button" onClick={() => go(i)} className="flex-1 flex flex-col items-center gap-1" aria-current={step === i ? 'step' : undefined}>
              <span className={`w-9 h-9 rounded-full flex items-center justify-center border ${step === i ? 'bg-gray-900 text-white border-gray-900' : i < step ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-white text-gray-400 border-gray-200'}`}>{i < step ? <Check className="w-4 h-4" /> : <I className="w-4 h-4" />}</span>
              <span className={`text-[10px] font-bold uppercase tracking-wide ${step === i ? 'text-gray-900' : i < step ? 'text-emerald-600' : 'text-gray-400'}`}>{i + 1}. {l}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && <div className="bg-red-50 text-red-600 text-sm rounded-lg px-4 py-3 border border-red-200" role="alert">{error}</div>}

          {step === 0 && <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Full Name" required><input value={form.name} onChange={set('name')} className={IN} placeholder="e.g. Riya Sharma" /></Field>
              <Field label="Employee Code"><input value={form.employeeCode} onChange={(e) => set('employeeCode')(e.target.value.toUpperCase())} className={`${IN} font-mono`} placeholder="e.g. EMP0042" /></Field>
              <Field label="Email Address" required><input type="email" value={form.email} onChange={set('email')} className={IN} placeholder="riya@yourstore.com" /></Field>
              <Field label="Mobile Number"><input value={form.phone} onChange={set('phone')} inputMode="tel" className={IN} placeholder="+91 98765 43210" /></Field>
              <Field label={<>Password {mode === 'edit' ? <span className="font-normal text-gray-400">(leave blank to keep)</span> : <span className="text-red-500">*</span>}</>}>
                <div className="relative"><input type={showPw ? 'text' : 'password'} value={form.password} onChange={set('password')} className={IN + ' pr-10'} placeholder="Min 6 characters" autoComplete="new-password" />
                  <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">{showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></div>
              </Field>
              <Field label="Date of Birth"><input type="date" value={form.dateOfBirth} onChange={set('dateOfBirth')} className={IN} /></Field>
            </div>
            <div><span className={LB}>Role</span><RolePicker value={form.role} onChange={(r) => setForm((f) => ({ ...f, role: r }))} />
              <div className={`mt-2 rounded-lg px-3 py-2 text-xs border ${roleMeta.color}`}><strong>{roleMeta.label}:</strong> {roleMeta.desc}</div></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Home Branch" hint="Default branch for the user's work"><select value={form.branchId} onChange={set('branchId')} className={IN}><option value="">— None —</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
              <div><span className={LB}>Also works in <span className="font-normal text-gray-400">({form.branchIds.filter((b) => b !== form.branchId).length} selected)</span></span>
                <div className="max-h-32 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-50">
                  {branches.filter((b) => b.id !== form.branchId).map((b) => <label key={b.id} className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer"><input type="checkbox" className="accent-brand-500" checked={form.branchIds.includes(b.id)} onChange={() => toggleBranch(b.id)} /> {b.name}</label>)}
                  {branches.length < 2 && <p className="px-3 py-2 text-xs text-gray-400">No other branches</p>}
                </div></div>
            </div>
          </>}

          {step === 1 && (form.role === 'ADMIN' ? (
            <div className="rounded-xl border border-purple-200 bg-purple-50 p-4 text-sm text-purple-800"><ShieldCheck className="inline w-4 h-4 mr-1" /> Admins can open every module and page. Choose Manager or Sales in step 1 to limit access.</div>
          ) : <>
            <label className="flex items-center justify-between gap-3 cursor-pointer p-3 rounded-xl border border-gray-200 hover:bg-gray-50">
              <div><p className="text-sm font-semibold text-gray-800">Custom module &amp; page access</p>
                <p className="text-xs text-gray-400">{form.customAccess ? 'Only the modules and pages allowed below are visible.' : 'Role defaults: CRM (without its masters) and the Catalog.'}</p></div>
              <input type="checkbox" className="sr-only" checked={form.customAccess} onChange={() => setForm((f) => ({ ...f, customAccess: !f.customAccess, permissions: !f.customAccess && !f.permissions.length ? [...DEFAULT_ACCESS_IDS] : f.permissions }))} />
              <span className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${form.customAccess ? 'bg-brand-500' : 'bg-gray-200'}`}><span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${form.customAccess ? 'translate-x-5' : ''}`} /></span>
            </label>
            {form.customAccess && <>
              <div className="flex justify-end gap-3 text-xs"><button type="button" className="text-brand-600 font-medium hover:underline" onClick={() => setForm((f) => ({ ...f, permissions: [...ALL_ACCESS_IDS] }))}>Full on all</button><button type="button" className="text-gray-400 hover:underline" onClick={() => setForm((f) => ({ ...f, permissions: [] }))}>None on all</button></div>
              <AccessMatrix permissions={form.permissions} onChange={(p) => setForm((f) => ({ ...f, permissions: p }))} />
            </>}
          </>)}

          {step === 2 && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Designation"><input value={form.hrms.designation} onChange={setIn('hrms', 'designation')} className={IN} placeholder="e.g. Sales Executive" /></Field>
            <Field label="Department"><input value={form.hrms.department} onChange={setIn('hrms', 'department')} className={IN} placeholder="e.g. Retail Sales" /></Field>
            <Field label="Joining Date"><input type="date" value={form.hrms.joiningDate} onChange={setIn('hrms', 'joiningDate')} className={IN} /></Field>
            <Field label="Employment Type"><select value={form.hrms.employmentType} onChange={setIn('hrms', 'employmentType')} className={IN}><option value="">Select</option>{Object.entries(EMPLOYMENT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="PAN"><input value={form.hrms.pan} onChange={setIn('hrms', 'pan', true)} maxLength={10} className={`${IN} font-mono`} placeholder="ABCDE1234F" /></Field>
            <Field label="Emergency Contact"><input value={form.hrms.emergencyContact} onChange={setIn('hrms', 'emergencyContact')} className={IN} placeholder="Name and phone" /></Field>
            <Field label="Residential Address" className="sm:col-span-2"><textarea value={form.hrms.address} onChange={setIn('hrms', 'address')} rows={2} className={`${IN} resize-none`} /></Field>
          </div>}

          {step === 3 && <>
            <p className="text-xs text-gray-500">Salary and incentive payouts go to this account. Lists show only the last 4 digits.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Account Holder Name"><input value={form.bankDetails.accountName} onChange={setIn('bankDetails', 'accountName')} className={IN} placeholder="As per bank records" /></Field>
              <Field label="Bank Name"><input value={form.bankDetails.bankName} onChange={setIn('bankDetails', 'bankName')} className={IN} placeholder="e.g. State Bank of India" /></Field>
              <Field label="Account Number"><input value={form.bankDetails.accountNo} onChange={setIn('bankDetails', 'accountNo')} inputMode="numeric" className={`${IN} font-mono`} placeholder="6 to 18 digits" autoComplete="off" /></Field>
              <Field label="IFSC"><input value={form.bankDetails.ifsc} onChange={setIn('bankDetails', 'ifsc', true)} maxLength={11} className={`${IN} font-mono`} placeholder="SBIN0001234" /></Field>
              <Field label="UPI ID (optional)" className="sm:col-span-2"><input value={form.bankDetails.upiId} onChange={setIn('bankDetails', 'upiId')} className={IN} placeholder="name@bank" /></Field>
            </div>
          </>}
        </div>

        <div className="flex items-center justify-between gap-2 px-6 py-3 border-t border-gray-100">
          <button type="button" onClick={() => go(step - 1)} disabled={step === 0} className="flex items-center gap-1 h-10 px-4 rounded-lg border border-gray-200 text-sm disabled:opacity-40"><ArrowLeft className="w-4 h-4" /> Back</button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg text-sm text-gray-600">Cancel</button>
            {(mode === 'edit' || step === STEPS.length - 1) && <button type="button" onClick={save} disabled={saving} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold uppercase disabled:opacity-60"><Save className="w-4 h-4" /> {saving ? 'Saving…' : mode === 'edit' ? 'Save Changes' : 'Create User'}</button>}
            {step < STEPS.length - 1 && <button type="button" onClick={() => go(step + 1)} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-gray-900 text-white text-xs font-bold uppercase">Next <ArrowRight className="w-4 h-4" /></button>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main screen ────────────────────────────────────────────────────────────────
export default function UsersScreen() {
  const { data, total, pages, page, setPage, search, setSearch, loading, error, create, update, toggle, limit } = useUsers();
  const [branches, setBranches] = useState([]);
  const [wizard, setWizard] = useState(null); // null | { mode: 'create'|'edit', user?, initial }
  const [openError, setOpenError] = useState('');

  useEffect(() => {
    api.get('/masters/branches', { params: { limit: 100 } }).then((r) => setBranches(r.data.data || [])).catch(() => {});
  }, []);

  const openCreate = () => setWizard({ mode: 'create', initial: EMPTY });
  // The full record has the unmasked bank account, so load it rather than using the list row
  const openEdit = async (row) => {
    setOpenError('');
    try {
      const { data: u } = await api.get(`/users/${row.id}`);
      setWizard({ mode: 'edit', user: u, initial: {
        name: u.name, email: u.email, password: '', role: u.role, branchId: u.branchId || '', branchIds: Array.isArray(u.branchIds) ? u.branchIds : [],
        employeeCode: u.employeeCode || '', phone: u.phone || '', dateOfBirth: u.dateOfBirth ? u.dateOfBirth.slice(0, 10) : '',
        customAccess: Array.isArray(u.permissions), permissions: Array.isArray(u.permissions) ? u.permissions : [],
        hrms: { ...HRMS, ...Object.fromEntries(Object.entries(u.hrms || {}).map(([k, v]) => [k, v ?? ''])) },
        bankDetails: { ...BANK, ...Object.fromEntries(Object.entries(u.bankDetails || {}).map(([k, v]) => [k, v ?? ''])) },
      } });
    } catch (e) { setOpenError(e.response?.data?.error || 'Could not open the user'); }
  };
  const handleSave = async (payload) => {
    if (wizard.mode === 'edit') await update(wizard.user.id, payload); else await create(payload);
    setWizard(null);
  };

  return (
    <div className="space-y-5">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">User Management</h1>
          <p className="text-sm text-gray-500 mt-0.5">Create staff accounts and control what each person can access.</p>
        </div>
        <Button icon={Plus} onClick={openCreate}>Add User</Button>
      </div>

      {/* Search */}
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, email or employee code…" aria-label="Search users"
        className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />

      {(error || openError) && <div className="bg-red-50 text-red-600 text-sm rounded-lg px-4 py-3 border border-red-200">{error || openError}</div>}

      {/* User cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => <div key={i} className="h-32 rounded-2xl bg-gray-100 animate-pulse" />)}
        </div>
      ) : data.length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">No users found</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.map((u) => {
            const rm = ROLE_META[u.role] || ROLE_META.SALES;
            const Icon = rm.icon;
            const permsCount = Array.isArray(u.permissions) ? u.permissions.length : null;
            const extra = Array.isArray(u.branchIds) ? u.branchIds.length : 0;
            return (
              <div key={u.id} className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col gap-3 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-bold text-sm ${rm.color}`}>{u.name[0]?.toUpperCase()}</div>
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 truncate">{u.name} {u.employeeCode && <span className="ml-1 font-mono text-[10px] text-gray-400">{u.employeeCode}</span>}</p>
                      <p className="text-xs text-gray-400 truncate">{u.hrms?.designation ? `${u.hrms.designation} · ` : ''}{u.email}</p>
                    </div>
                  </div>
                  <span className={`shrink-0 flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full border ${rm.color}`}><Icon className="w-3 h-3" /> {rm.label}</span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-gray-500">
                  {u.branch?.name && <span className="flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-md px-2 py-0.5"><Settings2 className="w-3 h-3" /> {u.branch.name}{extra ? ` +${extra}` : ''}</span>}
                  {permsCount !== null ? (
                    <span className="flex items-center gap-1 bg-brand-50 border border-brand-200 text-brand-600 rounded-md px-2 py-0.5" title={`${permsCount} pages`}>{accessSummary(u.permissions).join(' · ') || 'No modules'}</span>
                  ) : (
                    <span className="flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-md px-2 py-0.5">{u.role === 'ADMIN' ? 'Full access' : 'CRM · Catalog (default)'}</span>
                  )}
                  {u.bankDetails?.accountNo && <span className="flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-md px-2 py-0.5 font-mono"><Landmark className="w-3 h-3" /> {u.bankDetails.accountNo.slice(-6)}</span>}
                  <span className={`flex items-center gap-1 rounded-md px-2 py-0.5 border ${u.isActive ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-gray-50 text-gray-400 border-gray-200'}`}>{u.isActive ? '● Active' : '○ Inactive'}</span>
                </div>
                <div className="flex gap-2 mt-auto pt-1 border-t border-gray-100">
                  <button onClick={() => openEdit(u)} className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium text-gray-600 hover:bg-brand-50 hover:text-brand-600 border border-gray-200 transition"><Pencil className="w-3.5 h-3.5" /> Edit</button>
                  <button onClick={() => toggle(u.id)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium border transition ${u.isActive ? 'text-red-500 border-red-200 hover:bg-red-50' : 'text-emerald-600 border-emerald-200 hover:bg-emerald-50'}`}>
                    {u.isActive ? <><ToggleRight className="w-3.5 h-3.5" /> Deactivate</> : <><ToggleLeft className="w-3.5 h-3.5" /> Activate</>}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Pagination page={page} pages={pages} total={total} limit={limit} onPage={setPage} />

      {wizard && <UserWizard mode={wizard.mode} initial={wizard.initial} branches={branches} onClose={() => setWizard(null)} onSave={handleSave} />}
    </div>
  );
}
