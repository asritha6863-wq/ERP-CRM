import prisma from '../utils/prisma.js';

const TAX_ON   = ['TAXABLE_VALUE', 'METAL_VALUE', 'MAKING_CHARGES'];
const MAX_PHOTO = 400 * 1024; // characters of data URL (~300 KB image)

const bad = (message) => { throw { statusCode: 400, message }; };

// Fields returned in the list (the photo is left out to keep the list light)
const LIST_SELECT = {
  id: true, name: true, code: true, sku: true, hsnCode: true, unitQty: true,
  gstRate: true, taxOn: true, costPrice: true, baseTouch: true,
  defaultTagWeightEnabled: true, minTagWeight: true, maxTagWeight: true, defaultTagWeight: true,
  nonBarcode: true, oldStock: true, showInRetailPos: true, createdAt: true, updatedAt: true,
  brandId: true, categoryId: true, purityId: true,
  brand:    { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
  purity:   { select: { id: true, name: true } },
};

export async function listProducts(q) {
  const take = Math.min(100, Math.max(1, +q.limit || 20));
  const page = Math.max(1, +q.page || 1);
  const and = [];

  const search = (q.search || '').trim();
  if (search) {
    and.push({ OR: [
      { name: { contains: search, mode: 'insensitive' } },
      { code: { contains: search, mode: 'insensitive' } },
      { sku:  { contains: search, mode: 'insensitive' } },
    ] });
  }
  if (q.categoryId) and.push({ categoryId: q.categoryId });
  if (q.purityId)   and.push({ purityId: q.purityId });
  if (q.stockStatus === 'old')     and.push({ oldStock: true });
  if (q.stockStatus === 'current') and.push({ oldStock: false });
  if (q.stockType === 'barcode')    and.push({ nonBarcode: false });
  if (q.stockType === 'nonbarcode') and.push({ nonBarcode: true });

  const where = and.length ? { AND: and } : {};
  const [data, total] = await Promise.all([
    prisma.product.findMany({ where, select: LIST_SELECT, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take }),
    prisma.product.count({ where }),
  ]);
  return { data, total, page, limit: take, pages: Math.ceil(total / take) };
}

export async function getProduct(id) {
  const p = await prisma.product.findUnique({ where: { id }, select: { ...LIST_SELECT, photo: true } });
  if (!p) throw { statusCode: 404, message: 'Product not found' };
  return p;
}

export async function createProduct(user, body) {
  const data = await validate(body, null);
  if (!data.code) data.code = await uniqueCode(await suggestCode(data));
  return prisma.product.create({ data: { ...data, createdById: user.id }, select: LIST_SELECT });
}

export async function updateProduct(id, body) {
  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true, code: true } });
  if (!existing) throw { statusCode: 404, message: 'Product not found' };
  const data = await validate(body, existing);
  if (!data.code) data.code = existing.code;  // clearing the code keeps the old one
  return prisma.product.update({ where: { id }, data, select: LIST_SELECT });
}

export async function deleteProduct(id) {
  const existing = await prisma.product.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw { statusCode: 404, message: 'Product not found' };
  await prisma.product.delete({ where: { id } });
  return { deleted: true };
}

// ── Validation ───────────────────────────────────────────

const text = (v, max, label) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (s.length > max) bad(`${label} must be at most ${max} characters`);
  return s || null;
};
const num = (v, label, { min = 0, max = Infinity, def = null } = {}) => {
  if (v === undefined || v === null || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n)) bad(`${label} must be a number`);
  if (n < min) bad(`${label} cannot be less than ${min}`);
  if (n > max) bad(`${label} cannot be more than ${max}`);
  return n;
};

async function masterRef(id, type, label, required) {
  if (!id) { if (required) bad(`${label} is required`); return null; }
  const m = await prisma.productMaster.findFirst({ where: { id, type }, select: { id: true } });
  if (!m) bad(`Selected ${label.toLowerCase()} was not found`);
  return id;
}

