import { describe, it, expect, vi, beforeEach } from 'vitest';

// Small fake database for voucher lines and cash transfers
let accounts, vouchers, lines, transfers;
const cmp = (val, cond) => {
  if (cond === null) return val === null || val === undefined;
  if (cond instanceof Date || typeof cond !== 'object') return val === cond || (val instanceof Date && cond instanceof Date && +val === +cond);
  if ('in' in cond) return cond.in.includes(val);
  if (val === null || val === undefined) return false;
  return (!cond.gte || val >= cond.gte) && (!cond.lte || val <= cond.lte) && (!cond.gt || val > cond.gt);
};
const matchObj = (obj, where = {}) => Object.entries(where).every(([k, w]) => {
  if (k === 'AND') return w.every((x) => matchObj(obj, x));
  if (k === 'OR') return w.some((x) => matchObj(obj, x));
  if (k === 'voucher') return matchObj(vouchers.find((v) => v.id === obj.voucherId), w);
  return cmp(obj[k], w);
});
const lineOut = (l) => {
  const v = vouchers.find((x) => x.id === l.voucherId);
  return { ...l, account: accounts.find((a) => a.id === l.accountId), voucher: { ...v, lines: lines.filter((x) => x.voucherId === v.id).map((x) => ({ ...x, account: accounts.find((a) => a.id === x.accountId) })) } };
};
const sum = (ls, k) => ls.reduce((s, l) => s + Number(l[k]), 0).toFixed(2);
const db = {
  financeAccount: { findUnique: async ({ where }) => accounts.find((a) => a.id === where.id) || null },
  voucherLine: {
    aggregate: async ({ where }) => { const ls = lines.filter((l) => matchObj(l, where)); return { _sum: { debit: sum(ls, 'debit'), credit: sum(ls, 'credit') } }; },
    findMany: async ({ where }) => lines.filter((l) => matchObj(l, where)).map(lineOut)
      .sort((a, b) => a.voucher.date - b.voucher.date),
    update: async ({ where, data }) => Object.assign(lines.find((l) => l.id === where.id), data),
  },
  voucher: {
    count: async ({ where }) => vouchers.filter((v) => matchObj(v, where)).length,
    findMany: async ({ where }) => vouchers.filter((v) => matchObj(v, where)).map((v) => ({ ...v, lines: lines.filter((l) => l.voucherId === v.id).map((l) => ({ ...l, account: accounts.find((a) => a.id === l.accountId) })) })),
  },
  branch: {
    count: async ({ where }) => ['b1', 'b2'].filter((id) => where.id.in.includes(id)).length,
    findMany: async () => [{ id: 'b1', name: 'Kochi' }, { id: 'b2', name: 'Thrissur' }],
  },
  user: { findMany: async () => [{ id: 'u1', name: 'Admin' }] },
  cashTransfer: {
    findFirst: async () => transfers.at(-1) || null,
    findUnique: async ({ where }) => transfers.find((t) => t.id === where.id) || null,
    create: async ({ data }) => { const t = { id: `t${transfers.length + 1}`, status: 'PENDING', receivedAmount: null, receivedById: null, closeReason: null, ...data }; transfers.push(t); return t; },
    updateMany: async ({ where, data }) => { const t = transfers.find((x) => x.id === where.id && x.status === where.status); if (!t) return { count: 0 }; Object.assign(t, data); return { count: 1 }; },
  },
  $transaction: async (list) => Promise.all(list),
};
vi.mock('../utils/prisma.js', () => ({ default: db }));
const tx = await import('../services/finance/transactions.service.js');

const d = (s) => new Date(`${s}T00:00:00.000Z`);
beforeEach(() => {
  accounts = [{ id: 'bank', name: 'Federal Bank', group: 'BANK_ACCOUNTS', isActive: true }, { id: 'rent', name: 'Shop Rent', group: 'INDIRECT_EXPENSES', isActive: true }, { id: 'cust', name: 'Anjali', group: 'SUNDRY_DEBTORS', isActive: true }];
  vouchers = [
    { id: 'v1', voucherNo: 'RV/2026-27/0001', type: 'RECEIPT', date: d('2026-11-28'), status: 'POSTED', financialYear: '2026-27', createdAt: d('2026-11-28') },
    { id: 'v2', voucherNo: 'PV/2026-27/0001', type: 'PAYMENT', date: d('2026-12-02'), status: 'POSTED', financialYear: '2026-27', createdAt: d('2026-12-02') },
    { id: 'v3', voucherNo: 'RV/2026-27/0002', type: 'RECEIPT', date: d('2026-12-05'), status: 'POSTED', financialYear: '2026-27', createdAt: d('2026-12-05') },
    { id: 'v4', voucherNo: 'PV/2026-27/0002', type: 'PAYMENT', date: d('2026-12-06'), status: 'CANCELLED', financialYear: '2026-27', createdAt: d('2026-12-06') },
  ];
  lines = [
    { id: 'l1', voucherId: 'v1', accountId: 'bank', debit: '50000', credit: '0', bankDate: d('2026-11-29'), sortOrder: 0 },
    { id: 'l2', voucherId: 'v1', accountId: 'cust', debit: '0', credit: '50000', bankDate: null, sortOrder: 1 },
    { id: 'l3', voucherId: 'v2', accountId: 'rent', debit: '12000', credit: '0', bankDate: null, sortOrder: 0 },
    { id: 'l4', voucherId: 'v2', accountId: 'bank', debit: '0', credit: '12000', bankDate: null, sortOrder: 1 },
    { id: 'l5', voucherId: 'v3', accountId: 'bank', debit: '8000.50', credit: '0', bankDate: null, sortOrder: 0 },
    { id: 'l6', voucherId: 'v3', accountId: 'cust', debit: '0', credit: '8000.50', bankDate: null, sortOrder: 1 },
    { id: 'l7', voucherId: 'v4', accountId: 'bank', debit: '0', credit: '999', bankDate: null, sortOrder: 0 },
  ];
  transfers = [];
});

