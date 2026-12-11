import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/access.js';
import * as pf from '../services/performance.service.js';

// Performance module. Page ids: prf-goals-staff-targets, prf-goals-branch-targets, prf-incentives-incentive-setup, prf-reports-staff-incentives.
const router = Router();
const STAFF = 'prf-goals-staff-targets', BRANCH = 'prf-goals-branch-targets', RULES = 'prf-incentives-incentive-setup', REPORT = 'prf-reports-staff-incentives';
const need = (...ids) => (req, res, next) => (can(req.user, ids) ? next() : res.status(403).json({ error: 'You do not have access to this section' }));
const h = (fn) => asyncHandler(async (req, res) => res.json(await fn(req)));
const pageFor = (kind) => (kind === 'BRANCH' ? BRANCH : STAFF);
const byKind = (req, res, next) => need(pageFor(req.query.kind || req.body?.kind))(req, res, next);
router.use(authenticate);

router.get('/targets', byKind, h((r) => pf.listTargets(r.query)));
router.post('/targets', byKind, h((r) => pf.createTargets(r.user, r.body?.kind === 'BRANCH' ? 'BRANCH' : 'STAFF', r.body)));
router.put('/targets/:id', need(STAFF, BRANCH), h((r) => pf.updateTarget(r.params.id, r.body)));
router.delete('/targets/:id', need(STAFF, BRANCH), h((r) => pf.deleteTarget(r.params.id)));

router.get('/rules', need(RULES, REPORT), h((r) => pf.listRules(r.query)));
router.post('/rules', need(RULES), h((r) => pf.saveRule(null, r.body)));
router.put('/rules/:id', need(RULES), h((r) => pf.saveRule(r.params.id, r.body)));
router.delete('/rules/:id', need(RULES), h((r) => pf.deleteRule(r.params.id)));

router.get('/incentives', need(REPORT), h((r) => pf.listIncentives(r.query)));
router.post('/incentives/process', need(REPORT), h((r) => pf.processSales(r.body || {})));
router.post('/incentives/mark-paid', need(REPORT), h((r) => pf.markPaid(r.user, r.body || {})));

export default router;
