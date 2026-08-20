-- AlterTable
ALTER TABLE `sale_items` ADD COLUMN `returned` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `sales` ADD COLUMN `customer_name` VARCHAR(100) NULL,
    ADD COLUMN `customer_phone` VARCHAR(30) NULL,
    ADD COLUMN `paid_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `reservation_note` VARCHAR(255) NULL,
    ADD COLUMN `return_reason` VARCHAR(255) NULL,
    ADD COLUMN `returned_at` TIMESTAMP(6) NULL,
    ADD COLUMN `returned_by` INTEGER NULL,
    ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'COMPLETE';

-- AlterTable
ALTER TABLE `scrap_deliveries` ADD COLUMN `source_type` VARCHAR(10) NOT NULL DEFAULT 'KASR';
