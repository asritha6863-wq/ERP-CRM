import { describe, it, expect, vi } from 'vitest';

const users = {
  kochi: { id: 'kochi', name: 'Anu', isActive: true, branchId: 'b1' },
  thrissur: { id: 'thrissur', name: 'Biju', isActive: true, branchId: 'b2' },
  gone: { id: 'gone', name: 'Old Staff', isActive: false, branchId: 'b1' },
};
const db = { user: { findUnique: async (q) => users[q?.where?.id] || null } };
vi.mock('../utils/prisma.js', () => ({ default: db }));
const { createLead, updateLead } = await import('../services/lead.service.js');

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
});
