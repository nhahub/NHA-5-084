# فحص قاعدة البيانات الشامل — قاعدة بيانات برنامج الصاغة
# Complete Database Audit — Gold/Silver POS (`pos_gold`)

| | |
|---|---|
| تاريخ الفحص / Date | 2026-09-04 |
| نوع الفحص / Audit type | تحليل كامل للقراءة فقط — بدون أي تعديل (Read-only analysis — no modifications) |
| الطريقة / Method | فحص مباشر لقاعدة بيانات MySQL الحية عبر `information_schema` + قراءة `schema.prisma` و 22 ملف ترحيل + مراجعة منطق الأعمال في الخادم (الوحدات: sales, scrap, silverops, suppliers, reports, dashboard, auth, users, expire branches) |
| قاعدة البيانات / Database | MySQL `8.0.42` — InnoDB — `pos_gold` — عزل افتراضي `REPEATABLE-READ` — `innodb_buffer_pool_size` = 128MB (وضع افتراضي) — `max_connections` = 151 (وضع افتراضي) |
| عدد الجداول / Tables | 30 (بما فيها `_prisma_migrations`: 22 صف ترحيل) |
| قيود الـ Foreign Keys | 40 FK |
| قيود الـ CHECK | **0** (صفر) — كل سلامة الأعمال مطبَّقة في طبقة التطبيق فقط |
| المحفزات/الطلبات المخزنة/الطرق | لا يوجد (0) — لا Triggers ولا Procedures ولا Views |
| حجم البيانات الحالي | صغير جدًا: 40 مبيعة، 44 سطر مبيعات، 57 دفعة، 129 حركة فضة، 15 فاتورة مورد، 6 مرتجعات، 12 شراء كسر |
| النتيجة الكلية / Overall score | **68 / 100** |

> التقرير ثنائي اللغة: كل قسم يبدأ بالعربية ثم بالإنجليزية.
> This report is bilingual — Arabic first, then English. Proposals in Phase 4+ are **advisory only** (direction, rationale, risks) — no concrete DDL is invented beyond what already exists.

---

## 1) الملخص التنفيذي — Executive Summary

### عربي
النظام عبارة عن POS مخصّص لمحل صاغة/فضة، بمعمارية صحيحة لفئته: **كاتب واحد (single-writer Express + Prisma/MySQL)**، مخزون فضة يُحدَّث حصريًا عبر بوابة واحدة `moveSilver()` بخصم ذرّي مشروط (يمنع الرصيد السالب) مع كتابة سجل حركات في نفس المعاملة، وتكلفة متوسطة تُحسب لحظيًا من الحركات الأصلية. نِسَب مخطط قاعدة البيانات مطابقة تمامًا لنماذج Prisma (لا انحراف)، وكل أعمدة الـ FK مفهرسة، وقيود التجزئة تغطي استعلامات التقارير.

أبرز المخاطر:
1. **السلامة المالية تعتمد على التطبيق فقط** — لا يوجد أي CHECK في قاعدة البيانات؛ أي مسار كتابة خاطئ يمكن أن يفسد الأرقام دون اعتراض.
2. **حذف كاشير يحذف مبيعاته** — `sales.cashier_id` عليه `ON DELETE CASCADE` و `deleteUser` لا يفحص وجود مبيعات.
3. **سباق دفعات فاتورة المورد** — المتبقي يُحسب في JavaScript دون قفل للصف؛ دفعتان متزامنتان على نفس الفاتورة = إمكانية سداد زائد.
4. **الحذف المتتالي من الفرع** — أغلب الـ FK إلى `branches` من نوع CASCADE؛ حذف فرع يمحو كل تاريخه.
5. **تاريخ ترحيل فيه "أشباح"** — 3 ملفات ترحيل تشير إلى أسماء جداول/أعمدة قديمة تمت إعادة تسميتها.

التوصية الاستراتيجية: الهيكل سليم ولا يحتاج إعادة بناء؛ تحتاج فقط: طبقة CHECKs + قفل صفوف في الدفعات + حراس (guards) ضد الحذف المدمر + توحيد الدقة العشرية + تنظيف جداول ميتة.

### English
This is a purpose-built POS for a gold/silver shop. Architecturally it is sound for its class: a **single-writer Express + Prisma/MySQL** service; silver stock mutated only through one gateway `moveSilver()` using an atomic conditional decrement (no negative stock) plus a movement ledger written in the same transaction; average cost recomputed live from raw movements; and a Prisma schema that exactly matches the live DB (no drift, zero orphaned rows in spot checks, every FK column indexed, composite indexes matching the report query patterns).

Top risks:
1. **Business-critical invariants are application-only** — the DB has **zero CHECK constraints**; a buggy/bulk write path can corrupt numbers silently.
2. **Deleting a cashier deletes their sales** — `sales.cashier_id` is `ON DELETE CASCADE` and `deleteUser` never checks for existing sales.
3. **Supplier invoice payment race** — remaining balance is computed in JS per request with no row lock; two concurrent payments on one invoice can overpay.
4. **Branch deletion cascades everywhere** — most FKs to `branches` are CASCADE; a branch delete erases its full history.
5. **Ghost migrations** — 3 migration files reference pre-rename table/column names.

Strategic recommendation: no redesign needed — harden with DB CHECKs, row-level locking on payments, delete guards, precision convergence, and dead-table cleanup.

---

## 2) الوصف المعماري الحالي — Current Architecture

### عربي
- **الخادم**: Node.js 20 + Express 5 + TypeScript ESM + Prisma 6.19.3 (MySQL). يخدم على `PORT=5555`.
- **العميل**: React + Vite (لا يخدم من نفس الأصل خلف Nginx في الإنتاج المفترض).
- **الوقت الحقيقي**: socket.io مع مصادقة توكن وصول، ودفع أحداث `user:updated`, `user:deleted` للمشرفين.
- **التوجيه**: كل الوحدات تُحمَّل تحت `/api` (`routes.ts`)؛ وسيطات `requireAuth`, `requireAdmin`, `requireBranchAccess`.
- **التوثيق**: JWT (access + refresh بسرّيْن منفصلين، حقل `ver`)، bcrypt (12 جولة)، قفل حساب `isActive`.
- **التحقق من المدخلات**: zod `safeParse` في كل الأصول مع رسائل عربية تحتوي مسار الحقل.
- **طبقة البنية**: helmet, cors بمصادر مسموحة, `express.json` بحجم 1MB, rate-limiter (600/15د في الإنتاج، 5000 في التطوير), morgan.
- **الوحدات التجارية (12)**: auth, users, branches, catalog, sales, scrap, silverops, expenses, suppliers, reports, dashboard + `lib/silver.ts` (بوابة المخزون الوحيدة).
- **مصدر الحقيقة**: `schema.prisma` (30 جدول). لا توجد ANY Triggers/Views/Procedures.

