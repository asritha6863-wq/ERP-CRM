import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/access.js';
import * as pr from '../services/pricing.service.js';

// Master ? Organization: margin and discount masters. Reading and changes both need the page.
const router = Router();
const need = (req, res, next) => {
  const id = pr.pageOf(req.params.entity);
  if (!id) return res.status(404).json({ error: 'Unknown master' });
  return can(req.user, [id]) ? next() : res.status(403).json({ error: 'You do not have access to this section' });
};

router.use(authenticate);
router.get('/:entity',              need, asyncHandler(async (req, res) => res.json(await pr.list(req.params.entity, req.query))));
router.get('/:entity/:id',          need, asyncHandler(async (req, res) => res.json(await pr.get(req.params.entity, req.params.id))));
router.post('/:entity',             need, asyncHandler(async (req, res) => res.status(201).json(await pr.create(req.user, req.params.entity, req.body))));
router.put('/:entity/:id',          need, asyncHandler(async (req, res) => res.json(await pr.update(req.params.entity, req.params.id, req.body))));
router.patch('/:entity/:id/active', need, asyncHandler(async (req, res) => res.json(await pr.setActive(req.params.entity, req.params.id, req.body?.isActive))));
router.delete('/:entity/:id',       need, asyncHandler(async (req, res) => res.json(await pr.remove(req.params.entity, req.params.id))));
export default router;
