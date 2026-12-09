import { Router } from 'express';
import multer from 'multer';
import xlsx from 'xlsx';
import { authenticate } from '../middleware/auth.middleware.js';
import { can, canModule } from '../utils/access.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as models from '../services/designModel.service.js';
import * as sku from '../services/inventory/sku.service.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// Model Master and SKU Design Code pages edit models; Inventory pages also search them (reads only)
router.use(authenticate, (req, res, next) => {
  const ok = can(req.user, ['pm-models', 'pm-sku-design-code']) || (req.method === 'GET' && canModule(req.user, ['inv-']));
  return ok ? next() : res.status(403).json({ error: 'You do not have access to Model Master' });
});

const sendCsv = (res, name, csv) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send('\uFEFF' + csv); // BOM so Excel reads ₹ and other characters correctly
};

router.get('/', asyncHandler(async (req, res) => res.json(await models.listModels(req.query))));

// Fixed paths must stay above '/:id'
router.get('/export.csv', asyncHandler(async (req, res) =>
  sendCsv(res, `models-${new Date().toISOString().slice(0, 10)}.csv`, await models.exportModelsCsv(req.query))));

router.get('/import-template.csv', (req, res) => sendCsv(res, 'model-import-template.csv', models.importTemplateCsv()));
// SKU Design Code Alteration (Master → Products & Items); before the /:id routes
const skuAlter = (req, res, next) => (can(req.user, ['pm-sku-design-code']) ? next() : res.status(403).json({ error: 'You do not have access to SKU Design Code Alteration' }));
router.get('/sku-alter/search',  skuAlter, asyncHandler(async (req, res) => res.json(await sku.designSearch(req.query))));
router.post('/sku-alter',        skuAlter, asyncHandler(async (req, res) => res.json(await sku.changeDesign(req.user, req.body || {}))));
router.get('/sku-alter/history', skuAlter, asyncHandler(async (req, res) => res.json(await sku.activity({ ...req.query, action: 'DESIGN_CHANGED' }))));
router.get('/names',     asyncHandler(async (req, res) => res.json(await models.listModelNames())));
router.get('/next-code', asyncHandler(async (req, res) => res.json(await models.suggestDesignCode(req.query))));

// Import Hub: ?commit=true saves; otherwise only checks and returns the preview
router.post('/import', upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose an Excel or CSV file' });
  let rows;
  try {
    const wb = xlsx.read(req.file.buffer, { type: 'buffer', cellDates: true });
    rows = xlsx.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  } catch {
    return res.status(400).json({ error: 'Could not read the file. Use .xlsx, .xls or .csv' });
  }
  res.json(await models.importModels(req.user, rows, { commit: req.query.commit === 'true' }));
}));

router.get('/:id',          asyncHandler(async (req, res) => res.json(await models.getModel(req.params.id))));
router.post('/',            asyncHandler(async (req, res) => res.status(201).json(await models.createModel(req.user, req.body))));
router.put('/:id',          asyncHandler(async (req, res) => res.json(await models.updateModel(req.params.id, req.body))));
router.patch('/:id/active', asyncHandler(async (req, res) => res.json(await models.setModelActive(req.params.id, req.body?.isActive))));
router.delete('/:id',       asyncHandler(async (req, res) => res.json(await models.deleteModel(req.params.id))));

// Stock pieces of a model
router.get('/:id/stock',              asyncHandler(async (req, res) => res.json(await models.listStock(req.params.id))));
router.post('/:id/stock',             asyncHandler(async (req, res) => res.status(201).json(await models.addStock(req.user, req.params.id, req.body?.pieces))));
router.patch('/:id/stock/:pieceId',   asyncHandler(async (req, res) => res.json(await models.updateStockPiece(req.params.id, req.params.pieceId, req.body || {}))));
router.delete('/:id/stock/:pieceId',  asyncHandler(async (req, res) => res.json(await models.deleteStockPiece(req.params.id, req.params.pieceId))));

export default router;
