import prisma from '../utils/prisma.js';
import { getScopeFilter } from '../middleware/scope.middleware.js';

// Sales staff see leads assigned to them, plus leads they created or own.
// (The shared scope only checks assignedToId, which hid a lead from the person who just created it.)
function leadScope(user, opts) {
  const scope = getScopeFilter(user, opts);
  if (user?.role !== 'SALES') return scope;
  const { assignedToId: _mine, ...rest } = scope;
  return { ...rest, AND: [{ OR: [{ assignedToId: user.id }, { createdById: user.id }, { ownerId: user.id }] }] };
}
import { findOrCreateContact } from './contact.service.js';
import { ensureFeedbackRequest } from './feedbackRequest.service.js';
import { normalizeMobile, mobileError } from '../utils/phone.js';

const LEAD_INCLUDE = {
  source:     { select: { id: true, name: true } },
  status:     { select: { id: true, name: true, color: true } },
  branch:     { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true } },
  owner:      { select: { id: true, name: true } },
  tags:       { select: { id: true, name: true } },
  customer:   { select: { id: true } },
  stage:      { select: { id: true, name: true } },
  // Latest won deal — drives the Date / Rev / Rem details shown on won leads
  deals: {
    where:   { stage: { name: { equals: 'Won', mode: 'insensitive' } } },
    orderBy: { updatedAt: 'desc' },
    take:    1,
    select:  { value: true, invoiceRef: true, updatedAt: true },
  },
};

