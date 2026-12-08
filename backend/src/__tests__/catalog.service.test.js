import { describe, it, expect, vi, beforeEach } from 'vitest';

let models = [];
let pieces = [];
const calls = {};
const db = {
  designModel: {
    count: async (a) => { calls.where = a.where; return models.length; },
    findMany: async (a) => {
      calls.findMany = a;
      let rows = models;
      if (a.where?.id?.in) rows = rows.filter((m) => a.where.id.in.includes(m.id));
      return a.take && !a.where?.id ? rows.slice(a.skip || 0, (a.skip || 0) + a.take) : rows;
    },
  },
  stockPiece: {
    groupBy: async ({ by, where }) => {
      const list = pieces.filter((p) => where.modelId.in.includes(p.modelId) && (!where.status || p.status === where.status));
      const key = (p) => by.map((k) => p[k]).join('|');
      const groups = new Map();
      list.forEach((p) => groups.set(key(p), { ...Object.fromEntries(by.map((k) => [k, p[k]])), _count: { _all: (groups.get(key(p))?._count._all || 0) + 1 } }));
      return [...groups.values()];
    },
  },
  productMaster: { findMany: async () => [{ id: 'gold', name: 'Gold' }, { id: 'bangle', name: 'Bangles' }] },
};
vi.mock('../utils/prisma.js', () => ({ default: db }));
const catalog = await import('../services/catalog.service.js');

const day = 86400000;
const model = (id, o = {}) => ({ id, name: `Model ${id}`, designCode: id.toUpperCase(), thumb: null, mrpRate: null, pieceRate: null, taxType: 'INCLUSIVE',
  minWeight: null, maxWeight: null, categoryId: 'gold', productCategoryId: 'bangle', purityId: null, createdAt: new Date(Date.now() - 90 * day), ...o });

beforeEach(() => { models = []; pieces = []; });

describe('catalog badges', () => {
  it('bestseller beats new, new beats ships fast', () => {
    const now = Date.now();
    expect(catalog.badgeFor({ createdAt: new Date(now) }, { sold: 3, inStock: 1 }, now)).toBe('BESTSELLER');
    expect(catalog.badgeFor({ createdAt: new Date(now - 10 * day) }, { sold: 0, inStock: 1 }, now)).toBe('NEW');
    expect(catalog.badgeFor({ createdAt: new Date(now - 40 * day) }, { sold: 2, inStock: 1 }, now)).toBe('SHIPS_FAST');
    expect(catalog.badgeFor({ createdAt: new Date(now - 40 * day) }, { sold: 0, inStock: 0 }, now)).toBeNull();
  });
});

describe('catalog list', () => {
  it('builds cards with price, names, stock and badge', async () => {
    models = [model('a', { mrpRate: 44262.12 }), model('b', { pieceRate: 999 })];
    pieces = [{ modelId: 'a', status: 'IN_STOCK' }, { modelId: 'a', status: 'IN_STOCK' }];
    const r = await catalog.listCatalog({ role: 'ADMIN' }, {});
    expect(r.total).toBe(2);
    expect(r.data[0]).toMatchObject({ id: 'a', price: 44262.12, inStock: 2, badge: 'SHIPS_FAST', category: 'Gold', productCategory: 'Bangles' });
    expect(r.data[1]).toMatchObject({ price: 999, inStock: 0, badge: null });
    expect(r.data[0]).not.toHaveProperty('mcPercent');
  });
  it('limits non-admin staff to models allowed for their branch, and only active ones', async () => {
    await catalog.listCatalog({ role: 'SALES', branchId: 'br1' }, { search: 'bangle', inStock: 'true' });
    const and = calls.where.AND;
    expect(and).toContainEqual({ isActive: true });
    expect(and).toContainEqual({ OR: [{ allowedBranchIds: { isEmpty: true } }, { allowedBranchIds: { has: 'br1' } }] });
    expect(and).toContainEqual({ stockPieces: { some: { status: 'IN_STOCK' } } });
  });
  it('popular sort puts the most sold first', async () => {
    models = [model('a'), model('b'), model('c')];
    pieces = [{ modelId: 'b', status: 'SOLD' }, { modelId: 'b', status: 'SOLD' }, { modelId: 'c', status: 'SOLD' }];
    const r = await catalog.listCatalog({ role: 'ADMIN' }, { sort: 'popular' });
    expect(r.data.map((d) => d.id)).toEqual(['b', 'c', 'a']);
  });
  it('price filter uses MRP, or piece rate when there is no MRP', async () => {
    await catalog.listCatalog({ role: 'ADMIN' }, { priceMin: '1000', priceMax: '5000' });
    expect(calls.where.AND).toContainEqual({ OR: [{ mrpRate: { gte: 1000, lte: 5000 } }, { mrpRate: null, pieceRate: { gte: 1000, lte: 5000 } }] });
  });
});
