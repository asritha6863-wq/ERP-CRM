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
  designNameId:      'DESIGN_NAME',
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
  'id', 'name', 'designCode', 'vendorCode', 'touchCode', ...Object.keys(CLASSIFICATION), 'productIds',
  'mcMode', 'mcPercent', 'mcPerGram', 'pieceRate', 'mcTouchRates', 'mrpRate', 'taxType',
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
      { touchCode:  { contains: search, mode: 'insensitive' } },
    ] });
  }
  for (const key of Object.keys(CLASSIFICATION)) if (q[key]) and.push({ [key]: q[key] });
  if (q.name) and.push({ name: { equals: String(q.name), mode: 'insensitive' } });
  if (q.productId) and.push({ productIds: { has: q.productId } });
  if (q.status === 'active')   and.push({ isActive: true });
  if (q.status === 'inactive') and.push({ isActive: false });
  if (q.stockStatus === 'in')  and.push({ stockPieces: { some: { status: 'IN_STOCK' } } });
  if (q.stockStatus === 'out') and.push({ stockPieces: { none: { status: 'IN_STOCK' } } });
  return and.length ? { AND: and } : {};
}

// Adds stock = { inStock, reserved, sold, byBranch: [{ branchId, branch, count }] } (byBranch counts pieces in stock)
async function withStock(rows) {
  if (!rows.length) return rows;
  const modelIds = rows.map((r) => r.id);
  const [byStatus, byBranch] = await Promise.all([
    prisma.stockPiece.groupBy({ by: ['modelId', 'status'], where: { modelId: { in: modelIds } }, _count: { _all: true } }),
    prisma.stockPiece.groupBy({ by: ['modelId', 'branchId'], where: { modelId: { in: modelIds }, status: 'IN_STOCK' }, _count: { _all: true } }),
  ]);
  const branchIds = [...new Set(byBranch.map((g) => g.branchId).filter(Boolean))];
  const branches = branchIds.length ? await prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true } }) : [];
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  return rows.map((r) => {
    const count = (status) => byStatus.find((g) => g.modelId === r.id && g.status === status)?._count._all || 0;
    return {
      ...r,
      stock: {
        inStock: count('IN_STOCK'), reserved: count('RESERVED'), sold: count('SOLD'),
        byBranch: byBranch.filter((g) => g.modelId === r.id)
          .map((g) => ({ branchId: g.branchId, branch: g.branchId ? branchName.get(g.branchId) || 'Unknown branch' : 'No branch', count: g._count._all }))
          .sort((a, b) => b.count - a.count),
      },
    };
  });
}

