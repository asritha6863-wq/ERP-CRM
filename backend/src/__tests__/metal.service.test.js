import { describe, it, expect, vi, beforeEach } from 'vitest';

// In-memory Prisma stand-in, enough for the metal service and Finance posting
let T, seq;
const CHILD = { oldGoldPurchase: ['oldGoldPurchaseLine', 'purchaseId'], oldGoldSale: ['oldGoldSaleLine', 'saleId'], voucher: ['voucherLine', 'voucherId'] };
const eq = (v, w) => v === w || (v instanceof Date && w instanceof Date && +v === +w) || (v != null && w != null && typeof w !== 'object' && String(v) === String(w));
function match(row, where = {}) {
  return Object.entries(where).every(([k, w]) => {
    if (k === 'OR') return w.some((x) => match(row, x));
    const v = row[k];
    if (w === null || typeof w !== 'object' || w instanceof Date) return w === null ? v == null : eq(v, w);
    if ('in' in w) return w.in.includes(v);
    if ('equals' in w) return String(v).toLowerCase() === String(w.equals).toLowerCase();
    if ('contains' in w) return String(v || '').toLowerCase().includes(String(w.contains).toLowerCase());
    return true;
  });
}
const DEFAULTS = { oldGoldPurchase: { status: 'PENDING' }, oldGoldSale: { status: 'POSTED' }, jobWorkIssue: { status: 'ISSUED' }, meltingBatch: { status: 'ISSUED' }, voucher: { status: 'POSTED' } };
function table(name) {
  const kids = (r) => { if (!r || !CHILD[name]) return r; const [t, fk] = CHILD[name]; return { ...r, lines: T[t].filter((l) => l[fk] === r.id) }; };
  const sum = (l, k) => l.reduce((a, r) => a + Number(r[k] || 0), 0).toFixed(3);
  return {
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map(kids),
    findFirst: async ({ where } = {}) => kids(T[name].filter((r) => match(r, where)).at(-1) || null),
    findUnique: async ({ where }) => kids(T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data;
      const r = { id: `${name}${++seq}`, createdAt: new Date(Date.now() + seq), ...DEFAULTS[name], ...rest };
      T[name].push(r);
      if (lines?.create) { const [t, fk] = CHILD[name]; lines.create.forEach((l) => T[t].push({ id: `l${++seq}`, [fk]: r.id, ...l })); }
      return kids(r);
    },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    aggregate: async ({ where, _sum }) => { const l = T[name].filter((r) => match(r, where)); return { _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, sum(l, k)])) }; },
    groupBy: async ({ by, where, _sum }) => {
      const groups = new Map();
      for (const r of T[name].filter((x) => match(x, where))) { const key = by.map((b) => r[b]).join('|'); groups.set(key, [...(groups.get(key) || []), r]); }
      return [...groups.values()].map((l) => ({ ...Object.fromEntries(by.map((b) => [b, l[0][b]])), _count: { _all: l.length }, ...(_sum && { _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, sum(l, k)])) }) }));
    },
  };
}
const db = {};
vi.mock('../utils/prisma.js', () => ({ default: db }));
const mt = await import('../services/inventory/metal.service.js');
const user = { id: 'u1' };
const pool = async (metal) => (await mt.poolBalances({ branchId: 'b1' })).find((r) => r.metal === metal) || { grossWt: 0, pureWt: 0 };
const vlines = (voucherId) => T.voucherLine.filter((l) => l.voucherId === voucherId);
const bal = (lines) => lines.reduce((s, l) => s + Math.round(Number(l.debit) * 100) - Math.round(Number(l.credit) * 100), 0); // paise

beforeEach(() => {
  seq = 0;
  T = {
    branch: [{ id: 'b1', name: 'Kochi' }], user: [{ id: 'u1', name: 'Admin' }], customer: [{ id: 'cust', firstName: 'Anjali', lastName: 'Menon', phone: '9847000000' }],
    productMaster: [{ id: 'ref', name: 'Kerala Refinery', type: 'SUPPLIER', isActive: true }, { id: 'kar', name: 'Ravi Karigar', type: 'SUPPLIER', isActive: true }],
    financeAccount: [{ id: 'cash', name: 'Cash', group: 'CASH_IN_HAND', isActive: true }, { id: 'bank', name: 'SBI', group: 'BANK_ACCOUNTS', isActive: true }],
    voucher: [], voucherLine: [], financialYear: [], postingRule: [], metalMovement: [], oldGoldPurchase: [], oldGoldPurchaseLine: [], oldGoldSale: [], oldGoldSaleLine: [], jobWorkIssue: [], meltingBatch: [],
  };
  for (const k of Object.keys(T)) db[k] = table(k);
  db.$transaction = async (fn) => { // rolls back on error, like Postgres
    const snap = Object.fromEntries(Object.entries(T).map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));
    try { return await fn(db); } catch (e) { for (const k of Object.keys(T)) T[k].splice(0, T[k].length, ...snap[k]); throw e; }
  };
  db.$queryRaw = async () => [{ locked: 1 }];
});

