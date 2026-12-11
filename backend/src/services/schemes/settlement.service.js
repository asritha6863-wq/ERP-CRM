import prisma from '../../utils/prisma.js';
import { toPaise, paiseToString, dbToPaise, mulDivRound } from '../finance/money.js';
import { financialYear, postVoucherInTx, systemAccountInTx, customerLedgerInTx } from '../finance/finance.service.js';
import { withNumber, todayIST } from '../inventory/stock.service.js';
import { getEnrollment } from './scheme.service.js';

/**
 * Schemes: closing an account, Advance Booking rules and the Lifecycle Report.
 *  Finish (redeem): the amount paid plus any agreement bonus becomes an OPEN customer advance, used on the purchase bill at the
 *    Cash Counter. JOURNAL: Dr Customer Scheme Deposits (paid) + Dr Scheme Bonus (bonus), Cr the customer's ledger.
 *    Discount benefits (making charge, diamond, stone %) are written on the advance for the cashier; they are not applied to bills automatically.
 *  Repay (refund): PAYMENT: Dr Customer Scheme Deposits (paid), Cr cash / bank (refund), Cr Scheme Closure Deductions (deduction).
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const R = (p) => Math.round(p) / 100;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const today = () => new Date(`${todayIST()}T00:00:00.000Z`);
const OPEN = ['ACTIVE', 'MATURED'];
const LABEL = { MC_DISCOUNT_PCT: 'MC discount', DIAMOND_DISCOUNT_PCT: 'Diamond discount', STONE_DISCOUNT_PCT: 'Stone discount', BONUS_PCT: 'Bonus', BONUS_AMOUNT: 'Bonus' };

/** The best rule of each benefit type in each active agreement that the account qualifies for */
export async function benefitsFor(e) {
  const ags = await prisma.schemeAgreement.findMany({ where: { schemeId: e.schemeId, isActive: true } });
  const days = Math.floor((today().getTime() - new Date(e.startDate).getTime()) / 86400000);
  const cats = [...new Set(ags.flatMap((a) => a.categoryIds))];
  const masters = cats.length ? await prisma.productMaster.findMany({ where: { id: { in: cats } }, select: { id: true, name: true } }) : [];
  const mn = new Map(masters.map((m) => [m.id, m.name]));
  const paid = dbToPaise(e.paidAmount);
  const list = [];
  for (const a of ags) {
    const best = new Map();
    for (const r of a.rules || []) {
      if (e.paidCount < r.minInstallments || days < (r.minDays || 0)) continue;
      if (!best.has(r.benefitType) || best.get(r.benefitType).value < r.value) best.set(r.benefitType, r);
    }
    for (const r of best.values()) {
      list.push({ agreementId: a.id, agreement: a.label, categories: a.categoryIds.map((c) => mn.get(c)).filter(Boolean), benefitType: r.benefitType, value: r.value, note: r.note || null,
        amount: r.benefitType === 'BONUS_PCT' ? R(mulDivRound(paid, Math.round(r.value * 100), 10000)) : r.benefitType === 'BONUS_AMOUNT' ? r.value : null });
    }
  }
  const bonus = list.reduce((s, b) => s + (b.amount ? Math.round(b.amount * 100) : 0), 0);
  return { benefits: list, bonus };
}
const describe = (b) => `${b.benefitType === 'BONUS_AMOUNT' ? `₹${b.value}` : `${b.value}%`} ${LABEL[b.benefitType]}${b.categories.length ? ` on ${b.categories.join(', ')}` : ''}`;

/** What closing the account would give now */
export async function settlementPreview(id) {
  const e = await prisma.schemeEnrollment.findUnique({ where: { id } });
  if (!e) notFound('Scheme account not found');
  const { benefits, bonus } = await benefitsFor(e);
  const paid = dbToPaise(e.paidAmount);
  return { status: e.status, paid: R(paid), bonus: R(bonus), redeemValue: R(paid + bonus), benefits: benefits.map((b) => ({ ...b, text: describe(b) })),
    matured: e.status === 'MATURED', canSettle: OPEN.includes(e.status) && paid > 0 };
}

async function openAccount(id) {
  const e = await prisma.schemeEnrollment.findUnique({ where: { id } });
  if (!e) notFound('Scheme account not found');
  if (!OPEN.includes(e.status)) bad(`This account is ${e.status.toLowerCase()}`);
  if (dbToPaise(e.paidAmount) <= 0) bad('Nothing has been paid on this account; cancel it instead');
  return e;
}

