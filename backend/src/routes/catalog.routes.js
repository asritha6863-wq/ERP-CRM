import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as catalog from '../services/catalog.service.js';

// Read-only product catalog for every logged-in role
const router = Router();
router.use(authenticate);
router.get('/',        asyncHandler(async (req, res) => res.json(await catalog.listCatalog(req.user, req.query))));
router.get('/filters', asyncHandler(async (req, res) => res.json(await catalog.catalogFilters())));
router.get('/:id',     asyncHandler(async (req, res) => res.json(await catalog.getCatalogItem(req.user, req.params.id))));
export default router;
