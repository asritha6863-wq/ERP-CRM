import { describe, it, expect, vi, beforeEach } from 'vitest';

// Fake ledger: vouchers with lines; the fake prisma applies the voucher filter the reports use
let accounts = [];
let vouchers = [];
const inFilter = (v, f = {}) => {
  if (f.AND) return f.AND.every((x) => inFilter(v, x));
  if (f.status && v.status !== f.status) return false;
  if (f.branchId && v.branchId !== f.branchId) return false;
  if (f.type && v.type !== f.type) return false;
  if (f.date?.gte && v.date < f.date.gte) return false;
  if (f.date?.lte && v.date > f.date.lte) return false;
  return true;
};
const allLines = (where) => vouchers.flatMap((v) => (inFilter(v, where.voucher) ? v.lines.map((l, i) => ({ ...l, sortOrder: i, voucher: v })) : []))
  .filter((l) => !where.accountId?.in || where.accountId.in.includes(l.accountId));
const sumOf = (ls, k) => ls.reduce((s, l) => s + Number(l[k]), 0).toFixed(2);
const acc = (id) => accounts.find((a) => a.id === id);
const db = {
  voucherLine: {
    groupBy: async ({ where }) => {
      const m = new Map();
      allLines(where).forEach((l) => m.set(l.accountId, [...(m.get(l.accountId) || []), l]));
      return [...m].map(([accountId, ls]) => ({ accountId, _sum: { debit: sumOf(ls, 'debit'), credit: sumOf(ls, 'credit') } }));
    },
    aggregate: async ({ where }) => { const ls = allLines(where); return { _sum: { debit: sumOf(ls, 'debit'), credit: sumOf(ls, 'credit') } }; },
    findMany: async ({ where }) => allLines(where).map((l) => ({ ...l, voucher: { ...l.voucher, partyAccount: null, lines: l.voucher.lines.map((x) => ({ ...x, account: { name: acc(x.accountId).name } })) } })),
  },
  financeAccount: {
    findMany: async ({ where = {} }) => accounts.filter((a) => (where.id ? where.id.in.includes(a.id) : where.group?.in ? where.group.in.includes(a.group) : where.group ? a.group === where.group : true)).map((a) => ({ isActive: true, systemKey: null, ...a })),
    findUnique: async ({ where }) => acc(where.id) || null,
  },
};
vi.mock('../utils/prisma.js', () => ({ default: db }));
const reports = await import('../services/finance/reports.service.js');

const d = (s) => new Date(`${s}T00:00:00.000Z`);
let n = 0;
const voucher = (date, type, lines, o = {}) => vouchers.push({ id: `v${++n}`, voucherNo: `${type}/${n}`, date: d(date), createdAt: new Date(n), type, status: 'POSTED', branchId: 'b1', narration: null, payee: null, ...o,
  lines: lines.map(([accountId, debit, credit, weight]) => ({ accountId, debit: String(debit), credit: String(credit), weight: weight ?? null })) });

beforeEach(() => {
  n = 0; vouchers = [];
  accounts = [
    { id: 'cap', name: 'Partner Capital', group: 'CAPITAL_ACCOUNT' }, { id: 'cash', name: 'Cash', group: 'CASH_IN_HAND' },
    { id: 'bank', name: 'Federal Bank', group: 'BANK_ACCOUNTS' }, { id: 'rent', name: 'Shop Rent', group: 'INDIRECT_EXPENSES' },
    { id: 'sales', name: 'Sales', group: 'SALES_ACCOUNTS' }, { id: 'sup', name: 'Ariha Diamonds', group: 'SUNDRY_CREDITORS' },
    { id: 'cgst', name: 'Input CGST', group: 'DUTIES_TAXES' },
  ];
  voucher('2026-12-01', 'CAPITAL_JOURNAL', [['bank', 500000, 0], ['cap', 0, 500000]]);
  voucher('2026-12-02', 'CONTRA', [['cash', 20000, 0], ['bank', 0, 20000]]);
  voucher('2026-12-05', 'PAYMENT', [['rent', 15000.5, 0], ['cash', 0, 15000.5]]);
  voucher('2026-12-06', 'RECEIPT', [['cash', 1200.25, 0], ['sales', 0, 1200.25]]);
  voucher('2026-12-07', 'VENDOR_INVOICE', [['rent', 450, 0], ['cgst', 40.5, 0], ['sup', 0, 490.5]]);
  voucher('2026-12-07', 'PAYMENT', [['rent', 999, 0], ['cash', 0, 999]], { status: 'CANCELLED' });
});

describe('balance sheet', () => {
  it('balances: assets = liabilities + equity (with net profit)', async () => {
    const r = await reports.balanceSheet({ asOf: '2026-12-31' });
    // Bank 480000 + Cash 6199.75 = 486199.75
    expect(r.totals.assets).toBe(486199.75);
    // Creditors 490.50, Input CGST −40.50 (debit balance shown as negative liability)
    expect(r.totals.liabilities).toBe(450);
    // Capital 500000 + net profit (1200.25 − 15450.50 = −14250.25)
    const np = r.equity.find((g) => g.group === 'NET_PROFIT');
    expect(np.amount).toBe(-14250.25);
    expect(r.totals.liabilitiesAndEquity).toBe(486199.75);
    expect(r.totals.variance).toBe(0);
    expect(r.assets.map((g) => g.label)).toEqual(['Bank Accounts', 'Cash-in-Hand']);
  });
  it('only counts entries up to the as-of date and skips cancelled vouchers', async () => {
    const r = await reports.balanceSheet({ asOf: '2026-12-01' });
    expect(r.totals).toMatchObject({ assets: 500000, liabilitiesAndEquity: 500000, variance: 0 });
  });
});

