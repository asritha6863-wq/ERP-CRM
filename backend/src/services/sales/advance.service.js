import prisma from '../../utils/prisma.js';
import { toPaise, paiseToString, milliToString, dbToPaise, mulDivRound, toMilli } from '../finance/money.js';
import { financialYear, postVoucherInTx, customerLedgerInTx } from '../finance/finance.service.js';
import { withNumber, todayIST } from '../inventory/stock.service.js';

/**
 * Sales → Customer Advance. An advance is created PENDING (sent to the cash counter), becomes OPEN when paid,
 * and is used on bills (Cash Counter) or refunded until nothing is left (CLOSED). Only a PENDING advance can be cancelled.
 * Paying posts a RECEIPT: Dr cash / bank, Cr the customer's ledger (money held for them). No GST is due on advances for goods.
 * With a plan the advance books a weight of a purity at the board rate; the amount must be within the plan's % of that value.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const conflict = (message) => { throw { statusCode: 409, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const P = (d) => (d === null || d === undefined ? 0 : dbToPaise(d));
const R = (p) => p / 100;
const G = (d) => (d === null || d === undefined ? null : Number(d));
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const today = () => new Date(`${todayIST()}T00:00:00.000Z`);
const money = (p) => paiseToString(p);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
export const balanceOf = (a) => P(a.amount) - P(a.used) - P(a.refunded);

/**
 * Payment rows for money coming in or going out: [{ methodId, amount (rupees), reference }].
 * Only cash, card, UPI, bank and cheque methods with a ledger can be used.
 */
export async function moneyMethods(db, list, label = 'Payment') {
  const rows = (Array.isArray(list) ? list : []).filter((p) => p && Number(p.amount));
  if (!rows.length) bad(`Enter the ${label.toLowerCase()}`);
  const methods = await db.paymentMethod.findMany({ where: { id: { in: rows.map((p) => p.methodId).filter(Boolean) } } });
  const byId = new Map(methods.map((m) => [m.id, m]));
  return rows.map((p) => {
    const m = byId.get(p.methodId);
    if (!m || !m.isActive) bad('Choose an active payment method');
    if (!['CASH', 'CARD', 'UPI', 'BANK', 'CHEQUE'].includes(m.type)) bad(`${m.name} cannot be used here`);
    if (!m.ledgerAccountId) bad(`${m.name} has no ledger. Link one in Master → Finance & Rates → Payment Method.`);
    const amount = toPaise(p.amount, `${m.name} amount`);
    if (amount <= 0) bad(`${m.name} amount must be more than 0`);
    return { method: m, amount, reference: text(p.reference, 60) };
  });
}

/** b: { branchId, customerId, salesmanId, planId?, purityId?, bookedWt?, amount, note } */
export async function create(user, b = {}) {
  const branch = b.branchId ? await prisma.branch.findUnique({ where: { id: b.branchId }, select: { id: true, code: true } }) : null;
  if (!branch) bad('Choose the branch');
  if (!b.customerId || !(await prisma.customer.count({ where: { id: b.customerId } }))) bad('Choose the customer');
  if (b.salesmanId && !(await prisma.user.count({ where: { id: b.salesmanId, isActive: true } }))) bad('Salesman not found');
  const amount = toPaise(b.amount, 'Advance amount');
  if (amount <= 0) bad('Enter the advance amount');
  const date = today();
  let plan = null, purityId = null, boardRate = null, bookedWt = null, expiresAt = null;
  if (b.planId) {
    plan = await prisma.advancePlan.findUnique({ where: { id: b.planId } });
    if (!plan || !plan.isActive) bad('Choose an active advance plan');
    if (plan.branchIds?.length && !plan.branchIds.includes(branch.id)) bad(`${plan.name} is not offered at this branch`);
    if (!b.purityId) bad('Choose the purity being booked');
    const rate = await prisma.metalRate.findFirst({ where: { branchId: branch.id, purityId: b.purityId } });
    if (!rate) bad("Set today's rate for this purity in Master → Finance & Rates → Metal Rates");
    const wt = toMilli(b.bookedWt, 'Booked weight');
    if (wt <= 0) bad('Enter the weight being booked');
    const value = mulDivRound(P(rate.ratePerGram), wt, 1000);
    const min = mulDivRound(value, Math.round(Number(plan.advanceFrom) * 1000), 100000), max = mulDivRound(value, Math.round(Number(plan.advanceTo) * 1000), 100000);
    if (amount < min || amount > max) bad(`${plan.name} needs ${Number(plan.advanceFrom)}–${Number(plan.advanceTo)}% of ₹${R(value).toFixed(2)}: between ₹${R(min).toFixed(2)} and ₹${R(max).toFixed(2)}`);
    purityId = b.purityId; boardRate = rate.ratePerGram; bookedWt = milliToString(wt); expiresAt = addDays(date, plan.days);
  }
  const fy = financialYear(date);
  const a = await withNumber('customerAdvance', 'advanceNo', `ADV/${branch.code || 'BR'}`, fy, (tx, no) => tx.customerAdvance.create({ data: {
    advanceNo: no, financialYear: fy, date, kind: 'INITIAL', branchId: branch.id, customerId: b.customerId, salesmanId: b.salesmanId || null, planId: plan?.id || null, purityId,
    boardRate, bookedWt, amount: money(amount), used: money(0), refunded: money(0), status: 'PENDING', expiresAt, note: text(b.note, 300), createdById: user.id,
  }, select: { id: true } }));
  return get(a.id);
}

