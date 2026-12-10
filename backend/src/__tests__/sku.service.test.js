import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const eq = (v, w) => v === w || (v instanceof Date && w instanceof Date && +v === +w);
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'model') return match(T.designModel.find((m) => m.id === row.modelId) || {}, w);
    if (k === 'bill') return match(T.purchaseBill.find((b) => b.id === row.billId) || {}, w);
    if (k === 'issue') return match(T.hallmarkIssue.find((x) => x.id === row.issueId) || {}, w);
    const v = row[k];
    if (w === null) return v == null;
    if (typeof w !== 'object' || w instanceof Date) return eq(v, w);
    if ('in' in w) return w.in.includes(v);
    if ('not' in w) return w.not === null ? v != null : v !== w.not;
    if ('has' in w) return (v || []).includes(w.has);
    if ('startsWith' in w) return String(v || '').startsWith(w.startsWith);
    if ('contains' in w) return String(v || '').toLowerCase().includes(String(w.contains).toLowerCase());
    if ('gte' in w || 'lt' in w || 'lte' in w) return (w.gte === undefined || v >= w.gte) && (w.lt === undefined || v < w.lt) && (w.lte === undefined || v <= w.lte);
    return true;
  });
  const decorate = (name, r) => {
    if (!r) return r;
    if (name === 'stockPiece') return { ...r, model: T.designModel.find((m) => m.id === r.modelId) };
    if (name === 'purchaseBillLine') return { ...r, bill: T.purchaseBill.find((b) => b.id === r.billId) };
    if (name === 'purchaseBill') return { ...r, lines: T.purchaseBillLine.filter((l) => l.billId === r.id) };
    return r;
  };
  const sum = (rows, k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map((r) => decorate(name, r)),
    findFirst: async ({ where } = {}) => decorate(name, T[name].find((r) => match(r, where)) || null),
    findUnique: async ({ where }) => decorate(name, T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null),
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => { const r = { id: `${name}${++n}`, createdAt: new Date(Date.now() + n), ...data }; T[name].push(r); return r; },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    upsert: async ({ where, create, update }) => { const r = T[name].find((x) => Object.entries(where).every(([k, v]) => x[k] === v)); if (r) return Object.assign(r, update); const c = { id: `${name}${++n}`, ...create }; T[name].push(c); return c; },
    aggregate: async ({ where, _sum = {}, _count }) => { const l = T[name].filter((r) => match(r, where)); return { _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, sum(l, k)])), ...(_count && { _count: { _all: l.length } }) }; },
    groupBy: async ({ by, where, _sum = {}, _count }) => {
      const gs = new Map();
      for (const r of T[name].filter((x) => match(x, where))) { const key = by.map((b) => r[b]).join('|'); gs.set(key, [...(gs.get(key) || []), r]); }
      return [...gs.values()].map((l) => ({ ...Object.fromEntries(by.map((b) => [b, l[0][b]])), _sum: Object.fromEntries(Object.keys(_sum).map((k) => [k, sum(l, k)])), ...(_count && { _count: { _all: l.length } }) }));
    },
  });
  const db = {};
  for (const t of ['stockPiece', 'designModel', 'product', 'productMaster', 'purchaseBill', 'purchaseBillLine', 'looseStockMovement', 'metalMovement', 'stockActivity', 'stockReversal', 'metalRate', 'branch', 'user', 'stockTransferLine', 'approvalMemoLine', 'hallmarkIssue', 'hallmarkIssueLine', 'makingChargeAgreement']) db[t] = table(t);
  db.$queryRaw = async () => [{ locked: 1 }];
  db.$transaction = async (fn) => {
    if (Array.isArray(fn)) return Promise.all(fn);
    const snap = Object.fromEntries(Object.entries(T).map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));
    try { return await fn(db); } catch (e) { for (const k of Object.keys(T)) T[k].splice(0, T[k].length, ...snap[k]); throw e; }
  };
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const sku = await import('../services/inventory/sku.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  for (const k of Object.keys(db)) if (!k.startsWith('$')) T[k] = [];
  Object.assign(T, {
    branch: [{ id: 'b1', name: 'Kochi' }], user: [{ id: 'u1', name: 'Admin' }],
    productMaster: [{ id: 'p22', type: 'PURITY', name: '22K', isActive: true }, { id: 'cat', type: 'CATEGORY', name: 'Ring' }],
    product: [{ id: 'ring', name: 'Gold Ring', nonBarcode: false, minTagWeight: 0.01, maxTagWeight: 0.1 }, { id: 'bulk', name: 'Bulk Gold', nonBarcode: true }],
    designModel: [{ id: 'm1', name: 'Plain Ring', designCode: 'R001', isActive: true, purityId: 'p22', categoryId: 'cat', productIds: ['ring'], mcMode: 'MANUAL', mcPercent: 10, mcPerGram: 0, pieceRate: 100, stones: [] }],
    purchaseBill: [{ id: 'pb1', billNo: 'WP/2025-26/0001', status: 'POSTED', direction: 'PURCHASE', branchId: 'b1', createdAt: new Date() }],
    purchaseBillLine: [{ id: 'pl1', billId: 'pb1', productId: 'ring', qty: 2, grossWt: '10.000', stoneWt: '0.000', otherWt: '0.000', netWt: '10.000', taxable: '60000.00', sortOrder: 0 }],
  });
});
const gen = (pieces) => sku.generatePieces(user, { billLineId: 'pl1', pieces });