// Adds { id, name } objects for every referenced master, product and branch
async function withNames(rows) {
  const masterIds = new Set(), productIds = new Set(), branchIds = new Set();
  for (const r of rows) {
    for (const k of Object.keys(CLASSIFICATION)) if (r[k]) masterIds.add(r[k]);
    (r.sizeIds || []).forEach((id) => masterIds.add(id));
    (Array.isArray(r.mcTouchRates) ? r.mcTouchRates : []).forEach((t) => t.purityId && masterIds.add(t.purityId));
    (r.productIds || []).forEach((id) => productIds.add(id));
    if (r.ownerBranchId) branchIds.add(r.ownerBranchId);
    (r.allowedBranchIds || []).forEach((id) => branchIds.add(id));
  }
  const [masters, products, branches] = await Promise.all([
    masterIds.size ? prisma.productMaster.findMany({ where: { id: { in: [...masterIds] } }, select: { id: true, name: true, code: true } }) : [],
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
    out.mcTouchRates = (Array.isArray(r.mcTouchRates) ? r.mcTouchRates : []).map((t) => ({ ...t, purity: m.get(t.purityId) || null }));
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
  return { data: await withStock(await withNames(rows)), total, active, page, limit: take, pages: Math.ceil(total / take) };
}

export async function getModel(id) {
  const row = await prisma.designModel.findUnique({ where: { id }, select: { ...LIST_SELECT, images: true } });
  if (!row) throw { statusCode: 404, message: 'Model not found' };
  return (await withStock(await withNames([row])))[0];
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
  const pieces = await prisma.stockPiece.count({ where: { modelId: id } });
  if (pieces) throw { statusCode: 409, message: `This model has ${pieces} stock piece${pieces === 1 ? '' : 's'}. Set it to inactive instead of deleting.` };
  await prisma.designModel.delete({ where: { id } });
  return { deleted: true };
}

// ── Spreadsheet columns (shared by Export CSV, the import template and Import Hub) ──
// [header, read from a model for export, master type or kind for import]
// Lists use "; " between names. Touch Rates: "18K=14/0/0; 22K=10/50/0" (purity = MC % / MC per gram / piece rate).
const joinNames = (list) => list.map((x) => x.name).join('; ');
const SHEET = [
  ['Design Code',      (r) => r.designCode],
  ['Model Name',       (r) => r.name],
  ['Vendor Design Code', (r) => r.vendorCode],
  ['Touch Code',       (r) => r.touchCode],
  ['Design Name',      (r) => r.designName?.name,      { master: 'designNameId' }],
  ['Category',         (r) => r.category?.name,        { master: 'categoryId' }],
  ['Product Category', (r) => r.productCategory?.name, { master: 'productCategoryId' }],
  ['Sub-Category',     (r) => r.subCategory?.name,     { master: 'subCategoryId' }],
  ['Brand',            (r) => r.brand?.name,           { master: 'brandId' }],
  ['Gender',           (r) => r.gender?.name,          { master: 'genderId' }],
  ['Collection',       (r) => r.collection?.name,      { master: 'collectionId' }],
  ['Sub Collection',   (r) => r.subCollection?.name,   { master: 'subCollectionId' }],
  ['Workstyle',        (r) => r.workstyle?.name,       { master: 'workstyleId' }],
  ['Article',          (r) => r.article?.name,         { master: 'articleId' }],
  ['Form',             (r) => r.form?.name,            { master: 'formId' }],
  ['Metal Color',      (r) => r.metalColor?.name,      { master: 'metalColorId' }],
  ['Gold Carat',       (r) => r.purity?.name,          { master: 'purityId' }],
  ['Vendor Name',      (r) => r.supplier?.name,        { master: 'supplierId' }],
  ['Linked Products',  (r) => r.products.map((p) => p.code).join('; ')],
  ['MC Mode',          (r) => r.mcMode],
  ['MC %',             (r) => r.mcPercent],
  ['MC per Gram',      (r) => r.mcPerGram],
  ['Piece Rate',       (r) => r.pieceRate],
  ['Touch Rates',      (r) => r.mcTouchRates.map((t) => `${t.purity?.name || '?'}=${t.mcPercent ?? ''}/${t.mcPerGram ?? ''}/${t.pieceRate ?? ''}`).join('; ')],
  ['MRP Rate',         (r) => r.mrpRate],
  ['Tax Type',         (r) => r.taxType],
  ['Min Weight (g)',   (r) => r.minWeight],
  ['Max Weight (g)',   (r) => r.maxWeight],
  ['Size',             (r) => r.sizeText],
  ['Linked Sizes',     (r) => joinNames(r.sizes)],
  ['Owner Branch',     (r) => r.ownerBranch?.name],
  ['Allowed Branches', (r) => joinNames(r.allowedBranches)],
  ['Status',           (r) => (r.isActive ? 'Active' : 'Inactive')],
];
// Export only (ignored when importing)
const EXPORT_ONLY = [
  ['Vendor Code',     (r) => r.supplier?.code || ''],
  ['Stones',          (r) => (Array.isArray(r.stones) ? r.stones.length : 0)],
  ['Pieces In Stock', (r) => r.stock?.inStock ?? 0],
];

const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;                      // stop spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (cols, rows) => [cols.map(([h]) => h).join(','), ...rows.map((r) => cols.map(([, f]) => csvCell(f(r))).join(','))].join('\r\n');

// CSV of every model matching the filters (no images)
export async function exportModelsCsv(q) {
  const rows = await withStock(await withNames(await prisma.designModel.findMany({
    where: buildWhere(q), select: LIST_SELECT, orderBy: { createdAt: 'desc' }, take: 10000,
  })));
  return toCsv([...SHEET, ...EXPORT_ONLY], rows);
}

// Blank template with one example row
export function importTemplateCsv() {
  const example = {
    'Design Code': '', 'Model Name': 'Generic', 'Category': 'Diamond', 'Product Category': 'Generic', 'Metal Color': 'Rose',
    'Gold Carat': '18K', 'MC Mode': 'MANUAL', 'MC %': 12, 'MRP Rate': 45500, 'Tax Type': 'INCLUSIVE',
    'Min Weight (g)': 1.2, 'Max Weight (g)': 1.8, 'Linked Sizes': '12; 14', 'Status': 'Active',
  };
  return toCsv(SHEET.map(([h]) => [h, () => example[h] ?? '']), [{}]);
}

// ── Import Hub ───────────────────────────────────────────
const MAX_IMPORT_ROWS = 2000;
const cellText = (v) => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim().replace(/^'(?=[=+\-@])/, ''));
const splitList = (v) => cellText(v).split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
const lower = (s) => s.toLowerCase();

/**
 * Checks (preview) or saves (commit) spreadsheet rows.
 * Rows whose Design Code already exists update that model; other rows create a new model.
 * Returns { total, created, updated, failed, rows: [{ row, designCode, name, action, errors }] }.
 * On commit, only rows without errors are saved.
 */
export async function importModels(user, rawRows, { commit = false } = {}) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) bad('The file has no rows');
  if (rawRows.length > MAX_IMPORT_ROWS) bad(`At most ${MAX_IMPORT_ROWS} rows per file`);

  // Headers are matched without caring about case or spaces
  const norm = (h) => String(h).toLowerCase().replace(/[^a-z0-9%]/g, '');
  const headerOf = new Map(SHEET.map(([h]) => [norm(h), h]));
  const rows = rawRows.map((raw) => Object.fromEntries(Object.entries(raw).map(([k, v]) => [headerOf.get(norm(k)) || k, v])));
  if (!rows.some((r) => cellText(r['Model Name']))) bad('No "Model Name" column found. Download the template to see the expected columns.');

  // Look-ups by name (case-insensitive)
  const [masters, products, branches, existingModels] = await Promise.all([
    prisma.productMaster.findMany({ select: { id: true, type: true, name: true, parentId: true } }),
    prisma.product.findMany({ select: { id: true, code: true } }),
    prisma.branch.findMany({ select: { id: true, name: true } }),
    prisma.designModel.findMany({ select: { id: true, designCode: true } }),
  ]);
  const masterByName = (type, name) => masters.find((m) => m.type === type && lower(m.name) === lower(name));
  const productByCode = new Map(products.map((p) => [lower(p.code), p.id]));
  const branchByName = new Map(branches.map((b) => [lower(b.name), b.id]));
  const modelByCode = new Map(existingModels.map((m) => [m.designCode.toUpperCase(), m.id]));

  const seenCodes = new Set();
  const report = [];
  const result = { total: rows.length, created: 0, updated: 0, failed: 0, rows: report };

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const line = i + 2; // spreadsheet row number (row 1 is the header)
    const errors = [];
    const body = {};
    const designCode = cellText(r['Design Code']).toUpperCase();
    const name = cellText(r['Model Name']);

    if (!name && !designCode && Object.values(r).every((v) => !cellText(v))) continue; // blank line

    if (designCode) {
      if (seenCodes.has(designCode)) errors.push(`Design code ${designCode} appears more than once in the file`);
      seenCodes.add(designCode);
    }
    body.designCode = designCode;
    body.name = name;
    body.vendorCode = cellText(r['Vendor Design Code']);
    body.touchCode = cellText(r['Touch Code']);

    for (const [header, , opts] of SHEET) {
      if (!opts?.master) continue;
      const value = cellText(r[header]);
      if (!value) { body[opts.master] = null; continue; }
      const m = masterByName(CLASSIFICATION[opts.master], value);
      if (m) body[opts.master] = m.id; else errors.push(`${header} "${value}" is not in its master`);
    }

    body.productIds = splitList(r['Linked Products']).map((code) => {
      const id = productByCode.get(lower(code));
      if (!id) errors.push(`Linked product code "${code}" not found`);
      return id;
    }).filter(Boolean);

    const mode = cellText(r['MC Mode']).toUpperCase().replace(/[\s-]+/g, '_');
    body.mcMode = mode === 'TOUCHWISE' ? 'TOUCH_WISE' : mode || 'MANUAL';
    if (!['MANUAL', 'TOUCH_WISE'].includes(body.mcMode)) errors.push('MC Mode must be MANUAL or TOUCH_WISE');
    body.mcPercent = cellText(r['MC %']);
    body.mcPerGram = cellText(r['MC per Gram']);
    body.pieceRate = cellText(r['Piece Rate']);
    body.mcTouchRates = splitList(r['Touch Rates']).map((part) => {
      const [purityName, rates = ''] = part.split('=');
      const purity = masterByName('PURITY', (purityName || '').trim());
      if (!purity) { errors.push(`Touch rate purity "${(purityName || '').trim()}" is not in Purity Master`); return null; }
      const [mcPercent, mcPerGram, pieceRate] = rates.split('/').map((x) => x.trim());
      return { purityId: purity.id, mcPercent, mcPerGram, pieceRate };
    }).filter(Boolean);
    body.mrpRate = cellText(r['MRP Rate']);
    const tax = cellText(r['Tax Type']).toUpperCase();
    body.taxType = tax || 'INCLUSIVE';
    if (!['INCLUSIVE', 'EXCLUSIVE'].includes(body.taxType)) errors.push('Tax Type must be INCLUSIVE or EXCLUSIVE');
    body.minWeight = cellText(r['Min Weight (g)']);
    body.maxWeight = cellText(r['Max Weight (g)']);
    body.sizeText = cellText(r['Size']);
    body.sizeIds = splitList(r['Linked Sizes']).map((s) => {
      const m = masterByName('SIZE', s);
      if (!m) errors.push(`Size "${s}" is not in Sizes Master`);
      return m?.id;
    }).filter(Boolean);
    const owner = cellText(r['Owner Branch']);
    body.ownerBranchId = null;
    if (owner) {
      body.ownerBranchId = branchByName.get(lower(owner)) || null;
      if (!body.ownerBranchId) errors.push(`Branch "${owner}" not found`);
    }
    body.allowedBranchIds = splitList(r['Allowed Branches']).map((b) => {
      const id = branchByName.get(lower(b));
      if (!id) errors.push(`Branch "${b}" not found`);
      return id;
    }).filter(Boolean);
    const status = lower(cellText(r['Status']));
    if (status && !['active', 'inactive'].includes(status)) errors.push('Status must be Active or Inactive');
    body.isActive = status !== 'inactive';

    const existingId = designCode ? modelByCode.get(designCode) : null;
    let data = null;
    if (!errors.length) {
      // Same checks as the form
      try { data = await validate(body, existingId ? { id: existingId } : null); }
      catch (e) { if (e?.statusCode === 400) errors.push(e.message); else throw e; }
    }

    const entry = { row: line, designCode: designCode || '(new)', name, action: existingId ? 'update' : 'create', errors };
    if (errors.length) { entry.action = 'error'; result.failed++; report.push(entry); continue; }

    if (commit) {
      if (existingId) {
        await prisma.designModel.update({ where: { id: existingId }, data });
      } else {
        if (!data.designCode) data.designCode = await newDesignCode(data);
        await prisma.designModel.create({ data: { ...data, createdById: user.id } });
        modelByCode.set(data.designCode, 'new');
        entry.designCode = data.designCode;
      }
    }
    result[existingId ? 'updated' : 'created']++;
    report.push(entry);
  }
  return result;
}

