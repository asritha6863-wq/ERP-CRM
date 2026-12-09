import {
  Activity, Database, Wrench, BadgeCheck, PackagePlus, Tags, ArrowLeftRight, PackageCheck, UserCog, Hammer, SlidersHorizontal,
  Flame, LayoutGrid, Box, Users, MapPin, ScanLine, Printer, Search, Send, Inbox, ClipboardList, Truck, Route, Store,
  ClipboardCheck, HandHelping, PackageOpen,
} from 'lucide-react';

// INVENTORY section of the sidebar. Screens are placeholders ("coming soon") until each one is built.
// [group, id, label, icon]: order is the order shown in the menu
const ITEMS = [
  ['transactions', 'stock-inward',        'Stock Inward',                 PackagePlus],
  ['transactions', 'tagging',             'Tagging & Barcoding',          Tags],
  ['transactions', 'branch-transfer',     'Branch Stock Transfer',        ArrowLeftRight],
  ['transactions', 'transfer-receive',    'Transfer Receive',             PackageCheck],
  ['transactions', 'karigar-issue',       'Karigar Issue',                UserCog],
  ['transactions', 'karigar-receipt',     'Karigar Receipt',              Hammer],
  ['transactions', 'stock-adjustment',    'Stock Adjustment',             SlidersHorizontal],
  ['transactions', 'melting',             'Melting & Refining',           Flame],
  ['master',       'counter-master',      'Counter Master',               LayoutGrid],
  ['master',       'tray-master',         'Tray / Box Master',            Box],
  ['master',       'karigar-master',      'Karigar Master',               Users],
  ['master',       'stock-location',      'Stock Location Master',        MapPin],
  ['tools',        'stock-audit',         'Stock Audit (Scan)',           ScanLine],
  ['tools',        'label-print',         'Barcode Label Print',          Printer],
  ['tools',        'stock-search',        'Stock Search',                 Search],
  ['hallmarking',  'hallmark-send',       'Send for Hallmarking',         Send],
  ['hallmarking',  'hallmark-receive',    'Receive from Hallmarking',     Inbox],
  ['hallmarking',  'huid-register',       'HUID Register',                ClipboardList],
  ['branch-repair','repair-transfer-out', 'Repair Transfer Out',          Truck],
  ['branch-repair','repair-transfer-in',  'Repair Transfer In',           PackageCheck],
  ['branch-repair','repair-tracking',     'Repair Tracking',              Route],
  ['customer-repairs', 'repair-intake',   'Repair Order Intake',          Store],
  ['customer-repairs', 'repair-to-karigar','Send to Karigar',             UserCog],
  ['customer-repairs', 'repair-from-karigar','Receive from Karigar',      Hammer],
  ['customer-repairs', 'repair-delivery', 'Customer Delivery',            HandHelping],
  ['customer-repairs', 'repair-register', 'Customer Repair Register',     ClipboardCheck],
  ['own-repairs',  'own-repair-issue',    'Own Stock Repair Issue',       PackageOpen],
  ['own-repairs',  'own-repair-receipt',  'Own Stock Repair Receipt',     PackageCheck],
  ['own-repairs',  'own-repair-register', 'Own Stock Repair Register',    ClipboardList],
];

export const INVENTORY_GROUPS = [
  { id: 'transactions',     label: 'Transactions',             icon: Activity,   match: (id) => id.startsWith('inv-transactions-') },
  { id: 'master',           label: 'Master',                   icon: Database,   match: (id) => id.startsWith('inv-master-') },
  { id: 'tools',            label: 'Tools',                    icon: Wrench,     match: (id) => id.startsWith('inv-tools-') },
  { id: 'hallmarking',      label: 'Hallmarking',              icon: BadgeCheck, match: (id) => id.startsWith('inv-hallmarking-') },
  { id: 'branch-repair',    label: 'Multi-Branch Repair (New)', icon: Wrench,    match: (id) => id.startsWith('inv-branch-repair-') },
  { id: 'customer-repairs', label: 'Customer Repairs',         icon: Wrench,     match: (id) => id.startsWith('inv-customer-repairs-') },
  { id: 'own-repairs',      label: 'Own Stock Repairs',        icon: Wrench,     match: (id) => id.startsWith('inv-own-repairs-') },
];

export const INVENTORY_ITEMS = ITEMS.map(([group, id, label, icon]) => ({
  id: `inv-${group}-${id}`, label, icon, group, path: `/inventory/${id}`, roles: ['ADMIN'],
}));

/** Menu item for /inventory/:page */
export const inventoryItem = (page) => INVENTORY_ITEMS.find((i) => i.path === `/inventory/${page}`);