describe('SKU generation', () => {
  it('tags pieces against a purchase line and keeps its balance', async () => {
    const r = await gen([{ modelId: 'm1', barcode: 'r00001', grossWt: '4.5', tagWeight: '0.05', huid: 'ab12cd' }]);
    expect(r.pieces[0]).toMatchObject({ barcode: 'R00001', grossWt: 4.5, tagWt: 0.05, tagVerified: true, huid: 'AB12CD', status: 'IN_STOCK', purchaseBillNo: 'WP/2025-26/0001' });
    expect(T.stockPiece[0].cost).toBe(27000); // 4.5 / 10 g of ₹60,000
    expect(r.lines[0]).toMatchObject({ taggedQty: 1, balQty: 1, balGross: 5.5 });
  });
  it('refuses more pieces or weight than the line has, and duplicate barcodes', async () => {
    await expect(gen([{ modelId: 'm1', barcode: 'R1A', grossWt: '6' }, { modelId: 'm1', barcode: 'R1B', grossWt: '5' }])).rejects.toMatchObject({ message: expect.stringContaining('10.000 g gross left to tag') });
    await gen([{ modelId: 'm1', barcode: 'R1A', grossWt: '3' }, { modelId: 'm1', barcode: 'R1B', grossWt: '3' }]);
    await expect(gen([{ modelId: 'm1', barcode: 'R1C', grossWt: '1' }])).rejects.toMatchObject({ message: 'This line has 0 piece(s) left to tag' });
    T.purchaseBillLine[0].qty = 5;
    await expect(gen([{ modelId: 'm1', barcode: 'R1A', grossWt: '1' }])).rejects.toMatchObject({ message: 'Barcode R1A already exists' });
    await expect(gen([{ modelId: 'm1', barcode: 'R1D', grossWt: '1', tagWeight: '0.5' }])).rejects.toMatchObject({ message: expect.stringContaining('tag weight must be between') });
  });
  it('weight out at a hallmarking centre cannot be tagged', async () => {
    T.hallmarkIssue.push({ id: 'hi1', status: 'ISSUED' });
    T.hallmarkIssueLine.push({ id: 'hl1', issueId: 'hi1', billLineId: 'pl1', pieces: 1, receivedPieces: 0, grossWt: '7.000', receivedGross: '0' });
    expect((await sku.billLines('pb1')).lines[0]).toMatchObject({ balGross: 3, atHallmarkGross: 7 });
    await expect(gen([{ modelId: 'm1', barcode: 'R00009', grossWt: '4' }])).rejects.toMatchObject({ message: expect.stringContaining('3.000 g gross left to tag') });
  });
  it('suggests the next barcodes for a prefix', async () => {
    await gen([{ modelId: 'm1', barcode: 'G012600009', grossWt: '1' }]);
    expect((await sku.nextBarcodes('g0126', 2)).barcodes).toEqual(['G012600010', 'G012600011']);
  });
});

