-- CreateTable
CREATE TABLE `scrap_deliveries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `weight_grams` DECIMAL(14, 4) NOT NULL,
    `price_per_gram` DECIMAL(14, 2) NOT NULL,
    `total` DECIMAL(14, 2) NOT NULL,
    `avg_cost_per_gram` DECIMAL(14, 2) NOT NULL,
    `cost_total` DECIMAL(14, 2) NOT NULL,
    `profit` DECIMAL(14, 2) NOT NULL,
    `payment_methods` JSON NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `scrap_deliveries_branch_id_idx`(`branch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `scrap_deliveries` ADD CONSTRAINT `scrap_deliveries_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scrap_deliveries` ADD CONSTRAINT `scrap_deliveries_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
