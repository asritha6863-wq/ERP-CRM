import prisma from '../utils/prisma.js';
import { toPaise, toMilli, paiseToString, milliToString, dbToPaise } from './finance/money.js';

/**
 * Master → Finance & Rates: metal rates (per branch and purity), bank accounts, payment methods, TDS rules,
 * advance plans, other charges, making charge agreements and buy back policies.
 * Each master has a clean (validate → data), out (rows → JSON) and where (query → filter); list/create/update/delete are shared.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const upper = (v, max) => text(v, max)?.toUpperCase() || null;
const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const R = (d) => (d === null || d === undefined ? null : dbToPaise(d) / 100);
const N = (d) => (d === null || d === undefined ? null : Number(d));
/** Percentage 0–100 with up to 3 decimals, as a Decimal string */
const pct = (v, label) => {
  const n = Number(v);
  if (blank(v) || !Number.isFinite(n) || n < 0 || n > 100) bad(`${label} must be between 0 and 100`);
  return milliToString(Math.round(n * 1000));
};
const money = (v, label) => (blank(v) ? null : paiseToString(toPaise(v, label)));
const ids = (a) => [...new Set(a.filter(Boolean))];
const names = async (model, list, select = { id: true, name: true }) => {
  const u = ids(list);
  return new Map(u.length ? (await prisma[model].findMany({ where: { id: { in: u } }, select })).map((x) => [x.id, x]) : []);
};
async function master(id, type, label) {
  if (!id) return null;
  const m = await prisma.productMaster.findFirst({ where: { id, type }, select: { id: true } });
  if (!m) bad(`${label} not found`);
  return id;
}
async function branch(id) {
  if (!id) return null;
  if (!(await prisma.branch.count({ where: { id } }))) bad('Branch not found');
  return id;
}
async function ledger(id) {
  if (!id) return null;
  const a = await prisma.financeAccount.findUnique({ where: { id }, select: { isActive: true } });
  if (!a || !a.isActive) bad('Choose an active ledger');
  return id;
}

// ── Metal rates ──────────────────────────────────────────

export const METALS = ['GOLD', 'SILVER', 'PLATINUM'];

async function ratesOut(rows) {
  const [pm, bm, um] = await Promise.all([names('productMaster', rows.map((r) => r.purityId)), names('branch', rows.map((r) => r.branchId)), names('user', rows.map((r) => r.updatedById ?? r.userId))]);
  return rows.map((r) => ({ id: r.id, branchId: r.branchId, branch: bm.get(r.branchId)?.name || '—', purityId: r.purityId, purity: pm.get(r.purityId)?.name || '—', metal: r.metal,
    ratePerGram: R(r.ratePerGram ?? r.newRate), oldRate: r.oldRate === undefined ? undefined : R(r.oldRate), showInFooter: r.showInFooter, updatedAt: r.updatedAt ?? r.createdAt,
    updatedBy: um.get(r.updatedById ?? r.userId)?.name || null }));
}
const metalOrder = (a, b) => METALS.indexOf(a.metal) - METALS.indexOf(b.metal) || a.purity.localeCompare(b.purity, undefined, { numeric: true });

/** Rates board for one branch, with counts */
export async function listRates(q = {}) {
  const rows = await prisma.metalRate.findMany({ where: q.branchId ? { branchId: q.branchId } : {} });
  const data = (await ratesOut(rows)).sort(metalOrder);
  return { data, summary: { total: data.length, footer: data.filter((r) => r.showInFooter).length, hidden: data.filter((r) => !r.showInFooter).length,
    gold: data.filter((r) => r.metal === 'GOLD').length, silver: data.filter((r) => r.metal === 'SILVER').length, platinum: data.filter((r) => r.metal === 'PLATINUM').length } };
}

/** Footer ticker: rates shown in the footer for a branch (the user's branch, else the branch with the latest rate) */
export async function ticker(user, q = {}) {
  let branchId = q.branchId || user?.branchId;
  if (!branchId) branchId = (await prisma.metalRate.findFirst({ where: { showInFooter: true }, orderBy: { updatedAt: 'desc' }, select: { branchId: true } }))?.branchId;
  if (!branchId) return { branchId: null, data: [] };
  const rows = await prisma.metalRate.findMany({ where: { branchId, showInFooter: true } });
  return { branchId, data: (await ratesOut(rows)).sort(metalOrder) };
}