/** Finish: paid + bonus → OPEN customer advance for the purchase. Body: { note? } */
export async function redeem(user, id, b = {}) {
  const e = await openAccount(id);
  const plan = await prisma.schemePlan.findUnique({ where: { id: e.schemeId }, select: { name: true } });
  const branch = await prisma.branch.findUnique({ where: { id: e.branchId }, select: { code: true } });
  const { benefits, bonus } = await benefitsFor(e);
  const paid = dbToPaise(e.paidAmount), total = paid + bonus;
  const discounts = benefits.filter((x) => x.amount === null).map(describe);
  const note = [`Scheme ${e.accountNo} (${plan?.name}) redeemed`, bonus ? `includes bonus ₹${R(bonus).toFixed(2)}` : null, discounts.length ? `Benefits: ${discounts.join('; ')}` : null, text(b.note, 120)].filter(Boolean).join(' · ').slice(0, 300);
  const date = today(), fy = financialYear(date);
  await withNumber('customerAdvance', 'advanceNo', `ADV/${branch?.code || 'BR'}`, fy, async (tx, advanceNo) => {
    const ledger = await customerLedgerInTx(tx, await tx.customer.findUnique({ where: { id: e.customerId } }));
    const v = await postVoucherInTx(tx, user, { type: 'JOURNAL', date, branchId: e.branchId, referenceNo: e.accountNo, partyAccountId: ledger.id,
      narration: `Scheme ${e.accountNo} redeemed into advance ${advanceNo}`,
      lines: [
        { accountId: (await systemAccountInTx(tx, 'SCHEME_DEPOSITS')).id, debit: paid, credit: 0, narration: `Scheme deposits of ${e.accountNo}` },
        ...(bonus ? [{ accountId: (await systemAccountInTx(tx, 'SCHEME_BONUS')).id, debit: bonus, credit: 0, narration: 'Scheme bonus' }] : []),
        { accountId: ledger.id, debit: 0, credit: total, narration: `Advance ${advanceNo}` },
      ] });
    const adv = await tx.customerAdvance.create({ data: { advanceNo, financialYear: fy, date, kind: 'INITIAL', branchId: e.branchId, customerId: e.customerId, salesmanId: e.staffId || null,
      amount: paiseToString(total), used: paiseToString(0), refunded: paiseToString(0), status: 'OPEN', note, voucherId: v.id, createdById: user.id, paidById: user.id, paidAt: new Date() } });
    const upd = await tx.schemeEnrollment.updateMany({ where: { id, status: { in: OPEN }, paidCount: e.paidCount }, data: {
      status: 'CLOSED', closeType: 'REDEEMED', closedAt: new Date(), bonusAmount: paiseToString(bonus), benefits, advanceId: adv.id, settlementVoucherId: v.id } });
    if (!upd.count) bad('This account was just changed by someone else; refresh');
    return adv;
  });
  return getEnrollment(id);
}

/** Repay: refund what was paid, less a deduction. Body: { deduction?, method CASH|BANK, accountId, reference?, reason } */
export async function refund(user, id, b = {}) {
  const e = await openAccount(id);
  const why = text(b.reason, 300);
  if (!why || why.length < 3) bad('Enter the reason for closing');
  const paid = dbToPaise(e.paidAmount);
  const deduction = toPaise(b.deduction ?? 0, 'Deduction');
  if (deduction < 0 || deduction > paid) bad(`The deduction must be between ₹0 and ₹${R(paid).toFixed(2)}`);
  const back = paid - deduction;
  let acc = null;
  if (back > 0) {
    if (!['CASH', 'BANK'].includes(b.method)) bad('Choose cash or bank');
    acc = await prisma.financeAccount.findUnique({ where: { id: b.accountId || '' }, select: { id: true, group: true, isActive: true } });
    if (!acc || !acc.isActive || acc.group !== (b.method === 'CASH' ? 'CASH_IN_HAND' : 'BANK_ACCOUNTS')) bad(`Choose an active ${b.method === 'CASH' ? 'cash' : 'bank'} account`);
  }
  await prisma.$transaction(async (tx) => {
    const deposits = (await systemAccountInTx(tx, 'SCHEME_DEPOSITS')).id;
    const v = await postVoucherInTx(tx, user, { type: back > 0 ? 'PAYMENT' : 'JOURNAL', date: today(), branchId: e.branchId, referenceNo: e.accountNo, partyAccountId: acc?.id || deposits,
      narration: `Scheme ${e.accountNo} closed without purchase${text(b.reference, 60) ? ` · ${text(b.reference, 60)}` : ''}`,
      lines: [
        { accountId: deposits, debit: paid, credit: 0, narration: `Scheme deposits of ${e.accountNo}` },
        ...(back > 0 ? [{ accountId: acc.id, debit: 0, credit: back, narration: 'Refund to customer' }] : []),
        ...(deduction ? [{ accountId: (await systemAccountInTx(tx, 'SCHEME_DEDUCTIONS')).id, debit: 0, credit: deduction, narration: 'Closure deduction' }] : []),
      ] });
    const upd = await tx.schemeEnrollment.updateMany({ where: { id, status: { in: OPEN }, paidCount: e.paidCount }, data: {
      status: 'CLOSED', closeType: 'REFUNDED', closedAt: new Date(), deduction: paiseToString(deduction), refundAmount: paiseToString(back), cancelReason: why, settlementVoucherId: v.id } });
    if (!upd.count) bad('This account was just changed by someone else; refresh');
  });
  return getEnrollment(id);
}

