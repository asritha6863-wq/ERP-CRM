import { describe, it, expect, vi, beforeEach } from 'vitest';

// Fake database for touch wise rates, import and stock
const masters = [
  { id: 'cat_dia', type: 'CATEGORY',         name: 'Diamond', parentId: null },
  { id: 'pc_gen',  type: 'PRODUCT_CATEGORY', name: 'Generic', parentId: null },
  { id: 'k18',     type: 'PURITY',           name: '18K',     parentId: null },
  { id: 'k22',     type: 'PURITY',           name: '22K',     parentId: null },
  { id: 'rose',    type: 'METAL_COLOR',      name: 'Rose',    parentId: null },
  { id: 's12',     type: 'SIZE',             name: '12',      parentId: null },
];
const branches = [{ id: 'br_main', name: 'Main Showroom' }];
let models = [];
let pieces = [];
const inList = (where, field, row) => !where?.[field]?.in || where[field].in.includes(row[field]);
const pick = (row, select) => (select ? Object.fromEntries(Object.keys(select).filter((k) => k in row).map((k) => [k, row[k]])) : row);

vi.mock('../utils/prisma.js', () => ({
  default: {
    productMaster: {
      findMany: async ({ where } = {}) => masters.filter((m) => inList(where, 'id', m)),
      count: async ({ where }) => masters.filter((m) => inList(where, 'id', m) && (!where.type || m.type === where.type)).length,
    },
    product: { findMany: async () => [{ id: 'prod_1', code: 'DPN18K', name: 'Pendant' }], count: async ({ where }) => where.id.in.filter((x) => x === 'prod_1').length },
    branch: {
      findMany: async ({ where } = {}) => branches.filter((b) => inList(where, 'id', b)),
      count: async ({ where }) => branches.filter((b) => (where.id?.in ? where.id.in.includes(b.id) : b.id === where.id)).length,
    },
    designModel: {
      findMany: async () => models.map((m) => ({ id: m.id, designCode: m.designCode })),
      findUnique: async ({ where, select }) => {
        const r = models.find((m) => (where.id ? m.id === where.id : m.designCode === where.designCode));
        return r ? pick(r, select) : null;
      },
      create: async ({ data }) => { const r = { id: `m${models.length + 1}`, isActive: true, ...data }; models.push(r); return r; },
      update: async ({ where, data }) => { const r = models.find((m) => m.id === where.id); Object.assign(r, data); return r; },
      delete: async ({ where }) => { models = models.filter((m) => m.id !== where.id); },
    },
    stockPiece: {
      count: async ({ where }) => pieces.filter((p) => p.modelId === where.modelId).length,
      findMany: async ({ where }) => pieces.filter((p) => (where.barcode?.in ? where.barcode.in.includes(p.barcode) : p.modelId === where.modelId)),
      findUnique: async ({ where }) => pieces.find((p) => p.barcode === where.barcode) || null,
      findFirst: async ({ where }) => pieces.find((p) => p.id === where.id && p.modelId === where.modelId) || null,
      createMany: async ({ data }) => { data.forEach((d, i) => pieces.push({ id: `p${pieces.length + i + 1}`, status: 'IN_STOCK', ...d })); },
      update: async ({ where, data }) => { const p = pieces.find((x) => x.id === where.id); Object.assign(p, data); return p; },
      delete: async ({ where }) => { pieces = pieces.filter((p) => p.id !== where.id); },
    },
  },
}));

const svc = await import('../services/designModel.service.js');
const user = { id: 'u1' };
const base = { name: 'Generic', categoryId: 'cat_dia', purityId: 'k18' };

beforeEach(() => { models = []; pieces = []; });

describe('touch wise making charges', () => {
  it('saves one rate row per purity', async () => {
    const m = await svc.createModel(user, { ...base, mcMode: 'TOUCH_WISE', mcTouchRates: [
      { purityId: 'k18', mcPercent: '14', mcPerGram: '', pieceRate: '' },
      { purityId: 'k22', mcPercent: '10', mcPerGram: '50', pieceRate: '0' },
    ] });
    expect(m.mcTouchRates.map((t) => [t.purity.name, t.mcPercent, t.mcPerGram])).toEqual([['18K', 14, null], ['22K', 10, 50]]);
  });
  it('needs at least one row, a real purity and no repeats', async () => {
    await expect(svc.createModel(user, { ...base, mcMode: 'TOUCH_WISE', mcTouchRates: [] })).rejects.toMatchObject({ message: expect.stringContaining('at least one purity') });
    await expect(svc.createModel(user, { ...base, mcMode: 'TOUCH_WISE', mcTouchRates: [{ purityId: 'rose' }] })).rejects.toMatchObject({ message: expect.stringContaining('not found') });
    await expect(svc.createModel(user, { ...base, mcMode: 'TOUCH_WISE', mcTouchRates: [{ purityId: 'k18' }, { purityId: 'k18' }] })).rejects.toMatchObject({ message: expect.stringContaining('only once') });
  });
  it('drops touch rows in manual mode', async () => {
    const m = await svc.createModel(user, { ...base, mcMode: 'MANUAL', mcTouchRates: [{ purityId: 'k18', mcPercent: 5 }] });
    expect(m.mcTouchRates).toEqual([]);
  });
});

