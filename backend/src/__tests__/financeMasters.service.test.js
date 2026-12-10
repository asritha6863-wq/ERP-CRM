import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'NOT') return !match(row, w);
    const v = row[k];
    if (w === null) return v == null;
    if (typeof w !== 'object') return v === w;
    if ('in' in w) return w.in.includes(v);
    if ('equals' in w) return String(v).toLowerCase() === String(w.equals).toLowerCase();
    if ('contains' in w) return String(v || '').toLowerCase().includes(String(w.contains).toLowerCase());
    if ('startsWith' in w) return String(v || '').startsWith(w.startsWith);
    return true;
  });
  const key = (where) => (where.branchId_purityId ? (r) => r.branchId === where.branchId_purityId.branchId && r.purityId === where.branchId_purityId.purityId : (r) => r.id === where.id);
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)),
    findFirst: async ({ where } = {}) => T[name].find((r) => match(r, where)) || null,
    findUnique: async ({ where }) => T[name].find(key(where)) || null,
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => { const r = { id: `${name}${++n}`, createdAt: new Date(Date.now() + n), updatedAt: new Date(Date.now() + n), ...data }; T[name].push(r); return r; },
    update: async ({ where, data }) => Object.assign(T[name].find(key(where)), data, { updatedAt: new Date(Date.now() + ++n) }),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    upsert: async ({ where, create, update }) => { const r = T[name].find(key(where)); if (r) return Object.assign(r, update, { updatedAt: new Date(Date.now() + ++n) }); const c = { id: `${name}${++n}`, updatedAt: new Date(Date.now() + n), ...create }; T[name].push(c); return c; },
    delete: async ({ where }) => { T[name].splice(T[name].findIndex(key(where)), 1); return {}; },
  });
  const db = {};
  for (const t of ['metalRate', 'metalRateLog', 'bankAccount', 'paymentMethod', 'tdsRule', 'advancePlan', 'otherCharge', 'makingChargeAgreement', 'buyBackPolicy',
    'financeAccount', 'voucherLine', 'company', 'branch', 'productMaster', 'product', 'designModel', 'user']) db[t] = table(t);
  db.$transaction = async (fn) => (Array.isArray(fn) ? Promise.all(fn) : fn(db));
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const fm = await import('../services/financeMasters.service.js');
const user = { id: 'u1', branchId: null };

beforeEach(() => {
  for (const k of Object.keys(db)) if (!k.startsWith('$')) T[k] = [];
  Object.assign(T, {
    company: [{ id: 'co1', name: 'Momentous' }, { id: 'co2', name: 'Moricap' }],
    branch: [{ id: 'b1', name: 'Kochi', companyId: 'co1' }, { id: 'b2', name: 'Calicut', companyId: 'co2' }],
    productMaster: [{ id: 'p22', type: 'PURITY', name: '22K' }, { id: 'p18', type: 'PURITY', name: '18K' }, { id: 'gold', type: 'CATEGORY', name: 'GOLD' }],
    financeAccount: [{ id: 'cash', name: 'Cash', group: 'CASH_IN_HAND', isActive: true, createdAt: new Date(1) }],
    user: [{ id: 'u1', name: 'Admin' }],
  });
});

describe('metal rates', () => {
  it('saves a rate for each chosen branch, logs the change and feeds the ticker', async () => {
    await fm.saveRate(user, { metal: 'GOLD', purityId: 'p22', ratePerGram: '12025', branchIds: ['b1', 'b2'] });
    await fm.saveRate(user, { metal: 'GOLD', purityId: 'p22', ratePerGram: '12100', branchIds: ['b1'] });
    const b1 = await fm.listRates({ branchId: 'b1' });
    expect(b1.data).toMatchObject([{ purity: '22K', ratePerGram: 12100, showInFooter: true }]);
    expect(b1.summary).toMatchObject({ total: 1, footer: 1, gold: 1 });
    expect((await fm.rateLog({ branchId: 'b1' })).data.map((l) => [l.oldRate, l.ratePerGram])).toEqual(expect.arrayContaining([[12025, 12100], [null, 12025]]));
    await fm.setRateFooter(user, T.metalRate[0].id, false);
    expect((await fm.ticker(user, { branchId: 'b1' })).data).toEqual([]);
    await expect(fm.saveRate(user, { metal: 'GOLD', purityId: 'p22', ratePerGram: '0', branchIds: ['b1'] })).rejects.toMatchObject({ message: 'Enter the rate per gram' });
    await expect(fm.saveRate(user, { metal: 'GOLD', purityId: 'p22', ratePerGram: '1', branchIds: [] })).rejects.toMatchObject({ message: 'Choose at least one branch' });
  });
});

describe('bank master', () => {
  it('creates the Finance ledger with the bank, masks the account in lists and keeps one default per branch', async () => {
    const a = await fm.create(user, 'banks', { companyId: 'co1', bankName: 'HDFC Current Account', accountNo: '99999567410816', ifsc: 'hdfc0123456', bankBranch: 'Nadakkavu', defaultForBranchId: 'b1' });
    expect(a).toMatchObject({ bankName: 'HDFC CURRENT ACCOUNT', ifsc: 'HDFC0123456', ledger: 'HDFC CURRENT ACCOUNT - 99999567410816', ledgerCode: 'LDG-00001', defaultForBranch: 'Kochi' });
    expect((await fm.list('banks')).data[0].accountNo).toBe('••••••••••0816');
    const b = await fm.create(user, 'banks', { companyId: 'co1', bankName: 'ICICI', accountNo: '875760002116', defaultForBranchId: 'b1' });
    expect((await fm.get('banks', a.id)).defaultForBranchId).toBeNull();
    expect(b.ledgerCode).toBe('LDG-00002');
    await expect(fm.create(user, 'banks', { companyId: 'co1', bankName: 'SBI', defaultForBranchId: 'b2' })).rejects.toMatchObject({ message: 'That branch belongs to another company' });
    await expect(fm.create(user, 'banks', { companyId: 'co1', bankName: 'SBI', ifsc: 'SBIN1' })).rejects.toMatchObject({ message: expect.stringContaining('IFSC must be 11') });
    T.voucherLine.push({ id: 'v1', accountId: b.ledgerAccountId });
    await expect(fm.remove('banks', b.id)).rejects.toMatchObject({ message: expect.stringContaining('Deactivate it instead') });
    await fm.remove('banks', a.id);
    expect(T.financeAccount.find((x) => x.id === a.ledgerAccountId)).toBeUndefined();
  });
});

