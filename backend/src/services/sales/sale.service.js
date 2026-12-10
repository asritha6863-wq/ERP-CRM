import prisma from '../../utils/prisma.js';
import { toPaise, paiseToString, milliToString, dbToPaise, mulDivRound } from '../finance/money.js';
import { financialYear, postVoucherInTx, customerLedgerInTx, ledgerFor } from '../finance/finance.service.js';
import { withNumber, todayIST } from '../inventory/stock.service.js';
import { priceOf } from '../inventory/sku.service.js';
import { agreementFor } from '../financeMasters.service.js';
import { maxDiscount, maxStoneDiscount } from '../pricing.service.js';
import { issueInvoiceNo } from '../org.service.js';
import { cleanPhone } from './customer.service.js';
import { useAdvancesInTx } from './advance.service.js';

/**
 * Sales bills. Retail POS prices barcoded pieces on the server and saves an ESTIMATE.
 *  push    ESTIMATE → PENDING: the bill goes to the cash counter and its pieces are RESERVED
 *  unpush  PENDING → ESTIMATE: back to the estimates queue, pieces released
 *  settle  PENDING → INVOICED: payments taken, GST tax invoice number issued, pieces SOLD, SALES voucher posted
 *  cancel  ESTIMATE / PENDING → CANCELLED, pieces released
 * Money is paise and weight milligrams in code; Decimal columns hold rupees and grams.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const conflict = (message) => { throw { statusCode: 409, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mg = (d) => Math.round(Number(d || 0) * 1000);
const R = (p) => p / 100;
const P = (d) => (d === null || d === undefined ? 0 : dbToPaise(d));
const G = (d) => (d === null || d === undefined ? 0 : Number(d));
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const money = (p) => paiseToString(p);
const weight = (m) => milliToString(m);
const GST_BP = 300; // 3% on jewellery

export const KINDS = ['RETAIL', 'B2B', 'WHOLESALE'];
export const DELIVERY = ['COUNTER', 'DELIVERY', 'SHIPMENT', 'BILL_TO_SHIP_TO'];
const OPEN = ['ESTIMATE', 'PENDING'];

const PIECE = {
  id: true, barcode: true, branchId: true, status: true, grossWeight: true, netWeight: true, stoneWeight: true, hmCharge: true, stoneValue: true, modelId: true,
  model: { select: { id: true, name: true, designCode: true, categoryId: true, purityId: true, productIds: true, productCategoryId: true, brandId: true, collectionId: true,
    mcMode: true, mcPercent: true, mcPerGram: true, pieceRate: true, mrpRate: true, mcTouchRates: true, stones: true } },
};

/** Branch with its GST registration: the state decides CGST + SGST or IGST */
export async function branchFor(db, id) {
  if (!id) bad('Choose the branch');
  const b = await db.branch.findUnique({ where: { id }, select: { id: true, name: true, code: true, gstRegistrationId: true, companyId: true, address: true, phone: true } });
  if (!b) bad('Branch not found');
  if (!b.gstRegistrationId) bad(`${b.name} has no GST registration. Link it in Master → Organization → Units & Branches before billing.`);
  const gst = await db.gstRegistration.findUnique({ where: { id: b.gstRegistrationId }, select: { id: true, gstin: true, stateCode: true, state: true, legalName: true, tradeName: true, address: true, isActive: true } });
  if (!gst || !gst.isActive) bad(`The GST registration of ${b.name} is not active`);
  return { ...b, gst };
}

/** The buyer: a saved customer, or a walk-in name and phone */
async function buyerFor(db, b) {
  if (b.customerId) {
    const c = await db.customer.findUnique({ where: { id: b.customerId } });
    if (!c) bad('Customer not found');
    return { customerId: c.id, customerName: `${c.title ? `${c.title} ` : ''}${c.firstName} ${c.lastName || ''}`.trim(), customerPhone: c.phone || null, customerGstin: c.gstin || null, customer: c };
  }
  const phone = text(b.customerPhone, 20) ? cleanPhone(b.customerPhone) : null;
  if (text(b.customerPhone, 20) && !phone) bad('Phone must be a 10-digit number');
  return { customerId: null, customerName: text(b.customerName, 120) || 'Walk-in Customer', customerPhone: phone, customerGstin: null, customer: null };
}

/**
 * Prices the lines on the server. inputs: [{ barcode, discount (rupees) }].
 * Discount is taken off the making charge and stone value only; staff are capped by the Discount / Stone Discount masters (admins are not).
 */
