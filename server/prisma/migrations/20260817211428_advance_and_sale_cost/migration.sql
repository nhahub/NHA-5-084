-- AlterTable
ALTER TABLE `sale_items` ADD COLUMN `cost` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `cost_per_gram` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `profit` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `supplier_invoices` ADD COLUMN `advance_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0;
