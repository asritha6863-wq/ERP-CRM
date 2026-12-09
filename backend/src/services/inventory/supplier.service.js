import prisma from '../../utils/prisma.js';
import { normalizeMobile, mobileError } from '../../utils/phone.js';
import { INDIAN_STATES, ATTACHMENT_TYPES, ATTACHMENT_MAX } from '../finance/finance.service.js';

/**
 * Inventory → Suppliers and Supplier Groups.
 * A supplier is a ProductMaster of type SUPPLIER (what purchases, POs, memos and job work point at);
 * its SupplierProfile holds contact, address, tax, bank, KYC and approval details.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max, label) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (s.length > max) bad(`${label} must be at most ${max} characters`);
  return s || null;
};
const upper = (v) => (v ? v.toUpperCase().replace(/\s+/g, '') : v);

// ── GSTIN ────────────────────────────────────────────────
// State codes from the GSTIN (first two digits)
export const GST_STATE_CODES = {
  '01': 'JAMMU AND KASHMIR', '02': 'HIMACHAL PRADESH', '03': 'PUNJAB', '04': 'CHANDIGARH', '05': 'UTTARAKHAND', '06': 'HARYANA',
  '07': 'DELHI', '08': 'RAJASTHAN', '09': 'UTTAR PRADESH', '10': 'BIHAR', '11': 'SIKKIM', '12': 'ARUNACHAL PRADESH', '13': 'NAGALAND',
  '14': 'MANIPUR', '15': 'MIZORAM', '16': 'TRIPURA', '17': 'MEGHALAYA', '18': 'ASSAM', '19': 'WEST BENGAL', '20': 'JHARKHAND',
  '21': 'ODISHA', '22': 'CHHATTISGARH', '23': 'MADHYA PRADESH', '24': 'GUJARAT', '25': 'DADRA AND NAGAR HAVELI AND DAMAN AND DIU',
  '26': 'DADRA AND NAGAR HAVELI AND DAMAN AND DIU', '27': 'MAHARASHTRA', '29': 'KARNATAKA', '30': 'GOA', '31': 'LAKSHADWEEP',
  '32': 'KERALA', '33': 'TAMIL NADU', '34': 'PUDUCHERRY', '35': 'ANDAMAN AND NICOBAR ISLANDS', '36': 'TELANGANA', '37': 'ANDHRA PRADESH',
  '38': 'LADAKH',
};
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UDYAM_RE = /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/;
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** GSTIN check digit (15th character) from the first 14 */
export function gstinCheckDigit(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36];
}

/** Checks a GSTIN offline: format, check digit and state code. Returns the state and PAN inside it. */
export function parseGstin(value) {
  const gstin = upper(String(value || ''));
  if (!GSTIN_RE.test(gstin)) return { valid: false, gstin, error: 'GSTIN must be 15 characters, e.g. 32ABCDE1234F1Z5' };
  if (gstinCheckDigit(gstin.slice(0, 14)) !== gstin[14]) return { valid: false, gstin, error: 'This GSTIN fails the check digit. Check for a typing mistake.' };
  const state = GST_STATE_CODES[gstin.slice(0, 2)];
  if (!state) return { valid: false, gstin, error: `State code ${gstin.slice(0, 2)} is not a valid GST state` };
  return { valid: true, gstin, stateCode: gstin.slice(0, 2), state, pan: gstin.slice(2, 12) };
}

/** GST Number Lookup: offline check, plus any supplier already registered with this GSTIN */
export async function lookupGstin(value) {
  const r = parseGstin(value);
  if (!r.valid) return r;
  const existing = await prisma.supplierProfile.findFirst({ where: { gstin: r.gstin }, select: { supplier: { select: { id: true, name: true } } } });
  return { ...r, existing: existing?.supplier || null };
}

// ── Suppliers ────────────────────────────────────────────

const GST_TYPES = ['REGULAR', 'COMPOSITION', 'UNREGISTERED'];
const KYC = ['PENDING', 'VERIFIED', 'REJECTED'];
const APPROVAL = ['PENDING', 'APPROVED', 'REJECTED'];
const INCLUDE = { supplierProfile: { include: { group: { select: { id: true, name: true } }, documents: { select: { id: true, kind: true, fileName: true, mimeType: true, size: true, createdAt: true } } } } };

