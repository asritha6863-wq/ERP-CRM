import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise, mulDivRound } from '../finance/money.js';
import { financialYear, postVoucherInTx, systemAccountInTx, supplierLedgerInTx } from '../finance/finance.service.js';

/**
 * Inventory → wholesale and retail purchase entries and returns.
 *
 * Valuation of one line (all amounts in paise, weights in milligrams):
 *   net        = gross − stone − other metal
 *   pure       = net × touch % ÷ 100
 *   metal      = rate × (pure when touchwise, else net)        — 0 on an UNFIX purchase (rate not fixed)
 *   making     = metal × making % + net × making per gram + qty × piece rate
 *   taxable    = metal + making + stone value
 *   GST        = taxable × GST % (0 when tax free); split CGST / SGST
 * The bill adds other charges (taxable at 3%). Saving posts a Finance voucher and moves stock.
 */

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
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => m / 1000;
const rupees = (p) => p / 100;
const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
const CHARGE_GST = 300; // other charges: 3%, in hundredths of a percent

export const PREFIX = { WHOLESALE: { PURCHASE: 'WP', RETURN: 'WPR' }, RETAIL: { PURCHASE: 'RP', RETURN: 'RPR' } };
export const PURCHASE_TYPES = { FIX: 'Fix Purchase (rate fixed)', UNFIX: 'Unfix (metal on account)' };
export const PAYMENT_METHODS = ['CREDIT', 'CASH', 'BANK'];

/** Values for one line. Pure function, also used by the screen preview. Inputs are strings/numbers as typed. */
export function calcLine(l, { touchwise, purchaseType, taxFree }, row = 'Line') {
  const qty = Number(l.qty ?? 1);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100000) bad(`${row}: quantity must be a whole number of 1 or more`);
  const gross = toMilli(l.grossWt ?? 0, `${row} gross weight`);
  const stone = toMilli(l.stoneWt ?? 0, `${row} stone weight`);
  const other = toMilli(l.otherWt ?? 0, `${row} other metal weight`);
  if (gross <= 0) bad(`${row}: enter the gross weight`);
  const net = gross - stone - other;
  if (net < 0) bad(`${row}: stone and other metal weigh more than the gross weight`);
  const touch = toMilli(l.touch ?? 0, `${row} touch`); // thousandths of a percent
  if (touch <= 0 || touch > 100000) bad(`${row}: touch must be more than 0 and at most 100`);
  const pure = mulDivRound(net, touch, 100000);
  const rate = toPaise(l.rate ?? 0, `${row} rate`);
  if (purchaseType === 'FIX' && rate <= 0) bad(`${row}: enter the rate`);
  const metal = purchaseType === 'UNFIX' ? 0 : mulDivRound(rate, touchwise ? pure : net, 1000);
  const mkPct = toPaise(l.mkPct ?? 0, `${row} making %`); // hundredths of a percent
  if (mkPct > 10000) bad(`${row}: making % cannot be more than 100`);
  const mkPerG = toPaise(l.mkPerG ?? 0, `${row} making per gram`);
  const pcRate = toPaise(l.pcRate ?? 0, `${row} piece rate`);
  const making = mulDivRound(metal, mkPct, 10000) + mulDivRound(mkPerG, net, 1000) + qty * pcRate;
  const stoneValue = toPaise(l.stoneValue ?? 0, `${row} stone value`);
  const gstRate = taxFree ? 0 : Number(l.gstRate ?? 3);
  if (!GST_RATES.includes(gstRate)) bad(`${row}: GST % must be one of ${GST_RATES.join(', ')}`);
  const taxable = metal + making + stoneValue;
  const tax = mulDivRound(taxable, Math.round(gstRate * 100), 10000);
  return { qty, gross, stone, other, net, touch, pure, rate, metal, mkPct, mkPerG, pcRate, making, stoneValue, gstRate, taxable, tax };
}

