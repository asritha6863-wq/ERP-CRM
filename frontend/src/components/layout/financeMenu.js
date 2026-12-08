import {
  FileText, PieChart, Activity, Database, BookOpen, RefreshCw, ArrowUpRight, ArrowDownLeft, DollarSign,
  ReceiptText, ClipboardList, Calendar, List, BarChart3, TrendingDown, TrendingUp, CircleCheck, Files,
  LayoutGrid, Layers, Settings, Lock,
} from 'lucide-react';

// FINANCE section of the sidebar. Screens are placeholders ("coming soon") until each one is built.
// [group, id, label, icon] — order is the order shown in the menu
const ITEMS = [
  ['vouchers',     'advanced-note-console',   'Advanced Note Console',        FileText],
  ['vouchers',     'capital-journal-voucher', 'Capital Journal Voucher',      BookOpen],
  ['vouchers',     'contra-entry',            'Contra Entry',                 RefreshCw],
  ['vouchers',     'journal-entry',           'Journal Entry',                FileText],
  ['vouchers',     'payment-voucher',         'Payment Voucher',              ArrowUpRight],
  ['vouchers',     'petty-cash-entry',        'Petty Cash Entry',             DollarSign],
  ['vouchers',     'receipt-voucher',         'Receipt Voucher',              ArrowDownLeft],
  ['vouchers',     'vendor-invoicing',        'Vendor Invoicing',             ReceiptText],

  ['reports',      'balance-sheet',           'Balance Sheet',                ClipboardList],
  ['reports',      'cash-book',               'Cash Book',                    BookOpen],
  ['reports',      'day-book',                'Day Book',                     Calendar],
  ['reports',      'daily-mis-report',        'Daily MIS Report',             Activity],
  ['reports',      'ledger-report',           'Ledger Report',                List],
  ['reports',      'mis-report',              'MIS Report',                   BarChart3],
  ['reports',      'payables',                'Payables',                     TrendingDown],
  ['reports',      'profit-loss',             'Profit & Loss',                PieChart],
  ['reports',      'receivables',             'Receivables',                  TrendingUp],
  ['reports',      'trial-balance',           'Trial Balance',                Activity],
  ['reports',      'cash-balance-report',     'Cash Balance Report',          DollarSign],
  ['reports',      'date-wise-cash-balance',  'Date-wise Cash Balance',       Calendar],
  ['reports',      'cash-tally-report',       'Cash Tally Report',            FileText],

  ['transactions', 'bank-reconciliation',     'Bank Reconciliation',          CircleCheck],
  ['transactions', 'bulk-posting-utility',    'Bulk Posting Utility',         RefreshCw],
  ['transactions', 'posted-entries',          'Posted Entries',               List],
  ['transactions', 'cash-transactions',       'Cash Transactions',            Files],

  ['master',       'finance-groups',          'Finance Groups',               LayoutGrid],
  ['master',       'chart-of-accounts',       'Chart of Accounts',            Layers],
  ['master',       'ledger-posting-setup',    'Finance Ledger Posting Setup', Settings],
  ['master',       'financial-year-settings', 'Financial Year Settings',      Lock],
];

export const FINANCE_GROUPS = [
  { id: 'vouchers',     label: 'Vouchers',     icon: FileText, match: (id) => id.startsWith('fin-vouchers-') },
  { id: 'reports',      label: 'Reports',      icon: PieChart, match: (id) => id.startsWith('fin-reports-') },
  { id: 'transactions', label: 'Transactions', icon: Activity, match: (id) => id.startsWith('fin-transactions-') },
  { id: 'master',       label: 'Master',       icon: Database, match: (id) => id.startsWith('fin-master-') },
];

export const FINANCE_ITEMS = ITEMS.map(([group, id, label, icon]) => ({
  id: `fin-${group}-${id}`, label, icon, path: `/finance/${id}`, roles: ['ADMIN'],
}));

// Page title for /finance/:page
export const financeTitle = (page) => FINANCE_ITEMS.find((i) => i.path === `/finance/${page}`)?.label;