describe('Import Hub', () => {
  const sheet = [
    { 'Model Name': 'Generic', Category: 'diamond', 'Product Category': 'Generic', 'Metal Color': 'Rose', 'Gold Carat': '18K', 'MRP Rate': '45500', 'Linked Sizes': '12', 'Linked Products': 'DPN18K', 'Owner Branch': 'Main Showroom' },
    { 'Design Code': 'abc-1', 'Model Name': 'Ring', Category: 'Diamond', 'Gold Carat': '22K', 'MC Mode': 'touch wise', 'Touch Rates': '18K=14//; 22K=10/50/0' },
    { 'Model Name': 'Bad', Category: 'Platinum', 'Tax Type': 'maybe' },
    { 'Model Name': '', Category: '' },
  ];

  it('previews without saving and reports row errors', async () => {
    const r = await svc.importModels(user, sheet);
    expect(r).toMatchObject({ created: 2, updated: 0, failed: 1 });
    expect(r.rows.find((x) => x.row === 4).errors).toEqual(['Category "Platinum" is not in its master', 'Tax Type must be INCLUSIVE or EXCLUSIVE']);
    expect(models).toHaveLength(0);
  });

  it('saves the good rows on commit and updates by design code next time', async () => {
    const first = await svc.importModels(user, sheet, { commit: true });
    expect(first).toMatchObject({ created: 2, failed: 1 });
    const ring = models.find((m) => m.designCode === 'ABC-1');
    expect(ring.mcTouchRates).toHaveLength(2);
    expect(models.find((m) => m.name === 'Generic')).toMatchObject({ metalColorId: 'rose', sizeIds: ['s12'], productIds: ['prod_1'], ownerBranchId: 'br_main', mrpRate: 45500 });

    const again = await svc.importModels(user, [{ 'Design Code': 'ABC-1', 'Model Name': 'Ring Updated', Category: 'Diamond', 'Gold Carat': '22K' }], { commit: true });
    expect(again).toMatchObject({ created: 0, updated: 1 });
    expect(models.find((m) => m.designCode === 'ABC-1').name).toBe('Ring Updated');
  });

  it('flags a design code used twice in the same file', async () => {
    const r = await svc.importModels(user, [
      { 'Design Code': 'X-1', 'Model Name': 'A', Category: 'Diamond' },
      { 'Design Code': 'x-1', 'Model Name': 'B', Category: 'Diamond' },
    ]);
    expect(r.rows[1].errors[0]).toContain('more than once');
  });

  it('explains a file without the expected columns', async () => {
    await expect(svc.importModels(user, [{ foo: 'bar' }])).rejects.toMatchObject({ message: expect.stringContaining('Model Name') });
  });
});

describe('stock pieces', () => {
  it('numbers empty barcodes after the design code', async () => {
    const m = await svc.createModel(user, { ...base, designCode: 'DPDGE-19562' });
    const r = await svc.addStock(user, m.id, [{ branchId: 'br_main', grossWeight: 1.5, netWeight: 1.4 }, {}, { barcode: 'custom-9' }]);
    expect(r.barcodes).toEqual(['DPDGE-19562-001', 'DPDGE-19562-002', 'CUSTOM-9']);
    const more = await svc.addStock(user, m.id, [{}]);
    expect(more.barcodes).toEqual(['DPDGE-19562-004']);
  });

  it('rejects duplicate barcodes, bad branches and net above gross', async () => {
    const m = await svc.createModel(user, { ...base, designCode: 'M-1' });
    await svc.addStock(user, m.id, [{ barcode: 'B1' }]);
    await expect(svc.addStock(user, m.id, [{ barcode: 'b1' }])).rejects.toMatchObject({ message: expect.stringContaining('already used') });
    await expect(svc.addStock(user, m.id, [{ barcode: 'B2' }, { barcode: 'B2' }])).rejects.toMatchObject({ message: expect.stringContaining('more than once') });
    await expect(svc.addStock(user, m.id, [{ branchId: 'nope' }])).rejects.toMatchObject({ message: expect.stringContaining('branches was not found') });
    await expect(svc.addStock(user, m.id, [{ grossWeight: 1, netWeight: 2 }])).rejects.toMatchObject({ message: expect.stringContaining('Net weight') });
  });

  it('changes status and refuses to delete sold pieces', async () => {
    const m = await svc.createModel(user, { ...base, designCode: 'M-2' });
    await svc.addStock(user, m.id, [{ barcode: 'S1' }]);
    const p = pieces[0];
    await svc.updateStockPiece(m.id, p.id, { status: 'SOLD' });
    expect(pieces[0].status).toBe('SOLD');
    await expect(svc.updateStockPiece(m.id, p.id, { status: 'LOST' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(svc.deleteStockPiece(m.id, p.id)).rejects.toMatchObject({ message: 'Sold pieces cannot be deleted' });
  });

  it('blocks deleting a model that has stock', async () => {
    const m = await svc.createModel(user, { ...base, designCode: 'M-3' });
    await svc.addStock(user, m.id, [{}]);
    await expect(svc.deleteModel(m.id)).rejects.toMatchObject({ statusCode: 409 });
  });
});
