import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const KIDS = { hallmarkIssue: ['hallmarkIssueLine', 'issueId'], hallmarkReceipt: ['hallmarkReceiptLine', 'receiptId'], purchaseBill: ['purchaseBillLine', 'billId'] };
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'issue') return match(T.hallmarkIssue.find((x) => x.id === row.issueId) || {}, w);
    if (k === 'model') return match(T.designModel.find((x) => x.id === row.modelId) || {}, w);
    const v = row[k];
    if (w === null) return v == null;
    if (typeof w !== 'object' || w instanceof Date) return v === w || (v instanceof Date && +v === +w);
    if ('in' in w) return w.in.includes(v);
    if ('not' in w) return v !== w.not;
    if ('hasSome' in w) return (v || []).some((x) => w.hasSome.includes(x));
    return true;
  });
  const deco = (name, r) => {
    if (!r) return r;
    const o = { ...r };
    if (KIDS[name]) { const [t, fk] = KIDS[name]; o.lines = T[t].filter((l) => l[fk] === r.id); }
    if (name === 'stockPiece') o.model = T.designModel.find((m) => m.id === r.modelId);
    return o;
  };
  const sum = (rows, k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map((r) => deco(name, r)),
    findFirst: async ({ where } = {}) => deco(name, T[name].find((r) => match(r, where)) || null),
    findUnique: async ({ where }) => deco(name, T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { lines, ...rest } = data;
      const r = { id: `${name}${++n}`, createdAt: new Date(Date.now() + n), status: name === 'hallmarkIssue' ? 'ISSUED' : undefined, ...rest };
      T[name].push(r);
      if (lines?.create) { const [t, fk] = KIDS[name]; lines.create.forEach((l) => T[t].push({ id: `l${++n}`, [fk]: r.id, receivedPieces: 0, rejectedPieces: 0, receivedGross: '0', receivedNet: '0', ...l })); }
      return r;
    },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    aggregate: async ({ where, _sum = {} }) => { const l = T[name].filter((r) => match(r, where)); return { _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, sum(l, k)])) }; },
    groupBy: async ({ by, where, _sum = {}, _count }) => {
      const gs = new Map();
      for (const r of T[name].filter((x) => match(x, where))) { const key = by.map((b) => r[b]).join('|'); gs.set(key, [...(gs.get(key) || []), r]); }
      return [...gs.values()].map((l) => ({ ...Object.fromEntries(by.map((b) => [b, l[0][b]])), _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, sum(l, k)])), ...(_count && { _count: { _all: l.length } }) }));
    },
  });
  const db = {};
  for (const t of ['hallmarkIssue', 'hallmarkIssueLine', 'hallmarkReceipt', 'hallmarkReceiptLine', 'stockPiece', 'designModel', 'productMaster', 'branch', 'user', 'purchaseBill', 'purchaseBillLine', 'product', 'stockActivity', 'supplierProfile']) db[t] = table(t);
  db.$queryRaw = async () => [{ locked: 1 }];
  db.$transaction = async (fn) => {
    const snap = Object.fromEntries(Object.entries(T).map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));
    try { return await fn(db); } catch (e) { for (const k of Object.keys(T)) T[k].splice(0, T[k].length, ...snap[k]); throw e; }
  };
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const hm = await import('../services/inventory/hallmark.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  for (const k of Object.keys(db)) if (!k.startsWith('$')) T[k] = [];
  Object.assign(T, {
    branch: [{ id: 'b1', name: 'Kochi' }], user: [{ id: 'u1', name: 'Admin' }],
    productMaster: [{ id: 'hc', type: 'SUPPLIER', name: 'Eminent Assay', isActive: true }, { id: 'p22', type: 'PURITY', name: '22K' }],
    designModel: [{ id: 'm1', categoryId: null, purityId: 'p22', productIds: [] }],
    stockPiece: [{ id: 'sp1', barcode: 'R00001', status: 'IN_STOCK', branchId: 'b1', grossWeight: 5, netWeight: 4.8, stoneWeight: 0.2, modelId: 'm1' }],
    product: [{ id: 'ring', name: 'Gold Ring', nonBarcode: false }],
    purchaseBill: [{ id: 'pb1', billNo: 'WP/1', direction: 'PURCHASE', status: 'POSTED', branchId: 'b1', createdAt: new Date() }],
    purchaseBillLine: [{ id: 'pl1', billId: 'pb1', productId: 'ring', qty: 4, grossWt: '20.000', stoneWt: '0.000', netWt: '20.000' }],
  });
});
const issue = (lines) => hm.createIssue(user, { branchId: 'b1', centerId: 'hc', date: '2025-06-10', lines });

