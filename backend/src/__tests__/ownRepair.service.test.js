import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const KIDS = { ownRepairJob: ['ownRepairLine', 'jobId'] };
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'OR') return w.some((x) => match(row, x));
    const v = row[k];
    if (w === null) return v == null;
    if (typeof w !== 'object' || w instanceof Date) return v === w || (v instanceof Date && +v === +w);
    if ('in' in w) return w.in.includes(v);
    if ('lt' in w) return v < w.lt;
    if ('endsWith' in w) return String(v).endsWith(w.endsWith);
    return true;
  });
  const deco = (name, r) => { if (!r) return r; const o = { ...r }; if (KIDS[name]) { const [t, fk] = KIDS[name]; o.lines = T[t].filter((l) => l[fk] === r.id).map((l) => ({ ...l })); } return o; };
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map((r) => deco(name, r)),
    findFirst: async ({ where } = {}) => deco(name, T[name].filter((r) => match(r, where)).at(-1) || null),
    findUnique: async ({ where }) => deco(name, T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data;
      const r = { id: `${name}${++n}`, createdAt: new Date(Date.now() + n), updatedAt: new Date(), ...rest };
      T[name].push(r);
      if (lines?.create) { const [t, fk] = KIDS[name]; lines.create.forEach((l) => T[t].push({ id: `l${++n}`, [fk]: r.id, receivedAt: null, ...l })); }
      return r;
    },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    groupBy: async ({ by, where }) => { const gs = new Map(); for (const r of T[name].filter((x) => match(x, where))) gs.set(r[by[0]], (gs.get(r[by[0]]) || 0) + 1); return [...gs].map(([k, c]) => ({ [by[0]]: k, _count: { _all: c } })); },
  });
  const db = {};
  for (const t of ['ownRepairJob', 'ownRepairLine', 'stockPiece', 'stockActivity', 'branch', 'productMaster', 'user']) db[t] = table(t);
  db.$transaction = async (fn) => fn(db);
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
// Valuation comes from SKU Price Check; here it is a fixed price per piece
vi.mock('../services/inventory/sku.service.js', () => ({
  priceCheck: async (barcode) => {
    const p = T.stockPiece.find((x) => x.barcode === String(barcode).toUpperCase());
    if (!p) throw { statusCode: 404, message: `Barcode ${barcode} not found` };
    return { id: p.id, barcode: p.barcode, status: p.status, branchId: p.branchId, branch: 'Kochi', model: 'Ring', category: 'Rings', purity: '22K',
      grossWt: p.grossWeight, netWt: p.netWeight, metalValue: 500, making: 50, gst: 16.5, total: 566.5, rateMissing: false };
  },
}));
const orp = await import('../services/inventory/ownRepair.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  for (const k of Object.keys(db)) if (!k.startsWith('$')) T[k] = [];
  Object.assign(T, {
    branch: [{ id: 'b1', name: 'Kochi' }, { id: 'b2', name: 'Calicut' }], user: [{ id: 'u1', name: 'Admin' }],
    productMaster: [{ id: 'kar', type: 'SUPPLIER', name: 'Ravi Karigar', isActive: true }],
    stockPiece: [
      { id: 'p1', barcode: 'RG001', branchId: 'b1', status: 'IN_STOCK', grossWeight: 10, netWeight: 9.5, cost: 40000 },
      { id: 'p2', barcode: 'RG002', branchId: 'b1', status: 'IN_STOCK', grossWeight: 5, netWeight: 5, cost: 20000 },
      { id: 'p3', barcode: 'RG003', branchId: 'b2', status: 'IN_STOCK', grossWeight: 4, netWeight: 4 },
      { id: 'p4', barcode: 'RG004', branchId: 'b1', status: 'SOLD', grossWeight: 4, netWeight: 4 },
    ],
  });
});
const issue = (over = {}) => orp.createJob(user, { branchId: 'b1', date: '2025-06-10', expectedDate: '2025-06-20',
  lines: [{ barcode: 'rg001', type: 'POLISH', description: 'Dull finish' }, { barcode: 'RG002', type: 'RESIZE' }], ...over });

