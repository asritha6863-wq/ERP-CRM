import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import prisma from '../utils/prisma.js';
import { can, canModule } from '../utils/access.js';
import * as sale from '../services/sales/sale.service.js';
import * as customers from '../services/sales/customer.service.js';

// Sales module. Page ids: sal-dashboard, sal-transactions-<page>, sal-reports-<page>, sal-master-<page>.
const router = Router();
const T = (p) => `sal-transactions-${p}`;
const need = (...ids) => (req, res, next) => (can(req.user, ids) ? next() : res.status(403).json({ error: 'You do not have access to this section' }));
const anySales = (req, res, next) => (req.user?.role === 'ADMIN' || canModule(req.user, ['sal-']) ? next() : res.status(403).json({ error: 'You do not have access to this section' }));

const BILLING = [T('retail-pos'), T('estimates'), T('cash-counter')];
const DIRECT = [T('b2b-pos'), T('wholesale-billing')]; // invoiced straight away, on the party's account
const QUEUES = [...BILLING, ...DIRECT, 'sal-reports-sales-history', 'sal-reports-estimate-history'];

router.use(authenticate);

// Customers: any sales page reads them; the directory and the POS (+ New) may add or edit
router.get('/customers',             anySales, asyncHandler(async (req, res) => res.json(await customers.list(req.query))));
router.get('/customers/gstin/:gstin', anySales, asyncHandler(async (req, res) => res.json(await customers.lookupGstin(req.params.gstin))));
router.get('/customers/:id',         anySales, asyncHandler(async (req, res) => res.json(await customers.get(req.params.id))));
router.post('/customers',            need('sal-master-customers', T('retail-pos'), ...DIRECT), asyncHandler(async (req, res) => res.status(201).json(await customers.create(req.user, req.body))));
router.put('/customers/:id',         need('sal-master-customers', T('retail-pos'), ...DIRECT), asyncHandler(async (req, res) => res.json(await customers.update(req.params.id, req.body))));

router.get('/dashboard',             need('sal-dashboard'), asyncHandler(async (req, res) => res.json(await sale.dashboard(req.query))));

// Bills
router.get('/pieces/:barcode',       need(...BILLING, ...DIRECT), asyncHandler(async (req, res) => res.json(await sale.piece(req.user, req.query.branchId, req.params.barcode))));
router.post('/quote',                (req, res, next) => need(...(req.body?.kind === 'B2B' ? [T('b2b-pos')] : req.body?.kind === 'WHOLESALE' ? [T('wholesale-billing')] : BILLING))(req, res, next), asyncHandler(async (req, res) => res.json(await sale.quote(req.user, req.body))));
router.get('/bills',                 need(...QUEUES), asyncHandler(async (req, res) => res.json(await sale.list(req.query))));
router.get('/bills/:id',             need(...QUEUES), asyncHandler(async (req, res) => res.json(await sale.get(req.params.id))));
router.post('/bills',                need(T('retail-pos')), asyncHandler(async (req, res) => res.status(201).json(await sale.saveEstimate(req.user, req.body))));
router.put('/bills/:id',             need(T('retail-pos'), T('estimates')), asyncHandler(async (req, res) => res.json(await sale.saveEstimate(req.user, req.body, req.params.id))));
router.post('/bills/:id/push',       need(...BILLING), asyncHandler(async (req, res) => res.json(await sale.push(req.user, req.params.id))));
router.post('/bills/:id/unpush',     need(T('cash-counter')), asyncHandler(async (req, res) => res.json(await sale.unpush(req.user, req.params.id))));
router.post('/bills/:id/cancel',     need(T('estimates'), T('cash-counter')), asyncHandler(async (req, res) => res.json(await sale.cancel(req.user, req.params.id, req.body?.reason))));
router.post('/invoices',             (req, res, next) => need(req.body?.kind === 'WHOLESALE' ? T('wholesale-billing') : T('b2b-pos'))(req, res, next), asyncHandler(async (req, res) => res.status(201).json(await sale.invoice(req.user, req.body || {}))));
router.post('/bills/:id/settle',     need(T('cash-counter')), asyncHandler(async (req, res) => res.json(await sale.settle(req.user, req.params.id, req.body || {}))));

// Payment methods for the cash counter (names and types only)
router.get('/payment-methods',       need(T('cash-counter')), asyncHandler(async (req, res) => {
  const rows = await prisma.paymentMethod.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, code: true, type: true, ledgerAccountId: true } });
  res.json(rows.map(({ ledgerAccountId, ...m }) => ({ ...m, ready: m.type === 'CREDIT' || !!ledgerAccountId })));
}));

export default router;
