import {
  PieChart, Activity, Database, DollarSign, LayoutGrid, FileText, CheckCircle2, FileMinus, Truck, History, ClipboardList, Wallet, Users, HandCoins,
} from 'lucide-react';

// SALES section of the sidebar. [group, id, label, icon]; order is the order shown in the menu.
// Screens not built yet open a "coming soon" page.
const ITEMS = [
  ['transactions', 'cash-counter',      'Cash Counter',           DollarSign],
  ['transactions', 'retail-pos',        'Retail POS',             LayoutGrid],
  ['transactions', 'b2b-pos',           'B2B Sales POS',          LayoutGrid],
  ['transactions', 'wholesale-billing', 'Wholesale Billing',      LayoutGrid],
  ['transactions', 'estimates',         'Sale (Estimates)',       FileText],
  ['transactions', 'return-approval',   'Sales Return Approval',  CheckCircle2],
  ['transactions', 'credit-notes',      'Credit Notes (GST)',     FileMinus],
  ['transactions', 'delivery-challan',  'Delivery Challan',       Truck],
  ['reports',      'sales-history',     'Sales History',          History],
  ['reports',      'estimate-history',  'Estimate History',       ClipboardList],
  ['master',       'customers',         'Customer',               Users],
  ['master',       'customer-advance',  'Customer Advance',       HandCoins],
  ['master',       'credit-management', 'Credit Management',      Wallet],
];

export const SALES_GROUPS = [
  // Shown as a plain row above the groups
  { id: 'dashboard',    label: 'Sales Dashboard', icon: PieChart, flat: true, match: (id) => id === 'sal-dashboard' },
  { id: 'transactions', label: 'Transactions',    icon: Activity, match: (id) => id.startsWith('sal-transactions-') },
  { id: 'reports',      label: 'Reports',         icon: PieChart, match: (id) => id.startsWith('sal-reports-') },
  { id: 'master',       label: 'Master',          icon: Database, match: (id) => id.startsWith('sal-master-') },
];

export const SALES_ITEMS = [
  { id: 'sal-dashboard', label: 'Sales Dashboard', icon: PieChart, group: 'dashboard', path: '/sales/dashboard', roles: ['ADMIN'] },
  ...ITEMS.map(([group, id, label, icon]) => ({ id: `sal-${group}-${id}`, label, icon, group, path: `/sales/${id}`, roles: ['ADMIN'] })),
];

/** Menu item for /sales/:page */
export const salesItem = (page) => SALES_ITEMS.find((i) => i.path === `/sales/${page}`);
