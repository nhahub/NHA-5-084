-- B8: تضييق enum التحويلات ليطابق التطبيق (الواجهة تقبل MEN/WOMEN فقط)
-- التحقق: لا توجد صفوف SCRAP/BULLION في الجدول قبل التضييق
ALTER TABLE `silver_conversions` MODIFY `toType` ENUM('MEN','WOMEN') NOT NULL;

-- B8: فهرس للاستعلامات متعددة البوليمورفيك (doc_type, doc_id) في سجل الحركات
CREATE INDEX `silver_movements_doc_type_doc_id_idx` ON `silver_movements` (`doc_type`, `doc_id`);