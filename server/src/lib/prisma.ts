import mysql, { type Pool, type PoolConnection } from 'mysql2/promise';

// ════════════════════════════════════════════════════════════════
// محرك بيانات محلي يحل محل Prisma Client بالكامل (raw MySQL عبر mysql2)
// يعيد نفس شكل الواجهة المتوقعة من @prisma/client حتى لا تتغير أي
// كنترولر/خدمة: prisma.<model>.<findMany|findUnique|create|update|...>,
// $transaction (كولباك/صفيف)، groupBy/aggregate، include/select التعاقدية،
// Decimal بسلوك Prisma (toNumber/json كسترنغ)، وهي العلاقات في where (EXISTS).
// ════════════════════════════════════════════════════════════════

export class Decimal {
  private readonly v: number;
  constructor(value: number | string | Decimal) {
    this.v = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : value.v;
  }
  toNumber(): number {
    return this.v;
  }
  valueOf(): number {
    return this.v;
  }
  toString(): string {
    return String(this.v);
  }
  toJSON(): string {
    return String(this.v);
  }
  lessThan(o: Decimal | number): boolean {
    return this.v < (o instanceof Decimal ? o.v : o);
  }
  lessThanOrEqualTo(o: Decimal | number): boolean {
    return this.v <= (o instanceof Decimal ? o.v : o);
  }
  greaterThan(o: Decimal | number): boolean {
    return this.v > (o instanceof Decimal ? o.v : o);
  }
  greaterThanOrEqualTo(o: Decimal | number): boolean {
    return this.v >= (o instanceof Decimal ? o.v : o);
  }
  equals(o: Decimal | number): boolean {
    return this.v === (o instanceof Decimal ? o.v : o);
  }
  plus(o: Decimal | number): Decimal {
    return new Decimal(this.v + (o instanceof Decimal ? o.v : o));
  }
  minus(o: Decimal | number): Decimal {
    return new Decimal(this.v - (o instanceof Decimal ? o.v : o));
  }
  times(o: Decimal | number): Decimal {
    return new Decimal(this.v * (o instanceof Decimal ? o.v : o));
  }
  div(o: Decimal | number): Decimal {
    return new Decimal(this.v / (o instanceof Decimal ? o.v : o));
  }
  isZero(): boolean {
    return this.v === 0;
  }
  isNegative(): boolean {
    return this.v < 0;
  }
  neg(): Decimal {
    return new Decimal(-this.v);
  }
  abs(): Decimal {
    return new Decimal(Math.abs(this.v));
  }
}

export const Role = { ADMIN: 'ADMIN', CASHIER: 'CASHIER', BRANCH_MANAGER: 'BRANCH_MANAGER', SUPPLIER: 'SUPPLIER' } as const;
export type Role = (typeof Role)[keyof typeof Role];

export const PaymentMethod = { CASH: 'CASH', CARD: 'CARD', WALLET: 'WALLET', TRANSFER: 'TRANSFER' } as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const ExpenseType = { RENT: 'RENT', ELECTRICITY: 'ELECTRICITY', WATER: 'WATER', CLEANING: 'CLEANING', POLISHING: 'POLISHING', DAILY: 'DAILY', OTHER: 'OTHER', GOAL: 'GOAL' } as const;
export type ExpenseType = (typeof ExpenseType)[keyof typeof ExpenseType];

export const SilverType = { MEN: 'MEN', WOMEN: 'WOMEN', SCRAP: 'SCRAP', BULLION: 'BULLION' } as const;
export type SilverType = (typeof SilverType)[keyof typeof SilverType];

export const SaleStatus = { RESERVED: 'RESERVED', COMPLETED: 'COMPLETED', RETURNED: 'RETURNED' } as const;
export type SaleStatus = (typeof SaleStatus)[keyof typeof SaleStatus];

export const MovementReason = {
  SALE: 'SALE', SALE_RETURN: 'SALE_RETURN', SCRAP_IN: 'SCRAP_IN', DELIVERY_OUT: 'DELIVERY_OUT',
  SUPPLIER_INVOICE_IN: 'SUPPLIER_INVOICE_IN', SUPPLIER_PAYMENT_OUT: 'SUPPLIER_PAYMENT_OUT',
  TRANSFER_IN: 'TRANSFER_IN', TRANSFER_OUT: 'TRANSFER_OUT', CONVERSION_IN: 'CONVERSION_IN',
  CONVERSION_OUT: 'CONVERSION_OUT', MANUAL: 'MANUAL', ALLOCATE: 'ALLOCATE',
} as const;
export type MovementReason = (typeof MovementReason)[keyof typeof MovementReason];

export const DocType = { SALE: 'SALE', SCRAP_PURCHASE: 'SCRAP_PURCHASE', SCRAP_DELIVERY: 'SCRAP_DELIVERY' } as const;
export type DocType = (typeof DocType)[keyof typeof DocType];

export const SupplierPayMethod = { EGP: 'EGP', USD: 'USD', SILVER: 'SILVER' } as const;
export type SupplierPayMethod = (typeof SupplierPayMethod)[keyof typeof SupplierPayMethod];

// نماذج صفوف مستخدمة كأنواع في مكان ما
export interface User {
  id: number;
  name: string;
  phone: string;
  passwordHash: string;
  role: string;
  branchId: number | null;
  isActive: boolean;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
  [key: string]: any;
}
export interface Category {
  id: number;
  typeId: number;
  name: string;
  soldByWeight: boolean;
  type?: ItemType | null;
  [key: string]: any;
}
export interface ItemType {
  id: number;
  name: string;
  slug: string;
  categories?: Category[];
  [key: string]: any;
}

const PrismaDecimal = Decimal;
type PrismaDecimalType = Decimal;

export namespace Prisma {
  export const Decimal = PrismaDecimal;
  export type Decimal = PrismaDecimalType;
  export type InputJsonValue = any;
  export type TransactionClient = PrismaLike;
  export type DateTimeFilter = { equals?: any; in?: any[]; notIn?: any[]; lt?: any; lte?: any; gt?: any; gte?: any; not?: any };
  export type EnumExpenseTypeFilter = { equals?: string; in?: string[]; notIn?: string[]; not?: string };
  export type EnumMovementReasonFilter = { equals?: string; in?: string[]; notIn?: string[]; not?: string };
  export type SaleWhereInput = Record<string, any>;
  export type SaleReturnWhereInput = Record<string, any>;
  export type SaleInclude = Record<string, any>;
  export type SaleGetPayload<T = any> = T & any;
  export type ExpenseWhereInput = Record<string, any>;
  export type ExpenseInclude = Record<string, any>;
  export type SilverMovementWhereInput = Record<string, any>;
  export type SilverMovementInclude = Record<string, any>;
  export type SilverMovementGetPayload<T = any> = T & any;
  export type ScrapPurchaseWhereInput = Record<string, any>;
  export type ScrapPurchaseInclude = Record<string, any>;
  export type ScrapPurchaseGetPayload<T = any> = T & any;
  export type ScrapDeliveryWhereInput = Record<string, any>;
  export type ScrapDeliveryInclude = Record<string, any>;
  export type ScrapDeliveryGetPayload<T = any> = T & any;
  export type SupplierInvoiceWhereInput = Record<string, any>;
  export type SupplierInvoiceInclude = Record<string, any>;
  export type SupplierInvoiceGetPayload<T = any> = T & any;
  export type BranchWhereInput = Record<string, any>;
  export type BranchInclude = Record<string, any>;
  export type UserWhereInput = Record<string, any>;
  export type UserInclude = Record<string, any>;
  export type CategoryWhereInput = Record<string, any>;
  export type CategoryInclude = Record<string, any>;
  export type ItemTypeWhereInput = Record<string, any>;
  export type ItemTypeInclude = Record<string, any>;
  export type BullionTypeWhereInput = Record<string, any>;
  export type SupplierWhereInput = Record<string, any>;
  export type SupplierInclude = Record<string, any>;
  export type PaymentWhereInput = Record<string, any>;
  export type ScrapPurchaseItemWhereInput = Record<string, any>;
  export type SupplierInvoiceItemWhereInput = Record<string, any>;
  export type SilverStockWhereInput = Record<string, any>;
  export type SilverTransferWhereInput = Record<string, any>;
  export type GoalWhereInput = Record<string, any>;
  export type GoalInclude = Record<string, any>;
  export type GoalGetPayload<T = any> = T & any;
  export type GoalPaymentWhereInput = Record<string, any>;
  export type GoalPaymentInclude = Record<string, any>;
  export type GoalHistoryWhereInput = Record<string, any>;
  export type GoalTypeWhereInput = Record<string, any>;
  export type GoalTypeInclude = Record<string, any>;
}

