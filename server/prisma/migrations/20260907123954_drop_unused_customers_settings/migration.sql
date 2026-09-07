/*
  Warnings:

  - You are about to drop the `customers` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `system_settings` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropIndex
DROP INDEX `silver_movements_doc_type_doc_id_idx` ON `silver_movements`;

-- AlterTable
ALTER TABLE `audit_logs` MODIFY `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);

-- AlterTable
ALTER TABLE `silver_conversions` MODIFY `toType` ENUM('MEN', 'WOMEN', 'SCRAP', 'BULLION') NOT NULL;

-- DropTable
DROP TABLE `customers`;

-- DropTable
DROP TABLE `system_settings`;
