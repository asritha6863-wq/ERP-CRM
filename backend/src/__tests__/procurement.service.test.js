import { describe, it, expect, vi, beforeEach } from 'vitest';

let orders, olines, receipts, rlines, seq;
const id = (p) => `${p}${++seq}`;
const withLines = (o) => o && ({ ...o, lines: olines.filter((l) => l.orderId === o.id), receipts: receipts.filter((r) => r.orderId === o.id && r.status !== 'CANCELLED') });
const recOut = (r) => r && ({ ...r, order: orders.find((o) => o.id === r.orderId), lines: rlines.filter((l) => l.receiptId === r.id).map((l) => ({ ...l, orderLine: olines.find((x) => x.id === l.orderLineId) })) });
const db = {
  branch: { count: async ({ where }) => (where.id === 'b1' ? 1 : 0), findMany: async () => [{ id: 'b1', name: 'Kochi' }] },
  productMaster: {
    findFirst: async ({ where }) => (where.id === 'sup' ? { isActive: true, name: 'Malabar Refinery' } : where.id === 'old' ? { isActive: false, name: 'Old Supplier' } : null),
    findMany: async ({ where }) => (where.type === 'PURITY' ? where.id.in.filter((x) => x === '22k').map((x) => ({ id: x })) : [{ id: 'sup', name: 'Malabar Refinery' }, { id: '22k', name: '22K' }]),
  },
  product: { findMany: async ({ where }) => ['p1', 'p2'].filter((x) => where.id.in.includes(x)).map((x) => ({ id: x, name: x === 'p1' ? 'Gold Bangle' : 'Chain', code: x.toUpperCase(), purityId: '22k' })) },
  purchaseOrder: {
    findFirst: async () => orders.at(-1) || null,
    create: async ({ data }) => { const o = { id: id('o'), createdAt: new Date(), ...data, lines: undefined }; orders.push(o); data.lines.create.forEach((l) => olines.push({ id: id('ol'), orderId: o.id, receivedQty: 0, ...l })); return withLines(o); },
    findUnique: async ({ where }) => withLines(orders.find((o) => o.id === where.id)),
    update: async ({ where, data }) => Object.assign(orders.find((o) => o.id === where.id), data),
    updateMany: async ({ where, data }) => { const o = orders.find((x) => x.id === where.id && x.status === where.status); if (!o) return { count: 0 }; Object.assign(o, data); return { count: 1 }; },
  },
  purchaseOrderLine: {
    findMany: async ({ where }) => olines.filter((l) => l.orderId === where.orderId),
    updateMany: async ({ where, data }) => { const l = olines.find((x) => x.id === where.id && x.receivedQty <= where.receivedQty.lte); if (!l) return { count: 0 }; l.receivedQty += data.receivedQty.increment; return { count: 1 }; },
    update: async ({ where, data }) => { const l = olines.find((x) => x.id === where.id); l.receivedQty -= data.receivedQty.decrement; return l; },
  },
  purchaseReceipt: {
    findFirst: async () => receipts.at(-1) || null,
    create: async ({ data }) => { const r = { id: id('r'), status: 'PENDING', createdAt: new Date(), ...data, lines: undefined }; receipts.push(r); data.lines.create.forEach((l) => rlines.push({ id: id('rl'), receiptId: r.id, ...l })); return recOut(r); },
    findUnique: async ({ where }) => { const r = receipts.find((x) => x.id === where.id); return r && { ...recOut(r), lines: rlines.filter((l) => l.receiptId === r.id) }; },
    updateMany: async ({ where, data }) => { const r = receipts.find((x) => x.id === where.id && x.status === where.status); if (!r) return { count: 0 }; Object.assign(r, data); return { count: 1 }; },
  },
};
db.$transaction = async (fn) => fn(db);
vi.mock('../utils/prisma.js', () => ({ default: db }));
const po = await import('../services/inventory/procurement.service.js');

const user = { id: 'u1' };
const order = (o = {}) => ({ branchId: 'b1', supplierId: 'sup', orderDate: '2026-12-01', expectedDate: '2026-12-10', place: true,
  lines: [{ productId: 'p1', qty: 10, avgGross: '12.5', avgNet: '12.1', unitCost: '45000' }, { productId: 'p2', qty: 4, avgGross: '8', avgNet: '8', unitCost: '30000.50' }], ...o });