export async function priceLines(db, user, branchId, inputs) {
  const pieces = await stockPieces(db, branchId, inputs);
  const productIds = [...new Set(pieces.map((p) => p.model?.productIds?.[0]).filter(Boolean))];
  const masterIds = [...new Set(pieces.map((p) => p.model?.purityId).filter(Boolean))];
  const [products, masters, rates] = await Promise.all([
    productIds.length ? db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, hsnCode: true } }) : [],
    masterIds.length ? db.productMaster.findMany({ where: { id: { in: masterIds } }, select: { id: true, name: true } }) : [],
    masterIds.length ? db.metalRate.findMany({ where: { branchId, purityId: { in: masterIds } } }) : [],
  ]);
  const prod = new Map(products.map((p) => [p.id, p]));
  const purity = new Map(masters.map((m) => [m.id, m.name]));
  const rate = new Map(rates.map((r) => [r.purityId, P(r.ratePerGram)]));
  const capped = user?.role !== 'ADMIN';
  const stonePct = capped ? await maxStoneDiscount(user?.role, { branchId }) : 100;

  const lines = [];
  for (const [i, input] of inputs.entries()) {
    const p = pieces[i];
    const code = p.barcode;
    const m = p.model || {};
    const ratePaise = rate.get(m.purityId) || 0;
    if (!ratePaise && !m.mrpRate) bad(`No ${purity.get(m.purityId) || 'metal'} rate is set for this branch. Set it in Master → Finance & Rates → Metal Rates.`);
    const agreement = await agreementFor(db, { branchId, purityId: m.purityId, grossMg: mg(p.grossWeight), model: m });
    const pr = priceOf({ ...p, agreement }, ratePaise);
    const product = prod.get(m.productIds?.[0]);
    const disc = toPaise(input.discount || 0, `Discount on ${code}`);
    if (disc < 0) bad(`Discount on ${code} cannot be negative`);
    let taxable, gst, total, limit;
    if (pr.mrp) {
      limit = capped ? mulDivRound(pr.total, Math.round((await maxDiscount(user?.role, { branchId, categoryId: m.categoryId, productId: product?.id || null })) * 1000), 100000) : pr.total;
      if (disc > limit) bad(`Discount on ${code} can be at most ₹${R(limit).toFixed(2)}`);
      total = pr.total - disc;
      taxable = mulDivRound(total, 10000, 10000 + GST_BP);
      gst = total - taxable;
    } else {
      const mcPct = capped ? await maxDiscount(user?.role, { branchId, categoryId: m.categoryId, productId: product?.id || null }) : 100;
      limit = mulDivRound(pr.making, Math.round(mcPct * 1000), 100000) + mulDivRound(pr.stone, Math.round(stonePct * 1000), 100000);
      if (disc > limit) bad(`Discount on ${code} can be at most ₹${R(limit).toFixed(2)} (making charge and stone only${capped ? ', within your role limit' : ''})`);
      taxable = pr.taxable - disc;
      gst = mulDivRound(taxable, GST_BP, 10000);
      total = taxable + gst;
    }
    lines.push({
      pieceId: p.id, barcode: p.barcode, modelId: p.modelId, categoryId: m.categoryId || null, purityId: m.purityId || null,
      name: product?.name || m.name || p.barcode, hsn: product?.hsnCode || '7113', purity: purity.get(m.purityId) || null, designCode: m.designCode || null,
      grossMg: mg(p.grossWeight), netMg: mg(p.netWeight ?? p.grossWeight), stoneMg: mg(p.stoneWeight), rate: ratePaise, priceSpec: pr.makingSpec,
      metal: pr.metal, making: pr.making, stone: pr.stone, hm: pr.hm, mrp: pr.mrp, discount: disc, maxDiscount: limit, taxable, gst, total, gstBp: GST_BP,
    });
  }
  // A piece may sit on several estimates; the first one pushed to the cash counter reserves it
  return lines;
}

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
/** Shared checks for a barcode on a bill: it exists, is in this branch and is in stock */
async function stockPieces(db, branchId, inputs) {
  if (!Array.isArray(inputs) || !inputs.length) bad('Add at least one item');
  if (inputs.length > 200) bad('At most 200 items on one bill');
  const codes = inputs.map((l) => String(l.barcode || '').trim().toUpperCase());
  const dup = codes.find((c, i) => codes.indexOf(c) !== i);
  if (dup) bad(`${dup} is on the bill twice`);
  const pieces = await db.stockPiece.findMany({ where: { barcode: { in: codes } }, select: PIECE });
  const byCode = new Map(pieces.map((p) => [p.barcode, p]));
  return codes.map((code) => {
    const p = byCode.get(code);
    if (!p) bad(`Barcode ${code} not found`);
    if (p.branchId !== branchId) bad(`${code} is not in this branch's stock`);
    if (p.status !== 'IN_STOCK') bad(`${code} is ${p.status.replace(/_/g, ' ').toLowerCase()}, not in stock`);
    return p;
  });
}

/**
 * Wholesale pricing by touch. opts: { rate (rupees per gram of the reference purity), refPurity (default 99.5), gstRate (%) }.
 * inputs: [{ barcode, touch (%) }]. Metal = net × touch ÷ reference purity × rate; stone and hallmark as on the piece; no making charge.
 */
