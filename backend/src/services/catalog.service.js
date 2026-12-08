import prisma from '../utils/prisma.js';

/**
 * Sales catalog: active design models as product cards, for every logged-in role.
 * Read-only. Shows the selling price (MRP or piece rate) but never cost or making-charge settings.
 */

const NEW_DAYS = 30;          // "New" badge: added in the last 30 days
const BESTSELLER_SOLD = 3;    // "Bestseller" badge: at least 3 pieces sold
const SORTS = ['newest', 'price_asc', 'price_desc', 'popular', 'name'];
const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const ids = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 200);

// Price used on the card: MRP if set, otherwise the fixed piece rate
const priceOf = (m) => m.mrpRate ?? m.pieceRate ?? null;

function buildWhere(user, q) {
  const and = [{ isActive: true }];
  // Staff outside head office only see models their branch may sell (empty list = all branches)
  if (user.role !== 'ADMIN' && user.branchId) {
    and.push({ OR: [{ allowedBranchIds: { isEmpty: true } }, { allowedBranchIds: { has: user.branchId } }] });
  }
  const search = String(q.search || '').trim();
  if (search) {
    and.push({ OR: [
      { name: { contains: search, mode: 'insensitive' } }, { designCode: { contains: search, mode: 'insensitive' } },
      { vendorCode: { contains: search, mode: 'insensitive' } },
      { stockPieces: { some: { barcode: { equals: search, mode: 'insensitive' } } } },
    ] });
  }
  for (const key of ['categoryId', 'productCategoryId', 'subCategoryId', 'collectionId', 'brandId', 'genderId', 'purityId', 'metalColorId']) {
    if (q[key]) and.push({ [key]: String(q[key]) });
  }
  if (q.name) and.push({ name: { equals: String(q.name), mode: 'insensitive' } });
  if (q.sizeId) and.push({ sizeIds: { has: String(q.sizeId) } });
  if (q.ids !== undefined) and.push({ id: { in: ids(q.ids) } }); // favourites
  if (q.inStock === 'true') and.push({ stockPieces: { some: { status: 'IN_STOCK' } } });

  const pMin = num(q.priceMin), pMax = num(q.priceMax);
  if (pMin !== null || pMax !== null) {
    const range = { ...(pMin !== null && { gte: pMin }), ...(pMax !== null && { lte: pMax }) };
    and.push({ OR: [{ mrpRate: range }, { mrpRate: null, pieceRate: range }] });
  }
  // Weight: an in-stock piece in the range, or the model's own weight range overlaps it
  const wMin = num(q.weightMin), wMax = num(q.weightMax);
  if (wMin !== null || wMax !== null) {
    const range = { ...(wMin !== null && { gte: wMin }), ...(wMax !== null && { lte: wMax }) };
    and.push({ OR: [
      { stockPieces: { some: { status: 'IN_STOCK', grossWeight: range } } },
      { AND: [
        ...(wMax !== null ? [{ minWeight: { lte: wMax } }] : [{ minWeight: { not: null } }]),
        ...(wMin !== null ? [{ maxWeight: { gte: wMin } }] : []),
      ] },
    ] });
  }
  return { AND: and };
}

const CARD_SELECT = {
  id: true, name: true, designCode: true, thumb: true, mrpRate: true, pieceRate: true, taxType: true,
  minWeight: true, maxWeight: true, categoryId: true, productCategoryId: true, purityId: true, createdAt: true,
};

async function stockCounts(modelIds) {
  if (!modelIds.length) return new Map();
  const g = await prisma.stockPiece.groupBy({ by: ['modelId', 'status'], where: { modelId: { in: modelIds } }, _count: { _all: true } });
  const out = new Map();
  for (const r of g) {
    const s = out.get(r.modelId) || { inStock: 0, sold: 0 };
    if (r.status === 'IN_STOCK') s.inStock = r._count._all;
    if (r.status === 'SOLD') s.sold = r._count._all;
    out.set(r.modelId, s);
  }
  return out;
}

export function badgeFor(m, stock, now = Date.now()) {
  if (stock.sold >= BESTSELLER_SOLD) return 'BESTSELLER';
  if (now - new Date(m.createdAt).getTime() <= NEW_DAYS * 86400000) return 'NEW';
  if (stock.inStock > 0) return 'SHIPS_FAST';
  return null;
}

async function names(rows) {
  const want = new Set();
  rows.forEach((r) => [r.categoryId, r.productCategoryId, r.purityId].forEach((id) => id && want.add(id)));
  const list = want.size ? await prisma.productMaster.findMany({ where: { id: { in: [...want] } }, select: { id: true, name: true } }) : [];
  return new Map(list.map((x) => [x.id, x.name]));
}

function toCard(m, stock, nameOf) {
  return {
    id: m.id, name: m.name, designCode: m.designCode, thumb: m.thumb, price: priceOf(m), taxType: m.taxType,
    minWeight: m.minWeight, maxWeight: m.maxWeight,
    category: nameOf.get(m.categoryId) || null, productCategory: nameOf.get(m.productCategoryId) || null, purity: nameOf.get(m.purityId) || null,
    inStock: stock.inStock, badge: badgeFor(m, stock),
  };
}

