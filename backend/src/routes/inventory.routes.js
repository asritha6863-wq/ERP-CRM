import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/auth.middleware.js';
import { allow, allowModule, INV as I } from '../utils/access.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as po from '../services/inventory/procurement.service.js';
import * as st from '../services/inventory/stock.service.js';
import * as pb from '../services/inventory/purchase.service.js';
import * as ap from '../services/inventory/approval.service.js';
import * as ic from '../services/inventory/interCompany.service.js';
import * as mt from '../services/inventory/metal.service.js';
import * as sp from '../services/inventory/supplier.service.js';
import * as sku from '../services/inventory/sku.service.js';
import * as hm from '../services/inventory/hallmark.service.js';
import * as rp from '../services/inventory/repair.service.js';
import * as orp from '../services/inventory/ownRepair.service.js';
import { ATTACHMENT_MAX } from '../services/finance/finance.service.js';

const router = Router();
// Access: Admin, or users granted the Inventory page that uses each endpoint (see utils/access.js).
// Stock lookups and the metal pool are shared by many pages, so any Inventory page may read them.
router.use(authenticate);
const anyInventory = allowModule('inv-');
const BILL_PAGE = { WHOLESALE: { PURCHASE: 'wholesale-purchase', RETURN: 'wholesale-purchase-return' }, RETAIL: { PURCHASE: 'retail-purchase', RETURN: 'retail-purchase-return' } };
const billPage = (req) => { const pg = BILL_PAGE[req.body?.kind]?.[req.body?.direction]; return pg ? [I(pg)] : []; };

router.get('/purchase-orders',             allow(I('purchase-orders'), I('purchase-receipt-note')), asyncHandler(async (req, res) => res.json(await po.listOrders(req.query))));
router.post('/purchase-orders',            allow(I('purchase-orders')), asyncHandler(async (req, res) => res.status(201).json(await po.createOrder(req.user, req.body))));
router.get('/purchase-orders/:id',         allow(I('purchase-orders'), I('purchase-receipt-note')), asyncHandler(async (req, res) => res.json(await po.getOrder(req.params.id))));
router.put('/purchase-orders/:id',         allow(I('purchase-orders')), asyncHandler(async (req, res) => res.json(await po.updateOrder(req.params.id, req.body))));
router.post('/purchase-orders/:id/cancel', allow(I('purchase-orders')), asyncHandler(async (req, res) => res.json(await po.cancelOrder(req.params.id, req.body?.reason))));

router.get('/purchase-receipts',             allow(I('purchase-receipt-note'), I('retail-purchase')), asyncHandler(async (req, res) => res.json(await po.listReceipts(req.query))));
router.post('/purchase-receipts',            allow(I('purchase-receipt-note')), asyncHandler(async (req, res) => res.status(201).json(await po.createReceipt(req.user, req.body))));
router.post('/purchase-receipts/:id/cancel', allow(I('purchase-receipt-note')), asyncHandler(async (req, res) => res.json(await po.cancelReceipt(req.params.id, req.body?.reason))));

// Stock lookups
router.get('/stock/lookup',  anyInventory, asyncHandler(async (req, res) => res.json(await st.lookupCode(req.query))));
router.get('/stock/pieces',  anyInventory, asyncHandler(async (req, res) => res.json(await st.listPieces(req.query))));
router.get('/stock/loose',   anyInventory, asyncHandler(async (req, res) => res.json(await st.looseBalances(req.query))));

// Stock receipts
router.get('/stock-receipts',             allow(I('stock-receipt')), asyncHandler(async (req, res) => res.json(await st.listReceipts(req.query))));
router.post('/stock-receipts',            allow(I('stock-receipt')), asyncHandler(async (req, res) => res.status(201).json(await st.createReceipt(req.user, req.body))));
router.get('/stock-receipts/:id',         allow(I('stock-receipt')), asyncHandler(async (req, res) => res.json(await st.getReceipt(req.params.id))));
router.put('/stock-receipts/:id',         allow(I('stock-receipt')), asyncHandler(async (req, res) => res.json(await st.updateReceipt(req.user, req.params.id, req.body))));
router.post('/stock-receipts/:id/cancel', allow(I('stock-receipt')), asyncHandler(async (req, res) => res.json(await st.cancelReceipt(req.params.id))));