### English
- **Server**: Node.js 20 + Express 5 + TypeScript ESM + Prisma 6.19.3 (MySQL), serving on `PORT=5555`.
- **Client**: React + Vite SPA (assumed behind Nginx reverse-proxy in production).
- **Realtime**: socket.io with access-token auth; admin push events (`user:updated`, `user:deleted`).
- **Routing**: all modules mounted under `/api`; middleware `requireAuth`, `requireAdmin`, `requireBranchAccess`.
- **Auth**: JWT (separate access/refresh secrets, `ver` claim), bcrypt cost 12, `isActive` disable.
- **Validation**: zod `safeParse` on every route with Arabic error text including field paths.
- **App hardening**: helmet, allow-list CORS, 1MB JSON limit, rate-limit (600/15min prod, 5000 dev), morgan logs.
- **12 business modules**: auth, users, branches, catalog, sales, scrap, silverops, expenses, suppliers, reports, dashboard, plus `lib/silver.ts` (the single stock gateway).
- **Source of truth**: `schema.prisma` (30 tables). Zero triggers/views/procedures anywhere.

---

## 3) نموذج التقييم والنتيجة — Scoring Model & Result

### عربي
8 أبعاد، كل بُعد يغذّي المتوسط المرجّح (0–100).

| البُعد / Dimension | الوزن | الدرجة | ملاحظة قصيرة |
|---|---|---|---|
| البنية والمخطط / Schema & structure | 15% | 8/10 | سليم، اتساق عالٍ، عيوب قليلة |
| الفهرسة والأداء / Indexing & performance | 10% | 8/10 | كل FK مفهرس + مركّبات مطابقة للتقارير |
| المعاملات والتزامن / Transactions & concurrency | 15% | 6.5/10 | moveSilver ممتاز، سباق الفواتير خطر |
| سلامة البيانات / Data integrity | 20% | 5.5/10 | صفر CHECK؛ كل القواعد في التطبيق |
| الأمان والتوثيق / Security & auth | 15% | 8/10 | جيد جدًا لفئته؛ نقص إبطال التوكن |
| الملاحظة/المراقبة / Observability | 5% | 5/10 | مورغان فقط؛ لا سجل تدقيق للتعديلات |
| القابلية للتوسع / Scalability & ops | 10% | 6/10 | كافٍ للحجم الحالي؛ إعادة حساب O(n) |
| نظافة الترحيل / Migration hygiene | 10% | 6.5/10 | 3 ملفات "أشباح" تشير لأسماء قديمة |

**النتيجة الكلية: 68/100.** فئة جيدة لنظام صغير؛ الاختناقات كلها قابلة للإصلاح دون إعادة بناء.

### English

| Dimension | Weight | Score | Note |
|---|---|---|---|
| Schema & structure | 15% | 8/10 | Sound, consistent, minor warts |
| Indexing & performance | 10% | 8/10 | All FK indexed + composites match reports |
| Transactions & concurrency | 15% | 6.5/10 | `moveSilver` excellent; invoice race risky |
| Data integrity | 20% | 5.5/10 | Zero CHECKs; all rules app-side |
| Security & auth | 15% | 8/10 | Strong for its class; no token revocation |
| Observability | 5% | 5/10 | Morgan only; no edit-audit trail |
| Scalability & ops | 10% | 6/10 | Enough for current size; O(n) recomputes |
| Migration hygiene | 10% | 6.5/10 | 3 ghost files referencing pre-rename names |

**Overall: 68/100.** Good for a small system; every bottleneck is fixable without redesign.

---

## 4) تحليل الكيانات والمخطط — Entity & Schema Analysis

### عربي
30 جدولًا مقسّمة وظيفيًا:

| مجموعة | جداول | دو |
|---|---|---|
| المرجعيات | `branches`, `users`, `suppliers`, `item_types`, `categories`, `bullion_types` | بيانات رئيسية، أسماء فريدة، قليلة البيانات |
| المخزون والحركة | `silver_stocks`, `silver_movements`, `silver_transfers`, `silver_transfer_lines`, `silver_conversions` | رصيد لكل نوع+فرع، دفتر حركات موقّع |
| المبيعات | `sales`, `sale_items`, `sale_returns`, `bullion_lines`, `payments` | فواتير لحظية بأعمدة snapshot للتكلفة/الربح |
| المسكوكات | `bullion_purchases`, `branch_bullions`, `bullion_types` | مخزون سبائك بالعدد×الوزن |
| الكسر | `scrap_purchases`, `scrap_purchase_items`, `scrap_deliveries` | شراء/تسليم كسر مع تحييف |
| الموردون | `supplier_invoices`, `supplier_invoice_items`, `supplier_invoice_terms`, `supplier_invoice_payments`, `supplier_invoice_advances` | دورة فاتورة كاملة (تقسيم/سداد) |
| تشغيلية | `expenses`, `customers` (ميت), `system_settings` (ميت), `_prisma_migrations` | مصروفات، وجداول غير مستخدمة |

ملاحظات معمارية:
- **كل المراجع من نوع `Int autoincrement`** — كافٍ تمامًا لنطاق التطبيق.
- **نمط snapshot صريح** في `sale_items` (`cost_per_gram`, `cost`, `profit`, `original_grams`), `scrap_deliveries` (`avg_cost_per_gram`, `cost_total`, `profit`), و`supplier_invoice_payments` (`egp_value`) — صحيح لأنه يحمي البيانات من تغيّر التكاليف اللاحقة.
- **`payments` جدول دفعات موحّد** بأسلوب XOR على المستندات (بيع/شراء كسر/تسليم كسر) — يفرض من الخدمة `movePayment` وليس من قاعدة البيانات.
- **`silver_movements.doc_id` مرجع متعدد‏ الأشكال بدون FK** (polymorphic) مع `doc_type` — مقصود لكن يجب أن يُربط يدويًا.

### English
The 30 tables group cleanly:

| Group | Tables | Role |
|---|---|---|
| Masters | `branches`, `users`, `suppliers`, `item_types`, `categories`, `bullion_types` | Reference data; unique names; few rows |
| Stock & ledger | `silver_stocks`, `silver_movements`, `silver_transfers`, `silver_transfer_lines`, `silver_conversions` | Per-branch/type balances + signed movement ledger |
| Sales | `sales`, `sale_items`, `sale_returns`, `bullion_lines`, `payments` | Point-of-sale with costing/profit snapshots |
| Bullion | `bullion_purchases`, `branch_bullions`, `bullion_types` | Manufacturer bullion stored as count × weight |
| Scrap | `scrap_purchases`, `scrap_purchase_items`, `scrap_deliveries` | Scrap buy/deliver with refining |
| Suppliers | `supplier_invoices`, `supplier_invoice_items`, `supplier_invoice_terms`, `supplier_invoice_payments`, `supplier_invoice_advances` | Full invoice cycle (terms/advance/payments) |
| Ops | `expenses`, `customers` (dead), `system_settings` (dead), `_prisma_migrations` | Expenses + unused tables |

Architectural notes:
- **All PKs are `Int autoincrement`** — sufficient for this scale.
- **Explicit snapshot pattern** on `sale_items` (`cost_per_gram`, `cost`, `profit`, `original_grams`), `scrap_deliveries` (`avg_cost_per_gram`, `cost_total`, `profit`) and `supplier_invoice_payments` (`egp_value`) — correct, protects history from later cost changes.
- **`payments` is a unified ledger** with an XOR discipline over documents (sale / scrap purchase / scrap delivery), enforced by the `movePayment` service, not the DB.
- **`silver_movements.doc_id` is a polymorphic reference** (no FK, with `doc_type`) — intentional, but joins are manual.

---

## 5) خريطة العلاقات وقيود الحذف — Relation & FK Map (40 FK)

### عربي
عرض مختصر بأهم السلوكيات (العرض الكامل في الملحق أ / Appendix A):

