import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise } from '../finance/money.js';
import { financialYear } from '../finance/finance.service.js';

/** Inventory → procurement: purchase orders and purchase receipt notes (PRN) */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const day = (v, label, required = false) => {
  if (!v) { if (required) bad(`${label} is required`); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) bad(`${label} must be a date`);
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  return d;
};
const text = (v, max) => (v ? String(v).trim().slice(0, max) || null : null);
const rupees = (p) => p / 100;
const grams = (m) => m / 1000;
const mg = (d) => Math.round(Number(d || 0) * 1000);

/** Creates a record with the next number (PREFIX/FY/0001), retrying if two people save at the same moment */
async function withNumber(model, field, prefix, fy, build) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const last = await tx[model].findFirst({ where: { financialYear: fy }, orderBy: { createdAt: 'desc' }, select: { [field]: true } });
        const seq = last ? Number(String(last[field]).split('/').pop()) || 0 : 0;
        return build(tx, `${prefix}/${fy}/${String(seq + 1).padStart(4, '0')}`);
      });
    } catch (e) {
      if (e?.code === 'P2002' && String(e?.meta?.target || '').includes(field)) continue;
      throw e;
    }
  }
  throw { statusCode: 409, message: 'Could not get a number; please try again' };
}

async function nameMaps({ branchIds = [], masterIds = [], productIds = [] }) {
  const u = (a) => [...new Set(a.filter(Boolean))];
  const [b, m, p] = await Promise.all([
    u(branchIds).length ? prisma.branch.findMany({ where: { id: { in: u(branchIds) } }, select: { id: true, name: true } }) : [],
    u(masterIds).length ? prisma.productMaster.findMany({ where: { id: { in: u(masterIds) } }, select: { id: true, name: true } }) : [],
    u(productIds).length ? prisma.product.findMany({ where: { id: { in: u(productIds) } }, select: { id: true, name: true, code: true } }) : [],
  ]);
  return { branch: new Map(b.map((x) => [x.id, x.name])), master: new Map(m.map((x) => [x.id, x.name])), product: new Map(p.map((x) => [x.id, x])) };
}

// ── Purchase orders ──────────────────────────────────────

const lineValue = (l) => Math.round((dbToPaise(l.unitCost) * l.qty));
const orderOut = (o, n) => {
  const lines = (o.lines || []).map((l) => ({
    id: l.id, productId: l.productId, product: n.product.get(l.productId)?.name || '—', productCode: n.product.get(l.productId)?.code || null,
    purityId: l.purityId, purity: n.master.get(l.purityId) || null, qty: l.qty, receivedQty: l.receivedQty, pendingQty: l.qty - l.receivedQty,
    avgGross: grams(mg(l.avgGross)), avgNet: grams(mg(l.avgNet)), unitCost: rupees(dbToPaise(l.unitCost)), total: rupees(lineValue(l)),
  }));
  return {
    id: o.id, orderNo: o.orderNo, status: o.status, orderDate: iso(o.orderDate), expectedDate: iso(o.expectedDate), remarks: o.remarks, cancelReason: o.cancelReason,
    branchId: o.branchId, branch: n.branch.get(o.branchId) || '—', supplierId: o.supplierId, supplier: n.master.get(o.supplierId) || '—',
    lines, items: lines.length, totalQty: lines.reduce((s, l) => s + l.qty, 0), receivedQty: lines.reduce((s, l) => s + l.receivedQty, 0),
    value: rupees((o.lines || []).reduce((s, l) => s + lineValue(l), 0)), createdAt: o.createdAt,
  };
};
async function ordersOut(rows) {
  const n = await nameMaps({
    branchIds: rows.map((o) => o.branchId), masterIds: rows.flatMap((o) => [o.supplierId, ...o.lines.map((l) => l.purityId)]),
    productIds: rows.flatMap((o) => o.lines.map((l) => l.productId)),
  });
  return rows.map((o) => orderOut(o, n));
}

