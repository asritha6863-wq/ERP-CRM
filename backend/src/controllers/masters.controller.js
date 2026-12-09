import prisma from '../utils/prisma.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { usageFor, deleteBlocker } from '../services/masterUsage.service.js';

// Map URL entity segment → { model, fields, hasIsActive }
const ENTITY_MAP = {
  'branches': {
    model: 'branch',
    searchFields: ['name'],
    createFields: ['name', 'address', 'phone', 'companyId'],
    updateFields: ['name', 'address', 'phone', 'companyId'],
    hasIsActive: true,
  },
  'lead-sources': {
    model: 'leadSource',
    searchFields: ['name'],
    createFields: ['name', 'defaultChannel'],
    updateFields: ['name', 'defaultChannel'],
    hasIsActive: true,
  },
  'lead-statuses': {
    model: 'leadStatus',
    searchFields: ['name'],
    createFields: ['name', 'color'],
    updateFields: ['name', 'color'],
    hasIsActive: true,
  },
  'pipeline-stages': {
    model: 'pipelineStage',
    searchFields: ['name'],
    createFields: ['name', 'order'],
    updateFields: ['name', 'order'],
    hasIsActive: true,
  },
  'lost-reasons': {
    model: 'lostReason',
    searchFields: ['name'],
    createFields: ['name'],
    updateFields: ['name'],
    hasIsActive: true,
  },
  'customer-categories': {
    model: 'customerCategory',
    searchFields: ['name'],
    createFields: ['name'],
    updateFields: ['name'],
    hasIsActive: true,
  },
  'contact-types': {
    model: 'contactType',
    searchFields: ['name'],
    createFields: ['name'],
    updateFields: ['name'],
    hasIsActive: true,
  },
  'companies': {
    model: 'company',
    searchFields: ['name'],
    createFields: ['name'],
    updateFields: ['name'],
    hasIsActive: true,
  },
  'areas': {
    model: 'area',
    searchFields: ['name', 'pincode'],
    createFields: ['name', 'branchId', 'pincode', 'locations'],
    updateFields: ['name', 'branchId', 'pincode', 'locations'],
    hasIsActive: true,
    include: { branch: { select: { id: true, name: true } } },
  },
  'locations': {
    model: 'location',
    searchFields: ['name'],
    createFields: ['name'],
    updateFields: ['name'],
    hasIsActive: true,
  },
  'channels': {
    model: 'channel',
    searchFields: ['name'],
    createFields: ['name'],
    updateFields: ['name'],
    hasIsActive: true,
  },
};

// Products & Items masters: all stored in ProductMaster, scoped by `type`.
// URL entity → { type, parentType? }. parentType = which master the "parent" dropdown points at.
const PRODUCT_MASTERS = {
  'products':           { type: 'PRODUCT' },
  'models':             { type: 'MODEL' },
  'design-names':       { type: 'DESIGN_NAME', parentType: 'CATEGORY' },
  'forms':              { type: 'FORM' },
  'collections':        { type: 'COLLECTION' },
  'sub-collections':    { type: 'SUB_COLLECTION', parentType: 'COLLECTION' },
  'categories':         { type: 'CATEGORY' },
  'product-categories': { type: 'PRODUCT_CATEGORY' },
  'sub-categories':     { type: 'SUB_CATEGORY', parentType: 'CATEGORY' },
  'brands':             { type: 'BRAND' },
  'labs':               { type: 'LAB' },
  'sizes':              { type: 'SIZE' },
  'genders':            { type: 'GENDER' },
  'metal-colors':       { type: 'METAL_COLOR' },
  'workstyles':         { type: 'WORKSTYLE' },
  'articles':           { type: 'ARTICLE' },
  'purities':           { type: 'PURITY' },
  'suppliers':          { type: 'SUPPLIER' },
  'label-designs':      { type: 'LABEL_DESIGN' },
};
// Extra fields some product masters keep
const EXTRA_FIELDS = { CATEGORY: ['unitType', 'labelDesignId', 'branchIds'], DESIGN_NAME: ['productId'] };
export const UNIT_TYPES = ['G', 'MG', 'KG', 'CT', 'CENT', 'PCS', 'PAIR'];
for (const [entity, { type, parentType }] of Object.entries(PRODUCT_MASTERS)) {
  const fields = ['name', 'code', 'description', 'isActive', ...(parentType ? ['parentId'] : []), ...(EXTRA_FIELDS[type] || [])];
  ENTITY_MAP[entity] = {
    model: 'productMaster',
    scope: { type },          // every query on this entity is limited to this type
    parentType,
    searchFields: ['name', 'code'],
    createFields: fields,
    updateFields: fields,
    hasIsActive: true,
    ...(parentType && { include: { parent: { select: { id: true, name: true } } } }),
  };
}

