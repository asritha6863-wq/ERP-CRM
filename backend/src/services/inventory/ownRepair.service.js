import prisma from '../../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise } from '../finance/money.js';
import { financialYear } from '../finance/finance.service.js';
import { withNumber, checkBranch, todayIST } from './stock.service.js';
import { priceCheck } from './sku.service.js';
import { REPAIR_TYPES } from './repair.service.js';

/**
 * Inventory → Own stock repairs. A job (ORJ/) takes tagged pieces out of stock (status ON_REPAIR) for repair.
 * Stages: PENDING (no worker yet) → IN_PROGRESS (worker assigned) → COMPLETED once every piece is received back.
 * Receiving a piece puts it back IN_STOCK with its new weights and records the process loss or the metal added.
 * Pieces can be received a few at a time. CANCELLED (only before any piece is received) returns all pieces unchanged.
 * No accounting voucher is posted: the repair charge is recorded on the job only.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const mg = (d) => Math.round(Number(d || 0) * 1000);
const g = (m) => Math.round(m) / 1000;
const W = (d) => (d === null || d === undefined ? null : g(mg(d)));
const R = (d) => (d === null || d === undefined ? null : dbToPaise(d) / 100);
const P = (rupees) => Math.round(Number(rupees || 0) * 100);
const day = (v, label, { future = false } = {}) => {
  const s = v || todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) bad(`${label} must be a date`);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) bad(`${label} must be a date`);
  if (!future && iso(d) > todayIST()) bad(`${label} cannot be in the future`);
  return d;
};
const OPEN = ['PENDING', 'IN_PROGRESS'];
const event = (user, status, note) => ({ at: new Date().toISOString(), status, note: note || null, userId: user.id });

/** Fine fraction from the purity name: "22K" → 22/24, "916" / "750" / "925" → n/1000. Unknown → null. */
export function purityFraction(name) {
  const s = String(name || '');
  const k = s.match(/(\d{1,2}(?:\.\d+)?)\s*(?:K|KT|CT|CARAT)\b/i);
  if (k && +k[1] > 0 && +k[1] <= 24) return +k[1] / 24;
  const n = s.match(/\b(\d{3})\b/);
  if (n && +n[1] > 0 && +n[1] <= 999) return +n[1] / 1000;
  return null;
}

async function worker(b) {
  let workerName = text(b.workerName, 120);
  if (b.workerId) {
    const w = await prisma.productMaster.findFirst({ where: { id: b.workerId, type: 'SUPPLIER' }, select: { name: true, isActive: true } });
    if (!w || !w.isActive) bad('Choose an active karigar');
    workerName = w.name;
  }
  return { workerId: b.workerId || null, workerName };
}

/**
 * A piece ready to send: must be in stock at the branch. Returns the piece with today's valuation and pure weight.
 * Query: { barcode, branchId }
 */
export async function lookupPiece(q = {}) {
  const p = await priceCheck(q.barcode);
  if (p.status !== 'IN_STOCK') bad(`${p.barcode} is ${String(p.status).replace(/_/g, ' ').toLowerCase()}; only pieces in stock can be sent for repair`);
  if (q.branchId && p.branchId !== q.branchId) bad(`${p.barcode} belongs to ${p.branch || 'another branch'}`);
  const cost = (await prisma.stockPiece.findUnique({ where: { id: p.id }, select: { cost: true } }))?.cost ?? null;
  const frac = purityFraction(p.purity);
  const net = mg(p.netWt ?? p.grossWt);
  return {
    id: p.id, barcode: p.barcode, branchId: p.branchId, branch: p.branch, model: p.model, designCode: p.designCode, product: p.product,
    category: p.category, purity: p.purity, grossWt: p.grossWt, netWt: p.netWt ?? p.grossWt, pureWt: frac === null ? null : g(Math.round(net * frac)),
    purchase: cost, metal: p.metalValue, making: p.making, tax: p.gst, total: p.total, rateMissing: p.rateMissing,
  };
}

