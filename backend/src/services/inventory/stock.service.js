import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise } from '../finance/money.js';
import { financialYear } from '../finance/finance.service.js';

/**
 * Inventory → stock movement: stock receipts, branch stock transfers, internal (non-barcode) transfers
 * and physical stock audits. Barcoded stock is the StockPiece table used by Model Master and the Catalog;
 * non-barcode stock is a running ledger of LooseStockMovement rows.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
export const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const day = (v, label, required = false) => {
  if (!v) { if (required) bad(`${label} is required`); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) bad(`${label} must be a date`);
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  return d;
};
const notFuture = (d, label) => { if (iso(d) > todayIST()) bad(`${label} cannot be in the future`); return d; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const g = (m) => Math.round(m) / 1000;            // milligrams → grams
const mg = (d) => Math.round(Number(d || 0) * 1000); // grams (Decimal/Float/string) → milligrams
const rupees = (p) => p / 100;
const BARCODE_RE = /^[A-Z0-9][A-Z0-9_-]*$/;
const page = (q, def = 25, max = 100) => ({ take: Math.min(max, Math.max(1, +q.limit || def)), page: Math.max(1, +q.page || 1) });

/** Creates a record with the next number (PREFIX/FY/0001), retrying if two people save at the same moment */
export async function withNumber(model, field, prefix, fy, build) {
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

export async function checkBranch(id, label = 'branch') {
  if (!id) bad(`Choose the ${label}`);
  if (!(await prisma.branch.count({ where: { id } }))) bad(`${label[0].toUpperCase()}${label.slice(1)} not found`);
  return id;
}

/** id → name maps for branches, masters (category, purity, supplier), products, models and users */
export async function names({ branches = [], masters = [], products = [], models = [], users = [] }) {
  const u = (a) => [...new Set(a.filter(Boolean))];
  const q = (model, ids, select = { id: true, name: true }) => (u(ids).length ? prisma[model].findMany({ where: { id: { in: u(ids) } }, select }) : []);
  const [b, m, p, d, us] = await Promise.all([
    q('branch', branches), q('productMaster', masters),
    q('product', products, { id: true, name: true, code: true, categoryId: true, purityId: true }),
    q('designModel', models, { id: true, name: true, designCode: true, categoryId: true, purityId: true }),
    q('user', users),
  ]);
  return { branch: new Map(b.map((x) => [x.id, x.name])), master: new Map(m.map((x) => [x.id, x.name])), product: new Map(p.map((x) => [x.id, x])), model: new Map(d.map((x) => [x.id, x])), user: new Map(us.map((x) => [x.id, x.name])) };
}

// ── Pieces and lookups ───────────────────────────────────

export const PIECE_SELECT = { id: true, barcode: true, modelId: true, branchId: true, status: true, grossWeight: true, netWeight: true, stoneWeight: true, cost: true,
  model: { select: { name: true, designCode: true, categoryId: true, purityId: true } } };
export const stoneOf = (p) => (p.stoneWeight ?? (p.grossWeight !== null && p.netWeight !== null ? g(mg(p.grossWeight) - mg(p.netWeight)) : null));

export async function piecesOut(rows) {
  const n = await names({ branches: rows.map((p) => p.branchId), masters: rows.flatMap((p) => [p.model?.categoryId, p.model?.purityId]) });
  return rows.map((p) => ({
    id: p.id, barcode: p.barcode, modelId: p.modelId, model: p.model?.name || '—', designCode: p.model?.designCode || null,
    category: n.master.get(p.model?.categoryId) || null, purity: n.master.get(p.model?.purityId) || null,
    branchId: p.branchId, branch: n.branch.get(p.branchId) || null, status: p.status,
    grossWt: p.grossWeight, netWt: p.netWeight, stoneWt: stoneOf(p), cost: p.cost,
  }));
}

/** Query: { branchId, search?, categoryId?, limit? }. Pieces in stock at a branch, for the "From Stock" picker. */
export async function listPieces(q = {}) {
  if (!q.branchId) bad('Choose the branch');
  const s = String(q.search || '').trim();
  const rows = await prisma.stockPiece.findMany({
    where: { status: 'IN_STOCK', branchId: q.branchId,
      ...(q.categoryId && { model: { categoryId: q.categoryId } }),
      ...(s && { OR: [{ barcode: { contains: s, mode: 'insensitive' } }, { model: { name: { contains: s, mode: 'insensitive' } } }, { model: { designCode: { contains: s, mode: 'insensitive' } } }] }) },
    select: PIECE_SELECT, orderBy: { barcode: 'asc' }, take: Math.min(200, Math.max(1, +q.limit || 50)),
  });
  return piecesOut(rows);
}

/**
 * What a scanned or typed code refers to: a stock piece (barcode), a model (design code) or a non-barcode product (product code).
 * Query: { code }
 */
export async function lookupCode(q = {}) {
  const code = String(q.code || '').trim();
  if (!code) bad('Enter a barcode or code');
  const piece = await prisma.stockPiece.findUnique({ where: { barcode: code.toUpperCase() }, select: PIECE_SELECT });
  if (piece) return { kind: 'PIECE', piece: (await piecesOut([piece]))[0] };
  const model = await prisma.designModel.findFirst({ where: { designCode: { equals: code, mode: 'insensitive' } }, select: { id: true, name: true, designCode: true, categoryId: true, purityId: true, isActive: true, minWeight: true } });
  if (model) {
    const n = await names({ masters: [model.categoryId, model.purityId] });
    return { kind: 'MODEL', model: { ...model, category: n.master.get(model.categoryId) || null, purity: n.master.get(model.purityId) || null } };
  }
  const product = await prisma.product.findFirst({ where: { code: { equals: code, mode: 'insensitive' } }, select: { id: true, name: true, code: true, nonBarcode: true, categoryId: true, purityId: true } });
  if (product) {
    const n = await names({ masters: [product.categoryId, product.purityId] });
    return { kind: 'PRODUCT', product: { ...product, category: n.master.get(product.categoryId) || null, purity: n.master.get(product.purityId) || null } };
  }
  notFound(`Nothing found for “${code}”. Check the barcode, design code or product code.`);
}

/** Query: { branchId, categoryId? }. Non-barcode stock balances per product at a branch. */
export async function looseBalances(q = {}) {
  if (!q.branchId) bad('Choose the branch');
  const products = await prisma.product.findMany({ where: { nonBarcode: true, ...(q.categoryId && { categoryId: q.categoryId }) }, select: { id: true, name: true, code: true, categoryId: true, purityId: true }, orderBy: { name: 'asc' }, take: 1000 });
  if (!products.length) return [];
  const sums = await prisma.looseStockMovement.groupBy({ by: ['productId'], where: { branchId: q.branchId, productId: { in: products.map((p) => p.id) } }, _sum: { qty: true, grossWt: true, stoneWt: true, netWt: true } });
  const by = new Map(sums.map((s) => [s.productId, s._sum]));
  const n = await names({ masters: products.flatMap((p) => [p.categoryId, p.purityId]) });
  return products.map((p) => {
    const s = by.get(p.id) || {};
    return { productId: p.id, name: p.name, code: p.code, categoryId: p.categoryId, category: n.master.get(p.categoryId) || null, purity: n.master.get(p.purityId) || null,
      qty: s.qty || 0, grossWt: g(mg(s.grossWt)), stoneWt: g(mg(s.stoneWt)), netWt: g(mg(s.netWt)) };
  });
}

// ── Stock receipts ───────────────────────────────────────

export const RECEIPT_TYPES = { PURCHASE: 'Purchase Inward', OPENING: 'Opening Stock', BRANCH_RETURN: 'Return from Branch', REPAIR_RETURN: 'Return from Repair', OTHER: 'Other Inward' };

async function cleanReceipt(b) {
  const type = b.type || 'PURCHASE';
  if (!RECEIPT_TYPES[type]) bad('Choose the receipt type');
  const date = notFuture(day(b.date || todayIST(), 'Receipt date'), 'The receipt date');
  const branchId = await checkBranch(b.branchId);
  let supplierId = b.supplierId || null;
  if (type === 'PURCHASE' && !supplierId) bad('Choose the supplier for a purchase inward');
  if (supplierId && !(await prisma.productMaster.count({ where: { id: supplierId, type: 'SUPPLIER' } }))) bad('Supplier not found');
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && (l.modelId || l.productId));
  if (!raw.length) bad('Add at least one item');
  if (raw.length > 500) bad('At most 500 items per receipt');
  const modelIds = raw.map((l) => l.modelId).filter(Boolean);
  const productIds = raw.map((l) => l.productId).filter(Boolean);
  const [models, products] = await Promise.all([
    modelIds.length ? prisma.designModel.findMany({ where: { id: { in: modelIds } }, select: { id: true, isActive: true, designCode: true } }) : [],
    productIds.length ? prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, nonBarcode: true, name: true } }) : [],
  ]);
  const mm = new Map(models.map((m) => [m.id, m])), pm = new Map(products.map((p) => [p.id, p]));
  const typed = new Set();
  const lines = raw.map((l, i) => {
    const row = `Line ${i + 1}`;
    let barcode = null, qty = 1;
    if (l.modelId) {
      const m = mm.get(l.modelId);
      if (!m) bad(`${row}: model not found`);
      if (!m.isActive) bad(`${row}: model ${m.designCode} is inactive`);
      barcode = text(l.barcode, 40)?.toUpperCase() || null;
      if (barcode && !BARCODE_RE.test(barcode)) bad(`${row}: barcode can only use letters, numbers, - and _`);
      if (barcode && typed.has(barcode)) bad(`${row}: barcode ${barcode} is entered twice`);
      if (barcode) typed.add(barcode);
    } else {
      const p = pm.get(l.productId);
      if (!p) bad(`${row}: product not found`);
      if (!p.nonBarcode) bad(`${row}: ${p.name} is a barcoded product. Receive it through its model (design code).`);
      qty = Number(l.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 100000) bad(`${row}: quantity must be a whole number of 1 or more`);
    }
    const gross = toMilli(l.grossWt ?? 0, `${row} gross weight`);
    const net = toMilli(l.netWt ?? 0, `${row} net weight`);
    const stone = l.stoneWt === undefined || l.stoneWt === null || l.stoneWt === '' ? Math.max(0, gross - net) : toMilli(l.stoneWt, `${row} stone weight`);
    if (gross <= 0) bad(`${row}: enter the gross weight`);
    if (net > gross) bad(`${row}: net weight cannot be more than gross weight`);
    if (stone > gross) bad(`${row}: stone weight cannot be more than gross weight`);
    return {
      modelId: l.modelId || null, productId: l.modelId ? null : l.productId, barcode, qty,
      grossWt: milliToString(gross), stoneWt: milliToString(stone), netWt: milliToString(net),
      rate: paiseToString(toPaise(l.rate ?? 0, `${row} rate`)), cost: paiseToString(toPaise(l.cost ?? 0, `${row} cost`)), sortOrder: i,
    };
  });
  if (typed.size) {
    const taken = await prisma.stockPiece.findMany({ where: { barcode: { in: [...typed] } }, select: { barcode: true } });
    if (taken.length) bad(`Barcode ${taken.map((t) => t.barcode).join(', ')} is already in stock`);
  }
  return { type, date, branchId, supplierId, reference: text(b.reference, 60), remarks: text(b.remarks, 500), lines };
}

