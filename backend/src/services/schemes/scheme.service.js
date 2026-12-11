import prisma from '../../utils/prisma.js';
import { toPaise, paiseToString, dbToPaise, milliToString } from '../finance/money.js';
import { financialYear, postVoucherInTx, systemAccountInTx, assertOpenDate } from '../finance/finance.service.js';
import { todayIST } from '../inventory/stock.service.js';

/**
 * Schemes: customer savings plans paid in installments.
 * Scheme Master (SchemePlan) → enrollment (SchemeEnrollment, PENDING until approved when the plan asks for approval) →
 * installment receipts (SchemePayment: Dr cash / bank, Cr Customer Scheme Deposits). Each receipt is also converted to
 * gold weight at the plan's purity rate for the branch on that day. When every installment is paid the account is MATURED.
 * Agreements hold the benefits (making-charge / diamond discounts, bonus) earned by installments paid.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const R = (d) => (d === null || d === undefined ? null : dbToPaise(d) / 100);
const W = (d) => (d === null || d === undefined ? null : Math.round(Number(d) * 1000) / 1000);
const day = (v, label, { future = false } = {}) => {
  const s = v || todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) bad(`${label} must be a date`);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  if (!future && iso(d) > todayIST()) bad(`${label} cannot be in the future`);
  return d;
};
export const EMI_TYPES = ['FIXED', 'FLEXIBLE', 'MULTIPLIER', 'SINGLE'];
const UNITS = ['DAYS', 'WEEKS', 'MONTHS'];
export const BENEFITS = ['MC_DISCOUNT_PCT', 'DIAMOND_DISCOUNT_PCT', 'STONE_DISCOUNT_PCT', 'BONUS_PCT', 'BONUS_AMOUNT'];
const STATUSES = ['PENDING', 'ACTIVE', 'MATURED', 'CLOSED', 'CANCELLED', 'REJECTED'];
const PREFIX_RE = /^[A-Z0-9][A-Z0-9/_-]{0,29}$/;

/** date + n periods; months keep the day of the month (31 Jan + 1 month → 28/29 Feb) */
export function addPeriod(date, n, unit = 'MONTHS', value = 1) {
  const d = new Date(date);
  if (unit === 'DAYS') return new Date(d.getTime() + n * value * 86400000);
  if (unit === 'WEEKS') return new Date(d.getTime() + n * value * 7 * 86400000);
  const day0 = d.getUTCDate();
  const r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n * value, 1));
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day0, last));
  return r;
}
const dueOf = (plan, e, k) => addPeriod(e.startDate, k - 1, plan.frequencyUnit, plan.frequencyValue); // installment k (1-based)

/** Retries when two people take the same number at the same moment */
async function withRetry(fn) {
  for (let i = 0; i < 5; i++) {
    try { return await prisma.$transaction(fn); } catch (e) { if (e?.code === 'P2002') continue; throw e; }
  }
  throw { statusCode: 409, message: 'Could not get a number; please try again' };
}
async function nextNo(tx, model, field, prefix, fy) {
  const start = `${prefix}/${fy}/`;
  const last = await tx[model].findFirst({ where: { [field]: { startsWith: start } }, orderBy: { createdAt: 'desc' }, select: { [field]: true } });
  const seq = last ? Number(String(last[field]).split('/').pop()) || 0 : 0;
  return `${start}${String(seq + 1).padStart(4, '0')}`;
}

// ── Scheme Master ────────────────────────────────────────