export async function wholesaleLines(db, branchId, inputs, opts = {}) {
  const rate = toPaise(opts.rate, 'Gold rate');
  if (rate <= 0) bad('Enter the gold rate');
  const ref = Number(opts.refPurity ?? 99.5);
  if (!Number.isFinite(ref) || ref <= 0 || ref > 100) bad('Reference purity must be between 0 and 100');
  const gstRate = Number(opts.gstRate ?? 3);
  if (!GST_RATES.includes(gstRate)) bad(`GST % must be one of ${GST_RATES.join(', ')}`);
  const gstBp = Math.round(gstRate * 100), refM = Math.round(ref * 1000);
  const pieces = await stockPieces(db, branchId, inputs);
  const productIds = [...new Set(pieces.map((p) => p.model?.productIds?.[0]).filter(Boolean))];
  const products = productIds.length ? await db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, hsnCode: true } }) : [];
  const prod = new Map(products.map((p) => [p.id, p]));
  return pieces.map((p, i) => {
    const t = Number(inputs[i].touch);
    if (inputs[i].touch === '' || inputs[i].touch === null || inputs[i].touch === undefined || !Number.isFinite(t) || t <= 0 || t > 200) bad(`Enter the touch % for ${p.barcode} (more than 0, up to 200)`);
    const touchM = Math.round(t * 1000);
    const m = p.model || {};
    const net = mg(p.netWeight ?? p.grossWeight);
    const metal = mulDivRound(rate, net * touchM, 1000 * refM);
    const pr = priceOf({ ...p, agreement: null }, 0); // stone and hallmark only
    const taxable = metal + pr.stone + pr.hm;
    const gst = mulDivRound(taxable, gstBp, 10000);
    const product = prod.get(m.productIds?.[0]);
    return {
      pieceId: p.id, barcode: p.barcode, modelId: p.modelId, categoryId: m.categoryId || null, purityId: m.purityId || null, name: product?.name || m.name || p.barcode, hsn: product?.hsnCode || '7113',
      purity: null, designCode: m.designCode || null, grossMg: mg(p.grossWeight), netMg: net, stoneMg: mg(p.stoneWeight), rate, priceSpec: `Touch ${t}% @ ${ref}`, touch: t,
      metal, making: 0, stone: pr.stone, hm: pr.hm, mrp: false, discount: 0, maxDiscount: 0, taxable, gst, total: taxable + gst, gstBp,
    };
  });
}

/** Bill totals; GST split by place of supply against the branch's state */
export function totals(lines, intra) {
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const taxable = sum('taxable'), gst = sum('gst'), gross = sum('total');
  const cgst = intra ? Math.round(gst / 2) : 0;
  const sgst = intra ? gst - cgst : 0;
  const igst = intra ? 0 : gst;
  const total = Math.round(gross / 100) * 100;
  return { grossMg: sum('grossMg'), netMg: sum('netMg'), stoneMg: sum('stoneMg'), discount: sum('discount'), taxable, gst, cgst, sgst, igst, roundOff: total - gross, total };
}

async function prepare(db, user, b) {
  if (b.kind && !KINDS.includes(b.kind)) bad('Unknown bill type');
  const branch = await branchFor(db, b.branchId);
  const buyer = await buyerFor(db, b);
  // B2B and wholesale bills go on a saved party's account; B2B needs the party's GSTIN
  if (b.kind === 'B2B' || b.kind === 'WHOLESALE') {
    if (!buyer.customerId) bad(b.kind === 'B2B' ? 'Choose the B2B party' : 'Choose the party account');
    if (b.kind === 'B2B' && !buyer.customerGstin) bad(`${buyer.customerName} has no GSTIN. Add it in the Customer Directory or use Retail POS.`);
  }
  const placeOfSupply = buyer.customerGstin ? buyer.customerGstin.slice(0, 2) : branch.gst.stateCode;
  const lines = b.kind === 'WHOLESALE' ? await wholesaleLines(db, branch.id, b.lines, { rate: b.rate, refPurity: b.refPurity, gstRate: b.gstRate }) : await priceLines(db, user, branch.id, b.lines);
  const t = totals(lines, placeOfSupply === branch.gst.stateCode);
  if (b.salesmanId && !(await db.user.findFirst({ where: { id: b.salesmanId, isActive: true }, select: { id: true } }))) bad('Salesman not found');
  const deliveryMode = b.deliveryMode || 'COUNTER';
  if (!DELIVERY.includes(deliveryMode)) bad('Choose the delivery mode');
  const deliveryAddress = text(b.deliveryAddress, 300);
  if (deliveryMode !== 'COUNTER' && !deliveryAddress && !buyer.customer?.address) bad('Enter the delivery address');
  return { branch, buyer, placeOfSupply, lines, t, deliveryMode, deliveryAddress: deliveryMode === 'COUNTER' ? null : deliveryAddress || buyer.customer?.address || null };
}

/** Live pricing for the POS screen; nothing is saved */
export async function quote(user, b) {
  const { lines, t, placeOfSupply, branch } = await prepare(prisma, user, b || {});
  return { lines: lines.map(lineOut), ...totalsOut(t), placeOfSupply, intra: placeOfSupply === branch.gst.stateCode };
}