async function cleanOrder(b) {
  const orderDate = day(b.orderDate || todayIST(), 'Order date');
  const expectedDate = day(b.expectedDate, 'Expected receipt date');
  if (expectedDate && expectedDate < orderDate) bad('The expected receipt date cannot be before the order date');
  if (!b.branchId) bad('Choose the branch');
  if (!(await prisma.branch.count({ where: { id: b.branchId } }))) bad('Branch not found');
  if (!b.supplierId) bad('Choose the supplier');
  const supplier = await prisma.productMaster.findFirst({ where: { id: b.supplierId, type: 'SUPPLIER' }, select: { isActive: true, name: true } });
  if (!supplier) bad('Supplier not found');
  if (!supplier.isActive) bad(`Supplier "${supplier.name}" is inactive`);
  const raw = Array.isArray(b.lines) ? b.lines.filter((l) => l && l.productId) : [];
  if (!raw.length) bad('Add at least one product to the order');
  if (raw.length > 200) bad('At most 200 lines per order');
  const products = await prisma.product.findMany({ where: { id: { in: raw.map((l) => l.productId) } }, select: { id: true, purityId: true } });
  const pm = new Map(products.map((p) => [p.id, p]));
  const purityIds = raw.map((l) => l.purityId).filter(Boolean);
  const purities = purityIds.length ? await prisma.productMaster.findMany({ where: { id: { in: purityIds }, type: 'PURITY' }, select: { id: true } }) : [];
  const lines = raw.map((l, i) => {
    const row = `Line ${i + 1}`;
    const p = pm.get(l.productId);
    if (!p) bad(`${row}: product not found`);
    const purityId = l.purityId || p.purityId || null;
    if (l.purityId && !purities.some((x) => x.id === l.purityId)) bad(`${row}: purity not found`);
    const qty = Number(l.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) bad(`${row}: quantity must be a whole number from 1 to 1,00,000`);
    const gross = toMilli(l.avgGross ?? 0, `${row} avg gross`);
    const net = toMilli(l.avgNet ?? 0, `${row} avg net`);
    if (net > gross) bad(`${row}: net weight cannot be more than gross weight`);
    const cost = toPaise(l.unitCost ?? 0, `${row} unit cost`);
    return { productId: p.id, purityId, qty, avgGross: milliToString(gross), avgNet: milliToString(net), unitCost: paiseToString(cost), sortOrder: i };
  });
  return { orderDate, expectedDate, branchId: b.branchId, supplierId: b.supplierId, remarks: text(b.remarks, 500), lines };
}

/** Body: { branchId, supplierId, orderDate, expectedDate?, remarks?, place (true = ORDERED, false = DRAFT), lines: [{ productId, purityId?, qty, avgGross, avgNet, unitCost }] } */
export async function createOrder(user, b) {
  const data = await cleanOrder(b);
  const fy = financialYear(data.orderDate);
  const o = await withNumber('purchaseOrder', 'orderNo', 'PO', fy, (tx, orderNo) => tx.purchaseOrder.create({
    data: { ...data, orderNo, financialYear: fy, status: b.place ? 'ORDERED' : 'DRAFT', createdById: user.id, lines: { create: data.lines } },
    include: { lines: true },
  }));
  return (await ordersOut([o]))[0];
}

/** Drafts only. Same body as createOrder. */
export async function updateOrder(id, b) {
  const existing = await prisma.purchaseOrder.findUnique({ where: { id }, select: { status: true } });
  if (!existing) notFound('Purchase order not found');
  if (existing.status !== 'DRAFT') bad('Only draft orders can be edited');
  const data = await cleanOrder(b);
  const o = await prisma.$transaction(async (tx) => {
    await tx.purchaseOrderLine.deleteMany({ where: { orderId: id } });
    return tx.purchaseOrder.update({ where: { id }, data: { ...data, status: b.place ? 'ORDERED' : 'DRAFT', lines: { create: data.lines } }, include: { lines: true } });
  });
  return (await ordersOut([o]))[0];
}

export async function getOrder(id) {
  const o = await prisma.purchaseOrder.findUnique({ where: { id }, include: { lines: { orderBy: { sortOrder: 'asc' } } } });
  if (!o) notFound('Purchase order not found');
  return (await ordersOut([o]))[0];
}

const ORDER_STATUSES = ['DRAFT', 'ORDERED', 'PARTIAL', 'COMPLETED', 'CANCELLED'];

/** Query: { status?, open? ('true' = ORDERED or PARTIAL), branchId?, search?, page?, limit? } */
export async function listOrders(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  if (q.open === 'true') and.push({ status: { in: ['ORDERED', 'PARTIAL'] } });
  else if (q.status) { if (!ORDER_STATUSES.includes(q.status)) bad('Unknown status'); and.push({ status: q.status }); }
  if (q.branchId) and.push({ branchId: q.branchId });
  const s = String(q.search || '').trim();
  if (s) {
    const sup = await prisma.productMaster.findMany({ where: { type: 'SUPPLIER', name: { contains: s, mode: 'insensitive' } }, select: { id: true }, take: 100 });
    and.push({ OR: [{ orderNo: { contains: s, mode: 'insensitive' } }, { remarks: { contains: s, mode: 'insensitive' } }, { supplierId: { in: sup.map((x) => x.id) } }] });
  }
  const where = and.length ? { AND: and } : {};
  const [total, rows, all, pending, valued] = await Promise.all([
    prisma.purchaseOrder.count({ where }),
    prisma.purchaseOrder.findMany({ where, orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take, include: { lines: { orderBy: { sortOrder: 'asc' } } } }),
    prisma.purchaseOrder.count(),
    prisma.purchaseOrder.count({ where: { status: { in: ['ORDERED', 'PARTIAL'] } } }),
    prisma.purchaseOrderLine.findMany({ where: { order: { status: { notIn: ['CANCELLED', 'DRAFT'] } } }, select: { qty: true, unitCost: true }, take: 50000 }),
  ]);
  return {
    data: await ordersOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { totalOrders: all, pendingOrders: pending, totalValue: rupees(valued.reduce((s, l) => s + lineValue(l), 0)) },
  };
}

