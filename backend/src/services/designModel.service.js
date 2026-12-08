import prisma from '../utils/prisma.js';

const bad = (message) => { throw { statusCode: 400, message }; };

// Form field → ProductMaster type it must point at
const CLASSIFICATION = {
  categoryId:        'CATEGORY',
  productCategoryId: 'PRODUCT_CATEGORY',
  subCategoryId:     'SUB_CATEGORY',
  brandId:           'BRAND',
  genderId:          'GENDER',
  collectionId:      'COLLECTION',
  subCollectionId:   'SUB_COLLECTION',
  workstyleId:       'WORKSTYLE',
  articleId:         'ARTICLE',
  formId:            'FORM',
  metalColorId:      'METAL_COLOR',
  purityId:          'PURITY',
  supplierId:        'SUPPLIER',
};
const MC_MODES  = ['MANUAL', 'TOUCH_WISE'];
const TAX_TYPES = ['INCLUSIVE', 'EXCLUSIVE'];
const MAX_IMAGES = 3;
const MAX_IMAGE_CHARS = 700 * 1024;  // one resized image as a data URL
const MAX_THUMB_CHARS = 80 * 1024;
const MAX_STONES = 50;
const IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// Everything except the full-size images (kept out of lists to keep them light)
const LIST_SELECT = Object.fromEntries([
  'id', 'name', 'designCode', 'vendorCode', ...Object.keys(CLASSIFICATION), 'productIds',
  'mcMode', 'mcPercent', 'mcPerGram', 'pieceRate', 'mrpRate', 'taxType',
  'minWeight', 'maxWeight', 'sizeText', 'sizeIds', 'ownerBranchId', 'allowedBranchIds', 'stones',
  'thumb', 'isActive', 'createdAt', 'updatedAt',
].map((k) => [k, true]));

// ── Queries ──────────────────────────────────────────────

function buildWhere(q) {
  const and = [];
  const search = (q.search || '').trim();
  if (search) {
    and.push({ OR: [
      { name:       { contains: search, mode: 'insensitive' } },
      { designCode: { contains: search, mode: 'insensitive' } },
      { vendorCode: { contains: search, mode: 'insensitive' } },
    ] });
  }
  for (const key of Object.keys(CLASSIFICATION)) if (q[key]) and.push({ [key]: q[key] });
  if (q.productId) and.push({ productIds: { has: q.productId } });
  if (q.status === 'active')   and.push({ isActive: true });
  if (q.status === 'inactive') and.push({ isActive: false });
  return and.length ? { AND: and } : {};
}

// Adds { id, name } objects for every referenced master, product and branch
async function withNames(rows) {
  const masterIds = new Set(), productIds = new Set(), branchIds = new Set();
  for (const r of rows) {
    for (const k of Object.keys(CLASSIFICATION)) if (r[k]) masterIds.add(r[k]);
    (r.sizeIds || []).forEach((id) => masterIds.add(id));
    (r.productIds || []).forEach((id) => productIds.add(id));
    if (r.ownerBranchId) branchIds.add(r.ownerBranchId);
    (r.allowedBranchIds || []).forEach((id) => branchIds.add(id));
  }
  const [masters, products, branches] = await Promise.all([
    masterIds.size ? prisma.productMaster.findMany({ where: { id: { in: [...masterIds] } }, select: { id: true, name: true } }) : [],
    productIds.size ? prisma.product.findMany({ where: { id: { in: [...productIds] } }, select: { id: true, name: true, code: true } }) : [],
    branchIds.size ? prisma.branch.findMany({ where: { id: { in: [...branchIds] } }, select: { id: true, name: true } }) : [],
  ]);
  const m = new Map(masters.map((x) => [x.id, x]));
  const p = new Map(products.map((x) => [x.id, x]));
  const b = new Map(branches.map((x) => [x.id, x]));
  return rows.map((r) => {
    const out = { ...r };
    for (const k of Object.keys(CLASSIFICATION)) out[k.replace(/Id$/, '')] = r[k] ? m.get(r[k]) || null : null;
    out.sizes = (r.sizeIds || []).map((id) => m.get(id)).filter(Boolean);
    out.products = (r.productIds || []).map((id) => p.get(id)).filter(Boolean);
    out.ownerBranch = r.ownerBranchId ? b.get(r.ownerBranchId) || null : null;
    out.allowedBranches = (r.allowedBranchIds || []).map((id) => b.get(id)).filter(Boolean);
    return out;
  });
}

