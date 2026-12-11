import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';

import authRoutes      from './routes/auth.routes.js';
import mastersRoutes   from './routes/masters.routes.js';
import usersRoutes     from './routes/users.routes.js';
import leadsRoutes     from './routes/leads.routes.js';
import customersRoutes from './routes/customers.routes.js';
import dealsRoutes     from './routes/deals.routes.js';
import contactsRoutes  from './routes/contacts.routes.js';
import remindersRoutes from './routes/reminders.routes.js';
import campaignsRoutes from './routes/campaigns.routes.js';
import celebrationsRoutes from './routes/celebrations.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import reportsRoutes from './routes/reports.routes.js';
import feedbackRoutes from './routes/feedback.routes.js';
import customerHubRoutes from './routes/customerHub.routes.js';
import feedbackRequestsRoutes from './routes/feedbackRequests.routes.js';
import tasksRoutes from './routes/tasks.routes.js';
import visitManagementRoutes from './routes/visitManagement.routes.js';
import appointmentsRoutes    from './routes/appointments.routes.js';
import interactionLogsRoutes from './routes/interactionLogs.routes.js';
import segmentsRoutes       from './routes/segments.routes.js';
import marriagePurchaseRoutes from './routes/marriagePurchase.routes.js';
import bdeFieldRoutes from './routes/bdeField.routes.js';
import backupRoutes from './routes/backup.routes.js';
import productsRoutes from './routes/products.routes.js';
import designModelsRoutes from './routes/designModels.routes.js';
import financeRoutes from './routes/finance.routes.js';
import catalogRoutes from './routes/catalog.routes.js';
import inventoryRoutes from './routes/inventory.routes.js';
import stonesRoutes from './routes/stones.routes.js';
import finMastersRoutes from './routes/finMasters.routes.js';
import orgRoutes from './routes/org.routes.js';
import pricingRoutes from './routes/pricing.routes.js';
import salesRoutes from './routes/sales.routes.js';
import sysconfigRoutes from './routes/sysconfig.routes.js';
import schemeRoutes from './routes/scheme.routes.js';
import performanceRoutes from './routes/performance.routes.js';
import importsRoutes from './routes/imports.routes.js';
import reportCenterRoutes from './routes/reportCenter.routes.js';
import financeMasterRoutes from './routes/finMastersLedger.routes.js';
import { errorHandler } from './middleware/error.middleware.js';

dotenv.config();

const app = express();

// Middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '3mb' })); // room for product / model photos (resized in the browser)
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Jewellery CRM API is running' });
});

// Routes
app.use('/api/auth',      authRoutes);
app.use('/api/masters',   mastersRoutes);
app.use('/api/users',     usersRoutes);
app.use('/api/leads',     leadsRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/deals',     dealsRoutes);
app.use('/api/contacts',  contactsRoutes);
app.use('/api/reminders', remindersRoutes);
app.use('/api/campaigns', campaignsRoutes);
app.use('/api/celebrations', celebrationsRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/customer-hub', customerHubRoutes);
app.use('/api/feedback-requests', feedbackRequestsRoutes);
app.use('/api/tasks', tasksRoutes);
app.use('/api/visits', visitManagementRoutes);
app.use('/api/appointments', appointmentsRoutes);
app.use('/api/interaction-logs', interactionLogsRoutes);
app.use('/api/segments', segmentsRoutes);
app.use('/api/marriage-purchases', marriagePurchaseRoutes);
app.use('/api/bde-field', bdeFieldRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/design-models', designModelsRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/stones', stonesRoutes);
app.use('/api/fin-masters', finMastersRoutes);
app.use('/api/org', orgRoutes);
app.use('/api/pricing', pricingRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/sysconfig', sysconfigRoutes);
app.use('/api/schemes', schemeRoutes);
app.use('/api/performance', performanceRoutes);
app.use('/api/imports', importsRoutes);
app.use('/api/report-center', reportCenterRoutes);
app.use('/api/finance-masters', financeMasterRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Centralized error handler
app.use(errorHandler);

export default app;