const receiptOut = (r, n) => {
  const lines = (r.lines || []).map((l) => {
    const m = l.modelId ? n.model.get(l.modelId) : null;
    const p = l.productId ? n.product.get(l.productId) : null;
    return {
      id: l.id, modelId: l.modelId, productId: l.productId, barcode: l.barcode, pieceId: l.pieceId, qty: l.qty,
      item: m ? m.name : p ? p.name : '—', code: m ? m.designCode : p ? p.code : null, kind: l.modelId ? 'MODEL' : 'PRODUCT',
      purity: n.master.get(m?.purityId || p?.purityId) || null,
      grossWt: g(mg(l.grossWt)), stoneWt: g(mg(l.stoneWt)), netWt: g(mg(l.netWt)), rate: rupees(dbToPaise(l.rate)), cost: rupees(dbToPaise(l.cost)),
    };
  });
  return {
    id: r.id, receiptNo: r.receiptNo, type: r.type, typeLabel: RECEIPT_TYPES[r.type] || r.type, status: r.status, date: iso(r.date),
    branchId: r.branchId, branch: n.branch.get(r.branchId) || '—', supplierId: r.supplierId, supplier: n.master.get(r.supplierId) || null,
    reference: r.reference, remarks: r.remarks, lines, items: lines.length, pieces: lines.reduce((s, l) => s + l.qty, 0),
    grossWt: g(lines.reduce((s, l) => s + mg(l.grossWt), 0)), netWt: g(lines.reduce((s, l) => s + mg(l.netWt), 0)),
    cost: rupees(lines.reduce((s, l) => s + Math.round(l.cost * 100), 0)),
    createdBy: n.user.get(r.createdById) || null, finalizedAt: r.finalizedAt, createdAt: r.createdAt,
  };
};
async function receiptsOut(rows) {
  const ls = rows.flatMap((r) => r.lines || []);
  const pre = await names({ models: ls.map((l) => l.modelId), products: ls.map((l) => l.productId), branches: rows.map((r) => r.branchId), users: rows.map((r) => r.createdById) });
  const more = await names({ masters: [...rows.map((r) => r.supplierId), ...[...pre.model.values(), ...pre.product.values()].map((x) => x.purityId)] });
  const n = { ...pre, master: more.master };
  return rows.map((r) => receiptOut(r, n));
}