// Branch stock transfers
router.get('/stock-transfers',              allow(I('stock-transfer'), I('online-sale'), I('online-sale-receive')), asyncHandler(async (req, res) => res.json(await st.listTransfers(req.query))));
router.post('/stock-transfers',             allow(I('stock-transfer'), I('online-sale'), I('online-sale-receive')), asyncHandler(async (req, res) => res.status(201).json(await st.createTransfer(req.user, req.body))));
router.get('/stock-transfers/:id',          allow(I('stock-transfer'), I('online-sale'), I('online-sale-receive')), asyncHandler(async (req, res) => res.json(await st.getTransfer(req.params.id))));
router.post('/stock-transfers/:id/receive', allow(I('stock-transfer'), I('online-sale'), I('online-sale-receive')), asyncHandler(async (req, res) => res.json(await st.receiveTransfer(req.user, req.params.id))));
router.post('/stock-transfers/:id/cancel',  allow(I('stock-transfer'), I('online-sale'), I('online-sale-receive')), asyncHandler(async (req, res) => res.json(await st.cancelTransfer(req.user, req.params.id, req.body?.reason))));

// Internal (non-barcode) transfers
router.get('/internal-transfers',  allow(I('internal-stock-transfer')), asyncHandler(async (req, res) => res.json(await st.listInternalTransfers(req.query))));
router.post('/internal-transfers', allow(I('internal-stock-transfer')), asyncHandler(async (req, res) => res.status(201).json(await st.createInternalTransfer(req.user, req.body))));

// Stock verification
router.get('/stock-audits',                      allow(I('stock-verification'), I('stock-verification-history')), asyncHandler(async (req, res) => res.json(await st.listAudits(req.query))));
router.post('/stock-audits',                     allow(I('stock-verification')), asyncHandler(async (req, res) => res.status(201).json(await st.startAudit(req.user, req.body))));
router.get('/stock-audits/scans',                allow(I('stock-verification'), I('stock-verification-history')), asyncHandler(async (req, res) => res.json(await st.scanHistory(req.query))));
router.get('/stock-audits/:id',                  allow(I('stock-verification'), I('stock-verification-history')), asyncHandler(async (req, res) => res.json(await st.getAudit(req.params.id))));
router.post('/stock-audits/:id/scan',            allow(I('stock-verification')), asyncHandler(async (req, res) => res.json(await st.scanAudit(req.user, req.params.id, req.body))));
router.delete('/stock-audits/:id/scans/:scanId', allow(I('stock-verification')), asyncHandler(async (req, res) => res.json(await st.removeScan(req.params.id, req.params.scanId))));
router.post('/stock-audits/:id/close',           allow(I('stock-verification')), asyncHandler(async (req, res) => res.json(await st.closeAudit(req.user, req.params.id))));

// Wholesale / retail purchase entries and returns (kind WHOLESALE | RETAIL, direction PURCHASE | RETURN)
router.get('/purchase-bills',             allow(I('wholesale-purchase'), I('wholesale-purchase-return'), I('retail-purchase'), I('retail-purchase-return')), asyncHandler(async (req, res) => res.json(await pb.listBills(req.query))));
router.post('/purchase-bills',            allow(billPage), asyncHandler(async (req, res) => res.status(201).json(await pb.createBill(req.user, req.body?.kind, req.body?.direction, req.body))));
router.get('/purchase-bills/:id',         allow(I('wholesale-purchase'), I('wholesale-purchase-return'), I('retail-purchase'), I('retail-purchase-return')), asyncHandler(async (req, res) => res.json(await pb.getBill(req.params.id))));
router.post('/purchase-bills/:id/cancel', allow(I('wholesale-purchase'), I('wholesale-purchase-return'), I('retail-purchase'), I('retail-purchase-return')), asyncHandler(async (req, res) => res.json(await pb.cancelBill(req.user, req.params.id, req.body?.reason))));

