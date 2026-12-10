import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const cmp = (v, w) => Object.entries(w).every(([op, x]) => (op === 'in' ? x.includes(v) : op === 'not' ? v !== x : op === 'lte' ? v <= x : op === 'gte' ? v >= x : op === 'lt' ? v < x : op === 'gt' ? v > x
    : op === 'contains' ? String(v || '').toLowerCase().includes(String(x).toLowerCase()) : true));
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'NOT') return !match(row, w);
    const v = row[k] ?? null;
    if (w === null) return v === null;
    if (typeof w !== 'object' || w instanceof Date) return v === w;
    return cmp(v, w);
  });
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)),
    findFirst: async ({ where } = {}) => T[name].find((r) => match(r, where)) || null,
    findUnique: async ({ where }) => T[name].find((r) => r.id === where.id) || null,
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => { const r = { id: `${name}${++n}`, createdAt: new Date(), ...data }; T[name].push(r); return r; },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    delete: async ({ where }) => { T[name].splice(T[name].findIndex((r) => r.id === where.id), 1); return {}; },
  });
  const db = {};
  for (const t of ['marginRule', 'stoneMarginRule', 'discountLimit', 'stoneDiscountLimit', 'promoDiscount', 'packageDiscount', 'branch', 'productMaster', 'product', 'stone', 'stoneAttribute', 'stockPiece', 'designModel', 'user'])
    db[t] = table(t);
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const pr = await import('../services/pricing.service.js');
const setup = await import('../services/userSetup.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  for (const k of Object.keys(db)) T[k] = [];
  T.branch.push({ id: 'b1', name: 'Calicut' }, { id: 'b2', name: 'Kochi' });
  T.productMaster.push({ id: 'gold', type: 'CATEGORY', name: 'Gold' }, { id: 'diamond', type: 'CATEGORY', name: 'Diamond' }, { id: '22k', type: 'PURITY', name: '22K' });
  T.product.push({ id: 'ring', name: 'Ring', categoryId: 'gold' });
  T.stoneAttribute.push({ id: 'ty1', kind: 'TYPE', name: 'Diamond' }, { id: 'sh1', kind: 'SHAPE', name: 'Round' });
  T.stone.push({ id: 's1', name: 'VVS Round', typeId: 'ty1' });
  T.stockPiece.push({ id: 'p1', barcode: 'AJ0001' });
});

describe('margins', () => {
  it('transfer needs two different branches; online drops the To branch; one rule per scope', async () => {
    const m = await pr.create(user, 'margins', { type: 'TRANSFER', fromBranchId: 'b1', toBranchId: 'b2', categoryId: 'gold', calcOn: 'MAKING', method: 'PERCENT', value: '2.5' });
    expect(m).toMatchObject({ fromBranch: 'Calicut', toBranch: 'Kochi', category: 'Gold', value: 2.5 });
    await expect(pr.create(user, 'margins', { type: 'TRANSFER', fromBranchId: 'b1', toBranchId: 'b1', calcOn: 'METAL', method: 'PERCENT', value: 1 })).rejects.toMatchObject({ message: 'From and To branch must be different' });
    await expect(pr.create(user, 'margins', { type: 'TRANSFER', fromBranchId: 'b1', toBranchId: 'b2', categoryId: 'gold', calcOn: 'MAKING', method: 'PER_GRAM', value: 50 })).rejects.toMatchObject({ message: expect.stringContaining('already exists') });
    await expect(pr.create(user, 'margins', { type: 'ONLINE', fromBranchId: 'b1', calcOn: 'METAL', method: 'PERCENT', value: 120 })).rejects.toMatchObject({ message: 'Margin % must be at most 100' });
    const o = await pr.create(user, 'margins', { type: 'ONLINE', fromBranchId: 'b1', toBranchId: 'b2', calcOn: 'METAL', method: 'PER_PIECE', value: 300 });
    expect(o.toBranchId).toBeNull();
  });
  it('stone margin checks the stone belongs to the stone type', async () => {
    await expect(pr.create(user, 'stone-margins', { type: 'ONLINE', stoneTypeId: 'sh1', method: 'PER_CARAT', value: 100 })).rejects.toMatchObject({ message: 'Stone type not found' });
    T.stoneAttribute.push({ id: 'ty2', kind: 'TYPE', name: 'Ruby' });
    await expect(pr.create(user, 'stone-margins', { type: 'ONLINE', stoneTypeId: 'ty2', stoneId: 's1', method: 'PER_CARAT', value: 100 })).rejects.toMatchObject({ message: expect.stringContaining('not of the selected stone type') });
    expect(await pr.create(user, 'stone-margins', { type: 'ONLINE', stoneTypeId: 'ty1', stoneId: 's1', method: 'PER_CARAT', value: 100 })).toMatchObject({ stone: 'VVS Round', stoneType: 'Diamond' });
  });
});

describe('discount limits', () => {
  it('the most specific active rule gives the role its maximum discount', async () => {
    await pr.create(user, 'discounts', { role: 'SALES', maxPct: 5 });
    await pr.create(user, 'discounts', { role: 'SALES', categoryId: 'gold', maxPct: 8 });
    const p = await pr.create(user, 'discounts', { role: 'SALES', categoryId: 'gold', productId: 'ring', maxPct: 12 });
    await expect(pr.create(user, 'discounts', { role: 'SALES', categoryId: 'diamond', productId: 'ring', maxPct: 3 })).rejects.toMatchObject({ message: expect.stringContaining('not in the selected category') });
    expect(await pr.maxDiscount('SALES', { categoryId: 'gold', productId: 'ring' })).toBe(12);
    expect(await pr.maxDiscount('SALES', { categoryId: 'gold' })).toBe(8);
    expect(await pr.maxDiscount('SALES', { categoryId: 'diamond' })).toBe(5);
    expect(await pr.maxDiscount('MANAGER', {})).toBe(0);
    await pr.setActive('discounts', p.id, false);
    expect(await pr.maxDiscount('SALES', { categoryId: 'gold', productId: 'ring' })).toBe(8);
  });
});