const saleData = (x, b) => ({
  branchId: x.branch.id, customerId: x.buyer.customerId, customerName: x.buyer.customerName, customerPhone: x.buyer.customerPhone, customerGstin: x.buyer.customerGstin,
  placeOfSupply: x.placeOfSupply, salesmanId: b.salesmanId || null, deliveryMode: x.deliveryMode, deliveryAddress: x.deliveryAddress, marriagePurchase: !!b.marriagePurchase,
  note: text(b.note, 300), grossWt: weight(x.t.grossMg), netWt: weight(x.t.netMg), stoneWt: weight(x.t.stoneMg), discount: money(x.t.discount), taxable: money(x.t.taxable),
  cgst: money(x.t.cgst), sgst: money(x.t.sgst), igst: money(x.t.igst), roundOff: money(x.t.roundOff), total: money(x.t.total),
});
const lineData = (l, i) => ({
  pieceId: l.pieceId, barcode: l.barcode, modelId: l.modelId, categoryId: l.categoryId, purityId: l.purityId, name: l.name, hsn: l.hsn, qty: 1,
  grossWt: weight(l.grossMg), netWt: weight(l.netMg), stoneWt: weight(l.stoneMg), rate: money(l.rate), priceSpec: l.priceSpec, metalValue: money(l.metal), making: money(l.making),
  stoneValue: money(l.stone), hmCharge: money(l.hm), mrp: l.mrp, discount: money(l.discount), taxable: money(l.taxable), gstRate: (l.gstBp / 100).toFixed(2), gst: money(l.gst), total: money(l.total), sortOrder: i,
});

/** Saves a new estimate, or changes one still in the estimates queue. Prices are worked out again with today's rates. */
export async function saveEstimate(user, b, id) {
  b = { ...(b || {}), kind: 'RETAIL' }; // B2B and wholesale bills are invoiced directly (invoice())
  const today = new Date(`${todayIST()}T00:00:00.000Z`);
  const fy = financialYear(today);
  if (id) {
    const cur = await prisma.sale.findUnique({ where: { id }, select: { status: true } });
    if (!cur) notFound('Bill not found');
    if (cur.status !== 'ESTIMATE') bad('Only bills in the estimates queue can be changed');
    const x = await prepare(prisma, user, b);
    await prisma.$transaction(async (tx) => {
      const n = await tx.sale.updateMany({ where: { id, status: 'ESTIMATE' }, data: { ...saleData(x, b), date: today } });
      if (n.count !== 1) conflict('This bill was just changed by someone else; open it again');
      await tx.saleLine.deleteMany({ where: { saleId: id } });
      await tx.saleLine.createMany({ data: x.lines.map((l, i) => ({ ...lineData(l, i), saleId: id })) });
    });
    return get(id);
  }
  const x = await prepare(prisma, user, b);
  const prefix = `EST/${x.branch.code || 'BR'}`;
  const s = await withNumber('sale', 'estimateNo', prefix, fy, (tx, no) => tx.sale.create({
    data: { ...saleData(x, b), kind: 'RETAIL', status: 'ESTIMATE', estimateNo: no, financialYear: fy, date: today, createdById: user.id,
      lines: { create: x.lines.map(lineData) } },
    select: { id: true },
  }));
  return get(s.id);
}

async function openSale(tx, id, status) {
  const s = await tx.sale.findUnique({ where: { id }, include: { lines: { select: { pieceId: true, barcode: true } } } });
  if (!s) notFound('Bill not found');
  if (status && s.status !== status) bad(`This bill is ${s.status.toLowerCase()}`);
  return s;
}
const activity = (tx, user, s, action, fromStatus, toStatus) => Promise.all(s.lines.map((l) => tx.stockActivity.create({
  data: { pieceId: l.pieceId, barcode: l.barcode, action, fromStatus, toStatus, details: { saleId: s.id, estimateNo: s.estimateNo, invoiceNo: s.invoiceNo || null }, userId: user.id } })));
async function movePieces(tx, user, s, from, to, action) {
  const ids = s.lines.map((l) => l.pieceId);
  const n = await tx.stockPiece.updateMany({ where: { id: { in: ids }, status: from, branchId: s.branchId }, data: { status: to } });
  if (n.count !== ids.length) conflict(`Some items on this bill were moved or sold by someone else (${n.count} of ${ids.length} are ${from.replace(/_/g, ' ').toLowerCase()})`);
  await activity(tx, user, s, action, from, to);
}

/** Sends an estimate to the cash counter. It must be priced today, so the counter bills at today's rates. */
export async function push(user, id) {
  await prisma.$transaction(async (tx) => {
    const s = await openSale(tx, id, 'ESTIMATE');
    if (iso(s.date) !== todayIST()) bad(`This estimate was priced on ${iso(s.date)}. Open it and save it again to use today's rates.`);
    const n = await tx.sale.updateMany({ where: { id, status: 'ESTIMATE' }, data: { status: 'PENDING' } });
    if (n.count !== 1) conflict('This bill was just changed by someone else');
    await movePieces(tx, user, s, 'IN_STOCK', 'RESERVED', 'SALE_RESERVED');
  });
  return get(id);
}
export async function unpush(user, id) {
  await prisma.$transaction(async (tx) => {
    const s = await openSale(tx, id, 'PENDING');
    const n = await tx.sale.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'ESTIMATE' } });
    if (n.count !== 1) conflict('This bill was just changed by someone else');
    await movePieces(tx, user, s, 'RESERVED', 'IN_STOCK', 'SALE_RELEASED');
  });
  return get(id);
}
export async function cancel(user, id, reason) {
  const why = text(reason, 300);
  if (!why) bad('Enter the reason for cancelling');
  await prisma.$transaction(async (tx) => {
    const s = await openSale(tx, id);
    if (!OPEN.includes(s.status)) bad(s.status === 'INVOICED' ? 'An invoiced bill cannot be cancelled here; issue a credit note' : 'This bill is already cancelled');
    const n = await tx.sale.updateMany({ where: { id, status: s.status }, data: { status: 'CANCELLED', cancelReason: why } });
    if (n.count !== 1) conflict('This bill was just changed by someone else');
    if (s.status === 'PENDING') await movePieces(tx, user, s, 'RESERVED', 'IN_STOCK', 'SALE_RELEASED');
  });
  return get(id);
}