/** Adds money to an open advance: a new PENDING top-up row, paid at the cash counter like the first one */
export async function topUp(user, id, b = {}) {
  const p = await prisma.customerAdvance.findUnique({ where: { id } });
  if (!p) notFound('Advance not found');
  const parent = p.parentId ? await prisma.customerAdvance.findUnique({ where: { id: p.parentId } }) : p;
  if (parent.status !== 'OPEN') bad('Only an open advance can be topped up');
  const amount = toPaise(b.amount, 'Top-up amount');
  if (amount <= 0) bad('Enter the top-up amount');
  const branch = await prisma.branch.findUnique({ where: { id: parent.branchId }, select: { code: true } });
  const date = today(), fy = financialYear(date);
  const a = await withNumber('customerAdvance', 'advanceNo', `ADV/${branch?.code || 'BR'}`, fy, (tx, no) => tx.customerAdvance.create({ data: {
    advanceNo: no, financialYear: fy, date, kind: 'TOPUP', parentId: parent.id, branchId: parent.branchId, customerId: parent.customerId, salesmanId: parent.salesmanId, planId: parent.planId,
    purityId: parent.purityId, boardRate: parent.boardRate, amount: money(amount), used: money(0), refunded: money(0), status: 'PENDING', expiresAt: parent.expiresAt, note: text(b.note, 300), createdById: user.id,
  }, select: { id: true } }));
  return get(a.id);
}

/** Cash counter: payments adding up to the advance amount → OPEN, RECEIPT voucher */
export async function pay(user, id, b = {}) {
  const pays = await moneyMethods(prisma, b.payments, 'Payment');
  await prisma.$transaction(async (tx) => {
    const a = await tx.customerAdvance.findUnique({ where: { id } });
    if (!a) notFound('Advance not found');
    if (a.status !== 'PENDING') bad(a.status === 'CANCELLED' ? 'This advance was cancelled' : 'This advance is already paid');
    const total = pays.reduce((s, p) => s + p.amount, 0);
    if (total !== P(a.amount)) bad(`Payments add up to ₹${R(total).toFixed(2)} but the advance is ₹${R(P(a.amount)).toFixed(2)}`);
    const n = await tx.customerAdvance.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'OPEN', paidById: user.id, paidAt: new Date() } });
    if (n.count !== 1) conflict('This advance was just paid by someone else');
    if (a.parentId) await tx.customerAdvance.updateMany({ where: { id: a.parentId, status: 'CLOSED' }, data: { status: 'OPEN' } });
    const ledger = await customerLedgerInTx(tx, await tx.customer.findUnique({ where: { id: a.customerId } }));
    const v = await postVoucherInTx(tx, user, { type: 'RECEIPT', date: today(), branchId: a.branchId, referenceNo: a.advanceNo, narration: `Customer advance ${a.advanceNo}`, partyAccountId: ledger.id, lines: [
      ...pays.map((p) => ({ accountId: p.method.ledgerAccountId, debit: p.amount, credit: 0, narration: `${p.method.name}${p.reference ? ` · ${p.reference}` : ''}` })),
      { accountId: ledger.id, debit: 0, credit: total, narration: `Advance ${a.advanceNo}` },
    ] });
    await tx.customerAdvance.update({ where: { id }, data: { voucherId: v.id } });
  });
  return get(id);
}

