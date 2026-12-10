import prisma from '../utils/prisma.js';
import { toMilli, milliToString } from './finance/money.js';

/**
 * Master → Organization: margin and discount masters.
 *  margins / stone-margins     margin added on branch transfers or online sales
 *  discounts / stone-discounts the highest discount % each role may give at billing
 *  promotions                  campaign % off making charge and stone value, for a scope and date range
 *  packages                    pieces whose making charge % falls in a band are billed at a target %
 * Empty scope fields mean "any". Billing does not exist yet; maxDiscount / activePromotions are the lookups it will use.
 */

const bad = (message) => { throw { statusCode: 400, message }; };
const notFound = (message) => { throw { statusCode: 404, message }; };
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const N = (d) => (d === null || d === undefined ? null : Number(d));
const ids = (a) => [...new Set(a.filter(Boolean))];
const pct = (v, label, { zero = true } = {}) => {
  const n = Number(v);
  if (blank(v) || !Number.isFinite(n) || n < 0 || n > 100 || (!zero && n === 0)) bad(`${label} must be ${zero ? '' : 'more than 0 and '}between 0 and 100`);
  return milliToString(Math.round(n * 1000));
};
const names = async (model, list, select = { id: true, name: true }) => {
  const u = ids(list);
  return new Map(u.length ? (await prisma[model].findMany({ where: { id: { in: u } }, select })).map((x) => [x.id, x]) : []);
};
const nameOf = (m, id) => (id ? m.get(id)?.name || '—' : null);

async function exists(model, id, label, where = {}) {
  if (!id) return null;
  if (!(await prisma[model].count({ where: { id, ...where } }))) bad(`${label} not found`);
  return id;
}
const branch = (id, label = 'Branch') => exists('branch', id, label);
const master = (id, type, label) => exists('productMaster', id, label, { type });
const stoneType = (id) => exists('stoneAttribute', id, 'Stone type', { kind: 'TYPE' });
async function product(id, categoryId) {
  if (!id) return null;
  const p = await prisma.product.findUnique({ where: { id }, select: { categoryId: true } });
  if (!p) bad('Product not found');
  if (categoryId && p.categoryId !== categoryId) bad('That product is not in the selected category');
  return id;
}
async function stone(id, typeId) {
  if (!id) return null;
  const s = await prisma.stone.findUnique({ where: { id }, select: { typeId: true } });
  if (!s) bad('Stone not found');
  if (typeId && s.typeId !== typeId) bad('That stone is not of the selected stone type');
  return id;
}
/** Two rules may not share the same scope; the user edits the existing one instead */
async function unique(model, scope, id, what) {
  const dup = await prisma[model].findFirst({ where: { ...scope, ...(id && { NOT: { id } }) } });
  if (dup) bad(`A ${what} for this scope already exists; edit it instead`);
}

export const MARGIN_TYPES = ['TRANSFER', 'ONLINE'];
export const ROLES = ['ADMIN', 'MANAGER', 'SALES'];
export const SCOPES = ['ALL', 'CATEGORY', 'PURITY', 'PRODUCT', 'COLLECTION', 'DESIGN', 'BARCODE'];
const SCOPE_MASTER = { CATEGORY: 'CATEGORY', PURITY: 'PURITY', COLLECTION: 'COLLECTION' };

/** Margin value: a % (0–100) or a rupee amount per piece / gram / carat, kept to 3 decimals */
function marginValue(method, v) {
  const n = Number(v);
  if (blank(v) || !Number.isFinite(n) || n <= 0) bad('Enter the margin value');
  if (method === 'PERCENT' && n > 100) bad('Margin % must be at most 100');
  if (n > 1e9) bad('Margin value is too large');
  return milliToString(Math.round(n * 1000));
}
async function marginBranches(b) {
  if (!MARGIN_TYPES.includes(b.type)) bad('Choose transfer or online');
  const fromBranchId = await branch(b.fromBranchId, 'From branch');
  // Online margins apply to the selling branch only
  const toBranchId = b.type === 'ONLINE' ? null : await branch(b.toBranchId, 'To branch');
  if (fromBranchId && fromBranchId === toBranchId) bad('From and To branch must be different');
  return { type: b.type, fromBranchId, toBranchId };
}