// ════════════════════════ ميتاداتا المخطط ════════════════════════

interface FieldDef {
  c: string; // اسم العمود
  d?: 1; // decimal
  b?: 1; // boolean
  j?: 1; // json
}
interface RelDef {
  m: string; // اسم الـ model الطرف الآخر
  join: string; // علاقة الانضمام "child.col = parent.col"
}
interface ModelDef {
  table: string;
  pk: string;
  fields: Record<string, FieldDef>;
  unique: string[][]; // مفاتيح فريدة (توافقات camelCase)
  rel: Record<string, RelDef>;
}

const M: Record<string, ModelDef> = {
  branch: {
    table: 'branches', pk: 'id',
    fields: { id: { c: 'id' }, name: { c: 'name' }, address: { c: 'address' }, phone: { c: 'phone' }, branchOrder: { c: 'branch_order' }, createdAt: { c: 'created_at' }, updatedAt: { c: 'updated_at' } },
    unique: [['id'], ['name']],
    rel: {
      silverStocks: { m: 'silverStock', join: 'silver_stocks.branch_id = branches.id' },
      bullions: { m: 'branchBullion', join: 'branch_bullions.branch_id = branches.id' },
      users: { m: 'user', join: 'users.branch_id = branches.id' },
      sales: { m: 'sale', join: 'sales.branch_id = branches.id' },
      expenses: { m: 'expense', join: 'expenses.branch_id = branches.id' },
      scrapPurchases: { m: 'scrapPurchase', join: 'scrap_purchases.branch_id = branches.id' },
      scrapDeliveries: { m: 'scrapDelivery', join: 'scrap_deliveries.branch_id = branches.id' },
      categoryGrams: { m: 'silverCategoryGrams', join: 'silver_category_grams.branch_id = branches.id' },
      supplierInvoices: { m: 'supplierInvoice', join: 'supplier_invoices.branch_id = branches.id' },
      bullionPurchases: { m: 'bullionPurchase', join: 'bullion_purchases.branch_id = branches.id' },
      silverMovements: { m: 'silverMovement', join: 'silver_movements.branch_id = branches.id' },
      payments: { m: 'payment', join: 'payments.branch_id = branches.id' },
      conversions: { m: 'silverConversion', join: 'silver_conversions.branch_id = branches.id' },
      goals: { m: 'goal', join: 'branch_goals.branch_id = branches.id' },
    },
  },
  user: {
    table: 'users', pk: 'id',
    fields: { id: { c: 'id' }, name: { c: 'name' }, phone: { c: 'phone' }, passwordHash: { c: 'password_hash' }, role: { c: 'role' }, branchId: { c: 'branch_id' }, isActive: { c: 'is_active', b: 1 }, tokenVersion: { c: 'token_version' }, createdAt: { c: 'created_at' }, updatedAt: { c: 'updated_at' } },
    unique: [['id'], ['phone']],
    rel: {
      branch: { m: 'branch', join: 'branches.id = users.branch_id' },
      sessions: { m: 'session', join: 'sessions.user_id = users.id' },
      sales: { m: 'sale', join: 'sales.cashier_id = users.id' },
      movements: { m: 'silverMovement', join: 'silver_movements.user_id = users.id' },
      expenses: { m: 'expense', join: 'expenses.user_id = users.id' },
    },
  },
  session: {
    table: 'sessions', pk: 'id',
    fields: { id: { c: 'id' }, userId: { c: 'user_id' }, createdAt: { c: 'created_at' }, expiresAt: { c: 'expires_at' }, lastUsedAt: { c: 'last_used_at' } },
    unique: [['id']],
    rel: { user: { m: 'user', join: 'users.id = sessions.user_id' } },
  },
  supplier: {
    table: 'suppliers', pk: 'id',
    fields: { id: { c: 'id' }, name: { c: 'name' }, phone: { c: 'phone' }, address: { c: 'address' }, createdAt: { c: 'created_at' }, updatedAt: { c: 'updated_at' } },
    unique: [['id'], ['phone']],
    rel: {
      invoices: { m: 'supplierInvoice', join: 'supplier_invoices.supplier_id = suppliers.id' },
    },
  },
  itemType: {
    table: 'item_types', pk: 'id',
    fields: { id: { c: 'id' }, name: { c: 'name' }, slug: { c: 'slug' } },
    unique: [['id'], ['name'], ['slug']],
    rel: { categories: { m: 'category', join: 'categories.type_id = item_types.id' } },
  },
  category: {
    table: 'categories', pk: 'id',
    fields: { id: { c: 'id' }, typeId: { c: 'type_id' }, name: { c: 'name' }, soldByWeight: { c: 'sold_by_weight', b: 1 } },
    unique: [['id'], ['typeId', 'name']],
    rel: { type: { m: 'itemType', join: 'item_types.id = categories.type_id' } },
  },
  silverStock: {
    table: 'silver_stocks', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, type: { c: 'type' }, currentGrams: { c: 'current_grams', d: 1 }, avgPricePerGram: { c: 'avg_price_per_gram', d: 1 }, minStockGrams: { c: 'min_stock_grams', d: 1 }, createdAt: { c: 'created_at' }, updatedAt: { c: 'updated_at' } },
    unique: [['id'], ['branchId', 'type']],
    rel: { branch: { m: 'branch', join: 'branches.id = silver_stocks.branch_id' } },
  },
  silverCategoryGrams: {
    table: 'silver_category_grams', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, type: { c: 'type' }, categoryId: { c: 'category_id' }, currentGrams: { c: 'current_grams', d: 1 }, createdAt: { c: 'created_at' }, updatedAt: { c: 'updated_at' } },
    unique: [['id'], ['branchId', 'type', 'categoryId']],
    rel: {
      branch: { m: 'branch', join: 'branches.id = silver_category_grams.branch_id' },
      category: { m: 'category', join: 'categories.id = silver_category_grams.category_id' },
    },
  },
  silverCaratGrams: {
    table: 'silver_carat_grams', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, type: { c: 'type' }, carat: { c: 'carat', d: 1 }, categoryId: { c: 'category_id' }, currentGrams: { c: 'current_grams', d: 1 }, createdAt: { c: 'created_at' }, updatedAt: { c: 'updated_at' } },
    unique: [['id'], ['branchId', 'type', 'carat', 'categoryId']],
    rel: {
      branch: { m: 'branch', join: 'branches.id = silver_carat_grams.branch_id' },
      category: { m: 'category', join: 'categories.id = silver_carat_grams.category_id' },
    },
  },
  silverMovement: {
    table: 'silver_movements', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, type: { c: 'type' }, deltaGrams: { c: 'delta_grams', d: 1 }, carat: { c: 'carat', d: 1 }, categoryId: { c: 'category_id' }, refinedWeightGrams: { c: 'refined_weight_grams', d: 1 }, reason: { c: 'reason' }, docType: { c: 'doc_type' }, docId: { c: 'doc_id' }, userId: { c: 'user_id' }, note: { c: 'note' }, pricePerGram: { c: 'price_per_gram', d: 1 }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: { branch: { m: 'branch', join: 'branches.id = silver_movements.branch_id' }, user: { m: 'user', join: 'users.id = silver_movements.user_id' } },
  },
  sale: {
    table: 'sales', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, cashierId: { c: 'cashier_id' }, saleDate: { c: 'sale_date' }, totalAmount: { c: 'total_amount', d: 1 }, status: { c: 'status' }, note: { c: 'note' }, depositAmount: { c: 'deposit_amount', d: 1 }, completedAt: { c: 'completed_at' }, completedBy: { c: 'completed_by' }, customerName: { c: 'customer_name' }, customerPhone: { c: 'customer_phone' }, reservationNote: { c: 'reservation_note' }, wasReserved: { c: 'was_reserved', b: 1 }, editReason: { c: 'edit_reason' }, editedAt: { c: 'edited_at' }, editedBy: { c: 'edited_by' } },
    unique: [['id']],
    rel: {
      branch: { m: 'branch', join: 'branches.id = sales.branch_id' },
      cashier: { m: 'user', join: 'users.id = sales.cashier_id' },
      payments: { m: 'payment', join: 'payments.sale_id = sales.id' },
      saleReturns: { m: 'saleReturn', join: 'sale_returns.sale_id = sales.id' },
      saleItems: { m: 'saleItem', join: 'sale_items.sale_id = sales.id' },
    },
  },
  saleReturn: {
    table: 'sale_returns', pk: 'id',
    fields: { id: { c: 'id' }, saleId: { c: 'sale_id' }, reason: { c: 'reason' }, returnedAt: { c: 'returned_at' }, amount: { c: 'amount', d: 1 } },
    unique: [['id']],
    rel: { sale: { m: 'sale', join: 'sales.id = sale_returns.sale_id' } },
  },
  saleItem: {
    table: 'sale_items', pk: 'id',
    fields: { id: { c: 'id' }, saleId: { c: 'sale_id' }, branchId: { c: 'branch_id' }, categoryId: { c: 'category_id' }, itemName: { c: 'item_name' }, itemType: { c: 'item_type' }, quantity: { c: 'quantity' }, carat: { c: 'carat', d: 1 }, weightGrams: { c: 'weight_grams', d: 1 }, originalGrams: { c: 'original_grams', d: 1 }, costPerGram: { c: 'cost_per_gram', d: 1 }, cost: { c: 'cost', d: 1 }, profit: { c: 'profit', d: 1 }, workshopShare: { c: 'workshop_share', d: 1 }, unitPrice: { c: 'unit_price', d: 1 }, total: { c: 'total', d: 1 }, returned: { c: 'returned', b: 1 } },
    unique: [['id']],
    rel: {
      sale: { m: 'sale', join: 'sales.id = sale_items.sale_id' },
      branch: { m: 'branch', join: 'branches.id = sale_items.branch_id' },
      category: { m: 'category', join: 'categories.id = sale_items.category_id' },
      bullionLine: { m: 'bullionLine', join: 'bullion_lines.sale_item_id = sale_items.id' },
    },
  },
  bullionLine: {
    table: 'bullion_lines', pk: 'id',
    fields: { id: { c: 'id' }, saleItemId: { c: 'sale_item_id' }, bullionTypeId: { c: 'bullion_type_id' }, weightPerBullion: { c: 'weight_per_bullion', d: 1 }, count: { c: 'count' }, originalGrams: { c: 'original_grams', d: 1 }, refinedGrams: { c: 'refined_grams', d: 1 } },
    unique: [['id'], ['saleItemId']],
    rel: { bullionType: { m: 'bullionType', join: 'bullion_types.id = bullion_lines.bullion_type_id' } },
  },
  payment: {
    table: 'payments', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, docType: { c: 'doc_type' }, saleId: { c: 'sale_id' }, scrapPurchaseId: { c: 'scrap_purchase_id' }, scrapDeliveryId: { c: 'scrap_delivery_id' }, method: { c: 'method' }, amount: { c: 'amount', d: 1 }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: {
      branch: { m: 'branch', join: 'branches.id = payments.branch_id' },
      sale: { m: 'sale', join: 'sales.id = payments.sale_id' },
      scrapPurchase: { m: 'scrapPurchase', join: 'scrap_purchases.id = payments.scrap_purchase_id' },
      scrapDelivery: { m: 'scrapDelivery', join: 'scrap_deliveries.id = payments.scrap_delivery_id' },
    },
  },
  expense: {
    table: 'expenses', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, userId: { c: 'user_id' }, type: { c: 'type' }, amount: { c: 'amount', d: 1 }, note: { c: 'note' }, goalPaymentId: { c: 'goal_payment_id' }, goalName: { c: 'goal_name' }, occurredAt: { c: 'occurred_at' } },
    unique: [['id']],
    rel: { user: { m: 'user', join: 'users.id = expenses.user_id' }, branch: { m: 'branch', join: 'branches.id = expenses.branch_id' } },
  },
  goalType: {
    table: 'branch_goal_types', pk: 'id',
    fields: { id: { c: 'id' }, name: { c: 'name' }, createdAt: { c: 'created_at' } },
    unique: [['id'], ['name']],
    rel: {},
  },
  goal: {
    table: 'branch_goals', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, goalTypeId: { c: 'goal_type_id' }, name: { c: 'name' }, targetAmount: { c: 'target_amount', d: 1 }, isMonthly: { c: 'is_monthly', b: 1 }, dayOfMonth: { c: 'day_of_month' }, deadline: { c: 'deadline' }, cycleNo: { c: 'cycle_no' }, cycleStart: { c: 'cycle_start' }, cycleEnd: { c: 'cycle_end' }, status: { c: 'status' }, deadlineDoneAt: { c: 'deadline_done_at' }, createdAt: { c: 'created_at' }, updatedAt: { c: 'updated_at' } },
    unique: [['id']],
    rel: {
      branch: { m: 'branch', join: 'branches.id = branch_goals.branch_id' },
      goalType: { m: 'goalType', join: 'branch_goal_types.id = branch_goals.goal_type_id' },
      payments: { m: 'goalPayment', join: 'branch_goal_payments.goal_id = branch_goals.id' },
      history: { m: 'goalHistory', join: 'branch_goal_history.goal_id = branch_goals.id' },
    },
  },
  goalPayment: {
    table: 'branch_goal_payments', pk: 'id',
    fields: { id: { c: 'id' }, goalId: { c: 'goal_id' }, branchId: { c: 'branch_id' }, cycleNo: { c: 'cycle_no' }, amount: { c: 'amount', d: 1 }, note: { c: 'note' }, userId: { c: 'user_id' }, paidAt: { c: 'paid_at' }, isLate: { c: 'is_late', b: 1 }, lateDays: { c: 'late_days' } },
    unique: [['id']],
    rel: {
      goal: { m: 'goal', join: 'branch_goals.id = branch_goal_payments.goal_id' },
      branch: { m: 'branch', join: 'branches.id = branch_goal_payments.branch_id' },
      user: { m: 'user', join: 'users.id = branch_goal_payments.user_id' },
    },
  },
  goalHistory: {
    table: 'branch_goal_history', pk: 'id',
    fields: { id: { c: 'id' }, goalId: { c: 'goal_id' }, branchId: { c: 'branch_id' }, cycleNo: { c: 'cycle_no' }, goalName: { c: 'goal_name' }, startedAt: { c: 'started_at' }, completedAt: { c: 'completed_at' }, amount: { c: 'amount', d: 1 }, wasLate: { c: 'was_late', b: 1 }, lateDays: { c: 'late_days' }, createdAt: { c: 'created_at' } },
    unique: [['id'], ['goalId', 'cycleNo']],
    rel: {
      goal: { m: 'goal', join: 'branch_goals.id = branch_goal_history.goal_id' },
      branch: { m: 'branch', join: 'branches.id = branch_goal_history.branch_id' },
    },
  },
  scrapPurchase: {
    table: 'scrap_purchases', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, userId: { c: 'user_id' }, total: { c: 'total', d: 1 }, note: { c: 'note' }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: {
      branch: { m: 'branch', join: 'branches.id = scrap_purchases.branch_id' },
      user: { m: 'user', join: 'users.id = scrap_purchases.user_id' },
      items: { m: 'scrapPurchaseItem', join: 'scrap_purchase_items.purchase_id = scrap_purchases.id' },
      payments: { m: 'payment', join: 'payments.scrap_purchase_id = scrap_purchases.id' },
    },
  },
  scrapPurchaseItem: {
    table: 'scrap_purchase_items', pk: 'id',
    fields: { id: { c: 'id' }, purchaseId: { c: 'purchase_id' }, name: { c: 'name' }, rawWeightGrams: { c: 'raw_weight_grams', d: 1 }, carat: { c: 'carat', d: 1 }, categoryId: { c: 'category_id' }, refinedWeightGrams: { c: 'refined_weight_grams', d: 1 }, pricePerGram: { c: 'price_per_gram', d: 1 }, price: { c: 'price', d: 1 } },
    unique: [['id']],
    rel: { purchase: { m: 'scrapPurchase', join: 'scrap_purchases.id = scrap_purchase_items.purchase_id' } },
  },
  scrapDelivery: {
    table: 'scrap_deliveries', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, userId: { c: 'user_id' }, sourceType: { c: 'source_type' }, weightGrams: { c: 'weight_grams', d: 1 }, pricePerGram: { c: 'price_per_gram', d: 1 }, total: { c: 'total', d: 1 }, avgCostPerGram: { c: 'avg_cost_per_gram', d: 1 }, costTotal: { c: 'cost_total', d: 1 }, profit: { c: 'profit', d: 1 }, note: { c: 'note' }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: {
      branch: { m: 'branch', join: 'branches.id = scrap_deliveries.branch_id' },
      user: { m: 'user', join: 'users.id = scrap_deliveries.user_id' },
      payments: { m: 'payment', join: 'payments.scrap_delivery_id = scrap_deliveries.id' },
    },
  },
  supplierInvoice: {
    table: 'supplier_invoices', pk: 'id',
    fields: { id: { c: 'id' }, supplierId: { c: 'supplier_id' }, branchId: { c: 'branch_id' }, note: { c: 'note' }, advanceAmount: { c: 'advance_amount', d: 1 }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: {
      supplier: { m: 'supplier', join: 'suppliers.id = supplier_invoices.supplier_id' },
      branch: { m: 'branch', join: 'branches.id = supplier_invoices.branch_id' },
      items: { m: 'supplierInvoiceItem', join: 'supplier_invoice_items.invoice_id = supplier_invoices.id' },
      terms: { m: 'supplierInvoiceTerm', join: 'supplier_invoice_terms.invoice_id = supplier_invoices.id' },
      payments: { m: 'supplierInvoicePayment', join: 'supplier_invoice_payments.invoice_id = supplier_invoices.id' },
      advances: { m: 'supplierInvoiceAdvance', join: 'supplier_invoice_advances.invoice_id = supplier_invoices.id' },
    },
  },
  supplierInvoiceItem: {
    table: 'supplier_invoice_items', pk: 'id',
    fields: { id: { c: 'id' }, invoiceId: { c: 'invoice_id' }, silverType: { c: 'silver_type' }, weightGrams: { c: 'weight_grams', d: 1 }, carat: { c: 'carat', d: 1 }, categoryId: { c: 'category_id' }, refinedWeightGrams: { c: 'refined_weight_grams', d: 1 }, pricePerGram: { c: 'price_per_gram', d: 1 }, price: { c: 'price', d: 1 } },
    unique: [['id']],
    rel: { invoice: { m: 'supplierInvoice', join: 'supplier_invoices.id = supplier_invoice_items.invoice_id' } },
  },
  supplierInvoiceTerm: {
    table: 'supplier_invoice_terms', pk: 'id',
    fields: { id: { c: 'id' }, invoiceId: { c: 'invoice_id' }, method: { c: 'method' }, amount: { c: 'amount', d: 1 } },
    unique: [['id'], ['invoiceId', 'method']],
    rel: {},
  },
  supplierInvoicePayment: {
    table: 'supplier_invoice_payments', pk: 'id',
    fields: { id: { c: 'id' }, invoiceId: { c: 'invoice_id' }, method: { c: 'method' }, amount: { c: 'amount', d: 1 }, silverType: { c: 'silver_type' }, usdRate: { c: 'usd_rate', d: 1 }, silverPricePerGram: { c: 'silver_price_per_gram', d: 1 }, egpValue: { c: 'egp_value', d: 1 }, isAdvance: { c: 'is_advance', b: 1 }, remainingBefore: { c: 'remaining_before' }, remainingAfter: { c: 'remaining_after' }, note: { c: 'note' }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: {
      silverLines: { m: 'supplierInvoiceSilverLine', join: 'supplier_invoice_silver_lines.payment_id = supplier_invoice_payments.id' },
    },
  },
  supplierInvoiceAdvance: {
    table: 'supplier_invoice_advances', pk: 'id',
    fields: { id: { c: 'id' }, invoiceId: { c: 'invoice_id' }, method: { c: 'method' }, amount: { c: 'amount', d: 1 }, silverType: { c: 'silver_type' }, usdRate: { c: 'usd_rate', d: 1 }, silverPricePerGram: { c: 'silver_price_per_gram', d: 1 }, egpValue: { c: 'egp_value', d: 1 }, note: { c: 'note' }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: {
      silverLines: { m: 'supplierInvoiceSilverLine', join: 'supplier_invoice_silver_lines.advance_id = supplier_invoice_advances.id' },
    },
  },
  supplierInvoiceSilverLine: {
    table: 'supplier_invoice_silver_lines', pk: 'id',
    fields: { id: { c: 'id' }, paymentId: { c: 'payment_id' }, advanceId: { c: 'advance_id' }, silverType: { c: 'silver_type' }, categoryId: { c: 'category_id' }, carat: { c: 'carat', d: 1 }, weightGrams: { c: 'weight_grams', d: 1 }, refinedWeightGrams: { c: 'refined_weight_grams', d: 1 }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: {},
  },
  bullionType: {
    table: 'bullion_types', pk: 'id',
    fields: { id: { c: 'id' }, name: { c: 'name' }, createdAt: { c: 'created_at' }, updatedAt: { c: 'updated_at' } },
    unique: [['id'], ['name']],
    rel: {},
  },
  bullionPurchase: {
    table: 'bullion_purchases', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, bullionTypeId: { c: 'bullion_type_id' }, weightPerBullion: { c: 'weight_per_bullion', d: 1 }, count: { c: 'count' }, originalGrams: { c: 'original_grams', d: 1 }, costPerGram: { c: 'cost_per_gram', d: 1 }, purchasedAt: { c: 'purchased_at' }, userId: { c: 'user_id' } },
    unique: [['id']],
    rel: {},
  },
  branchBullion: {
    table: 'branch_bullions', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, bullionTypeId: { c: 'bullion_type_id' }, weightPerBullion: { c: 'weight_per_bullion', d: 1 }, count: { c: 'count' } },
    unique: [['id'], ['branchId', 'bullionTypeId', 'weightPerBullion']],
    rel: { bullionType: { m: 'bullionType', join: 'bullion_types.id = branch_bullions.bullion_type_id' }, branch: { m: 'branch', join: 'branches.id = branch_bullions.branch_id' } },
  },
  silverTransfer: {
    table: 'silver_transfers', pk: 'id',
    fields: { id: { c: 'id' }, fromBranchId: { c: 'from_branch_id' }, toBranchId: { c: 'to_branch_id' }, note: { c: 'note' }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: { lines: { m: 'silverTransferLine', join: 'silver_transfer_lines.transfer_id = silver_transfers.id' } },
  },
  silverTransferLine: {
    table: 'silver_transfer_lines', pk: 'id',
    fields: { id: { c: 'id' }, transferId: { c: 'transfer_id' }, type: { c: 'type' }, grams: { c: 'grams', d: 1 }, carat: { c: 'carat', d: 1 } },
    unique: [['id']],
    rel: {},
  },
  silverConversion: {
    table: 'silver_conversions', pk: 'id',
    fields: { id: { c: 'id' }, branchId: { c: 'branch_id' }, gramsIn: { c: 'grams_in', d: 1 }, toType: { c: 'to_type' }, carat: { c: 'carat', d: 1 }, pricePerGramSource: { c: 'price_per_gram_source', d: 1 }, pricePerGramTarget: { c: 'price_per_gram_target', d: 1 }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: { branch: { m: 'branch', join: 'branches.id = silver_conversions.branch_id' } },
  },
  auditLog: {
    table: 'audit_logs', pk: 'id',
    fields: { id: { c: 'id' }, actorId: { c: 'actor_id' }, actorName: { c: 'actor_name' }, action: { c: 'action' }, entity: { c: 'entity' }, entityId: { c: 'entity_id' }, detail: { c: 'detail', j: 1 }, ip: { c: 'ip' }, createdAt: { c: 'created_at' } },
    unique: [['id']],
    rel: {},
  },
};

// ════════════════════════ اتصال قاعدة البيانات ════════════════════════

function poolConfig() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL غير معرّف');
  const u = new URL(url);
  const qp = u.searchParams;
  return {
    host: u.hostname === 'localhost' ? '127.0.0.1' : u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, '').replace(/\/$/, ''),
    connectionLimit: Number(qp.get('connection_limit') ?? 10),
    connectTimeout: Number(qp.get('connect_timeout') ?? 10_000),
    charset: 'utf8mb4',
    decimalNumbers: false,
    supportBigNumbers: true,
    bigNumberStrings: false,
  };
}

const pool: Pool = mysql.createPool(poolConfig());

type Exec = (sql: string, params: any[]) => Promise<any[]>;

export const poolExec: Exec = async (sql, params) => {
  for (let attempt = 1; ; attempt++) {
    try {
      const [rows] = await pool.execute(sql, params);
      return rows as any[];
    } catch (e: any) {
      if ((e.code === 'ETIMEDOUT' || e.code === 'ECONNREFUSED') && !e.sql && attempt <= 3) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      throw e;
    }
  }
};

function connExec(conn: PoolConnection): Exec {
  return async (sql, params) => {
    const [rows] = await conn.execute(sql, params);
    return rows as any[];
  };
}

/** تنفيذ جملة DDL/مفتوحة غير مَعلمة (تُستخدم في تهيئة الجداول عند الإقلاع) */
export async function runStatement(sql: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    let c: PoolConnection;
    try {
      c = await pool.getConnection();
    } catch (e: any) {
      if ((e.code === 'ETIMEDOUT' || e.code === 'ECONNREFUSED') && attempt <= 3) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      throw e;
    }
    try {
      await c.query(sql);
      return;
    } finally {
      c.release();
    }
  }
}

