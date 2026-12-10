import prisma from '../utils/prisma.js';
import { parseGstin } from './inventory/supplier.service.js';
import { normalizeMobile, mobileError } from '../utils/phone.js';

/**
 * Master → Organization: organizations (tenants), companies (legal entities), GST registrations, units & branches,
 * statutory invoice series (GST Rule 46), counters, company profile and the state master.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const upper = (v, max) => text(v, max)?.toUpperCase() || null;
const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const ids = (a) => [...new Set(a.filter(Boolean))];
const map = async (model, list, select = { id: true, name: true }) => {
  const u = ids(list);
  return new Map(u.length ? (await prisma[model].findMany({ where: { id: { in: u } }, select })).map((x) => [x.id, x]) : []);
};
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const pan = (v, label = 'PAN') => { const p = upper(v, 10); if (p && !PAN_RE.test(p)) bad(`${label} must be 10 characters, e.g. ABCDE1234F`); return p; };
const email = (v) => { const e = text(v, 120)?.toLowerCase() || null; if (e && !EMAIL_RE.test(e)) bad('Enter a valid email address'); return e; };
const phone = (v) => { const p = normalizeMobile(v); if (p === undefined) bad(mobileError(v, 'phone number')); return p || null; };
const pincode = (v) => { const p = text(v, 6); if (p && !/^[1-9][0-9]{5}$/.test(p)) bad('Pincode must be 6 digits'); return p; };
const dupe = async (model, where, id, message) => { if (await prisma[model].findFirst({ where: { ...where, ...(id && { NOT: { id } }) }, select: { id: true } })) bad(message); };

export const CONSTITUTIONS = ['PVT_LTD', 'PUBLIC_LTD', 'LLP', 'PARTNERSHIP', 'PROPRIETORSHIP', 'OTHER'];
export const BRANCH_TYPES = ['REGULAR', 'HEAD_OFFICE', 'WHOLESALE', 'PRODUCTION', 'EXPORT'];
export const DOC_TYPES = ['TAX_INVOICE', 'SALES_RETURN', 'CREDIT_NOTE', 'DEBIT_NOTE', 'DELIVERY_CHALLAN', 'EXPORT_INVOICE'];
export const SCOPES = ['UNIFIED', 'B2B', 'B2C'];
export const VOUCHER_TYPES = ['ESTIMATE', 'SALES_ORDER', 'PURCHASE', 'STOCK_RECEIPT', 'STOCK_TRANSFER', 'RECEIPT', 'PAYMENT', 'ADVANCE', 'REPAIR', 'OLD_GOLD'];
export const DENOMINATIONS = [2000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
const CURRENCIES = ['INR', 'AED', 'USD', 'EUR', 'GBP', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'SGD'];
const FY_RE = /^(\d{4})-(\d{2})$/;
const fyOk = (fy) => { const m = FY_RE.exec(fy || ''); return !!m && (Number(m[1]) + 1) % 100 === Number(m[2]); };
const fyShort = (fy) => `${fy.slice(2, 4)}${fy.slice(5, 7)}`;

/** Invoice number: prefix + financial year (2627) + number padded with zeros */
export const formatInvoiceNo = (s, seq) => `${s.prefix}${fyShort(s.financialYear)}${String(seq).padStart(s.padding, '0')}`;

/**
 * Takes the next statutory number inside the caller's transaction. The series is the active one for the GSTIN,
 * document type and financial year whose scope fits (B2B / B2C, or UNIFIED); a series dedicated to the branch wins,
 * then the default one. The increment is atomic, so two bills never get the same number.
 */
export async function issueInvoiceNo(tx, { gstRegistrationId, docType, scope, financialYear, branchId }) {
  const all = await tx.invoiceSeries.findMany({ where: { gstRegistrationId, docType, financialYear, isActive: true, scope: { in: [scope, 'UNIFIED'] } } });
  const usable = all.filter((s) => !s.branchId || s.branchId === branchId);
  const pick = usable.find((s) => s.branchId === branchId) || usable.find((s) => s.isDefault) || usable[0];
  if (!pick) {
    const g = await tx.gstRegistration.findUnique({ where: { id: gstRegistrationId }, select: { gstin: true } });
    bad(`No active ${docType === 'TAX_INVOICE' ? 'tax invoice' : docType.toLowerCase().replace(/_/g, ' ')} series for GSTIN ${g?.gstin || '?'} in ${financialYear}. Add one in Master → Organization → Invoice Series.`);
  }
  const s = await tx.invoiceSeries.update({ where: { id: pick.id }, data: { current: { increment: 1 } } });
  const no = formatInvoiceNo(s, s.current);
  if (no.length > 16) bad(`Invoice number ${no} is longer than 16 characters; shorten the series prefix`);
  return { seriesId: s.id, invoiceNo: no };
}
const RULE46_RE = /^[A-Za-z0-9/-]{1,16}$/;