/** Drafts, and placed orders with nothing received, can be cancelled */
export async function cancelOrder(id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason for cancelling');
  const o = await prisma.purchaseOrder.findUnique({ where: { id }, include: { receipts: { where: { status: { not: 'CANCELLED' } }, select: { id: true } } } });
  if (!o) notFound('Purchase order not found');
  if (o.receipts.length) bad('Goods have been received on this order. Cancel those PRNs first.');
  if (!['DRAFT', 'ORDERED'].includes(o.status)) bad(`A ${o.status.toLowerCase()} order cannot be cancelled`);
  const r = await prisma.purchaseOrder.updateMany({ where: { id, status: o.status }, data: { status: 'CANCELLED', cancelReason: why } });
  if (!r.count) bad('This order was just changed by someone else; refresh and try again');
  return getOrder(id);
}

/** Order status from what has been received */
async function refreshOrderStatus(tx, orderId) {
  const lines = await tx.purchaseOrderLine.findMany({ where: { orderId }, select: { qty: true, receivedQty: true } });
  const received = lines.reduce((s, l) => s + l.receivedQty, 0);
  const status = received === 0 ? 'ORDERED' : lines.every((l) => l.receivedQty >= l.qty) ? 'COMPLETED' : 'PARTIAL';
  await tx.purchaseOrder.update({ where: { id: orderId }, data: { status } });
  return status;
}

// ── Purchase receipt notes ───────────────────────────────

const receiptOut = (r, n) => {
  const lines = (r.lines || []).map((l) => ({
    id: l.id, orderLineId: l.orderLineId, productId: l.orderLine?.productId || null, product: n.product.get(l.orderLine?.productId)?.name || '—', qty: l.qty,
    grossWt: grams(mg(l.grossWt)), netWt: grams(mg(l.netWt)), value: rupees(dbToPaise(l.value)),
  }));
  return {
    id: r.id, receiptNo: r.receiptNo, status: r.status, receiptDate: iso(r.receiptDate), remarks: r.remarks, cancelReason: r.cancelReason,
    orderId: r.orderId, orderNo: r.order?.orderNo || null, branchId: r.branchId, branch: n.branch.get(r.branchId) || '—',
    supplierId: r.supplierId, supplier: n.master.get(r.supplierId) || '—', lines,
    units: lines.reduce((s, l) => s + l.qty, 0), value: rupees((r.lines || []).reduce((s, l) => s + dbToPaise(l.value), 0)), createdAt: r.createdAt,
  };
};
async function receiptsOut(rows) {
  const n = await nameMaps({ branchIds: rows.map((r) => r.branchId), masterIds: rows.map((r) => r.supplierId), productIds: rows.flatMap((r) => r.lines.map((l) => l.orderLine?.productId)) });
  return rows.map((r) => receiptOut(r, n));
}
const RECEIPT_INCLUDE = { order: { select: { orderNo: true } }, lines: { include: { orderLine: { select: { productId: true } } } } };

/**
 * Body: { orderId, receiptDate, remarks?, lines: [{ orderLineId, qty, grossWt, netWt, value }] }
 * Quantity received on each line cannot be more than what is still pending on the order.
 */
