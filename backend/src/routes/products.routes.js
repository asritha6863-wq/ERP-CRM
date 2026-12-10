import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { can, canModule } from '../utils/access.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as products from '../services/product.service.js';

const router = Router();

// Product Master page edits products; Inventory pages also search them (reads only)
router.use(authenticate, (req, res, next) => {
  // Inventory screens and the Sales delivery challan pick products, so they may read them
  const ok = can(req.user, ['pm-products']) || (req.method === 'GET' && (canModule(req.user, ['inv-']) || can(req.user, ['sal-transactions-delivery-challan'])));
  return ok ? next() : res.status(403).json({ error: 'You do not have access to Product Master' });
});

router.get('/',       asyncHandler(async (req, res) => res.json(await products.listProducts(req.query))));
router.get('/:id',    asyncHandler(async (req, res) => res.json(await products.getProduct(req.params.id))));
router.post('/',      asyncHandler(async (req, res) => res.status(201).json(await products.createProduct(req.user, req.body))));
router.put('/:id',    asyncHandler(async (req, res) => res.json(await products.updateProduct(req.params.id, req.body))));
router.delete('/:id', asyncHandler(async (req, res) => res.json(await products.deleteProduct(req.params.id))));

export default router;
