import prisma from '../../utils/prisma.js';
import { toPaise, paiseToString, milliToString, dbToPaise, mulDivRound } from '../finance/money.js';
import { financialYear, postVoucherInTx, customerLedgerInTx, ledgerFor } from '../finance/finance.service.js';
import { withNumber, todayIST } from '../inventory/stock.service.js';
import { issueInvoiceNo } from '../org.service.js';
import { branchFor } from './sale.service.js';

/**
 * Sales returns and GST credit notes (Section 34 CGST Act).
 *  Sales return: requested from an invoice, then approved by a manager → items back IN_STOCK and a RETURN credit note.
 *  Value credit note: a discount or rate difference on invoice lines, without goods coming back.
 *  A credit note is settled to the customer's account (reduces what they owe, or leaves credit) or refunded now.
 * Each invoice line can be credited at most up to its taxable value, across all notes.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const conflict = (message) => { throw { statusCode: 409, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const P = (d) => (d === null || d === undefined ? 0 : dbToPaise(d));
const R = (p) => p / 100;
const G = (d) => (d === null || d === undefined ? 0 : Number(d));
const mg = (d) => Math.round(Number(d || 0) * 1000);
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const today = () => new Date(`${todayIST()}T00:00:00.000Z`);
const money = (p) => paiseToString(p);

export const NOTE_KINDS = ['RETURN', 'DISCOUNT', 'RATE_DIFFERENCE', 'OTHER'];
const VALUE_KINDS = ['DISCOUNT', 'RATE_DIFFERENCE', 'OTHER'];
const managerOnly = (user) => { if (!['ADMIN', 'MANAGER'].includes(user?.role)) throw { statusCode: 403, message: 'Only a manager or admin can approve or reject returns' }; };

/** An invoiced bill with, for each line, how much is already credited and whether a return is open for it */
async function invoiceState(db, where) {
  const sale = await db.sale.findFirst({ where: { ...where, status: 'INVOICED' }, include: { lines: { orderBy: { sortOrder: 'asc' } } } });
  if (!sale) notFound(where.invoiceNo ? `No invoice ${where.invoiceNo}` : 'Invoice not found');
  const [notes, open] = await Promise.all([
    db.salesCreditNote.findMany({ where: { saleId: sale.id, status: 'APPROVED' }, select: { lines: true } }),
    db.salesReturn.findMany({ where: { saleId: sale.id, status: 'PENDING' }, select: { returnNo: true, lines: { select: { saleLineId: true } } } }),
  ]);
  const credited = new Map();
  for (const n of notes) for (const l of n.lines || []) credited.set(l.saleLineId, (credited.get(l.saleLineId) || 0) + Math.round(Number(l.taxable) * 100));
  const pending = new Map();
  for (const r of open) for (const l of r.lines) pending.set(l.saleLineId, r.returnNo);
  const lines = sale.lines.map((l) => {
    const taxable = P(l.taxable), gst = P(l.gst), done = credited.get(l.id) || 0;
    const left = Math.max(0, taxable - done);
    // GST left in proportion to the taxable value left (exact when nothing has been credited yet)
    const gstLeft = left === taxable ? gst : mulDivRound(gst, left, taxable || 1);
    return { ...l, taxableP: taxable, gstP: gst, creditedP: done, leftP: left, gstLeftP: gstLeft, pendingReturn: pending.get(l.id) || null, gstBp: Math.round(G(l.gstRate) * 100) };
  });
  return { sale, lines };
}

const stateOut = ({ sale, lines }) => ({
  id: sale.id, invoiceNo: sale.invoiceNo, date: iso(sale.date), branchId: sale.branchId, kind: sale.kind, customerId: sale.customerId, customerName: sale.customerName, customerPhone: sale.customerPhone,
  customerGstin: sale.customerGstin, placeOfSupply: sale.placeOfSupply, total: R(P(sale.total)), balance: R(P(sale.balance)),
  lines: lines.map((l) => ({ id: l.id, barcode: l.barcode, name: l.name, hsn: l.hsn, grossWt: G(l.grossWt), netWt: G(l.netWt), gstRate: G(l.gstRate), taxable: R(l.taxableP), gst: R(l.gstP), total: R(P(l.total)),
    credited: R(l.creditedP), creditable: R(l.leftP), pendingReturn: l.pendingReturn })),
});