const scoped = (cfg, where = {}) => ({ ...where, ...(cfg.scope || {}) });
const PARENT_LABEL = { CATEGORY: 'Category', COLLECTION: 'Collection' };

// Which existing row would clash with this name. Product masters ignore case and are unique within their parent.
const dupWhere = (cfg, name, parentId) => (cfg.model === 'productMaster'
  ? scoped(cfg, { name: { equals: name, mode: 'insensitive' }, ...(cfg.parentType ? { parentId: parentId || null } : {}) })
  : scoped(cfg, { name }));
const duplicateMessage = (cfg, name) => (cfg.parentType ? `"${name}" already exists under this parent` : `"${name}" already exists`);

// Empty strings → null for optional text fields; checks that a parent is the right kind of master
async function cleanProductFields(cfg, data, isCreate = false) {
  if (cfg.model !== 'productMaster') return data;
  for (const k of ['code', 'description']) {
    if (k in data) data[k] = typeof data[k] === 'string' && data[k].trim() ? data[k].trim() : null;
  }
  if ('isActive' in data) data.isActive = data.isActive === true || data.isActive === 'true';
  if ('unitType' in data) {
    data.unitType = data.unitType ? String(data.unitType).toUpperCase() : null;
    if (data.unitType && !UNIT_TYPES.includes(data.unitType)) throw { statusCode: 400, message: `Unit type must be one of ${UNIT_TYPES.join(', ')}` };
  }
  if ('labelDesignId' in data) {
    data.labelDesignId = data.labelDesignId || null;
    if (data.labelDesignId && !(await prisma.productMaster.count({ where: { id: data.labelDesignId, type: 'LABEL_DESIGN' } }))) {
      throw { statusCode: 400, message: 'Selected label design was not found' };
    }
  }
  if ('branchIds' in data) {
    const ids = Array.isArray(data.branchIds) ? [...new Set(data.branchIds.filter((x) => typeof x === 'string' && x))] : [];
    if (ids.length && (await prisma.branch.count({ where: { id: { in: ids } } })) !== ids.length) {
      throw { statusCode: 400, message: 'One of the selected branches was not found' };
    }
    data.branchIds = ids;
  }
  if (cfg.parentType && ('parentId' in data ? !data.parentId : isCreate)) {
    // Sub-categories need a category, sub collections need a collection
    throw { statusCode: 400, message: `${PARENT_LABEL[cfg.parentType] || 'Parent'} is required` };
  }
  if ('productId' in data) {
    // Design names map to a product of the chosen category
    if (!data.productId) throw { statusCode: 400, message: 'Product name is required' };
    const product = await prisma.product.findUnique({ where: { id: data.productId }, select: { categoryId: true } });
    if (!product) throw { statusCode: 400, message: 'Selected product was not found' };
    if (data.parentId && product.categoryId !== data.parentId) throw { statusCode: 400, message: 'That product is not in the selected category' };
  }
  if ('parentId' in data) {
    if (!data.parentId) data.parentId = null;
    else {
      const parent = await prisma.productMaster.findFirst({ where: { id: data.parentId, type: cfg.parentType } });
      if (!parent) throw { statusCode: 400, message: 'Selected parent was not found' };
    }
  }
  return data;
}

function getConfig(entity, res) {
  const cfg = ENTITY_MAP[entity];
  if (!cfg) {
    res.status(404).json({ error: `Unknown entity: ${entity}` });
    return null;
  }
  return cfg;
}

function pick(obj, keys) {
  return Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
}