/** Body: { branchId, workerId?, workerName?, date?, expectedDate?, remarks?, lines: [{ barcode, type, description? }] } */
export async function createJob(user, b) {
  const date = day(b.date, 'Issue date');
  const expectedDate = b.expectedDate ? day(b.expectedDate, 'Expected completion', { future: true }) : null;
  if (expectedDate && expectedDate < date) bad('Expected completion cannot be before the issue date');
  const branchId = await checkBranch(b.branchId, 'branch');
  const w = await worker(b);
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter(Boolean);
  if (!raw.length) bad('Scan at least one barcode');
  if (raw.length > 100) bad('At most 100 pieces on one job');
  const seen = new Set();
  const lines = [];
  for (const [i, l] of raw.entries()) {
    const row = `Line ${i + 1}`;
    if (!REPAIR_TYPES.includes(l.type)) bad(`${row}: choose the repair type`);
    const code = text(l.barcode, 40)?.toUpperCase();
    if (!code) bad(`${row}: barcode missing`);
    if (seen.has(code)) bad(`${code} is on the job twice`);
    seen.add(code);
    const p = await lookupPiece({ barcode: code, branchId });
    lines.push({ p, type: l.type, description: text(l.description, 300), sortOrder: i });
  }
  const sum = (f) => lines.reduce((s, l) => s + f(l), 0);
  const fy = financialYear(date);
  const status = w.workerName ? 'IN_PROGRESS' : 'PENDING';
  const ev = [event(user, 'PENDING', `Issued ${lines.length} piece(s) from stock`)];
  if (w.workerName) ev.push(event(user, 'IN_PROGRESS', `Assigned to ${w.workerName}`));
  const job = await withNumber('ownRepairJob', 'jobNo', 'ORJ', fy, async (tx, jobNo) => {
    const ids = lines.map((l) => l.p.id);
    const moved = await tx.stockPiece.updateMany({ where: { id: { in: ids }, status: 'IN_STOCK', branchId }, data: { status: 'ON_REPAIR' } });
    if (moved.count !== ids.length) bad('Some pieces were just moved or sold by someone else; scan them again');
    const created = await tx.ownRepairJob.create({ data: {
      jobNo, financialYear: fy, branchId, date, expectedDate, remarks: text(b.remarks, 500), status, ...w,
      qty: lines.length, grossWt: milliToString(sum((l) => mg(l.p.grossWt))), netWt: milliToString(sum((l) => mg(l.p.netWt))),
      valuation: paiseToString(sum((l) => P(l.p.total))), events: ev, createdById: user.id,
      lines: { create: lines.map((l) => ({ pieceId: l.p.id, barcode: l.p.barcode, type: l.type, description: l.description,
        grossWt: milliToString(mg(l.p.grossWt)), netWt: milliToString(mg(l.p.netWt)), pureWt: l.p.pureWt === null ? null : milliToString(mg(l.p.pureWt)),
        purchase: paiseToString(P(l.p.purchase)), metal: paiseToString(P(l.p.metal)), making: paiseToString(P(l.p.making)), tax: paiseToString(P(l.p.tax)), total: paiseToString(P(l.p.total)),
        sortOrder: l.sortOrder })) },
    } });
    for (const l of lines) await tx.stockActivity.create({ data: { pieceId: l.p.id, barcode: l.p.barcode, action: 'REPAIR_ISSUED', fromStatus: 'IN_STOCK', toStatus: 'ON_REPAIR',
      details: { note: `${jobNo}: ${l.type.replace('_', ' ').toLowerCase()}${l.description ? ` · ${l.description}` : ''}` }, userId: user.id } });
    return created;
  });
  return getJob(job.id);
}

/** PENDING → IN_PROGRESS: assign the karigar or in-house worker. Body: { workerId?, workerName?, note? } */
export async function startJob(user, id, b = {}) {
  const job = await prisma.ownRepairJob.findUnique({ where: { id } });
  if (!job) notFound('Repair job not found');
  if (job.status !== 'PENDING') bad(`This job is ${job.status.replace('_', ' ').toLowerCase()}; it cannot be started now`);
  const w = await worker(b);
  if (!w.workerName) bad('Choose the karigar or enter the worker doing the repair');
  const note = text(b.note, 300);
  const upd = await prisma.ownRepairJob.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'IN_PROGRESS', ...w,
    events: [...job.events, event(user, 'IN_PROGRESS', `Assigned to ${w.workerName}${note ? ` · ${note}` : ''}`)] } });
  if (!upd.count) bad('This job was just changed by someone else; refresh');
  return getJob(id);
}

/**
 * Receive repaired pieces (all or some). Body: { date?, lines: [{ id, outGrossWt, outNetWt?, charge?, note? }] }.
 * Net weight defaults to the new gross minus the original stone weight. Loss = net in − net out; added = net out − net in.
 */
