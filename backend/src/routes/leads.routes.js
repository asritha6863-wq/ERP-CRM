import { Router }    from 'express';
import multer        from 'multer';
import { importLeadsFile } from '../controllers/import.controller.js';
import { authenticate }  from '../middleware/auth.middleware.js';
import {
  list, getOne, create, update, bulkAssign, convert,
  win, lose,
  getActivities, postActivity, importFile, recentActivity, checkPhone,
} from '../controllers/leads.controller.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const router = Router();
router.use(authenticate);

router.get('/',                        list);
router.get('/recent-activity',         recentActivity);   // must stay above '/:id'
router.get('/check-phone',             checkPhone);       // must stay above '/:id'
router.get('/:id',                     getOne);
router.post('/',                       create);
router.put('/:id',                     update);
router.post('/bulk-assign',            bulkAssign);
router.post('/:id/convert',            convert);
router.post('/:id/win',                win);
router.post('/:id/lose',               lose);
router.get('/:id/activities',          getActivities);
router.post('/:id/activities',         postActivity);
router.post('/import', upload.single('file'), importLeadsFile);

export default router;