// GET /:entity — paginated list with optional search
export const listMaster = asyncHandler(async (req, res) => {
  const cfg = getConfig(req.params.entity, res);
  if (!cfg) return;

  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 20);
  const skip  = (page - 1) * limit;
  const search = req.query.search?.trim() || '';

  // Search also matches the parent's name (e.g. the category) and, for design names, the product name
  const productIds = search && cfg.scope?.type === 'DESIGN_NAME'
    ? (await prisma.product.findMany({ where: { name: { contains: search, mode: 'insensitive' } }, select: { id: true }, take: 200 })).map((p) => p.id) : [];
  const where = scoped(cfg, search
    ? { OR: [...cfg.searchFields.map((f) => ({ [f]: { contains: search, mode: 'insensitive' } })),
      ...(cfg.parentType ? [{ parent: { name: { contains: search, mode: 'insensitive' } } }] : []),
      ...(productIds.length ? [{ productId: { in: productIds } }] : [])] }
    : {});

  // Categories limited to some branches are hidden from staff of other branches (Admins see all)
  if (cfg.scope?.type === 'CATEGORY' && req.user && req.user.role !== 'ADMIN') {
    where.AND = [{ OR: [{ branchIds: { isEmpty: true } }, ...(req.user.branchId ? [{ branchIds: { has: req.user.branchId } }] : [])] }];
  }

  // Product masters read alphabetically (and by parent), like the reference screens; others newest first
  const orderBy = cfg.model === 'productMaster'
    ? (cfg.parentType ? [{ name: 'asc' }, { parent: { name: 'asc' } }] : [{ name: 'asc' }])
    : { createdAt: 'desc' };

  const [items, total] = await Promise.all([
    prisma[cfg.model].findMany({ where, skip, take: limit, orderBy, ...(cfg.include ? { include: cfg.include } : {}) }),
    prisma[cfg.model].count({ where }),
  ]);

  // Product masters: how many models / products / barcodes use each entry
  if (cfg.model === 'productMaster' && req.query.usage === 'true') {
    const usage = await usageFor(cfg.scope.type, items.map((i) => i.id));
    for (const i of items) i.usage = usage.get(i.id);
  }
  // Categories: label design names; design names: product names
  if (cfg.scope?.type === 'CATEGORY') await attachLabelDesigns(items);
  if (cfg.scope?.type === 'DESIGN_NAME') await attachProducts(items);

  res.json({ data: items, total, page, limit, pages: Math.ceil(total / limit) });
});

async function attachProducts(items) {
  const ids = [...new Set(items.map((i) => i.productId).filter(Boolean))];
  const products = ids.length ? await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const i of items) i.product = i.productId ? byId.get(i.productId) || null : null;
}

async function attachLabelDesigns(items) {
  const ids = [...new Set(items.map((i) => i.labelDesignId).filter(Boolean))];
  const designs = ids.length ? await prisma.productMaster.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const byId = new Map(designs.map((d) => [d.id, d]));
  for (const i of items) i.labelDesign = i.labelDesignId ? byId.get(i.labelDesignId) || null : null;
}

/**
 * POST /:entity/import-rows — product masters. Body { rows: [{ name, unitType?, labelDesign?, allowedBranches? }] }.
 * Matches existing entries by name (ignoring case) and updates them; other rows are created.
 * ?commit=true saves; otherwise returns the preview. Rows with errors are skipped.
 */
export const importMasterRows = asyncHandler(async (req, res) => {
  const cfg = getConfig(req.params.entity, res);
  if (!cfg) return;
  if (cfg.model !== 'productMaster' || cfg.parentType) return res.status(400).json({ error: 'Import is not available for this master' });
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows || rows.length === 0) return res.status(400).json({ error: 'The file has no rows' });
  if (rows.length > 2000) return res.status(400).json({ error: 'At most 2000 rows per file' });

  const type = cfg.scope.type;
  const extra = EXTRA_FIELDS[type] || [];
  const commit = req.query.commit === 'true';
  const [existing, designs, branches] = await Promise.all([
    prisma.productMaster.findMany({ where: { type }, select: { id: true, name: true } }),
    extra.includes('labelDesignId') ? prisma.productMaster.findMany({ where: { type: 'LABEL_DESIGN' }, select: { id: true, name: true } }) : [],
    extra.includes('branchIds') ? prisma.branch.findMany({ select: { id: true, name: true } }) : [],
  ]);
  const lc = (s) => String(s ?? '').trim().toLowerCase();
  const byName = new Map(existing.map((e) => [lc(e.name), e.id]));
  const designByName = new Map(designs.map((d) => [lc(d.name), d.id]));
  const branchByName = new Map(branches.map((b) => [lc(b.name), b.id]));

  const seen = new Set();
  const report = [];
  const result = { total: rows.length, created: 0, updated: 0, failed: 0, rows: report };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    const name = String(r.name ?? '').trim();
    const errors = [];
    if (!name) { if (Object.values(r).every((v) => !String(v ?? '').trim())) continue; errors.push('Name is required'); }
    if (name.length > 100) errors.push('Name is longer than 100 characters');
    if (name && seen.has(lc(name))) errors.push('Name appears more than once in the file');
    seen.add(lc(name));

    const data = { name };
    if (extra.includes('unitType')) {
      const u = String(r.unitType ?? '').trim().toUpperCase();
      if (u && !UNIT_TYPES.includes(u)) errors.push(`Unit type "${u}" is not one of ${UNIT_TYPES.join(', ')}`);
      data.unitType = u || null;
    }
    if (extra.includes('labelDesignId')) {
      const d = String(r.labelDesign ?? '').trim();
      data.labelDesignId = null;
      if (d && lc(d) !== 'default' && lc(d) !== 'system default') {
        data.labelDesignId = designByName.get(lc(d)) || null;
        if (!data.labelDesignId) errors.push(`Label design "${d}" is not in Label Design Master`);
      }
    }
    if (extra.includes('branchIds')) {
      data.branchIds = String(r.allowedBranches ?? '').split(/[;\n]/).map((s) => s.trim()).filter(Boolean).map((b) => {
        const id = branchByName.get(lc(b));
        if (!id) errors.push(`Branch "${b}" not found`);
        return id;
      }).filter(Boolean);
    }

    const id = byName.get(lc(name));
    const entry = { row: i + 2, name, action: errors.length ? 'error' : id ? 'update' : 'create', errors };
    report.push(entry);
    if (errors.length) { result.failed++; continue; }
    if (commit) {
      if (id) await prisma.productMaster.update({ where: { id }, data });
      else byName.set(lc(name), (await prisma.productMaster.create({ data: { ...data, type } })).id);
    }
    result[id ? 'updated' : 'created']++;
  }
  res.json(result);
});

