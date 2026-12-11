import { Router } from 'express';
import multer from 'multer';
import { importMasterFile } from '../controllers/import.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { can } from '../utils/access.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isCrmMaster, deleteCrmMaster } from '../services/crmMasterDelete.service.js';
import {
  listMaster,
  getMaster,
  createMaster,
  updateMaster,
  toggleMaster,
  deleteMaster,
  importMasterRows,
} from '../controllers/masters.controller.js';

const router = Router();
// Changing a master needs ADMIN or the page for that master in the user's access list (ids match the frontend menu)
const PRODUCT_KINDS = ['products', 'models', 'design-names', 'forms', 'sub-collections', 'categories', 'product-categories', 'sub-categories',
  'brands', 'labs', 'sizes', 'genders', 'metal-colors', 'collections', 'workstyles', 'articles'];
const ENTITY_PAGES = {
  'lead-sources': ['lead-source'], 'lead-statuses': ['lead-status'], channels: ['channel'], areas: ['area-master'], locations: ['location-master'],
  'pipeline-stages': ['stage-master', 'pipeline-stages'], 'lost-reasons': ['lost-reasons'], 'customer-categories': ['customer-categories'],
  'contact-types': ['contact-types'], companies: ['companies'], branches: ['branches'],
  purities: ['sm-purities'], suppliers: ['suppliers'], 'label-designs': ['label-designs'],
  ...Object.fromEntries(PRODUCT_KINDS.map((k) => [k, [`pm-${k}`]])),
};
const masterAccess = (req, res, next) => {
  const pages = ENTITY_PAGES[req.params.entity];
  if (req.user?.role === 'ADMIN' || (pages && can(req.user, pages))) return next();
  return res.status(403).json({ error: 'You do not have access to this master' });
};
router.use(authenticate);

// Reading a master list is needed by every role to fill dropdowns (lead form, filters).
// Creating, editing, importing and toggling still require master access.
router.get('/:entity', listMaster);

// Generic master CRUD — entity param selects the model
// Supported: branches, lead-sources, lead-statuses, pipeline-stages, lost-reasons, customer-categories
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
router.post('/:entity/import', masterAccess, upload.single('file'), importMasterFile);
router.get('/:entity/:id',   masterAccess, getMaster);
router.post('/:entity',      masterAccess, createMaster);
router.put('/:entity/:id',   masterAccess, updateMaster);
router.post('/:entity/import-rows', masterAccess, importMasterRows);   // product masters: preview / import parsed rows
router.patch('/:entity/:id/toggle', masterAccess, toggleMaster);
// CRM masters and product masters can be deleted only when nothing uses the entry
const deleteCrm = asyncHandler(async (req, res) => res.json(await deleteCrmMaster(req.params.entity, req.params.id)));
router.delete('/:entity/:id', masterAccess, (req, res, next) => (isCrmMaster(req.params.entity) ? deleteCrm(req, res, next) : deleteMaster(req, res, next)));

export default router;

