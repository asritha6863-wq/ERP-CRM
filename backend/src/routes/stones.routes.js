import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can, canModule } from '../utils/access.js';
import * as st from '../services/stone.service.js';

// Master → Stones & Materials. Reading is open to the stone pages and Inventory screens; changes need the page itself.
const router = Router();
const need = (pages, readByInventory) => (req, res, next) => (can(req.user, pages) || (readByInventory && req.method === 'GET' && canModule(req.user, ['inv-']))
  ? next() : res.status(403).json({ error: 'You do not have access to this section' }));
const STONES = ['sm-stones'], ATTRS = ['sm-stone-attributes'];
// The stone margin and discount masters pick stones and stone types
const PRICING = ['org-stone-margin', 'org-stone-discount'];

router.use(authenticate);
router.get('/attributes',        need([...ATTRS, ...STONES, ...PRICING], true), asyncHandler(async (req, res) => res.json(await st.listAttributes(req.query))));
router.post('/attributes',       need(ATTRS), asyncHandler(async (req, res) => res.status(201).json(await st.addAttribute(req.body || {}))));
router.delete('/attributes/:id', need(ATTRS), asyncHandler(async (req, res) => res.json(await st.deleteAttribute(req.params.id))));
router.get('/',                  need([...STONES, ...PRICING], true), asyncHandler(async (req, res) => res.json(await st.listStones(req.query))));
router.post('/import',           need(STONES), asyncHandler(async (req, res) => res.json(await st.importStones(req.user, req.body?.rows, req.query.commit === 'true'))));
router.post('/',                 need(STONES), asyncHandler(async (req, res) => res.status(201).json(await st.createStone(req.user, req.body || {}))));
router.get('/:id',               need(STONES, true), asyncHandler(async (req, res) => res.json(await st.getStone(req.params.id))));
router.put('/:id',               need(STONES), asyncHandler(async (req, res) => res.json(await st.updateStone(req.params.id, req.body || {}))));
router.delete('/:id',            need(STONES), asyncHandler(async (req, res) => res.json(await st.deleteStone(req.params.id))));
export default router;