/**
 * Cash counter settlement. payments: [{ methodId, amount (rupees), reference? } | { advanceId, amount }] adding up to the bill total.
 * A CREDIT payment leaves that part due from the customer (needs a saved customer); other methods need a ledger in Payment Method Master.
 * An advanceId uses the bill customer's open advance (Dr their ledger, where the advance is held).
 */
export async function settle(user, id, b = {}) {
  const s0 = await prisma.sale.findUnique({ where: { id }, select: { status: true, date: true, total: true, customerId: true } });
  if (!s0) notFound('Bill not found');
  if (s0.status !== 'PENDING') bad(s0.status === 'INVOICED' ? 'This bill is already paid' : 'Only bills at the cash counter can be settled');
  if (iso(s0.date) !== todayIST()) bad(`This bill was priced on ${iso(s0.date)}. Send it back to estimates and save it again with today's rates.`);
  const all = Array.isArray(b.payments) ? b.payments.filter((p) => p && Number(p.amount)) : [];
  if (!all.length) bad('Enter the payment');
  const advances = all.filter((p) => p.advanceId).map((p) => ({ advanceId: p.advanceId, amount: toPaise(p.amount, 'Advance amount') }));
  if (advances.some((a) => a.amount <= 0)) bad('Advance amount must be more than 0');
  if (advances.length && !s0.customerId) bad('Advances can be used only on a bill with the saved customer');
  if (new Set(advances.map((a) => a.advanceId)).size !== advances.length) bad('An advance is listed twice');
  const list = all.filter((p) => !p.advanceId);
  const methods = await prisma.paymentMethod.findMany({ where: { id: { in: list.map((p) => p.methodId).filter(Boolean) } } });
  const byId = new Map(methods.map((m) => [m.id, m]));
  const pays = list.map((p) => {
    const m = byId.get(p.methodId);
    if (!m || !m.isActive) bad('Choose an active payment method');
    if (['CONVERT_TO_ADVANCE', 'CONVERT_TO_BALANCE'].includes(m.type)) bad(`${m.name} is not available at the cash counter yet`);
    if (m.type !== 'CREDIT' && !m.ledgerAccountId) bad(`${m.name} has no ledger. Link one in Master → Finance & Rates → Payment Method.`);
    const amount = toPaise(p.amount, `${m.name} amount`);
    if (amount <= 0) bad(`${m.name} amount must be more than 0`);
    return { method: m, amount, reference: text(p.reference, 60) };
  });
  const total = P(s0.total);
  const paid = pays.reduce((x, p) => x + p.amount, 0) + advances.reduce((x, a) => x + a.amount, 0);
  if (paid !== total) bad(`Payments add up to ₹${R(paid).toFixed(2)} but the bill is ₹${R(total).toFixed(2)}`);
  const credit = pays.filter((p) => p.method.type === 'CREDIT').reduce((x, p) => x + p.amount, 0);
  if (credit && !s0.customerId) bad('Credit needs a saved customer on the bill');
  let dueDate = null;
  if (credit && b.dueDate) {
    dueDate = new Date(`${String(b.dueDate).slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(dueDate.getTime()) || iso(dueDate) < todayIST()) bad('Due date must be today or later');
  }

  await prisma.$transaction(async (tx) => {
    const s = await openSale(tx, id, 'PENDING');
    const branch = await branchFor(tx, s.branchId);
    const scope = s.customerGstin ? 'B2B' : 'B2C';
    const { seriesId, invoiceNo } = await issueInvoiceNo(tx, { gstRegistrationId: branch.gst.id, docType: 'TAX_INVOICE', scope, financialYear: s.financialYear, branchId: branch.id });
    const n = await tx.sale.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'INVOICED', invoiceNo, invoiceSeriesId: seriesId, invoicedById: user.id, invoicedAt: new Date(),
      paid: money(total - credit), balance: money(credit), dueDate } });
    if (n.count !== 1) conflict('This bill was just settled by someone else');
    await movePieces(tx, user, { ...s, invoiceNo }, 'RESERVED', 'SOLD', 'SOLD');
    const customer = credit || advances.length ? await tx.customer.findUnique({ where: { id: s.customerId } }) : null;
    const ledger = customer ? await customerLedgerInTx(tx, customer) : null;
    const used = advances.length ? await useAdvancesInTx(tx, { customerId: s.customerId, uses: advances }) : [];
    await postSale(tx, user, { ...s, invoiceNo }, [
      ...pays.map((p) => ({ methodId: p.method.id, type: p.method.type, label: p.method.name, accountId: p.method.type === 'CREDIT' ? ledger.id : p.method.ledgerAccountId, amount: p.amount, reference: p.reference })),
      ...used.map((u) => ({ type: 'ADVANCE', label: `Advance ${u.advance.advanceNo}`, accountId: ledger.id, amount: u.amount, reference: u.advance.advanceNo, advanceId: u.advance.id })),
    ], ledger);
  });
  return get(id);
}

/**
 * Posts the SALES voucher for an invoiced bill and records its payments.
 * Dr what was received (and the customer for credit); Cr sales, output GST and the rounding.
 * pays: [{ methodId, type, label, accountId, amount (paise), reference }]
 */
async function postSale(tx, user, s, pays, ledger) {
  const [cgstAc, sgstAc, igstAc] = await Promise.all(['GST_OUTPUT_CGST', 'GST_OUTPUT_SGST', 'GST_OUTPUT_IGST'].map((k) => ledgerFor(tx, 'SALES', k)));
  const round = P(s.roundOff);
  const roundAc = round ? await ledgerFor(tx, 'SALES', 'ROUND_OFF') : null;
  // Sales value per ledger: Ledger Posting Setup may send a product category to its own sales ledger
  const saleLines = await tx.saleLine.findMany({ where: { saleId: s.id }, select: { categoryId: true, taxable: true, netWt: true } });
  const bySales = new Map();
  for (const l of saleLines) {
    const acc = await ledgerFor(tx, 'SALES', 'SALES', l.categoryId);
    const x = bySales.get(acc.id) || { amount: 0, weight: 0 };
    x.amount += P(l.taxable); x.weight += mg(l.netWt);
    bySales.set(acc.id, x);
  }
  const lines = [
    ...pays.map((p) => ({ accountId: p.accountId, debit: p.amount, credit: 0, narration: `${p.label}${p.reference ? ` · ${p.reference}` : ''}` })),
    ...[...bySales].map(([accountId, x]) => ({ accountId, debit: 0, credit: x.amount, weight: x.weight, narration: `Sales ${s.invoiceNo}` })),
    { accountId: cgstAc.id, debit: 0, credit: P(s.cgst) }, { accountId: sgstAc.id, debit: 0, credit: P(s.sgst) }, { accountId: igstAc.id, debit: 0, credit: P(s.igst) },
    ...(round ? [{ accountId: roundAc.id, debit: round < 0 ? -round : 0, credit: round > 0 ? round : 0, narration: 'Round off' }] : []),
  ];
  const v = await postVoucherInTx(tx, user, { type: 'SALES', date: s.date, branchId: s.branchId, referenceNo: s.invoiceNo, narration: `Sale ${s.invoiceNo} to ${s.customerName}`, partyAccountId: ledger?.id || null, lines });
  await tx.voucher.update({ where: { id: v.id }, data: { entryType: 'SALES', partyGstin: s.customerGstin, taxableAmount: s.taxable, cgst: s.cgst, sgst: s.sgst, igst: s.igst } });
  await tx.sale.update({ where: { id: s.id }, data: { voucherId: v.id } });
  await tx.salePayment.createMany({ data: pays.map((p) => ({ saleId: s.id, methodId: p.methodId || null, type: p.type, label: p.label, accountId: p.accountId, amount: money(p.amount), reference: p.reference || null, advanceId: p.advanceId || null })) });
}

/**
 * B2B Sales POS and Wholesale Billing: priced and invoiced in one step, on the party's account.
 * The whole amount is due from the party (Sundry Debtors); payments are collected later.
 */
export async function invoice(user, b = {}) {
  if (b.kind !== 'B2B' && b.kind !== 'WHOLESALE') bad('Choose B2B or wholesale');
  const x = await prepare(prisma, user, b);
  const today = new Date(`${todayIST()}T00:00:00.000Z`);
  const fy = financialYear(today);
  let dueDate = null;
  if (b.dueDate) {
    dueDate = new Date(`${String(b.dueDate).slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(dueDate.getTime()) || iso(dueDate) < todayIST()) bad('Due date must be today or later');
  }
  const prefix = `${b.kind === 'B2B' ? 'B2B' : 'WS'}/${x.branch.code || 'BR'}`;
  const s = await withNumber('sale', 'estimateNo', prefix, fy, async (tx, no) => {
    const { seriesId, invoiceNo } = await issueInvoiceNo(tx, { gstRegistrationId: x.branch.gst.id, docType: 'TAX_INVOICE', scope: x.buyer.customerGstin ? 'B2B' : 'B2C', financialYear: fy, branchId: x.branch.id });
    const total = x.t.total;
    const sale = await tx.sale.create({
      data: { ...saleData(x, b), kind: b.kind, status: 'INVOICED', estimateNo: no, invoiceNo, invoiceSeriesId: seriesId, financialYear: fy, date: today, createdById: user.id,
        invoicedById: user.id, invoicedAt: new Date(), paid: money(0), balance: money(total), dueDate, lines: { create: x.lines.map(lineData) } },
    });
    const n = await tx.stockPiece.updateMany({ where: { id: { in: x.lines.map((l) => l.pieceId) }, status: 'IN_STOCK', branchId: x.branch.id }, data: { status: 'SOLD' } });
    if (n.count !== x.lines.length) conflict('Some items on this bill were moved or sold by someone else; scan them again');
    await activity(tx, user, { ...sale, lines: x.lines }, 'SOLD', 'IN_STOCK', 'SOLD');
    const ledger = await customerLedgerInTx(tx, x.buyer.customer);
    await postSale(tx, user, sale, [{ type: 'CREDIT', label: 'On account', accountId: ledger.id, amount: total }], ledger);
    return sale;
  });
  return get(s.id);
}

// ── Reading ──────────────────────────────────────────────

/** A line priced by priceLines (paise / milligrams) */
const lineOut = (l) => ({
  pieceId: l.pieceId, barcode: l.barcode, name: l.name, hsn: l.hsn, purity: l.purity, designCode: l.designCode, qty: 1,
  grossWt: l.grossMg / 1000, netWt: l.netMg / 1000, stoneWt: l.stoneMg / 1000, rate: R(l.rate), priceSpec: l.priceSpec, mrp: l.mrp,
  metalValue: R(l.metal), making: R(l.making), stoneValue: R(l.stone), hmCharge: R(l.hm), discount: R(l.discount), maxDiscount: R(l.maxDiscount),
  taxable: R(l.taxable), gstRate: l.gstBp / 100, gst: R(l.gst), total: R(l.total), touch: l.touch ?? null,
});
/** A saved SaleLine row (Decimal columns) */
const savedLineOut = (l) => ({
  pieceId: l.pieceId, barcode: l.barcode, name: l.name, hsn: l.hsn, qty: l.qty, grossWt: G(l.grossWt), netWt: G(l.netWt), stoneWt: G(l.stoneWt), rate: R(P(l.rate)),
  priceSpec: l.priceSpec, mrp: l.mrp, metalValue: R(P(l.metalValue)), making: R(P(l.making)), stoneValue: R(P(l.stoneValue)), hmCharge: R(P(l.hmCharge)),
  discount: R(P(l.discount)), taxable: R(P(l.taxable)), gstRate: G(l.gstRate), gst: R(P(l.gst)), total: R(P(l.total)),
});
const totalsOut = (t) => ({ grossWt: t.grossMg / 1000, netWt: t.netMg / 1000, stoneWt: t.stoneMg / 1000, discount: R(t.discount), taxable: R(t.taxable), gst: R(t.gst),
  cgst: R(t.cgst), sgst: R(t.sgst), igst: R(t.igst), roundOff: R(t.roundOff), total: R(t.total) });

async function namesFor(rows) {
  const u = (a) => [...new Set(a.filter(Boolean))];
  const [branches, users] = await Promise.all([
    prisma.branch.findMany({ where: { id: { in: u(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: u(rows.flatMap((r) => [r.salesmanId, r.createdById, r.invoicedById])) } }, select: { id: true, name: true } }),
  ]);
  return { b: new Map(branches.map((x) => [x.id, x.name])), u: new Map(users.map((x) => [x.id, x.name])) };
}
const saleOut = (s, n) => ({
  id: s.id, kind: s.kind, status: s.status, estimateNo: s.estimateNo, invoiceNo: s.invoiceNo, financialYear: s.financialYear, date: iso(s.date), createdAt: s.createdAt, invoicedAt: s.invoicedAt,
  branchId: s.branchId, branch: n.b.get(s.branchId) || '—', customerId: s.customerId, customerName: s.customerName, customerPhone: s.customerPhone, customerGstin: s.customerGstin,
  placeOfSupply: s.placeOfSupply, salesmanId: s.salesmanId, salesman: n.u.get(s.salesmanId) || null, createdBy: n.u.get(s.createdById) || null, invoicedBy: n.u.get(s.invoicedById) || null,
  deliveryMode: s.deliveryMode, deliveryAddress: s.deliveryAddress, marriagePurchase: s.marriagePurchase, note: s.note, cancelReason: s.cancelReason,
  grossWt: G(s.grossWt), netWt: G(s.netWt), stoneWt: G(s.stoneWt), discount: R(P(s.discount)), taxable: R(P(s.taxable)), cgst: R(P(s.cgst)), sgst: R(P(s.sgst)), igst: R(P(s.igst)),
  roundOff: R(P(s.roundOff)), total: R(P(s.total)), paid: R(P(s.paid)), balance: R(P(s.balance)), dueDate: iso(s.dueDate), items: s.lines?.length ?? s._count?.lines ?? 0,
});

export async function get(id) {
  const s = await prisma.sale.findUnique({ where: { id }, include: { lines: { orderBy: { sortOrder: 'asc' } }, payments: { orderBy: { createdAt: 'asc' } } } });
  if (!s) notFound('Bill not found');
  const n = await namesFor([s]);
  const branch = await prisma.branch.findUnique({ where: { id: s.branchId }, select: { name: true, address: true, phone: true, gstRegistrationId: true, companyId: true } });
  const [gst, company] = await Promise.all([
    branch?.gstRegistrationId ? prisma.gstRegistration.findUnique({ where: { id: branch.gstRegistrationId }, select: { gstin: true, legalName: true, tradeName: true, address: true, state: true, stateCode: true } }) : null,
    branch?.companyId ? prisma.company.findUnique({ where: { id: branch.companyId }, select: { name: true, phone: true, email: true, logo: true } }) : null,
  ]);
  return { ...saleOut(s, n), lines: s.lines.map(savedLineOut), payments: s.payments.map((p) => ({ id: p.id, type: p.type, label: p.label, amount: R(P(p.amount)), reference: p.reference })),
    seller: { branch: branch?.name, address: branch?.address || gst?.address || null, phone: branch?.phone || company?.phone || null, company: company?.name || gst?.legalName || null,
      gstin: gst?.gstin || null, legalName: gst?.legalName || null, tradeName: gst?.tradeName || null, state: gst?.state || null, stateCode: gst?.stateCode || null, logo: company?.logo || null } };
}

/** Queue / history. q: { status (comma list), kind, branchId, search, from, to, customerId, page, limit } */
export async function list(q = {}) {
  const take = Math.min(q.export === 'true' ? 5000 : 100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  const st = String(q.status || '').split(',').filter(Boolean);
  if (st.length) and.push({ status: { in: st } });
  if (q.kind) and.push({ kind: q.kind });
  if (q.branchId) and.push({ branchId: q.branchId });
  if (q.customerId) and.push({ customerId: q.customerId });
  if (q.from) and.push({ date: { gte: new Date(`${String(q.from).slice(0, 10)}T00:00:00.000Z`) } });
  if (q.to) and.push({ date: { lte: new Date(`${String(q.to).slice(0, 10)}T00:00:00.000Z`) } });
  const s = text(q.search, 60);
  if (s) and.push({ OR: [{ estimateNo: { contains: s.toUpperCase() } }, { invoiceNo: { contains: s.toUpperCase() } }, { customerName: { contains: s, mode: 'insensitive' } }, { customerPhone: { contains: s.replace(/\D/g, '') || s } }] });
  const where = and.length ? { AND: and } : {};
  const [total, rows, sum] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take, include: { _count: { select: { lines: true } } } }),
    prisma.sale.aggregate({ where, _sum: { grossWt: true, netWt: true, taxable: true, total: true, balance: true } }),
  ]);
  const n = await namesFor(rows);
  return { data: rows.map((r) => saleOut(r, n)), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { count: total, grossWt: G(sum._sum.grossWt), netWt: G(sum._sum.netWt), taxable: R(P(sum._sum.taxable)), total: R(P(sum._sum.total)), balance: R(P(sum._sum.balance)) } };
}

