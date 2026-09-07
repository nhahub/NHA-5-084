import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { listAuditLogs } from './audit.controller.js';

const router = Router();

router.use(requireAuth, requireAdmin);
router.get('/', asyncHandler(listAuditLogs));

export default router;