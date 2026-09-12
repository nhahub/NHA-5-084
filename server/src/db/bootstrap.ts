import bcrypt from 'bcryptjs';
import { prisma, Role, SilverType, runStatement } from '../lib/prisma.js';

/**
 * الإقلاع الخالي من Prisma: إنشاء الجداول (idempotent) ثم بذر البيانات
 * الأساسية مرة واحدة فقط عند غياب الأدمن. يعمل في كل إقلاع — كل عملياته
 * CREATE TABLE IF NOT EXISTS / upserts — بلا أي اعتماد على أوامر خارجية.
 */

// ════════════════════════ مخطط الجداول (MySQL / InnoDB / utf8mb4) ════════════════════════
// الأعمدة النصية للـ enums تُخزَّن كـ VARCHAR — التوافق الكامل مع محرك البيانات المحلي.
const DDL = `
CREATE TABLE IF NOT EXISTS branches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  address VARCHAR(255) NULL,
  phone VARCHAR(30) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_branches_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'ADMIN',
  branch_id INT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  token_version INT NOT NULL DEFAULT 0,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_users_phone (phone),
  KEY idx_users_branch (branch_id),
  CONSTRAINT fk_users_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sessions (
  id VARCHAR(64) PRIMARY KEY,
  user_id INT NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at DATETIME(6) NOT NULL,
  last_used_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS suppliers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(30) NULL,
  address VARCHAR(255) NULL,
  branch_id INT NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_suppliers_phone (phone),
  KEY idx_suppliers_branch (branch_id),
  CONSTRAINT fk_suppliers_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS item_types (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  slug VARCHAR(50) NOT NULL,
  UNIQUE KEY uq_item_types_name (name),
  UNIQUE KEY uq_item_types_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  sold_by_weight TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_categories_type_name (type_id, name),
  KEY idx_categories_type (type_id),
  CONSTRAINT fk_categories_type FOREIGN KEY (type_id) REFERENCES item_types (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS silver_stocks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  type VARCHAR(20) NOT NULL,
  current_grams DECIMAL(14,4) NOT NULL DEFAULT 0,
  min_stock_grams DECIMAL(14,4) NOT NULL DEFAULT 100,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_silver_stocks_branch_type (branch_id, type),
  CONSTRAINT fk_silver_stocks_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS silver_movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  type VARCHAR(20) NOT NULL,
  delta_grams DECIMAL(14,4) NOT NULL,
  reason VARCHAR(30) NOT NULL,
  doc_type VARCHAR(30) NULL,
  doc_id INT NULL,
  user_id INT NULL,
  note VARCHAR(255) NULL,
  price_per_gram DECIMAL(14,2) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_silver_movements_branch_type (branch_id, type, created_at),
  KEY idx_silver_movements_reason (reason, created_at),
  CONSTRAINT fk_silver_movements_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_silver_movements_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  cashier_id INT NOT NULL,
  sale_date DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  total_amount DECIMAL(14,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
  note VARCHAR(255) NULL,
  deposit_amount DECIMAL(14,2) NULL,
  completed_at DATETIME(6) NULL,
  completed_by INT NULL,
  customer_name VARCHAR(100) NULL,
  customer_phone VARCHAR(30) NULL,
  reservation_note VARCHAR(255) NULL,
  was_reserved TINYINT(1) NOT NULL DEFAULT 0,
  edit_reason VARCHAR(255) NULL,
  edited_at DATETIME(6) NULL,
  edited_by INT NULL,
  KEY idx_sales_branch (branch_id),
  KEY idx_sales_branch_status (branch_id, status, sale_date),
  CONSTRAINT fk_sales_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_sales_cashier FOREIGN KEY (cashier_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sale_returns (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_id INT NOT NULL,
  reason VARCHAR(255) NOT NULL,
  returned_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  KEY idx_sale_returns_sale (sale_id),
  CONSTRAINT fk_sale_returns_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sale_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_id INT NOT NULL,
  branch_id INT NOT NULL,
  category_id INT NULL,
  item_name VARCHAR(100) NOT NULL,
  item_type VARCHAR(20) NULL,
  quantity INT NOT NULL,
  carat DECIMAL(7,2) NULL,
  weight_grams DECIMAL(14,4) NULL,
  original_grams DECIMAL(14,4) NULL,
  cost_per_gram DECIMAL(14,2) NOT NULL DEFAULT 0,
  cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  profit DECIMAL(14,2) NOT NULL DEFAULT 0,
  workshop_share DECIMAL(14,2) NULL,
  unit_price DECIMAL(14,2) NOT NULL,
  total DECIMAL(14,2) NOT NULL,
  returned TINYINT(1) NOT NULL DEFAULT 0,
  KEY idx_sale_items_sale (sale_id),
  KEY idx_sale_items_sale_returned (sale_id, returned),
  CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE CASCADE,
  CONSTRAINT fk_sale_items_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_sale_items_category FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bullion_types (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_bullion_types_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bullion_lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sale_item_id INT NOT NULL,
  bullion_type_id INT NULL,
  weight_per_bullion DECIMAL(14,4) NOT NULL,
  count INT NOT NULL,
  original_grams DECIMAL(14,4) NOT NULL,
  refined_grams DECIMAL(14,4) NOT NULL,
  UNIQUE KEY uq_bullion_lines_sale_item (sale_item_id),
  KEY idx_bullion_lines_type (bullion_type_id),
  CONSTRAINT fk_bullion_lines_sale_item FOREIGN KEY (sale_item_id) REFERENCES sale_items (id) ON DELETE CASCADE,
  CONSTRAINT fk_bullion_lines_type FOREIGN KEY (bullion_type_id) REFERENCES bullion_types (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  user_id INT NULL,
  type VARCHAR(20) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  note VARCHAR(255) NULL,
  occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_expenses_branch (branch_id),
  KEY idx_expenses_branch_occurred (branch_id, occurred_at),
  CONSTRAINT fk_expenses_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_expenses_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS scrap_purchases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  user_id INT NULL,
  total DECIMAL(14,2) NOT NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_scrap_purchases_branch (branch_id, created_at),
  CONSTRAINT fk_scrap_purchases_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_scrap_purchases_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS scrap_purchase_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  purchase_id INT NOT NULL,
  name VARCHAR(100) NULL,
  raw_weight_grams DECIMAL(14,4) NOT NULL,
  carat DECIMAL(7,2) NOT NULL,
  refined_weight_grams DECIMAL(14,4) NOT NULL,
  price_per_gram DECIMAL(14,2) NOT NULL,
  price DECIMAL(14,2) NOT NULL,
  KEY idx_scrap_items_purchase (purchase_id),
  CONSTRAINT fk_scrap_items_purchase FOREIGN KEY (purchase_id) REFERENCES scrap_purchases (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS scrap_deliveries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  user_id INT NULL,
  source_type VARCHAR(20) NOT NULL,
  weight_grams DECIMAL(14,4) NOT NULL,
  price_per_gram DECIMAL(14,2) NOT NULL,
  total DECIMAL(14,2) NOT NULL,
  avg_cost_per_gram DECIMAL(14,2) NOT NULL,
  cost_total DECIMAL(14,2) NOT NULL,
  profit DECIMAL(14,2) NOT NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_scrap_deliveries_branch (branch_id, created_at),
  CONSTRAINT fk_scrap_deliveries_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_scrap_deliveries_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  doc_type VARCHAR(30) NOT NULL,
  sale_id INT NULL,
  scrap_purchase_id INT NULL,
  scrap_delivery_id INT NULL,
  method VARCHAR(20) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_payments_branch_created (branch_id, created_at),
  KEY idx_payments_sale (sale_id),
  KEY idx_payments_purchase (scrap_purchase_id),
  KEY idx_payments_delivery (scrap_delivery_id),
  CONSTRAINT fk_payments_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_purchase FOREIGN KEY (scrap_purchase_id) REFERENCES scrap_purchases (id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_delivery FOREIGN KEY (scrap_delivery_id) REFERENCES scrap_deliveries (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS supplier_invoices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  supplier_id INT NOT NULL,
  branch_id INT NOT NULL,
  note VARCHAR(255) NULL,
  advance_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_supplier_invoices_supplier (supplier_id),
  KEY idx_supplier_invoices_branch (branch_id, created_at),
  CONSTRAINT fk_supplier_invoices_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers (id) ON DELETE RESTRICT,
  CONSTRAINT fk_supplier_invoices_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS supplier_invoice_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT NOT NULL,
  silver_type VARCHAR(20) NOT NULL,
  weight_grams DECIMAL(14,4) NOT NULL,
  price_per_gram DECIMAL(14,2) NOT NULL,
  price DECIMAL(14,2) NOT NULL,
  KEY idx_sinv_items_invoice_type (invoice_id, silver_type),
  CONSTRAINT fk_sinv_items_invoice FOREIGN KEY (invoice_id) REFERENCES supplier_invoices (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS supplier_invoice_terms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT NOT NULL,
  method VARCHAR(20) NOT NULL,
  amount DECIMAL(14,4) NOT NULL,
  UNIQUE KEY uq_sinv_terms_invoice_method (invoice_id, method),
  KEY idx_sinv_terms_invoice (invoice_id),
  CONSTRAINT fk_sinv_terms_invoice FOREIGN KEY (invoice_id) REFERENCES supplier_invoices (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS supplier_invoice_payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT NOT NULL,
  method VARCHAR(20) NOT NULL,
  amount DECIMAL(14,4) NOT NULL,
  silver_type VARCHAR(20) NULL,
  usd_rate DECIMAL(14,4) NULL,
  silver_price_per_gram DECIMAL(14,4) NULL,
  egp_value DECIMAL(14,2) NOT NULL,
  is_advance TINYINT(1) NOT NULL DEFAULT 0,
  remaining_before TEXT NULL,
  remaining_after TEXT NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_sinv_payments_invoice_method (invoice_id, method),
  CONSTRAINT fk_sinv_payments_invoice FOREIGN KEY (invoice_id) REFERENCES supplier_invoices (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS supplier_invoice_advances (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT NOT NULL,
  method VARCHAR(20) NOT NULL,
  amount DECIMAL(14,4) NOT NULL,
  silver_type VARCHAR(20) NULL,
  usd_rate DECIMAL(14,4) NULL,
  silver_price_per_gram DECIMAL(14,4) NULL,
  egp_value DECIMAL(14,2) NOT NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_sinv_advances_invoice (invoice_id),
  CONSTRAINT fk_sinv_advances_invoice FOREIGN KEY (invoice_id) REFERENCES supplier_invoices (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bullion_purchases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  bullion_type_id INT NULL,
  weight_per_bullion DECIMAL(14,4) NOT NULL,
  count INT NOT NULL,
  original_grams DECIMAL(14,4) NOT NULL,
  cost_per_gram DECIMAL(14,2) NOT NULL,
  purchased_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  user_id INT NULL,
  KEY idx_bullion_purchases_branch (branch_id, purchased_at),
  KEY idx_bullion_purchases_branch_type (branch_id, bullion_type_id),
  CONSTRAINT fk_bullion_purchases_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_bullion_purchases_type FOREIGN KEY (bullion_type_id) REFERENCES bullion_types (id) ON DELETE SET NULL,
  CONSTRAINT fk_bullion_purchases_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS branch_bullions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  bullion_type_id INT NULL,
  weight_per_bullion DECIMAL(14,4) NOT NULL,
  count INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_branch_bullions (branch_id, bullion_type_id, weight_per_bullion),
  KEY idx_branch_bullions_branch (branch_id),
  CONSTRAINT fk_branch_bullions_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_branch_bullions_type FOREIGN KEY (bullion_type_id) REFERENCES bullion_types (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS silver_transfers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  from_branch_id INT NOT NULL,
  to_branch_id INT NOT NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_silver_transfers_created (created_at),
  CONSTRAINT fk_silver_transfers_from FOREIGN KEY (from_branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_silver_transfers_to FOREIGN KEY (to_branch_id) REFERENCES branches (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS silver_transfer_lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  transfer_id INT NOT NULL,
  type VARCHAR(20) NOT NULL,
  grams DECIMAL(14,4) NOT NULL,
  KEY idx_silver_transfer_lines_transfer (transfer_id),
  CONSTRAINT fk_silver_transfer_lines_transfer FOREIGN KEY (transfer_id) REFERENCES silver_transfers (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS silver_conversions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  grams_in DECIMAL(14,4) NOT NULL,
  to_type VARCHAR(20) NOT NULL,
  price_per_gram_source DECIMAL(14,2) NOT NULL,
  price_per_gram_target DECIMAL(14,2) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_silver_conversions_branch (branch_id, created_at),
  CONSTRAINT fk_silver_conversions_branch FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  actor_id INT NULL,
  actor_name VARCHAR(100) NULL,
  action VARCHAR(50) NOT NULL,
  entity VARCHAR(50) NULL,
  entity_id INT NULL,
  detail JSON NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_audit_action_created (action, created_at),
  KEY idx_audit_actor_created (actor_id, created_at),
  KEY idx_audit_entity (entity, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`;

