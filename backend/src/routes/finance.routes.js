import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as fin from '../services/finance/finance.service.js';
import * as reports from '../services/finance/reports.service.js';
import * as tx from '../services/finance/transactions.service.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: fin.ATTACHMENT_MAX, files: 1 } });
// Turn multer's size error into a normal 400 message
const attachment = (req, res, next) => upload.single('attachment')(req, res, (err) => (err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Attachment must be 5 MB or smaller' : 'Could not read the attachment' }) : next()));

// Finance is Admin only for now
router.use(authenticate, requireRole('ADMIN'));

router.get('/meta', (req, res) => res.json({
  companyState: fin.COMPANY_STATE, states: fin.INDIAN_STATES, today: fin.todayIST(),
  tdsSections: Object.entries(fin.TDS_SECTIONS).map(([value, t]) => ({ value, ...t })),
  groups: Object.entries(fin.GROUP_LABELS).map(([value, label]) => ({ value, label })),
}));

router.get('/accounts',        asyncHandler(async (req, res) => res.json(await fin.listAccounts(req.query))));
router.post('/accounts',       asyncHandler(async (req, res) => res.status(201).json(await fin.createAccount(req.body))));
router.put('/accounts/:id',    asyncHandler(async (req, res) => res.json(await fin.updateAccount(req.params.id, req.body))));
router.get('/accounts/:id/balance', asyncHandler(async (req, res) => res.json(await fin.accountBalance(req.params.id))));
router.delete('/accounts/:id', asyncHandler(async (req, res) => res.json(await fin.deleteAccount(req.params.id))));

router.get('/vouchers',             asyncHandler(async (req, res) => res.json(await fin.listVouchers(req.query))));
router.get('/vouchers/:id',         asyncHandler(async (req, res) => res.json(await fin.getVoucher(req.params.id))));
router.get('/vouchers/:id/attachment', asyncHandler(async (req, res) => {
  const f = await fin.getAttachment(req.params.id);
  res.setHeader('Content-Type', f.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(f.fileName)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(Buffer.from(f.data));
}));
router.post('/vouchers/:id/cancel', asyncHandler(async (req, res) => res.json(await fin.cancelVoucher(req.user, req.params.id, req.body?.reason))));

router.post('/capital-journals', asyncHandler(async (req, res) => res.status(201).json(await fin.createCapitalJournal(req.user, req.body))));
router.post('/journals',         asyncHandler(async (req, res) => res.status(201).json(await fin.createJournalVoucher(req.user, req.body))));
router.post('/contras',          asyncHandler(async (req, res) => res.status(201).json(await fin.createContra(req.user, req.body))));
router.post('/payments', attachment, asyncHandler(async (req, res) => res.status(201).json(await fin.createPayment(req.user, req.body, req.file))));
router.post('/receipts',         asyncHandler(async (req, res) => res.status(201).json(await fin.createReceipt(req.user, req.body))));
router.post('/petty-cash',       asyncHandler(async (req, res) => res.status(201).json(await fin.createPettyCash(req.user, req.body))));
router.post('/vendor-invoices',  asyncHandler(async (req, res) => res.status(201).json(await fin.createVendorInvoice(req.user, req.body))));
router.post('/notes',            asyncHandler(async (req, res) => res.status(201).json(await fin.createNote(req.user, req.body))));

// Reports
router.get('/reports/balance-sheet', asyncHandler(async (req, res) => res.json(await reports.balanceSheet(req.query))));
router.get('/reports/cash-book',     asyncHandler(async (req, res) => res.json(await reports.cashBook(req.query))));
router.get('/reports/day-book',      asyncHandler(async (req, res) => res.json(await reports.dayBook(req.query))));
router.get('/reports/trial-balance',  asyncHandler(async (req, res) => res.json(await reports.trialBalance(req.query))));
router.get('/reports/payables',       asyncHandler(async (req, res) => res.json(await reports.partyBalances('PAYABLES', req.query))));
router.get('/reports/receivables',    asyncHandler(async (req, res) => res.json(await reports.partyBalances('RECEIVABLES', req.query))));
router.get('/reports/profit-loss',    asyncHandler(async (req, res) => res.json(await reports.profitLoss(req.query))));
router.get('/reports/date-wise-cash', asyncHandler(async (req, res) => res.json(await reports.dateWiseCash(req.query))));
router.get('/cash-counts',            asyncHandler(async (req, res) => res.json(await reports.getCashCount(req.query))));
router.put('/cash-counts',            asyncHandler(async (req, res) => res.json(await reports.saveCashCount(req.user, req.body))));
// Transactions
router.get('/bank-reconciliation',       asyncHandler(async (req, res) => res.json(await tx.bankReconciliation(req.query))));
router.put('/bank-reconciliation',       asyncHandler(async (req, res) => res.json(await tx.setBankDates(req.body?.items))));
router.post('/posting-check',            asyncHandler(async (req, res) => res.json(await tx.postingCheck(req.body))));
router.get('/posted-entries',            asyncHandler(async (req, res) => res.json(await tx.postedEntries(req.query))));
router.get('/cash-transfers',            asyncHandler(async (req, res) => res.json(await tx.listCashTransfers(req.query))));
router.post('/cash-transfers',           asyncHandler(async (req, res) => res.status(201).json(await tx.createCashTransfer(req.user, req.body))));
router.post('/cash-transfers/:id/receive', asyncHandler(async (req, res) => res.json(await tx.receiveCashTransfer(req.user, req.params.id, req.body))));
router.post('/cash-transfers/:id/reject',  asyncHandler(async (req, res) => res.json(await tx.closeCashTransfer(req.user, req.params.id, 'REJECTED', req.body?.reason))));
router.post('/cash-transfers/:id/cancel',  asyncHandler(async (req, res) => res.json(await tx.closeCashTransfer(req.user, req.params.id, 'CANCELLED', req.body?.reason))));
export default router;
