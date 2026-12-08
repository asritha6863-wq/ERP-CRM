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
  'design-names':       { type: 'DESIGN_NAME' },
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
};
for (const [entity, { type, parentType }] of Object.entries(PRODUCT_MASTERS)) {
  const fields = ['name', 'code', 'description', 'isActive', ...(parentType ? ['parentId'] : [])];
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
  if (cfg.parentType && ('parentId' in data ? !data.parentId : isCreate)) {
    // Sub-categories need a category, sub collections need a collection
    throw { statusCode: 400, message: `${PARENT_LABEL[cfg.parentType] || 'Parent'} is required` };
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

  const where = scoped(cfg, search
    ? { OR: cfg.searchFields.map((f) => ({ [f]: { contains: search, mode: 'insensitive' } })) }
    : {});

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

  res.json({ data: items, total, page, limit, pages: Math.ceil(total / limit) });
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
