import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/access.js';
import * as sys from '../services/sysconfig.service.js';

// Master → System Configuration. Settings are read by every screen that prints or weighs, so any signed-in user may read them.
const router = Router();
const deny = (res) => res.status(403).json({ error: 'You do not have access to this section' });
const settingPage = (req, res, next) => {
  const id = sys.settingPage(req.params.key);
  if (!id) return res.status(404).json({ error: 'Unknown setting' });
  return can(req.user, [id]) ? next() : deny(res);
};
const page = (req, res, next) => {
  const id = sys.pageOf(req.params.entity);
  if (!id) return res.status(404).json({ error: 'Unknown master' });
  return can(req.user, [id]) ? next() : deny(res);
};

router.use(authenticate);
router.get('/settings/:key',          asyncHandler(async (req, res) => res.json(await sys.getSetting(req.params.key))));
router.put('/settings/:key',          settingPage, asyncHandler(async (req, res) => res.json(await sys.saveSetting(req.user, req.params.key, req.body))));
router.post('/:entity/defaults',      page, asyncHandler(async (req, res) => res.json(await sys.seed(req.params.entity))));
router.get('/:entity',                page, asyncHandler(async (req, res) => res.json(await sys.list(req.params.entity, req.query))));
router.get('/:entity/:id',            page, asyncHandler(async (req, res) => res.json(await sys.get(req.params.entity, req.params.id))));
router.post('/:entity',               page, asyncHandler(async (req, res) => res.status(201).json(await sys.create(req.params.entity, req.body))));
router.put('/:entity/:id',            page, asyncHandler(async (req, res) => res.json(await sys.update(req.params.entity, req.params.id, req.body))));
router.patch('/:entity/:id/active',   page, asyncHandler(async (req, res) => res.json(await sys.setActive(req.params.entity, req.params.id, req.body?.isActive))));
router.delete('/:entity/:id',         page, asyncHandler(async (req, res) => res.json(await sys.remove(req.params.entity, req.params.id))));
export default router;
