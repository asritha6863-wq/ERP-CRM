// Access catalogue for User Management: modules → sections → pages. Ids match the Sidebar item ids,
// and the backend checks the same ids (backend/src/utils/access.js).
//   ADMIN              → everything
//   permissions = null → CRM (except its masters) and the Catalog; Finance, Inventory and Masters need a grant
//   permissions = [..] → only the ticked pages
// User Management and Data Backup stay ADMIN-only and are not listed.
import { FINANCE_GROUPS, FINANCE_ITEMS } from '../components/layout/financeMenu.js';
import { INVENTORY_GROUPS, INVENTORY_ITEMS } from '../components/layout/inventoryMenu.js';
import { SALES_GROUPS, SALES_ITEMS } from '../components/layout/salesMenu.js';
import { SCHEME_GROUPS, SCHEME_ITEMS } from '../components/layout/schemeMenu.js';
import { PERFORMANCE_GROUPS, PERFORMANCE_ITEMS } from '../components/layout/performanceMenu.js';
import { IMPORT_GROUPS, IMPORT_ITEMS } from '../components/layout/importMenu.js';
import { REPORT_CENTER_GROUPS, REPORT_CENTER_ITEMS } from '../components/layout/reportCenterMenu.js';

// Products & Items masters: [url kind, menu label]
export const PRODUCT_ITEMS = [
  ['products', 'Product Master'],
  ['models', 'Model Master'],
  ['design-names', 'Design Name Master'],
  ['forms', 'Form Master'],
  ['sub-collections', 'Sub Collection Master'],
  ['categories', 'Category Master'],
  ['product-categories', 'Product Category Master'],
  ['sub-categories', 'Sub-Category Master'],
  ['brands', 'Brand Master'],
  ['labs', 'Lab Master'],
  ['sizes', 'Sizes Master'],
  ['genders', 'Gender Master'],
  ['metal-colors', 'Metal Color Master'],
  ['collections', 'Collection Master'],
  ['workstyles', 'Workstyle Master'],
  ['articles', 'Article Master'],
  ['sku-design-code', 'SKU Design Code Alteration'],
];

const CRM_SECTIONS = [
  { id: 'customers', label: 'Customers', path: '/customers' },
  { id: 'sales-pipeline', label: 'Sales Pipeline', children: [
    { id: 'leads', label: 'Leads', path: '/leads' },
    { id: 'instore-leads', label: 'Instore Leads', path: '/instore-leads' },
    { id: 'pending-calls', label: 'Pending Calls', path: '/pending-calls' },
    { id: 'pipeline', label: 'Deals Pipeline', path: '/pipeline' },
    { id: 'contacts', label: 'Contacts', path: '/contacts' },
  ] },
  { id: 'customer-management', label: 'Customer Management', children: [
    { id: 'customer-intelligence', label: 'Customer Intelligence', path: '/customer-intelligence' },
    { id: 'interaction-logs', label: 'Interaction Logs', path: '/interaction-logs' },
    { id: 'customer-segmentation', label: 'Customer Segmentation', path: '/customer-segmentation' },
    { id: 'marriage-purchase', label: 'Marriage Purchase', path: '/marriage-purchase' },
  ] },
  { id: 'engagement', label: 'Engagement', children: [
    { id: 'remainder-center', label: 'Remainder Center', path: '/engagement/reminders' },
    { id: 'campaign-manager', label: 'Campaign Manager', path: '/engagement/campaigns' },
    { id: 'celebration', label: 'Celebration', path: '/engagement/celebration' },
  ] },
  { id: 'performance-analytics', label: 'Performance Analytics', children: [
    { id: 'sales-performance', label: 'Sales Performance', path: '/analytics/sales' },
    { id: 'location-wise-sales', label: 'Location Wise Sales', path: '/analytics/location' },
    { id: 'crm-analytics', label: 'CRM Analytics', path: '/analytics/crm' },
  ] },
  { id: 'reports', label: 'Reports', children: [
    { id: 'lead-report', label: 'Lead Report', path: '/reports/leads' },
    { id: 'instore-lead-report', label: 'Instore Lead Report', path: '/reports/instore-leads' },
    { id: 'bde-wise-report', label: 'BDE Wise Report', path: '/reports/bde' },
    { id: 'customer-feedback-report', label: 'Customer Feedback Report', path: '/reports/customer-feedback' },
    { id: 'incentive-report', label: 'Incentive Report', path: '/reports/incentive' },
  ] },
  { id: 'activity', label: 'Activity', children: [
    { id: 'customer-feed', label: 'Customer Feed', path: '/activity/feed' },
    { id: 'tasks', label: 'Tasks', path: '/activity/tasks' },
  ] },
  { id: 'visits', label: 'Visits', children: [
    { id: 'visit-management', label: 'Visit Management', path: '/visits/management' },
    { id: 'visit-report', label: 'Visit Report', path: '/visits/report' },
  ] },
  { id: 'appointments', label: 'Appointments', children: [
    { id: 'appointment-desk', label: 'Appointment Desk', path: '/appointments/desk' },
  ] },
  { id: 'bde-field', label: 'BDE Field Marketing', children: [
    { id: 'bde-field-visit', label: 'My Field Visit', path: '/bde-field/visit' },
    { id: 'bde-field-visits', label: 'All Field Visits', path: '/bde-field/visits' },
    { id: 'bde-live-map', label: 'Live Location Map', path: '/bde-field/live-map' },
  ] },
  { id: 'masters', label: 'Masters', children: [
    { id: 'stage-master', label: 'Stage Master', path: '/masters/stage' },
    { id: 'area-master', label: 'Area Master', path: '/masters/areas' },
    { id: 'location-master', label: 'Location Master', path: '/masters/locations' },
    { id: 'lead-source', label: 'Lead Source Master', path: '/masters/lead-sources' },
    { id: 'channel', label: 'Channel Master', path: '/masters/channels' },
    { id: 'lead-status', label: 'Lead Status Master', path: '/masters/lead-statuses' },
  ] },
];