const buy = (over = {}) => mt.createOldGoldPurchase(user, {
  branchId: 'b1', customerId: 'cust', paymentMethod: 'CASH', paymentAccountId: 'cash', date: '2025-06-10',
  lines: [{ description: 'Old chain', grossWt: '10.500', stoneWt: '0.500', touch: '91.6', rate: '7000' }], ...over,
});

describe('old gold purchase and approval', () => {
  it('values pure = net × touch ÷ 100 at the rate per pure gram, and waits for approval', async () => {
    const p = await buy({ deduction: '100' });
    expect(p.purchaseNo).toBe('OGP/2025-26/0001');
    expect(p.status).toBe('PENDING');
    expect(p.lines[0]).toMatchObject({ netWt: 10, pureWt: 9.16, amount: 64120 });
    expect(p.total).toBe(64020);
    expect(p.customerName).toBe('Anjali Menon');
    expect((await pool('OLD_GOLD')).grossWt).toBe(0); // nothing in the pool until approved
  });

  it('approval adds the gold to the pool and posts a balanced voucher', async () => {
    const p = await buy();
    const a = await mt.decideOldGoldPurchase(user, p.id, { decision: 'APPROVE' });
    expect(a).toMatchObject({ status: 'APPROVED', decidedBy: 'Admin' });
    expect(await pool('OLD_GOLD')).toMatchObject({ grossWt: 10.5, netWt: 10, pureWt: 9.16 });
    const v = T.voucher[0];
    expect(v.type).toBe('PURCHASE');
    expect(bal(vlines(v.id))).toBe(0);
    expect(vlines(v.id).find((l) => l.accountId === 'cash').credit).toBe('64120.00');
    await expect(mt.decideOldGoldPurchase(user, p.id, { decision: 'APPROVE' })).rejects.toMatchObject({ message: 'This purchase is already approved' });
  });

  it('rejection needs a reason and adds nothing', async () => {
    const p = await buy();
    await expect(mt.decideOldGoldPurchase(user, p.id, { decision: 'REJECT' })).rejects.toMatchObject({ message: 'Enter a reason' });
    await mt.decideOldGoldPurchase(user, p.id, { decision: 'REJECT', note: 'Fake ID' });
    expect(T.metalMovement).toHaveLength(0);
    expect(T.voucher).toHaveLength(0);
  });

  it('rejects bad input', async () => {
    await expect(buy({ paymentMethod: 'CREDIT' })).rejects.toMatchObject({ message: 'Choose the payment method' });
    await expect(buy({ paymentAccountId: 'bank' })).rejects.toMatchObject({ message: 'Choose an active cash account' });
    await expect(buy({ lines: [{ description: 'x', grossWt: '5', touch: '120', rate: '7000' }] })).rejects.toMatchObject({ message: 'Line 1 touch must be more than 0 and at most 100' });
    await expect(buy({ lines: [{ description: 'x', grossWt: '5', netWt: '6', touch: '91.6', rate: '7000' }] })).rejects.toMatchObject({ message: 'Line 1: net weight cannot be more than gross weight' });
    await expect(buy({ deduction: '70000' })).rejects.toMatchObject({ message: 'The deduction must be less than the purchase value' });
  });

  it('cancelling an approved purchase reverses the pool and the voucher, unless the gold was used', async () => {
    const p = await buy();
    await mt.decideOldGoldPurchase(user, p.id, { decision: 'APPROVE' });
    await mt.createMeltingIssue(user, { branchId: 'b1', melterName: 'Melter', grossWt: '5', touch: '91.6' });
    await expect(mt.cancelOldGoldPurchase(user, p.id, 'mistake')).rejects.toMatchObject({ message: expect.stringContaining('cannot be cancelled') });
    await mt.cancelMelting(user, T.meltingBatch[0].id, 'not needed');
    const c = await mt.cancelOldGoldPurchase(user, p.id, 'mistake');
    expect(c.status).toBe('CANCELLED');
    expect((await pool('OLD_GOLD')).grossWt).toBe(0);
    expect(T.voucher[0].status).toBe('CANCELLED');
  });

  it('lists with counts per status', async () => {
    const a = await buy(); await buy();
    await mt.decideOldGoldPurchase(user, a.id, { decision: 'APPROVE' });
    const r = await mt.listOldGoldPurchases({ status: 'PENDING' });
    expect(r.total).toBe(1);
    expect(r.counts).toEqual({ APPROVED: 1, PENDING: 1 });
  });
});