export async function listModels(q) {
  const take = Math.min(100, Math.max(1, +q.limit || 20));
  const page = Math.max(1, +q.page || 1);
  const where = buildWhere(q);
  const [rows, total, active] = await Promise.all([
    prisma.designModel.findMany({ where, select: LIST_SELECT, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.designModel.count({ where }),
    prisma.designModel.count({ where: { AND: [where, { isActive: true }] } }),
  ]);
  return { data: await withNames(rows), total, active, page, limit: take, pages: Math.ceil(total / take) };
}

export async function getModel(id) {
  const row = await prisma.designModel.findUnique({ where: { id }, select: { ...LIST_SELECT, images: true } });
  if (!row) throw { statusCode: 404, message: 'Model not found' };
  return (await withNames([row]))[0];
}

export async function createModel(user, body) {
  const data = await validate(body, null);
  if (!data.designCode) data.designCode = await newDesignCode(data);
  const row = await prisma.designModel.create({ data: { ...data, createdById: user.id }, select: LIST_SELECT });
  return (await withNames([row]))[0];
}

export async function updateModel(id, body) {
  const existing = await prisma.designModel.findUnique({ where: { id }, select: { id: true, designCode: true } });
  if (!existing) throw { statusCode: 404, message: 'Model not found' };
  const data = await validate(body, existing);
  if (!data.designCode) data.designCode = existing.designCode; // clearing the box keeps the old code
  const row = await prisma.designModel.update({ where: { id }, data, select: LIST_SELECT });
  return (await withNames([row]))[0];
}

export async function setModelActive(id, isActive) {
  const existing = await prisma.designModel.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw { statusCode: 404, message: 'Model not found' };
  return prisma.designModel.update({ where: { id }, data: { isActive: !!isActive }, select: { id: true, isActive: true } });
}

export async function deleteModel(id) {
  const existing = await prisma.designModel.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw { statusCode: 404, message: 'Model not found' };
  await prisma.designModel.delete({ where: { id } });
  return { deleted: true };
}

// CSV of every model matching the filters (no images)
export async function exportModelsCsv(q) {
  const rows = await withNames(await prisma.designModel.findMany({
    where: buildWhere(q), select: LIST_SELECT, orderBy: { createdAt: 'desc' }, take: 10000,
  }));
  const cols = [
    ['Design Code', (r) => r.designCode], ['Model Name', (r) => r.name], ['Vendor Code', (r) => r.vendorCode],
    ['Category', (r) => r.category?.name], ['Product Category', (r) => r.productCategory?.name],
    ['Sub-Category', (r) => r.subCategory?.name], ['Brand', (r) => r.brand?.name], ['Gender', (r) => r.gender?.name],
    ['Collection', (r) => r.collection?.name], ['Sub Collection', (r) => r.subCollection?.name],
    ['Workstyle', (r) => r.workstyle?.name], ['Article', (r) => r.article?.name], ['Form', (r) => r.form?.name],
    ['Metal Color', (r) => r.metalColor?.name], ['Gold Carat', (r) => r.purity?.name], ['Supplier', (r) => r.supplier?.name],
    ['Linked Products', (r) => r.products.map((p) => p.name).join('; ')],
    ['MC Mode', (r) => r.mcMode], ['MC %', (r) => r.mcPercent], ['MC per Gram', (r) => r.mcPerGram],
    ['Piece Rate', (r) => r.pieceRate], ['MRP Rate', (r) => r.mrpRate], ['Tax Type', (r) => r.taxType],
    ['Min Weight (g)', (r) => r.minWeight], ['Max Weight (g)', (r) => r.maxWeight], ['Size', (r) => r.sizeText],
    ['Linked Sizes', (r) => r.sizes.map((s) => s.name).join('; ')], ['Owner Branch', (r) => r.ownerBranch?.name],
    ['Allowed Branches', (r) => r.allowedBranches.map((b) => b.name).join('; ')],
    ['Stones', (r) => (Array.isArray(r.stones) ? r.stones.length : 0)], ['Status', (r) => (r.isActive ? 'Active' : 'Inactive')],
  ];
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;                      // stop spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(([h]) => h).join(','), ...rows.map((r) => cols.map(([, f]) => cell(f(r))).join(','))].join('\r\n');
}

// ── Validation ───────────────────────────────────────────

const text = (v, max, label) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (s.length > max) bad(`${label} must be at most ${max} characters`);
  return s || null;
};
const num = (v, label, { min = 0, max = 1e9 } = {}) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) bad(`${label} must be a number`);
  if (n < min) bad(`${label} cannot be less than ${min}`);
  if (n > max) bad(`${label} cannot be more than ${max}`);
  return n;
};
const idList = (v, label, max = 200) => {
  if (v === undefined || v === null || v === '') return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x)) bad(`${label} must be a list`);
  if (v.length > max) bad(`Too many ${label.toLowerCase()}`);
  return [...new Set(v)];
};

