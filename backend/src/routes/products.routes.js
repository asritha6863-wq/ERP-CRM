import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as products from '../services/product.service.js';

const router = Router();

// Product Master is an Admin screen, like the other masters
router.use(authenticate, requireRole('ADMIN'));

router.get('/',       asyncHandler(async (req, res) => res.json(await products.listProducts(req.query))));
router.get('/:id',    asyncHandler(async (req, res) => res.json(await products.getProduct(req.params.id))));
router.post('/',      asyncHandler(async (req, res) => res.status(201).json(await products.createProduct(req.user, req.body))));
router.put('/:id',    asyncHandler(async (req, res) => res.json(await products.updateProduct(req.params.id, req.body))));
router.delete('/:id', asyncHandler(async (req, res) => res.json(await products.deleteProduct(req.params.id))));

export default router;
