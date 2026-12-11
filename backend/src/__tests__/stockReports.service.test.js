import { describe, it, expect, vi } from 'vitest';

const at = (d) => new Date(`${d}T06:00:00.000Z`);
const model = { name: 'Ring', designCode: 'RG', categoryId: 'cat', purityId: 'p22', productIds: ['prod'], stones: [{ stone: 'Diamond', shape: 'Round', pieces: 10, weight: 0.5 }] };
const pieces = [
  { id: 'a', barcode: 'A1', branchId: 'b1', status: 'IN_STOCK', grossWeight: 5, netWeight: 4.8, stoneWeight: 0.2, tagWeight: 0.05, cost: 30000, createdAt: at('2026-11-20'), model },
  { id: 'b', barcode: 'B1', branchId: 'b1', status: 'SOLD', grossWeight: 3, netWeight: 3, stoneWeight: 0, tagWeight: 0, cost: 20000, createdAt: at('2026-12-02'), model },
  { id: 'c', barcode: 'C1', branchId: 'b1', status: 'ON_HALLMARK', grossWeight: 2, netWeight: 2, stoneWeight: 0, tagWeight: 0, cost: 10000, createdAt: at('2026-12-05'), model },
];
const db = {
  stockPiece: { findMany: async () => pieces },
  saleLine: { findMany: async () => [{ pieceId: 'b', sale: { date: new Date('2026-12-08T00:00:00Z'), invoiceNo: 'INV1', customerName: 'Meera' } }] },
  stockActivity: { findMany: async () => [] },
  productMaster: { findMany: async () => [{ id: 'cat', name: 'Gold' }, { id: 'p22', name: '22K' }] },
  product: { findMany: async ({ where }) => (where.nonBarcode ? [{ id: 'og', name: 'Old Gold', categoryId: 'cat', purityId: 'p22' }] : [{ id: 'prod', name: 'Ring' }]) },
  branch: { findMany: async () => [{ id: 'b1', name: 'Kozhikode' }] },
  stockReceipt: { findMany: async () => [] },
  looseStockMovement: { findMany: async () => [
    { id: 'l1', productId: 'og', branchId: 'b1', qty: 2, grossWt: '10', netWt: '10', stoneWt: '0', sourceType: 'BULK_IMPORT', createdAt: at('2026-11-25') },
    { id: 'l2', productId: 'og', branchId: 'b1', qty: -1, grossWt: '-4', netWt: '-4', stoneWt: '0', sourceType: 'INTERNAL_TRANSFER', createdAt: at('2026-12-03') },
  ] },
};
vi.mock('../utils/prisma.js', () => ({ default: db }));
vi.mock('../services/inventory/stock.service.js', () => ({ todayIST: () => '2026-12-11' }));
const sr = await import('../services/stockReports.service.js');

describe('stock reports', () => {
  it('summary: opening, barcoded in, sales, non-barcode movements and closing for the period', async () => {
    const r = await sr.summary({ from: '2026-12-01', to: '2026-12-10', groupBy: 'category' });
    const t = r.totals;
    expect(t.opening).toMatchObject({ qty: 3, gross: 15 }); // A1 + 2 old gold pieces
    expect(t.barcodedIn).toMatchObject({ qty: 2, gross: 5 }); // B1, C1
    expect(t.sales).toMatchObject({ qty: 1, gross: 3 });
    expect(t.otherOut).toMatchObject({ qty: 1, gross: 4 });
    expect(t.closing).toMatchObject({ qty: 3, gross: 13 }); // A1 + C1 (on hallmark, still ours) + 1 old gold
    expect(r.rows[0]).toMatchObject({ label: 'Gold', average: { qty: 3 } });
  });
  it('counting: company stock now with tag, total and pure weight', async () => {
    const r = await sr.counting({ stockType: 'BARCODE' });
    expect(r.totals).toMatchObject({ qty: 2, gross: 7, tag: 0.05, total: 7.05, net: 6.8, pure: 6.233 });
  });
  it('carat-wise sales explode the model stones', async () => {
    const r = await sr.caratWise({ mode: 'SALES', from: '2026-12-01', to: '2026-12-31' });
    expect(r.totals).toMatchObject({ items: 1, stonePcs: 10, carat: 0.5, gross: 3 });
    expect(r.rows[0]).toMatchObject({ category: 'Gold', purity: '22K', product: 'Ring', stone: 'Diamond', shape: 'Round', qty: 1 });
  });
  it('ledger runs a balance and needs a product', async () => {
    await expect(sr.ledger({})).rejects.toMatchObject({ message: 'Select a product' });
    const r = await sr.ledger({ productId: 'prod', from: '2026-12-01', to: '2026-12-10' });
    expect(r.opening).toMatchObject({ qty: 3 });
    expect(r.rows.map((x) => [x.type, x.balanceQty])).toEqual([['Receipt', 4], ['Non-barcode out', 3], ['Receipt', 4], ['Sale', 3]]);
  });
});
