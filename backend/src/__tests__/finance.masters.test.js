import { describe, it, expect, vi, beforeEach } from 'vitest';

let T, seq;
const CHILD = { voucher: ['voucherLine', 'voucherId'] };
function match(row, where = {}) {
  return Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'NOT') return !match(row, w);
    if (k === 'voucher' && row.voucherId) return match(T.voucher.find((x) => x.id === row.voucherId) || {}, w);
    const v = row[k];
    if (w === null) return v == null;
    if (typeof w !== 'object' || w instanceof Date) return w instanceof Date ? +v === +w : v === w;
    if ('in' in w) return w.in.includes(v);
    if ('not' in w) return w.not === null ? v != null : v !== w.not;
    if ('equals' in w) return String(v ?? '').toLowerCase() === String(w.equals).toLowerCase();
    if ('startsWith' in w) return String(v ?? '').startsWith(w.startsWith);
    if ('contains' in w) return String(v ?? '').toLowerCase().includes(String(w.contains).toLowerCase());
    if ('lte' in w || 'gte' in w || 'lt' in w || 'gt' in w) return (!w.lte || v <= w.lte) && (!w.gte || v >= w.gte) && (!w.lt || v < w.lt) && (!w.gt || v > w.gt);
    return true;
  });
}
function table(name) {
  const kids = (r) => (r && CHILD[name] ? { ...r, lines: T[CHILD[name][0]].filter((l) => l[CHILD[name][1]] === r.id) } : r && name === 'voucherLine' ? { ...r, voucher: T.voucher.find((x) => x.id === r.voucherId) } : r);
  return {
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map(kids),
    findFirst: async ({ where, orderBy } = {}) => {
      const l = T[name].filter((r) => match(r, where));
      if (orderBy?.startDate === 'asc') l.sort((a, b) => a.startDate - b.startDate);
      return kids(orderBy?.startDate === 'asc' ? l[0] : l.at(-1)) || null;
    },
    findUnique: async ({ where }) => kids(T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data;
      const r = { id: `${name}${++seq}`, createdAt: new Date(Date.now() + seq), isActive: true, status: name === 'voucher' ? 'POSTED' : rest.status, ...rest };
      T[name].push(r);
      if (lines?.create) lines.create.forEach((l) => T.voucherLine.push({ id: `l${++seq}`, voucherId: r.id, ...l }));
      return kids(r);
    },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    groupBy: async ({ by, where }) => {
      const g = new Map();
      for (const r of T[name].filter((x) => match(x, where))) { const k = r[by[0]]; const s = g.get(k) || { debit: 0, credit: 0 }; s.debit += Number(r.debit || 0); s.credit += Number(r.credit || 0); g.set(k, s); }
      return [...g].map(([k, s]) => ({ [by[0]]: k, _sum: { debit: s.debit.toFixed(2), credit: s.credit.toFixed(2) } }));
    },
    delete: async ({ where }) => { T[name].splice(T[name].findIndex((r) => r.id === where.id), 1); return {}; },
  };
}
const db = {};
vi.mock('../utils/prisma.js', () => ({ default: db }));
vi.mock('../services/finance/reports.service.js', async (orig) => ({ ...(await orig()), profitLoss: async () => ({ totals: { netProfit: 12345.67 } }) }));
const m = await import('../services/finance/masters.service.js');
const fin = await import('../services/finance/finance.service.js');
const admin = { id: 'u1', role: 'ADMIN' };
const bal = (lines) => lines.reduce((s, l) => s + Math.round(Number(l.debit) * 100) - Math.round(Number(l.credit) * 100), 0);

beforeEach(() => {
  seq = 0;
  T = { accountGroup: [], financeAccount: [], voucher: [], voucherLine: [], financialYear: [], postingRule: [], branch: [{ id: 'b1', name: 'Calicut' }, { id: 'b2', name: 'Kochi' }], productMaster: [{ id: 'gold', type: 'CATEGORY', name: 'Gold' }], user: [] };
  for (const k of Object.keys(T)) db[k] = table(k);
  db.$transaction = async (fn) => fn(db);
});

describe('finance groups', () => {
  it('creates the 5 natures and 21 standard groups once; custom groups keep the nature and roll up', async () => {
    const g = await m.groups();
    expect(g.total).toBe(26);
    expect(g.data.find((x) => x.name === 'Sundry Debtors')).toMatchObject({ parent: 'Current Assets', nature: 'ASSETS', isSystem: true, path: 'Current Assets > Sundry Debtors' });
    await m.groups();
    expect(T.accountGroup.length).toBe(26);
    const debtors = T.accountGroup.find((x) => x.systemKey === 'SUNDRY_DEBTORS');
    await expect(m.createGroup({ name: 'Retail Debtors', nature: 'LIABILITIES', parentId: debtors.id })).rejects.toMatchObject({ message: expect.stringContaining('same nature') });
    const c = await m.createGroup({ name: 'Retail Debtors', nature: 'ASSETS', parentId: debtors.id });
    expect(c).toMatchObject({ baseGroup: 'SUNDRY_DEBTORS' });
    expect((await m.createGroup({ name: 'Misc Assets', nature: 'ASSETS' })).baseGroup).toBe('CURRENT_ASSETS');
    await expect(m.deleteGroup(debtors.id)).rejects.toMatchObject({ message: 'System groups cannot be deleted' });
  });
});

