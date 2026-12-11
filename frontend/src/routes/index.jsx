import { Routes, Route, Navigate } from 'react-router-dom';
import Login        from '../pages/Login.jsx';
import Dashboard    from '../pages/Dashboard.jsx';
import ComingSoon   from '../pages/ComingSoon.jsx';
import AppLayout    from '../layouts/AppLayout.jsx';
import ProtectedRoute, { RoleGuard } from './ProtectedRoute.jsx';

// Masters
import MasterCrudScreen from '../pages/masters/MasterCrudScreen.jsx';
import CRMMasterScreen  from '../pages/masters/CRMMasterScreen.jsx';
import UsersScreen      from '../pages/masters/UsersScreen.jsx';
import BackupPage       from '../pages/masters/BackupPage.jsx';
import { InvoiceSettingsPage, TransactionTypesPage, PurchaseTypesPage, ProcessTypesPage, WeighingScalePage } from '../pages/masters/SysConfigPages.jsx';
import ProductMasterPage from '../pages/masters/ProductMasterPage.jsx';
import ProductCatalogPage from '../pages/masters/ProductCatalogPage.jsx';
import ModelCatalogPage from '../pages/masters/ModelCatalogPage.jsx';
import FinancePlaceholderPage from '../pages/finance/FinancePlaceholderPage.jsx';
import InventoryPlaceholderPage from '../pages/inventory/InventoryPlaceholderPage.jsx';
import SalesPlaceholderPage from '../pages/sales/SalesPlaceholderPage.jsx';
import { StaffTargetsPage, BranchTargetsPage, IncentiveSetupPage, StaffIncentivesPage } from '../pages/performance/PerformancePages.jsx';
import { ImportHubPage, BulkStockImportPage } from '../pages/imports/ImportPages.jsx';
import * as RC from '../pages/reportCenter/StockReportPages.jsx';
import { SchemeDashboardPage, SchemeManagementPage, EnrollmentApprovalsPage, SchemeMasterPage, SchemeAgreementPage, PaymentDuePage, CollectionHistoryPage, AdvanceBookingPage, LifecycleReportPage, SchemePlaceholderPage } from '../pages/schemes/SchemePages.jsx';
import { SalesDashboardPage, CashCounterPage, RetailPosPage, EstimatesPage } from '../pages/sales/SalesPages.jsx';
import CustomerDirectoryPage from '../pages/sales/CustomerDirectoryPage.jsx';
import { B2bPosPage, WholesaleBillingPage, SalesHistoryPage, EstimateHistoryPage } from '../pages/sales/SalesBillingPages.jsx';
import { SalesReturnApprovalPage, CreditNotesPage, DeliveryChallanPage } from '../pages/sales/SalesReturnPages.jsx';
import { CustomerAdvancePage, CreditManagementPage } from '../pages/sales/SalesCreditPages.jsx';
import { PurchaseOrdersPage, PurchaseReceiptPage } from '../pages/inventory/ProcurementPages.jsx';
import { StockReceiptPage, StockTransferPage, InternalTransferPage, StockVerificationPage, StockVerificationHistoryPage } from '../pages/inventory/StockPages.jsx';
import { WholesalePurchasePage, WholesaleReturnPage, RetailPurchasePage, RetailReturnPage } from '../pages/inventory/PurchasePages.jsx';
import { ApprovalIssuePage, ApprovalReceiptPage, OnlineSalePage, OnlineSaleReceivePage, InterCompanyPage } from '../pages/inventory/MemoPages.jsx';
import { OldGoldPurchasePage, OldGoldApprovalPage, OldGoldSalePage, JobWorkIssuePage, MeltingIssuePage, MeltingReceiptPage, MeltingBatchesPage } from '../pages/inventory/MetalPages.jsx';
import { SuppliersPage, SupplierGroupsPage } from '../pages/inventory/SupplierPages.jsx';
import { SkuEnquiryPage, SkuPriceCheckPage, SkuActivityPage, SkuGenerationPage, SkuReversePage, SkuAlterationPage, TagWeightPage } from '../pages/inventory/ToolPages.jsx';
import { HallmarkIssuePage, HallmarkReceiptPage, HallmarkRegisterPage } from '../pages/inventory/HallmarkPages.jsx';
import { RepairInwardPage, RepairTrackingPage, RepairOutwardPage, RepairRegisterPage } from '../pages/inventory/RepairPages.jsx';
import { OwnRepairDashboardPage, OwnRepairInwardPage, OwnRepairTrackingPage, OwnRepairOutwardPage, OwnRepairRegisterPage } from '../pages/inventory/OwnRepairPages.jsx';
import SkuDesignCodePage from '../pages/masters/SkuDesignCodePage.jsx';
import { StoneMasterPage, StoneAttributesPage } from '../pages/masters/StonePages.jsx';
import { OrganizationPage, CompaniesPage, GstRegistrationsPage, BranchesPage, InvoiceSeriesPage, CountersPage, CompanyProfilePage, StatesPage } from '../pages/masters/OrgPages.jsx';
import { MarginPage, StoneMarginPage, DiscountPage, StoneDiscountPage, PromotionsPage, PackagesPage } from '../pages/masters/PricingPages.jsx';
import { MetalRatesPage, BankMasterPage, PaymentMethodPage, TdsMasterPage, AdvancePlanPage, OtherChargesPage, MakingChargesPage, BuyBackPage } from '../pages/masters/FinanceRatePages.jsx';
import CatalogPage from '../pages/catalog/CatalogPage.jsx';
import CapitalJournalPage, { JournalVoucherPage } from '../pages/finance/CapitalJournalPage.jsx';
import { ContraPage, PaymentPage, ReceiptPage, PettyCashPage } from '../pages/finance/TransferPages.jsx';
import VendorInvoicePage from '../pages/finance/VendorInvoicePage.jsx';
import { BalanceSheetPage, CashBookPage, DayBookPage } from '../pages/finance/ReportPages.jsx';
import { TrialBalancePage, PayablesPage, ReceivablesPage, ProfitLossPage, CashDenominationsPage, DateWiseCashPage, CashTallyPage } from '../pages/finance/ReportPages2.jsx';
import { BankReconciliationPage, BulkPostingPage, PostedEntriesPage, CashTransactionsPage } from '../pages/finance/TransactionPages.jsx';
import NoteConsolePage from '../pages/finance/NoteConsolePage.jsx';
import { FinanceGroupsPage, ChartOfAccountsPage, LedgerPostingSetupPage, FinancialYearSettingsPage } from '../pages/finance/FinanceMasterPages.jsx';
import {
  PIPELINE_STAGES_CONFIG,
  LOST_REASONS_CONFIG,
  CUSTOMER_CATEGORIES_CONFIG,
  CONTACT_TYPES_CONFIG,
  STAGE_MASTER_CONFIG,
  AREA_MASTER_CONFIG,
  LOCATION_MASTER_CONFIG,
  CHANNEL_MASTER_CONFIG,
  LEAD_STATUS_MASTER_CONFIG,
  LEAD_SOURCE_MASTER_CONFIG,
} from '../pages/masters/configs.jsx';

