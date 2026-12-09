import prisma from '../../utils/prisma.js';
import { toPaise, paiseToString, dbToPaise, mulDivRound } from '../finance/money.js';
import { financialYear } from '../finance/finance.service.js';
import { withNumber, names, PIECE_SELECT, todayIST } from './stock.service.js';

/**
 * Inventory → inter-company transactions: barcoded stock sold by one company (legal entity) to another.
 * Draft → Dispatched (tax invoice number given, pieces IN_TRANSIT) → Received at the buyer's branch.
 * The CRM keeps one set of books, so no ledger voucher is posted; each company records it in its own books.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const rupees = (p) => p / 100;
const mg = (d) => Math.round(Number(d || 0) * 1000);
const day = (v, label, allowEmpty) => {
  if (!v) { if (allowEmpty) return null; v = todayIST(); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) bad(`${label} must be a date`);
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  return d;
};
export const TRANSPORT = ['ROAD', 'AIR', 'COURIER', 'HAND'];
const GST = 300; // 3% on jewellery

async function branchCompany(id, label) {
  if (!id) bad(`Choose the ${label} branch`);
  const b = await prisma.branch.findUnique({ where: { id }, select: { id: true, companyId: true, name: true } });
  if (!b) bad(`${label[0].toUpperCase()}${label.slice(1)} branch not found`);
  if (!b.companyId) bad(`Branch ${b.name} has no company. Set its company in Master → Branches.`);
  return b;
}

/** Body: { sourceBranchId, destBranchId, date?, transportMode?, vehicleNo?, ewayBillNo?, ewayBillDate?, dispatch?, lines: [{ pieceId, ratePerG, making? }] } */
export async function createTransfer(user, b) {
  const date = day(b.date, 'Date');
  if (iso(date) > todayIST()) bad('The date cannot be in the future');
  const src = await branchCompany(b.sourceBranchId, 'dispatch');
  const dst = await branchCompany(b.destBranchId, 'receiving');
  if (src.companyId === dst.companyId) bad('Both branches belong to the same company. Use Stock Transfer for branches of one company.');
  const transportMode = b.transportMode || 'ROAD';
  if (!TRANSPORT.includes(transportMode)) bad('Choose the transport mode');
  const vehicleNo = text(b.vehicleNo, 20)?.toUpperCase() || null;
  const ewayBillNo = text(b.ewayBillNo, 12);
  if (ewayBillNo && !/^\d{12}$/.test(ewayBillNo)) bad('The e-way bill number must be 12 digits');
  const ewayBillDate = day(b.ewayBillDate, 'E-way bill date', true);
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && l.pieceId);
  if (!raw.length) bad('Scan at least one barcode');
  const ids = raw.map((l) => l.pieceId);
  if (new Set(ids).size !== ids.length) bad('The same barcode is added twice');
  const pieces = await prisma.stockPiece.findMany({ where: { id: { in: ids } }, select: PIECE_SELECT });
  const pm = new Map(pieces.map((p) => [p.id, p]));
  const lines = raw.map((l, i) => {
    const p = pm.get(l.pieceId);
    if (!p) bad(`Line ${i + 1}: piece not found`);
    if (p.status !== 'IN_STOCK' || p.branchId !== src.id) bad(`${p.barcode} is not in stock at the dispatch branch`);
    const rate = toPaise(l.ratePerG ?? 0, `${p.barcode} rate per gram`);
    if (rate <= 0) bad(`${p.barcode}: enter the rate per gram`);
    const making = toPaise(l.making ?? 0, `${p.barcode} making`);
    const taxable = mulDivRound(rate, mg(p.netWeight ?? p.grossWeight), 1000) + making;
    const gst = mulDivRound(taxable, GST, 10000);
    return { pieceId: p.id, barcode: p.barcode, modelId: p.modelId, grossWt: p.grossWeight, netWt: p.netWeight, ratePerG: paiseToString(rate), making: paiseToString(making),
      taxable, gst, total: taxable + gst };
  });
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const fy = financialYear(date);
  const t = await withNumber('interCompanyTransfer', 'txnNo', 'ICT', fy, (tx, txnNo) => tx.interCompanyTransfer.create({ data: {
    txnNo, financialYear: fy, date, sourceCompanyId: src.companyId, sourceBranchId: src.id, destCompanyId: dst.companyId, destBranchId: dst.id,
    transportMode, vehicleNo, ewayBillNo, ewayBillDate, taxable: paiseToString(sum('taxable')), gst: paiseToString(sum('gst')), total: paiseToString(sum('total')), createdById: user.id,
    lines: { create: lines.map((l) => ({ ...l, taxable: paiseToString(l.taxable), gst: paiseToString(l.gst), total: paiseToString(l.total) })) },
  } }));
  if (b.dispatch) return dispatchTransfer(user, t.id);
  return getTransfer(t.id);
}

