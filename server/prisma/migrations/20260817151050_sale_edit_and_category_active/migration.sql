-- AlterTable
ALTER TABLE `categories` ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `sales` ADD COLUMN `edited_at` TIMESTAMP(6) NULL,
    ADD COLUMN `edited_by` INTEGER NULL;