/** Refunds what is left on an open advance (Repay): PAYMENT voucher Dr customer ledger, Cr cash / bank */
export async function refund(user, id, b = {}) {
  const pays = await moneyMethods(prisma, b.payments, 'Refund');
  await prisma.$transaction(async (tx) => {
    const a = await tx.customerAdvance.findUnique({ where: { id } });
    if (!a) notFound('Advance not found');
    if (a.status !== 'OPEN') bad('Only an open advance can be refunded');
    const total = pays.reduce((s, p) => s + p.amount, 0);
    const left = balanceOf(a);
    if (total > left) bad(`Only ₹${R(left).toFixed(2)} is left on this advance`);
    const refunded = P(a.refunded) + total;
    const n = await tx.customerAdvance.updateMany({ where: { id, status: 'OPEN', refunded: a.refunded }, data: { refunded: money(refunded), status: refunded + P(a.used) >= P(a.amount) ? 'CLOSED' : 'OPEN' } });
    if (n.count !== 1) conflict('This advance was just changed by someone else');
    const ledger = await customerLedgerInTx(tx, await tx.customer.findUnique({ where: { id: a.customerId } }));
    await postVoucherInTx(tx, user, { type: 'PAYMENT', date: today(), branchId: a.branchId, referenceNo: a.advanceNo, narration: `Advance refund ${a.advanceNo}`, partyAccountId: ledger.id, lines: [
      { accountId: ledger.id, debit: total, credit: 0, narration: `Refund of advance ${a.advanceNo}` },
      ...pays.map((p) => ({ accountId: p.method.ledgerAccountId, debit: 0, credit: p.amount, narration: `${p.method.name}${p.reference ? ` · ${p.reference}` : ''}` })),
    ] });
  });
  return get(id);
}

export async function cancel(user, id, reason) {
  const why = text(reason, 300);
  if (!why) bad('Enter the reason for cancelling');
  const n = await prisma.customerAdvance.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED', cancelReason: why } });
  if (n.count !== 1) bad('Only an unpaid advance can be cancelled; refund a paid one instead');
  return get(id);
}

/**
 * Uses open advances on a bill inside the caller's transaction (Cash Counter settlement).
 * uses: [{ advanceId, amount (paise) }]; every advance must be the bill customer's and have enough left.
 */
export async function useAdvancesInTx(tx, { customerId, uses }) {
  const out = [];
  for (const u of uses) {
    const a = await tx.customerAdvance.findUnique({ where: { id: u.advanceId } });
    if (!a || a.customerId !== customerId) bad('That advance does not belong to this customer');
    if (a.status !== 'OPEN') bad(`Advance ${a.advanceNo} is not open`);
    const left = balanceOf(a);
    if (u.amount > left) bad(`Only ₹${R(left).toFixed(2)} is left on advance ${a.advanceNo}`);
    const used = P(a.used) + u.amount;
    const n = await tx.customerAdvance.updateMany({ where: { id: a.id, status: 'OPEN', used: a.used }, data: { used: money(used), status: used + P(a.refunded) >= P(a.amount) ? 'CLOSED' : 'OPEN' } });
    if (n.count !== 1) conflict(`Advance ${a.advanceNo} was just changed by someone else`);
    out.push({ advance: a, amount: u.amount });
  }
  return out;
}

// ── Reading ──────────────────────────────────────────────

