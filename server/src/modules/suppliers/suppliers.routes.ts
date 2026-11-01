import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { createSupplierSchema, paramIdSchema, updateSupplierSchema } from './suppliers.schema.js';
import {
  addInvoicePaymentsSchema,
  createInvoiceSchema,
  listInvoicesSchema,
  paramInvoiceSchema,
  paramPaymentSchema,
  supplierPaymentInput,
  updateInvoiceSchema,
} from './supplier-invoices.schema.js';
import {
  createSupplier,
  deleteSupplier,
  getSupplier,
  listSuppliers,
  updateSupplier,
} from './suppliers.controller.js';
import {
  addInvoicePayments,
  createInvoice,
  deleteInvoice,
  getInvoice,
  listSupplierInvoices,
  updateInvoice,
  updateInvoicePayment,
} from './supplier-invoices.controller.js';

const router = Router();

router.use(requireAuth, requireAdmin);

// ═══ فواتير الموردين — مسارات محددة قبل /:id ═══
router.get('/invoices/:invoiceId', validate(paramInvoiceSchema, 'params'), asyncHandler(getInvoice));
router.delete('/invoices/:invoiceId', validate(paramInvoiceSchema, 'params'), asyncHandler(deleteInvoice));
router.patch('/invoices/:invoiceId', validate(paramInvoiceSchema, 'params'), validate(updateInvoiceSchema), asyncHandler(updateInvoice));
router.patch(
  '/invoices/:invoiceId/payments/:paymentId',
  validate(paramPaymentSchema, 'params'),
  validate(supplierPaymentInput),
  asyncHandler(updateInvoicePayment),
);
router.post(
  '/invoices/:invoiceId/payments',
  validate(paramInvoiceSchema, 'params'),
  validate(addInvoicePaymentsSchema),
  asyncHandler(addInvoicePayments),
);
router.get('/:id/invoices', validate(listInvoicesSchema, 'query'), asyncHandler(listSupplierInvoices));
router.post('/:id/invoices', validate(createInvoiceSchema), asyncHandler(createInvoice));

// ═══ CRUD الموردين ═══
router.get('/', asyncHandler(listSuppliers));
router.post('/', validate(createSupplierSchema), asyncHandler(createSupplier));
router.get('/:id', validate(paramIdSchema, 'params'), asyncHandler(getSupplier));
router.patch('/:id', validate(paramIdSchema, 'params'), validate(updateSupplierSchema), asyncHandler(updateSupplier));
router.delete('/:id', validate(paramIdSchema, 'params'), asyncHandler(deleteSupplier));

export default router;