describe('cash book', () => {
  it('opening balance, receipts, payments, running and closing balance', async () => {
    const r = await reports.cashBook({ from: '2026-12-05', to: '2026-12-31' });
    expect(r.opening).toBe(20000);
    expect(r.rows.map((x) => [x.voucherNo, x.receipt, x.payment, x.balance])).toEqual([
      ['PAYMENT/3', 0, 15000.5, 4999.5], ['RECEIPT/4', 1200.25, 0, 6199.75],
    ]);
    expect(r.rows[0].particulars).toBe('Shop Rent');
    expect(r).toMatchObject({ receipts: 1200.25, payments: 15000.5, closing: 6199.75 });
  });
  it('merges entries per day', async () => {
    const r = await reports.cashBook({ from: '2026-12-01', to: '2026-12-31', merge: 'daily' });
    expect(r.rows).toHaveLength(3);
    expect(r.closing).toBe(6199.75);
  });
  it('rejects a reversed date range and non-cash accounts', async () => {
    await expect(reports.cashBook({ from: '2026-12-09', to: '2026-12-01' })).rejects.toMatchObject({ message: expect.stringContaining('on or before') });
    await expect(reports.cashBook({ accountId: 'rent' })).rejects.toMatchObject({ message: expect.stringContaining('cash or bank') });
  });
});
describe('trial balance', () => {
  it('debits equal credits and closing Dr equals closing Cr', async () => {
    const r = await reports.trialBalance({ from: '2026-12-01', to: '2026-12-31' });
    expect(r.totals.debit).toBe(r.totals.credit);
    expect(r.totals.debit).toBe(536691.25); // 500000 + 20000 + 15000.50 + 1200.25 + 490.50
    expect(r.totals.closingDebit).toBe(r.totals.closingCredit);
    expect(r.totals.balanced).toBe(true);
    expect(r.natures.map((n) => n.id)).toEqual(['ASSETS', 'LIABILITIES', 'EQUITY', 'INCOME', 'EXPENSES']);
    const bank = r.natures[0].groups.find((g) => g.group === 'BANK_ACCOUNTS');
    expect(bank).toMatchObject({ debit: 500000, credit: 20000, closing: 480000 });
  });
  it('moves earlier entries into the opening balance', async () => {
    const r = await reports.trialBalance({ from: '2026-12-05', to: '2026-12-31' });
    const cash = r.natures[0].groups.find((g) => g.group === 'CASH_IN_HAND').accounts[0];
    expect(cash).toMatchObject({ opening: 20000, debit: 1200.25, credit: 15000.5, closing: 6199.75 });
    expect(r.totals.opening).toBe(0);
  });
});

describe('payables and receivables', () => {
  it('payables show the creditor balance as a positive amount, with metal weight', async () => {
    voucher('2026-12-07', 'JOURNAL', [['rent', 1000, 0], ['sup', 0, 1000, 12.5]]);
    const r = await reports.partyBalances('PAYABLES', { from: '2026-12-01', to: '2026-12-31' });
    expect(r.label).toBe('Sundry Creditors');
    expect(r.accounts[0]).toMatchObject({ name: 'Ariha Diamonds', credit: 1490.5, closing: 1490.5 });
    expect(r.accounts[0].weight).toMatchObject({ out: 12.5, closing: 12.5 });
    expect(r.totals.closing).toBe(1490.5);
  });
  it('receivables show debtor balances', async () => {
    accounts.push({ id: 'cust', name: 'Anjali Menon', group: 'SUNDRY_DEBTORS' });
    voucher('2026-12-03', 'JOURNAL', [['cust', 5000, 0], ['sales', 0, 5000]]);
    const r = await reports.partyBalances('RECEIVABLES', { from: '2026-12-01', to: '2026-12-31' });
    expect(r.accounts).toEqual([expect.objectContaining({ name: 'Anjali Menon', debit: 5000, closing: 5000 })]);
  });
});

describe('profit and loss', () => {
  it('works out gross and net profit for the period', async () => {
    const r = await reports.profitLoss({ from: '2026-12-01', to: '2026-12-31' });
    expect(r.totals.sales).toBe(1200.25);
    expect(r.totals.purchases).toBe(0);
    expect(r.totals.grossProfit).toBe(1200.25);
    expect(r.totals.netProfit).toBe(-14250.25); // same as the balance sheet's net profit
    expect(r.profitLoss.debit[0]).toMatchObject({ label: 'Indirect Expenses', amount: 15450.5 });
  });
});

describe('date-wise cash balance', () => {
  it('one row per day with money in and out by voucher type', async () => {
    const r = await reports.dateWiseCash({ from: '2026-12-01', to: '2026-12-06' });
    expect(r.days).toHaveLength(6);
    expect(r.days[1]).toMatchObject({ date: '2026-12-02', opening: 0, in: { CONTRA: 20000 }, closing: 20000 });
    expect(r.days[4]).toMatchObject({ out: { PAYMENT: 15000.5 }, closing: 4999.5 });
    expect(r).toMatchObject({ opening: 0, closing: 6199.75, totalIn: 21200.25, totalOut: 15000.5, inTypes: ['CONTRA', 'RECEIPT'], outTypes: ['PAYMENT'] });
  });
});

describe('cash count', () => {
  it('totals notes and coins and rejects bad counts', () => {
    expect(reports.cleanCounts({ 500: 3, 100: '2', 10: '', 1: 0 })).toEqual({ counts: { 500: 3, 100: 2 }, total: 170000 });
    expect(() => reports.cleanCounts({ 200: 1.5 })).toThrow();
    expect(() => reports.cleanCounts({ 50: -1 })).toThrow();
  });
});