export async function receiveJob(user, id, b = {}) {
  const job = await prisma.ownRepairJob.findUnique({ where: { id }, include: { lines: true } });
  if (!job) notFound('Repair job not found');
  if (!OPEN.includes(job.status)) bad(`This job is already ${job.status.toLowerCase()}`);
  const date = day(b.date, 'Receipt date');
  if (date < job.date) bad('The receipt date cannot be before the issue date');
  const byId = new Map(job.lines.map((l) => [l.id, l]));
  const given = (Array.isArray(b.lines) ? b.lines : []).filter(Boolean);
  if (!given.length) bad('Choose at least one piece to receive');
  const seen = new Set();
  const outs = given.map((x) => {
    const l = byId.get(x.id);
    if (!l) bad('A line does not belong to this job');
    if (seen.has(l.id)) bad(`${l.barcode} is listed twice`);
    seen.add(l.id);
    if (l.receivedAt) bad(`${l.barcode} was already received`);
    const gross = toMilli(x.outGrossWt, `${l.barcode} gross weight`);
    if (gross <= 0) bad(`${l.barcode}: enter the weight received`);
    const stone = mg(l.grossWt) - mg(l.netWt);
    const net = x.outNetWt === undefined || x.outNetWt === '' || x.outNetWt === null ? Math.max(0, gross - stone) : toMilli(x.outNetWt, `${l.barcode} net weight`);
    if (net <= 0 || net > gross) bad(`${l.barcode}: net weight must be more than 0 and not more than gross`);
    const diff = net - mg(l.netWt);
    return { l, gross, net, loss: Math.max(0, -diff), added: Math.max(0, diff), charge: toPaise(x.charge ?? 0, `${l.barcode} repair charge`), note: text(x.note, 300) };
  });
  const at = new Date(`${iso(date)}T12:00:00.000Z`);
  await prisma.$transaction(async (tx) => {
    for (const o of outs) {
      const upd = await tx.ownRepairLine.updateMany({ where: { id: o.l.id, receivedAt: null }, data: {
        receivedAt: at, receivedById: user.id, outGrossWt: milliToString(o.gross), outNetWt: milliToString(o.net),
        lossWt: milliToString(o.loss), addedWt: milliToString(o.added), charge: paiseToString(o.charge), receiptNote: o.note } });
      if (!upd.count) bad(`${o.l.barcode} was just received by someone else`);
      const back = await tx.stockPiece.updateMany({ where: { id: o.l.pieceId, status: 'ON_REPAIR' }, data: {
        status: 'IN_STOCK', grossWeight: g(o.gross), netWeight: g(o.net), stoneWeight: g(o.gross - o.net) } });
      if (!back.count) bad(`${o.l.barcode} is no longer out for repair`);
      const change = o.loss ? ` · loss ${g(o.loss).toFixed(3)} g` : o.added ? ` · metal added ${g(o.added).toFixed(3)} g` : '';
      await tx.stockActivity.create({ data: { pieceId: o.l.pieceId, barcode: o.l.barcode, action: 'REPAIR_RECEIVED', fromStatus: 'ON_REPAIR', toStatus: 'IN_STOCK', userId: user.id,
        details: { note: `${job.jobNo}: received back${change}${o.charge ? ` · charge ₹${(o.charge / 100).toFixed(2)}` : ''}` } } });
    }
    const left = job.lines.filter((l) => !l.receivedAt && !seen.has(l.id)).length;
    const note = `Received ${outs.length} piece(s)${left ? `, ${left} still out` : ''}`;
    await tx.ownRepairJob.update({ where: { id }, data: {
      events: [...job.events, event(user, left ? job.status : 'COMPLETED', note)],
      ...(!left && { status: 'COMPLETED', completedAt: at }) } });
  });
  return getJob(id);
}

/** Before any piece is received: every piece goes back to stock unchanged */
export async function cancelJob(user, id, reason) {
  const why = text(reason, 300);
  if (!why || why.length < 3) bad('Enter a reason');
  const job = await prisma.ownRepairJob.findUnique({ where: { id }, include: { lines: true } });
  if (!job) notFound('Repair job not found');
  if (!OPEN.includes(job.status)) bad(`This job is already ${job.status.toLowerCase()}`);
  if (job.lines.some((l) => l.receivedAt)) bad('Some pieces were already received; receive the rest instead of cancelling');
  await prisma.$transaction(async (tx) => {
    const upd = await tx.ownRepairJob.updateMany({ where: { id, status: { in: OPEN } }, data: { status: 'CANCELLED', cancelReason: why, cancelledAt: new Date(),
      events: [...job.events, event(user, 'CANCELLED', why)] } });
    if (!upd.count) bad('This job was just changed by someone else');
    await tx.stockPiece.updateMany({ where: { id: { in: job.lines.map((l) => l.pieceId) }, status: 'ON_REPAIR' }, data: { status: 'IN_STOCK' } });
    for (const l of job.lines) await tx.stockActivity.create({ data: { pieceId: l.pieceId, barcode: l.barcode, action: 'REPAIR_RECEIVED', fromStatus: 'ON_REPAIR', toStatus: 'IN_STOCK',
      details: { note: `${job.jobNo} cancelled: ${why}` }, userId: user.id } });
  });
  return getJob(id);
}

