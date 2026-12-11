import { Router } from 'express';
import multer from 'multer';
import prisma from '../utils/prisma.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { allow, allowModule, FIN } from '../utils/access.js';
import * as fin from '../services/finance/finance.service.js';
import * as reports from '../services/finance/reports.service.js';
import * as tx from '../services/finance/transactions.service.js';
const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: fin.ATTACHMENT_MAX, files: 1 } });
// Turn multer's size error into a normal 400 message
const attachment = (req, res, next) => upload.single('attachment')(req, res, (err) => (err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Attachment must be 5 MB or smaller' : 'Could not read the attachment' }) : next()));

// Access: Admin, or users granted the Finance page that uses each endpoint (see utils/access.js).
// Account lists and meta also feed Inventory purchase screens.
const V = (page) => FIN('vouchers', page);
const VOUCHER_PAGE = {
  CAPITAL_JOURNAL: V('capital-journal-voucher'), DEBIT_NOTE: V('advanced-note-console'), CREDIT_NOTE: V('advanced-note-console'),
  JOURNAL: V('journal-entry'), CONTRA: V('contra-entry'), PAYMENT: V('payment-voucher'), RECEIPT: V('receipt-voucher'),
  PETTY_CASH: V('petty-cash-entry'), VENDOR_INVOICE: V('vendor-invoicing'),
};
const POSTED = FIN('transactions', 'posted-entries');
const R = (page) => allow(FIN('reports', page));
// A voucher list asks for its types; every type must be one of the user's voucher pages
const voucherListAccess = (req) => {
  const types = String(req.query.types || '').split(',').filter(Boolean);
  if (!types.length) return [POSTED];
  const pages = types.map((t) => VOUCHER_PAGE[t]);
  return pages.every(Boolean) && pages.every((p) => p === pages[0]) ? [pages[0]] : [POSTED];
};
// Cancelling needs the page of that voucher's type
const voucherCancelAccess = async (req) => {
  const v = await prisma.voucher.findUnique({ where: { id: req.params.id }, select: { type: true } });
  return v && VOUCHER_PAGE[v.type] ? [VOUCHER_PAGE[v.type]] : [];
};

router.use(authenticate);
router.get('/meta', allowModule('fin-', 'inv-'), (req, res) => res.json({
  companyState: fin.COMPANY_STATE, states: fin.INDIAN_STATES, today: fin.todayIST(),
  tdsSections: Object.entries(fin.TDS_SECTIONS).map(([value, t]) => ({ value, ...t })),
  groups: Object.entries(fin.GROUP_LABELS).map(([value, label]) => ({ value, label })),
}));
router.get('/accounts',        allowModule('fin-', 'inv-', 'fr-'), asyncHandler(async (req, res) => res.json(await fin.listAccounts(req.query))));
const COA = allow(FIN('master', 'chart-of-accounts'));
router.post('/accounts',       COA, asyncHandler(async (req, res) => res.status(201).json(await fin.createAccount(req.body))));
router.put('/accounts/:id',    COA, asyncHandler(async (req, res) => res.json(await fin.updateAccount(req.params.id, req.body))));
router.get('/accounts/:id/balance', allowModule('fin-'), asyncHandler(async (req, res) => res.json(await fin.accountBalance(req.params.id))));
router.delete('/accounts/:id', COA, asyncHandler(async (req, res) => res.json(await fin.deleteAccount(req.params.id))));
router.get('/vouchers',             allow(voucherListAccess), asyncHandler(async (req, res) => res.json(await fin.listVouchers(req.query))));
router.get('/vouchers/:id',         allowModule('fin-'), asyncHandler(async (req, res) => res.json(await fin.getVoucher(req.params.id))));
router.get('/vouchers/:id/attachment', allowModule('fin-'), asyncHandler(async (req, res) => {
  const f = await fin.getAttachment(req.params.id);
  res.setHeader('Content-Type', f.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(f.fileName)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(Buffer.from(f.data));
}));
router.post('/vouchers/:id/cancel', allow(voucherCancelAccess), asyncHandler(async (req, res) => res.json(await fin.cancelVoucher(req.user, req.params.id, req.body?.reason))));
router.post('/capital-journals', allow(VOUCHER_PAGE.CAPITAL_JOURNAL), asyncHandler(async (req, res) => res.status(201).json(await fin.createCapitalJournal(req.user, req.body))));
router.post('/journals',         allow(VOUCHER_PAGE.JOURNAL), asyncHandler(async (req, res) => res.status(201).json(await fin.createJournalVoucher(req.user, req.body))));
router.post('/contras',          allow(VOUCHER_PAGE.CONTRA), asyncHandler(async (req, res) => res.status(201).json(await fin.createContra(req.user, req.body))));
router.post('/payments', allow(VOUCHER_PAGE.PAYMENT), attachment, asyncHandler(async (req, res) => res.status(201).json(await fin.createPayment(req.user, req.body, req.file))));
router.post('/receipts',         allow(VOUCHER_PAGE.RECEIPT), asyncHandler(async (req, res) => res.status(201).json(await fin.createReceipt(req.user, req.body))));
router.post('/petty-cash',       allow(VOUCHER_PAGE.PETTY_CASH), asyncHandler(async (req, res) => res.status(201).json(await fin.createPettyCash(req.user, req.body))));
router.post('/vendor-invoices',  allow(VOUCHER_PAGE.VENDOR_INVOICE), asyncHandler(async (req, res) => res.status(201).json(await fin.createVendorInvoice(req.user, req.body))));
router.post('/notes',            allow(VOUCHER_PAGE.DEBIT_NOTE), asyncHandler(async (req, res) => res.status(201).json(await fin.createNote(req.user, req.body))));
// Reports
router.get('/reports/balance-sheet', R('balance-sheet'), asyncHandler(async (req, res) => res.json(await reports.balanceSheet(req.query))));
router.get('/reports/cash-book',     R('cash-book'), asyncHandler(async (req, res) => res.json(await reports.cashBook(req.query))));
router.get('/reports/day-book',      R('day-book'), asyncHandler(async (req, res) => res.json(await reports.dayBook(req.query))));
router.get('/reports/trial-balance',  R('trial-balance'), asyncHandler(async (req, res) => res.json(await reports.trialBalance(req.query))));
router.get('/reports/payables',       R('payables'), asyncHandler(async (req, res) => res.json(await reports.partyBalances('PAYABLES', req.query))));
router.get('/reports/receivables',    R('receivables'), asyncHandler(async (req, res) => res.json(await reports.partyBalances('RECEIVABLES', req.query))));
router.get('/reports/profit-loss',    allow(FIN('reports', 'profit-loss'), 'rpt-profit-loss'), asyncHandler(async (req, res) => res.json(await reports.profitLoss(req.query))));
router.get('/reports/date-wise-cash', R('date-wise-cash-balance'), asyncHandler(async (req, res) => res.json(await reports.dateWiseCash(req.query))));
router.get('/cash-counts',            allow(FIN('reports', 'cash-balance-report'), FIN('reports', 'cash-tally-report')), asyncHandler(async (req, res) => res.json(await reports.getCashCount(req.query))));
router.put('/cash-counts',            R('cash-balance-report'), asyncHandler(async (req, res) => res.json(await reports.saveCashCount(req.user, req.body))));
// Transactions
const T = (page) => allow(FIN('transactions', page));
router.get('/bank-reconciliation',       T('bank-reconciliation'), asyncHandler(async (req, res) => res.json(await tx.bankReconciliation(req.query))));
router.put('/bank-reconciliation',       T('bank-reconciliation'), asyncHandler(async (req, res) => res.json(await tx.setBankDates(req.body?.items))));
router.post('/posting-check',            T('bulk-posting-utility'), asyncHandler(async (req, res) => res.json(await tx.postingCheck(req.body))));
router.get('/posted-entries',            T('posted-entries'), asyncHandler(async (req, res) => res.json(await tx.postedEntries(req.query))));
router.get('/cash-transfers',            T('cash-transactions'), asyncHandler(async (req, res) => res.json(await tx.listCashTransfers(req.query))));
router.post('/cash-transfers',           T('cash-transactions'), asyncHandler(async (req, res) => res.status(201).json(await tx.createCashTransfer(req.user, req.body))));
router.post('/cash-transfers/:id/receive', T('cash-transactions'), asyncHandler(async (req, res) => res.json(await tx.receiveCashTransfer(req.user, req.params.id, req.body))));
router.post('/cash-transfers/:id/reject',  T('cash-transactions'), asyncHandler(async (req, res) => res.json(await tx.closeCashTransfer(req.user, req.params.id, 'REJECTED', req.body?.reason))));
router.post('/cash-transfers/:id/cancel',  T('cash-transactions'), asyncHandler(async (req, res) => res.json(await tx.closeCashTransfer(req.user, req.params.id, 'CANCELLED', req.body?.reason))));
export default router;
