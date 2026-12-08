import { describe, it, expect, vi, beforeEach } from 'vitest';

// Fake database: product masters plus the tables that use them
let masters = [];
let models = [];
let products = [];
let pieces = [];
const eqName = (cond, name) => (typeof cond === 'object' ? cond.equals.toLowerCase() === name.toLowerCase() : cond === name);
const matches = (m, w) => (!w.id || m.id === w.id) && (!w.type || m.type === w.type)
  && (w.name === undefined || eqName(w.name, m.name))
  && (!('parentId' in w) || (w.parentId?.in ? w.parentId.in.includes(m.parentId) : m.parentId === w.parentId))
  && (!w.NOT || m.id !== w.NOT.id);
const groupBy = (rows) => async ({ by: [col], where }) => {
  const counts = {};
  for (const r of rows()) if (where[col].in.includes(r[col])) counts[r[col]] = (counts[r[col]] || 0) + 1;
  return Object.entries(counts).map(([k, n]) => ({ [col]: k, _count: { _all: n } }));
};

vi.mock('../utils/prisma.js', () => ({
  default: {
    productMaster: {
      findFirst: async ({ where }) => masters.find((m) => matches(m, where)) || null,
      findMany: async () => masters,
      count: async ({ where }) => masters.filter((m) => matches(m, where)).length,
      create: async ({ data }) => { const r = { id: `pm${masters.length + 1}`, parentId: null, isActive: true, ...data }; masters.push(r); return r; },
      update: async ({ where, data }) => Object.assign(masters.find((m) => m.id === where.id), data),
      delete: async ({ where }) => { masters = masters.filter((m) => m.id !== where.id); },
      groupBy: async ({ where }) => {
        const counts = {};
        for (const m of masters) if (m.type === where.type && where.parentId.in.includes(m.parentId)) counts[m.parentId] = (counts[m.parentId] || 0) + 1;
        return Object.entries(counts).map(([parentId, n]) => ({ parentId, _count: { _all: n } }));
      },
    },
    designModel: {
      groupBy: groupBy(() => models),
      count: async ({ where }) => models.filter((m) => (where.sizeIds ? (m.sizeIds || []).includes(where.sizeIds.has) : (m.mcTouchRates || []).some((t) => t.purityId === where.mcTouchRates.array_contains[0].purityId))).length,
    },
    product:    { groupBy: groupBy(() => products) },
    branch:     { count: async ({ where }) => where.id.in.filter((id) => id.startsWith('br')).length, findMany: async () => [{ id: 'br1', name: 'Main' }] },
    stockPiece: { groupBy: groupBy(() => pieces) },
  },
}));

const ctrl = await import('../controllers/masters.controller.js');

// Runs an express handler and returns { status, body }
const call = (handler, { params = {}, body = {}, query = {} } = {}) => new Promise((resolve, reject) => {
  const res = {
    statusCode: 200,
    status(c) { this.statusCode = c; return this; },
    json(b) { resolve({ status: this.statusCode, body: b }); },
  };
  handler({ params, body, query, user: { role: 'ADMIN' } }, res, (err) => (err ? resolve({ status: err.statusCode || 500, body: { error: err.message } }) : reject(new Error('next() without error'))));
});

beforeEach(() => {
  masters = [
    { id: 'gold', type: 'CATEGORY', name: 'Gold', parentId: null, isActive: true },
    { id: 'plat', type: 'CATEGORY', name: 'Platinum', parentId: null, isActive: true },
  ];
  models = []; products = []; pieces = [];
});