// ── Masters ──────────────────────────────────────────────

const ENTITIES = {
  organizations: {
    model: 'organization', page: 'org-organization', orderBy: [{ name: 'asc' }],
    search: (s) => ({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { code: { contains: s, mode: 'insensitive' } }] }),
    async clean(b, id) {
      const code = upper(b.code, 20)?.replace(/\s+/g, '_');
      if (!code || !/^[A-Z0-9_]{2,20}$/.test(code)) bad('Organization code: 2 to 20 letters, digits or _');
      const name = text(b.name, 120);
      if (!name) bad('Enter the organization name');
      await dupe('organization', { code }, id, `Code ${code} is already used`);
      return { code, name, legalName: text(b.legalName, 160), pan: pan(b.pan, 'Group PAN') };
    },
    async out(rows) { return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, legalName: r.legalName, pan: r.pan })); },
  },

  companies: {
    model: 'company', page: 'companies', orderBy: [{ seriesNo: 'asc' }, { name: 'asc' }],
    search: (s) => ({ OR: ['name', 'code', 'pan', 'tradeName'].map((f) => ({ [f]: { contains: s, mode: 'insensitive' } })) }),
    where: (q) => ({ ...(q.status && { isActive: q.status === 'ACTIVE' }), ...(q.organizationId && { organizationId: q.organizationId }) }),
    async clean(b, id) {
      if (!b.organizationId || !(await prisma.organization.count({ where: { id: b.organizationId } }))) bad('Choose the organization');
      const code = upper(b.code, 12)?.replace(/\s+/g, '');
      if (!code || !/^[A-Z0-9_]{2,12}$/.test(code)) bad('Company code: 2 to 12 letters, digits or _');
      const p = pan(b.pan);
      if (!p) bad('Enter the PAN');
      const name = upper(b.name, 160);
      if (!name) bad('Enter the legal name');
      const constitution = b.constitution || 'PVT_LTD';
      if (!CONSTITUTIONS.includes(constitution)) bad('Choose the constitution');
      const cin = upper(b.cin, 21), llpin = upper(b.llpin, 8);
      if (cin && !/^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/.test(cin)) bad('CIN must be 21 characters, e.g. U36911KL2015PTC012345');
      if (llpin && !/^[A-Z]{3}-[0-9]{4}$/.test(llpin)) bad('LLPIN must look like AAA-1234');
      await dupe('company', { code }, id, `Company code ${code} is already used`);
      await dupe('company', { name: { equals: name, mode: 'insensitive' } }, id, `${name} already exists`);
      return { organizationId: b.organizationId, code, pan: p, name, tradeName: text(b.tradeName, 120), constitution, cin, llpin, isActive: b.isActive !== false };
    },
    async create(user, data) {
      const max = (await prisma.company.aggregate({ _max: { seriesNo: true } }))._max.seriesNo || 0;
      return prisma.company.create({ data: { ...data, seriesNo: Math.floor(max / 10) * 10 + 10 } });
    },
    async out(rows) {
      const cids = rows.map((r) => r.id);
      const [orgs, gst, branches] = await Promise.all([
        map('organization', rows.map((r) => r.organizationId), { id: true, code: true, name: true }),
        prisma.gstRegistration.groupBy({ by: ['companyId'], where: { companyId: { in: cids } }, _count: { _all: true } }),
        prisma.branch.groupBy({ by: ['companyId'], where: { companyId: { in: cids } }, _count: { _all: true } }),
      ]);
      const gc = new Map(gst.map((g) => [g.companyId, g._count._all])), bc = new Map(branches.map((g) => [g.companyId, g._count._all]));
      return rows.map((r) => ({ id: r.id, organizationId: r.organizationId, organization: orgs.get(r.organizationId)?.name || null, code: r.code, name: r.name, tradeName: r.tradeName,
        pan: r.pan, constitution: r.constitution, cin: r.cin, llpin: r.llpin, seriesNo: r.seriesNo, isActive: r.isActive, gstCount: gc.get(r.id) || 0, branchCount: bc.get(r.id) || 0 }));
    },
  },

  gst: {
    model: 'gstRegistration', page: 'org-gst', orderBy: [{ createdAt: 'asc' }],
    search: (s) => ({ OR: ['gstin', 'legalName', 'tradeName', 'city'].map((f) => ({ [f]: { contains: s, mode: 'insensitive' } })) }),
    where: (q) => ({ ...(q.companyId && { companyId: q.companyId }), ...(q.stateCode && { stateCode: q.stateCode }), ...(q.status && { isActive: q.status === 'ACTIVE' }) }),
    async clean(b, id) {
      const company = await prisma.company.findUnique({ where: { id: b.companyId || '' }, select: { id: true, pan: true } });
      if (!company) bad('Choose the owning company');
      const g = parseGstin(b.gstin);
      if (!g.valid) bad(g.error);
      if (company.pan && g.pan !== company.pan) bad(`This GSTIN belongs to PAN ${g.pan}, not the company's PAN ${company.pan}`);
      await dupe('gstRegistration', { gstin: g.gstin }, id, `GSTIN ${g.gstin} is already registered`);
      const legalName = upper(b.legalName, 160);
      if (!legalName) bad('Enter the legal name as on the GST portal');
      const st = await prisma.state.findFirst({ where: { gstCode: g.stateCode } });
      return { companyId: company.id, gstin: g.gstin, stateCode: g.stateCode, state: st?.name || g.state, legalName, tradeName: text(b.tradeName, 120),
        address: text(b.address, 300), city: upper(b.city, 60), pincode: pincode(b.pincode), isDefault: !!b.isDefault, isActive: b.isActive !== false };
    },
    async create(user, data) {
      return prisma.$transaction(async (tx) => {
        const first = !(await tx.gstRegistration.count({ where: { companyId: data.companyId } }));
        if (data.isDefault || first) await tx.gstRegistration.updateMany({ where: { companyId: data.companyId }, data: { isDefault: false } });
        return tx.gstRegistration.create({ data: { ...data, isDefault: data.isDefault || first } });
      });
    },
    async update(id, data) {
      return prisma.$transaction(async (tx) => {
        if (data.isDefault) await tx.gstRegistration.updateMany({ where: { companyId: data.companyId, NOT: { id } }, data: { isDefault: false } });
        return tx.gstRegistration.update({ where: { id }, data });
      });
    },
    async remove(row) {
      const [b, s] = await Promise.all([prisma.branch.count({ where: { gstRegistrationId: row.id } }), prisma.invoiceSeries.count({ where: { gstRegistrationId: row.id } })]);
      if (b || s) bad(`This GSTIN has ${b} unit(s) and ${s} invoice series; move or remove them first`);
      await prisma.gstRegistration.delete({ where: { id: row.id } });
    },
    async out(rows) {
      const [cm, br] = await Promise.all([map('company', rows.map((r) => r.companyId), { id: true, name: true, code: true }),
        prisma.branch.groupBy({ by: ['gstRegistrationId'], where: { gstRegistrationId: { in: rows.map((r) => r.id) } }, _count: { _all: true } })]);
      const bc = new Map(br.map((x) => [x.gstRegistrationId, x._count._all]));
      return rows.map((r) => ({ id: r.id, companyId: r.companyId, company: cm.get(r.companyId)?.name || '—', companyCode: cm.get(r.companyId)?.code || null, gstin: r.gstin,
        stateCode: r.stateCode, state: r.state, legalName: r.legalName, tradeName: r.tradeName, address: r.address, city: r.city, pincode: r.pincode,
        isDefault: r.isDefault, isActive: r.isActive, branchCount: bc.get(r.id) || 0 }));
    },
  },

  branches: {
    model: 'branch', page: 'branches', orderBy: [{ name: 'asc' }],
    search: (s) => ({ OR: ['name', 'code', 'address', 'city'].map((f) => ({ [f]: { contains: s, mode: 'insensitive' } })) }),
    where: (q) => ({ ...(q.companyId && { companyId: q.companyId }), ...(q.gstRegistrationId && { gstRegistrationId: q.gstRegistrationId }),
      ...(q.status && { isActive: q.status === 'ACTIVE' }), ...(q.type && { type: q.type }) }),
    async clean(b, id) {
      const company = await prisma.company.findUnique({ where: { id: b.companyId || '' }, select: { id: true } });
      if (!company) bad('Choose the owning company');
      const reg = await prisma.gstRegistration.findUnique({ where: { id: b.gstRegistrationId || '' }, select: { companyId: true, state: true } });
      if (!reg) bad('Choose the state GST registration');
      if (reg.companyId !== company.id) bad('That GST registration belongs to another company');
      const type = b.type || 'REGULAR';
      if (!BRANCH_TYPES.includes(type)) bad('Choose the unit type');
      const name = upper(b.name, 120);
      if (!name) bad('Enter the unit / branch name');
      const code = upper(b.code, 12)?.replace(/\s+/g, '');
      if (!code || !/^[A-Z0-9-]{2,12}$/.test(code)) bad('Store code: 2 to 12 letters, digits or -');
      await dupe('branch', { code }, id, `Store code ${code} is already used`);
      await dupe('branch', { name, companyId: company.id }, id, `${name} already exists in this company`);
      const s = b.settings || {};
      const settings = await cleanSettings(s, company.id, reg.state);
      const billDate = blank(b.billDate) ? null : new Date(`${b.billDate}T00:00:00.000Z`);
      if (billDate && Number.isNaN(billDate.getTime())) bad('Bill date must be a date');
      return { companyId: company.id, gstRegistrationId: b.gstRegistrationId, type, name, code, address: text(b.address, 300), city: upper(b.city, 60), pincode: pincode(b.pincode),
        phone: phone(b.phone), email: email(b.email), billDate, settings, templates: cleanTemplates(b.templates), isActive: b.isActive !== false };
    },
    async remove() { bad('Branches cannot be deleted because leads, stock and vouchers point at them. Mark the branch inactive instead.'); },
    async out(rows) {
      const [cm, gm, counters] = await Promise.all([map('company', rows.map((r) => r.companyId), { id: true, name: true, code: true }),
        map('gstRegistration', rows.map((r) => r.gstRegistrationId), { id: true, gstin: true, state: true }),
        prisma.counter.groupBy({ by: ['branchId'], where: { branchId: { in: rows.map((r) => r.id) } }, _count: { _all: true } })]);
      const cc = new Map(counters.map((x) => [x.branchId, x._count._all]));
      return rows.map((r) => ({ id: r.id, name: r.name, code: r.code, type: r.type, companyId: r.companyId, company: cm.get(r.companyId)?.name || null, companyCode: cm.get(r.companyId)?.code || null,
        gstRegistrationId: r.gstRegistrationId, gstin: gm.get(r.gstRegistrationId)?.gstin || null, gstState: gm.get(r.gstRegistrationId)?.state || null,
        address: r.address, city: r.city, pincode: r.pincode, phone: r.phone, email: r.email, billDate: iso(r.billDate), settings: r.settings || {}, templates: r.templates || {},
        voucherSeries: r.voucherSeries || {}, integrations: r.integrations || {}, denominations: r.denominations || DENOMINATIONS, counters: cc.get(r.id) || 0, isActive: r.isActive }));
    },
  },

  'invoice-series': {
    model: 'invoiceSeries', page: 'org-invoice-series', orderBy: [{ createdAt: 'asc' }],
    search: (s) => ({ OR: [{ code: { contains: s, mode: 'insensitive' } }, { name: { contains: s, mode: 'insensitive' } }] }),
    where: (q) => ({ ...(q.companyId && { companyId: q.companyId }), ...(q.gstRegistrationId && { gstRegistrationId: q.gstRegistrationId }),
      ...(q.scope && { scope: q.scope }), ...(q.status && { isActive: q.status === 'ACTIVE' }) }),
    async clean(b, id) {
      const reg = await prisma.gstRegistration.findUnique({ where: { id: b.gstRegistrationId || '' }, select: { id: true, companyId: true } });
      if (!reg) bad('Choose the state GST registration');
      if (reg.companyId !== b.companyId) bad('That GSTIN belongs to another company');
      const code = upper(b.code, 6);
      if (!code || !/^[A-Z0-9]{1,6}$/.test(code)) bad('Series code: up to 6 letters or digits');
      const name = text(b.name, 120);
      if (!name) bad('Enter the series name');
      if (!DOC_TYPES.includes(b.docType)) bad('Choose the document type');
      const scope = b.scope || 'UNIFIED';
      if (!SCOPES.includes(scope)) bad('Choose the scope');
      const financialYear = text(b.financialYear, 7);
      if (!fyOk(financialYear)) bad('Financial year must look like 2026-27');
      const prefix = upper(b.prefix, 16) || code;
      const padding = Number(b.padding ?? 6), startSeq = Number(b.startSeq ?? 1);
      if (!Number.isInteger(padding) || padding < 1 || padding > 10) bad('Sequence padding must be 1 to 10 digits');
      if (!Number.isInteger(startSeq) || startSeq < 1) bad('Start sequence must be 1 or more');
      const sample = formatInvoiceNo({ prefix, financialYear, padding }, startSeq);
      if (!RULE46_RE.test(sample)) bad(`"${sample}" is ${sample.length} characters; GST Rule 46 allows at most 16 (letters, digits, - and /). Shorten the prefix or padding.`);
      const branchId = b.branchId || null;
      if (branchId) {
        const br = await prisma.branch.findUnique({ where: { id: branchId }, select: { gstRegistrationId: true } });
        if (!br || br.gstRegistrationId !== reg.id) bad('The dedicated unit must use this GSTIN');
      }
      await dupe('invoiceSeries', { gstRegistrationId: reg.id, code, financialYear }, id, `Series ${code} already exists for this GSTIN and year`);
      const data = { companyId: reg.companyId, gstRegistrationId: reg.id, code, name, docType: b.docType, scope, financialYear, prefix, padding, startSeq, branchId, isDefault: !!b.isDefault, isActive: b.isActive !== false };
      if (id) {
        const before = await prisma.invoiceSeries.findUnique({ where: { id } });
        if (before.current >= before.startSeq && ['code', 'prefix', 'padding', 'startSeq', 'financialYear', 'gstRegistrationId'].some((k) => data[k] !== before[k])) {
          bad('Numbers have already been issued from this series, so its format cannot change. Create a new series instead.');
        }
      }
      return data;
    },
    async create(user, data) {
      return prisma.$transaction(async (tx) => {
        if (data.isDefault) await tx.invoiceSeries.updateMany({ where: { gstRegistrationId: data.gstRegistrationId, docType: data.docType, financialYear: data.financialYear }, data: { isDefault: false } });
        return tx.invoiceSeries.create({ data: { ...data, current: data.startSeq - 1 } });
      });
    },
    async update(id, data) {
      return prisma.$transaction(async (tx) => {
        if (data.isDefault) await tx.invoiceSeries.updateMany({ where: { gstRegistrationId: data.gstRegistrationId, docType: data.docType, financialYear: data.financialYear, NOT: { id } }, data: { isDefault: false } });
        const before = await tx.invoiceSeries.findUnique({ where: { id } });
        return tx.invoiceSeries.update({ where: { id }, data: { ...data, current: before.current >= before.startSeq ? before.current : data.startSeq - 1 } });
      });
    },
    async remove(row) {
      if (row.current >= row.startSeq) bad('Numbers have been issued from this series; mark it inactive instead');
      await prisma.invoiceSeries.delete({ where: { id: row.id } });
    },
    async out(rows) {
      const [cm, gm, bm] = await Promise.all([map('company', rows.map((r) => r.companyId)), map('gstRegistration', rows.map((r) => r.gstRegistrationId), { id: true, gstin: true }), map('branch', rows.map((r) => r.branchId))]);
      return rows.map((r) => ({ id: r.id, companyId: r.companyId, company: cm.get(r.companyId)?.name || '—', gstRegistrationId: r.gstRegistrationId, gstin: gm.get(r.gstRegistrationId)?.gstin || '—',
        code: r.code, name: r.name, docType: r.docType, scope: r.scope, financialYear: r.financialYear, prefix: r.prefix, padding: r.padding, startSeq: r.startSeq,
        current: r.current, next: r.current + 1, sample: formatInvoiceNo(r, r.current + 1), editable: r.current < r.startSeq,
        branchId: r.branchId, branch: bm.get(r.branchId)?.name || null, isDefault: r.isDefault, isActive: r.isActive }));
    },
    async summary() {
      const [total, active, gst, dedicated] = await Promise.all([prisma.invoiceSeries.count(), prisma.invoiceSeries.count({ where: { isActive: true } }), prisma.gstRegistration.count(), prisma.invoiceSeries.count({ where: { branchId: { not: null } } })]);
      return { total, active, gst, dedicated };
    },
  },

  counters: {
    model: 'counter', page: 'org-counters', orderBy: [{ createdAt: 'desc' }],
    search: (s) => ({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { code: { contains: s, mode: 'insensitive' } }] }),
    where: (q) => ({ ...(q.branchId && { branchId: q.branchId }) }),
    async clean(b, id) {
      const name = text(b.name, 60);
      if (!name) bad('Enter the counter name');
      const branchId = b.branchId || null;
      if (branchId && !(await prisma.branch.count({ where: { id: branchId } }))) bad('Branch not found');
      await dupe('counter', { name: { equals: name, mode: 'insensitive' }, branchId }, id, `${name} already exists${branchId ? ' at this branch' : ''}`);
      return { name, code: upper(b.code, 20), branchId };
    },
    async out(rows) {
      const bm = await map('branch', rows.map((r) => r.branchId), { id: true, name: true, companyId: true, gstRegistrationId: true });
      const [cm, gm] = await Promise.all([map('company', [...bm.values()].map((b) => b.companyId), { id: true, code: true }), map('gstRegistration', [...bm.values()].map((b) => b.gstRegistrationId), { id: true, gstin: true })]);
      return rows.map((r) => { const b = bm.get(r.branchId); return { id: r.id, name: r.name, code: r.code, branchId: r.branchId, branch: b?.name || null, companyCode: cm.get(b?.companyId)?.code || null, gstin: gm.get(b?.gstRegistrationId)?.gstin || null, createdAt: r.createdAt }; });
    },
  },

  states: {
    model: 'state', page: 'org-states', orderBy: [{ name: 'asc' }],
    search: (s) => ({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { gstCode: { contains: s } }] }),
    async clean(b, id) {
      const name = text(b.name, 60);
      if (!name) bad('Enter the state name');
      const gstCode = text(b.gstCode, 2);
      if (gstCode && !/^[0-9]{2}$/.test(gstCode)) bad('GST code must be 2 digits');
      await dupe('state', { name: { equals: name, mode: 'insensitive' } }, id, `${name} already exists`);
      if (gstCode) await dupe('state', { gstCode }, id, `GST code ${gstCode} is already used`);
      return { name, gstCode };
    },
    async remove(row) {
      if (row.gstCode && (await prisma.gstRegistration.count({ where: { stateCode: row.gstCode } }))) bad('A GST registration uses this state');
      await prisma.state.delete({ where: { id: row.id } });
    },
    async out(rows) { return rows.map((r) => ({ id: r.id, name: r.name, gstCode: r.gstCode })); },
  },
};

