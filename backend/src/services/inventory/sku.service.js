import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, mulDivRound } from '../finance/money.js';
import { financialYear } from '../finance/finance.service.js';
import { withNumber, todayIST } from './stock.service.js';
import { hallmarkOutstanding } from './hallmark.service.js';

/**
 * Inventory → Tools: SKU enquiry, price check, activity history, generation (tagging), reversal, alteration and tag weights.
 * Barcoded stock is StockPiece (weights in grams as Float); work is done in milligrams / paise integers.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => Math.round(m) / 1000;
const P = (rupees) => Math.round(Number(rupees || 0) * 100); // Float rupees → paise
const R = (paise) => paise / 100;
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const W = (d) => g(mg(d)); // Decimal grams → grams, rounded to the milligram
const BARCODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,39}$/;
const GST_BP = 300; // 3% GST on jewellery

const PIECE = {
  id: true, barcode: true, branchId: true, status: true, grossWeight: true, netWeight: true, stoneWeight: true, tagWeight: true, tagVerifiedAt: true, tagVerifiedById: true,
  huid: true, certificateNo: true, labId: true, hmCharge: true, stoneValue: true, cost: true, sourceBillLineId: true, createdAt: true, createdById: true, modelId: true,
  model: { select: { id: true, name: true, designCode: true, categoryId: true, purityId: true, supplierId: true, productIds: true, mcMode: true, mcPercent: true, mcPerGram: true,
    pieceRate: true, mrpRate: true, mcTouchRates: true, stones: true } },
};

async function lookups(pieces) {
  const u = (a) => [...new Set(a.filter(Boolean))];
  const masterIds = u(pieces.flatMap((p) => [p.model?.categoryId, p.model?.purityId, p.model?.supplierId, p.labId]));
  const productIds = u(pieces.flatMap((p) => p.model?.productIds || []));
  const lineIds = u(pieces.map((p) => p.sourceBillLineId));
  const [masters, branches, users, products, lines] = await Promise.all([
    masterIds.length ? prisma.productMaster.findMany({ where: { id: { in: masterIds } }, select: { id: true, name: true, code: true } }) : [],
    prisma.branch.findMany({ where: { id: { in: u(pieces.map((p) => p.branchId)) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: u(pieces.flatMap((p) => [p.createdById, p.tagVerifiedById])) } }, select: { id: true, name: true } }),
    productIds.length ? prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, defaultTagWeight: true, minTagWeight: true, maxTagWeight: true } }) : [],
    lineIds.length ? prisma.purchaseBillLine.findMany({ where: { id: { in: lineIds } }, select: { id: true, bill: { select: { billNo: true, invoiceNo: true } } } }) : [],
  ]);
  return { master: new Map(masters.map((x) => [x.id, x])), branch: new Map(branches.map((x) => [x.id, x.name])), user: new Map(users.map((x) => [x.id, x.name])),
    product: new Map(products.map((x) => [x.id, x])), line: new Map(lines.map((x) => [x.id, x.bill])) };
}
function pieceOut(p, n) {
  const m = p.model || {};
  const product = (m.productIds || []).map((id) => n.product.get(id)).find(Boolean);
  const bill = n.line.get(p.sourceBillLineId);
  const days = Math.floor((Date.now() - new Date(p.createdAt).getTime()) / 86400000);
  return {
    id: p.id, barcode: p.barcode, status: p.status, branchId: p.branchId, branch: n.branch.get(p.branchId) || '—',
    modelId: p.modelId, model: m.name || '—', designCode: m.designCode || null, product: product?.name || null,
    category: n.master.get(m.categoryId)?.name || null, purity: n.master.get(m.purityId)?.name || null, purityId: m.purityId || null,
    supplier: n.master.get(m.supplierId)?.name || null, lab: n.master.get(p.labId)?.name || null,
    grossWt: p.grossWeight ?? null, netWt: p.netWeight ?? p.grossWeight ?? null, stoneWt: p.stoneWeight ?? null, tagWt: p.tagWeight ?? null,
    tagVerified: !!p.tagVerifiedAt, tagVerifiedAt: p.tagVerifiedAt, tagVerifiedBy: n.user.get(p.tagVerifiedById) || null,
    huid: p.huid || null, certificateNo: p.certificateNo || null, hmCharge: p.hmCharge ?? null, stoneValue: p.stoneValue ?? null,
    purchaseBillNo: bill?.billNo || null, purchaseInvoiceNo: bill?.invoiceNo || null,
    createdBy: n.user.get(p.createdById) || null, createdAt: p.createdAt, ageDays: days,
    defaultTagWeight: product?.defaultTagWeight ?? null, minTagWeight: product?.minTagWeight ?? null, maxTagWeight: product?.maxTagWeight ?? null,
  };
}
async function piecesOut(rows) { const n = await lookups(rows); return rows.map((r) => pieceOut(r, n)); }
async function pieceByBarcode(barcode) {
  const code = text(barcode, 40)?.toUpperCase();
  if (!code) bad('Scan or enter a barcode');
  const p = await prisma.stockPiece.findUnique({ where: { barcode: code }, select: PIECE });
  if (!p) notFound(`Barcode ${code} not found`);
  return p;
}
const log = (tx, user, p, action, details, toStatus) => tx.stockActivity.create({ data: {
  pieceId: p.id, barcode: p.barcode, action, fromStatus: p.status, toStatus: toStatus || p.status, details: details || undefined, userId: user.id,
} });

// ── SKU Enquiry ──────────────────────────────────────────

const DAY = (s, end) => { const d = new Date(`${s}T00:00:00.000+05:30`); if (Number.isNaN(d.getTime())) bad('Dates must be YYYY-MM-DD'); return end ? new Date(d.getTime() + 86400000) : d; };

/** Filter for pieces from the enquiry query */
async function pieceWhere(q) {
  const and = [];
  if (q.from) and.push({ createdAt: { gte: DAY(q.from) } });
  if (q.to) and.push({ createdAt: { lt: DAY(q.to, true) } });
  if (q.status) and.push({ status: q.status });
  if (q.branchId) and.push({ branchId: q.branchId });
  const model = {};
  if (q.supplierId) model.supplierId = q.supplierId;
  if (q.categoryId) model.categoryId = q.categoryId;
  if (q.purityId) model.purityId = q.purityId;
  if (q.productId) model.productIds = { has: q.productId };
  if (Object.keys(model).length) and.push({ model });
  if (q.modelId) and.push({ modelId: q.modelId });
  if (q.minWt) and.push({ grossWeight: { gte: Number(q.minWt) } });
  if (q.maxWt) and.push({ grossWeight: { lte: Number(q.maxWt) } });
  const cert = text(q.cert, 40);
  if (cert) and.push({ OR: [{ certificateNo: { contains: cert, mode: 'insensitive' } }, { huid: { contains: cert, mode: 'insensitive' } }] });
  const s = text(q.search, 40);
  if (s) and.push({ OR: [{ barcode: { contains: s, mode: 'insensitive' } }, { model: { designCode: { contains: s, mode: 'insensitive' } } }, { model: { name: { contains: s, mode: 'insensitive' } } }] });
  const inv = text(q.invoiceNo, 40);
  if (inv) {
    const lines = await prisma.purchaseBillLine.findMany({ where: { bill: { OR: [{ invoiceNo: { contains: inv, mode: 'insensitive' } }, { billNo: { contains: inv, mode: 'insensitive' } }] } }, select: { id: true }, take: 2000 });
    and.push({ sourceBillLineId: { in: lines.map((l) => l.id) } });
  }
  const os = text(q.onlineNo, 40);
  if (os) {
    const lines = await prisma.stockTransferLine.findMany({ where: { transfer: { channel: 'ONLINE', transferNo: { contains: os, mode: 'insensitive' } } }, select: { pieceId: true }, take: 5000 });
    and.push({ id: { in: lines.map((l) => l.pieceId).filter(Boolean) } });
  }
  return and.length ? { AND: and } : {};
}