/** Sales Dashboard: invoiced bills in a date range, by category, payment method and salesman */
export async function dashboard(q = {}) {
  const from = String(q.from || todayIST()).slice(0, 10), to = String(q.to || todayIST()).slice(0, 10);
  if (from > to) bad('From date must be before To date');
  const where = { status: 'INVOICED', date: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) }, ...(q.branchId && { branchId: q.branchId }) };
  const sales = await prisma.sale.findMany({ where, take: 20000, select: { id: true, total: true, salesmanId: true, lines: { select: { categoryId: true, netWt: true, stoneWt: true, total: true } }, payments: { select: { label: true, type: true, amount: true } } } });
  const cats = new Map(), pays = new Map(), men = new Map();
  let revenue = 0;
  for (const s of sales) {
    revenue += P(s.total);
    for (const l of s.lines) { const c = cats.get(l.categoryId) || { netMg: 0, stoneMg: 0, total: 0, pieces: 0 }; c.netMg += mg(l.netWt); c.stoneMg += mg(l.stoneWt); c.total += P(l.total); c.pieces++; cats.set(l.categoryId, c); }
    for (const p of s.payments) { const x = pays.get(p.label) || { type: p.type, total: 0, count: 0 }; x.total += P(p.amount); x.count++; pays.set(p.label, x); }
    const m = men.get(s.salesmanId) || { bills: 0, total: 0 }; m.bills++; m.total += P(s.total); men.set(s.salesmanId, m);
  }
  const [cm, um] = await Promise.all([
    prisma.productMaster.findMany({ where: { id: { in: [...cats.keys()].filter(Boolean) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: [...men.keys()].filter(Boolean) } }, select: { id: true, name: true } }),
  ]);
  const cn = new Map(cm.map((x) => [x.id, x.name])), un = new Map(um.map((x) => [x.id, x.name]));
  const categories = [...cats].map(([id, c]) => ({ categoryId: id, category: cn.get(id) || 'Uncategorised', pieces: c.pieces, netWt: c.netMg / 1000, stoneWt: c.stoneMg / 1000, total: R(c.total) })).sort((a, b) => b.total - a.total);
  return {
    from, to, bills: sales.length, revenue: R(revenue), categories,
    categoryTotal: { pieces: categories.reduce((x, c) => x + c.pieces, 0), netWt: [...cats.values()].reduce((x, c) => x + c.netMg, 0) / 1000, stoneWt: [...cats.values()].reduce((x, c) => x + c.stoneMg, 0) / 1000, total: categories.reduce((x, c) => x + c.total, 0) },
    payments: [...pays].map(([label, p]) => ({ label, type: p.type, count: p.count, total: R(p.total) })).sort((a, b) => b.total - a.total),
    salesmen: [...men].map(([id, m]) => ({ salesmanId: id, salesman: un.get(id) || 'Not set', bills: m.bills, total: R(m.total) })).sort((a, b) => b.total - a.total),
  };
}

/** One barcode for the POS scan box, priced, without saving */
export async function piece(user, branchId, barcode) {
  const [l] = await priceLines(prisma, user, branchId, [{ barcode, discount: 0 }]);
  return lineOut(l);
}