// ── Stock pieces ─────────────────────────────────────────
const STOCK_STATUSES = ['IN_STOCK', 'RESERVED', 'SOLD'];
const MAX_PIECES_PER_REQUEST = 500;

export async function listStock(modelId) {
  const model = await prisma.designModel.findUnique({ where: { id: modelId }, select: { id: true } });
  if (!model) throw { statusCode: 404, message: 'Model not found' };
  const pieces = await prisma.stockPiece.findMany({ where: { modelId }, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], take: 1000 });
  const branchIds = [...new Set(pieces.map((p) => p.branchId).filter(Boolean))];
  const labIds = [...new Set(pieces.map((p) => p.labId).filter(Boolean))];
  const [branches, labs] = await Promise.all([
    branchIds.length ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true } }) : [],
    labIds.length ? prisma.productMaster.findMany({ where: { id: { in: labIds } }, select: { id: true, name: true } }) : [],
  ]);
  const name = new Map(branches.map((b) => [b.id, b.name]));
  const labName = new Map(labs.map((l) => [l.id, l.name]));
  return pieces.map((p) => ({
    ...p,
    branch: p.branchId ? { id: p.branchId, name: name.get(p.branchId) || 'Unknown branch' } : null,
    lab: p.labId ? { id: p.labId, name: labName.get(p.labId) || 'Unknown lab' } : null,
  }));
}

