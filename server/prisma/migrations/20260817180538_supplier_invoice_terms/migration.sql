-- CreateTable
CREATE TABLE `supplier_invoice_terms` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `method` ENUM('EGP', 'USD', 'SILVER') NOT NULL,
    `amount` DECIMAL(14, 4) NOT NULL,
    `usd_rate` DECIMAL(14, 4) NULL,
    `silver_type` ENUM('MEN', 'WOMEN', 'KASR') NULL,
    `silver_price_per_gram` DECIMAL(14, 4) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `supplier_invoice_terms_invoice_id_idx`(`invoice_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `supplier_invoice_terms` ADD CONSTRAINT `supplier_invoice_terms_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `supplier_invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