/** Draft → dispatched: tax invoice number and pieces in transit */
export async function dispatchTransfer(user, id) {
  const t = await prisma.interCompanyTransfer.findUnique({ where: { id }, include: { lines: { select: { pieceId: true } } } });
  if (!t) notFound('Transaction not found');
  if (t.status !== 'DRAFT') bad(`This transaction is already ${t.status.toLowerCase()}`);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await prisma.$transaction(async (tx) => {
        const last = await tx.interCompanyTransfer.findFirst({ where: { financialYear: t.financialYear, invoiceNo: { not: null } }, orderBy: { dispatchedAt: 'desc' }, select: { invoiceNo: true } });
        const seq = last ? Number(last.invoiceNo.split('/').pop()) || 0 : 0;
        const upd = await tx.interCompanyTransfer.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'DISPATCHED', dispatchedAt: new Date(), invoiceNo: `ICI/${t.financialYear}/${String(seq + 1).padStart(4, '0')}` } });
        if (!upd.count) bad('This transaction was just changed by someone else');
        const ids = t.lines.map((l) => l.pieceId);
        const moved = await tx.stockPiece.updateMany({ where: { id: { in: ids }, status: 'IN_STOCK', branchId: t.sourceBranchId }, data: { status: 'IN_TRANSIT' } });
        if (moved.count !== ids.length) bad('Some pieces are no longer in stock at the dispatch branch; check the draft');
      });
      return getTransfer(id);
    } catch (e) {
      if (e?.code === 'P2002' && String(e?.meta?.target || '').includes('invoiceNo')) continue;
      throw e;
    }
  }
  throw { statusCode: 409, message: 'Could not get an invoice number; please try again' };
}

/** Dispatched → received: pieces move into the buyer's branch */
export async function receiveTransfer(user, id) {
  const t = await prisma.interCompanyTransfer.findUnique({ where: { id }, include: { lines: { select: { pieceId: true } } } });
  if (!t) notFound('Transaction not found');
  if (t.status !== 'DISPATCHED') bad(t.status === 'DRAFT' ? 'Dispatch the transaction first' : `This transaction is already ${t.status.toLowerCase()}`);
  await prisma.$transaction(async (tx) => {
    const upd = await tx.interCompanyTransfer.updateMany({ where: { id, status: 'DISPATCHED' }, data: { status: 'RECEIVED', receivedById: user.id, receivedAt: new Date() } });
    if (!upd.count) bad('This transaction was just changed by someone else');
    await tx.stockPiece.updateMany({ where: { id: { in: t.lines.map((l) => l.pieceId) }, status: 'IN_TRANSIT' }, data: { status: 'IN_STOCK', branchId: t.destBranchId } });
  });
  return getTransfer(id);
}

