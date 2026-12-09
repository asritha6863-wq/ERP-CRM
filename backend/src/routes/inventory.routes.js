import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as po from '../services/inventory/procurement.service.js';
import * as st from '../services/inventory/stock.service.js';
import * as pb from '../services/inventory/purchase.service.js';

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

// Stock lookups
router.get('/stock/lookup',  asyncHandler(async (req, res) => res.json(await st.lookupCode(req.query))));
router.get('/stock/pieces',  asyncHandler(async (req, res) => res.json(await st.listPieces(req.query))));
router.get('/stock/loose',   asyncHandler(async (req, res) => res.json(await st.looseBalances(req.query))));

// Stock receipts
router.get('/stock-receipts',             asyncHandler(async (req, res) => res.json(await st.listReceipts(req.query))));
router.post('/stock-receipts',            asyncHandler(async (req, res) => res.status(201).json(await st.createReceipt(req.user, req.body))));
router.get('/stock-receipts/:id',         asyncHandler(async (req, res) => res.json(await st.getReceipt(req.params.id))));
router.put('/stock-receipts/:id',         asyncHandler(async (req, res) => res.json(await st.updateReceipt(req.user, req.params.id, req.body))));
router.post('/stock-receipts/:id/cancel', asyncHandler(async (req, res) => res.json(await st.cancelReceipt(req.params.id))));

// Branch stock transfers
router.get('/stock-transfers',              asyncHandler(async (req, res) => res.json(await st.listTransfers(req.query))));
router.post('/stock-transfers',             asyncHandler(async (req, res) => res.status(201).json(await st.createTransfer(req.user, req.body))));
router.get('/stock-transfers/:id',          asyncHandler(async (req, res) => res.json(await st.getTransfer(req.params.id))));
router.post('/stock-transfers/:id/receive', asyncHandler(async (req, res) => res.json(await st.receiveTransfer(req.user, req.params.id))));
router.post('/stock-transfers/:id/cancel',  asyncHandler(async (req, res) => res.json(await st.cancelTransfer(req.user, req.params.id, req.body?.reason))));

// Internal (non-barcode) transfers
router.get('/internal-transfers',  asyncHandler(async (req, res) => res.json(await st.listInternalTransfers(req.query))));
router.post('/internal-transfers', asyncHandler(async (req, res) => res.status(201).json(await st.createInternalTransfer(req.user, req.body))));

// Stock verification
router.get('/stock-audits',                      asyncHandler(async (req, res) => res.json(await st.listAudits(req.query))));
router.post('/stock-audits',                     asyncHandler(async (req, res) => res.status(201).json(await st.startAudit(req.user, req.body))));
router.get('/stock-audits/scans',                asyncHandler(async (req, res) => res.json(await st.scanHistory(req.query))));
router.get('/stock-audits/:id',                  asyncHandler(async (req, res) => res.json(await st.getAudit(req.params.id))));
router.post('/stock-audits/:id/scan',            asyncHandler(async (req, res) => res.json(await st.scanAudit(req.user, req.params.id, req.body))));
router.delete('/stock-audits/:id/scans/:scanId', asyncHandler(async (req, res) => res.json(await st.removeScan(req.params.id, req.params.scanId))));
router.post('/stock-audits/:id/close',           asyncHandler(async (req, res) => res.json(await st.closeAudit(req.user, req.params.id))));

// Wholesale / retail purchase entries and returns (kind WHOLESALE | RETAIL, direction PURCHASE | RETURN)
router.get('/purchase-bills',             asyncHandler(async (req, res) => res.json(await pb.listBills(req.query))));
router.post('/purchase-bills',            asyncHandler(async (req, res) => res.status(201).json(await pb.createBill(req.user, req.body?.kind, req.body?.direction, req.body))));
router.get('/purchase-bills/:id',         asyncHandler(async (req, res) => res.json(await pb.getBill(req.params.id))));
router.post('/purchase-bills/:id/cancel', asyncHandler(async (req, res) => res.json(await pb.cancelBill(req.user, req.params.id, req.body?.reason))));

export default router;