export async function createReceipt(user, b) {
  const receiptDate = day(b.receiptDate || todayIST(), 'Receipt date');
  if (iso(receiptDate) > todayIST()) bad('The receipt date cannot be in the future');
  if (!b.orderId) bad('Choose an open purchase order');
  const order = await prisma.purchaseOrder.findUnique({ where: { id: b.orderId }, include: { lines: true } });
  if (!order) notFound('Purchase order not found');
  if (!['ORDERED', 'PARTIAL'].includes(order.status)) bad(`Order ${order.orderNo} is ${order.status.toLowerCase()}, so nothing more can be received on it`);
  if (receiptDate < order.orderDate) bad('The receipt date cannot be before the order date');
  const byId = new Map(order.lines.map((l) => [l.id, l]));
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && Number(l.qty) > 0);
  if (!raw.length) bad('Enter the quantity received on at least one line');
  const lines = raw.map((l, i) => {
    const ol = byId.get(l.orderLineId);
    if (!ol) bad(`Line ${i + 1} is not on this order`);
    const qty = Number(l.qty);
    const pending = ol.qty - ol.receivedQty;
    if (!Number.isInteger(qty) || qty < 1) bad(`Line ${i + 1}: quantity must be a whole number`);
    if (qty > pending) bad(`Line ${i + 1}: only ${pending} still pending on the order`);
    const gross = toMilli(l.grossWt ?? 0, `Line ${i + 1} gross weight`);
    const net = toMilli(l.netWt ?? 0, `Line ${i + 1} net weight`);
    if (net > gross) bad(`Line ${i + 1}: net weight cannot be more than gross weight`);
    const value = toPaise(l.value ?? 0, `Line ${i + 1} value`);
    return { orderLineId: ol.id, qty, grossWt: milliToString(gross), netWt: milliToString(net), value: paiseToString(value) };
  });
  const fy = financialYear(receiptDate);
  const r = await withNumber('purchaseReceipt', 'receiptNo', 'PRN', fy, async (tx, receiptNo) => {
    for (const l of lines) {
      const ol = byId.get(l.orderLineId);
      // Only add if it still fits: stops two receipts together going over the ordered quantity
      const upd = await tx.purchaseOrderLine.updateMany({ where: { id: ol.id, receivedQty: { lte: ol.qty - l.qty } }, data: { receivedQty: { increment: l.qty } } });
      if (!upd.count) bad('Someone else just received goods on this order; refresh and try again');
    }
    const created = await tx.purchaseReceipt.create({
      data: { receiptNo, financialYear: fy, orderId: order.id, branchId: order.branchId, supplierId: order.supplierId, receiptDate,
        remarks: text(b.remarks, 500), createdById: user.id, lines: { create: lines } },
      include: RECEIPT_INCLUDE,
    });
    await refreshOrderStatus(tx, order.id);
    return created;
  });
  return (await receiptsOut([r]))[0];
}

const RECEIPT_STATUSES = ['PENDING', 'CONVERTED', 'CANCELLED'];

/** Query: { status?, branchId?, search?, page?, limit? } */
export async function listReceipts(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  if (q.status) { if (!RECEIPT_STATUSES.includes(q.status)) bad('Unknown status'); and.push({ status: q.status }); }
  if (q.branchId) and.push({ branchId: q.branchId });
  const s = String(q.search || '').trim();
  if (s) and.push({ OR: [{ receiptNo: { contains: s, mode: 'insensitive' } }, { order: { orderNo: { contains: s, mode: 'insensitive' } } }] });
  const where = and.length ? { AND: and } : {};
  const [total, rows, all, pending, valued] = await Promise.all([
    prisma.purchaseReceipt.count({ where }),
    prisma.purchaseReceipt.findMany({ where, orderBy: [{ receiptDate: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take, include: RECEIPT_INCLUDE }),
    prisma.purchaseReceipt.count(),
    prisma.purchaseReceipt.count({ where: { status: 'PENDING' } }),
    prisma.purchaseReceiptLine.aggregate({ where: { receipt: { status: { not: 'CANCELLED' } } }, _sum: { value: true } }),
  ]);
  return {
    data: await receiptsOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { totalReceipts: all, pendingConversion: pending, totalValue: rupees(dbToPaise(valued._sum.value || 0)) },
  };
}

/** Pending PRNs only. Puts the received quantity back on the order. */
export async function cancelReceipt(id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason for cancelling');
  const r = await prisma.purchaseReceipt.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Receipt not found');
  if (r.status !== 'PENDING') bad(`A ${r.status.toLowerCase()} receipt cannot be cancelled`);
  const out = await prisma.$transaction(async (tx) => {
    const upd = await tx.purchaseReceipt.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED', cancelReason: why } });
    if (!upd.count) bad('This receipt was just changed by someone else; refresh and try again');
    for (const l of r.lines) await tx.purchaseOrderLine.update({ where: { id: l.orderLineId }, data: { receivedQty: { decrement: l.qty } } });
    await refreshOrderStatus(tx, r.orderId);
    return tx.purchaseReceipt.findUnique({ where: { id }, include: RECEIPT_INCLUDE });
  });
  return (await receiptsOut([out]))[0];
}
