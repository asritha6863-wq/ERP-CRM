import prisma from '../utils/prisma.js';

// Where each product master type is used: [table, column, counter name]
const SCALAR_USES = {
  CATEGORY:         [['designModel', 'categoryId', 'models'], ['product', 'categoryId', 'products']],
  PRODUCT_CATEGORY: [['designModel', 'productCategoryId', 'models']],
  SUB_CATEGORY:     [['designModel', 'subCategoryId', 'models']],
  BRAND:            [['product', 'brandId', 'products'], ['designModel', 'brandId', 'models']],
  GENDER:           [['designModel', 'genderId', 'models']],
  COLLECTION:       [['designModel', 'collectionId', 'models']],
  SUB_COLLECTION:   [['designModel', 'subCollectionId', 'models']],
  WORKSTYLE:        [['designModel', 'workstyleId', 'models']],
  ARTICLE:          [['designModel', 'articleId', 'models']],
  FORM:             [['designModel', 'formId', 'models']],
  METAL_COLOR:      [['designModel', 'metalColorId', 'models']],
  DESIGN_NAME:      [['designModel', 'designNameId', 'models']],
  PURITY:           [['product', 'purityId', 'products'], ['designModel', 'purityId', 'models']],
  SUPPLIER:         [['designModel', 'supplierId', 'models']],
  LAB:              [['stockPiece', 'labId', 'barcodes']],
  LABEL_DESIGN:     [['productMaster', 'labelDesignId', 'categories']],
};
// Types whose entries can be parents of another type
const CHILD_TYPE = { CATEGORY: 'SUB_CATEGORY', COLLECTION: 'SUB_COLLECTION' };

/**
 * Usage counts for many master entries of one type, for the list screens.
 * Returns Map(id → { models, products, barcodes, children }).
 */
export async function usageFor(type, ids) {
  const out = new Map(ids.map((id) => [id, { models: 0, products: 0, barcodes: 0, categories: 0, children: 0 }]));
  if (!ids.length) return out;
  const jobs = (SCALAR_USES[type] || []).map(async ([table, column, counter]) => {
    const groups = await prisma[table].groupBy({ by: [column], where: { [column]: { in: ids } }, _count: { _all: true } });
    for (const g of groups) out.get(g[column])[counter] += g._count._all;
  });
  if (type === 'SIZE') {
    // Sizes are stored as a list on each model
    jobs.push(...ids.map(async (id) => { out.get(id).models += await prisma.designModel.count({ where: { sizeIds: { has: id } } }); }));
  }
  if (CHILD_TYPE[type]) {
    jobs.push((async () => {
      const groups = await prisma.productMaster.groupBy({ by: ['parentId'], where: { type: CHILD_TYPE[type], parentId: { in: ids } }, _count: { _all: true } });
      for (const g of groups) out.get(g.parentId).children = g._count._all;
    })());
  }
  await Promise.all(jobs);
  return out;
}

/** Why an entry cannot be deleted, or null when nothing uses it. */
export async function deleteBlocker(type, id) {
  const u = (await usageFor(type, [id])).get(id);
  if (type === 'PURITY') {
    // Also used inside touch wise making charge rows
    u.models += await prisma.designModel.count({ where: { mcTouchRates: { array_contains: [{ purityId: id }] } } });
  }
  const parts = [
    u.models && `${u.models} model${u.models === 1 ? '' : 's'}`,
    u.products && `${u.products} product${u.products === 1 ? '' : 's'}`,
    u.barcodes && `${u.barcodes} barcode${u.barcodes === 1 ? '' : 's'}`,
    u.categories && `${u.categories} categor${u.categories === 1 ? 'y' : 'ies'}`,
    u.children && `${u.children} sub-entr${u.children === 1 ? 'y' : 'ies'}`,
  ].filter(Boolean);
  return parts.length ? `Used by ${parts.join(', ')}. Remove those links first, or set it inactive instead.` : null;
}
