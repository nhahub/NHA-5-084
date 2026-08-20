-- AlterTable
ALTER TABLE `silver_logs` MODIFY `reason` ENUM('MANUAL', 'PURCHASE', 'TRANSFER_OUT', 'TRANSFER_IN', 'SUPPLIER_INVOICE', 'SUPPLIER_PAYMENT', 'BULLION_ADD', 'BULLION_TRANSFER_OUT', 'BULLION_TRANSFER_IN') NOT NULL;

-- CreateTable
CREATE TABLE `silver_purchases` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `type` ENUM('MEN', 'WOMEN', 'KASR', 'BULLION') NOT NULL,
    `weight_grams` DECIMAL(14, 4) NOT NULL,
    `price_per_gram` DECIMAL(14, 2) NOT NULL,
    `price` DECIMAL(14, 2) NOT NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `silver_purchases_branch_id_idx`(`branch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `silver_purchases` ADD CONSTRAINT `silver_purchases_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `silver_purchases` ADD CONSTRAINT `silver_purchases_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
