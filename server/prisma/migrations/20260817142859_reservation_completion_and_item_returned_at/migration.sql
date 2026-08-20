-- AlterTable
ALTER TABLE `sale_items` ADD COLUMN `returned_at` TIMESTAMP(6) NULL;

-- AlterTable
ALTER TABLE `sales` ADD COLUMN `completed_at` TIMESTAMP(6) NULL,
    ADD COLUMN `completed_by` INTEGER NULL,
    ADD COLUMN `deposit_amount` DECIMAL(14, 2) NULL,
    ADD COLUMN `was_reserved` BOOLEAN NOT NULL DEFAULT false;
