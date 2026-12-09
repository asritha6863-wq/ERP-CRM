import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import express from 'express';

// Real routers and access checks; sign-in and the services behind each route are stubbed.
const { db, stubAll, okHandler } = vi.hoisted(() => ({
  db: { voucher: { findUnique: async ({ where }) => ({ v1: { type: 'PAYMENT' }, v2: { type: 'RECEIPT' } })[where.id] || null } },
  stubAll: async (importOriginal) => {
    const m = await importOriginal();
    return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === 'function' ? async () => ({ ok: k }) : v]));
  },
  okHandler: (req, res) => res.json({ ok: true }),
}));

vi.mock('../utils/prisma.js', () => ({ default: db }));
vi.mock('../middleware/auth.middleware.js', () => ({
  authenticate: (req, res, next) => { req.user = JSON.parse(req.headers['x-test-user']); next(); },
}));

vi.mock('../services/finance/finance.service.js', stubAll);
vi.mock('../services/finance/reports.service.js', stubAll);
vi.mock('../services/finance/transactions.service.js', stubAll);
vi.mock('../services/inventory/procurement.service.js', stubAll);
vi.mock('../services/inventory/stock.service.js', stubAll);
vi.mock('../services/inventory/purchase.service.js', stubAll);
vi.mock('../services/inventory/approval.service.js', stubAll);
vi.mock('../services/inventory/interCompany.service.js', stubAll);
vi.mock('../services/inventory/metal.service.js', stubAll);
vi.mock('../services/product.service.js', stubAll);
vi.mock('../services/catalog.service.js', stubAll);

vi.mock('../controllers/masters.controller.js', () => Object.fromEntries(['listMaster', 'getMaster', 'createMaster', 'updateMaster', 'toggleMaster', 'deleteMaster', 'importMasterRows'].map((k) => [k, okHandler])));
vi.mock('../controllers/import.controller.js', () => ({ importMasterFile: okHandler }));

let base, server;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  const mount = async (path, file) => app.use(path, (await import(`../routes/${file}.routes.js`)).default);
  await mount('/finance', 'finance');
  await mount('/inventory', 'inventory');
  await mount('/masters', 'masters');
  await mount('/products', 'products');
  await mount('/catalog', 'catalog');
  app.use((err, req, res, next) => res.status(500).json({ error: String(err?.message || err) })); // eslint-disable-line no-unused-vars
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => server?.close());

const as = (permissions, role = 'SALES') => async (method, path, body) => (await fetch(base + path, {
  method, headers: { 'content-type': 'application/json', 'x-test-user': JSON.stringify({ id: 'u', role, permissions }) }, body: body ? JSON.stringify(body) : undefined,
})).status;

describe('Finance access', () => {
  const cashier = as(['fin-vouchers-payment-voucher']);
  it('a user with only Payment Voucher can post and list payments, nothing else', async () => {
    expect(await cashier('POST', '/finance/payments')).toBe(201);
    expect(await cashier('GET', '/finance/vouchers?types=PAYMENT')).toBe(200);
    expect(await cashier('GET', '/finance/meta')).toBe(200);
    expect(await cashier('GET', '/finance/accounts')).toBe(200);
    expect(await cashier('POST', '/finance/receipts')).toBe(403);
    expect(await cashier('GET', '/finance/vouchers?types=RECEIPT')).toBe(403);
    expect(await cashier('GET', '/finance/vouchers')).toBe(403);
    expect(await cashier('GET', '/finance/reports/balance-sheet')).toBe(403);
    expect(await cashier('POST', '/finance/accounts')).toBe(403);
  });
  it('cancelling needs the page of that voucher type', async () => {
    expect(await cashier('POST', '/finance/vouchers/v1/cancel', { reason: 'x' })).toBe(200);
    expect(await cashier('POST', '/finance/vouchers/v2/cancel', { reason: 'x' })).toBe(403);
  });
  it('role defaults (no custom list) give no Finance; Admin gets everything', async () => {
    expect(await as(null)('GET', '/finance/meta')).toBe(403);
    expect(await as(null, 'ADMIN')('GET', '/finance/reports/balance-sheet')).toBe(200);
    expect(await as(null, 'ADMIN')('POST', '/finance/receipts')).toBe(201);
  });
});

describe('Inventory access', () => {
  const melter = as(['inv-transactions-melting-receipt']);
  it('pages map to their endpoints; shared lookups are open to any Inventory page', async () => {
    expect(await melter('GET', '/inventory/melting')).toBe(200);
    expect(await melter('POST', '/inventory/melting/b1/receive')).toBe(200);
    expect(await melter('POST', '/inventory/melting')).toBe(403);
    expect(await melter('GET', '/inventory/stock/lookup?code=1')).toBe(200);
    expect(await melter('GET', '/inventory/purchase-orders')).toBe(403);
    expect(await melter('GET', '/finance/accounts')).toBe(200); // purchase / old gold screens pick cash accounts
    expect(await melter('GET', '/finance/reports/day-book')).toBe(403);
  });
  it('purchase bills check the kind and direction being posted', async () => {
    const rpr = as(['inv-transactions-retail-purchase-return']);
    expect(await rpr('POST', '/inventory/purchase-bills', { kind: 'RETAIL', direction: 'RETURN' })).toBe(201);
    expect(await rpr('POST', '/inventory/purchase-bills', { kind: 'WHOLESALE', direction: 'PURCHASE' })).toBe(403);
    expect(await rpr('GET', '/inventory/purchase-bills')).toBe(200);
  });
  it('old gold approval is its own page', async () => {
    const buyer = as(['inv-transactions-old-gold-purchase']);
    expect(await buyer('POST', '/inventory/old-gold-purchases')).toBe(201);
    expect(await buyer('POST', '/inventory/old-gold-purchases/p1/decide', { decision: 'APPROVE' })).toBe(403);
    expect(await as(['inv-transactions-old-gold-approval'])('POST', '/inventory/old-gold-purchases/p1/decide', { decision: 'APPROVE' })).toBe(200);
  });
});

describe('Masters, products and catalog', () => {
  it('a master can be changed only with that master page', async () => {
    const buyer = as(['suppliers']);
    expect(await buyer('POST', '/masters/suppliers')).toBe(200);
    expect(await buyer('POST', '/masters/branches')).toBe(403);
    expect(await buyer('GET', '/masters/branches')).toBe(200); // lists feed dropdowns for everyone
    // A CRM master grant no longer unlocks other masters
    expect(await as(['lead-source'])('POST', '/masters/lead-sources')).toBe(200);
    expect(await as(['lead-source'])('PUT', '/masters/branches/b1')).toBe(403);
    expect(await as(['stage-master'])('PUT', '/masters/pipeline-stages/s1')).toBe(200);
  });
  it('Inventory users can search products; only Product Master can change them', async () => {
    expect(await as(['inv-transactions-purchase-orders'])('GET', '/products')).toBe(200);
    expect(await as(['inv-transactions-purchase-orders'])('POST', '/products')).toBe(403);
    expect(await as(['pm-products'])('POST', '/products')).toBe(201);
    expect(await as(null)('GET', '/products')).toBe(403);
  });
  it('Catalog is open by default and can be taken away', async () => {
    expect(await as(null)('GET', '/catalog')).toBe(200);
    expect(await as(['catalog'])('GET', '/catalog')).toBe(200);
    expect(await as(['leads'])('GET', '/catalog')).toBe(403);
  });
});
