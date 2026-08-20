-- DropForeignKey
ALTER TABLE `categories` DROP FOREIGN KEY `categories_type_id_fkey`;

-- AlterTable
ALTER TABLE `categories` ADD COLUMN `category_type` ENUM('ITEM', 'WORKSHOP') NOT NULL DEFAULT 'ITEM',
    MODIFY `type_id` INTEGER NULL;

-- CreateTable
CREATE TABLE `sales` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `branch_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `total` DECIMAL(14, 2) NOT NULL,
    `note` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `sales_branch_id_idx`(`branch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `sale_id` INTEGER NOT NULL,
    `category_id` INTEGER NOT NULL,
    `category_type` ENUM('ITEM', 'WORKSHOP') NOT NULL,
    `system_type_id` INTEGER NULL,
    `carat` VARCHAR(10) NULL,
    `weight_grams` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `price_per_gram` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `price` DECIMAL(14, 2) NOT NULL,

    INDEX `sale_items_sale_id_idx`(`sale_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_type_id_fkey` FOREIGN KEY (`type_id`) REFERENCES `system_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_system_type_id_fkey` FOREIGN KEY (`system_type_id`) REFERENCES `system_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