- **`branches` هي مركز حذف متتالٍ**: `sales`, `sale_items`, `payments`, `silver_stocks`, `silver_movements`, `branches` (إلى العمليات), `silver_conversions`, `silver_transfers` (from/to), `scrap_purchases`, `scrap_deliveries`, `supplier_invoices`, `suppliers`, `bullion_purchases`, `branch_bullions`, `expenses` — كلها `ON DELETE CASCADE` إلى الفرع.
- **`users`**: حركات/مصاريف/مشتريات/تسليم → `SET NULL` (سليمة)، **لكن `sales.cashier_id` → `CASCADE`** (خطر فقدان).
- **`sale_items.category_id` → `SET NULL`** (الاسم محفوظ في `item_name` — جيد).
- **`bullion_type_id` في `branch_bullions`, `bullion_lines`, `bullion_purchases` → `SET NULL`**.
- **`categories.type_id` و `supplier_invoices.supplier_id` → `RESTRICT`** (المرجعيات الوحيدة المحمية).
- **باقي علاقات الأبناء مع آبائها → `CASCADE`** (سليم: حذف بيعة يحذف أسطرها ودفعاتها).

### English
Highlights (full list in Appendix A):

- **`branches` is a cascade hub**: every transactional table cascades to its branch.
- **`users`**: movements/expenses/purchases/deliveries → `SET NULL` (safe), **but `sales.cashier_id` → `CASCADE`** (data-loss risk).
- **`sale_items.category_id` → `SET NULL`** (name preserved in `item_name` — good).
- **`bullion_type_id` on `branch_bullions`/`bullion_lines`/`bullion_purchases` → `SET NULL`**.
- **`categories.type_id` and `supplier_invoices.supplier_id` → `RESTRICT`** (the only protected references).
- Parent→child cascades (`sales`→items/payments/returns etc.) are correct.

---

## 6) تدقيق القيود — Constraints Audit

### عربي
- `information_schema.TABLE_CONSTRAINTS` يعرض **صفر قيود CHECK** رغم وجود ترحيل باسم `data_integrity_checks`.
- هذا الترحيل يستهدف كائنات قديمة: `status IN ('COMPLETE','RESERVED','RETURNED')` بينما القيمة الفعلية اليوم `COMPLETED`، و `scrap_deliveries.source_type IN ('KASR','MEN','WOMEN')` بينما القيم الحالية `MEN/WOMEN/SCRAP/BULLION` — وبالتالي **القيود غائبة عن قاعدة البيانات الحية بالكامل**.
- عمودا كشف الكيانات: `users.is_active`, `sale_items.returned`, `payments.is_advance` كأعلام منطقية بدون أي قيد.
- الجداول تعتمد على ENUM (نوع قيود فعلية على مستوى العمود): `users.role`, `sales.status`, `sale_items.item_type`, `silver_movements.type/reason/doc_type`, `payments.doc_type/method`, `expenses.type`, `supplier_*` (method/silverType/…). بين اللغتين: إضافة `CHECK` بمثابة "شبكة أمان" فقط؛ لا يمكن الاعتماد عليها كحارس أساسي لأن التطبيق يوفر رسائل أفضل.

### English
- `information_schema.TABLE_CONSTRAINTS` shows **zero CHECK constraints**, despite a migration named `data_integrity_checks`.
- That migration targets stale objects: `status IN ('COMPLETE','RESERVED','RETURNED')` (live value is `COMPLETED`) and `scrap_deliveries.source_type IN ('KASR','MEN','WOMEN')` (live set is `MEN/WOMEN/SCRAP/BULLION`) — so **the checks were never applied to the live database**.
- Soft-flag columns (`users.is_active`, `sale_items.returned`, `payments.is_advance`) have no constraints.
- The schema does benefit from real **enum columns** (`role`, `status`, `item_type`, movement `type/reason/doc_type`, payment `method/doc_type`, expense `type`, supplier `method/silverType`, …), which is genuine column-level validation.
- **Recommendation direction**: add `CHECK` constraints as a *safety net* (e.g., non-negative money/grams, exact enum member sets) — not as the primary guard, because the app produces better error UX.

---

## 7) التطبيع ونمط البيانات — Normalization & Data Model

### عربي
- **جيد جدًا**: 3NF مع تجزئة واضحة؛ بيانات العميل تُخزَّن كـ snapshot على مبيعة (`customer_name/phone`) بدل جدول مرجعي — قرار سليم لقلة البيانات ومعناه أن `customers` (صفر صف) جدول مهجور.
- **`payments`**: مرجع XOR (ثلاثة أعمدة FK اختيارية) — تطبيع مقبول لكنه يترك فراغات؛ اختيار بديل هو جدول ارتباط عام، لكن الحالي يعمل جيدًا مع الزام التطبيق.
- **`remaining_before/remaining_after`**: JSON مخزَّن TEXT في جدول الدفعات للتدقيق — مرن لكنه غير قابل للاستعلام؛ بديل أدق: جدول `payment_history`.
- **قدرات جزئية/تكرار**: `supplier_invoices.advance_amount` (قيمة إجمالية بالجنيه) تُحسب أيضًا في `supplier_invoice_advances` → مصدران متقاربان يمثلان نفس المعلومة.

### English
- **Good**: 3NF with clean separation; customer data is snapshotted onto the sale (`customer_name/phone`) rather than referenced — a sensible decision that makes `customers` (0 rows) a dead table.
- **`payments`** carries an XOR reference (three optional FK columns) — acceptable normalization with nulls, enforced by the app.
- **`remaining_before/remaining_after`** are JSON-in-TEXT blobs on the payments table — flexible audit, but not queryable; a dedicated history table is the cleaner direction.
- **Partial duplicate**: `supplier_invoices.advance_amount` (EGP total) duplicates what `supplier_invoice_advances` already records — two overlapping sources for one fact.

---

## 8) تحليل الفهارس — Index Analysis

### عربي
- **كل عمود FK مفهرس** (MySQL يضيف تلقائيًا عند الإنشاء) + فهارس مركّبة تتطابق مع الاستعلامات الفعلية:
  - `sales(branch_id, status, sale_date)` ← تقرير السجل والمبيعات (مرتب حسب التاريخ).
  - `sales(branch_id)` ← ولوحة التحكم.
  - `sale_items(sale_id, returned)` ← عد الربح/الأصناف.
  - `silver_movements(branch_id, type, created_at)` ← رصيد/تتبع النوع، و `(reason, created_at)` ← شرائط التقارير.
  - `expenses(branch_id, occurred_at)`, `scrap_purchases/deliveries(branch_id, created_at)`, `supplier_invoices(branch_id, created_at)` ← التقارير الزمنية.
  - `supplier_invoice_payments(invoice_id, method)` + `terms(invoice_id, method)` ← حساب المتبقي.
- **فجوات**: لا يوجد فهرس على `silver_movements(doc_type, doc_id)` للعودة إلى المستند؛ لا يوجد فهرس على `(branch,status,completed_at)` للاستعلامات تبويب الحجوزات حسب الإتمام؛ `query range` على `search` يستخدم `contains` بدون فهرس (يزحف FullScan عند الكمّات الكبيرة).
- **التنفيذ الفعلي**: `SELECT` التقرير مفهرس بالكامل؛ لا مشاكل PERFORMANCE اليوم عند 40 مبيعة.

