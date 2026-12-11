import { describe, it, expect, vi, beforeEach } from 'vitest';

const T = {};
const receipts = [];
const sumWhere = (rows, where) => rows.filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
const db = {
  branch: { count: async ({ where }) => T.branch.filter((b) => b.id === where.id).length, findMany: async () => T.branch },
  product: { findMany: async ({ where }) => T.product.filter((p) => where.id.in.includes(p.id)) },
  designModel: { findMany: async ({ where }) => T.designModel.filter((m) => where.designCode.in.includes(m.designCode)) },
  stockPiece: { findMany: async ({ where }) => T.stockPiece.filter((p) => where.barcode.in.includes(p.barcode)) },
  looseStockMovement: {
    create: async ({ data }) => { T.loose.push(data); return data; },
    aggregate: async ({ where }) => { const r = sumWhere(T.loose, where); return { _sum: { qty: r.reduce((s, x) => s + x.qty, 0), grossWt: String(r.reduce((s, x) => s + Number(x.grossWt), 0)) } }; },
  },
  bulkStockImport: {
    create: async ({ data }) => { const r = { id: `bsi${T.bulk.length + 1}`, status: 'ACTIVE', createdAt: new Date(), ...data }; T.bulk.push(r); return r; },
    findUnique: async ({ where }) => T.bulk.find((r) => r.id === where.id) || null,
    updateMany: async ({ where, data }) => { const r = T.bulk.filter((x) => x.id === where.id && x.status === where.status); r.forEach((x) => Object.assign(x, data)); return { count: r.length }; },
  },
  user: { findMany: async () => [] },
  importJob: { create: async ({ data }) => { T.jobs.push(data); return data; } },
};
db.$transaction = async (fn) => fn(db);
vi.mock('../utils/prisma.js', () => ({ default: db }));
vi.mock('../services/inventory/stock.service.js', () => ({
  todayIST: () => '2026-12-11',
  withNumber: async (model, field, prefix, fy, build) => build(db, `${prefix}/${fy}/0001`),
  createReceipt: async (user, b) => { receipts.push(b); return { id: 'sr1' }; },
}));
vi.mock('../services/sales/customer.service.js', () => ({ create: async () => ({}) }));
vi.mock('../services/inventory/supplier.service.js', () => ({ createSupplier: async () => ({}) }));
vi.mock('../services/import.service.js', () => ({ importLeads: async () => ({ imported: 0, skipped: 0, errors: [] }) }));
const ex = await import('../services/excelImport.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  Object.assign(T, { branch: [{ id: 'b1', name: 'Kozhikode', code: 'KZD' }], product: [{ id: 'p1', name: 'Old Gold 22K', nonBarcode: true }, { id: 'p2', name: 'Ring', nonBarcode: false }],
    designModel: [{ id: 'm1', designCode: 'RG-11', isActive: true }], stockPiece: [{ barcode: 'TAKEN1' }], loose: [], bulk: [], jobs: [] });
  receipts.length = 0;
});

describe('bulk stock import', () => {
  it('computes net and pure weight and posts loose stock', async () => {
    const r = await ex.createBulk(user, { branchId: 'b1', date: '2026-12-10', lines: [{ productId: 'p1', label: 'Scrap 22K', qty: 3, touch: 91.6, grossWt: '10.5', stoneWt: '0.5' }] });
    expect(r).toMatchObject({ importNo: 'BSI/2026-27/0001', qty: 3, grossWt: 10.5, netWt: 10, pureWt: 9.16, status: 'ACTIVE' });
    expect(T.loose).toEqual([expect.objectContaining({ productId: 'p1', qty: 3, grossWt: '10.500', netWt: '10.000', sourceType: 'BULK_IMPORT' })]);
    await expect(ex.createBulk(user, { branchId: 'b1', lines: [{ productId: 'p2', qty: 1, touch: 91.6, grossWt: '1' }] })).rejects.toMatchObject({ message: expect.stringContaining('barcoded') });
    await expect(ex.createBulk(user, { branchId: 'b1', lines: [{ productId: 'p1', qty: 1, touch: 120, grossWt: '1' }] })).rejects.toMatchObject({ message: expect.stringContaining('touch') });
  });
  it('cancel reverses the stock, unless it was used', async () => {
    const r = await ex.createBulk(user, { branchId: 'b1', lines: [{ productId: 'p1', qty: 2, touch: 75, grossWt: '4' }] });
    T.loose.push({ productId: 'p1', branchId: 'b1', qty: -1, grossWt: '-2.000' }); // half sold
    await expect(ex.cancelBulk(user, r.id, 'wrong branch')).rejects.toMatchObject({ message: expect.stringContaining('already been used') });
    T.loose.pop();
    expect((await ex.cancelBulk(user, r.id, 'wrong branch')).status).toBe('CANCELLED');
    expect(T.loose.at(-1)).toMatchObject({ qty: -2, grossWt: '-4.000', sourceType: 'BULK_IMPORT_CANCEL' });
  });
});

describe('SKU onboarding', () => {
  it('checks each row and posts valid ones as an opening receipt per branch', async () => {
    const map = { barcode: 'Barcode', designCode: 'Design', branch: 'Branch', grossWt: 'Gross', netWt: 'Net' };
    const res = await ex.runImport(user, 'SKU', [
      { Barcode: 'NEW1', Design: 'rg-11', Branch: 'kzd', Gross: 5.2, Net: 5 },
      { Barcode: 'TAKEN1', Design: 'RG-11', Branch: 'Kozhikode', Gross: 3, Net: 3 },
      { Barcode: 'NEW2', Design: 'XX-1', Branch: 'Kozhikode', Gross: 3, Net: 3 },
      { Barcode: 'NEW1', Design: 'RG-11', Branch: 'Kozhikode', Gross: 3, Net: 3 },
    ], map, 'stock.xlsx');
    expect(res).toMatchObject({ imported: 1, skipped: 1 });
    expect(res.errors.map((e) => [e.row, e.error])).toEqual([[3, 'Barcode TAKEN1 is already in stock'], [4, 'Design code XX-1 not found in Model Master'], [5, 'Barcode NEW1 is in the file twice']]);
    expect(receipts[0]).toMatchObject({ type: 'OPENING', branchId: 'b1', finalize: true, lines: [{ modelId: 'm1', barcode: 'NEW1', grossWt: 5.2, netWt: 5 }] });
    expect(T.jobs[0]).toMatchObject({ kind: 'SKU', fileName: 'stock.xlsx', rows: 4, imported: 1, skipped: 1, failed: 2 });
  });
});
