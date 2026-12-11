import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can, canModule } from '../utils/access.js';
import * as sc from '../services/schemes/scheme.service.js';
import * as st from '../services/schemes/settlement.service.js';

// Schemes module. Page ids: sch-transactions-<page>, sch-master-<page>, sch-reports-<page>.
const router = Router();
const T = (p) => `sch-transactions-${p}`;
const M = (p) => `sch-master-${p}`;
const RP = (p) => `sch-reports-${p}`;
const deny = (res) => res.status(403).json({ error: 'You do not have access to this section' });
const need = (...ids) => (req, res, next) => (can(req.user, ids) ? next() : deny(res));
const anyScheme = (req, res, next) => (req.user?.role === 'ADMIN' || canModule(req.user, ['sch-']) ? next() : deny(res));
const h = (fn) => asyncHandler(async (req, res) => res.json(await fn(req)));
router.use(authenticate);

router.get('/dashboard', need(T('scheme-dashboard')), h((r) => sc.dashboard(r.query)));

// Scheme Master
router.get('/plans', anyScheme, h((r) => sc.listPlans(r.query)));
router.post('/plans', need(M('scheme-master')), asyncHandler(async (req, res) => res.status(201).json(await sc.savePlan(req.user, null, req.body))));
router.put('/plans/:id', need(M('scheme-master')), h((r) => sc.savePlan(r.user, r.params.id, r.body)));
router.delete('/plans/:id', need(M('scheme-master')), h((r) => sc.deletePlan(r.params.id)));

// Agreements
router.get('/agreements', anyScheme, h((r) => sc.listAgreements(r.query)));
router.post('/agreements', need(M('agreement')), asyncHandler(async (req, res) => res.status(201).json(await sc.saveAgreement(null, req.body))));
router.put('/agreements/:id', need(M('agreement')), h((r) => sc.saveAgreement(r.params.id, r.body)));
router.delete('/agreements/:id', need(M('agreement')), h((r) => sc.deleteAgreement(r.params.id)));

// Enrollments
const MANAGE = T('scheme-management');
router.get('/enrollments', anyScheme, h((r) => sc.listEnrollments(r.query)));
router.post('/enrollments', need(MANAGE), asyncHandler(async (req, res) => res.status(201).json(await sc.enroll(req.user, req.body))));
router.get('/enrollments/:id', anyScheme, h((r) => sc.getEnrollment(r.params.id)));
router.put('/enrollments/:id', need(MANAGE), h((r) => sc.updateEnrollment(r.params.id, r.body)));
router.post('/enrollments/:id/approve', need(T('enrollment-approvals')), h((r) => sc.approve(r.user, r.params.id)));
router.post('/enrollments/:id/reject', need(T('enrollment-approvals')), h((r) => sc.reject(r.user, r.params.id, r.body?.reason)));
router.post('/enrollments/:id/cancel', need(MANAGE), h((r) => sc.cancelEnrollment(r.user, r.params.id, r.body?.reason)));
router.post('/enrollments/:id/payments', need(MANAGE, RP('payment-due')), asyncHandler(async (req, res) => res.status(201).json(await sc.collect(req.user, req.params.id, req.body || {}))));
router.get('/enrollments/:id/settlement', need(MANAGE), h((r) => st.settlementPreview(r.params.id)));
router.post('/enrollments/:id/redeem', need(MANAGE), h((r) => st.redeem(r.user, r.params.id, r.body || {})));
router.post('/enrollments/:id/refund', need(MANAGE), h((r) => st.refund(r.user, r.params.id, r.body || {})));

// Advance Booking rules
const BOOK = M('advance-booking');
router.get('/booking-rules', anyScheme, h(() => st.listBookingRules()));
router.post('/booking-rules', need(BOOK), h((r) => st.saveBookingRule(null, r.body)));
router.put('/booking-rules/:id', need(BOOK), h((r) => st.saveBookingRule(r.params.id, r.body)));
router.delete('/booking-rules/:id', need(BOOK), h((r) => st.deleteBookingRule(r.params.id)));
router.get('/booking-rules/preview', need(BOOK), h((r) => st.previewBooking(r.query)));

// Reports
router.get('/lifecycle', need('sch-reports-lifecycle-report'), h((r) => st.lifecycle(r.query)));

// Collections
router.get('/dues', need(RP('payment-due')), h((r) => sc.dues(r.query)));
router.get('/payments', need(RP('collection-history'), MANAGE, T('scheme-dashboard')), h((r) => sc.listPayments(r.query)));
router.post('/payments/:id/cancel', need(RP('collection-history')), h((r) => sc.cancelPayment(r.user, r.params.id, r.body?.reason)));

export default router;