const ENTITIES = {
  margins: {
    model: 'marginRule', page: 'org-margin', orderBy: [{ createdAt: 'desc' }],
    where: (q) => ({ ...(q.type && { type: q.type }), ...(q.branchId && { OR: [{ fromBranchId: q.branchId }, { toBranchId: q.branchId }] }), ...(q.categoryId && { categoryId: q.categoryId }),
      ...(q.status && { isActive: q.status === 'ACTIVE' }) }),
    async search(s) {
      const like = { contains: s, mode: 'insensitive' };
      const [b, c] = await Promise.all([prisma.branch.findMany({ where: { name: like }, select: { id: true } }), prisma.productMaster.findMany({ where: { type: 'CATEGORY', name: like }, select: { id: true } })]);
      const bi = b.map((x) => x.id);
      return { OR: [{ fromBranchId: { in: bi } }, { toBranchId: { in: bi } }, { categoryId: { in: c.map((x) => x.id) } }] };
    },
    async clean(b, id) {
      if (!['METAL', 'MAKING'].includes(b.calcOn)) bad('Choose metal value or making charge');
      if (!['PERCENT', 'PER_PIECE', 'PER_GRAM'].includes(b.method)) bad('Choose percentage, per piece or per gram');
      const data = { ...(await marginBranches(b)), categoryId: await master(b.categoryId, 'CATEGORY', 'Category'), calcOn: b.calcOn, method: b.method,
        value: marginValue(b.method, b.value), isActive: b.isActive !== false };
      await unique('marginRule', { type: data.type, fromBranchId: data.fromBranchId, toBranchId: data.toBranchId, categoryId: data.categoryId, calcOn: data.calcOn }, id, 'margin');
      return data;
    },
    async out(rows) {
      const [bm, mm] = await Promise.all([names('branch', rows.flatMap((r) => [r.fromBranchId, r.toBranchId])), names('productMaster', rows.map((r) => r.categoryId))]);
      return rows.map((r) => ({ id: r.id, type: r.type, fromBranchId: r.fromBranchId, fromBranch: nameOf(bm, r.fromBranchId), toBranchId: r.toBranchId, toBranch: nameOf(bm, r.toBranchId),
        categoryId: r.categoryId, category: nameOf(mm, r.categoryId), calcOn: r.calcOn, method: r.method, value: N(r.value), isActive: r.isActive }));
    },
    summary: async () => counts('marginRule', { transfer: { type: 'TRANSFER' }, online: { type: 'ONLINE' } }),
  },

  'stone-margins': {
    model: 'stoneMarginRule', page: 'org-stone-margin', orderBy: [{ createdAt: 'desc' }],
    where: (q) => ({ ...(q.type && { type: q.type }), ...(q.branchId && { OR: [{ fromBranchId: q.branchId }, { toBranchId: q.branchId }] }), ...(q.stoneTypeId && { stoneTypeId: q.stoneTypeId }),
      ...(q.status && { isActive: q.status === 'ACTIVE' }) }),
    async search(s) {
      const like = { contains: s, mode: 'insensitive' };
      const [b, st, ty] = await Promise.all([prisma.branch.findMany({ where: { name: like }, select: { id: true } }), prisma.stone.findMany({ where: { name: like }, select: { id: true }, take: 200 }),
        prisma.stoneAttribute.findMany({ where: { kind: 'TYPE', name: like }, select: { id: true } })]);
      const bi = b.map((x) => x.id);
      return { OR: [{ fromBranchId: { in: bi } }, { toBranchId: { in: bi } }, { stoneId: { in: st.map((x) => x.id) } }, { stoneTypeId: { in: ty.map((x) => x.id) } }] };
    },
    async clean(b, id) {
      if (!['PERCENT', 'PER_PIECE', 'PER_CARAT'].includes(b.method)) bad('Choose percentage, per piece or per carat');
      const stoneTypeId = await stoneType(b.stoneTypeId);
      const data = { ...(await marginBranches(b)), stoneTypeId, stoneId: await stone(b.stoneId, stoneTypeId), method: b.method, value: marginValue(b.method, b.value), isActive: b.isActive !== false };
      await unique('stoneMarginRule', { type: data.type, fromBranchId: data.fromBranchId, toBranchId: data.toBranchId, stoneTypeId: data.stoneTypeId, stoneId: data.stoneId }, id, 'stone margin');
      return data;
    },
    async out(rows) {
      const [bm, sm, tm] = await Promise.all([names('branch', rows.flatMap((r) => [r.fromBranchId, r.toBranchId])), names('stone', rows.map((r) => r.stoneId)), names('stoneAttribute', rows.map((r) => r.stoneTypeId))]);
      return rows.map((r) => ({ id: r.id, type: r.type, fromBranchId: r.fromBranchId, fromBranch: nameOf(bm, r.fromBranchId), toBranchId: r.toBranchId, toBranch: nameOf(bm, r.toBranchId),
        stoneTypeId: r.stoneTypeId, stoneType: nameOf(tm, r.stoneTypeId), stoneId: r.stoneId, stone: nameOf(sm, r.stoneId), method: r.method, value: N(r.value), isActive: r.isActive }));
    },
    summary: async () => counts('stoneMarginRule', { transfer: { type: 'TRANSFER' }, online: { type: 'ONLINE' } }),
  },

  discounts: {
    model: 'discountLimit', page: 'org-discount', orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
    where: (q) => ({ ...(q.role && { role: q.role }), ...(q.branchId && { branchId: q.branchId === 'ALL' ? null : q.branchId }), ...(q.categoryId && { categoryId: q.categoryId }),
      ...(q.status && { isActive: q.status === 'ACTIVE' }) }),
    async search(s) {
      const like = { contains: s, mode: 'insensitive' };
      const [b, c, p] = await Promise.all([prisma.branch.findMany({ where: { name: like }, select: { id: true } }), prisma.productMaster.findMany({ where: { type: 'CATEGORY', name: like }, select: { id: true } }),
        prisma.product.findMany({ where: { name: like }, select: { id: true }, take: 200 })]);
      return { OR: [{ branchId: { in: b.map((x) => x.id) } }, { categoryId: { in: c.map((x) => x.id) } }, { productId: { in: p.map((x) => x.id) } }, ...ROLES.filter((r) => r.includes(s.toUpperCase())).map((role) => ({ role }))] };
    },
    async clean(b, id) {
      if (!ROLES.includes(b.role)) bad('Choose the role');
      const categoryId = await master(b.categoryId, 'CATEGORY', 'Category');
      const data = { role: b.role, branchId: await branch(b.branchId), categoryId, productId: await product(b.productId, categoryId), maxPct: pct(b.maxPct, 'Maximum discount %'), isActive: b.isActive !== false };
      await unique('discountLimit', { role: data.role, branchId: data.branchId, categoryId: data.categoryId, productId: data.productId }, id, 'discount limit');
      return data;
    },
    async out(rows) {
      const [bm, mm, pm] = await Promise.all([names('branch', rows.map((r) => r.branchId)), names('productMaster', rows.map((r) => r.categoryId)), names('product', rows.map((r) => r.productId))]);
      return rows.map((r) => ({ id: r.id, role: r.role, branchId: r.branchId, branch: nameOf(bm, r.branchId), categoryId: r.categoryId, category: nameOf(mm, r.categoryId),
        productId: r.productId, product: nameOf(pm, r.productId), maxPct: N(r.maxPct), isActive: r.isActive }));
    },
    summary: async () => counts('discountLimit', Object.fromEntries(ROLES.map((role) => [role.toLowerCase(), { role }]))),
  },

  'stone-discounts': {
    model: 'stoneDiscountLimit', page: 'org-stone-discount', orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
    where: (q) => ({ ...(q.role && { role: q.role }), ...(q.branchId && { branchId: q.branchId === 'ALL' ? null : q.branchId }), ...(q.stoneTypeId && { stoneTypeId: q.stoneTypeId }),
      ...(q.status && { isActive: q.status === 'ACTIVE' }) }),
    async search(s) {
      const like = { contains: s, mode: 'insensitive' };
      const [b, st, ty] = await Promise.all([prisma.branch.findMany({ where: { name: like }, select: { id: true } }), prisma.stone.findMany({ where: { name: like }, select: { id: true }, take: 200 }),
        prisma.stoneAttribute.findMany({ where: { kind: 'TYPE', name: like }, select: { id: true } })]);
      return { OR: [{ branchId: { in: b.map((x) => x.id) } }, { stoneId: { in: st.map((x) => x.id) } }, { stoneTypeId: { in: ty.map((x) => x.id) } }, ...ROLES.filter((r) => r.includes(s.toUpperCase())).map((role) => ({ role }))] };
    },
    async clean(b, id) {
      if (!ROLES.includes(b.role)) bad('Choose the role');
      const stoneTypeId = await stoneType(b.stoneTypeId);
      const data = { role: b.role, branchId: await branch(b.branchId), stoneTypeId, stoneId: await stone(b.stoneId, stoneTypeId), maxPct: pct(b.maxPct, 'Maximum discount %'), isActive: b.isActive !== false };
      await unique('stoneDiscountLimit', { role: data.role, branchId: data.branchId, stoneTypeId: data.stoneTypeId, stoneId: data.stoneId }, id, 'stone discount limit');
      return data;
    },
    async out(rows) {
      const [bm, sm, tm] = await Promise.all([names('branch', rows.map((r) => r.branchId)), names('stone', rows.map((r) => r.stoneId)), names('stoneAttribute', rows.map((r) => r.stoneTypeId))]);
      return rows.map((r) => ({ id: r.id, role: r.role, branchId: r.branchId, branch: nameOf(bm, r.branchId), stoneTypeId: r.stoneTypeId, stoneType: nameOf(tm, r.stoneTypeId),
        stoneId: r.stoneId, stone: nameOf(sm, r.stoneId), maxPct: N(r.maxPct), isActive: r.isActive }));
    },
    summary: async () => counts('stoneDiscountLimit', Object.fromEntries(ROLES.map((role) => [role.toLowerCase(), { role }]))),
  },

  promotions: {
    model: 'promoDiscount', page: 'org-promo', orderBy: [{ startDate: 'desc' }],
    where(q) {
      const now = new Date();
      const st = { LIVE: { isActive: true, startDate: { lte: now }, endDate: { gte: now } }, SCHEDULED: { isActive: true, startDate: { gt: now } }, EXPIRED: { endDate: { lt: now } }, DISABLED: { isActive: false } };
      return { ...(q.scopeType && { scopeType: q.scopeType }), ...(q.branchId && { branchId: q.branchId === 'ALL' ? null : q.branchId }), ...(st[q.status] || {}) };
    },
    search: (s) => ({ OR: [{ name: { contains: s, mode: 'insensitive' } }, { code: { contains: s.toUpperCase() } }] }),
    async clean(b, id) {
      const code = text(b.code, 20)?.toUpperCase().replace(/\s+/g, '_');
      if (!code || !/^[A-Z0-9_-]+$/.test(code)) bad('Promotion code: letters, numbers, - and _ only');
      const name = text(b.name, 120);
      if (!name) bad('Enter the promotion name');
      if (await prisma.promoDiscount.findFirst({ where: { code, ...(id && { NOT: { id } }) } })) bad(`Promotion code ${code} is already used`);
      if (!SCOPES.includes(b.scopeType)) bad('Choose what the promotion applies to');
      const scopeIds = await promoScope(b.scopeType, b.scopeIds);
      const day = (v, label) => { const d = new Date(`${String(v || '').slice(0, 10)}T00:00:00.000Z`); if (Number.isNaN(d.getTime())) bad(`Enter the ${label}`); return d; };
      const startDate = day(b.startDate, 'start date');
      const endDate = new Date(day(b.endDate, 'end date').getTime() + 86399999); // the whole last day
      if (endDate < startDate) bad('End date must be on or after the start date');
      let wtFrom = null, wtTo = null;
      if (!blank(b.wtFrom) || !blank(b.wtTo)) {
        const f = blank(b.wtFrom) ? 0 : toMilli(b.wtFrom, 'Weight from'), t = toMilli(b.wtTo, 'Weight to');
        if (t <= f) bad('Weight To must be more than Weight From');
        wtFrom = milliToString(f); wtTo = milliToString(t);
      }
      const mcPct = pct(b.mcPct ?? 0, 'Making charge discount %'), stonePct = pct(b.stonePct ?? 0, 'Stone discount %');
      if (Number(mcPct) === 0 && Number(stonePct) === 0) bad('Give a making charge or stone discount');
      return { code, name, branchId: await branch(b.branchId), scopeType: b.scopeType, scopeIds, wtFrom, wtTo, mcPct, stonePct, startDate, endDate, isActive: b.isActive !== false };
    },
    create: (user, data) => prisma.promoDiscount.create({ data: { ...data, createdById: user?.id || null } }),
    async out(rows) {
      const bm = await names('branch', rows.map((r) => r.branchId));
      const all = rows.flatMap((r) => (r.scopeType === 'BARCODE' ? [] : r.scopeIds || []));
      const [mm, pm, dm] = await Promise.all([names('productMaster', all), names('product', all), names('designModel', all, { id: true, name: true, designCode: true })]);
      const now = new Date();
      return rows.map((r) => {
        const list = r.scopeIds || [];
        const labels = r.scopeType === 'BARCODE' ? list : list.map((x) => mm.get(x)?.name || pm.get(x)?.name || (dm.get(x) ? `${dm.get(x).designCode}` : '—'));
        const status = !r.isActive ? 'DISABLED' : r.endDate < now ? 'EXPIRED' : r.startDate > now ? 'SCHEDULED' : 'LIVE';
        return { id: r.id, code: r.code, name: r.name, branchId: r.branchId, branch: nameOf(bm, r.branchId), scopeType: r.scopeType, scopeIds: list, scope: labels,
          wtFrom: N(r.wtFrom), wtTo: N(r.wtTo), mcPct: N(r.mcPct), stonePct: N(r.stonePct), startDate: r.startDate.toISOString().slice(0, 10), endDate: r.endDate.toISOString().slice(0, 10), status, isActive: r.isActive };
      });
    },
    async summary() {
      const now = new Date();
      const [total, live, scheduled, expired] = await Promise.all([prisma.promoDiscount.count(), prisma.promoDiscount.count({ where: { isActive: true, startDate: { lte: now }, endDate: { gte: now } } }),
        prisma.promoDiscount.count({ where: { isActive: true, startDate: { gt: now } } }), prisma.promoDiscount.count({ where: { endDate: { lt: now } } })]);
      return { total, live, scheduled, expired };
    },
  },

  packages: {
    model: 'packageDiscount', page: 'org-package', orderBy: [{ createdAt: 'desc' }],
    where: (q) => ({ ...(q.branchId && { branchId: q.branchId === 'ALL' ? null : q.branchId }), ...(q.categoryId && { categoryId: q.categoryId }), ...(q.status && { isActive: q.status === 'ACTIVE' }) }),
    search: (s) => ({ name: { contains: s, mode: 'insensitive' } }),
    async clean(b, id) {
      const name = text(b.name, 120);
      if (!name) bad('Enter the package name');
      const categoryId = await master(b.categoryId, 'CATEGORY', 'Category');
      const data = { name, branchId: await branch(b.branchId), categoryId, purityId: await master(b.purityId, 'PURITY', 'Purity'), productId: await product(b.productId, categoryId),
        collectionId: await master(b.collectionId, 'COLLECTION', 'Collection'), mcFrom: pct(b.mcFrom, 'MC from %'), mcTo: pct(b.mcTo, 'MC to %'), targetMc: pct(b.targetMc, 'Target MC %'), isActive: b.isActive !== false };
      const from = Number(data.mcFrom), to = Number(data.mcTo), target = Number(data.targetMc);
      if (to <= from) bad('MC To % must be more than MC From %');
      if (target >= to) bad('Target MC % must be below MC To %; a package lowers the making charge');
      // Bands of the same scope may not overlap, or a piece would match two packages
      if (data.isActive) {
        const scope = Object.fromEntries(['branchId', 'categoryId', 'purityId', 'productId', 'collectionId'].map((k) => [k, data[k]]));
        const clash = (await prisma.packageDiscount.findMany({ where: { ...scope, isActive: true, ...(id && { NOT: { id } }) } })).find((p) => from < Number(p.mcTo) && to > Number(p.mcFrom));
        if (clash) bad(`This MC band overlaps "${clash.name}" (${Number(clash.mcFrom)}–${Number(clash.mcTo)}%) for the same scope`);
      }
      return data;
    },
    async out(rows) {
      const [bm, mm, pm] = await Promise.all([names('branch', rows.map((r) => r.branchId)), names('productMaster', rows.flatMap((r) => [r.categoryId, r.purityId, r.collectionId])), names('product', rows.map((r) => r.productId))]);
      return rows.map((r) => ({ id: r.id, name: r.name, branchId: r.branchId, branch: nameOf(bm, r.branchId), categoryId: r.categoryId, category: nameOf(mm, r.categoryId), purityId: r.purityId, purity: nameOf(mm, r.purityId),
        productId: r.productId, product: nameOf(pm, r.productId), collectionId: r.collectionId, collection: nameOf(mm, r.collectionId), mcFrom: N(r.mcFrom), mcTo: N(r.mcTo), targetMc: N(r.targetMc), isActive: r.isActive }));
    },
    summary: async () => counts('packageDiscount', {}),
  },
};