### English
- **Every FK column is indexed** (MySQL adds it on creation) plus composite indexes matching real queries:
  - `sales(branch_id, status, sale_date)` ← ledger/report + latest-sales ordering.
  - `sales(branch_id)` ← dashboard.
  - `sale_items(sale_id, returned)` ← profit/item tallies.
  - `silver_movements(branch_id, type, created_at)` ← balance/trace, and `(reason, created_at)` ← report filters.
  - `expenses(branch_id, occurred_at)`, `scrap_*(branch_id, created_at)`, `supplier_invoices(branch_id, created_at)` ← time-range reports.
  - `supplier_invoice_payments(invoice_id, method)` + `terms(invoice_id, method)` ← remaining computation.
- **Gaps**: no index on `silver_movements(doc_type, doc_id)` for doc back-tracing; none on `(branch,status,completed_at)` for reservation-completion queries; `users` search uses `contains` (full scan at volume).
- **Reality check**: the report `SELECT`s are fully indexed; no performance issues at today's 40-sale volume.

---

## 9) المعاملات والتزامن — Transactions & Concurrency

### عربي
- **استثنائي**: `moveSilver()` (في `lib/silver.ts`) هو البوابة الوحيدة لتغيير الأرصدة: تحديث ذرّي مشروط `UPDATE ... SET current_grams = current_grams - ? WHERE branch_id=? AND type=? AND current_grams >= ?` يمنع الرصيد السالب حتى مع التزامن، مع `upsert` للصف وكتابة `silver_movements` في نفس المعاملة التفاعلية.
- **`createSale`**: معاملة تفاعلية واحدة تشمل: خصم MEN/WOMEN عبر moveSilver، إنقاص عدد السبائك (بشرط توفر) للأسطر BULLION، إنشاء الدفعات، وإنشاء الفاتورة/الأسطر. مثالي.
- **`updateSale`/`returnSale`**: مسارات تعويض تعيد الأرصدة وتعكس الحركات — منقحة في جلسة سابقة لاستثناء BULLION من `silver_stocks`.
- **`transferSilver`/`silver_conversion`**: عمليتان مرتكزتان وموقّعتان.
- **خطأ 🟠**: حساب المتبقي لفاتورة المورد (متبقي = تقسيم − مقدمات − دفعات) لكل طريقة يتم في JavaScript خارج أي معاملة مع `SELECT ... FOR UPDATE`؛ دفعة متزامنة على نفس الفاتورة قد ترى نفس "المتبقي" وتسدّد زائدًا. الحل: قفل الصف (row lock) أو نسخة قابلة للتفاؤل (optimistic version).
- **تفصيلة**: لا استخدام لِأي isolation أعلى من الافتراضي؛ يكفي مع تصميم moveSilver.

### English
- **Excellent**: `moveSilver()` is the single stock-mutation gate — an atomic guarded decrement (`UPDATE ... SET current_grams = current_grams - ? WHERE ... AND current_grams >= ?`) prevents negative stock under concurrency, with row upsert + `silver_movements` insert in the same interactive transaction.
- **`createSale`** is one interactive transaction spanning stock deduction (moveSilver), guaranteed bullion-count decrement, payments, and invoice/lines — ideal.
- **`updateSale`/`returnSale`** compensate stock and reverse movements; refined earlier to exclude BULLION from `silver_stocks`.
- **`transferSilver` / `silver_conversion`** are transactional and signed.
- **🟠 Issue**: the supplier-invoice *remaining* (remaining = terms − advances − payments, per method) is computed in JS outside any transaction with `SELECT ... FOR UPDATE`; two concurrent payments on the same invoice can both read the same "remaining" and overpay. Fix direction: lock the invoice row, or an optimistic version check.
- Note: default isolation (REPEATABLE-READ) used throughout; adequate given the moveSilver design.

---

## 10) سلامة البيانات (المستوى الأول) — Data Integrity (P1)

### عربي
كل الثوابت الحرجة **محسوبة في التطبيق** وليست مفروضة في قاعدة البيانات:
- المتوسط المرجّح للجرام حسب النوع (من `silver_movements`)، ومتوسط تغذية السبائك (من `bullion_purchases`) — يحمي من السحب الزائد لأنها تشترط عدم وجود رصيد سلبي في `moveSilver`.
- التحييف `999/925` لرصيد السبائك يُحسب ولا يُخزَّن (`branches.controller.ts:27` والتعليقات).
- **ثنائية BULLION**: المخزون الحقيقي في `branch_bullions` (عدد × وزن) بينما `silver_stocks` يحتوي صف BULLION دائمًا = 0؛ حراسة الالتزام موزّعة عبر `n.itemType !== SilverType.BULLION` في عدة مسارات — هشة (ظهر هذا بعلام شكل سابقًا بـ"رصيد الفضة غير كافٍ (BULLION)").
- **مطابقة الرسائل**: ENUMs مطابقة للتطبيق في كل جدول، باستثناء `silver_conversions.toType` الذي يسمح بـ SCRAP في قاعدة البيانات بينما يقيّده التطبيق بـ MEN/WOMEN/BULLION.

### English
All critical invariants are **computed in the application**, not enforced by the DB:
- Per-type weighted average cost (from `silver_movements`) and bullion cost (from `bullion_purchases`) — protected from overdraw because `moveSilver` refuses negative balances.
- Bullion refined weight `999/925` is derived, never stored (`branches.controller.ts:27` and comments).
- **BULLION dual-bookkeeping**: real stock lives in `branch_bullions` (count × weight) while `silver_stocks` holds a permanent-zero BULLION row; the discipline is enforced by scattered `n.itemType !== SilverType.BULLION` guards — fragile (it already surfaced once as "رصيد الفضة غير كافٍ (BULLION)").
- **Enum fit**: DB enums match the app everywhere except `silver_conversions.toType`, which accepts SCRAP in the DB while the app constrains it to MEN/WOMEN/BULLION.

---

## 11) المحفزات والإجراءات المخزنة — Triggers / Procedures / Views

### عربي
لا يوجد أي محفز ولا إجراء مخزن ولا عرض في قاعدة البيانات. هذا **قرار سليم** لنظام كاتبٍ واحد، إذ إن كل الكتابات عبر التطبيق فتكون المنطق التجاري محتبسًا في مكان واحد يمكن اختباره. توصية: البقاء على هذا النحو؛ إضافة محفزات تزيد التعقيد دون فائدة هنا.

### English
There are **no triggers, stored procedures, or views**. This is a sound choice for a single-writer system — all writes flow through the app, keeping business logic testable in one place. Recommendation: keep it that way; triggers would add complexity without benefit here.

---

## 12) تاريخ الترحيل والترحيل المستقبلي — Migration History & Hygiene

### عربي
- 22 ترحيلات `_prisma_migrations` مكتملة؛ المخطط الحالي مطابق تمامًا للنماذج.
- **3 ملفات "أشباح"**: `20260820185206_perf_concurrency`, `20260820190000_data_integrity_checks`, `20260820190845_sale_items_dashboard_idx` تشير إلى أسماء قديمة قبل إعادة التسمية (`silver_logs`, `category_type`, `system_type_id`, و`status='COMPLETE'`, `source_type='KASR'`) ولا يتوافق محتواها مع المخطط النهائي. تسلسل ترحيلات Prisma يعيد تشغيلها على DB ظلي (shadow) — لذلك لا بد أن تبقى غير منقّحة، أو تُجلَّد (baseline) عبر `prisma migrate resolve` قبل أي ترحيل جديد.
- العملية التي يجب اتباعها قبل أي تغيير مخطط مستقبلي: `prisma migrate dev` مع shadow DB يعيد تشغيل السلسلة كاملة — أي تعديل على الملفات القديمة يكسرها.

