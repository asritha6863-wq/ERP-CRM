import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise, mulDivRound } from '../finance/money.js';
import { financialYear, postVoucherInTx, systemAccountInTx, supplierLedgerInTx } from '../finance/finance.service.js';
import { withNumber, names, checkBranch, todayIST } from './stock.service.js';

/**
 * Inventory → old gold, job work and melting.
 * Each branch holds two metal pools outside finished stock: OLD_GOLD (bought from customers) and FINE_GOLD (bars from melting).
 * A pool's balance is the sum of its MetalMovement rows. Weights are kept in milligrams, money in paise.
 *   Old gold purchase  → waits for approval; approval adds OLD_GOLD and posts Finance (Dr Old Gold Purchase, Cr cash / bank)
 *   Old gold metal sale → takes metal out and posts a sales invoice to the refiner (CGST 1.5% + SGST 1.5%)
 *   Job work issue     → metal goes to a karigar
 *   Melting issue      → OLD_GOLD goes to the melter; the receipt brings FINE_GOLD back with recovery % and loss
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const day = (v, label, { future = false } = {}) => {
  const s = v || todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) bad(`${label} must be a date`);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  if (!future && iso(d) > todayIST()) bad(`${label} cannot be in the future`);
  return d;
};
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const reasonOf = (v) => { const r = text(v, 300); if (!r || r.length < 3) bad('Enter a reason'); return r; };
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => m / 1000;
const R = (d) => dbToPaise(d) / 100;
const W = (d) => g(mg(d));

export const METALS = ['OLD_GOLD', 'FINE_GOLD'];
export const PROCESS_TYPES = ['MAKING', 'REPAIR', 'POLISHING', 'STONE_SETTING', 'PLATING', 'OTHER'];
const METAL_NAME = { OLD_GOLD: 'Old gold', FINE_GOLD: 'Fine gold' };

/** touch % as milli-percent (91.6% → 91600), checked to be above 0 and at most 100 */
function touchOf(v, label) {
  const t = toMilli(v, label);
  if (t <= 0 || t > 100000) bad(`${label} must be more than 0 and at most 100`);
  return t;
}
/** pure = net × touch ÷ 100 */
export const pureOf = (netMg, touchMilli) => mulDivRound(netMg, touchMilli, 100000);
const weights = (l, row) => {
  const gross = toMilli(l.grossWt, `${row} gross weight`);
  if (gross <= 0) bad(`${row}: enter the gross weight`);
  const stone = toMilli(l.stoneWt ?? 0, `${row} stone weight`);
  const net = l.netWt === undefined || l.netWt === null || l.netWt === '' ? gross - stone : toMilli(l.netWt, `${row} net weight`);
  if (net <= 0) bad(`${row}: net weight must be more than 0`);
  if (net > gross) bad(`${row}: net weight cannot be more than gross weight`);
  const touch = touchOf(l.touch, `${row} touch`);
  return { gross, stone: gross - net, net, touch, pure: pureOf(net, touch) };
};

async function supplier(id, label) {
  if (!id) bad(`Choose the ${label}`);
  const s = await prisma.productMaster.findFirst({ where: { id, type: 'SUPPLIER' }, select: { id: true, name: true, isActive: true } });
  if (!s) bad(`${label[0].toUpperCase()}${label.slice(1)} not found`);
  if (!s.isActive) bad(`"${s.name}" is inactive`);
  return s;
}
async function payAccount(method, id, allowCredit) {
  const methods = allowCredit ? ['CREDIT', 'CASH', 'BANK'] : ['CASH', 'BANK'];
  if (!methods.includes(method)) bad('Choose the payment method');
  if (method === 'CREDIT') return null;
  const label = method === 'CASH' ? 'cash' : 'bank';
  if (!id) bad(`Choose the ${label} account`);
  const a = await prisma.financeAccount.findUnique({ where: { id }, select: { id: true, group: true, isActive: true } });
  if (!a || a.group !== (method === 'CASH' ? 'CASH_IN_HAND' : 'BANK_ACCOUNTS') || !a.isActive) bad(`Choose an active ${label} account`);
  return a;
}

// ── Metal pool ───────────────────────────────────────────

