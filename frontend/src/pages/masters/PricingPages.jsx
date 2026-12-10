import { TrendingUp, Gem, Percent, Tag, Megaphone, Package, Layers, ArrowLeftRight, Globe, CheckCircle2, CalendarClock, Clock, ShieldCheck, Users } from 'lucide-react';
import { ConfigMaster } from './FinanceRatePages.jsx';

// Master → Organization: margin and discount masters (backend /api/pricing)

const Chip = ({ children, tone = 'bg-gray-100 text-gray-700 border-gray-200' }) => <span className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${tone}`}>{children}</span>;
const Status = ({ on }) => <Chip tone={on ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'}>{on ? 'Active' : 'Inactive'}</Chip>;
const opts = (rows, label = (x) => x.name) => (rows || []).map((x) => [x.id, label(x)]);
const any = (v) => v || <i className="text-gray-400">Any</i>;
const n3 = (v) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });

const TYPES = { TRANSFER: 'Branch Transfer', ONLINE: 'Online Sale' };
const TYPE_TONE = { TRANSFER: 'bg-sky-50 text-sky-700 border-sky-200', ONLINE: 'bg-violet-50 text-violet-700 border-violet-200' };
const ROLES = { ADMIN: 'Admin', MANAGER: 'Manager', SALES: 'Sales' };
const ROLE_TONE = { ADMIN: 'bg-purple-50 text-purple-700 border-purple-200', MANAGER: 'bg-blue-50 text-blue-700 border-blue-200', SALES: 'bg-teal-50 text-teal-700 border-teal-200' };
const METHODS = { PERCENT: 'Percentage (%)', PER_PIECE: 'Per Piece (₹)', PER_GRAM: 'Per Gram (₹)' };
const STONE_METHODS = { PERCENT: 'Percentage (%)', PER_PIECE: 'Per Piece (₹)', PER_CARAT: 'Per Carat (₹)' };
const value = (method, v) => (method === 'PERCENT' ? `${n3(v)}%` : `₹${n3(v)} ${method === 'PER_PIECE' ? '/ piece' : method === 'PER_GRAM' ? '/ g' : '/ ct'}`);
const STATUS = [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']];
const route = (r) => (r.type === 'ONLINE' ? <><b>{r.fromBranch || 'Any branch'}</b> <Globe className="inline w-3 h-3 text-violet-500" /> Online</>
  : <><b>{r.fromBranch || 'Any'}</b> <ArrowLeftRight className="inline w-3 h-3 text-gray-400" /> <b>{r.toBranch || 'Any'}</b></>);
const marginStats = (s) => [['Total Rules', s.total, Layers, 'bg-gray-50 text-gray-600'], ['Active', s.active, CheckCircle2, 'bg-emerald-50 text-emerald-600'], ['Transfer', s.transfer, ArrowLeftRight, 'bg-sky-50 text-sky-600'], ['Online', s.online, Globe, 'bg-violet-50 text-violet-600']];
const roleStats = (s) => [['Total Limits', s.total, Layers, 'bg-gray-50 text-gray-600'], ['Sales', s.sales, Users, 'bg-teal-50 text-teal-600'], ['Manager', s.manager, Users, 'bg-blue-50 text-blue-600'], ['Admin', s.admin, ShieldCheck, 'bg-purple-50 text-purple-600']];
const branchFields = [
  { k: 'type', label: 'Margin Type', type: 'select', empty: false, options: () => Object.entries(TYPES), span: 'sm:col-span-2' },
  { k: 'fromBranchId', label: 'From Branch', type: 'select', empty: 'Any branch', options: (L) => opts(L.branches) },
  { k: 'toBranchId', label: 'To Branch', type: 'select', empty: 'Any branch', options: (L) => opts(L.branches), show: (f) => f.type !== 'ONLINE' },
];

const MARGINS = {
  base: '/pricing', entity: 'margins', icon: TrendingUp, title: 'Margin Master', badge: 'Transfer & Online', subtitle: 'Margin added on metal value or making charge when stock moves between branches or sells online', plural: 'margin rules',
  addLabel: 'Add Margin', searchHint: 'Search by branch or category…', lookups: ['branches', 'categories'], toggle: true, stats: marginStats,
  filters: [{ k: 'type', all: 'All Types', options: () => Object.entries(TYPES) }, { k: 'branchId', all: 'All Branches', options: (L) => opts(L.branches) }, { k: 'categoryId', all: 'All Categories', options: (L) => opts(L.categories) }, { k: 'status', all: 'All Status', options: () => STATUS }],
  columns: [['Type', (r) => <Chip tone={TYPE_TONE[r.type]}>{TYPES[r.type]}</Chip>], ['Route', route], ['Category', (r) => any(r.category)], ['Calculated On', (r) => (r.calcOn === 'METAL' ? 'Metal value' : 'Making charge')],
    ['Method', (r) => METHODS[r.method]], ['Margin', (r) => <b className="font-mono">{value(r.method, r.value)}</b>, 'right'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add Margin Rule', subtitle: 'Empty branch or category means any', submit: 'Save Margin', sections: [{ fields: [...branchFields,
    { k: 'categoryId', label: 'Category', type: 'select', empty: 'Any category', options: (L) => opts(L.categories), span: 'sm:col-span-2' },
    { k: 'calcOn', label: 'Calculate On', type: 'select', empty: false, options: () => [['MAKING', 'Making charge'], ['METAL', 'Metal value']] },
    { k: 'method', label: 'Method', type: 'select', empty: false, options: () => Object.entries(METHODS) },
    { k: 'value', label: 'Margin Value', type: 'number', required: true, placeholder: '0.00', hint: '% for percentage, otherwise rupees' },
    { k: 'isActive', label: 'Active', type: 'check', span: '' },
  ] }], defaults: { type: 'TRANSFER', calcOn: 'MAKING', method: 'PERCENT' } },
};

const STONE_MARGINS = {
  base: '/pricing', entity: 'stone-margins', icon: Gem, title: 'Stone Margin Master', badge: 'Transfer & Online', subtitle: 'Margin on stone value for branch transfers and online sales', plural: 'stone margin rules',
  addLabel: 'Add Stone Margin', searchHint: 'Search by branch, stone or stone type…', lookups: ['branches', 'stoneTypes', 'stones'], toggle: true, stats: marginStats,
  filters: [{ k: 'type', all: 'All Types', options: () => Object.entries(TYPES) }, { k: 'branchId', all: 'All Branches', options: (L) => opts(L.branches) }, { k: 'stoneTypeId', all: 'All Stone Types', options: (L) => opts(L.stoneTypes) }, { k: 'status', all: 'All Status', options: () => STATUS }],
  columns: [['Type', (r) => <Chip tone={TYPE_TONE[r.type]}>{TYPES[r.type]}</Chip>], ['Route', route], ['Stone Type', (r) => any(r.stoneType)], ['Stone', (r) => any(r.stone)],
    ['Method', (r) => STONE_METHODS[r.method]], ['Margin', (r) => <b className="font-mono">{value(r.method, r.value)}</b>, 'right'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add Stone Margin Rule', subtitle: 'Empty branch, stone type or stone means any', submit: 'Save Margin', sections: [{ fields: [...branchFields,
    { k: 'stoneTypeId', label: 'Stone Type', type: 'select', empty: 'Any stone type', options: (L) => opts(L.stoneTypes), clears: ['stoneId'] },
    { k: 'stoneId', label: 'Stone', type: 'select', empty: 'Any stone', options: (L, f) => opts(L.stones.filter((s) => !f.stoneTypeId || s.typeId === f.stoneTypeId)) },
    { k: 'method', label: 'Method', type: 'select', empty: false, options: () => Object.entries(STONE_METHODS) },
    { k: 'value', label: 'Margin Value', type: 'number', required: true, placeholder: '0.00', hint: '% for percentage, otherwise rupees' },
    { k: 'isActive', label: 'Active', type: 'check' },
  ] }], defaults: { type: 'TRANSFER', method: 'PERCENT' } },
};

const roleBanner = (what) => <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-800">The highest {what} discount each role may give at billing. When several rules fit, the most specific one wins (product, then category, then branch). A role with no rule can give no discount. Billing will apply these limits once the sales module is built.</div>;

const DISCOUNTS = {
  base: '/pricing', entity: 'discounts', icon: Percent, title: 'Discount Master', badge: 'Role Limits', subtitle: 'Maximum making charge discount by role, branch, category and product', plural: 'discount limits',
  addLabel: 'Add Discount Limit', searchHint: 'Search by role, branch, category or product…', lookups: ['branches', 'categories', 'products'], toggle: true, stats: roleStats, banner: roleBanner('making charge'),
  filters: [{ k: 'role', all: 'All Roles', options: () => Object.entries(ROLES) }, { k: 'branchId', all: 'All Branches', options: (L) => [['ALL', 'Any branch rules'], ...opts(L.branches)] }, { k: 'categoryId', all: 'All Categories', options: (L) => opts(L.categories) }, { k: 'status', all: 'All Status', options: () => STATUS }],
  columns: [['Role', (r) => <Chip tone={ROLE_TONE[r.role]}>{ROLES[r.role]}</Chip>], ['Branch', (r) => any(r.branch)], ['Category', (r) => any(r.category)], ['Product', (r) => any(r.product)],
    ['Max Discount', (r) => <b className="font-mono">{n3(r.maxPct)}%</b>, 'right'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add Discount Limit', subtitle: 'Empty branch, category or product means any', submit: 'Save Limit', sections: [{ fields: [
    { k: 'role', label: 'Role', type: 'select', empty: false, options: () => Object.entries(ROLES) },
    { k: 'branchId', label: 'Branch', type: 'select', empty: 'Any branch', options: (L) => opts(L.branches) },
    { k: 'categoryId', label: 'Category', type: 'select', empty: 'Any category', options: (L) => opts(L.categories), clears: ['productId'] },
    { k: 'productId', label: 'Product', type: 'select', empty: 'Any product', options: (L, f) => opts(L.products.filter((p) => !f.categoryId || p.categoryId === f.categoryId)) },
    { k: 'maxPct', label: 'Maximum Discount %', type: 'number', required: true, placeholder: 'e.g. 10' },
    { k: 'isActive', label: 'Enabled', type: 'check', span: '' },
  ] }], defaults: { role: 'SALES' } },
};

const STONE_DISCOUNTS = {
  base: '/pricing', entity: 'stone-discounts', icon: Gem, title: 'Stone Discount Master', badge: 'Role Limits', subtitle: 'Maximum stone value discount by role, branch and stone', plural: 'stone discount limits',
  addLabel: 'Add Stone Discount', searchHint: 'Search by role, branch or stone…', lookups: ['branches', 'stoneTypes', 'stones'], toggle: true, stats: roleStats, banner: roleBanner('stone'),
  filters: [{ k: 'role', all: 'All Roles', options: () => Object.entries(ROLES) }, { k: 'branchId', all: 'All Branches', options: (L) => [['ALL', 'Any branch rules'], ...opts(L.branches)] }, { k: 'stoneTypeId', all: 'All Stone Types', options: (L) => opts(L.stoneTypes) }, { k: 'status', all: 'All Status', options: () => STATUS }],
  columns: [['Role', (r) => <Chip tone={ROLE_TONE[r.role]}>{ROLES[r.role]}</Chip>], ['Branch', (r) => any(r.branch)], ['Stone Type', (r) => any(r.stoneType)], ['Stone', (r) => any(r.stone)],
    ['Max Discount', (r) => <b className="font-mono">{n3(r.maxPct)}%</b>, 'right'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add Stone Discount Limit', subtitle: 'Empty branch, stone type or stone means any', submit: 'Save Limit', sections: [{ fields: [
    { k: 'role', label: 'Role', type: 'select', empty: false, options: () => Object.entries(ROLES) },
    { k: 'branchId', label: 'Branch', type: 'select', empty: 'Any branch', options: (L) => opts(L.branches) },
    { k: 'stoneTypeId', label: 'Stone Type', type: 'select', empty: 'Any stone type', options: (L) => opts(L.stoneTypes), clears: ['stoneId'] },
    { k: 'stoneId', label: 'Stone', type: 'select', empty: 'Any stone', options: (L, f) => opts(L.stones.filter((s) => !f.stoneTypeId || s.typeId === f.stoneTypeId)) },
    { k: 'maxPct', label: 'Maximum Discount %', type: 'number', required: true, placeholder: 'e.g. 15' },
    { k: 'isActive', label: 'Enabled', type: 'check', span: '' },
  ] }], defaults: { role: 'SALES' } },
};

const SCOPES = { ALL: 'All items', CATEGORY: 'Category', PURITY: 'Purity', PRODUCT: 'Product', COLLECTION: 'Collection', DESIGN: 'Design', BARCODE: 'Barcode' };
const SCOPE_OPTS = { CATEGORY: (L) => opts(L.categories), PURITY: (L) => opts(L.purities), PRODUCT: (L) => opts(L.products), COLLECTION: (L) => opts(L.collections), DESIGN: (L) => opts(L.models, (m) => `${m.designCode} · ${m.name}`) };
const PROMO_TONE = { LIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200', SCHEDULED: 'bg-sky-50 text-sky-700 border-sky-200', EXPIRED: 'bg-gray-100 text-gray-500 border-gray-200', DISABLED: 'bg-amber-50 text-amber-700 border-amber-200' };
const ddmmyy = (s) => (s ? s.split('-').reverse().join('/') : '');

const PROMOTIONS = {
  base: '/pricing', entity: 'promotions', icon: Megaphone, title: 'Promotional Discount', badge: 'Campaigns', subtitle: 'Time-bound making charge and stone discounts for chosen items', plural: 'promotions',
  addLabel: 'New Promotion', searchHint: 'Search by name or code…', lookups: ['branches', 'categories', 'purities', 'products', 'collections', 'models'], toggle: true,
  stats: (s) => [['Total Promotions', s.total, Megaphone, 'bg-gray-50 text-gray-600'], ['Live Now', s.live, CheckCircle2, 'bg-emerald-50 text-emerald-600'], ['Scheduled', s.scheduled, CalendarClock, 'bg-sky-50 text-sky-600'], ['Expired', s.expired, Clock, 'bg-gray-50 text-gray-500']],
  filters: [{ k: 'status', all: 'All Status', options: () => [['LIVE', 'Live'], ['SCHEDULED', 'Scheduled'], ['EXPIRED', 'Expired'], ['DISABLED', 'Disabled']] }, { k: 'scopeType', all: 'All Scopes', options: () => Object.entries(SCOPES) }, { k: 'branchId', all: 'All Branches', options: (L) => [['ALL', 'All-branch promotions'], ...opts(L.branches)] }],
  columns: [['Promotion', (r) => <><b className="block text-gray-900">{r.name}</b><span className="font-mono text-[10px] text-gray-400">{r.code}</span></>], ['Applies To', (r) => <><Chip>{SCOPES[r.scopeType]}</Chip><span className="block mt-1 max-w-[14rem] truncate text-[11px] text-gray-500" title={r.scope.join(', ')}>{r.scope.join(', ')}</span></>],
    ['Branch', (r) => r.branch || <i className="text-gray-400">All</i>], ['Weight', (r) => (r.wtTo ? `${n3(r.wtFrom)} – ${n3(r.wtTo)} g` : <i className="text-gray-400">Any</i>)],
    ['MC Off', (r) => <b className="font-mono">{n3(r.mcPct)}%</b>, 'right'], ['Stone Off', (r) => <b className="font-mono">{n3(r.stonePct)}%</b>, 'right'], ['Period', (r) => <span className="whitespace-nowrap">{ddmmyy(r.startDate)} – {ddmmyy(r.endDate)}</span>],
    ['Status', (r) => <Chip tone={PROMO_TONE[r.status]}>{r.status}</Chip>]],
  form: { title: 'New Promotional Discount', subtitle: 'Discount on making charge and stone value for a period', submit: 'Create Promotion', wide: true, sections: [
    { title: 'Promotion', cols: 'grid-cols-1 sm:grid-cols-3', fields: [
      { k: 'code', label: 'Promotion Code', required: true, placeholder: 'e.g. DIWALI26', upper: true, mono: true }, { k: 'name', label: 'Promotion Name', required: true, placeholder: 'e.g. Diwali Making Charge Offer', span: 'sm:col-span-2' },
      { k: 'branchId', label: 'Branch', type: 'select', empty: 'All branches', options: (L) => opts(L.branches) }, { k: 'startDate', label: 'Start Date', type: 'date', required: true }, { k: 'endDate', label: 'End Date', type: 'date', required: true },
    ] },
    { title: 'Applies To', cols: 'grid-cols-1 sm:grid-cols-3', fields: [
      { k: 'scopeType', label: 'Scope', type: 'select', empty: false, options: () => Object.entries(SCOPES), clears: ['scopeIds'] },
      { k: 'wtFrom', label: 'Weight From (g, optional)', type: 'number', placeholder: '0.000' }, { k: 'wtTo', label: 'Weight To (g, optional)', type: 'number', placeholder: '0.000' },
      { k: 'scopeIds', label: 'Choose items', type: 'multi', options: (L, f) => (SCOPE_OPTS[f.scopeType] ? SCOPE_OPTS[f.scopeType](L) : []), show: (f) => !!SCOPE_OPTS[f.scopeType], span: 'sm:col-span-3' },
      { k: 'scopeIds', label: 'Barcodes', type: 'textarea', placeholder: 'One or more barcodes, separated by commas or new lines', show: (f) => f.scopeType === 'BARCODE', span: 'sm:col-span-3' },
    ] },
    { title: 'Discount', cols: 'grid-cols-1 sm:grid-cols-3', fields: [
      { k: 'mcPct', label: 'Making Charge Discount %', type: 'number', placeholder: '0' }, { k: 'stonePct', label: 'Stone Discount %', type: 'number', placeholder: '0' },
      { k: 'isActive', label: 'Enabled', type: 'check', span: '' },
    ] },
  ], defaults: () => { const d = new Date().toLocaleDateString('en-CA'); return { scopeType: 'CATEGORY', startDate: d, endDate: d, mcPct: '0', stonePct: '0' }; } },
};

const PACKAGES = {
  base: '/pricing', entity: 'packages', icon: Package, title: 'Package Discount', badge: 'MC Bands', subtitle: 'Pieces whose making charge falls in a band are billed at a target making charge', plural: 'packages',
  addLabel: 'Add Package', searchHint: 'Search packages…', lookups: ['branches', 'categories', 'purities', 'products', 'collections'], toggle: true,
  stats: (s) => [['Total Packages', s.total, Package, 'bg-gray-50 text-gray-600'], ['Active', s.active, CheckCircle2, 'bg-emerald-50 text-emerald-600'], ['Inactive', s.inactive, Tag, 'bg-gray-50 text-gray-500']],
  filters: [{ k: 'branchId', all: 'All Branches', options: (L) => [['ALL', 'All-branch packages'], ...opts(L.branches)] }, { k: 'categoryId', all: 'All Categories', options: (L) => opts(L.categories) }, { k: 'status', all: 'All Status', options: () => STATUS }],
  columns: [['Package', (r) => <b className="text-gray-900">{r.name}</b>], ['Branch', (r) => r.branch || <i className="text-gray-400">All</i>], ['Filters', (r) => <span className="text-[11px] text-gray-600">{[r.category, r.purity, r.product, r.collection].filter(Boolean).join(' · ') || <i className="text-gray-400">All items</i>}</span>],
    ['MC Band', (r) => <span className="font-mono">{n3(r.mcFrom)}% – {n3(r.mcTo)}%</span>], ['Target MC', (r) => <b className="font-mono text-emerald-700">{n3(r.targetMc)}%</b>, 'right'], ['Status', (r) => <Status on={r.isActive} />]],
  form: { title: 'Add Package Discount', subtitle: 'Empty filters mean any', submit: 'Save Package', sections: [
    { fields: [
      { k: 'name', label: 'Package Name', required: true, placeholder: 'e.g. Gold chains 14–18% → 12%', span: 'sm:col-span-2' },
      { k: 'branchId', label: 'Branch', type: 'select', empty: 'All branches', options: (L) => opts(L.branches) },
      { k: 'categoryId', label: 'Category', type: 'select', empty: 'Any category', options: (L) => opts(L.categories), clears: ['productId'] },
      { k: 'purityId', label: 'Purity', type: 'select', empty: 'Any purity', options: (L) => opts(L.purities) },
      { k: 'productId', label: 'Product', type: 'select', empty: 'Any product', options: (L, f) => opts(L.products.filter((p) => !f.categoryId || p.categoryId === f.categoryId)) },
      { k: 'collectionId', label: 'Collection', type: 'select', empty: 'Any collection', options: (L) => opts(L.collections), span: 'sm:col-span-2' },
    ] },
    { title: 'Making Charge', cols: 'grid-cols-1 sm:grid-cols-3', fields: [
      { k: 'mcFrom', label: 'MC From %', type: 'number', required: true, placeholder: 'e.g. 14' }, { k: 'mcTo', label: 'MC To %', type: 'number', required: true, placeholder: 'e.g. 18' },
      { k: 'targetMc', label: 'Target MC %', type: 'number', required: true, placeholder: 'e.g. 12' }, { k: 'isActive', label: 'Active', type: 'check' },
    ] },
  ] },
};

export const MarginPage = () => <ConfigMaster cfg={MARGINS} />;
export const StoneMarginPage = () => <ConfigMaster cfg={STONE_MARGINS} />;
export const DiscountPage = () => <ConfigMaster cfg={DISCOUNTS} />;
export const StoneDiscountPage = () => <ConfigMaster cfg={STONE_DISCOUNTS} />;
export const PromotionsPage = () => <ConfigMaster cfg={PROMOTIONS} />;
export const PackagesPage = () => <ConfigMaster cfg={PACKAGES} />;