function cleanPlan(b) {
  const name = text(b.name, 80);
  if (!name) bad('Enter the scheme name');
  if (!EMI_TYPES.includes(b.emiType)) bad('Choose the EMI scheme type');
  const duration = Number(b.duration);
  if (!Number.isInteger(duration) || duration < 1 || duration > 120) bad('Duration must be a whole number from 1 to 120');
  const baseEmi = toPaise(b.baseEmi, 'Base EMI amount');
  if (baseEmi <= 0) bad('Enter the base EMI amount');
  const frequencyValue = b.emiType === 'SINGLE' ? 1 : Number(b.frequencyValue ?? 1);
  if (!Number.isInteger(frequencyValue) || frequencyValue < 1 || frequencyValue > 365) bad('Installment frequency must be a whole number of 1 or more');
  const frequencyUnit = b.emiType === 'SINGLE' ? 'MONTHS' : b.frequencyUnit || 'MONTHS';
  if (!UNITS.includes(frequencyUnit)) bad('Choose days, weeks or months');
  const accountPrefix = text(b.accountPrefix, 30)?.toUpperCase();
  const receiptPrefix = text(b.receiptPrefix, 30)?.toUpperCase();
  if (!accountPrefix || !PREFIX_RE.test(accountPrefix)) bad('Account number prefix: letters, digits, / - _ (e.g. NMJ01/GFAP)');
  if (!receiptPrefix || !PREFIX_RE.test(receiptPrefix)) bad('Receipt number prefix: letters, digits, / - _ (e.g. NMJ01/GF)');
  if (accountPrefix === receiptPrefix) bad('Use different prefixes for account numbers and receipts');
  const logo = b.logo ? String(b.logo) : null;
  if (logo && (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(logo) || logo.length > 200000)) bad('The logo must be a PNG, JPG, WEBP or SVG image under 150 KB');
  return { name, description: text(b.description, 300), terms: text(b.terms, 4000), logo, branchId: b.branchId || null, emiType: b.emiType, duration,
    baseEmi: paiseToString(baseEmi), frequencyValue, frequencyUnit, purityId: b.purityId || null, accountPrefix, receiptPrefix,
    requiresApproval: b.requiresApproval !== false, isActive: b.isActive !== false };
}
async function plansOut(rows) {
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const [branches, masters, agreements, counts] = await Promise.all([
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.productMaster.findMany({ where: { id: { in: ids(rows.map((r) => r.purityId)) } }, select: { id: true, name: true } }),
    prisma.schemeAgreement.groupBy({ by: ['schemeId'], where: { schemeId: { in: rows.map((r) => r.id) } }, _count: { _all: true } }),
    prisma.schemeEnrollment.groupBy({ by: ['schemeId'], where: { schemeId: { in: rows.map((r) => r.id) } }, _count: { _all: true } }),
  ]);
  const [bn, mn] = [branches, masters].map((a) => new Map(a.map((x) => [x.id, x.name])));
  const ag = new Map(agreements.map((x) => [x.schemeId, x._count._all])), en = new Map(counts.map((x) => [x.schemeId, x._count._all]));
  return rows.map((r) => ({ ...r, baseEmi: R(r.baseEmi), branch: r.branchId ? bn.get(r.branchId) || '—' : 'All Branches', purity: mn.get(r.purityId) || null,
    agreements: ag.get(r.id) || 0, enrollments: en.get(r.id) || 0 }));
}
/** Query: { search?, branchId?, emiType?, status? (ACTIVE | INACTIVE) } */
export async function listPlans(q = {}) {
  const s = text(q.search, 60);
  const rows = await prisma.schemePlan.findMany({ where: {
    ...(q.branchId && { OR: [{ branchId: q.branchId }, { branchId: null }] }),
    ...(EMI_TYPES.includes(q.emiType) && { emiType: q.emiType }),
    ...(q.status === 'ACTIVE' ? { isActive: true } : q.status === 'INACTIVE' ? { isActive: false } : {}),
    ...(s && { AND: [{ OR: [{ name: { contains: s, mode: 'insensitive' } }, { description: { contains: s, mode: 'insensitive' } }] }] }),
  }, orderBy: { name: 'asc' }, take: 500 });
  return plansOut(rows);
}
export async function savePlan(user, id, b) {
  const data = cleanPlan(b);
  if (data.branchId && !(await prisma.branch.count({ where: { id: data.branchId } }))) bad('Branch not found');
  if (data.purityId && !(await prisma.productMaster.count({ where: { id: data.purityId, type: 'PURITY' } }))) bad('Purity not found');
  const clash = await prisma.schemePlan.findFirst({ where: { name: { equals: data.name, mode: 'insensitive' }, ...(id && { NOT: { id } }) }, select: { id: true } });
  if (clash) bad(`A scheme named ${data.name} already exists`);
  if (id) {
    const old = await prisma.schemePlan.findUnique({ where: { id } });
    if (!old) notFound('Scheme not found');
    // Accounts already opened keep their EMI and dates; the plan's money rules cannot change under them
    if (await prisma.schemeEnrollment.count({ where: { schemeId: id } })) {
      for (const k of ['emiType', 'duration', 'frequencyValue', 'frequencyUnit']) if (String(old[k]) !== String(data[k])) bad('This scheme has enrollments, so its EMI type, duration and frequency cannot change. Create a new scheme instead.');
    }
    await prisma.schemePlan.update({ where: { id }, data });
    return (await plansOut([await prisma.schemePlan.findUnique({ where: { id } })]))[0];
  }
  const r = await prisma.schemePlan.create({ data: { ...data, createdById: user.id } });
  return (await plansOut([r]))[0];
}
export async function deletePlan(id) {
  if (await prisma.schemeEnrollment.count({ where: { schemeId: id } })) bad('This scheme has enrollments. Mark it inactive instead of deleting it.');
  await prisma.schemeAgreement.deleteMany({ where: { schemeId: id } });
  await prisma.schemePlan.delete({ where: { id } }).catch(() => notFound('Scheme not found'));
  return { ok: true };
}