/** Adds pieces: [{ barcode?, branchId?, grossWeight?, netWeight?, note? }]. Empty barcodes become DESIGNCODE-001, -002, … */
export async function addStock(user, modelId, pieces) {
  const model = await prisma.designModel.findUnique({ where: { id: modelId }, select: { id: true, designCode: true } });
  if (!model) throw { statusCode: 404, message: 'Model not found' };
  if (!Array.isArray(pieces) || pieces.length === 0) bad('Add at least one piece');
  if (pieces.length > MAX_PIECES_PER_REQUEST) bad(`At most ${MAX_PIECES_PER_REQUEST} pieces at a time`);

  const branchIds = [...new Set(pieces.map((p) => p?.branchId).filter(Boolean))];
  if (branchIds.length) {
    const n = await prisma.branch.count({ where: { id: { in: branchIds } } });
    if (n !== branchIds.length) bad('One of the selected branches was not found');
  }

  const rows = pieces.map((p, i) => {
    const label = pieces.length > 1 ? `Piece ${i + 1}: ` : '';
    const barcode = text(p?.barcode, 40, `${label}Barcode`)?.toUpperCase() || null;
    if (barcode && !/^[A-Z0-9][A-Z0-9_-]*$/.test(barcode)) bad(`${label}Barcode can only use letters, numbers, - and _`);
    const grossWeight = num(p?.grossWeight, `${label}Gross weight`, { max: 100000 });
    const netWeight = num(p?.netWeight, `${label}Net weight`, { max: 100000 });
    if (grossWeight !== null && netWeight !== null && netWeight > grossWeight) bad(`${label}Net weight cannot be more than gross weight`);
    return {
      barcode, branchId: p?.branchId || null, grossWeight, netWeight,
      labId: p?.labId || null,
      certificateNo: text(p?.certificateNo, 60, `${label}Certificate no`),
      note: text(p?.note, 200, `${label}Note`),
    };
  });

  const labIds = [...new Set(rows.map((r) => r.labId).filter(Boolean))];
  if (labIds.length) {
    const n = await prisma.productMaster.count({ where: { id: { in: labIds }, type: 'LAB' } });
    if (n !== labIds.length) bad('Selected lab was not found');
  }
  if (rows.some((r) => r.certificateNo && !r.labId)) bad('Choose the lab for the certificate number');

  // Typed barcodes must be unique, in the request and in the database
  const typed = rows.map((r) => r.barcode).filter(Boolean);
  if (new Set(typed).size !== typed.length) bad('The same barcode is entered more than once');
  if (typed.length) {
    const taken = await prisma.stockPiece.findMany({ where: { barcode: { in: typed } }, select: { barcode: true } });
    if (taken.length) bad(`Barcode ${taken.map((t) => t.barcode).join(', ')} is already used`);
  }

  // Auto barcodes continue the model's numbering
  let seq = await prisma.stockPiece.count({ where: { modelId } });
  for (const r of rows) {
    while (!r.barcode) {
      seq++;
      const candidate = `${model.designCode}-${String(seq).padStart(3, '0')}`;
      const taken = typed.includes(candidate) || await prisma.stockPiece.findUnique({ where: { barcode: candidate }, select: { id: true } });
      if (!taken) r.barcode = candidate;
    }
  }

  await prisma.stockPiece.createMany({ data: rows.map((r) => ({ ...r, modelId, createdById: user.id })) });
  return { added: rows.length, barcodes: rows.map((r) => r.barcode) };
}

