import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise, mulDivRound } from '../finance/money.js';
import { financialYear, postVoucherInTx, systemAccountInTx } from '../finance/finance.service.js';
import { withNumber, checkBranch, todayIST } from './stock.service.js';
import { normalizeMobile, mobileError } from '../../utils/phone.js';

/**
 * Inventory → Customer repairs. A repair job (REP/) holds the customer's own jewellery, so stock is not touched.
 * Stages: RECEIVED → IN_PROGRESS (worker assigned) → READY → DELIVERED; CANCELLED returns the items unrepaired.
 * Delivery posts a sales voucher: Dr cash / bank (bill total, including any advance), Cr Repair Income and output GST.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => Math.round(m) / 1000;
const W = (d) => (d === null || d === undefined ? null : g(mg(d)));
const R = (d) => (d === null || d === undefined ? null : dbToPaise(d) / 100);
const day = (v, label, { future = false } = {}) => {
  const s = v || todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) bad(`${label} must be a date`);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  if (!future && iso(d) > todayIST()) bad(`${label} cannot be in the future`);
  return d;
};
export const REPAIR_TYPES = ['POLISH', 'REPAIR', 'RESIZE', 'STONE_SETTING', 'RHODIUM', 'SOLDERING', 'CLEANING', 'OTHER'];
const GST_RATES = [0, 3, 5, 12, 18];
const OPEN = ['RECEIVED', 'IN_PROGRESS', 'READY'];
const event = (user, status, note) => ({ at: new Date().toISOString(), status, note: note || null, userId: user.id });

/** Body: { branchId, customerId?, customerName?, customerPhone?, date?, expectedDate?, remarks?, advance?, lines: [{ categoryId?, productId?, type, purityId?, qty?, grossWt, netWt?, condition?, issue?, baseCost?, gstRate? }] } */
export async function createJob(user, b) {
  const date = day(b.date, 'Inward date');
  const expectedDate = b.expectedDate ? day(b.expectedDate, 'Expected delivery', { future: true }) : null;
  if (expectedDate && expectedDate < date) bad('Expected delivery cannot be before the inward date');
  const branchId = await checkBranch(b.branchId, 'service branch');
  let name = text(b.customerName, 120), phone = b.customerPhone;
  if (b.customerId) {
    const c = await prisma.customer.findUnique({ where: { id: b.customerId }, select: { firstName: true, lastName: true, phone: true } });
    if (!c) bad('Customer not found');
    name = name || `${c.firstName} ${c.lastName}`.trim();
    phone = phone || c.phone;
  }
  if (!name) bad('Choose or enter the customer');
  const ph = normalizeMobile(phone);
  if (ph === undefined) bad(mobileError(phone, 'phone number'));
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter(Boolean);
  if (!raw.length) bad('Add at least one repair item');
  if (raw.length > 100) bad('At most 100 items');
  const lines = raw.map((l, i) => {
    const row = `Item ${i + 1}`;
    if (!REPAIR_TYPES.includes(l.type)) bad(`${row}: choose the repair type`);
    const qty = l.qty === undefined || l.qty === '' ? 1 : Number(l.qty);
    if (!Number.isInteger(qty) || qty < 1) bad(`${row}: quantity must be a whole number of 1 or more`);
    const gross = toMilli(l.grossWt, `${row} gross weight`);
    if (gross <= 0) bad(`${row}: enter the gross weight`);
    const net = l.netWt === undefined || l.netWt === '' || l.netWt === null ? gross : toMilli(l.netWt, `${row} net weight`);
    if (net <= 0 || net > gross) bad(`${row}: net weight must be more than 0 and not more than gross`);
    const base = toPaise(l.baseCost ?? 0, `${row} base cost`);
    const rate = l.gstRate === undefined || l.gstRate === '' ? 18 : Number(l.gstRate);
    if (!GST_RATES.includes(rate)) bad(`${row}: GST % must be one of ${GST_RATES.join(', ')}`);
    const gst = mulDivRound(base, Math.round(rate * 100), 10000);
    return { categoryId: l.categoryId || null, productId: l.productId || null, type: l.type, purityId: l.purityId || null, qty, gross, net,
      condition: text(l.condition, 200), issue: text(l.issue, 300), base, rate, gst, sortOrder: i };
  });
  const sum = (k) => lines.reduce((s, l) => s + l[k], 0);
  const advance = toPaise(b.advance ?? 0, 'Advance deposit');
  if (advance > sum('base') + sum('gst') && sum('base') > 0) bad('The advance cannot be more than the estimated total');
  const fy = financialYear(date);
  const job = await withNumber('repairJob', 'jobNo', 'REP', fy, (tx, jobNo) => tx.repairJob.create({ data: {
    jobNo, financialYear: fy, branchId, customerId: b.customerId || null, customerName: name, customerPhone: ph || null, date, expectedDate, remarks: text(b.remarks, 500),
    advance: paiseToString(advance), baseCost: paiseToString(sum('base')), gst: paiseToString(sum('gst')), total: paiseToString(sum('base') + sum('gst')),
    qty: sum('qty'), grossWt: milliToString(sum('gross')), netWt: milliToString(sum('net')), events: [event(user, 'RECEIVED', 'Received from customer')], createdById: user.id,
    lines: { create: lines.map((l) => ({ categoryId: l.categoryId, productId: l.productId, type: l.type, purityId: l.purityId, qty: l.qty, grossWt: milliToString(l.gross), netWt: milliToString(l.net),
      condition: l.condition, issue: l.issue, baseCost: paiseToString(l.base), gstRate: String(l.rate), gst: paiseToString(l.gst), total: paiseToString(l.base + l.gst), sortOrder: l.sortOrder })) },
  } }));
  return getJob(job.id);
}

