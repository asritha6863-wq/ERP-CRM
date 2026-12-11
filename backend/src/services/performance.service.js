import prisma from '../utils/prisma.js';
import { paiseToString, dbToPaise } from './finance/money.js';
import { todayIST } from './inventory/stock.service.js';

/**
 * Performance: staff and branch targets, incentive rules and the incentives earned on invoices.
 * Achievement and incentives use INVOICED sales only. Sales value is the pre-GST (taxable) value; weight is net weight.
 * Sales returns are not deducted.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const D = (s) => new Date(`${s}T00:00:00.000Z`);
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(D(v).getTime());
export const METRICS = ['SALES_VALUE', 'SALES_WEIGHT', 'SALES_QTY', 'INVOICE_COUNT'];
const CYCLES = ['MONTHLY', 'QUARTERLY', 'YEARLY', 'CUSTOM'];
const MONTHS = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };
const SCOPES = ['GLOBAL', 'BRANCH', 'STAFF', 'CATEGORY'];
const METHODS = ['PERCENT', 'PER_GRAM', 'PER_PIECE', 'FORMULA'];

const addMonths = (d, n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate()));
const lastDay = (d) => new Date(d.getTime() - 86400000);
/** The cycle that holds `day`: months are calendar months, quarters Apr–Jun…, years Apr–Mar (Indian FY) */
export function cycleRange(cycle, dayIso) {
  const d = D(dayIso);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (cycle === 'MONTHLY') { const s = new Date(Date.UTC(y, m, 1)); return [s, lastDay(addMonths(s, 1))]; }
  if (cycle === 'QUARTERLY') { const fm = (m + 9) % 12; const s = new Date(Date.UTC(y, m - (fm % 3), 1)); return [s, lastDay(addMonths(s, 3))]; }
  const s = new Date(Date.UTC(m >= 3 ? y : y - 1, 3, 1)); return [s, lastDay(addMonths(s, 12))];
}
/** The period a target is measured over today: FIXED → its own dates; RECURRING → the cycle (from startDate) that holds today */
export function periodOf(t, today = todayIST()) {
  if (t.targetType !== 'RECURRING' || !MONTHS[t.cycle]) return [new Date(t.startDate), new Date(t.endDate)];
  let s = new Date(t.startDate);
  if (D(today) < s) return [s, lastDay(addMonths(s, MONTHS[t.cycle]))];
  for (let i = 0; i < 1000; i++) { const next = addMonths(s, MONTHS[t.cycle]); if (next > D(today)) break; s = next; }
  return [s, lastDay(addMonths(s, MONTHS[t.cycle]))];
}

// ── Achievement ──────────────────────────────────────────