// Approval memos
router.get('/approval-memos',             allow(I('approval-issue'), I('approval-receipt')), asyncHandler(async (req, res) => res.json(await ap.listMemos(req.query))));
router.post('/approval-memos',            allow(I('approval-issue')), asyncHandler(async (req, res) => res.status(201).json(await ap.createMemo(req.user, req.body))));
router.get('/approval-memos/:id',         allow(I('approval-issue'), I('approval-receipt')), asyncHandler(async (req, res) => res.json(await ap.getMemo(req.params.id))));
router.post('/approval-memos/:id/cancel', allow(I('approval-issue')), asyncHandler(async (req, res) => res.json(await ap.cancelMemo(req.user, req.params.id, req.body?.reason))));
router.get('/approval-receipts',          allow(I('approval-receipt')), asyncHandler(async (req, res) => res.json(await ap.listReceipts(req.query))));
router.post('/approval-receipts',         allow(I('approval-receipt')), asyncHandler(async (req, res) => res.status(201).json(await ap.createReceipt(req.user, req.body))));

// Inter-company transactions
router.get('/inter-company',                allow(I('inter-company')), asyncHandler(async (req, res) => res.json(await ic.listTransfers(req.query))));
router.post('/inter-company',               allow(I('inter-company')), asyncHandler(async (req, res) => res.status(201).json(await ic.createTransfer(req.user, req.body))));
router.get('/inter-company/:id',            allow(I('inter-company')), asyncHandler(async (req, res) => res.json(await ic.getTransfer(req.params.id))));
router.post('/inter-company/:id/dispatch',  allow(I('inter-company')), asyncHandler(async (req, res) => res.json(await ic.dispatchTransfer(req.user, req.params.id))));
router.post('/inter-company/:id/receive',   allow(I('inter-company')), asyncHandler(async (req, res) => res.json(await ic.receiveTransfer(req.user, req.params.id))));
router.post('/inter-company/:id/cancel',    allow(I('inter-company')), asyncHandler(async (req, res) => res.json(await ic.cancelTransfer(req.user, req.params.id, req.body?.reason))));
// Old gold, job work and melting
router.get('/metal-pool',                     anyInventory, asyncHandler(async (req, res) => res.json(await mt.poolBalances(req.query))));
router.get('/old-gold-purchases',             allow(I('old-gold-purchase'), I('old-gold-approval')), asyncHandler(async (req, res) => res.json(await mt.listOldGoldPurchases(req.query))));
router.post('/old-gold-purchases',            allow(I('old-gold-purchase')), asyncHandler(async (req, res) => res.status(201).json(await mt.createOldGoldPurchase(req.user, req.body))));
router.get('/old-gold-purchases/:id',         allow(I('old-gold-purchase'), I('old-gold-approval')), asyncHandler(async (req, res) => res.json(await mt.getOldGoldPurchase(req.params.id))));
router.post('/old-gold-purchases/:id/decide', allow(I('old-gold-approval')), asyncHandler(async (req, res) => res.json(await mt.decideOldGoldPurchase(req.user, req.params.id, req.body || {}))));
router.post('/old-gold-purchases/:id/cancel', allow(I('old-gold-purchase'), I('old-gold-approval')), asyncHandler(async (req, res) => res.json(await mt.cancelOldGoldPurchase(req.user, req.params.id, req.body?.reason))));
router.get('/old-gold-sales',                 allow(I('old-gold-sale')), asyncHandler(async (req, res) => res.json(await mt.listOldGoldSales(req.query))));
router.post('/old-gold-sales',                allow(I('old-gold-sale')), asyncHandler(async (req, res) => res.status(201).json(await mt.createOldGoldSale(req.user, req.body))));
router.post('/old-gold-sales/:id/cancel',     allow(I('old-gold-sale')), asyncHandler(async (req, res) => res.json(await mt.cancelOldGoldSale(req.user, req.params.id, req.body?.reason))));
router.get('/job-work',                       allow(I('job-work-issue')), asyncHandler(async (req, res) => res.json(await mt.listJobWork(req.query))));
router.post('/job-work',                      allow(I('job-work-issue')), asyncHandler(async (req, res) => res.status(201).json(await mt.createJobWork(req.user, req.body))));
router.post('/job-work/:id/cancel',           allow(I('job-work-issue')), asyncHandler(async (req, res) => res.json(await mt.cancelJobWork(req.user, req.params.id, req.body?.reason))));
router.get('/melting',                        allow(I('melting-issue'), I('melting-receipt'), I('melting-batches')), asyncHandler(async (req, res) => res.json(await mt.listMeltingBatches(req.query))));
router.post('/melting',                       allow(I('melting-issue')), asyncHandler(async (req, res) => res.status(201).json(await mt.createMeltingIssue(req.user, req.body))));
router.post('/melting/:id/receive',           allow(I('melting-receipt')), asyncHandler(async (req, res) => res.json(await mt.receiveMelting(req.user, req.params.id, req.body || {}))));
router.post('/melting/:id/cancel',            allow(I('melting-issue')), asyncHandler(async (req, res) => res.json(await mt.cancelMelting(req.user, req.params.id, req.body?.reason))));

