import { describe, it, expect, vi, beforeEach } from 'vitest';

// Small in-memory stand-in for the tables the supplier service touches
const { db, T } = vi.hoisted(() => {
  const T = {};
  const val = (row, k) => row[k];
  const match = (row, w = {}) => Object.entries(w).every(([k, v]) => {
    if (k === 'AND') return v.every((x) => match(row, x));
    if (k === 'OR') return v.some((x) => match(row, x));
    if (k === 'NOT') return !match(row, v);
    if (k === 'profile') return match(T.supplierProfile.find((p) => p.id === row.profileId) || {}, v);
    if (k === 'supplierProfile') { const p = T.supplierProfile.find((x) => x.supplierId === row.id); return v === null ? !p : !!p && match(p, v); }
    const x = val(row, k);
    if (v && typeof v === 'object') {
      if ('equals' in v) return String(x || '').toLowerCase() === String(v.equals).toLowerCase();
      if ('contains' in v) return String(x || '').toLowerCase().includes(String(v.contains).toLowerCase());
      if ('startsWith' in v) return String(x || '').startsWith(v.startsWith);
      if ('in' in v) return v.in.includes(x);
      if ('not' in v) return v.not === null ? x != null : x !== v.not;
    }
    return v === null ? x == null : x === v;
  });
  let n = 0;
  const withProfile = (s) => { if (!s) return s; const p = T.supplierProfile.find((x) => x.supplierId === s.id); return { ...s, supplierProfile: p ? { ...p, group: T.supplierGroup.find((g) => g.id === p.groupId) || null, documents: T.supplierDocument.filter((d) => d.profileId === p.id) } : null }; };
  const table = (name) => ({
    findMany: async ({ where } = {}) => T[name].filter((r) => match(r, where)).map((r) => (name === 'productMaster' ? withProfile(r) : r)),
    findFirst: async ({ where } = {}) => { const r = T[name].find((x) => match(x, where)); if (!r) return null; if (name === 'productMaster') return withProfile(r); if (name === 'supplierProfile') return { ...r, supplier: T.productMaster.find((s) => s.id === r.supplierId) }; return r; },
    findUnique: async ({ where }) => T[name].find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null,
    count: async ({ where } = {}) => T[name].filter((r) => match(r, where)).length,
    create: async ({ data }) => {
      const { supplierProfile, ...rest } = data;
      const r = { id: `${name}${++n}`, createdAt: new Date(), ...rest };
      T[name].push(r);
      if (supplierProfile?.create) T.supplierProfile.push({ id: `sp${++n}`, supplierId: r.id, ...supplierProfile.create });
      return r;
    },
    update: async ({ where, data }) => {
      const r = T[name].find((x) => x.id === where.id);
      const { supplierProfile, ...rest } = data;
      Object.assign(r, rest);
      if (supplierProfile?.upsert) {
        const p = T.supplierProfile.find((x) => x.supplierId === r.id);
        if (p) Object.assign(p, supplierProfile.upsert.update); else T.supplierProfile.push({ id: `sp${++n}`, supplierId: r.id, ...supplierProfile.upsert.create });
      }
      return r;
    },
    delete: async ({ where }) => { T[name].splice(T[name].findIndex((x) => x.id === where.id), 1); return {}; },
  });
  const db = {};
  for (const t of ['productMaster', 'supplierProfile', 'supplierGroup', 'supplierDocument', 'user', 'designModel', 'purchaseOrder', 'purchaseReceipt', 'stockReceipt', 'purchaseBill', 'oldGoldSale', 'jobWorkIssue', 'approvalMemo']) db[t] = table(t);
  db.supplierGroup.findMany = async () => T.supplierGroup.map((g) => ({ ...g, _count: { suppliers: T.supplierProfile.filter((p) => p.groupId === g.id).length } }));
  db.supplierGroup.findUnique = async ({ where }) => { const g = T.supplierGroup.find((x) => x.id === where.id); return g && { ...g, _count: { suppliers: T.supplierProfile.filter((p) => p.groupId === g.id).length } }; };
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const sp = await import('../services/inventory/supplier.service.js');
const user = { id: 'u1' };
const GSTIN = '27AAPFU0939F1ZV'; // published sample GSTIN (Maharashtra)

beforeEach(() => {
  for (const k of ['productMaster', 'supplierProfile', 'supplierGroup', 'supplierDocument', 'designModel', 'purchaseOrder', 'purchaseReceipt', 'stockReceipt', 'purchaseBill', 'oldGoldSale', 'jobWorkIssue', 'approvalMemo']) T[k] = [];
  T.user = [{ id: 'u1', name: 'Admin', isActive: true }, { id: 'u2', name: 'Midhun', isActive: true }];
});

describe('GSTIN lookup', () => {
  it('accepts a valid GSTIN and reads the state and PAN from it', () => {
    expect(sp.parseGstin(GSTIN)).toMatchObject({ valid: true, state: 'MAHARASHTRA', pan: 'AAPFU0939F' });
    expect(sp.parseGstin('33GSPTN0231G1ZM')).toMatchObject({ valid: true, state: 'TAMIL NADU' });
  });
  it('rejects a bad format, a wrong check digit and an unknown state code', () => {
    expect(sp.parseGstin('27AAPFU0939F1Z').valid).toBe(false);
    expect(sp.parseGstin('27AAPFU0939F1ZX').error).toMatch(/check digit/);
    expect(sp.parseGstin('99AAPFU0939F1Z' + sp.gstinCheckDigit('99AAPFU0939F1Z')).error).toMatch(/State code 99/);
  });
});

describe('suppliers', () => {
  const base = { name: 'Marina Gold', contactPerson: 'Ravi', phone: '9847012345', gstin: GSTIN, ledgerCode: 'ldg-00001' };
  it('creates the supplier master and its profile; PAN and state come from the GSTIN', async () => {
    const s = await sp.createSupplier(user, base);
    expect(s).toMatchObject({ name: 'Marina Gold', pan: 'AAPFU0939F', state: 'MAHARASHTRA', ledgerCode: 'LDG-00001', kycStatus: 'PENDING', approvalStatus: 'PENDING' });
    expect(T.productMaster[0]).toMatchObject({ type: 'SUPPLIER', code: 'LDG-00001' });
  });
  it('refuses duplicates and mismatched details', async () => {
    await sp.createSupplier(user, base);
    await expect(sp.createSupplier(user, { ...base, ledgerCode: '' })).rejects.toMatchObject({ message: 'A supplier named "Marina Gold" already exists' });
    await expect(sp.createSupplier(user, { ...base, name: 'Other', ledgerCode: '' })).rejects.toMatchObject({ message: 'GSTIN 27AAPFU0939F1ZV is already registered to Marina Gold' });
    await expect(sp.createSupplier(user, { name: 'X', gstin: '33GSPTN0231G1ZM', pan: 'ABCDE1234F' })).rejects.toMatchObject({ message: 'The PAN does not match the GSTIN (it should be GSPTN0231G)' });
    await expect(sp.createSupplier(user, { name: 'X', gstin: '33GSPTN0231G1ZM', state: 'KERALA' })).rejects.toMatchObject({ message: 'The state does not match the GSTIN (TAMIL NADU)' });
    await expect(sp.createSupplier(user, { name: 'X', bankIfsc: 'SBIN1234' })).rejects.toMatchObject({ message: 'IFSC must be 11 characters, e.g. SBIN0001234' });
    await expect(sp.createSupplier(user, { name: 'X', approvalStatus: 'REJECTED' })).rejects.toMatchObject({ message: 'Enter a reason for rejecting the supplier' });
  });
  it('approving stamps who approved; a branch office must point at a head office', async () => {
    const head = await sp.createSupplier(user, { name: 'Head Co' });
    const s = await sp.updateSupplier(user, head.id, { name: 'Head Co', approvalStatus: 'APPROVED', kycStatus: 'VERIFIED' });
    expect(s).toMatchObject({ approvalStatus: 'APPROVED', approvedBy: 'Admin' });
    const br = await sp.createSupplier(user, { name: 'Head Co Calicut', isBranchOffice: true, parentSupplierId: head.id });
    expect(br).toMatchObject({ isBranchOffice: true, parentSupplier: 'Head Co' });
    await expect(sp.createSupplier(user, { name: 'Sub', isBranchOffice: true, parentSupplierId: br.id })).rejects.toMatchObject({ message: 'Choose a head office, not another branch office' });
    expect((await sp.listSuppliers({ view: 'branch' })).data.map((x) => x.name)).toEqual(['Head Co Calicut']);
    expect((await sp.listSuppliers({ view: 'head' })).total).toBe(1);
  });
  it('a supplier in use cannot be deleted', async () => {
    const s = await sp.createSupplier(user, { name: 'Used Co' });
    T.purchaseBill.push({ id: 'pb1', supplierId: s.id });
    await expect(sp.deleteSupplier(s.id)).rejects.toMatchObject({ message: 'Used Co is used in 1 purchase bills. Deactivate it instead.' });
    T.purchaseBill = [];
    await sp.deleteSupplier(s.id);
    expect(T.productMaster).toHaveLength(0);
  });
  it('suggests the next ledger code', async () => {
    await sp.createSupplier(user, { name: 'A', ledgerCode: 'LDG-00007' });
    expect(await sp.nextLedgerCode()).toEqual({ ledgerCode: 'LDG-00008' });
  });
});

describe('supplier groups', () => {
  it('names are unique and upper-case; a group with suppliers cannot be deleted', async () => {
    const g = await sp.createGroup({ name: 'Trade Creditors' });
    expect(g.name).toBe('TRADE CREDITORS');
    await expect(sp.createGroup({ name: 'trade creditors' })).rejects.toMatchObject({ message: 'A group named "TRADE CREDITORS" already exists' });
    await sp.createSupplier(user, { name: 'Gudhaam', groupId: g.id });
    expect((await sp.listGroups()).data[0].suppliers).toBe(1);
    await expect(sp.deleteGroup(g.id)).rejects.toMatchObject({ message: 'TRADE CREDITORS has 1 supplier. Move them to another group first.' });
  });
});