async function counts(model, groups) {
  const keys = Object.keys(groups);
  const [total, active, ...rest] = await Promise.all([prisma[model].count(), prisma[model].count({ where: { isActive: true } }), ...keys.map((k) => prisma[model].count({ where: groups[k] }))]);
  return { total, active, inactive: total - active, ...Object.fromEntries(keys.map((k, i) => [k, rest[i]])) };
}

/** Promotion scope: master ids of the right type, product / design ids, or up to 500 barcodes */
async function promoScope(type, list) {
  if (type === 'ALL') return [];
  const raw = Array.isArray(list) ? list : String(list || '').split(/[\s,]+/);
  const vals = ids(raw.map((x) => String(x).trim()).filter(Boolean));
  if (!vals.length) bad('Choose at least one item for the promotion scope');
  if (vals.length > 500) bad('At most 500 items in a promotion scope');
  if (type === 'BARCODE') {
    const up = vals.map((v) => v.toUpperCase());
    const found = new Set((await prisma.stockPiece.findMany({ where: { barcode: { in: up } }, select: { barcode: true } })).map((p) => p.barcode));
    const missing = up.filter((v) => !found.has(v));
    if (missing.length) bad(`Barcode${missing.length > 1 ? 's' : ''} not found: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}`);
    return up;
  }
  const n = type === 'PRODUCT' ? await prisma.product.count({ where: { id: { in: vals } } })
    : type === 'DESIGN' ? await prisma.designModel.count({ where: { id: { in: vals } } })
      : await prisma.productMaster.count({ where: { id: { in: vals }, type: SCOPE_MASTER[type] } });
  if (n !== vals.length) bad(`Some ${type.toLowerCase()} entries in the scope were not found`);
  return vals;
}

