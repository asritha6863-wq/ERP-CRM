import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as fin from '../services/finance/finance.service.js';

const router = Router();

// Finance is Admin only for now
router.use(authenticate, requireRole('ADMIN'));

router.get('/meta', (req, res) => res.json({
  companyState: fin.COMPANY_STATE, states: fin.INDIAN_STATES,
  groups: Object.entries(fin.GROUP_LABELS).map(([value, label]) => ({ value, label })),
}));

router.get('/accounts',        asyncHandler(async (req, res) => res.json(await fin.listAccounts(req.query))));
router.post('/accounts',       asyncHandler(async (req, res) => res.status(201).json(await fin.createAccount(req.body))));
router.put('/accounts/:id',    asyncHandler(async (req, res) => res.json(await fin.updateAccount(req.params.id, req.body))));
router.delete('/accounts/:id', asyncHandler(async (req, res) => res.json(await fin.deleteAccount(req.params.id))));

router.get('/vouchers',             asyncHandler(async (req, res) => res.json(await fin.listVouchers(req.query))));
router.get('/vouchers/:id',         asyncHandler(async (req, res) => res.json(await fin.getVoucher(req.params.id))));
router.post('/vouchers/:id/cancel', asyncHandler(async (req, res) => res.json(await fin.cancelVoucher(req.user, req.params.id, req.body?.reason))));

router.post('/capital-journals', asyncHandler(async (req, res) => res.status(201).json(await fin.createCapitalJournal(req.user, req.body))));
router.post('/notes',            asyncHandler(async (req, res) => res.status(201).json(await fin.createNote(req.user, req.body))));

export default router;