/** Credit Note wizard step 1: find the invoice by number */
export async function validateInvoice(invoiceNo) {
  const no = text(invoiceNo, 30)?.toUpperCase();
  if (!no) bad('Enter the invoice number');
  return stateOut(await invoiceState(prisma, { invoiceNo: no }));
}

/** How a note is paid out: to the customer's account, or refunded now through a payment method */
async function settlementFor(tx, sale, settlement, refundMethodId) {
  if (settlement === 'ACCOUNT') {
    if (!sale.customerId) bad('This invoice has no saved customer; refund the amount instead');
    const customer = await tx.customer.findUnique({ where: { id: sale.customerId } });
    const ledger = await customerLedgerInTx(tx, customer);
    return { accountId: ledger.id, partyAccountId: ledger.id, label: 'Customer account' };
  }
  if (settlement !== 'REFUND') bad('Choose how the credit note is settled');
  const due = P(sale.balance);
  if (due > 0) bad(`This invoice still has ₹${R(due).toFixed(2)} due; settle the credit note to the customer's account`);
  const m = refundMethodId ? await tx.paymentMethod.findUnique({ where: { id: refundMethodId } }) : null;
  if (!m || !m.isActive) bad('Choose the refund payment method');
  if (!['CASH', 'CARD', 'UPI', 'BANK', 'CHEQUE'].includes(m.type)) bad(`${m.name} cannot be used for a refund`);
  if (!m.ledgerAccountId) bad(`${m.name} has no ledger. Link one in Master → Finance & Rates → Payment Method.`);
  return { accountId: m.ledgerAccountId, partyAccountId: null, label: `Refund · ${m.name}`, methodId: m.id };
}

/**
 * Issues a credit note inside the caller's transaction.
 * lines: [{ saleLineId, barcode, name, taxable, gst (paise) }]; netMg is the returned metal weight (returns only).
 * Dr Sales Returns and output GST; Cr the customer's ledger or the refund account.
 */
