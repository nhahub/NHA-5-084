-- DropIndex
DROP INDEX `silver_logs_created_at_idx` ON `silver_logs`;

-- CreateIndex
CREATE INDEX `expenses_branch_id_created_at_idx` ON `expenses`(`branch_id`, `created_at`);

-- CreateIndex
CREATE INDEX `sale_items_sale_id_category_type_idx` ON `sale_items`(`sale_id`, `category_type`);

-- CreateIndex
CREATE INDEX `sales_branch_id_status_created_at_idx` ON `sales`(`branch_id`, `status`, `created_at`);

-- CreateIndex
CREATE INDEX `sales_branch_id_was_reserved_status_completed_at_idx` ON `sales`(`branch_id`, `was_reserved`, `status`, `completed_at`);

-- CreateIndex
CREATE INDEX `scrap_deliveries_branch_id_created_at_idx` ON `scrap_deliveries`(`branch_id`, `created_at`);

-- CreateIndex
CREATE INDEX `scrap_purchases_branch_id_created_at_idx` ON `scrap_purchases`(`branch_id`, `created_at`);

-- CreateIndex
CREATE INDEX `silver_logs_branch_id_created_at_idx` ON `silver_logs`(`branch_id`, `created_at`);

-- CreateIndex
CREATE INDEX `silver_purchases_branch_id_type_idx` ON `silver_purchases`(`branch_id`, `type`);

-- CreateIndex
CREATE INDEX `silver_purchases_branch_id_created_at_idx` ON `silver_purchases`(`branch_id`, `created_at`);

-- CreateIndex
CREATE INDEX `supplier_invoice_items_invoice_id_system_type_id_idx` ON `supplier_invoice_items`(`invoice_id`, `system_type_id`);

-- CreateIndex
CREATE INDEX `supplier_invoices_branch_id_created_at_idx` ON `supplier_invoices`(`branch_id`, `created_at`);