/** Bill totals from calculated lines and other charges (paise) */
export function calcTotals(lines, charges, taxFree) {
  const chargeSum = charges.reduce((s, c) => s + c.amount, 0);
  const chargeTax = taxFree ? 0 : mulDivRound(chargeSum, CHARGE_GST, 10000);
  const taxable = lines.reduce((s, l) => s + l.taxable, 0) + chargeSum;
  const tax = lines.reduce((s, l) => s + l.tax, 0) + chargeTax;
  const cgst = Math.floor(tax / 2);
  return {
    grossWt: lines.reduce((s, l) => s + l.gross, 0), netWt: lines.reduce((s, l) => s + l.net, 0), pureWt: lines.reduce((s, l) => s + l.pure, 0),
    charges: chargeSum, taxable, tax, cgst, sgst: tax - cgst, total: taxable + tax,
  };
}

/** Creates a record with the next number (PREFIX/FY/0001); retries on a number clash (bill or voucher) */
async function withNumber(prefix, fy, build) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const last = await tx.purchaseBill.findFirst({ where: { financialYear: fy, billNo: { startsWith: `${prefix}/` } }, orderBy: { createdAt: 'desc' }, select: { billNo: true } });
        const seq = last ? Number(last.billNo.split('/').pop()) || 0 : 0;
        return build(tx, `${prefix}/${fy}/${String(seq + 1).padStart(4, '0')}`);
      }, { timeout: 20000 });
    } catch (e) {
      if (e?.code === 'P2002' && /billNo|voucherNo/.test(String(e?.meta?.target || ''))) continue;
      throw e;
    }
  }
  throw { statusCode: 409, message: 'Could not get a bill number; please try again' };
}