### English
- 22 `_prisma_migrations` rows are complete; the live schema matches the models exactly.
- **3 "ghost" files**: `20260820185206_perf_concurrency`, `20260820190000_data_integrity_checks`, `20260820190845_sale_items_dashboard_idx` reference pre-rename names (`silver_logs`, `category_type`, `system_type_id`, and `status='COMPLETE'`, `source_type='KASR'`) that don't match the final schema. Prisma replays the whole history against a shadow DB on `migrate dev`, so these must stay untouched, or the history must be re-baselined via `prisma migrate resolve` before any new migration.
- Rule going forward: never edit old migration files; add only new ones.

---

## 13) الأمان والمصادقة — Security & Authentication

### عربي
**موجود (قيّم)**: bcrypt جولات 12؛ JWT بسرّيْن منفصلين (access/refresh) وحقل `ver` جزئي غير مستثمر بالكامل؛ فحص `isActive` عند الدخول؛ وسيطا `requireAdmin` و `requireBranchAccess` و `canAccessBranch`؛ validation zod لكل الأصول؛ helmet + CORS بشهادة مصادر + rate-limit؛ `trust proxy 1`.

**ثغرات/تحسينات**:
- 🟡 لا يوجد مخزن إبطال توكنات — تعطيل حساب أو تغيير كلمة مرور لا يبطل التوكن الصادر؛ الاتجاه المقترح: جعل `ver` معرّفًا مُخزَّنًا في `users` ومقارنًا عند كل طلب.
- 🟡 `raw` polymorphic للتسعير: `price_per_gram` تُعامل كـ varchar في بعض المسارات؟ لا — التحقق من الإيجابية في lleg.
- 🟡 `req.user` يُسحَب من قاعدة البيانات في كل طلب (سطر واحد) — مقبول.
- 🟢 لا أسرار في الكود أو الجداول.

(ملاحظة: الطلبات المذكورة للفروع تعتمد `canAccessBranch`؛ مع `requireAdmin` يمر المدير لكل الفروع — صحيح.)

### English
**Present (good)**: bcrypt cost 12; split JWT secrets with a `ver` claim; `isActive` checked at login; `requireAdmin`/`requireBranchAccess`/`canAccessBranch`; zod validation on every route; helmet + allow-list CORS + rate-limit; `trust proxy 1`.

**Gaps / improvements**:
- 🟡 No token-expiry/revocation store — disabling an account or changing a password does not invalidate an already-issued JWT. Direction: persist `ver` on the `users` row and compare on every request.
- 🟡 `req.user` is loaded from the DB on every request (one row) — acceptable.
- 🟢 No secrets in code or tables; no client-side trust.

---

## 14) الصلاحيات على مستوى الوحدة — Authorization by Module

### عربي
- المشرف فقط: إدارة المستخدمين، إدارة الفروع، التحويلات بين الفروع (وتعديل التعيين)، عمليات السبائك.
- مدير الفرع/الكاشير: محدود بفرعه عبر `canAccessBranch`.
- المورد: دور JAVA موجود في الـ enum لكن الاستخدام الفعلي محدود (لم يرَ تحققًا خاصًا به في التوجيه).
- التوصية: مراجعة توجيهات المورد `supplier` — الحقل موجود كدور لكن لا يوجد تدفق كامل/اختبارات له → إما إكماله أو تعطيل إنشائه.

### English
- ADMIN only: users, branches, inter-branch transfers, bullion ops.
- Branch manager/cashier: scoped to their branch via `canAccessBranch`.
- SUPPLIER: the role exists in the enum but no dedicated route-level enforcement was found — either complete the flow or disable creating such users.

---

## 15) الملاحظة والمراقبة — Observability

### عربي
- المتاح: سجلات morgan للطلبات، ودفع أحداث socket للمشرفين عند تعديل المستخدمين.
- الغائب: لا سجل تدقيق للتعديلات على المبيعات/الفواتير (باستثناء `edit_reason/edited_by/edited_at` في sales)، لا سجل activities مفصل لعمليات السبائك (يوجد `note` فقط في الحركة)، لا slow-query log، لا تتبع أخطاء مركزي.
- الاتجاه المقترح: إضافة `dashboard` activity feed عبر مصدر موحّد عند كل عملية كتابة إدارية.

### English
- Available: morgan request logs; socket push to admins on user edits.
- Missing: no edit-audit trail (only `edit_reason/edited_by/edited_at` on sales), no structured activity feed for silver ops, no slow-query capture, no centralized error tracking.
- Direction: emit a unified activity feed from every administrative write.

---

## 16) القابلية للتوسع والنمو — Scalability & Data Growth

### عربي
- الحجم الحالي صغير (40 مبيعة، 129 حركة). **إعادة حساب المتوسط لكل طلب** تقرأ كامل حركات الفرع+النوع (O(n)) — جيد الآن، وبديله عند النموّ: إضافة أعمدة تراكمية أو عمل Ledger-sum مؤجل.
- `getDetailedReport` يعمل 12 استعلامًا متوازيًا لكل فرع — جميعها مفهرسة؛ عند كثرة الفروع، سيفيد الفصل حسب التاريخ مسبقًا (الـ dashboard يمرر الفروع).
- `listSales` صفحة بسيطة `OFFSET` — كافي لأرقام الفروع.
- `max_connections=151`, `buffer_pool=128MB` افتراضيات — مقبولة، وتُرفع حسب الجهاز عند الحاجة.
- لا حاجة لقراءة النسخ/القراءة الكثيفة (read-path خفيف).

### English
- Current volume is tiny (40 sales, 129 movements). **Average-cost is recomputed per request** by scanning all movements for branch+type (O(n)) — fine now; at growth, a cumulative column or deferred ledger-sum is the direction.
- `getDetailedReport` issues 12 parallel queries per branch — all indexed; with many branches, pre-partitioning by date helps.
- `listSales` uses simple `OFFSET` pagination — sufficient at branch scale.
- `max_connections=151`, `buffer_pool=128MB` are server defaults — acceptable; raise per-host if needed.
- No read-replica needed; the read path is light.

---

## 17) الجلسة/التخزين المؤقت والوقت الحقيقي — Sessions, Caching & Realtime

### عربي
- لا جلسات على الخادم (JWT stateless) — صحيح.
- socket.io يحمل `branchIds` لكل مستخدم في البداية؛ عند إضافة/لتغيير فرع المستخدم، يجب تحديث المقبس — حاليًا يُعاد تسجيل الدخول.
- لا تخزين مؤقت على مستوى الخادم؛ حساب التقارير مباشر من قاعدة البيانات.

### English
- Stateless JWT — correct, no server sessions.
- socket.io holds `branchIds` per user at connect; changing a user's branch requires re-login to take effect.
- No server-side caching; reports hit the database directly.

---

## 18) اليوم والإغلاقة الوردية — Day Close / Payments Ledger

