-- AlterTable
ALTER TABLE `sales` ADD COLUMN `payment_methods` JSON NULL;

-- CreateTable
CREATE TABLE `scrap_purchases` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `total` DECIMAL(14, 2) NOT NULL,
    `payment_methods` JSON NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `scrap_purchases_branch_id_idx`(`branch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scrap_purchase_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `purchase_id` INTEGER NOT NULL,
    `name` VARCHAR(100) NULL,
    `weight_grams` DECIMAL(14, 4) NOT NULL,
    `carat` DECIMAL(7, 2) NOT NULL,
    `refined_weight_grams` DECIMAL(14, 4) NOT NULL,
    `price` DECIMAL(14, 2) NOT NULL DEFAULT 0,

    INDEX `scrap_purchase_items_purchase_id_idx`(`purchase_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `scrap_purchases` ADD CONSTRAINT `scrap_purchases_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scrap_purchases` ADD CONSTRAINT `scrap_purchases_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scrap_purchase_items` ADD CONSTRAINT `scrap_purchase_items_purchase_id_fkey` FOREIGN KEY (`purchase_id`) REFERENCES `scrap_purchases`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
