import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/access.js';
import * as sr from '../services/stockReports.service.js';

// Reports module (report centre). Page ids: rpt-profit-loss, rpt-stock-<page>.
const router = Router();
const S = (...pages) => (req, res, next) => (can(req.user, pages.map((p) => `rpt-stock-${p}`)) ? next() : res.status(403).json({ error: 'You do not have access to this report' }));
const h = (fn) => asyncHandler(async (req, res) => res.json(await fn(req.query)));
router.use(authenticate);

router.get('/stock/daily', S('daily-closing'), h(sr.dailyClosing));
router.get('/stock/current', S('current-stock'), h(sr.current));
router.get('/stock/counting', S('stock-balance', 'stock-counting'), h(sr.counting));
router.get('/stock/carat', S('carat-stock', 'carat-sales'), h(sr.caratWise));
router.get('/stock/touch', S('touch-wise'), h(sr.touchWise));
router.get('/stock/ledger', S('stock-ledger'), h(sr.ledger));
router.get('/stock/bulk-ledger', S('bulk-ledger'), h(sr.bulkLedger));
router.get('/stock/summary', S('stock-summary', 'average-stock', 'category-register', 'product-register', 'stock-value'), h(sr.summary));
router.get('/stock/old-gold', S('old-gold-register'), h(sr.oldGold));
router.get('/stock/barcoding', S('barcoding'), h(sr.barcoding));

export default router;