// ── Agreements ───────────────────────────────────────────

function cleanRules(list) {
  const rows = (Array.isArray(list) ? list : []).filter(Boolean);
  if (!rows.length) bad('Add at least one benefit rule');
  if (rows.length > 20) bad('At most 20 rules');
  return rows.map((r, i) => {
    const row = `Rule ${i + 1}`;
    const minInstallments = Number(r.minInstallments);
    if (!Number.isInteger(minInstallments) || minInstallments < 1) bad(`${row}: minimum installments must be 1 or more`);
    const minDays = r.minDays === '' || r.minDays === undefined || r.minDays === null ? 0 : Number(r.minDays);
    if (!Number.isInteger(minDays) || minDays < 0) bad(`${row}: minimum days must be 0 or more`);
    if (!BENEFITS.includes(r.benefitType)) bad(`${row}: choose the benefit type`);
    const value = Number(r.value);
    if (!Number.isFinite(value) || value <= 0) bad(`${row}: enter the benefit value`);
    if (r.benefitType !== 'BONUS_AMOUNT' && value > 100) bad(`${row}: a percentage cannot be more than 100`);
    return { minInstallments, minDays, benefitType: r.benefitType, value: Math.round(value * 100) / 100, note: text(r.note, 120) };
  }).sort((a, b) => a.minInstallments - b.minInstallments || a.minDays - b.minDays);
}
async function agreementsOut(rows) {
  const ids = [...new Set(rows.flatMap((r) => [r.schemeId]))], cats = [...new Set(rows.flatMap((r) => r.categoryIds))];
  const [plans, masters] = await Promise.all([
    prisma.schemePlan.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, emiType: true, duration: true, baseEmi: true, frequencyValue: true, frequencyUnit: true } }),
    cats.length ? prisma.productMaster.findMany({ where: { id: { in: cats } }, select: { id: true, name: true } }) : [],
  ]);
  const pn = new Map(plans.map((p) => [p.id, { ...p, baseEmi: R(p.baseEmi) }])), mn = new Map(masters.map((m) => [m.id, m.name]));
  return rows.map((r) => ({ ...r, scheme: pn.get(r.schemeId) || null, categories: r.categoryIds.map((c) => mn.get(c)).filter(Boolean) }));
}
export async function listAgreements(q = {}) {
  const s = text(q.search, 60);
  const rows = await prisma.schemeAgreement.findMany({ where: { ...(q.schemeId && { schemeId: q.schemeId }), ...(s && { label: { contains: s, mode: 'insensitive' } }) }, orderBy: { updatedAt: 'desc' }, take: 500 });
  return agreementsOut(rows);
}
export async function saveAgreement(id, b) {
  const label = text(b.label, 80);
  if (!label) bad('Enter the agreement label');
  if (!b.schemeId || !(await prisma.schemePlan.count({ where: { id: b.schemeId } }))) bad('Choose the scheme');
  const categoryIds = [...new Set((Array.isArray(b.categoryIds) ? b.categoryIds : []).filter(Boolean))];
  if (categoryIds.length && (await prisma.productMaster.count({ where: { id: { in: categoryIds }, type: 'CATEGORY' } })) !== categoryIds.length) bad('A category was not found');
  const data = { schemeId: b.schemeId, label, code: text(b.code, 30)?.toUpperCase() || null, categoryIds, rules: cleanRules(b.rules), isActive: b.isActive !== false };
  const r = id ? await prisma.schemeAgreement.update({ where: { id }, data }).catch(() => notFound('Agreement not found')) : await prisma.schemeAgreement.create({ data });
  return (await agreementsOut([r]))[0];
}
export async function deleteAgreement(id) {
  await prisma.schemeAgreement.delete({ where: { id } }).catch(() => notFound('Agreement not found'));
  return { ok: true };
}

// ── Enrollments ──────────────────────────────────────────