/** Query: see pieceWhere, plus page, limit (export: up to 5000) */
export async function enquiry(q = {}) {
  const take = Math.min(q.export === 'true' ? 5000 : 100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const where = await pieceWhere(q);
  const [total, sums, rows, all] = await Promise.all([
    prisma.stockPiece.count({ where }),
    prisma.stockPiece.aggregate({ where, _sum: { grossWeight: true, netWeight: true, stoneWeight: true } }),
    prisma.stockPiece.findMany({ where, select: PIECE, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.stockPiece.count(),
  ]);
  return {
    data: await piecesOut(rows), total, all, page, pages: Math.max(1, Math.ceil(total / take)),
    totals: { count: total, grossWt: g(mg(sums._sum.grossWeight)), netWt: g(mg(sums._sum.netWeight)), stoneWt: g(mg(sums._sum.stoneWeight)) },
  };
}

/** Dropdown data for the enquiry filters */
export async function enquiryFilters() {
  const [suppliers, categories, purities, products, models, invoices, online] = await Promise.all([
    prisma.productMaster.findMany({ where: { type: 'SUPPLIER' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.productMaster.findMany({ where: { type: 'CATEGORY' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.productMaster.findMany({ where: { type: 'PURITY' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.product.findMany({ where: { nonBarcode: false }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 1000 }),
    prisma.designModel.findMany({ select: { id: true, name: true, designCode: true }, orderBy: { designCode: 'asc' }, take: 2000 }),
    prisma.purchaseBill.findMany({ where: { direction: 'PURCHASE', status: 'POSTED' }, select: { billNo: true, invoiceNo: true }, orderBy: { createdAt: 'desc' }, take: 300 }),
    prisma.stockTransfer.findMany({ where: { channel: 'ONLINE', status: 'RECEIVED' }, select: { transferNo: true }, orderBy: { createdAt: 'desc' }, take: 300 }),
  ]);
  return { suppliers, categories, purities, products, models, invoices, onlineReceipts: online.map((o) => o.transferNo) };
}

// ── Metal rates and SKU Price Check ──────────────────────

export async function listRates() {
  const [purities, rates] = await Promise.all([
    prisma.productMaster.findMany({ where: { type: 'PURITY', isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.metalRate.findMany(),
  ]);
  const by = new Map(rates.map((r) => [r.purityId, r]));
  return purities.map((p) => ({ purityId: p.id, purity: p.name, ratePerGram: by.has(p.id) ? Number(by.get(p.id).ratePerGram) : null, updatedAt: by.get(p.id)?.updatedAt || null }));
}
/** Body: { rates: [{ purityId, ratePerGram }] } */
export async function saveRates(user, b) {
  const items = Array.isArray(b?.rates) ? b.rates : [];
  if (!items.length) bad('Enter at least one rate');
  const ids = items.map((r) => r.purityId);
  const found = await prisma.productMaster.count({ where: { id: { in: ids }, type: 'PURITY' } });
  if (found !== new Set(ids).size) bad('One of the purities was not found');
  await prisma.$transaction(items.map((r) => {
    const rate = toPaise(r.ratePerGram, 'Rate');
    if (rate <= 0) bad('Rates must be more than 0');
    return prisma.metalRate.upsert({ where: { purityId: r.purityId }, create: { purityId: r.purityId, ratePerGram: paiseToString(rate), updatedById: user.id }, update: { ratePerGram: paiseToString(rate), updatedById: user.id } });
  }));
  return listRates();
}

/**
 * Price of a piece. Metal = net × rate of its purity; making from the model (MANUAL: % of metal + per gram + per piece,
 * TOUCH_WISE: the row for the purity); stone = the piece's stone charge, else the model's stones (weight × rate per ct);
 * taxable = metal + making + stone + hallmark; GST 3%. A model with an MRP is sold at that MRP (GST inclusive).
 */
export function priceOf(piece, ratePaise) {
  const m = piece.model || {};
  const net = mg(piece.netWeight ?? piece.grossWeight);
  const metal = mulDivRound(ratePaise || 0, net, 1000);
  let mc = { mcPercent: m.mcPercent, mcPerGram: m.mcPerGram, pieceRate: m.pieceRate };
  if (m.mcMode === 'TOUCH_WISE' && Array.isArray(m.mcTouchRates)) mc = m.mcTouchRates.find((r) => r.purityId === m.purityId) || mc;
  const making = mulDivRound(metal, Math.round(Number(mc.mcPercent || 0) * 100), 10000) + mulDivRound(P(mc.mcPerGram), net, 1000) + P(mc.pieceRate);
  const stones = Array.isArray(m.stones) ? m.stones : [];
  const stone = piece.stoneValue !== null && piece.stoneValue !== undefined ? P(piece.stoneValue)
    : stones.reduce((s, x) => s + mulDivRound(P(x.ratePerCt), mg(x.weight), 1000), 0);
  const hm = P(piece.hmCharge);
  const makingSpec = m.mcMode === 'TOUCH_WISE' ? 'Touch-wise' : [mc.mcPercent ? `${mc.mcPercent}%` : null, mc.mcPerGram ? `₹${mc.mcPerGram}/g` : null, mc.pieceRate ? `₹${mc.pieceRate}/pc` : null].filter(Boolean).join(' + ') || 'None';
  if (m.mrpRate) {
    const mrp = P(m.mrpRate);
    const taxable = mulDivRound(mrp, 10000, 10000 + GST_BP);
    return { mrp: true, metal: 0, making: 0, stone: 0, hm: 0, taxable, gst: mrp - taxable, total: mrp, makingSpec: 'MRP' };
  }
  const taxable = metal + making + stone + hm;
  const gst = mulDivRound(taxable, GST_BP, 10000);
  return { mrp: false, metal, making, stone, hm, taxable, gst, total: taxable + gst, makingSpec };
}

export async function priceCheck(barcode) {
  const p = await pieceByBarcode(barcode);
  const rate = p.model?.purityId ? await prisma.metalRate.findUnique({ where: { purityId: p.model.purityId } }) : null;
  const ratePaise = rate ? Math.round(Number(rate.ratePerGram) * 100) : 0;
  const pr = priceOf(p, ratePaise);
  const [out] = await piecesOut([p]);
  return { ...out, ratePerGram: R(ratePaise), rateMissing: !rate && !pr.mrp, makingSpec: pr.makingSpec, mrp: pr.mrp,
    metalValue: R(pr.metal), making: R(pr.making), stone: R(pr.stone), hm: R(pr.hm), taxable: R(pr.taxable), gst: R(pr.gst), total: R(pr.total) };
}

// ── SKU Activity history ─────────────────────────────────

/**
 * Events per barcode, newest first: created (stock receipt / SKU generation), transfers sent / received, approval issues,
 * purchase returns, and the Tools events (alteration, tag weight, reversal).
 * Query: { from?, to?, barcode?, action?, status? (current piece status), userId?, page? }
 */
export async function activity(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const range = { ...(q.from && { gte: DAY(q.from) }), ...(q.to && { lt: DAY(q.to, true) }) };
  const dated = (field) => (q.from || q.to ? { [field]: range } : {});
  const code = text(q.barcode, 40)?.toUpperCase();
  const want = (a) => !q.action || q.action === a;
  const CAP = 1000;
  let pieceFilter = {};
  if (code || q.status) {
    const ps = await prisma.stockPiece.findMany({ where: { ...(code && { barcode: { contains: code, mode: 'insensitive' } }), ...(q.status && { status: q.status }) }, select: { id: true }, take: 5000 });
    pieceFilter = { pieceId: { in: ps.map((p) => p.id) } };
  }
  const byUser = (field) => (q.userId ? { [field]: q.userId } : {});
  const jobs = [];
  if (want('CREATED')) {
    jobs.push(prisma.stockPiece.findMany({ where: { ...dated('createdAt'), ...(pieceFilter.pieceId && { id: pieceFilter.pieceId }), ...byUser('createdById') },
      select: { id: true, barcode: true, createdAt: true, createdById: true, sourceBillLineId: true, receiptId: true, grossWeight: true }, orderBy: { createdAt: 'desc' }, take: CAP })
      .then((rows) => rows.map((p) => ({ at: p.createdAt, pieceId: p.id, barcode: p.barcode, action: 'CREATED', userId: p.createdById, toStatus: 'IN_STOCK',
        note: p.sourceBillLineId ? 'Tagged from a purchase bill (SKU Generation)' : p.receiptId ? 'Stock receipt' : 'Added in Model Master', grossWt: p.grossWeight }))));
  }
  if (want('TRANSFER_SENT') || want('TRANSFER_RECEIVED')) {
    jobs.push(prisma.stockTransferLine.findMany({ where: { ...pieceFilter, transfer: { ...dated('createdAt'), ...byUser('sentById') } },
      select: { pieceId: true, barcode: true, transfer: { select: { transferNo: true, channel: true, status: true, createdAt: true, receivedAt: true, sentById: true, receivedById: true } } }, take: CAP })
      .then((rows) => rows.flatMap((l) => [
        want('TRANSFER_SENT') && { at: l.transfer.createdAt, pieceId: l.pieceId, barcode: l.barcode, action: 'TRANSFER_SENT', userId: l.transfer.sentById, toStatus: 'IN_TRANSIT', note: `${l.transfer.channel === 'ONLINE' ? 'Online sale' : 'Stock transfer'} ${l.transfer.transferNo}` },
        want('TRANSFER_RECEIVED') && l.transfer.receivedAt && { at: l.transfer.receivedAt, pieceId: l.pieceId, barcode: l.barcode, action: 'TRANSFER_RECEIVED', userId: l.transfer.receivedById, toStatus: 'IN_STOCK', note: `Received on ${l.transfer.transferNo}` },
      ].filter(Boolean))));
  }
  if (want('APPROVAL_ISSUED')) {
    jobs.push(prisma.approvalMemoLine.findMany({ where: { pieceId: { not: null }, ...pieceFilter, memo: { ...dated('createdAt'), ...byUser('createdById') } },
      select: { pieceId: true, barcode: true, memo: { select: { memoNo: true, partyName: true, createdAt: true, createdById: true } } }, take: CAP })
      .then((rows) => rows.map((l) => ({ at: l.memo.createdAt, pieceId: l.pieceId, barcode: l.barcode, action: 'APPROVAL_ISSUED', userId: l.memo.createdById, toStatus: 'ON_APPROVAL', note: `${l.memo.memoNo} to ${l.memo.partyName}` }))));
  }
  if (want('PURCHASE_RETURN')) {
    jobs.push(prisma.purchaseBillLine.findMany({ where: { pieceId: { not: null }, ...pieceFilter, bill: { direction: 'RETURN', ...dated('createdAt'), ...byUser('createdById') } },
      select: { pieceId: true, barcode: true, bill: { select: { billNo: true, createdAt: true, createdById: true } } }, take: CAP })
      .then((rows) => rows.map((l) => ({ at: l.bill.createdAt, pieceId: l.pieceId, barcode: l.barcode, action: 'PURCHASE_RETURN', userId: l.bill.createdById, toStatus: 'RETURNED', note: `Returned to supplier on ${l.bill.billNo}` }))));
  }
  const TOOL_ACTIONS = ['ALTERED', 'TAG_WEIGHT', 'TAG_WEIGHT_CLEARED', 'REVERSED', 'HALLMARK_ISSUED', 'HALLMARK_RECEIVED', 'DESIGN_CHANGED'];
  if (!q.action || TOOL_ACTIONS.includes(q.action)) {
    jobs.push(prisma.stockActivity.findMany({ where: { ...dated('createdAt'), ...pieceFilter, ...byUser('userId'), ...(q.action && { action: q.action }) }, orderBy: { createdAt: 'desc' }, take: CAP })
      .then((rows) => rows.map((a) => ({ at: a.createdAt, pieceId: a.pieceId, barcode: a.barcode, action: a.action, userId: a.userId, fromStatus: a.fromStatus, toStatus: a.toStatus, note: a.details?.note || null, details: a.details }))));
  }
  const all = (await Promise.all(jobs)).flat().sort((a, b) => new Date(b.at) - new Date(a.at));
  const rows = all.slice((page - 1) * take, page * take);
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId).filter(Boolean))] } }, select: { id: true, name: true } });
  const un = new Map(users.map((u) => [u.id, u.name]));
  return { data: rows.map((r, i) => ({ ...r, id: `${r.pieceId}-${r.action}-${+new Date(r.at)}-${i}`, user: un.get(r.userId) || null })), total: all.length, page, pages: Math.max(1, Math.ceil(all.length / take)), capped: all.length >= CAP };
}

// ── SKU Generation (tagging purchase lines) ──────────────

/** Posted purchases that still have barcoded lines left to tag */
export async function taggableBills(q = {}) {
  const bills = await prisma.purchaseBill.findMany({
    where: { direction: 'PURCHASE', status: 'POSTED', ...(q.branchId && { branchId: q.branchId }) },
    select: { id: true, billNo: true, invoiceNo: true, date: true, branchId: true, supplierId: true, lines: { select: { id: true, productId: true, qty: true, grossWt: true } } },
    orderBy: { createdAt: 'desc' }, take: 200,
  });
  const productIds = [...new Set(bills.flatMap((b) => b.lines.map((l) => l.productId)).filter(Boolean))];
  const products = await prisma.product.findMany({ where: { id: { in: productIds }, nonBarcode: false }, select: { id: true } });
  const barcoded = new Set(products.map((p) => p.id));
  const lineIds = bills.flatMap((b) => b.lines.filter((l) => barcoded.has(l.productId)).map((l) => l.id));
  const tagged = lineIds.length ? await prisma.stockPiece.groupBy({ by: ['sourceBillLineId'], where: { sourceBillLineId: { in: lineIds } }, _count: { _all: true } }) : [];
  const count = new Map(tagged.map((t) => [t.sourceBillLineId, t._count._all]));
  const suppliers = await prisma.productMaster.findMany({ where: { id: { in: [...new Set(bills.map((b) => b.supplierId))] } }, select: { id: true, name: true } });
  const sn = new Map(suppliers.map((s) => [s.id, s.name]));
  return bills.map((b) => {
    const ls = b.lines.filter((l) => barcoded.has(l.productId));
    return { id: b.id, billNo: b.billNo, invoiceNo: b.invoiceNo, date: iso(b.date), branchId: b.branchId, supplier: sn.get(b.supplierId) || '—', lines: ls.length, pendingLines: ls.filter((l) => (count.get(l.id) || 0) < l.qty).length };
  }).filter((b) => b.pendingLines > 0);
}

/** Lines of a bill with what is left to tag */
export async function billLines(billId) {
  const bill = await prisma.purchaseBill.findUnique({ where: { id: billId }, include: { lines: true } });
  if (!bill) notFound('Purchase bill not found');
  const products = await prisma.product.findMany({ where: { id: { in: bill.lines.map((l) => l.productId).filter(Boolean) } },
    select: { id: true, name: true, code: true, nonBarcode: true, categoryId: true, defaultTagWeight: true } });
  const pm = new Map(products.map((p) => [p.id, p]));
  const lines = bill.lines.filter((l) => pm.get(l.productId) && !pm.get(l.productId).nonBarcode);
  const tagged = lines.length ? await prisma.stockPiece.groupBy({ by: ['sourceBillLineId'], where: { sourceBillLineId: { in: lines.map((l) => l.id) } }, _count: { _all: true }, _sum: { grossWeight: true, stoneWeight: true, netWeight: true } }) : [];
  const tm = new Map(tagged.map((t) => [t.sourceBillLineId, t]));
  const atHallmark = await hallmarkOutstanding(prisma, lines.map((l) => l.id)); // untagged weight out at hallmarking centres
  const masters = await prisma.productMaster.findMany({ where: { id: { in: [...new Set(lines.flatMap((l) => [l.purityId, pm.get(l.productId)?.categoryId]).filter(Boolean))] } }, select: { id: true, name: true } });
  const mn = new Map(masters.map((m) => [m.id, m.name]));
  return {
    id: bill.id, billNo: bill.billNo, invoiceNo: bill.invoiceNo, branchId: bill.branchId,
    lines: lines.sort((a, b) => a.sortOrder - b.sortOrder).map((l) => {
      const t = tm.get(l.id);
      const p = pm.get(l.productId);
      const usedGross = mg(t?._sum.grossWeight), usedNet = mg(t?._sum.netWeight);
      return { id: l.id, productId: l.productId, product: p.name, productCode: p.code, category: mn.get(p.categoryId) || null, categoryId: p.categoryId, purity: mn.get(l.purityId) || null, purityId: l.purityId,
        qty: l.qty, grossWt: W(l.grossWt), stoneWt: W(l.stoneWt), otherWt: W(l.otherWt), netWt: W(l.netWt), defaultTagWeight: p.defaultTagWeight ?? null,
        taggedQty: t?._count._all || 0, balQty: l.qty - (t?._count._all || 0), balGross: g(Math.max(0, mg(l.grossWt) - usedGross - (atHallmark.get(l.id) || 0))), balNet: g(mg(l.netWt) - usedNet),
        atHallmarkGross: g(atHallmark.get(l.id) || 0) };
    }),
  };
}

/** Next free barcodes for a prefix: PREFIX + 5-digit number */
export async function nextBarcodes(prefix, count = 1) {
  const pre = text(prefix, 12)?.toUpperCase() || 'SKU';
  if (!/^[A-Z0-9]{1,12}$/.test(pre)) bad('The barcode prefix can use letters and digits only');
  const n = Math.min(200, Math.max(1, +count || 1));
  const rows = await prisma.stockPiece.findMany({ where: { barcode: { startsWith: pre } }, select: { barcode: true } });
  const max = rows.reduce((m, r) => { const rest = r.barcode.slice(pre.length); return /^\d+$/.test(rest) ? Math.max(m, Number(rest)) : m; }, 0);
  return { prefix: pre, barcodes: Array.from({ length: n }, (_, i) => `${pre}${String(max + 1 + i).padStart(5, '0')}`) };
}

/**
 * Body: { billLineId, pieces: [{ modelId, barcode, grossWt, stoneWt?, netWt?, tagWeight?, hmCharge?, stoneValue?, labId?, certificateNo?, huid? }] }.
 * Creates IN_STOCK pieces at the bill's branch. The pieces may not exceed the line's quantity or gross weight.
 */
export async function generatePieces(user, b) {
  const line = await prisma.purchaseBillLine.findUnique({ where: { id: b.billLineId || '' }, include: { bill: { select: { id: true, status: true, direction: true, branchId: true, billNo: true } } } });
  if (!line) notFound('Purchase line not found');
  if (line.bill.status !== 'POSTED' || line.bill.direction !== 'PURCHASE') bad('Only lines of a posted purchase can be tagged');
  const product = await prisma.product.findUnique({ where: { id: line.productId || '' }, select: { nonBarcode: true, minTagWeight: true, maxTagWeight: true } });
  if (!product || product.nonBarcode) bad('This line is a non-barcode product; it is already in loose stock');
  const raw = Array.isArray(b.pieces) ? b.pieces : [];
  if (!raw.length) bad('Generate at least one piece');
  if (raw.length > 200) bad('At most 200 pieces at a time');
  const models = await prisma.designModel.findMany({ where: { id: { in: [...new Set(raw.map((x) => x.modelId).filter(Boolean))] } }, select: { id: true, isActive: true, designCode: true } });
  const mm = new Map(models.map((m) => [m.id, m]));
  const seen = new Set();
  const lineGross = mg(line.grossWt), lineTaxable = Math.round(Number(line.taxable) * 100);
  const pieces = raw.map((x, i) => {
    const row = `Piece ${i + 1}`;
    const m = mm.get(x.modelId);
    if (!m) bad(`${row}: choose the design (model)`);
    if (!m.isActive) bad(`${row}: design ${m.designCode} is inactive`);
    const barcode = text(x.barcode, 40)?.toUpperCase();
    if (!barcode || !BARCODE_RE.test(barcode)) bad(`${row}: barcode must be 3 to 40 letters, digits, - or _`);
    if (seen.has(barcode)) bad(`${row}: barcode ${barcode} is used twice`);
    seen.add(barcode);
    const gross = toMilli(x.grossWt, `${row} gross weight`);
    if (gross <= 0) bad(`${row}: enter the gross weight`);
    const stone = toMilli(x.stoneWt ?? 0, `${row} stone weight`);
    const net = x.netWt === undefined || x.netWt === '' || x.netWt === null ? gross - stone : toMilli(x.netWt, `${row} net weight`);
    if (net <= 0 || net > gross) bad(`${row}: net weight must be more than 0 and not more than gross`);
    const tag = x.tagWeight === undefined || x.tagWeight === '' || x.tagWeight === null ? null : toMilli(x.tagWeight, `${row} tag weight`);
    if (tag !== null && ((product.minTagWeight && tag < mg(product.minTagWeight)) || (product.maxTagWeight && tag > mg(product.maxTagWeight)))) {
      bad(`${row}: tag weight must be between ${product.minTagWeight ?? 0} g and ${product.maxTagWeight ?? '—'} g for this product`);
    }
    const huid = text(x.huid, 6)?.toUpperCase() || null;
    if (huid && !/^[A-Z0-9]{6}$/.test(huid)) bad(`${row}: HUID must be 6 letters or digits`);
    return { modelId: m.id, barcode, gross, stone, net, tag, huid, hm: toPaise(x.hmCharge ?? 0, `${row} hallmark charge`), stoneValue: x.stoneValue === '' || x.stoneValue == null ? null : toPaise(x.stoneValue, `${row} stone charge`),
      labId: x.labId || null, certificateNo: text(x.certificateNo, 40) };
  });
  const taken = await prisma.stockPiece.findMany({ where: { barcode: { in: [...seen] } }, select: { barcode: true } });
  if (taken.length) bad(`Barcode ${taken.map((t) => t.barcode).join(', ')} already exists`);
  const created = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`tag:${line.id}`}))`;
    const used = await tx.stockPiece.aggregate({ where: { sourceBillLineId: line.id }, _count: { _all: true }, _sum: { grossWeight: true } });
    const usedQty = used._count._all, usedGross = mg(used._sum.grossWeight) + ((await hallmarkOutstanding(tx, [line.id])).get(line.id) || 0);
    const addGross = pieces.reduce((s, x) => s + x.gross, 0);
    if (usedQty + pieces.length > line.qty) bad(`This line has ${line.qty - usedQty} piece(s) left to tag`);
    if (usedGross + addGross > lineGross) bad(`This line has ${g(lineGross - usedGross).toFixed(3)} g gross left to tag; these pieces weigh ${g(addGross).toFixed(3)} g`);
    const out = [];
    for (const x of pieces) {
      out.push(await tx.stockPiece.create({ data: {
        modelId: x.modelId, barcode: x.barcode, branchId: line.bill.branchId, grossWeight: g(x.gross), netWeight: g(x.net), stoneWeight: g(x.stone),
        tagWeight: x.tag === null ? null : g(x.tag), tagVerifiedAt: x.tag === null ? null : new Date(), tagVerifiedById: x.tag === null ? null : user.id,
        huid: x.huid, hmCharge: R(x.hm), stoneValue: x.stoneValue === null ? null : R(x.stoneValue), labId: x.labId, certificateNo: x.certificateNo,
        cost: lineGross ? R(mulDivRound(lineTaxable, x.gross, lineGross)) : null, sourceBillLineId: line.id, status: 'IN_STOCK', createdById: user.id,
        note: `Tagged from ${line.bill.billNo}`,
      }, select: { id: true } }));
    }
    return out;
  });
  const rows = await prisma.stockPiece.findMany({ where: { id: { in: created.map((c) => c.id) } }, select: PIECE });
  return { pieces: await piecesOut(rows), lines: (await billLines(line.bill.id)).lines };
}

// ── Loose stock helpers ──────────────────────────────────

async function looseBalance(tx, productId, branchId) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`loose:${productId}:${branchId}`}))`;
  const s = (await tx.looseStockMovement.aggregate({ where: { productId, branchId }, _sum: { qty: true, grossWt: true, netWt: true } }))._sum;
  return { qty: s.qty || 0, gross: mg(s.grossWt), net: mg(s.netWt) };
}
async function looseProduct(productId) {
  if (!productId) bad('Choose the non-barcode (bulk) product');
  const p = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, name: true, nonBarcode: true } });
  if (!p) bad('Product not found');
  if (!p.nonBarcode) bad(`${p.name} is a barcoded product. Choose a non-barcode (bulk) product.`);
  return p;
}
export async function bulkProducts(q = {}) {
  const products = await prisma.product.findMany({ where: { nonBarcode: true }, select: { id: true, name: true, code: true }, orderBy: { name: 'asc' } });
  const sums = q.branchId ? await prisma.looseStockMovement.groupBy({ by: ['productId'], where: { branchId: q.branchId }, _sum: { qty: true, grossWt: true, netWt: true } }) : [];
  const sm = new Map(sums.map((s) => [s.productId, s._sum]));
  return products.map((p) => ({ ...p, qty: sm.get(p.id)?.qty || 0, grossWt: W(sm.get(p.id)?.grossWt), netWt: W(sm.get(p.id)?.netWt) }));
}

// ── SKU Reverse ──────────────────────────────────────────

export async function getPiece(barcode) { const [p] = await piecesOut([await pieceByBarcode(barcode)]); return p; }

/** Body: { barcode, mode RETURN_TO_STOCK | OLD_GOLD, productId? (RETURN_TO_STOCK), touch? (OLD_GOLD), reason } */
export async function reversePiece(user, b) {
  const p = await pieceByBarcode(b.barcode);
  if (p.status !== 'IN_STOCK') bad(`${p.barcode} is ${p.status.replace('_', ' ').toLowerCase()}; only pieces in stock can be reversed`);
  if (!p.branchId) bad('This piece has no branch');
  if (!['RETURN_TO_STOCK', 'OLD_GOLD'].includes(b.mode)) bad('Choose return to stock or convert to old gold');
  const reason = text(b.reason, 300);
  if (!reason || reason.length < 3) bad('Enter a reason');
  const gross = mg(p.grossWeight), net = mg(p.netWeight ?? p.grossWeight), stone = Math.max(0, gross - net);
  if (gross <= 0) bad('This piece has no gross weight recorded');
  let product = null, touch = null, pure = null;
  if (b.mode === 'RETURN_TO_STOCK') product = await looseProduct(b.productId);
  else {
    touch = toMilli(b.touch, 'Touch');
    if (touch <= 0 || touch > 100000) bad('Touch must be more than 0 and at most 100');
    pure = mulDivRound(net, touch, 100000);
  }
  const date = new Date(`${todayIST()}T00:00:00.000Z`);
  const fy = financialYear(date);
  const rev = await withNumber('stockReversal', 'reversalNo', 'SRV', fy, async (tx, reversalNo) => {
    const upd = await tx.stockPiece.updateMany({ where: { id: p.id, status: 'IN_STOCK' }, data: { status: 'REVERSED' } });
    if (!upd.count) bad('This piece was just changed by someone else; scan it again');
    const r = await tx.stockReversal.create({ data: {
      reversalNo, financialYear: fy, pieceId: p.id, barcode: p.barcode, branchId: p.branchId, mode: b.mode, productId: product?.id || null,
      grossWt: milliToString(gross), netWt: milliToString(net), touch: touch === null ? null : milliToString(touch), pureWt: pure === null ? null : milliToString(pure), reason, createdById: user.id,
    } });
    if (product) {
      await tx.looseStockMovement.create({ data: { productId: product.id, branchId: p.branchId, qty: 1, grossWt: milliToString(gross), stoneWt: milliToString(stone), netWt: milliToString(net), sourceType: 'SKU_REVERSAL', sourceId: r.id } });
    } else {
      await tx.metalMovement.create({ data: { branchId: p.branchId, metal: 'OLD_GOLD', grossWt: milliToString(gross), netWt: milliToString(net), pureWt: milliToString(pure), sourceType: 'SKU_REVERSAL', sourceId: r.id } });
    }
    await log(tx, user, p, 'REVERSED', { note: `${reversalNo}: ${product ? `back to ${product.name}` : `old gold scrap at ${g(touch)}%`} · ${reason}`, reversalNo }, 'REVERSED');
    return r;
  });
  return rev;
}

export async function listReversals(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const code = text(q.barcode, 40);
  const where = { ...(q.from || q.to ? { createdAt: { ...(q.from && { gte: DAY(q.from) }), ...(q.to && { lt: DAY(q.to, true) }) } } : {}), ...(code && { barcode: { contains: code, mode: 'insensitive' } }) };
  const [total, rows, sums] = await Promise.all([
    prisma.stockReversal.count({ where }),
    prisma.stockReversal.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.stockReversal.groupBy({ by: ['mode'], where, _sum: { grossWt: true }, _count: { _all: true } }),
  ]);
  const [pieces, products, users] = await Promise.all([
    prisma.stockPiece.findMany({ where: { id: { in: rows.map((r) => r.pieceId) } }, select: { id: true, model: { select: { name: true } } } }),
    prisma.product.findMany({ where: { id: { in: rows.map((r) => r.productId).filter(Boolean) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: rows.map((r) => r.createdById).filter(Boolean) } }, select: { id: true, name: true } }),
  ]);
  const pn = new Map(pieces.map((x) => [x.id, x.model?.name])), prn = new Map(products.map((x) => [x.id, x.name])), un = new Map(users.map((x) => [x.id, x.name]));
  const sum = (mode) => sums.find((s) => s.mode === mode);
  return {
    data: rows.map((r) => ({ id: r.id, reversalNo: r.reversalNo, barcode: r.barcode, product: pn.get(r.pieceId) || '—', mode: r.mode, target: r.productId ? prn.get(r.productId) || '—' : 'Old gold',
      grossWt: W(r.grossWt), netWt: W(r.netWt), touch: r.touch === null ? null : W(r.touch), pureWt: r.pureWt === null ? null : W(r.pureWt), reason: r.reason, operator: un.get(r.createdById) || null, createdAt: r.createdAt })),
    total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { count: total, returnedGross: W(sum('RETURN_TO_STOCK')?._sum.grossWt), oldGoldGross: W(sum('OLD_GOLD')?._sum.grossWt) },
  };
}

// ── SKU Alteration (weight transfer with bulk stock) ─────

/**
 * Body: { barcode, grossWt, stoneWt, productId, reason }. The difference in gross / stone weight moves to or from the
 * branch's loose stock of the chosen non-barcode product: adding weight to the piece takes it from bulk stock.
 */
export async function alterPiece(user, b) {
  const p = await pieceByBarcode(b.barcode);
  if (p.status !== 'IN_STOCK') bad(`${p.barcode} is ${p.status.replace('_', ' ').toLowerCase()}; only pieces in stock can be altered`);
  if (!p.branchId) bad('This piece has no branch');
  const reason = text(b.reason, 300);
  if (!reason || reason.length < 3) bad('Enter a reason');
  const product = await looseProduct(b.productId);
  const oldGross = mg(p.grossWeight), oldStone = mg(p.stoneWeight ?? Math.max(0, (p.grossWeight || 0) - (p.netWeight ?? p.grossWeight ?? 0)));
  const gross = toMilli(b.grossWt, 'New gross weight'), stone = toMilli(b.stoneWt ?? 0, 'New stone weight');
  if (gross <= 0) bad('Enter the new gross weight');
  if (stone >= gross) bad('Stone weight must be less than gross weight');
  const dGross = gross - oldGross, dStone = stone - oldStone, dNet = (gross - stone) - (oldGross - oldStone);
  if (!dGross && !dStone) bad('The weights are unchanged');
  const res = await prisma.$transaction(async (tx) => {
    const fresh = await tx.stockPiece.findUnique({ where: { id: p.id }, select: { grossWeight: true, stoneWeight: true, status: true } });
    if (fresh.status !== 'IN_STOCK' || mg(fresh.grossWeight) !== oldGross) bad('This piece was just changed by someone else; scan it again');
    if (dGross > 0 || dNet > 0) {
      const bal = await looseBalance(tx, product.id, p.branchId);
      if (Math.max(dGross, 0) > bal.gross || Math.max(dNet, 0) > bal.net) bad(`${product.name}: only ${g(bal.gross).toFixed(3)} g gross / ${g(bal.net).toFixed(3)} g net in bulk stock at this branch`);
    } else await looseBalance(tx, product.id, p.branchId);
    const a = await log(tx, user, p, 'ALTERED', {
      note: `${g(oldGross).toFixed(3)} → ${g(gross).toFixed(3)} g gross, stone ${g(oldStone).toFixed(3)} → ${g(stone).toFixed(3)} g · ${dGross > 0 ? 'from' : 'to'} ${product.name} · ${reason}`,
      oldGross: g(oldGross), newGross: g(gross), oldStone: g(oldStone), newStone: g(stone), productId: product.id, reason,
    });
    // The bulk product moves opposite to the piece
    await tx.looseStockMovement.create({ data: { productId: product.id, branchId: p.branchId, qty: 0, grossWt: milliToString(-dGross), stoneWt: milliToString(-dStone), netWt: milliToString(-dNet), sourceType: 'SKU_ALTERATION', sourceId: a.id } });
    await tx.stockPiece.update({ where: { id: p.id }, data: { grossWeight: g(gross), stoneWeight: g(stone), netWeight: g(gross - stone) } });
    return a;
  });
  return { activityId: res.id, piece: await getPiece(p.barcode) };
}

// ── Tag weight settings ──────────────────────────────────

/** Query: { tab: pending | verified, categoryId?, productId?, branchId?, from?, to?, search?, page? } */
export async function tagWeights(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const base = await pieceWhere({ categoryId: q.categoryId, productId: q.productId, branchId: q.branchId, from: q.from, to: q.to, search: q.search });
  const scope = { AND: [...(base.AND || []), { status: 'IN_STOCK' }] };
  const pendingW = { AND: [...scope.AND, { tagVerifiedAt: null }] };
  const verifiedW = { AND: [...scope.AND, { tagVerifiedAt: { not: null } }] };
  const where = q.tab === 'verified' ? verifiedW : pendingW;
  const [pending, verified, pSum, vSum, rows] = await Promise.all([
    prisma.stockPiece.count({ where: pendingW }), prisma.stockPiece.count({ where: verifiedW }),
    prisma.stockPiece.aggregate({ where: pendingW, _sum: { grossWeight: true } }),
    prisma.stockPiece.aggregate({ where: verifiedW, _sum: { grossWeight: true, tagWeight: true } }),
    prisma.stockPiece.findMany({ where, select: PIECE, orderBy: q.tab === 'verified' ? { tagVerifiedAt: 'desc' } : { createdAt: 'asc' }, skip: (page - 1) * take, take }),
  ]);
  return {
    data: await piecesOut(rows), page, pages: Math.max(1, Math.ceil((q.tab === 'verified' ? verified : pending) / take)),
    counts: { pending, verified, pendingGross: g(mg(pSum._sum.grossWeight)), verifiedGross: g(mg(vSum._sum.grossWeight) + mg(vSum._sum.tagWeight)) },
  };
}

/** Body: { tagWeight } in grams; null / '' clears the assignment */
export async function setTagWeight(user, id, b) {
  const p = await prisma.stockPiece.findUnique({ where: { id }, select: PIECE });
  if (!p) notFound('Piece not found');
  if (p.status !== 'IN_STOCK') bad('Only pieces in stock can have their tag weight changed');
  const clear = b?.tagWeight === null || b?.tagWeight === '' || b?.tagWeight === undefined;
  let tag = null;
  if (!clear) {
    tag = toMilli(b.tagWeight, 'Tag weight');
    if (tag > 50000) bad('Tag weight must be at most 50 g');
    const [out] = await piecesOut([p]);
    if ((out.minTagWeight && tag < mg(out.minTagWeight)) || (out.maxTagWeight && tag > mg(out.maxTagWeight))) bad(`Tag weight must be between ${out.minTagWeight ?? 0} g and ${out.maxTagWeight ?? '—'} g for ${out.product}`);
  }
  await prisma.$transaction(async (tx) => {
    await tx.stockPiece.update({ where: { id }, data: clear ? { tagWeight: null, tagVerifiedAt: null, tagVerifiedById: null } : { tagWeight: g(tag), tagVerifiedAt: new Date(), tagVerifiedById: user.id } });
    await log(tx, user, p, clear ? 'TAG_WEIGHT_CLEARED' : 'TAG_WEIGHT', { note: clear ? `Tag weight ${p.tagWeight ?? '—'} g cleared` : `Tag weight ${p.tagWeight ?? '—'} → ${g(tag).toFixed(3)} g` });
  });
  return getPiece(p.barcode);
}

// ── SKU Design Code Alteration (Master → Products & Items) ──

/** Query: { barcode?, modelId?, categoryId?, productId?, pieceRate?, mcPerGram?, mcPercent?, mrp?, minWt?, maxWt?, page? }. Model pricing filters match exactly. */
export async function designSearch(q = {}) {
  const take = Math.min(200, Math.max(1, +q.limit || 100));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  const code = text(q.barcode, 40);
  if (code) and.push({ barcode: { contains: code, mode: 'insensitive' } });
  if (q.modelId) and.push({ modelId: q.modelId });
  const model = {};
  if (q.categoryId) model.categoryId = q.categoryId;
  if (q.productId) model.productIds = { has: q.productId };
  for (const [k, f] of [['pieceRate', 'pieceRate'], ['mcPerGram', 'mcPerGram'], ['mcPercent', 'mcPercent'], ['mrp', 'mrpRate']]) {
    if (q[k] !== undefined && q[k] !== '') { const v = Number(q[k]); if (!Number.isFinite(v)) bad('Pricing filters must be numbers'); model[f] = v; }
  }
  if (Object.keys(model).length) and.push({ model });
  if (q.minWt) and.push({ grossWeight: { gte: Number(q.minWt) } });
  if (q.maxWt) and.push({ grossWeight: { lte: Number(q.maxWt) } });
  if (!and.length) bad('Enter at least one filter');
  const where = { AND: and };
  const [total, rows] = await Promise.all([
    prisma.stockPiece.count({ where }),
    prisma.stockPiece.findMany({ where, select: PIECE, orderBy: { barcode: 'asc' }, skip: (page - 1) * take, take }),
  ]);
  const out = await piecesOut(rows);
  return { data: out.map((p, i) => ({ ...p, mcPercent: rows[i].model?.mcPercent ?? null, mcPerGram: rows[i].model?.mcPerGram ?? null, pieceRate: rows[i].model?.pieceRate ?? null, mrp: rows[i].model?.mrpRate ?? null })),
    total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

/** Body: { pieceIds: [], modelId, reason? }. Moves in-stock pieces to another design; each change is logged. */
export async function changeDesign(user, b) {
  const ids = [...new Set(Array.isArray(b.pieceIds) ? b.pieceIds.filter(Boolean) : [])];
  if (!ids.length) bad('Select at least one SKU');
  if (ids.length > 500) bad('At most 500 SKUs at a time');
  const target = await prisma.designModel.findUnique({ where: { id: b.modelId || '' }, select: { id: true, designCode: true, name: true, isActive: true } });
  if (!target) bad('Choose the target design');
  if (!target.isActive) bad(`Design ${target.designCode} is inactive`);
  const pieces = await prisma.stockPiece.findMany({ where: { id: { in: ids } }, select: { id: true, barcode: true, status: true, modelId: true, model: { select: { designCode: true } } } });
  if (pieces.length !== ids.length) bad('Some SKUs were not found');
  const blocked = pieces.find((p) => p.status !== 'IN_STOCK');
  if (blocked) bad(`${blocked.barcode} is ${blocked.status.replace('_', ' ').toLowerCase()}; only SKUs in stock can change design`);
  const moving = pieces.filter((p) => p.modelId !== target.id);
  if (!moving.length) bad(`The selected SKUs are already on ${target.designCode}`);
  const reason = text(b.reason, 300);
  await prisma.$transaction(async (tx) => {
    const upd = await tx.stockPiece.updateMany({ where: { id: { in: moving.map((p) => p.id) }, status: 'IN_STOCK' }, data: { modelId: target.id } });
    if (upd.count !== moving.length) bad('Some SKUs were just changed by someone else; search again');
    for (const p of moving) {
      await tx.stockActivity.create({ data: { pieceId: p.id, barcode: p.barcode, action: 'DESIGN_CHANGED', fromStatus: 'IN_STOCK', toStatus: 'IN_STOCK', userId: user.id,
        details: { note: `Design ${p.model?.designCode || '—'} → ${target.designCode}${reason ? ` · ${reason}` : ''}`, from: p.model?.designCode || null, to: target.designCode } } });
    }
  });
  return { updated: moving.length, skipped: pieces.length - moving.length, target: { designCode: target.designCode, name: target.name } };
}

export const ACTIONS = ['CREATED', 'TRANSFER_SENT', 'TRANSFER_RECEIVED', 'APPROVAL_ISSUED', 'PURCHASE_RETURN', 'ALTERED', 'TAG_WEIGHT', 'TAG_WEIGHT_CLEARED', 'REVERSED', 'HALLMARK_ISSUED', 'HALLMARK_RECEIVED', 'DESIGN_CHANGED'];