// Masters: suppliers and supplier groups
const SUPPLIERS = allow('inv-master-suppliers');
const GROUPS = allow('inv-master-supplier-groups');
const docUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: ATTACHMENT_MAX, files: 1 } });
const doc = (req, res, next) => docUpload.single('file')(req, res, (err) => (err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'The document must be 5 MB or smaller' : 'Could not read the file' }) : next()));
router.get('/suppliers',                      SUPPLIERS, asyncHandler(async (req, res) => res.json(await sp.listSuppliers(req.query))));
router.get('/suppliers/gstin/:gstin',         SUPPLIERS, asyncHandler(async (req, res) => res.json(await sp.lookupGstin(req.params.gstin))));
router.get('/suppliers/next-ledger-code',     SUPPLIERS, asyncHandler(async (req, res) => res.json(await sp.nextLedgerCode())));
router.post('/suppliers',                     SUPPLIERS, asyncHandler(async (req, res) => res.status(201).json(await sp.createSupplier(req.user, req.body))));
router.get('/suppliers/:id',                  SUPPLIERS, asyncHandler(async (req, res) => res.json(await sp.getSupplier(req.params.id))));
router.put('/suppliers/:id',                  SUPPLIERS, asyncHandler(async (req, res) => res.json(await sp.updateSupplier(req.user, req.params.id, req.body))));
router.patch('/suppliers/:id/assign',         SUPPLIERS, asyncHandler(async (req, res) => res.json(await sp.assignSupplier(req.params.id, req.body?.assignedToId))));
router.delete('/suppliers/:id',               SUPPLIERS, asyncHandler(async (req, res) => res.json(await sp.deleteSupplier(req.params.id))));
router.post('/suppliers/:id/documents',       SUPPLIERS, doc, asyncHandler(async (req, res) => res.status(201).json(await sp.addDocument(req.params.id, req.body?.kind, req.file))));
router.get('/suppliers/:id/documents/:docId', SUPPLIERS, asyncHandler(async (req, res) => {
  const d = await sp.getDocument(req.params.id, req.params.docId);
  res.setHeader('Content-Type', d.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(d.fileName)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(Buffer.from(d.data));
}));
router.delete('/suppliers/:id/documents/:docId', SUPPLIERS, asyncHandler(async (req, res) => res.json(await sp.removeDocument(req.params.id, req.params.docId))));
router.get('/supplier-groups',        allow('inv-master-supplier-groups', 'inv-master-suppliers'), asyncHandler(async (req, res) => res.json(await sp.listGroups(req.query))));
router.post('/supplier-groups',       allow('inv-master-supplier-groups', 'inv-master-suppliers'), asyncHandler(async (req, res) => res.status(201).json(await sp.createGroup(req.body))));
router.put('/supplier-groups/:id',    GROUPS, asyncHandler(async (req, res) => res.json(await sp.updateGroup(req.params.id, req.body))));
router.delete('/supplier-groups/:id', GROUPS, asyncHandler(async (req, res) => res.json(await sp.deleteGroup(req.params.id))));

// Tools
const T = (page) => allow(I(page));
router.get('/sku/enquiry',          T('sku-enquiry'), asyncHandler(async (req, res) => res.json(await sku.enquiry(req.query))));
router.get('/sku/enquiry/filters',  allow(I('sku-enquiry'), I('sku-generation'), I('tag-weight-settings')), asyncHandler(async (req, res) => res.json(await sku.enquiryFilters())));
router.get('/sku/price/:barcode',   T('sku-price-check'), asyncHandler(async (req, res) => res.json(await sku.priceCheck(req.params.barcode))));
router.get('/sku/activity',         T('sku-activity'), asyncHandler(async (req, res) => res.json(await sku.activity(req.query))));
router.get('/sku/taggable-bills',   T('sku-generation'), asyncHandler(async (req, res) => res.json(await sku.taggableBills(req.query))));
router.get('/sku/bills/:id/lines',  T('sku-generation'), asyncHandler(async (req, res) => res.json(await sku.billLines(req.params.id))));
router.get('/sku/next-barcodes',    T('sku-generation'), asyncHandler(async (req, res) => res.json(await sku.nextBarcodes(req.query.prefix, req.query.count))));
router.post('/sku/generate',        T('sku-generation'), asyncHandler(async (req, res) => res.status(201).json(await sku.generatePieces(req.user, req.body))));
router.get('/sku/piece/:barcode',   allow(I('sku-reverse'), I('sku-alteration'), I('sku-enquiry')), asyncHandler(async (req, res) => res.json(await sku.getPiece(req.params.barcode))));
router.get('/sku/bulk-products',    allow(I('sku-reverse'), I('sku-alteration')), asyncHandler(async (req, res) => res.json(await sku.bulkProducts(req.query))));
router.get('/sku/reversals',        T('sku-reverse'), asyncHandler(async (req, res) => res.json(await sku.listReversals(req.query))));
router.post('/sku/reversals',       T('sku-reverse'), asyncHandler(async (req, res) => res.status(201).json(await sku.reversePiece(req.user, req.body))));
router.post('/sku/alterations',     T('sku-alteration'), asyncHandler(async (req, res) => res.status(201).json(await sku.alterPiece(req.user, req.body))));
router.get('/sku/tag-weights',      T('tag-weight-settings'), asyncHandler(async (req, res) => res.json(await sku.tagWeights(req.query))));
router.put('/sku/tag-weights/:id',  T('tag-weight-settings'), asyncHandler(async (req, res) => res.json(await sku.setTagWeight(req.user, req.params.id, req.body))));

// Hallmarking
const HM_ANY = allow(I('hallmark-issue'), I('hallmark-receipt'), I('hallmark-register'));
router.get('/hallmark/available-lines', T('hallmark-issue'), asyncHandler(async (req, res) => res.json(await hm.availableLines(req.query))));
router.get('/hallmark/issues',          HM_ANY, asyncHandler(async (req, res) => res.json(await hm.listIssues(req.query))));
router.post('/hallmark/issues',         T('hallmark-issue'), asyncHandler(async (req, res) => res.status(201).json(await hm.createIssue(req.user, req.body))));
router.get('/hallmark/issues/:id',      HM_ANY, asyncHandler(async (req, res) => res.json(await hm.getIssue(req.params.id))));
router.post('/hallmark/issues/:id/cancel', T('hallmark-issue'), asyncHandler(async (req, res) => res.json(await hm.cancelIssue(req.user, req.params.id, req.body?.reason))));
router.get('/hallmark/receipts',        allow(I('hallmark-receipt'), I('hallmark-register')), asyncHandler(async (req, res) => res.json(await hm.listReceipts(req.query))));
router.post('/hallmark/receipts',       T('hallmark-receipt'), asyncHandler(async (req, res) => res.status(201).json(await hm.createReceipt(req.user, req.body))));

// Customer repairs
const RP_ANY = allow(I('repair-inward'), I('repair-tracking'), I('repair-outward'));
router.get('/repairs',              RP_ANY, asyncHandler(async (req, res) => res.json(await rp.listJobs(req.query))));
router.post('/repairs',             T('repair-inward'), asyncHandler(async (req, res) => res.status(201).json(await rp.createJob(req.user, req.body))));
router.get('/repairs/find',         allow(I('repair-outward'), I('repair-tracking')), asyncHandler(async (req, res) => res.json(await rp.findJob(req.query.no))));
router.get('/repairs/register',     T('repair-register'), asyncHandler(async (req, res) => res.json(await rp.register(req.query))));
router.get('/repairs/:id',          RP_ANY, asyncHandler(async (req, res) => res.json(await rp.getJob(req.params.id))));
router.post('/repairs/:id/advance', T('repair-tracking'), asyncHandler(async (req, res) => res.json(await rp.advanceJob(req.user, req.params.id, req.body || {}))));
router.post('/repairs/:id/deliver', T('repair-outward'), asyncHandler(async (req, res) => res.json(await rp.deliverJob(req.user, req.params.id, req.body || {}))));
// Own stock repairs
const ORP_ANY = allow(I('own-repair-dashboard'), I('own-repair-inward'), I('own-repair-tracking'), I('own-repair-outward'));
router.get('/own-repairs',              ORP_ANY, asyncHandler(async (req, res) => res.json(await orp.listJobs(req.query))));
router.get('/own-repairs/piece',        T('own-repair-inward'), asyncHandler(async (req, res) => res.json(await orp.lookupPiece(req.query))));
router.post('/own-repairs',             T('own-repair-inward'), asyncHandler(async (req, res) => res.status(201).json(await orp.createJob(req.user, req.body))));
router.get('/own-repairs/find',         allow(I('own-repair-outward'), I('own-repair-tracking'), I('own-repair-dashboard')), asyncHandler(async (req, res) => res.json(await orp.findJob(req.query.no))));
router.get('/own-repairs/register',     T('own-repair-register'), asyncHandler(async (req, res) => res.json(await orp.register(req.query))));
router.get('/own-repairs/:id',          ORP_ANY, asyncHandler(async (req, res) => res.json(await orp.getJob(req.params.id))));
router.post('/own-repairs/:id/start',   allow(I('own-repair-tracking'), I('own-repair-dashboard')), asyncHandler(async (req, res) => res.json(await orp.startJob(req.user, req.params.id, req.body || {}))));
router.post('/own-repairs/:id/receive', T('own-repair-outward'), asyncHandler(async (req, res) => res.json(await orp.receiveJob(req.user, req.params.id, req.body || {}))));
router.post('/own-repairs/:id/cancel',  allow(I('own-repair-tracking'), I('own-repair-dashboard')), asyncHandler(async (req, res) => res.json(await orp.cancelJob(req.user, req.params.id, req.body?.reason))));
router.post('/repairs/:id/cancel',  allow(I('repair-tracking'), I('repair-inward')), asyncHandler(async (req, res) => res.json(await rp.cancelJob(req.user, req.params.id, req.body?.reason))));
export default router;