export async function ensureSchema(): Promise<void> {
  const statements = DDL.split(';').map((s) => s.trim()).filter((s) => s.length > 0);
  for (const stmt of statements) {
    await runStatement(stmt);
  }
  console.log(`🗄️  تم التحقق من الجداول (${statements.length})`);
}

// ════════════════════════ البيانات الأساسية ════════════════════════

const branchesData = [
  { name: 'مول الهانوفيل', address: 'حي النسيم، الرياض', phone: '0112223344' },
  { name: 'مول العجمي', address: 'العجمي، الإسكندرية', phone: '033445566' },
  { name: 'العاشر', address: 'العاشر من رمضان', phone: '015112233' },
  { name: 'فرع الهايبر', address: 'هايبر وان، الشيخ زايد', phone: '022223344' },
  { name: 'وسط البلد', address: 'وسط البلد، القاهرة', phone: '022334455' },
];

export const SILVER_TYPES = [SilverType.MEN, SilverType.WOMEN, SilverType.SCRAP, SilverType.BULLION];
export const MIN_STOCK: Record<string, number> = {
  [SilverType.MEN]: 1000,
  [SilverType.WOMEN]: 1000,
  [SilverType.SCRAP]: 500,
  [SilverType.BULLION]: 200,
};

const itemTypesData = [
  { name: 'رجالي', slug: 'men' },
  { name: 'حريمي', slug: 'women' },
  { name: 'أعمال ورشة', slug: 'workshop' },
];