/** Moves a job one stage: action start (with workerId or workerName) | ready */
export async function advanceJob(user, id, b = {}) {
  const job = await prisma.repairJob.findUnique({ where: { id } });
  if (!job) notFound('Repair job not found');
  const note = text(b.note, 300);
  let data, from;
  if (b.action === 'start') {
    from = 'RECEIVED';
    let workerName = text(b.workerName, 120);
    if (b.workerId) {
      const w = await prisma.productMaster.findFirst({ where: { id: b.workerId, type: 'SUPPLIER' }, select: { name: true, isActive: true } });
      if (!w || !w.isActive) bad('Choose an active karigar');
      workerName = w.name;
    }
    if (!workerName) bad('Choose the karigar or enter the worker doing the repair');
    data = { status: 'IN_PROGRESS', workerId: b.workerId || null, workerName };
    data.events = [...job.events, event(user, 'IN_PROGRESS', `Assigned to ${workerName}${note ? ` · ${note}` : ''}`)];
  } else if (b.action === 'ready') {
    from = 'IN_PROGRESS';
    data = { status: 'READY', events: [...job.events, event(user, 'READY', note || 'Work done, ready for delivery')] };
  } else bad('Unknown action');
  if (job.status !== from) bad(`This job is ${job.status.replace('_', ' ').toLowerCase()}; it cannot be ${b.action === 'start' ? 'started' : 'marked ready'} now`);
  const upd = await prisma.repairJob.updateMany({ where: { id, status: from }, data });
  if (!upd.count) bad('This job was just changed by someone else; refresh');
  return getJob(id);
}

/**
 * Body: { date?, lines: [{ id, outGrossWt, outNetWt? }], extraCharges?, discount?, paymentMethod CASH|BANK, paymentAccountId }.
 * Final total = estimate + extra − discount (GST stays as estimated); the customer pays final total − advance now.
 */