describe('hallmark issue', () => {
  it('sends a tagged piece (ON_HALLMARK) and untagged purchase weight', async () => {
    const v = await issue([{ pieceId: 'sp1' }, { billLineId: 'pl1', pieces: 2, grossWt: '8' }]);
    expect(v).toMatchObject({ issueNo: 'HMI/2025-26/0001', status: 'ISSUED', pieces: 3, grossWt: 13, netWt: 12.8, center: 'Eminent Assay' });
    expect(T.stockPiece[0].status).toBe('ON_HALLMARK');
    expect((await hm.availableLines({ branchId: 'b1' }))[0]).toMatchObject({ freeGross: 12 });
  });
  it('refuses more untagged weight than the line has free, and pieces not in stock', async () => {
    await issue([{ billLineId: 'pl1', pieces: 1, grossWt: '15' }]);
    await expect(issue([{ billLineId: 'pl1', pieces: 1, grossWt: '6' }])).rejects.toMatchObject({ message: expect.stringContaining('only 5.000 g free') });
    T.stockPiece[0].status = 'SOLD';
    await expect(issue([{ pieceId: 'sp1' }])).rejects.toMatchObject({ message: 'Line 1: R00001 is not in stock at this branch' });
  });
  it('cancel puts pieces back, but not once something was received', async () => {
    const v = await issue([{ pieceId: 'sp1' }]);
    await hm.cancelIssue(user, v.id, 'wrong centre');
    expect(T.stockPiece[0].status).toBe('IN_STOCK');
    const w = await issue([{ pieceId: 'sp1' }]);
    await hm.createReceipt(user, { issueId: w.id, date: '2025-06-11', lines: [{ issueLineId: w.lines[0].id, pieces: 1, grossWt: '4.99', huids: ['AB12CD'] }] });
    await expect(hm.cancelIssue(user, w.id, 'late')).rejects.toMatchObject({ message: expect.stringContaining('cannot be cancelled') });
  });
});

describe('hallmark receipt', () => {
  it('a passed piece comes back with its HUID, new weight and charge', async () => {
    const v = await issue([{ pieceId: 'sp1' }]);
    const r = await hm.createReceipt(user, { issueId: v.id, date: '2025-06-11', lines: [{ issueLineId: v.lines[0].id, pieces: 1, grossWt: '4.99', huids: ['ab12cd'], chargePerPiece: '45' }] });
    expect(r).toMatchObject({ receiptNo: 'HMR/2025-26/0001', pieces: 1, huids: 1, charges: 45 });
    expect(T.stockPiece[0]).toMatchObject({ status: 'IN_STOCK', huid: 'AB12CD', hmCharge: 45, grossWeight: 4.99, netWeight: 4.79 });
    expect((await hm.getIssue(v.id)).status).toBe('COMPLETED');
    expect(T.stockActivity.at(-1).details.note).toContain('weight -0.010 g');
  });
  it('partial receipts, rejected pieces and HUID checks', async () => {
    const v = await issue([{ billLineId: 'pl1', pieces: 3, grossWt: '12' }]);
    const line = v.lines[0].id;
    await expect(hm.createReceipt(user, { issueId: v.id, lines: [{ issueLineId: line, pieces: 2, grossWt: '8', huids: ['AAA111', 'BBB222', 'CCC333'] }] })).rejects.toMatchObject({ message: expect.stringContaining('3 HUIDs for 2 passed') });
    await expect(hm.createReceipt(user, { issueId: v.id, lines: [{ issueLineId: line, pieces: 4, grossWt: '8' }] })).rejects.toMatchObject({ message: expect.stringContaining('3 piece(s) are still pending') });
    await hm.createReceipt(user, { issueId: v.id, lines: [{ issueLineId: line, pieces: 2, rejectedPieces: 1, grossWt: '8', huids: 'AAA111' }] });
    expect((await hm.getIssue(v.id))).toMatchObject({ status: 'PARTIAL', lines: [{ receivedPieces: 2, rejectedPieces: 1, pendingPieces: 1 }] });
    await expect(hm.createReceipt(user, { issueId: v.id, lines: [{ issueLineId: line, pieces: 1, grossWt: '4', huids: ['AAA111'] }] })).rejects.toMatchObject({ message: 'HUID AAA111 was already received on another voucher' });
    await hm.createReceipt(user, { issueId: v.id, lines: [{ issueLineId: line, pieces: 1, grossWt: '4', huids: ['DDD444'] }] });
    expect((await hm.getIssue(v.id)).status).toBe('COMPLETED');
    expect((await hm.availableLines({ branchId: 'b1' }))[0].freeGross).toBe(20); // all weight is back and untagged again
  });
  it('the register counts pending and completed vouchers', async () => {
    const a = await issue([{ pieceId: 'sp1' }]);
    await issue([{ billLineId: 'pl1', pieces: 1, grossWt: '2' }]);
    await hm.createReceipt(user, { issueId: a.id, lines: [{ issueLineId: a.lines[0].id, pieces: 1, grossWt: '5' }] });
    expect((await hm.listIssues({})).summary).toMatchObject({ total: 2, pending: 1, completed: 1, netWt: 6.8 });
    expect((await hm.listIssues({ open: 'true' })).total).toBe(1);
  });
});