/** Locks the pool for this transaction, then returns its balance in mg */
async function poolBalance(tx, branchId, metal) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`metal:${branchId}:${metal}`}))`;
  const s = (await tx.metalMovement.aggregate({ where: { branchId, metal }, _sum: { grossWt: true, netWt: true, pureWt: true } }))._sum;
  return { gross: mg(s.grossWt), net: mg(s.netWt), pure: mg(s.pureWt) };
}
const movement = (branchId, metal, sign, w, sourceType, sourceId) => ({
  branchId, metal, grossWt: milliToString(sign * w.gross), netWt: milliToString(sign * w.net), pureWt: milliToString(sign * w.pure), sourceType, sourceId,
});
/** Takes metal out of a pool, refusing if the pool doesn't hold that much */
async function takeOut(tx, branchId, metal, w, sourceType, sourceId) {
  const bal = await poolBalance(tx, branchId, metal);
  if (w.gross > bal.gross || w.net > bal.net || w.pure > bal.pure) {
    bad(`${METAL_NAME[metal]}: only ${g(bal.gross).toFixed(3)} g gross / ${g(bal.pure).toFixed(3)} g pure at this branch`);
  }
  await tx.metalMovement.create({ data: movement(branchId, metal, -1, w, sourceType, sourceId) });
}
/** Reverses every movement a document made (for cancelling). Metal that came in must still be in the pool. */
async function reverse(tx, sourceTypes, sourceId, cancelType, blockedMsg) {
  const moves = await tx.metalMovement.findMany({ where: { sourceId, sourceType: { in: sourceTypes } } });
  for (const m of moves) {
    const w = { gross: mg(m.grossWt), net: mg(m.netWt), pure: mg(m.pureWt) };
    if (w.gross > 0) {
      const bal = await poolBalance(tx, m.branchId, m.metal);
      if (w.gross > bal.gross || w.net > bal.net || w.pure > bal.pure) bad(blockedMsg);
    }
    await tx.metalMovement.create({ data: movement(m.branchId, m.metal, -1, w, cancelType, sourceId) });
  }
}

/** Query: { branchId? } → [{ branchId, branch, metal, grossWt, netWt, pureWt }] */
export async function poolBalances(q = {}) {
  const rows = await prisma.metalMovement.groupBy({
    by: ['branchId', 'metal'], where: q.branchId ? { branchId: q.branchId } : {}, _sum: { grossWt: true, netWt: true, pureWt: true },
  });
  const n = await names({ branches: rows.map((r) => r.branchId) });
  return rows.map((r) => ({ branchId: r.branchId, branch: n.branch.get(r.branchId) || '—', metal: r.metal, grossWt: W(r._sum.grossWt), netWt: W(r._sum.netWt), pureWt: W(r._sum.pureWt) }))
    .filter((r) => r.grossWt !== 0 || r.pureWt !== 0);
}

const pageOf = (q) => { const take = Math.min(100, Math.max(1, +q.limit || 25)); const page = Math.max(1, +q.page || 1); return { take, page, skip: (page - 1) * take }; };
const pages = (total, take) => Math.max(1, Math.ceil(total / take));

// ── Old gold purchase ────────────────────────────────────

/** Body: { branchId, date?, customerId?, customerName, customerPhone?, idProof?, paymentMethod CASH|BANK, paymentAccountId, deduction?, remarks?,
 *          lines: [{ description, purityId?, qty?, grossWt, stoneWt?, netWt?, touch, rate }] }. rate is per gram of pure gold. */
export async function createOldGoldPurchase(user, b) {
  const date = day(b.date, 'Purchase date');
  const branchId = await checkBranch(b.branchId);
  let customerName = text(b.customerName, 120);
  if (b.customerId) {
    const c = await prisma.customer.findUnique({ where: { id: b.customerId }, select: { firstName: true, lastName: true, phone: true } });
    if (!c) bad('Customer not found');
    customerName = customerName || `${c.firstName} ${c.lastName}`.trim();
    b.customerPhone = b.customerPhone || c.phone;
  }
  if (!customerName) bad('Enter the customer name');
  const phone = text(b.customerPhone, 20);
  if (phone && !/^[+\d][\d\s-]{6,19}$/.test(phone)) bad('Enter a valid phone number');
  await payAccount(b.paymentMethod, b.paymentAccountId, false);
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter(Boolean);
  if (!raw.length) bad('Add at least one item');
  if (raw.length > 100) bad('At most 100 items');
  const lines = raw.map((l, i) => {
    const row = `Line ${i + 1}`;
    const description = text(l.description, 120);
    if (!description) bad(`${row}: enter the item description`);
    const qty = l.qty === undefined || l.qty === '' ? 1 : Number(l.qty);
    if (!Number.isInteger(qty) || qty < 1) bad(`${row}: quantity must be a whole number of 1 or more`);
    const w = weights(l, row);
    const rate = toPaise(l.rate, `${row} rate`);
    if (rate <= 0) bad(`${row}: enter the rate per gram`);
    return { description, purityId: l.purityId || null, qty, ...w, rate, amount: mulDivRound(rate, w.pure, 1000), sortOrder: i };
  });
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const value = sum('amount');
  const deduction = toPaise(b.deduction ?? 0, 'Deduction');
  if (deduction >= value) bad('The deduction must be less than the purchase value');
  const fy = financialYear(date);
  const row = await withNumber('oldGoldPurchase', 'purchaseNo', 'OGP', fy, (tx, purchaseNo) => tx.oldGoldPurchase.create({ data: {
    purchaseNo, financialYear: fy, branchId, date, customerId: b.customerId || null, customerName, customerPhone: phone, idProof: text(b.idProof, 60),
    paymentMethod: b.paymentMethod, paymentAccountId: b.paymentAccountId, grossWt: milliToString(sum('gross')), netWt: milliToString(sum('net')),
    pureWt: milliToString(sum('pure')), value: paiseToString(value), deduction: paiseToString(deduction), total: paiseToString(value - deduction),
    remarks: text(b.remarks, 500), createdById: user.id,
    lines: { create: lines.map((l) => ({ description: l.description, purityId: l.purityId, qty: l.qty, grossWt: milliToString(l.gross), stoneWt: milliToString(l.stone),
      netWt: milliToString(l.net), touch: milliToString(l.touch), pureWt: milliToString(l.pure), rate: paiseToString(l.rate), amount: paiseToString(l.amount), sortOrder: l.sortOrder })) },
  } }));
  return getOldGoldPurchase(row.id);
}

/** Approve (adds the gold to the branch's OLD_GOLD pool and posts Finance) or reject a pending purchase */
export async function decideOldGoldPurchase(user, id, { decision, note } = {}) {
  if (!['APPROVE', 'REJECT'].includes(decision)) bad('Choose approve or reject');
  const why = decision === 'REJECT' ? reasonOf(note) : text(note, 300);
  const p = await prisma.oldGoldPurchase.findUnique({ where: { id }, include: { lines: true } });
  if (!p) notFound('Purchase not found');
  if (p.status !== 'PENDING') bad(`This purchase is already ${p.status.toLowerCase()}`);
  await prisma.$transaction(async (tx) => {
    const upd = await tx.oldGoldPurchase.updateMany({ where: { id, status: 'PENDING' }, data: { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', decidedById: user.id, decidedAt: new Date(), decisionNote: why } });
    if (!upd.count) bad('Someone else just decided this purchase');
    if (decision === 'REJECT') return;
    await tx.metalMovement.create({ data: movement(p.branchId, 'OLD_GOLD', 1, { gross: mg(p.grossWt), net: mg(p.netWt), pure: mg(p.pureWt) }, 'OG_PURCHASE', id) });
    const total = dbToPaise(p.total);
    const voucher = await postVoucherInTx(tx, user, {
      type: 'PURCHASE', date: p.date, branchId: p.branchId, referenceNo: p.purchaseNo, partyAccountId: p.paymentAccountId,
      narration: `Old gold purchase ${p.purchaseNo} from ${p.customerName}`,
      lines: [
        { accountId: (await systemAccountInTx(tx, 'OLD_GOLD_PURCHASE')).id, debit: total, credit: 0, weight: mg(p.pureWt), narration: 'Old gold bought' },
        { accountId: p.paymentAccountId, debit: 0, credit: total, weight: 0, narration: `Paid to ${p.customerName}` },
      ],
    });
    await tx.oldGoldPurchase.update({ where: { id }, data: { voucherId: voucher.id } });
  });
  return getOldGoldPurchase(id);
}

/** Pending: just closed. Approved: the gold must still be in the pool; the voucher is cancelled. */
export async function cancelOldGoldPurchase(user, id, reason) {
  const why = reasonOf(reason);
  const p = await prisma.oldGoldPurchase.findUnique({ where: { id } });
  if (!p) notFound('Purchase not found');
  if (!['PENDING', 'APPROVED'].includes(p.status)) bad(`This purchase is already ${p.status.toLowerCase()}`);
  await prisma.$transaction(async (tx) => {
    const upd = await tx.oldGoldPurchase.updateMany({ where: { id, status: p.status }, data: { status: 'CANCELLED', decisionNote: why, decidedById: user.id, decidedAt: new Date() } });
    if (!upd.count) bad('This purchase was just changed by someone else');
    if (p.status !== 'APPROVED') return;
    await reverse(tx, ['OG_PURCHASE'], id, 'OG_PURCHASE_CANCEL', 'This old gold has already been sold, melted or issued, so the purchase cannot be cancelled');
    if (p.voucherId) await tx.voucher.update({ where: { id: p.voucherId }, data: { status: 'CANCELLED', cancelReason: `Old gold purchase ${p.purchaseNo} cancelled: ${why}`, cancelledAt: new Date() } });
  });
  return getOldGoldPurchase(id);
}

async function purchasesOut(rows) {
  const n = await names({ branches: rows.map((r) => r.branchId), users: rows.flatMap((r) => [r.createdById, r.decidedById]), masters: rows.flatMap((r) => r.lines.map((l) => l.purityId)) });
  const [accounts, vouchers] = await Promise.all([
    prisma.financeAccount.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.paymentAccountId))] } }, select: { id: true, name: true } }),
    prisma.voucher.findMany({ where: { id: { in: rows.map((r) => r.voucherId).filter(Boolean) } }, select: { id: true, voucherNo: true } }),
  ]);
  const acc = new Map(accounts.map((a) => [a.id, a.name])), vch = new Map(vouchers.map((v) => [v.id, v.voucherNo]));
  return rows.map((r) => ({
    id: r.id, purchaseNo: r.purchaseNo, date: iso(r.date), status: r.status, branchId: r.branchId, branch: n.branch.get(r.branchId) || '—',
    customerId: r.customerId, customerName: r.customerName, customerPhone: r.customerPhone, idProof: r.idProof,
    paymentMethod: r.paymentMethod, paymentAccount: acc.get(r.paymentAccountId) || '—', grossWt: W(r.grossWt), netWt: W(r.netWt), pureWt: W(r.pureWt),
    value: R(r.value), deduction: R(r.deduction), total: R(r.total), remarks: r.remarks, createdBy: n.user.get(r.createdById) || null, createdAt: r.createdAt,
    decidedBy: n.user.get(r.decidedById) || null, decidedAt: r.decidedAt, decisionNote: r.decisionNote, voucherNo: vch.get(r.voucherId) || null,
    lines: [...r.lines].sort((a, b) => a.sortOrder - b.sortOrder).map((l) => ({ id: l.id, description: l.description, purity: n.master.get(l.purityId) || null, qty: l.qty,
      grossWt: W(l.grossWt), stoneWt: W(l.stoneWt), netWt: W(l.netWt), touch: W(l.touch), pureWt: W(l.pureWt), rate: R(l.rate), amount: R(l.amount) })),
  }));
}
export async function getOldGoldPurchase(id) {
  const r = await prisma.oldGoldPurchase.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Purchase not found');
  return (await purchasesOut([r]))[0];
}
/** Query: { status? (comma list), branchId?, search?, page? } → also counts per status */
export async function listOldGoldPurchases(q = {}) {
  const { take, page, skip } = pageOf(q);
  const statuses = String(q.status || '').split(',').filter(Boolean);
  const base = { ...(q.branchId && { branchId: q.branchId }) };
  const s = text(q.search, 60);
  const where = { ...base, ...(statuses.length && { status: { in: statuses } }),
    ...(s && { OR: [{ purchaseNo: { contains: s, mode: 'insensitive' } }, { customerName: { contains: s, mode: 'insensitive' } }, { customerPhone: { contains: s } }] }) };
  const [total, rows, grouped] = await Promise.all([
    prisma.oldGoldPurchase.count({ where }),
    prisma.oldGoldPurchase.findMany({ where, include: { lines: true }, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.oldGoldPurchase.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
  ]);
  const counts = Object.fromEntries(grouped.map((x) => [x.status, x._count._all]));
  return { data: await purchasesOut(rows), total, page, pages: pages(total, take), counts };
}

// ── Old gold metal sale (to refiners) ────────────────────

const SALE_GST_BP = 150; // 1.5% CGST + 1.5% SGST, in basis points

/** Body: { branchId, refinerId, date?, paymentMethod CREDIT|CASH|BANK, paymentAccountId?, remarks?, lines: [{ metal, grossWt, netWt?, stoneWt?, touch, rate }] } */
export async function createOldGoldSale(user, b) {
  const date = day(b.date, 'Sale date');
  const branchId = await checkBranch(b.branchId);
  const refiner = await supplier(b.refinerId, 'refiner');
  const method = b.paymentMethod || 'CREDIT';
  await payAccount(method, b.paymentAccountId, true);
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter(Boolean);
  if (!raw.length) bad('Add at least one lot');
  if (raw.length > 50) bad('At most 50 lots');
  const lines = raw.map((l, i) => {
    const row = `Lot ${i + 1}`;
    if (!METALS.includes(l.metal)) bad(`${row}: choose old gold or fine gold`);
    const w = weights(l, row);
    const rate = toPaise(l.rate, `${row} rate`);
    if (rate <= 0) bad(`${row}: enter the rate per gram`);
    return { metal: l.metal, ...w, rate, amount: mulDivRound(rate, w.pure, 1000), sortOrder: i };
  });
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const taxable = sum('amount');
  const cgst = mulDivRound(taxable, SALE_GST_BP, 10000), sgst = cgst;
  const total = taxable + cgst + sgst;
  const fy = financialYear(date);
  const row = await withNumber('oldGoldSale', 'saleNo', 'OGS', fy, async (tx, saleNo) => {
    const created = await tx.oldGoldSale.create({ data: {
      saleNo, financialYear: fy, branchId, refinerId: refiner.id, date, paymentMethod: method, paymentAccountId: method === 'CREDIT' ? null : b.paymentAccountId,
      grossWt: milliToString(sum('gross')), netWt: milliToString(sum('net')), pureWt: milliToString(sum('pure')),
      taxable: paiseToString(taxable), cgst: paiseToString(cgst), sgst: paiseToString(sgst), total: paiseToString(total), remarks: text(b.remarks, 500), createdById: user.id,
      lines: { create: lines.map((l) => ({ metal: l.metal, grossWt: milliToString(l.gross), netWt: milliToString(l.net), touch: milliToString(l.touch), pureWt: milliToString(l.pure),
        rate: paiseToString(l.rate), amount: paiseToString(l.amount), sortOrder: l.sortOrder })) },
    } });
    const need = new Map();
    for (const l of lines) { const x = need.get(l.metal) || { gross: 0, net: 0, pure: 0 }; x.gross += l.gross; x.net += l.net; x.pure += l.pure; need.set(l.metal, x); }
    for (const [metal, w] of [...need].sort(([a], [c]) => a.localeCompare(c))) await takeOut(tx, branchId, metal, w, 'OG_SALE', created.id);
    // Finance: Dr refiner (or cash / bank), Cr Old Gold Sales and output GST
    const party = method === 'CREDIT' ? await supplierLedgerInTx(tx, refiner.name) : { id: b.paymentAccountId };
    const voucher = await postVoucherInTx(tx, user, {
      type: 'SALES', date, branchId, referenceNo: saleNo, partyAccountId: party.id, narration: `Old gold metal sale ${saleNo} to ${refiner.name}`,
      lines: [
        { accountId: party.id, debit: total, credit: 0, weight: 0, narration: method === 'CREDIT' ? 'Receivable from refiner' : 'Received' },
        { accountId: (await systemAccountInTx(tx, 'OLD_GOLD_SALES')).id, debit: 0, credit: taxable, weight: sum('pure'), narration: 'Metal sold' },
        { accountId: (await systemAccountInTx(tx, 'GST_OUTPUT_CGST')).id, debit: 0, credit: cgst, weight: 0, narration: 'Output CGST 1.5%' },
        { accountId: (await systemAccountInTx(tx, 'GST_OUTPUT_SGST')).id, debit: 0, credit: sgst, weight: 0, narration: 'Output SGST 1.5%' },
      ],
    });
    return tx.oldGoldSale.update({ where: { id: created.id }, data: { voucherId: voucher.id } });
  });
  return getOldGoldSale(row.id);
}

export async function cancelOldGoldSale(user, id, reason) {
  const why = reasonOf(reason);
  const s = await prisma.oldGoldSale.findUnique({ where: { id } });
  if (!s) notFound('Sale not found');
  if (s.status !== 'POSTED') bad('This sale is already cancelled');
  await prisma.$transaction(async (tx) => {
    const upd = await tx.oldGoldSale.updateMany({ where: { id, status: 'POSTED' }, data: { status: 'CANCELLED', cancelReason: why } });
    if (!upd.count) bad('This sale was just cancelled by someone else');
    await reverse(tx, ['OG_SALE'], id, 'OG_SALE_CANCEL', '');
    if (s.voucherId) await tx.voucher.update({ where: { id: s.voucherId }, data: { status: 'CANCELLED', cancelReason: `Old gold sale ${s.saleNo} cancelled: ${why}`, cancelledAt: new Date() } });
  });
  return getOldGoldSale(id);
}

async function salesOut(rows) {
  const n = await names({ branches: rows.map((r) => r.branchId), masters: rows.map((r) => r.refinerId), users: rows.map((r) => r.createdById) });
  const vouchers = await prisma.voucher.findMany({ where: { id: { in: rows.map((r) => r.voucherId).filter(Boolean) } }, select: { id: true, voucherNo: true } });
  const vch = new Map(vouchers.map((v) => [v.id, v.voucherNo]));
  return rows.map((r) => ({
    id: r.id, saleNo: r.saleNo, date: iso(r.date), status: r.status, cancelReason: r.cancelReason, branch: n.branch.get(r.branchId) || '—', refinerId: r.refinerId,
    refiner: n.master.get(r.refinerId) || '—', paymentMethod: r.paymentMethod, grossWt: W(r.grossWt), netWt: W(r.netWt), pureWt: W(r.pureWt),
    taxable: R(r.taxable), cgst: R(r.cgst), sgst: R(r.sgst), total: R(r.total), voucherNo: vch.get(r.voucherId) || null, remarks: r.remarks,
    createdBy: n.user.get(r.createdById) || null, createdAt: r.createdAt,
    lines: [...r.lines].sort((a, b) => a.sortOrder - b.sortOrder).map((l) => ({ id: l.id, metal: l.metal, grossWt: W(l.grossWt), netWt: W(l.netWt), touch: W(l.touch), pureWt: W(l.pureWt), rate: R(l.rate), amount: R(l.amount) })),
  }));
}
export async function getOldGoldSale(id) {
  const r = await prisma.oldGoldSale.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Sale not found');
  return (await salesOut([r]))[0];
}
export async function listOldGoldSales(q = {}) {
  const { take, page, skip } = pageOf(q);
  const s = text(q.search, 60);
  const where = { ...(q.status && { status: q.status }), ...(q.branchId && { branchId: q.branchId }), ...(q.refinerId && { refinerId: q.refinerId }),
    ...(s && { saleNo: { contains: s, mode: 'insensitive' } }) };
  const [total, rows] = await Promise.all([
    prisma.oldGoldSale.count({ where }),
    prisma.oldGoldSale.findMany({ where, include: { lines: true }, orderBy: { createdAt: 'desc' }, skip, take }),
  ]);
  return { data: await salesOut(rows), total, page, pages: pages(total, take) };
}

// ── Job work issue ───────────────────────────────────────

/** Body: { branchId, karigarId, date?, dueDate?, processType, metal, grossWt, stoneWt?, netWt?, touch, rateFixing FIX|UNFIX, rate?, wastagePct?, labourPerG?, remarks? } */
export async function createJobWork(user, b) {
  const date = day(b.date, 'Issue date');
  const dueDate = b.dueDate ? day(b.dueDate, 'Due date', { future: true }) : null;
  if (dueDate && dueDate < date) bad('The due date cannot be before the issue date');
  const branchId = await checkBranch(b.branchId);
  const karigar = await supplier(b.karigarId, 'karigar');
  if (!PROCESS_TYPES.includes(b.processType)) bad('Choose the process type');
  if (!METALS.includes(b.metal)) bad('Choose the metal to issue');
  const w = weights(b, 'Issue');
  const rateFixing = b.rateFixing || 'UNFIX';
  if (!['FIX', 'UNFIX'].includes(rateFixing)) bad('Choose fix or unfix');
  const rate = rateFixing === 'FIX' ? toPaise(b.rate, 'Rate') : 0;
  if (rateFixing === 'FIX' && rate <= 0) bad('Enter the fixed rate per gram');
  const wastage = toMilli(b.wastagePct ?? 0, 'Wastage %');
  if (wastage > 100000) bad('Wastage % must be at most 100');
  const fy = financialYear(date);
  const row = await withNumber('jobWorkIssue', 'issueNo', 'JW', fy, async (tx, issueNo) => {
    const created = await tx.jobWorkIssue.create({ data: {
      issueNo, financialYear: fy, branchId, karigarId: karigar.id, date, dueDate, processType: b.processType, metal: b.metal,
      grossWt: milliToString(w.gross), netWt: milliToString(w.net), touch: milliToString(w.touch), pureWt: milliToString(w.pure),
      rateFixing, rate: paiseToString(rate), metalValue: paiseToString(mulDivRound(rate, w.pure, 1000)), wastagePct: milliToString(wastage),
      labourPerG: paiseToString(toPaise(b.labourPerG ?? 0, 'Labour per gram')), remarks: text(b.remarks, 500), createdById: user.id,
    } });
    await takeOut(tx, branchId, b.metal, w, 'JOB_ISSUE', created.id);
    return created;
  });
  return getJobWork(row.id);
}

export async function cancelJobWork(user, id, reason) {
  const why = reasonOf(reason);
  const j = await prisma.jobWorkIssue.findUnique({ where: { id } });
  if (!j) notFound('Job work issue not found');
  if (j.status !== 'ISSUED') bad('This issue is already cancelled');
  await prisma.$transaction(async (tx) => {
    const upd = await tx.jobWorkIssue.updateMany({ where: { id, status: 'ISSUED' }, data: { status: 'CANCELLED', cancelReason: why } });
    if (!upd.count) bad('This issue was just cancelled by someone else');
    await reverse(tx, ['JOB_ISSUE'], id, 'JOB_ISSUE_CANCEL', '');
  });
  return getJobWork(id);
}

async function jobsOut(rows) {
  const n = await names({ branches: rows.map((r) => r.branchId), masters: rows.map((r) => r.karigarId), users: rows.map((r) => r.createdById) });
  return rows.map((r) => ({
    id: r.id, issueNo: r.issueNo, date: iso(r.date), dueDate: iso(r.dueDate), status: r.status, cancelReason: r.cancelReason, branch: n.branch.get(r.branchId) || '—',
    karigarId: r.karigarId, karigar: n.master.get(r.karigarId) || '—', processType: r.processType, metal: r.metal,
    grossWt: W(r.grossWt), netWt: W(r.netWt), touch: W(r.touch), pureWt: W(r.pureWt), rateFixing: r.rateFixing, rate: R(r.rate), metalValue: R(r.metalValue),
    wastagePct: W(r.wastagePct), labourPerG: R(r.labourPerG), remarks: r.remarks, createdBy: n.user.get(r.createdById) || null, createdAt: r.createdAt,
  }));
}
export async function getJobWork(id) {
  const r = await prisma.jobWorkIssue.findUnique({ where: { id } });
  if (!r) notFound('Job work issue not found');
  return (await jobsOut([r]))[0];
}
export async function listJobWork(q = {}) {
  const { take, page, skip } = pageOf(q);
  const s = text(q.search, 60);
  const where = { ...(q.status && { status: q.status }), ...(q.branchId && { branchId: q.branchId }), ...(q.karigarId && { karigarId: q.karigarId }),
    ...(q.processType && { processType: q.processType }), ...(s && { issueNo: { contains: s, mode: 'insensitive' } }) };
  const [total, rows] = await Promise.all([
    prisma.jobWorkIssue.count({ where }),
    prisma.jobWorkIssue.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
  ]);
  return { data: await jobsOut(rows), total, page, pages: pages(total, take) };
}

// ── Melting ──────────────────────────────────────────────

/** Body: { branchId, melterName, date?, grossWt, stoneWt?, netWt?, touch, remarks? }. Old gold leaves the pool. */
export async function createMeltingIssue(user, b) {
  const date = day(b.date, 'Issue date');
  const branchId = await checkBranch(b.branchId);
  const melterName = text(b.melterName, 120);
  if (!melterName) bad('Enter who is melting the gold');
  const w = weights(b, 'Issue');
  const fy = financialYear(date);
  const row = await withNumber('meltingBatch', 'batchNo', 'MB', fy, async (tx, batchNo) => {
    const created = await tx.meltingBatch.create({ data: {
      batchNo, financialYear: fy, branchId, melterName, issueDate: date, issuedGross: milliToString(w.gross), issuedNet: milliToString(w.net),
      issuedTouch: milliToString(w.touch), issuedPure: milliToString(w.pure), remarks: text(b.remarks, 500), createdById: user.id,
    } });
    await takeOut(tx, branchId, 'OLD_GOLD', w, 'MELT_ISSUE', created.id);
    return created;
  });
  return getMeltingBatch(row.id);
}

/** Recovery % = received pure ÷ issued pure × 100 (3 decimals); loss = issued pure − received pure */
export function recovery(issuedPureMg, receivedPureMg) {
  return { recoveryMilli: issuedPureMg > 0 ? mulDivRound(receivedPureMg, 100000, issuedPureMg) : 0, lossMg: issuedPureMg - receivedPureMg };
}

/** Body: { date?, receivedWt, touch, remarks? }. The bar comes back as FINE_GOLD. */
export async function receiveMelting(user, id, b) {
  const m = await prisma.meltingBatch.findUnique({ where: { id } });
  if (!m) notFound('Melting batch not found');
  if (m.status !== 'ISSUED') bad(`This batch is already ${m.status.toLowerCase()}`);
  const date = day(b.date, 'Receipt date');
  if (date < m.issueDate) bad('The receipt date cannot be before the issue date');
  const bar = toMilli(b.receivedWt, 'Received weight');
  if (bar <= 0) bad('Enter the received bar weight');
  if (bar > mg(m.issuedGross)) bad('The bar cannot weigh more than the gold issued');
  const touch = touchOf(b.touch, 'Received touch');
  const pure = pureOf(bar, touch);
  const issuedPure = mg(m.issuedPure);
  if (pure > issuedPure) bad(`The bar holds ${g(pure).toFixed(3)} g pure, more than the ${g(issuedPure).toFixed(3)} g issued. Check the weight and touch.`);
  const { recoveryMilli, lossMg } = recovery(issuedPure, pure);
  await prisma.$transaction(async (tx) => {
    const upd = await tx.meltingBatch.updateMany({ where: { id, status: 'ISSUED' }, data: {
      status: 'RECEIVED', receiptDate: date, receivedWt: milliToString(bar), receivedTouch: milliToString(touch), receivedPure: milliToString(pure),
      recoveryPct: milliToString(recoveryMilli), lossPure: milliToString(lossMg), receivedById: user.id, ...(b.remarks && { remarks: text(b.remarks, 500) }),
    } });
    if (!upd.count) bad('This batch was just received by someone else');
    await tx.metalMovement.create({ data: movement(m.branchId, 'FINE_GOLD', 1, { gross: bar, net: bar, pure }, 'MELT_RECEIPT', id) });
  });
  return getMeltingBatch(id);
}

/** Only while the gold is still with the melter: it goes back to the OLD_GOLD pool */
export async function cancelMelting(user, id, reason) {
  const why = reasonOf(reason);
  const m = await prisma.meltingBatch.findUnique({ where: { id } });
  if (!m) notFound('Melting batch not found');
  if (m.status !== 'ISSUED') bad(m.status === 'RECEIVED' ? 'This batch has been received and cannot be cancelled' : 'This batch is already cancelled');
  await prisma.$transaction(async (tx) => {
    const upd = await tx.meltingBatch.updateMany({ where: { id, status: 'ISSUED' }, data: { status: 'CANCELLED', cancelReason: why } });
    if (!upd.count) bad('This batch was just changed by someone else');
    await reverse(tx, ['MELT_ISSUE'], id, 'MELT_ISSUE_CANCEL', '');
  });
  return getMeltingBatch(id);
}

async function batchesOut(rows) {
  const n = await names({ branches: rows.map((r) => r.branchId), users: rows.flatMap((r) => [r.createdById, r.receivedById]) });
  const opt = (d) => (d === null || d === undefined ? null : W(d));
  return rows.map((r) => ({
    id: r.id, batchNo: r.batchNo, status: r.status, cancelReason: r.cancelReason, branchId: r.branchId, branch: n.branch.get(r.branchId) || '—', melterName: r.melterName,
    issueDate: iso(r.issueDate), issuedGross: W(r.issuedGross), issuedNet: W(r.issuedNet), issuedTouch: W(r.issuedTouch), issuedPure: W(r.issuedPure),
    receiptDate: iso(r.receiptDate), receivedWt: opt(r.receivedWt), receivedTouch: opt(r.receivedTouch), receivedPure: opt(r.receivedPure),
    recoveryPct: opt(r.recoveryPct), lossPure: opt(r.lossPure), remarks: r.remarks, createdBy: n.user.get(r.createdById) || null, receivedBy: n.user.get(r.receivedById) || null, createdAt: r.createdAt,
  }));
}
export async function getMeltingBatch(id) {
  const r = await prisma.meltingBatch.findUnique({ where: { id } });
  if (!r) notFound('Melting batch not found');
  return (await batchesOut([r]))[0];
}
/** Query: { status?, branchId?, search?, page? } → also totals over received batches */
export async function listMeltingBatches(q = {}) {
  const { take, page, skip } = pageOf(q);
  const s = text(q.search, 60);
  const base = { ...(q.branchId && { branchId: q.branchId }) };
  const where = { ...base, ...(q.status && { status: q.status }),
    ...(s && { OR: [{ batchNo: { contains: s, mode: 'insensitive' } }, { melterName: { contains: s, mode: 'insensitive' } }] }) };
  const [total, rows, received, grouped] = await Promise.all([
    prisma.meltingBatch.count({ where }),
    prisma.meltingBatch.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.meltingBatch.aggregate({ where: { ...base, status: 'RECEIVED' }, _sum: { issuedPure: true, receivedPure: true, lossPure: true } }),
    prisma.meltingBatch.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
  ]);
  const issuedPure = mg(received._sum.issuedPure), receivedPure = mg(received._sum.receivedPure);
  return {
    data: await batchesOut(rows), total, page, pages: pages(total, take),
    counts: Object.fromEntries(grouped.map((x) => [x.status, x._count._all])),
    summary: { issuedPure: g(issuedPure), receivedPure: g(receivedPure), lossPure: g(mg(received._sum.lossPure)), recoveryPct: g(recovery(issuedPure, receivedPure).recoveryMilli) },
  };
}
