import { describe, it, expect, vi, beforeEach } from 'vitest';

const rows = { leadSource: [], area: [] };
const counts = { lead: 0, customer: 0, deal: 0, area: 0, contact: 0 };
const seen = [];
const table = (m) => ({ findUnique: async ({ where }) => rows[m].find((r) => r.id === where.id) || null, delete: async ({ where }) => { rows[m] = rows[m].filter((r) => r.id !== where.id); } });
const db = { leadSource: table('leadSource'), area: table('area'),
  ...Object.fromEntries(Object.keys(counts).map((m) => [m, { ...(rows[m] ? table(m) : {}), count: async ({ where }) => { seen.push([m, where]); return counts[m]; } }])) };
db.area = { ...table('area'), count: db.area.count };
vi.mock('../utils/prisma.js', () => ({ default: db }));
const { deleteCrmMaster, isCrmMaster } = await import('../services/crmMasterDelete.service.js');

beforeEach(() => { rows.leadSource = [{ id: 's1', name: 'Walk-in' }]; rows.area = [{ id: 'a1', name: 'Kallai' }]; Object.keys(counts).forEach((k) => { counts[k] = 0; }); seen.length = 0; });

describe('deleting CRM masters', () => {
  it('knows which masters it handles', () => {
    expect(isCrmMaster('lead-sources')).toBe(true);
    expect(isCrmMaster('categories')).toBe(false);
  });
  it('refuses an entry that leads use and names the count', async () => {
    counts.lead = 3;
    await expect(deleteCrmMaster('lead-sources', 's1')).rejects.toMatchObject({ statusCode: 409, message: '"Walk-in" is used by 3 leads, so it cannot be deleted. Set it inactive instead.' });
    expect(rows.leadSource).toHaveLength(1);
  });
  it('deletes an unused entry; areas are matched by name on leads and customers', async () => {
    expect(await deleteCrmMaster('areas', 'a1')).toEqual({ deleted: true });
    expect(rows.area).toHaveLength(0);
    expect(seen).toEqual([['lead', { area: { equals: 'Kallai', mode: 'insensitive' } }], ['customer', { area: { equals: 'Kallai', mode: 'insensitive' } }]]);
  });
  it('404 for a missing entry', async () => {
    await expect(deleteCrmMaster('lead-sources', 'x')).rejects.toMatchObject({ statusCode: 404 });
  });
});