describe('chart of accounts openings', () => {
  it('posts branch-wise openings against the opening difference, and replaces them on change', async () => {
    await m.groups();
    const debtors = T.accountGroup.find((x) => x.systemKey === 'SUNDRY_DEBTORS');
    const a = await m.saveAccount(admin, { name: 'Anjali Menon', groupId: debtors.id, openingSide: 'DR', openings: [{ branchId: 'b1', amount: 1000 }, { branchId: 'b2', amount: 500 }], description: 'Old balance' });
    expect(T.financeAccount.find((x) => x.id === a.id)).toMatchObject({ group: 'SUNDRY_DEBTORS', description: 'Old balance', subGroupId: null });
    const posted = T.voucher.filter((v) => v.status === 'POSTED');
    expect(posted.map((v) => v.referenceNo)).toEqual([`OPENING:${a.id}:b1`, `OPENING:${a.id}:b2`]);
    for (const v of posted) expect(bal(T.voucherLine.filter((l) => l.voucherId === v.id))).toBe(0);
    await m.saveAccount(admin, { name: 'Anjali Menon', groupId: debtors.id, openingSide: 'CR', openings: [{ branchId: null, amount: 250 }] }, a.id);
    expect(T.voucher.filter((v) => v.status === 'POSTED').map((v) => v.referenceNo)).toEqual([`OPENING:${a.id}:ALL`]);
    expect(T.voucher.filter((v) => v.status === 'CANCELLED')).toHaveLength(2);
    await expect(fin.cancelVoucher(admin, T.voucher.find((v) => v.status === 'POSTED').id, 'oops')).rejects.toMatchObject({ message: expect.stringContaining('opening balance') });
    const nature = T.accountGroup.find((x) => x.systemKey === 'NATURE:ASSETS');
    await expect(m.saveAccount(admin, { name: 'X', groupId: nature.id })).rejects.toMatchObject({ message: expect.stringContaining('not a nature heading') });
  });
});

describe('posting rules', () => {
  it('a category rule beats the all-category rule, which beats the system ledger', async () => {
    T.financeAccount.push({ id: 'goldSales', name: 'Gold Sales', group: 'SALES_ACCOUNTS', isActive: true }, { id: 'allSales', name: 'Retail Sales', group: 'SALES_ACCOUNTS', isActive: true });
    expect((await fin.ledgerFor(db, 'SALES', 'SALES', 'gold')).systemKey).toBe('SALES');
    await m.createRule({ txnType: 'SALES', roleKey: 'SALES', ledgerId: 'allSales' });
    await m.createRule({ txnType: 'SALES', roleKey: 'SALES', categoryId: 'gold', ledgerId: 'goldSales', label: 'Gold sales' });
    expect((await fin.ledgerFor(db, 'SALES', 'SALES', 'gold')).id).toBe('goldSales');
    expect((await fin.ledgerFor(db, 'SALES', 'SALES', 'silver')).id).toBe('allSales');
    await expect(m.createRule({ txnType: 'SALES', roleKey: 'GST_OUTPUT_CGST', categoryId: 'gold', ledgerId: 'allSales' })).rejects.toMatchObject({ message: expect.stringContaining('Only the sales') });
    await expect(m.createRule({ txnType: 'SALES', roleKey: 'SALES', ledgerId: 'goldSales' })).rejects.toMatchObject({ message: expect.stringContaining('already exists') });
  });
});

describe('financial years', () => {
  it('rejects overlaps; closing records the profit and locks postings until reopened', async () => {
    await m.createYear({ name: 'FY 2025-26', startDate: '2025-04-01', endDate: '2026-03-31' });
    await expect(m.createYear({ name: 'FY X', startDate: '2026-03-01', endDate: '2027-02-28' })).rejects.toMatchObject({ message: expect.stringContaining('overlap FY 2025-26') });
    await m.createYear({ name: 'FY 2026-27', startDate: '2026-04-01', endDate: '2027-03-31' });
    const { data } = await m.years();
    const earlier = data.find((y) => y.name === 'FY 2025-26'), later = data.find((y) => y.name === 'FY 2026-27');
    await expect(m.closeYear(admin, later.id)).rejects.toMatchObject({ message: expect.stringContaining('Close FY 2025-26 first') });
    const after = await m.closeYear(admin, earlier.id);
    expect(after.data.find((y) => y.id === earlier.id)).toMatchObject({ status: 'CLOSED', netProfit: 12345.67 });
    T.financeAccount.push({ id: 'cash', name: 'Cash', group: 'CASH_IN_HAND', isActive: true }, { id: 'cap', name: 'Capital', group: 'CAPITAL_ACCOUNT', isActive: true });
    const post = (date) => fin.postVoucherInTx(db, admin, { type: 'JOURNAL', date: new Date(`${date}T00:00:00Z`), lines: [{ accountId: 'cash', debit: 100, credit: 0 }, { accountId: 'cap', debit: 0, credit: 100 }] });
    await expect(post('2025-10-01')).rejects.toMatchObject({ message: expect.stringContaining('FY 2025-26 is closed') });
    await post('2026-05-01');
    await expect(m.reopenYear({ id: 'u2', role: 'MANAGER' }, earlier.id)).rejects.toMatchObject({ statusCode: 403 });
    await m.reopenYear(admin, earlier.id);
    await post('2025-10-01');
  });
});