describe('product masters', () => {
  it('allows the same sub-category name under different categories', async () => {
    expect((await call(ctrl.createMaster, { params: { entity: 'sub-categories' }, body: { name: 'Plain', parentId: 'gold' } })).status).toBe(201);
    expect((await call(ctrl.createMaster, { params: { entity: 'sub-categories' }, body: { name: 'Plain', parentId: 'plat' } })).status).toBe(201);
    const dup = await call(ctrl.createMaster, { params: { entity: 'sub-categories' }, body: { name: 'PLAIN', parentId: 'gold' } });
    expect(dup).toMatchObject({ status: 409, body: { error: '"PLAIN" already exists under this parent' } });
  });

  it('needs a category for a sub-category', async () => {
    const r = await call(ctrl.createMaster, { params: { entity: 'sub-categories' }, body: { name: 'Enamel' } });
    expect(r).toMatchObject({ status: 400, body: { error: 'Category is required' } });
  });

  it('treats names that differ only in case as duplicates', async () => {
    const r = await call(ctrl.createMaster, { params: { entity: 'categories' }, body: { name: 'GOLD' } });
    expect(r.status).toBe(409);
  });

  it('saves the lab Active Status box', async () => {
    const r = await call(ctrl.createMaster, { params: { entity: 'labs' }, body: { name: 'IGI', isActive: false } });
    expect(r.body).toMatchObject({ name: 'IGI', type: 'LAB', isActive: false });
  });

  it('counts models, products, barcodes and sub-entries in the list', async () => {
    masters.push({ id: 'sub1', type: 'SUB_CATEGORY', name: 'Plain', parentId: 'gold' });
    models = [{ categoryId: 'gold' }, { categoryId: 'gold' }];
    products = [{ categoryId: 'gold' }];
    const r = await call(ctrl.listMaster, { params: { entity: 'categories' }, query: { usage: 'true' } });
    expect(r.body.data.find((m) => m.id === 'gold').usage).toEqual({ models: 2, products: 1, barcodes: 0, categories: 0, children: 1 });
  });

  it('saves unit type, label design and allowed branches on a category', async () => {
    masters.push({ id: 'lbl', type: 'LABEL_DESIGN', name: 'Gold SKU', parentId: null });
    const r = await call(ctrl.createMaster, { params: { entity: 'categories' }, body: { name: 'Bullion', unitType: 'g', labelDesignId: 'lbl', branchIds: ['br1', 'br1'] } });
    expect(r.body).toMatchObject({ name: 'Bullion', unitType: 'G', labelDesignId: 'lbl', branchIds: ['br1'] });
  });

  it('rejects an unknown unit type, label design or branch', async () => {
    const bad = async (body, msg) => {
      const r = await call(ctrl.createMaster, { params: { entity: 'categories' }, body: { name: `X${Math.random()}`, ...body } });
      expect(r.status).toBe(400);
      expect(r.body.error).toContain(msg);
    };
    await bad({ unitType: 'LITRE' }, 'Unit type');
    await bad({ labelDesignId: 'gold' }, 'label design was not found');
    await bad({ branchIds: ['nowhere'] }, 'branches was not found');
  });

  it('hides branch-limited categories from staff of other branches', async () => {
    let seenWhere;
    const prisma = (await import('../utils/prisma.js')).default;
    prisma.productMaster.findMany = async ({ where }) => { seenWhere = where; return []; };
    prisma.productMaster.count = async () => 0;
    await new Promise((resolve) => ctrl.listMaster({ params: { entity: 'categories' }, query: {}, user: { role: 'SALES', branchId: 'br2' } }, { json: resolve, status() { return this; } }, resolve));
    expect(seenWhere.AND[0].OR).toEqual([{ branchIds: { isEmpty: true } }, { branchIds: { has: 'br2' } }]);
  });
});

describe('category CSV import', () => {
  const setup = async () => {
    const prisma = (await import('../utils/prisma.js')).default;
    prisma.productMaster.findMany = async ({ where } = {}) => masters.filter((m) => !where?.type || m.type === where.type);
    masters.push({ id: 'lbl', type: 'LABEL_DESIGN', name: 'Gold SKU', parentId: null });
  };

  it('previews creates, updates and errors without saving', async () => {
    await setup();
    const before = masters.length;
    const r = await call(ctrl.importMasterRows, { params: { entity: 'categories' }, body: { rows: [
      { name: 'gold', unitType: 'G', labelDesign: 'Gold SKU' },
      { name: 'Bullion', unitType: 'G', labelDesign: 'Default' },
      { name: 'Silver', unitType: 'LITRE', labelDesign: 'Fancy' },
      { name: 'BULLION' },
    ] } });
    expect(r.body).toMatchObject({ created: 1, updated: 1, failed: 2 });
    expect(r.body.rows[2].errors).toEqual(['Unit type "LITRE" is not one of G, MG, KG, CT, CENT, PCS, PAIR', 'Label design "Fancy" is not in Label Design Master']);
    expect(r.body.rows[3].errors[0]).toContain('more than once');
    expect(masters.length).toBe(before);
  });

  it('saves good rows on commit', async () => {
    await setup();
    await call(ctrl.importMasterRows, { params: { entity: 'categories' }, query: { commit: 'true' }, body: { rows: [
      { name: 'Gold', labelDesign: 'gold sku' }, { name: 'Bullion', unitType: 'g' },
    ] } });
    expect(masters.find((m) => m.id === 'gold').labelDesignId).toBe('lbl');
    expect(masters.find((m) => m.name === 'Bullion')).toMatchObject({ type: 'CATEGORY', unitType: 'G' });
  });

  it('deletes an unused entry and refuses one that is in use', async () => {
    models = [{ categoryId: 'gold' }];
    const blocked = await call(ctrl.deleteMaster, { params: { entity: 'categories', id: 'gold' } });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toContain('Used by 1 model');
    const ok = await call(ctrl.deleteMaster, { params: { entity: 'categories', id: 'plat' } });
    expect(ok.body).toEqual({ deleted: true });
    expect(masters.map((m) => m.id)).toEqual(['gold']);
  });

  it('refuses to delete a lab that has barcodes', async () => {
    masters.push({ id: 'igi', type: 'LAB', name: 'IGI', parentId: null });
    pieces = [{ labId: 'igi' }, { labId: 'igi' }];
    const r = await call(ctrl.deleteMaster, { params: { entity: 'labs', id: 'igi' } });
    expect(r.body.error).toContain('2 barcodes');
  });

  it('refuses to delete a purity used in touch wise rates', async () => {
    masters.push({ id: 'k18', type: 'PURITY', name: '18K', parentId: null });
    models = [{ mcTouchRates: [{ purityId: 'k18', mcPercent: 14 }] }];
    const r = await call(ctrl.deleteMaster, { params: { entity: 'purities', id: 'k18' } });
    expect(r.status).toBe(409);
  });
});
