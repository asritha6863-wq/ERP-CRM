import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layers, Briefcase, ShieldCheck, Home, Users as UsersIcon, Pencil, Plus, X, ChevronDown, ChevronRight, ExternalLink, MapPin, LayoutGrid, Monitor, FileText,
  Building2, Hash, Globe, DollarSign, Check, ArrowLeft, ArrowRight, Info, Save, Upload,
} from 'lucide-react';
import api from '../../services/api.js';
import { useTabs } from '../../context/TabContext.jsx';
import { Alert } from '../finance/financeUi.jsx';
import { errText, IN, LB, PageHead } from '../inventory/skuKit.jsx';
import { ConfigMaster, useLookups } from './FinanceRatePages.jsx';

const Chip = ({ children, tone = 'bg-gray-100 text-gray-700 border-gray-200', mono }) => <span className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-bold ${mono ? 'font-mono' : 'uppercase'} ${tone}`}>{children}</span>;
const Status = ({ on }) => <Chip tone={on ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'}>{on ? 'Active' : 'Inactive'}</Chip>;
const opts = (rows, label = (x) => x.name) => (rows || []).map((x) => [x.id, label(x)]);
const CONST = { PVT_LTD: 'Private Limited Company', PUBLIC_LTD: 'Public Limited Company', LLP: 'LLP', PARTNERSHIP: 'Partnership', PROPRIETORSHIP: 'Proprietorship', OTHER: 'Other' };
const CONST_SHORT = { PVT_LTD: 'PVT LTD', PUBLIC_LTD: 'PUBLIC LTD', LLP: 'LLP', PARTNERSHIP: 'PARTNERSHIP', PROPRIETORSHIP: 'PROPRIETOR', OTHER: 'OTHER' };
const TYPES = { REGULAR: 'Regular Branch', HEAD_OFFICE: 'Head Office', WHOLESALE: 'Wholesale', PRODUCTION: 'Production', EXPORT: 'Export' };
const DOCS = { TAX_INVOICE: 'Tax Invoice (Sales)', SALES_RETURN: 'Sales Return', CREDIT_NOTE: 'Statutory Credit Note (CN)', DEBIT_NOTE: 'Debit Note (DN)', DELIVERY_CHALLAN: 'Delivery Challan', EXPORT_INVOICE: 'Export Invoice' };
const SCOPES = { UNIFIED: 'Unified (All Sales)', B2B: 'B2B only', B2C: 'B2C only' };
const fyNow = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}`; };
const fyList = () => { const y = Number(fyNow().slice(0, 4)); return [y - 1, y, y + 1].map((x) => `${x}-${String((x + 1) % 100).padStart(2, '0')}`); };
const preview = (f) => { const p = (f.prefix || f.code || '').toUpperCase(); const fy = /^\d{4}-\d{2}$/.test(f.financialYear || '') ? `${f.financialYear.slice(2, 4)}${f.financialYear.slice(5, 7)}` : ''; const n = String(Number(f.startSeq) || 1).padStart(Number(f.padding) || 1, '0'); return `${p}${fy}${n}`; };