async function issueNote(tx, user, { sale, kind, lines, reason, settlement, refundMethodId, returnId = null, netMg = 0 }) {
  const branch = await branchFor(tx, sale.branchId);
  const intra = sale.placeOfSupply === branch.gst.stateCode;
  const taxable = lines.reduce((s, l) => s + l.taxable, 0), gst = lines.reduce((s, l) => s + l.gst, 0);
  if (taxable <= 0) bad('Nothing to credit');
  const cgst = intra ? Math.round(gst / 2) : 0, sgst = intra ? gst - cgst : 0, igst = intra ? 0 : gst;
  const total = taxable + gst;
  const pay = await settlementFor(tx, sale, settlement, refundMethodId);
  const date = today();
  const fy = financialYear(date);
  const { seriesId, invoiceNo: noteNo } = await issueInvoiceNo(tx, { gstRegistrationId: branch.gst.id, docType: 'CREDIT_NOTE', scope: sale.customerGstin ? 'B2B' : 'B2C', financialYear: fy, branchId: branch.id });
  const [cgstAc, sgstAc, igstAc] = await Promise.all(['GST_OUTPUT_CGST', 'GST_OUTPUT_SGST', 'GST_OUTPUT_IGST'].map((k) => ledgerFor(tx, 'SALES_RETURN', k)));
  const cats = new Map((await tx.saleLine.findMany({ where: { id: { in: lines.map((l) => l.saleLineId) } }, select: { id: true, categoryId: true } })).map((l) => [l.id, l.categoryId]));
  const byLedger = new Map();
  for (const l of lines) {
    const acc = await ledgerFor(tx, 'SALES_RETURN', 'SALES_RETURNS', cats.get(l.saleLineId) || null);
    byLedger.set(acc.id, (byLedger.get(acc.id) || 0) + l.taxable);
  }
  const retLines = [...byLedger].map(([accountId, amount], i) => ({ accountId, debit: amount, credit: 0, weight: i === 0 ? netMg || null : null, narration: kind === 'RETURN' ? 'Goods returned' : 'Value reduction' }));
  const v = await postVoucherInTx(tx, user, {
    type: 'CREDIT_NOTE', date, branchId: sale.branchId, referenceNo: noteNo, narration: `Credit note ${noteNo} on ${sale.invoiceNo} · ${sale.customerName}`, partyAccountId: pay.partyAccountId,
    originalInvoiceNo: sale.invoiceNo, originalInvoiceDate: sale.date,
    lines: [
      ...retLines,
      { accountId: cgstAc.id, debit: cgst, credit: 0 }, { accountId: sgstAc.id, debit: sgst, credit: 0 }, { accountId: igstAc.id, debit: igst, credit: 0 },
      { accountId: pay.accountId, debit: 0, credit: total, narration: pay.label },
    ],
  });
  await tx.voucher.update({ where: { id: v.id }, data: { entryType: 'SALES', partyGstin: sale.customerGstin, taxableAmount: money(taxable), cgst: money(cgst), sgst: money(sgst), igst: money(igst) } });
  // Credit to the account first pays off what the customer still owes on this invoice
  if (settlement === 'ACCOUNT') {
    const due = P(sale.balance);
    if (due > 0) await tx.sale.update({ where: { id: sale.id }, data: { balance: money(due - Math.min(due, total)) } });
  }
  return tx.salesCreditNote.create({ data: {
    noteNo, invoiceSeriesId: seriesId, financialYear: fy, date, kind, status: 'APPROVED', saleId: sale.id, originalInvoiceNo: sale.invoiceNo, originalInvoiceDate: sale.date, returnId, branchId: sale.branchId,
    customerId: sale.customerId, customerName: sale.customerName, customerGstin: sale.customerGstin, placeOfSupply: sale.placeOfSupply, reason: text(reason, 300), settlement,
    refundMethodId: pay.methodId || null, taxable: money(taxable), cgst: money(cgst), sgst: money(sgst), igst: money(igst), total: money(total),
    lines: lines.map((l) => ({ saleLineId: l.saleLineId, barcode: l.barcode, name: l.name, taxable: R(l.taxable), gst: R(l.gst), total: R(l.taxable + l.gst) })), voucherId: v.id, createdById: user.id,
  } });
}

// ── Credit notes for value (discount / rate difference) ──

/** b: { saleId, kind, reason, settlement, refundMethodId, lines: [{ saleLineId, taxable (rupees) }] } */
export async function createCreditNote(user, b = {}) {
  if (!VALUE_KINDS.includes(b.kind)) bad('Choose the reason type: discount, rate difference or other');
  const reason = text(b.reason, 300);
  if (!reason) bad('Enter the reason for the credit note');
  const asked = (Array.isArray(b.lines) ? b.lines : []).filter((l) => Number(l.taxable));
  if (!asked.length) bad('Enter the taxable value to credit on at least one line');
  const note = await prisma.$transaction(async (tx) => {
    const st = await invoiceState(tx, { id: b.saleId });
    const byId = new Map(st.lines.map((l) => [l.id, l]));
    const lines = asked.map((a) => {
      const l = byId.get(a.saleLineId);
      if (!l) bad('That line is not on this invoice');
      if (l.pendingReturn) bad(`${l.barcode} is on return ${l.pendingReturn}; decide the return first`);
      const taxable = toPaise(a.taxable, `Credit on ${l.barcode}`);
      if (taxable <= 0) bad(`Credit on ${l.barcode} must be more than 0`);
      if (taxable > l.leftP) bad(`${l.barcode} can be credited at most ₹${R(l.leftP).toFixed(2)}`);
      return { saleLineId: l.id, barcode: l.barcode, name: l.name, taxable, gst: taxable === l.leftP ? l.gstLeftP : mulDivRound(taxable, l.gstBp, 10000) };
    });
    return issueNote(tx, user, { sale: st.sale, kind: b.kind, lines, reason, settlement: b.settlement, refundMethodId: b.refundMethodId });
  });
  return getNote(note.id);
}