async function enrollmentsOut(rows, { withPayments = false } = {}) {
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const [plans, customers, branches, users, advances] = await Promise.all([
    prisma.schemePlan.findMany({ where: { id: { in: ids(rows.map((r) => r.schemeId)) } } }),
    prisma.customer.findMany({ where: { id: { in: ids(rows.map((r) => r.customerId)) } }, select: { id: true, title: true, firstName: true, lastName: true, phone: true, address: true, city: true, pincode: true, area: true } }),
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: ids(rows.flatMap((r) => [r.staffId, r.createdById, r.approvedById, ...(r.payments || []).map((p) => p.createdById)])) } }, select: { id: true, name: true } }),
    ids(rows.map((r) => r.advanceId)).length ? prisma.customerAdvance.findMany({ where: { id: { in: ids(rows.map((r) => r.advanceId)) } }, select: { id: true, advanceNo: true } }) : [],
  ]);
  const pn = new Map(plans.map((p) => [p.id, p])), cn = new Map(customers.map((c) => [c.id, c])), an = new Map(advances.map((x) => [x.id, x.advanceNo]));
  const [bn, un] = [branches, users].map((a) => new Map(a.map((x) => [x.id, x.name])));
  const today = todayIST();
  return rows.map((e) => {
    const plan = pn.get(e.schemeId), c = cn.get(e.customerId);
    const open = e.status === 'ACTIVE' && e.paidCount < e.installments;
    const next = open && plan ? iso(dueOf(plan, e, e.paidCount + 1)) : null;
    const pays = (e.payments || []).filter((p) => p.status === 'PAID');
    return {
      id: e.id, accountNo: e.accountNo, status: e.status,
      scheme: plan ? { id: plan.id, name: plan.name, emiType: plan.emiType, frequencyValue: plan.frequencyValue, frequencyUnit: plan.frequencyUnit, terms: plan.terms } : null,
      customer: c ? { id: c.id, name: `${c.title ? `${c.title} ` : ''}${c.firstName} ${c.lastName || ''}`.trim(), phone: c.phone, address: [c.address, c.area, c.city, c.pincode].filter(Boolean).join(', ') } : null,
      branchId: e.branchId, branch: bn.get(e.branchId) || '—', staffId: e.staffId, staff: un.get(e.staffId) || null,
      startDate: iso(e.startDate), maturityDate: iso(e.maturityDate), installments: e.installments, emiAmount: R(e.emiAmount), multiplier: e.multiplier,
      paidCount: e.paidCount, paidAmount: R(e.paidAmount), goldWt: W(e.goldWt), target: R(e.emiAmount) * (plan?.emiType === 'SINGLE' ? 1 : e.installments),
      nextDueDate: next, nextInstallment: open ? e.paidCount + 1 : null, overdue: !!next && next < today,
      nomineeName: e.nomineeName, nomineeRelation: e.nomineeRelation, remarks: e.remarks, rejectReason: e.rejectReason, cancelReason: e.cancelReason,
      closeType: e.closeType || null, closedAt: e.closedAt || null, bonusAmount: R(e.bonusAmount), deduction: R(e.deduction), refundAmount: R(e.refundAmount),
      benefits: e.benefits || [], advanceNo: an.get(e.advanceId) || null,
      approvedBy: un.get(e.approvedById) || null, approvedAt: e.approvedAt, createdBy: un.get(e.createdById) || null, createdAt: e.createdAt,
      ...(withPayments && { payments: (e.payments || []).sort((a, b) => b.installmentTo - a.installmentTo || b.createdAt - a.createdAt).map((p) => paymentOut(p, un)) }),
      lastPayments: pays.sort((a, b) => b.installmentTo - a.installmentTo).slice(0, 3).map((p) => ({ receiptNo: p.receiptNo, date: iso(p.date), amount: R(p.amount) })),
    };
  });
}
const paymentOut = (p, un) => ({ id: p.id, receiptNo: p.receiptNo, date: iso(p.date), amount: R(p.amount), method: p.method, reference: p.reference,
  installmentFrom: p.installmentFrom, installmentTo: p.installmentTo, rate: R(p.rate), goldWt: W(p.goldWt), status: p.status, cancelReason: p.cancelReason,
  handledBy: un?.get(p.createdById) || null, createdAt: p.createdAt });

export async function getEnrollment(id) {
  const e = await prisma.schemeEnrollment.findUnique({ where: { id }, include: { payments: true } });
  if (!e) notFound('Scheme account not found');
  return (await enrollmentsOut([e], { withPayments: true }))[0];
}