async function validate(b, existing) {
  const name = text(b.name, 120, 'Product name');
  if (!name) bad('Product name is required');

  const code = text(b.code, 30, 'Product code')?.toUpperCase() || null;
  if (code) {
    if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(code)) bad('Product code can only use letters, numbers, - and _');
    const dup = await prisma.product.findUnique({ where: { code }, select: { id: true } });
    if (dup && dup.id !== existing?.id) bad(`Product code ${code} is already used`);
  }

  const hsnCode = text(b.hsnCode, 8, 'HSN code');
  if (hsnCode && !/^\d{4,8}$/.test(hsnCode)) bad('HSN code must be 4 to 8 digits');

  let photo = b.photo === undefined ? undefined : (b.photo || null);
  if (photo) {
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)) bad('Photo must be a JPEG, PNG or WebP image');
    if (photo.length > MAX_PHOTO) bad('Photo is too large; please use a smaller image');
  }

  const unitQty = num(b.unitQty, 'Unit quantity', { min: 1, max: 100000, def: 1 });
  if (!Number.isInteger(unitQty)) bad('Unit quantity must be a whole number');

  const enabled = !!b.defaultTagWeightEnabled;
  const minW = num(b.minTagWeight, 'Min tag weight', { max: 100000 });
  const maxW = num(b.maxTagWeight, 'Max tag weight', { max: 100000 });
  const defW = num(b.defaultTagWeight, 'Default tag weight', { max: 100000 });
  if (enabled) {
    if (!(defW > 0)) bad('Default tag weight is required when default tag weight is enabled');
    if (minW && maxW && minW > maxW) bad('Min tag weight cannot be more than max tag weight');
    if (minW && defW < minW) bad('Default tag weight cannot be below the min tag weight');
    if (maxW && defW > maxW) bad('Default tag weight cannot be above the max tag weight');
  }

  const taxOn = TAX_ON.includes(b.taxOn) ? b.taxOn : 'TAXABLE_VALUE';

  return {
    name,
    code,
    sku:        text(b.sku, 50, 'SKU / Ref No'),
    hsnCode,
    ...(photo !== undefined && { photo }),
    brandId:    await masterRef(b.brandId, 'BRAND', 'Brand', false),
    categoryId: await masterRef(b.categoryId, 'CATEGORY', 'Category', true),
    purityId:   await masterRef(b.purityId, 'PURITY', 'Purity', false),
    unitQty,
    gstRate:    num(b.gstRate, 'GST rate', { max: 100, def: 0 }),
    taxOn,
    costPrice:  num(b.costPrice, 'Cost price', { def: 0 }),
    baseTouch:  num(b.baseTouch, 'Base touch', { max: 100, def: 0 }),
    defaultTagWeightEnabled: enabled,
    minTagWeight:     enabled ? minW : null,
    maxTagWeight:     enabled ? maxW : null,
    defaultTagWeight: enabled ? defW : null,
    nonBarcode:      !!b.nonBarcode,
    oldStock:        !!b.oldStock,
    showInRetailPos: !!b.showInRetailPos,
  };
}

// ── Product code ─────────────────────────────────────────
// Category initial + name initials + purity, e.g. Gold / "Hook" / 18K → GHK18K, Gold / "Back Chain" / 9K → GBC9K

async function suggestCode(data) {
  const [category, purity] = await Promise.all([
    prisma.productMaster.findUnique({ where: { id: data.categoryId }, select: { name: true } }),
    data.purityId ? prisma.productMaster.findUnique({ where: { id: data.purityId }, select: { name: true } }) : null,
  ]);
  const letters = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').trim();
  const words = letters(data.name).split(/\s+/).filter(Boolean);
  let nameCode;
  if (words.length > 1) nameCode = words.map((w) => w[0]).join('').slice(0, 4);
  else {
    // One word: first letter plus the next consonant, e.g. HOOK → HK, PENDANT → PN
    const w = words[0] || 'X';
    const consonant = w.slice(1).match(/[B-DF-HJ-NP-TV-Z]/)?.[0] || w[1] || '';
    nameCode = w[0] + consonant;
  }
  const cat = letters(category?.name)[0] || '';
  const pur = letters(purity?.name).replace(/\s+/g, '').slice(0, 5);
  return (cat + nameCode + pur).slice(0, 26) || 'PRD';
}

async function uniqueCode(base) {
  let code = base;
  for (let i = 2; await prisma.product.findUnique({ where: { code }, select: { id: true } }); i++) code = `${base}-${i}`;
  return code;
}