export async function updateStockPiece(modelId, pieceId, body) {
  const piece = await prisma.stockPiece.findFirst({ where: { id: pieceId, modelId }, select: { id: true, grossWeight: true, netWeight: true, status: true } });
  if (!piece) throw { statusCode: 404, message: 'Stock piece not found' };
  if (piece.status === 'IN_TRANSIT') bad('This piece is on a stock transfer. Receive or cancel the transfer first.');
  if (piece.status === 'ON_APPROVAL') bad('This piece is out on an approval memo. Receive it back first.');
  if (piece.status === 'REVERSED') bad('This barcode was reversed (SKU Reverse) and can no longer be changed.');
  if (piece.status === 'ON_HALLMARK') bad('This piece is at a hallmarking centre. Receive it back first.');
  if (piece.status === 'ON_REPAIR') bad('This piece is out for repair. Receive it back first.');
  const data = {};
  if (body.status !== undefined) {
    if (!STOCK_STATUSES.includes(body.status)) bad('Status must be IN_STOCK, RESERVED or SOLD');
    data.status = body.status;
  }
  if (body.branchId !== undefined) {
    if (body.branchId && !(await prisma.branch.count({ where: { id: body.branchId } }))) bad('Branch not found');
    data.branchId = body.branchId || null;
  }
  if (body.grossWeight !== undefined) data.grossWeight = num(body.grossWeight, 'Gross weight', { max: 100000 });
  if (body.netWeight !== undefined) data.netWeight = num(body.netWeight, 'Net weight', { max: 100000 });
  const gross = data.grossWeight !== undefined ? data.grossWeight : piece.grossWeight;
  const net = data.netWeight !== undefined ? data.netWeight : piece.netWeight;
  if (gross !== null && net !== null && net > gross) bad('Net weight cannot be more than gross weight');
  if (body.note !== undefined) data.note = text(body.note, 200, 'Note');
  if (body.labId !== undefined) {
    if (body.labId && !(await prisma.productMaster.count({ where: { id: body.labId, type: 'LAB' } }))) bad('Lab not found');
    data.labId = body.labId || null;
  }
  if (body.certificateNo !== undefined) data.certificateNo = text(body.certificateNo, 60, 'Certificate no');
  return prisma.stockPiece.update({ where: { id: pieceId }, data });
}