const closedAt = (j) => (j.status === 'COMPLETED' ? j.completedAt : j.status === 'CANCELLED' ? j.cancelledAt || j.updatedAt : null);

async function jobsOut(rows) {
  const ids = (a) => [...new Set(a.filter(Boolean))];
  const ls = rows.flatMap((r) => r.lines || []);
  const [branches, users, pieces] = await Promise.all([
    prisma.branch.findMany({ where: { id: { in: ids(rows.map((r) => r.branchId)) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: ids([...rows.map((r) => r.createdById), ...rows.flatMap((r) => (r.events || []).map((e) => e.userId))]) } }, select: { id: true, name: true } }),
    prisma.stockPiece.findMany({ where: { id: { in: ids(ls.map((l) => l.pieceId)) } }, select: { id: true, status: true, model: { select: { name: true, designCode: true, categoryId: true, purityId: true } } } }),
  ]);
  const masterIds = ids(pieces.flatMap((p) => [p.model?.categoryId, p.model?.purityId]));
  const masters = masterIds.length ? await prisma.productMaster.findMany({ where: { id: { in: masterIds } }, select: { id: true, name: true } }) : [];
  const [bn, un, mn] = [branches, users, masters].map((a) => new Map(a.map((x) => [x.id, x.name])));
  const pn = new Map(pieces.map((p) => [p.id, p]));
  const today = todayIST();
  return rows.map((r) => {
    const lines = (r.lines || []).sort((a, b) => a.sortOrder - b.sortOrder).map((l) => {
      const p = pn.get(l.pieceId);
      return {
        id: l.id, pieceId: l.pieceId, barcode: l.barcode, model: p?.model?.name || '—', designCode: p?.model?.designCode || null,
        category: mn.get(p?.model?.categoryId) || null, purity: mn.get(p?.model?.purityId) || null, pieceStatus: p?.status || null,
        type: l.type, description: l.description, grossWt: W(l.grossWt), netWt: W(l.netWt), pureWt: W(l.pureWt),
        purchase: R(l.purchase), metal: R(l.metal), making: R(l.making), tax: R(l.tax), total: R(l.total),
        received: !!l.receivedAt, receivedAt: iso(l.receivedAt), outGrossWt: W(l.outGrossWt), outNetWt: W(l.outNetWt), lossWt: W(l.lossWt), addedWt: W(l.addedWt),
        charge: R(l.charge), receiptNote: l.receiptNote,
      };
    });
    const received = lines.filter((l) => l.received);
    return {
      id: r.id, jobNo: r.jobNo, date: iso(r.date), expectedDate: iso(r.expectedDate), status: r.status, cancelReason: r.cancelReason, remarks: r.remarks,
      branchId: r.branchId, branch: bn.get(r.branchId) || '—', workerName: r.workerName,
      qty: r.qty, grossWt: W(r.grossWt), netWt: W(r.netWt), valuation: R(r.valuation),
      receivedQty: received.length, progress: r.qty ? Math.round((received.length / r.qty) * 100) : 0,
      lossWt: g(received.reduce((s, l) => s + mg(l.lossWt), 0)), addedWt: g(received.reduce((s, l) => s + mg(l.addedWt), 0)),
      charges: received.reduce((s, l) => s + P(l.charge), 0) / 100,
      overdue: OPEN.includes(r.status) && !!r.expectedDate && iso(r.expectedDate) < today,
      completedAt: iso(r.completedAt), createdBy: un.get(r.createdById) || null, createdAt: r.createdAt,
      events: (r.events || []).map((e) => ({ ...e, user: un.get(e.userId) || null })),
      lines,
    };
  });
}

export async function getJob(id) {
  const r = await prisma.ownRepairJob.findUnique({ where: { id }, include: { lines: true } });
  if (!r) notFound('Repair job not found');
  return (await jobsOut([r]))[0];
}