describe('bank reconciliation', () => {
  it('works out the bank balance from the books and the entries not yet cleared', async () => {
    const r = await tx.bankReconciliation({ accountId: 'bank', from: '2026-12-01', to: '2026-12-31' });
    // Books: 50000 − 12000 + 8000.50 = 46000.50; not cleared: deposit 8000.50, payment 12000
    expect(r.summary).toMatchObject({ bookBalance: 46000.5, pendingDeposits: 8000.5, pendingPayments: 12000, bankBalance: 50000, unclearedCount: 2 });
    expect(r.rows.map((x) => x.voucherNo)).toEqual(['PV/2026-27/0001', 'RV/2026-27/0002']); // cleared Nov entry and cancelled voucher are left out
    expect(r.rows[0]).toMatchObject({ particulars: 'Shop Rent', withdrawal: 12000, cleared: false });
  });
  it('only bank or cash accounts', async () => {
    await expect(tx.bankReconciliation({ accountId: 'rent' })).rejects.toMatchObject({ message: expect.stringContaining('bank or cash') });
  });
  it('saves bank dates with checks', async () => {
    await tx.setBankDates([{ id: 'l4', bankDate: '2026-12-03', bankReference: 'CHQ 1002' }]);
    expect(lines.find((l) => l.id === 'l4')).toMatchObject({ bankReference: 'CHQ 1002' });
    await expect(tx.setBankDates([{ id: 'l5', bankDate: '2026-12-01' }])).rejects.toMatchObject({ message: expect.stringContaining('before the voucher date') });
    await expect(tx.setBankDates([{ id: 'l3', bankDate: '2026-12-03' }])).rejects.toMatchObject({ message: expect.stringContaining('Only bank and cash') });
    await expect(tx.setBankDates([{ id: 'l7', bankDate: '2026-12-07' }])).rejects.toMatchObject({ message: expect.stringContaining('cancelled') });
  });
});

describe('posting check', () => {
  it('flags unbalanced vouchers and wrong financial year', () => {
    const v = { date: d('2026-12-05'), financialYear: '2025-26', lines: [{ debit: '100', credit: '0' }, { debit: '0', credit: '99' }] };
    const p = tx.voucherProblems(v);
    expect(p.join(' | ')).toMatch(/do not equal credits/);
    expect(p.join(' | ')).toMatch(/numbered in 2025-26/);
    expect(tx.voucherProblems({ date: d('2026-12-05'), financialYear: '2026-27', lines: [{ debit: '5', credit: '0' }, { debit: '0', credit: '5' }] })).toEqual([]);
  });
  it('checks posted vouchers in the period', async () => {
    lines.push({ id: 'bad', voucherId: 'v3', accountId: 'rent', debit: '1', credit: '0' });
    const r = await tx.postingCheck({ from: '2026-11-01', to: '2026-12-31' });
    expect(r).toMatchObject({ total: 3, checked: 3, pages: 1 });
    expect(r.issues).toEqual([expect.objectContaining({ voucherNo: 'RV/2026-27/0002' })]);
  });
});

describe('cash transfers', () => {
  const user = { id: 'u1' };
  it('send, then receive with a matching count', async () => {
    const t = await tx.createCashTransfer(user, { fromBranchId: 'b1', toBranchId: 'b2', counts: { 500: 10, 100: 5 } });
    expect(t).toMatchObject({ transferNo: expect.stringMatching(/^CT\/\d{4}-\d{2}\/0001$/), amount: 5500, status: 'PENDING', fromBranch: 'Kochi', toBranch: 'Thrissur' });
    const r = await tx.receiveCashTransfer(user, t.id, { counts: { 500: 10, 100: 5 } });
    expect(r).toMatchObject({ status: 'RECEIVED', receivedAmount: 5500 });
    await expect(tx.receiveCashTransfer(user, t.id, { counts: { 500: 10, 100: 5 } })).rejects.toMatchObject({ message: expect.stringContaining('already received') });
  });
  it('a different count needs an explanation', async () => {
    const t = await tx.createCashTransfer(user, { fromBranchId: 'b1', toBranchId: 'b2', counts: { 2000: 1 } });
    await expect(tx.receiveCashTransfer(user, t.id, { counts: { 500: 3 } })).rejects.toMatchObject({ message: expect.stringContaining('Explain the difference') });
    const r = await tx.receiveCashTransfer(user, t.id, { counts: { 500: 3 }, note: 'One ₹500 note missing' });
    expect(r).toMatchObject({ receivedAmount: 1500, closeReason: 'One ₹500 note missing' });
  });
  it('rules for sending, rejecting and cancelling', async () => {
    await expect(tx.createCashTransfer(user, { fromBranchId: 'b1', toBranchId: 'b1', counts: { 100: 1 } })).rejects.toMatchObject({ message: expect.stringContaining('different') });
    await expect(tx.createCashTransfer(user, { fromBranchId: 'b1', toBranchId: 'b2', counts: {} })).rejects.toMatchObject({ message: expect.stringContaining('notes and coins') });
    const t = await tx.createCashTransfer(user, { fromBranchId: 'b1', toBranchId: 'b2', counts: { 100: 1 } });
    await expect(tx.closeCashTransfer(user, t.id, 'REJECTED', '')).rejects.toMatchObject({ message: 'Enter a reason' });
    expect(await tx.closeCashTransfer(user, t.id, 'CANCELLED', 'Sent by mistake')).toMatchObject({ status: 'CANCELLED', closeReason: 'Sent by mistake' });
  });
});
