import { describe, it, expect, vi, beforeEach } from 'vitest';

const { db, T } = vi.hoisted(() => {
  const T = {};
  let n = 0;
  const match = (row, where = {}) => Object.entries(where).every(([k, w]) => {
    if (k === 'OR') return w.some((x) => match(row, x));
    if (k === 'NOT') return !match(row, w);
    const v = row[k];
    if (w === null || typeof w !== 'object') return v === w;
    if ('equals' in w) return String(v).toLowerCase() === String(w.equals).toLowerCase();
    if ('contains' in w) return String(v || '').toLowerCase().includes(String(w.contains).toLowerCase());
    return true;
  });
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)),
    findFirst: async ({ where } = {}) => T[name].find((r) => match(r, where)) || null,
    findUnique: async ({ where }) => T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null,
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => { const r = { id: `${name}${++n}`, createdAt: new Date(), ...data }; T[name].push(r); return r; },
    update: async ({ where, data }) => Object.assign(T[name].find((r) => r.id === where.id), data),
    delete: async ({ where }) => { T[name].splice(T[name].findIndex((r) => r.id === where.id), 1); return {}; },
    upsert: async ({ where, create, update }) => { const r = T[name].find((x) => x.key === where.key); if (r) return Object.assign(r, update, { updatedAt: new Date() }); const c = { id: `${name}${++n}`, updatedAt: new Date(), ...create }; T[name].push(c); return c; },
  });
  const db = {};
  for (const t of ['appSetting', 'transactionType', 'purchaseType', 'processType']) db[t] = table(t);
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const sys = await import('../services/sysconfig.service.js');
const user = { id: 'u1' };
beforeEach(() => { for (const k of Object.keys(db)) T[k] = []; });

describe('settings', () => {
  it('returns defaults until saved; validates colours, page size and the scale pattern', async () => {
    expect(await sys.getSetting('invoice.sales')).toMatchObject({ headerTitle: 'TAX INVOICE', pageSize: 'A4', showLogo: true });
    await expect(sys.saveSetting(user, 'invoice.sales', { accentColor: 'green' })).rejects.toMatchObject({ message: expect.stringContaining('#10b981') });
    await expect(sys.saveSetting(user, 'invoice.sales', { pageSize: 'A3' })).rejects.toMatchObject({ message: 'Choose the page size' });
    expect(await sys.saveSetting(user, 'invoice.sales', { headerTitle: 'Estimate Bill', pageSize: 'A5', accentColor: '#DB2777', showLogo: false })).toMatchObject({ headerTitle: 'Estimate Bill', pageSize: 'A5', accentColor: '#db2777', showLogo: false });
    await expect(sys.saveSetting(user, 'scale', { regex: '[\\d.]+' })).rejects.toMatchObject({ message: expect.stringContaining('needs a group') });
    await expect(sys.saveSetting(user, 'scale', { regex: '([' })).rejects.toMatchObject({ message: expect.stringContaining('not a valid') });
    await expect(sys.saveSetting(user, 'scale', { baudRate: 1234 })).rejects.toMatchObject({ message: 'Choose the baud rate' });
    expect(await sys.saveSetting(user, 'scale', { baudRate: '2400', stabilityMs: 800, scaleName: 'Essae DS-852' })).toMatchObject({ baudRate: 2400, stabilityMs: 800, scaleName: 'Essae DS-852', regex: '([\\d.]+)' });
    await expect(sys.getSetting('nope')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('masters', () => {
  it('transaction types need a linked type and unique name; defaults are added once', async () => {
    await expect(sys.create('transaction-types', { name: 'Receipt For Jobwork' })).rejects.toMatchObject({ message: 'Choose the linked type' });
    expect(await sys.create('transaction-types', { name: 'Receipt For Jobwork', linkedType: 'RECEIPT' })).toMatchObject({ linkedLabel: 'Receipt', isActive: true });
    await expect(sys.create('transaction-types', { name: 'receipt for jobwork', linkedType: 'RECEIPT' })).rejects.toMatchObject({ message: expect.stringContaining('already exists') });
    expect(await sys.seed('transaction-types')).toEqual({ added: 9 });
    expect(await sys.seed('transaction-types')).toEqual({ added: 0 });
  });
  it('purchase types check the prefix and number; process names are upper case', async () => {
    await expect(sys.create('purchase-types', { name: 'Fix Purchase', prefix: 'P R' })).rejects.toMatchObject({ message: expect.stringContaining('Prefix') });
    expect(await sys.create('purchase-types', { name: 'Unfix Purchase', prefix: 'puf', nextNo: '1', weightTx: true, unfix: true })).toMatchObject({ prefix: 'PUF', nextNo: 1, weightTx: true, unfix: true });
    const p = await sys.create('process-types', { name: 'casting' });
    expect(p.name).toBe('CASTING');
    await expect(sys.setActive('process-types', p.id, false)).rejects.toMatchObject({ message: 'Process types have no status' });
    expect(await sys.remove('process-types', p.id)).toEqual({ deleted: true });
  });
});