export async function listLeads(user, query) {
  const {
    page = 1, limit = 20, search = '',
    statusId, sourceId, branchId, assignedToId,
    dateFrom, dateTo,
    channel,           // OUTDOOR | INSTORE — if omitted returns all
    view,              // created | today | overdue | upcoming — the tabs on the Leads page
    today,             // client's local date (YYYY-MM-DD) so "today" matches the user's day
    name, phone,       // customer name / phone filters
    stageId, createdById, priority, dnf,
    marriageFrom, marriageTo, createdFrom, createdTo,
    followUpFrom, followUpTo, // follow-up date range (YYYY-MM-DD)
    area,                     // area name, partial match
    open,                     // 'true' → only leads that are not won or lost
    sort,                     // 'followUp' → earliest follow-up first
  } = query;

  const skip = (Math.max(1, +page) - 1) * Math.min(100, +limit);
  const take = Math.min(100, +limit);

  // Leads have no company column, so only the branch selector applies here
  const scope  = leadScope(user, { branchId });
  const where  = { ...scope };

  if (channel) where.channel = channel;

  let pendingCalls = null;
  if (view) {
    const now = new Date();
    const dayStart = /^\d{4}-\d{2}-\d{2}$/.test(today || '')
      ? new Date(`${today}T00:00:00.000Z`)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const open   = { isWon: false, isLost: false };

    // Pending calls: open leads whose follow-up is due (today or earlier), plus leads that
    // have no follow-up date and nobody has worked yet (only the automatic CREATED activity).
    if (view === 'pendingCalls') {
      Object.assign(where, open);
      pendingCalls = { OR: [
        { followUpDate: { lt: dayEnd } },
        { followUpDate: null, activities: { none: { type: { not: 'CREATED' } } } },
      ] };
    }

    if (view === 'created')       where.createdById = user.id;
    else if (view === 'today')    Object.assign(where, open, { dueDate: { gte: dayStart, lt: dayEnd } });
    else if (view === 'overdue')  Object.assign(where, open, { dueDate: { lt: dayStart } });
    else if (view === 'upcoming') Object.assign(where, open, { dueDate: { gte: dayEnd } });
  }
  if (search) {
    where.OR = [
      { firstName: { contains: search, mode: 'insensitive' } },
      { lastName:  { contains: search, mode: 'insensitive' } },
      { email:     { contains: search, mode: 'insensitive' } },
      { phone:     { contains: search, mode: 'insensitive' } },
    ];
  }
  if (statusId)     where.statusId     = statusId;
  if (sourceId)     where.sourceId     = sourceId;
  if (branchId)     where.branchId     = branchId;
  if (assignedToId) where.assignedToId = assignedToId;
  if (stageId)      where.stageId      = stageId;
  if (createdById && view !== 'created') where.createdById = createdById;
  if (['LOW', 'MEDIUM', 'HIGH'].includes(priority)) where.priority = priority;
  if (dnf === 'true' || dnf === 'false') where.dnf = dnf === 'true';
  if (area?.trim()) where.area = { contains: area.trim(), mode: 'insensitive' };
  if (open === 'true') Object.assign(where, { isWon: false, isLost: false });

  const and = [];
  if (name?.trim()) {
    const parts = name.trim().split(/\s+/);
    for (const p of parts) {
      and.push({ OR: [
        { firstName: { contains: p, mode: 'insensitive' } },
        { lastName:  { contains: p, mode: 'insensitive' } },
      ] });
    }
  }
  if (phone?.trim()) {
    const digits = phone.replace(/\D/g, '');
    and.push({ OR: [
      { phone:    { contains: digits || phone.trim() } },
      { altPhone: { contains: digits || phone.trim() } },
    ] });
  }
  if (pendingCalls) and.push(pendingCalls);
  if (and.length) where.AND = [...(where.AND || []), ...and];

  // Date ranges. YYYY-MM-DD only; "to" dates include the whole day.
  const dayStartOf = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? new Date(`${v}T00:00:00.000Z`) : null);
  const dayEndOf   = (v) => { const d = dayStartOf(v); return d ? new Date(d.getTime() + 86_400_000 - 1) : null; };
  const createdGte = dayStartOf(createdFrom || dateFrom);
  const createdLte = dayEndOf(createdTo || dateTo);
  if (createdGte || createdLte) where.createdAt = { ...(createdGte && { gte: createdGte }), ...(createdLte && { lte: createdLte }) };
  const mGte = dayStartOf(marriageFrom);
  const mLte = dayEndOf(marriageTo);
  if (mGte || mLte) where.marriageDate = { ...(mGte && { gte: mGte }), ...(mLte && { lte: mLte }) };
  const fGte = dayStartOf(followUpFrom);
  const fLte = dayEndOf(followUpTo);
  if (fGte || fLte) where.followUpDate = { ...(fGte && { gte: fGte }), ...(fLte && { lte: fLte }) };

  const orderBy = sort === 'followUp' || view === 'pendingCalls' ? [{ followUpDate: 'asc' }, { createdAt: 'desc' }] : { createdAt: 'desc' };

  const [items, total] = await Promise.all([
    prisma.lead.findMany({ where, skip, take, orderBy, include: LEAD_INCLUDE }),
    prisma.lead.count({ where }),
  ]);

  return { data: items, total, page: +page, limit: take, pages: Math.ceil(total / take) };
}

// Latest activity across the leads this user may see (dashboard timeline)
export async function recentActivity(user, query) {
  const take  = Math.min(20, Math.max(1, +query.limit || 8));
  const scope = leadScope(user, { branchId: query.branchId });
  return prisma.activity.findMany({
    where:   Object.keys(scope).length ? { lead: scope } : {},
    orderBy: { createdAt: 'desc' },
    take,
    select: {
      id: true, type: true, description: true, createdAt: true,
      user: { select: { name: true } },
      lead: { select: { id: true, firstName: true, lastName: true } },
    },
  });
}