/** Body: { metal, purityId, ratePerGram, showInFooter?, branchIds: [] }. Saves the rate for every chosen branch and logs each change. */
export async function saveRate(user, b) {
  if (!METALS.includes(b.metal)) bad('Choose the metal category');
  await master(b.purityId, 'PURITY', 'Purity');
  if (!b.purityId) bad('Choose the purity');
  const rate = toPaise(b.ratePerGram, 'Rate per gram');
  if (rate <= 0) bad('Enter the rate per gram');
  const branchIds = ids(Array.isArray(b.branchIds) ? b.branchIds : []);
  if (!branchIds.length) bad('Choose at least one branch');
  if ((await prisma.branch.count({ where: { id: { in: branchIds } } })) !== branchIds.length) bad('One of the branches was not found');
  const show = b.showInFooter !== false;
  await prisma.$transaction(async (tx) => {
    for (const branchId of branchIds) {
      const oldRate = (await tx.metalRate.findUnique({ where: { branchId_purityId: { branchId, purityId: b.purityId } } }))?.ratePerGram ?? null;
      await tx.metalRate.upsert({ where: { branchId_purityId: { branchId, purityId: b.purityId } },
        create: { branchId, purityId: b.purityId, metal: b.metal, ratePerGram: paiseToString(rate), showInFooter: show, updatedById: user.id },
        update: { metal: b.metal, ratePerGram: paiseToString(rate), showInFooter: show, updatedById: user.id } });
      await tx.metalRateLog.create({ data: { branchId, purityId: b.purityId, metal: b.metal, oldRate, newRate: paiseToString(rate), showInFooter: show, userId: user.id } });
    }
  });
  return { saved: branchIds.length };
}
export async function setRateFooter(user, id, show) {
  const r = await prisma.metalRate.findUnique({ where: { id } });
  if (!r) notFound('Rate not found');
  await prisma.metalRate.update({ where: { id }, data: { showInFooter: !!show, updatedById: user.id } });
  return { id, showInFooter: !!show };
}
export async function rateLog(q = {}) {
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const where = q.branchId ? { branchId: q.branchId } : {};
  const [total, rows] = await Promise.all([prisma.metalRateLog.count({ where }), prisma.metalRateLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take })]);
  return { data: await ratesOut(rows), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

// ── Masters with a list / form ───────────────────────────

const LDG = async (tx) => {
  const rows = await tx.financeAccount.findMany({ where: { code: { startsWith: 'LDG-' } }, select: { code: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number(r.code.slice(4)) || 0), 0);
  return `LDG-${String(max + 1).padStart(5, '0')}`;
};
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const mask = (no) => (no ? `${'•'.repeat(Math.max(0, no.length - 4))}${no.slice(-4)}` : null);
const ledgerName = (d) => `${d.bankName}${d.accountNo ? ` - ${d.accountNo}` : ''}`.toUpperCase().slice(0, 120);

export const PAY_TYPES = ['CASH', 'CARD', 'UPI', 'BANK', 'CHEQUE', 'CREDIT', 'CONVERT_TO_ADVANCE', 'CONVERT_TO_BALANCE'];
export const PLAN_TYPES = ['NORMAL', 'OFFER', 'OLD_GOLD', 'SALES_RETURN'];
export const MC_TYPES = ['PER_GRAM', 'PERCENT', 'FIXED'];
const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];

const ENTITIES = {
  banks: {
    model: 'bankAccount', page: 'fr-banks', orderBy: [{ bankName: 'asc' }],
    search: (s) => ({ OR: ['bankName', 'ifsc', 'accountNo', 'bankBranch'].map((f) => ({ [f]: { contains: s, mode: 'insensitive' } })) }),
    where: (q) => ({ ...(q.companyId && { companyId: q.companyId }), ...(q.status && { isActive: q.status === 'ACTIVE' }) }),
    async clean(b, id) {
      if (!b.companyId || !(await prisma.company.count({ where: { id: b.companyId } }))) bad('Choose the owning company');
      const bankName = upper(b.bankName, 100);
      if (!bankName) bad('Enter the bank name');
      const accountNo = text(b.accountNo, 20)?.replace(/\s+/g, '') || null;
      if (accountNo && !/^[0-9]{6,20}$/.test(accountNo)) bad('Account number must be 6 to 20 digits');
      const ifsc = upper(b.ifsc, 11);
      if (ifsc && !IFSC_RE.test(ifsc)) bad('IFSC must be 11 characters, e.g. HDFC0001234');
      if (accountNo && (await prisma.bankAccount.findFirst({ where: { accountNo, ...(id && { NOT: { id } }) } }))) bad(`Account ${accountNo} is already added`);
      let def = b.defaultForBranchId || null;
      if (def) {
        const br = await prisma.branch.findUnique({ where: { id: def }, select: { companyId: true } });
        if (!br) bad('Branch not found');
        if (br.companyId && br.companyId !== b.companyId) bad('That branch belongs to another company');
      } else def = null;
      return { companyId: b.companyId, bankName, accountNo, ifsc, bankBranch: upper(b.bankBranch, 80), address: text(b.address, 300), defaultForBranchId: def, isActive: b.isActive !== false };
    },
    async create(user, data) {
      return prisma.$transaction(async (tx) => {
        const name = ledgerName(data);
        if (await tx.financeAccount.findFirst({ where: { group: 'BANK_ACCOUNTS', name } })) bad(`A bank ledger named "${name}" already exists in Finance`);
        const acc = await tx.financeAccount.create({ data: { name, code: await LDG(tx), group: 'BANK_ACCOUNTS', isActive: data.isActive } });
        if (data.defaultForBranchId) await tx.bankAccount.updateMany({ where: { defaultForBranchId: data.defaultForBranchId }, data: { defaultForBranchId: null } });
        return tx.bankAccount.create({ data: { ...data, ledgerAccountId: acc.id, createdById: user.id } });
      });
    },
    async update(id, data, before) {
      return prisma.$transaction(async (tx) => {
        const name = ledgerName(data);
        if (await tx.financeAccount.findFirst({ where: { group: 'BANK_ACCOUNTS', name, NOT: { id: before.ledgerAccountId } } })) bad(`A bank ledger named "${name}" already exists in Finance`);
        await tx.financeAccount.update({ where: { id: before.ledgerAccountId }, data: { name, isActive: data.isActive } });
        if (data.defaultForBranchId) await tx.bankAccount.updateMany({ where: { defaultForBranchId: data.defaultForBranchId, NOT: { id } }, data: { defaultForBranchId: null } });
        return tx.bankAccount.update({ where: { id }, data });
      });
    },
    async remove(row) {
      const used = await prisma.voucherLine.count({ where: { accountId: row.ledgerAccountId } });
      if (used) bad(`This bank has ${used} posted entr${used === 1 ? 'y' : 'ies'} in Finance. Deactivate it instead.`);
      await prisma.$transaction([prisma.bankAccount.delete({ where: { id: row.id } }), prisma.financeAccount.delete({ where: { id: row.ledgerAccountId } })]);
    },
    async out(rows, { full } = {}) {
      const [cm, bm, am] = await Promise.all([names('company', rows.map((r) => r.companyId)), names('branch', rows.map((r) => r.defaultForBranchId)),
        names('financeAccount', rows.map((r) => r.ledgerAccountId), { id: true, name: true, code: true })]);
      return rows.map((r) => ({ id: r.id, companyId: r.companyId, company: cm.get(r.companyId)?.name || '—', bankName: r.bankName,
        accountNo: full ? r.accountNo : mask(r.accountNo), ifsc: r.ifsc, bankBranch: r.bankBranch, address: r.address,
        defaultForBranchId: r.defaultForBranchId, defaultForBranch: bm.get(r.defaultForBranchId)?.name || null, isActive: r.isActive,
        ledgerAccountId: r.ledgerAccountId, ledger: am.get(r.ledgerAccountId)?.name || null, ledgerCode: am.get(r.ledgerAccountId)?.code || null }));
    },
  },

  'payment-methods': {
    model: 'paymentMethod', page: 'fr-payment-methods', orderBy: [{ name: 'asc' }],
    search: (s) => ({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { code: { contains: s, mode: 'insensitive' } }, { type: { contains: s.toUpperCase().replace(/\s+/g, '_') } }] }),
    async clean(b, id) {
      const name = text(b.name, 60);
      if (!name) bad('Enter the method name');
      const code = (upper(b.code, 24) || name.toUpperCase()).replace(/[^A-Z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 24);
      if (!code) bad('Enter a code');
      if (!PAY_TYPES.includes(b.type)) bad('Choose the type');
      if (await prisma.paymentMethod.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) } })) bad(`"${name}" already exists`);
      if (await prisma.paymentMethod.findFirst({ where: { code, ...(id && { NOT: { id } }) } })) bad(`Code ${code} is already used`);
      return { name, code, type: b.type, ledgerAccountId: await ledger(b.ledgerAccountId), isActive: b.isActive !== false };
    },
    async out(rows) {
      const am = await names('financeAccount', rows.map((r) => r.ledgerAccountId));
      return rows.map((r) => ({ id: r.id, name: r.name, code: r.code, type: r.type, ledgerAccountId: r.ledgerAccountId, ledger: am.get(r.ledgerAccountId)?.name || null, isActive: r.isActive }));
    },
  },

  tds: {
    model: 'tdsRule', page: 'fr-tds', orderBy: [{ section: 'asc' }],
    search: (s) => ({ OR: [{ section: { contains: s, mode: 'insensitive' } }, { nature: { contains: s, mode: 'insensitive' } }] }),
    async clean(b, id) {
      const section = upper(b.section, 20)?.replace(/\s+/g, '');
      if (!section) bad('Enter the section code');
      if (await prisma.tdsRule.findFirst({ where: { section, ...(id && { NOT: { id } }) } })) bad(`Section ${section} already exists`);
      return { section, nature: text(b.nature, 120), singleLimit: money(b.singleLimit, 'Single limit'), aggregateLimit: money(b.aggregateLimit, 'Aggregate limit'),
        ratePan: pct(b.ratePan, 'Rate with PAN'), rateNoPan: pct(b.rateNoPan, 'Rate without PAN'), ledgerAccountId: await ledger(b.ledgerAccountId), isActive: b.isActive !== false };
    },
    async out(rows) {
      const am = await names('financeAccount', rows.map((r) => r.ledgerAccountId));
      return rows.map((r) => ({ id: r.id, section: r.section, nature: r.nature, singleLimit: R(r.singleLimit), aggregateLimit: R(r.aggregateLimit), ratePan: N(r.ratePan), rateNoPan: N(r.rateNoPan),
        ledgerAccountId: r.ledgerAccountId, ledger: am.get(r.ledgerAccountId)?.name || null, isActive: r.isActive }));
    },
  },

  'advance-plans': {
    model: 'advancePlan', page: 'fr-advance-plans', orderBy: [{ createdAt: 'desc' }],
    search: (s) => ({ name: { contains: s, mode: 'insensitive' } }),
    async clean(b, id) {
      const name = upper(b.name, 80);
      if (!name) bad('Enter the plan name');
      if (!PLAN_TYPES.includes(b.type)) bad('Choose the plan type');
      if (await prisma.advancePlan.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) } })) bad(`"${name}" already exists`);
      const branchIds = ids(Array.isArray(b.branchIds) ? b.branchIds : []);
      if (branchIds.length && (await prisma.branch.count({ where: { id: { in: branchIds } } })) !== branchIds.length) bad('One of the branches was not found');
      const from = pct(b.advanceFrom, 'Advance from'), to = pct(b.advanceTo, 'Advance to');
      if (Number(to) < Number(from)) bad('Advance To cannot be less than Advance From');
      const days = Number(b.days);
      if (!Number.isInteger(days) || days < 1 || days > 3650) bad('Duration must be 1 to 3650 days');
      return { name, type: b.type, branchIds, advanceFrom: from, advanceTo: to, days, isActive: b.isActive !== false };
    },
    async out(rows) {
      const bm = await names('branch', rows.flatMap((r) => r.branchIds));
      return rows.map((r) => ({ id: r.id, name: r.name, type: r.type, branchIds: r.branchIds, branches: r.branchIds.map((x) => bm.get(x)?.name || '—'),
        advanceFrom: N(r.advanceFrom), advanceTo: N(r.advanceTo), days: r.days, isActive: r.isActive }));
    },
  },

  'other-charges': {
    model: 'otherCharge', page: 'fr-other-charges', orderBy: [{ name: 'asc' }],
    search: (s) => ({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { hsn: { contains: s } }] }),
    async clean(b, id) {
      const name = upper(b.name, 80);
      if (!name) bad('Enter the charge name');
      if (await prisma.otherCharge.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(id && { NOT: { id } }) } })) bad(`"${name}" already exists`);
      const gst = blank(b.gstRate) ? 0 : Number(b.gstRate);
      if (!GST_RATES.includes(gst)) bad(`GST % must be one of ${GST_RATES.join(', ')}`);
      const hsn = text(b.hsn, 8);
      if (hsn && !/^[0-9]{4,8}$/.test(hsn)) bad('HSN / SAC code must be 4 to 8 digits');
      return { name, gstRate: gst.toFixed(2), defaultRate: money(b.defaultRate, 'Default rate') ?? '0.00', hsn, isActive: b.isActive !== false };
    },
    async out(rows) { return rows.map((r) => ({ id: r.id, name: r.name, gstRate: N(r.gstRate), defaultRate: R(r.defaultRate), hsn: r.hsn, isActive: r.isActive })); },
  },

  'making-charges': {
    model: 'makingChargeAgreement', page: 'fr-making-charges', orderBy: [{ createdAt: 'desc' }],
    async search(s) {
      const like = { contains: s, mode: 'insensitive' };
      const [products, models, masters, branches] = await Promise.all([
        prisma.product.findMany({ where: { name: like }, select: { id: true }, take: 200 }),
        prisma.designModel.findMany({ where: { OR: [{ name: like }, { designCode: like }] }, select: { id: true }, take: 200 }),
        prisma.productMaster.findMany({ where: { name: like }, select: { id: true }, take: 200 }),
        prisma.branch.findMany({ where: { name: like }, select: { id: true } }),
      ]);
      const m = masters.map((x) => x.id);
      return { OR: [{ productId: { in: products.map((x) => x.id) } }, { modelId: { in: models.map((x) => x.id) } }, { branchId: { in: branches.map((x) => x.id) } },
        ...['categoryId', 'purityId', 'productCategoryId', 'subBrandId', 'collectionId'].map((f) => ({ [f]: { in: m } }))] };
    },
    where: (q) => ({ ...(q.branchId && { branchId: q.branchId === 'GLOBAL' ? null : q.branchId }), ...(q.status && { isActive: q.status === 'ACTIVE' }),
      ...(q.categoryId && { categoryId: q.categoryId }), ...(q.purityId && { purityId: q.purityId }), ...(q.mcType && { mcType: q.mcType }) }),
    async clean(b, id) {
      if (!b.purityId) bad('Choose the purity');
      const data = {
        branchId: await branch(b.branchId), categoryId: await master(b.categoryId, 'CATEGORY', 'Category'), purityId: await master(b.purityId, 'PURITY', 'Purity'),
        productCategoryId: await master(b.productCategoryId, 'PRODUCT_CATEGORY', 'Product category'), subBrandId: await master(b.subBrandId, 'BRAND', 'Sub brand'),
        collectionId: await master(b.collectionId, 'COLLECTION', 'Collection'), productId: b.productId || null, modelId: b.modelId || null,
      };
      if (data.productId) {
        const p = await prisma.product.findUnique({ where: { id: data.productId }, select: { categoryId: true } });
        if (!p) bad('Product not found');
        if (data.categoryId && p.categoryId !== data.categoryId) bad('That product is not in the selected category');
      }
      if (data.modelId && !(await prisma.designModel.count({ where: { id: data.modelId } }))) bad('Model not found');
      const from = toMilli(b.wtFrom, 'Weight from'), to = toMilli(b.wtTo, 'Weight to');
      if (to <= from) bad('Weight To must be more than Weight From');
      if (!MC_TYPES.includes(b.mcType)) bad('Choose the making charge type');
      const v = Number(b.mcValue);
      if (blank(b.mcValue) || !Number.isFinite(v) || v <= 0) bad('Enter the making charge value');
      if (b.mcType === 'PERCENT' && v > 100) bad('Making charge % must be at most 100');
      Object.assign(data, { wtFrom: milliToString(from), wtTo: milliToString(to), mcType: b.mcType, mcValue: milliToString(Math.round(v * 1000)), isActive: b.isActive !== false });
      // The same scope may not have two active agreements whose weight ranges overlap
      if (data.isActive) {
        const scope = Object.fromEntries(['branchId', 'categoryId', 'purityId', 'productId', 'productCategoryId', 'subBrandId', 'collectionId', 'modelId'].map((k) => [k, data[k]]));
        const clash = (await prisma.makingChargeAgreement.findMany({ where: { ...scope, isActive: true, ...(id && { NOT: { id } }) } }))
          .find((a) => from < mgOf(a.wtTo) && to > mgOf(a.wtFrom));
        if (clash) bad(`This overlaps an agreement for ${Number(clash.wtFrom).toFixed(3)} – ${Number(clash.wtTo).toFixed(3)} g with the same scope`);
      }
      return data;
    },
    async out(rows) {
      const [mm, bm, pm, dm] = await Promise.all([
        names('productMaster', rows.flatMap((r) => [r.categoryId, r.purityId, r.productCategoryId, r.subBrandId, r.collectionId])),
        names('branch', rows.map((r) => r.branchId)), names('product', rows.map((r) => r.productId)), names('designModel', rows.map((r) => r.modelId), { id: true, name: true, designCode: true }),
      ]);
      const n = (m, id) => m.get(id)?.name || null;
      return rows.map((r) => ({ id: r.id, branchId: r.branchId, branch: r.branchId ? n(bm, r.branchId) : null,
        categoryId: r.categoryId, category: n(mm, r.categoryId), purityId: r.purityId, purity: n(mm, r.purityId), productId: r.productId, product: n(pm, r.productId),
        productCategoryId: r.productCategoryId, productCategory: n(mm, r.productCategoryId), subBrandId: r.subBrandId, subBrand: n(mm, r.subBrandId),
        collectionId: r.collectionId, collection: n(mm, r.collectionId), modelId: r.modelId, model: dm.get(r.modelId) ? `${dm.get(r.modelId).designCode} · ${dm.get(r.modelId).name}` : null,
        wtFrom: N(r.wtFrom), wtTo: N(r.wtTo), mcType: r.mcType, mcValue: N(r.mcValue), isActive: r.isActive }));
    },
  },

  buyback: {
    model: 'buyBackPolicy', page: 'fr-buyback', orderBy: [{ createdAt: 'asc' }],
    async search(s) {
      const like = { contains: s, mode: 'insensitive' };
      const [cats, branches] = await Promise.all([prisma.productMaster.findMany({ where: { type: 'CATEGORY', name: like }, select: { id: true } }), prisma.branch.findMany({ where: { name: like }, select: { id: true } })]);
      return { OR: [{ categoryId: { in: cats.map((x) => x.id) } }, { branchId: { in: branches.map((x) => x.id) } }, { description: like }] };
    },
    where: (q) => ({ ...(q.branchId && { branchId: q.branchId === 'ALL' ? null : q.branchId }), ...(q.categoryId && { categoryId: q.categoryId }),
      ...(q.metalOrigin && { metalOrigin: q.metalOrigin }), ...(q.mode && { mode: q.mode }) }),
    async clean(b, id) {
      const origin = b.metalOrigin || null, mode = b.mode || null;
      if (origin && !['OWN', 'OTHER'].includes(origin)) bad('Choose own or other metal');
      if (mode && !['CASH_PURCHASE', 'EXCHANGE'].includes(mode)) bad('Choose cash purchase or exchange');
      for (const k of ['metalValuation', 'stoneValuation']) if (!['PREVAILING', 'INVOICE'].includes(b[k] || 'PREVAILING')) bad('Choose the valuation type');
      const data = { branchId: await branch(b.branchId), categoryId: await master(b.categoryId, 'CATEGORY', 'Category'), metalOrigin: origin, mode,
        metalValuation: b.metalValuation || 'PREVAILING', metalPct: pct(b.metalPct, 'Metal valuation %'), stoneValuation: b.stoneValuation || 'PREVAILING', stonePct: pct(b.stonePct, 'Stone valuation %'),
        description: text(b.description, 300), isActive: b.isActive !== false };
      const dup = await prisma.buyBackPolicy.findFirst({ where: { branchId: data.branchId, categoryId: data.categoryId, metalOrigin: origin, mode, ...(id && { NOT: { id } }) } });
      if (dup) bad('A rule for this branch, category, metal origin and mode already exists; edit it instead');
      return data;
    },
    async out(rows) {
      const [mm, bm] = await Promise.all([names('productMaster', rows.map((r) => r.categoryId)), names('branch', rows.map((r) => r.branchId))]);
      return rows.map((r) => ({ id: r.id, branchId: r.branchId, branch: r.branchId ? bm.get(r.branchId)?.name || '—' : null, categoryId: r.categoryId, category: mm.get(r.categoryId)?.name || null,
        metalOrigin: r.metalOrigin, mode: r.mode, metalValuation: r.metalValuation, metalPct: N(r.metalPct), stoneValuation: r.stoneValuation, stonePct: N(r.stonePct), description: r.description, isActive: r.isActive }));
    },
    async summary() {
      const [total, own, other, active] = await Promise.all([prisma.buyBackPolicy.count(), prisma.buyBackPolicy.count({ where: { metalOrigin: 'OWN' } }),
        prisma.buyBackPolicy.count({ where: { metalOrigin: 'OTHER' } }), prisma.buyBackPolicy.count({ where: { isActive: true } })]);
      return { total, own, other, active };
    },
  },
};
const mgOf = (d) => Math.round(Number(d) * 1000);

