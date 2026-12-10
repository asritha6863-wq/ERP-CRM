import prisma from '../../utils/prisma.js';
import { financialYear } from '../finance/finance.service.js';
import { withNumber, todayIST } from '../inventory/stock.service.js';

/**
 * Sales → Delivery Challan (Rule 55): goods moved without a sale, e.g. to an exhibition, for job work or between branches.
 * It is a transport document only; it does not change stock or accounts. Numbered DC/<branch code>/<FY>/0001.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);

export const REASONS = { JOB_WORK: 'Job work', EXHIBITION: 'Exhibition', BRANCH_TRANSFER: 'Branch transfer', APPROVAL: 'Sent on approval', REPAIR: 'Repair', OTHER: 'Other' };
export const MODES = ['HAND', 'ROAD', 'RAIL', 'AIR', 'COURIER'];
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

async function clean(b) {
  if (!b.branchId || !(await prisma.branch.count({ where: { id: b.branchId } }))) bad('Choose the branch');
  if (!REASONS[b.reason]) bad('Choose the reason for movement');
  const s = String(b.date || todayIST()).slice(0, 10);
  const date = new Date(`${s}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(date.getTime())) bad('Challan date is not valid');
  if (s > todayIST()) bad('Challan date cannot be in the future');
  let customerId = null, partyName = text(b.partyName, 120);
  if (b.customerId) {
    const c = await prisma.customer.findUnique({ where: { id: b.customerId }, select: { id: true, firstName: true, lastName: true } });
    if (!c) bad('Party not found');
    customerId = c.id; partyName = `${c.firstName} ${c.lastName || ''}`.trim();
  }
  if (b.transportMode && !MODES.includes(b.transportMode)) bad('Choose the transport mode');
  const transporterGstin = text(b.transporterGstin, 15)?.toUpperCase() || null;
  if (transporterGstin && !GSTIN_RE.test(transporterGstin)) bad('Transporter GSTIN must be 15 characters, e.g. 32ABCDE1234F1Z5');
  const list = Array.isArray(b.items) ? b.items : [];
  if (!list.length) bad('Add at least one item');
  if (list.length > 200) bad('At most 200 items on one challan');
  const ids = [...new Set(list.map((i) => i.productId).filter(Boolean))];
  const products = new Map((ids.length ? await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, hsnCode: true } }) : []).map((p) => [p.id, p]));
  const items = list.map((i, n) => {
    const p = i.productId ? products.get(i.productId) : null;
    if (i.productId && !p) bad(`Item ${n + 1}: product not found`);
    const name = p?.name || text(i.name, 120);
    if (!name) bad(`Item ${n + 1}: choose the product`);
    const qty = Number(i.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) bad(`${name}: quantity must be a whole number of at least 1`);
    return { productId: p?.id || null, name, hsn: p?.hsnCode || text(i.hsn, 10), qty, description: text(i.description, 200) };
  });
  return { branchId: b.branchId, date, customerId, partyName, reason: b.reason, dispatchFrom: text(b.dispatchFrom, 300), dispatchTo: text(b.dispatchTo, 300),
    transportMode: b.transportMode || null, vehicleNo: text(b.vehicleNo, 20)?.toUpperCase() || null, transporter: text(b.transporter, 120), transporterGstin, items };
}

export async function create(user, b = {}) {
  const data = await clean(b);
  const fy = financialYear(data.date);
  const branch = await prisma.branch.findUnique({ where: { id: data.branchId }, select: { code: true } });
  const c = await withNumber('deliveryChallan', 'challanNo', `DC/${branch?.code || 'BR'}`, fy, (tx, no) => tx.deliveryChallan.create({ data: { ...data, challanNo: no, financialYear: fy, status: 'ISSUED', createdById: user.id }, select: { id: true } }));
  return get(c.id);
}
export async function cancel(user, id, reason) {
  const why = text(reason, 300);
  if (!why) bad('Enter the reason for cancelling');
  const n = await prisma.deliveryChallan.updateMany({ where: { id, status: 'ISSUED' }, data: { status: 'CANCELLED', cancelReason: why } });
  if (n.count !== 1) bad('Only issued challans can be cancelled');
  return get(id);
}

async function out(rows) {
  const [b, u] = await Promise.all([
    prisma.branch.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.branchId))] } }, select: { id: true, name: true, address: true } }),
    prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.createdById).filter(Boolean))] } }, select: { id: true, name: true } }),
  ]);
  const bm = new Map(b.map((x) => [x.id, x])), um = new Map(u.map((x) => [x.id, x.name]));
  return rows.map((r) => ({ ...r, date: iso(r.date), branch: bm.get(r.branchId)?.name || '—', branchAddress: bm.get(r.branchId)?.address || null, reasonLabel: REASONS[r.reason],
    createdBy: um.get(r.createdById) || null, itemCount: (r.items || []).reduce((s, i) => s + i.qty, 0) }));
}
export async function get(id) {
  const r = await prisma.deliveryChallan.findUnique({ where: { id } });
  if (!r) notFound('Challan not found');
  return (await out([r]))[0];
}
export async function list(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const and = [];
  if (q.branchId) and.push({ branchId: q.branchId });
  if (q.status) and.push({ status: q.status });
  const s = text(q.search, 60);
  if (s) and.push({ OR: [{ challanNo: { contains: s.toUpperCase() } }, { partyName: { contains: s, mode: 'insensitive' } }] });
  const where = and.length ? { AND: and } : {};
  const [total, rows] = await Promise.all([prisma.deliveryChallan.count({ where }), prisma.deliveryChallan.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take })]);
  return { data: await out(rows), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}
