import { Router } from 'express';
import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import branchesRoutes from './modules/branches/branches.routes.js';
import catalogRoutes from './modules/catalog/catalog.routes.js';
import salesRoutes from './modules/sales/sales.routes.js';
import scrapRoutes from './modules/scrap/scrap.routes.js';
import silverOpsRoutes from './modules/silverops/silverops.routes.js';
import expensesRoutes from './modules/expenses/expenses.routes.js';
import goalsRoutes from './modules/goals/goals.routes.js';
import goalTypesRoutes from './modules/goal-types/goal-types.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import suppliersRoutes from './modules/suppliers/suppliers.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import auditRoutes from './modules/audit/audit.routes.js';
import openingsRoutes from './modules/openings/openings.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/branches', branchesRoutes);
router.use('/branches', salesRoutes);
router.use('/branches', scrapRoutes);
router.use('/branches', silverOpsRoutes);
router.use('/branches', expensesRoutes);
router.use('/branches', goalsRoutes);
router.use('/branches', reportsRoutes);
router.use('/catalog', catalogRoutes);
router.use('/goal-types', goalTypesRoutes);
router.use('/suppliers', suppliersRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/silver-openings', openingsRoutes);
router.use('/audit', auditRoutes);

export default router;