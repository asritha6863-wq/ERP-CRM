import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/access.js';
import * as m from '../services/finance/masters.service.js';

// Finance → Master: groups, chart of accounts, ledger posting setup, financial years. Page ids fin-master-<page>.
const router = Router();
const need = (page) => (req, res, next) => (can(req.user, [`fin-master-${page}`]) ? next() : res.status(403).json({ error: 'You do not have access to this section' }));
const G = need('finance-groups'), C = need('chart-of-accounts'), L = need('ledger-posting-setup'), Y = need('financial-year-settings');
const GC = (req, res, next) => (can(req.user, ['fin-master-finance-groups', 'fin-master-chart-of-accounts', 'fin-master-ledger-posting-setup']) ? next() : res.status(403).json({ error: 'You do not have access to this section' }));

router.use(authenticate);
router.get('/groups',               GC, asyncHandler(async (req, res) => res.json(await m.groups(req.query))));
router.post('/groups',              (req, res, next) => (can(req.user, ['fin-master-finance-groups', 'fin-master-chart-of-accounts']) ? next() : res.status(403).json({ error: 'You do not have access to this section' })), asyncHandler(async (req, res) => res.status(201).json(await m.createGroup(req.body))));
router.put('/groups/:id',           G, asyncHandler(async (req, res) => res.json(await m.updateGroup(req.params.id, req.body))));
router.delete('/groups/:id',        G, asyncHandler(async (req, res) => res.json(await m.deleteGroup(req.params.id))));

router.get('/ledgers',              C, asyncHandler(async (req, res) => res.json(await m.accounts(req.query))));
router.get('/ledgers/:id',          C, asyncHandler(async (req, res) => res.json(await m.getAccount(req.params.id))));
router.post('/ledgers/import',      C, asyncHandler(async (req, res) => res.json(await m.importAccounts(req.user, req.body?.rows, req.query.commit === 'true'))));
router.post('/ledgers',             C, asyncHandler(async (req, res) => res.status(201).json(await m.saveAccount(req.user, req.body))));
router.put('/ledgers/:id',          C, asyncHandler(async (req, res) => res.json(await m.saveAccount(req.user, req.body, req.params.id))));

router.get('/posting-rules',        L, asyncHandler(async (req, res) => res.json(await m.rules(req.query))));
router.post('/posting-rules',       L, asyncHandler(async (req, res) => res.status(201).json(await m.createRule(req.body))));
router.put('/posting-rules/:id',    L, asyncHandler(async (req, res) => res.json(await m.updateRule(req.params.id, req.body))));
router.delete('/posting-rules/:id', L, asyncHandler(async (req, res) => res.json(await m.deleteRule(req.params.id))));

router.get('/years',                Y, asyncHandler(async (req, res) => res.json(await m.years())));
router.post('/years',               Y, asyncHandler(async (req, res) => res.status(201).json(await m.createYear(req.body))));
router.post('/years/:id/close',     Y, asyncHandler(async (req, res) => res.json(await m.closeYear(req.user, req.params.id))));
router.post('/years/:id/reopen',    Y, asyncHandler(async (req, res) => res.json(await m.reopenYear(req.user, req.params.id))));
export default router;