async function achieved(t, [from, to]) {
  const where = { status: 'INVOICED', date: { gte: from, lte: to }, ...(t.kind === 'STAFF' ? { salesmanId: t.userId } : { branchId: t.branchId }) };
  if (t.metric === 'INVOICE_COUNT') return prisma.sale.count({ where });
  if (t.metric === 'SALES_QTY') { const a = await prisma.saleLine.aggregate({ where: { sale: where }, _sum: { qty: true } }); return a._sum.qty || 0; }
  const a = await prisma.sale.aggregate({ where, _sum: { taxable: true, netWt: true } });
  return t.metric === 'SALES_VALUE' ? Math.round(Number(a._sum.taxable || 0) * 100) / 100 : Math.round(Number(a._sum.netWt || 0) * 1000) / 1000;
}
async function targetsOut(rows) {
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const [users, branches] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids(rows.map((r) => r.userId)) } }, select: { id: true, name: true, role: true, branchId: true } }),
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
  ]);
  const un = new Map(users.map((u) => [u.id, u])), bn = new Map(branches.map((b) => [b.id, b.name]));
  const today = todayIST();
  return Promise.all(rows.map(async (t) => {
    const period = periodOf(t, today);
    const goal = Number(t.goal), got = await achieved(t, period);
    const pct = goal > 0 ? Math.min(999, Math.round((got / goal) * 1000) / 10) : 0;
    const status = !t.isActive ? 'INACTIVE' : got >= goal ? 'ACHIEVED' : iso(period[0]) > today ? 'PENDING' : iso(period[1]) < today ? 'MISSED' : 'IN_PROGRESS';
    return { id: t.id, kind: t.kind, userId: t.userId, user: un.get(t.userId)?.name || null, role: un.get(t.userId)?.role || null, branchId: t.branchId, branch: bn.get(t.branchId) || null,
      metric: t.metric, goal, achieved: got, percent: pct, cycle: t.cycle, targetType: t.targetType, startDate: iso(t.startDate), endDate: iso(t.endDate),
      periodFrom: iso(period[0]), periodTo: iso(period[1]), notes: t.notes, isActive: t.isActive, status, updatedAt: t.updatedAt };
  }));
}
/** Query: { kind STAFF|BRANCH, search? } → rows with achievement and counts */
export async function listTargets(q = {}) {
  const kind = q.kind === 'BRANCH' ? 'BRANCH' : 'STAFF';
  const rows = await targetsOut(await prisma.perfTarget.findMany({ where: { kind }, orderBy: { createdAt: 'desc' }, take: 1000 }));
  const s = text(q.search, 60)?.toLowerCase();
  const LABEL = { SALES_VALUE: 'sales value', SALES_WEIGHT: 'sales weight', SALES_QTY: 'quantity pieces', INVOICE_COUNT: 'invoices' };
  const shown = s ? rows.filter((r) => [r.user, r.branch, LABEL[r.metric], r.cycle].some((x) => x && String(x).toLowerCase().includes(s))) : rows;
  const live = rows.filter((r) => r.isActive);
  const month = cycleRange('MONTHLY', todayIST()).map(iso);
  return { data: shown, summary: {
    total: rows.length, active: live.length, achieved: live.filter((r) => r.status === 'ACHIEVED').length, inProgress: live.filter((r) => r.status === 'IN_PROGRESS').length,
    pending: live.filter((r) => r.status === 'PENDING').length, missed: live.filter((r) => r.status === 'MISSED').length,
    branches: new Set(live.map((r) => r.branchId).filter(Boolean)).size,
    achievedThisMonth: live.filter((r) => r.status === 'ACHIEVED' && r.periodTo >= month[0] && r.periodFrom <= month[1]).length,
    totalValue: live.filter((r) => r.metric === 'SALES_VALUE').reduce((t, r) => t + r.goal, 0),
  } };
}

function cleanTarget(b) {
  if (!METRICS.includes(b.metric)) bad('Choose the performance metric');
  const goal = Number(b.goal);
  if (!Number.isFinite(goal) || goal <= 0) bad('Enter the goal');
  if (['SALES_QTY', 'INVOICE_COUNT'].includes(b.metric) && !Number.isInteger(goal)) bad('A count goal must be a whole number');
  if (!CYCLES.includes(b.cycle)) bad('Choose the review cycle');
  const targetType = b.targetType === 'RECURRING' ? 'RECURRING' : 'FIXED';
  if (targetType === 'RECURRING' && b.cycle === 'CUSTOM') bad('A recurring target needs a monthly, quarterly or yearly cycle');
  let start, end;
  if (b.startDate || b.endDate || b.cycle === 'CUSTOM') {
    if (!isDay(b.startDate) || !isDay(b.endDate)) bad('Enter the commencement and completion dates');
    start = D(b.startDate); end = D(b.endDate);
    if (end < start) bad('The completion date is before the commencement date');
  } else [start, end] = cycleRange(b.cycle, todayIST()); // the current month / quarter / year
  return { metric: b.metric, goal: goal.toFixed(3), cycle: b.cycle, targetType, startDate: start, endDate: end, notes: text(b.notes, 500), isActive: b.isActive !== false };
}
/** Body: { userId | branchIds[], metric, goal, cycle, targetType?, startDate?, endDate?, notes? } */
export async function createTargets(user, kind, b = {}) {
  const data = cleanTarget(b);
  if (kind === 'STAFF') {
    if (!b.userId || !(await prisma.user.count({ where: { id: b.userId, isActive: true } }))) bad('Choose an active staff member');
    await prisma.perfTarget.create({ data: { ...data, kind, userId: b.userId, createdById: user.id } });
  } else {
    const ids = [...new Set((Array.isArray(b.branchIds) ? b.branchIds : []).filter(Boolean))];
    if (!ids.length) bad('Select at least one branch');
    if ((await prisma.branch.count({ where: { id: { in: ids } } })) !== ids.length) bad('A branch was not found');
    for (const branchId of ids) await prisma.perfTarget.create({ data: { ...data, kind, branchId, createdById: user.id } });
  }
  return listTargets({ kind });
}
export async function updateTarget(id, b = {}) {
  const t = await prisma.perfTarget.findUnique({ where: { id } });
  if (!t) notFound('Target not found');
  const data = cleanTarget({ ...b, startDate: b.startDate || iso(t.startDate), endDate: b.endDate || iso(t.endDate) });
  if (t.kind === 'STAFF' && b.userId && b.userId !== t.userId) {
    if (!(await prisma.user.count({ where: { id: b.userId, isActive: true } }))) bad('Choose an active staff member');
    data.userId = b.userId;
  }
  await prisma.perfTarget.update({ where: { id }, data });
  return listTargets({ kind: t.kind });
}
export async function deleteTarget(id) {
  const t = await prisma.perfTarget.findUnique({ where: { id } });
  if (!t) notFound('Target not found');
  await prisma.perfTarget.delete({ where: { id } });
  return listTargets({ kind: t.kind });
}