async function cleanSettings(s, companyId, gstState) {
  const num = (v, label, { max } = {}) => {
    if (blank(v)) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || (max !== undefined && n > max)) bad(`${label} must be ${max !== undefined ? `between 0 and ${max}` : '0 or more'}`);
    return n;
  };
  const out = {
    financialYear: blank(s.financialYear) ? null : s.financialYear, state: text(s.state, 60) || gstState || null, country: text(s.country, 60) || 'India',
    currency: s.currency || 'INR', exchangeRate: num(s.exchangeRate ?? 1, 'Exchange rate') || 1, locale: text(s.locale, 10) || 'en-IN',
    defaultBankId: s.defaultBankId || null, calcProfile: text(s.calcProfile, 40), cashLimit: num(s.cashLimit, 'Cash limit'), refundLimit: num(s.refundLimit, 'Refund limit'),
    ownGoldCashPct: num(s.ownGoldCashPct, 'Own gold cash %', { max: 100 }), otherGoldCashPct: num(s.otherGoldCashPct, 'Other gold cash %', { max: 100 }), finessDeductPct: num(s.finessDeductPct, 'Fineness deduct %', { max: 100 }),
  };
  if (out.financialYear && !fyOk(out.financialYear)) bad('Financial year must look like 2026-27');
  if (!CURRENCIES.includes(out.currency)) bad('Choose the currency');
  if (!/^[a-z]{2}-[A-Z]{2}$/.test(out.locale)) bad('Locale must look like en-IN');
  if (out.defaultBankId) {
    const bank = await prisma.bankAccount.findUnique({ where: { id: out.defaultBankId }, select: { companyId: true } });
    if (!bank || bank.companyId !== companyId) bad('The default bank must belong to the same company');
  }
  return out;
}
export const TEMPLATE_KEYS = ['invoice', 'estimate', 'salesReturn', 'oldGold', 'retailPurchase', 'payment', 'receipt', 'customerAdvance'];
const cleanTemplates = (t = {}) => Object.fromEntries(TEMPLATE_KEYS.map((k) => [k, text(t?.[k], 60)]).filter(([, v]) => v));

