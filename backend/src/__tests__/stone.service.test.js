import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'AND') return w.every((x) => match(row, x));
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'NOT') return !match(row, w);
    const v = row[k];
    if (w === null) return v == null;
    if (typeof w !== 'object') return v === w;
    if ('in' in w) return w.in.includes(v);
    if ('equals' in w) return String(v).toLowerCase() === String(w.equals).toLowerCase();
    if ('contains' in w) return String(v || '').toLowerCase().includes(String(w.contains).toLowerCase());
    return true;
  });
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)),
    findFirst: async ({ where } = {}) => T[name].find((r) => match(r, where)) || null,
    findUnique: async ({ where }) => T[name].find((r) => r.id === where.id) || null,
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => { const r = { id: `${name}${++n}`, createdAt: new Date(Date.now() + n), ...data }; T[name].push(r); return r; },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    delete: async ({ where }) => { T[name].splice(T[name].findIndex((r) => r.id === where.id), 1); return {}; },
    groupBy: async ({ by, where }) => { const m = new Map(); for (const r of T[name].filter((x) => match(x, where))) m.set(r[by[0]], (m.get(r[by[0]]) || 0) + 1); return [...m].map(([k, c]) => ({ [by[0]]: k, _count: { _all: c } })); },
  });
  const db = { stoneAttribute: table('stoneAttribute'), stone: table('stone'), branch: table('branch') };
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const st = await import('../services/stone.service.js');
const user = { id: 'u1' };

beforeEach(() => {
  T.stoneAttribute = [{ id: 'tGold', kind: 'TYPE', name: 'GOLD' }, { id: 'tPolki', kind: 'TYPE', name: 'POLKI' }, { id: 'cEF', kind: 'COLOR', name: 'EF' }, { id: 'shRound', kind: 'SHAPE', name: 'ROUND' }];
  T.stone = [];
  T.branch = [{ id: 'b1', name: 'Momentous Gold' }];
});

describe('stone attributes', () => {
  it('values are upper-case and unique per kind', async () => {
    expect(await st.addAttribute({ kind: 'CUT', name: 'ex/vg' })).toMatchObject({ kind: 'CUT', name: 'EX/VG' });
    await expect(st.addAttribute({ kind: 'COLOR', name: 'ef' })).rejects.toMatchObject({ message: '"EF" is already in the list' });
    await expect(st.addAttribute({ kind: 'NOPE', name: 'x' })).rejects.toMatchObject({ message: 'Unknown attribute type' });
  });
  it('a value used by a stone cannot be deleted', async () => {
    await st.createStone(user, { name: 'AD Stone', typeId: 'tGold', colorId: 'cEF' });
    await expect(st.deleteAttribute('cEF')).rejects.toMatchObject({ message: '"EF" is used by 1 stone; change those stones first' });
    expect((await st.listAttributes({ kind: 'COLOR' }))[0].stones).toBe(1);
  });
});

describe('stones', () => {
  it('creates a stone with its grading; attributes must be the right kind', async () => {
    const s = await st.createStone(user, { name: 'amethyst', typeId: 'tPolki', branchId: 'b1', defaultRate: '1500', caratFrom: '0.5', caratTo: '1', colorId: 'cEF', shapeId: 'shRound' });
    expect(s).toMatchObject({ name: 'AMETHYST', type: 'POLKI', branch: 'Momentous Gold', defaultRate: 1500, caratFrom: 0.5, caratTo: 1 });
    expect(s.attributes.map((a) => a.name)).toEqual(['ROUND', 'EF']);
    await expect(st.createStone(user, { name: 'X', typeId: 'tGold', colorId: 'shRound' })).rejects.toMatchObject({ message: 'The color chosen was not found' });
    await expect(st.createStone(user, { name: 'X', typeId: 'tGold', caratFrom: '2', caratTo: '1' })).rejects.toMatchObject({ message: 'Carat To cannot be less than Carat From' });
  });
  it('the same name may exist per type and branch, but not twice', async () => {
    await st.createStone(user, { name: 'Amethyst', typeId: 'tGold' });
    await st.createStone(user, { name: 'Amethyst', typeId: 'tPolki' });
    await st.createStone(user, { name: 'Amethyst', typeId: 'tGold', branchId: 'b1' });
    await expect(st.createStone(user, { name: 'AMETHYST', typeId: 'tGold' })).rejects.toMatchObject({ message: 'AMETHYST already exists for this type and branch' });
    expect((await st.listStones({ branchId: 'GLOBAL' })).total).toBe(2);
    expect((await st.listStones({ search: 'polki' })).total).toBe(1);
  });
  it('import checks every row first, then creates the valid ones', async () => {
    const rows = [{ name: 'Ruby', type: 'gold', color: 'EF', rate: 900 }, { name: 'Pearl', type: 'Silver' }, { name: 'Onyx', type: 'GOLD', branch: 'Nowhere' }];
    const check = await st.importStones(user, rows, false);
    expect(check).toMatchObject({ total: 3, valid: 1, created: 0 });
    expect(check.errors.map((e) => [e.row, e.error])).toEqual([[3, 'type "Silver" is not in Stone Attributes'], [4, 'branch "Nowhere" not found']]);
    expect((await st.importStones(user, rows, true)).created).toBe(1);
    expect(T.stone[0]).toMatchObject({ name: 'RUBY', colorId: 'cEF', defaultRate: '900.00' });
  });
});