async function validate(b, existing) {
  const name = text(b.name, 120, 'Model name');
  if (!name) bad('Model name is required');

  const designCode = text(b.designCode, 30, 'Design code')?.toUpperCase() || null;
  if (designCode) {
    if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(designCode)) bad('Design code can only use letters, numbers, - and _');
    const dup = await prisma.designModel.findUnique({ where: { designCode }, select: { id: true } });
    if (dup && dup.id !== existing?.id) bad(`Design code ${designCode} is already used`);
  }

  // Classification: each id must be a master of the right type
  const data = { name, designCode, vendorCode: text(b.vendorCode, 50, 'Vendor code') };
  const ids = Object.fromEntries(Object.keys(CLASSIFICATION).map((k) => [k, b[k] || null]));
  if (!ids.categoryId) bad('Category is required');
  const wanted = Object.entries(ids).filter(([, id]) => id);
  const found = await prisma.productMaster.findMany({
    where: { id: { in: wanted.map(([, id]) => id) } }, select: { id: true, type: true, parentId: true },
  });
  const byId = new Map(found.map((m) => [m.id, m]));
  for (const [k, id] of wanted) {
    if (byId.get(id)?.type !== CLASSIFICATION[k]) bad(`Selected ${labelOf(k)} was not found`);
  }
  // Sub-category / sub collection must belong to the chosen parent
  if (ids.subCategoryId && byId.get(ids.subCategoryId).parentId && byId.get(ids.subCategoryId).parentId !== ids.categoryId) {
    bad('Sub-category does not belong to the selected category');
  }
  if (ids.subCollectionId && byId.get(ids.subCollectionId).parentId && byId.get(ids.subCollectionId).parentId !== ids.collectionId) {
    bad('Sub collection does not belong to the selected collection');
  }
  Object.assign(data, ids);

  // Linked products
  data.productIds = idList(b.productIds, 'Linked products');
  if (data.productIds.length) {
    const n = await prisma.product.count({ where: { id: { in: data.productIds } } });
    if (n !== data.productIds.length) bad('One of the linked products was not found');
  }

  // Pricing
  data.mcMode    = MC_MODES.includes(b.mcMode) ? b.mcMode : 'MANUAL';
  data.mcPercent = num(b.mcPercent, 'MC percentage', { max: 100 });
  data.mcPerGram = num(b.mcPerGram, 'MC per gram');
  data.pieceRate = num(b.pieceRate, 'Piece rate');
  data.mrpRate   = num(b.mrpRate, 'MRP rate');
  data.taxType   = TAX_TYPES.includes(b.taxType) ? b.taxType : 'INCLUSIVE';

  // Specs
  data.minWeight = num(b.minWeight, 'Min weight', { max: 100000 });
  data.maxWeight = num(b.maxWeight, 'Max weight', { max: 100000 });
  if (data.minWeight !== null && data.maxWeight !== null && data.minWeight > data.maxWeight) bad('Min weight cannot be more than max weight');
  data.sizeText = text(b.sizeText, 100, 'Size / dimensions');
  data.sizeIds = idList(b.sizeIds, 'Linked sizes');
  if (data.sizeIds.length) {
    const n = await prisma.productMaster.count({ where: { id: { in: data.sizeIds }, type: 'SIZE' } });
    if (n !== data.sizeIds.length) bad('One of the linked sizes was not found');
  }
  data.ownerBranchId = b.ownerBranchId || null;
  data.allowedBranchIds = idList(b.allowedBranchIds, 'Allowed branches');
  const branchIds = [...new Set([data.ownerBranchId, ...data.allowedBranchIds].filter(Boolean))];
  if (branchIds.length) {
    const n = await prisma.branch.count({ where: { id: { in: branchIds } } });
    if (n !== branchIds.length) bad('One of the selected branches was not found');
  }
  data.stones = cleanStones(b.stones);

  // Images (left untouched when the client does not send them)
  if (b.images !== undefined) {
    const images = Array.isArray(b.images) ? b.images.filter(Boolean) : bad('Images must be a list');
    if (images.length > MAX_IMAGES) bad(`At most ${MAX_IMAGES} images`);
    for (const img of images) {
      if (typeof img !== 'string' || !IMAGE_RE.test(img)) bad('Images must be JPEG, PNG or WebP');
      if (img.length > MAX_IMAGE_CHARS) bad('An image is too large; please use a smaller photo');
    }
    data.images = images;
    const thumb = b.thumb || null;
    if (thumb && (!IMAGE_RE.test(thumb) || thumb.length > MAX_THUMB_CHARS)) bad('Thumbnail is not a valid small image');
    data.thumb = images.length ? thumb : null;
  }

  if (b.isActive !== undefined) data.isActive = !!b.isActive;
  return data;
}