// ════════════════════════ أدوات الاستعلام ════════════════════════

function ph(v: any): any {
  if (v instanceof Decimal) return v.toNumber();
  if (v === undefined) return null;
  return v;
}

function colOf(f: FieldDef) {
  return f.c;
}

function scalarValue(f: FieldDef | undefined, raw: any): any {
  if (raw === null || raw === undefined) return null;
  if (f?.d) return raw instanceof Decimal ? raw : new Decimal(raw);
  if (f?.b) return !!raw;
  if (f?.j) {
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    }
    return raw;
  }
  return raw;
}

/** بناء WHERE من شروط على شكل Prisma — يدعم حقولًا وعمليات وعلاقات توصيل (EXISTS) */
function buildWhere(model: ModelDef, where: any): { sql: string; params: any[] } {
  const clauses: string[] = [];
  const params: any[] = [];
  if (!where) return { sql: '', params };
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'OR' || key === 'AND') {
      const subs: { sql: string; params: any[] }[] = [];
      const items = Array.isArray(cond) ? cond : [];
      for (const item of items) {
        const w = buildWhere(model, item);
        if (w.sql) subs.push(w);
      }
      if (subs.length) {
        clauses.push(`(${subs.map((w) => `(${w.sql})`).join(key === 'OR' ? ' OR ' : ' AND ')})`);
        for (const w of subs) params.push(...w.params);
      }
      continue;
    }
    if (model.fields[key]) {
      const f = model.fields[key];
      const col = `${model.table}.${colOf(f)}`;
      const { sql: s, params: p } = scalarClause(col, cond);
      if (s) {
        clauses.push(s);
        params.push(...p);
      }
      continue;
    }
    if (model.rel[key]) {
      const r = model.rel[key];
      const child = M[r.m];
      const existsClause = (inner: string): string =>
        `EXISTS (SELECT 1 FROM ${child.table} WHERE ${r.join}${inner ? ` AND ${inner}` : ''})`;
      const cval = cond === null ? undefined : cond;
      const value: any = cval ?? {};
      if (typeof value !== 'object' || value === null) continue;
      if (value.some !== undefined || value.none !== undefined || value.every !== undefined) {
        const mode = value.some !== undefined ? 'some' : value.none !== undefined ? 'none' : 'every';
        const sub = value[mode] ?? {};
        const w = buildWhere(child, sub);
        if (mode === 'some') clauses.push(existsClause(w.sql ? w.sql : ''));
        else if (mode === 'none') clauses.push(`NOT ${existsClause(w.sql ? w.sql : '')}`);
        else clauses.push(`NOT ${existsClause(w.sql ? `(${w.sql})` : '')}`);
        params.push(...w.params);
      } else {
        const w = buildWhere(child, value);
        clauses.push(existsClause(w.sql ? w.sql : ''));
        params.push(...w.params);
      }
      continue;
    }
    // أي مفتاح غير مفهوم يتجاهل (حد أدنى للتوافق)
  }
  return { sql: clauses.join(' AND '), params };
}

