import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const KIDS = { repairJob: ['repairJobLine', 'jobId'], voucher: ['voucherLine', 'voucherId'] };
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'OR') return w.some((x) => match(row, x));
    const v = row[k];
    if (w === null) return v == null;
    if (typeof w !== 'object' || w instanceof Date) return v === w || (v instanceof Date && +v === +w);
    if ('in' in w) return w.in.includes(v);
    if ('lt' in w) return v < w.lt;
    if ('endsWith' in w) return String(v).endsWith(w.endsWith);
    if ('equals' in w) return String(v).toLowerCase() === String(w.equals).toLowerCase();
    return true;
  });
  const deco = (name, r) => { if (!r) return r; const o = { ...r }; if (KIDS[name]) { const [t, fk] = KIDS[name]; o.lines = T[t].filter((l) => l[fk] === r.id); } return o; };
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map((r) => deco(name, r)),
    findFirst: async ({ where } = {}) => deco(name, T[name].filter((r) => match(r, where)).at(-1) || null),
    findUnique: async ({ where }) => deco(name, T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data;
      const r = { id: `${name}${++n}`, createdAt: new Date(Date.now() + n), updatedAt: new Date(), status: name === 'repairJob' ? 'RECEIVED' : 'POSTED', ...rest };
      T[name].push(r);
      if (lines?.create) { const [t, fk] = KIDS[name]; lines.create.forEach((l) => T[t].push({ id: `l${++n}`, [fk]: r.id, ...l })); }
      return r;
    },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    groupBy: async ({ by, where }) => { const gs = new Map(); for (const r of T[name].filter((x) => match(x, where))) gs.set(r[by[0]], (gs.get(r[by[0]]) || 0) + 1); return [...gs].map(([k, c]) => ({ [by[0]]: k, _count: { _all: c } })); },
  });
  const db = {};
  for (const t of ['repairJob', 'repairJobLine', 'branch', 'customer', 'productMaster', 'product', 'user', 'financeAccount', 'voucher', 'voucherLine', 'financialYear', 'postingRule']) db[t] = table(t);
  db.$transaction = async (fn) => fn(db);
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const rp = await import('../services/inventory/repair.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  for (const k of Object.keys(db)) if (!k.startsWith('$')) T[k] = [];
  Object.assign(T, {
    branch: [{ id: 'b1', name: 'Kochi' }], user: [{ id: 'u1', name: 'Admin' }],
    customer: [{ id: 'c1', firstName: 'Harshana', lastName: 'PT', phone: '9846726204' }],
    productMaster: [{ id: 'kar', type: 'SUPPLIER', name: 'Ravi Karigar', isActive: true }],
    financeAccount: [{ id: 'cash', name: 'Cash', group: 'CASH_IN_HAND', isActive: true }],
  });
});
const job = (over = {}) => rp.createJob(user, { branchId: 'b1', customerId: 'c1', date: '2025-06-10', expectedDate: '2025-06-15', advance: '500',
  lines: [{ type: 'POLISH', grossWt: '12.5', netWt: '12', baseCost: '1000' }, { type: 'RESIZE', grossWt: '4', baseCost: '500', gstRate: 5 }], ...over });

describe('customer repairs', () => {
  it('inward values the job: base + GST (18% default, 5% on the second item)', async () => {
    const j = await job();
    expect(j).toMatchObject({ jobNo: 'REP/2025-26/0001', status: 'RECEIVED', customerName: 'Harshana PT', customerPhone: '9846726204', qty: 2, grossWt: 16.5, baseCost: 1500, gst: 205, total: 1705, advance: 500 });
    await expect(job({ lines: [{ type: 'X', grossWt: '1' }] })).rejects.toMatchObject({ message: 'Item 1: choose the repair type' });
    await expect(job({ advance: '5000' })).rejects.toMatchObject({ message: 'The advance cannot be more than the estimated total' });
  });
  it('stages run in order and record who did what', async () => {
    const j = await job();
    await expect(rp.advanceJob(user, j.id, { action: 'ready' })).rejects.toMatchObject({ message: expect.stringContaining('cannot be marked ready') });
    await expect(rp.advanceJob(user, j.id, { action: 'start' })).rejects.toMatchObject({ message: expect.stringContaining('Choose the karigar') });
    expect(await rp.advanceJob(user, j.id, { action: 'start', workerId: 'kar' })).toMatchObject({ status: 'IN_PROGRESS', workerName: 'Ravi Karigar' });
    const r = await rp.advanceJob(user, j.id, { action: 'ready' });
    expect(r.events.map((e) => e.status)).toEqual(['RECEIVED', 'IN_PROGRESS', 'READY']);
  });
  it('delivery collects bill − advance and posts a balanced voucher', async () => {
    const j = await job();
    const d = await rp.deliverJob(user, j.id, { date: '2025-06-14', extraCharges: '100', discount: '5', paymentMethod: 'CASH', paymentAccountId: 'cash',
      lines: j.lines.map((l) => ({ id: l.id, outGrossWt: l.grossWt - 0.01 })) });
    expect(d).toMatchObject({ status: 'DELIVERED', finalTotal: 1800, collected: 1300, outGrossWt: 16.48 });
    const lines = T.voucherLine;
    expect(lines.reduce((s, l) => s + Number(l.debit) - Number(l.credit), 0)).toBeCloseTo(0, 6);
    expect(lines.find((l) => Number(l.debit) > 0).debit).toBe('1800.00');
    await expect(rp.deliverJob(user, j.id, {})).rejects.toMatchObject({ message: 'This job is already delivered' });
  });
  it('a discount below the GST or the advance is refused; jobs are found by number with or without slashes', async () => {
    const j = await job();
    const lines = j.lines.map((l) => ({ id: l.id, outGrossWt: l.grossWt }));
    await expect(rp.deliverJob(user, j.id, { discount: '1600', lines, paymentMethod: 'CASH', paymentAccountId: 'cash' })).rejects.toMatchObject({ message: expect.stringContaining('cannot be less than its GST') });
    await expect(rp.deliverJob(user, j.id, { discount: '1300', lines, paymentMethod: 'CASH', paymentAccountId: 'cash' })).rejects.toMatchObject({ message: expect.stringContaining('advance') });
    expect((await rp.findJob('rep202526-0001')).id).toBe(j.id);
  });
  it('register: opening, inward, outward and closing for a period', async () => {
    const a = await job({ date: '2025-06-01' });
    await job({ date: '2025-06-10' });
    await rp.deliverJob(user, a.id, { date: '2025-06-12', paymentMethod: 'CASH', paymentAccountId: 'cash', lines: a.lines.map((l) => ({ id: l.id, outGrossWt: l.grossWt })) });
    const r = await rp.register({ from: '2025-06-05', to: '2025-06-30' });
    expect(r.totals).toMatchObject({ openingQty: 2, inwardQty: 2, outwardQty: 2, closingQty: 2, openingWt: 16.5, closingWt: 16.5 });
    const s = await rp.listJobs({});
    expect(s.summary).toMatchObject({ total: 2, active: 1, delivered: 1 });
  });
});
