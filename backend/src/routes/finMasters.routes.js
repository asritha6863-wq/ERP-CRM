import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can, canModule } from '../utils/access.js';
import * as fm from '../services/financeMasters.service.js';

// Master → Finance & Rates. Changing a master needs its page; reading is also open to Finance and Inventory users.
const router = Router();
const deny = (res) => res.status(403).json({ error: 'You do not have access to this section' });
const page = (id) => (req, res, next) => (can(req.user, [id]) ? next() : deny(res));
const entityAccess = (req, res, next) => {
  const id = fm.pageOf(req.params.entity);
  if (!id) return res.status(404).json({ error: 'Unknown master' });
  const read = req.method === 'GET' && canModule(req.user, ['fin-', 'inv-', 'fr-']);
  return can(req.user, [id]) || read ? next() : deny(res);
};
const RATES = page('fr-metal-rates');

router.use(authenticate);
// Metal rates (the ticker is shown in every page's footer)
router.get('/metal-rates/ticker',      asyncHandler(async (req, res) => res.json(await fm.ticker(req.user, req.query))));
router.get('/metal-rates',             RATES, asyncHandler(async (req, res) => res.json(await fm.listRates(req.query))));
router.get('/metal-rates/log',         RATES, asyncHandler(async (req, res) => res.json(await fm.rateLog(req.query))));
router.post('/metal-rates',            RATES, asyncHandler(async (req, res) => res.json(await fm.saveRate(req.user, req.body || {}))));
router.patch('/metal-rates/:id/footer', RATES, asyncHandler(async (req, res) => res.json(await fm.setRateFooter(req.user, req.params.id, req.body?.showInFooter))));
// Extra actions
router.post('/payment-methods/defaults', page('fr-payment-methods'), asyncHandler(async (req, res) => res.json(await fm.seedPaymentMethods())));
router.post('/making-charges/import',    page('fr-making-charges'), asyncHandler(async (req, res) => res.json(await fm.importMaking(req.user, req.body?.rows, req.query.commit === 'true'))));
// The other masters
router.get('/:entity',        entityAccess, asyncHandler(async (req, res) => res.json(await fm.list(req.params.entity, req.query))));
router.post('/:entity',       entityAccess, asyncHandler(async (req, res) => res.status(201).json(await fm.create(req.user, req.params.entity, req.body))));
router.get('/:entity/:id',    entityAccess, asyncHandler(async (req, res) => res.json(await fm.get(req.params.entity, req.params.id))));
router.put('/:entity/:id',    entityAccess, asyncHandler(async (req, res) => res.json(await fm.update(req.params.entity, req.params.id, req.body))));
router.delete('/:entity/:id', entityAccess, asyncHandler(async (req, res) => res.json(await fm.remove(req.params.entity, req.params.id))));
export default router;