const SCALAR_OPS: Record<string, string> = {
  lt: '<', lte: '<=', gt: '>', gte: '>=',
};

function scalarClause(col: string, cond: any): { sql: string; params: any[] } {
  if (cond === null) return { sql: `${col} IS NULL`, params: [] };
  if (cond === undefined) return { sql: '', params: [] };
  if (typeof cond !== 'object' || cond instanceof Date || cond instanceof Decimal) {
    return { sql: `${col} = ?`, params: [ph(cond)] };
  }
  const clauses: string[] = [];
  const params: any[] = [];
  if ('equals' in cond && cond.equals !== undefined) {
    clauses.push(cond.equals === null ? `${col} IS NULL` : `${col} = ?`);
    if (cond.equals !== null) params.push(ph(cond.equals));
  }
  if ('not' in cond && cond.not !== undefined) {
    if (cond.not === null) clauses.push(`${col} IS NOT NULL`);
    else {
      clauses.push(`${col} <> ?`);
      params.push(ph(cond.not));
    }
  }
  for (const [op, sql] of Object.entries(SCALAR_OPS)) {
    if (op in cond && cond[op] !== undefined) {
      clauses.push(`${col} ${sql} ?`);
      params.push(ph(cond[op]));
    }
  }
  if ('in' in cond && cond.in !== undefined) {
    const arr = cond.in ?? [];
    if (arr.length) {
      clauses.push(`${col} IN (${arr.map(() => '?').join(', ')})`);
      params.push(...arr.map(ph));
    } else clauses.push('0');
  }
  if ('notIn' in cond && cond.notIn !== undefined) {
    const arr = cond.notIn ?? [];
    if (arr.length) {
      clauses.push(`${col} NOT IN (${arr.map(() => '?').join(', ')})`);
      params.push(...arr.map(ph));
    }
  }
  if ('contains' in cond && cond.contains !== undefined) {
    clauses.push(`${col} LIKE ?`);
    params.push(`%${String(cond.contains).replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
  }
  if ('startsWith' in cond && cond.startsWith !== undefined) {
    clauses.push(`${col} LIKE ?`);
    params.push(`${String(cond.startsWith).replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
  }
  if ('endsWith' in cond && cond.endsWith !== undefined) {
    clauses.push(`${col} LIKE ?`);
    params.push(`%${String(cond.endsWith).replace(/[\\%_]/g, (m) => `\\${m}`)}`);
  }
  return { sql: clauses.join(' AND '), params };
}

function buildOrderBy(model: ModelDef, orderBy: any): string {
  if (!orderBy) return '';
  const arr = Array.isArray(orderBy) ? orderBy : [orderBy];
  const parts = arr
    .map((o: any) => {
      const entry = Object.entries(o)[0];
      if (!entry) return '';
      const [f, dir] = entry;
      const col = model.fields[f]?.c;
      return col ? `${model.table}.${col} ${String(dir).toUpperCase()}` : '';
    })
    .filter(Boolean);
  return parts.length ? ` ORDER BY ${parts.join(', ')}` : '';
}

function normalizeUniqueWhere(model: ModelDef, where: any): any {
  const out: any = {};
  for (const [k, v] of Object.entries(where ?? {})) {
    if (model.fields[k]) {
      out[k] = v;
    } else {
      // مفتاح مركب مرصوص مثل branchId_type أو branchId_bullionTypeId_weightPerBullion
      const names = k.split('_');
      if (v && typeof v === 'object' && names.every((n) => model.fields[n] && n in v)) {
        for (const n of names) out[n] = v[n];
      }
    }
  }
  return out;
}

// ════════════════════════ تشكيل النتائج (select/include) ════════════════════════

type Shape = { select?: Record<string, any>; include?: Record<string, any> };

async function fill(
  exec: Exec,
  model: ModelDef,
  rawRows: any[],
  shape: Shape | undefined,
): Promise<any[]> {
  const outRaw: any[] = rawRows.map((row) =>
    Object.fromEntries(Object.entries(model.fields).map(([f, def]) => [f, scalarValue(def, row[def.c])])),
  );
  if (!shape || (!shape.select && !shape.include)) return outRaw;
  const hasSelect = !!shape.select;
  const keys = hasSelect ? Object.keys(shape.select!) : Object.keys(shape.include!);

  // ربط العلاقات المطلوبة دفعة واحدة لكل علاقة
  for (const key of keys) {
    if (!model.rel[key]) continue;
    if (hasSelect && shape.select![key] === undefined) continue;
    const relShapeRaw = hasSelect ? shape.select![key] : shape.include![key];
    const childWhere = relShapeRaw && typeof relShapeRaw === 'object' ? relShapeRaw.where : undefined;
    const childOrder = relShapeRaw && typeof relShapeRaw === 'object' ? relShapeRaw.orderBy : undefined;
    const r = model.rel[key];
    const child = M[r.m];

    // نستخرج عمود الطفل من الجانب الأيمن، وعمود الأب من اليسار
    const [left, right] = r.join.split('=').map((s) => s.trim());
    const isChildLeft = left.startsWith(child.table);
    const parentJoinCol = (isChildLeft ? right : left).split('.').pop()!;
    const childJoinCol = (isChildLeft ? left : right).split('.').pop()!;

    const parentVals = [...new Set(rawRows.map((row) => row[parentJoinCol] ?? row[model.pk]))];
    if (parentVals.length === 0) continue;
    const fkSideCol = r.join.split(' ').pop()!; // عمود التوصيل جهة الأب (الأول في الأمثلة إن لم يكن كذلك نأخذه من الـ join)
    const childW = buildWhere(child, childWhere);
    const q = `SELECT * FROM ${child.table} WHERE ${child.table}.${childJoinCol} IN (${parentVals.map(() => '?').join(', ')})${childW.sql ? ` AND ${childW.sql}` : ''}${buildOrderBy(child, childOrder || childOrder === false ? childOrder : { id: 'asc' })}`;
    const childRows = await exec(q, [...parentVals, ...childW.params].map(ph));
    const childFilled = await fill(exec, child, childRows, subShapeSelectOrInclude(relShapeRaw));

    // المفاتيح تُؤخذ من الصف الخام (العمود موجود دائمًا) والقيم من النتيجة المُشكّلة (نفس الترتيب)
    const mapBy = new Map<any, any[]>();
    for (const ci of childRows.keys()) {
      const keyV = childRows[ci]![childJoinCol];
      const arr = mapBy.get(keyV) ?? [];
      arr.push(childFilled[ci]);
      mapBy.set(keyV, arr);
    }

    // to-many أم to-one؟ إن كان التوصيل عبر عمود فريد للطفل (fk يخص الأب) فهي one
    const childJoinField = Object.entries(child.fields).find(([, f]) => f.c === childJoinCol)?.[0] ?? childJoinCol;
    const isToOne = child.unique.some((u) => u.length === 1 && u[0] === childJoinField);
    // الأب جهة المفاتيح: ربط كل صف أب بقيمة عمود التوصيل لدى الأب
    const parentSideCol = rawRows[0]?.[parentJoinCol];
    void parentSideCol;
    void fkSideCol;

    for (let i = 0; i < rawRows.length; i++) {
      // قيمة ربط الأب هي عمود الأب المماثل
      const rawPkVal = rawRows[i][model.pk];
      void rawPkVal;
    }

    // أعد حساب الربط عبر قيم الأب المحلية (نبحث في childFilled عن childJoinCol == parentJoinColValue)
    for (let i = 0; i < rawRows.length; i++) {
      const parentVal = rawRows[i];
      void parentVal;
      const joinValueRaw = rawRows[i]![parentJoinCol] ?? rawRows[i]![model.pk];
      const matches = mapBy.get(joinValueRaw) ?? [];
      const attached = isToOne ? (matches[0] ?? null) : matches;
      attachRelation(outRaw[i], key, attached);
    }
  }

  // تطبيق الـ select: إسقاط كل ما ليس مطلوبًا
  if (hasSelect) {
    return outRaw.map((row) => {
      const o: any = {};
      for (const k of Object.keys(shape.select!)) {
        if (model.fields[k] || model.rel[k]) o[k] = row[k];
      }
      return o;
    });
  }
  return outRaw;
}

function attachRelation(row: any, key: string, value: any) {
  row[key] = value;
}

/** تحويل صورة العلاقة إلى { select?, include? } إن وُجد مع تجاهل حيث/ترتيب */
function subShapeSelectOrInclude(raw: any): Shape | undefined {
  if (!raw || raw === true) return undefined;
  const out: Shape = {};
  if (raw.select) out.select = raw.select;
  if (raw.include) out.include = raw.include;
  return Object.keys(out).length ? out : undefined;
}

// ════════════════════════ العمليات ════════════════════════

function resolveInsertColumns(model: ModelDef, data: any): { cols: string[]; vals: any[] } {
  const cols: string[] = [];
  const vals: any[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (!model.fields[k]) continue; // العلاقات المتداخلة تُعالج خارجيًا
    cols.push(model.fields[k].c);
    vals.push(ph(v));
  }
  return { cols, vals };
}

async function runCreate(
  exec: Exec,
  model: ModelDef,
  data: any,
  opts?: { select?: Record<string, any>; include?: Record<string, any> },
): Promise<{ id: number } & Record<string, any>> {
  const { cols, vals } = resolveInsertColumns(model, data ?? {});
  const sql = `INSERT INTO ${model.table} (${cols.join(', ')}) VALUES (${vals.map(() => '?').join(', ')})`;
  const result: any = await exec(sql, vals);
  const id: number = Number(result.insertId);
  // كتابات متداخلة: children بحقل FK جهة الطفل
  for (const [k, relVal] of Object.entries(data ?? {})) {
    if (!model.rel[k] || !relVal || typeof relVal !== 'object') continue;
    const child = M[model.rel[k].m];
    const def: any = (relVal as any).create;
    if (def === undefined) continue;
    const [left, right] = model.rel[k].join.split('=').map((s) => s.trim());
    const isChildLeft = left.startsWith(child.table);
    const childFkCol = (isChildLeft ? left : right).split('.').pop()!;
    const rows = Array.isArray(def) ? def : [def];
    for (const r of rows) {
      await runCreate(exec, child, { ...r, [fkFieldNameFor(child, childFkCol)]: id });
    }
  }
  const rows = await exec(`SELECT * FROM ${model.table} WHERE ${model.table}.${model.pk} = ?`, [id]);
  const filled = await fill(exec, model, rows, { select: opts?.select, include: opts?.include });
  return filled[0];
}

/** اسم الحقل (camel) المقابل لعمود FK لموديل الأطفال */
function fkFieldNameFor(model: ModelDef, fkCol: string): string {
  const hit = Object.entries(model.fields).find(([, f]) => f.c === fkCol);
  return hit ? hit[0] : 'id';
}

async function runFindMany(exec: Exec, model: ModelDef, args: any): Promise<any[]> {
  const where = args?.where;
  const w = buildWhere(model, where);
  const sqlWhere = w.sql ? ` WHERE ${w.sql}` : '';
  const order = buildOrderBy(model, args?.orderBy);
  const skip = Number(args?.skip ?? 0);
  const take = args?.take === undefined ? undefined : Number(args.take);
  let limit = '';
  if (take !== undefined) limit = ` LIMIT ${skip}, ${take}`;
  else if (skip > 0) limit = ` LIMIT ${skip}, 18446744073709551615`;
  const rows = await exec(`SELECT * FROM ${model.table}${sqlWhere}${order}${limit}`, w.params);
  return await fill(exec, model, rows, { select: args?.select, include: args?.include });
}

async function runFindUnique(exec: Exec, model: ModelDef, args: any): Promise<any> {
  const w = buildWhere(model, normalizeUniqueWhere(model, args?.where));
  const rows = await exec(`SELECT * FROM ${model.table}${w.sql ? ` WHERE ${w.sql}` : ''}`, w.params);
  const filled = await fill(exec, model, rows, { select: args?.select, include: args?.include });
  return filled[0];
}

async function runFindFirst(exec: Exec, model: ModelDef, args: any): Promise<any> {
  const rows = await runFindMany(exec, model, { ...(args ?? {}), take: 1 });
  return rows[0];
}

async function runCount(exec: Exec, model: ModelDef, args: any): Promise<number> {
  const w = buildWhere(model, args?.where);
  const rows: any = await exec(`SELECT COUNT(*) AS c FROM ${model.table}${w.sql ? ` WHERE ${w.sql}` : ''}`, w.params);
  return Number((rows[0] as any)?.c ?? 0);
}

function resolveSetClauses(model: ModelDef, data: any): { sql: string; params: any[] } {
  const parts: string[] = [];
  const params: any[] = [];
  for (const [k, v] of Object.entries(data ?? {})) {
    if (v === undefined || !model.fields[k]) continue;
    const col = `${model.table}.${model.fields[k].c}`;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('increment' in v) {
        parts.push(`${col} = ${col} + ?`);
        params.push(ph(v.increment));
      } else if ('decrement' in v) {
        parts.push(`${col} = ${col} - ?`);
        params.push(ph(v.decrement));
      } else if ('multiply' in v) {
        parts.push(`${col} = ${col} * ?`);
        params.push(ph(v.multiply));
      } else if ('set' in v) {
        parts.push(`${col} = ?`);
        params.push(ph(v.set));
      } else {
        parts.push(`${col} = ?`);
        params.push(ph(v));
      }
    } else {
      parts.push(`${col} = ?`);
      params.push(ph(v));
    }
  }
  return { sql: parts.join(', '), params };
}

async function runUpdate(exec: Exec, model: ModelDef, args: any): Promise<any> {
  const w = buildWhere(model, normalizeUniqueWhere(model, args?.where));
  const set = resolveSetClauses(model, args?.data);
  if (!set.sql) return await runFindUnique(exec, model, { where: args.where, select: args.select, include: args.include });
  const sql = `UPDATE ${model.table} SET ${set.sql}${w.sql ? ` WHERE ${w.sql}` : ''}`;
  const result: any = await exec(sql, [...set.params, ...w.params]);
  void result;
  const found = await runFindUnique(exec, model, { where: args.where, select: args.select, include: args.include });
  if (!found) throw new Error('Record to update not found');
  return found;
}

async function runUpdateMany(exec: Exec, model: ModelDef, args: any): Promise<{ count: number }> {
  const w = buildWhere(model, args?.where);
  const set = resolveSetClauses(model, args?.data);
  const sql = `UPDATE ${model.table} SET ${set.sql}${w.sql ? ` WHERE ${w.sql}` : ''}`;
  const result: any = await exec(sql, [...set.params, ...w.params]);
  return { count: Number(result.affectedRows ?? 0) };
}

async function runDelete(exec: Exec, model: ModelDef, args: any): Promise<any> {
  const w = buildWhere(model, normalizeUniqueWhere(model, args?.where));
  const found = await runFindUnique(exec, model, { where: args.where });
  const sql = `DELETE FROM ${model.table}${w.sql ? ` WHERE ${w.sql}` : ''}`;
  await exec(sql, w.params);
  return found;
}

async function runDeleteMany(exec: Exec, model: ModelDef, args: any): Promise<{ count: number }> {
  const w = buildWhere(model, args?.where);
  const sql = `DELETE FROM ${model.table}${w.sql ? ` WHERE ${w.sql}` : ''}`;
  const result: any = await exec(sql, w.params);
  return { count: Number(result.affectedRows ?? 0) };
}

async function runCreateMany(exec: Exec, model: ModelDef, args: any): Promise<{ count: number }> {
  const data = args?.data ?? [];
  if (!data.length) return { count: 0 };

  // صفوف createMany قد تختلف في مفاتيحها (مثل دفع فاتورة بأكثر من طريقة:
  // صف EGP بدون silverType، صف SILVER بدون usdRate...) — نبني اتحاد الأعمدة
  // بترتيب الظهور الأول، والقيمة الناقصة تُدخل NULL بدلًا من إعطاب عدد الأعمدة.
  const colList: string[] = [];
  const seen = new Set<string>();
  const resolved = data.map((item) => {
    const r = resolveInsertColumns(model, item);
    for (const c of r.cols) {
      if (!seen.has(c)) {
        seen.add(c);
        colList.push(c);
      }
    }
    return r;
  });

  const vals: any[] = [];
  const tuples: string[] = [];
  for (const r of resolved) {
    const rowVals: any[] = [];
    for (const c of colList) {
      const idx = r.cols.indexOf(c);
      rowVals.push(idx >= 0 ? r.vals[idx] : null);
    }
    vals.push(...rowVals);
    tuples.push(`(${rowVals.map(() => '?').join(', ')})`);
  }

  const sql = `INSERT INTO ${model.table} (${colList.join(', ')}) VALUES ${tuples.join(', ')}`;
  const result: any = await exec(sql, vals.map(ph));
  return { count: Number(result.affectedRows ?? 0) };
}

async function runUpsert(exec: Exec, model: ModelDef, args: any): Promise<any> {
  const found = await runFindUnique(exec, model, { where: args.where });
  if (found) return await runUpdate(exec, model, { where: args.where, data: args.update, select: args.select, include: args.include });
  return await runCreate(exec, model, args.create);
}

async function runGroupBy(exec: Exec, model: ModelDef, args: any): Promise<any[]> {
  const { by = [], where, _sum, _count, _avg } = args ?? {};
  const groupCols = by.map((b: string) => model.fields[b]?.c).filter(Boolean);
  const w = buildWhere(model, where);
  const selectParts: string[] = [];
  for (const b of by) {
    const c = model.fields[b]?.c;
    if (c) selectParts.push(`${model.table}.${c} AS g_${b}`);
  }
  const sumFields: string[] = Object.keys(_sum ?? {});
  const avgFields: string[] = Object.keys(_avg ?? {});
  const countAll = _count === true || (_count && _count._all);
  for (const f of sumFields) {
    const c = model.fields[f]?.c;
    if (c) selectParts.push(`SUM(${model.table}.${c}) AS s_${f}`);
  }
  for (const f of avgFields) {
    const c = model.fields[f]?.c;
    if (c) selectParts.push(`AVG(${model.table}.${c}) AS a_${f}`);
  }
  if (countAll) selectParts.push('COUNT(*) AS c_all');
  if (_count && typeof _count === 'object') {
    for (const [f, on] of Object.entries(_count)) {
      if (on && f !== '_all') {
        const c = model.fields[f]?.c;
        if (c) selectParts.push(`COUNT(${model.table}.${c}) AS c_${f}`);
      }
    }
  }
  if (!selectParts.length) selectParts.push('*');
  const sql = `SELECT ${selectParts.join(', ')} FROM ${model.table}${w.sql ? ` WHERE ${w.sql}` : ''}${groupCols.length ? ` GROUP BY ${groupCols.map((c) => `${model.table}.${c}`).join(', ')}` : ''}`;
  const rows: any = await exec(sql, w.params);
  return (rows as any[]).map((row) => {
    const o: any = {};
    for (const b of by) {
      const c = model.fields[b];
      if (c) o[b] = scalarValue(c, row[`g_${b}`]);
    }
    const sum: any = {};
    for (const f of sumFields) {
      const raw = row[`s_${f}`];
      sum[f] = raw === null || raw === undefined ? null : new Decimal(raw);
    }
    if (Object.keys(sum).length) o._sum = sum;
    const avg: any = {};
    for (const f of avgFields) {
      const raw = row[`a_${f}`];
      avg[f] = raw === null || raw === undefined ? null : new Decimal(raw);
    }
    if (Object.keys(avg).length) o._avg = avg;
    if (countAll) o._count = Number(row.c_all ?? 0);
    else if (_count && typeof _count === 'object') {
      const cnt: any = {};
      for (const [f, on] of Object.entries(_count)) {
        if (on && f !== '_all') cnt[f] = Number(row[`c_${f}`] ?? 0);
      }
      o._count = cnt._all ?? 0;
    }
    return o;
  });
}

async function runAggregate(exec: Exec, model: ModelDef, args: any): Promise<any> {
  const { where, _sum, _count, _avg, _min, _max } = args ?? {};
  const w = buildWhere(model, where);
  const parts: string[] = [];
  for (const f of Object.keys(_sum ?? {})) {
    const c = model.fields[f]?.c;
    if (c) parts.push(`SUM(${model.table}.${c}) AS s_${f}`);
  }
  for (const f of Object.keys(_avg ?? {})) {
    const c = model.fields[f]?.c;
    if (c) parts.push(`AVG(${model.table}.${c}) AS a_${f}`);
  }
  for (const f of Object.keys(_min ?? {})) {
    const c = model.fields[f]?.c;
    if (c) parts.push(`MIN(${model.table}.${c}) AS mn_${f}`);
  }
  for (const f of Object.keys(_max ?? {})) {
    const c = model.fields[f]?.c;
    if (c) parts.push(`MAX(${model.table}.${c}) AS mx_${f}`);
  }
  const countAll = _count === true || (_count && _count._all);
  if (countAll) parts.push('COUNT(*) AS c_all');
  if (_count && typeof _count === 'object') {
    for (const [f, on] of Object.entries(_count)) {
      if (on && f !== '_all') {
        const c = model.fields[f]?.c;
        if (c) parts.push(`COUNT(${model.table}.${c}) AS c_${f}`);
      }
    }
  }
  const sql = `SELECT ${parts.length ? parts.join(', ') : '*' } FROM ${model.table}${w.sql ? ` WHERE ${w.sql}` : ''}`;
  const rows: any = await exec(sql, w.params);
  const row = (rows as any[])[0] ?? {};
  const out: any = {};
  const sum: any = {};
  for (const f of Object.keys(_sum ?? {})) {
    const raw = row[`s_${f}`];
    sum[f] = raw === null || raw === undefined ? null : new Decimal(raw);
  }
  if (Object.keys(sum).length) out._sum = sum;
  const avg: any = {};
  for (const f of Object.keys(_avg ?? {})) {
    const raw = row[`a_${f}`];
    avg[f] = raw === null || raw === undefined ? null : new Decimal(raw);
  }
  if (Object.keys(avg).length) out._avg = avg;
  const min: any = {};
  for (const f of Object.keys(_min ?? {})) {
    const raw = row[`mn_${f}`];
    min[f] = raw === null || raw === undefined ? null : scalarValue(model.fields[f], raw);
  }
  if (Object.keys(min).length) out._min = min;
  const max: any = {};
  for (const f of Object.keys(_max ?? {})) {
    const raw = row[`mx_${f}`];
    max[f] = raw === null || raw === undefined ? null : scalarValue(model.fields[f], raw);
  }
  if (Object.keys(max).length) out._max = max;
  if (countAll) out._count = Number(row.c_all ?? 0);
  else if (_count && typeof _count === 'object') {
    const cnt: any = {};
    for (const [f, on] of Object.entries(_count)) {
      if (on && f !== '_all') cnt[f] = Number(row[`c_${f}`] ?? 0);
    }
    out._count = cnt;
  }
  return out;
}

// ════════════════════════ عمليات كسولة (تدعم $transaction الصفيف) ════════════════════════

function lazyOp<T>(plan: (ex: Exec) => Promise<T>, defExec: Exec): any {
  let done: Promise<T> | undefined;
  const run = (ex: Exec): Promise<T> => {
    if (!done) {
      done = plan(ex).then(
        (v) => {
          done = Promise.resolve(v);
          return v;
        },
        (e) => {
          done = Promise.reject(e);
          throw e;
        },
      );
    }
    return done;
  };
  const tb: any = {
    then: (f: any, r: any) => run(defExec).then(f, r),
    catch: (r: any) => run(defExec).catch(r),
    finally: (f: any) => run(defExec).finally(f),
    __run: (ex: Exec) => run(ex),
  };
  return tb;
}

// ════════════════════════ عميل النماذج ════════════════════════

type PrismaLike = ReturnType<typeof makePrisma>;

function makePrisma(exec: Exec) {
  const client: any = {};
  for (const name of Object.keys(M)) {
    const model = M[name];
    client[name] = {
      findMany: (args: any) => lazyOp((ex) => runFindMany(ex, model, args), exec),
      findUnique: (args: any) => lazyOp((ex) => runFindUnique(ex, model, args), exec),
      findUniqueOrThrow: (args: any) =>
        lazyOp(async (ex) => {
          const r = await runFindUnique(ex, model, args);
          if (!r) throw new Error('Record not found');
          return r;
        }, exec),
      findFirst: (args: any) => lazyOp((ex) => runFindFirst(ex, model, args), exec),
      findFirstOrThrow: (args: any) =>
        lazyOp(async (ex) => {
          const r = await runFindFirst(ex, model, args);
          if (!r) throw new Error('Record not found');
          return r;
        }, exec),
      count: (args: any) => lazyOp((ex) => runCount(ex, model, args), exec),
      create: (args: any) => lazyOp((ex) => runCreate(ex, model, args?.data ?? {}, args), exec),
      createMany: (args: any) => lazyOp((ex) => runCreateMany(ex, model, args), exec),
      update: (args: any) => lazyOp((ex) => runUpdate(ex, model, args), exec),
      updateMany: (args: any) => lazyOp((ex) => runUpdateMany(ex, model, args), exec),
      delete: (args: any) => lazyOp((ex) => runDelete(ex, model, args), exec),
      deleteMany: (args: any) => lazyOp((ex) => runDeleteMany(ex, model, args), exec),
      upsert: (args: any) => lazyOp((ex) => runUpsert(ex, model, args), exec),
      groupBy: (args: any) => lazyOp((ex) => runGroupBy(ex, model, args), exec),
      aggregate: (args: any) => lazyOp((ex) => runAggregate(ex, model, args), exec),
    };
  }

  client.$queryRaw = (strings: TemplateStringsArray, ...vals: any[]) => {
    const sql = strings.reduce((acc, s, i) => (i === 0 ? s : `${acc}?${s}`), '');
    return lazyOp((ex) => ex(sql, vals.map(ph)), exec);
  };

  client.$transaction = async (arg: any, opts?: any) => {
    void opts;
    if (Array.isArray(arg)) {
      let conn: PoolConnection | undefined;
      try {
        conn = await pool.getConnection();
        await conn.beginTransaction();
        const cex = connExec(conn);
        const out: any[] = [];
        for (const op of arg) {
          out.push(await op.__run(cex));
        }
        await conn.commit();
        return out;
      } catch (err) {
        if (conn) {
          try {
            await conn.rollback();
          } catch {
            /* ignore */
          }
        }
        throw err;
      } finally {
        conn?.release();
      }
    }
    let conn: PoolConnection | undefined;
    try {
      conn = await pool.getConnection();
      await conn.beginTransaction();
      const tx = makePrisma(connExec(conn));
      const result = await arg(tx);
      await conn.commit();
      return result;
    } catch (err) {
      if (conn) {
        try {
          await conn.rollback();
        } catch {
          /* ignore */
        }
      }
      throw err;
    } finally {
      conn?.release();
    }
  };

  client.$disconnect = async () => {
    await pool.end();
  };

  return client;
}

export const prisma = makePrisma(poolExec);

/**
 * معاملة مع إعادة محاولة واحدة عند فشل اقتناء الاتصال تحت الضغط —
 * محاكاة resilientTransaction القديمة (P2028) لمرونة الإنتاج.
 */
export async function resilientTransaction<T>(
  fn: (tx: ReturnType<typeof makePrisma>) => Promise<T>,
  opts: { maxWait?: number; timeout?: number } = {},
): Promise<T> {
  void opts;
  try {
    return await prisma.$transaction(fn);
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err) {
      const code = (err as any).code as string;
      if (code === 'ER_CONN_COUNT_ERROR' || code === 'ER_TOO_MANY_USER_CONNECTIONS' || code === 'PROTOCOL_CONNECTION_LOST') {
        return prisma.$transaction(fn);
      }
    }
    throw err;
  }
}