// ── Shared list / create / update / delete ──────────────

export const pageOf = (entity) => ENTITIES[entity]?.page;
const cfgOf = (entity) => ENTITIES[entity] || notFound(`Unknown master: ${entity}`);
export async function list(entity, q = {}) {
  const cfg = cfgOf(entity);
  const take = Math.min(200, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const and = [...(cfg.where ? [cfg.where(q)] : []), ...(s ? [cfg.search(s)] : [])].filter((x) => Object.keys(x).length);
  const where = and.length ? { AND: and } : {};
  const [total, rows, summary] = await Promise.all([prisma[cfg.model].count({ where }), prisma[cfg.model].findMany({ where, orderBy: cfg.orderBy, skip: (page - 1) * take, take }), cfg.summary ? cfg.summary() : null]);
  return { data: await cfg.out(rows), total, page, pages: Math.max(1, Math.ceil(total / take)), ...(summary && { summary }) };
}
export async function get(entity, id) {
  const cfg = cfgOf(entity);
  const r = await prisma[cfg.model].findUnique({ where: { id } });
  if (!r) notFound('Not found');
  return (await cfg.out([r]))[0];
}
export async function create(user, entity, b) {
  const cfg = cfgOf(entity);
  const data = await cfg.clean(b || {});
  const r = cfg.create ? await cfg.create(user, data) : await prisma[cfg.model].create({ data });
  return get(entity, r.id);
}
export async function update(entity, id, b) {
  const cfg = cfgOf(entity);
  const before = await prisma[cfg.model].findUnique({ where: { id } });
  if (!before) notFound('Not found');
  const data = await cfg.clean(b || {}, id);
  if (cfg.update) await cfg.update(id, data, before); else await prisma[cfg.model].update({ where: { id }, data });
  return get(entity, id);
}
export async function remove(entity, id) {
  const cfg = cfgOf(entity);
  const row = await prisma[cfg.model].findUnique({ where: { id } });
  if (!row) notFound('Not found');
  if (cfg.remove) await cfg.remove(row); else await prisma[cfg.model].delete({ where: { id } });
  return { deleted: true };
}

// ── Branch setup steps 4–6 (need a saved branch) ────────

export async function setBranchSection(id, section, body) {
  const br = await prisma.branch.findUnique({ where: { id }, select: { id: true } });
  if (!br) notFound('Branch not found');
  let data;
  if (section === 'voucher-series') {
    const out = {};
    for (const t of VOUCHER_TYPES) {
      const v = body?.[t];
      if (!v || (blank(v.prefix) && blank(v.next))) continue;
      const prefix = upper(v.prefix, 10);
      if (!prefix || !/^[A-Z0-9/-]{1,10}$/.test(prefix)) bad(`${t.replace('_', ' ').toLowerCase()}: prefix can use letters, digits, - and / (up to 10)`);
      const next = Number(v.next ?? 1);
      if (!Number.isInteger(next) || next < 1) bad(`${t.replace('_', ' ').toLowerCase()}: next number must be 1 or more`);
      out[t] = { prefix, next };
    }
    data = { voucherSeries: out };
  } else if (section === 'integrations') {
    const k = ['whatsappNumber', 'smsSenderId', 'upiVpa', 'einvoiceUser', 'ewayBillUser'];
    const out = Object.fromEntries(k.map((x) => [x, text(body?.[x], 60)]).filter(([, v]) => v));
    if (out.whatsappNumber) out.whatsappNumber = phone(out.whatsappNumber);
    if (out.smsSenderId && !/^[A-Z]{6}$/.test(out.smsSenderId.toUpperCase())) bad('SMS sender id must be 6 letters');
    if (out.smsSenderId) out.smsSenderId = out.smsSenderId.toUpperCase();
    if (out.upiVpa && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(out.upiVpa)) bad('UPI id must look like name@bank');
    data = { integrations: out };
  } else if (section === 'denominations') {
    const list = [...new Set((Array.isArray(body?.denominations) ? body.denominations : []).map(Number))];
    if (!list.length) bad('Keep at least one denomination');
    if (list.some((d) => !DENOMINATIONS.includes(d))) bad('Unknown denomination');
    data = { denominations: list.sort((a, b) => b - a) };
  } else bad('Unknown section');
  await prisma.branch.update({ where: { id }, data });
  return get('branches', id);
}

// ── Organization tree, company profile, states ──────────

export async function tree() {
  const [orgs, companies, regs, branches, counters, users] = await Promise.all([
    prisma.organization.findMany({ orderBy: { createdAt: 'asc' } }), prisma.company.findMany({ orderBy: [{ seriesNo: 'asc' }, { name: 'asc' }] }),
    prisma.gstRegistration.findMany({ orderBy: { createdAt: 'asc' } }), prisma.branch.findMany({ orderBy: { name: 'asc' } }),
    prisma.counter.groupBy({ by: ['branchId'], _count: { _all: true } }), prisma.user.count(),
  ]);
  const cc = new Map(counters.map((c) => [c.branchId, c._count._all]));
  const unit = (b) => ({ id: b.id, name: b.name, code: b.code, type: b.type, city: b.city, state: b.settings?.state || null, counters: cc.get(b.id) || 0, isActive: b.isActive });
  const company = (c) => ({
    id: c.id, code: c.code, name: c.name, pan: c.pan, constitution: c.constitution, seriesNo: c.seriesNo, isActive: c.isActive,
    registrations: regs.filter((g) => g.companyId === c.id).map((g) => ({ id: g.id, gstin: g.gstin, stateCode: g.stateCode, state: g.state, address: [g.address, g.city, g.pincode].filter(Boolean).join(', '), units: branches.filter((b) => b.gstRegistrationId === g.id).map(unit) })),
    unassigned: branches.filter((b) => b.companyId === c.id && !b.gstRegistrationId).map(unit),
  });
  return {
    organizations: orgs.map((o) => ({ id: o.id, code: o.code, name: o.name, legalName: o.legalName, pan: o.pan, companies: companies.filter((c) => c.organizationId === o.id).map(company) })),
    unassignedCompanies: companies.filter((c) => !c.organizationId || !orgs.some((o) => o.id === c.organizationId)).map(company),
    totals: { companies: companies.length, gst: regs.length, units: branches.length, users },
  };
}

export async function getProfile(companyId) {
  const c = await prisma.company.findUnique({ where: { id: companyId } });
  if (!c) notFound('Company not found');
  const reg = await prisma.gstRegistration.findFirst({ where: { companyId, isDefault: true } });
  return { id: c.id, name: c.name, logo: c.logo, gstin: reg?.gstin || null, website: c.website, address: c.address, city: c.city, state: c.state, phone: c.phone, email: c.email, defaultBankId: c.defaultBankId };
}
export async function saveProfile(companyId, b) {
  const c = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } });
  if (!c) notFound('Company not found');
  const name = upper(b.name, 160);
  if (!name) bad('Enter the company legal name');
  await dupe('company', { name: { equals: name, mode: 'insensitive' } }, companyId, `${name} already exists`);
  let logo = b.logo || null;
  if (logo && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 700000)) bad('The logo must be a PNG, JPG or WEBP image under 500 KB');
  const website = text(b.website, 120);
  if (website && !/^https?:\/\/[^\s]+\.[^\s]+$/.test(website)) bad('Website must start with http:// or https://');
  if (b.defaultBankId) {
    const bank = await prisma.bankAccount.findUnique({ where: { id: b.defaultBankId }, select: { companyId: true } });
    if (!bank || bank.companyId !== companyId) bad('Choose a bank account of this company');
  }
  await prisma.company.update({ where: { id: companyId }, data: { name, logo, website, address: text(b.address, 400), city: upper(b.city, 60), state: text(b.state, 60),
    phone: phone(b.phone), email: email(b.email), defaultBankId: b.defaultBankId || null } });
  return getProfile(companyId);
}