export async function deliverJob(user, id, b = {}) {
  const job = await prisma.repairJob.findUnique({ where: { id }, include: { lines: true } });
  if (!job) notFound('Repair job not found');
  if (!OPEN.includes(job.status)) bad(`This job is already ${job.status.toLowerCase()}`);
  const date = day(b.date, 'Delivery date');
  if (date < job.date) bad('The delivery date cannot be before the inward date');
  const given = new Map((Array.isArray(b.lines) ? b.lines : []).map((l) => [l.id, l]));
  const outs = job.lines.map((l, i) => {
    const x = given.get(l.id);
    const row = `Item ${i + 1}`;
    if (!x) bad(`${row}: enter the weight handed back`);
    const gross = toMilli(x.outGrossWt, `${row} weight`);
    if (gross <= 0) bad(`${row}: enter the weight handed back`);
    const net = x.outNetWt === undefined || x.outNetWt === '' || x.outNetWt === null ? Math.max(0, gross - (mg(l.grossWt) - mg(l.netWt))) : toMilli(x.outNetWt, `${row} net weight`);
    if (net > gross) bad(`${row}: net weight cannot be more than gross`);
    return { id: l.id, gross, net };
  });
  const extra = toPaise(b.extraCharges ?? 0, 'Extra charges'), discount = toPaise(b.discount ?? 0, 'Discount');
  const estimate = dbToPaise(job.total), gst = dbToPaise(job.gst), advance = dbToPaise(job.advance);
  const final = estimate + extra - discount;
  if (final < gst) bad('The discount is too large: the bill cannot be less than its GST');
  const collected = final - advance;
  if (collected < 0) bad(`The advance (₹${advance / 100}) is more than the bill (₹${final / 100}). Reduce the discount or refund the difference outside the app.`);
  let account = null;
  if (final > 0) {
    if (!['CASH', 'BANK'].includes(b.paymentMethod)) bad('Choose cash or bank');
    account = await prisma.financeAccount.findUnique({ where: { id: b.paymentAccountId || '' }, select: { id: true, group: true, isActive: true } });
    if (!account || account.group !== (b.paymentMethod === 'CASH' ? 'CASH_IN_HAND' : 'BANK_ACCOUNTS') || !account.isActive) bad(`Choose an active ${b.paymentMethod === 'CASH' ? 'cash' : 'bank'} account`);
  }
  const sum = (k) => outs.reduce((s, l) => s + l[k], 0);
  await prisma.$transaction(async (tx) => {
    const upd = await tx.repairJob.updateMany({ where: { id, status: { in: OPEN } }, data: {
      status: 'DELIVERED', deliveredAt: new Date(`${iso(date)}T12:00:00.000Z`), extraCharges: paiseToString(extra), discount: paiseToString(discount), finalTotal: paiseToString(final),
      paymentMethod: final > 0 ? b.paymentMethod : null, paymentAccountId: account?.id || null, collected: paiseToString(collected),
      outGrossWt: milliToString(sum('gross')), outNetWt: milliToString(sum('net')),
      events: [...job.events, event(user, 'DELIVERED', `Delivered · bill ₹${(final / 100).toFixed(2)}, advance ₹${(advance / 100).toFixed(2)}, collected ₹${(collected / 100).toFixed(2)}`)],
    } });
    if (!upd.count) bad('This job was just delivered by someone else');
    for (const l of outs) await tx.repairJobLine.update({ where: { id: l.id }, data: { outGrossWt: milliToString(l.gross), outNetWt: milliToString(l.net) } });
    if (final > 0) {
      const cgst = Math.floor(gst / 2), sgst = gst - cgst;
      const v = await postVoucherInTx(tx, user, {
        type: 'SALES', date, branchId: job.branchId, referenceNo: job.jobNo, partyAccountId: account.id,
        narration: `Repair ${job.jobNo} for ${job.customerName}${advance ? ` (includes advance ₹${(advance / 100).toFixed(2)})` : ''}`,
        lines: [
          { accountId: account.id, debit: final, credit: 0, narration: 'Repair bill received' },
          { accountId: (await systemAccountInTx(tx, 'REPAIR_INCOME')).id, debit: 0, credit: final - gst, narration: 'Repair charges' },
          { accountId: (await systemAccountInTx(tx, 'GST_OUTPUT_CGST')).id, debit: 0, credit: cgst, narration: 'Output CGST' },
          { accountId: (await systemAccountInTx(tx, 'GST_OUTPUT_SGST')).id, debit: 0, credit: sgst, narration: 'Output SGST' },
        ],
      });
      await tx.repairJob.update({ where: { id }, data: { voucherId: v.id } });
    }
  });
  return getJob(id);
}

