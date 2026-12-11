import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T: T_ } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const KIDS = { voucher: ['voucherLine', 'voucherId'] };
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'NOT') return !match(row, w);
    const v = row[k];
    if (w === null) return v == null;
    if (typeof w !== 'object' || w instanceof Date) return v === w || (v instanceof Date && w instanceof Date && +v === +w);
    if ('in' in w) return w.in.includes(v);
    if ('notIn' in w) return !w.notIn.includes(v);
    if ('startsWith' in w) return String(v).startsWith(w.startsWith);
    if ('equals' in w) return String(v).toLowerCase() === String(w.equals).toLowerCase();
    if ('gte' in w || 'lte' in w) return (!w.gte || v >= w.gte) && (!w.lte || v <= w.lte);
    return true;
  });
  const deco = (name, r, include) => {
    if (!r) return r;
    const o = { ...r };
    if (KIDS[name]) { const [t, fk] = KIDS[name]; o.lines = T[t].filter((l) => l[fk] === r.id); }
    if (include?.payments) o.payments = T_.schemePayment.filter((p) => p.enrollmentId === r.id).map((p) => ({ ...p }));
    if (include?.enrollment) o.enrollment = { ...T.schemeEnrollment.find((e) => e.id === r.enrollmentId) };
    return o;
  };
  const sumOf = (rows, k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  const table = (name) => ({
    findMany: async ({ where, include } = {}) => T[name].filter((r) => match(r, where)).map((r) => deco(name, r, include)),
    findFirst: async ({ where } = {}) => deco(name, T[name].filter((r) => match(r, where)).at(-1) || null),
    findUnique: async ({ where, include }) => deco(name, T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null, include),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data;
      const r = { id: `${name}${++n}`, createdAt: new Date(Date.now() + n), updatedAt: new Date(), ...rest };
      if (name === 'schemeEnrollment') Object.assign(r, { paidCount: 0, paidAmount: '0', goldWt: '0', ...rest });
      if (name === 'schemePayment') r.status = rest.status || 'PAID';
      if (name === 'voucher') r.status = 'POSTED';
      T[name].push(r);
      if (lines?.create) { const [t, fk] = KIDS[name]; lines.create.forEach((l) => T[t].push({ id: `l${++n}`, [fk]: r.id, ...l })); }
      return r;
    },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    delete: async ({ where }) => { T[name] = T[name].filter((r) => r.id !== where.id); return {}; },
    deleteMany: async () => ({}),
    aggregate: async ({ where }) => { const rows = T[name].filter((r) => match(r, where)); return { _count: { _all: rows.length }, _sum: { amount: sumOf(rows, 'amount'), goldWt: sumOf(rows, 'goldWt') } }; },
    groupBy: async ({ by, where }) => { const gs = new Map(); for (const r of T[name].filter((x) => match(x, where))) { const key = r[by[0]] instanceof Date ? +r[by[0]] : r[by[0]]; const g = gs.get(key) || { [by[0]]: r[by[0]], rows: [] }; g.rows.push(r); gs.set(key, g); }
      return [...gs.values()].map((g) => ({ [by[0]]: g[by[0]], _count: { _all: g.rows.length }, _sum: { amount: sumOf(g.rows, 'amount'), paidAmount: sumOf(g.rows, 'paidAmount') } })); },
  });
  const db = {};
  for (const t of ['schemePlan', 'schemeAgreement', 'schemeEnrollment', 'schemePayment', 'branch', 'customer', 'user', 'productMaster', 'metalRate', 'financeAccount', 'voucher', 'voucherLine', 'financialYear', 'postingRule', 'customerAdvance', 'schemeBookingRule']) db[t] = table(t);
  db.$transaction = async (fn) => fn(db);
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const sc = await import('../services/schemes/scheme.service.js');
const st = await import('../services/schemes/settlement.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  for (const k of Object.keys(db)) if (!k.startsWith('$')) T_[k] = [];
  Object.assign(T_, {
    branch: [{ id: 'b1', name: 'Kozhikode', code: 'KZD' }], user: [{ id: 'u1', name: 'Admin', isActive: true }, { id: 's1', name: 'Sayan', isActive: true }],
    customer: [{ id: 'c1', firstName: 'Sakunthala', lastName: '', phone: '8086557700', address: 'Kallai', city: 'Kozhikode' }],
    productMaster: [{ id: 'p22', type: 'PURITY', name: '22K' }, { id: 'cat1', type: 'CATEGORY', name: 'Diamond' }],
    metalRate: [{ id: 'r1', branchId: 'b1', purityId: 'p22', ratePerGram: '12000.00' }],
    financeAccount: [{ id: 'cash', name: 'Cash', group: 'CASH_IN_HAND', isActive: true }],
  });
});
const plan = (over = {}) => sc.savePlan(user, null, { name: 'Golden Future', emiType: 'FIXED', duration: 11, baseEmi: '1000', frequencyValue: 1, frequencyUnit: 'MONTHS',
  purityId: 'p22', accountPrefix: 'nmj01/gfap', receiptPrefix: 'NMJ01/GF', ...over });