const STATES = [['Jammu & Kashmir', '01'], ['Himachal Pradesh', '02'], ['Punjab', '03'], ['Chandigarh', '04'], ['Uttarakhand', '05'], ['Haryana', '06'], ['Delhi', '07'], ['Rajasthan', '08'],
  ['Uttar Pradesh', '09'], ['Bihar', '10'], ['Sikkim', '11'], ['Arunachal Pradesh', '12'], ['Nagaland', '13'], ['Manipur', '14'], ['Mizoram', '15'], ['Tripura', '16'], ['Meghalaya', '17'],
  ['Assam', '18'], ['West Bengal', '19'], ['Jharkhand', '20'], ['Odisha', '21'], ['Chhattisgarh', '22'], ['Madhya Pradesh', '23'], ['Gujarat', '24'], ['Daman & Diu', '25'],
  ['Dadra & Nagar Haveli', '26'], ['Maharashtra', '27'], ['Andhra Pradesh', '28'], ['Karnataka', '29'], ['Goa', '30'], ['Lakshadweep', '31'], ['Kerala', '32'], ['Tamil Nadu', '33'],
  ['Puducherry', '34'], ['Andaman & Nicobar Islands', '35'], ['Telangana', '36'], ['Andhra Pradesh (New)', '37'], ['Ladakh', '38']];
/** Adds the 38 GST states that are not in the list yet */
export async function seedStates() {
  let added = 0;
  for (const [name, gstCode] of STATES) {
    if (await prisma.state.findFirst({ where: { OR: [{ gstCode }, { name: { equals: name, mode: 'insensitive' } }] } })) continue;
    await prisma.state.create({ data: { name, gstCode } });
    added++;
  }
  return { added };
}