### عربي
- `getDetailedReport` يغلق الوردية بمنتج مصدري (وارد − صادر) لكل طريقة من `payments` عبر `groupBy(method)` — اختباران فقط، مفهرسان.
- `scrap_purchases.total` هو "صادر" والخادم يطرحه بإشارة سالبة — صحيح محاسبيًا.
- ملاحظة: المدفوعات تستخدم `decimal(14,2)` (مقارنة بـ 14,4 لدفعات المورد) — لا يؤثر لأن وحدات الصرف هي الجنيه.

### English
- Day close is computed from the unified `payments` table via two indexed `groupBy(method)` queries (in − out).
- `scrap_purchases.total` is deducted as outflow — correct accounting.
- Note: sales payments use `decimal(14,2)` while supplier payments use `(14,4)` — harmless for EGP-cash totals but witnesses the precision split.

---

## 19) دقة الأرقام والمال — Precision & Money Handling

### عربي
- كل النقود: `DECIMAL` (لا عشري عائم) — ممتاز.
- الانقسام: المبيعات/الدفعات/المصروفات `decimal(14,2)`، بينما defوفات المورد `decimal(14,4)` و `bullion_purchases.cost_per_gram decimal(14,2)` و `supplier_invoices.advance_amount decimal(14,2)`.
- أعلى خطورة: **`supplier_invoice_terms.amount decimal(14,4)`** مع دفعات `(14,4)` — الاندماج هنا متسق. لكن حساب المتبقي يقارن `(14,4)` بمجموع `(14,4)` — بلا مشكلة معلنة، لكن يُنصح بتوحيد 14,4 في كل جداول حسابات المورد.
- الوزن: `decimal(14,4)` في كل الجداول — متسق وعالي الدقة، والمبلغ يُقرَّب لإيصال (`round2`).

### English
- All money is `DECIMAL` (no floats) — excellent.
- Split: sales/payments/expenses at `decimal(14,2)`; supplier-ledger amounts at `decimal(14,4)`; `bullion_purchases.cost_per_gram` at `(14,2)`.
- The risky seam is `supplier_invoice_terms.amount decimal(14,4)` vs. sales-side `(14,2)` — internally consistent per-domain, but convergence to one precision for supplier ledgers is the recommended direction.
- Weights use `decimal(14,4)` everywhere — consistent; totals are rounded to `2` for receipts.

---

## 20) البنية والمخطط للمخزون الهادئ مقابل الحي — Static vs. Live Schema Fitness

### عربي
مختصرة: الجداول المرجعية (`branches`, `item_types`, `categories`, `bullion_types`, `suppliers`) مناسبة تمامًا؛ الجدوال التشغيلية (`sales`, `payments`, `silver_movements` …) حيوية ومدرجة جيدًا. الجداول الميتة الوحيدة: `customers` و `system_settings`.

### English
Reference tables are a perfect fit; operational tables are live, indexed, and correctly shaped. The only dead tables are `customers` and `system_settings` (both empty).

---

## 21) نظافة البيانات الحية — Live Data Quality

### عربي
- Spot-check للـ orphans (0): `sale_items↔sales`, `payments.sale_id→sales`, `sale_items.branch_id→branches` — لا يتيم.
- `silver_stocks`: 20 صفًا (5 فروع × 4 أنواع) — صفوف BULLION دائمًا 0 (مقبولة حسب التصميم).
- `suppliers.phone` فريد قابل للـ NULL — عدة موردين بدون هاتف مسموح (سليم).
- أسماء أعمدة غير موحّدة: `weightGrams`, `silverType`, `toType` بصيغة camelCase وسط snake_case — تجميلي.

### English
- Spot-check for orphans (0): sale_items↔sales, payments.sale_id→sales, sale_items.branch_id→branches — clean.
- `silver_stocks`: 20 rows = 5 branches × 4 types; BULLION rows permanently 0 (by design).
- `suppliers.phone` is unique but nullable — multiple phone-less suppliers allowed (correct).
- Column-name inconsistency: `weightGrams`, `silverType`, `toType` are camelCase in a snake_case database — cosmetic.

---

## 22) البنية المريحة/الاختبارية — Testability & Maintainability

### عربي
- بنية ممتازة للاختبار: `moveSilver`, `getAvgCostByType`, `computeAvgPriceByBranch`, `movePayment` قابلة للاستدعاء مباشرة.
- نقص حقيقي: **لا يوجد أي اختبارات آلية** (لا unit ولا integration) في المستودع. المقترح: تغطية `silver.ts` (خصم/عدم سحب زائد) ثم `createSale`/`updateSale`/عمليات المورد — هي أحرز المسارات.
- الوثائق: تعليقات عربية داخلية واضحة.

### English
- Good seam structure: `moveSilver`, `getAvgCostByType`, `computeAvgPriceByBranch`, `movePayment` are directly testable.
- Real gap: **zero automated tests** (no unit/integration) in the repo. Suggested direction: cover `silver.ts` (no-overdraw) first, then `createSale`/`updateSale` and supplier-payment flows — the hottest paths.
- Documentation: clear inline Arabic comments.

---

## 23) الديون التقنية والبقايا — Technical Debt & Legacy

### عربي
1. `reports.controller.ts:452` — `supplierPaid: round2(0)` قيمة ثابتة **0** (حقل وهمي/ناقص في السجل).
2. جداول ميتة: `customers` (0)، `system_settings` (0) مع تعريفها في Prisma.
3. صفوف BULLION في `silver_stocks` (دائمًا 0).
4. 3 ملفات ترحيل "أشباح" (القسم 12).
5. تسمية camelCase في 3 أعمدة.
6. `silver_conversions.toType` يسمح SCRAP في DB بينما يقيده التطبيق.
7. `supplierPaid` محسوب لكن غير معروض؟ (يتطلب فحص واجهة — غير مؤكد).

### English
1. `reports.controller.ts:452` — `supplierPaid: round2(0)` is hardcoded **0** (placeholder in the ledger response).
2. Dead tables: `customers` (0) and `system_settings` (0), still defined in Prisma.
3. Permanent-zero BULLION rows in `silver_stocks`.
4. 3 ghost migrations (section 12).
5. camelCase naming on 3 columns.
6. `silver_conversions.toType` allows SCRAP at DB level while the app restricts it.
7. Legacy `is_advance` flag on `supplier_invoice_payments` duplicates the now-first-class `supplier_invoice_advances` table.

---

## 24) العمليات والدعم (DevOps) — Operations

### عربي
- يعمل حاليًا عبر `tsx watch` (تطوير) على منفذ 5555؛ الإنتاج المتوقع خلف Nginx + PM2/Node مباشرة.
- لا backup مرئي، لا مونيتورنج، لا خطة استعادة مجرَّبة — أخطر بند تشغيلي.
- المتغيرات في `.env` (DATABASE_URL, JWT secrets, PORT=5555, الدومينات).

### English
- Runs today via `tsx watch` (dev) on port 5555; production presumably behind Nginx + direct Node/PM2.
- **No visible backup, monitoring, or tested restore plan** — the most critical operational item.
- Config in `.env` (DATABASE_URL, JWT secrets, PORT=5555, allowed origins).

---

## 25) البنية المقترحة (توجيهية فقط) — Proposed Architecture (Advisory)