describe('own stock repairs', () => {
  it('reads the fine fraction from the purity name', () => {
    expect(orp.purityFraction('22K')).toBeCloseTo(22 / 24);
    expect(orp.purityFraction('Gold 916')).toBe(0.916);
    expect(orp.purityFraction('Silver 925')).toBe(0.925);
    expect(orp.purityFraction('Platinum')).toBeNull();
  });

  it('issues pieces in stock at the branch: they go ON_REPAIR, with valuation and pure weight', async () => {
    const j = await issue();
    expect(j).toMatchObject({ jobNo: 'ORJ/2025-26/0001', status: 'PENDING', qty: 2, grossWt: 15, netWt: 14.5, valuation: 1133, progress: 0 });
    expect(j.lines[0]).toMatchObject({ barcode: 'RG001', type: 'POLISH', description: 'Dull finish', purchase: 40000, total: 566.5, pureWt: 8.708 });
    expect(T.stockPiece.filter((p) => p.status === 'ON_REPAIR').map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(T.stockActivity.map((a) => a.action)).toEqual(['REPAIR_ISSUED', 'REPAIR_ISSUED']);
  });

  it('refuses pieces from another branch, not in stock, or scanned twice', async () => {
    await expect(issue({ lines: [{ barcode: 'RG003', type: 'POLISH' }] })).rejects.toMatchObject({ message: 'RG003 belongs to Kochi' });
    await expect(issue({ lines: [{ barcode: 'RG004', type: 'POLISH' }] })).rejects.toMatchObject({ message: expect.stringContaining('RG004 is sold') });
    await expect(issue({ lines: [{ barcode: 'RG001', type: 'POLISH' }, { barcode: 'rg001', type: 'REPAIR' }] })).rejects.toMatchObject({ message: 'RG001 is on the job twice' });
    await expect(issue({ lines: [] })).rejects.toMatchObject({ message: 'Scan at least one barcode' });
  });

  it('a worker at inward starts the job; otherwise it is started later', async () => {
    const a = await issue({ workerId: 'kar' });
    expect(a).toMatchObject({ status: 'IN_PROGRESS', workerName: 'Ravi Karigar' });
    T.stockPiece.forEach((p) => { p.status = p.id === 'p4' ? 'SOLD' : 'IN_STOCK'; });
    const b = await issue({ lines: [{ barcode: 'RG001', type: 'POLISH' }] });
    await expect(orp.startJob(user, b.id, {})).rejects.toMatchObject({ message: 'Choose the karigar or enter the worker doing the repair' });
    expect(await orp.startJob(user, b.id, { workerName: 'Showroom smith' })).toMatchObject({ status: 'IN_PROGRESS', workerName: 'Showroom smith' });
  });

  it('receives pieces in parts, records loss and metal added, and completes the job', async () => {
    const j = await issue({ workerId: 'kar' });
    const [l1, l2] = j.lines;
    const part = await orp.receiveJob(user, j.id, { date: '2025-06-12', lines: [{ id: l1.id, outGrossWt: '9.9', charge: '250' }] });
    expect(part).toMatchObject({ status: 'IN_PROGRESS', receivedQty: 1, progress: 50, lossWt: 0.1, charges: 250 });
    expect(T.stockPiece.find((p) => p.id === 'p1')).toMatchObject({ status: 'IN_STOCK', grossWeight: 9.9, netWeight: 9.4, stoneWeight: 0.5 });
    await expect(orp.receiveJob(user, j.id, { lines: [{ id: l1.id, outGrossWt: '9.9' }] })).rejects.toMatchObject({ message: 'RG001 was already received' });
    await expect(orp.cancelJob(user, j.id, 'not needed')).rejects.toMatchObject({ message: expect.stringContaining('already received') });
    const done = await orp.receiveJob(user, j.id, { date: '2025-06-13', lines: [{ id: l2.id, outGrossWt: '5.2' }] });
    expect(done).toMatchObject({ status: 'COMPLETED', completedAt: '2025-06-13', receivedQty: 2, addedWt: 0.2 });
    expect(T.stockPiece.find((p) => p.id === 'p2').grossWeight).toBe(5.2);
  });

  it('cancelling returns every piece to stock unchanged', async () => {
    const j = await issue();
    await expect(orp.cancelJob(user, j.id, '')).rejects.toMatchObject({ message: 'Enter a reason' });
    expect(await orp.cancelJob(user, j.id, 'Sent by mistake')).toMatchObject({ status: 'CANCELLED', cancelReason: 'Sent by mistake' });
    expect(T.stockPiece.filter((p) => p.status === 'IN_STOCK').map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    await expect(orp.receiveJob(user, j.id, { lines: [] })).rejects.toMatchObject({ message: 'This job is already cancelled' });
  });

  it('dashboard counts and register movements', async () => {
    const j = await issue({ workerId: 'kar' });
    await orp.receiveJob(user, j.id, { date: '2025-06-12', lines: [{ id: j.lines[0].id, outGrossWt: '9.9' }] });
    const list = await orp.listJobs({});
    expect(list.summary).toMatchObject({ total: 1, pending: 0, inProgress: 1, completed: 0 });
    const reg = await orp.register({ from: '2025-06-11', to: '2025-06-30' });
    expect(reg.totals).toMatchObject({ openingQty: 2, openingWt: 15, inwardQty: 0, outwardQty: 1, outwardWt: 9.9, closingQty: 1, closingWt: 5 });
    const reg2 = await orp.register({ from: '2025-06-01', to: '2025-06-30' });
    expect(reg2.totals).toMatchObject({ openingQty: 0, inwardQty: 2, inwardWt: 15 });
  });
});
