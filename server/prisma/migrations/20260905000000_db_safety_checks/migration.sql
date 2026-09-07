-- Database-level safety net: business-critical invariants enforced at the DB layer.
-- The application already validates these via zod + moveSilver; these CHECKs are a
-- safety net against any buggy/bulk write path bypassing the API layer.
-- MySQL 8.0.16+ enforces CHECK constraints.

-- payments: money never negative. (A one-doc XOR CHECK is intentionally NOT added
-- here: MySQL forbids CHECK constraints that reference columns used in an
-- ON DELETE CASCADE referential action, and the XOR discipline over
-- sale_id/scrap_purchase_id/scrap_delivery_id is enforced by movePayment in the app.)
ALTER TABLE `payments` ADD CONSTRAINT `chk_payments_amount_nonneg` CHECK (`amount` >= 0);

-- sales: amounts never negative.
ALTER TABLE `sales` ADD CONSTRAINT `chk_sales_total_amount_nonneg` CHECK (`total_amount` >= 0);
ALTER TABLE `sales` ADD CONSTRAINT `chk_sales_deposit_nonneg` CHECK (`deposit_amount` IS NULL OR `deposit_amount` >= 0);

-- sale_items: a positive quantity and non-negative monetary snapshot columns.
ALTER TABLE `sale_items` ADD CONSTRAINT `chk_sale_items_quantity_positive` CHECK (`quantity` > 0);
ALTER TABLE `sale_items` ADD CONSTRAINT `chk_sale_items_unit_price_nonneg` CHECK (`unit_price` >= 0);
ALTER TABLE `sale_items` ADD CONSTRAINT `chk_sale_items_total_nonneg` CHECK (`total` >= 0);
ALTER TABLE `sale_items` ADD CONSTRAINT `chk_sale_items_cost_nonneg` CHECK (`cost` >= 0 AND `cost_per_gram` >= 0);

-- sale_returns: refund amount never negative.
ALTER TABLE `sale_returns` ADD CONSTRAINT `chk_sale_returns_amount_nonneg` CHECK (`amount` >= 0);

-- expenses: a real expense is always positive.
ALTER TABLE `expenses` ADD CONSTRAINT `chk_expenses_amount_positive` CHECK (`amount` > 0);

-- silver_stocks: balances and thresholds never negative.
ALTER TABLE `silver_stocks` ADD CONSTRAINT `chk_silver_stocks_current_nonneg` CHECK (`current_grams` >= 0);
ALTER TABLE `silver_stocks` ADD CONSTRAINT `chk_silver_stocks_min_nonneg` CHECK (`min_stock_grams` >= 0);

-- silver_transfer_lines / silver_conversions: transferred/converted grams must be positive.
ALTER TABLE `silver_transfer_lines` ADD CONSTRAINT `chk_silver_transfer_lines_grams_positive` CHECK (`grams` > 0);
ALTER TABLE `silver_conversions` ADD CONSTRAINT `chk_silver_conversions_grams_in_positive` CHECK (`grams_in` > 0);

-- scrap purchases: totals non-negative; line-level weights/prices positive/non-negative.
ALTER TABLE `scrap_purchases` ADD CONSTRAINT `chk_scrap_purchases_total_nonneg` CHECK (`total` >= 0);
ALTER TABLE `scrap_purchase_items` ADD CONSTRAINT `chk_scrap_purchase_items_weights_positive` CHECK (`raw_weight_grams` > 0 AND `refined_weight_grams` > 0 AND `carat` > 0);
ALTER TABLE `scrap_purchase_items` ADD CONSTRAINT `chk_scrap_purchase_items_price_nonneg` CHECK (`price_per_gram` >= 0 AND `price` >= 0);

-- scrap deliveries: all monetary/weight fields never negative.
ALTER TABLE `scrap_deliveries` ADD CONSTRAINT `chk_scrap_deliveries_nonneg` CHECK (`weight_grams` >= 0 AND `price_per_gram` >= 0 AND `total` >= 0 AND `avg_cost_per_gram` >= 0 AND `cost_total` >= 0);

-- bullions: counts and weights consistent, costs never negative.
ALTER TABLE `branch_bullions` ADD CONSTRAINT `chk_branch_bullions_weight_positive` CHECK (`weight_per_bullion` > 0);
ALTER TABLE `branch_bullions` ADD CONSTRAINT `chk_branch_bullions_count_nonneg` CHECK (`count` >= 0);
ALTER TABLE `bullion_purchases` ADD CONSTRAINT `chk_bullion_purchases_nonneg` CHECK (`weight_per_bullion` > 0 AND `count` > 0 AND `original_grams` > 0 AND `cost_per_gram` >= 0);
ALTER TABLE `bullion_lines` ADD CONSTRAINT `chk_bullion_lines_nonneg` CHECK (`weight_per_bullion` > 0 AND `count` > 0 AND `original_grams` > 0 AND `refined_grams` > 0);

-- suppliers: invoice & term amounts never negative.
ALTER TABLE `supplier_invoices` ADD CONSTRAINT `chk_supplier_invoices_advance_nonneg` CHECK (`advance_amount` >= 0);
ALTER TABLE `supplier_invoice_items` ADD CONSTRAINT `chk_supplier_invoice_items_nonneg` CHECK (`weight_grams` > 0 AND `price_per_gram` >= 0 AND `price` >= 0);
ALTER TABLE `supplier_invoice_terms` ADD CONSTRAINT `chk_supplier_invoice_terms_amount_nonneg` CHECK (`amount` >= 0);
ALTER TABLE `supplier_invoice_advances` ADD CONSTRAINT `chk_supplier_invoice_advances_amount_nonneg` CHECK (`amount` >= 0);
ALTER TABLE `supplier_invoice_payments` ADD CONSTRAINT `chk_supplier_invoice_payments_amount_nonneg` CHECK (`amount` >= 0);