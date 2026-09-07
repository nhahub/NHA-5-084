-- AuditLog: سجل التدقيق للعمليات عالية القيمة
CREATE TABLE `audit_logs` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `actor_id` INT NULL,
  `actor_name` VARCHAR(100) NULL,
  `action` VARCHAR(50) NOT NULL,
  `entity` VARCHAR(50) NULL,
  `entity_id` INT NULL,
  `detail` JSON NULL,
  `ip` VARCHAR(45) NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  INDEX `audit_logs_action_created_at_idx` (`action`, `created_at`),
  INDEX `audit_logs_actor_id_created_at_idx` (`actor_id`, `created_at`),
  INDEX `audit_logs_entity_entity_id_idx` (`entity`, `entity_id`)
) ENGINE = InnoDB DEFAULT CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci;