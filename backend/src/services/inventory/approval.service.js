import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise, mulDivRound } from '../finance/money.js';
import { financialYear } from '../finance/finance.service.js';
import { withNumber, names, checkBranch, PIECE_SELECT, stoneOf, todayIST } from './stock.service.js';

/**
 * Inventory → approval memos. Jewellery goes out to a customer or party "on approval":
 * pieces become ON_APPROVAL and loose stock is taken out. On the approval receipt each item is either
 * returned to stock or marked sold (billed to the party).
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const day = (v, label) => {
  const s = v || todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) bad(`${label} must be a date`);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  if (iso(d) > todayIST()) bad(`${label} cannot be in the future`);
  return d;
};
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => m / 1000;
const rupees = (p) => p / 100;
const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];

async function party(partyType, partyId) {
  if (!['SUPPLIER', 'CUSTOMER'].includes(partyType)) bad('Choose a supplier or a customer');
  if (!partyId) bad('Choose the party');
  if (partyType === 'SUPPLIER') {
    const s = await prisma.productMaster.findFirst({ where: { id: partyId, type: 'SUPPLIER' }, select: { name: true, isActive: true } });
    if (!s) bad('Supplier not found');
    if (!s.isActive) bad(`Supplier "${s.name}" is inactive`);
    return s.name;
  }
  const c = await prisma.customer.findUnique({ where: { id: partyId }, select: { firstName: true, lastName: true } });
  if (!c) bad('Customer not found');
  return `${c.firstName} ${c.lastName}`.trim();
}

async function looseBalance(tx, productId, branchId) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`loose:${productId}:${branchId}`}))`;
  const s = (await tx.looseStockMovement.aggregate({ where: { productId, branchId }, _sum: { qty: true, grossWt: true, netWt: true } }))._sum;
  return { qty: s.qty || 0, gross: mg(s.grossWt), net: mg(s.netWt) };
}
const move = (productId, branchId, sign, l, sourceType, sourceId) => ({
  productId, branchId, qty: sign * l.qty, grossWt: milliToString(sign * l.gross), stoneWt: milliToString(sign * (l.stone || 0)), netWt: milliToString(sign * l.net), sourceType, sourceId,
});

// ── Memos ────────────────────────────────────────────────

/** Body: { branchId, partyType, partyId, date?, remarks?, lines: [{ pieceId | productId, qty?, grossWt, stoneWt?, netWt, rate, gstRate? }] } */
export async function createMemo(user, b) {
  const date = day(b.date, 'Voucher date');
  const branchId = await checkBranch(b.branchId);
  const partyName = await party(b.partyType, b.partyId);
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && (l.pieceId || l.productId));
  if (!raw.length) bad('Add at least one item to the memo');
  if (raw.length > 300) bad('At most 300 items');
  const pieceIds = raw.map((l) => l.pieceId).filter(Boolean);
  if (new Set(pieceIds).size !== pieceIds.length) bad('The same piece is on the memo twice');
  const [pieces, products] = await Promise.all([
    pieceIds.length ? prisma.stockPiece.findMany({ where: { id: { in: pieceIds } }, select: PIECE_SELECT }) : [],
    prisma.product.findMany({ where: { id: { in: raw.map((l) => l.productId).filter(Boolean) } }, select: { id: true, name: true, nonBarcode: true } }),
  ]);
  const pm = new Map(pieces.map((p) => [p.id, p])), prm = new Map(products.map((p) => [p.id, p]));
  const lines = raw.map((l, i) => {
    const row = `Line ${i + 1}`;
    let head, qty = 1, gross, stone, net;
    if (l.pieceId) {
      const p = pm.get(l.pieceId);
      if (!p) bad(`${row}: piece not found`);
      if (p.status !== 'IN_STOCK' || p.branchId !== branchId) bad(`${row}: ${p.barcode} is not in stock at this branch`);
      gross = mg(p.grossWeight); net = mg(p.netWeight ?? p.grossWeight); stone = mg(stoneOf(p));
      head = { pieceId: p.id, barcode: p.barcode, modelId: p.modelId, productId: null, name: p.barcode };
    } else {
      const p = prm.get(l.productId);
      if (!p) bad(`${row}: product not found`);
      if (!p.nonBarcode) bad(`${row}: ${p.name} is barcoded. Scan the piece barcode instead.`);
      qty = Number(l.qty);
      if (!Number.isInteger(qty) || qty < 1) bad(`${row}: quantity must be a whole number of 1 or more`);
      gross = toMilli(l.grossWt ?? 0, `${row} gross weight`); net = toMilli(l.netWt ?? 0, `${row} net weight`);
      stone = l.stoneWt === undefined || l.stoneWt === '' || l.stoneWt === null ? Math.max(0, gross - net) : toMilli(l.stoneWt, `${row} stone weight`);
      if (gross <= 0) bad(`${row}: enter the gross weight`);
      if (net > gross) bad(`${row}: net weight cannot be more than gross weight`);
      head = { productId: p.id, name: p.name };
    }
    const rate = toPaise(l.rate ?? 0, `${row} rate`);
    const gstRate = Number(l.gstRate ?? 3);
    if (!GST_RATES.includes(gstRate)) bad(`${row}: GST % must be one of ${GST_RATES.join(', ')}`);
    const taxable = mulDivRound(rate, net, 1000);
    const tax = mulDivRound(taxable, Math.round(gstRate * 100), 10000);
    return { ...head, qty, gross, stone, net, rate, gstRate, taxable, tax, sortOrder: i };
  });
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const fy = financialYear(date);
  const memo = await withNumber('approvalMemo', 'memoNo', 'AI', fy, async (tx, memoNo) => {
    const created = await tx.approvalMemo.create({ data: {
      memoNo, financialYear: fy, branchId, partyType: b.partyType, partyId: b.partyId, partyName, date, remarks: text(b.remarks, 500), createdById: user.id,
      taxable: paiseToString(sum('taxable')), tax: paiseToString(sum('tax')), total: paiseToString(sum('taxable') + sum('tax')),
      lines: { create: lines.map((l) => ({ pieceId: l.pieceId || null, barcode: l.barcode || null, modelId: l.modelId || null, productId: l.productId, qty: l.qty,
        grossWt: milliToString(l.gross), stoneWt: milliToString(l.stone), netWt: milliToString(l.net), rate: paiseToString(l.rate), gstRate: String(l.gstRate),
        taxable: paiseToString(l.taxable), tax: paiseToString(l.tax), total: paiseToString(l.taxable + l.tax), sortOrder: l.sortOrder })) },
    } });
    if (pieceIds.length) {
      const moved = await tx.stockPiece.updateMany({ where: { id: { in: pieceIds }, status: 'IN_STOCK', branchId }, data: { status: 'ON_APPROVAL' } });
      if (moved.count !== pieceIds.length) bad('Some pieces were just moved or sold by someone else; refresh and try again');
    }
    const need = new Map();
    for (const l of lines.filter((x) => x.productId)) {
      const x = need.get(l.productId) || { qty: 0, gross: 0, net: 0, name: l.name };
      x.qty += l.qty; x.gross += l.gross; x.net += l.net; need.set(l.productId, x);
    }
    for (const [productId, x] of need) {
      const bal = await looseBalance(tx, productId, branchId);
      if (x.gross > bal.gross || x.net > bal.net || x.qty > bal.qty) bad(`${x.name}: only ${g(bal.gross).toFixed(3)} g gross / ${bal.qty} pcs in stock at this branch`);
    }
    for (const l of lines.filter((x) => x.productId)) await tx.looseStockMovement.create({ data: move(l.productId, branchId, -1, l, 'APPROVAL_ISSUE', created.id) });
    return created;
  });
  return getMemo(memo.id);
}

const remaining = (l) => {
  const qty = l.qty - l.returnedQty - l.soldQty;
  return { qty, gross: mg(l.grossWt) - mg(l.returnedGrossWt) - mg(l.soldGrossWt), net: mg(l.netWt) - mg(l.returnedNetWt) - mg(l.soldNetWt) };
};

async function memosOut(rows) {
  const ls = rows.flatMap((m) => m.lines);
  const n = await names({ branches: rows.map((m) => m.branchId), products: ls.map((l) => l.productId), models: ls.map((l) => l.modelId), users: rows.map((m) => m.createdById) });
  const R = (d) => rupees(dbToPaise(d));
  return rows.map((m) => ({
    id: m.id, memoNo: m.memoNo, date: iso(m.date), status: m.status, cancelReason: m.cancelReason, branchId: m.branchId, branch: n.branch.get(m.branchId) || '—',
    partyType: m.partyType, partyId: m.partyId, partyName: m.partyName, remarks: m.remarks, createdBy: n.user.get(m.createdById) || null,
    taxable: R(m.taxable), tax: R(m.tax), total: R(m.total),
    lines: m.lines.sort((a, b) => a.sortOrder - b.sortOrder).map((l) => {
      const left = remaining(l);
      return { id: l.id, pieceId: l.pieceId, barcode: l.barcode, productId: l.productId, item: l.productId ? n.product.get(l.productId)?.name || '—' : n.model.get(l.modelId)?.name || '—',
        qty: l.qty, grossWt: g(mg(l.grossWt)), stoneWt: g(mg(l.stoneWt)), netWt: g(mg(l.netWt)), rate: R(l.rate), gstRate: Number(l.gstRate), taxable: R(l.taxable), tax: R(l.tax), total: R(l.total),
        returnedQty: l.returnedQty, soldQty: l.soldQty, pendingQty: left.qty, pendingGrossWt: g(left.gross), pendingNetWt: g(left.net) };
    }),
    items: m.lines.length, pendingItems: m.lines.filter((l) => remaining(l).qty > 0).length,
    grossWt: g(m.lines.reduce((s, l) => s + mg(l.grossWt), 0)), createdAt: m.createdAt,
  }));
}

export async function getMemo(id) {
  const m = await prisma.approvalMemo.findUnique({ where: { id }, include: { lines: true } });
  if (!m) notFound('Memo not found');
  return (await memosOut([m]))[0];
}

/** Query: { partyType?, partyId?, branchId?, status?, open? ('true' = OPEN or PARTIAL), search?, page? } */
export async function listMemos(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  if (q.partyType) and.push({ partyType: q.partyType });
  if (q.partyId) and.push({ partyId: q.partyId });
  if (q.branchId) and.push({ branchId: q.branchId });
  if (q.open === 'true') and.push({ status: { in: ['OPEN', 'PARTIAL'] } });
  else if (q.status) and.push({ status: q.status });
  const s = String(q.search || '').trim();
  if (s) and.push({ OR: [{ memoNo: { contains: s, mode: 'insensitive' } }, { partyName: { contains: s, mode: 'insensitive' } }, { lines: { some: { barcode: { contains: s, mode: 'insensitive' } } } }] });
  const where = and.length ? { AND: and } : {};
  const [total, rows, all, open] = await Promise.all([
    prisma.approvalMemo.count({ where }),
    prisma.approvalMemo.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take, include: { lines: true } }),
    prisma.approvalMemo.count(),
    prisma.approvalMemo.count({ where: { status: { in: ['OPEN', 'PARTIAL'] } } }),
  ]);
  return { data: await memosOut(rows), total, all, open, page, pages: Math.max(1, Math.ceil(total / take)) };
}

/** Only while nothing has come back or been sold: pieces and loose stock return to the branch */
export async function cancelMemo(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason for cancelling');
  const m = await prisma.approvalMemo.findUnique({ where: { id }, include: { lines: true } });
  if (!m) notFound('Memo not found');
  if (m.status !== 'OPEN') bad('Only memos with nothing received back can be cancelled');
  await prisma.$transaction(async (tx) => {
    const upd = await tx.approvalMemo.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'CANCELLED', cancelReason: why } });
    if (!upd.count) bad('This memo was just changed by someone else');
    const pieceIds = m.lines.filter((l) => l.pieceId).map((l) => l.pieceId);
    if (pieceIds.length) await tx.stockPiece.updateMany({ where: { id: { in: pieceIds }, status: 'ON_APPROVAL' }, data: { status: 'IN_STOCK' } });
    for (const l of m.lines.filter((x) => x.productId)) {
      await tx.looseStockMovement.create({ data: move(l.productId, m.branchId, 1, { qty: l.qty, gross: mg(l.grossWt), stone: mg(l.stoneWt), net: mg(l.netWt) }, 'APPROVAL_CANCEL', id) });
    }
  });
  return getMemo(id);
}

// ── Receipts ─────────────────────────────────────────────

/**
 * Body: { branchId, partyType, partyId, date?, remarks?, lines: [{ memoLineId, action: RETURN | SOLD, qty?, grossWt?, netWt? }] }
 * Pieces come back whole; loose lines can come back in part.
 */
export async function createReceipt(user, b) {
  const date = day(b.date, 'Receipt date');
  const branchId = await checkBranch(b.branchId);
  const partyName = await party(b.partyType, b.partyId);
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && l.memoLineId);
  if (!raw.length) bad('Select at least one memo item');
  const ids = raw.map((l) => l.memoLineId);
  if (new Set(ids).size !== ids.length) bad('The same memo item is selected twice');
  const memoLines = await prisma.approvalMemoLine.findMany({ where: { id: { in: ids } }, include: { memo: { select: { id: true, memoNo: true, status: true, partyType: true, partyId: true, branchId: true, date: true } } } });
  const byId = new Map(memoLines.map((l) => [l.id, l]));
  const lines = raw.map((r, i) => {
    const row = `Line ${i + 1}`;
    const l = byId.get(r.memoLineId);
    if (!l) bad(`${row}: memo item not found`);
    if (!['OPEN', 'PARTIAL'].includes(l.memo.status)) bad(`${row}: memo ${l.memo.memoNo} is ${l.memo.status.toLowerCase()}`);
    if (l.memo.partyType !== b.partyType || l.memo.partyId !== b.partyId) bad(`${row}: memo ${l.memo.memoNo} is for a different party`);
    if (l.memo.branchId !== branchId) bad(`${row}: memo ${l.memo.memoNo} is from a different branch`);
    if (date < l.memo.date) bad(`${row}: the receipt date is before memo ${l.memo.memoNo}`);
    if (!['RETURN', 'SOLD'].includes(r.action)) bad(`${row}: choose return or sold`);
    const left = remaining(l);
    if (left.qty <= 0) bad(`${row}: nothing left on this memo item`);
    let qty, gross, net;
    if (l.pieceId) { qty = 1; gross = left.gross; net = left.net; }
    else {
      qty = Number(r.qty ?? left.qty);
      if (!Number.isInteger(qty) || qty < 0 || qty > left.qty) bad(`${row}: quantity must be a whole number up to ${left.qty}`);
      gross = r.grossWt === undefined || r.grossWt === '' ? left.gross : toMilli(r.grossWt, `${row} gross weight`);
      net = r.netWt === undefined || r.netWt === '' ? left.net : toMilli(r.netWt, `${row} net weight`);
      if (gross > left.gross || net > left.net) bad(`${row}: only ${g(left.gross).toFixed(3)} g gross / ${g(left.net).toFixed(3)} g net is still out`);
      if (net > gross) bad(`${row}: net weight cannot be more than gross weight`);
      if (gross <= 0 && qty <= 0) bad(`${row}: enter what came back`);
    }
    return { l, action: r.action, qty, gross, net };
  });
  const fy = financialYear(date);
  const receipt = await withNumber('approvalReceipt', 'receiptNo', 'AR', fy, async (tx, receiptNo) => {
    const created = await tx.approvalReceipt.create({ data: {
      receiptNo, financialYear: fy, branchId, partyType: b.partyType, partyId: b.partyId, partyName, date, remarks: text(b.remarks, 500), createdById: user.id,
      lines: { create: lines.map((x) => ({ memoLineId: x.l.id, action: x.action, qty: x.qty, grossWt: milliToString(x.gross), netWt: milliToString(x.net) })) },
    } });
    for (const x of lines) {
      const ret = x.action === 'RETURN';
      // Optimistic check: the counters must still be what we read, so two receipts cannot both take the same item
      const upd = await tx.approvalMemoLine.updateMany({
        where: { id: x.l.id, returnedQty: x.l.returnedQty, soldQty: x.l.soldQty, returnedGrossWt: x.l.returnedGrossWt, soldGrossWt: x.l.soldGrossWt },
        data: ret
          ? { returnedQty: { increment: x.qty }, returnedGrossWt: { increment: milliToString(x.gross) }, returnedNetWt: { increment: milliToString(x.net) } }
          : { soldQty: { increment: x.qty }, soldGrossWt: { increment: milliToString(x.gross) }, soldNetWt: { increment: milliToString(x.net) } },
      });
      if (!upd.count) bad('Someone else just received this memo; refresh and try again');
      if (x.l.pieceId) {
        const p = await tx.stockPiece.updateMany({ where: { id: x.l.pieceId, status: 'ON_APPROVAL' }, data: { status: ret ? 'IN_STOCK' : 'SOLD' } });
        if (!p.count) bad(`${x.l.barcode} is no longer on approval`);
      } else if (ret) {
        await tx.looseStockMovement.create({ data: move(x.l.productId, branchId, 1, { qty: x.qty, gross: x.gross, stone: Math.max(0, x.gross - x.net), net: x.net }, 'APPROVAL_RETURN', created.id) });
      }
    }
    // Memo status from what is still out
    for (const memoId of [...new Set(lines.map((x) => x.l.memo.id))]) {
      const all = await tx.approvalMemoLine.findMany({ where: { memoId } });
      const open = all.some((l) => remaining(l).qty > 0 || remaining(l).gross > 0);
      await tx.approvalMemo.update({ where: { id: memoId }, data: { status: open ? 'PARTIAL' : 'CLOSED' } });
    }
    return created;
  });
  return getReceipt(receipt.id);
}

export async function getReceipt(id) {
  const r = await prisma.approvalReceipt.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Receipt not found');
  return (await receiptsOut([r]))[0];
}

async function receiptsOut(rows) {
  const memoLines = await prisma.approvalMemoLine.findMany({ where: { id: { in: rows.flatMap((r) => r.lines.map((l) => l.memoLineId)) } }, include: { memo: { select: { memoNo: true } } } });
  const ml = new Map(memoLines.map((l) => [l.id, l]));
  const n = await names({ branches: rows.map((r) => r.branchId), products: memoLines.map((l) => l.productId), models: memoLines.map((l) => l.modelId), users: rows.map((r) => r.createdById) });
  return rows.map((r) => ({
    id: r.id, receiptNo: r.receiptNo, date: iso(r.date), branch: n.branch.get(r.branchId) || '—', partyType: r.partyType, partyName: r.partyName, remarks: r.remarks,
    createdBy: n.user.get(r.createdById) || null, createdAt: r.createdAt,
    lines: r.lines.map((l) => {
      const m = ml.get(l.memoLineId);
      return { id: l.id, action: l.action, qty: l.qty, grossWt: g(mg(l.grossWt)), netWt: g(mg(l.netWt)), memoNo: m?.memo.memoNo || '—', barcode: m?.barcode || null,
        item: m?.productId ? n.product.get(m.productId)?.name || '—' : n.model.get(m?.modelId)?.name || '—' };
    }),
    returned: r.lines.filter((l) => l.action === 'RETURN').length, sold: r.lines.filter((l) => l.action === 'SOLD').length,
  }));
}

/** Query: { partyType?, partyId?, page? } */
export async function listReceipts(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const where = { ...(q.partyType && { partyType: q.partyType }), ...(q.partyId && { partyId: q.partyId }) };
  const [total, rows] = await Promise.all([
    prisma.approvalReceipt.count({ where }),
    prisma.approvalReceipt.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take, include: { lines: true } }),
  ]);
  return { data: await receiptsOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}