/** Body: { schemeId, customerId, branchId, staffId?, startDate?, emiAmount? (FLEXIBLE / SINGLE), multiplier? (MULTIPLIER), nomineeName?, nomineeRelation?, remarks? } */
export async function enroll(user, b) {
  const plan = await prisma.schemePlan.findUnique({ where: { id: b.schemeId || '' } });
  if (!plan) bad('Choose the scheme');
  if (!plan.isActive) bad(`${plan.name} is not active`);
  if (!b.branchId || !(await prisma.branch.count({ where: { id: b.branchId } }))) bad('Choose the enrollment branch');
  if (plan.branchId && plan.branchId !== b.branchId) bad(`${plan.name} is not offered at this branch`);
  if (!b.customerId || !(await prisma.customer.count({ where: { id: b.customerId } }))) bad('Choose the customer');
  if (b.staffId && !(await prisma.user.count({ where: { id: b.staffId, isActive: true } }))) bad('Choose an active staff member');
  const start = day(b.startDate, 'Commencement date', { future: true });
  const base = dbToPaise(plan.baseEmi);
  let emi = base, multiplier = null;
  if (plan.emiType === 'MULTIPLIER') {
    multiplier = Number(b.multiplier ?? 1);
    if (!Number.isInteger(multiplier) || multiplier < 1 || multiplier > 100) bad('Multiplier must be a whole number from 1 to 100');
    emi = base * multiplier;
  } else if (plan.emiType === 'FLEXIBLE' || plan.emiType === 'SINGLE') {
    emi = b.emiAmount === undefined || b.emiAmount === '' ? base : toPaise(b.emiAmount, 'EMI amount');
    if (emi < base) bad(`The amount cannot be less than ₹${(base / 100).toFixed(2)}`);
  }
  const installments = plan.emiType === 'SINGLE' ? 1 : plan.duration;
  const maturity = plan.emiType === 'SINGLE' ? addPeriod(start, plan.duration, 'MONTHS', 1) : addPeriod(start, plan.duration, plan.frequencyUnit, plan.frequencyValue);
  const fy = financialYear(start);
  const status = plan.requiresApproval ? 'PENDING' : 'ACTIVE';
  const e = await withRetry(async (tx) => tx.schemeEnrollment.create({ data: {
    accountNo: await nextNo(tx, 'schemeEnrollment', 'accountNo', plan.accountPrefix, fy), financialYear: fy, schemeId: plan.id, customerId: b.customerId,
    branchId: b.branchId, staffId: b.staffId || null, startDate: start, maturityDate: maturity, installments, emiAmount: paiseToString(emi), multiplier, status,
    nomineeName: text(b.nomineeName, 120), nomineeRelation: text(b.nomineeRelation, 40), remarks: text(b.remarks, 500), createdById: user.id,
    ...(status === 'ACTIVE' && { approvedById: user.id, approvedAt: new Date() }),
  } }));
  return getEnrollment(e.id);
}
/** Staff, nominee and remarks can change any time; nothing that affects money */
export async function updateEnrollment(id, b) {
  const e = await prisma.schemeEnrollment.findUnique({ where: { id } });
  if (!e) notFound('Scheme account not found');
  if (b.staffId && !(await prisma.user.count({ where: { id: b.staffId } }))) bad('Staff not found');
  await prisma.schemeEnrollment.update({ where: { id }, data: {
    ...(b.staffId !== undefined && { staffId: b.staffId || null }), ...(b.nomineeName !== undefined && { nomineeName: text(b.nomineeName, 120) }),
    ...(b.nomineeRelation !== undefined && { nomineeRelation: text(b.nomineeRelation, 40) }), ...(b.remarks !== undefined && { remarks: text(b.remarks, 500) }) } });
  return getEnrollment(id);
}
export async function approve(user, id) {
  const upd = await prisma.schemeEnrollment.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'ACTIVE', approvedById: user.id, approvedAt: new Date() } });
  if (!upd.count) bad('Only enrollments awaiting approval can be approved');
  return getEnrollment(id);
}
export async function reject(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  const upd = await prisma.schemeEnrollment.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', rejectReason: why, approvedById: user.id, approvedAt: new Date() } });
  if (!upd.count) bad('Only enrollments awaiting approval can be rejected');
  return getEnrollment(id);
}
/** Cancel an account that has no payments (an account with payments is settled by refund instead) */
export async function cancelEnrollment(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  const e = await prisma.schemeEnrollment.findUnique({ where: { id } });
  if (!e) notFound('Scheme account not found');
  if (!['PENDING', 'ACTIVE'].includes(e.status)) bad(`This account is ${e.status.toLowerCase()}`);
  if (e.paidCount > 0) bad('This account has payments. Cancel its receipts first, or settle it by refund.');
  const upd = await prisma.schemeEnrollment.updateMany({ where: { id, paidCount: 0, status: { in: ['PENDING', 'ACTIVE'] } }, data: { status: 'CANCELLED', cancelReason: why, closedAt: new Date() } });
  if (!upd.count) bad('This account was just changed by someone else; refresh');
  return getEnrollment(id);
}