export async function getLead(user, id) {
  const scope = leadScope(user);
  const lead  = await prisma.lead.findFirst({
    where: { id, ...scope },
    include: {
      ...LEAD_INCLUDE,
      activities: {
        include: { user: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
      },
      visits: {
        include: { user: { select: { id: true, name: true } } },
        orderBy: { date: 'desc' },
      },
      deals: {
        include: {
          stage:  { select: { id: true, name: true } },
          owner:  { select: { id: true, name: true } },
        },
      },
    },
  });
  return lead;
}

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];
const toNum  = (v) => (v === '' || v === null || v === undefined || Number.isNaN(+v) ? null : +v);
const toDay  = (v) => {
  if (!v) return null;
  const d = new Date(String(v).slice(0, 10) + 'T00:00:00.000Z');
  return Number.isNaN(d.getTime()) ? null : d;
};
const toText = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const CHANNELS = ['OUTDOOR', 'INSTORE'];

// Optional lead detail fields, shared by create and update
const TEXT_FIELDS = ['location', 'address', 'pincode', 'referredBy', 'brideGroom', 'brideName', 'groomName', 'gender',
                     'religion', 'customerType', 'marketingChannel'];
const DATE_FIELDS = ['visitedDate', 'followUpDate'];

// ── Validation ──────────────────────────────────────────
// Mobile numbers: per-country rules in utils/phone.js (India stays 10 digits, others +<code><number>)
export { normalizeMobile };
const EMAIL_RE   = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PINCODE_RE = /^[1-9]\d{5}$/;
const bad = (message) => { throw { statusCode: 400, message }; };

// Validates and normalises contact fields in place. `isCreate` makes the mobile number required.
function validateLeadInput(data, isCreate) {
  if (isCreate || data.phone !== undefined) {
    const phone = normalizeMobile(data.phone);
    if (phone === undefined) bad(mobileError(data.phone));
    if (isCreate && !phone)  bad('Mobile number is required');
    data.phone = phone;
  }
  if (data.altPhone !== undefined) {
    const alt = normalizeMobile(data.altPhone);
    if (alt === undefined) bad(mobileError(data.altPhone, 'alternate phone number'));
    if (alt && alt === data.phone) bad('Alternate phone must be different from the mobile number');
    data.altPhone = alt;
  }
  if (data.email?.trim() && !EMAIL_RE.test(data.email.trim())) bad('Enter a valid email address');
  if (data.pincode?.trim() && !PINCODE_RE.test(data.pincode.trim())) bad('Pincode must be 6 digits');
  for (const k of ['expectedWeight', 'expectedAmount']) {
    const n = toNum(data[k]);
    if (n !== null && n < 0) bad(`${k === 'expectedWeight' ? 'Weight' : 'Expected amount'} cannot be negative`);
  }
  if (data.firstName !== undefined && data.firstName !== null && String(data.firstName).trim().length > 100) {
    bad('Name is too long');
  }
}

function detailFields(data, { onlyPresent }) {
  const out = {};
  for (const k of TEXT_FIELDS) if (!onlyPresent || data[k] !== undefined) out[k] = toText(data[k]);
  for (const k of DATE_FIELDS) if (!onlyPresent || data[k] !== undefined) out[k] = toDay(data[k]);
  return out;
}

/** The owner must be an active user of the lead's branch. Returns the id to save (null clears it). */
async function checkOwner(ownerId, branchId) {
  if (!ownerId) return null;
  const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { name: true, isActive: true, branchId: true } });
  if (!owner) bad('Owner / employee not found');
  if (!owner.isActive) bad(`${owner.name} is inactive and cannot own leads`);
  if (branchId && owner.branchId && owner.branchId !== branchId) bad(`${owner.name} does not belong to the selected branch`);
  return ownerId;
}

/**
 * A mobile number can belong to one lead only: it may not match another lead's mobile or alternate phone.
 * phones are already normalised; excludeId skips the lead being edited.
 */