describe('payment methods, TDS, advance plans and other charges', () => {
  it('codes are made from the name and must be unique; defaults link cash', async () => {
    expect(await fm.create(user, 'payment-methods', { name: 'Google Pay', type: 'UPI' })).toMatchObject({ code: 'GOOGLE_PAY' });
    await expect(fm.create(user, 'payment-methods', { name: 'GPay 2', code: 'google_pay', type: 'UPI' })).rejects.toMatchObject({ message: 'Code GOOGLE_PAY is already used' });
    expect(await fm.seedPaymentMethods()).toEqual({ added: 8 });
    expect(T.paymentMethod.find((m) => m.code === 'CASH').ledgerAccountId).toBe('cash');
    expect(await fm.seedPaymentMethods()).toEqual({ added: 0 });
  });
  it('TDS rates and advance ranges are checked', async () => {
    expect(await fm.create(user, 'tds', { section: '194 c', ratePan: '1', rateNoPan: '20', singleLimit: '30000' })).toMatchObject({ section: '194C', ratePan: 1, singleLimit: 30000 });
    await expect(fm.create(user, 'tds', { section: '194J', ratePan: '120', rateNoPan: '20' })).rejects.toMatchObject({ message: 'Rate with PAN must be between 0 and 100' });
    await expect(fm.create(user, 'advance-plans', { name: 'x', type: 'NORMAL', advanceFrom: '50', advanceTo: '20', days: 30 })).rejects.toMatchObject({ message: 'Advance To cannot be less than Advance From' });
    expect(await fm.create(user, 'advance-plans', { name: 'Advance plan 50%', type: 'NORMAL', advanceFrom: '50', advanceTo: '99.99', days: 180, branchIds: ['b1'] })).toMatchObject({ name: 'ADVANCE PLAN 50%', branches: ['Kochi'], advanceTo: 99.99 });
    await expect(fm.create(user, 'other-charges', { name: 'Hallmarking', gstRate: '7' })).rejects.toMatchObject({ message: expect.stringContaining('GST % must be one of') });
    expect(await fm.create(user, 'other-charges', { name: 'Hallmarking charge', gstRate: '18', hsn: '998346' })).toMatchObject({ name: 'HALLMARKING CHARGE', gstRate: 18, defaultRate: 0 });
  });
});

describe('making charges and buy back', () => {
  it('overlapping weight ranges in the same scope are refused; import checks rows', async () => {
    await fm.create(user, 'making-charges', { purityId: 'p22', categoryId: 'gold', wtFrom: '4.001', wtTo: '16', mcType: 'PERCENT', mcValue: '9.8' });
    await expect(fm.create(user, 'making-charges', { purityId: 'p22', categoryId: 'gold', wtFrom: '15', wtTo: '120', mcType: 'PERCENT', mcValue: '8.8' })).rejects.toMatchObject({ message: expect.stringContaining('overlaps') });
    expect(await fm.create(user, 'making-charges', { purityId: 'p22', categoryId: 'gold', wtFrom: '16.001', wtTo: '120', mcType: 'PERCENT', mcValue: '8.8' })).toMatchObject({ category: 'GOLD', purity: '22K', wtFrom: 16.001, mcValue: 8.8 });
    const r = await fm.importMaking(user, [{ purity: '18K', category: 'gold', wtFrom: 1, wtTo: 2, mcType: 'per gram', mcValue: 500 }, { purity: '14K', wtFrom: 1, wtTo: 2, mcType: 'fixed', mcValue: 1 }], true);
    expect(r).toMatchObject({ valid: 1, created: 1, errors: [{ row: 3, error: 'purity "14K" not found' }] });
    const a = await fm.agreementFor(db, { purityId: 'p22', grossMg: 20000, model: { categoryId: 'gold', productIds: [] } });
    expect(Number(a.mcValue)).toBe(8.8);
  });
  it('one buy back rule per branch, category, origin and mode', async () => {
    await fm.create(user, 'buyback', { branchId: 'b1', categoryId: 'gold', metalOrigin: 'OTHER', mode: 'CASH_PURCHASE', metalPct: '96', stonePct: '0' });
    await expect(fm.create(user, 'buyback', { branchId: 'b1', categoryId: 'gold', metalOrigin: 'OTHER', mode: 'CASH_PURCHASE', metalPct: '90', stonePct: '0' })).rejects.toMatchObject({ message: expect.stringContaining('already exists') });
    await fm.create(user, 'buyback', { branchId: 'b1', categoryId: 'gold', metalOrigin: 'OWN', mode: 'EXCHANGE', metalPct: '100', stonePct: '75', stoneValuation: 'INVOICE' });
    expect((await fm.list('buyback')).summary).toEqual({ total: 2, own: 1, other: 1, active: 2 });
  });
});