async function looseBalance(tx, productId, branchId) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`loose:${productId}:${branchId}`}))`;
  const s = (await tx.looseStockMovement.aggregate({ where: { productId, branchId }, _sum: { qty: true, grossWt: true, netWt: true } }))._sum;
  return { qty: s.qty || 0, gross: mg(s.grossWt), net: mg(s.netWt) };
}

async function clean(kind, direction, b) {
  if (!PREFIX[kind]) bad('Unknown purchase kind');
  if (!['PURCHASE', 'RETURN'].includes(direction)) bad('Unknown direction');
  const date = day(b.date || todayIST(), direction === 'RETURN' ? 'Return date' : 'Invoice date');
  if (iso(date) > todayIST()) bad('The date cannot be in the future');
  if (!b.branchId || !(await prisma.branch.count({ where: { id: b.branchId } }))) bad('Choose the branch');
  if (!b.supplierId) bad('Choose the supplier');
  const supplier = await prisma.productMaster.findFirst({ where: { id: b.supplierId, type: 'SUPPLIER' }, select: { id: true, name: true, isActive: true } });
  if (!supplier) bad('Supplier not found');
  if (!supplier.isActive) bad(`Supplier "${supplier.name}" is inactive`);
  const invoiceNo = text(b.invoiceNo, 40);
  if (direction === 'PURCHASE' && !invoiceNo) bad('Enter the supplier invoice number');
  const invoiceDate = day(b.invoiceDate, 'Supplier invoice date');
  if (invoiceDate && invoiceDate > date) bad('The supplier invoice date cannot be after the entry date');
  const purchaseType = b.purchaseType || 'FIX';
  if (!PURCHASE_TYPES[purchaseType]) bad('Choose the purchase type');
  const paymentMethod = b.paymentMethod || 'CREDIT';
  if (!PAYMENT_METHODS.includes(paymentMethod)) bad('Choose the payment method');
  if (purchaseType === 'UNFIX' && paymentMethod !== 'CREDIT') bad('An unfix purchase must be on credit: the metal is owed to the supplier');
  let paymentAccount = null;
  if (paymentMethod !== 'CREDIT') {
    if (!b.paymentAccountId) bad(`Choose the ${paymentMethod === 'CASH' ? 'cash' : 'bank'} account`);
    paymentAccount = await prisma.financeAccount.findUnique({ where: { id: b.paymentAccountId }, select: { id: true, group: true, isActive: true } });
    if (!paymentAccount || paymentAccount.group !== (paymentMethod === 'CASH' ? 'CASH_IN_HAND' : 'BANK_ACCOUNTS') || !paymentAccount.isActive) bad(`Choose an active ${paymentMethod === 'CASH' ? 'cash' : 'bank'} account`);
  }
  let ledgerAccountId = null;
  if (b.ledgerAccountId) {
    const l = await prisma.financeAccount.findUnique({ where: { id: b.ledgerAccountId }, select: { id: true, group: true, isActive: true } });
    if (!l || !['PURCHASE_ACCOUNTS', 'DIRECT_EXPENSES'].includes(l.group) || !l.isActive) bad('The transaction setup ledger must be an active purchase or direct expense account');
    ledgerAccountId = l.id;
  }
  const touchwise = !!b.touchwise, taxFree = !!b.taxFree;
  const opts = { touchwise, purchaseType, taxFree };
  const globalRate = toPaise(b.globalRate ?? 0, 'Global rate');
  const charges = (Array.isArray(b.otherCharges) ? b.otherCharges : []).filter((c) => c && (c.label || c.amount)).map((c, i) => {
    const label = text(c.label, 60);
    if (!label) bad(`Other charge ${i + 1}: enter a name`);
    const amount = toPaise(c.amount, `Other charge ${i + 1}`);
    if (amount <= 0) bad(`Other charge ${i + 1}: enter an amount`);
    return { label, amount };
  });
  if (charges.length > 10) bad('At most 10 other charges');

  const raw = (Array.isArray(b.lines) ? b.lines : []).filter((l) => l && (l.productId || l.pieceId));
  if (!raw.length) bad(direction === 'RETURN' ? 'Scan or add at least one item to return' : 'Add at least one item');
  if (raw.length > 300) bad('At most 300 lines');
  const productIds = raw.map((l) => l.productId).filter(Boolean);
  const pieceIds = raw.map((l) => l.pieceId).filter(Boolean);
  if (direction === 'PURCHASE' && pieceIds.length) bad('Purchase entries take products, not stock pieces');
  if (new Set(pieceIds).size !== pieceIds.length) bad('The same piece is on the return twice');
  const [products, pieces] = await Promise.all([
    productIds.length ? prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, nonBarcode: true, purityId: true, hsnCode: true } }) : [],
    pieceIds.length ? prisma.stockPiece.findMany({ where: { id: { in: pieceIds } }, select: { id: true, barcode: true, status: true, branchId: true, modelId: true, model: { select: { purityId: true } } } }) : [],
  ]);
  const pm = new Map(products.map((p) => [p.id, p])), sm = new Map(pieces.map((p) => [p.id, p]));
  const lines = raw.map((l, i) => {
    const row = `Line ${i + 1}`;
    let head;
    if (l.pieceId) {
      const p = sm.get(l.pieceId);
      if (!p) bad(`${row}: piece not found`);
      if (p.status !== 'IN_STOCK' || p.branchId !== b.branchId) bad(`${row}: ${p.barcode} is not in stock at this branch`);
      head = { pieceId: p.id, barcode: p.barcode, modelId: p.modelId, productId: null, purityId: p.model?.purityId || null, hsn: text(l.hsn, 10) };
    } else {
      const p = pm.get(l.productId);
      if (!p) bad(`${row}: product not found`);
      if (direction === 'RETURN' && !p.nonBarcode) bad(`${row}: ${p.name} is barcoded. Scan the barcode of the piece being returned.`);
      head = { productId: p.id, loose: p.nonBarcode, name: p.name, purityId: l.purityId || p.purityId || null, hsn: text(l.hsn, 10) || p.hsnCode || null };
    }
    return { ...head, ...calcLine(l, opts, row), sortOrder: i };
  });
  const totals = calcTotals(lines, charges, taxFree);
  if (purchaseType === 'FIX' && totals.total <= 0) bad('The bill total must be more than ₹0');

  let prnId = null;
  if (b.prnId) {
    if (kind !== 'RETAIL' || direction !== 'PURCHASE') bad('Only retail purchase entries can be linked to a PRN');
    const prn = await prisma.purchaseReceipt.findUnique({ where: { id: b.prnId }, select: { id: true, status: true, supplierId: true, receiptNo: true } });
    if (!prn) bad('Purchase receipt not found');
    if (prn.status !== 'PENDING') bad(`${prn.receiptNo} is already ${prn.status.toLowerCase()}`);
    if (prn.supplierId !== supplier.id) bad(`${prn.receiptNo} is from a different supplier`);
    prnId = prn.id;
  }
  let originalBillId = null;
  if (b.originalBillId) {
    if (direction !== 'RETURN') bad('Only returns link to a purchase voucher');
    const o = await prisma.purchaseBill.findUnique({ where: { id: b.originalBillId }, select: { id: true, status: true, supplierId: true, direction: true, kind: true } });
    if (!o || o.direction !== 'PURCHASE' || o.kind !== kind) bad('Purchase voucher not found');
    if (o.status !== 'POSTED') bad('That purchase voucher is cancelled');
    if (o.supplierId !== supplier.id) bad('That purchase voucher is from a different supplier');
    originalBillId = o.id;
  }
  if (direction === 'PURCHASE') {
    const dup = await prisma.purchaseBill.findFirst({ where: { direction: 'PURCHASE', status: 'POSTED', supplierId: supplier.id, invoiceNo: { equals: invoiceNo, mode: 'insensitive' } }, select: { billNo: true } });
    if (dup) bad(`Invoice ${invoiceNo} from ${supplier.name} is already entered (${dup.billNo})`);
  }
  return { kind, direction, date, branchId: b.branchId, supplier, invoiceNo, invoiceDate, purchaseType, paymentMethod, paymentAccountId: paymentAccount?.id || null,
    ledgerAccountId, touchwise, taxFree, globalRate, charges, lines, totals, prnId, originalBillId, remarks: text(b.remarks, 500) };
}

const lineData = (l) => ({
  productId: l.productId, pieceId: l.pieceId || null, barcode: l.barcode || null, modelId: l.modelId || null, purityId: l.purityId, hsn: l.hsn, qty: l.qty,
  grossWt: milliToString(l.gross), stoneWt: milliToString(l.stone), otherWt: milliToString(l.other), netWt: milliToString(l.net),
  touch: milliToString(l.touch), pureWt: milliToString(l.pure), rate: paiseToString(l.rate), mkPct: paiseToString(l.mkPct), mkPerG: paiseToString(l.mkPerG),
  pcRate: paiseToString(l.pcRate), stoneValue: paiseToString(l.stoneValue), gstRate: String(l.gstRate), metalValue: paiseToString(l.metal),
  making: paiseToString(l.making), taxable: paiseToString(l.taxable), tax: paiseToString(l.tax), sortOrder: l.sortOrder,
});

/** Body: see clean(). kind WHOLESALE | RETAIL, direction PURCHASE | RETURN */
export async function createBill(user, kind, direction, b) {
  const d = await clean(kind, direction, b);
  const fy = financialYear(d.date);
  const t = d.totals;
  const bill = await withNumber(PREFIX[kind][direction], fy, async (tx, billNo) => {
    const created = await tx.purchaseBill.create({ data: {
      billNo, financialYear: fy, kind, direction, supplierId: d.supplier.id, branchId: d.branchId, date: d.date, invoiceNo: d.invoiceNo, invoiceDate: d.invoiceDate,
      purchaseType: d.purchaseType, paymentMethod: d.paymentMethod, paymentAccountId: d.paymentAccountId, ledgerAccountId: d.ledgerAccountId,
      touchwise: d.touchwise, taxFree: d.taxFree, globalRate: paiseToString(d.globalRate), otherCharges: d.charges.map((c) => ({ label: c.label, amount: rupees(c.amount) })),
      prnId: d.prnId, originalBillId: d.originalBillId, grossWt: milliToString(t.grossWt), netWt: milliToString(t.netWt), pureWt: milliToString(t.pureWt),
      taxable: paiseToString(t.taxable), cgst: paiseToString(t.cgst), sgst: paiseToString(t.sgst), total: paiseToString(t.total), remarks: d.remarks, createdById: user.id,
      lines: { create: d.lines.map(lineData) },
    } });

    // Finance: purchase debits the purchase ledger and input GST, credits the supplier (or cash / bank); a return is the reverse
    const party = d.paymentMethod === 'CREDIT' ? await supplierLedgerInTx(tx, d.supplier.name) : { id: d.paymentAccountId };
    const ledger = d.ledgerAccountId || (await systemAccountInTx(tx, direction === 'RETURN' ? 'PURCHASE_RETURNS' : 'PURCHASE')).id;
    const [cgstAcc, sgstAcc] = [(await systemAccountInTx(tx, 'GST_INPUT_CGST')).id, (await systemAccountInTx(tx, 'GST_INPUT_SGST')).id];
    const metalWt = d.purchaseType === 'UNFIX' ? t.pureWt : 0; // metal owed to / returned to the supplier
    const side = (debit, amount, weight) => (debit ? { debit: amount, credit: 0, weight } : { debit: 0, credit: amount, weight });
    const isPurchase = direction === 'PURCHASE';
    const voucher = await postVoucherInTx(tx, user, {
      type: isPurchase ? 'PURCHASE' : 'PURCHASE_RETURN', date: d.date, branchId: d.branchId, referenceNo: billNo, partyAccountId: party.id,
      originalInvoiceNo: d.invoiceNo, originalInvoiceDate: d.invoiceDate, narration: `${kind === 'RETAIL' ? 'Retail' : 'Wholesale'} ${isPurchase ? 'purchase' : 'purchase return'} ${billNo}${d.invoiceNo ? ` · invoice ${d.invoiceNo}` : ''}`,
      lines: [
        { accountId: ledger, ...side(isPurchase, t.taxable, metalWt), narration: isPurchase ? 'Purchase value' : 'Purchase return value' },
        { accountId: cgstAcc, ...side(isPurchase, t.cgst, 0), narration: 'Input CGST' },
        { accountId: sgstAcc, ...side(isPurchase, t.sgst, 0), narration: 'Input SGST' },
        { accountId: party.id, ...side(!isPurchase, t.total, metalWt), narration: d.paymentMethod === 'CREDIT' ? (isPurchase ? 'Supplier payable' : 'Debit note to supplier') : (isPurchase ? 'Paid' : 'Refund received') },
      ],
    });

    // Stock
    for (const l of d.lines) {
      if (isPurchase && l.loose) {
        await tx.looseStockMovement.create({ data: { productId: l.productId, branchId: d.branchId, qty: l.qty, grossWt: milliToString(l.gross), stoneWt: milliToString(l.stone), netWt: milliToString(l.net), sourceType: 'PURCHASE', sourceId: created.id } });
      } else if (!isPurchase && l.productId) {
        const bal = await looseBalance(tx, l.productId, d.branchId);
        if (l.gross > bal.gross || l.net > bal.net || l.qty > bal.qty) bad(`${l.name}: only ${g(bal.gross).toFixed(3)} g gross / ${bal.qty} pcs in stock at this branch`);
        await tx.looseStockMovement.create({ data: { productId: l.productId, branchId: d.branchId, qty: -l.qty, grossWt: milliToString(-l.gross), stoneWt: milliToString(-l.stone), netWt: milliToString(-l.net), sourceType: 'PURCHASE_RETURN', sourceId: created.id } });
      }
    }
    const pieceIds = d.lines.filter((l) => l.pieceId).map((l) => l.pieceId);
    if (pieceIds.length) {
      const moved = await tx.stockPiece.updateMany({ where: { id: { in: pieceIds }, status: 'IN_STOCK', branchId: d.branchId }, data: { status: 'RETURNED' } });
      if (moved.count !== pieceIds.length) bad('Some pieces were just moved or sold by someone else; refresh and try again');
    }
    if (d.prnId) {
      const c = await tx.purchaseReceipt.updateMany({ where: { id: d.prnId, status: 'PENDING' }, data: { status: 'CONVERTED' } });
      if (!c.count) bad('That purchase receipt was just converted by someone else');
    }
    return tx.purchaseBill.update({ where: { id: created.id }, data: { voucherId: voucher.id } });
  });
  return getBill(bill.id);
}

/** Cancels a bill: its voucher is cancelled, and stock, pieces and the PRN go back to how they were */
export async function cancelBill(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason for cancelling');
  const bill = await prisma.purchaseBill.findUnique({ where: { id }, include: { lines: true } });
  if (!bill) notFound('Bill not found');
  if (bill.status !== 'POSTED') bad('This bill is already cancelled');
  await prisma.$transaction(async (tx) => {
    const upd = await tx.purchaseBill.updateMany({ where: { id, status: 'POSTED' }, data: { status: 'CANCELLED', cancelReason: why } });
    if (!upd.count) bad('This bill was just cancelled by someone else');
    if (bill.voucherId) await tx.voucher.update({ where: { id: bill.voucherId }, data: { status: 'CANCELLED', cancelReason: `Purchase ${bill.billNo} cancelled: ${why}`, cancelledAt: new Date() } });
    const moves = await tx.looseStockMovement.findMany({ where: { sourceId: id, sourceType: { in: ['PURCHASE', 'PURCHASE_RETURN'] } } });
    for (const m of moves) {
      if (m.qty > 0 || mg(m.grossWt) > 0) {
        // Taking purchased stock back out: it must still be there
        const bal = await looseBalance(tx, m.productId, m.branchId);
        if (mg(m.grossWt) > bal.gross || m.qty > bal.qty) bad('Some of the stock from this purchase has already been used, so it cannot be cancelled');
      }
      await tx.looseStockMovement.create({ data: { productId: m.productId, branchId: m.branchId, qty: -m.qty, grossWt: milliToString(-mg(m.grossWt)), stoneWt: milliToString(-mg(m.stoneWt)), netWt: milliToString(-mg(m.netWt)), sourceType: 'PURCHASE_CANCEL', sourceId: id } });
    }
    const pieceIds = bill.lines.filter((l) => l.pieceId).map((l) => l.pieceId);
    if (pieceIds.length) {
      const back = await tx.stockPiece.updateMany({ where: { id: { in: pieceIds }, status: 'RETURNED' }, data: { status: 'IN_STOCK' } });
      if (back.count !== pieceIds.length) bad('Some returned pieces have been changed since, so the return cannot be cancelled');
    }
    if (bill.prnId) await tx.purchaseReceipt.updateMany({ where: { id: bill.prnId, status: 'CONVERTED' }, data: { status: 'PENDING' } });
  });
  return getBill(id);
}

async function billsOut(rows) {
  const ids = (f) => [...new Set(rows.flatMap(f).filter(Boolean))];
  const [branches, masters, products, models, vouchers, bills, prns] = await Promise.all([
    prisma.branch.findMany({ where: { id: { in: ids((r) => [r.branchId]) } }, select: { id: true, name: true } }),
    prisma.productMaster.findMany({ where: { id: { in: ids((r) => [r.supplierId, ...r.lines.map((l) => l.purityId)]) } }, select: { id: true, name: true } }),
    prisma.product.findMany({ where: { id: { in: ids((r) => r.lines.map((l) => l.productId)) } }, select: { id: true, name: true, code: true } }),
    prisma.designModel.findMany({ where: { id: { in: ids((r) => r.lines.map((l) => l.modelId)) } }, select: { id: true, name: true } }),
    prisma.voucher.findMany({ where: { id: { in: ids((r) => [r.voucherId]) } }, select: { id: true, voucherNo: true } }),
    prisma.purchaseBill.findMany({ where: { id: { in: ids((r) => [r.originalBillId]) } }, select: { id: true, billNo: true } }),
    prisma.purchaseReceipt.findMany({ where: { id: { in: ids((r) => [r.prnId]) } }, select: { id: true, receiptNo: true } }),
  ]);
  const m = (list, k = 'name') => new Map(list.map((x) => [x.id, x[k]]));
  const [b, ms, p, md, v, ob, pr] = [m(branches), m(masters), new Map(products.map((x) => [x.id, x])), m(models), m(vouchers, 'voucherNo'), m(bills, 'billNo'), m(prns, 'receiptNo')];
  const W = (d) => g(mg(d)), R = (d) => rupees(dbToPaise(d));
  return rows.map((r) => ({
    id: r.id, billNo: r.billNo, kind: r.kind, direction: r.direction, status: r.status, cancelReason: r.cancelReason, date: iso(r.date),
    supplierId: r.supplierId, supplier: ms.get(r.supplierId) || '—', branchId: r.branchId, branch: b.get(r.branchId) || '—',
    invoiceNo: r.invoiceNo, invoiceDate: iso(r.invoiceDate), purchaseType: r.purchaseType, paymentMethod: r.paymentMethod, touchwise: r.touchwise, taxFree: r.taxFree,
    globalRate: R(r.globalRate), otherCharges: r.otherCharges || [], voucherId: r.voucherId, voucherNo: v.get(r.voucherId) || null,
    prnNo: pr.get(r.prnId) || null, originalBillNo: ob.get(r.originalBillId) || null, remarks: r.remarks,
    grossWt: W(r.grossWt), netWt: W(r.netWt), pureWt: W(r.pureWt), taxable: R(r.taxable), cgst: R(r.cgst), sgst: R(r.sgst), total: R(r.total),
    lines: r.lines.sort((x, y) => x.sortOrder - y.sortOrder).map((l) => ({
      id: l.id, item: l.productId ? p.get(l.productId)?.name || '—' : md.get(l.modelId) || '—', code: l.barcode || p.get(l.productId)?.code || null, purity: ms.get(l.purityId) || null,
      qty: l.qty, grossWt: W(l.grossWt), stoneWt: W(l.stoneWt), otherWt: W(l.otherWt), netWt: W(l.netWt), touch: W(l.touch), pureWt: W(l.pureWt),
      rate: R(l.rate), metalValue: R(l.metalValue), making: R(l.making), stoneValue: R(l.stoneValue), gstRate: Number(l.gstRate), taxable: R(l.taxable), tax: R(l.tax),
    })),
    createdAt: r.createdAt,
  }));
}

export async function getBill(id) {
  const r = await prisma.purchaseBill.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Bill not found');
  return (await billsOut([r]))[0];
}

/** Query: { kind, direction, status?, supplierId?, search?, page?, limit? } */
export async function listBills(q = {}) {
  if (!PREFIX[q.kind]) bad('Unknown purchase kind');
  const direction = q.direction === 'RETURN' ? 'RETURN' : 'PURCHASE';
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const and = [{ kind: q.kind, direction }];
  if (q.status) and.push({ status: q.status });
  if (q.supplierId) and.push({ supplierId: q.supplierId });
  const s = String(q.search || '').trim();
  if (s) {
    const sup = await prisma.productMaster.findMany({ where: { type: 'SUPPLIER', name: { contains: s, mode: 'insensitive' } }, select: { id: true }, take: 100 });
    and.push({ OR: [{ billNo: { contains: s, mode: 'insensitive' } }, { invoiceNo: { contains: s, mode: 'insensitive' } }, { supplierId: { in: sup.map((x) => x.id) } }] });
  }
  const where = { AND: and };
  const [total, rows, all] = await Promise.all([
    prisma.purchaseBill.count({ where }),
    prisma.purchaseBill.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take, include: { lines: true } }),
    prisma.purchaseBill.count({ where: { kind: q.kind, direction } }),
  ]);
  return { data: await billsOut(rows), total, all, page, pages: Math.max(1, Math.ceil(total / take)) };
}
