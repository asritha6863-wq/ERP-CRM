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
    findMany: async ({ where }) => accounts.filter((a) => (where.id ? where.id.in.includes(a.id) : a.group === where.group)),
    findUnique: async ({ where }) => acc(where.id) || null,
  },
};
vi.mock('../utils/prisma.js', () => ({ default: db }));
const reports = await import('../services/finance/reports.service.js');

const d = (s) => new Date(`${s}T00:00:00.000Z`);
let n = 0;
const voucher = (date, type, lines, o = {}) => vouchers.push({ id: `v${++n}`, voucherNo: `${type}/${n}`, date: d(date), createdAt: new Date(n), type, status: 'POSTED', branchId: 'b1', narration: null, payee: null, ...o,
  lines: lines.map(([accountId, debit, credit]) => ({ accountId, debit: String(debit), credit: String(credit) })) });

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