/** Validates and cleans the profile fields of a create / update body */
async function cleanProfile(b, supplierId) {
  const p = {
    contactPerson: text(b.contactPerson, 120, 'Contact person'),
    email: text(b.email, 120, 'Email'),
    address: text(b.address, 400, 'Address'),
    city: text(b.city, 80, 'City'),
    state: text(b.state, 60, 'State')?.toUpperCase() || null,
    pincode: text(b.pincode, 6, 'Pincode'),
    country: text(b.country, 60, 'Country') || 'India',
    gstin: upper(text(b.gstin, 15, 'GSTIN')),
    pan: upper(text(b.pan, 10, 'PAN')),
    gstType: b.gstType || 'REGULAR',
    msmeRegistered: !!b.msmeRegistered,
    msmeNo: upper(text(b.msmeNo, 30, 'Udyam number')),
    bankName: text(b.bankName, 120, 'Bank name'),
    bankAccountName: text(b.bankAccountName, 120, 'Account holder name'),
    bankAccountNo: text(b.bankAccountNo, 20, 'Account number')?.replace(/\s+/g, '') || null,
    bankIfsc: upper(text(b.bankIfsc, 11, 'IFSC')),
    bankBranch: text(b.bankBranch, 120, 'Bank branch'),
    ledgerCode: upper(text(b.ledgerCode, 20, 'Ledger code')),
    kycStatus: b.kycStatus || 'PENDING',
    approvalStatus: b.approvalStatus || 'PENDING',
    approvalNote: text(b.approvalNote, 300, 'Approval note'),
    groupId: b.groupId || null,
    assignedToId: b.assignedToId || null,
    parentSupplierId: b.isBranchOffice ? b.parentSupplierId || null : null,
  };
  const phone = normalizeMobile(b.phone);
  if (phone === undefined) bad(mobileError(b.phone, 'phone number'));
  p.phone = phone || null;
  if (p.email && !EMAIL_RE.test(p.email)) bad('Enter a valid email address');
  if (p.pincode && !/^[1-9][0-9]{5}$/.test(p.pincode)) bad('Pincode must be 6 digits');
  if (p.state && !INDIAN_STATES.includes(p.state)) bad('Choose a state from the list');
  if (!GST_TYPES.includes(p.gstType)) bad('Choose the GST registration type');
  if (p.gstType === 'UNREGISTERED') p.gstin = null;
  if (p.gstin) {
    const g = parseGstin(p.gstin);
    if (!g.valid) bad(g.error);
    if (p.pan && p.pan !== g.pan) bad(`The PAN does not match the GSTIN (it should be ${g.pan})`);
    p.pan = g.pan;
    if (p.state && p.state !== g.state) bad(`The state does not match the GSTIN (${g.state})`);
    p.state = p.state || g.state;
    const dup = await prisma.supplierProfile.findFirst({ where: { gstin: p.gstin, NOT: { supplierId } }, select: { supplier: { select: { name: true } } } });
    if (dup) bad(`GSTIN ${p.gstin} is already registered to ${dup.supplier.name}`);
  }
  if (p.pan && !PAN_RE.test(p.pan)) bad('PAN must be 10 characters, e.g. ABCDE1234F');
  if (p.msmeRegistered && p.msmeNo && !UDYAM_RE.test(p.msmeNo)) bad('Udyam number must look like UDYAM-KL-01-0012345');
  if (!p.msmeRegistered) p.msmeNo = null;
  if (p.bankAccountNo && !/^[0-9]{6,20}$/.test(p.bankAccountNo)) bad('Account number must be 6 to 20 digits');
  if (p.bankIfsc && !IFSC_RE.test(p.bankIfsc)) bad('IFSC must be 11 characters, e.g. SBIN0001234');
  if (b.creditDays !== undefined && b.creditDays !== null && b.creditDays !== '') {
    const d = Number(b.creditDays);
    if (!Number.isInteger(d) || d < 0 || d > 365) bad('Credit days must be a whole number from 0 to 365');
    p.creditDays = d;
  } else p.creditDays = null;
  if (!KYC.includes(p.kycStatus)) bad('Choose the KYC status');
  if (!APPROVAL.includes(p.approvalStatus)) bad('Choose the approval status');
  if (p.approvalStatus === 'REJECTED' && !p.approvalNote) bad('Enter a reason for rejecting the supplier');
  if (p.ledgerCode) {
    if (!/^[A-Z0-9-]{2,20}$/.test(p.ledgerCode)) bad('Ledger code can use letters, digits and "-" only');
    const dup = await prisma.supplierProfile.findFirst({ where: { ledgerCode: p.ledgerCode, NOT: { supplierId } }, select: { supplier: { select: { name: true } } } });
    if (dup) bad(`Ledger code ${p.ledgerCode} is already used by ${dup.supplier.name}`);
  }
  if (p.groupId && !(await prisma.supplierGroup.count({ where: { id: p.groupId } }))) bad('Supplier group not found');
  if (p.assignedToId) {
    const u = await prisma.user.findUnique({ where: { id: p.assignedToId }, select: { isActive: true } });
    if (!u || !u.isActive) bad('Choose an active staff member to assign');
  }
  if (b.isBranchOffice) {
    if (!p.parentSupplierId) bad('Choose the head office supplier this branch belongs to');
    if (p.parentSupplierId === supplierId) bad('A supplier cannot be its own head office');
    const parent = await prisma.productMaster.findFirst({ where: { id: p.parentSupplierId, type: 'SUPPLIER' }, select: { supplierProfile: { select: { parentSupplierId: true } } } });
    if (!parent) bad('Head office supplier not found');
    if (parent.supplierProfile?.parentSupplierId) bad('Choose a head office, not another branch office');
  }
  return p;
}