async function assertPhonesFree(phones, excludeId) {
  const list = [...new Set(phones.filter(Boolean))];
  if (!list.length) return;
  const dup = await prisma.lead.findFirst({
    where: { OR: [{ phone: { in: list } }, { altPhone: { in: list } }], ...(excludeId && { NOT: { id: excludeId } }) },
    select: { firstName: true, lastName: true, phone: true, altPhone: true },
  });
  if (dup) {
    const n = list.find((p) => p === dup.phone || p === dup.altPhone);
    throw { statusCode: 409, message: `${n} is already registered for the lead ${[dup.firstName, dup.lastName].filter(Boolean).join(' ')}. Duplicate mobile numbers are not allowed.` };
  }
}
/** For the lead form: is this number free? Query: { phone, excludeId? } */
export async function checkPhone(q = {}) {
  const phone = normalizeMobile(q.phone);
  if (!phone) return { taken: false };
  try { await assertPhonesFree([phone], q.excludeId || null); return { taken: false }; }
  catch (e) { if (e.statusCode === 409) return { taken: true, message: e.message }; throw e; }
}

export async function createLead(user, data) {
  data = { ...data };
  validateLeadInput(data, true);
  const ownerId = await checkOwner(data.ownerId, data.branchId || null);
  const { firstName, lastName, email, phone, sourceId, statusId, branchId,
          assignedToId, tagNames = [], sentiment, rating, channel, companyId,
          dueDate, notes, priority, marriageDate, dnf, expectedWeight, expectedAmount,
          altPhone, area } = data;

  if (!firstName?.trim()) throw { statusCode: 400, message: 'firstName is required' };
  await assertPhonesFree([phone, altPhone]);

  // An explicit Outdoor/Instore choice wins; otherwise use the lead source's default channel
  let derivedChannel = CHANNELS.includes(channel) ? channel : 'OUTDOOR';
  if (sourceId && !CHANNELS.includes(channel)) {
    const source = await prisma.leadSource.findUnique({ where: { id: sourceId } });
    if (source?.defaultChannel) derivedChannel = source.defaultChannel;
  }

  // Find or create Contact by (phone, companyId)
  const resolvedCompanyId = companyId || await getDefaultCompanyId();
  let contactId = null;
  if (resolvedCompanyId) {
    const { contact } = await findOrCreateContact({
      firstName, lastName, email, phone,
      companyId: resolvedCompanyId,
      branchId: branchId || null,
      assignedToId: assignedToId || null,
    });
    contactId = contact.id;
  }

  // Resolve/create tags
  const tags = await resolveTags(tagNames);

  const lead = await prisma.lead.create({
    data: {
      contactId: contactId || null,
      channel:   derivedChannel,
      firstName: firstName.trim(),
      lastName:  (lastName || '').trim(),
      email:     email?.trim() || null,
      phone:     phone?.trim() || null,
      sourceId:  sourceId || null,
      statusId:  statusId || null,
      branchId:  branchId || null,
      assignedToId: assignedToId || null,
      ownerId,
      sentiment: sentiment || 'NEUTRAL',
      rating:    rating ? +rating : null,
      dueDate:   dueDate ? new Date(dueDate) : null,
      notes:     notes?.trim() || null,
      priority:  PRIORITIES.includes(priority) ? priority : 'MEDIUM',
      dnf:       !!dnf,
      marriageDate:   dnf ? null : toDay(marriageDate),
      expectedWeight: toNum(expectedWeight),
      expectedAmount: toNum(expectedAmount),
      altPhone:       altPhone?.trim() || null,
      area:           area?.trim() || null,
      ...detailFields(data, { onlyPresent: false }),
      createdById:    user.id,
      tags:      { connect: tags.map((t) => ({ id: t.id })) },
    },
    include: LEAD_INCLUDE,
  });

  await prisma.activity.create({
    data: {
      leadId: lead.id,
      userId: user.id,
      type: 'CREATED',
      description: `Lead created by ${user.name}`,
    },
  });

  // A new registration gets a feedback call queued
  await ensureFeedbackRequest(prisma, { leadId: lead.id, kind: 'REGISTRATION', refNo: 'NEW REGISTRATION' });

  return lead;
}