/** Creates pieces and loose stock for a draft receipt. Runs inside the caller's transaction. */
async function postReceipt(tx, user, receipt) {
  const lines = await tx.stockReceiptLine.findMany({ where: { receiptId: receipt.id }, orderBy: { sortOrder: 'asc' } });
  const models = new Map();
  for (const l of lines) {
    if (l.modelId) {
      if (!models.has(l.modelId)) {
        const m = await tx.designModel.findUnique({ where: { id: l.modelId }, select: { designCode: true } });
        models.set(l.modelId, { code: m.designCode, seq: await tx.stockPiece.count({ where: { modelId: l.modelId } }) });
      }
      const m = models.get(l.modelId);
      let barcode = l.barcode;
      if (barcode) {
        if (await tx.stockPiece.findUnique({ where: { barcode }, select: { id: true } })) bad(`Barcode ${barcode} is already in stock`);
      } else {
        // Same numbering as Model Master: DESIGNCODE-001, -002 …
        while (!barcode) {
          m.seq += 1;
          const candidate = `${m.code}-${String(m.seq).padStart(3, '0')}`;
          if (!(await tx.stockPiece.findUnique({ where: { barcode: candidate }, select: { id: true } }))) barcode = candidate;
        }
      }
      const piece = await tx.stockPiece.create({ data: {
        modelId: l.modelId, barcode, branchId: receipt.branchId, status: 'IN_STOCK', receiptId: receipt.id, createdById: user.id,
        grossWeight: g(mg(l.grossWt)), netWeight: g(mg(l.netWt)), stoneWeight: g(mg(l.stoneWt)), cost: rupees(dbToPaise(l.cost)), note: `Stock receipt ${receipt.receiptNo}`,
      } });
      await tx.stockReceiptLine.update({ where: { id: l.id }, data: { pieceId: piece.id, barcode } });
    } else {
      await tx.looseStockMovement.create({ data: {
        productId: l.productId, branchId: receipt.branchId, qty: l.qty, grossWt: l.grossWt, stoneWt: l.stoneWt, netWt: l.netWt, sourceType: 'RECEIPT', sourceId: receipt.id,
      } });
    }
  }
}

async function finalizeInTx(tx, user, id) {
  const upd = await tx.stockReceipt.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'FINALIZED', finalizedById: user.id, finalizedAt: new Date() } });
  if (!upd.count) bad('Only draft receipts can be finalised (this one may have just been finalised by someone else)');
  const receipt = await tx.stockReceipt.findUnique({ where: { id } });
  await postReceipt(tx, user, receipt);
}
const barcodeClash = (e) => { if (e?.code === 'P2002' && String(e?.meta?.target || '').includes('barcode')) bad('One of the barcodes was just used by someone else; check and try again'); throw e; };

/** Body: { type, supplierId?, branchId, date, reference?, remarks?, finalize?, lines: [{ modelId | productId, barcode?, qty?, grossWt, stoneWt?, netWt, rate?, cost? }] } */
export async function createReceipt(user, b) {
  const data = await cleanReceipt(b);
  const fy = financialYear(data.date);
  const { lines, ...head } = data;
  try {
    const r = await withNumber('stockReceipt', 'receiptNo', 'SR', fy, async (tx, receiptNo) => {
      const created = await tx.stockReceipt.create({ data: { ...head, receiptNo, financialYear: fy, createdById: user.id, lines: { create: lines } } });
      if (b.finalize) await finalizeInTx(tx, user, created.id);
      return created;
    });
    return getReceipt(r.id);
  } catch (e) { return barcodeClash(e); }
}