// ── Advance Booking rules ────────────────────────────────

const POST_EXPIRY = ['NORMAL_RATE', 'BOOKED_RATE', 'LOWER_RATE'];
const ruleOut = (r, ags) => ({ ...r, bookingPct: Number(r.bookingPct), minAdvance: dbToPaise(r.minAdvance) / 100, maxAdvance: r.maxAdvance === null ? null : dbToPaise(r.maxAdvance) / 100, agreement: ags.get(r.agreementId) || null });
export async function listBookingRules() {
  const rows = await prisma.schemeBookingRule.findMany({ orderBy: { name: 'asc' } });
  const ags = await prisma.schemeAgreement.findMany({ where: { id: { in: rows.map((r) => r.agreementId).filter(Boolean) } }, select: { id: true, label: true } });
  return rows.map((r) => ruleOut(r, new Map(ags.map((a) => [a.id, a.label]))));
}
export async function saveBookingRule(id, b) {
  const name = text(b.name, 80);
  if (!name) bad('Enter the rule name');
  const pct = Number(b.bookingPct);
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) bad('Booking % must be more than 0 and at most 100');
  const days = Number(b.validityDays);
  if (!Number.isInteger(days) || days < 1 || days > 3650) bad('Validity must be a whole number of days from 1 to 3650');
  const min = toPaise(b.minAdvance ?? 0, 'Minimum advance');
  const max = b.maxAdvance === '' || b.maxAdvance === undefined || b.maxAdvance === null ? null : toPaise(b.maxAdvance, 'Maximum advance');
  if (max !== null && max < min) bad('The maximum advance is less than the minimum');
  if (!POST_EXPIRY.includes(b.postExpiry || 'NORMAL_RATE')) bad('Choose what happens after expiry');
  if (b.agreementId && !(await prisma.schemeAgreement.count({ where: { id: b.agreementId } }))) bad('Agreement not found');
  const clash = await prisma.schemeBookingRule.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) }, select: { id: true } });
  if (clash) bad(`A rule named ${name} already exists`);
  const data = { name, agreementId: b.agreementId || null, bookingPct: pct.toFixed(2), validityDays: days, minAdvance: paiseToString(min), maxAdvance: max === null ? null : paiseToString(max),
    postExpiry: b.postExpiry || 'NORMAL_RATE', remarks: text(b.remarks, 300), isActive: b.isActive !== false };
  if (id) await prisma.schemeBookingRule.update({ where: { id }, data }).catch(() => notFound('Rule not found'));
  else await prisma.schemeBookingRule.create({ data });
  return listBookingRules();
}
export async function deleteBookingRule(id) {
  await prisma.schemeBookingRule.delete({ where: { id } }).catch(() => notFound('Rule not found'));
  return listBookingRules();
}
/** Booking Weight Preview. Query: { ruleId, amount, rate } → the value and weight the advance books */
export async function previewBooking(q = {}) {
  const r = await prisma.schemeBookingRule.findUnique({ where: { id: q.ruleId || '' } });
  if (!r) bad('Select a rule');
  if (!r.isActive) bad('This rule is inactive');
  const amount = toPaise(q.amount, 'Advance amount'), rate = toPaise(q.rate, 'Current rate');
  if (amount <= 0) bad('Enter the advance amount');
  if (rate <= 0) bad('Enter the current rate per gram');
  if (amount < dbToPaise(r.minAdvance)) bad(`The minimum advance is ₹${(dbToPaise(r.minAdvance) / 100).toFixed(2)}`);
  if (r.maxAdvance !== null && amount > dbToPaise(r.maxAdvance)) bad(`The maximum advance is ₹${(dbToPaise(r.maxAdvance) / 100).toFixed(2)}`);
  const pctBp = Math.round(Number(r.bookingPct) * 100);
  const value = mulDivRound(amount, 10000, pctBp); // the advance is bookingPct % of this value
  const mg = Math.floor((value * 1000) / rate);
  const until = new Date(today().getTime() + r.validityDays * 86400000);
  return { rule: r.name, bookingPct: Number(r.bookingPct), amount: R(amount), rate: R(rate), bookedValue: R(value), bookedWt: mg / 1000, validUntil: iso(until), postExpiry: r.postExpiry };
}

// ── Lifecycle Report ─────────────────────────────────────