export async function listCatalog(user, q = {}) {
  const take = Math.min(60, Math.max(1, +q.limit || 24));
  const page = Math.max(1, +q.page || 1);
  const sort = SORTS.includes(q.sort) ? q.sort : 'newest';
  const where = buildWhere(user, q);
  const total = await prisma.designModel.count({ where });

  let rows;
  if (sort === 'popular') {
    // Most sold first: rank every matching model by pieces sold, then take the page
    const all = await prisma.designModel.findMany({ where, select: { id: true, createdAt: true }, take: 5000 });
    const sold = await prisma.stockPiece.groupBy({ by: ['modelId'], where: { status: 'SOLD', modelId: { in: all.map((a) => a.id) } }, _count: { _all: true } });
    const soldBy = new Map(sold.map((s) => [s.modelId, s._count._all]));
    const pageIds = all.sort((a, b) => (soldBy.get(b.id) || 0) - (soldBy.get(a.id) || 0) || b.createdAt - a.createdAt)
      .slice((page - 1) * take, page * take).map((a) => a.id);
    const found = await prisma.designModel.findMany({ where: { id: { in: pageIds } }, select: CARD_SELECT });
    rows = pageIds.map((id) => found.find((f) => f.id === id)).filter(Boolean);
  } else {
    const orderBy = {
      newest: [{ createdAt: 'desc' }],
      name: [{ name: 'asc' }],
      price_asc: [{ mrpRate: { sort: 'asc', nulls: 'last' } }, { pieceRate: { sort: 'asc', nulls: 'last' } }],
      price_desc: [{ mrpRate: { sort: 'desc', nulls: 'last' } }, { pieceRate: { sort: 'desc', nulls: 'last' } }],
    }[sort];
    rows = await prisma.designModel.findMany({ where, select: CARD_SELECT, orderBy, skip: (page - 1) * take, take });
  }

  const [stock, nameOf] = await Promise.all([stockCounts(rows.map((r) => r.id)), names(rows)]);
  return {
    data: rows.map((m) => toCard(m, stock.get(m.id) || { inStock: 0, sold: 0 }, nameOf)),
    total, page, limit: take, pages: Math.ceil(total / take),
  };
}

/** Filter choices: categories (stock tabs), product categories, sizes, collections, brands, genders, model names */
export async function catalogFilters() {
  const masters = await prisma.productMaster.findMany({
    where: { isActive: true, type: { in: ['CATEGORY', 'PRODUCT_CATEGORY', 'SIZE', 'COLLECTION', 'BRAND', 'GENDER', 'PURITY'] } },
    select: { id: true, name: true, type: true, parentId: true }, orderBy: { name: 'asc' },
  });
  const of = (type, topOnly = false) => masters.filter((m) => m.type === type && (!topOnly || !m.parentId)).map(({ id, name }) => ({ id, name }));
  const modelNames = await prisma.designModel.findMany({ where: { isActive: true }, distinct: ['name'], select: { name: true }, orderBy: { name: 'asc' }, take: 1000 });
  return {
    categories: of('CATEGORY', true), productCategories: of('PRODUCT_CATEGORY'), sizes: of('SIZE'),
    collections: of('COLLECTION'), brands: of('BRAND'), genders: of('GENDER'), purities: of('PURITY'),
    names: modelNames.map((n) => n.name),
  };
}

/** One product for the detail view: images, specs and pieces in stock (barcode, weight, branch) */
export async function getCatalogItem(user, id) {
  const m = await prisma.designModel.findFirst({
    where: { AND: [{ id }, buildWhere(user, {})] },
    select: { ...CARD_SELECT, images: true, sizeText: true, sizeIds: true, stones: true, collectionId: true, brandId: true, genderId: true, metalColorId: true },
  });
  if (!m) throw { statusCode: 404, message: 'Product not found' };
  const pieces = await prisma.stockPiece.findMany({
    where: { modelId: id, status: 'IN_STOCK' }, select: { id: true, barcode: true, grossWeight: true, netWeight: true, branchId: true },
    orderBy: { createdAt: 'desc' }, take: 200,
  });
  const branchIds = [...new Set(pieces.map((p) => p.branchId).filter(Boolean))];
  const masterIds = [m.categoryId, m.productCategoryId, m.purityId, m.collectionId, m.brandId, m.genderId, m.metalColorId, ...(m.sizeIds || [])].filter(Boolean);
  const [branches, masters, stock] = await Promise.all([
    branchIds.length ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true } }) : [],
    masterIds.length ? prisma.productMaster.findMany({ where: { id: { in: masterIds } }, select: { id: true, name: true } }) : [],
    stockCounts([id]),
  ]);
  const b = new Map(branches.map((x) => [x.id, x.name]));
  const n = new Map(masters.map((x) => [x.id, x.name]));
  return {
    ...toCard(m, stock.get(id) || { inStock: 0, sold: 0 }, n),
    images: m.images?.length ? m.images : (m.thumb ? [m.thumb] : []),
    collection: n.get(m.collectionId) || null, brand: n.get(m.brandId) || null, gender: n.get(m.genderId) || null,
    metalColor: n.get(m.metalColorId) || null, sizes: (m.sizeIds || []).map((s) => n.get(s)).filter(Boolean), sizeText: m.sizeText,
    stones: Array.isArray(m.stones) ? m.stones.map((s) => ({ stone: s.stone, shape: s.shape, pieces: s.pieces, weight: s.weight })) : [],
    pieces: pieces.map((p) => ({ id: p.id, barcode: p.barcode, grossWeight: p.grossWeight, netWeight: p.netWeight, branch: p.branchId ? b.get(p.branchId) || '—' : '—' })),
  };
}
