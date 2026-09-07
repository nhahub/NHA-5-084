-- CreateTable
CREATE TABLE `bullion_types` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` TIMESTAMP(6) NOT NULL,

    UNIQUE INDEX `bullion_types_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `branches` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `address` VARCHAR(255) NULL,
    `phone` VARCHAR(30) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` TIMESTAMP(6) NOT NULL,

    UNIQUE INDEX `branches_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `role` ENUM('ADMIN', 'CASHIER', 'BRANCH_MANAGER', 'SUPPLIER') NOT NULL DEFAULT 'ADMIN',
    `branch_id` INTEGER NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` TIMESTAMP(6) NOT NULL,

    UNIQUE INDEX `users_phone_key`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `suppliers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `phone` VARCHAR(30) NULL,
    `address` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` TIMESTAMP(6) NOT NULL,
    `branch_id` INTEGER NOT NULL,

    UNIQUE INDEX `suppliers_phone_key`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `item_types` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(50) NOT NULL,
    `slug` VARCHAR(50) NOT NULL,

    UNIQUE INDEX `item_types_name_key`(`name`),
    UNIQUE INDEX `item_types_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `categories` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `type_id` INTEGER NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `sold_by_weight` BOOLEAN NOT NULL DEFAULT true,

    INDEX `categories_type_id_idx`(`type_id`),
    UNIQUE INDEX `categories_type_id_name_key`(`type_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `silver_stocks` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `type` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NOT NULL,
    `current_grams` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `min_stock_grams` DECIMAL(14, 4) NOT NULL DEFAULT 100,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` TIMESTAMP(6) NOT NULL,

    UNIQUE INDEX `silver_stocks_branch_id_type_key`(`branch_id`, `type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `silver_movements` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `type` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NOT NULL,
    `delta_grams` DECIMAL(14, 4) NOT NULL,
    `reason` ENUM('SALE', 'SALE_RETURN', 'SCRAP_IN', 'DELIVERY_OUT', 'SUPPLIER_INVOICE_IN', 'SUPPLIER_PAYMENT_OUT', 'TRANSFER_IN', 'TRANSFER_OUT', 'CONVERSION_IN', 'CONVERSION_OUT', 'MANUAL') NOT NULL,
    `doc_type` ENUM('SALE', 'SCRAP_PURCHASE', 'SCRAP_DELIVERY') NULL,
    `doc_id` INTEGER NULL,
    `user_id` INTEGER NULL,
    `note` VARCHAR(255) NULL,
    `price_per_gram` DECIMAL(14, 2) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `silver_movements_branch_id_type_created_at_idx`(`branch_id`, `type`, `created_at`),
    INDEX `silver_movements_reason_created_at_idx`(`reason`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sales` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `cashier_id` INTEGER NOT NULL,
    `sale_date` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `total_amount` DECIMAL(14, 2) NOT NULL,
    `status` ENUM('RESERVED', 'COMPLETED', 'RETURNED') NOT NULL DEFAULT 'COMPLETED',
    `note` VARCHAR(255) NULL,
    `deposit_amount` DECIMAL(14, 2) NULL,
    `completed_at` TIMESTAMP(6) NULL,
    `completed_by` INTEGER NULL,
    `customer_name` VARCHAR(100) NULL,
    `customer_phone` VARCHAR(30) NULL,
    `reservation_note` VARCHAR(255) NULL,
    `was_reserved` BOOLEAN NOT NULL DEFAULT false,
    `edit_reason` VARCHAR(255) NULL,
    `edited_at` TIMESTAMP(6) NULL,
    `edited_by` INTEGER NULL,

    INDEX `sales_branch_id_idx`(`branch_id`),
    INDEX `sales_branch_id_status_sale_date_idx`(`branch_id`, `status`, `sale_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_returns` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sale_id` INTEGER NOT NULL,
    `reason` VARCHAR(255) NOT NULL,
    `returned_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,

    INDEX `sale_returns_sale_id_idx`(`sale_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sale_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `category_id` INTEGER NULL,
    `item_name` VARCHAR(100) NOT NULL,
    `item_type` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NULL,
    `quantity` INTEGER NOT NULL,
    `carat` DECIMAL(7, 2) NULL,
    `weightGrams` DECIMAL(14, 4) NULL,
    `original_grams` DECIMAL(14, 4) NULL,
    `cost_per_gram` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `cost` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `profit` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `workshop_share` DECIMAL(14, 2) NULL,
    `unit_price` DECIMAL(14, 2) NOT NULL,
    `total` DECIMAL(14, 2) NOT NULL,
    `returned` BOOLEAN NOT NULL DEFAULT false,

    INDEX `sale_items_sale_id_idx`(`sale_id`),
    INDEX `sale_items_sale_id_returned_idx`(`sale_id`, `returned`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bullion_lines` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sale_item_id` INTEGER NOT NULL,
    `bullion_type_id` INTEGER NULL,
    `weight_per_bullion` DECIMAL(14, 4) NOT NULL,
    `count` INTEGER NOT NULL,
    `original_grams` DECIMAL(14, 4) NOT NULL,
    `refined_grams` DECIMAL(14, 4) NOT NULL,

    UNIQUE INDEX `bullion_lines_sale_item_id_key`(`sale_item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `doc_type` ENUM('SALE', 'SCRAP_PURCHASE', 'SCRAP_DELIVERY') NOT NULL,
    `sale_id` INTEGER NULL,
    `scrap_purchase_id` INTEGER NULL,
    `scrap_delivery_id` INTEGER NULL,
    `method` ENUM('CASH', 'CARD', 'WALLET', 'TRANSFER') NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `payments_branch_id_created_at_idx`(`branch_id`, `created_at`),
    INDEX `payments_sale_id_idx`(`sale_id`),
    INDEX `payments_scrap_purchase_id_idx`(`scrap_purchase_id`),
    INDEX `payments_scrap_delivery_id_idx`(`scrap_delivery_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expenses` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NULL,
    `type` ENUM('RENT', 'ELECTRICITY', 'WATER', 'CLEANING', 'POLISHING', 'DAILY', 'OTHER') NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `note` VARCHAR(255) NULL,
    `occurred_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `expenses_branch_id_idx`(`branch_id`),
    INDEX `expenses_branch_id_occurred_at_idx`(`branch_id`, `occurred_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scrap_purchases` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NULL,
    `total` DECIMAL(14, 2) NOT NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `scrap_purchases_branch_id_created_at_idx`(`branch_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scrap_purchase_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `purchase_id` INTEGER NOT NULL,
    `name` VARCHAR(100) NULL,
    `raw_weight_grams` DECIMAL(14, 4) NOT NULL,
    `carat` DECIMAL(7, 2) NOT NULL,
    `refined_weight_grams` DECIMAL(14, 4) NOT NULL,
    `price_per_gram` DECIMAL(14, 2) NOT NULL,
    `price` DECIMAL(14, 2) NOT NULL,

    INDEX `scrap_purchase_items_purchase_id_idx`(`purchase_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scrap_deliveries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NULL,
    `source_type` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NOT NULL,
    `weight_grams` DECIMAL(14, 4) NOT NULL,
    `price_per_gram` DECIMAL(14, 2) NOT NULL,
    `total` DECIMAL(14, 2) NOT NULL,
    `avg_cost_per_gram` DECIMAL(14, 2) NOT NULL,
    `cost_total` DECIMAL(14, 2) NOT NULL,
    `profit` DECIMAL(14, 2) NOT NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `scrap_deliveries_branch_id_created_at_idx`(`branch_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_invoices` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `supplier_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `note` VARCHAR(255) NULL,
    `advance_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `supplier_invoices_supplier_id_idx`(`supplier_id`),
    INDEX `supplier_invoices_branch_id_created_at_idx`(`branch_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_invoice_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `silverType` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NOT NULL,
    `weight_grams` DECIMAL(14, 4) NOT NULL,
    `price_per_gram` DECIMAL(14, 2) NOT NULL,
    `price` DECIMAL(14, 2) NOT NULL,

    INDEX `supplier_invoice_items_invoice_id_silverType_idx`(`invoice_id`, `silverType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_invoice_terms` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `method` ENUM('EGP', 'USD', 'SILVER') NOT NULL,
    `amount` DECIMAL(14, 4) NOT NULL,

    INDEX `supplier_invoice_terms_invoice_id_idx`(`invoice_id`),
    UNIQUE INDEX `supplier_invoice_terms_invoice_id_method_key`(`invoice_id`, `method`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_invoice_payments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `method` ENUM('EGP', 'USD', 'SILVER') NOT NULL,
    `amount` DECIMAL(14, 4) NOT NULL,
    `silver_type` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NULL,
    `usd_rate` DECIMAL(14, 4) NULL,
    `silver_price_per_gram` DECIMAL(14, 4) NULL,
    `egp_value` DECIMAL(14, 2) NOT NULL,
    `is_advance` BOOLEAN NOT NULL DEFAULT false,
    `remaining_before` TEXT NULL,
    `remaining_after` TEXT NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `supplier_invoice_payments_invoice_id_method_idx`(`invoice_id`, `method`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supplier_invoice_advances` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `method` ENUM('EGP', 'USD', 'SILVER') NOT NULL,
    `amount` DECIMAL(14, 4) NOT NULL,
    `silver_type` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NULL,
    `usd_rate` DECIMAL(14, 4) NULL,
    `silver_price_per_gram` DECIMAL(14, 4) NULL,
    `egp_value` DECIMAL(14, 2) NOT NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `supplier_invoice_advances_invoice_id_idx`(`invoice_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bullion_purchases` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `bullion_type_id` INTEGER NULL,
    `weight_per_bullion` DECIMAL(14, 4) NOT NULL,
    `count` INTEGER NOT NULL,
    `original_grams` DECIMAL(14, 4) NOT NULL,
    `cost_per_gram` DECIMAL(14, 2) NOT NULL,
    `purchased_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `user_id` INTEGER NULL,

    INDEX `bullion_purchases_branch_id_purchased_at_idx`(`branch_id`, `purchased_at`),
    INDEX `bullion_purchases_branch_id_bullion_type_id_idx`(`branch_id`, `bullion_type_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `branch_bullions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `bullion_type_id` INTEGER NULL,
    `weight_per_bullion` DECIMAL(14, 4) NOT NULL,
    `count` INTEGER NOT NULL DEFAULT 0,

    INDEX `branch_bullions_branch_id_idx`(`branch_id`),
    UNIQUE INDEX `branch_bullions_branch_id_bullion_type_id_weight_per_bullion_key`(`branch_id`, `bullion_type_id`, `weight_per_bullion`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `silver_transfers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `from_branch_id` INTEGER NOT NULL,
    `to_branch_id` INTEGER NOT NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `silver_transfers_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `silver_transfer_lines` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `transfer_id` INTEGER NOT NULL,
    `type` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NOT NULL,
    `grams` DECIMAL(14, 4) NOT NULL,

    INDEX `silver_transfer_lines_transfer_id_idx`(`transfer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `silver_conversions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `grams_in` DECIMAL(14, 4) NOT NULL,
    `toType` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NOT NULL,
    `price_per_gram_source` DECIMAL(14, 2) NOT NULL,
    `price_per_gram_target` DECIMAL(14, 2) NOT NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `silver_conversions_branch_id_created_at_idx`(`branch_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `phone` VARCHAR(30) NOT NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` TIMESTAMP(6) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_settings` (
    `key` VARCHAR(100) NOT NULL,
    `value` TEXT NOT NULL,
    `updated_at` TIMESTAMP(6) NOT NULL,
    `updated_by` INTEGER NULL,

    UNIQUE INDEX `system_settings_key_key`(`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `suppliers` ADD CONSTRAINT `suppliers_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_type_id_fkey` FOREIGN KEY (`type_id`) REFERENCES `item_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `silver_stocks` ADD CONSTRAINT `silver_stocks_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `silver_movements` ADD CONSTRAINT `silver_movements_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `silver_movements` ADD CONSTRAINT `silver_movements_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_cashier_id_fkey` FOREIGN KEY (`cashier_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bullion_lines` ADD CONSTRAINT `bullion_lines_sale_item_id_fkey` FOREIGN KEY (`sale_item_id`) REFERENCES `sale_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bullion_lines` ADD CONSTRAINT `bullion_lines_bullion_type_id_fkey` FOREIGN KEY (`bullion_type_id`) REFERENCES `bullion_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_scrap_purchase_id_fkey` FOREIGN KEY (`scrap_purchase_id`) REFERENCES `scrap_purchases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_scrap_delivery_id_fkey` FOREIGN KEY (`scrap_delivery_id`) REFERENCES `scrap_deliveries`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scrap_purchases` ADD CONSTRAINT `scrap_purchases_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scrap_purchases` ADD CONSTRAINT `scrap_purchases_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scrap_purchase_items` ADD CONSTRAINT `scrap_purchase_items_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `scrap_purchases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scrap_deliveries` ADD CONSTRAINT `scrap_deliveries_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scrap_deliveries` ADD CONSTRAINT `scrap_deliveries_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_invoices` ADD CONSTRAINT `supplier_invoices_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_invoices` ADD CONSTRAINT `supplier_invoices_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_invoice_items` ADD CONSTRAINT `supplier_invoice_items_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `supplier_invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_invoice_terms` ADD CONSTRAINT `supplier_invoice_terms_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `supplier_invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_invoice_payments` ADD CONSTRAINT `supplier_invoice_payments_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `supplier_invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_invoice_advances` ADD CONSTRAINT `supplier_invoice_advances_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `supplier_invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bullion_purchases` ADD CONSTRAINT `bullion_purchases_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bullion_purchases` ADD CONSTRAINT `bullion_purchases_bullion_type_id_fkey` FOREIGN KEY (`bullion_type_id`) REFERENCES `bullion_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bullion_purchases` ADD CONSTRAINT `bullion_purchases_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `branch_bullions` ADD CONSTRAINT `branch_bullions_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `branch_bullions` ADD CONSTRAINT `branch_bullions_bullion_type_id_fkey` FOREIGN KEY (`bullion_type_id`) REFERENCES `bullion_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `silver_transfers` ADD CONSTRAINT `silver_transfers_from_branch_id_fkey` FOREIGN KEY (`from_branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `silver_transfers` ADD CONSTRAINT `silver_transfers_to_branch_id_fkey` FOREIGN KEY (`to_branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `silver_transfer_lines` ADD CONSTRAINT `silver_transfer_lines_transfer_id_fkey` FOREIGN KEY (`transfer_id`) REFERENCES `silver_transfers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `silver_conversions` ADD CONSTRAINT `silver_conversions_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