const join = async (p, over = {}) => sc.enroll(user, { schemeId: p.id, customerId: 'c1', branchId: 'b1', staffId: 's1', startDate: '2025-12-10', ...over });
const pay = (e, amount, date = '2026-01-05') => sc.collect(user, e.id, { amount, method: 'CASH', accountId: 'cash', date });

describe('schemes', () => {
  it('adds months keeping the day, clamped to the month end', () => {
    expect(sc.addPeriod(new Date('2025-12-10T00:00:00Z'), 11).toISOString().slice(0, 10)).toBe('2026-11-10');
    expect(sc.addPeriod(new Date('2026-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(sc.addPeriod(new Date('2026-01-01T00:00:00Z'), 2, 'WEEKS').toISOString().slice(0, 10)).toBe('2026-01-15');
  });

  it('validates the scheme master', async () => {
    await expect(plan({ name: '' })).rejects.toMatchObject({ message: 'Enter the scheme name' });
    await expect(plan({ baseEmi: '0' })).rejects.toMatchObject({ message: 'Enter the base EMI amount' });
    await expect(plan({ receiptPrefix: 'NMJ01/GFAP' })).rejects.toMatchObject({ message: 'Use different prefixes for account numbers and receipts' });
    const p = await plan();
    expect(p).toMatchObject({ accountPrefix: 'NMJ01/GFAP', baseEmi: 1000, branch: 'All Branches', purity: '22K' });
    await expect(plan()).rejects.toMatchObject({ message: 'A scheme named Golden Future already exists' });
  });

  it('enrolls pending approval, numbers per prefix and sets the maturity date', async () => {
    const p = await plan();
    const e = await join(p);
    expect(e).toMatchObject({ accountNo: 'NMJ01/GFAP/2025-26/0001', status: 'PENDING', installments: 11, emiAmount: 1000, maturityDate: '2026-11-10', staff: 'Sayan', target: 11000 });
    await expect(pay(e, '1000')).rejects.toMatchObject({ message: 'This enrollment is awaiting approval' });
    expect((await sc.approve(user, e.id)).status).toBe('ACTIVE');
    expect((await join(p)).accountNo).toBe('NMJ01/GFAP/2025-26/0002');
  });

  it('collects installments: multiples of the EMI, gold at the purity rate, voucher to scheme deposits, matures when done', async () => {
    const p = await plan({ duration: 3, requiresApproval: false });
    const e = await join(p);
    expect(e.status).toBe('ACTIVE');
    await expect(pay(e, '1500')).rejects.toMatchObject({ message: expect.stringContaining('multiple') });
    const r = await pay(e, '2000');
    expect(r.payment).toMatchObject({ receiptNo: 'NMJ01/GF/2025-26/0001', installmentFrom: 1, installmentTo: 2, amount: 2000, goldWt: 0.166, rate: 12000 });
    expect(r.account).toMatchObject({ paidCount: 2, paidAmount: 2000, nextInstallment: 3, nextDueDate: '2026-02-10' });
    const v = T_.voucher[0];
    expect(v).toMatchObject({ type: 'RECEIPT', referenceNo: 'NMJ01/GF/2025-26/0001' });
    expect(T_.voucherLine.map((l) => [l.debit, l.credit])).toEqual([['2000.00', '0.00'], ['0.00', '2000.00']]);
    expect(T_.financeAccount.find((a) => a.systemKey === 'SCHEME_DEPOSITS')).toBeTruthy();
    await expect(pay(e, '2000')).rejects.toMatchObject({ message: expect.stringContaining('Only 1 installment') });
    expect((await pay(e, '1000')).account).toMatchObject({ status: 'MATURED', paidCount: 3, nextDueDate: null });
  });

  it('flexible and single schemes check the amount', async () => {
    const f = await plan({ name: 'Flexi', emiType: 'FLEXIBLE', baseEmi: '500', requiresApproval: false, accountPrefix: 'FX', receiptPrefix: 'FXR' });
    const e = await join(f);
    await expect(pay(e, '400')).rejects.toMatchObject({ message: 'The minimum installment is ₹500.00' });
    expect((await pay(e, '750')).payment).toMatchObject({ installmentFrom: 1, installmentTo: 1, amount: 750 });
    const s = await plan({ name: 'Bonanza', emiType: 'SINGLE', duration: 1, baseEmi: '1000', requiresApproval: false, accountPrefix: 'BZ', receiptPrefix: 'BZR' });
    await expect(join(s, { emiAmount: '900' })).rejects.toMatchObject({ message: 'The amount cannot be less than ₹1000.00' });
    const one = await join(s, { emiAmount: '25000' });
    expect(one).toMatchObject({ installments: 1, maturityDate: '2026-01-10', target: 25000 });
    await expect(pay(one, '1000')).rejects.toMatchObject({ message: 'This single-payment scheme takes exactly ₹25000.00' });
  });

  it('cancels only the latest receipt and reverses the account and voucher', async () => {
    const p = await plan({ requiresApproval: false });
    const e = await join(p);
    const a = await pay(e, '1000');
    const b = await pay(e, '1000', '2026-01-20');
    await expect(sc.cancelPayment(user, a.payment.id, 'wrong entry')).rejects.toMatchObject({ message: 'Cancel the latest receipt of this account first' });
    const after = await sc.cancelPayment(user, b.payment.id, 'wrong entry');
    expect(after).toMatchObject({ paidCount: 1, paidAmount: 1000, status: 'ACTIVE' });
    expect(T_.voucher.find((v) => v.id === T_.schemePayment[1].voucherId).status).toBe('CANCELLED');
    await expect(sc.cancelEnrollment(user, e.id, 'customer left')).rejects.toMatchObject({ message: expect.stringContaining('has payments') });
  });

  it('agreements need a scheme, rules and valid percentages', async () => {
    const p = await plan();
    await expect(sc.saveAgreement(null, { schemeId: p.id, label: 'Bonus', rules: [] })).rejects.toMatchObject({ message: 'Add at least one benefit rule' });
    await expect(sc.saveAgreement(null, { schemeId: p.id, label: 'Bonus', rules: [{ minInstallments: 11, benefitType: 'MC_DISCOUNT_PCT', value: 120 }] })).rejects.toMatchObject({ message: 'Rule 1: a percentage cannot be more than 100' });
    const ag = await sc.saveAgreement(null, { schemeId: p.id, label: 'Bonus Diamond', categoryIds: ['cat1'], rules: [{ minInstallments: 11, benefitType: 'DIAMOND_DISCOUNT_PCT', value: 30 }, { minInstallments: 6, benefitType: 'DIAMOND_DISCOUNT_PCT', value: 18 }] });
    expect(ag.rules.map((r) => r.minInstallments)).toEqual([6, 11]);
    expect(ag).toMatchObject({ categories: ['Diamond'], scheme: { name: 'Golden Future' } });
  });

  it('payment due lists active accounts by their next due date', async () => {
    const p = await plan({ requiresApproval: false });
    const e = await join(p);
    await pay(e, '1000');
    const d = await sc.dues({ from: '2026-01-01', to: '2026-01-31' });
    expect(d.data.map((x) => [x.accountNo, x.nextDueDate, x.nextInstallment])).toEqual([['NMJ01/GFAP/2025-26/0001', '2026-01-10', 2]]);
    expect((await sc.dues({ from: '2026-02-01', to: '2026-02-28' })).data).toEqual([]);
  });

  it('Finish: paid + best agreement bonus becomes an open customer advance; discounts are noted', async () => {
    const p = await plan({ duration: 2, requiresApproval: false });
    await sc.saveAgreement(null, { schemeId: p.id, label: 'Loyalty', categoryIds: ['cat1'], rules: [
      { minInstallments: 1, benefitType: 'BONUS_PCT', value: 5 }, { minInstallments: 2, benefitType: 'BONUS_PCT', value: 10 }, { minInstallments: 2, benefitType: 'DIAMOND_DISCOUNT_PCT', value: 30 }, { minInstallments: 5, benefitType: 'BONUS_AMOUNT', value: 999 }] });
    const e = await join(p);
    await pay(e, '2000');
    const pv = await st.settlementPreview(e.id);
    expect(pv).toMatchObject({ paid: 2000, bonus: 200, redeemValue: 2200, matured: true });
    expect(pv.benefits.map((b) => b.text)).toEqual(['10% Bonus on Diamond', '30% Diamond discount on Diamond']);
    const done = await st.redeem(user, e.id, {});
    expect(done).toMatchObject({ status: 'CLOSED', closeType: 'REDEEMED', bonusAmount: 200 });
    const adv = T_.customerAdvance[0];
    expect(adv).toMatchObject({ status: 'OPEN', amount: '2200.00', customerId: 'c1', advanceNo: expect.stringMatching(/^ADV\/KZD\//) });
    expect(adv.note).toContain('30% Diamond discount');
    const j = T_.voucher.find((v) => v.type === 'JOURNAL');
    expect(T_.voucherLine.filter((l) => l.voucherId === j.id).map((l) => [l.debit, l.credit])).toEqual([['2000.00', '0.00'], ['200.00', '0.00'], ['0.00', '2200.00']]);
    await expect(st.redeem(user, e.id, {})).rejects.toMatchObject({ message: 'This account is closed' });
  });

  it('Repay: refunds paid less the deduction', async () => {
    const p = await plan({ requiresApproval: false });
    const e = await join(p);
    await pay(e, '3000');
    await expect(st.refund(user, e.id, { deduction: '4000', method: 'CASH', accountId: 'cash', reason: 'leaving town' })).rejects.toMatchObject({ message: expect.stringContaining('between') });
    const done = await st.refund(user, e.id, { deduction: '300', method: 'CASH', accountId: 'cash', reason: 'leaving town' });
    expect(done).toMatchObject({ status: 'CLOSED', closeType: 'REFUNDED', refundAmount: 2700, deduction: 300 });
    const v = T_.voucher.find((x) => x.type === 'PAYMENT');
    expect(T_.voucherLine.filter((l) => l.voucherId === v.id).map((l) => [l.debit, l.credit])).toEqual([['3000.00', '0.00'], ['0.00', '2700.00'], ['0.00', '300.00']]);
  });

  it('booking preview: the advance is the booking % of the value it locks', async () => {
    const rules = await st.saveBookingRule(null, { name: 'Ten percent', bookingPct: '10', validityDays: '30', minAdvance: '1000' });
    await expect(st.previewBooking({ ruleId: rules[0].id, amount: '500', rate: '12000' })).rejects.toMatchObject({ message: 'The minimum advance is ₹1000.00' });
    expect(await st.previewBooking({ ruleId: rules[0].id, amount: '12000', rate: '12000' })).toMatchObject({ bookedValue: 120000, bookedWt: 10 });
  });

  it('lifecycle report places accounts in stages', async () => {
    const p = await plan({ duration: 2, requiresApproval: false });
    const a = await join(p, { startDate: '2025-12-10' });
    const b = await join(p, { startDate: '2025-10-01' });
    await pay(b, '2000', '2025-11-01');
    const r = await st.lifecycle({ from: '2025-12-01', to: '2025-12-31' });
    expect(Object.fromEntries(r.rows.map((x) => [x.accountNo, x.stage]))).toEqual({ [a.accountNo]: 'NEW', [b.accountNo]: 'MATURED' });
    expect(r.summary).toMatchObject({ all: { count: 2, paid: 2000, liability: 2000 }, NEW: { count: 1, target: 2000 }, MATURED: { count: 1, paid: 2000 } });
  });
});
