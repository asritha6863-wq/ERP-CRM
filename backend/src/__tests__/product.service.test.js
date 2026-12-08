import { describe, it, expect, vi, beforeEach } from 'vitest';

// In-memory stand-in for the two tables the service touches
const masters = {
  cat_gold:   { id: 'cat_gold',   type: 'CATEGORY', name: 'Gold' },
  cat_silver: { id: 'cat_silver', type: 'CATEGORY', name: 'Silver' },
  pur_18k:    { id: 'pur_18k',    type: 'PURITY',   name: '18K' },
  pur_9k:     { id: 'pur_9k',     type: 'PURITY',   name: '9K' },
  brand_1:    { id: 'brand_1',    type: 'BRAND',    name: 'Nishka' },
};
let products = [];

vi.mock('../utils/prisma.js', () => ({
  default: {
    productMaster: {
      findFirst:  async ({ where }) => { const m = masters[where.id]; return m && m.type === where.type ? m : null; },
      findUnique: async ({ where }) => masters[where.id] || null,
    },
    product: {
      findUnique: async ({ where }) => products.find((p) => (where.id ? p.id === where.id : p.code === where.code)) || null,
      create: async ({ data }) => { const p = { id: `p${products.length + 1}`, ...data }; products.push(p); return p; },
      update: async ({ where, data }) => { const p = products.find((x) => x.id === where.id); Object.assign(p, data); return p; },
    },
  },
}));

const { createProduct, updateProduct } = await import('../services/product.service.js');
const user = { id: 'u1' };

beforeEach(() => { products = []; });

describe('product code generation', () => {
  it('builds codes like the reference catalogue', async () => {
    expect((await createProduct(user, { name: 'Hook', categoryId: 'cat_gold', purityId: 'pur_18k' })).code).toBe('GHK18K');
    expect((await createProduct(user, { name: 'Back Chain', categoryId: 'cat_gold', purityId: 'pur_9k' })).code).toBe('GBC9K');
    expect((await createProduct(user, { name: 'Waist Chain', categoryId: 'cat_silver' })).code).toBe('SWC');
  });

  it('adds a suffix when the generated code is taken', async () => {
    await createProduct(user, { name: 'Hook', categoryId: 'cat_gold', purityId: 'pur_18k' });
    expect((await createProduct(user, { name: 'Hook', categoryId: 'cat_gold', purityId: 'pur_18k' })).code).toBe('GHK18K-2');
  });

  it('keeps a code the user typed, in capitals', async () => {
    expect((await createProduct(user, { name: 'Ring', code: 'rng-01', categoryId: 'cat_gold' })).code).toBe('RNG-01');
  });

  it('keeps the old code when the code box is cleared on edit', async () => {
    const p = await createProduct(user, { name: 'Hook', categoryId: 'cat_gold', purityId: 'pur_18k' });
    expect((await updateProduct(p.id, { name: 'Hook Big', code: '', categoryId: 'cat_gold' })).code).toBe('GHK18K');
  });
});

describe('product validation', () => {
  const base = { name: 'Ring', categoryId: 'cat_gold' };
  const fails = (body, msg) => expect(createProduct(user, { ...base, ...body })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining(msg) });

  it('requires a name and a category', async () => {
    await expect(createProduct(user, { categoryId: 'cat_gold' })).rejects.toMatchObject({ message: 'Product name is required' });
    await expect(createProduct(user, { name: 'Ring' })).rejects.toMatchObject({ message: 'Category is required' });
  });

  it('rejects a master of the wrong kind', () => fails({ categoryId: 'pur_18k' }, 'category was not found'));
  it('rejects a bad HSN code', () => fails({ hsnCode: '71A' }, 'HSN code'));
  it('rejects GST over 100%', () => fails({ gstRate: 120 }, 'GST rate'));
  it('rejects negative cost price', () => fails({ costPrice: -5 }, 'Cost price'));
  it('rejects a fractional unit quantity', () => fails({ unitQty: 1.5 }, 'whole number'));
  it('rejects a duplicate code', async () => {
    await createProduct(user, { ...base, code: 'RNG1' });
    await fails({ code: 'rng1' }, 'already used');
  });
  it('rejects a non-image photo', () => fails({ photo: 'data:text/html;base64,PGI+' }, 'Photo'));

  it('checks tag weights only when default tag weight is enabled', async () => {
    await fails({ defaultTagWeightEnabled: true }, 'Default tag weight is required');
    await fails({ defaultTagWeightEnabled: true, minTagWeight: 2, maxTagWeight: 1, defaultTagWeight: 1.5 }, 'Min tag weight');
    await fails({ defaultTagWeightEnabled: true, minTagWeight: 1, maxTagWeight: 2, defaultTagWeight: 3 }, 'above the max');
    const p = await createProduct(user, { ...base, defaultTagWeightEnabled: false, defaultTagWeight: 9 });
    expect(p.defaultTagWeight).toBeNull();
  });

  it('saves numbers and switches with defaults', async () => {
    const p = await createProduct(user, { ...base, gstRate: '3', baseTouch: '75', nonBarcode: 1, taxOn: 'NONSENSE' });
    expect(p).toMatchObject({ gstRate: 3, baseTouch: 75, unitQty: 1, nonBarcode: true, oldStock: false, taxOn: 'TAXABLE_VALUE' });
  });
});
