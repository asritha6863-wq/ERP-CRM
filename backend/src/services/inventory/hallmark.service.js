import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise } from '../finance/money.js';
import { financialYear } from '../finance/finance.service.js';
import { withNumber, checkBranch, todayIST } from './stock.service.js';

/**
 * Inventory → Hallmarking. An issue voucher (HMI/) sends items to an assaying & hallmarking centre (a supplier):
 * tagged pieces go ON_HALLMARK; untagged weight from a barcoded purchase line is reserved so it cannot be tagged meanwhile.
 * Receipts (HMR/) bring items back with HUIDs, the weight after hallmarking and the hallmark charge per piece.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => Math.round(m) / 1000;
const W = (d) => g(mg(d));
const R = (d) => dbToPaise(d) / 100;
const HUID_RE = /^[A-Z0-9]{6}$/;
const OPEN = ['ISSUED', 'PARTIAL'];
const day = (v, label, { future = false } = {}) => {
  const s = v || todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) bad(`${label} must be a date`);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  if (!future && iso(d) > todayIST()) bad(`${label} cannot be in the future`);
  return d;
};
const lineDone = (l) => l.receivedPieces >= l.pieces;

/** Gross weight of a purchase line still out at hallmarking centres (mg) */
export async function hallmarkOutstanding(db, billLineIds) {
  const ids = [...new Set(billLineIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const lines = await db.hallmarkIssueLine.findMany({ where: { billLineId: { in: ids }, issue: { status: { in: OPEN } } }, select: { billLineId: true, pieces: true, receivedPieces: true, grossWt: true, receivedGross: true } });
  const out = new Map();
  for (const l of lines) if (!lineDone(l)) out.set(l.billLineId, (out.get(l.billLineId) || 0) + Math.max(0, mg(l.grossWt) - mg(l.receivedGross)));
  return out;
}

/** Untagged barcoded purchase lines at a branch with the weight free to send: line gross − tagged − already at hallmarking */
export async function availableLines(q = {}) {
  const where = { direction: 'PURCHASE', status: 'POSTED', ...(q.branchId && { branchId: q.branchId }), ...(q.billId && { id: q.billId }) };
  const bills = await prisma.purchaseBill.findMany({ where, select: { id: true, billNo: true, invoiceNo: true, lines: { select: { id: true, productId: true, purityId: true, qty: true, grossWt: true, stoneWt: true, netWt: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  const all = bills.flatMap((b) => b.lines.map((l) => ({ ...l, bill: b })));
  const products = await prisma.product.findMany({ where: { id: { in: [...new Set(all.map((l) => l.productId).filter(Boolean))] }, nonBarcode: false }, select: { id: true, name: true, categoryId: true } });
  const pm = new Map(products.map((p) => [p.id, p]));
  const lines = all.filter((l) => pm.has(l.productId));
  const [tagged, out, masters] = await Promise.all([
    lines.length ? prisma.stockPiece.groupBy({ by: ['sourceBillLineId'], where: { sourceBillLineId: { in: lines.map((l) => l.id) } }, _count: { _all: true }, _sum: { grossWeight: true } }) : [],
    hallmarkOutstanding(prisma, lines.map((l) => l.id)),
    prisma.productMaster.findMany({ where: { id: { in: [...new Set(lines.flatMap((l) => [l.purityId, pm.get(l.productId).categoryId]).filter(Boolean))] } }, select: { id: true, name: true } }),
  ]);
  const tm = new Map(tagged.map((t) => [t.sourceBillLineId, t])), mn = new Map(masters.map((m) => [m.id, m.name]));
  return lines.map((l) => {
    const p = pm.get(l.productId), t = tm.get(l.id);
    const free = mg(l.grossWt) - mg(t?._sum.grossWeight) - (out.get(l.id) || 0);
    return { id: l.id, billId: l.bill.id, billNo: l.bill.billNo, invoiceNo: l.bill.invoiceNo, productId: p.id, product: p.name, categoryId: p.categoryId, category: mn.get(p.categoryId) || null,
      purityId: l.purityId, purity: mn.get(l.purityId) || null, qty: l.qty, freeQty: l.qty - (t?._count._all || 0), grossWt: W(l.grossWt), stoneWt: W(l.stoneWt), netWt: W(l.netWt), freeGross: g(Math.max(0, free)) };
  }).filter((l) => l.freeGross > 0 && l.freeQty > 0);
}

// ── Issue ────────────────────────────────────────────────

async function center(id) {
  if (!id) bad('Choose the hallmark centre');
  const s = await prisma.productMaster.findFirst({ where: { id, type: 'SUPPLIER' }, select: { id: true, name: true, isActive: true } });
  if (!s) bad('Hallmark centre not found');
  if (!s.isActive) bad(`${s.name} is inactive`);
  return s;
}

/** Body: { branchId, centerId, date?, expectedDate?, remarks?, lines: [{ pieceId, purityId? } | { billLineId, purityId?, categoryId?, productId?, pieces, grossWt, stoneWt?, netWt? }] } */
export async function createIssue(user, b) {
  const date = day(b.date, 'Issue date');
  const expectedDate = b.expectedDate ? day(b.expectedDate, 'Expected return', { future: true }) : null;
  if (expectedDate && expectedDate < date) bad('The expected return cannot be before the issue date');
  const branchId = await checkBranch(b.branchId);
  const c = await center(b.centerId);
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && (l.pieceId || l.billLineId));
  if (!raw.length) bad('Add at least one item');
  if (raw.length > 500) bad('At most 500 lines');
  const pieceIds = raw.map((l) => l.pieceId).filter(Boolean);
  if (new Set(pieceIds).size !== pieceIds.length) bad('The same piece is on the voucher twice');
  const [pieces, avail] = await Promise.all([
    pieceIds.length ? prisma.stockPiece.findMany({ where: { id: { in: pieceIds } }, select: { id: true, barcode: true, status: true, branchId: true, grossWeight: true, netWeight: true, stoneWeight: true, modelId: true, model: { select: { categoryId: true, purityId: true, productIds: true } } } }) : [],
    raw.some((l) => l.billLineId) ? availableLines({ branchId }) : [],
  ]);
  const pm = new Map(pieces.map((p) => [p.id, p])), am = new Map(avail.map((l) => [l.id, { ...l, usedGross: 0, usedQty: 0 }]));
  const lines = raw.map((l, i) => {
    const row = `Line ${i + 1}`;
    if (l.pieceId) {
      const p = pm.get(l.pieceId);
      if (!p) bad(`${row}: piece not found`);
      if (p.status !== 'IN_STOCK' || p.branchId !== branchId) bad(`${row}: ${p.barcode} is not in stock at this branch`);
      const gross = mg(p.grossWeight), net = mg(p.netWeight ?? p.grossWeight);
      return { pieceId: p.id, barcode: p.barcode, billLineId: null, productId: p.model?.productIds?.[0] || null, categoryId: p.model?.categoryId || null, purityId: l.purityId || p.model?.purityId || null,
        pieces: 1, gross, stone: Math.max(0, gross - net), net, sortOrder: i };
    }
    const a = am.get(l.billLineId);
    if (!a) bad(`${row}: that purchase line has nothing left to send at this branch`);
    const pcs = Number(l.pieces ?? 1);
    if (!Number.isInteger(pcs) || pcs < 1) bad(`${row}: pieces must be a whole number of 1 or more`);
    const gross = toMilli(l.grossWt, `${row} gross weight`);
    if (gross <= 0) bad(`${row}: enter the gross weight`);
    const stone = toMilli(l.stoneWt ?? 0, `${row} stone weight`);
    const net = l.netWt === undefined || l.netWt === '' || l.netWt === null ? gross - stone : toMilli(l.netWt, `${row} net weight`);
    if (net <= 0 || net > gross) bad(`${row}: net weight must be more than 0 and not more than gross`);
    a.usedGross += gross; a.usedQty += pcs;
    if (a.usedGross > mg(a.freeGross)) bad(`${row}: ${a.product} on ${a.billNo} has only ${a.freeGross.toFixed(3)} g free to send`);
    if (a.usedQty > a.freeQty) bad(`${row}: ${a.product} on ${a.billNo} has only ${a.freeQty} piece(s) left`);
    return { pieceId: null, barcode: null, billLineId: a.id, productId: a.productId, categoryId: l.categoryId || a.categoryId, purityId: l.purityId || a.purityId, pieces: pcs, gross, stone: gross - net, net, sortOrder: i };
  });
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const fy = financialYear(date);
  const issue = await withNumber('hallmarkIssue', 'issueNo', 'HMI', fy, async (tx, issueNo) => {
    // Untagged weight: re-check under a lock so two vouchers cannot send the same weight
    for (const id of [...new Set(lines.map((l) => l.billLineId).filter(Boolean))]) await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`tag:${id}`}))`;
    if (lines.some((l) => l.billLineId)) {
      const fresh = new Map((await availableLines({ branchId })).map((l) => [l.id, l]));
      for (const [id, a] of am) if (a.usedGross && (!fresh.get(id) || a.usedGross > mg(fresh.get(id).freeGross))) bad(`${a.product} on ${a.billNo} was just sent or tagged by someone else; refresh and try again`);
    }
    const created = await tx.hallmarkIssue.create({ data: {
      issueNo, financialYear: fy, branchId, centerId: c.id, date, expectedDate, remarks: text(b.remarks, 500), createdById: user.id,
      pieces: sum('pieces'), grossWt: milliToString(sum('gross')), netWt: milliToString(sum('net')),
      lines: { create: lines.map((l) => ({ pieceId: l.pieceId, barcode: l.barcode, billLineId: l.billLineId, productId: l.productId, categoryId: l.categoryId, purityId: l.purityId,
        pieces: l.pieces, grossWt: milliToString(l.gross), stoneWt: milliToString(l.stone), netWt: milliToString(l.net), sortOrder: l.sortOrder })) },
    } });
    if (pieceIds.length) {
      const moved = await tx.stockPiece.updateMany({ where: { id: { in: pieceIds }, status: 'IN_STOCK', branchId }, data: { status: 'ON_HALLMARK' } });
      if (moved.count !== pieceIds.length) bad('Some pieces were just moved or sold by someone else; refresh and try again');
      for (const l of lines.filter((x) => x.pieceId)) {
        await tx.stockActivity.create({ data: { pieceId: l.pieceId, barcode: l.barcode, action: 'HALLMARK_ISSUED', fromStatus: 'IN_STOCK', toStatus: 'ON_HALLMARK', details: { note: `${issueNo} to ${c.name}` }, userId: user.id } });
      }
    }
    return created;
  });
  return getIssue(issue.id);
}

/** Only while nothing has come back: pieces return to stock */
export async function cancelIssue(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  const issue = await prisma.hallmarkIssue.findUnique({ where: { id }, include: { lines: true } });
  if (!issue) notFound('Voucher not found');
  if (issue.status !== 'ISSUED') bad(issue.status === 'CANCELLED' ? 'This voucher is already cancelled' : 'Items have been received on this voucher, so it cannot be cancelled');
  await prisma.$transaction(async (tx) => {
    const upd = await tx.hallmarkIssue.updateMany({ where: { id, status: 'ISSUED' }, data: { status: 'CANCELLED', cancelReason: why } });
    if (!upd.count) bad('This voucher was just changed by someone else');
    const ids = issue.lines.map((l) => l.pieceId).filter(Boolean);
    if (ids.length) {
      const back = await tx.stockPiece.updateMany({ where: { id: { in: ids }, status: 'ON_HALLMARK' }, data: { status: 'IN_STOCK' } });
      if (back.count !== ids.length) bad('Some pieces on this voucher have changed since; it cannot be cancelled');
      for (const l of issue.lines.filter((x) => x.pieceId)) await tx.stockActivity.create({ data: { pieceId: l.pieceId, barcode: l.barcode, action: 'HALLMARK_RECEIVED', fromStatus: 'ON_HALLMARK', toStatus: 'IN_STOCK', details: { note: `${issue.issueNo} cancelled: ${why}` }, userId: user.id } });
    }
  });
  return getIssue(id);
}

async function issuesOut(rows) {
  const ls = rows.flatMap((r) => r.lines || []);
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const [masters, branches, users, products, billLines] = await Promise.all([
    prisma.productMaster.findMany({ where: { id: { in: ids([...rows.map((r) => r.centerId), ...ls.flatMap((l) => [l.categoryId, l.purityId])]) } }, select: { id: true, name: true } }),
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: ids(rows.map((r) => r.createdById)) } }, select: { id: true, name: true } }),
    prisma.product.findMany({ where: { id: { in: ids(ls.map((l) => l.productId)) } }, select: { id: true, name: true } }),
    prisma.purchaseBillLine.findMany({ where: { id: { in: ids(ls.map((l) => l.billLineId)) } }, select: { id: true, bill: { select: { billNo: true, invoiceNo: true } } } }),
  ]);
  const [mn, bn, un, pn] = [masters, branches, users, products].map((a) => new Map(a.map((x) => [x.id, x.name])));
  const bl = new Map(billLines.map((x) => [x.id, x.bill]));
  const centerState = new Map((await prisma.supplierProfile.findMany({ where: { supplierId: { in: ids(rows.map((r) => r.centerId)) } }, select: { supplierId: true, state: true } })).map((p) => [p.supplierId, p.state]));
  return rows.map((r) => {
    const lines = (r.lines || []).sort((a, b) => a.sortOrder - b.sortOrder).map((l) => ({
      id: l.id, pieceId: l.pieceId, barcode: l.barcode, billLineId: l.billLineId, billNo: bl.get(l.billLineId)?.billNo || null, invoiceNo: bl.get(l.billLineId)?.invoiceNo || null,
      product: pn.get(l.productId) || null, category: mn.get(l.categoryId) || null, purity: mn.get(l.purityId) || null,
      pieces: l.pieces, grossWt: W(l.grossWt), stoneWt: W(l.stoneWt), netWt: W(l.netWt),
      receivedPieces: l.receivedPieces, rejectedPieces: l.rejectedPieces, receivedGross: W(l.receivedGross), receivedNet: W(l.receivedNet), pendingPieces: Math.max(0, l.pieces - l.receivedPieces),
    }));
    return {
      id: r.id, issueNo: r.issueNo, date: iso(r.date), expectedDate: iso(r.expectedDate), status: r.status, cancelReason: r.cancelReason, remarks: r.remarks,
      branchId: r.branchId, branch: bn.get(r.branchId) || '—', centerId: r.centerId, center: mn.get(r.centerId) || '—', centerState: centerState.get(r.centerId) || null,
      pieces: r.pieces, grossWt: W(r.grossWt), netWt: W(r.netWt), createdBy: un.get(r.createdById) || null, createdAt: r.createdAt,
      overdue: OPEN.includes(r.status) && r.expectedDate && iso(r.expectedDate) < todayIST(),
      receivedPieces: lines.reduce((s, l) => s + l.receivedPieces, 0), lines,
    };
  });
}
export async function getIssue(id) {
  const r = await prisma.hallmarkIssue.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Voucher not found');
  return (await issuesOut([r]))[0];
}
/** Query: { status?, open? ('true'), centerId?, branchId?, search?, page? } → with register summary */
export async function listIssues(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 40);
  const base = { ...(q.branchId && { branchId: q.branchId }), ...(q.centerId && { centerId: q.centerId }) };
  const where = { ...base, ...(q.open === 'true' ? { status: { in: OPEN } } : q.status && { status: q.status }),
    ...(s && { OR: [{ issueNo: { contains: s, mode: 'insensitive' } }, { lines: { some: { barcode: { contains: s, mode: 'insensitive' } } } }] }) };
  const [total, rows, grouped, net] = await Promise.all([
    prisma.hallmarkIssue.count({ where }),
    prisma.hallmarkIssue.findMany({ where, include: { lines: true }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.hallmarkIssue.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    prisma.hallmarkIssue.aggregate({ where: { ...base, status: { not: 'CANCELLED' } }, _sum: { netWt: true } }),
  ]);
  const count = (st) => grouped.filter((x) => st.includes(x.status)).reduce((a, x) => a + x._count._all, 0);
  return {
    data: await issuesOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { total: count(['ISSUED', 'PARTIAL', 'COMPLETED']), pending: count(OPEN), completed: count(['COMPLETED']), cancelled: count(['CANCELLED']), netWt: W(net._sum.netWt) },
  };
}

// ── Receipt ──────────────────────────────────────────────

/** Body: { issueId, date?, remarks?, lines: [{ issueLineId, pieces, rejectedPieces?, grossWt, netWt?, huids?: [], chargePerPiece? }] } */
export async function createReceipt(user, b) {
  const issue = await prisma.hallmarkIssue.findUnique({ where: { id: b.issueId || '' }, include: { lines: true } });
  if (!issue) notFound('Issue voucher not found');
  if (!OPEN.includes(issue.status)) bad(`This voucher is ${issue.status.toLowerCase()}`);
  const date = day(b.date, 'Receipt date');
  if (date < issue.date) bad('The receipt date cannot be before the issue date');
  const il = new Map(issue.lines.map((l) => [l.id, l]));
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && Number(l.pieces) > 0);
  if (!raw.length) bad('Enter what came back on at least one line');
  const seenHuid = new Set();
  const lines = raw.map((l, i) => {
    const src = il.get(l.issueLineId);
    const row = src?.barcode || `Line ${i + 1}`;
    if (!src) bad(`Line ${i + 1}: not on this voucher`);
    if (raw.filter((x) => x.issueLineId === src.id).length > 1) bad(`${row}: entered twice`);
    const pcs = Number(l.pieces), rej = Number(l.rejectedPieces || 0);
    const left = src.pieces - src.receivedPieces;
    if (!Number.isInteger(pcs) || pcs < 1 || pcs > left) bad(`${row}: ${left} piece(s) are still pending`);
    if (!Number.isInteger(rej) || rej < 0 || rej > pcs) bad(`${row}: rejected pieces cannot be more than received`);
    const gross = toMilli(l.grossWt, `${row} gross weight`);
    if (gross <= 0) bad(`${row}: enter the weight received`);
    const leftGross = mg(src.grossWt) - mg(src.receivedGross);
    if (gross > leftGross + 50) bad(`${row}: ${g(gross).toFixed(3)} g is more than the ${g(leftGross).toFixed(3)} g sent`); // 50 mg allowance for scale differences
    const net = l.netWt === undefined || l.netWt === '' || l.netWt === null ? Math.max(0, gross - Math.round(mg(src.stoneWt) * pcs / src.pieces)) : toMilli(l.netWt, `${row} net weight`);
    if (net <= 0 || net > gross) bad(`${row}: net weight must be more than 0 and not more than gross`);
    const huids = (Array.isArray(l.huids) ? l.huids : String(l.huids || '').split(/[\s,]+/)).map((h) => String(h).trim().toUpperCase()).filter(Boolean);
    if (huids.length > pcs - rej) bad(`${row}: ${huids.length} HUIDs for ${pcs - rej} passed piece(s)`);
    for (const h of huids) {
      if (!HUID_RE.test(h)) bad(`${row}: HUID ${h} must be 6 letters or digits`);
      if (seenHuid.has(h)) bad(`HUID ${h} is entered twice`);
      seenHuid.add(h);
    }
    const charge = toPaise(l.chargePerPiece ?? 0, `${row} hallmark charge`);
    return { src, pieces: pcs, rejected: rej, gross, net, huids, charge };
  });
  if (seenHuid.size) {
    const [onPieces, onReceipts] = await Promise.all([
      prisma.stockPiece.findMany({ where: { huid: { in: [...seenHuid] } }, select: { huid: true, barcode: true } }),
      prisma.hallmarkReceiptLine.findMany({ where: { huids: { hasSome: [...seenHuid] } }, select: { huids: true } }),
    ]);
    if (onPieces.length) bad(`HUID ${onPieces[0].huid} is already on ${onPieces[0].barcode}`);
    const dup = onReceipts.flatMap((r) => r.huids).find((h) => seenHuid.has(h));
    if (dup) bad(`HUID ${dup} was already received on another voucher`);
  }
  const fy = financialYear(date);
  const charges = lines.reduce((s, l) => s + l.charge * (l.pieces - l.rejected), 0);
  const receipt = await withNumber('hallmarkReceipt', 'receiptNo', 'HMR', fy, async (tx, receiptNo) => {
    const created = await tx.hallmarkReceipt.create({ data: {
      receiptNo, financialYear: fy, issueId: issue.id, date, remarks: text(b.remarks, 500), charges: paiseToString(charges), createdById: user.id,
      lines: { create: lines.map((l) => ({ issueLineId: l.src.id, pieces: l.pieces, rejectedPieces: l.rejected, grossWt: milliToString(l.gross), netWt: milliToString(l.net), huids: l.huids, chargePerPiece: paiseToString(l.charge) })) },
    } });
    for (const l of lines) {
      // Status-conditioned update: a second receipt for the same pieces at the same moment finds nothing to change
      const upd = await tx.hallmarkIssueLine.updateMany({ where: { id: l.src.id, receivedPieces: l.src.receivedPieces }, data: {
        receivedPieces: l.src.receivedPieces + l.pieces, rejectedPieces: l.src.rejectedPieces + l.rejected,
        receivedGross: milliToString(mg(l.src.receivedGross) + l.gross), receivedNet: milliToString(mg(l.src.receivedNet) + l.net),
      } });
      if (!upd.count) bad('Someone else just received items on this voucher; refresh and try again');
      if (l.src.pieceId) {
        const passed = l.rejected === 0;
        const back = await tx.stockPiece.updateMany({ where: { id: l.src.pieceId, status: 'ON_HALLMARK' }, data: {
          status: 'IN_STOCK', grossWeight: g(l.gross), netWeight: g(l.net), stoneWeight: g(l.gross - l.net),
          ...(passed && l.huids[0] && { huid: l.huids[0] }), ...(passed && { hmCharge: l.charge / 100 }),
        } });
        if (!back.count) bad(`${l.src.barcode} is no longer at hallmarking`);
        const diff = l.gross - mg(l.src.grossWt);
        await tx.stockActivity.create({ data: { pieceId: l.src.pieceId, barcode: l.src.barcode, action: 'HALLMARK_RECEIVED', fromStatus: 'ON_HALLMARK', toStatus: 'IN_STOCK', userId: user.id,
          details: { note: `${receiptNo}: ${passed ? `hallmarked${l.huids[0] ? `, HUID ${l.huids[0]}` : ''}` : 'rejected by the centre'}${diff ? ` · weight ${diff > 0 ? '+' : ''}${g(diff).toFixed(3)} g` : ''}` } } });
      }
    }
    const after = await tx.hallmarkIssueLine.findMany({ where: { issueId: issue.id }, select: { pieces: true, receivedPieces: true } });
    await tx.hallmarkIssue.update({ where: { id: issue.id }, data: { status: after.every(lineDone) ? 'COMPLETED' : 'PARTIAL' } });
    return created;
  });
  return getReceipt(receipt.id);
}

async function receiptsOut(rows) {
  const issues = await prisma.hallmarkIssue.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.issueId))] } }, include: { lines: true } });
  const io = new Map((await issuesOut(issues)).map((i) => [i.id, i]));
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.createdById).filter(Boolean))] } }, select: { id: true, name: true } });
  const un = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => {
    const issue = io.get(r.issueId);
    const lm = new Map((issue?.lines || []).map((l) => [l.id, l]));
    const lines = r.lines.map((l) => {
      const src = lm.get(l.issueLineId) || {};
      return { id: l.id, issueLineId: l.issueLineId, barcode: src.barcode || null, product: src.product, purity: src.purity, billNo: src.billNo,
        sentGross: src.grossWt, pieces: l.pieces, rejectedPieces: l.rejectedPieces, grossWt: W(l.grossWt), netWt: W(l.netWt), huids: l.huids, chargePerPiece: R(l.chargePerPiece) };
    });
    return { id: r.id, receiptNo: r.receiptNo, date: iso(r.date), issueId: r.issueId, issueNo: issue?.issueNo || '—', center: issue?.center || '—', branch: issue?.branch || '—',
      remarks: r.remarks, charges: R(r.charges), createdBy: un.get(r.createdById) || null, createdAt: r.createdAt,
      pieces: lines.reduce((s, l) => s + l.pieces, 0), rejected: lines.reduce((s, l) => s + l.rejectedPieces, 0), grossWt: g(lines.reduce((s, l) => s + mg(l.grossWt), 0)),
      huids: lines.reduce((s, l) => s + l.huids.length, 0), lines };
  });
}
export async function getReceipt(id) {
  const r = await prisma.hallmarkReceipt.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Receipt not found');
  return (await receiptsOut([r]))[0];
}
export async function listReceipts(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 40);
  const where = { ...(q.issueId && { issueId: q.issueId }), ...(s && { OR: [{ receiptNo: { contains: s, mode: 'insensitive' } }, { issue: { issueNo: { contains: s, mode: 'insensitive' } } }] }) };
  const [total, rows] = await Promise.all([
    prisma.hallmarkReceipt.count({ where }),
    prisma.hallmarkReceipt.findMany({ where, include: { lines: true }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
  ]);
  return { data: await receiptsOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}