// ── Lookups for billing ──────────────────────────────────

/** Highest discount % a role may give: the most specific active rule wins (product > category > branch > any) */
export async function maxDiscount(role, { branchId = null, categoryId = null, productId = null } = {}) {
  const rules = await prisma.discountLimit.findMany({ where: { role, isActive: true } });
  const fits = (r, k, v) => r[k] === null || r[k] === v;
  const score = (r) => (r.productId ? 4 : 0) + (r.categoryId ? 2 : 0) + (r.branchId ? 1 : 0);
  const best = rules.filter((r) => fits(r, 'branchId', branchId) && fits(r, 'categoryId', categoryId) && fits(r, 'productId', productId)).sort((a, b) => score(b) - score(a))[0];
  return best ? Number(best.maxPct) : 0;
}

/** Highest stone discount % for a role: a branch rule beats an any-branch rule; stone-specific rules are not used here */
export async function maxStoneDiscount(role, { branchId = null } = {}) {
  const rules = await prisma.stoneDiscountLimit.findMany({ where: { role, isActive: true, stoneTypeId: null, stoneId: null } });
  const best = rules.filter((r) => r.branchId === null || r.branchId === branchId).sort((a, b) => (b.branchId ? 1 : 0) - (a.branchId ? 1 : 0))[0];
  return best ? Number(best.maxPct) : 0;
}

