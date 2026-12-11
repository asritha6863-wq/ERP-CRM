import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, UserCheck, KanbanSquare, TrendingUp,
  BarChart3, FileText, Activity, MapPin, Calendar, Settings2,
  ChevronDown, ChevronRight, Store, BookUser, MessageSquare,
  CheckSquare, Heart, CircleDot, Bell, Megaphone, Gift,
  BarChart2, Clock, Brain, PieChart, Briefcase, Navigation, Radio, List, PhoneCall, X, DatabaseBackup, Database,
  Package, Layers, LayoutGrid, PencilLine, Gem, Truck, Tag, Home, Landmark, Archive, ChevronsLeft, PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import MasterSection from './MasterSection.jsx';
import { FINANCE_GROUPS, FINANCE_ITEMS } from './financeMenu.js';
import { INVENTORY_GROUPS, INVENTORY_ITEMS } from './inventoryMenu.js';
import { SALES_GROUPS, SALES_ITEMS } from './salesMenu.js';
import { SCHEME_GROUPS, SCHEME_ITEMS } from './schemeMenu.js';
import { PERFORMANCE_GROUPS, PERFORMANCE_ITEMS } from './performanceMenu.js';
import { IMPORT_GROUPS, IMPORT_ITEMS } from './importMenu.js';
import { REPORT_CENTER_GROUPS, REPORT_CENTER_ITEMS } from './reportCenterMenu.js';
import { ShoppingCart, Download, BarChart3 as ReportsIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import { canAccessId, PRODUCT_ITEMS } from '../../utils/accessMenu.js';

const ALL = ['ADMIN', 'MANAGER', 'SALES'];

// Icons as in the reference design; anything not listed uses Layers
const PRODUCT_ICONS = {
  'products': Package, 'categories': LayoutGrid, 'product-categories': LayoutGrid,
  'sub-categories': List, 'sku-design-code': PencilLine,
};

const NAV = [
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, roles: ALL },
  { id: 'customers', label: 'Customers',  path: '/customers',  icon: UserCheck,       roles: ALL },

  {
    id: 'sales-pipeline', label: 'Sales Pipeline', icon: TrendingUp, roles: ALL,
    children: [
      { id: 'leads',         label: 'Leads',          path: '/leads',         icon: Users        },
      { id: 'instore-leads', label: 'Instore Leads',  path: '/instore-leads', icon: Store        },
      { id: 'pending-calls', label: 'Pending Calls',  path: '/pending-calls', icon: PhoneCall    },
      { id: 'pipeline',      label: 'Deals Pipeline', path: '/pipeline',      icon: KanbanSquare },
      { id: 'contacts',      label: 'Contacts',       path: '/contacts',      icon: BookUser     },
    ],
  },

  {
    // Lead and territory masters (only here, not in the Master module). Staff see the ones they have been granted.
    id: 'crm-masters', label: 'Masters', icon: Database, roles: ALL,
    children: [
      { id: 'stage-master',    label: 'Stage Master',       path: '/masters/stage',        icon: Settings2 },
      { id: 'area-master',     label: 'Area Master',        path: '/masters/areas',        icon: MapPin    },
      { id: 'location-master', label: 'Location Master',    path: '/masters/locations',    icon: MapPin    },
      { id: 'lead-source',     label: 'Lead Source Master', path: '/masters/lead-sources', icon: Settings2 },
      { id: 'lead-status',     label: 'Lead Status Master', path: '/masters/lead-statuses', icon: Settings2 },
      { id: 'channel',         label: 'Channel Master',     path: '/masters/channels',     icon: Radio     },
    ],
  },

  {
    // Shown as its own MASTER section in the sidebar, grouped with search (see MasterSection.jsx)
    id: 'masters', label: 'Masters', icon: Database, roles: ['ADMIN'],
    children: [
      // Products & Items (order matches the Master panel)
      ...PRODUCT_ITEMS.map(([kind, label]) => (
        { id: `pm-${kind}`, label, path: `/masters/items/${kind}`, icon: PRODUCT_ICONS[kind] || Layers, roles: ['ADMIN'] }
      )),
      // Stones & Materials
      { id: 'sm-stones', label: 'Stone Master', path: '/masters/stones', icon: Gem, roles: ['ADMIN'] },
      { id: 'sm-stone-attributes', label: 'Stone Attributes', path: '/masters/stone-attributes', icon: Layers, roles: ['ADMIN'] },
      { id: 'sm-purities', label: 'Purity Master', path: '/masters/items/purities', icon: Gem, roles: ['ADMIN'] },
      // Finance & Rates
      { id: 'fr-metal-rates', label: 'Metal Rates', path: '/masters/metal-rates', icon: Activity, roles: ['ADMIN'] },
      { id: 'fr-banks', label: 'Bank Master', path: '/masters/banks', icon: Landmark, roles: ['ADMIN'] },
      { id: 'fr-payment-methods', label: 'Payment Method Master', path: '/masters/payment-methods', icon: Landmark, roles: ['ADMIN'] },
      { id: 'fr-tds', label: 'TDS Master', path: '/masters/tds', icon: Settings2, roles: ['ADMIN'] },
      { id: 'fr-advance-plans', label: 'Advance Plan Master', path: '/masters/advance-plans', icon: Layers, roles: ['ADMIN'] },
      { id: 'fr-other-charges', label: 'Other Charges Master', path: '/masters/other-charges', icon: Settings2, roles: ['ADMIN'] },
      { id: 'fr-making-charges', label: 'Making Charges Agreement', path: '/masters/making-charges', icon: FileText, roles: ['ADMIN'] },
      { id: 'fr-buyback', label: 'Buy Back Policy Master', path: '/masters/buyback-policies', icon: Settings2, roles: ['ADMIN'] },
      { id: 'suppliers', label: 'Supplier Master', path: '/masters/items/suppliers', icon: Truck, roles: ['ADMIN'] },
      { id: 'pipeline-stages',     label: 'Pipeline Stages',     path: '/masters/pipeline-stages',     icon: Settings2, roles: ['ADMIN'] },
      { id: 'lost-reasons',        label: 'Lost Reasons',        path: '/masters/lost-reasons',        icon: Settings2, roles: ['ADMIN'] },
      { id: 'customer-categories', label: 'Customer Categories', path: '/masters/customer-categories', icon: Settings2, roles: ['ADMIN'] },
      { id: 'contact-types',       label: 'Contact Types',       path: '/masters/contact-types',       icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-organization',    label: 'Organization',        path: '/masters/organization',        icon: Settings2, roles: ['ADMIN'] },
      { id: 'companies',           label: 'Companies',           path: '/masters/companies',           icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-gst',             label: 'GST Registrations',   path: '/masters/gst-registrations',   icon: Settings2, roles: ['ADMIN'] },
      { id: 'branches',            label: 'Units & Branches',    path: '/masters/branches',            icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-invoice-series',  label: 'Invoice Series',      path: '/masters/invoice-series',      icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-counters',        label: 'Counter Master',      path: '/masters/counters',            icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-company-profile', label: 'Company Profile',     path: '/masters/company-profile',     icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-margin',          label: 'Margin Master',      path: '/masters/margins',             icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-stone-margin',    label: 'Stone Margin Master', path: '/masters/stone-margins',       icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-discount',        label: 'Discount Master',    path: '/masters/discounts',           icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-stone-discount',  label: 'Stone Discount Master', path: '/masters/stone-discounts',     icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-promo',           label: 'Promotional Discount', path: '/masters/promotions',          icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-package',         label: 'Package Discount',   path: '/masters/package-discounts',   icon: Settings2, roles: ['ADMIN'] },
      { id: 'org-states',          label: 'State Master',        path: '/masters/states',              icon: Settings2, roles: ['ADMIN'] },
      { id: 'users',               label: 'User Management',     path: '/masters/users',               icon: UserCheck },
      // System Configuration
      { id: 'sys-invoice-settings', label: 'Invoice Settings',           path: '/masters/invoice-settings',    icon: FileText, roles: ['ADMIN'] },
      { id: 'label-designs',       label: 'Label Designer',             path: '/masters/items/label-designs', icon: Tag, roles: ['ADMIN'] },
      { id: 'sys-transaction-types', label: 'Transaction Type Master',    path: '/masters/transaction-types',   icon: Settings2, roles: ['ADMIN'] },
      { id: 'sys-purchase-types',  label: 'Purchase Type Master',       path: '/masters/purchase-types',      icon: Layers, roles: ['ADMIN'] },
      { id: 'sys-process-types',   label: 'Process Type Master',        path: '/masters/process-types',       icon: Activity, roles: ['ADMIN'] },
      { id: 'sys-weighing-scale',  label: 'Weighing Scale',             path: '/masters/weighing-scale',      icon: Activity, roles: ['ADMIN'] },
      { id: 'backup',              label: 'Backup & Restore Management', path: '/masters/backup',              icon: DatabaseBackup, roles: ['ADMIN'] },
    ],
  },

  {
    id: 'customer-management', label: 'Customer Management', icon: Brain, roles: ALL,
    children: [
      { id: 'customer-intelligence', label: 'Customer Intelligence', path: '/customer-intelligence', icon: Brain      },
      { id: 'interaction-logs',      label: 'Interaction Logs',      path: '/interaction-logs',      icon: MessageSquare },
      { id: 'customer-segmentation', label: 'Customer Segmentation', path: '/customer-segmentation', icon: CircleDot  },
      { id: 'marriage-purchase',     label: 'Marriage Purchase',     path: '/marriage-purchase',     icon: Heart      },
    ],
  },

  {
    id: 'engagement', label: 'Engagement', icon: Bell, roles: ALL,
    children: [
      { id: 'remainder-center',  label: 'Remainder Center',  path: '/engagement/reminders',   icon: Bell      },
      { id: 'campaign-manager',  label: 'Campaign Manager',  path: '/engagement/campaigns',   icon: Megaphone },
      { id: 'celebration',       label: 'Celebration',       path: '/engagement/celebration', icon: Gift      },
    ],
  },

  {
    id: 'performance-analytics', label: 'Performance Analytics', icon: BarChart3, roles: ALL,
    children: [
      { id: 'sales-performance',   label: 'Sales Performance',   path: '/analytics/sales',    icon: TrendingUp },
      { id: 'location-wise-sales', label: 'Location Wise Sales', path: '/analytics/location', icon: MapPin     },
      { id: 'crm-analytics',       label: 'CRM Analytics',       path: '/analytics/crm',      icon: BarChart3  },
    ],
  },

  {
    id: 'reports', label: 'Reports', icon: FileText, roles: ALL,
    children: [
      { id: 'lead-report',              label: 'Lead Report',              path: '/reports/leads',            icon: FileText },
      { id: 'instore-lead-report',      label: 'Instore Lead Report',      path: '/reports/instore-leads',    icon: FileText },
      { id: 'bde-wise-report',          label: 'BDE Wise Report',          path: '/reports/bde',              icon: FileText },
      { id: 'customer-feedback-report', label: 'Customer Feedback Report', path: '/reports/customer-feedback',icon: FileText },
      { id: 'incentive-report',         label: 'Incentive Report',         path: '/reports/incentive',        icon: FileText },
    ],
  },

  {
    id: 'activity', label: 'Activity', icon: Activity, roles: ALL,
    children: [
      { id: 'customer-feed', label: 'Customer Feed', path: '/activity/feed',  icon: MessageSquare },
      { id: 'tasks',         label: 'Tasks',         path: '/activity/tasks', icon: CheckSquare   },
    ],
  },

  {
    id: 'visits', label: 'Visits', icon: MapPin, roles: ALL,
    children: [
      { id: 'visit-management', label: 'Visit Management', path: '/visits/management', icon: MapPin   },
      { id: 'visit-report',     label: 'Visit Report',     path: '/visits/report',     icon: FileText },
    ],
  },

  {
    id: 'appointments', label: 'Appointments', icon: Calendar, roles: ALL,
    children: [
      { id: 'appointment-desk', label: 'Appointment Desk', path: '/appointments/desk', icon: Calendar },
    ],
  },

  {
    id: 'bde-field', label: 'BDE Field Marketing', icon: Navigation, roles: ALL,
    children: [
      { id: 'bde-field-visit', label: 'My Field Visit',   path: '/bde-field/visit',   icon: Navigation, roles: ALL },
      { id: 'bde-field-visits', label: 'All Field Visits', path: '/bde-field/visits',  icon: List,       roles: ALL },
      { id: 'bde-live-map',    label: 'Live Location Map', path: '/bde-field/live-map', icon: Radio,      roles: ['ADMIN', 'MANAGER'] },
    ],
  },
];

// Menu row styles (one height, one padding, one icon size for every item)
const ROW    = 'w-full flex items-center gap-3 h-9 px-3 rounded-lg text-sm transition-colors';
const IDLE   = 'text-gray-600 hover:bg-gray-100 hover:text-gray-900';
const ACTIVE = 'bg-brand-50 text-brand-700 font-semibold';

// Icon bar on the far left. Modules with `panel` open their menu next to the bar; the others go straight to a page.
const RAIL = [
  { id: 'home',    label: 'Home',    icon: Home,      path: '/dashboard' },
  { id: 'crm',     label: 'CRM',     icon: Briefcase, panel: true, title: 'CRM · Main Menu' },
  { id: 'catalog', label: 'Catalog', icon: Gem,       path: '/catalog' },
  { id: 'master',  label: 'Master',  icon: Database,  panel: true, title: 'Master' },
  { id: 'finance', label: 'Finance', icon: Landmark,  panel: true, title: 'Finance' },
  { id: 'inventory', label: 'Inventory', icon: Archive, panel: true, title: 'Inventory' },
  { id: 'sales',   label: 'Sales',   icon: ShoppingCart, panel: true, title: 'Sales' },
  { id: 'schemes', label: 'Schemes', icon: Gift,        panel: true, title: 'Schemes' },
  { id: 'performance', label: 'Performance', icon: TrendingUp, panel: true, title: 'Performance' },
  { id: 'imports', label: 'Excel Import', icon: Download, panel: true, title: 'Excel Import' },
  { id: 'reportcenter', label: 'Reports', icon: ReportsIcon, panel: true, title: 'Reports' },
];
const moduleOf = (path) => (path.startsWith('/finance') ? 'finance'
  : path.startsWith('/inventory') ? 'inventory'
  : path.startsWith('/sales') ? 'sales'
  : path.startsWith('/schemes') ? 'schemes'
  : path.startsWith('/performance') ? 'performance'
  : path.startsWith('/imports') ? 'imports'
  : path.startsWith('/report-center') ? 'reportcenter'
  : path.startsWith('/masters') ? 'master'
  : path.startsWith('/catalog') ? 'catalog'
  : path === '/dashboard' ? 'home' : 'crm');
const hasPanel = (id) => !!RAIL.find((r) => r.id === id)?.panel;
// Master pages that also sit in the CRM menu: opened from there, the CRM menu stays open
const CRM_MASTER_PATHS = ['/masters/stage', '/masters/areas', '/masters/locations', '/masters/lead-sources', '/masters/lead-statuses', '/masters/channels'];
const isCrmMaster = (path) => CRM_MASTER_PATHS.some((p) => path === p || path.startsWith(p + '/'));
const PANEL_CLOSED_KEY = 'navPanelClosed';

/** Page title for the top bar, from the menu labels */
export function titleFor(pathname) {
  if (pathname.startsWith('/catalog')) return 'Catalog';
  const all = [...NAV.flatMap((n) => (n.children ? n.children : [n])), ...FINANCE_ITEMS, ...INVENTORY_ITEMS, ...SALES_ITEMS, ...SCHEME_ITEMS, ...PERFORMANCE_ITEMS, ...IMPORT_ITEMS, ...REPORT_CENTER_ITEMS];
  const hit = all.filter((i) => i.path && (pathname === i.path || pathname.startsWith(i.path + '/')))
    .sort((a, b) => b.path.length - a.path.length)[0];
  return hit?.label || '';
}

const SALES_PATHS   = ['/leads', '/instore-leads', '/pending-calls', '/pipeline', '/contacts'];
const CUSTOMER_PATHS= ['/customer-intelligence', '/interaction-logs', '/customer-segmentation', '/marriage-purchase'];
const ENGAGE_PATHS  = ['/engagement'];
const ANALYTICS_PATHS = ['/analytics'];
const REPORT_PATHS  = ['/reports'];
const ACTIVITY_PATHS= ['/activity'];
const VISIT_PATHS   = ['/visits'];
const APPT_PATHS    = ['/appointments'];
const MASTER_PATHS  = ['/masters'];
const BDE_PATHS     = ['/bde-field'];

function getInitOpen(pathname) {
  return {
    'sales-pipeline':        SALES_PATHS.some((p) => pathname.startsWith(p)),
    'masters':               MASTER_PATHS.some((p) => pathname.startsWith(p)),
    'crm-masters':           isCrmMaster(pathname),
    'customer-management':   CUSTOMER_PATHS.some((p) => pathname.startsWith(p)),
    'engagement':            ENGAGE_PATHS.some((p) => pathname.startsWith(p)),
    'performance-analytics': ANALYTICS_PATHS.some((p) => pathname.startsWith(p)),
    'reports':               REPORT_PATHS.some((p) => pathname.startsWith(p)),
    'activity':              ACTIVITY_PATHS.some((p) => pathname.startsWith(p)),
    'visits':                VISIT_PATHS.some((p) => pathname.startsWith(p)),
    'appointments':          APPT_PATHS.some((p) => pathname.startsWith(p)),
    'bde-field':             BDE_PATHS.some((p) => pathname.startsWith(p)),
  };
}

const panelClosedByUser = () => localStorage.getItem(PANEL_CLOSED_KEY) === '1';

export default function Sidebar({ open: drawerOpen = false, onClose = () => {} }) {
  const { user }    = useAuth();
  const { openTab } = useTabs();
  const navigate    = useNavigate();
  const location    = useLocation();
  const [open, setOpen] = useState(() => getInitOpen(location.pathname));
  const pathModule = moduleOf(location.pathname);
  // Which module's menu is shown next to the icon bar (null = hidden)
  const [panel, setPanel] = useState(() => (hasPanel(pathModule) && !panelClosedByUser() ? pathModule : null));
  const current = pathModule === 'master' && panel === 'crm' && isCrmMaster(location.pathname) ? 'crm' : pathModule;

  // Moving to another module (e.g. from the top bar) shows its menu, unless the user hid the menu
  useEffect(() => {
    if (hasPanel(current)) { if (!panelClosedByUser()) setPanel(current); }
    else setPanel(null);
  }, [current]);

  const toggle = (id) => setOpen((s) => ({ ...s, [id]: !s[id] }));

  const handleNav = (item) => {
    openTab({ id: item.id, label: item.label, path: item.path });
    navigate(item.path);
    onClose(); // closes the mobile drawer; no effect on desktop
  };

  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');

  const visible = NAV
    .filter((item) => item.id === 'masters' || item.roles?.includes(user?.role))
    .map((item) => (item.children
      // Master pages can be granted per user (checked below); User Management and Data Backup stay Admin only
      ? { ...item, children: item.children.filter((c) => (!c.roles || c.roles.includes(user?.role) || (item.id === 'masters' && !['users', 'backup'].includes(c.id)))) }
      : item))
    .map((item) => (item.children && !(item.id === 'masters' && user?.role === 'ADMIN')
      ? { ...item, children: item.children.filter((c) => canAccessId(user, c.id)) } : item))
    .map((item) => (item.id === 'masters' && user?.role !== 'ADMIN' ? { ...item, children: item.children.filter((c) => c.id !== 'users') } : item))
    .filter((item) => item.id === 'dashboard' || (item.children ? item.children.length > 0 : canAccessId(user, item.id)));

  const masterItems = visible.find((item) => item.id === 'masters')?.children || [];
  const financeItems = FINANCE_ITEMS.filter((i) => canAccessId(user, i.id));
  const inventoryItems = INVENTORY_ITEMS.filter((i) => canAccessId(user, i.id));
  const salesItems = SALES_ITEMS.filter((i) => canAccessId(user, i.id));
  const schemeItems = SCHEME_ITEMS.filter((i) => canAccessId(user, i.id));
  const performanceItems = PERFORMANCE_ITEMS.filter((i) => canAccessId(user, i.id));
  const importItems = IMPORT_ITEMS.filter((i) => canAccessId(user, i.id));
  const reportItems = REPORT_CENTER_ITEMS.filter((i) => canAccessId(user, i.id));
  // A module shows on the icon bar only when the user can open at least one of its pages
  const rail = RAIL.filter((r) => (r.id === 'master' ? masterItems.length > 0 : r.id === 'finance' ? financeItems.length > 0
    : r.id === 'inventory' ? inventoryItems.length > 0 : r.id === 'sales' ? salesItems.length > 0 : r.id === 'schemes' ? schemeItems.length > 0 : r.id === 'performance' ? performanceItems.length > 0 : r.id === 'imports' ? importItems.length > 0 : r.id === 'reportcenter' ? reportItems.length > 0 : r.id === 'catalog' ? canAccessId(user, 'catalog')
    : r.id === 'crm' ? visible.some((item) => item.id !== 'dashboard' && item.id !== 'masters') : true));

  // On phones the drawer always shows a menu: the chosen one, else the current module's, else CRM
  const shown = panel || (drawerOpen ? (hasPanel(current) ? current : 'crm') : null);

  const onRail = (r) => {
    if (r.panel) {
      const closing = panel === r.id && !drawerOpen;
      setPanel(closing ? null : r.id);
      if (closing) localStorage.setItem(PANEL_CLOSED_KEY, '1'); else localStorage.removeItem(PANEL_CLOSED_KEY);
      return;
    }
    openTab({ id: r.id === 'home' ? 'dashboard' : r.id, label: r.id === 'home' ? 'Dashboard' : r.label, path: r.path });
    navigate(r.path);
    onClose();
  };
  const hidePanel = () => { setPanel(null); localStorage.setItem(PANEL_CLOSED_KEY, '1'); };

  const renderCrm = () => (
    <div className="space-y-0.5">
      {visible.filter((item) => item.id !== 'masters').map((item) => {
        if (item.children) {
          const isOpen    = !!open[item.id];
          const anyActive = item.children.some((c) => isActive(c.path));
          return (
            <div key={item.id}>
              <button onClick={() => toggle(item.id)} className={`${ROW} ${anyActive ? 'text-gray-900 font-semibold' : IDLE}`}>
                <item.icon className={`w-[18px] h-[18px] shrink-0 ${anyActive ? 'text-brand-600' : 'text-gray-400'}`} />
                <span className="flex-1 text-left truncate">{item.label}</span>
                <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
              </button>
              {isOpen && (
                <div className="mt-0.5 mb-1 space-y-0.5">
                  {item.children.map((child) => {
                    const active = isActive(child.path);
                    return (
                      <button key={child.id} onClick={() => handleNav(child)}
                        // pl-[42px] lines the sub-item text up with the parent label (12px pad + 18px icon + 12px gap)
                        className={`w-full flex items-center h-8 pl-[42px] pr-3 rounded-lg text-[13px] transition-colors ${active ? ACTIVE : IDLE}`}>
                        <span className="truncate">{child.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }
        const active = isActive(item.path);
        return (
          <button key={item.id} onClick={() => handleNav(item)} className={`${ROW} ${active ? ACTIVE : IDLE}`}>
            <item.icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-brand-600' : 'text-gray-400'}`} />
            <span className="flex-1 text-left truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  const panelTitle = RAIL.find((r) => r.id === shown)?.title;

  return (
    // Phones: full-height drawer (icon bar + menu). Desktop: icon bar flush left, menu as a floating card beside it.
    <aside
      className={`no-print flex shrink-0 h-[100dvh] fixed inset-y-0 left-0 z-40 transition-transform duration-200 ease-out
        lg:sticky lg:top-0 lg:translate-x-0
        ${drawerOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}>

      {/* Icon bar */}
      <div className="w-[76px] h-full flex flex-col items-center bg-gradient-to-b from-brand-900 to-brand-950 text-white shrink-0">
        <button onClick={() => onRail(RAIL[0])} className="h-16 w-full flex items-center justify-center shrink-0" title="Dashboard" aria-label="Dashboard">
          <span className="w-14 h-11 rounded-xl bg-white flex items-center justify-center p-1 shadow-sm"><img src="/nishka-logo.png" alt="NISHKA" className="max-w-full max-h-full object-contain" /></span>
        </button>
        <nav className="flex-1 w-full overflow-y-auto py-2 space-y-1" aria-label="Modules">
          {rail.map((r) => {
            const here = current === r.id;
            const showing = shown === r.id;
            return (
              <button key={r.id} onClick={() => onRail(r)} aria-current={here ? 'page' : undefined} aria-expanded={r.panel ? showing : undefined}
                title={r.panel ? `${r.label} menu` : r.label}
                className={`relative w-full flex flex-col items-center gap-1 py-2.5 transition-colors ${
                  here || showing ? 'text-white' : 'text-white/55 hover:text-white'}`}>
                {here && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-brand-400" />}
                <span className={`w-10 h-9 rounded-xl flex items-center justify-center ${here ? 'bg-white/20' : showing ? 'bg-white/10' : 'group-hover:bg-white/10'}`}>
                  <r.icon className="w-5 h-5" />
                </span>
                <span className="text-[10px] font-semibold tracking-wide">{r.label}</span>
              </button>
            );
          })}
        </nav>
        {/* Show / hide the menu panel (desktop) */}
        {hasPanel(current) && (
          <button onClick={() => (panel ? hidePanel() : onRail(RAIL.find((r) => r.id === current)))}
            className="hidden lg:flex mb-3 w-10 h-10 rounded-xl items-center justify-center text-white/60 hover:text-white hover:bg-white/10"
            title={panel ? 'Hide menu' : 'Show menu'} aria-label={panel ? 'Hide menu' : 'Show menu'}>
            {panel ? <PanelLeftClose className="w-5 h-5" /> : <PanelLeftOpen className="w-5 h-5" />}
          </button>
        )}
      </div>

      {/* Menu panel for the chosen module */}
      {shown && (
        <div className="w-[17rem] h-full lg:h-[calc(100dvh-1.5rem)] lg:my-3 lg:ml-3 flex flex-col bg-white lg:rounded-2xl lg:shadow-soft overflow-hidden">
          <div className="h-14 px-4 flex items-center justify-between shrink-0 border-b border-gray-100">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">{panelTitle}</span>
            <button onClick={drawerOpen ? onClose : hidePanel} className="p-1.5 -mr-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              aria-label={drawerOpen ? 'Close menu' : 'Hide menu'} title={drawerOpen ? 'Close menu' : 'Hide menu'}>
              {drawerOpen ? <X className="w-5 h-5" /> : <ChevronsLeft className="w-4 h-4" />}
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto pt-3 pb-4 px-3">
            {shown === 'crm' && renderCrm()}
            {shown === 'master' && (
              <MasterSection items={masterItems} rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
            {shown === 'finance' && (
              <MasterSection items={financeItems} groupList={FINANCE_GROUPS} searchLabel="finance"
                rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
            {shown === 'inventory' && (
              <MasterSection items={inventoryItems} groupList={INVENTORY_GROUPS} searchLabel="inventory"
                rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
            {shown === 'sales' && (
              <MasterSection items={salesItems} groupList={SALES_GROUPS} searchLabel="sales"
                rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
            {shown === 'schemes' && (
              <MasterSection items={schemeItems} groupList={SCHEME_GROUPS} searchLabel="schemes"
                rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
            {shown === 'performance' && (
              <MasterSection items={performanceItems} groupList={PERFORMANCE_GROUPS} searchLabel="performance"
                rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
            {shown === 'reportcenter' && (
              <MasterSection items={reportItems} groupList={REPORT_CENTER_GROUPS} searchLabel="reports"
                rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
            {shown === 'imports' && (
              <MasterSection items={importItems} groupList={IMPORT_GROUPS} searchLabel="excel import"
                rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
          </nav>
        </div>
      )}
    </aside>
  );
}