const grouped = (groups, items) => groups
  .map((g) => ({ id: `grp-${g.id}`, label: g.label, children: items.filter((i) => g.match(i.id)).map(({ id, label, path }) => ({ id, label, path })) }))
  .filter((g) => g.children.length);

export const ACCESS_MODULES = [
  { id: 'crm', label: 'CRM', sections: CRM_SECTIONS },
  { id: 'catalog', label: 'Catalog', sections: [{ id: 'catalog', label: 'Catalog', path: '/catalog' }] },
  { id: 'master', label: 'Master', sections: [
    { id: 'grp-products-items', label: 'Products & Items', children: PRODUCT_ITEMS.map(([kind, label]) => ({ id: `pm-${kind}`, label, path: `/masters/items/${kind}` })) },
    { id: 'grp-stones', label: 'Stones & Suppliers', children: [
      { id: 'sm-stones', label: 'Stone Master', path: '/masters/stones' },
      { id: 'sm-stone-attributes', label: 'Stone Attributes', path: '/masters/stone-attributes' },
      { id: 'sm-purities', label: 'Purity Master', path: '/masters/items/purities' },
      { id: 'suppliers', label: 'Supplier Master', path: '/masters/items/suppliers' },
    ] },
    { id: 'grp-system', label: 'System Configuration', children: [
      { id: 'sys-invoice-settings', label: 'Invoice Settings', path: '/masters/invoice-settings' },
      { id: 'label-designs', label: 'Label Designer', path: '/masters/items/label-designs' },
      { id: 'sys-transaction-types', label: 'Transaction Type Master', path: '/masters/transaction-types' },
      { id: 'sys-purchase-types', label: 'Purchase Type Master', path: '/masters/purchase-types' },
      { id: 'sys-process-types', label: 'Process Type Master', path: '/masters/process-types' },
      { id: 'sys-weighing-scale', label: 'Weighing Scale', path: '/masters/weighing-scale' },
    ] },
    { id: 'grp-finance-rates', label: 'Finance & Rates', children: [
      { id: 'fr-metal-rates', label: 'Metal Rates', path: '/masters/metal-rates' },
      { id: 'fr-banks', label: 'Bank Master', path: '/masters/banks' },
      { id: 'fr-payment-methods', label: 'Payment Method Master', path: '/masters/payment-methods' },
      { id: 'fr-tds', label: 'TDS Master', path: '/masters/tds' },
      { id: 'fr-advance-plans', label: 'Advance Plan Master', path: '/masters/advance-plans' },
      { id: 'fr-other-charges', label: 'Other Charges Master', path: '/masters/other-charges' },
      { id: 'fr-making-charges', label: 'Making Charges Agreement', path: '/masters/making-charges' },
      { id: 'fr-buyback', label: 'Buy Back Policy Master', path: '/masters/buyback-policies' },
    ] },
    { id: 'grp-organisation', label: 'Organisation & Setup', children: [
      { id: 'org-organization', label: 'Organization', path: '/masters/organization' },
      { id: 'companies', label: 'Companies', path: '/masters/companies' },
      { id: 'org-gst', label: 'GST Registrations', path: '/masters/gst-registrations' },
      { id: 'branches', label: 'Units & Branches', path: '/masters/branches' },
      { id: 'org-invoice-series', label: 'Invoice Series', path: '/masters/invoice-series' },
      { id: 'org-counters', label: 'Counter Master', path: '/masters/counters' },
      { id: 'org-company-profile', label: 'Company Profile', path: '/masters/company-profile' },
      { id: 'org-margin', label: 'Margin Master', path: '/masters/margins' },
      { id: 'org-stone-margin', label: 'Stone Margin Master', path: '/masters/stone-margins' },
      { id: 'org-discount', label: 'Discount Master', path: '/masters/discounts' },
      { id: 'org-stone-discount', label: 'Stone Discount Master', path: '/masters/stone-discounts' },
      { id: 'org-promo', label: 'Promotional Discount', path: '/masters/promotions' },
      { id: 'org-package', label: 'Package Discount', path: '/masters/package-discounts' },
      { id: 'org-states', label: 'State Master', path: '/masters/states' },
      { id: 'contact-types', label: 'Contact Types', path: '/masters/contact-types' },
      { id: 'customer-categories', label: 'Customer Categories', path: '/masters/customer-categories' },
      { id: 'pipeline-stages', label: 'Pipeline Stages', path: '/masters/pipeline-stages' },
      { id: 'lost-reasons', label: 'Lost Reasons', path: '/masters/lost-reasons' },
    ] },
  ] },
  { id: 'finance', label: 'Finance', sections: grouped(FINANCE_GROUPS, FINANCE_ITEMS) },
  { id: 'inventory', label: 'Inventory', sections: grouped(INVENTORY_GROUPS, INVENTORY_ITEMS) },
  { id: 'sales', label: 'Sales', sections: grouped(SALES_GROUPS, SALES_ITEMS) },
  { id: 'schemes', label: 'Schemes', sections: grouped(SCHEME_GROUPS, SCHEME_ITEMS) },
  { id: 'performance', label: 'Performance', sections: grouped(PERFORMANCE_GROUPS, PERFORMANCE_ITEMS) },
  { id: 'imports', label: 'Excel Import', sections: grouped(IMPORT_GROUPS, IMPORT_ITEMS) },
  { id: 'reportcenter', label: 'Reports', sections: grouped(REPORT_CENTER_GROUPS, REPORT_CENTER_ITEMS) },
];
// Kept for older imports: the CRM part of the catalogue
export const ACCESS_MENU = CRM_SECTIONS;