/** Query: { status?, branchId?, staffId?, schemeId?, search?, page?, limit? } → with counts per status */
export async function listEnrollments(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 24));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const base = { ...(q.branchId && { branchId: q.branchId }), ...(q.staffId && { staffId: q.staffId }), ...(q.schemeId && { schemeId: q.schemeId }) };
  if (s) {
    const custs = await prisma.customer.findMany({ where: { OR: [{ firstName: { contains: s, mode: 'insensitive' } }, { lastName: { contains: s, mode: 'insensitive' } }, { phone: { contains: s } }] }, select: { id: true }, take: 500 });
    base.OR = [{ accountNo: { contains: s, mode: 'insensitive' } }, { customerId: { in: custs.map((c) => c.id) } }];
  }
  const where = { ...base, ...(STATUSES.includes(q.status) && { status: q.status }) };
  const [total, rows, grouped] = await Promise.all([
    prisma.schemeEnrollment.count({ where }),
    prisma.schemeEnrollment.findMany({ where, include: { payments: true }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.schemeEnrollment.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
  ]);
  return { data: await enrollmentsOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)),
    counts: Object.fromEntries(STATUSES.map((st) => [st, grouped.find((g) => g.status === st)?._count._all || 0])) };
}

// ── Payments ─────────────────────────────────────────────

async function rateFor(db, plan, branchId) {
  if (!plan.purityId) return null;
  const r = await db.metalRate.findFirst({ where: { purityId: plan.purityId, branchId } });
  return r ? dbToPaise(r.ratePerGram) : null;
}
/** Body: { date?, amount, method CASH|BANK, accountId, reference? } */
export async function collect(user, id, b = {}) {
  const e = await prisma.schemeEnrollment.findUnique({ where: { id } });
  if (!e) notFound('Scheme account not found');
  if (e.status === 'PENDING') bad('This enrollment is awaiting approval');
  if (e.status !== 'ACTIVE') bad(`This account is ${e.status.toLowerCase()}`);
  const plan = await prisma.schemePlan.findUnique({ where: { id: e.schemeId } });
  const date = day(b.date, 'Payment date');
  if (date < e.startDate) bad('The payment date cannot be before the commencement date');
  const amount = toPaise(b.amount, 'Amount');
  if (amount <= 0) bad('Enter the amount');
  const emi = dbToPaise(e.emiAmount), left = e.installments - e.paidCount;
  let k = 1;
  if (plan.emiType === 'FIXED' || plan.emiType === 'MULTIPLIER') {
    if (amount % emi) bad(`The amount must be the EMI (₹${(emi / 100).toFixed(2)}) or a multiple of it`);
    k = amount / emi;
    if (k > left) bad(`Only ${left} installment(s) are left (₹${((left * emi) / 100).toFixed(2)})`);
  } else if (plan.emiType === 'FLEXIBLE') {
    if (amount < emi) bad(`The minimum installment is ₹${(emi / 100).toFixed(2)}`);
  } else if (amount !== emi) bad(`This single-payment scheme takes exactly ₹${(emi / 100).toFixed(2)}`);
  if (!['CASH', 'BANK'].includes(b.method)) bad('Choose cash or bank');
  const acc = await prisma.financeAccount.findUnique({ where: { id: b.accountId || '' }, select: { id: true, group: true, isActive: true } });
  if (!acc || !acc.isActive || acc.group !== (b.method === 'CASH' ? 'CASH_IN_HAND' : 'BANK_ACCOUNTS')) bad(`Choose an active ${b.method === 'CASH' ? 'cash' : 'bank'} account`);
  const rate = await rateFor(prisma, plan, e.branchId);
  const goldMg = rate ? Math.floor((amount * 1000) / rate) : null; // milligrams, rounded down
  const fy = financialYear(date);
  const pay = await withRetry(async (tx) => {
    const upd = await tx.schemeEnrollment.updateMany({ where: { id, status: 'ACTIVE', paidCount: e.paidCount }, data: {
      paidCount: e.paidCount + k, paidAmount: paiseToString(dbToPaise(e.paidAmount) + amount),
      goldWt: milliToString(Math.round(Number(e.goldWt) * 1000) + (goldMg || 0)), ...(e.paidCount + k >= e.installments && { status: 'MATURED' }) } });
    if (!upd.count) bad('Someone else just took a payment on this account; refresh');
    const receiptNo = await nextNo(tx, 'schemePayment', 'receiptNo', plan.receiptPrefix, fy);
    const v = await postVoucherInTx(tx, user, { type: 'RECEIPT', date, branchId: e.branchId, referenceNo: receiptNo, partyAccountId: acc.id,
      narration: `Scheme ${plan.name} · ${e.accountNo} · installment ${e.paidCount + 1}${k > 1 ? `–${e.paidCount + k}` : ''}`,
      lines: [
        { accountId: acc.id, debit: amount, credit: 0, narration: 'Scheme installment received' },
        { accountId: (await systemAccountInTx(tx, 'SCHEME_DEPOSITS')).id, debit: 0, credit: amount, narration: e.accountNo },
      ] });
    return tx.schemePayment.create({ data: { receiptNo, financialYear: fy, enrollmentId: id, installmentFrom: e.paidCount + 1, installmentTo: e.paidCount + k, date,
      amount: paiseToString(amount), method: b.method, accountId: acc.id, reference: text(b.reference, 60), rate: rate ? paiseToString(rate) : null,
      goldWt: goldMg === null ? null : milliToString(goldMg), voucherId: v.id, createdById: user.id } });
  });
  return { payment: (await listPayments({ receiptNo: pay.receiptNo })).data[0], account: await getEnrollment(id) };
}

