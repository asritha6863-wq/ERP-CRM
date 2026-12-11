import { Router } from 'express';
import multer from 'multer';
import xlsx from 'xlsx';
import prisma from '../utils/prisma.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/access.js';
import * as ex from '../services/excelImport.service.js';

// Excel Import module. Page ids: imp-import-hub, imp-bulk-stock.
const router = Router();
const HUB = 'imp-import-hub', BULK = 'imp-bulk-stock';
const need = (...ids) => (req, res, next) => (can(req.user, ids) ? next() : res.status(403).json({ error: 'You do not have access to this section' }));
const h = (fn) => asyncHandler(async (req, res) => res.json(await fn(req)));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
router.use(authenticate);

router.get('/jobs', need(HUB), h((r) => ex.listJobs(r.query)));
// Upload: multipart file + mapping JSON (same shape as the lead import dialog); the result has an error sheet when rows failed
router.post('/run/:kind', need(HUB), upload.single('file'), asyncHandler(async (req, res) => {
  const kind = String(req.params.kind).toUpperCase();
  if (!ex.KINDS.includes(kind)) return res.status(400).json({ error: 'Unknown import' });
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  let mapping = {};
  try { mapping = JSON.parse(req.body.mapping || '{}'); } catch { return res.status(400).json({ error: 'Invalid mapping JSON' }); }
  const wb = xlsx.read(req.file.buffer, { type: 'buffer', cellDates: true });
  const rows = xlsx.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  if (!rows.length) return res.status(400).json({ error: 'File is empty' });
  const result = await ex.runImport(req.user, kind, rows, mapping, req.file.originalname);
  if (result.errors.length) {
    const wbErr = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wbErr, xlsx.utils.json_to_sheet(result.errors), 'Errors');
    result.errorFileBase64 = xlsx.write(wbErr, { type: 'base64', bookType: 'xlsx' });
  }
  res.json(result);
}));

// Bulk Stock Import
router.get('/bulk', need(BULK), h((r) => ex.listBulk(r.query)));
router.get('/bulk/next-no', need(BULK), h(() => ex.nextBulkNo()));
router.get('/bulk/products', need(BULK), h(async () => prisma.product.findMany({ where: { nonBarcode: true }, select: { id: true, name: true, code: true }, orderBy: { name: 'asc' }, take: 1000 })));
router.post('/bulk', need(BULK), asyncHandler(async (req, res) => res.status(201).json(await ex.createBulk(req.user, req.body || {}))));
router.get('/bulk/:id', need(BULK), h((r) => ex.getBulk(r.params.id)));
router.post('/bulk/:id/cancel', need(BULK), h((r) => ex.cancelBulk(r.user, r.params.id, r.body?.reason)));

export default router;
