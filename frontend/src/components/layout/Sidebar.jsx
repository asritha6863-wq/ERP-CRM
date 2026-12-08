import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, UserCheck, KanbanSquare, TrendingUp,
  BarChart3, FileText, Activity, MapPin, Calendar, Settings2,
  ChevronDown, ChevronRight, Store, BookUser, MessageSquare,
  CheckSquare, Heart, CircleDot, Bell, Megaphone, Gift,
  BarChart2, Clock, Brain, PieChart, Briefcase, Navigation, Radio, List, PhoneCall, X, DatabaseBackup, Database,
  Package, Layers, LayoutGrid, PencilLine, Gem, Truck, Tag,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import MasterSection from './MasterSection.jsx';
import { FINANCE_GROUPS, FINANCE_ITEMS } from './financeMenu.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useTabs } from '../../context/TabContext.jsx';
import NishkaLogo from '../NishkaLogo.jsx';
import { canAccessId } from '../../utils/accessMenu.js';

const ALL = ['ADMIN', 'MANAGER', 'SALES'];

// Products & Items masters: [url kind, menu label]
const PRODUCT_ITEMS = [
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
    // Shown as its own MASTER section in the sidebar, grouped with search (see MasterSection.jsx)
    id: 'masters', label: 'Masters', icon: Database, roles: ['ADMIN'],
    children: [
      // Products & Items (order matches the Master panel)
      ...PRODUCT_ITEMS.map(([kind, label]) => (
        { id: `pm-${kind}`, label, path: `/masters/items/${kind}`, icon: PRODUCT_ICONS[kind] || Layers, roles: ['ADMIN'] }
      )),
      // Stones & Materials
      { id: 'sm-purities', label: 'Purity Master', path: '/masters/items/purities', icon: Gem, roles: ['ADMIN'] },
      { id: 'suppliers', label: 'Supplier Master', path: '/masters/items/suppliers', icon: Truck, roles: ['ADMIN'] },
      { id: 'lead-source',         label: 'Lead Source',         path: '/masters/lead-sources',        icon: Settings2 },
      { id: 'lead-status',         label: 'Lead Status',         path: '/masters/lead-statuses',       icon: Settings2 },
      { id: 'channel',             label: 'Channel',             path: '/masters/channels',            icon: Settings2 },
      { id: 'stage-master',        label: 'Stage',               path: '/masters/stage',               icon: Settings2 },
      { id: 'pipeline-stages',     label: 'Pipeline Stages',     path: '/masters/pipeline-stages',     icon: Settings2, roles: ['ADMIN'] },
      { id: 'lost-reasons',        label: 'Lost Reasons',        path: '/masters/lost-reasons',        icon: Settings2, roles: ['ADMIN'] },
      { id: 'area-master',         label: 'Area',                path: '/masters/areas',               icon: MapPin    },
      { id: 'location-master',     label: 'Location',            path: '/masters/locations',           icon: MapPin    },
      { id: 'customer-categories', label: 'Customer Categories', path: '/masters/customer-categories', icon: Settings2, roles: ['ADMIN'] },
      { id: 'contact-types',       label: 'Contact Types',       path: '/masters/contact-types',       icon: Settings2, roles: ['ADMIN'] },
      { id: 'companies',           label: 'Companies',           path: '/masters/companies',           icon: Settings2, roles: ['ADMIN'] },
      { id: 'branches',            label: 'Branches',            path: '/masters/branches',            icon: Settings2, roles: ['ADMIN'] },
      { id: 'users',               label: 'User Management',     path: '/masters/users',               icon: UserCheck },
      { id: 'label-designs',       label: 'Label Design Master', path: '/masters/items/label-designs',   icon: Tag, roles: ['ADMIN'] },
      { id: 'backup',              label: 'Data Backup',         path: '/masters/backup',              icon: DatabaseBackup, roles: ['ADMIN'] },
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

const ROLE_LABEL = { ADMIN: 'Administrator', MANAGER: 'Branch Manager', SALES: 'Sales Executive' };

// Menu row styles (one height, one padding, one icon size for every item)
const ROW    = 'w-full flex items-center gap-3 h-9 px-3 rounded-lg text-sm transition-colors';
const IDLE   = 'text-gray-600 hover:bg-gray-100 hover:text-gray-900';
const ACTIVE = 'bg-brand-50 text-brand-700 font-semibold';

// Top-level sidebar sections. CRM holds every NAV item except Masters; MASTER holds the master screens.
const MODULES = [
  { id: 'crm',    label: 'CRM · Main Menu', icon: Briefcase },
  { id: 'master', label: 'Master',          icon: Database },
  { id: 'finance', label: 'Finance',        icon: Database },
];

// Both sections start open on a masters page; otherwise only CRM is open
const getInitModules = (pathname) => ({ crm: true, master: pathname.startsWith('/masters'), finance: pathname.startsWith('/finance') });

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

export default function Sidebar({ open: drawerOpen = false, onClose = () => {} }) {
  const { user }    = useAuth();
  const { openTab } = useTabs();
  const navigate    = useNavigate();
  const location    = useLocation();
  const [open, setOpen] = useState(() => getInitOpen(location.pathname));
  const [modules, setModules] = useState(() => getInitModules(location.pathname));

  // Opening a masters page from elsewhere (e.g. the top-bar backup icon) opens the MASTER section
  useEffect(() => {
    if (location.pathname.startsWith('/masters')) setModules((s) => (s.master ? s : { ...s, master: true }));
    if (location.pathname.startsWith('/finance')) setModules((s) => (s.finance ? s : { ...s, finance: true }));
  }, [location.pathname]);

  const toggle = (id) => setOpen((s) => ({ ...s, [id]: !s[id] }));

  const handleNav = (item) => {
    openTab({ id: item.id, label: item.label, path: item.path });
    navigate(item.path);
    onClose(); // closes the mobile drawer; no effect on desktop
  };

  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');

  // Collapsible section header (CRM · MAIN MENU, MASTER)
  const renderModuleHeader = (m) => {
    const expanded = !!modules[m.id];
    return (
      <button
        key={m.id}
        onClick={() => setModules((s) => ({ ...s, [m.id]: !s[m.id] }))}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between px-3 pt-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400 hover:text-gray-600"
      >
        <span>{m.label}</span>
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
    );
  };

  const visible = NAV
    .filter((item) => item.id === 'masters' || item.roles?.includes(user?.role))
    .map((item) => (item.children
      ? { ...item, children: item.children.filter((c) => (!c.roles || c.roles.includes(user?.role))) }
      : item))
    .map((item) => (item.children && !(item.id === 'masters' && user?.role === 'ADMIN')
      ? { ...item, children: item.children.filter((c) => canAccessId(user, c.id)) } : item))
    .map((item) => (item.id === 'masters' && user?.role !== 'ADMIN' ? { ...item, children: item.children.filter((c) => c.id !== 'users') } : item))
    .filter((item) => item.id === 'dashboard' || (item.children ? item.children.length > 0 : canAccessId(user, item.id)));

  const masterItems = visible.find((item) => item.id === 'masters')?.children || [];
  const financeItems = FINANCE_ITEMS.filter((i) => i.roles.includes(user?.role));

  return (
    // Phones: full-height drawer. Desktop: floating white card with a margin, like the rest of the shell.
    <aside
      className={`no-print w-72 lg:w-64 flex flex-col shrink-0 h-[100dvh] overflow-hidden bg-white
        fixed inset-y-0 left-0 z-40 transition-transform duration-200 ease-out
        lg:sticky lg:top-3 lg:m-3 lg:mr-0 lg:h-[calc(100dvh-1.5rem)] lg:rounded-2xl lg:shadow-soft lg:translate-x-0
        ${drawerOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}>

      {/* Logo */}
      <div className="h-16 px-5 flex items-center justify-between gap-2 shrink-0">
        <NishkaLogo />
        <button onClick={onClose} className="lg:hidden p-2 -mr-2 rounded-lg text-gray-500 hover:bg-gray-100" aria-label="Close menu">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Profile card */}
      <div className="mx-4 mb-2 flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50/70 px-3 py-2.5">
        <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-sm font-semibold shrink-0">
          {user?.name?.[0]?.toUpperCase() || '?'}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 truncate">{user?.name}</p>
          <p className="text-xs text-gray-500 truncate">{ROLE_LABEL[user?.role] || user?.role}</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto pt-2 pb-4 px-3">
        {renderModuleHeader(MODULES[0])}
        {modules.crm && (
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
        )}

        {/* MASTER section — only shown to users who can see at least one master */}
        {masterItems.length > 0 && (
          <div className="mt-4 pt-3 border-t border-gray-100">
            {renderModuleHeader(MODULES[1])}
            {modules.master && (
              <MasterSection items={masterItems} rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE}
                isActive={isActive} onNavigate={handleNav} />
            )}
          </div>
        )}

        {/* FINANCE section (Admin only for now) */}
        {financeItems.length > 0 && (
          <div className="mt-4 pt-3 border-t border-gray-100">
            {renderModuleHeader(MODULES[2])}
            {modules.finance && (
              <MasterSection items={financeItems} groupList={FINANCE_GROUPS} searchLabel="finance"
                rowClass={ROW} idleClass={IDLE} activeClass={ACTIVE} isActive={isActive} onNavigate={handleNav} />
            )}
          </div>
        )}
      </nav>
    </aside>
  );
}