function Modal({ title, icon: Icon = Layers, subtitle, onClose, children, footer, width = 'max-w-md' }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${width} max-h-[92vh] flex flex-col`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3 border-b border-gray-100"><div className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-gray-900 text-white flex items-center justify-center"><Icon className="w-5 h-5" /></span><div><h2 className="text-lg font-bold text-gray-900">{title}</h2>{subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}</div></div>
          <button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-6 py-3 border-t border-gray-100">{footer}</div>}
      </div>
    </div>
  );
}

// ── Organization ─────────────────────────────────────────

export function OrganizationPage() {
  const navigate = useNavigate();
  const { openTab } = useTabs();
  const [data, setData] = useState(null);
  const [orgId, setOrgId] = useState('');
  const [editing, setEditing] = useState(null);
  const [closed, setClosed] = useState({});
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/org/tree').then((r) => { setData(r.data); setOrgId((id) => id || r.data.organizations[0]?.id || ''); }).catch((e) => setError(errText(e, 'Could not load'))); }, [reload]);
  const org = data?.organizations.find((o) => o.id === orgId);
  const companies = org ? org.companies : data?.unassignedCompanies || [];
  const t = data?.totals;
  const go = (id, label, path) => { openTab({ id, label, path }); navigate(path); };
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Layers} title="Organization & Enterprise Hierarchy" badge="Global Enterprise Administration" subtitle="Top-level tenant, corporate legal entities, GST registrations and showroom units" onRefresh={() => setReload((n) => n + 1)}>
        {data?.organizations.length > 1 && <select value={orgId} onChange={(e) => setOrgId(e.target.value)} className={`${IN.replace('w-full ', '')} w-56`} aria-label="Organization">{data.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}
        <button onClick={() => setEditing({})} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold uppercase"><Plus className="w-4 h-4" /> Add Organization</button>
        {org && <button onClick={() => setEditing(org)} className="flex items-center gap-1.5 h-10 px-4 rounded-full bg-gray-900 text-white text-xs font-bold uppercase"><Pencil className="w-4 h-4" /> Edit Organization</button>}
      </PageHead>
      {error && <Alert>{error}</Alert>}
      {data && !data.organizations.length && <Alert tone="amber">No organization yet. Add one, then give each company its organization in Companies.</Alert>}
      {data && (
        <div className="bg-white rounded-2xl shadow-soft p-5 flex flex-wrap items-center gap-6">
          <span className="w-14 h-14 rounded-2xl bg-gray-900 text-white flex items-center justify-center"><Layers className="w-7 h-7" /></span>
          <div className="flex-1 min-w-[14rem]">
            <div className="flex items-center gap-2"><Chip mono tone="bg-indigo-50 text-indigo-700 border-indigo-200">{org?.code || 'UNASSIGNED'}</Chip>{org && <Chip tone="bg-emerald-50 text-emerald-700 border-emerald-200">● Active tenant</Chip>}</div>
            <p className="text-2xl font-bold text-gray-900 mt-1">{org?.name || 'Companies without an organization'}</p>
            {org?.legalName && <p className="text-xs text-gray-500">{org.legalName}{org.pan ? ` · PAN ${org.pan}` : ''}</p>}
          </div>
          {[['Companies', t.companies, Briefcase, 'text-indigo-600 bg-indigo-50'], ['GST Regs', t.gst, ShieldCheck, 'text-emerald-600 bg-emerald-50'], ['Units', t.units, Home, 'text-sky-600 bg-sky-50'], ['Users', t.users, UsersIcon, 'text-violet-600 bg-violet-50']].map(([l, v, I, tone]) => (
            <div key={l} className="w-28 rounded-2xl border border-gray-100 p-3 text-center"><span className={`mx-auto mb-1 w-8 h-8 rounded-lg flex items-center justify-center ${tone}`}><I className="w-4 h-4" /></span><p className="text-xl font-bold text-gray-900">{v}</p><p className="text-[10px] font-bold uppercase text-gray-400">{l}</p></div>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between"><p className="text-sm font-bold text-gray-900">Organizational Structural Tree <span className="font-normal text-xs text-gray-400">· Legal entities & showroom units</span></p><p className="text-[11px] italic text-gray-400">Click a card header to expand or collapse</p></div>
      {companies.map((c) => (
        <div key={c.id} className="bg-white rounded-2xl shadow-soft">
          <div className="flex items-center gap-3 px-4 py-3 cursor-pointer" onClick={() => setClosed((x) => ({ ...x, [c.id]: !x[c.id] }))}>
            <span className="w-9 h-9 rounded-lg bg-gray-900 text-white flex items-center justify-center"><Briefcase className="w-4 h-4" /></span>
            <div className="flex-1 min-w-0"><p className="flex flex-wrap items-center gap-2 text-sm font-bold text-gray-900">{c.name} {c.code && <Chip mono tone="bg-indigo-50 text-indigo-700 border-indigo-200">{c.code}</Chip>}{c.seriesNo && <Chip mono tone="bg-amber-50 text-amber-700 border-amber-200">Series: {c.seriesNo}</Chip>}<Status on={c.isActive} /></p>
              <p className="text-[11px] text-gray-500">PAN: <span className="font-mono">{c.pan || '—'}</span> · Constitution: {CONST_SHORT[c.constitution] || '—'}</p></div>
            <button onClick={(e) => { e.stopPropagation(); go('companies', 'Companies', '/masters/companies'); }} className="flex items-center gap-1 h-8 px-3 rounded-lg border border-gray-200 text-xs font-semibold"><ExternalLink className="w-3.5 h-3.5" /> Manage</button>
            {closed[c.id] ? <ChevronRight className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
          </div>
          {!closed[c.id] && (
            <div className="px-4 pb-4 space-y-3">
              {!c.registrations.length && <p className="rounded-xl border border-dashed border-gray-200 p-4 text-xs text-gray-400">No GST registration yet. Add one in GST Registrations.</p>}
              {[...c.registrations, ...(c.unassigned.length ? [{ id: `${c.id}-none`, gstin: null, units: c.unassigned }] : [])].map((g) => (
                <div key={g.id} className="rounded-xl border border-gray-200 p-3">
                  <div className="flex flex-wrap items-center gap-2"><span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center"><ShieldCheck className="w-4 h-4" /></span>
                    {g.gstin ? <><Chip mono>{g.gstin}</Chip><Chip tone="bg-sky-50 text-sky-700 border-sky-200">State: {g.stateCode} ({g.state})</Chip><span className="ml-auto text-[11px] text-gray-400 uppercase">{g.address}</span></> : <span className="text-xs text-gray-500">Units without a GST registration</span>}</div>
                  <p className="mt-2 mb-2 text-[10px] font-bold uppercase tracking-wider text-gray-400"><Home className="inline w-3 h-3" /> Operating showrooms ({g.units.length})</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                    {g.units.map((u) => (
                      <div key={u.id} className="rounded-lg border border-gray-100 p-3">
                        <div className="flex items-start justify-between gap-2"><p className="text-xs font-bold text-gray-900">{u.name}</p>{u.code && <Chip mono>{u.code}</Chip>}</div>
                        <p className="mt-1 text-[10px] text-gray-500"><Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200">{TYPES[u.type]}</Chip> · {u.state || u.city || '—'}</p>
                        <div className="mt-2 flex items-center justify-between text-[10px] text-gray-500"><span><LayoutGrid className="inline w-3 h-3" /> {u.counters} counters</span>
                          <button onClick={() => go('branches', 'Units & Branches', '/masters/branches')} className="font-semibold text-gray-700 hover:text-brand-600">Manage →</button></div>
                      </div>
                    ))}
                    {!g.units.length && <p className="text-xs text-gray-400">No units yet.</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      {editing && <OrgDialog org={editing} onClose={() => setEditing(null)} onSaved={(o) => { setEditing(null); setOrgId(o.id); setReload((n) => n + 1); }} />}
    </div>
  );
}

function OrgDialog({ org, onClose, onSaved }) {
  const [f, setF] = useState({ code: org.code || '', name: org.name || '', legalName: org.legalName || '', pan: org.pan || '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError('');
    try { const { data } = org.id ? await api.put(`/org/organizations/${org.id}`, f) : await api.post('/org/organizations', f); onSaved(data); } catch (e) { setError(errText(e, 'Could not save')); setBusy(false); }
  };
  const field = (k, l, ph, extra = {}) => <label className="block"><span className={LB}>{l}</span><input value={f[k]} onChange={(e) => setF({ ...f, [k]: extra.upper ? e.target.value.toUpperCase() : e.target.value })} placeholder={ph} className={`${IN} ${extra.mono ? 'font-mono' : ''}`} /></label>;
  return (
    <Modal title={org.id ? 'Edit Organization Information' : 'Create New Organization / Tenant'} onClose={onClose}
      footer={<><button onClick={onClose} className="h-10 px-4 rounded-lg bg-gray-100 text-sm">Cancel</button><button onClick={save} disabled={busy} className="h-10 px-5 rounded-lg bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-50">{busy ? 'Saving…' : org.id ? 'Save Changes' : 'Create Organization'}</button></>}>
      <div className="space-y-3">{error && <Alert>{error}</Alert>}
        {field('code', 'Organization Code *', 'e.g. ALPHA or APEX', { upper: true, mono: true })}{field('name', 'Organization Name *', 'e.g. Alpha Tech Business Solution')}
        {field('legalName', 'Legal Group Name (optional)', 'e.g. Alpha Tech Business Solution Private Limited')}{field('pan', 'Group PAN (10 characters, optional)', 'e.g. ABCDE1234F', { upper: true, mono: true })}</div>
    </Modal>
  );
}

// ── Companies, GST, invoice series, counters, states ────

const COMPANIES = {
  base: '/org', entity: 'companies', icon: Briefcase, title: 'Companies & Legal Entities', badge: 'Global Administration', subtitle: 'Statutory corporate entities owning state-wise GST registrations and retail units', plural: 'companies',
  addLabel: 'Add Company', searchHint: 'Search companies by name, code, PAN…', lookups: ['organizations'], noDelete: true,
  filters: [{ k: 'status', all: 'All Status', options: () => [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']] }, { k: 'organizationId', all: 'All Organizations', options: (L) => opts(L.organizations) }],
  card: (r, edit) => <>
    <div className="flex items-center justify-between"><span className="flex gap-1.5">{r.code && <Chip mono tone="bg-gray-900 text-white border-gray-900">{r.code}</Chip>}{r.seriesNo && <Chip mono tone="bg-indigo-50 text-indigo-700 border-indigo-200">Series: {r.seriesNo}</Chip>}</span><Status on={r.isActive} /></div>
    <p className="mt-3 font-bold text-gray-900">{r.name}</p><p className="text-[11px] text-gray-500">Trade: {r.tradeName || '—'}</p>
    <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-gray-100 p-2 text-[11px]"><span><span className="block text-[9px] uppercase text-gray-400">PAN</span><b className="font-mono">{r.pan}</b></span><span><span className="block text-[9px] uppercase text-gray-400">Constitution</span><b>{CONST_SHORT[r.constitution] || '—'}</b></span></div>
    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]"><span className="rounded-lg bg-emerald-50 px-2 py-1.5 text-emerald-700"><ShieldCheck className="inline w-3.5 h-3.5" /> {r.gstCount} GSTIN regs</span><span className="rounded-lg bg-sky-50 px-2 py-1.5 text-sky-700"><Home className="inline w-3.5 h-3.5" /> {r.branchCount} showrooms</span></div>
    <div className="mt-3 flex justify-end"><button onClick={edit} className="flex items-center gap-1 h-8 px-3 rounded-lg border border-gray-200 text-xs font-semibold"><Pencil className="w-3.5 h-3.5" /> Edit</button></div>
  </>,
  columns: [['Company', (r) => <><b className="block text-gray-900">{r.name}</b><span className="text-[10px] text-gray-400">{r.tradeName || ''}</span></>], ['Code', (r) => <Chip mono>{r.code || '—'}</Chip>], ['Series', (r) => r.seriesNo ?? '—'],
    ['PAN', (r) => <span className="font-mono">{r.pan || '—'}</span>], ['Constitution', (r) => CONST_SHORT[r.constitution] || '—'], ['GSTINs', (r) => r.gstCount, 'center'], ['Showrooms', (r) => r.branchCount, 'center'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add Legal Entity (Company)', subtitle: 'Corporate identity, legal entity details and PAN', submit: 'Create Company', sections: [{ fields: [
    { k: 'organizationId', label: 'Organization / Tenant', type: 'select', required: true, options: (L) => opts(L.organizations, (o) => `${o.code} — ${o.name}`), span: 'sm:col-span-2' },
    { k: 'code', label: 'Company Code', required: true, placeholder: 'e.g. JEWEL01', upper: true, mono: true }, { k: 'pan', label: 'PAN (10 characters)', required: true, placeholder: 'e.g. ABCDE1234F', upper: true, mono: true },
    { k: 'name', label: 'Legal Name', required: true, placeholder: 'e.g. JEWELLERY PRIVATE LIMITED', span: 'sm:col-span-2' }, { k: 'tradeName', label: 'Trade Name (optional)', placeholder: 'e.g. Jewel Retail', span: 'sm:col-span-2' },
    { k: 'constitution', label: 'Constitution', type: 'select', empty: false, options: () => Object.entries(CONST), span: 'sm:col-span-2' },
    { k: 'cin', label: 'CIN (private / public ltd)', placeholder: 'Corporate Identification No.', upper: true, mono: true }, { k: 'llpin', label: 'LLPIN (for LLPs)', placeholder: 'LLP Identification No.', upper: true, mono: true },
    { k: 'isActive', label: 'Active company (available for GST registration and retail operations)', type: 'check' },
  ] }], defaults: (L) => ({ organizationId: L.organizations[0]?.id || '', constitution: 'PVT_LTD' }) },
};

const GST = {
  base: '/org', entity: 'gst', icon: ShieldCheck, title: 'GST Registrations Master', badge: 'Statutory Tax', subtitle: 'State-wise GST identifications linked to companies and units', plural: 'GST registrations',
  addLabel: 'Add GST Registration', searchHint: 'Search by GSTIN, legal name, company…', lookups: ['orgCompanies', 'states'],
  filters: [{ k: 'companyId', all: 'All Companies', options: (L) => opts(L.orgCompanies) }, { k: 'stateCode', all: 'All States', options: (L) => (L.states || []).filter((s) => s.gstCode).map((s) => [s.gstCode, `${s.gstCode} - ${s.name}`]) }, { k: 'status', all: 'All Status', options: () => [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']] }],
  card: (r, edit) => <>
    <div className="flex items-center justify-between"><span className="flex gap-1.5"><Chip mono tone="bg-gray-900 text-white border-gray-900">{r.gstin}</Chip>{r.isDefault && <Chip tone="bg-amber-50 text-amber-700 border-amber-200">Default</Chip>}</span><Status on={r.isActive} /></div>
    <p className="mt-3 font-bold text-brand-600">{r.tradeName || r.legalName}</p><p className="text-[11px] text-gray-500">Legal: {r.legalName}</p>
    <div className="mt-2 flex gap-1.5">{r.companyCode && <Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200">{r.companyCode}</Chip>}<Chip tone="bg-sky-50 text-sky-700 border-sky-200"><MapPin className="inline w-3 h-3" /> {r.stateCode} ({r.state})</Chip></div>
    {(r.address || r.city) && <p className="mt-2 rounded-lg border border-gray-100 p-2 text-[11px] text-gray-600 uppercase">{[r.address, r.city, r.pincode].filter(Boolean).join(', ')}</p>}
    <div className="mt-3 flex items-center justify-between"><Chip tone="bg-emerald-50 text-emerald-700 border-emerald-200">{r.branchCount} showrooms</Chip><button onClick={edit} className="flex items-center gap-1 h-8 px-3 rounded-lg border border-gray-200 text-xs font-semibold"><Pencil className="w-3.5 h-3.5" /> Edit</button></div>
  </>,
  columns: [['GSTIN', (r) => <span className="font-mono font-semibold">{r.gstin}</span>], ['Legal / Trade Name', (r) => <><b className="block">{r.legalName}</b><span className="text-[10px] text-gray-400">{r.tradeName || ''}</span></>], ['Company', (r) => r.company],
    ['State', (r) => `${r.stateCode} (${r.state})`], ['Default', (r) => (r.isDefault ? 'Yes' : '')], ['Showrooms', (r) => r.branchCount, 'center'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add GST Registration', subtitle: 'GSTIN, legal name and state', submit: 'Register GSTIN', sections: [{ fields: [
    { k: 'companyId', label: 'Owning Legal Company', type: 'select', required: true, options: (L) => opts(L.orgCompanies, (c) => `${c.code || ''} — ${c.name}`) }, { k: 'gstin', label: 'GSTIN', required: true, placeholder: 'e.g. 32ABCDE1234F1Z5', upper: true, mono: true },
    { type: 'derived', label: 'State (from the GSTIN)', value: (f, L) => { const code = (f.gstin || '').slice(0, 2); const s = (L.states || []).find((x) => x.gstCode === code); return /^\d{2}$/.test(code) ? `${code} - ${s?.name || 'unknown'}` : ''; } },
    { type: 'derived', label: 'PAN (from the GSTIN)', value: (f) => ((f.gstin || '').length >= 12 ? f.gstin.slice(2, 12) : '') },
    { k: 'legalName', label: 'Legal Name (as on GST portal)', required: true, span: 'sm:col-span-2' }, { k: 'tradeName', label: 'Trade Name (showroom branding)', span: 'sm:col-span-2' },
    { k: 'address', label: 'Address Line 1', placeholder: 'Building, floor, street' }, { k: 'city', label: 'City / District', placeholder: 'e.g. Kozhikode' },
    { k: 'pincode', label: 'Pincode', placeholder: '673016', mono: true }, { k: 'isDefault', label: 'Default for company', type: 'check', default: false, span: '' },
  ] }], defaults: (L) => ({ companyId: L.orgCompanies[0]?.id || '' }) },
};

const SERIES = {
  base: '/org', entity: 'invoice-series', icon: FileText, title: 'Statutory Invoice Series', badge: 'Rule 46', subtitle: 'GST Rule 46 compliant numbering, sequences and branch allocations', plural: 'invoice series',
  addLabel: 'New Invoice Series', searchHint: 'Search code or name…', lookups: ['orgCompanies', 'gstRegs', 'orgBranches'],
  banner: <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800"><b className="block mb-1">Statutory numbering (GST Rule 46)</b>Each series makes numbers as prefix + financial year + running number, at most 16 characters and unique within the year. Once a number has been issued the format is locked. The CRM has no sales billing yet, so no numbers are issued from these series until the POS/sales module is built.</div>,
  stats: (s) => [['Total Series', s.total, FileText, 'bg-gray-50 text-gray-600'], ['Active Series', s.active, Check, 'bg-emerald-50 text-emerald-600'], ['GST Registrations', s.gst, ShieldCheck, 'bg-violet-50 text-violet-600'], ['Dedicated Units', s.dedicated, Home, 'bg-sky-50 text-sky-600']],
  filters: [{ k: 'companyId', all: 'All Companies', options: (L) => opts(L.orgCompanies) }, { k: 'gstRegistrationId', all: 'All GSTINs', options: (L) => opts(L.gstRegs, (g) => g.gstin) }, { k: 'scope', all: 'All Scopes', options: () => Object.entries(SCOPES) }, { k: 'status', all: 'All Statuses', options: () => [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']] }],
  columns: [['Series Code & Name', (r) => <><span className="flex gap-1"><Chip mono>{r.code}</Chip>{r.editable && <Chip tone="bg-emerald-50 text-emerald-700 border-emerald-200">Editable</Chip>}{r.isDefault && <Chip tone="bg-amber-50 text-amber-700 border-amber-200">Default</Chip>}</span><span className="block mt-1 text-[11px] text-gray-500">{r.name}</span></>],
    ['Company & GSTIN', (r) => <><b className="block">{r.company}</b><span className="font-mono text-[10px] text-gray-400">{r.gstin}</span></>], ['Scope & Type', (r) => <><Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200">{r.scope}</Chip><span className="block mt-1 text-[11px] text-gray-500">{DOCS[r.docType]}</span></>],
    ['Financial Year', (r) => r.financialYear], ['Next Number', (r) => <><Chip mono>{r.sample}</Chip><span className="block text-[10px] text-emerald-600">{r.sample.length} chars ✓</span></>],
    ['Counter', (r) => <span className="font-mono text-[11px]">Curr: {r.current}<br />Next: {r.next}</span>], ['Assigned Unit', (r) => r.branch || <i className="text-gray-400">GSTIN-wide</i>], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'New Statutory Invoice Series', subtitle: 'GST Rule 46 compliant series', submit: 'Create Series', wide: true, sections: [{ cols: 'grid-cols-1 sm:grid-cols-3', fields: [
    { k: 'companyId', label: 'Owning Legal Company', type: 'select', required: true, options: (L) => opts(L.orgCompanies, (c) => `${c.code || ''} — ${c.name}`) },
    { k: 'gstRegistrationId', label: 'State GST Registration', type: 'select', required: true, empty: '-- Select GSTIN --', options: (L, f) => opts(L.gstRegs.filter((g) => g.companyId === f.companyId), (g) => g.gstin) },
    { k: 'financialYear', label: 'Financial Year', type: 'select', empty: false, options: () => fyList().map((y) => [y, y]) },
    { k: 'code', label: 'Series Code (up to 6)', required: true, placeholder: 'e.g. KLSI', upper: true, mono: true }, { k: 'name', label: 'Series Name', required: true, placeholder: 'e.g. Calicut Showroom Tax Invoice', span: 'sm:col-span-2' },
    { k: 'docType', label: 'Document Type', type: 'select', empty: false, options: () => Object.entries(DOCS) }, { k: 'scope', label: 'Scope', type: 'select', empty: false, options: () => Object.entries(SCOPES) },
    { k: 'prefix', label: 'Prefix (default: series code)', placeholder: 'PREFIX', upper: true, mono: true }, { k: 'padding', label: 'Sequence Padding', type: 'number', hint: 'Usually 6 digits (000001)' }, { k: 'startSeq', label: 'Start Sequence', type: 'number' },
    { k: 'branchId', label: 'Dedicated Unit (optional)', type: 'select', empty: '-- No dedicated unit (GSTIN-wide) --', options: (L, f) => opts(L.orgBranches.filter((b) => b.gstRegistrationId === f.gstRegistrationId)) },
    { k: 'isDefault', label: 'Default series for this GSTIN', type: 'check', default: false, span: '' }, { k: 'isActive', label: 'Active', type: 'check', span: '' },
  ] }], defaults: (L) => ({ companyId: L.orgCompanies[0]?.id || '', financialYear: fyNow(), docType: 'TAX_INVOICE', scope: 'UNIFIED', padding: '6', startSeq: '1' }),
  note: (f) => { const s = preview(f); const ok = !!(f.prefix || f.code) && s.length <= 16 && /^[A-Za-z0-9/-]+$/.test(s); return <div className="rounded-xl border border-gray-200 bg-gray-50 p-4"><div className="flex items-center justify-between"><span className="text-xs font-bold uppercase text-gray-500">Live Format Preview</span><Chip tone={ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'}>{ok ? '✓ Compliant with Rule 46' : 'Too long for Rule 46'}</Chip></div><p className="mt-2"><Chip mono>{s || '—'}</Chip> <span className="text-xs text-gray-500">Length: {s.length} / 16 chars</span></p></div>; } },
};

const COUNTERS = {
  base: '/org', entity: 'counters', icon: Monitor, title: 'Counter Master', badge: 'Terminals', subtitle: 'Showroom billing counters, POS desks and branch terminal assignments', plural: 'counters',
  addLabel: 'Add Counter', searchHint: 'Search counters by name or code…', lookups: ['orgBranches'],
  filters: [{ k: 'branchId', all: 'All Branches', options: (L) => opts(L.orgBranches) }],
  columns: [['Counter Name', (r) => <b className="text-gray-900">{r.name}</b>], ['Code', (r) => <Chip mono>{r.code || 'N/A'}</Chip>], ['Unit / Branch', (r) => r.branch || <i className="text-gray-400">Not assigned</i>],
    ['Company & GSTIN', (r) => (r.companyCode ? <span className="flex items-center gap-1.5"><Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200">{r.companyCode}</Chip><span className="font-mono text-[10px] text-gray-400">{r.gstin || ''}</span></span> : '—')],
    ['Date Created', (r) => new Date(r.createdAt).toLocaleDateString('en-GB')]],
  form: { title: 'New Counter', submit: 'Create Counter', sections: [{ cols: 'grid-cols-1', fields: [
    { k: 'name', label: 'Counter Name', required: true, placeholder: 'e.g. Main POS Counter' }, { k: 'code', label: 'Counter Code', placeholder: 'e.g. CNT-01', upper: true, mono: true },
    { k: 'branchId', label: 'Assign to Branch', type: 'select', empty: 'Select branch (optional)', options: (L) => opts(L.orgBranches) },
  ] }] },
};

const STATES = {
  base: '/org', entity: 'states', icon: MapPin, title: 'State Master', badge: 'Geography', subtitle: 'States with their GST state codes', plural: 'states',
  addLabel: 'Add State', searchHint: 'Search states or GST codes…', numbered: true, seed: { url: '/org/states/defaults', label: 'Add the 38 GST states' },
  columns: [['State Name', (r) => <b className="text-gray-900">{r.name}</b>], ['GST Code', (r) => (r.gstCode ? <Chip mono>{r.gstCode}</Chip> : '—'), 'center']],
  form: { title: 'Add New State', subtitle: 'State and GST code', submit: 'Save State', sections: [{ cols: 'grid-cols-1', fields: [
    { k: 'name', label: 'State Name', required: true, placeholder: 'e.g. Maharashtra' }, { k: 'gstCode', label: 'GST Code', placeholder: 'e.g. 27', mono: true, hint: 'First 2 digits of the GSTIN (27 for Maharashtra, 32 for Kerala)' },
  ] }] },
};

export const CompaniesPage = () => <ConfigMaster cfg={COMPANIES} />;
export const GstRegistrationsPage = () => <ConfigMaster cfg={GST} />;
export const InvoiceSeriesPage = () => <ConfigMaster cfg={SERIES} />;
export const CountersPage = () => <ConfigMaster cfg={COUNTERS} />;
export const StatesPage = () => <ConfigMaster cfg={STATES} />;

// ── Units & Branches ─────────────────────────────────────

const BRANCHES = {
  base: '/org', entity: 'branches', icon: MapPin, title: 'Units & Branches (Showrooms)', badge: 'Operational Units', subtitle: 'Physical showrooms, production units, counters and voucher numbering under legal companies', plural: 'branches',
  addLabel: 'Add Unit / Branch', searchHint: 'Search by name, code or address…', lookups: ['orgCompanies', 'gstRegs'], noDelete: true, defaultView: 'table',
  filters: [{ k: 'companyId', all: 'All Companies', options: (L) => opts(L.orgCompanies) }, { k: 'gstRegistrationId', all: 'All GSTINs', options: (L) => opts(L.gstRegs, (g) => g.gstin) },
    { k: 'status', all: 'All Status', options: () => [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']] }, { k: 'type', all: 'All Types', options: () => Object.entries(TYPES) }],
  card: (r, edit) => <><div className="flex items-center justify-between"><Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200">{TYPES[r.type]}</Chip><Status on={r.isActive} /></div><p className="mt-2 font-bold text-gray-900">{r.name}</p>
    <p className="text-[11px] text-gray-500 truncate">{r.address || '—'}</p><p className="mt-2 font-mono text-[11px] text-emerald-700">{r.gstin || 'No GSTIN'}</p>
    <div className="mt-3 flex justify-between items-center text-[11px] text-gray-500"><span>Store {r.code || '—'} · {r.counters} counters</span><button onClick={edit} className="flex items-center gap-1 h-8 px-3 rounded-lg border border-gray-200 text-xs font-semibold"><Pencil className="w-3.5 h-3.5" /> Edit</button></div></>,
  columns: [['Branch / Showroom', (r) => <><b className="block text-gray-900">{r.name}</b><span className="text-[10px] text-gray-400"><MapPin className="inline w-3 h-3" /> {r.address || '—'}</span></>],
    ['Company & GSTIN', (r) => <>{r.companyCode && <Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200">{r.companyCode}</Chip>}<span className="block font-mono text-[10px] text-emerald-700">{r.gstin || '—'}</span></>],
    ['Type', (r) => <Chip>{TYPES[r.type]}</Chip>], ['Store #', (r) => <span className="font-mono">{r.code || '—'}</span>], ['Phone', (r) => r.phone || '—'], ['Email', (r) => r.email || '—'],
    ['Bill Date', (r) => (r.billDate ? new Date(r.billDate).toLocaleDateString('en-GB') : '—')], ['Status', (r) => <Status on={r.isActive} />]],
};

export function BranchesPage() {
  const [editing, setEditing] = useState(null);
  const [reload, setReload] = useState(0);
  // The list is the shared master screen; add / edit open the six-step setup wizard
  const cfg = useMemo(() => ({ ...BRANCHES, onAdd: () => setEditing({}), onEdit: (row) => setEditing(row) }), []);
  return <><ConfigMaster key={reload} cfg={cfg} />{editing && <BranchWizard branch={editing} onClose={() => { setEditing(null); setReload((n) => n + 1); }} />}</>;
}

const STEPS = [['basic', 'Basic Details', MapPin], ['config', 'Configuration', DollarSign], ['templates', 'Print Templates', FileText], ['vouchers', 'Voucher Numbering', Hash], ['integrations', 'Integrations', Globe], ['cash', 'Cash Denominations', DollarSign]];
const TEMPLATE_FIELDS = [['Sales & Estimate', [['invoice', 'Invoice Print Template', ['Sales Invoice (Premium)', 'Sales Invoice (Standard)', 'GST Invoice Page', 'B2B Sales Invoice']], ['estimate', 'Estimate Print Template', ['Sales Estimate', 'Sales Estimate (Compact)']], ['salesReturn', 'Sales Return Print Template', ['B2B Sales Invoice', 'Sales Return Note']]]],
  ['Purchase', [['oldGold', 'Old Gold Print Template', ['B2B Sales Invoice', 'Old Gold Purchase Slip']], ['retailPurchase', 'Retail Purchase Print Template', ['GST Invoice Page', 'Purchase Voucher']]]],
  ['Vouchers', [['payment', 'Payment Voucher Template', ['Voucher Print', 'Voucher Print (A5)']], ['receipt', 'Receipt Voucher Template', ['Voucher Print', 'Voucher Print (A5)']], ['customerAdvance', 'Customer Advance Template', ['Customer Advance Voucher', 'Voucher Print']]]]];
const VOUCHERS = [['ESTIMATE', 'Estimate'], ['SALES_ORDER', 'Sales Order'], ['PURCHASE', 'Purchase'], ['STOCK_RECEIPT', 'Stock Receipt'], ['STOCK_TRANSFER', 'Stock Transfer'], ['RECEIPT', 'Receipt'], ['PAYMENT', 'Payment'], ['ADVANCE', 'Customer Advance'], ['REPAIR', 'Repair Job'], ['OLD_GOLD', 'Old Gold']];
const DENOMS = [2000, 500, 200, 100, 50, 20, 10, 5, 2, 1];

function BranchWizard({ branch, onClose }) {
  const L = useLookups(['orgCompanies', 'gstRegs', 'states', 'banks']);
  const [saved, setSaved] = useState(branch.id ? branch : null);
  const [step, setStep] = useState(0);
  const [f, setF] = useState(() => ({ companyId: branch.companyId || '', gstRegistrationId: branch.gstRegistrationId || '', type: branch.type || 'REGULAR', name: branch.name || '', code: branch.code || '',
    address: branch.address || '', city: branch.city || '', pincode: branch.pincode || '', phone: branch.phone || '', email: branch.email || '', isActive: branch.isActive ?? true,
    billDate: branch.billDate || new Date().toLocaleDateString('en-CA'), settings: { financialYear: fyNow(), country: 'India', currency: 'INR', exchangeRate: 1, locale: 'en-IN', ...(branch.settings || {}) }, templates: branch.templates || {} }));
  const [vs, setVs] = useState(branch.voucherSeries || {});
  const [ig, setIg] = useState(branch.integrations || {});
  const [dn, setDn] = useState(branch.denominations || DENOMS);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setError(''); };
  const setS = (k, v) => setF((x) => ({ ...x, settings: { ...x.settings, [k]: v } }));
  const company = L.orgCompanies.find((c) => c.id === f.companyId);
  const reg = L.gstRegs.find((g) => g.id === f.gstRegistrationId);
  const saveBasic = async () => {
    setBusy(true); setError('');
    try { const { data } = saved ? await api.put(`/org/branches/${saved.id}`, f) : await api.post('/org/branches', f); setSaved(data); return data; }
    catch (e) { setError(errText(e, 'Could not save the branch')); setStep(0); return null; } finally { setBusy(false); }
  };
  const saveSection = async (section, body) => {
    setBusy(true); setError('');
    try { const { data } = await api.put(`/org/branches/${saved.id}/${section}`, body); setSaved(data); return true; } catch (e) { setError(errText(e, 'Could not save')); return false; } finally { setBusy(false); }
  };
  const next = async () => {
    if (step === 0 && (!f.companyId || !f.gstRegistrationId || !f.name.trim() || !f.code.trim())) return setError('Choose the company and GST registration, and enter the name and store code');
    if (step === 2 && !(await saveBasic())) return;
    if (step === 3 && saved && !(await saveSection('voucher-series', vs))) return;
    if (step === 4 && saved && !(await saveSection('integrations', ig))) return;
    setStep((s) => s + 1);
  };
  const finish = async () => {
    if (!saved && !(await saveBasic())) return;
    if (saved && !(await saveSection('denominations', { denominations: dn }))) return;
    onClose();
  };
  const fld = (label, el, span = '') => <label className={`block ${span}`}><span className={LB}>{label}</span>{el}</label>;
  const inp = (k, ph, extra = {}) => <input value={f[k] ?? ''} onChange={(e) => set(k, extra.upper ? e.target.value.toUpperCase() : e.target.value)} placeholder={ph} className={`${IN} ${extra.mono ? 'font-mono' : ''}`} />;
  const sinp = (k, ph, type) => <input value={f.settings[k] ?? ''} onChange={(e) => setS(k, e.target.value)} placeholder={ph} type={type} inputMode={type ? undefined : 'decimal'} className={IN} />;
  const needSave = (what) => (
    <div className="py-12 text-center"><span className="mx-auto mb-3 flex w-12 h-12 items-center justify-center rounded-full bg-amber-50 text-amber-500"><Info className="w-6 h-6" /></span>
      <p className="text-sm font-semibold text-gray-900">Save branch details first</p><p className="text-xs text-gray-500 mb-4">Save the basic branch details to unlock {what}.</p>
      <button onClick={saveBasic} disabled={busy} className="inline-flex items-center gap-1.5 h-10 px-5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold uppercase disabled:opacity-50"><Check className="w-4 h-4" /> {busy ? 'Saving…' : 'Save Branch Details'}</button></div>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col" role="dialog" aria-modal="true" aria-label="Branch setup">
        <div className="flex items-start justify-between px-6 pt-5 pb-4"><div className="flex items-center gap-3"><span className="w-12 h-12 rounded-xl bg-gray-900 text-white flex items-center justify-center"><Briefcase className="w-6 h-6" /></span>
          <div><h2 className="text-xl font-bold text-gray-900">{saved ? `Edit ${saved.name}` : 'New Branch Setup'} <Chip tone="bg-indigo-50 text-indigo-700 border-indigo-200">Master Data Control</Chip></h2><p className="text-xs text-gray-500">Operational unit, GST mapping, templates and numbering</p></div></div>
          <button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button></div>
        <div className="flex items-center px-6 pb-4 border-b border-gray-100 overflow-x-auto">
          {STEPS.map(([id, l, I], i) => (
            <div key={id} className="flex items-center flex-1 min-w-[6rem]"><button onClick={() => (i <= step || saved) && setStep(i)} className="flex flex-col items-center gap-1 mx-auto">
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${i < step ? 'bg-emerald-600 text-white' : i === step ? 'bg-gray-900 text-white' : 'border border-gray-200 text-gray-400'}`}>{i < step ? <Check className="w-5 h-5" /> : <I className="w-5 h-5" />}</span>
              <span className={`text-[10px] font-bold uppercase ${i < step ? 'text-emerald-700' : i === step ? 'text-gray-900' : 'text-gray-400'}`}>{l}</span></button>{i < STEPS.length - 1 && <span className={`h-0.5 flex-1 ${i < step ? 'bg-gray-900' : 'bg-gray-200'}`} />}</div>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && <Alert>{error}</Alert>}
          {step === 0 && <>
            <div className="rounded-xl border border-gray-200 p-4 space-y-3">
              <p className="text-sm font-semibold"><Chip tone="bg-gray-900 text-white border-gray-900">Section 1</Chip> Legal & Statutory Ownership</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {fld('Owning Legal Company *', <select value={f.companyId} onChange={(e) => { set('companyId', e.target.value); set('gstRegistrationId', ''); }} className={IN}><option value="">-- Select legal entity (company) --</option>{opts(L.orgCompanies).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>)}
                {fld('State GST Registration *', <select value={f.gstRegistrationId} onChange={(e) => set('gstRegistrationId', e.target.value)} className={IN}><option value="">-- Select state GST registration --</option>{L.gstRegs.filter((g) => g.companyId === f.companyId).map((g) => <option key={g.id} value={g.id}>{g.gstin} · {g.state}</option>)}</select>)}
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">{[['Company PAN', company?.pan], ['GSTIN', reg?.gstin], ['GST State', reg?.state]].map(([l, v]) => <div key={l} className="rounded-lg border border-gray-100 p-3"><p className="text-[10px] uppercase text-gray-400">{l}</p><p className="font-mono font-semibold">{v || '—'}</p></div>)}</div>
              <p className="rounded-lg bg-indigo-50 p-3 text-xs text-indigo-800">Statutory invoice series: the default series of the GST registration is used. Manage them in Invoice Series.</p>
            </div>
            <div className="rounded-xl border border-gray-200 p-4 space-y-3">
              <p className="text-sm font-semibold"><Chip tone="bg-gray-900 text-white border-gray-900">Section 2</Chip> Unit / Branch Details</p>
              <span className={LB}>Unit Operational Type *</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">{Object.entries(TYPES).map(([v, l]) => <button key={v} type="button" onClick={() => set('type', v)} aria-pressed={f.type === v} className={`h-10 rounded-lg border text-xs font-semibold ${f.type === v ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-200 text-gray-600'}`}>{l}</button>)}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {fld('Unit / Branch Name *', inp('name', 'e.g. Kozhikode Main Showroom'))}{fld('Store / Unit Code *', inp('code', 'e.g. BR01', { upper: true, mono: true }))}
                {fld('Address', inp('address', 'Building, street'), 'sm:col-span-2')}{fld('City', inp('city', 'e.g. Kozhikode'))}{fld('Pincode', inp('pincode', '673016', { mono: true }))}
                {fld('Phone', inp('phone', '+91 98765 43210'))}{fld('Email', inp('email', 'branch@company.com'))}
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} className="w-4 h-4 accent-gray-900" /> Active</label>
              </div>
            </div>
          </>}
          {step === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {fld('Financial Year', <select value={f.settings.financialYear || ''} onChange={(e) => setS('financialYear', e.target.value)} className={IN}>{fyList().map((y) => <option key={y}>{y}</option>)}</select>)}
              {fld('State', <select value={f.settings.state || ''} onChange={(e) => setS('state', e.target.value)} className={IN}><option value="">{reg ? `From GSTIN: ${reg.state}` : 'Select state'}</option>{L.states.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}</select>)}
              {fld('Country', sinp('country', 'India', 'text'))}
              {fld('Currency', <select value={f.settings.currency} onChange={(e) => setS('currency', e.target.value)} className={IN}>{['INR', 'AED', 'USD', 'EUR', 'GBP', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'SGD'].map((c) => <option key={c}>{c}</option>)}</select>)}
              {fld('Exchange Rate (vs base)', sinp('exchangeRate', '1'))}{fld('Regional Locale', sinp('locale', 'en-IN', 'text'))}
              {fld('Default Bank', <select value={f.settings.defaultBankId || ''} onChange={(e) => setS('defaultBankId', e.target.value)} className={IN}><option value="">Select bank</option>{L.banks.filter((b) => b.companyId === f.companyId).map((b) => <option key={b.id} value={b.id}>{b.bankName}</option>)}</select>)}
              {fld('Bill Date', <input type="date" value={f.billDate || ''} onChange={(e) => set('billDate', e.target.value)} className={IN} />)}
              {fld('Calculation Profile', <select value={f.settings.calcProfile || ''} onChange={(e) => setS('calcProfile', e.target.value)} className={IN}><option value="">Select profile</option>{['Standard (net weight)', 'Touch-wise (pure weight)', 'MRP items'].map((p) => <option key={p}>{p}</option>)}</select>)}
              {fld('Cash Limit (₹)', sinp('cashLimit', '0.00'))}{fld('Refund Limit (₹)', sinp('refundLimit', '0.00'))}{fld('Own Gold Cash %', sinp('ownGoldCashPct', 'e.g. 2.00'))}{fld('Other Gold Cash %', sinp('otherGoldCashPct', 'e.g. 2.00'))}{fld('Fineness Deduct %', sinp('finessDeductPct', 'e.g. 0.50'))}
            </div>
          )}
          {step === 2 && TEMPLATE_FIELDS.map(([group, list]) => (
            <div key={group}><p className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-800">● {group} templates</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">{list.map(([k, l, choices]) => fld(l, <select key={k} value={f.templates[k] || choices[0]} onChange={(e) => set('templates', { ...f.templates, [k]: e.target.value })} className={IN}>{choices.map((c) => <option key={c}>{c}</option>)}</select>))}</div></div>
          ))}
          {step === 3 && (!saved ? needSave('voucher numbering') : (
            <div><p className="mb-3 text-xs text-gray-500">Prefix and next number for this branch's documents. Statutory tax invoices use Invoice Series instead.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">{VOUCHERS.map(([k, l]) => (
                <div key={k} className="flex items-center gap-2"><span className="w-36 text-xs font-semibold text-gray-700">{l}</span>
                  <input value={vs[k]?.prefix || ''} onChange={(e) => setVs({ ...vs, [k]: { ...vs[k], prefix: e.target.value.toUpperCase() } })} placeholder="Prefix" className={`${IN} font-mono`} aria-label={`${l} prefix`} />
                  <input value={vs[k]?.next ?? ''} onChange={(e) => setVs({ ...vs, [k]: { ...vs[k], next: e.target.value } })} placeholder="Next no." inputMode="numeric" className={`${IN} w-28`} aria-label={`${l} next number`} /></div>
              ))}</div></div>
          ))}
          {step === 4 && (!saved ? needSave('integrations') : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[['whatsappNumber', 'WhatsApp Business Number', '+91 98765 43210'], ['smsSenderId', 'SMS Sender ID', 'e.g. NISHKA'], ['upiVpa', 'UPI ID for QR Payments', 'shop@okhdfc'], ['einvoiceUser', 'E-Invoice Portal Username', ''], ['ewayBillUser', 'E-Way Bill Portal Username', '']].map(([k, l, ph]) => fld(l, <input key={k} value={ig[k] || ''} onChange={(e) => setIg({ ...ig, [k]: e.target.value })} placeholder={ph} className={IN} />))}
              <p className="sm:col-span-2 text-[11px] text-gray-400">Passwords and API keys are not stored here; they are kept in the server settings.</p>
            </div>
          ))}
          {step === 5 && (!saved ? needSave('cash denominations') : (
            <div><p className="mb-3 text-xs text-gray-500">Notes and coins counted at this branch (used by the cash count reports).</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">{DENOMS.map((d) => <label key={d} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${dn.includes(d) ? 'border-emerald-300 bg-emerald-50' : 'border-gray-200'}`}><input type="checkbox" className="accent-emerald-600" checked={dn.includes(d)} onChange={() => setDn(dn.includes(d) ? dn.filter((x) => x !== d) : [...dn, d])} /> ₹{d}</label>)}</div></div>
          ))}
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-gray-100">
          <button onClick={() => setStep((s) => s - 1)} disabled={!step} className="flex items-center gap-1 h-10 px-4 rounded-lg border border-gray-200 text-xs font-semibold disabled:opacity-40"><ArrowLeft className="w-4 h-4" /> Back</button>
          <div className="flex gap-2"><button onClick={onClose} className="h-10 px-4 text-xs text-gray-600">Cancel</button>
            {step < STEPS.length - 1 ? <button onClick={next} disabled={busy} className="flex items-center gap-1 h-10 px-5 rounded-lg bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-50">{busy ? 'Saving…' : 'Next Step'} <ArrowRight className="w-4 h-4" /></button>
              : <button onClick={finish} disabled={busy} className="flex items-center gap-1 h-10 px-5 rounded-lg bg-emerald-600 text-white text-xs font-bold uppercase disabled:opacity-50"><Check className="w-4 h-4" /> {busy ? 'Saving…' : 'Complete Setup'}</button>}</div>
        </div>
      </div>
    </div>
  );
}