/** Page ids of a section (a section is either a page itself or a group of pages) */
export const sectionIds = (s) => (s.children ? s.children.map((x) => x.id) : [s.id]);
export const moduleIds = (m) => m.sections.flatMap(sectionIds);
const LEAVES = ACCESS_MODULES.flatMap((m) => m.sections.flatMap((s) => (s.children ? s.children : [s])));
export const ALL_ACCESS_IDS = LEAVES.map((l) => l.id);

// CRM masters: need an explicit grant (as before)
export const MASTER_IDS = ['stage-master', 'area-master', 'location-master', 'lead-source', 'channel', 'lead-status'];
// Pages a user without a custom list cannot open: CRM masters and everything in Master, Finance and Inventory
const GRANT_ONLY = new Set([...MASTER_IDS, ...['master', 'finance', 'inventory', 'sales', 'schemes', 'performance', 'imports', 'reportcenter'].flatMap((id) => moduleIds(ACCESS_MODULES.find((m) => m.id === id)))]);
/** The pages ticked when an admin first switches a user to a custom list (the role defaults) */
export const DEFAULT_ACCESS_IDS = ALL_ACCESS_IDS.filter((id) => !GRANT_ONLY.has(id));
const ADMIN_ONLY_PREFIXES = ['/masters', '/finance', '/inventory', '/sales', '/schemes', '/performance', '/imports', '/report-center'];

export function canAccessId(user, id) {
  if (!user) return false;
  if (user.role === 'ADMIN' || id === 'dashboard') return true;
  if (!Array.isArray(user.permissions)) return !GRANT_ONLY.has(id) && !id.startsWith('fin-') && !id.startsWith('inv-') && !id.startsWith('sal-') && !id.startsWith('sch-') && !id.startsWith('prf-') && !id.startsWith('imp-') && !id.startsWith('rpt-') && !id.startsWith('pm-');
  return user.permissions.includes(id);
}
/** The catalogue page a path belongs to (longest matching path), if any */
export function leafFor(pathname) {
  return LEAVES.filter((l) => l.path && (pathname === l.path || pathname.startsWith(l.path + '/')))
    .sort((a, b) => b.path.length - a.path.length)[0] || null;
}
export function canAccessPath(user, pathname) {
  const leaf = leafFor(pathname);
  if (leaf) return canAccessId(user, leaf.id);
  return !(ADMIN_ONLY_PREFIXES.some((p) => pathname.startsWith(p)) && user?.role !== 'ADMIN');
}
export function firstAllowedPath(user) {
  const leaf = LEAVES.find((l) => l.path && canAccessId(user, l.id));
  return leaf ? leaf.path : '/dashboard';
}