describe('old gold metal sale', () => {
  beforeEach(async () => { const p = await buy(); await mt.decideOldGoldPurchase(user, p.id, { decision: 'APPROVE' }); });
  const sell = (over = {}) => mt.createOldGoldSale(user, { branchId: 'b1', refinerId: 'ref', date: '2025-06-11', lines: [{ metal: 'OLD_GOLD', grossWt: '10.5', netWt: '10', touch: '91.6', rate: '7100' }], ...over });

  it('charges CGST 1.5% + SGST 1.5%, takes the metal out and posts a balanced sales voucher', async () => {
    const s = await sell();
    expect(s).toMatchObject({ saleNo: 'OGS/2025-26/0001', taxable: 65036, cgst: 975.54, sgst: 975.54, total: 66987.08, refiner: 'Kerala Refinery' });
    expect((await pool('OLD_GOLD')).grossWt).toBe(0);
    const v = T.voucher.find((x) => x.type === 'SALES');
    expect(v.voucherNo).toBe('SAL/2025-26/0001');
    expect(bal(vlines(v.id))).toBe(0);
  });

  it('refuses to sell more than the pool holds, and cancelling puts the metal back', async () => {
    await expect(sell({ lines: [{ metal: 'OLD_GOLD', grossWt: '11', touch: '91.6', rate: '7100' }] })).rejects.toMatchObject({ message: expect.stringContaining('only 10.500 g gross') });
    await expect(sell({ lines: [{ metal: 'FINE_GOLD', grossWt: '1', touch: '99.5', rate: '7100' }] })).rejects.toMatchObject({ message: expect.stringContaining('Fine gold: only 0.000 g') });
    const s = await sell();
    await mt.cancelOldGoldSale(user, s.id, 'wrong rate');
    expect((await pool('OLD_GOLD')).grossWt).toBe(10.5);
    expect(T.voucher.find((x) => x.type === 'SALES').status).toBe('CANCELLED');
  });
});

describe('job work and melting', () => {
  beforeEach(async () => { const p = await buy(); await mt.decideOldGoldPurchase(user, p.id, { decision: 'APPROVE' }); });

  it('job work issue takes metal to the karigar, with a fixed rate valued on pure', async () => {
    const j = await mt.createJobWork(user, { branchId: 'b1', date: '2025-06-12', karigarId: 'kar', processType: 'MAKING', metal: 'OLD_GOLD', grossWt: '5', touch: '91.6', rateFixing: 'FIX', rate: '7000' });
    expect(j).toMatchObject({ issueNo: 'JW/2025-26/0001', pureWt: 4.58, metalValue: 32060, karigar: 'Ravi Karigar' });
    expect((await pool('OLD_GOLD')).grossWt).toBe(5.5);
    await expect(mt.createJobWork(user, { branchId: 'b1', karigarId: 'kar', processType: 'MAKING', metal: 'OLD_GOLD', grossWt: '1', touch: '91.6', rateFixing: 'FIX' })).rejects.toMatchObject({ message: 'Enter the fixed rate per gram' });
    await expect(mt.createJobWork(user, { branchId: 'b1', karigarId: 'kar', processType: 'X', metal: 'OLD_GOLD', grossWt: '1', touch: '91.6' })).rejects.toMatchObject({ message: 'Choose the process type' });
    await mt.cancelJobWork(user, j.id, 'not needed');
    expect((await pool('OLD_GOLD')).grossWt).toBe(10.5);
  });

  it('melting receipt works out recovery % and loss, and adds fine gold', async () => {
    const b = await mt.createMeltingIssue(user, { branchId: 'b1', date: '2025-06-12', melterName: 'Sree Melting', grossWt: '10', touch: '91.6' });
    expect(b).toMatchObject({ batchNo: 'MB/2025-26/0001', issuedPure: 9.16, status: 'ISSUED' });
    await expect(mt.receiveMelting(user, b.id, { receivedWt: '9.3', touch: '99.9' })).rejects.toMatchObject({ message: expect.stringContaining('more than the 9.160 g issued') });
    const r = await mt.receiveMelting(user, b.id, { receivedWt: '9.1', touch: '99.5' });
    expect(r).toMatchObject({ status: 'RECEIVED', receivedPure: 9.055, lossPure: 0.105, recoveryPct: 98.854 });
    expect(await pool('FINE_GOLD')).toMatchObject({ grossWt: 9.1, pureWt: 9.055 });
    expect((await pool('OLD_GOLD')).grossWt).toBe(0.5);
    await expect(mt.cancelMelting(user, b.id, 'x reason')).rejects.toMatchObject({ message: 'This batch has been received and cannot be cancelled' });
    const list = await mt.listMeltingBatches({});
    expect(list.summary).toMatchObject({ issuedPure: 9.16, receivedPure: 9.055, lossPure: 0.105, recoveryPct: 98.854 });
  });

  it('pure weight rounds half up to the milligram', () => {
    expect(mt.pureOf(10000, 91600)).toBe(9160);
    expect(mt.pureOf(1234, 91600)).toBe(1130); // 1130.344
    expect(mt.recovery(9160, 9055)).toEqual({ recoveryMilli: 98854, lossMg: 105 });
  });
});