// DELETE /:entity/:id — product masters only, and only when nothing uses the entry
export const deleteMaster = asyncHandler(async (req, res) => {
  const cfg = getConfig(req.params.entity, res);
  if (!cfg) return;
  if (cfg.model !== 'productMaster') return res.status(400).json({ error: 'This master cannot be deleted; set it inactive instead' });

  const existing = await prisma.productMaster.findFirst({ where: scoped(cfg, { id: req.params.id }) });
  if (!existing) return res.status(404).json({ error: 'Not found' });

  const blocker = await deleteBlocker(cfg.scope.type, existing.id);
  if (blocker) return res.status(409).json({ error: `"${existing.name}" cannot be deleted. ${blocker}` });

  await prisma.productMaster.delete({ where: { id: existing.id } });
  res.json({ deleted: true });
});

// GET /:entity/:id
export const getMaster = asyncHandler(async (req, res) => {
  const cfg = getConfig(req.params.entity, res);
  if (!cfg) return;

  const item = await prisma[cfg.model].findFirst({ where: scoped(cfg, { id: req.params.id }) });
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json(item);
});

// POST /:entity
export const createMaster = asyncHandler(async (req, res) => {
  const cfg = getConfig(req.params.entity, res);
  if (!cfg) return;

  const name = req.body.name?.trim();
  if (!name) return res.status(400).json({ error: 'name is required' });

  const data = await cleanProductFields(cfg, pick(req.body, cfg.createFields), true);

  // Duplicate check (product masters: same type and parent, ignoring case)
  const existing = await prisma[cfg.model].findFirst({ where: dupWhere(cfg, name, data.parentId) });
  if (existing) return res.status(409).json({ error: duplicateMessage(cfg, name) });

  data.name = name;
  Object.assign(data, cfg.scope || {});

  const item = await prisma[cfg.model].create({ data });
  res.status(201).json(item);
});

// PUT /:entity/:id
export const updateMaster = asyncHandler(async (req, res) => {
  const cfg = getConfig(req.params.entity, res);
  if (!cfg) return;

  const existing = await prisma[cfg.model].findFirst({ where: scoped(cfg, { id: req.params.id }) });
  if (!existing) return res.status(404).json({ error: 'Not found' });

  const name = req.body.name?.trim();
  const data = await cleanProductFields(cfg, pick(req.body, cfg.updateFields));

  const parentId = 'parentId' in data ? data.parentId : existing.parentId;
  if ((name && name !== existing.name) || parentId !== existing.parentId) {
    const dup = await prisma[cfg.model].findFirst({ where: { ...dupWhere(cfg, name || existing.name, parentId), NOT: { id: existing.id } } });
    if (dup) return res.status(409).json({ error: duplicateMessage(cfg, name || existing.name) });
  }
  if (data.parentId && data.parentId === existing.id) {
    return res.status(400).json({ error: 'An item cannot be its own parent' });
  }
  if (name) data.name = name;

  const item = await prisma[cfg.model].update({ where: { id: req.params.id }, data });
  res.json(item);
});

// PATCH /:entity/:id/toggle — activate / deactivate (soft)
export const toggleMaster = asyncHandler(async (req, res) => {
  const cfg = getConfig(req.params.entity, res);
  if (!cfg) return;

  if (!cfg.hasIsActive) {
    return res.status(400).json({ error: 'This entity does not support activation toggle' });
  }

  const existing = await prisma[cfg.model].findFirst({ where: scoped(cfg, { id: req.params.id }) });
  if (!existing) return res.status(404).json({ error: 'Not found' });

  const item = await prisma[cfg.model].update({
    where: { id: req.params.id },
    data: { isActive: !existing.isActive },
  });
  res.json(item);
});