async function checkName(name, id) {
  if (!name) bad('Enter the supplier / company name');
  if (name.length > 150) bad('Supplier name must be at most 150 characters');
  const dup = await prisma.productMaster.findFirst({ where: { type: 'SUPPLIER', parentId: null, name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) }, select: { id: true } });
  if (dup) bad(`A supplier named "${name}" already exists`);
}

const approvalStamp = (user, p, before) => (p.approvalStatus === 'APPROVED' && before !== 'APPROVED'
  ? { approvedById: user.id, approvedAt: new Date() }
  : p.approvalStatus !== 'APPROVED' ? { approvedById: null, approvedAt: null } : {});

export async function createSupplier(user, b) {
  const name = text(b.name, 150, 'Supplier name');
  await checkName(name);
  const profile = await cleanProfile(b, null);
  const created = await prisma.productMaster.create({
    data: { type: 'SUPPLIER', name, code: profile.ledgerCode, isActive: b.isActive !== false,
      supplierProfile: { create: { ...profile, ...approvalStamp(user, profile, null), createdById: user.id } } },
    include: INCLUDE,
  });
  return getSupplier(created.id);
}

export async function updateSupplier(user, id, b) {
  const s = await prisma.productMaster.findFirst({ where: { id, type: 'SUPPLIER' }, include: { supplierProfile: true } });
  if (!s) notFound('Supplier not found');
  const name = text(b.name, 150, 'Supplier name');
  await checkName(name, id);
  const profile = await cleanProfile(b, id);
  if (b.isBranchOffice && (await prisma.supplierProfile.count({ where: { parentSupplierId: id } }))) {
    bad('This supplier has its own branch offices, so it cannot be a branch office');
  }
  const stamp = approvalStamp(user, profile, s.supplierProfile?.approvalStatus);
  await prisma.productMaster.update({
    where: { id },
    data: { name, code: profile.ledgerCode, ...(b.isActive !== undefined && { isActive: !!b.isActive }),
      supplierProfile: { upsert: { create: { ...profile, ...stamp, createdById: user.id }, update: { ...profile, ...stamp } } } },
  });
  return getSupplier(id);
}

/** Assign the staff member who looks after the supplier (null clears it) */
export async function assignSupplier(id, assignedToId) {
  const s = await prisma.productMaster.findFirst({ where: { id, type: 'SUPPLIER' }, select: { id: true } });
  if (!s) notFound('Supplier not found');
  if (assignedToId) {
    const u = await prisma.user.findUnique({ where: { id: assignedToId }, select: { isActive: true } });
    if (!u || !u.isActive) bad('Choose an active staff member');
  }
  await prisma.supplierProfile.upsert({ where: { supplierId: id }, create: { supplierId: id, assignedToId: assignedToId || null }, update: { assignedToId: assignedToId || null } });
  return getSupplier(id);
}

/** Where a supplier is used; a used supplier can only be deactivated */
async function usage(id) {
  const [models, orders, prns, receipts, bills, sales, jobs, memos, branches] = await Promise.all([
    prisma.designModel.count({ where: { supplierId: id } }),
    prisma.purchaseOrder.count({ where: { supplierId: id } }),
    prisma.purchaseReceipt.count({ where: { supplierId: id } }),
    prisma.stockReceipt.count({ where: { supplierId: id } }),
    prisma.purchaseBill.count({ where: { supplierId: id } }),
    prisma.oldGoldSale.count({ where: { refinerId: id } }),
    prisma.jobWorkIssue.count({ where: { karigarId: id } }),
    prisma.approvalMemo.count({ where: { partyType: 'SUPPLIER', partyId: id } }),
    prisma.supplierProfile.count({ where: { parentSupplierId: id } }),
  ]);
  return [[models, 'models'], [orders, 'purchase orders'], [prns, 'purchase receipts'], [receipts, 'stock receipts'], [bills, 'purchase bills'],
    [sales, 'metal sales'], [jobs, 'job work issues'], [memos, 'approval memos'], [branches, 'branch offices']].filter(([n]) => n > 0);
}