/** Draft or dispatched → cancelled; dispatched pieces go back into stock at the dispatch branch */
export async function cancelTransfer(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  const t = await prisma.interCompanyTransfer.findUnique({ where: { id }, include: { lines: { select: { pieceId: true } } } });
  if (!t) notFound('Transaction not found');
  if (!['DRAFT', 'DISPATCHED'].includes(t.status)) bad(`This transaction is already ${t.status.toLowerCase()}`);
  await prisma.$transaction(async (tx) => {
    const upd = await tx.interCompanyTransfer.updateMany({ where: { id, status: t.status }, data: { status: 'CANCELLED', closeReason: why } });
    if (!upd.count) bad('This transaction was just changed by someone else');
    if (t.status === 'DISPATCHED') await tx.stockPiece.updateMany({ where: { id: { in: t.lines.map((l) => l.pieceId) }, status: 'IN_TRANSIT' }, data: { status: 'IN_STOCK' } });
  });
  return getTransfer(id);
}

async function out(rows) {
  const companies = await prisma.company.findMany({ where: { id: { in: [...new Set(rows.flatMap((t) => [t.sourceCompanyId, t.destCompanyId]))] } }, select: { id: true, name: true } });
  const cm = new Map(companies.map((c) => [c.id, c.name]));
  const n = await names({ branches: rows.flatMap((t) => [t.sourceBranchId, t.destBranchId]), models: rows.flatMap((t) => t.lines.map((l) => l.modelId)) });
  const R = (d) => rupees(dbToPaise(d));
  return rows.map((t) => ({
    id: t.id, txnNo: t.txnNo, invoiceNo: t.invoiceNo || null, date: iso(t.date), status: t.status, closeReason: t.closeReason,
    sourceCompany: cm.get(t.sourceCompanyId) || '—', sourceBranch: n.branch.get(t.sourceBranchId) || '—', destCompany: cm.get(t.destCompanyId) || '—', destBranch: n.branch.get(t.destBranchId) || '—',
    transportMode: t.transportMode, vehicleNo: t.vehicleNo, ewayBillNo: t.ewayBillNo, ewayBillDate: iso(t.ewayBillDate),
    taxable: R(t.taxable), gst: R(t.gst), total: R(t.total), items: t.lines.length,
    grossWt: Math.round(t.lines.reduce((s, l) => s + mg(l.grossWt), 0)) / 1000, dispatchedAt: t.dispatchedAt, receivedAt: t.receivedAt,
    lines: t.lines.map((l) => ({ id: l.id, barcode: l.barcode, product: n.model.get(l.modelId)?.name || '—', grossWt: l.grossWt, netWt: l.netWt, ratePerG: R(l.ratePerG), making: R(l.making), gst: R(l.gst), total: R(l.total) })),
  }));
}

export async function getTransfer(id) {
  const t = await prisma.interCompanyTransfer.findUnique({ where: { id }, include: { lines: true } });
  if (!t) notFound('Transaction not found');
  return (await out([t]))[0];
}

/** Query: { status?, search?, page? } */
export async function listTransfers(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  if (q.status) and.push({ status: q.status });
  const s = String(q.search || '').trim();
  if (s) and.push({ OR: [{ txnNo: { contains: s, mode: 'insensitive' } }, { invoiceNo: { contains: s, mode: 'insensitive' } }, { lines: { some: { barcode: { contains: s, mode: 'insensitive' } } } }] });
  const where = and.length ? { AND: and } : {};
  const [total, rows, all, transit, received, drafts] = await Promise.all([
    prisma.interCompanyTransfer.count({ where }),
    prisma.interCompanyTransfer.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take, include: { lines: true } }),
    prisma.interCompanyTransfer.count(),
    prisma.interCompanyTransfer.count({ where: { status: 'DISPATCHED' } }),
    prisma.interCompanyTransfer.count({ where: { status: 'RECEIVED' } }),
    prisma.interCompanyTransfer.count({ where: { status: 'DRAFT' } }),
  ]);
  return { data: await out(rows), total, page, pages: Math.max(1, Math.ceil(total / take)), summary: { all, transit, received, drafts } };
}
