import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import prisma from '../utils/prisma.js';
import { can, canModule } from '../utils/access.js';
import * as sale from '../services/sales/sale.service.js';
import * as customers from '../services/sales/customer.service.js';
import * as returns from '../services/sales/return.service.js';
import * as challans from '../services/sales/challan.service.js';
import * as advances from '../services/sales/advance.service.js';
import * as credit from '../services/sales/credit.service.js';

// Sales module. Page ids: sal-dashboard, sal-transactions-<page>, sal-reports-<page>, sal-master-<page>.
const router = Router();
const T = (p) => `sal-transactions-${p}`;
const need = (...ids) => (req, res, next) => (can(req.user, ids) ? next() : res.status(403).json({ error: 'You do not have access to this section' }));
const anySales = (req, res, next) => (req.user?.role === 'ADMIN' || canModule(req.user, ['sal-', 'sch-']) ? next() : res.status(403).json({ error: 'You do not have access to this section' }));

const BILLING = [T('retail-pos'), T('estimates'), T('cash-counter')];
const DIRECT = [T('b2b-pos'), T('wholesale-billing')]; // invoiced straight away, on the party's account
const QUEUES = [...BILLING, ...DIRECT, 'sal-reports-sales-history', 'sal-reports-estimate-history'];

router.use(authenticate);

// Customers: any sales page reads them; the directory and the POS (+ New) may add or edit
router.get('/customers',             anySales, asyncHandler(async (req, res) => res.json(await customers.list(req.query))));
router.get('/customers/gstin/:gstin', anySales, asyncHandler(async (req, res) => res.json(await customers.lookupGstin(req.params.gstin))));
router.get('/customers/:id',         anySales, asyncHandler(async (req, res) => res.json(await customers.get(req.params.id))));
router.post('/customers',            need('sal-master-customers', T('retail-pos'), ...DIRECT, 'sch-transactions-scheme-management'), asyncHandler(async (req, res) => res.status(201).json(await customers.create(req.user, req.body))));
router.put('/customers/:id',         need('sal-master-customers', T('retail-pos'), ...DIRECT, 'sch-transactions-scheme-management'), asyncHandler(async (req, res) => res.json(await customers.update(req.params.id, req.body))));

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

// Sales returns (managers approve), GST credit notes and delivery challans
const RET = T('return-approval'), CN = T('credit-notes'), DC = T('delivery-challan');
router.get('/invoices/:invoiceNo/credit', need(RET, CN), asyncHandler(async (req, res) => res.json(await returns.validateInvoice(req.params.invoiceNo))));
router.get('/returns',               need(RET), asyncHandler(async (req, res) => res.json(await returns.listReturns(req.query))));
router.get('/returns/:id',           need(RET), asyncHandler(async (req, res) => res.json(await returns.getReturn(req.params.id))));
router.post('/returns',              need(RET), asyncHandler(async (req, res) => res.status(201).json(await returns.requestReturn(req.user, req.body || {}))));
router.post('/returns/:id/approve',  need(RET), asyncHandler(async (req, res) => res.json(await returns.approveReturn(req.user, req.params.id, req.body || {}))));
router.post('/returns/:id/reject',   need(RET), asyncHandler(async (req, res) => res.json(await returns.rejectReturn(req.user, req.params.id, req.body?.reason))));
router.get('/credit-notes',          need(CN), asyncHandler(async (req, res) => res.json(await returns.listNotes(req.query))));
router.get('/credit-notes/:id',      need(CN, RET), asyncHandler(async (req, res) => res.json(await returns.getNote(req.params.id))));
router.post('/credit-notes',         need(CN), asyncHandler(async (req, res) => res.status(201).json(await returns.createCreditNote(req.user, req.body || {}))));
router.get('/challans',              need(DC), asyncHandler(async (req, res) => res.json(await challans.list(req.query))));
router.get('/challans/:id',          need(DC), asyncHandler(async (req, res) => res.json(await challans.get(req.params.id))));
router.post('/challans',             need(DC), asyncHandler(async (req, res) => res.status(201).json(await challans.create(req.user, req.body || {}))));
router.post('/challans/:id/cancel',  need(DC), asyncHandler(async (req, res) => res.json(await challans.cancel(req.user, req.params.id, req.body?.reason))));

// Customer advances: created on the advance page, paid at the cash counter, used on bills there
const ADV = 'sal-master-customer-advance', CC = T('cash-counter'), CRM = 'sal-master-credit-management';
router.get('/advances',              need(ADV, CC), asyncHandler(async (req, res) => res.json(await advances.list(req.query))));
router.get('/advances/:id',          need(ADV, CC), asyncHandler(async (req, res) => res.json(await advances.get(req.params.id))));
router.post('/advances',             need(ADV), asyncHandler(async (req, res) => res.status(201).json(await advances.create(req.user, req.body || {}))));
router.post('/advances/:id/topup',   need(ADV), asyncHandler(async (req, res) => res.status(201).json(await advances.topUp(req.user, req.params.id, req.body || {}))));
router.post('/advances/:id/pay',     need(CC), asyncHandler(async (req, res) => res.json(await advances.pay(req.user, req.params.id, req.body || {}))));
router.post('/advances/:id/refund',  need(ADV, CC), asyncHandler(async (req, res) => res.json(await advances.refund(req.user, req.params.id, req.body || {}))));
router.post('/advances/:id/cancel',  need(ADV, CC), asyncHandler(async (req, res) => res.json(await advances.cancel(req.user, req.params.id, req.body?.reason))));
router.get('/advance-plans',         need(ADV), asyncHandler(async (req, res) => res.json(await prisma.advancePlan.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }))));
router.get('/purities',              need(ADV), asyncHandler(async (req, res) => res.json(await prisma.productMaster.findMany({ where: { type: 'PURITY' }, orderBy: { name: 'asc' }, select: { id: true, name: true } }))));

// Credit management
router.get('/credit/debtors',        need(CRM), asyncHandler(async (req, res) => res.json(await credit.debtors(req.query))));
router.get('/credit/dues/:customerId', need(CRM), asyncHandler(async (req, res) => res.json(await credit.dues(req.params.customerId))));
router.get('/credit/settlements',    need(CRM), asyncHandler(async (req, res) => res.json(await credit.settlements(req.query))));
router.post('/credit/settlements',   need(CRM), asyncHandler(async (req, res) => res.status(201).json(await credit.settle(req.user, req.body || {}))));

// Payment methods for the cash counter, refunds and settlements (names and types only)
router.get('/payment-methods',       need(T('cash-counter'), RET, CN, ADV, CRM), asyncHandler(async (req, res) => {
  const rows = await prisma.paymentMethod.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, code: true, type: true, ledgerAccountId: true } });
  res.json(rows.map(({ ledgerAccountId, ...m }) => ({ ...m, ready: m.type === 'CREDIT' || !!ledgerAccountId })));
}));

export default router;
