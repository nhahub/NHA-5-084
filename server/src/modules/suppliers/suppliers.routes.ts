import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import {
  addPaymentSchema,
  createInvoiceSchema,
  createSupplierSchema,
  listInvoicesQuerySchema,
  updateSupplierSchema,
} from './suppliers.schema.js';
import {
  addPayment,
  createInvoice,
  createSupplier,
  deleteSupplier,
  listSupplierInvoices,
  listSuppliers,
  updateSupplier,
} from './suppliers.controller.js';

const router = Router();

// الموردين إدارة أدمن فقط
router.use(requireAuth, requireAdmin);

router.get('/', asyncHandler(listSuppliers));
router.post('/', validate(createSupplierSchema), asyncHandler(createSupplier));
router.patch('/:id', validate(updateSupplierSchema), asyncHandler(updateSupplier));
router.delete('/:id', asyncHandler(deleteSupplier));
router.get('/:id/invoices', validate(listInvoicesQuerySchema, 'query'), asyncHandler(listSupplierInvoices));
router.post('/:id/invoices', validate(createInvoiceSchema), asyncHandler(createInvoice));
router.post('/invoices/:invoiceId/payments', validate(addPaymentSchema), asyncHandler(addPayment));

export default router;