export async function deleteSupplier(id) {
  const s = await prisma.productMaster.findFirst({ where: { id, type: 'SUPPLIER' }, select: { id: true, name: true } });
  if (!s) notFound('Supplier not found');
  const used = await usage(id);
  if (used.length) bad(`${s.name} is used in ${used.map(([n, l]) => `${n} ${l}`).join(', ')}. Deactivate it instead.`);
  await prisma.productMaster.delete({ where: { id } });
  return { deleted: true };
}

function out(s, n) {
  const p = s.supplierProfile || {};
  return {
    id: s.id, name: s.name, isActive: s.isActive, createdAt: s.createdAt,
    contactPerson: p.contactPerson || null, phone: p.phone || null, email: p.email || null,
    address: p.address || null, city: p.city || null, state: p.state || null, pincode: p.pincode || null, country: p.country || 'India',
    gstin: p.gstin || null, pan: p.pan || null, gstType: p.gstType || 'REGULAR', msmeRegistered: !!p.msmeRegistered, msmeNo: p.msmeNo || null,
    creditDays: p.creditDays ?? null, bankName: p.bankName || null, bankAccountName: p.bankAccountName || null, bankAccountNo: p.bankAccountNo || null,
    bankIfsc: p.bankIfsc || null, bankBranch: p.bankBranch || null, ledgerCode: p.ledgerCode || s.code || null,
    groupId: p.groupId || null, group: p.group?.name || null,
    isBranchOffice: !!p.parentSupplierId, parentSupplierId: p.parentSupplierId || null, parentSupplier: n.parent.get(p.parentSupplierId) || null,
    kycStatus: p.kycStatus || 'PENDING', approvalStatus: p.approvalStatus || 'PENDING', approvalNote: p.approvalNote || null,
    approvedBy: n.user.get(p.approvedById) || null, approvedAt: p.approvedAt || null,
    assignedToId: p.assignedToId || null, assignedTo: n.user.get(p.assignedToId) || null,
    documents: p.documents || [],
  };
}
async function names(rows) {
  const ps = rows.map((r) => r.supplierProfile).filter(Boolean);
  const userIds = [...new Set(ps.flatMap((p) => [p.assignedToId, p.approvedById]).filter(Boolean))];
  const parentIds = [...new Set(ps.map((p) => p.parentSupplierId).filter(Boolean))];
  const [users, parents] = await Promise.all([
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [],
    parentIds.length ? prisma.productMaster.findMany({ where: { id: { in: parentIds } }, select: { id: true, name: true } }) : [],
  ]);
  return { user: new Map(users.map((u) => [u.id, u.name])), parent: new Map(parents.map((x) => [x.id, x.name])) };
}

export async function getSupplier(id) {
  const s = await prisma.productMaster.findFirst({ where: { id, type: 'SUPPLIER' }, include: INCLUDE });
  if (!s) notFound('Supplier not found');
  return out(s, await names([s]));
}

/** Query: { search?, view? (all | head | branch | msme), groupId?, approval?, page?, limit? } */
export async function listSuppliers(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 25));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60, 'Search');
  const and = [{ type: 'SUPPLIER' }];
  if (s) {
    and.push({ OR: [
      { name: { contains: s, mode: 'insensitive' } },
      { supplierProfile: { contactPerson: { contains: s, mode: 'insensitive' } } },
      { supplierProfile: { phone: { contains: s } } },
      { supplierProfile: { pan: { contains: s.toUpperCase() } } },
      { supplierProfile: { gstin: { contains: s.toUpperCase() } } },
    ] });
  }
  if (q.view === 'branch') and.push({ supplierProfile: { parentSupplierId: { not: null } } });
  if (q.view === 'head') and.push({ OR: [{ supplierProfile: null }, { supplierProfile: { parentSupplierId: null } }] });
  if (q.view === 'msme') and.push({ supplierProfile: { msmeRegistered: true } });
  if (q.groupId) and.push({ supplierProfile: { groupId: q.groupId } });
  if (q.approval) and.push(q.approval === 'PENDING'
    ? { OR: [{ supplierProfile: null }, { supplierProfile: { approvalStatus: 'PENDING' } }] }
    : { supplierProfile: { approvalStatus: q.approval } });
  const where = { AND: and };
  const [total, all, rows] = await Promise.all([
    prisma.productMaster.count({ where }),
    prisma.productMaster.count({ where: { type: 'SUPPLIER' } }),
    prisma.productMaster.findMany({ where, include: INCLUDE, orderBy: { name: 'asc' }, skip: (page - 1) * take, take }),
  ]);
  const n = await names(rows);
  return { data: rows.map((r) => out(r, n)), total, all, page, pages: Math.max(1, Math.ceil(total / take)) };
}