// ── Incentive rules ──────────────────────────────────────

/** Arithmetic on v, w, q: numbers, + - * / ( ), min(a,b), max(a,b). Returns a function; never runs code. */
export function compileFormula(src) {
  const s = String(src || '').replace(/\s+/g, '');
  if (!s || s.length > 200) bad('Enter a formula (at most 200 characters)');
  let i = 0;
  const peek = () => s[i];
  const fail = () => bad(`Formula error near "${s.slice(i, i + 10) || 'end'}". Use v, w, q, numbers, + - * / ( ), min(), max().`);
  const num = () => { const m = /^\d+(\.\d+)?/.exec(s.slice(i)); if (!m) fail(); i += m[0].length; const n = Number(m[0]); return () => n; };
  function atom() {
    if (peek() === '(') { i++; const e = expr(); if (peek() !== ')') fail(); i++; return e; }
    if (peek() === '-') { i++; const a = atom(); return (x) => -a(x); }
    for (const f of ['min', 'max']) if (s.startsWith(`${f}(`, i)) {
      i += 4; const a = expr(); if (peek() !== ',') fail(); i++; const b = expr(); if (peek() !== ')') fail(); i++;
      return f === 'min' ? (x) => Math.min(a(x), b(x)) : (x) => Math.max(a(x), b(x));
    }
    if (['v', 'w', 'q'].includes(peek())) { const k = s[i++]; return (x) => x[k]; }
    return num();
  }
  function term() { let a = atom(); while (peek() === '*' || peek() === '/') { const op = s[i++]; const b = atom(), l = a; a = op === '*' ? (x) => l(x) * b(x) : (x) => { const d = b(x); return d ? l(x) / d : 0; }; } return a; }
  function expr() { let a = term(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const b = term(), l = a; a = op === '+' ? (x) => l(x) + b(x) : (x) => l(x) - b(x); } return a; }
  const f = expr();
  if (i !== s.length) fail();
  return f;
}
const rulesOut = async (rows) => {
  const ids = (k) => [...new Set(rows.filter((r) => r.scope === k).map((r) => r.scopeId).filter(Boolean))];
  const [b, u, c] = await Promise.all([
    prisma.branch.findMany({ where: { id: { in: ids('BRANCH') } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: ids('STAFF') } }, select: { id: true, name: true } }),
    prisma.productMaster.findMany({ where: { id: { in: ids('CATEGORY') } }, select: { id: true, name: true } }),
  ]);
  const n = new Map([...b, ...u, ...c].map((x) => [x.id, x.name]));
  return rows.map((r) => ({ ...r, rate: r.rate === null ? null : Number(r.rate), scopeName: r.scope === 'GLOBAL' ? 'All sales' : n.get(r.scopeId) || '—' }));
};
export async function listRules(q = {}) {
  const s = text(q.search, 60);
  const rows = await prisma.incentiveRule.findMany({ where: s ? { name: { contains: s, mode: 'insensitive' } } : {}, orderBy: [{ priority: 'asc' }, { name: 'asc' }] });
  return rulesOut(rows);
}
export async function saveRule(id, b = {}) {
  const name = text(b.name, 80);
  if (!name) bad('Enter the rule name');
  const scope = b.scope || 'GLOBAL';
  if (!SCOPES.includes(scope)) bad('Choose the scope');
  let scopeId = null;
  if (scope !== 'GLOBAL') {
    scopeId = b.scopeId || null;
    const model = { BRANCH: 'branch', STAFF: 'user', CATEGORY: 'productMaster' }[scope];
    if (!scopeId || !(await prisma[model].count({ where: { id: scopeId, ...(scope === 'CATEGORY' && { type: 'CATEGORY' }) } }))) bad(`Choose the ${scope.toLowerCase()}`);
  }
  if (!METHODS.includes(b.method)) bad('Choose the calculation method');
  let rate = null, formula = null;
  if (b.method === 'FORMULA') { formula = text(b.formula, 200); compileFormula(formula); }
  else {
    rate = Number(b.rate);
    if (!Number.isFinite(rate) || rate <= 0) bad('Enter the rate');
    if (b.method === 'PERCENT' && rate > 100) bad('A percentage cannot be more than 100');
  }
  const priority = Number(b.priority ?? 1);
  if (!Number.isInteger(priority) || priority < 1 || priority > 999) bad('Priority must be a whole number from 1 to 999');
  const clash = await prisma.incentiveRule.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) }, select: { id: true } });
  if (clash) bad(`A rule named ${name} already exists`);
  const data = { name, scope, scopeId, method: b.method, rate: rate === null ? null : rate.toFixed(4), formula, priority, isActive: b.isActive !== false };
  if (id) await prisma.incentiveRule.update({ where: { id }, data }).catch(() => notFound('Rule not found'));
  else await prisma.incentiveRule.create({ data });
  return listRules();
}
export async function deleteRule(id) {
  await prisma.incentiveRule.delete({ where: { id } }).catch(() => notFound('Rule not found'));
  return listRules();
}

