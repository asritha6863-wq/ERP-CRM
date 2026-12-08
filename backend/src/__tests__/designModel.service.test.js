import { describe, it, expect, vi, beforeEach } from 'vitest';

const masters = [
  { id: 'cat_dia',  type: 'CATEGORY',         name: 'Diamond',  parentId: null },
  { id: 'cat_gold', type: 'CATEGORY',         name: 'Gold',     parentId: null },
  { id: 'pc_gen',   type: 'PRODUCT_CATEGORY', name: 'Generic',  parentId: null },
  { id: 'sub_ring', type: 'SUB_CATEGORY',     name: 'Rings',    parentId: 'cat_dia' },
  { id: 'col_a',    type: 'COLLECTION',       name: 'Bridal',   parentId: null },
  { id: 'sc_a',     type: 'SUB_COLLECTION',   name: 'Bridal 2', parentId: 'col_a' },
  { id: 'size_12',  type: 'SIZE',             name: '12',       parentId: null },
  { id: 'rose',     type: 'METAL_COLOR',      name: 'Rose',     parentId: null },
  { id: 'k18',      type: 'PURITY',           name: '18K',      parentId: null },
];
let models = [];
const pick = (row, select) => (select ? Object.fromEntries(Object.keys(select).filter((k) => k in row).map((k) => [k, row[k]])) : row);

vi.mock('../utils/prisma.js', () => ({
  default: {
    productMaster: {
      findMany: async ({ where }) => masters.filter((m) => where.id.in.includes(m.id)),
      count:    async ({ where }) => masters.filter((m) => where.id.in.includes(m.id) && (!where.type || m.type === where.type)).length,
    },
    product: { findMany: async () => [], count: async ({ where }) => where.id.in.filter((id) => id === 'prod_1').length },
    branch:  { findMany: async () => [], count: async ({ where }) => where.id.in.filter((id) => id.startsWith('br_')).length },
    designModel: {
      findUnique: async ({ where, select }) => {
        const r = models.find((m) => (where.id ? m.id === where.id : m.designCode === where.designCode));
        return r ? pick(r, select) : null;
      },
      create: async ({ data }) => { const r = { id: `m${models.length + 1}`, isActive: true, ...data }; models.push(r); return r; },
      update: async ({ where, data }) => { const r = models.find((m) => m.id === where.id); Object.assign(r, data); return r; },
    },
  },
}));

const { createModel, updateModel } = await import('../services/designModel.service.js');
const user = { id: 'u1' };
const base = { name: 'Generic', categoryId: 'cat_dia', purityId: 'k18' };
const fails = (body, msg) => expect(createModel(user, { ...base, ...body })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining(msg) });

beforeEach(() => { models = []; });

describe('design models', () => {
  it('generates a design code: category + product category initials + name, then 5 digits', async () => {
    // Diamond (D) + Generic (G) + "GEN" from the name "Generic"
    const m = await createModel(user, { ...base, productCategoryId: 'pc_gen' });
    expect(m.designCode).toMatch(/^DGGEN-\d{5}$/);
  });

  it('keeps a typed design code in capitals and refuses duplicates', async () => {
    expect((await createModel(user, { ...base, designCode: 'dnkge-80061' })).designCode).toBe('DNKGE-80061');
    await fails({ designCode: 'DNKGE-80061' }, 'already used');
  });

  it('keeps the old code when the box is cleared on edit', async () => {
    const m = await createModel(user, { ...base, designCode: 'ABC-1' });
    expect((await updateModel(m.id, { ...base, designCode: '' })).designCode).toBe('ABC-1');
  });

  it('returns names for the chosen masters', async () => {
    const m = await createModel(user, { ...base, metalColorId: 'rose' });
    expect(m.category).toMatchObject({ name: 'Diamond' });
    expect(m.metalColor).toMatchObject({ name: 'Rose' });
  });

  it('requires a name and a category', async () => {
    await expect(createModel(user, { categoryId: 'cat_dia', purityId: 'k18' })).rejects.toMatchObject({ message: 'Model name is required' });
    await expect(createModel(user, { name: 'X', purityId: 'k18' })).rejects.toMatchObject({ message: 'Category is required' });
    await expect(createModel(user, { name: 'X', categoryId: 'cat_dia' })).rejects.toMatchObject({ message: 'Gold carat is required' });
  });

  it('accepts a touch code like #090500 and rejects odd characters', async () => {
    expect((await createModel(user, { ...base, touchCode: ' #090500 ' })).touchCode).toBe('#090500');
    await fails({ touchCode: '09 05' }, 'Touch code');
  });

  it('rejects a master of the wrong kind', () => fails({ brandId: 'rose' }, 'brand was not found'));
  it('checks sub-category belongs to the category', () => fails({ categoryId: 'cat_gold', subCategoryId: 'sub_ring' }, 'does not belong'));
  it('checks sub collection belongs to the collection', () => fails({ subCollectionId: 'sc_a' }, 'does not belong'));
  it('checks linked products, sizes and branches exist', async () => {
    await fails({ productIds: ['prod_x'] }, 'linked products was not found');
    await fails({ sizeIds: ['rose'] }, 'linked sizes was not found');
    await fails({ allowedBranchIds: ['nope'] }, 'branches was not found');
  });
  it('checks weights and percentages', async () => {
    await fails({ minWeight: 5, maxWeight: 2 }, 'Min weight');
    await fails({ mcPercent: 140 }, 'MC percentage');
    await fails({ mrpRate: -1 }, 'MRP rate');
  });
  it('validates stone rows', async () => {
    await fails({ stones: [{ shape: 'Round' }] }, 'stone name is required');
    await fails({ stones: [{ stone: 'Diamond', pieces: 1.5 }] }, 'whole number');
    const m = await createModel(user, { ...base, stones: [{ stone: ' Diamond ', shape: 'Round', pieces: '12', weight: '0.36', ratePerCt: '45000' }] });
    expect(m.stones).toEqual([{ stone: 'Diamond', shape: 'Round', pieces: 12, weight: 0.36, ratePerCt: 45000 }]);
  });
  it('limits images to three valid pictures', async () => {
    const img = 'data:image/jpeg;base64,AAAA';
    await fails({ images: [img, img, img, img] }, 'At most 3 images');
    await fails({ images: ['data:text/html;base64,AAAA'] }, 'JPEG, PNG or WebP');
  });
  it('falls back to safe defaults for unknown options', async () => {
    const m = await createModel(user, { ...base, mcMode: 'X', taxType: 'Y' });
    expect(m).toMatchObject({ mcMode: 'MANUAL', taxType: 'INCLUSIVE' });
  });
});
