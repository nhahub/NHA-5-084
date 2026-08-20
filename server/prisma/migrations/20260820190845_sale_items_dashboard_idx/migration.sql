-- CreateIndex
CREATE INDEX `sale_items_category_type_returned_sale_id_idx` ON `sale_items`(`category_type`, `returned`, `sale_id`);
