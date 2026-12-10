import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/access.js';
import * as org from '../services/org.service.js';

// Master → Organization. Reading feeds dropdowns across the app, so any signed-in user may read; changes need the page.
const router = Router();
const deny = (res) => res.status(403).json({ error: 'You do not have access to this section' });
const page = (id) => (req, res, next) => (can(req.user, [id]) ? next() : deny(res));
const write = (req, res, next) => {
  const id = org.pageOf(req.params.entity);
  if (!id) return res.status(404).json({ error: 'Unknown master' });
  return can(req.user, [id]) ? next() : deny(res);
};

router.use(authenticate);
router.get('/tree',                     asyncHandler(async (req, res) => res.json(await org.tree())));
router.get('/profile/:companyId',       asyncHandler(async (req, res) => res.json(await org.getProfile(req.params.companyId))));
router.put('/profile/:companyId',       page('org-company-profile'), asyncHandler(async (req, res) => res.json(await org.saveProfile(req.params.companyId, req.body || {}))));
router.post('/states/defaults',         page('org-states'), asyncHandler(async (req, res) => res.json(await org.seedStates())));
router.put('/branches/:id/:section',    page('branches'), asyncHandler(async (req, res) => res.json(await org.setBranchSection(req.params.id, req.params.section, req.body || {}))));
router.get('/:entity',                  asyncHandler(async (req, res) => res.json(await org.list(req.params.entity, req.query))));
router.get('/:entity/:id',              asyncHandler(async (req, res) => res.json(await org.get(req.params.entity, req.params.id))));
router.post('/:entity',                 write, asyncHandler(async (req, res) => res.status(201).json(await org.create(req.user, req.params.entity, req.body))));
router.put('/:entity/:id',              write, asyncHandler(async (req, res) => res.json(await org.update(req.params.entity, req.params.id, req.body))));
router.delete('/:entity/:id',           write, asyncHandler(async (req, res) => res.json(await org.remove(req.params.entity, req.params.id))));
export default router;