// ── Company Profile ──────────────────────────────────────

/** Resizes a picked image to at most 256 px and returns a PNG data URL */
const resize = (file) => new Promise((resolve, reject) => {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Choose a PNG, JPG or WEBP image'));
  if (file.size > 2 * 1024 * 1024) return reject(new Error('The image must be 2 MB or smaller'));
  const img = new Image();
  img.onload = () => { const s = Math.min(1, 256 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); resolve(c.toDataURL('image/png')); URL.revokeObjectURL(img.src); };
  img.onerror = () => reject(new Error('Could not read the image'));
  img.src = URL.createObjectURL(file);
});

export function CompanyProfilePage() {
  const L = useLookups(['orgCompanies', 'states', 'banks']);
  const [companyId, setCompanyId] = useState('');
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!companyId && L.orgCompanies.length) setCompanyId(L.orgCompanies[0].id); }, [L.orgCompanies]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(() => { if (companyId) api.get(`/org/profile/${companyId}`).then((r) => setF(r.data)).catch((e) => setMsg({ tone: 'red', text: errText(e, 'Could not load') })); }, [companyId]);
  useEffect(() => { setF(null); load(); }, [load]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => { setBusy(true); setMsg(null); try { setF((await api.put(`/org/profile/${companyId}`, f)).data); setMsg({ tone: 'green', text: 'Profile saved.' }); } catch (e) { setMsg({ tone: 'red', text: errText(e, 'Could not save') }); } finally { setBusy(false); } };
  const pick = async (file) => { try { set('logo', await resize(file)); } catch (e) { setMsg({ tone: 'red', text: e.message }); } };
  const inp = (k, ph) => <input value={f?.[k] || ''} onChange={(e) => set(k, e.target.value)} placeholder={ph} className={IN} />;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHead icon={Briefcase} title="Company Profile" badge="Organization" subtitle="Business identity, tax numbers and billing details" onRefresh={load}>
        {L.orgCompanies.length > 1 && <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={`${IN.replace('w-full ', '')} w-64`} aria-label="Company">{L.orgCompanies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        <button onClick={save} disabled={busy || !f} className="flex items-center gap-1.5 h-10 px-5 rounded-full bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-50"><Save className="w-4 h-4" /> Save Profile</button>
      </PageHead>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!L.orgCompanies.length && <Alert tone="amber">Add a company in Companies first.</Alert>}
      {f && (
        <div className="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-4 items-start">
          <div className="bg-white rounded-2xl shadow-soft p-5 text-center">
            <p className="text-xs font-bold uppercase text-gray-700 mb-3">Business Logo</p>
            <div className="mx-auto w-40 h-40 rounded-2xl border-2 border-dashed border-gray-200 flex items-center justify-center overflow-hidden">{f.logo ? <img src={f.logo} alt="Company logo" className="max-w-full max-h-full object-contain" /> : <Upload className="w-8 h-8 text-gray-300" />}</div>
            <div className="mt-3 flex justify-center gap-2">
              <label className="h-9 px-4 rounded-full border border-gray-200 text-xs font-semibold flex items-center cursor-pointer">Upload<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} /></label>
              {f.logo && <button onClick={() => set('logo', null)} className="h-9 px-4 rounded-full border border-red-200 text-xs font-semibold text-red-600">Remove Logo</button>}</div>
            <p className="mt-2 text-[11px] text-gray-400">Square PNG or JPG, up to 2 MB</p>
          </div>
          <div className="bg-white rounded-2xl shadow-soft p-5 space-y-3">
            <label className="block"><span className={LB}>Company Legal Name *</span>{inp('name')}</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block"><span className={LB}>GSTIN (default registration)</span><input value={f.gstin || ''} readOnly placeholder="Add one in GST Registrations" className={`${IN} bg-gray-50 font-mono`} /></label>
              <label className="block"><span className={LB}>Website</span>{inp('website', 'https://example.com')}</label>
            </div>
            <label className="block"><span className={LB}>Business Address</span><textarea value={f.address || ''} onChange={(e) => set('address', e.target.value)} rows={3} className={`${IN} h-auto py-2 resize-none`} /></label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block"><span className={LB}>City</span>{inp('city')}</label>
              <label className="block"><span className={LB}>State</span><select value={f.state || ''} onChange={(e) => set('state', e.target.value)} className={IN}><option value="">Select state…</option>{L.states.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}</select></label>
              <label className="block"><span className={LB}>Phone Number</span>{inp('phone')}</label>
              <label className="block"><span className={LB}>Email Address</span>{inp('email')}</label>
            </div>
            <div className="pt-3 border-t border-gray-100"><p className="text-xs font-bold uppercase text-gray-700 mb-2"><Building2 className="inline w-4 h-4" /> Primary Bank (for statements & invoices)</p>
              <select value={f.defaultBankId || ''} onChange={(e) => set('defaultBankId', e.target.value)} className={IN} aria-label="Company default bank"><option value="">Select bank from Bank Master…</option>{L.banks.filter((b) => b.companyId === companyId).map((b) => <option key={b.id} value={b.id}>{b.bankName} · {b.accountNo || ''}</option>)}</select>
              <p className="mt-1 text-[11px] text-gray-400">This bank appears as the source bank on statements and printed payment vouchers.</p></div>
            <div className="flex justify-end"><button onClick={save} disabled={busy} className="flex items-center gap-1.5 h-10 px-5 rounded-lg bg-gray-900 text-white text-xs font-bold uppercase disabled:opacity-50"><Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save Changes'}</button></div>
          </div>
        </div>
      )}
    </div>
  );
}