### عربي
الاتجاه المقترح خطوة بخطوة (لا إعادة بناء):
1. **طبقة CHECKs أمان**: قيود على عدم سلبية النقود/الأوزان، ومجموعات ENUM دقيقة، في قاعدة البيانات.
2. **قفل المورد**: عند كل دفعة فاتورة مورد، `SELECT ... FOR UPDATE` على صف الفاتورة داخل المعاملة.
3. **حرس الحذف**: رفض حذف مستخدم له مبيعات (أو تحويل المرجعية إلى `SET NULL` مع `deleted`)، وحارس حذف فرع له أي عمليات.
4. **توحيد الدقة**: نقل كل جداول حساب المورد إلى `decimal(14,4)` أو الاحتفاظ `(14,2)` كليًا.
5. **التنظيف**: حذف `customers`/`system_settings` إذا غير مستخدمين، وحذف صفوف BULLION من `silver_stocks`، وتوحيد الأعمدة camelCase.
6. **مقاييس النمو**: عند الضغط، فهرس `(branch,status,completed_at)`، وأعمدة تجميع المتوسط، وسجل `payment_history`.
7. **الجدولة**: الحفاظ على `tsx` أو `node` = PM2 + Nginx + TLS + backup تلقائي.

الاعتبارات والعيوب: كل تغيير يتطلب ترحيلًا على قاعدة حية صغيرة (بلا صفوف كثيرة — سريع)، توليد CHECKs الجديدة قد يكشف بيانات قديمة غير مطابقة (يُعالج مسبقًا)، والاستثناء الأكبر هو أن **كل هذه توصيات؛ التنفيذ الفعلي خارج نطاق تقرير الفحص** إلا بطلب صريح ومستند إلى الاختبار.

### English
Advisory implementation direction (no redesign):
1. **Safety-net CHECKs**: non-negative money/grams + exact enum sets at the DB level.
2. **Supplier locking**: take a row lock (`SELECT ... FOR UPDATE`) on the invoice inside the payment transaction.
3. **Delete guards**: refuse deleting a user who has sales (or switch the FK to `SET NULL` with a deleted flag), and guard branch deletion when transactions exist.
4. **Precision convergence**: move all supplier-ledger tables to one precision class.
5. **Cleanup**: drop unused `customers`/`system_settings`, remove BULLION rows from `silver_stocks`, normalize camelCase columns.
6. **Growth knobs (only when needed)**: `(branch,status,completed_at)` index, cumulative cost columns, `payment_history` table.
7. **Ops**: pm2/node + Nginx + TLS + automated tested backups.

Rationale & tradeoffs: each change is a small migration on a live-but-tiny dataset (fast); new CHECKs may surface legacy non-conforming rows (fix them first); the biggest caveat is that **everything here is advisory — actual implementation is out of scope for this audit** unless explicitly requested and backed by tests.

---

## 26) القضايا مرتبة الأولوية — Prioritized Issues

| # | الخطورة | المشكلة / Problem | الموقع / Location | الأثر / Impact | الحل / Solution (اتجاه) |
|---|---|---|---|---|---|
| 1 | 🔴 | حذف مستخدم بحذف مبيعاته (CASCADE) | `schema.prisma:269`، `users.controller.ts:99` | فقدان التاريخ المالي | حارس: ارفض إذا له مبيعات، أو اجعل FK يدور إلى `SET NULL` |
| 2 | 🔴 | سباق دفعات فاتورة المورد | `supplier-invoices.controller.ts` (JS-only) | سداد زائد تحت التزامن | `SELECT ... FOR UPDATE` على الفاتورة ضمن المعاملة |
| 3 | 🔴 | صفر CHECKs — الثوابت في التطبيق فقط | كامل قاعدة البيانات + ترحيل `data_integrity_checks` القديم | تلوث صامت عبر أي مسار كتابة خاطئ | إضافة CHECKs دقيقة + إصلاح/حذف الترحيل القديم |
| 4 | 🟠 | حذف فرع يمحو كل تاريخه (CASCADE) | معظم FKs → `branches` | فقدان كامل | حارس حذف + منع عندما توجد عمليات |
| 5 | 🟠 | ثنائية BULLION (0 في silver_stocks + حراس موزّعة) | `silver.ts`, `sales.controller.ts` (guards) | أخطاء "رصيد غير كافٍ" سابقة | مركزيّة قاعدة الحساب في `lib/silver.ts` |
| 6 | 🟠 | انقسام الدقة `14,4`/`14,2` في حسابات المورد | `supplier_invoice_*` | انجراف تقريب | توحيد نوع الدقة لكل جداول المورد |
| 7 | 🟠 | 3 ترحيلات "أشباح" | `prisma/migrations/2026...` الثلاثة | كسر `migrate dev` مستقبليًا | `migrate resolve` + بيلاين توثيقي |
| 8 | 🟡 | `supplierPaid: round2(0)` | `reports.controller.ts:452` | قيمة مضللة في الرد | إزالة/حساب فعلي أو إخفاء |
| 9 | 🟡 | جداول/أعمدة ميتة (customers, system_settings, صفوف BULLION) | schema + DB | ضوضاء | حذف مستند إلى فحص الاستخدام |
| 10 | 🟡 | camelCase في 3 أعمدة | `weightGrams`, `silverType`, `toType` | تجميلي | `@map` snake_case |
| 11 | 🟡 | إعادة حساب التكلفة O(n) لكل طلب | `silver.ts` avg-cost | عند النموّ فقط | تجميع لاحق/مؤجل |
| 12 | 🟡 | لا إبطال لتوكن JWT و`ver` غير مستثمر | `jwt.ts`, `auth` | أمان عند تعطيل/تغيير | تخزين `ver` على المستخدم ومقارنته |
| 13 | 🟡 | لا اختبارات آلية | المستودع كله | انحدارات أحرز المسارات | تغطية `silver.ts` ثم sale/supplier |
| 14 | 🟡 | `silver_conversions.toType` يسمح SCRAP في DB | schema | انحراف القيد | تقييد في التطبيق (موجود) + CHECK عند إضافة شبكة أمان |
| 15 | 🟢 | moveSilver: خصم ذرّي مشروط + سجل بنفس المعاملة | `lib/silver.ts` | يقضي على الرصيد السالب | استمرار + توثيق الاعتماد |

---

## 27) خارطة تنفيذ — Implementation Roadmap (Advisory)

### عربي
| المرحلة / Phase | المحتوى | الخطورة |
|---|---|---|
| P0 — نقطة تجميد | نسخة احتياطية قابلة للاستعادة + `prisma migrate resolve` لتوثيق البيلاين | حرجة |
| P1 — طبقة أمان | CHECKs (نقود/أوزان/ENUMs) بعد تنظيف القديم | متوسطة |
| P2 — التزامن | قفل فاتورة المورد عند الدفع | منخفضة |
| P3 — حراس الحذف | مستخدم بمبيعات / فرع بأعمال | منخفضة |
| P4 — التنظيف | جداول ميتة + camelCase + دقة موحّدة | متوسطة |
| P5 — مقياس (عند الحاجة) | فهارس جديدة + تجميع التكاليف | منخفضة |
| P6 — العمليات | PM2 + Nginx + TLS + backup مجدول ومختبر | منخفضة |

كل مرحلة مستقلة وقابلة للتراجع؛ تبدأ بـ P0 لأنها تفرّغ الطريق لكل التالي.

### English