export async function updateLead(user, id, data) {
  const existing = await getLead(user, id);
  if (!existing) throw { statusCode: 404, message: 'Lead not found' };

  data = { ...data };
  validateLeadInput(data, false);
  if (data.phone === null) bad('Mobile number cannot be empty');
  // Re-check the owner when it or the branch changes
  const ownerId = data.ownerId !== undefined || data.branchId !== undefined
    ? await checkOwner(data.ownerId !== undefined ? data.ownerId : existing.ownerId, data.branchId !== undefined ? data.branchId : existing.branchId)
    : undefined;

  const { firstName, lastName, email, phone, sourceId, statusId, branchId,
          assignedToId, tagNames, sentiment, rating, dueDate, notes,
          priority, marriageDate, dnf, expectedWeight, expectedAmount, altPhone, area, stageId } = data;

  // Duplicate phone check (exclude self): a changed mobile or alternate phone must not belong to another lead
  await assertPhonesFree([phone && phone !== existing.phone ? phone : null, altPhone && altPhone !== existing.altPhone ? altPhone : null], id);

  const activities = [];

  if (statusId && statusId !== existing.statusId) {
    const newStatus = await prisma.leadStatus.findUnique({ where: { id: statusId }, select: { name: true } });
    activities.push({ type: 'STATUS_CHANGE', description: `Lead status changed to ${newStatus?.name || 'unknown'}` });
  }
  if (stageId && stageId !== existing.stageId) {
    const newStage = await prisma.pipelineStage.findUnique({ where: { id: stageId }, select: { name: true } });
    activities.push({ type: 'STAGE_CHANGE', description: `Stage updated to ${newStage?.name || 'unknown'}` });
  }
  if (data.ownerId !== undefined && (data.ownerId || null) !== existing.ownerId) {
    activities.push({ type: 'ASSIGNMENT_CHANGE', description: 'Owner / employee changed' });
  }
  if (assignedToId && assignedToId !== existing.assignedToId) {
    activities.push({ type: 'ASSIGNMENT_CHANGE', description: `Assigned staff changed` });
  }

  const tags = tagNames ? await resolveTags(tagNames) : undefined;

  const updated = await prisma.lead.update({
    where: { id },
    data: {
      ...(firstName  && { firstName: firstName.trim() }),
      ...(lastName   && { lastName:  lastName.trim() }),
      ...(email      !== undefined && { email:  email?.trim() || null }),
      ...(phone      !== undefined && { phone:  phone?.trim() || null }),
      ...(sourceId   !== undefined && { sourceId }),
      ...(statusId   !== undefined && { statusId }),
      ...(branchId   !== undefined && { branchId }),
      ...(assignedToId !== undefined && { assignedToId }),
      ...(data.ownerId !== undefined && { ownerId }),
      ...(sentiment  && { sentiment }),
      ...(rating     !== undefined && { rating: rating ? +rating : null }),
      ...(dueDate    !== undefined && { dueDate: dueDate ? new Date(dueDate) : null }),
      ...(notes      !== undefined && { notes: notes?.trim() || null }),
      ...(priority   !== undefined && PRIORITIES.includes(priority) && { priority }),
      ...(dnf        !== undefined && { dnf: !!dnf }),
      ...(marriageDate !== undefined && { marriageDate: dnf ? null : toDay(marriageDate) }),
      ...(expectedWeight !== undefined && { expectedWeight: toNum(expectedWeight) }),
      ...(expectedAmount !== undefined && { expectedAmount: toNum(expectedAmount) }),
      ...(altPhone   !== undefined && { altPhone: altPhone?.trim() || null }),
      ...(area       !== undefined && { area: area?.trim() || null }),
      ...(CHANNELS.includes(data.channel) && { channel: data.channel }),
      ...detailFields(data, { onlyPresent: true }),
      ...(stageId    !== undefined && { stageId: stageId || null }),
      ...(data.stageNote !== undefined && data.stageNote?.trim() && {
        notes: existing.notes ? existing.notes + '\n' + data.stageNote.trim() : data.stageNote.trim()
      }),
      ...(tags && { tags: { set: tags.map((t) => ({ id: t.id })) } }),
    },
    include: LEAD_INCLUDE,
  });

  for (const a of activities) {
    await prisma.activity.create({
      data: { leadId: id, userId: user.id, ...a },
    });
  }

  return updated;
}