/** Outward: find by job number (with or without slashes) or by the barcode of a piece on an open job */
export async function findJob(no) {
  const s = text(no, 40)?.toUpperCase();
  if (!s) bad('Enter the job number or scan a barcode');
  let r = await prisma.ownRepairJob.findUnique({ where: { jobNo: s }, include: { lines: true } });
  if (!r) {
    const line = await prisma.ownRepairLine.findFirst({ where: { barcode: s, job: { status: { in: OPEN } } }, select: { jobId: true } })
      || await prisma.ownRepairLine.findFirst({ where: { barcode: s }, orderBy: { id: 'desc' }, select: { jobId: true } });
    if (line) r = await prisma.ownRepairJob.findUnique({ where: { id: line.jobId }, include: { lines: true } });
  }
  if (!r) {
    const digits = s.replace(/[^A-Z0-9]/g, '');
    const all = await prisma.ownRepairJob.findMany({ where: { jobNo: { endsWith: digits.slice(-4) } }, include: { lines: true }, take: 50 });
    r = all.find((j) => j.jobNo.replace(/[^A-Z0-9]/g, '') === digits) || null;
  }
  if (!r) notFound(`No repair job found for ${s}`);
  return (await jobsOut([r]))[0];
}

/** Query: { status? ('OPEN' = pending or in progress), branchId?, search? (job no or barcode), overdue?, page? } → with dashboard counts */
export async function listJobs(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 20));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const base = { ...(q.branchId && { branchId: q.branchId }) };
  const todayStart = new Date(`${todayIST()}T00:00:00.000Z`);
  const where = { ...base,
    ...(q.status === 'OPEN' ? { status: { in: OPEN } } : q.status && { status: q.status }),
    ...(q.overdue === 'true' && { status: { in: OPEN }, expectedDate: { lt: todayStart } }),
    ...(s && { OR: [{ jobNo: { contains: s, mode: 'insensitive' } }, { workerName: { contains: s, mode: 'insensitive' } }, { lines: { some: { barcode: { contains: s.toUpperCase() } } } }] }) };
  const [total, rows, grouped, overdue] = await Promise.all([
    prisma.ownRepairJob.count({ where }),
    prisma.ownRepairJob.findMany({ where, include: { lines: true }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.ownRepairJob.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    prisma.ownRepairJob.count({ where: { ...base, status: { in: OPEN }, expectedDate: { lt: todayStart } } }),
  ]);
  const c = Object.fromEntries(grouped.map((x) => [x.status, x._count._all]));
  return { data: await jobsOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)),
    summary: { total: (c.PENDING || 0) + (c.IN_PROGRESS || 0) + (c.COMPLETED || 0), pending: c.PENDING || 0, inProgress: c.IN_PROGRESS || 0, completed: c.COMPLETED || 0, overdue } };
}

/**
 * Register for a period, one row per piece sent: opening (out for repair before the period and not yet back),
 * inward (sent in the period), outward (received back or cancelled in the period, at the weight received) and closing.
 * Query: { branchId?, from, to }
 */
export async function register(q = {}) {
  const from = day(q.from || todayIST(), 'From date', { future: true }), to = day(q.to || todayIST(), 'To date', { future: true });
  if (to < from) bad('The To date is before the From date');
  const end = new Date(to.getTime() + 86400000);
  const jobs = await prisma.ownRepairJob.findMany({ where: { ...(q.branchId && { branchId: q.branchId }), date: { lt: end } }, include: { lines: true }, orderBy: { date: 'asc' }, take: 2000 });
  const shaped = await jobsOut(jobs);
  const out = [];
  for (const [i, j] of jobs.entries()) {
    const sj = shaped[i];
    for (const l of j.lines) {
      const sl = sj.lines.find((x) => x.id === l.id);
      const back = l.receivedAt || (j.status === 'CANCELLED' ? closedAt(j) : null);
      if (back && back < from) continue; // back in stock before the period
      const wt = mg(l.grossWt), outWt = l.receivedAt ? mg(l.outGrossWt) : wt;
      const opening = j.date < from;
      const outward = !!back && back < end;
      out.push({ id: l.id, jobNo: j.jobNo, date: iso(j.date), status: j.status, barcode: l.barcode, item: [sl?.model, sl?.category, sl?.purity].filter((x) => x && x !== '—').join(' · ') || l.barcode,
        type: l.type, openingQty: opening ? 1 : 0, openingWt: opening ? g(wt) : 0, inwardQty: opening ? 0 : 1, inwardWt: opening ? 0 : g(wt),
        outwardQty: outward ? 1 : 0, outwardWt: outward ? g(outWt) : 0, closingQty: outward ? 0 : 1, closingWt: outward ? 0 : g(wt) });
    }
  }
  const sum = (k) => out.reduce((s, r) => s + r[k], 0);
  return { from: iso(from), to: iso(to), rows: out,
    totals: Object.fromEntries(['openingQty', 'inwardQty', 'outwardQty', 'closingQty'].map((k) => [k, sum(k)]).concat(['openingWt', 'inwardWt', 'outwardWt', 'closingWt'].map((k) => [k, g(mg(sum(k)))]))) };
}

