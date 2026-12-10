import prisma from '../../utils/prisma.js';
import { parseGstin } from '../inventory/supplier.service.js';
import { dbToPaise } from '../finance/money.js';

/**
 * Sales → Customer Directory. The same Customer rows the CRM uses, with billing details (title, B2C / B2B,
 * GSTIN, address, state) that invoices need. The GSTIN check is offline (format, check digit and state code).
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const day = (v, label) => {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime())) bad(`${label} is not a valid date`);
  return d;
};
const R = (d) => (d === null || d === undefined ? 0 : dbToPaise(d) / 100);

export const TITLES = ['Mr', 'Ms', 'Mrs', 'Dr', 'M/s'];
export const PARTY_TYPES = ['B2C', 'B2B'];
/** Indian mobile / landline: 10 digits after dropping +91 / 0 and spaces */
export function cleanPhone(v) {
  const d = String(v || '').replace(/[\s()-]/g, '').replace(/^(\+91|0091)/, '').replace(/^0(?=\d{10}$)/, '');
  return /^\d{10}$/.test(d) ? d : null;
}

const SELECT = { id: true, title: true, firstName: true, lastName: true, phone: true, email: true, partyType: true, gstin: true, pan: true, address: true, pincode: true,
  city: true, district: true, state: true, area: true, dateOfBirth: true, anniversary: true, notes: true, branchId: true, createdAt: true, ledgerAccountId: true };
const out = (c) => ({ ...c, name: `${c.firstName} ${c.lastName || ''}`.trim(), dateOfBirth: iso(c.dateOfBirth), anniversary: iso(c.anniversary), gstVerified: !!c.gstin });

export async function list(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 48));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const and = [];
  if (s) {
    const digits = s.replace(/\D/g, '');
    const words = s.split(/\s+/).filter(Boolean);
    and.push({ OR: [
      ...words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' } }, { lastName: { contains: w, mode: 'insensitive' } }] })),
      ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
      { gstin: { contains: s.toUpperCase() } },
    ] });
  }
  if (q.type === 'B2C' || q.type === 'B2B') and.push({ partyType: q.type });
  if (q.type === 'GST') and.push({ gstin: { not: null } });
  const where = and.length ? { AND: and } : {};
  const [total, rows, all, b2c, b2b, gst] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({ where, select: SELECT, orderBy: [{ firstName: 'asc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take }),
    prisma.customer.count(), prisma.customer.count({ where: { partyType: 'B2C' } }), prisma.customer.count({ where: { partyType: 'B2B' } }), prisma.customer.count({ where: { gstin: { not: null } } }),
  ]);
  return { data: rows.map(out), total, page, pages: Math.max(1, Math.ceil(total / take)), summary: { all, b2c, b2b, gst } };
}

/** One customer with the bills made for them (newest first) */
export async function get(id) {
  const c = await prisma.customer.findUnique({ where: { id }, select: SELECT });
  if (!c) notFound('Customer not found');
  const sales = await prisma.sale.findMany({ where: { customerId: id }, orderBy: { createdAt: 'desc' }, take: 50,
    select: { id: true, estimateNo: true, invoiceNo: true, status: true, date: true, total: true, balance: true, branchId: true } });
  return { ...out(c), sales: sales.map((s) => ({ ...s, date: iso(s.date), total: R(s.total), balance: R(s.balance) })) };
}

async function clean(b, id) {
  const title = b.title ? String(b.title) : null;
  if (title && !TITLES.includes(title)) bad('Choose the title');
  const name = text(b.name, 120);
  if (!name) bad('Enter the customer name');
  const [firstName, ...rest] = name.split(/\s+/);
  const phone = cleanPhone(b.phone);
  if (!phone) bad('Phone must be a 10-digit number');
  const dup = await prisma.customer.findFirst({ where: { phone, ...(id && { NOT: { id } }) }, select: { firstName: true, lastName: true } });
  if (dup) bad(`Phone ${phone} already belongs to ${`${dup.firstName} ${dup.lastName || ''}`.trim()}`);
  const partyType = b.partyType || 'B2C';
  if (!PARTY_TYPES.includes(partyType)) bad('Choose B2C or B2B');
  const email = text(b.email, 120)?.toLowerCase() || null;
  if (email && !/^\S+@\S+\.\S+$/.test(email)) bad('Email is not valid');
  let gstin = null, state = text(b.state, 60), pan = text(b.pan, 10)?.toUpperCase() || null;
  if (text(b.gstin, 15)) {
    const g = parseGstin(b.gstin);
    if (!g.valid) bad(g.error);
    gstin = g.gstin;
    if (await prisma.customer.findFirst({ where: { gstin, ...(id && { NOT: { id } }) }, select: { id: true } })) bad(`GSTIN ${gstin} already belongs to another customer`);
    // The GSTIN decides the state (place of supply) and PAN
    state = g.state; pan = g.pan;
  }
  if (partyType === 'B2B' && !gstin) bad('A B2B customer needs a GSTIN');
  if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) bad('PAN must be 10 characters like ABCDE1234F');
  const pincode = text(b.pincode, 6);
  if (pincode && !/^\d{6}$/.test(pincode)) bad('Pincode must be 6 digits');
  return {
    title, firstName, lastName: rest.join(' '), phone, email, partyType, gstin, pan, state, pincode,
    address: text(b.address, 300), city: text(b.city, 60), district: text(b.district, 60), area: text(b.area, 80),
    dateOfBirth: day(b.dateOfBirth, 'Date of birth'), anniversary: day(b.anniversary, 'Anniversary'), notes: text(b.notes, 500),
  };
}

export async function create(user, b) {
  const data = await clean(b || {});
  const c = await prisma.customer.create({ data: { ...data, branchId: b.branchId || user?.branchId || null }, select: { id: true } });
  return get(c.id);
}
export async function update(id, b) {
  if (!(await prisma.customer.findUnique({ where: { id }, select: { id: true } }))) notFound('Customer not found');
  await prisma.customer.update({ where: { id }, data: await clean(b || {}, id) });
  return get(id);
}
/** GST Number Lookup in the Add Customer form: offline check plus any customer already holding it */
export async function lookupGstin(value) {
  const g = parseGstin(value);
  if (!g.valid) return g;
  const existing = await prisma.customer.findFirst({ where: { gstin: g.gstin }, select: { id: true, firstName: true, lastName: true } });
  return { ...g, existing: existing ? { id: existing.id, name: `${existing.firstName} ${existing.lastName || ''}`.trim() } : null };
}
