import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as po from '../services/inventory/procurement.service.js';

const router = Router();
// Inventory is Admin only for now, like Finance
router.use(authenticate, requireRole('ADMIN'));

router.get('/purchase-orders',             asyncHandler(async (req, res) => res.json(await po.listOrders(req.query))));
router.post('/purchase-orders',            asyncHandler(async (req, res) => res.status(201).json(await po.createOrder(req.user, req.body))));
router.get('/purchase-orders/:id',         asyncHandler(async (req, res) => res.json(await po.getOrder(req.params.id))));
router.put('/purchase-orders/:id',         asyncHandler(async (req, res) => res.json(await po.updateOrder(req.params.id, req.body))));
router.post('/purchase-orders/:id/cancel', asyncHandler(async (req, res) => res.json(await po.cancelOrder(req.params.id, req.body?.reason))));

router.get('/purchase-receipts',             asyncHandler(async (req, res) => res.json(await po.listReceipts(req.query))));
router.post('/purchase-receipts',            asyncHandler(async (req, res) => res.status(201).json(await po.createReceipt(req.user, req.body))));
router.post('/purchase-receipts/:id/cancel', asyncHandler(async (req, res) => res.json(await po.cancelReceipt(req.params.id, req.body?.reason))));

export default router;