const noteOut = (n, names) => ({
  id: n.id, noteNo: n.noteNo, date: iso(n.date), kind: n.kind, saleId: n.saleId, originalInvoiceNo: n.originalInvoiceNo, originalInvoiceDate: iso(n.originalInvoiceDate), returnId: n.returnId,
  branchId: n.branchId, branch: names?.get(n.branchId) || null, customerId: n.customerId, customerName: n.customerName, customerGstin: n.customerGstin, placeOfSupply: n.placeOfSupply, reason: n.reason,
  settlement: n.settlement, taxable: R(P(n.taxable)), cgst: R(P(n.cgst)), sgst: R(P(n.sgst)), igst: R(P(n.igst)), total: R(P(n.total)), lines: n.lines, status: n.status,
  eInvoice: 'NOT_APPLICABLE', createdAt: n.createdAt,
});
const branchNames = async (rows) => new Map((await prisma.branch.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.branchId))] } }, select: { id: true, name: true } })).map((b) => [b.id, b.name]));

export async function getNote(id) {
  const n = await prisma.salesCreditNote.findUnique({ where: { id } });
  if (!n) notFound('Credit note not found');
  return noteOut(n, await branchNames([n]));
}

function noteWhere(q) {
  const and = [];
  if (q.status) and.push({ status: q.status });
  if (q.kind) and.push({ kind: q.kind });
  if (q.branchId) and.push({ branchId: q.branchId });
  if (q.gstinOnly === 'true') and.push({ customerGstin: { not: null } });
  if (q.from) and.push({ date: { gte: new Date(`${String(q.from).slice(0, 10)}T00:00:00.000Z`) } });
  if (q.to) and.push({ date: { lte: new Date(`${String(q.to).slice(0, 10)}T00:00:00.000Z`) } });
  const s = text(q.search, 60);
  if (s) and.push({ OR: [{ noteNo: { contains: s.toUpperCase() } }, { originalInvoiceNo: { contains: s.toUpperCase() } }, { customerName: { contains: s, mode: 'insensitive' } }] });
  return and.length ? { AND: and } : {};
}
export async function listNotes(q = {}) {
  const take = Math.min(q.export === 'true' ? 5000 : 100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const where = noteWhere(q);
  const [total, rows, sum, fromReturns] = await Promise.all([
    prisma.salesCreditNote.count({ where }),
    prisma.salesCreditNote.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.salesCreditNote.aggregate({ where, _sum: { total: true, cgst: true, sgst: true, igst: true } }),
    prisma.salesCreditNote.count({ where: { AND: [where, { kind: 'RETURN' }] } }),
  ]);
  const names = await branchNames(rows);
  return { data: rows.map((n) => noteOut(n, names)), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { count: total, fromReturns, value: R(P(sum._sum.total)), taxReversed: R(P(sum._sum.cgst) + P(sum._sum.sgst) + P(sum._sum.igst)) } };
}

// ── Sales returns ────────────────────────────────────────

/** b: { invoiceNo | saleId, lines: [saleLineId], reason } */
export async function requestReturn(user, b = {}) {
  const reason = text(b.reason, 300);
  if (!reason) bad('Enter the reason for the return');
  const ids = [...new Set(Array.isArray(b.lines) ? b.lines : [])];
  if (!ids.length) bad('Choose the items being returned');
  const st = await invoiceState(prisma, b.saleId ? { id: b.saleId } : { invoiceNo: text(b.invoiceNo, 30)?.toUpperCase() });
  const byId = new Map(st.lines.map((l) => [l.id, l]));
  const lines = ids.map((id) => {
    const l = byId.get(id);
    if (!l) bad('That item is not on this invoice');
    if (l.pendingReturn) bad(`${l.barcode} is already on return ${l.pendingReturn}`);
    if (l.leftP <= 0) bad(`${l.barcode} has already been fully credited`);
    return l;
  });
  const pieces = await prisma.stockPiece.findMany({ where: { id: { in: lines.map((l) => l.pieceId) } }, select: { id: true, barcode: true, status: true } });
  for (const p of pieces) if (p.status !== 'SOLD') bad(`${p.barcode} is ${p.status.replace(/_/g, ' ').toLowerCase()}, not sold`);
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const fy = financialYear(today());
  const branch = await prisma.branch.findUnique({ where: { id: st.sale.branchId }, select: { code: true } });
  const r = await withNumber('salesReturn', 'returnNo', `SR/${branch?.code || 'BR'}`, fy, (tx, no) => tx.salesReturn.create({ data: {
    returnNo: no, financialYear: fy, date: today(), saleId: st.sale.id, branchId: st.sale.branchId, customerId: st.sale.customerId, customerName: st.sale.customerName, reason, status: 'PENDING',
    grossWt: milliToString(lines.reduce((s, l) => s + mg(l.grossWt), 0)), netWt: milliToString(lines.reduce((s, l) => s + mg(l.netWt), 0)),
    taxable: money(sum('leftP')), gst: money(sum('gstLeftP')), total: money(sum('leftP') + sum('gstLeftP')), requestedById: user.id,
    lines: { create: lines.map((l) => ({ saleLineId: l.id, pieceId: l.pieceId, barcode: l.barcode, name: l.name, grossWt: l.grossWt, netWt: l.netWt, taxable: money(l.leftP), gst: money(l.gstLeftP), total: money(l.leftP + l.gstLeftP) })) },
  }, select: { id: true } }));
  return getReturn(r.id);
}

/** Manager approval: items back in stock and a RETURN credit note settled to the account or refunded */
export async function approveReturn(user, id, b = {}) {
  managerOnly(user);
  await prisma.$transaction(async (tx) => {
    const r = await tx.salesReturn.findUnique({ where: { id }, include: { lines: true } });
    if (!r) notFound('Return not found');
    if (r.status !== 'PENDING') bad(`This return is already ${r.status.toLowerCase()}`);
    const n = await tx.salesReturn.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED', decidedById: user.id, decidedAt: new Date() } });
    if (n.count !== 1) conflict('This return was just decided by someone else');
    const st = await invoiceState(tx, { id: r.saleId });
    const byId = new Map(st.lines.map((l) => [l.id, l]));
    // The amounts are worked out again, in case a value credit note was issued since the request
    const lines = r.lines.map((x) => { const l = byId.get(x.saleLineId); if (!l || l.leftP <= 0) bad(`${x.barcode} has already been credited`); return { saleLineId: l.id, barcode: l.barcode, name: l.name, taxable: l.leftP, gst: l.gstLeftP }; });
    const ids = r.lines.map((l) => l.pieceId);
    const moved = await tx.stockPiece.updateMany({ where: { id: { in: ids }, status: 'SOLD' }, data: { status: 'IN_STOCK' } });
    if (moved.count !== ids.length) conflict('Some returned items are no longer marked sold');
    await Promise.all(r.lines.map((l) => tx.stockActivity.create({ data: { pieceId: l.pieceId, barcode: l.barcode, action: 'SALES_RETURN', fromStatus: 'SOLD', toStatus: 'IN_STOCK', details: { returnNo: r.returnNo, invoiceNo: st.sale.invoiceNo }, userId: user.id } })));
    const note = await issueNote(tx, user, { sale: st.sale, kind: 'RETURN', lines, reason: r.reason, settlement: b.settlement, refundMethodId: b.refundMethodId, returnId: r.id, netMg: mg(r.netWt) });
    await tx.salesReturn.update({ where: { id }, data: { creditNoteId: note.id, taxable: note.taxable, gst: money(P(note.cgst) + P(note.sgst) + P(note.igst)), total: note.total } });
  });
  return getReturn(id);
}

export async function rejectReturn(user, id, reason) {
  managerOnly(user);
  const why = text(reason, 300);
  if (!why) bad('Enter the reason for rejecting');
  const n = await prisma.salesReturn.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', rejectReason: why, decidedById: user.id, decidedAt: new Date() } });
  if (n.count !== 1) bad('Only pending returns can be rejected');
  return getReturn(id);
}

const returnOut = (r, names, note) => ({
  id: r.id, returnNo: r.returnNo, date: iso(r.date), saleId: r.saleId, invoiceNo: names.inv.get(r.saleId) || null, branchId: r.branchId, branch: names.b.get(r.branchId) || null,
  customerId: r.customerId, customerName: r.customerName, reason: r.reason, status: r.status, rejectReason: r.rejectReason, grossWt: G(r.grossWt), netWt: G(r.netWt),
  taxable: R(P(r.taxable)), gst: R(P(r.gst)), total: R(P(r.total)), creditNoteNo: note || null, requestedBy: names.u.get(r.requestedById) || null, decidedBy: names.u.get(r.decidedById) || null,
  decidedAt: r.decidedAt, createdAt: r.createdAt, items: r.lines?.length ?? 0,
  lines: (r.lines || []).map((l) => ({ id: l.id, barcode: l.barcode, name: l.name, grossWt: G(l.grossWt), netWt: G(l.netWt), taxable: R(P(l.taxable)), gst: R(P(l.gst)), total: R(P(l.total)) })),
});
async function returnNames(rows) {
  const u = (a) => [...new Set(a.filter(Boolean))];
  const [b, us, s, n] = await Promise.all([
    prisma.branch.findMany({ where: { id: { in: u(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: u(rows.flatMap((r) => [r.requestedById, r.decidedById])) } }, select: { id: true, name: true } }),
    prisma.sale.findMany({ where: { id: { in: u(rows.map((r) => r.saleId)) } }, select: { id: true, invoiceNo: true } }),
    prisma.salesCreditNote.findMany({ where: { id: { in: u(rows.map((r) => r.creditNoteId)) } }, select: { id: true, noteNo: true } }),
  ]);
  return { b: new Map(b.map((x) => [x.id, x.name])), u: new Map(us.map((x) => [x.id, x.name])), inv: new Map(s.map((x) => [x.id, x.invoiceNo])), notes: new Map(n.map((x) => [x.id, x.noteNo])) };
}
export async function getReturn(id) {
  const r = await prisma.salesReturn.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Return not found');
  const names = await returnNames([r]);
  return returnOut(r, names, names.notes.get(r.creditNoteId));
}
export async function listReturns(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  if (q.status) and.push({ status: q.status });
  if (q.branchId) and.push({ branchId: q.branchId });
  const s = text(q.search, 60);
  if (s) and.push({ OR: [{ returnNo: { contains: s.toUpperCase() } }, { customerName: { contains: s, mode: 'insensitive' } }, { lines: { some: { barcode: { contains: s.toUpperCase() } } } }] });
  const where = and.length ? { AND: and } : {};
  const [total, rows, all, pending, approved, rejected, pendingSum] = await Promise.all([
    prisma.salesReturn.count({ where }),
    prisma.salesReturn.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take, include: { lines: true } }),
    prisma.salesReturn.count(), prisma.salesReturn.count({ where: { status: 'PENDING' } }), prisma.salesReturn.count({ where: { status: 'APPROVED' } }), prisma.salesReturn.count({ where: { status: 'REJECTED' } }),
    prisma.salesReturn.aggregate({ where: { status: 'PENDING' }, _sum: { netWt: true, total: true } }),
  ]);
  const names = await returnNames(rows);
  return { data: rows.map((r) => returnOut(r, names, names.notes.get(r.creditNoteId))), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { all, pending, approved, rejected, queueWt: G(pendingSum._sum.netWt), queueRefund: R(P(pendingSum._sum.total)) } };
}
