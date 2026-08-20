-- Enforce business-invariant status values at the database level.
-- The application already validates these via zod; this guarantees the
-- constraint holds even if a buggy/bulk write bypasses the API layer.
ALTER TABLE `sales` ADD CONSTRAINT `chk_sales_status` CHECK (`status` IN ('COMPLETE', 'RESERVED', 'RETURNED'));

ALTER TABLE `scrap_deliveries` ADD CONSTRAINT `chk_scrap_deliveries_source_type` CHECK (`source_type` IN ('KASR', 'MEN', 'WOMEN'));