const categoriesBySlug: Record<string, Array<{ name: string; soldByWeight: boolean }>> = {
  men: [
    { name: 'سلاسل', soldByWeight: true },
    { name: 'خواتم', soldByWeight: true },
    { name: 'دبل', soldByWeight: true },
    { name: 'اساور', soldByWeight: true },
    { name: 'انسيالات', soldByWeight: true },
    { name: 'دلايات', soldByWeight: true },
  ],
  women: [
    { name: 'سلاسل', soldByWeight: true },
    { name: 'خواتم', soldByWeight: true },
    { name: 'دبل', soldByWeight: true },
    { name: 'اساور', soldByWeight: true },
    { name: 'انسيالات', soldByWeight: true },
    { name: 'دلايات', soldByWeight: true },
    { name: 'حلقان', soldByWeight: true },
    { name: 'توينز', soldByWeight: false },
    { name: 'بيرسنج', soldByWeight: false },
    { name: 'خلخال', soldByWeight: true },
  ],
  workshop: [
    { name: 'تضييق / توسيع', soldByWeight: false },
    { name: 'حفر ليزر', soldByWeight: false },
    { name: 'لحام', soldByWeight: false },
    { name: 'تركيب فص', soldByWeight: false },
    { name: 'شغل عمولة', soldByWeight: false },
  ],
};