export const pageOf = (entity) => ENTITIES[entity]?.page;
const cfgOf = (entity) => ENTITIES[entity] || notFound(`Unknown master: ${entity}`);

export async function list(entity, q = {}) {
  const cfg = cfgOf(entity);
  const take = Math.min(q.export === 'true' ? 5000 : 100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const and = [...(cfg.where ? [cfg.where(q)] : []), ...(s ? [await cfg.search(s)] : [])].filter((x) => Object.keys(x).length);
  const where = and.length ? { AND: and } : {};
  const [total, rows, summary] = await Promise.all([
    prisma[cfg.model].count({ where }),
    prisma[cfg.model].findMany({ where, orderBy: cfg.orderBy, skip: (page - 1) * take, take }),
    cfg.summary ? cfg.summary() : null,
  ]);
  return { data: await cfg.out(rows), total, page, pages: Math.max(1, Math.ceil(total / take)), ...(summary && { summary }) };
}
export async function get(entity, id) {
  const cfg = cfgOf(entity);
  const r = await prisma[cfg.model].findUnique({ where: { id } });
  if (!r) notFound('Not found');
  return (await cfg.out([r], { full: true }))[0];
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

/** Payment methods: add the usual eight, linking cash / bank types to the first cash and bank ledgers */
export async function seedPaymentMethods() {
  const [cash, bank] = await Promise.all([
    prisma.financeAccount.findFirst({ where: { group: 'CASH_IN_HAND', isActive: true }, orderBy: { createdAt: 'asc' } }),
    prisma.financeAccount.findFirst({ where: { group: 'BANK_ACCOUNTS', isActive: true }, orderBy: { createdAt: 'asc' } }),
  ]);
  const DEF = [['Cash', 'CASH', 'CASH', cash], ['Card Payment', 'CARD', 'CARD', bank], ['UPI/GPay', 'UPI', 'UPI', bank], ['Bank Transfer', 'BANK', 'BANK', bank],
    ['Cheque', 'CHEQUE', 'CHEQUE', bank], ['Credit (Outstanding)', 'CREDIT', 'CREDIT', null], ['Convert to Advance', 'CONVERT_TO_ADVANCE', 'CONVERT_TO_ADVANCE', null], ['Adjustment', 'ADJ', 'CONVERT_TO_BALANCE', null]];
  let added = 0;
  for (const [name, code, type, acc] of DEF) {
    if (await prisma.paymentMethod.findFirst({ where: { OR: [{ code }, { name: { equals: name, mode: 'insensitive' } }] } })) continue;
    await prisma.paymentMethod.create({ data: { name, code, type, ledgerAccountId: acc?.id || null } });
    added++;
  }
  return { added };
}

/** Making charges import: rows by name { branch?, category?, purity, product?, productCategory?, subBrand?, collection?, model?, wtFrom, wtTo, mcType, mcValue }. */
export async function importMaking(user, rows, commit) {
  if (!Array.isArray(rows) || !rows.length) bad('The file has no rows');
  if (rows.length > 2000) bad('At most 2,000 rows at a time');
  const [masters, branches, products, models] = await Promise.all([
    prisma.productMaster.findMany({ where: { type: { in: ['CATEGORY', 'PURITY', 'PRODUCT_CATEGORY', 'BRAND', 'COLLECTION'] } }, select: { id: true, type: true, name: true } }),
    prisma.branch.findMany({ select: { id: true, name: true } }), prisma.product.findMany({ select: { id: true, name: true } }), prisma.designModel.findMany({ select: { id: true, designCode: true } }),
  ]);
  const eq = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const find = (list, v, key = 'name') => list.find((x) => eq(x[key], v));
  const MT = { 'per gram': 'PER_GRAM', per_gram: 'PER_GRAM', pergram: 'PER_GRAM', percent: 'PERCENT', '%': 'PERCENT', fixed: 'FIXED', 'per piece': 'FIXED' };
  const results = []; let created = 0;
  for (const [i, r] of rows.entries()) {
    const row = i + 2;
    try {
      const pick = (col, type, label) => {
        if (blank(r[col]) || /^(any|all|global)$/i.test(String(r[col]).trim())) return null;
        const m = type === 'BRANCH' ? find(branches, r[col]) : type === 'PRODUCT' ? find(products, r[col]) : type === 'MODEL' ? find(models, r[col], 'designCode') : find(masters.filter((x) => x.type === type), r[col]);
        if (!m) bad(`${label} "${r[col]}" not found`);
        return m.id;
      };
      const body = { branchId: pick('branch', 'BRANCH', 'branch'), categoryId: pick('category', 'CATEGORY', 'category'), purityId: pick('purity', 'PURITY', 'purity'),
        productId: pick('product', 'PRODUCT', 'product'), productCategoryId: pick('productCategory', 'PRODUCT_CATEGORY', 'product category'), subBrandId: pick('subBrand', 'BRAND', 'sub brand'),
        collectionId: pick('collection', 'COLLECTION', 'collection'), modelId: pick('model', 'MODEL', 'model'), wtFrom: r.wtFrom, wtTo: r.wtTo,
        mcType: MT[String(r.mcType || '').trim().toLowerCase()] || String(r.mcType || '').trim().toUpperCase(), mcValue: r.mcValue };
      const data = await ENTITIES['making-charges'].clean(body);
      if (commit) { await prisma.makingChargeAgreement.create({ data: { ...data, createdById: user.id } }); created++; }
      results.push({ row, ok: true });
    } catch (e) {
      if (!e.statusCode) throw e;
      results.push({ row, ok: false, error: e.message });
    }
  }
  return { total: rows.length, valid: results.filter((x) => x.ok).length, created, errors: results.filter((x) => !x.ok) };
}

/** Best making charge agreement for a piece: most specific active match (Inventory SKU Price Check) */
export async function agreementFor(db, { branchId, purityId, grossMg, model }) {
  if (!purityId) return null;
  const rows = await db.makingChargeAgreement.findMany({ where: { purityId, isActive: true } });
  const fit = rows.filter((a) => grossMg >= mgOf(a.wtFrom) && grossMg <= mgOf(a.wtTo)
    && (!a.branchId || a.branchId === branchId) && (!a.categoryId || a.categoryId === model?.categoryId) && (!a.productId || (model?.productIds || []).includes(a.productId))
    && (!a.productCategoryId || a.productCategoryId === model?.productCategoryId) && (!a.subBrandId || a.subBrandId === model?.brandId)
    && (!a.collectionId || a.collectionId === model?.collectionId) && (!a.modelId || a.modelId === model?.id));
  const score = (a) => ['branchId', 'categoryId', 'productId', 'productCategoryId', 'subBrandId', 'collectionId', 'modelId'].filter((k) => a[k]).length;
  return fit.sort((a, b) => score(b) - score(a))[0] || null;
}