/** Before delivery: the items go back to the customer unrepaired */
export async function cancelJob(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  const job = await prisma.repairJob.findUnique({ where: { id } });
  if (!job) notFound('Repair job not found');
  if (!OPEN.includes(job.status)) bad(`This job is already ${job.status.toLowerCase()}`);
  const upd = await prisma.repairJob.updateMany({ where: { id, status: { in: OPEN } }, data: { status: 'CANCELLED', cancelReason: why, events: [...job.events, event(user, 'CANCELLED', why)] } });
  if (!upd.count) bad('This job was just changed by someone else');
  return getJob(id);
}

const closedAt = (j) => (j.status === 'DELIVERED' ? j.deliveredAt : j.status === 'CANCELLED' ? new Date([...j.events].reverse().find((e) => e.status === 'CANCELLED')?.at || j.updatedAt) : null);

async function jobsOut(rows) {
  const ls = rows.flatMap((r) => r.lines || []);
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const [masters, branches, users, products, vouchers, accounts] = await Promise.all([
    prisma.productMaster.findMany({ where: { id: { in: ids(ls.flatMap((l) => [l.categoryId, l.purityId])) } }, select: { id: true, name: true } }),
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: ids([...rows.map((r) => r.createdById), ...rows.flatMap((r) => (r.events || []).map((e) => e.userId))]) } }, select: { id: true, name: true } }),
    prisma.product.findMany({ where: { id: { in: ids(ls.map((l) => l.productId)) } }, select: { id: true, name: true } }),
    prisma.voucher.findMany({ where: { id: { in: ids(rows.map((r) => r.voucherId)) } }, select: { id: true, voucherNo: true } }),
    prisma.financeAccount.findMany({ where: { id: { in: ids(rows.map((r) => r.paymentAccountId)) } }, select: { id: true, name: true } }),
  ]);
  const [mn, bn, un, pn, an] = [masters, branches, users, products, accounts].map((a) => new Map(a.map((x) => [x.id, x.name])));
  const vn = new Map(vouchers.map((v) => [v.id, v.voucherNo]));
  const today = todayIST();
  return rows.map((r) => ({
    id: r.id, jobNo: r.jobNo, date: iso(r.date), expectedDate: iso(r.expectedDate), status: r.status, cancelReason: r.cancelReason, remarks: r.remarks,
    branchId: r.branchId, branch: bn.get(r.branchId) || '—', customerId: r.customerId, customerName: r.customerName, customerPhone: r.customerPhone,
    workerName: r.workerName, advance: R(r.advance), baseCost: R(r.baseCost), gst: R(r.gst), total: R(r.total),
    qty: r.qty, grossWt: W(r.grossWt), netWt: W(r.netWt), overdue: OPEN.includes(r.status) && !!r.expectedDate && iso(r.expectedDate) < today,
    deliveredAt: r.deliveredAt, extraCharges: R(r.extraCharges), discount: R(r.discount), finalTotal: R(r.finalTotal), collected: R(r.collected),
    paymentMethod: r.paymentMethod, paymentAccount: an.get(r.paymentAccountId) || null, outGrossWt: W(r.outGrossWt), outNetWt: W(r.outNetWt), voucherNo: vn.get(r.voucherId) || null,
    createdBy: un.get(r.createdById) || null, createdAt: r.createdAt, closedAt: closedAt(r),
    events: (r.events || []).map((e) => ({ ...e, user: un.get(e.userId) || null })),
    lines: (r.lines || []).sort((a, b) => a.sortOrder - b.sortOrder).map((l) => ({
      id: l.id, category: mn.get(l.categoryId) || null, product: pn.get(l.productId) || null, type: l.type, purity: mn.get(l.purityId) || null, qty: l.qty,
      grossWt: W(l.grossWt), netWt: W(l.netWt), condition: l.condition, issue: l.issue, baseCost: R(l.baseCost), gstRate: Number(l.gstRate), gst: R(l.gst), total: R(l.total),
      outGrossWt: W(l.outGrossWt), outNetWt: W(l.outNetWt),
    })),
  }));
}
export async function getJob(id) {
  const r = await prisma.repairJob.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Repair job not found');
  return (await jobsOut([r]))[0];
}
/** Outward: find by job number (scanned or typed, with or without the slashes) */
export async function findJob(no) {
  const s = text(no, 40)?.toUpperCase();
  if (!s) bad('Enter the repair job number');
  let r = await prisma.repairJob.findUnique({ where: { jobNo: s }, include: { lines: true } });
  if (!r) {
    const digits = s.replace(/[^A-Z0-9]/g, '');
    const all = await prisma.repairJob.findMany({ where: { jobNo: { endsWith: digits.slice(-4) } }, include: { lines: true }, take: 50 });
    r = all.find((j) => j.jobNo.replace(/[^A-Z0-9]/g, '') === digits) || null;
  }
  if (!r) notFound(`Repair job ${s} not found`);
  return (await jobsOut([r]))[0];
}
/** Query: { status? ('OPEN' = not closed), branchId?, search?, overdue?, page? } → with dashboard counts */
export async function listJobs(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 24));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const base = { ...(q.branchId && { branchId: q.branchId }) };
  const where = { ...base,
    ...(q.status === 'OPEN' ? { status: { in: OPEN } } : q.status && { status: q.status }),
    ...(q.overdue === 'true' && { status: { in: OPEN }, expectedDate: { lt: new Date(`${todayIST()}T00:00:00.000Z`) } }),
    ...(s && { OR: [{ jobNo: { contains: s, mode: 'insensitive' } }, { customerName: { contains: s, mode: 'insensitive' } }, { customerPhone: { contains: s } }] }) };
  const [total, rows, grouped, overdue] = await Promise.all([
    prisma.repairJob.count({ where }),
    prisma.repairJob.findMany({ where, include: { lines: true }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.repairJob.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    prisma.repairJob.count({ where: { ...base, status: { in: OPEN }, expectedDate: { lt: new Date(`${todayIST()}T00:00:00.000Z`) } } }),
  ]);
  const c = Object.fromEntries(grouped.map((x) => [x.status, x._count._all]));
  return { data: await jobsOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { total: Object.values(c).reduce((a, n) => a + n, 0) - (c.CANCELLED || 0), active: (c.RECEIVED || 0) + (c.IN_PROGRESS || 0), ready: c.READY || 0, delivered: c.DELIVERED || 0, overdue } };
}

/**
 * Register for a period: per job, opening (received before the period and still with us), inward, outward (delivered or
 * cancelled in the period) and closing quantity and gross weight. Query: { branchId?, from, to }
 */
export async function register(q = {}) {
  const from = day(q.from || todayIST(), 'From date', { future: true }), to = day(q.to || todayIST(), 'To date', { future: true });
  if (to < from) bad('The To date is before the From date');
  const end = new Date(to.getTime() + 86400000);
  const rows = await prisma.repairJob.findMany({ where: { ...(q.branchId && { branchId: q.branchId }), date: { lt: end } }, include: { lines: true }, orderBy: { date: 'asc' }, take: 5000 });
  const out = [];
  for (const j of rows) {
    const closed = closedAt(j);
    if (closed && closed < from) continue; // finished before the period
    const qty = j.qty, wt = mg(j.grossWt), outWt = j.status === 'DELIVERED' ? mg(j.outGrossWt) : wt;
    const opening = j.date < from;
    const outward = !!closed && closed < end;
    out.push({ id: j.id, jobNo: j.jobNo, date: iso(j.date), customerName: j.customerName, status: j.status,
      items: (j.lines || []).map((l) => l.type.replace('_', ' ').toLowerCase()).filter((v, i, a) => a.indexOf(v) === i).join(', '),
      openingQty: opening ? qty : 0, openingWt: opening ? g(wt) : 0, inwardQty: opening ? 0 : qty, inwardWt: opening ? 0 : g(wt),
      outwardQty: outward ? qty : 0, outwardWt: outward ? g(outWt) : 0, closingQty: outward ? 0 : qty, closingWt: outward ? 0 : g(wt) });
  }
  const sum = (k) => out.reduce((s, r) => s + r[k], 0);
  return { from: iso(from), to: iso(to), rows: out, totals: Object.fromEntries(['openingQty', 'inwardQty', 'outwardQty', 'closingQty'].map((k) => [k, sum(k)]).concat(['openingWt', 'inwardWt', 'outwardWt', 'closingWt'].map((k) => [k, g(mg(sum(k)))]))) };
}