export async function deleteStockPiece(modelId, pieceId) {
  const piece = await prisma.stockPiece.findFirst({ where: { id: pieceId, modelId }, select: { id: true, status: true } });
  if (!piece) throw { statusCode: 404, message: 'Stock piece not found' };
  if (piece.status === 'SOLD') bad('Sold pieces cannot be deleted');
  if (piece.status === 'IN_TRANSIT') bad('This piece is on a stock transfer. Receive or cancel the transfer first.');
  if (piece.status === 'ON_APPROVAL') bad('This piece is out on an approval memo. Receive it back first.');
  if (piece.status === 'REVERSED') bad('This barcode was reversed (SKU Reverse) and can no longer be changed.');
  if (piece.status === 'ON_HALLMARK') bad('This piece is at a hallmarking centre. Receive it back first.');
  if (piece.status === 'ON_REPAIR') bad('This piece is out for repair. Receive it back first.');
  await prisma.stockPiece.delete({ where: { id: pieceId } });
  return { deleted: true };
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
  const data = {
    name, designCode,
    vendorCode: text(b.vendorCode, 50, 'Vendor design code'),
    touchCode:  text(b.touchCode, 20, 'Touch code'),
  };
  if (data.touchCode && !/^#?[A-Za-z0-9]+$/.test(data.touchCode)) bad('Touch code can only use letters and numbers, with an optional # in front');
  const ids = Object.fromEntries(Object.keys(CLASSIFICATION).map((k) => [k, b[k] || null]));
  if (!ids.categoryId) bad('Category is required');
  if (!ids.purityId) bad('Gold carat is required');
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
  data.mcTouchRates = data.mcMode === 'TOUCH_WISE' ? await cleanTouchRates(b.mcTouchRates) : [];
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

// Touch wise making charges: one row per purity / touch, each with its own rates
async function cleanTouchRates(v) {
  if (v === undefined || v === null || v === '') v = [];
  if (!Array.isArray(v)) bad('Touch wise rates must be a list');
  if (v.length > 50) bad('Too many touch wise rows');
  const rows = v.map((r, i) => {
    const row = `Touch row ${i + 1}`;
    if (!r?.purityId) bad(`${row}: choose a purity`);
    return {
      purityId:  r.purityId,
      mcPercent: num(r.mcPercent, `${row} MC %`, { max: 100 }),
      mcPerGram: num(r.mcPerGram, `${row} MC per gram`),
      pieceRate: num(r.pieceRate, `${row} piece rate`),
    };
  });
  const ids = rows.map((r) => r.purityId);
  if (new Set(ids).size !== ids.length) bad('Each purity can appear only once in touch wise rates');
  if (ids.length) {
    const n = await prisma.productMaster.count({ where: { id: { in: ids }, type: 'PURITY' } });
    if (n !== ids.length) bad('One of the touch wise purities was not found');
  }
  if (rows.length === 0) bad('Add at least one purity row for touch wise making charges');
  return rows;
}

const labelOf = (k) => ({
  categoryId: 'category', productCategoryId: 'product category', subCategoryId: 'sub-category', brandId: 'brand',
  genderId: 'gender', collectionId: 'collection', subCollectionId: 'sub collection', workstyleId: 'workstyle',
  articleId: 'article', formId: 'form', metalColorId: 'metal color', purityId: 'gold carat', supplierId: 'vendor',
  designNameId: 'design name',
}[k]);

// Distinct model names for the "Model Name" filter
export async function listModelNames() {
  const rows = await prisma.designModel.findMany({ distinct: ['name'], select: { name: true }, orderBy: { name: 'asc' }, take: 1000 });
  return rows.map((r) => r.name);
}

// Code shown in the form while "Auto" is on; the server checks it again when saving
export async function suggestDesignCode(q) {
  return { designCode: await newDesignCode({ categoryId: q.categoryId || null, productCategoryId: q.productCategoryId || null, name: q.name || '' }) };
}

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
    const code = prefix
      ? `${prefix}-${String(10000 + Math.floor(Math.random() * 90000))}`
      : `MOD-${String(100000 + Math.floor(Math.random() * 900000))}`; // nothing chosen yet, e.g. MOD-272972
    const taken = await prisma.designModel.findUnique({ where: { designCode: code }, select: { id: true } });
    if (!taken) return code;
  }
  throw { statusCode: 500, message: 'Could not generate a design code; please enter one' };
}