describe('price check', () => {
  it('metal = net × rate; making 10% + ₹100/pc; GST 3%', () => {
    const p = { netWeight: 4.5, grossWeight: 4.5, hmCharge: 45, model: T.designModel[0] };
    const r = sku.priceOf(p, 700000); // ₹7,000 / g
    expect(r).toMatchObject({ metal: 3150000, making: 325000, hm: 4500, taxable: 3479500, gst: 104385, total: 3583885 });
  });
  it('an MRP model is priced at the MRP with GST inside it', () => {
    const r = sku.priceOf({ netWeight: 1, model: { ...T.designModel[0], mrpRate: 1030 } }, 700000);
    expect(r).toMatchObject({ mrp: true, total: 103000, taxable: 100000, gst: 3000 });
  });
  it('uses the rate of the piece\'s branch and purity, and a matching making charge agreement', async () => {
    T.metalRate.push({ id: 'mr1', branchId: 'b1', purityId: 'p22', ratePerGram: '7000.00' }, { id: 'mr2', branchId: 'b2', purityId: 'p22', ratePerGram: '9999.00' });
    T.makingChargeAgreement.push({ id: 'ag1', purityId: 'p22', isActive: true, wtFrom: '4.000', wtTo: '5.000', mcType: 'PER_GRAM', mcValue: '500.000', branchId: null, categoryId: 'cat' });
    await gen([{ modelId: 'm1', barcode: 'R00001', grossWt: '4.5' }]);
    expect(await sku.priceCheck('r00001')).toMatchObject({ ratePerGram: 7000, metalValue: 31500, rateMissing: false, making: 2250, makingSpec: 'Agreement: ₹500/g' });
  });
});

