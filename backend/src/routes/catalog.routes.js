import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { allow } from '../utils/access.js';
import * as catalog from '../services/catalog.service.js';

// Read-only product catalog: every role by default, or users granted Catalog in their access list
const router = Router();
router.use(authenticate, allow('catalog'));
router.get('/',        asyncHandler(async (req, res) => res.json(await catalog.listCatalog(req.user, req.query))));
router.get('/filters', asyncHandler(async (req, res) => res.json(await catalog.catalogFilters())));
router.get('/:id',     asyncHandler(async (req, res) => res.json(await catalog.getCatalogItem(req.user, req.params.id))));
export default router;