/** Drafts only; same body as createReceipt */
export async function updateReceipt(user, id, b) {
  const existing = await prisma.stockReceipt.findUnique({ where: { id }, select: { status: true } });
  if (!existing) notFound('Receipt not found');
  if (existing.status !== 'DRAFT') bad('Only draft receipts can be edited');
  const { lines, ...head } = await cleanReceipt(b);
  try {
    await prisma.$transaction(async (tx) => {
      const upd = await tx.stockReceipt.updateMany({ where: { id, status: 'DRAFT' }, data: head });
      if (!upd.count) bad('This receipt was just finalised by someone else');
      await tx.stockReceiptLine.deleteMany({ where: { receiptId: id } });
      await tx.stockReceiptLine.createMany({ data: lines.map((l) => ({ ...l, receiptId: id })) });
      if (b.finalize) await finalizeInTx(tx, user, id);
    });
  } catch (e) { return barcodeClash(e); }
  return getReceipt(id);
}

export async function getReceipt(id) {
  const r = await prisma.stockReceipt.findUnique({ where: { id }, include: { lines: { orderBy: { sortOrder: 'asc' } } } });
  if (!r) notFound('Receipt not found');
  return (await receiptsOut([r]))[0];
}

/** Drafts can be discarded. Finalised receipts stay; correct them with a stock adjustment. */
export async function cancelReceipt(id) {
  const upd = await prisma.stockReceipt.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'CANCELLED' } });
  if (!upd.count) bad('Only draft receipts can be discarded');
  return getReceipt(id);
}

/** Query: { status?, search?, page?, limit? } */
export async function listReceipts(q = {}) {
  const { take, page: pg } = page(q);
  const and = [];
  if (q.status) { if (!['DRAFT', 'FINALIZED', 'CANCELLED'].includes(q.status)) bad('Unknown status'); and.push({ status: q.status }); }
  const s = String(q.search || '').trim();
  if (s) {
    const sup = await prisma.productMaster.findMany({ where: { type: 'SUPPLIER', name: { contains: s, mode: 'insensitive' } }, select: { id: true }, take: 100 });
    and.push({ OR: [{ receiptNo: { contains: s, mode: 'insensitive' } }, { reference: { contains: s, mode: 'insensitive' } }, { supplierId: { in: sup.map((x) => x.id) } }] });
  }
  const where = and.length ? { AND: and } : {};
  const [total, rows] = await Promise.all([
    prisma.stockReceipt.count({ where }),
    prisma.stockReceipt.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (pg - 1) * take, take, include: { lines: { orderBy: { sortOrder: 'asc' } } } }),
  ]);
  return { data: await receiptsOut(rows), total, page: pg, pages: Math.max(1, Math.ceil(total / take)) };
}

// ── Branch stock transfers ───────────────────────────────

export const TRANSFER_TYPES = ['NORMAL', 'REPAIR', 'EXHIBITION', 'APPROVAL'];

const transferOut = (t, n) => {
  const lines = (t.lines || []).map((l) => {
    const m = n.model.get(l.modelId);
    return { id: l.id, pieceId: l.pieceId, barcode: l.barcode, model: m?.name || '—', designCode: m?.designCode || null,
      category: n.master.get(m?.categoryId) || null, purity: n.master.get(m?.purityId) || null, grossWt: l.grossWt, stoneWt: l.stoneWt, netWt: l.netWt, value: l.value,
      hsn: l.hsn, metalValue: l.metalValue, making: l.making, stoneCost: l.stoneCost, margin: l.margin, total: l.total };
  });
  const sum = (k) => lines.reduce((s, l) => s + mg(l[k]), 0);
  return {
    id: t.id, transferNo: t.transferNo, date: iso(t.date), type: t.type, channel: t.channel, metalRate: t.metalRate === null || t.metalRate === undefined ? null : rupees(dbToPaise(t.metalRate)),
    status: t.status, remarks: t.remarks, closeReason: t.closeReason,
    fromBranchId: t.fromBranchId, toBranchId: t.toBranchId, fromBranch: n.branch.get(t.fromBranchId) || '—', toBranch: n.branch.get(t.toBranchId) || '—',
    sentBy: n.user.get(t.sentById) || null, receivedBy: n.user.get(t.receivedById) || null, receivedAt: t.receivedAt, createdAt: t.createdAt,
    lines, items: lines.length, grossWt: g(sum('grossWt')), netWt: g(sum('netWt')), stoneWt: g(sum('stoneWt')),
    value: rupees(lines.reduce((s, l) => s + Math.round((l.value || 0) * 100), 0)),
    invoiceTotal: rupees(lines.reduce((s, l) => s + Math.round((l.total || 0) * 100), 0)),
  };
};
async function transfersOut(rows) {
  const pre = await names({ branches: rows.flatMap((t) => [t.fromBranchId, t.toBranchId]), users: rows.flatMap((t) => [t.sentById, t.receivedById]), models: rows.flatMap((t) => (t.lines || []).map((l) => l.modelId)) });
  const m = await names({ masters: [...pre.model.values()].flatMap((x) => [x.categoryId, x.purityId]) });
  return rows.map((t) => transferOut(t, { ...pre, master: m.master }));
}

