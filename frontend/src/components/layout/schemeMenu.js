import {
  Activity, Database, PieChart, CheckCircle2, UserCheck, Clock, DollarSign, Layers, FileText, CalendarDays, Gift,
} from 'lucide-react';

// SCHEMES section of the sidebar. [group, id, label, icon]; order is the order shown in the menu.
const ITEMS = [
  ['transactions', 'scheme-dashboard',     'Scheme Dashboard',     Activity],
  ['transactions', 'scheme-management',    'Scheme Management',    CheckCircle2],
  ['transactions', 'enrollment-approvals', 'Enrollment Approvals', UserCheck],
  ['master',       'scheme-master',        'Scheme Master',        Layers],
  ['master',       'agreement',            'Agreement',            FileText],
  ['master',       'advance-booking',      'Advance Booking',      CalendarDays],
  ['reports',      'payment-due',          'Payment Due',          Clock],
  ['reports',      'collection-history',   'Collection History',   DollarSign],
  ['reports',      'lifecycle-report',     'Scheme Lifecycle Report', Gift],
];
export const SCHEME_GROUPS = [
  { id: 'transactions', label: 'Transactions', icon: Activity, match: (id) => id.startsWith('sch-transactions-') },
  { id: 'master',       label: 'Master',       icon: Database, match: (id) => id.startsWith('sch-master-') },
  { id: 'reports',      label: 'Reports',      icon: PieChart, match: (id) => id.startsWith('sch-reports-') },
];
export const SCHEME_ITEMS = ITEMS.map(([group, id, label, icon]) => ({ id: `sch-${group}-${id}`, label, icon, group, path: `/schemes/${id}`, roles: ['ADMIN'] }));
/** Menu item for /schemes/:page */
export const schemeItem = (page) => SCHEME_ITEMS.find((i) => i.path === `/schemes/${page}`);
// The tab strip at the top of each scheme page (as in the reference screens)
export const SCHEME_TABS = ['scheme-dashboard', 'scheme-management', 'enrollment-approvals', 'scheme-master', 'agreement', 'advance-booking', 'payment-due', 'collection-history']
  .map((page) => schemeItem(page));
