import {
  Activity, Database, Wrench, BadgeCheck, PackagePlus, Tags, ArrowLeftRight, PackageCheck, UserCog, Hammer, SlidersHorizontal,
  Flame, LayoutGrid, Box, Users, MapPin, ScanLine, Printer, Search, Send, Inbox, ClipboardList, Truck, Route, Store,
  ClipboardCheck, HandHelping, ShoppingCart, ShoppingBag, RotateCcw, RefreshCw, Building2, FileOutput, FileInput,
  ArrowDownLeft, ArrowUpRight, IndianRupee, Boxes, History, Layers, DollarSign, Activity as ActivityIcon, ScanBarcode, Undo2, PencilLine, Tag,
} from 'lucide-react';

// INVENTORY section of the sidebar. Screens are placeholders ("coming soon") until each one is built.
// [group, id, label, icon]: order is the order shown in the menu
const ITEMS = [
  ['transactions', 'purchase-orders',          'Purchase Orders',              ShoppingCart],
  ['transactions', 'purchase-receipt-note',    'Purchase Receipt Note (PRN)',  Truck],
  ['transactions', 'wholesale-purchase',       'Wholesale Purchase Entry',     ShoppingBag],
  ['transactions', 'wholesale-purchase-return','Wholesale Purchase Return',    RotateCcw],
  ['transactions', 'retail-purchase',          'Retail Purchase Entry',        ShoppingBag],
  ['transactions', 'retail-purchase-return',   'Retail Purchase Return',       RotateCcw],
  ['transactions', 'stock-receipt',            'Stock Receipt',                PackagePlus],
  ['transactions', 'stock-transfer',           'Stock Transfer',               ArrowLeftRight],
  ['transactions', 'internal-stock-transfer',  'Internal Stock Transfer',      RefreshCw],
  ['transactions', 'inter-company',            'Inter-Company Transactions',   Building2],
  ['transactions', 'approval-issue',           'Approval Issue',               FileOutput],
  ['transactions', 'approval-receipt',         'Approval Receipt',             FileInput],
  ['transactions', 'online-sale',              'Online Sale & B2B Transfer',   Send],
  ['transactions', 'online-sale-receive',      'Online Sale Receive',          PackageCheck],
  ['transactions', 'old-gold-purchase',        'Old Gold Purchase',            ArrowDownLeft],
  ['transactions', 'old-gold-approval',        'Old Gold Approval',            BadgeCheck],
  ['transactions', 'old-gold-sale',            'Old Gold Metal Sale',          IndianRupee],
  ['transactions', 'job-work-issue',           'Job Work Issue',               Tags],
  ['transactions', 'melting-issue',            'Melting Issue',                Flame],
  ['transactions', 'melting-receipt',          'Melting Receipt',              ArrowDownLeft],
  ['transactions', 'melting-batches',          'Melting Batches',              Boxes],
  ['master',       'suppliers',           'Suppliers',                    Truck],
  ['master',       'supplier-groups',     'Supplier Group Master',        Layers],
  ['master',       'counter-master',      'Counter Master',               LayoutGrid],
  ['master',       'tray-master',         'Tray / Box Master',            Box],
  ['master',       'karigar-master',      'Karigar Master',               Users],
  ['master',       'stock-location',      'Stock Location Master',        MapPin],
  ['tools',        'sku-enquiry',         'SKU Enquiry',                  Search],
  ['tools',        'sku-price-check',     'SKU Price Check',              DollarSign],
  ['tools',        'sku-activity',        'SKU Activity',                 ActivityIcon],
  ['tools',        'sku-generation',      'SKU Generation',               ScanBarcode],
  ['tools',        'sku-reverse',         'SKU Reverse',                  Undo2],
  ['tools',        'sku-alteration',      'SKU Alteration',               PencilLine],
  ['tools',        'tag-weight-settings', 'Tag Weight Settings',          Tag],
  ['tools',        'stock-verification',  'Stock Verification & Audit',   ScanLine],
  ['tools',        'stock-verification-history', 'Stock Verification History', History],
  ['tools',        'label-print',         'Barcode Label Print',          Printer],
  ['tools',        'stock-search',        'Stock Search',                 Search],
  ['hallmarking',  'hallmark-issue',      'Hallmark Issue',               Truck],
  ['hallmarking',  'hallmark-receipt',    'Hallmark Receipt',             BadgeCheck],
  ['hallmarking',  'hallmark-register',   'Tracking Register',            ActivityIcon],
  ['branch-repair','repair-transfer-out', 'Repair Transfer Out',          Truck],
  ['branch-repair','repair-transfer-in',  'Repair Transfer In',           PackageCheck],
  ['branch-repair','repair-tracking',     'Repair Tracking',              Route],
  ['customer-repairs', 'repair-inward',   'Customer Repair Inward',       ArrowDownLeft],
  ['customer-repairs', 'repair-tracking', 'Customer Repair Tracking',     ActivityIcon],
  ['customer-repairs', 'repair-outward',  'Customer Repair Outward',      ArrowUpRight],
  ['customer-repairs', 'repair-register', 'Customer Repair Register',     ClipboardCheck],
  ['own-repairs',  'own-repair-dashboard', 'Repair Dashboard',            LayoutGrid],
  ['own-repairs',  'own-repair-inward',    'Repair Inward',               ArrowDownLeft],
  ['own-repairs',  'own-repair-tracking',  'Repair Tracking',             ActivityIcon],
  ['own-repairs',  'own-repair-outward',   'Repair Receipt (Outward)',    ArrowUpRight],
  ['own-repairs',  'own-repair-register',  'Repair Register',             ClipboardList],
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
