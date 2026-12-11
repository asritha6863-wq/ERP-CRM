import { describe, it, expect, vi } from 'vitest';

const users = {
  kochi: { id: 'kochi', name: 'Anu', isActive: true, branchId: 'b1' },
  thrissur: { id: 'thrissur', name: 'Biju', isActive: true, branchId: 'b2' },
  gone: { id: 'gone', name: 'Old Staff', isActive: false, branchId: 'b1' },
};
const db = { user: { findUnique: async (q) => users[q?.where?.id] || null } };
vi.mock('../utils/prisma.js', () => ({ default: db }));
const { createLead, updateLead, checkPhone } = await import('../services/lead.service.js');

const admin = { id: 'admin', name: 'Admin', role: 'ADMIN' };
const base = { firstName: 'Meera', phone: '9847012345', branchId: 'b1' };

describe('lead owner / employee', () => {

  it('rejects an owner from another branch', async () => {
    await expect(createLead(admin, { ...base, ownerId: 'thrissur' })).rejects.toMatchObject({ statusCode: 400, message: 'Biju does not belong to the selected branch' });
  });

  it('rejects an inactive or unknown owner', async () => {
    await expect(createLead(admin, { ...base, ownerId: 'gone' })).rejects.toMatchObject({ message: 'Old Staff is inactive and cannot own leads' });
    await expect(createLead(admin, { ...base, ownerId: 'nobody' })).rejects.toMatchObject({ message: 'Owner / employee not found' });
  });

  it('on edit, moving the lead to another branch re-checks the current owner', async () => {
    db.lead = { findFirst: vi.fn(async () => ({ id: 'L1', phone: '9847012345', branchId: 'b1', ownerId: 'kochi' })) };
    await expect(updateLead(admin, 'L1', { branchId: 'b2' })).rejects.toMatchObject({ message: 'Anu does not belong to the selected branch' });
  });

  it('refuses a mobile number that is already another lead\'s mobile or alternate phone', async () => {
    const other = { firstName: 'Ravi', lastName: 'K', phone: '9847099999', altPhone: '9847012345' };
    db.lead = { findFirst: vi.fn(async ({ where }) => (where.OR ? (where.OR.some((c) => (c.phone || c.altPhone).in.includes('9847012345')) && where.NOT?.id !== 'R1' ? other : null) : null)) };
    await expect(createLead(admin, base)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('9847012345 is already registered for the lead Ravi K') });
    expect(await checkPhone({ phone: '9847012345' })).toMatchObject({ taken: true });
    expect(await checkPhone({ phone: '9847012345', excludeId: 'R1' })).toEqual({ taken: false });
  });
});