const bullionsData = [
  { name: 'مصنع الصفا', weightPerBullion: 50, count: 10 },
  { name: 'دار الفضة', weightPerBullion: 31.1, count: 20 },
];

const suppliersSeed = [
  { name: 'محمد حسين', phone: '01011112222', address: 'القاهرة، مصر' },
  { name: 'أحمد علي', phone: '01022223333', address: 'الإسكندرية، مصر' },
  { name: 'محمود سعيد', phone: '01033334444', address: 'الجيزة، مصر' },
  { name: 'خالد محمود', phone: '01044445555', address: 'الرياض، السعودية' },
  { name: 'علي حسن', phone: '01055556666', address: 'جدة، السعودية' },
];

const adminPhone = process.env.ADMIN_PHONE ?? '01294987710';
const adminPassword = process.env.ADMIN_INITIAL_PASSWORD ?? 'Admin@123';
const isProduction = process.env.NODE_ENV === 'production';

async function seed(): Promise<void> {
  console.log('🌱 بذر البيانات الأساسية...');

  const branchMap: Record<string, number> = {};
  for (const b of branchesData) {
    const created = await prisma.branch.upsert({ where: { name: b.name }, update: b, create: b });
    branchMap[b.name] = created.id;
  }

  for (const branchId of Object.values(branchMap)) {
    await prisma.silverStock.createMany({
      data: SILVER_TYPES.map((type) => ({
        branchId, type, currentGrams: 0, minStockGrams: MIN_STOCK[type],
      })),
      skipDuplicates: true,
    });
  }

  const mainBranchId = branchMap['مول الهانوفيل'];
  for (const bl of bullionsData) {
    const bt = await prisma.bullionType.upsert({ where: { name: bl.name }, update: {}, create: { name: bl.name } });
    await prisma.branchBullion.upsert({
      where: { branchId_bullionTypeId_weightPerBullion: { branchId: mainBranchId, bullionTypeId: bt.id, weightPerBullion: bl.weightPerBullion } },
      update: { count: bl.count },
      create: { branchId: mainBranchId, bullionTypeId: bt.id, weightPerBullion: bl.weightPerBullion, count: bl.count },
    });
  }

  const typeMap: Record<string, number> = {};
  for (const t of itemTypesData) {
    const created = await prisma.itemType.upsert({ where: { slug: t.slug }, update: { name: t.name }, create: t });
    typeMap[t.slug] = created.id;
  }
  for (const [slug, cats] of Object.entries(categoriesBySlug)) {
    for (const c of cats) {
      await prisma.category.upsert({
        where: { typeId_name: { typeId: typeMap[slug], name: c.name } },
        update: { soldByWeight: c.soldByWeight },
        create: { name: c.name, typeId: typeMap[slug], soldByWeight: c.soldByWeight },
      });
    }
  }

  for (const s of suppliersSeed) {
    await prisma.supplier.upsert({
      where: { phone: s.phone },
      update: { name: s.name, address: s.address, branchId: mainBranchId },
      create: { ...s, branchId: mainBranchId },
    });
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);
  await prisma.user.upsert({
    where: { phone: adminPhone },
    update: { name: 'مدير النظام', role: Role.ADMIN, branchId: mainBranchId },
    create: { phone: adminPhone, passwordHash, name: 'مدير النظام', role: Role.ADMIN, branchId: mainBranchId },
  });

  if (!isProduction) {
    const liveAdmins = [
      { phone: '01060000001', name: 'أدمن مباشر 1' },
      { phone: '01060000002', name: 'أدمن مباشر 2' },
    ];
    for (const a of liveAdmins) {
      await prisma.user.upsert({
        where: { phone: a.phone },
        update: { passwordHash, name: a.name, role: Role.ADMIN, branchId: mainBranchId, isActive: true },
        create: { phone: a.phone, passwordHash, name: a.name, role: Role.ADMIN, branchId: mainBranchId },
      });
    }
    for (const [name, bid] of Object.entries(branchMap)) {
      if (bid === mainBranchId) continue;
      const phone = `01100000${bid.toString().padStart(2, '0')}`;
      const pwHash = await bcrypt.hash('Cashier@123', 12);
      await prisma.user.upsert({
        where: { phone },
        update: { passwordHash: pwHash, name: `كاشير ${name}`, role: Role.CASHIER, branchId: bid },
        create: { phone, passwordHash: pwHash, name: `كاشير ${name}`, role: Role.CASHIER, branchId: bid },
      });
    }
  }

  if (isProduction) {
    console.log(`  admin: ${adminPhone} (كلمة المرور من ADMIN_INITIAL_PASSWORD)`);
    console.log(`  (إنتاج) تم تخطي حسابات الأدمن الإضافية والكاشير الافتراضية`);
  } else {
    console.log(`  admin: ${adminPhone} / ${adminPassword}`);
  }
  console.log('✅ Seed complete');
}