describe('reverse, alteration and tag weight', () => {
  beforeEach(async () => { await gen([{ modelId: 'm1', barcode: 'R00001', grossWt: '5', stoneWt: '0.5' }]); });

  it('return to stock puts the weight into the bulk product; the piece becomes REVERSED', async () => {
    await expect(sku.reversePiece(user, { barcode: 'R00001', mode: 'RETURN_TO_STOCK', productId: 'ring', reason: 'damaged' })).rejects.toMatchObject({ message: expect.stringContaining('barcoded product') });
    const r = await sku.reversePiece(user, { barcode: 'R00001', mode: 'RETURN_TO_STOCK', productId: 'bulk', reason: 'damaged' });
    expect(r.reversalNo).toMatch(/^SRV\//);
    expect(T.stockPiece[0].status).toBe('REVERSED');
    expect(T.looseStockMovement[0]).toMatchObject({ productId: 'bulk', qty: 1, grossWt: '5.000', netWt: '4.500' });
    await expect(sku.reversePiece(user, { barcode: 'R00001', mode: 'OLD_GOLD', touch: '91.6', reason: 'again' })).rejects.toMatchObject({ message: expect.stringContaining('only pieces in stock') });
  });
  it('old gold scrap adds pure = net × touch to the old gold pool', async () => {
    await sku.reversePiece(user, { barcode: 'R00001', mode: 'OLD_GOLD', touch: '91.6', reason: 'melt' });
    expect(T.metalMovement[0]).toMatchObject({ metal: 'OLD_GOLD', grossWt: '5.000', netWt: '4.500', pureWt: '4.122' });
    expect((await sku.listReversals({})).summary).toMatchObject({ count: 1, oldGoldGross: 5 });
  });
  it('alteration takes added weight from bulk stock and refuses more than it holds', async () => {
    await expect(sku.alterPiece(user, { barcode: 'R00001', grossWt: '5.2', stoneWt: '0.5', productId: 'bulk', reason: 'resized' })).rejects.toMatchObject({ message: expect.stringContaining('only 0.000 g gross') });
    T.looseStockMovement.push({ productId: 'bulk', branchId: 'b1', qty: 0, grossWt: '1.000', stoneWt: '0', netWt: '1.000' });
    const r = await sku.alterPiece(user, { barcode: 'R00001', grossWt: '5.2', stoneWt: '0.5', productId: 'bulk', reason: 'resized' });
    expect(r.piece).toMatchObject({ grossWt: 5.2, netWt: 4.7 });
    expect(T.looseStockMovement.at(-1)).toMatchObject({ grossWt: '-0.200', netWt: '-0.200', sourceType: 'SKU_ALTERATION' });
    expect(T.stockActivity.at(-1)).toMatchObject({ action: 'ALTERED', barcode: 'R00001' });
  });
  it('tag weight moves a piece from pending to verified, and can be cleared', async () => {
    expect((await sku.tagWeights({})).counts).toMatchObject({ pending: 1, verified: 0 });
    const id = T.stockPiece[0].id;
    await expect(sku.setTagWeight(user, id, { tagWeight: '0.2' })).rejects.toMatchObject({ message: expect.stringContaining('between 0.01 g and 0.1 g') });
    await sku.setTagWeight(user, id, { tagWeight: '0.04' });
    expect((await sku.tagWeights({ tab: 'verified' })).counts).toMatchObject({ pending: 0, verified: 1, verifiedGross: 5.04 });
    await sku.setTagWeight(user, id, { tagWeight: '' });
    expect(T.stockPiece[0].tagVerifiedAt).toBeNull();
    const h = await sku.activity({ barcode: 'R00001' });
    expect(h.data.map((a) => a.action)).toEqual(['TAG_WEIGHT_CLEARED', 'TAG_WEIGHT', 'CREATED']);
  });
});

describe('SKU design code alteration', () => {
  beforeEach(async () => {
    T.designModel.push({ id: 'm2', name: 'Fancy Ring', designCode: 'R002', isActive: true, purityId: 'p22', productIds: ['ring'], mcPercent: 12 }, { id: 'm3', name: 'Old', designCode: 'R003', isActive: false });
    await gen([{ modelId: 'm1', barcode: 'R00001', grossWt: '3' }, { modelId: 'm1', barcode: 'R00002', grossWt: '4' }]);
  });
  it('finds SKUs by design and pricing filters', async () => {
    expect((await sku.designSearch({ modelId: 'm1' })).total).toBe(2);
    expect((await sku.designSearch({ mcPercent: '10', minWt: '3.5' })).data.map((p) => p.barcode)).toEqual(['R00002']);
    await expect(sku.designSearch({})).rejects.toMatchObject({ message: 'Enter at least one filter' });
  });
  it('moves in-stock SKUs to the target design and logs each change', async () => {
    const ids = T.stockPiece.map((p) => p.id);
    await expect(sku.changeDesign(user, { pieceIds: ids, modelId: 'm3' })).rejects.toMatchObject({ message: 'Design R003 is inactive' });
    T.stockPiece[1].status = 'SOLD';
    await expect(sku.changeDesign(user, { pieceIds: ids, modelId: 'm2' })).rejects.toMatchObject({ message: expect.stringContaining('R00002 is sold') });
    T.stockPiece[1].status = 'IN_STOCK';
    expect(await sku.changeDesign(user, { pieceIds: ids, modelId: 'm2', reason: 'wrong code' })).toMatchObject({ updated: 2, target: { designCode: 'R002' } });
    expect(T.stockPiece.every((p) => p.modelId === 'm2')).toBe(true);
    expect(T.stockActivity.filter((a) => a.action === 'DESIGN_CHANGED')).toHaveLength(2);
    await expect(sku.changeDesign(user, { pieceIds: ids, modelId: 'm2' })).rejects.toMatchObject({ message: 'The selected SKUs are already on R002' });
  });
});