// ── Shared list / get / create / update / remove ─────────

export const pageOf = (entity) => ENTITIES[entity]?.page;
const cfgOf = (entity) => ENTITIES[entity] || notFound(`Unknown master: ${entity}`);

export async function list(entity, q = {}) {
  const cfg = cfgOf(entity);
  const take = Math.min(100, Math.max(1, +q.limit || 50));
  const page = Math.max(1, +q.page || 1);
  const s = text(q.search, 60);
  const and = [cfg.where(q), ...(s ? [await cfg.search(s)] : [])].filter((x) => Object.keys(x).length);
  const where = and.length ? { AND: and } : {};
  const [total, rows, summary] = await Promise.all([
    prisma[cfg.model].count({ where }),
    prisma[cfg.model].findMany({ where, orderBy: cfg.orderBy, skip: (page - 1) * take, take }),
    cfg.summary(),
  ]);
  return { data: await cfg.out(rows), total, page, pages: Math.max(1, Math.ceil(total / take)), summary };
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
  if (!(await prisma[cfg.model].findUnique({ where: { id } }))) notFound('Not found');
  const data = await cfg.clean(b || {}, id);
  await prisma[cfg.model].update({ where: { id }, data });
  return get(entity, id);
}
// Nothing references these rules yet (no billing), so they can be deleted
export async function remove(entity, id) {
  const cfg = cfgOf(entity);
  if (!(await prisma[cfg.model].findUnique({ where: { id } }))) notFound('Not found');
  await prisma[cfg.model].delete({ where: { id } });
  return { deleted: true };
}
/** Enable / disable without opening the form */
export async function setActive(entity, id, isActive) {
  const cfg = cfgOf(entity);
  if (!(await prisma[cfg.model].findUnique({ where: { id } }))) notFound('Not found');
  // Turning a rule back on runs the same checks as saving it (overlapping bands, used codes)
  if (isActive) await cfg.clean({ ...(await get(entity, id)), isActive: true }, id);
  await prisma[cfg.model].update({ where: { id }, data: { isActive: !!isActive } });
  return get(entity, id);
}