/** Next free ledger code: LDG-00001, LDG-00002, … */
export async function nextLedgerCode() {
  const rows = await prisma.supplierProfile.findMany({ where: { ledgerCode: { startsWith: 'LDG-' } }, select: { ledgerCode: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number(r.ledgerCode.slice(4)) || 0), 0);
  return { ledgerCode: `LDG-${String(max + 1).padStart(5, '0')}` };
}

// ── KYC documents ────────────────────────────────────────

export const DOC_KINDS = ['GST_CERTIFICATE', 'PAN_CARD', 'CANCELLED_CHEQUE', 'MSME_CERTIFICATE', 'OTHER'];

export async function addDocument(id, kind, file) {
  if (!DOC_KINDS.includes(kind)) bad('Choose the document type');
  if (!file) bad('Choose a file to upload');
  if (!ATTACHMENT_TYPES.includes(file.mimetype)) bad('The document must be a PDF, JPG, PNG or WEBP file');
  if (file.size > ATTACHMENT_MAX) bad('The document must be 5 MB or smaller');
  const s = await prisma.productMaster.findFirst({ where: { id, type: 'SUPPLIER' }, select: { id: true } });
  if (!s) notFound('Supplier not found');
  const profile = await prisma.supplierProfile.upsert({ where: { supplierId: id }, create: { supplierId: id }, update: {} });
  if ((await prisma.supplierDocument.count({ where: { profileId: profile.id } })) >= 20) bad('At most 20 documents per supplier');
  await prisma.supplierDocument.create({ data: { profileId: profile.id, kind, fileName: String(file.originalname || 'document').slice(0, 120), mimeType: file.mimetype, size: file.size, data: file.buffer } });
  return getSupplier(id);
}
async function docOf(id, docId) {
  const d = await prisma.supplierDocument.findFirst({ where: { id: docId, profile: { supplierId: id } } });
  if (!d) notFound('Document not found');
  return d;
}
export const getDocument = (id, docId) => docOf(id, docId);
export async function removeDocument(id, docId) {
  await docOf(id, docId);
  await prisma.supplierDocument.delete({ where: { id: docId } });
  return getSupplier(id);
}

// ── Supplier groups ──────────────────────────────────────

export async function listGroups(q = {}) {
  const s = text(q.search, 60, 'Search');
  const rows = await prisma.supplierGroup.findMany({
    where: s ? { name: { contains: s, mode: 'insensitive' } } : {},
    orderBy: { name: 'asc' }, include: { _count: { select: { suppliers: true } } },
  });
  return { data: rows.map((g) => ({ id: g.id, name: g.name, description: g.description, suppliers: g._count.suppliers, createdAt: g.createdAt })), total: rows.length };
}
async function cleanGroup(b, id) {
  const name = text(b.name, 80, 'Group name')?.toUpperCase();
  if (!name) bad('Enter the group name');
  const dup = await prisma.supplierGroup.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) }, select: { id: true } });
  if (dup) bad(`A group named "${name}" already exists`);
  return { name, description: text(b.description, 300, 'Description') };
}
export async function createGroup(b) {
  return prisma.supplierGroup.create({ data: await cleanGroup(b) });
}
export async function updateGroup(id, b) {
  if (!(await prisma.supplierGroup.count({ where: { id } }))) notFound('Group not found');
  return prisma.supplierGroup.update({ where: { id }, data: await cleanGroup(b, id) });
}
export async function deleteGroup(id) {
  const g = await prisma.supplierGroup.findUnique({ where: { id }, include: { _count: { select: { suppliers: true } } } });
  if (!g) notFound('Group not found');
  if (g._count.suppliers) bad(`${g.name} has ${g._count.suppliers} supplier${g._count.suppliers === 1 ? '' : 's'}. Move them to another group first.`);
  await prisma.supplierGroup.delete({ where: { id } });
  return { deleted: true };
}