/** Body: { fromBranchId, toBranchId, type?, remarks?, date?, pieceIds: [] }. Pieces leave the sending branch as IN_TRANSIT. */
export async function createTransfer(user, b) {
  const date = notFuture(day(b.date || todayIST(), 'Transfer date'), 'The transfer date');
  await checkBranch(b.fromBranchId, 'sending branch');
  await checkBranch(b.toBranchId, 'receiving branch');
  if (b.fromBranchId === b.toBranchId) bad('Sending and receiving branches must be different');
  const type = b.type || 'NORMAL';
  if (!TRANSFER_TYPES.includes(type)) bad('Choose the transfer type');
  const ids = [...new Set(Array.isArray(b.pieceIds) ? b.pieceIds.filter(Boolean) : [])];
  if (!ids.length) bad('Scan or pick at least one piece');
  if (ids.length > 1000) bad('At most 1,000 pieces per transfer');
  const pieces = await prisma.stockPiece.findMany({ where: { id: { in: ids } }, select: PIECE_SELECT });
  if (pieces.length !== ids.length) bad('One of the pieces was not found');
  const wrong = pieces.filter((p) => p.status !== 'IN_STOCK' || p.branchId !== b.fromBranchId);
  if (wrong.length) bad(`Not in stock at the sending branch: ${wrong.slice(0, 5).map((p) => p.barcode).join(', ')}${wrong.length > 5 ? ' …' : ''}`);
  // Online sale / B2B transfer: valued at a metal rate per gram; per piece: making, stone cost and margin
  const channel = b.channel === 'ONLINE' ? 'ONLINE' : 'BRANCH';
  let metalRate = 0;
  const values = new Map();
  if (channel === 'ONLINE') {
    metalRate = toPaise(b.metalRate, 'Metal rate');
    if (metalRate <= 0) bad('Enter the metal rate per gram');
    for (const p of pieces) {
      const v = (b.values || {})[p.id] || {};
      const hsn = text(v.hsn, 8);
      if (hsn && !/^\d{4,8}$/.test(hsn)) bad(`: HSN must be 4 to 8 digits`);
      const metal = Math.round((mg(p.netWeight ?? p.grossWeight) * metalRate) / 1000);
      const making = toPaise(v.making ?? 0, ` making`), stone = toPaise(v.stoneCost ?? 0, ` stone cost`), margin = toPaise(v.margin ?? 0, ` margin`);
      values.set(p.id, { hsn, metalValue: rupees(metal), making: rupees(making), stoneCost: rupees(stone), margin: rupees(margin), total: rupees(metal + making + stone + margin) });
    }
  }
  const fy = financialYear(date);
  const t = await withNumber('stockTransfer', 'transferNo', channel === 'ONLINE' ? 'OS' : 'ST', fy, async (tx, transferNo) => {
    // Only pieces still in stock at the sending branch move; if anything changed in the meantime the whole transfer stops
    const moved = await tx.stockPiece.updateMany({ where: { id: { in: ids }, status: 'IN_STOCK', branchId: b.fromBranchId }, data: { status: 'IN_TRANSIT' } });
    if (moved.count !== ids.length) bad('Some pieces were just moved or sold by someone else; refresh and try again');
    return tx.stockTransfer.create({
      data: { transferNo, financialYear: fy, date, fromBranchId: b.fromBranchId, toBranchId: b.toBranchId, type, remarks: text(b.remarks, 300), sentById: user.id,
        channel, metalRate: channel === 'ONLINE' ? paiseToString(metalRate) : null,
        lines: { create: pieces.map((p) => ({ pieceId: p.id, barcode: p.barcode, modelId: p.modelId, grossWt: p.grossWeight, netWt: p.netWeight, stoneWt: stoneOf(p), value: p.cost, ...(values.get(p.id) || {}) })) } },
      include: { lines: true },
    });
  });
  return (await transfersOut([t]))[0];
}

async function closeTransfer(id, status, data, pieceData) {
  const t = await prisma.stockTransfer.findUnique({ where: { id }, include: { lines: { select: { pieceId: true } } } });
  if (!t) notFound('Transfer not found');
  if (t.status !== 'IN_TRANSIT') bad(`This transfer is already ${t.status.toLowerCase().replace('_', ' ')}`);
  await prisma.$transaction(async (tx) => {
    const upd = await tx.stockTransfer.updateMany({ where: { id, status: 'IN_TRANSIT' }, data: { status, ...data } });
    if (!upd.count) bad('This transfer was just changed by someone else; refresh and try again');
    await tx.stockPiece.updateMany({ where: { id: { in: t.lines.map((l) => l.pieceId) }, status: 'IN_TRANSIT' }, data: pieceData(t) });
  });
  return getTransfer(id);
}

/** All pieces arrive at the receiving branch and are back in stock there */
export const receiveTransfer = (user, id) => closeTransfer(id, 'RECEIVED', { receivedById: user.id, receivedAt: new Date() }, (t) => ({ status: 'IN_STOCK', branchId: t.toBranchId }));

/** Sender withdraws it, or the receiving branch refuses it: pieces go back into stock at the sending branch */
export async function cancelTransfer(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  return closeTransfer(id, 'CANCELLED', { closeReason: why, receivedById: user.id, receivedAt: new Date() }, () => ({ status: 'IN_STOCK' }));
}

export async function getTransfer(id) {
  const t = await prisma.stockTransfer.findUnique({ where: { id }, include: { lines: true } });
  if (!t) notFound('Transfer not found');
  return (await transfersOut([t]))[0];
}

/** Query: { direction?: outgoing|incoming, branchId?, status?, search?, page? } */
export async function listTransfers(q = {}) {
  const { take, page: pg } = page(q);
  const and = [];
  if (q.branchId) and.push(q.direction === 'incoming' ? { toBranchId: q.branchId } : q.direction === 'outgoing' ? { fromBranchId: q.branchId } : { OR: [{ fromBranchId: q.branchId }, { toBranchId: q.branchId }] });
  if (q.status) { if (!['IN_TRANSIT', 'RECEIVED', 'CANCELLED'].includes(q.status)) bad('Unknown status'); and.push({ status: q.status }); }
  if (q.channel) and.push({ channel: q.channel === 'ONLINE' ? 'ONLINE' : 'BRANCH' });
  const s = String(q.search || '').trim();
  if (s) and.push({ OR: [{ transferNo: { contains: s, mode: 'insensitive' } }, { lines: { some: { barcode: { contains: s, mode: 'insensitive' } } } }] });
  const where = and.length ? { AND: and } : {};
  const [total, rows] = await Promise.all([
    prisma.stockTransfer.count({ where }),
    prisma.stockTransfer.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (pg - 1) * take, take, include: { lines: true } }),
  ]);
  return { data: await transfersOut(rows), total, page: pg, pages: Math.max(1, Math.ceil(total / take)) };
}

