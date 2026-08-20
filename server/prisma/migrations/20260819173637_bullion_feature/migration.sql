-- AlterTable
ALTER TABLE `branch_silver` ADD COLUMN `bullion_grams` DECIMAL(14, 4) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `categories` MODIFY `category_type` ENUM('ITEM', 'WORKSHOP', 'BULLION') NOT NULL DEFAULT 'ITEM';

-- AlterTable
ALTER TABLE `sale_items` ADD COLUMN `bullion_count` INTEGER NULL,
    ADD COLUMN `manufacturer` VARCHAR(100) NULL,
    ADD COLUMN `original_grams` DECIMAL(14, 4) NULL,
    ADD COLUMN `refined_grams` DECIMAL(14, 4) NULL,
    ADD COLUMN `weight_per_bullion` DECIMAL(14, 4) NULL,
    MODIFY `category_type` ENUM('ITEM', 'WORKSHOP', 'BULLION') NOT NULL;

-- AlterTable
ALTER TABLE `silver_logs` MODIFY `type` ENUM('MEN', 'WOMEN', 'KASR', 'BULLION') NOT NULL,
    MODIFY `reason` ENUM('MANUAL', 'TRANSFER_OUT', 'TRANSFER_IN', 'SUPPLIER_INVOICE', 'SUPPLIER_PAYMENT', 'BULLION_ADD', 'BULLION_TRANSFER_OUT', 'BULLION_TRANSFER_IN') NOT NULL;

-- AlterTable
ALTER TABLE `supplier_invoice_terms` MODIFY `silver_type` ENUM('MEN', 'WOMEN', 'KASR', 'BULLION') NULL;

-- AlterTable
ALTER TABLE `supplier_payments` MODIFY `silver_type` ENUM('MEN', 'WOMEN', 'KASR', 'BULLION') NULL;

-- CreateTable
CREATE TABLE `branch_bullions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `manufacturer` VARCHAR(100) NOT NULL,
    `weight_per_bullion` DECIMAL(14, 4) NOT NULL,
    `count` INTEGER NOT NULL DEFAULT 0,
    `refined_grams` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `updated_at` TIMESTAMP(6) NOT NULL,

    INDEX `branch_bullions_branch_id_idx`(`branch_id`),
    UNIQUE INDEX `branch_bullions_branch_id_manufacturer_weight_per_bullion_key`(`branch_id`, `manufacturer`, `weight_per_bullion`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `branch_bullions` ADD CONSTRAINT `branch_bullions_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