const STAGES = ['NEW', 'BALANCE_PENDING', 'MATURED', 'REDEEMED', 'SETTLED'];
const stageOf = (e, fromIso, toIso) => {
  if (e.status === 'CLOSED') return e.closeType === 'REFUNDED' ? 'SETTLED' : 'REDEEMED';
  if (e.status === 'MATURED') return 'MATURED';
  const s = iso(e.startDate);
  return s >= fromIso && s <= toIso ? 'NEW' : 'BALANCE_PENDING';
};
/** Query: { from?, to?, branchId?, schemeId?, search?, stage? }. Accounts that started on or before To (not pending, cancelled or rejected). */
export async function lifecycle(q = {}) {
  const toIso = /^\d{4}-\d{2}-\d{2}$/.test(q.to || '') ? q.to : todayIST();
  const fromIso = /^\d{4}-\d{2}-\d{2}$/.test(q.from || '') ? q.from : '2000-01-01';
  if (toIso < fromIso) bad('The To date is before the From date');
  const s = text(q.search, 60);
  const where = { status: { in: ['ACTIVE', 'MATURED', 'CLOSED'] }, startDate: { lte: new Date(`${toIso}T00:00:00.000Z`) },
    ...(q.branchId && { branchId: q.branchId }), ...(q.schemeId && { schemeId: q.schemeId }) };
  if (s) {
    const custs = await prisma.customer.findMany({ where: { OR: [{ firstName: { contains: s, mode: 'insensitive' } }, { lastName: { contains: s, mode: 'insensitive' } }, { phone: { contains: s } }] }, select: { id: true }, take: 500 });
    where.OR = [{ accountNo: { contains: s, mode: 'insensitive' } }, { customerId: { in: custs.map((c) => c.id) } }];
  }
  const rows = await prisma.schemeEnrollment.findMany({ where, orderBy: { startDate: 'desc' }, take: 5000 });
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const [plans, customers, branches] = await Promise.all([
    prisma.schemePlan.findMany({ where: { id: { in: ids(rows.map((r) => r.schemeId)) } }, select: { id: true, name: true, emiType: true } }),
    prisma.customer.findMany({ where: { id: { in: ids(rows.map((r) => r.customerId)) } }, select: { id: true, firstName: true, lastName: true, phone: true } }),
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
  ]);
  const pn = new Map(plans.map((p) => [p.id, p])), cn = new Map(customers.map((c) => [c.id, c])), bn = new Map(branches.map((b) => [b.id, b.name]));
  const all = rows.map((e) => {
    const plan = pn.get(e.schemeId), c = cn.get(e.customerId);
    const emi = dbToPaise(e.emiAmount), target = plan?.emiType === 'SINGLE' ? emi : emi * e.installments, paid = dbToPaise(e.paidAmount);
    return { id: e.id, accountNo: e.accountNo, stage: stageOf(e, fromIso, toIso), customer: c ? `${c.firstName} ${c.lastName || ''}`.trim() : '—', phone: c?.phone || null,
      scheme: plan?.name || '—', emiType: plan?.emiType || null, emi: R(emi), startDate: iso(e.startDate), maturityDate: iso(e.maturityDate), paidCount: e.paidCount, installments: e.installments,
      paid: R(paid), target: R(target), pending: R(Math.max(0, target - paid)), goldWt: Math.round(Number(e.goldWt) * 1000) / 1000, branch: bn.get(e.branchId) || '—',
      redeemed: e.closeType === 'REDEEMED' ? R(paid + dbToPaise(e.bonusAmount)) : 0, refund: e.closeType === 'REFUNDED' ? R(dbToPaise(e.refundAmount)) : 0 };
  });
  const sum = (list, k) => Math.round(list.reduce((t, r) => t + r[k] * 100, 0)) / 100;
  const by = (st) => all.filter((r) => r.stage === st);
  const open = all.filter((r) => ['NEW', 'BALANCE_PENDING', 'MATURED'].includes(r.stage));
  const summary = {
    all: { count: all.length, paid: sum(all, 'paid'), liability: sum(open, 'paid') },
    NEW: { count: by('NEW').length, paid: sum(by('NEW'), 'paid'), target: sum(by('NEW'), 'target') },
    BALANCE_PENDING: { count: by('BALANCE_PENDING').length, pending: sum(by('BALANCE_PENDING'), 'pending'), paid: sum(by('BALANCE_PENDING'), 'paid') },
    MATURED: { count: by('MATURED').length, paid: sum(by('MATURED'), 'paid'), goldWt: Math.round(by('MATURED').reduce((t, r) => t + r.goldWt * 1000, 0)) / 1000 },
    REDEEMED: { count: by('REDEEMED').length, redeemed: sum(by('REDEEMED'), 'redeemed') },
    SETTLED: { count: by('SETTLED').length, refund: sum(by('SETTLED'), 'refund') },
  };
  return { from: fromIso, to: toIso, summary, rows: STAGES.includes(q.stage) ? by(q.stage) : all };
}