describe('promotions', () => {
  const base = { code: 'diwali 26', name: 'Diwali', scopeType: 'CATEGORY', scopeIds: ['gold'], mcPct: 20, stonePct: 0, startDate: '2020-01-01', endDate: '2099-01-31' };
  it('checks the scope, dates and discounts, and reports its status', async () => {
    const p = await pr.create(user, 'promotions', base);
    expect(p).toMatchObject({ code: 'DIWALI_26', scope: ['Gold'], status: 'LIVE', endDate: '2099-01-31' });
    await expect(pr.create(user, 'promotions', { ...base, name: 'x' })).rejects.toMatchObject({ message: 'Promotion code DIWALI_26 is already used' });
    await expect(pr.create(user, 'promotions', { ...base, code: 'B', scopeIds: ['22k'] })).rejects.toMatchObject({ message: expect.stringContaining('not found') });
    await expect(pr.create(user, 'promotions', { ...base, code: 'C', scopeType: 'BARCODE', scopeIds: 'aj0001, AJ9999' })).rejects.toMatchObject({ message: 'Barcode not found: AJ9999' });
    expect((await pr.create(user, 'promotions', { ...base, code: 'D', scopeType: 'BARCODE', scopeIds: 'aj0001' })).scope).toEqual(['AJ0001']);
    await expect(pr.create(user, 'promotions', { ...base, code: 'E', startDate: '2026-02-01', endDate: '2026-01-01' })).rejects.toMatchObject({ message: expect.stringContaining('on or after') });
    await expect(pr.create(user, 'promotions', { ...base, code: 'F', mcPct: 0 })).rejects.toMatchObject({ message: expect.stringContaining('making charge or stone') });
    expect((await pr.create(user, 'promotions', { ...base, code: 'G', startDate: '2098-01-01' })).status).toBe('SCHEDULED');
    expect((await pr.list('promotions', {})).summary).toMatchObject({ total: 3, live: 2, scheduled: 1 });
  });
});

describe('package discounts', () => {
  it('target must lower the band; bands of one scope may not overlap, also when re-enabled', async () => {
    const a = await pr.create(user, 'packages', { name: 'Gold 12-18', categoryId: 'gold', mcFrom: 12, mcTo: 18, targetMc: 10 });
    expect(a).toMatchObject({ category: 'Gold', mcFrom: 12, mcTo: 18, targetMc: 10 });
    await expect(pr.create(user, 'packages', { name: 'x', categoryId: 'gold', mcFrom: 18, mcTo: 12, targetMc: 5 })).rejects.toMatchObject({ message: expect.stringContaining('more than MC From') });
    await expect(pr.create(user, 'packages', { name: 'x', categoryId: 'gold', mcFrom: 5, mcTo: 10, targetMc: 10 })).rejects.toMatchObject({ message: expect.stringContaining('below MC To') });
    await expect(pr.create(user, 'packages', { name: 'x', categoryId: 'gold', mcFrom: 15, mcTo: 25, targetMc: 12 })).rejects.toMatchObject({ message: expect.stringContaining('overlaps "Gold 12-18"') });
    await pr.setActive('packages', a.id, false);
    await pr.create(user, 'packages', { name: 'Gold 15-25', categoryId: 'gold', mcFrom: 15, mcTo: 25, targetMc: 12 });
    await expect(pr.setActive('packages', a.id, true)).rejects.toMatchObject({ message: expect.stringContaining('overlaps') });
  });
});

describe('user setup fields', () => {
  it('validates employee code, phone, PAN, IFSC and masks the account in lists', async () => {
    T.user.push({ id: 'x', employeeCode: 'EMP001' });
    await expect(setup.clean({ employeeCode: 'emp001' })).rejects.toMatchObject({ message: 'Employee code EMP001 is already used' });
    expect(await setup.clean({ employeeCode: 'emp001' }, 'x')).toEqual({ employeeCode: 'EMP001' });
    await expect(setup.clean({ phone: '12345' })).rejects.toMatchObject({ message: expect.stringContaining('10 to 15') });
    await expect(setup.clean({ hrms: { pan: 'abc' } })).rejects.toMatchObject({ message: expect.stringContaining('PAN') });
    await expect(setup.clean({ bankDetails: { accountNo: '12345678' } })).rejects.toMatchObject({ message: 'Enter the IFSC for the bank account' });
    const d = await setup.clean({ branchId: 'b1', branchIds: ['b1', 'b2'], bankDetails: { accountNo: '1234 5678 9012', ifsc: 'sbin0001234' }, hrms: { designation: 'Sales Executive', joiningDate: '2026-04-01' } });
    expect(d.branchIds).toEqual(['b2']);
    expect(d.bankDetails).toMatchObject({ accountNo: '123456789012', ifsc: 'SBIN0001234' });
    expect(setup.masked(d.bankDetails).accountNo).toBe('••••••••9012');
    await expect(setup.clean({ branchIds: ['nope'] })).rejects.toMatchObject({ message: expect.stringContaining('not found') });
  });
});
