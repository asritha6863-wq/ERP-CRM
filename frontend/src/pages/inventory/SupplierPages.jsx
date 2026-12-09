import { useState, useEffect, useCallback } from 'react';
import {
  Users, Layers, Plus, Search, Maximize2, Minimize2, RefreshCw, Pencil, Trash2, UserPlus, X, ChevronRight, ChevronLeft, Check,
  User, MapPin, Landmark, Upload, ShieldCheck, Download, FileText, BadgeCheck,
} from 'lucide-react';
import api from '../../services/api.js';
import Pagination from '../../components/ui/Pagination.jsx';
import { Alert, useFinanceMeta, useFullscreen } from '../finance/financeUi.jsx';

const errText = (e, f) => e.response?.data?.error || f;
const IN = 'w-full h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 disabled:bg-gray-50';
const LB = 'block mb-1.5 text-xs font-medium text-gray-600';
const CHIP = { PENDING: 'bg-amber-50 text-amber-700 border-amber-200', VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200', APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200', REJECTED: 'bg-red-50 text-red-600 border-red-200' };
const Chip = ({ s }) => <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${CHIP[s] || 'bg-gray-50 text-gray-500 border-gray-200'}`}>{s}</span>;
const DOC_KINDS = [['GST_CERTIFICATE', 'GST Certificate'], ['PAN_CARD', 'PAN Card'], ['CANCELLED_CHEQUE', 'Cancelled Cheque'], ['MSME_CERTIFICATE', 'MSME / Udyam Certificate'], ['OTHER', 'Other']];
const kindLabel = (k) => DOC_KINDS.find(([v]) => v === k)?.[1] || k;

function PageHeader({ icon: Icon, title, subtitle, stat, onRefresh, actionLabel, onAction }) {
  const [full, toggleFull] = useFullscreen();
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-white" /></div>
        <div><h1>{title}</h1><p className="text-xs text-gray-500 mt-0.5">{subtitle}</p></div>
      </div>
      <div className="flex items-center gap-2">
        {stat}
        {onRefresh && <button onClick={onRefresh} title="Refresh" className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><RefreshCw className="w-4 h-4" /></button>}
        <button onClick={toggleFull} title={full ? 'Exit full screen' : 'Full screen'} className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900">
          {full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        <button onClick={onAction} className="flex items-center gap-2 h-10 px-5 rounded-full bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide"><Plus className="w-4 h-4" /> {actionLabel}</button>
      </div>
    </div>
  );
}

function useGroups(reload) {
  const [groups, setGroups] = useState([]);
  useEffect(() => { api.get('/inventory/supplier-groups').then((r) => setGroups(r.data.data || [])).catch(() => setGroups([])); }, [reload]);
  return groups;
}
function useStaff() {
  const [staff, setStaff] = useState([]);
  useEffect(() => { api.get('/users/staff').then((r) => setStaff((r.data.data || []).filter((u) => u.isActive !== false))).catch(() => setStaff([])); }, []);
  return staff;
}

// ── Suppliers ────────────────────────────────────────────

export function SuppliersPage() {
  const [view, setView] = useState('all');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | supplier
  const [assigning, setAssigning] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState('');
  const staff = useStaff();
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    api.get('/inventory/suppliers', { params: { view, search: search || undefined, page } })
      .then((r) => setData(r.data)).catch((e) => { setError(errText(e, 'Could not load suppliers')); setData({ data: [], total: 0, all: 0, pages: 1 }); });
  }, [view, search, page, reload]);
  const again = () => setReload((n) => n + 1);
  const rows = data?.data || [];

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHeader icon={Users} title="Suppliers" subtitle="Managed supply chain and vendor compliance onboarding" onRefresh={again}
        actionLabel="Onboard Supplier" onAction={() => setEditing('new')}
        stat={<div className="hidden sm:flex items-center gap-3 h-12 px-4 rounded-2xl bg-white border border-gray-200">
          <span className="text-right"><span className="block text-[9px] font-bold uppercase tracking-wider text-gray-400">Total Suppliers</span><span className="block text-base font-bold font-mono text-gray-900 leading-tight">{data?.all ?? '…'}</span></span>
          <Users className="w-5 h-5 text-gray-400" /></div>} />

      <div className="bg-white rounded-2xl shadow-soft p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[14rem] max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vendor, contact, PAN or GST…" className={`${IN} pl-9 rounded-full`} aria-label="Search suppliers" />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {[['all', 'All'], ['head', 'Head Offices'], ['branch', 'Branch Offices'], ['msme', 'MSME Registered']].map(([v, l]) => (
            <button key={v} onClick={() => { setView(v); setPage(1); }} aria-pressed={view === v}
              className={`h-8 px-3.5 rounded-full text-xs font-semibold ${view === v ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:text-gray-900'}`}>{l}</button>
          ))}
        </div>
        <span className="ml-auto text-xs text-gray-500">Showing <b className="text-gray-900">{data?.total ?? '…'}</b> suppliers</span>
      </div>

      {error && <Alert>{error}</Alert>}
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100">
            <tr className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
              {['Supplier & Contact', 'PAN / GST', 'Location', 'KYC Status', 'Approval', 'Assigned To'].map((h) => <th key={h} className="px-4 py-3 text-left whitespace-nowrap">{h}</th>)}
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-gray-400">Loading…</td></tr>}
            {data && !rows.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-gray-400">{search || view !== 'all' ? 'No suppliers match.' : 'No suppliers yet. Onboard your first supplier.'}</td></tr>}
            {rows.map((s) => (
              <tr key={s.id} className={`border-b border-gray-50 hover:bg-gray-50/60 ${s.isActive ? '' : 'opacity-60'}`}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button onClick={() => setEditing(s)} className="text-sm font-semibold text-gray-900 hover:text-brand-600 text-left">{s.name}</button>
                    {s.group && <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-700">{s.group}</span>}
                    {s.isBranchOffice && <span className="rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-700">Branch of {s.parentSupplier}</span>}
                    {!s.isActive && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-gray-500">Inactive</span>}
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-400"><User className="w-3 h-3" /> {s.contactPerson || s.phone ? [s.contactPerson, s.phone].filter(Boolean).join(' · ') : 'No contact'}</p>
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-gray-700 whitespace-nowrap">
                  <span className="block"><span className="text-gray-400">GST:</span> {s.gstin || '—'}</span>
                  <span className="block"><span className="text-gray-400">PAN:</span> {s.pan || '—'}</span>
                </td>
                <td className="px-4 py-3 max-w-[16rem]">
                  <p className="text-xs text-gray-800 truncate" title={s.address || ''}>{s.address || '—'}</p>
                  <p className="text-[11px] text-gray-400 truncate">{[s.city, s.state && s.state[0] + s.state.slice(1).toLowerCase()].filter(Boolean).join(', ')}</p>
                </td>
                <td className="px-4 py-3"><Chip s={s.kycStatus} /></td>
                <td className="px-4 py-3"><Chip s={s.approvalStatus} /></td>
                <td className="px-4 py-3">{s.assignedTo ? <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-bold uppercase text-gray-700">{s.assignedTo}</span> : <span className="text-xs text-gray-400">—</span>}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1.5">
                    <button onClick={() => setAssigning(s)} title="Assign staff" aria-label={`Assign ${s.name}`} className={`w-8 h-8 rounded-full border flex items-center justify-center ${s.assignedTo ? 'border-gray-200 text-gray-500 hover:text-gray-900' : 'border-amber-200 bg-amber-50 text-amber-600'}`}><UserPlus className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setEditing(s)} title="Edit" aria-label={`Edit ${s.name}`} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setDeleting(s)} title="Delete" aria-label={`Delete ${s.name}`} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:text-red-600 hover:border-red-200"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.pages > 1 && <div className="px-4 py-3 border-t border-gray-100"><Pagination page={page} pages={data.pages} total={data.total} limit={25} onPage={setPage} /></div>}
      </div>

      {editing && <SupplierModal supplier={editing === 'new' ? null : editing} staff={staff} onClose={() => setEditing(null)} onSaved={again} />}
      {assigning && <AssignDialog supplier={assigning} staff={staff} onClose={() => setAssigning(null)} onDone={() => { setAssigning(null); again(); }} />}
      {deleting && <ConfirmDialog title={`Delete ${deleting.name}?`} body="This removes the supplier and its documents. A supplier used in purchases, orders or models cannot be deleted; deactivate it instead."
        confirm="Delete supplier" onClose={() => setDeleting(null)}
        onConfirm={async () => { await api.delete(`/inventory/suppliers/${deleting.id}`); setDeleting(null); again(); }} />}
    </div>
  );
}

function Modal({ title, subtitle, icon: Icon = Plus, onClose, children, footer, wide }) {
  const [full, toggleFull] = useFullscreen();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[92vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-center gap-3">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${wide ? 'bg-brand-500' : 'bg-gray-900'}`}><Icon className="w-5 h-5 text-white" /></span>
            <div><h2 className="text-lg font-bold text-gray-900">{title}</h2>{subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}</div>
          </div>
          <div className="flex gap-1.5">
            {wide && <button onClick={toggleFull} className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500" aria-label="Full screen">{full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>}
            <button onClick={onClose} className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900" aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
        </div>
        {children}
        {footer && <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-gray-100">{footer}</div>}
      </div>
    </div>
  );
}

function ConfirmDialog({ title, body, confirm, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title={title} icon={Trash2} onClose={onClose}
      footer={<><button onClick={onClose} className="px-4 h-9 rounded-lg text-sm text-gray-600 hover:bg-gray-100">Cancel</button>
        <button disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await onConfirm(); } catch (e) { setError(errText(e, 'Could not delete')); setBusy(false); } }}
          className="px-5 h-9 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50">{busy ? 'Deleting…' : confirm}</button></>}>
      <div className="px-5 pb-4 space-y-3"><p className="text-sm text-gray-600">{body}</p>{error && <Alert>{error}</Alert>}</div>
    </Modal>
  );
}

function AssignDialog({ supplier, staff, onClose, onDone }) {
  const [userId, setUserId] = useState(supplier.assignedToId || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true); setError('');
    try { await api.patch(`/inventory/suppliers/${supplier.id}/assign`, { assignedToId: userId || null }); onDone(); } catch (e) { setError(errText(e, 'Could not assign')); setBusy(false); }
  };
  return (
    <Modal title="Assign Supplier" subtitle={supplier.name} icon={UserPlus} onClose={onClose}
      footer={<><button onClick={onClose} className="px-4 h-9 rounded-lg text-sm text-gray-600 hover:bg-gray-100">Cancel</button>
        <button onClick={save} disabled={busy} className="px-5 h-9 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="px-5 pb-4 space-y-3">
        <label><span className={LB}>Assigned to</span>
          <select value={userId} onChange={(e) => setUserId(e.target.value)} className={IN}><option value="">— Not assigned —</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        </label>
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

const STEPS = [['basic', 'Basic Details', User], ['address', 'Address', MapPin], ['tax', 'Tax & Bank', Landmark], ['kyc', 'KYC Docs', Upload], ['approval', 'Approval', ShieldCheck]];
const blank = () => ({
  name: '', contactPerson: '', phone: '', email: '', groupId: '', ledgerCode: '', isBranchOffice: false, parentSupplierId: '',
  address: '', city: '', state: '', pincode: '', country: 'India',
  gstType: 'REGULAR', gstin: '', pan: '', msmeRegistered: false, msmeNo: '', creditDays: '',
  bankName: '', bankAccountName: '', bankAccountNo: '', bankIfsc: '', bankBranch: '',
  kycStatus: 'PENDING', approvalStatus: 'PENDING', approvalNote: '', assignedToId: '', isActive: true,
});
const fromSupplier = (s) => Object.fromEntries(Object.entries(blank()).map(([k, v]) => [k, s[k] === null || s[k] === undefined ? v : s[k]]));

function SupplierModal({ supplier, staff, onClose, onSaved }) {
  const meta = useFinanceMeta();
  const [current, setCurrent] = useState(supplier); // the saved supplier (null until created)
  const [f, setF] = useState(() => (supplier ? fromSupplier(supplier) : blank()));
  const [step, setStep] = useState(0);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [groupsKey, setGroupsKey] = useState(0);
  const groups = useGroups(groupsKey);
  const [heads, setHeads] = useState([]);
  const [lookup, setLookup] = useState({ value: supplier?.gstin || '', result: null });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => { if (!supplier) api.get('/inventory/suppliers/next-ledger-code').then((r) => setF((x) => ({ ...x, ledgerCode: x.ledgerCode || r.data.ledgerCode }))).catch(() => {}); }, [supplier]);
  useEffect(() => { if (f.isBranchOffice && !heads.length) api.get('/inventory/suppliers', { params: { view: 'head', limit: 100 } }).then((r) => setHeads(r.data.data || [])).catch(() => {}); }, [f.isBranchOffice, heads.length]);

  const verify = async () => {
    setMsg(null);
    try {
      const { data } = await api.get(`/inventory/suppliers/gstin/${encodeURIComponent(lookup.value.trim())}`);
      setLookup((l) => ({ ...l, result: data }));
      if (data.valid) setF((x) => ({ ...x, gstin: data.gstin, pan: data.pan, state: data.state, gstType: x.gstType === 'UNREGISTERED' ? 'REGULAR' : x.gstType }));
    } catch (e) { setLookup((l) => ({ ...l, result: { valid: false, error: errText(e, 'Lookup failed') } })); }
  };

  const local = () => {
    if (!f.name.trim()) return 'Enter the supplier / company name';
    if (f.isBranchOffice && !f.parentSupplierId) return 'Choose the head office supplier';
    if (f.approvalStatus === 'REJECTED' && !f.approvalNote.trim()) return 'Enter a reason for rejecting the supplier';
    return null;
  };
  /** Saves; returns the saved supplier or null */
  const save = async () => {
    const e = local();
    if (e) { setMsg({ tone: 'red', text: e }); if (e.includes('name') || e.includes('head office')) setStep(0); return null; }
    setBusy(true); setMsg(null);
    try {
      const body = { ...f, parentSupplierId: f.isBranchOffice ? f.parentSupplierId : null, groupId: f.groupId || null, assignedToId: f.assignedToId || null };
      const { data } = current ? await api.put(`/inventory/suppliers/${current.id}`, body) : await api.post('/inventory/suppliers', body);
      setCurrent(data); setF(fromSupplier(data)); onSaved();
      return data;
    } catch (err) { setMsg({ tone: 'red', text: errText(err, 'Could not save the supplier') }); return null; } finally { setBusy(false); }
  };
  const next = async () => {
    // KYC documents attach to a saved supplier, so a new supplier is saved before that step
    if (step === 2 && !current) { const s = await save(); if (!s) return; setMsg({ tone: 'green', text: `${s.name} saved. Upload the KYC documents next.` }); }
    setStep((n) => n + 1);
  };
  const finish = async () => { const s = await save(); if (s) onClose(); };

  const field = (k, label, props = {}) => <label className={props.wide ? 'sm:col-span-2' : ''}><span className={LB}>{label}</span><input value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} className={IN} {...props} wide={undefined} /></label>;
  const states = meta.states || [];

  return (
    <Modal wide title={current ? `Edit ${current.name}` : 'Onboard New Supplier'} subtitle="Complete statutory compliance, taxation, and accounting profile" onClose={onClose}
      footer={<>
        <button onClick={step ? () => setStep((n) => n - 1) : onClose} className="flex items-center gap-1 px-3 h-10 rounded-lg text-sm text-gray-600 hover:bg-gray-100">{step ? <><ChevronLeft className="w-4 h-4" /> Back</> : 'Cancel'}</button>
        <span className="text-xs text-gray-400">Step {step + 1} of {STEPS.length}</span>
        {step < STEPS.length - 1
          ? <button onClick={next} disabled={busy} className="flex items-center gap-1.5 px-5 h-10 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? 'Saving…' : step === 2 && !current ? 'Save & Continue' : 'Continue'} <ChevronRight className="w-4 h-4" /></button>
          : <button onClick={finish} disabled={busy} className="flex items-center gap-1.5 px-5 h-10 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Check className="w-4 h-4" /> {busy ? 'Saving…' : current ? 'Save Changes' : 'Save Supplier'}</button>}
      </>}>
      <div className="px-5">
        <div className="grid grid-cols-5 gap-1 rounded-xl bg-gray-100 p-1">
          {STEPS.map(([id, label, I], i) => (
            <button key={id} onClick={() => setStep(i)} aria-pressed={step === i}
              className={`flex items-center justify-center gap-1.5 h-8 rounded-lg text-[11px] font-semibold ${step === i ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}><I className="w-3.5 h-3.5" /> <span className="hidden sm:inline">{label}</span></button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

        {step === 0 && <>
          <div className="rounded-xl border border-gray-200 p-4 space-y-3">
            <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-semibold text-gray-800"><Search className="w-4 h-4" /> GST Number Lookup</p><span className="rounded border border-gray-200 px-2 py-0.5 text-[10px] text-gray-500">Auto-fills PAN &amp; State</span></div>
            <div className="flex gap-2">
              <input value={lookup.value} onChange={(e) => setLookup({ value: e.target.value.toUpperCase(), result: null })} placeholder="ENTER 15-DIGIT GSTIN" maxLength={15} className={`${IN} font-mono tracking-wider`} aria-label="GSTIN lookup" />
              <button onClick={verify} disabled={lookup.value.trim().length !== 15} className="px-5 h-10 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold disabled:bg-brand-200">Verify</button>
            </div>
            {lookup.result && (lookup.result.valid
              ? <p className="text-xs text-emerald-700"><BadgeCheck className="inline w-3.5 h-3.5 mr-1" />Valid GSTIN · {lookup.result.state} · PAN {lookup.result.pan}{lookup.result.existing && lookup.result.existing.id !== current?.id && <span className="text-amber-700"> · Already registered to {lookup.result.existing.name}</span>}</p>
              : <p className="text-xs text-red-600">{lookup.result.error}</p>)}
            <p className="text-[11px] text-gray-400">Checks the format, check digit and state code. It does not look the business up on the GST portal.</p>
          </div>
          <div className="rounded-xl border border-gray-200 p-4 space-y-2">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="flex items-center gap-2 text-sm font-semibold text-gray-800"><input type="checkbox" checked={f.isBranchOffice} onChange={(e) => set('isBranchOffice', e.target.checked)} className="accent-brand-500 w-4 h-4" /> Is this a location office / branch of an existing supplier?</span>
              <span className="rounded border border-gray-200 px-2 py-0.5 text-[10px] text-gray-500">Multi-Location</span>
            </label>
            <p className="text-xs text-gray-500">Link to a corporate parent vendor while keeping a separate branch ledger under Sundry Creditors.</p>
            {f.isBranchOffice && (
              <select value={f.parentSupplierId} onChange={(e) => set('parentSupplierId', e.target.value)} className={IN} aria-label="Head office supplier">
                <option value="">Choose the head office supplier…</option>
                {heads.filter((h) => h.id !== current?.id).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            )}
          </div>
          <div className="rounded-xl border border-gray-200 p-4 space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-gray-800"><User className="w-4 h-4" /> Identity &amp; Contact Information</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {field('name', 'Supplier / Company Name *', { placeholder: 'e.g. Acme Gold Refining Ltd.', wide: true })}
              {field('contactPerson', 'Primary Contact Person', { placeholder: 'Full Name' })}
              {field('phone', 'Phone Number', { placeholder: '+91 98765 43210', inputMode: 'tel' })}
              {field('email', 'Email Address', { placeholder: 'vendor@company.com', type: 'email' })}
              <GroupField value={f.groupId} groups={groups} onChange={(v) => set('groupId', v)} onAdded={(g) => { setGroupsKey((n) => n + 1); set('groupId', g.id); }} />
              {field('ledgerCode', 'Ledger Code (Optional)', { placeholder: 'LDG-00001' })}
              <label className="flex items-center gap-2 pt-6 text-sm text-gray-700"><input type="checkbox" checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} className="accent-brand-500 w-4 h-4" /> Active (shown in purchase screens)</label>
            </div>
          </div>
        </>}

        {step === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2"><span className={LB}>Address</span><textarea value={f.address} onChange={(e) => set('address', e.target.value)} rows={3} placeholder="Building, street, landmark…" className={`${IN} h-auto py-2 resize-none`} /></label>
            {field('city', 'City / Town', { placeholder: 'e.g. Kozhikode' })}
            <label><span className={LB}>State</span>
              <select value={f.state} onChange={(e) => set('state', e.target.value)} className={IN}><option value="">Select state</option>{states.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </label>
            {field('pincode', 'Pincode', { placeholder: '673001', inputMode: 'numeric', maxLength: 6 })}
            {field('country', 'Country')}
          </div>
        )}

        {step === 2 && <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label><span className={LB}>GST Registration</span>
              <select value={f.gstType} onChange={(e) => set('gstType', e.target.value)} className={IN}><option value="REGULAR">Regular</option><option value="COMPOSITION">Composition</option><option value="UNREGISTERED">Unregistered</option></select>
            </label>
            {field('gstin', 'GSTIN', { placeholder: '32ABCDE1234F1Z5', maxLength: 15, disabled: f.gstType === 'UNREGISTERED', className: `${IN} font-mono uppercase` })}
            {field('pan', 'PAN', { placeholder: 'ABCDE1234F', maxLength: 10, className: `${IN} font-mono uppercase` })}
            {field('creditDays', 'Credit Days', { placeholder: 'e.g. 30', inputMode: 'numeric' })}
            <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={f.msmeRegistered} onChange={(e) => set('msmeRegistered', e.target.checked)} className="accent-brand-500 w-4 h-4" /> MSME registered</label>
            {f.msmeRegistered ? field('msmeNo', 'Udyam Registration No.', { placeholder: 'UDYAM-KL-01-0012345', className: `${IN} font-mono uppercase` }) : <div />}
          </div>
          <div className="rounded-xl border border-gray-200 p-4 space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-gray-800"><Landmark className="w-4 h-4" /> Bank Details</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {field('bankName', 'Bank Name', { placeholder: 'e.g. State Bank of India' })}
              {field('bankAccountName', 'Account Holder Name')}
              {field('bankAccountNo', 'Account Number', { inputMode: 'numeric', className: `${IN} font-mono` })}
              {field('bankIfsc', 'IFSC', { placeholder: 'SBIN0001234', maxLength: 11, className: `${IN} font-mono uppercase` })}
              {field('bankBranch', 'Bank Branch', { wide: true })}
            </div>
          </div>
        </>}

        {step === 3 && (current
          ? <Documents supplier={current} onChanged={(s) => { setCurrent(s); onSaved(); }} />
          : <Alert tone="amber">Fill in the basic details, then press Save &amp; Continue on the Tax &amp; Bank step to upload documents.</Alert>)}

        {step === 4 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label><span className={LB}>KYC Status</span>
              <select value={f.kycStatus} onChange={(e) => set('kycStatus', e.target.value)} className={IN}><option value="PENDING">Pending</option><option value="VERIFIED">Verified</option><option value="REJECTED">Rejected</option></select>
            </label>
            <label><span className={LB}>Approval</span>
              <select value={f.approvalStatus} onChange={(e) => set('approvalStatus', e.target.value)} className={IN}><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select>
            </label>
            <label><span className={LB}>Assigned To</span>
              <select value={f.assignedToId} onChange={(e) => set('assignedToId', e.target.value)} className={IN}><option value="">— Not assigned —</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            </label>
            <div>{current?.approvedBy && <p className="pt-7 text-xs text-gray-500">Approved by <b>{current.approvedBy}</b> on {new Date(current.approvedAt).toLocaleString('en-IN')}</p>}</div>
            <label className="sm:col-span-2"><span className={LB}>Note {f.approvalStatus === 'REJECTED' && '*'}</span><textarea value={f.approvalNote} onChange={(e) => set('approvalNote', e.target.value)} rows={3} placeholder={f.approvalStatus === 'REJECTED' ? 'Why is this supplier rejected?' : 'Optional remarks'} className={`${IN} h-auto py-2 resize-none`} /></label>
            <p className="sm:col-span-2 text-[11px] text-gray-400">KYC documents on file: {current?.documents?.length || 0}. Approving records your name and the time.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

function GroupField({ value, groups, onChange, onAdded }) {
  const [adding, setAdding] = useState(false);
  return (
    <div>
      <span className="flex items-center justify-between mb-1.5"><span className="text-xs font-medium text-gray-600">Supplier Group</span>
        <button type="button" onClick={() => setAdding(true)} className="text-xs font-semibold text-brand-600 hover:underline">+ Add New</button></span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={IN} aria-label="Supplier group"><option value="">Select Supplier Group</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      {adding && <GroupDialog onClose={() => setAdding(false)} onSaved={(g) => { setAdding(false); onAdded(g); }} />}
    </div>
  );
}

function Documents({ supplier, onChanged }) {
  const [kind, setKind] = useState('GST_CERTIFICATE');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [inputKey, setInputKey] = useState(0);
  const upload = async () => {
    if (!file) return setMsg({ tone: 'red', text: 'Choose a file' });
    setBusy(true); setMsg(null);
    try {
      const fd = new FormData(); fd.append('kind', kind); fd.append('file', file);
      const { data } = await api.post(`/inventory/suppliers/${supplier.id}/documents`, fd);
      setFile(null); setInputKey((n) => n + 1); onChanged(data); setMsg({ tone: 'green', text: `${kindLabel(kind)} uploaded.` });
    } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Upload failed') }); } finally { setBusy(false); }
  };
  const download = async (d) => {
    const r = await api.get(`/inventory/suppliers/${supplier.id}/documents/${d.id}`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data); const a = document.createElement('a'); a.href = url; a.download = d.fileName; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const remove = async (d) => {
    try { const { data } = await api.delete(`/inventory/suppliers/${supplier.id}/documents/${d.id}`); onChanged(data); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not remove') }); }
  };
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-dashed border-gray-300 p-4 grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2 items-end">
        <label><span className={LB}>Document type</span><select value={kind} onChange={(e) => setKind(e.target.value)} className={IN}>{DOC_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label><span className={LB}>File (PDF, JPG, PNG · max 5 MB)</span><input key={inputKey} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-xs text-gray-600 file:mr-2 file:h-10 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:text-xs file:font-semibold" /></label>
        <button onClick={upload} disabled={busy} className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-sm font-semibold disabled:opacity-50"><Upload className="w-4 h-4" /> {busy ? 'Uploading…' : 'Upload'}</button>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="rounded-xl border border-gray-200 divide-y divide-gray-100">
        {!supplier.documents?.length && <p className="px-4 py-6 text-center text-sm text-gray-400">No KYC documents uploaded yet.</p>}
        {supplier.documents?.map((d) => (
          <div key={d.id} className="flex items-center gap-3 px-4 py-2.5">
            <FileText className="w-4 h-4 text-gray-400 shrink-0" />
            <div className="min-w-0 flex-1"><p className="text-sm font-medium text-gray-900 truncate">{kindLabel(d.kind)}</p><p className="text-[11px] text-gray-400 truncate">{d.fileName} · {Math.ceil(d.size / 1024)} KB · {new Date(d.createdAt).toLocaleDateString('en-GB')}</p></div>
            <button onClick={() => download(d)} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Download ${d.fileName}`}><Download className="w-4 h-4" /></button>
            <button onClick={() => remove(d)} className="p-1.5 rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600" aria-label={`Remove ${d.fileName}`}><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Supplier groups ──────────────────────────────────────

function GroupDialog({ group, onClose, onSaved }) {
  const [name, setName] = useState(group?.name || '');
  const [description, setDescription] = useState(group?.description || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (!name.trim()) return setError('Enter the group name');
    setBusy(true); setError('');
    try {
      const { data } = group ? await api.put(`/inventory/supplier-groups/${group.id}`, { name, description }) : await api.post('/inventory/supplier-groups', { name, description });
      onSaved(data);
    } catch (e) { setError(errText(e, 'Could not save the group')); setBusy(false); }
  };
  return (
    <Modal title={group ? 'Edit Supplier Group' : 'Add Supplier Group'} icon={Layers} onClose={onClose}
      footer={<><span /><div className="flex gap-2"><button onClick={onClose} className="px-4 h-9 rounded-lg text-sm text-gray-600 hover:bg-gray-100">Cancel</button>
        <button onClick={save} disabled={busy} className="px-5 h-9 rounded-lg bg-gray-900 hover:bg-brand-600 text-white text-xs font-bold uppercase tracking-wide disabled:opacity-50">{busy ? 'Saving…' : group ? 'Save Group' : 'Create Group'}</button></div></>}>
      <div className="px-5 pb-4 space-y-3">
        <label className="block"><span className="block mb-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">Group Name *</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="e.g. Gold Bullion Suppliers, Local Artisans" className={IN} /></label>
        <label className="block"><span className="block mb-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">Description</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Optional description of the group characteristics…" className={`${IN} h-auto py-2 resize-none`} /></label>
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

export function SupplierGroupsPage() {
  const [q, setQ] = useState('');
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | group
  const [deleting, setDeleting] = useState(null);
  const all = useGroups(reload);
  const again = useCallback(() => setReload((n) => n + 1), []);
  const rows = all.filter((g) => !q.trim() || g.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHeader icon={Layers} title="Supplier Group Master" subtitle={`${all.length} supplier classification${all.length === 1 ? '' : 's'} and vendor categories tracked`}
        onRefresh={again} actionLabel="Add Group" onAction={() => setEditing('new')} />
      <div className="bg-white rounded-2xl shadow-soft p-3 flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search supplier groups…" className={`${IN} pl-9 rounded-full`} aria-label="Search supplier groups" />
        </div>
        <span className="ml-auto text-xs text-gray-500">Showing <b className="text-gray-900">{rows.length}</b> groups</span>
      </div>
      <div className="bg-white rounded-2xl shadow-soft overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100"><tr className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
            <th className="px-4 py-3 text-left">Group Name</th><th className="px-4 py-3 text-left">Description</th><th className="px-4 py-3 text-center">Suppliers Count</th><th className="px-4 py-3 text-right">Actions</th>
          </tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={4} className="px-4 py-10 text-center text-sm text-gray-400">{q ? 'No groups match.' : 'No supplier groups yet. Add your first group.'}</td></tr>}
            {rows.map((g) => (
              <tr key={g.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                <td className="px-4 py-3"><span className="flex items-center gap-3"><span className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-600">{g.name[0]}</span><span className="text-sm font-semibold text-gray-900">{g.name}</span></span></td>
                <td className="px-4 py-3 text-xs text-gray-600">{g.description || <i className="text-gray-400">No description</i>}</td>
                <td className="px-4 py-3 text-center"><span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[11px] text-sky-700">{g.suppliers} Supplier{g.suppliers === 1 ? '' : 's'}</span></td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1.5">
                  <button onClick={() => setEditing(g)} aria-label={`Edit ${g.name}`} className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900"><Pencil className="w-3.5 h-3.5" /></button>
                  <button onClick={() => setDeleting(g)} aria-label={`Delete ${g.name}`} className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <GroupDialog group={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); again(); }} />}
      {deleting && <ConfirmDialog title={`Delete ${deleting.name}?`} body={deleting.suppliers ? `${deleting.suppliers} supplier(s) are in this group. Move them to another group first.` : 'This group has no suppliers.'}
        confirm="Delete group" onClose={() => setDeleting(null)} onConfirm={async () => { await api.delete(`/inventory/supplier-groups/${deleting.id}`); setDeleting(null); again(); }} />}
    </div>
  );
}

