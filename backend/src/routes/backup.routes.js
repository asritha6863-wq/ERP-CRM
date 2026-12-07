import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { collectBackup, backupSummary, toWorkbookBuffer } from '../services/backup.service.js';

const router = Router();

// The whole database leaves the server here, so only ADMIN may use it
router.use(authenticate, requireRole('ADMIN'));

// Table names and row counts (no data)
router.get('/summary', asyncHandler(async (req, res) => {
  res.json(await backupSummary());
}));

// Full download. ?format=xlsx (default) or ?format=json
router.get('/', asyncHandler(async (req, res) => {
  const format = req.query.format === 'json' ? 'json' : 'xlsx';
  const backup = await collectBackup();
  const stamp  = backup.createdAt.slice(0, 19).replace(/[:T]/g, '-');
  console.log(`[backup] ${format} downloaded by ${req.user.email || req.user.id} at ${backup.createdAt}`);

  res.setHeader('Cache-Control', 'no-store');
  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="crm-backup-${stamp}.json"`);
    return res.send(JSON.stringify(backup));
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="crm-backup-${stamp}.xlsx"`);
  res.send(toWorkbookBuffer(backup));
}));

export default router;