// ── Incentives earned ────────────────────────────────────

const lineMatch = (r, sale, l) => r.scope === 'GLOBAL' || (r.scope === 'BRANCH' && r.scopeId === sale.branchId) || (r.scope === 'STAFF' && r.scopeId === sale.salesmanId) || (r.scope === 'CATEGORY' && r.scopeId === l.categoryId);
/** Incentive on one invoice: per line, the first matching rule by priority. Amounts in paise. */
export function incentiveFor(sale, rules) {
  const live = rules.filter((r) => r.isActive).sort((a, b) => a.priority - b.priority);
  const fns = new Map(live.filter((r) => r.method === 'FORMULA').map((r) => [r.id, compileFormula(r.formula)]));
  const details = [];
  for (const l of sale.lines || []) {
    const r = live.find((x) => lineMatch(x, sale, l));
    if (!r) continue;
    const v = dbToPaise(l.taxable) / 100, w = Number(l.netWt || 0), q = l.qty || 1, rate = Number(r.rate || 0);
    const rupees = r.method === 'PERCENT' ? (v * rate) / 100 : r.method === 'PER_GRAM' ? w * rate : r.method === 'PER_PIECE' ? q * rate : fns.get(r.id)({ v, w, q });
    const paise = Math.max(0, Math.round((Number.isFinite(rupees) ? rupees : 0) * 100));
    if (paise) details.push({ barcode: l.barcode, name: l.name, rule: r.name, base: r.method === 'PER_GRAM' ? `${w} g` : r.method === 'PER_PIECE' ? `${q} pc` : `₹${v.toFixed(2)}`, amount: paise / 100 });
  }
  return { amount: details.reduce((s, d) => s + Math.round(d.amount * 100), 0), details };
}
/** Works out incentives for invoiced sales in the range that have a salesman and no incentive yet; cancels pending ones on cancelled invoices */
export async function processSales(q = {}) {
  const from = isDay(q.from) ? D(q.from) : cycleRange('MONTHLY', todayIST())[0], to = isDay(q.to) ? D(q.to) : D(todayIST());
  if (to < from) bad('The To date is before the From date');
  const rules = await prisma.incentiveRule.findMany({ where: { isActive: true } });
  const done = new Set((await prisma.staffIncentive.findMany({ where: { date: { gte: from, lte: to } }, select: { saleId: true } })).map((x) => x.saleId));
  const sales = await prisma.sale.findMany({ where: { status: 'INVOICED', salesmanId: { not: null }, date: { gte: from, lte: to } }, include: { lines: true }, take: 5000 });
  let created = 0, skipped = 0;
  for (const s of sales) {
    if (done.has(s.id)) continue;
    const { amount, details } = incentiveFor(s, rules);
    if (!amount) { skipped++; continue; }
    await prisma.staffIncentive.create({ data: { saleId: s.id, invoiceNo: s.invoiceNo || s.estimateNo, date: s.date, userId: s.salesmanId, branchId: s.branchId,
      salesValue: paiseToString(dbToPaise(s.taxable)), amount: paiseToString(amount), details } }).then(() => { created++; }).catch((e) => { if (e?.code !== 'P2002') throw e; });
  }
  const cancelledIds = (await prisma.sale.findMany({ where: { status: 'CANCELLED', date: { gte: from, lte: to } }, select: { id: true } })).map((x) => x.id);
  const voided = cancelledIds.length ? (await prisma.staffIncentive.updateMany({ where: { saleId: { in: cancelledIds }, status: 'PENDING' }, data: { status: 'CANCELLED' } })).count : 0;
  return { created, noIncentive: skipped, cancelled: voided };
}
/** Query: { search?, status?, from?, to?, userId?, page? } */
export async function listIncentives(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const where = {
    ...(['PENDING', 'PAID', 'CANCELLED'].includes(q.status) && { status: q.status }),
    ...(q.userId && { userId: q.userId }),
    ...((isDay(q.from) || isDay(q.to)) && { date: { ...(isDay(q.from) && { gte: D(q.from) }), ...(isDay(q.to) && { lte: D(q.to) }) } }),
  };
  if (s) {
    const us = await prisma.user.findMany({ where: { name: { contains: s, mode: 'insensitive' } }, select: { id: true } });
    where.OR = [{ invoiceNo: { contains: s, mode: 'insensitive' } }, { userId: { in: us.map((u) => u.id) } }];
  }
  const base = { ...where }; delete base.status;
  const [total, rows, sums] = await Promise.all([
    prisma.staffIncentive.count({ where }),
    prisma.staffIncentive.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take }),
    prisma.staffIncentive.groupBy({ by: ['status'], where: base, _sum: { amount: true } }),
  ]);
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const [users, branches] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids(rows.flatMap((r) => [r.userId, r.paidById])) } }, select: { id: true, name: true } }),
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
  ]);
  const un = new Map(users.map((u) => [u.id, u.name])), bn = new Map(branches.map((b) => [b.id, b.name]));
  const sum = (st) => dbToPaise(sums.find((x) => x.status === st)?._sum.amount) / 100;
  return { data: rows.map((r) => ({ id: r.id, saleId: r.saleId, invoiceNo: r.invoiceNo, date: iso(r.date), userId: r.userId, user: un.get(r.userId) || '—', branch: bn.get(r.branchId) || '—',
    salesValue: dbToPaise(r.salesValue) / 100, amount: dbToPaise(r.amount) / 100, details: r.details, status: r.status, paidAt: r.paidAt, paidRef: r.paidRef, paidBy: un.get(r.paidById) || null })),
  total, page, pages: Math.max(1, Math.ceil(total / take)), totals: { earned: sum('PENDING') + sum('PAID'), pending: sum('PENDING'), paid: sum('PAID') } };
}
/** Body: { ids: [], reference? } → PENDING incentives become PAID (the payout itself is made outside this screen) */
export async function markPaid(user, b = {}) {
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).filter(Boolean))];
  if (!ids.length) bad('Choose the incentives to mark as paid');
  const n = await prisma.staffIncentive.updateMany({ where: { id: { in: ids }, status: 'PENDING' }, data: { status: 'PAID', paidAt: new Date(), paidById: user.id, paidRef: text(b.reference, 60) } });
  if (!n.count) bad('None of these incentives are pending');
  return { paid: n.count };
}
