import {
  FileText, PieChart, Activity, Database, Receipt, Wallet, BookOpen, Scale, Landmark, ArrowLeftRight,
  ClipboardList, CreditCard, Banknote, ListTree, BookUser, Percent, CalendarRange,
} from 'lucide-react';

// FINANCE section of the sidebar. Screens are placeholders ("coming soon") until each one is built.
// [group, id, label, icon]
const ITEMS = [
  ['vouchers',     'receipt-voucher',  'Receipt Voucher',         Receipt],
  ['vouchers',     'payment-voucher',  'Payment Voucher',         Wallet],
  ['vouchers',     'journal-voucher',  'Journal Voucher',         BookOpen],
  ['vouchers',     'contra-voucher',   'Contra Voucher',          ArrowLeftRight],
  ['vouchers',     'debit-note',       'Debit Note',              FileText],
  ['vouchers',     'credit-note',      'Credit Note',             FileText],

  ['reports',      'day-book',         'Day Book',                CalendarRange],
  ['reports',      'cash-book',        'Cash Book',               Banknote],
  ['reports',      'bank-book',        'Bank Book',               Landmark],
  ['reports',      'ledger-report',    'Ledger Report',           BookUser],
  ['reports',      'trial-balance',    'Trial Balance',           Scale],
  ['reports',      'profit-loss',      'Profit & Loss',           PieChart],
  ['reports',      'balance-sheet',    'Balance Sheet',           ClipboardList],
  ['reports',      'gst-report',       'GST Report',              Percent],

  ['transactions', 'expense-entry',    'Expense Entry',           Wallet],
  ['transactions', 'bank-deposit',     'Bank Deposit / Withdraw', Landmark],
  ['transactions', 'customer-advance', 'Customer Advance',        CreditCard],
  ['transactions', 'supplier-payment', 'Supplier Payment',        Banknote],

  ['master',       'account-groups',   'Account Groups',          ListTree],
  ['master',       'ledgers',          'Ledger Master',           BookUser],
  ['master',       'bank-accounts',    'Bank Accounts',           Landmark],
  ['master',       'tax-rates',        'Tax Rates',               Percent],
  ['master',       'financial-years',  'Financial Years',         CalendarRange],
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