/** Only the latest receipt of an account can be cancelled, so installment numbers stay in order */
export async function cancelPayment(user, paymentId, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  const p = await prisma.schemePayment.findUnique({ where: { id: paymentId } });
  if (!p) notFound('Receipt not found');
  if (p.status !== 'PAID') bad('This receipt is already cancelled');
  const e = await prisma.schemeEnrollment.findUnique({ where: { id: p.enrollmentId } });
  if (!['ACTIVE', 'MATURED'].includes(e.status)) bad(`The account is ${e.status.toLowerCase()}; its receipts cannot be cancelled`);
  if (p.installmentTo !== e.paidCount) bad('Cancel the latest receipt of this account first');
  const k = p.installmentTo - p.installmentFrom + 1;
  await prisma.$transaction(async (tx) => {
    const upd = await tx.schemeEnrollment.updateMany({ where: { id: e.id, paidCount: e.paidCount }, data: {
      paidCount: e.paidCount - k, paidAmount: paiseToString(dbToPaise(e.paidAmount) - dbToPaise(p.amount)),
      goldWt: milliToString(Math.max(0, Math.round(Number(e.goldWt) * 1000) - Math.round(Number(p.goldWt || 0) * 1000))), status: 'ACTIVE' } });
    if (!upd.count) bad('This account was just changed by someone else; refresh');
    await tx.schemePayment.update({ where: { id: p.id }, data: { status: 'CANCELLED', cancelReason: why } });
    if (p.voucherId) {
      const v = await tx.voucher.findUnique({ where: { id: p.voucherId }, select: { date: true } });
      if (v) { await assertOpenDate(tx, v.date); await tx.voucher.update({ where: { id: p.voucherId }, data: { status: 'CANCELLED', cancelReason: `Scheme receipt ${p.receiptNo} cancelled: ${why}`, cancelledAt: new Date() } }); }
    }
  });
  return getEnrollment(e.id);
}

/** Collection History. Query: { search?, from?, to?, schemeId?, branchId?, status?, receiptNo?, page? } → with totals of PAID receipts */
export async function listPayments(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const ew = { ...(q.schemeId && { schemeId: q.schemeId }), ...(q.branchId && { branchId: q.branchId }) };
  let textOr = null; // receipt no, account no, customer name / phone
  if (s) {
    const custs = await prisma.customer.findMany({ where: { OR: [{ firstName: { contains: s, mode: 'insensitive' } }, { lastName: { contains: s, mode: 'insensitive' } }, { phone: { contains: s } }] }, select: { id: true }, take: 500 });
    textOr = [{ receiptNo: { contains: s, mode: 'insensitive' } }, { enrollment: { accountNo: { contains: s, mode: 'insensitive' } } }, { enrollment: { customerId: { in: custs.map((c) => c.id) } } }];
  }
  const from = q.from ? day(q.from, 'From date', { future: true }) : null, to = q.to ? day(q.to, 'To date', { future: true }) : null;
  const where = {
    ...(q.receiptNo && { receiptNo: q.receiptNo }),
    ...((from || to) && { date: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
    ...(['PAID', 'CANCELLED'].includes(q.status) && { status: q.status }),
    ...(Object.keys(ew).length && { enrollment: ew }),
    ...(textOr && { OR: textOr }),
  };
  const paid = { ...where, status: 'PAID' };
  const [total, rows, sums] = await Promise.all([
    prisma.schemePayment.count({ where }),
    prisma.schemePayment.findMany({ where, include: { enrollment: true }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take }),
    prisma.schemePayment.aggregate({ where: paid, _sum: { amount: true, goldWt: true }, _count: { _all: true } }),
  ]);
  const accounts = await enrollmentsOut(rows.map((r) => r.enrollment));
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.createdById).filter(Boolean))] } }, select: { id: true, name: true } });
  const un = new Map(users.map((u) => [u.id, u.name]));
  return { data: rows.map((r, i) => { const a = accounts[i]; return { ...paymentOut(r, un), account: { id: a.id, accountNo: a.accountNo, status: a.status, scheme: a.scheme, branch: a.branch, installments: a.installments }, customer: a.customer }; }),
    total, page, pages: Math.max(1, Math.ceil(total / take)),
    totals: { receipts: sums._count._all, amount: R(sums._sum.amount) || 0, goldWt: W(sums._sum.goldWt) || 0 } };
}