beforeEach(() => { orders = []; olines = []; receipts = []; rlines = []; seq = 0; });

describe('purchase orders', () => {
  it('numbers the order and works out its value', async () => {
    const o = await po.createOrder(user, order());
    expect(o).toMatchObject({ orderNo: 'PO/2026-27/0001', status: 'ORDERED', supplier: 'Malabar Refinery', branch: 'Kochi', items: 2, totalQty: 14, value: 570002 });
    expect(o.lines[0]).toMatchObject({ product: 'Gold Bangle', purity: '22K', pendingQty: 10, avgGross: 12.5 });
    expect((await po.createOrder(user, order({ place: false }))).status).toBe('DRAFT');
  });
  it('checks the order', async () => {
    const bad = (o, msg) => expect(po.createOrder(user, order(o))).rejects.toMatchObject({ message: expect.stringContaining(msg) });
    await bad({ supplierId: 'old' }, 'inactive');
    await bad({ expectedDate: '2026-11-30' }, 'cannot be before the order date');
    await bad({ lines: [] }, 'at least one product');
    await bad({ lines: [{ productId: 'p1', qty: 1.5 }] }, 'whole number');
    await bad({ lines: [{ productId: 'p1', qty: 1, avgGross: '5', avgNet: '6' }] }, 'net weight cannot be more');
  });
});

describe('purchase receipt notes', () => {
  it('partial then complete receipt updates the order status', async () => {
    const o = await po.createOrder(user, order());
    const [l1, l2] = o.lines;
    const r = await po.createReceipt(user, { orderId: o.id, receiptDate: '2026-12-05', lines: [{ orderLineId: l1.id, qty: 6, grossWt: '75', netWt: '72.6', value: '270000' }] });
    expect(r).toMatchObject({ receiptNo: 'PRN/2026-27/0001', status: 'PENDING', units: 6, value: 270000, orderNo: 'PO/2026-27/0001' });
    expect(orders[0].status).toBe('PARTIAL');
    await expect(po.createReceipt(user, { orderId: o.id, receiptDate: '2026-12-05', lines: [{ orderLineId: l1.id, qty: 5 }] }))
      .rejects.toMatchObject({ message: expect.stringContaining('only 4 still pending') });
    await po.createReceipt(user, { orderId: o.id, receiptDate: '2026-12-06', lines: [{ orderLineId: l1.id, qty: 4 }, { orderLineId: l2.id, qty: 4 }] });
    expect(orders[0].status).toBe('COMPLETED');
    await expect(po.createReceipt(user, { orderId: o.id, lines: [{ orderLineId: l1.id, qty: 1 }] })).rejects.toMatchObject({ message: expect.stringContaining('completed') });
  });
  it('cancelling a PRN puts the quantity back; orders with receipts cannot be cancelled', async () => {
    const o = await po.createOrder(user, order());
    const r = await po.createReceipt(user, { orderId: o.id, receiptDate: '2026-12-05', lines: [{ orderLineId: o.lines[0].id, qty: 3 }] });
    await expect(po.cancelOrder(o.id, 'Not needed')).rejects.toMatchObject({ message: expect.stringContaining('Cancel those PRNs first') });
    const c = await po.cancelReceipt(r.id, 'Wrong order');
    expect(c.status).toBe('CANCELLED');
    expect(olines[0].receivedQty).toBe(0);
    expect(orders[0].status).toBe('ORDERED');
    expect((await po.cancelOrder(o.id, 'Not needed')).status).toBe('CANCELLED');
  });
  it('rejects receipts on drafts and future dates', async () => {
    const d = await po.createOrder(user, order({ place: false }));
    await expect(po.createReceipt(user, { orderId: d.id, lines: [{ orderLineId: d.lines[0].id, qty: 1 }] })).rejects.toMatchObject({ message: expect.stringContaining('draft') });
    const o = await po.createOrder(user, order());
    await expect(po.createReceipt(user, { orderId: o.id, receiptDate: '2999-01-01', lines: [{ orderLineId: o.lines[0].id, qty: 1 }] })).rejects.toMatchObject({ message: expect.stringContaining('future') });
  });
});