function cleanStones(v) {
  if (v === undefined || v === null || v === '') return [];
  if (!Array.isArray(v)) bad('Stones must be a list');
  if (v.length > MAX_STONES) bad(`At most ${MAX_STONES} stones`);
  return v.map((s, i) => {
    const row = `Stone row ${i + 1}`;
    const stone = text(s?.stone, 60, `${row} name`);
    if (!stone) bad(`${row}: stone name is required`);
    const pieces = num(s.pieces, `${row} pieces`, { max: 100000 });
    if (pieces !== null && !Number.isInteger(pieces)) bad(`${row}: pieces must be a whole number`);
    return {
      stone,
      shape:     text(s.shape, 40, `${row} shape`),
      pieces,
      weight:    num(s.weight, `${row} weight`, { max: 100000 }),
      ratePerCt: num(s.ratePerCt, `${row} rate`),
    };
  });
}

const labelOf = (k) => ({
  categoryId: 'category', productCategoryId: 'product category', subCategoryId: 'sub-category', brandId: 'brand',
  genderId: 'gender', collectionId: 'collection', subCollectionId: 'sub collection', workstyleId: 'workstyle',
  articleId: 'article', formId: 'form', metalColorId: 'metal color', purityId: 'gold carat', supplierId: 'supplier',
}[k]);

// ── Design code ──────────────────────────────────────────
// Category initial + product category initial + up to 3 name letters, then 5 digits, e.g. DPDGE-19562

async function newDesignCode(data) {
  const ids = [data.categoryId, data.productCategoryId].filter(Boolean);
  const masters = ids.length ? await prisma.productMaster.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nameOf = (id) => masters.find((m) => m.id === id)?.name || '';
  const letters = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');
  const prefix = (letters(nameOf(data.categoryId))[0] || '')
    + (letters(nameOf(data.productCategoryId))[0] || '')
    + letters(data.name).slice(0, 3);
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = `${prefix || 'MDL'}-${String(10000 + Math.floor(Math.random() * 90000))}`;
    const taken = await prisma.designModel.findUnique({ where: { designCode: code }, select: { id: true } });
    if (!taken) return code;
  }
  throw { statusCode: 500, message: 'Could not generate a design code; please enter one' };
}