/** Payment Due: active accounts whose next installment falls in the range. Query: { from?, to?, search?, branchId? } */
export async function dues(q = {}) {
  const from = iso(day(q.from || todayIST(), 'Due from', { future: true })), to = iso(day(q.to || iso(addPeriod(new Date(`${todayIST()}T00:00:00Z`), 1)), 'Due to', { future: true }));
  if (to < from) bad('The To date is before the From date');
  const list = await listEnrollments({ status: 'ACTIVE', branchId: q.branchId, search: q.search, limit: 100 });
  let rows = list.data;
  // listEnrollments pages at 100; walk the rest for large books
  for (let p = 2; p <= Math.min(list.pages, 50); p++) rows = rows.concat((await listEnrollments({ status: 'ACTIVE', branchId: q.branchId, search: q.search, limit: 100, page: p })).data);
  const out = rows.filter((e) => e.nextDueDate && e.nextDueDate >= from && e.nextDueDate <= to).sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  return { from, to, data: out, totalDue: out.reduce((s, e) => s + e.emiAmount, 0) };
}

/** Dashboard. Query: { from?, to?, branchId? } */
export async function dashboard(q = {}) {
  const today = todayIST();
  const from = day(q.from || iso(addPeriod(new Date(`${today}T00:00:00Z`), -1)), 'From date', { future: true }), to = day(q.to || today, 'To date', { future: true });
  const eb = { ...(q.branchId && { branchId: q.branchId }) };
  const pw = { status: 'PAID', ...(q.branchId && { enrollment: { branchId: q.branchId } }) };
  const [grouped, all, todays, series, byScheme, plans] = await Promise.all([
    prisma.schemeEnrollment.groupBy({ by: ['status'], where: eb, _count: { _all: true } }),
    prisma.schemePayment.aggregate({ where: pw, _sum: { amount: true, goldWt: true } }),
    prisma.schemePayment.aggregate({ where: { ...pw, date: new Date(`${today}T00:00:00.000Z`) }, _sum: { amount: true, goldWt: true } }),
    prisma.schemePayment.groupBy({ by: ['date'], where: { ...pw, date: { gte: from, lte: to } }, _sum: { amount: true } }),
    prisma.schemeEnrollment.groupBy({ by: ['schemeId'], where: { ...eb, status: { notIn: ['CANCELLED', 'REJECTED'] } }, _count: { _all: true }, _sum: { paidAmount: true } }),
    prisma.schemePlan.findMany({ select: { id: true, name: true } }),
  ]);
  const c = Object.fromEntries(grouped.map((x) => [x.status, x._count._all]));
  const pn = new Map(plans.map((p) => [p.id, p.name]));
  const byDay = new Map(series.map((s) => [iso(s.date), R(s._sum.amount) || 0]));
  const days = [];
  for (let d = new Date(from); d <= to && days.length < 400; d = new Date(d.getTime() + 86400000)) days.push({ date: iso(d), amount: byDay.get(iso(d)) || 0 });
  return {
    accounts: (c.PENDING || 0) + (c.ACTIVE || 0) + (c.MATURED || 0) + (c.CLOSED || 0), active: c.ACTIVE || 0, pending: c.PENDING || 0,
    matured: c.MATURED || 0, closed: c.CLOSED || 0, cancelled: c.CANCELLED || 0, rejected: c.REJECTED || 0,
    totalCollection: R(all._sum.amount) || 0, goldWt: W(all._sum.goldWt) || 0, today: R(todays._sum.amount) || 0, todayGold: W(todays._sum.goldWt) || 0,
    rangeCollection: days.reduce((s, d) => s + d.amount, 0), series: days,
    popularity: byScheme.map((x) => ({ schemeId: x.schemeId, name: pn.get(x.schemeId) || '—', accounts: x._count._all, collected: R(x._sum.paidAmount) || 0 })).sort((a, b) => b.accounts - a.accounts),
  };
}
