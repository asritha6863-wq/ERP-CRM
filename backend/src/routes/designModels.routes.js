import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as models from '../services/designModel.service.js';

const router = Router();

// Model Master is an Admin screen, like the other masters
router.use(authenticate, requireRole('ADMIN'));

router.get('/', asyncHandler(async (req, res) => res.json(await models.listModels(req.query))));

// Must stay above '/:id'
router.get('/export.csv', asyncHandler(async (req, res) => {
  const csv = await models.exportModelsCsv(req.query);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="models-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\uFEFF' + csv); // BOM so Excel reads ₹ and other characters correctly
}));

router.get('/:id',          asyncHandler(async (req, res) => res.json(await models.getModel(req.params.id))));
router.post('/',            asyncHandler(async (req, res) => res.status(201).json(await models.createModel(req.user, req.body))));
router.put('/:id',          asyncHandler(async (req, res) => res.json(await models.updateModel(req.params.id, req.body))));
router.patch('/:id/active', asyncHandler(async (req, res) => res.json(await models.setModelActive(req.params.id, req.body?.isActive))));
router.delete('/:id',       asyncHandler(async (req, res) => res.json(await models.deleteModel(req.params.id))));

export default router;
