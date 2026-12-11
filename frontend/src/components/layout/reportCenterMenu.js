import {
  PieChart, Box, TrendingUp, ShoppingBag, Hammer, BarChart3, BarChart2, Percent, DollarSign, Archive, BookOpen, List, Activity, Hexagon, ArrowDownLeft, ScanLine,
} from 'lucide-react';

// REPORTS module (report centre). [group, id, label, icon]
const ITEMS = [
  ['flat',  'profit-loss',       'Profit & Loss',                 PieChart],
  ['stock', 'daily-closing',     'Daily Closing Stock Report',    Archive],
  ['stock', 'current-stock',     'Current Stock Balance (Simple)', Box],
  ['stock', 'stock-balance',     'Stock Balance Report',          Box],
  ['stock', 'carat-stock',       'Carat-Wise Stock Report',       Box],
  ['stock', 'carat-sales',       'Carat-Wise Sales Report',       Box],
  ['stock', 'touch-wise',        'Touch Wise Stock Balance',      Box],
  ['stock', 'stock-ledger',      'Stock Ledger',                  BookOpen],
  ['stock', 'bulk-ledger',       'Bulk Stock Ledger',             List],
  ['stock', 'stock-summary',     'Stock Summary Report',          Activity],
  ['stock', 'average-stock',     'Average Stock Report',          TrendingUp],
  ['stock', 'category-register', 'Category Stock Register',       Hexagon],
  ['stock', 'product-register',  'Product Wise Stock Register',   Box],
  ['stock', 'old-gold-register', 'Old Gold Stock Register',       ArrowDownLeft],
  ['stock', 'stock-value',       'Stock Value Report',            DollarSign],
  ['stock', 'stock-counting',    'Stock Counting Report',         Box],
  ['stock', 'barcoding',         'Date Wise Barcoding Report',    ScanLine],
];
const id = (group, page) => (group === 'flat' ? `rpt-${page}` : `rpt-${group}-${page}`);
export const REPORT_CENTER_GROUPS = [
  { id: 'flat',      label: 'Profit & Loss',      icon: PieChart,    flat: true, match: (x) => x === 'rpt-profit-loss' },
  { id: 'stock',     label: 'Stock Reports',      icon: Box,         match: (x) => x.startsWith('rpt-stock-') },
  { id: 'sales',     label: 'Sales Reports',      icon: TrendingUp,  match: (x) => x.startsWith('rpt-sales-') },
  { id: 'purchase',  label: 'Purchase Reports',   icon: ShoppingBag, match: (x) => x.startsWith('rpt-purchase-') },
  { id: 'jobwork',   label: 'Job Work Reports',   icon: Hammer,      match: (x) => x.startsWith('rpt-jobwork-') },
  { id: 'analytics', label: 'Analytics Reports',  icon: BarChart3,   match: (x) => x.startsWith('rpt-analytics-') },
  { id: 'advanced',  label: 'Advanced Analytics', icon: BarChart2,   match: (x) => x.startsWith('rpt-advanced-') },
  { id: 'tax',       label: 'Tax Reports',        icon: Percent,     match: (x) => x.startsWith('rpt-tax-') },
  { id: 'financial', label: 'Financial Reports',  icon: DollarSign,  match: (x) => x.startsWith('rpt-financial-') },
];
export const REPORT_CENTER_ITEMS = ITEMS.map(([group, page, label, icon]) => ({ id: id(group, page), label, icon, group, path: `/report-center/${page}`, roles: ['ADMIN'] }));