export async function bulkAssign(user, { leadIds, assignedToId }) {
  if (!leadIds?.length) throw { statusCode: 400, message: 'leadIds required' };
  if (!assignedToId)    throw { statusCode: 400, message: 'assignedToId required' };

  const scope = leadScope(user);
  await prisma.lead.updateMany({
    where: { id: { in: leadIds }, ...scope },
    data: { assignedToId },
  });

  await prisma.activity.createMany({
    data: leadIds.map((lid) => ({
      leadId: lid,
      userId: user.id,
      type: 'ASSIGNMENT_CHANGE',
      description: `Bulk assigned by ${user.name}`,
    })),
  });

  return { updated: leadIds.length };
}

export async function convertLead(user, id, bill = {}) {
  const lead = await getLead(user, id);
  if (!lead) throw { statusCode: 404, message: 'Lead not found' };
  if (lead.isConverted) throw { statusCode: 409, message: 'Lead already converted' };

  const amount = toNum(bill.value);
  if (bill.value !== undefined && bill.value !== '' && !(amount > 0)) {
    throw { statusCode: 400, message: 'Bill amount must be greater than 0' };
  }
  if (lead.isLost) throw { statusCode: 409, message: 'A lost lead cannot be converted' };

  const [customer] = await prisma.$transaction([
    prisma.customer.create({
      data: {
        leadId:      lead.id,
        firstName:   lead.firstName,
        lastName:    lead.lastName,
        email:       lead.email,
        phone:       lead.phone,
        branchId:    lead.branchId,
        assignedToId: lead.assignedToId,
      },
    }),
    prisma.lead.update({ where: { id }, data: { isConverted: true } }),
    prisma.activity.create({
      data: {
        leadId: id,
        userId: user.id,
        type:   'STATUS_CHANGE',
        description: `Converted to customer by ${user.name}`,
      },
    }),
  ]);

  // Bill details: record the purchase as a Won deal
  if (amount > 0) {
    const payload = { value: amount, invoiceRef: bill.invoiceRef, billDate: bill.billDate, billNotes: bill.billNotes };
    if (!lead.isWon) {
      await winLead(user, id, payload);
    } else {
      const wonStage = await prisma.pipelineStage.findFirst({ where: { name: { equals: 'Won', mode: 'insensitive' } } });
      if (wonStage) {
        await prisma.deal.create({
          data: {
            contactId: lead.contactId || null, leadId: id, stageId: wonStage.id, value: amount,
            ownerId: user.id, invoiceRef: bill.invoiceRef?.trim() || null,
            billDate: toDay(bill.billDate), billNotes: bill.billNotes?.trim() || null,
          },
        });
      }
    }
  }

  return customer;
}
export async function addActivity(user, leadId, { type, description }) {
  const lead = await getLead(user, leadId);
  if (!lead) throw { statusCode: 404, message: 'Lead not found' };

  const VALID = ['NOTE', 'CALL', 'VISIT', 'STATUS_CHANGE'];
  if (!VALID.includes(type)) throw { statusCode: 400, message: `Invalid type. Must be one of ${VALID.join(', ')}` };
  if (!description?.trim())  throw { statusCode: 400, message: 'description is required' };

  return prisma.activity.create({
    data: { leadId, userId: user.id, type, description: description.trim() },
    include: { user: { select: { id: true, name: true } } },
  });
}

// ── Helpers ─────────────────────────────────────────────

async function resolveTags(names) {
  const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  const tags   = [];
  for (const name of unique) {
    const tag = await prisma.tag.upsert({
      where:  { name },
      update: {},
      create: { name },
    });
    tags.push(tag);
  }
  return tags;
}

