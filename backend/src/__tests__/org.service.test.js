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
    if ('not' in w) return w.not === null ? v != null : v !== w.not;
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
    updateMany: async ({ where, data }) => { const l = T[name].filter((r) => match(r, where)); l.forEach((r) => Object.assign(r, data)); return { count: l.length }; },
    delete: async ({ where }) => { T[name].splice(T[name].findIndex((r) => r.id === where.id), 1); return {}; },
    aggregate: async () => ({ _max: { seriesNo: T[name].reduce((m, r) => Math.max(m, r.seriesNo || 0), 0) || null } }),
    groupBy: async ({ by, where }) => { const m = new Map(); for (const r of T[name].filter((x) => match(x, where))) m.set(r[by[0]], (m.get(r[by[0]]) || 0) + 1); return [...m].map(([k, c]) => ({ [by[0]]: k, _count: { _all: c } })); },
  });
  const db = {};
  for (const t of ['organization', 'company', 'gstRegistration', 'branch', 'invoiceSeries', 'counter', 'state', 'bankAccount', 'user']) db[t] = table(t);
  db.$transaction = async (fn) => fn(db);
  return { db, T };
});
vi.mock('../utils/prisma.js', () => ({ default: db }));
const org = await import('../services/org.service.js');
const user = { id: 'u1' };
const GSTIN = '33GSPTN0231G1ZM'; // valid GSTIN, PAN GSPTN0231G, Tamil Nadu

beforeEach(() => { for (const k of Object.keys(db)) if (!k.startsWith('$')) T[k] = []; });

async function setup() {
  const o = await org.create(user, 'organizations', { code: 'moricap group', name: 'Moricap Group' });
  const c = await org.create(user, 'companies', { organizationId: o.id, code: 'moricap', pan: 'gsptn0231g', name: 'Moricap Jewels Pvt Ltd', constitution: 'PVT_LTD' });
  const g = await org.create(user, 'gst', { companyId: c.id, gstin: GSTIN, legalName: 'Moricap Jewels Pvt Ltd' });
  return { o, c, g };
}

describe('organization, companies and GST', () => {
  it('codes are normalised; companies get series numbers in steps of 10', async () => {
    const { o, c } = await setup();
    expect(o.code).toBe('MORICAP_GROUP');
    expect(c).toMatchObject({ code: 'MORICAP', pan: 'GSPTN0231G', name: 'MORICAP JEWELS PVT LTD', seriesNo: 10 });
    const d = await org.create(user, 'companies', { organizationId: o.id, code: 'MOM', pan: 'ABCDE1234F', name: 'Momentous LLP', constitution: 'LLP' });
    expect(d.seriesNo).toBe(20);
    await expect(org.create(user, 'companies', { organizationId: o.id, code: 'X1', pan: 'BAD', name: 'X' })).rejects.toMatchObject({ message: expect.stringContaining('PAN must be 10') });
  });
  it('GSTIN must be valid, match the company PAN and the first one is the default', async () => {
    const { c, g } = await setup();
    expect(g).toMatchObject({ stateCode: '33', state: 'TAMIL NADU', isDefault: true, company: 'MORICAP JEWELS PVT LTD' });
    const d = await org.create(user, 'companies', { organizationId: c.organizationId, code: 'MOM', pan: 'ABCDE1234F', name: 'Momentous LLP' });
    await expect(org.create(user, 'gst', { companyId: d.id, gstin: '33GSPTN0231G1ZX', legalName: 'x' })).rejects.toMatchObject({ message: expect.stringContaining('check digit') });
    await expect(org.create(user, 'gst', { companyId: d.id, gstin: GSTIN, legalName: 'x' })).rejects.toMatchObject({ message: expect.stringContaining("not the company's PAN") });
  });
});

describe('branches', () => {
  it('needs a GST registration of the same company; settings are checked; delete is refused', async () => {
    const { c, g } = await setup();
    const b = await org.create(user, 'branches', { companyId: c.id, gstRegistrationId: g.id, type: 'HEAD_OFFICE', name: 'Calicut showroom', code: 'm301', email: 'A@X.COM', settings: { financialYear: '2026-27', cashLimit: '200000', ownGoldCashPct: '2' } });
    expect(b).toMatchObject({ name: 'CALICUT SHOWROOM', code: 'M301', gstin: GSTIN, email: 'a@x.com', settings: { currency: 'INR', locale: 'en-IN', state: 'TAMIL NADU', cashLimit: 200000 } });
    await expect(org.create(user, 'branches', { companyId: c.id, gstRegistrationId: g.id, name: 'Two', code: 'M301' })).rejects.toMatchObject({ message: 'Store code M301 is already used' });
    await expect(org.create(user, 'branches', { companyId: c.id, gstRegistrationId: g.id, name: 'Two', code: 'M302', settings: { financialYear: '2026-28' } })).rejects.toMatchObject({ message: 'Financial year must look like 2026-27' });
    await expect(org.remove('branches', b.id)).rejects.toMatchObject({ message: expect.stringContaining('inactive') });
    const v = await org.setBranchSection(b.id, 'voucher-series', { ESTIMATE: { prefix: 'est', next: 5 } });
    expect(v.voucherSeries).toEqual({ ESTIMATE: { prefix: 'EST', next: 5 } });
    await expect(org.setBranchSection(b.id, 'denominations', { denominations: [3] })).rejects.toMatchObject({ message: 'Unknown denomination' });
  });
});

describe('invoice series', () => {
  it('formats prefix + year + padded number, keeps Rule 46 length and locks the format once used', async () => {
    const { c, g } = await setup();
    const s = await org.create(user, 'invoice-series', { companyId: c.id, gstRegistrationId: g.id, code: '20klsi', name: 'Calicut retail', docType: 'TAX_INVOICE', financialYear: '2026-27', padding: 6, startSeq: 1942, isDefault: true });
    expect(s).toMatchObject({ prefix: '20KLSI', current: 1941, next: 1942, sample: '20KLSI2627001942', editable: true });
    await expect(org.create(user, 'invoice-series', { companyId: c.id, gstRegistrationId: g.id, code: 'LONG', prefix: 'ABCDEFGHIJ', name: 'x', docType: 'TAX_INVOICE', financialYear: '2026-27', padding: 6 })).rejects.toMatchObject({ message: expect.stringContaining('at most 16') });
    T.invoiceSeries[0].current = 1950;
    await expect(org.update('invoice-series', s.id, { companyId: c.id, gstRegistrationId: g.id, code: '20KLSI', name: 'x', docType: 'TAX_INVOICE', financialYear: '2026-27', padding: 5, startSeq: 1942 }))
      .rejects.toMatchObject({ message: expect.stringContaining('cannot change') });
    await expect(org.remove('invoice-series', s.id)).rejects.toMatchObject({ message: expect.stringContaining('inactive') });
  });
});

describe('states and the tree', () => {
  it('adds the 38 GST states once; the tree nests companies, GSTINs and units', async () => {
    expect(await org.seedStates()).toEqual({ added: 38 });
    expect(await org.seedStates()).toEqual({ added: 0 });
    const { g } = await setup();
    expect(g.state).toBe('Tamil Nadu');
    const t = await org.tree();
    expect(t.organizations[0].companies[0].registrations[0].gstin).toBe(GSTIN);
    expect(t.totals).toMatchObject({ companies: 1, gst: 1, units: 0 });
  });
});