/**
 * بذر "البداية النظيفة": ينشئ الأدمن + أنواع الأصناف الأساسية (رجالي/حريمي/ورشة) فقط،
 * دون أي فروع أو أصناف أو موردين أو أرصدة فضة — يُبنى كل شيء من الواجهة لاحقًا.
 */
async function seedMinimal(): Promise<void> {
  const typeMap: Record<string, number> = {};
  for (const t of itemTypesData) {
    const created = await prisma.itemType.upsert({ where: { slug: t.slug }, update: { name: t.name }, create: t });
    typeMap[t.slug] = created.id;
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);
  await prisma.user.upsert({
    where: { phone: adminPhone },
    update: { name: 'مدير النظام', role: Role.ADMIN, branchId: null },
    create: { phone: adminPhone, passwordHash, name: 'مدير النظام', role: Role.ADMIN, branchId: null },
  });

  console.log(`  أنواع الأصناف: ${itemTypesData.map((t) => t.name).join('، ')}`);
  console.log(`  admin: ${adminPhone} (كلمة المرور من ADMIN_INITIAL_PASSWORD)`);
  console.log('  لا فروع/أصناف/موردين/أرصدة — تُبنى من الواجهة بعد الدخول');
  console.log('✅ Minimal seed complete');
}

/** تهيئة قاعدة البيانات عند إقلاع الخادم — تدعم إعادة التشغيل */
export async function initDb(): Promise<void> {
  // وضع "البداية النظيفة": فرض صريح يمسح كل الجداول ويبذر الأدمن + أنواع الأصناف فقط.
  // يعمل في الإنتاج، لكن يجب حذف المتغير بعد أول إقلاع وإلا يتكرر المسح في كل تشغيل.
  const minimalReset = ['1', 'true', 'yes', 'on'].includes(
    String(process.env.RESET_SCHEMA_MINIMAL ?? '').toLowerCase(),
  );
  if (minimalReset) {
    console.warn('🧨 RESET_SCHEMA_MINIMAL=1 — سيتم حذف جميع الجداول وإعادة بنائها (كل بيانات قاعدة البيانات ستُفقد).');
    console.warn('   ⚠️ مهم جدًا: احذف المتغير بعد أول إقلاع — وإلا سيتكرر المسح في كل تشغيل (يُعاد البذر من الصفر).');
    await resetDb();
    await ensureSchema();
    await seedMinimal();
    return;
  }

  const wantReset = ['1', 'true', 'yes', 'on'].includes(String(process.env.RESET_SCHEMA ?? '').toLowerCase());
  if (wantReset) {
    // حماية الإنتاج: RESET_SCHEMA يمسح كل البيانات — يُتجاهل في الإنتاج إلا مع تأكيد صريح
    const isProduction = process.env.NODE_ENV === 'production';
    const forced = ['1', 'true', 'yes', 'on'].includes(String(process.env.RESET_SCHEMA_FORCE ?? '').toLowerCase());
    if (isProduction && !forced) {
      console.warn(
        '⛔ RESET_SCHEMA=1 في وضع الإنتاج — تم تجاهله لحماية بياناتك (لن تُحذف الجداول).',
      );
      console.warn('   لفرض إعادة البناء يدويًا: اضبط RESET_SCHEMA_FORCE=1 مع RESET_SCHEMA=1 ثم أعد التشغيل.');
    } else {
      console.warn('⚠️ RESET_SCHEMA=1 — سيتم حذف جميع الجداول وإعادة بنائها (كل بيانات قاعدة البيانات ستُفقد)');
      await resetDb();
    }
  }
  await ensureSchema();
  const adminCount = await prisma.user.count({ where: { role: Role.ADMIN } });
  if (adminCount > 0) {
    console.log('✅ يوجد أدمن — تخطي البذر');
  } else {
    await seed();
  }

  // الإنتاج: مهما كان وضع الأدمن (موجود/البذر لم يجرِ/الباسورد اتغير من الواجهة)، نضمن أن
  // باسورد الأدمن الرئيسي يساوي ADMIN_INITIAL_PASSWORD في كل إقلاع — الباسورد الفعلي
  // الوحيد المعتمد من الأدمن موجود دائمًا في متغيرات البيئة. لو الأدمن غير موجود يُنشأ.
  if (isProduction) {
    const adminHash = await bcrypt.hash(adminPassword, 12);
    const mainBranch = await prisma.branch.findFirst({
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    await prisma.user.upsert({
      where: { phone: adminPhone },
      update: {
        passwordHash: adminHash,
        name: 'مدير النظام',
        role: Role.ADMIN,
        isActive: true,
        ...(mainBranch ? { branchId: mainBranch.id } : {}),
      },
      create: {
        phone: adminPhone,
        passwordHash: adminHash,
        name: 'مدير النظام',
        role: Role.ADMIN,
        isActive: true,
        ...(mainBranch ? { branchId: mainBranch.id } : {}),
      },
    });
    console.log(`🔑 تم ضبط باسورد الأدمن الرئيسي (${adminPhone}) من ADMIN_INITIAL_PASSWORD`);
  }
}

// يُحذف كل جداول التطبيق (حتى القديمة/المنفصلة مثل ابنة Prisma السابقة) ثم تُعاد بناؤها
// عبر DDL أدناه — يُستخدم مرة واحدة بعد الرفع لإصلاح أي انحراف في أعمدة المخطط القديم.
async function resetDb(): Promise<void> {
  const tables = [...DDL.matchAll(/CREATE TABLE IF NOT EXISTS `?([A-Za-z0-9_]+)`?/g)].map((m) => m[1]);
  if (tables.length === 0) throw new Error('resetDb: لم تُستخرج أسماء الجداول من DDL');
  await runStatement('SET FOREIGN_KEY_CHECKS=0');
  try {
    await runStatement(`DROP TABLE IF EXISTS ${tables.join(', ')}`);
  } finally {
    await runStatement('SET FOREIGN_KEY_CHECKS=1');
  }
  console.log(`🧹 تم حذف الجداول (${tables.length}) — سيُعاد بناء المخطط النظيف`);
}