async function namesFor(rows) {
  const u = (a) => [...new Set(a.filter(Boolean))];
  const [cs, us, ps, ms, bs, parents] = await Promise.all([
    prisma.customer.findMany({ where: { id: { in: u(rows.map((r) => r.customerId)) } }, select: { id: true, title: true, firstName: true, lastName: true, phone: true } }),
    prisma.user.findMany({ where: { id: { in: u(rows.map((r) => r.salesmanId)) } }, select: { id: true, name: true } }),
    prisma.advancePlan.findMany({ where: { id: { in: u(rows.map((r) => r.planId)) } }, select: { id: true, name: true, advanceFrom: true, advanceTo: true } }),
    prisma.productMaster.findMany({ where: { id: { in: u(rows.map((r) => r.purityId)) } }, select: { id: true, name: true } }),
    prisma.branch.findMany({ where: { id: { in: u(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.customerAdvance.findMany({ where: { id: { in: u(rows.map((r) => r.parentId)) } }, select: { id: true, advanceNo: true } }),
  ]);
  const m = (l) => new Map(l.map((x) => [x.id, x]));
  return { c: m(cs), u: m(us), p: m(ps), pu: m(ms), b: m(bs), par: m(parents) };
}
const out = (a, n) => {
  const c = n.c.get(a.customerId);
  const left = balanceOf(a);
  const rate = a.boardRate ? P(a.boardRate) : 0;
  return {
    id: a.id, advanceNo: a.advanceNo, date: iso(a.date), kind: a.kind, parentId: a.parentId, parentNo: n.par.get(a.parentId)?.advanceNo || null, branchId: a.branchId, branch: n.b.get(a.branchId)?.name || null,
    customerId: a.customerId, customerName: c ? `${c.title ? `${c.title} ` : ''}${c.firstName} ${c.lastName || ''}`.trim() : '—', customerPhone: c?.phone || null,
    salesmanId: a.salesmanId, salesman: n.u.get(a.salesmanId)?.name || null, planId: a.planId, plan: n.p.get(a.planId)?.name || null, purity: n.pu.get(a.purityId)?.name || null,
    boardRate: rate ? R(rate) : null, bookedWt: G(a.bookedWt), actualWt: rate ? Math.floor((P(a.amount) * 1000) / rate) / 1000 : null,
    amount: R(P(a.amount)), used: R(P(a.used)), refunded: R(P(a.refunded)), settled: R(P(a.used) + P(a.refunded)), balance: R(left),
    status: a.status, expiresAt: iso(a.expiresAt), expired: !!(a.expiresAt && iso(a.expiresAt) < todayIST() && a.status === 'OPEN'), note: a.note, cancelReason: a.cancelReason, createdAt: a.createdAt, paidAt: a.paidAt,
  };
};
export async function get(id) {
  const a = await prisma.customerAdvance.findUnique({ where: { id } });
  if (!a) notFound('Advance not found');
  return out(a, await namesFor([a]));
}
/** q: { status (comma list), customerId, branchId, planId, from, to, search, page } */
export async function list(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  const st = String(q.status || '').split(',').filter(Boolean);
  if (st.length) and.push({ status: { in: st } });
  for (const k of ['customerId', 'branchId', 'planId']) if (q[k]) and.push({ [k]: q[k] });
  if (q.from) and.push({ date: { gte: new Date(`${String(q.from).slice(0, 10)}T00:00:00.000Z`) } });
  if (q.to) and.push({ date: { lte: new Date(`${String(q.to).slice(0, 10)}T00:00:00.000Z`) } });
  const s = text(q.search, 60);
  if (s) {
    const digits = s.replace(/\D/g, '');
    const cs = await prisma.customer.findMany({ where: { OR: [{ firstName: { contains: s, mode: 'insensitive' } }, { lastName: { contains: s, mode: 'insensitive' } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] }, select: { id: true }, take: 200 });
    and.push({ OR: [{ advanceNo: { contains: s.toUpperCase() } }, { customerId: { in: cs.map((c) => c.id) } }] });
  }
  const where = and.length ? { AND: and } : {};
  const [total, rows, paid, counts] = await Promise.all([
    prisma.customerAdvance.count({ where }),
    prisma.customerAdvance.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.customerAdvance.aggregate({ where: { AND: [where, { status: { in: ['OPEN', 'CLOSED'] } }] }, _sum: { amount: true, used: true, refunded: true, bookedWt: true }, _count: { _all: true } }),
    Promise.all(['', 'PENDING', 'OPEN', 'CLOSED', 'CANCELLED'].map((x) => prisma.customerAdvance.count({ where: x ? { status: x } : {} }))),
  ]);
  const n = await namesFor(rows);
  const s2 = paid._sum;
  return { data: rows.map((a) => out(a, n)), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { bookedWt: Number(s2.bookedWt || 0), advances: R(P(s2.amount)), receipts: paid._count?._all ?? 0, settled: R(P(s2.used) + P(s2.refunded)), balance: R(P(s2.amount) - P(s2.used) - P(s2.refunded)),
      all: counts[0], pending: counts[1], open: counts[2], closed: counts[3], cancelled: counts[4] } };
}