// Leads & Customers & Contacts
import LeadsPage        from '../pages/leads/LeadsPage.jsx';
import InstoreLeadsPage from '../pages/leads/InstoreLeadsPage.jsx';
import PendingCallsPage from '../pages/leads/PendingCallsPage.jsx';
import LeadDetailPage   from '../pages/leads/LeadDetailPage.jsx';
import CustomersPage    from '../pages/customers/CustomersPage.jsx';
import ContactsPage     from '../pages/contacts/ContactsPage.jsx';

// Pipeline
import PipelinePage from '../pages/pipeline/PipelinePage.jsx';

// Engagement
import ReminderCenterPage from '../pages/engagement/ReminderCenterPage.jsx';
import CampaignManagerPage from '../pages/engagement/CampaignManagerPage.jsx';
import CelebrationHubPage from '../pages/engagement/CelebrationHubPage.jsx';

// Analytics
import SalesPerformancePage from '../pages/analytics/SalesPerformancePage.jsx';
import LocationSalesPage    from '../pages/analytics/LocationSalesPage.jsx';
import CrmAnalyticsPage     from '../pages/analytics/CrmAnalyticsPage.jsx';

// Reports
import LeadReportPage       from '../pages/reports/LeadReportPage.jsx';
import InstoreLeadReportPage from '../pages/reports/InstoreLeadReportPage.jsx';
import BdeReportPage        from '../pages/reports/BdeReportPage.jsx';
import FeedbackReportPage   from '../pages/reports/FeedbackReportPage.jsx';
import IncentiveReportPage  from '../pages/reports/IncentiveReportPage.jsx';
import CustomerFeedPage     from '../pages/activity/CustomerFeedPage.jsx';
import TasksPage            from '../pages/activity/TasksPage.jsx';
import VisitManagementPage  from '../pages/visits/VisitManagementPage.jsx';
import VisitReportPage      from '../pages/visits/VisitReportPage.jsx';
import BdeFieldPage         from '../pages/bde/BdeFieldPage.jsx';
import BdeVisitsPage        from '../pages/bde/BdeVisitsPage.jsx';
import BdeLiveMapPage       from '../pages/bde/BdeLiveMapPage.jsx';
import AppointmentDeskPage  from '../pages/appointments/AppointmentDeskPage.jsx';
import CustomerIntelligencePage from '../pages/customers/CustomerIntelligencePage.jsx';
import InteractionLogsPage     from '../pages/customers/InteractionLogsPage.jsx';
import CustomerSegmentationPage from '../pages/customers/CustomerSegmentationPage.jsx';
import MarriagePurchasePage     from '../pages/customers/MarriagePurchasePage.jsx';
import CustomerProfilePage  from '../pages/customers/CustomerProfilePage.jsx';

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<Login />} />

      {/* Protected */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>

          {/* Main modules */}
          <Route path="/dashboard"     element={<Dashboard />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/contacts"      element={<ContactsPage />} />
          <Route path="/leads"         element={<LeadsPage />} />
          <Route path="/instore-leads" element={<InstoreLeadsPage />} />
          <Route path="/pending-calls" element={<PendingCallsPage />} />
          <Route path="/leads/:id"     element={<LeadDetailPage />} />
          <Route path="/customers"             element={<CustomersPage />} />
          <Route path="/customers/:id"         element={<CustomerProfilePage />} />
          <Route path="/customer-intelligence" element={<CustomerIntelligencePage />} />
          <Route path="/interaction-logs"      element={<InteractionLogsPage />} />
          <Route path="/customer-segmentation" element={<CustomerSegmentationPage />} />
          <Route path="/marriage-purchase"     element={<MarriagePurchasePage />} />
          <Route path="/pipeline"      element={<PipelinePage />} />
          <Route path="/engagement"              element={<ComingSoon name="Engagement" />} />
          <Route path="/engagement/reminders"   element={<ReminderCenterPage />} />
          <Route path="/engagement/campaigns"   element={<CampaignManagerPage />} />
          <Route path="/engagement/celebration" element={<CelebrationHubPage />} />
          <Route path="/analytics"          element={<ComingSoon name="Analytics" />} />
          <Route path="/analytics/sales"    element={<SalesPerformancePage />} />
          <Route path="/analytics/location" element={<LocationSalesPage />} />
          <Route path="/analytics/crm"      element={<CrmAnalyticsPage />} />
          <Route path="/reports"                      element={<ComingSoon name="Reports" />} />
          <Route path="/reports/leads"               element={<LeadReportPage />} />
          <Route path="/reports/instore-leads"       element={<InstoreLeadReportPage />} />
          <Route path="/reports/bde"                 element={<BdeReportPage />} />
          <Route path="/reports/customer-feedback"   element={<FeedbackReportPage />} />
          <Route path="/reports/incentive"           element={<IncentiveReportPage />} />
          <Route path="/activity"        element={<ComingSoon name="Activity" />} />
          <Route path="/activity/feed"   element={<CustomerFeedPage />} />
          <Route path="/activity/tasks"  element={<TasksPage />} />
          <Route path="/visits"                   element={<ComingSoon name="Visits" />} />
          <Route path="/visits/management"        element={<VisitManagementPage />} />
          <Route path="/visits/report"            element={<VisitReportPage />} />
          <Route path="/appointments"             element={<ComingSoon name="Appointments" />} />
          <Route path="/appointments/desk"        element={<AppointmentDeskPage />} />
          <Route path="/bde-field"                element={<Navigate to="/bde-field/visit" replace />} />
          <Route path="/bde-field/visit"          element={<BdeFieldPage />} />
          <Route path="/bde-field/visits"         element={<BdeVisitsPage />} />
          <Route path="/bde-field/live-map"       element={<RoleGuard roles={['ADMIN', 'MANAGER']}><BdeLiveMapPage /></RoleGuard>} />

          {/* Masters — Admin only */}
          <Route path="/masters/organization" element={<RoleGuard roles={['ADMIN']}><OrganizationPage /></RoleGuard>} />
          <Route path="/masters/companies" element={<RoleGuard roles={['ADMIN']}><CompaniesPage /></RoleGuard>} />
          <Route path="/masters/gst-registrations" element={<RoleGuard roles={['ADMIN']}><GstRegistrationsPage /></RoleGuard>} />
          <Route path="/masters/branches" element={<RoleGuard roles={['ADMIN']}><BranchesPage /></RoleGuard>} />
          <Route path="/masters/invoice-series" element={<RoleGuard roles={['ADMIN']}><InvoiceSeriesPage /></RoleGuard>} />
          <Route path="/masters/counters" element={<RoleGuard roles={['ADMIN']}><CountersPage /></RoleGuard>} />
          <Route path="/masters/company-profile" element={<RoleGuard roles={['ADMIN']}><CompanyProfilePage /></RoleGuard>} />
          <Route path="/masters/margins" element={<RoleGuard roles={['ADMIN']}><MarginPage /></RoleGuard>} />
          <Route path="/masters/stone-margins" element={<RoleGuard roles={['ADMIN']}><StoneMarginPage /></RoleGuard>} />
          <Route path="/masters/discounts" element={<RoleGuard roles={['ADMIN']}><DiscountPage /></RoleGuard>} />
          <Route path="/masters/stone-discounts" element={<RoleGuard roles={['ADMIN']}><StoneDiscountPage /></RoleGuard>} />
          <Route path="/masters/promotions" element={<RoleGuard roles={['ADMIN']}><PromotionsPage /></RoleGuard>} />
          <Route path="/masters/package-discounts" element={<RoleGuard roles={['ADMIN']}><PackagesPage /></RoleGuard>} />
          <Route path="/masters/states" element={<RoleGuard roles={['ADMIN']}><StatesPage /></RoleGuard>} />
          <Route path="/masters/contact-types"       element={<RoleGuard roles={['ADMIN']}><MasterCrudScreen config={CONTACT_TYPES_CONFIG} /></RoleGuard>} />
          <Route path="/masters/stage"               element={<RoleGuard roles={['ADMIN']}><CRMMasterScreen config={STAGE_MASTER_CONFIG} /></RoleGuard>} />
          <Route path="/masters/areas"               element={<RoleGuard roles={['ADMIN']}><CRMMasterScreen config={AREA_MASTER_CONFIG} /></RoleGuard>} />
          <Route path="/masters/locations"           element={<RoleGuard roles={['ADMIN']}><CRMMasterScreen config={LOCATION_MASTER_CONFIG} /></RoleGuard>} />
          <Route path="/masters/lead-sources"        element={<RoleGuard roles={['ADMIN']}><CRMMasterScreen config={LEAD_SOURCE_MASTER_CONFIG} /></RoleGuard>} />
          <Route path="/masters/channels"            element={<RoleGuard roles={['ADMIN']}><CRMMasterScreen config={CHANNEL_MASTER_CONFIG} /></RoleGuard>} />
          <Route path="/masters/lead-statuses"       element={<RoleGuard roles={['ADMIN']}><CRMMasterScreen config={LEAD_STATUS_MASTER_CONFIG} /></RoleGuard>} />
          <Route path="/masters/pipeline-stages"     element={<RoleGuard roles={['ADMIN']}><MasterCrudScreen config={PIPELINE_STAGES_CONFIG} /></RoleGuard>} />
          <Route path="/masters/lost-reasons"        element={<RoleGuard roles={['ADMIN']}><MasterCrudScreen config={LOST_REASONS_CONFIG} /></RoleGuard>} />
          <Route path="/masters/customer-categories" element={<RoleGuard roles={['ADMIN']}><MasterCrudScreen config={CUSTOMER_CATEGORIES_CONFIG} /></RoleGuard>} />
          <Route path="/masters/users"               element={<RoleGuard roles={['ADMIN']}><UsersScreen /></RoleGuard>} />
          <Route path="/masters/backup"              element={<RoleGuard roles={['ADMIN']}><BackupPage /></RoleGuard>} />
          <Route path="/masters/invoice-settings" element={<RoleGuard roles={['ADMIN']}><InvoiceSettingsPage /></RoleGuard>} />
          <Route path="/masters/transaction-types" element={<RoleGuard roles={['ADMIN']}><TransactionTypesPage /></RoleGuard>} />
          <Route path="/masters/purchase-types" element={<RoleGuard roles={['ADMIN']}><PurchaseTypesPage /></RoleGuard>} />
          <Route path="/masters/process-types" element={<RoleGuard roles={['ADMIN']}><ProcessTypesPage /></RoleGuard>} />
          <Route path="/masters/weighing-scale" element={<RoleGuard roles={['ADMIN']}><WeighingScalePage /></RoleGuard>} />
          <Route path="/finance/capital-journal-voucher" element={<RoleGuard roles={['ADMIN']}><CapitalJournalPage /></RoleGuard>} />
          <Route path="/finance/advanced-note-console"   element={<RoleGuard roles={['ADMIN']}><NoteConsolePage /></RoleGuard>} />
          <Route path="/finance/journal-entry"           element={<RoleGuard roles={['ADMIN']}><JournalVoucherPage /></RoleGuard>} />
          <Route path="/finance/contra-entry"            element={<RoleGuard roles={['ADMIN']}><ContraPage /></RoleGuard>} />
          <Route path="/finance/payment-voucher"         element={<RoleGuard roles={['ADMIN']}><PaymentPage /></RoleGuard>} />
          <Route path="/finance/receipt-voucher"         element={<RoleGuard roles={['ADMIN']}><ReceiptPage /></RoleGuard>} />
          <Route path="/finance/petty-cash-entry"        element={<RoleGuard roles={['ADMIN']}><PettyCashPage /></RoleGuard>} />
          <Route path="/finance/vendor-invoicing"        element={<RoleGuard roles={['ADMIN']}><VendorInvoicePage /></RoleGuard>} />
          <Route path="/finance/balance-sheet"           element={<RoleGuard roles={['ADMIN']}><BalanceSheetPage /></RoleGuard>} />
          <Route path="/finance/cash-book"               element={<RoleGuard roles={['ADMIN']}><CashBookPage /></RoleGuard>} />
          <Route path="/finance/day-book"                element={<RoleGuard roles={['ADMIN']}><DayBookPage /></RoleGuard>} />
          <Route path="/finance/trial-balance" element={<RoleGuard roles={['ADMIN']}><TrialBalancePage /></RoleGuard>} />
          <Route path="/finance/payables" element={<RoleGuard roles={['ADMIN']}><PayablesPage /></RoleGuard>} />
          <Route path="/finance/receivables" element={<RoleGuard roles={['ADMIN']}><ReceivablesPage /></RoleGuard>} />
          <Route path="/finance/profit-loss" element={<RoleGuard roles={['ADMIN']}><ProfitLossPage /></RoleGuard>} />
          <Route path="/finance/cash-balance-report" element={<RoleGuard roles={['ADMIN']}><CashDenominationsPage /></RoleGuard>} />
          <Route path="/finance/date-wise-cash-balance" element={<RoleGuard roles={['ADMIN']}><DateWiseCashPage /></RoleGuard>} />
          <Route path="/finance/cash-tally-report" element={<RoleGuard roles={['ADMIN']}><CashTallyPage /></RoleGuard>} />
          <Route path="/finance/bank-reconciliation" element={<RoleGuard roles={['ADMIN']}><BankReconciliationPage /></RoleGuard>} />
          <Route path="/finance/bulk-posting-utility" element={<RoleGuard roles={['ADMIN']}><BulkPostingPage /></RoleGuard>} />
          <Route path="/finance/posted-entries" element={<RoleGuard roles={['ADMIN']}><PostedEntriesPage /></RoleGuard>} />
          <Route path="/finance/cash-transactions" element={<RoleGuard roles={['ADMIN']}><CashTransactionsPage /></RoleGuard>} />
          <Route path="/finance/chart-of-accounts"       element={<RoleGuard roles={['ADMIN']}><ChartOfAccountsPage /></RoleGuard>} />
          <Route path="/finance/finance-groups" element={<RoleGuard roles={['ADMIN']}><FinanceGroupsPage /></RoleGuard>} />
          <Route path="/finance/ledger-posting-setup" element={<RoleGuard roles={['ADMIN']}><LedgerPostingSetupPage /></RoleGuard>} />
          <Route path="/finance/financial-year-settings" element={<RoleGuard roles={['ADMIN']}><FinancialYearSettingsPage /></RoleGuard>} />
          <Route path="/inventory/purchase-orders" element={<RoleGuard roles={['ADMIN']}><PurchaseOrdersPage /></RoleGuard>} />
          <Route path="/inventory/purchase-receipt-note" element={<RoleGuard roles={['ADMIN']}><PurchaseReceiptPage /></RoleGuard>} />
          <Route path="/inventory/stock-receipt" element={<RoleGuard roles={['ADMIN']}><StockReceiptPage /></RoleGuard>} />
          <Route path="/inventory/stock-transfer" element={<RoleGuard roles={['ADMIN']}><StockTransferPage /></RoleGuard>} />
          <Route path="/inventory/internal-stock-transfer" element={<RoleGuard roles={['ADMIN']}><InternalTransferPage /></RoleGuard>} />
          <Route path="/inventory/stock-verification" element={<RoleGuard roles={['ADMIN']}><StockVerificationPage /></RoleGuard>} />
          <Route path="/inventory/stock-verification-history" element={<RoleGuard roles={['ADMIN']}><StockVerificationHistoryPage /></RoleGuard>} />
          <Route path="/inventory/wholesale-purchase" element={<RoleGuard roles={['ADMIN']}><WholesalePurchasePage /></RoleGuard>} />
          <Route path="/inventory/wholesale-purchase-return" element={<RoleGuard roles={['ADMIN']}><WholesaleReturnPage /></RoleGuard>} />
          <Route path="/inventory/retail-purchase" element={<RoleGuard roles={['ADMIN']}><RetailPurchasePage /></RoleGuard>} />
          <Route path="/inventory/retail-purchase-return" element={<RoleGuard roles={['ADMIN']}><RetailReturnPage /></RoleGuard>} />
          <Route path="/inventory/approval-issue" element={<RoleGuard roles={['ADMIN']}><ApprovalIssuePage /></RoleGuard>} />
          <Route path="/inventory/approval-receipt" element={<RoleGuard roles={['ADMIN']}><ApprovalReceiptPage /></RoleGuard>} />
          <Route path="/inventory/online-sale" element={<RoleGuard roles={['ADMIN']}><OnlineSalePage /></RoleGuard>} />
          <Route path="/inventory/online-sale-receive" element={<RoleGuard roles={['ADMIN']}><OnlineSaleReceivePage /></RoleGuard>} />
          <Route path="/inventory/inter-company" element={<RoleGuard roles={['ADMIN']}><InterCompanyPage /></RoleGuard>} />
          <Route path="/inventory/old-gold-purchase" element={<RoleGuard roles={['ADMIN']}><OldGoldPurchasePage /></RoleGuard>} />
          <Route path="/inventory/old-gold-approval" element={<RoleGuard roles={['ADMIN']}><OldGoldApprovalPage /></RoleGuard>} />
          <Route path="/inventory/old-gold-sale" element={<RoleGuard roles={['ADMIN']}><OldGoldSalePage /></RoleGuard>} />
          <Route path="/inventory/job-work-issue" element={<RoleGuard roles={['ADMIN']}><JobWorkIssuePage /></RoleGuard>} />
          <Route path="/inventory/melting-issue" element={<RoleGuard roles={['ADMIN']}><MeltingIssuePage /></RoleGuard>} />
          <Route path="/inventory/melting-receipt" element={<RoleGuard roles={['ADMIN']}><MeltingReceiptPage /></RoleGuard>} />
          <Route path="/inventory/melting-batches" element={<RoleGuard roles={['ADMIN']}><MeltingBatchesPage /></RoleGuard>} />
          <Route path="/inventory/suppliers" element={<RoleGuard roles={['ADMIN']}><SuppliersPage /></RoleGuard>} />
          <Route path="/inventory/supplier-groups" element={<RoleGuard roles={['ADMIN']}><SupplierGroupsPage /></RoleGuard>} />
          <Route path="/inventory/sku-enquiry" element={<RoleGuard roles={['ADMIN']}><SkuEnquiryPage /></RoleGuard>} />
          <Route path="/inventory/sku-price-check" element={<RoleGuard roles={['ADMIN']}><SkuPriceCheckPage /></RoleGuard>} />
          <Route path="/inventory/sku-activity" element={<RoleGuard roles={['ADMIN']}><SkuActivityPage /></RoleGuard>} />
          <Route path="/inventory/sku-generation" element={<RoleGuard roles={['ADMIN']}><SkuGenerationPage /></RoleGuard>} />
          <Route path="/inventory/sku-reverse" element={<RoleGuard roles={['ADMIN']}><SkuReversePage /></RoleGuard>} />
          <Route path="/inventory/sku-alteration" element={<RoleGuard roles={['ADMIN']}><SkuAlterationPage /></RoleGuard>} />
          <Route path="/inventory/tag-weight-settings" element={<RoleGuard roles={['ADMIN']}><TagWeightPage /></RoleGuard>} />
          <Route path="/inventory/hallmark-issue" element={<RoleGuard roles={['ADMIN']}><HallmarkIssuePage /></RoleGuard>} />
          <Route path="/inventory/hallmark-receipt" element={<RoleGuard roles={['ADMIN']}><HallmarkReceiptPage /></RoleGuard>} />
          <Route path="/inventory/hallmark-register" element={<RoleGuard roles={['ADMIN']}><HallmarkRegisterPage /></RoleGuard>} />
          <Route path="/inventory/repair-inward" element={<RoleGuard roles={['ADMIN']}><RepairInwardPage /></RoleGuard>} />
          <Route path="/inventory/repair-tracking" element={<RoleGuard roles={['ADMIN']}><RepairTrackingPage /></RoleGuard>} />
          <Route path="/inventory/repair-outward" element={<RoleGuard roles={['ADMIN']}><RepairOutwardPage /></RoleGuard>} />
          <Route path="/inventory/repair-register" element={<RoleGuard roles={['ADMIN']}><RepairRegisterPage /></RoleGuard>} />
          <Route path="/inventory/own-repair-dashboard" element={<RoleGuard roles={['ADMIN']}><OwnRepairDashboardPage /></RoleGuard>} />
      <Route path="/inventory/own-repair-inward" element={<RoleGuard roles={['ADMIN']}><OwnRepairInwardPage /></RoleGuard>} />
      <Route path="/inventory/own-repair-tracking" element={<RoleGuard roles={['ADMIN']}><OwnRepairTrackingPage /></RoleGuard>} />
      <Route path="/inventory/own-repair-outward" element={<RoleGuard roles={['ADMIN']}><OwnRepairOutwardPage /></RoleGuard>} />
      <Route path="/inventory/own-repair-register" element={<RoleGuard roles={['ADMIN']}><OwnRepairRegisterPage /></RoleGuard>} />
      <Route path="/inventory/:page" element={<RoleGuard roles={['ADMIN']}><InventoryPlaceholderPage /></RoleGuard>} />
          <Route path="/sales/dashboard" element={<RoleGuard roles={['ADMIN']}><SalesDashboardPage /></RoleGuard>} />
          <Route path="/sales/cash-counter" element={<RoleGuard roles={['ADMIN']}><CashCounterPage /></RoleGuard>} />
          <Route path="/sales/retail-pos" element={<RoleGuard roles={['ADMIN']}><RetailPosPage /></RoleGuard>} />
          <Route path="/sales/estimates" element={<RoleGuard roles={['ADMIN']}><EstimatesPage /></RoleGuard>} />
          <Route path="/sales/customers" element={<RoleGuard roles={['ADMIN']}><CustomerDirectoryPage /></RoleGuard>} />
          <Route path="/sales/customer-advance" element={<RoleGuard roles={['ADMIN']}><CustomerAdvancePage /></RoleGuard>} />
          <Route path="/sales/credit-management" element={<RoleGuard roles={['ADMIN']}><CreditManagementPage /></RoleGuard>} />
          <Route path="/sales/b2b-pos" element={<RoleGuard roles={['ADMIN']}><B2bPosPage /></RoleGuard>} />
          <Route path="/sales/return-approval" element={<RoleGuard roles={['ADMIN']}><SalesReturnApprovalPage /></RoleGuard>} />
          <Route path="/sales/credit-notes" element={<RoleGuard roles={['ADMIN']}><CreditNotesPage /></RoleGuard>} />
          <Route path="/sales/delivery-challan" element={<RoleGuard roles={['ADMIN']}><DeliveryChallanPage /></RoleGuard>} />
          <Route path="/sales/wholesale-billing" element={<RoleGuard roles={['ADMIN']}><WholesaleBillingPage /></RoleGuard>} />
          <Route path="/sales/sales-history" element={<RoleGuard roles={['ADMIN']}><SalesHistoryPage /></RoleGuard>} />
          <Route path="/sales/estimate-history" element={<RoleGuard roles={['ADMIN']}><EstimateHistoryPage /></RoleGuard>} />
          <Route path="/report-center" element={<Navigate to="/report-center/profit-loss" replace />} />
      <Route path="/report-center/profit-loss" element={<RoleGuard roles={['ADMIN']}><ProfitLossPage /></RoleGuard>} />
      <Route path="/report-center/daily-closing" element={<RoleGuard roles={['ADMIN']}><RC.DailyClosingPage /></RoleGuard>} />
      <Route path="/report-center/current-stock" element={<RoleGuard roles={['ADMIN']}><RC.CurrentStockPage /></RoleGuard>} />
      <Route path="/report-center/stock-balance" element={<RoleGuard roles={['ADMIN']}><RC.StockBalancePage /></RoleGuard>} />
      <Route path="/report-center/carat-stock" element={<RoleGuard roles={['ADMIN']}><RC.CaratStockPage /></RoleGuard>} />
      <Route path="/report-center/carat-sales" element={<RoleGuard roles={['ADMIN']}><RC.CaratSalesPage /></RoleGuard>} />
      <Route path="/report-center/touch-wise" element={<RoleGuard roles={['ADMIN']}><RC.TouchWisePage /></RoleGuard>} />
      <Route path="/report-center/stock-ledger" element={<RoleGuard roles={['ADMIN']}><RC.StockLedgerPage /></RoleGuard>} />
      <Route path="/report-center/bulk-ledger" element={<RoleGuard roles={['ADMIN']}><RC.BulkLedgerPage /></RoleGuard>} />
      <Route path="/report-center/stock-summary" element={<RoleGuard roles={['ADMIN']}><RC.StockSummaryPage /></RoleGuard>} />
      <Route path="/report-center/average-stock" element={<RoleGuard roles={['ADMIN']}><RC.AverageStockPage /></RoleGuard>} />
      <Route path="/report-center/category-register" element={<RoleGuard roles={['ADMIN']}><RC.CategoryRegisterPage /></RoleGuard>} />
      <Route path="/report-center/product-register" element={<RoleGuard roles={['ADMIN']}><RC.ProductRegisterPage /></RoleGuard>} />
      <Route path="/report-center/old-gold-register" element={<RoleGuard roles={['ADMIN']}><RC.OldGoldRegisterPage /></RoleGuard>} />
      <Route path="/report-center/stock-value" element={<RoleGuard roles={['ADMIN']}><RC.StockValuePage /></RoleGuard>} />
      <Route path="/report-center/stock-counting" element={<RoleGuard roles={['ADMIN']}><RC.StockCountingPage /></RoleGuard>} />
      <Route path="/report-center/barcoding" element={<RoleGuard roles={['ADMIN']}><RC.BarcodingPage /></RoleGuard>} />
      <Route path="/imports" element={<Navigate to="/imports/hub" replace />} />
      <Route path="/imports/hub" element={<RoleGuard roles={['ADMIN']}><ImportHubPage /></RoleGuard>} />
      <Route path="/imports/bulk-stock" element={<RoleGuard roles={['ADMIN']}><BulkStockImportPage /></RoleGuard>} />
      <Route path="/performance" element={<Navigate to="/performance/staff-targets" replace />} />
      <Route path="/performance/staff-targets" element={<RoleGuard roles={['ADMIN']}><StaffTargetsPage /></RoleGuard>} />
      <Route path="/performance/branch-targets" element={<RoleGuard roles={['ADMIN']}><BranchTargetsPage /></RoleGuard>} />
      <Route path="/performance/incentive-setup" element={<RoleGuard roles={['ADMIN']}><IncentiveSetupPage /></RoleGuard>} />
      <Route path="/performance/staff-incentives" element={<RoleGuard roles={['ADMIN']}><StaffIncentivesPage /></RoleGuard>} />
      <Route path="/schemes" element={<Navigate to="/schemes/scheme-dashboard" replace />} />
      <Route path="/schemes/scheme-dashboard" element={<RoleGuard roles={['ADMIN']}><SchemeDashboardPage /></RoleGuard>} />
      <Route path="/schemes/scheme-management" element={<RoleGuard roles={['ADMIN']}><SchemeManagementPage /></RoleGuard>} />
      <Route path="/schemes/enrollment-approvals" element={<RoleGuard roles={['ADMIN']}><EnrollmentApprovalsPage /></RoleGuard>} />
      <Route path="/schemes/scheme-master" element={<RoleGuard roles={['ADMIN']}><SchemeMasterPage /></RoleGuard>} />
      <Route path="/schemes/agreement" element={<RoleGuard roles={['ADMIN']}><SchemeAgreementPage /></RoleGuard>} />
      <Route path="/schemes/payment-due" element={<RoleGuard roles={['ADMIN']}><PaymentDuePage /></RoleGuard>} />
      <Route path="/schemes/collection-history" element={<RoleGuard roles={['ADMIN']}><CollectionHistoryPage /></RoleGuard>} />
      <Route path="/schemes/advance-booking" element={<RoleGuard roles={['ADMIN']}><AdvanceBookingPage /></RoleGuard>} />
      <Route path="/schemes/lifecycle-report" element={<RoleGuard roles={['ADMIN']}><LifecycleReportPage /></RoleGuard>} />
      <Route path="/schemes/:page" element={<RoleGuard roles={['ADMIN']}><SchemePlaceholderPage /></RoleGuard>} />
      <Route path="/sales/:page" element={<RoleGuard roles={['ADMIN']}><SalesPlaceholderPage /></RoleGuard>} />
          <Route path="/finance/:page"                element={<RoleGuard roles={['ADMIN']}><FinancePlaceholderPage /></RoleGuard>} />
          <Route path="/masters/items/sku-design-code" element={<RoleGuard roles={['ADMIN']}><SkuDesignCodePage /></RoleGuard>} />
          <Route path="/masters/items/models"       element={<RoleGuard roles={['ADMIN']}><ModelCatalogPage /></RoleGuard>} />
          <Route path="/masters/items/products"     element={<RoleGuard roles={['ADMIN']}><ProductCatalogPage /></RoleGuard>} />
          <Route path="/masters/metal-rates" element={<RoleGuard roles={['ADMIN']}><MetalRatesPage /></RoleGuard>} />
          <Route path="/masters/banks" element={<RoleGuard roles={['ADMIN']}><BankMasterPage /></RoleGuard>} />
          <Route path="/masters/payment-methods" element={<RoleGuard roles={['ADMIN']}><PaymentMethodPage /></RoleGuard>} />
          <Route path="/masters/tds" element={<RoleGuard roles={['ADMIN']}><TdsMasterPage /></RoleGuard>} />
          <Route path="/masters/advance-plans" element={<RoleGuard roles={['ADMIN']}><AdvancePlanPage /></RoleGuard>} />
          <Route path="/masters/other-charges" element={<RoleGuard roles={['ADMIN']}><OtherChargesPage /></RoleGuard>} />
          <Route path="/masters/making-charges" element={<RoleGuard roles={['ADMIN']}><MakingChargesPage /></RoleGuard>} />
          <Route path="/masters/buyback-policies" element={<RoleGuard roles={['ADMIN']}><BuyBackPage /></RoleGuard>} />
          <Route path="/masters/stones" element={<RoleGuard roles={['ADMIN']}><StoneMasterPage /></RoleGuard>} />
          <Route path="/masters/stone-attributes" element={<RoleGuard roles={['ADMIN']}><StoneAttributesPage /></RoleGuard>} />
          <Route path="/masters/items/:kind"          element={<RoleGuard roles={['ADMIN']}><ProductMasterPage /></RoleGuard>} />
        </Route>
      </Route>

      {/* Fallbacks */}
      <Route path="/"  element={<Navigate to="/dashboard" replace />} />
      <Route path="*"  element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