| Phase | Content | Risk |
|---|---|---|
| P0 — Freeze | Tested backup + document the migration baseline via `migrate resolve` | Critical |
| P1 — Safety net | DB CHECKs (money/grams/enums) after cleaning legacy data | Medium |
| P2 — Concurrency | Lock supplier-invoice on payment | Low |
| P3 — Delete guards | User-with-sales / branch-with-records | Low |
| P4 — Cleanup | Dead tables + camelCase + unified precision | Medium |
| P5 — Scale (when needed) | New indexes + cumulative cost | Low |
| P6 — Ops | pm2 + Nginx + TLS + scheduled tested backups | Low |

Each phase is independent and reversible; start at P0 — it unblocks everything after it.

---

## Summary of Evidence / أدلة الفحص

- Live `information_schema` dumps: 30 tables, 40 FKs, 0 CHECKs, full column/index inventory.
- Orphan spot-checks: 0.
- `schema.prisma` (653 lines) fully read; matches live DB.
- 22 migration files listed; 3 flagged as stale-reference ghosts.
- Controllers/schemas/lib read for: sales, branches, scrap, silverops, suppliers (invoices + suppliers), expenses, reports, dashboard, auth, users, catalog, validate, authz, jwt, password, dateRange, silver, socket, prisma.
- Known prior-session fixes (not part of this audit): BULLION excluded from `moveSilver` sale paths, bullion avg-cost card, workshop 0g allowed, migration `20260904205847_bullion_purchase_cost` applied, `BullionCard` client-side totals, `ProfitPanel` BULLION category.

---

## Appendix A — Full FK map (40) with delete rules / ملحق أ — خريطة العلاقات الكاملة

| Table | Constraint | Column → Reference | On Delete |
|---|---|---|---|
| branch_bullions | branch_bullions_branch_id_fkey | branch_id → branches.id | CASCADE |
| branch_bullions | branch_bullions_bullion_type_id_fkey | bullion_type_id → bullion_types.id | SET NULL |
| bullion_lines | bullion_lines_bullion_type_id_fkey | bullion_type_id → bullion_types.id | SET NULL |
| bullion_lines | bullion_lines_sale_item_id_fkey | sale_item_id → sale_items.id | CASCADE |
| bullion_purchases | bullion_purchases_branch_id_fkey | branch_id → branches.id | CASCADE |
| bullion_purchases | bullion_purchases_bullion_type_id_fkey | bullion_type_id → bullion_types.id | SET NULL |
| bullion_purchases | bullion_purchases_user_id_fkey | user_id → users.id | SET NULL |
| categories | categories_type_id_fkey | type_id → item_types.id | RESTRICT |
| expenses | expenses_branch_id_fkey | branch_id → branches.id | CASCADE |
| expenses | expenses_user_id_fkey | user_id → users.id | SET NULL |
| payments | payments_branch_id_fkey | branch_id → branches.id | CASCADE |
| payments | payments_sale_id_fkey | sale_id → sales.id | CASCADE |
| payments | payments_scrap_delivery_id_fkey | scrap_delivery_id → scrap_deliveries.id | CASCADE |
| payments | payments_scrap_purchase_id_fkey | scrap_purchase_id → scrap_purchases.id | CASCADE |
| sale_items | sale_items_branch_id_fkey | branch_id → branches.id | CASCADE |
| sale_items | sale_items_category_id_fkey | category_id → categories.id | SET NULL |
| sale_items | sale_items_sale_id_fkey | sale_id → sales.id | CASCADE |
| sale_returns | sale_returns_sale_id_fkey | sale_id → sales.id | CASCADE |
| sales | sales_branch_id_fkey | branch_id → branches.id | CASCADE |
| sales | sales_cashier_id_fkey | cashier_id → users.id | **CASCADE** |
| scrap_deliveries | scrap_deliveries_branch_id_fkey | branch_id → branches.id | CASCADE |
| scrap_deliveries | scrap_deliveries_user_id_fkey | user_id → users.id | SET NULL |
| scrap_purchase_items | scrap_purchase_items_purchase_id_fkey | purchase_id → scrap_purchases.id | CASCADE |
| scrap_purchases | scrap_purchases_branch_id_fkey | branch_id → branches.id | CASCADE |
| scrap_purchases | scrap_purchases_user_id_fkey | user_id → users.id | SET NULL |
| silver_conversions | silver_conversions_branch_id_fkey | branch_id → branches.id | CASCADE |
| silver_movements | silver_movements_branch_id_fkey | branch_id → branches.id | CASCADE |
| silver_movements | silver_movements_user_id_fkey | user_id → users.id | SET NULL |
| silver_stocks | silver_stocks_branch_id_fkey | branch_id → branches.id | CASCADE |
| silver_transfer_lines | silver_transfer_lines_transfer_id_fkey | transfer_id → silver_transfers.id | CASCADE |
| silver_transfers | silver_transfers_from_branch_id_fkey | from_branch_id → branches.id | CASCADE |
| silver_transfers | silver_transfers_to_branch_id_fkey | to_branch_id → branches.id | CASCADE |
| supplier_invoice_advances | fk_sia_invoice | invoice_id → supplier_invoices.id | CASCADE |
| supplier_invoice_items | supplier_invoice_items_invoice_id_fkey | invoice_id → supplier_invoices.id | CASCADE |
| supplier_invoice_payments | supplier_invoice_payments_invoice_id_fkey | invoice_id → supplier_invoices.id | CASCADE |
| supplier_invoice_terms | supplier_invoice_terms_invoice_id_fkey | invoice_id → supplier_invoices.id | CASCADE |
| supplier_invoices | supplier_invoices_branch_id_fkey | branch_id → branches.id | CASCADE |
| supplier_invoices | supplier_invoices_supplier_id_fkey | supplier_id → suppliers.id | RESTRICT |
| suppliers | suppliers_branch_id_fkey | branch_id → branches.id | CASCADE |
| users | users_branch_id_fkey | branch_id → branches.id | SET NULL |

## Appendix B — Index inventory / ملحق ب — الفهرس الكامل

- UNIQUE/PK: `branches.name`, `item_types.name`, `item_types.slug`, `users.phone`, `categories(type_id,name)`, `silver_stocks(branch_id,type)`, `branch_bullions(branch_id,bullion_type_id,weight_per_bullion)`, `supplier_invoice_terms(invoice_id,method)`, `bullion_types.name`, `suppliers.phone`, `system_settings.key`, `bullion_lines.sale_item_id`.
- Non-unique composites: `sales(branch_id,status,sale_date)`, `sales(branch_id)`, `sale_items(sale_id,returned)`, `sale_items(sale_id)`, `silver_movements(branch_id,type,created_at)`, `silver_movements(reason,created_at)`, `expenses(branch_id,occurred_at)`, `expenses(branch_id)`, `payments(branch_id,created_at)` (+ per-doc FKs), `scrap_purchases(branch_id,created_at)`, `scrap_deliveries(branch_id,created_at)`, `silver_transfers(created_at)`, `silver_conversions(branch_id,created_at)`, `supplier_invoices(branch_id,created_at)`, `supplier_invoices(supplier_id)`, `supplier_invoice_payments(invoice_id,method)`, `supplier_invoice_advances(invoice_id)`, `supplier_invoice_items(invoice_id,silverType)`, `bullion_purchases(branch_id,purchased_at)`, `bullion_purchases(branch_id,bullion_type_id)`, plus auto FK indexes on all 40 FK columns.