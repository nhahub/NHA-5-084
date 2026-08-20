import { Router } from 'express';
import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import branchesRoutes from './modules/branches/branches.routes.js';
import silverRoutes from './modules/silver/silver.routes.js';
import bullionsRoutes from './modules/bullions/bullion.routes.js';
import catalogRoutes from './modules/catalog/catalog.routes.js';
import salesRoutes from './modules/sales/sales.routes.js';
import scrapRoutes from './modules/scrap/scrap.routes.js';
import expensesRoutes from './modules/expenses/expenses.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import suppliersRoutes from './modules/suppliers/suppliers.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/branches', branchesRoutes);
router.use('/branches', silverRoutes);
router.use('/branches', bullionsRoutes);
router.use('/branches', salesRoutes);
router.use('/branches', scrapRoutes);
router.use('/branches', expensesRoutes);
router.use('/branches', reportsRoutes);
router.use('/catalog', catalogRoutes);
router.use('/suppliers', suppliersRoutes);
router.use('/dashboard', dashboardRoutes);

export default router;