async function getDefaultCompanyId() {
  const company = await prisma.company.findFirst({ where: { isActive: true } });
  return company?.id || null;
}

export async function winLead(user, id, { value = 0, invoiceRef, billDate, billNotes }) {
  const lead = await getLead(user, id);
  if (!lead) throw { statusCode: 404, message: 'Lead not found' };
  if (lead.isWon)  throw { statusCode: 409, message: 'Lead is already Won' };
  if (lead.isLost) throw { statusCode: 409, message: 'Lead is already Lost' };

  // Find Won lead status and Won pipeline stage
  const [wonStatus, wonStage] = await Promise.all([
    prisma.leadStatus.findFirst({ where: { name: { equals: 'Won', mode: 'insensitive' } } }),
    prisma.pipelineStage.findFirst({ where: { name: { equals: 'Won', mode: 'insensitive' } } }),
  ]);

  if (!wonStage) throw { statusCode: 500, message: 'Pipeline stage "Won" not found' };

  const result = await prisma.$transaction(async (tx) => {
    const updatedLead = await tx.lead.update({
      where: { id },
      data: {
        isWon:    true,
        statusId: wonStatus?.id || lead.statusId,
        stageId:  wonStage.id,
        lossReason: null,
      },
    });

    const deal = await tx.deal.create({
      data: {
        contactId:  lead.contactId || null,
        leadId:     lead.id,
        stageId:    wonStage.id,
        value:      +value,
        ownerId:    user.id,
        invoiceRef: invoiceRef || null,
        billDate:   toDay(billDate),
        billNotes:  billNotes?.trim() || null,
      },
    });

    await ensureFeedbackRequest(tx, { leadId: id, kind: 'PURCHASE', refNo: invoiceRef?.trim() || 'PURCHASE' });

    await tx.activity.create({
      data: {
        leadId:      id,
        userId:      user.id,
        type:        'STAGE_CHANGE',
        description: `Lead won with value ₹${value}${invoiceRef ? ` (Invoice: ${invoiceRef})` : ''} by ${user.name}`,
      },
    });

    return { lead: updatedLead, deal };
  });

  return result;
}

export async function loseLead(user, id, { lostReasonId, lossReason, remarks }) {
  const lead = await getLead(user, id);
  if (!lead) throw { statusCode: 404, message: 'Lead not found' };
  if (lead.isLost) throw { statusCode: 409, message: 'Lead is already Lost' };
  if (!lostReasonId && !lossReason?.trim()) throw { statusCode: 400, message: 'Reason for loss is required' };

  const lostStatus = await prisma.leadStatus.findFirst({
    where: { name: { equals: 'Lost', mode: 'insensitive' } },
  });

  const updatedLead = await prisma.$transaction(async (tx) => {
    const lostStage = await tx.pipelineStage.findFirst({ where: { name: { equals: 'Lost', mode: 'insensitive' } } });
    let reasonName = lossReason?.trim() || null;
    if (lostReasonId) {
      const reason = await tx.lostReason.findUnique({ where: { id: lostReasonId } });
      reasonName = reason?.name ?? reasonName;
    }
    const updated = await tx.lead.update({
      where: { id },
      data: {
        isLost:   true,
        statusId: lostStatus?.id || lead.statusId,
        stageId:  lostStage?.id ?? lead.stageId,
        lossReason: reasonName,
        notes: remarks?.trim() ? (lead.notes ? lead.notes + '\n' + remarks.trim() : remarks.trim()) : lead.notes,
      },
    });

    await tx.activity.create({
      data: {
        leadId:      id,
        userId:      user.id,
        type:        'STAGE_CHANGE',
        description: `Lead marked as Lost${reasonName ? ` — ${reasonName}` : ''} by ${user.name}`,
      },
    });

    return updated;
  });

  return updatedLead;
}