// ── Internal (non-barcode) stock transfers ───────────────

/** Body: { branchId, date?, remarks, lines: [{ fromProductId, toProductId, qty, grossWt, stoneWt?, netWt }] } */
export async function createInternalTransfer(user, b) {
  const date = notFuture(day(b.date || todayIST(), 'Transfer date'), 'The transfer date');
  const branchId = await checkBranch(b.branchId);
  const remarks = text(b.remarks, 500);
  if (!remarks || remarks.length < 3) bad('Enter the reason for the transfer');
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && l.fromProductId);
  if (!raw.length) bad('Add at least one transfer line');
  if (raw.length > 100) bad('At most 100 lines');
  const ids = [...new Set(raw.flatMap((l) => [l.fromProductId, l.toProductId]).filter(Boolean))];
  const products = await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, nonBarcode: true, categoryId: true } });
  const pm = new Map(products.map((p) => [p.id, p]));
  let categoryId = null;
  const lines = raw.map((l, i) => {
    const row = `Line ${i + 1}`;
    const from = pm.get(l.fromProductId), to = pm.get(l.toProductId);
    if (!from) bad(`${row}: choose the product to move from`);
    if (!to) bad(`${row}: choose the product to move to`);
    if (from.id === to.id) bad(`${row}: the two products must be different`);
    if (!from.nonBarcode || !to.nonBarcode) bad(`${row}: only non-barcode products can be transferred here`);
    if (from.categoryId !== to.categoryId) bad(`${row}: both products must be in the same category`);
    categoryId = categoryId || from.categoryId;
    if (from.categoryId !== categoryId) bad(`${row}: all lines must be in the same category`);
    const qty = Number(l.qty ?? 0);
    if (!Number.isInteger(qty) || qty < 0) bad(`${row}: quantity must be a whole number`);
    const gross = toMilli(l.grossWt ?? 0, `${row} gross weight`);
    const net = toMilli(l.netWt ?? 0, `${row} net weight`);
    const stone = l.stoneWt === undefined || l.stoneWt === '' || l.stoneWt === null ? Math.max(0, gross - net) : toMilli(l.stoneWt, `${row} stone weight`);
    if (gross <= 0) bad(`${row}: enter the gross weight`);
    if (net > gross) bad(`${row}: net weight cannot be more than gross weight`);
    return { fromProductId: from.id, toProductId: to.id, qty, gross, stone, net, name: from.name };
  });
  const fy = financialYear(date);
  const t = await withNumber('internalTransfer', 'transferNo', 'IST', fy, async (tx, transferNo) => {
    // Check each source product's balance, holding a lock so two transfers cannot both use the same stock
    const need = new Map();
    for (const l of lines) {
      const x = need.get(l.fromProductId) || { qty: 0, gross: 0, net: 0, name: l.name };
      x.qty += l.qty; x.gross += l.gross; x.net += l.net;
      need.set(l.fromProductId, x);
    }
    for (const [productId, x] of need) {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`loose:${productId}:${branchId}`}))`;
      const s = (await tx.looseStockMovement.aggregate({ where: { productId, branchId }, _sum: { qty: true, grossWt: true, netWt: true } }))._sum;
      if (x.gross > mg(s.grossWt) || x.net > mg(s.netWt) || x.qty > (s.qty || 0)) {
        bad(`${x.name}: only ${g(mg(s.grossWt)).toFixed(3)} g gross / ${g(mg(s.netWt)).toFixed(3)} g net / ${s.qty || 0} pcs available at this branch`);
      }
    }
    const created = await tx.internalTransfer.create({
      data: { transferNo, financialYear: fy, branchId, categoryId, date, remarks, createdById: user.id,
        lines: { create: lines.map((l) => ({ fromProductId: l.fromProductId, toProductId: l.toProductId, qty: l.qty, grossWt: milliToString(l.gross), stoneWt: milliToString(l.stone), netWt: milliToString(l.net) })) } },
      include: { lines: true },
    });
    const mv = (productId, sign, l) => ({ productId, branchId, qty: sign * l.qty, grossWt: milliToString(sign * l.gross), stoneWt: milliToString(sign * l.stone), netWt: milliToString(sign * l.net), sourceType: 'INTERNAL_TRANSFER', sourceId: created.id });
    await tx.looseStockMovement.createMany({ data: lines.flatMap((l) => [mv(l.fromProductId, -1, l), mv(l.toProductId, 1, l)]) });
    return created;
  });
  return (await internalOut([t]))[0];
}

async function internalOut(rows) {
  const n = await names({ branches: rows.map((t) => t.branchId), masters: rows.map((t) => t.categoryId), users: rows.map((t) => t.createdById), products: rows.flatMap((t) => t.lines.flatMap((l) => [l.fromProductId, l.toProductId])) });
  return rows.map((t) => {
    const lines = t.lines.map((l) => ({ id: l.id, from: n.product.get(l.fromProductId)?.name || '—', to: n.product.get(l.toProductId)?.name || '—', qty: l.qty, grossWt: g(mg(l.grossWt)), stoneWt: g(mg(l.stoneWt)), netWt: g(mg(l.netWt)) }));
    return { id: t.id, transferNo: t.transferNo, date: iso(t.date), branch: n.branch.get(t.branchId) || '—', category: n.master.get(t.categoryId) || '—', remarks: t.remarks,
      createdBy: n.user.get(t.createdById) || null, lines, grossWt: g(lines.reduce((s, l) => s + mg(l.grossWt), 0)), netWt: g(lines.reduce((s, l) => s + mg(l.netWt), 0)) };
  });
}

export async function listInternalTransfers(q = {}) {
  const { take, page: pg } = page(q);
  const where = q.branchId ? { branchId: q.branchId } : {};
  const [total, rows] = await Promise.all([
    prisma.internalTransfer.count({ where }),
    prisma.internalTransfer.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (pg - 1) * take, take, include: { lines: true } }),
  ]);
  return { data: await internalOut(rows), total, page: pg, pages: Math.max(1, Math.ceil(total / take)) };
}

// ── Stock verification (audit) ───────────────────────────

const expectedWhere = (a) => ({
  status: 'IN_STOCK', branchId: a.branchId,
  ...((a.categoryId || a.purityId || a.productId) && { model: { ...(a.categoryId && { categoryId: a.categoryId }), ...(a.purityId && { purityId: a.purityId }), ...(a.productId && { productIds: { has: a.productId } }) } }),
});
export const SCAN_RESULTS = { VERIFIED: 'Verified', OTHER_BRANCH: 'Belongs to another branch', NOT_IN_STOCK: 'Not in stock (sold / in transit / reserved)', NOT_IN_FILTER: 'Outside the audit filter', UNKNOWN: 'Unknown barcode' };

/** Body: { branchId, categoryId?, purityId?, productId? }. One open session per branch. */
export async function startAudit(user, b) {
  const branchId = await checkBranch(b.branchId);
  const open = await prisma.stockAudit.findFirst({ where: { branchId, status: 'OPEN' }, select: { id: true, auditNo: true } });
  if (open) bad(`Audit ${open.auditNo} is already open for this branch. Continue it or close it first.`);
  const fy = financialYear(new Date(`${todayIST()}T00:00:00.000Z`));
  const a = await withNumber('stockAudit', 'auditNo', 'SA', fy, (tx, auditNo) => tx.stockAudit.create({ data: {
    auditNo, financialYear: fy, branchId, categoryId: b.categoryId || null, purityId: b.purityId || null, productId: b.productId || null, startedById: user.id,
  } }));
  return getAudit(a.id);
}

/** Session view: verified scans, problem scans and pieces still to be scanned (first 500) */
export async function getAudit(id) {
  const a = await prisma.stockAudit.findUnique({ where: { id }, include: { scans: { orderBy: { scannedAt: 'desc' } } } });
  if (!a) notFound('Audit not found');
  const verifiedIds = a.scans.filter((s) => s.result === 'VERIFIED').map((s) => s.pieceId);
  const where = expectedWhere(a);
  const [expected, pending, pendingCount] = await Promise.all([
    prisma.stockPiece.count({ where }),
    a.status === 'OPEN' ? prisma.stockPiece.findMany({ where: { ...where, id: { notIn: verifiedIds } }, select: PIECE_SELECT, orderBy: { barcode: 'asc' }, take: 500 }) : [],
    a.status === 'OPEN' ? prisma.stockPiece.count({ where: { ...where, id: { notIn: verifiedIds } } }) : 0,
  ]);
  const n = await names({ branches: [a.branchId], masters: [a.categoryId, a.purityId], products: [a.productId], users: [a.startedById, a.closedById, ...a.scans.map((s) => s.scannedById)], models: a.scans.map((s) => s.modelId) });
  const scans = a.scans.map((s) => ({ id: s.id, barcode: s.barcode, result: s.result, resultLabel: SCAN_RESULTS[s.result], model: n.model.get(s.modelId)?.name || null,
    grossWt: s.grossWt, stoneWt: s.stoneWt, netWt: s.netWt, scannedBy: n.user.get(s.scannedById) || null, scannedAt: s.scannedAt }));
  const verified = scans.filter((s) => s.result === 'VERIFIED');
  const total = (k) => g(verified.reduce((sum, s) => sum + mg(s[k]), 0));
  return {
    id: a.id, auditNo: a.auditNo, status: a.status, branchId: a.branchId, branch: n.branch.get(a.branchId) || '—',
    filters: { categoryId: a.categoryId, category: n.master.get(a.categoryId) || null, purityId: a.purityId, purity: n.master.get(a.purityId) || null, productId: a.productId, product: n.product.get(a.productId)?.name || null },
    startedAt: a.startedAt, startedBy: n.user.get(a.startedById) || null, closedAt: a.closedAt, closedBy: n.user.get(a.closedById) || null,
    expected: a.status === 'OPEN' ? expected : a.expected, pendingCount: a.status === 'OPEN' ? pendingCount : a.missing,
    pending: await piecesOut(pending), verified, issues: scans.filter((s) => s.result !== 'VERIFIED'),
    totals: { count: verified.length, grossWt: total('grossWt'), stoneWt: total('stoneWt'), netWt: total('netWt') },
    summary: a.status === 'CLOSED' ? { expected: a.expected, verified: a.verified, missing: a.missing, extra: a.extra } : null,
  };
}

/** Body: { code }. Records a scan; scanning the same barcode twice in a session is ignored. */
export async function scanAudit(user, id, b = {}) {
  const barcode = String(b.code || '').trim().toUpperCase();
  if (!barcode) bad('Scan or enter a barcode');
  const a = await prisma.stockAudit.findUnique({ where: { id } });
  if (!a) notFound('Audit not found');
  if (a.status !== 'OPEN') bad('This audit is closed');
  const existing = await prisma.stockAuditScan.findUnique({ where: { auditId_barcode: { auditId: id, barcode } } });
  if (existing) return { duplicate: true, result: existing.result, resultLabel: SCAN_RESULTS[existing.result], barcode };
  const piece = await prisma.stockPiece.findUnique({ where: { barcode }, select: PIECE_SELECT });
  let result = 'VERIFIED';
  if (!piece) result = 'UNKNOWN';
  else if (piece.status !== 'IN_STOCK') result = 'NOT_IN_STOCK';
  else if (piece.branchId !== a.branchId) result = 'OTHER_BRANCH';
  else if (!(await prisma.stockPiece.count({ where: { ...expectedWhere(a), id: piece.id } }))) result = 'NOT_IN_FILTER';
  try {
    await prisma.stockAuditScan.create({ data: {
      auditId: id, barcode, result, pieceId: piece?.id || null, modelId: piece?.modelId || null, scannedById: user.id,
      grossWt: piece?.grossWeight ?? null, netWt: piece?.netWeight ?? null, stoneWt: piece ? stoneOf(piece) : null,
    } });
  } catch (e) {
    if (e?.code === 'P2002') return { duplicate: true, barcode, result, resultLabel: SCAN_RESULTS[result] };
    throw e;
  }
  return { duplicate: false, barcode, result, resultLabel: SCAN_RESULTS[result], piece: piece ? (await piecesOut([piece]))[0] : null };
}

export async function removeScan(id, scanId) {
  const a = await prisma.stockAudit.findUnique({ where: { id }, select: { status: true } });
  if (!a) notFound('Audit not found');
  if (a.status !== 'OPEN') bad('This audit is closed');
  const r = await prisma.stockAuditScan.deleteMany({ where: { id: scanId, auditId: id } });
  if (!r.count) notFound('Scan not found');
  return { removed: true };
}

/** Closes the session and stores the result. Stock is not changed. */
export async function closeAudit(user, id) {
  const a = await prisma.stockAudit.findUnique({ where: { id }, include: { scans: { select: { result: true, pieceId: true } } } });
  if (!a) notFound('Audit not found');
  if (a.status !== 'OPEN') bad('This audit is already closed');
  const where = expectedWhere(a);
  const verifiedIds = a.scans.filter((s) => s.result === 'VERIFIED').map((s) => s.pieceId);
  const [expected, missing] = await Promise.all([prisma.stockPiece.count({ where }), prisma.stockPiece.count({ where: { ...where, id: { notIn: verifiedIds } } })]);
  const upd = await prisma.stockAudit.updateMany({ where: { id, status: 'OPEN' }, data: {
    status: 'CLOSED', closedById: user.id, closedAt: new Date(), expected, missing, verified: expected - missing, extra: a.scans.filter((s) => s.result !== 'VERIFIED').length,
  } });
  if (!upd.count) bad('This audit was just closed by someone else');
  return getAudit(id);
}

/** Query: { branchId?, status? } */
export async function listAudits(q = {}) {
  const rows = await prisma.stockAudit.findMany({
    where: { ...(q.branchId && { branchId: q.branchId }), ...(q.status && { status: q.status }) }, orderBy: { startedAt: 'desc' }, take: 50,
    select: { id: true, auditNo: true, status: true, branchId: true, startedAt: true, closedAt: true, expected: true, verified: true, missing: true, extra: true },
  });
  const n = await names({ branches: rows.map((r) => r.branchId) });
  return rows.map((r) => ({ ...r, branch: n.branch.get(r.branchId) || '—' }));
}

/** Query: { from, to, branchId?, userId?, categoryId?, productId?, result?, page? }. Every scan across sessions. */
export async function scanHistory(q = {}) {
  const { take, page: pg } = page(q, 50, 200);
  const from = day(q.from || todayIST(), 'Start date');
  const to = day(q.to || todayIST(), 'End date');
  if (from > to) bad('Start date must be on or before the end date');
  // Dates are Indian days
  const and = [{ scannedAt: { gte: new Date(`${iso(from)}T00:00:00+05:30`), lt: new Date(new Date(`${iso(to)}T00:00:00+05:30`).getTime() + 86400000) } }];
  if (q.branchId) and.push({ audit: { branchId: q.branchId } });
  if (q.userId) and.push({ scannedById: q.userId });
  if (q.result) { if (!SCAN_RESULTS[q.result]) bad('Unknown status'); and.push({ result: q.result }); }
  if (q.categoryId || q.productId) {
    const models = await prisma.designModel.findMany({ where: { ...(q.categoryId && { categoryId: q.categoryId }), ...(q.productId && { productIds: { has: q.productId } }) }, select: { id: true }, take: 10000 });
    and.push({ modelId: { in: models.map((m) => m.id) } });
  }
  const where = { AND: and };
  const [total, rows] = await Promise.all([
    prisma.stockAuditScan.count({ where }),
    prisma.stockAuditScan.findMany({ where, orderBy: { scannedAt: 'desc' }, skip: (pg - 1) * take, take, include: { audit: { select: { auditNo: true, branchId: true } } } }),
  ]);
  const pre = await names({ branches: rows.map((r) => r.audit.branchId), users: rows.map((r) => r.scannedById), models: rows.map((r) => r.modelId) });
  const m = await names({ masters: [...pre.model.values()].map((x) => x.categoryId) });
  return {
    total, page: pg, pages: Math.max(1, Math.ceil(total / take)),
    data: rows.map((r) => {
      const md = pre.model.get(r.modelId);
      return { id: r.id, scannedAt: r.scannedAt, barcode: r.barcode, auditNo: r.audit.auditNo, product: md?.name || null, category: m.master.get(md?.categoryId) || null,
        branch: pre.branch.get(r.audit.branchId) || '—', user: pre.user.get(r.scannedById) || null, grossWt: r.grossWt, stoneWt: r.stoneWt, netWt: r.netWt,
        result: r.result, resultLabel: SCAN_RESULTS[r.result] };
    }),
  };
}
