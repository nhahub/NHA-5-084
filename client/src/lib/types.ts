export type Role = 'ADMIN' | 'CASHIER' | 'BRANCH_MANAGER' | 'SUPPLIER'
export type CategoryType = 'ITEM' | 'WORKSHOP' | 'BULLION'
export type Carat = '925' | '800' | '999' | '700'
export type PaymentMethod = 'CASH' | 'CARD' | 'WALLET' | 'TRANSFER'

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'نقدي',
  WALLET: 'محفظة',
  CARD: 'بطاقة',
  TRANSFER: 'تحويل',
}

export interface User {
  id: number
  phone: string
  name: string
  role: Role
  isActive: boolean
  branchIds: number[]
}

export interface Silver {
  menGrams: number
  womenGrams: number
  kasrGrams: number
  bullionGrams: number
  totalGrams?: number
  updatedBy?: number | null
  updatedAt?: string
}

export interface BullionType {
  id: number
  name: string
}

export interface Branch {
  id: number
  name: string
  branchOrder?: number
  silver: Silver | null
  avgSilverPrice?: number | null
}

export type SilverPurchaseType = 'MEN' | 'WOMEN' | 'KASR'

export interface SilverPurchaseInput {
  type: SilverPurchaseType
  weightGrams: number
  pricePerGram: number
  note?: string
}

export interface SilverPurchase {
  id: number
  branchId: number
  type: SilverSource
  weightGrams: number
  pricePerGram: number
  price: number
  note: string | null
  createdAt: string
}

export interface DashboardKpis {
  sales: number
  salesCount: number
  profit: number
  profitRate: number
  expenses: number
  expensesCount: number
  purchases: number
  purchasesCount: number
  deliveries: number
  deliveriesCount: number
  gramsSold: number
  net: number
}

export interface DashboardBranchRow {
  id: number
  name: string
  sales: number
  salesCount: number
  profit: number
  expenses: number
  expensesCount: number
  purchases: number
  purchasesCount: number
  deliveries: number
  deliveriesCount: number
  gramsSold: number
  silver: { men: number; women: number; kasr: number; bullion: number; total: number }
}

export interface DashboardTopItem {
  categoryId: number | null
  name: string
  count: number
  revenue: number
  profit: number
  grams: number
}

export interface DashboardSilverOps {
  kasrBuy: { grams: number; money: number; avg: number | null }
  delivery: { grams: number; money: number; avg: number | null; profit: number }
  sales: { grams: number; money: number; avg: number | null; profit: number }
  supplierMen: { grams: number; money: number; avg: number | null }
  supplierWomen: { grams: number; money: number; avg: number | null }
  logs: number
}

export interface DashboardSupplier {
  id: number
  name: string
  weightGrams: number
  menGrams: number
  womenGrams: number
  money: number
  avgPricePerGram: number | null
  invoicesCount: number
  advances: number
  paidEgpValue: number
  paidMoney: number
  paidSilverGrams: number
  byMethod: Record<string, { amount: number; egpValue: number }>
}

export interface DashboardActivity {
  kind:
    | 'SALE'
    | 'RESERVATION'
    | 'DELIVERY'
    | 'SCRAP_IN'
    | 'PURCHASE'
    | 'EXPENSE'
    | 'SUPPLIER_INVOICE'
    | 'SUPPLIER_PAYMENT'
    | 'MANUAL_SILVER'
    | 'RETURN'
  title: string
  branch: string
  user?: string
  money?: number
  silverDelta?: number
  time: string
}

export interface DashboardInsight {
  type: 'positive' | 'warning' | 'negative' | 'info'
  title: string
  detail: string
}

export interface DashboardSummary {
  range: { from: string | null; to: string | null }
  kpis: DashboardKpis
  byBranch: DashboardBranchRow[]
  topItems: DashboardTopItem[]
  topSold: DashboardTopItem[]
  silverOps: DashboardSilverOps
  suppliers: DashboardSupplier[]
  recent: DashboardActivity[]
  insights: DashboardInsight[]
}

export interface SalesTrendPoint {
  label: string
  value: number
}

export interface Category {
  id: number
  name: string
  slug: string
  categoryType: CategoryType
  soldByWeight: boolean
  isActive?: boolean
  typeId: number | null
  type: { id: number; name: string; slug: string } | null
}

export interface SystemType {
  id: number
  name: string
  slug: string
  categories: Category[]
}

export interface SaleItem {
  id: number
  categoryId: number
  category: { id: number; name: string; categoryType: CategoryType; soldByWeight: boolean }
  itemType: string | null
  carat: Carat | null
  weightGrams: number
  pricePerGram: number
  price: number
  costPerGram: number
  cost: number
  profit: number
  workshopShare: number | null
  bullionTypeId: number | null
  bullionTypeName: string | null
  weightPerBullion: number | null
  bullionCount: number | null
  originalGrams: number | null
  refinedGrams: number | null
  returned: boolean
  returnReason: string | null
  returnedAt: string | null
  systemType: { id: number; name: string; slug: string } | null
}

export type SaleStatus = 'COMPLETED' | 'RESERVED' | 'RETURNED'

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  COMPLETED: 'مكتملة',
  RESERVED: 'محجوزة',
  RETURNED: 'مرتجعة',
}

export interface Sale {
  id: number
  userId: number
  user: { id: number; name: string } | null
  total: number
  status: SaleStatus
  paidAmount: number
  remainingAmount: number
  depositAmount: number | null
  wasReserved: boolean
  completedAt: string | null
  completedBy: number | null
  editedAt: string | null
  editedBy: number | null
  editReason: string | null
  customerName: string | null
  customerPhone: string | null
  reservationNote: string | null
  returnReason: string | null
  returnedAt: string | null
  returnedBy: number | null
  paymentMethods: PaymentMethod[]
  note: string | null
  createdAt: string
  items: SaleItem[]
}

export interface PagedSales {
  items: Sale[]
  pagination: Pagination & { completionTotal?: number }
}

export interface ScrapPurchaseItem {
  id: number
  name: string | null
  weightGrams: number
  carat: number
  categoryId?: number | null
  pricePerGram: number
  refinedWeightGrams: number
  price: number
}

export interface ScrapPurchase {
  id: number
  userId: number
  user: { id: number; name: string } | null
  total: number
  paymentMethods: PaymentMethod[]
  note: string | null
  createdAt: string
  items: ScrapPurchaseItem[]
}

export interface PagedScrapPurchases {
  items: ScrapPurchase[]
  pagination: Pagination
}

export type ScrapDeliverySource = 'KASR' | 'SCRAP' | 'MEN' | 'WOMEN'

export const SCRAP_DELIVERY_SOURCE_LABELS: Record<ScrapDeliverySource, string> = {
  KASR: 'كسر',
  SCRAP: 'كسر',
  MEN: 'رجالي',
  WOMEN: 'حريمي',
}

export interface ScrapDelivery {
  id: number
  userId: number
  user: { id: number; name: string } | null
  sourceType: ScrapDeliverySource
  weightGrams: number
  pricePerGram: number
  total: number
  avgCostPerGram: number
  costTotal: number
  profit: number
  paymentMethods: PaymentMethod[]
  note: string | null
  createdAt: string
}

export interface PagedScrapDeliveries {
  items: ScrapDelivery[]
  pagination: Pagination
}

export const EXPENSE_CATEGORIES = [
  'RENT',
  'ELECTRICITY',
  'WATER',
  'CLEANING',
  'POLISHING',
  'DAILY',
  'OTHER',
  'GOAL',
] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  RENT: 'إيجار',
  ELECTRICITY: 'كهرباء',
  WATER: 'مية',
  CLEANING: 'منظفات',
  POLISHING: 'أدوات تلميع',
  DAILY: 'يومية',
  OTHER: 'أخرى',
  GOAL: 'هدف',
}

export interface Expense {
  id: number
  userId: number
  user: { id: number; name: string } | null
  category: ExpenseCategory
  amount: number
  note: string | null
  goalName: string | null
  goalPaymentId: number | null
  createdAt: string
}

export interface PagedExpenses {
  items: Expense[]
  pagination: Pagination
}

export interface ReportSummary {
  sales: { total: number; count: number }
  deliveries: { total: number; count: number }
  purchases: { total: number; count: number }
  expenses: { total: number; count: number }
  net: number
}

export type ProfitType = 'MEN' | 'WOMEN' | 'KASR' | 'BULLION' | 'WORKSHOP'

export interface ProfitReport {
  totalProfit: number
  byType: Record<ProfitType, number>
  expenses: { total: number; count: number }
  type: 'all' | ProfitType
  daily: Array<{ date: string } & Record<ProfitType, number> & { total: number }>
}

export type ReportMovementKind =
  | 'SALE'
  | 'RESERVATION'
  | 'RETURN'
  | 'DELIVERY'
  | 'PURCHASE'
  | 'EXPENSE'
  | 'SUPPLIER_INVOICE'
  | 'SUPPLIER_PAYMENT'
  | 'MANUAL_SILVER'

export interface DetailedReportMovement {
  kind: ReportMovementKind
  time: string
  title: string
  money?: number
  silverDelta?: number
  silverType?: SilverSource
  user?: string
  note?: string
  meta?: string
}

export interface DetailedReport {
  range: { from: string | null; to: string | null }
  silver: Silver & { totalGrams: number }
  totals: {
    salesMoney: number
    salesCount: number
    deliveriesMoney: number
    deliveriesCount: number
    deliveriesProfit: number
    purchasesMoney: number
    purchasesCount: number
    expensesMoney: number
    expensesCount: number
    supplierPaid: number
    supplierCount: number
    supplierSilverGrams: number
    manualSilverGrams: number
    manualCount: number
    profit: number
    profitRate: number
  }
  movements: DetailedReportMovement[]
}

export interface Pagination {
  page: number
  limit: number
  total: number
  pages: number
}

export interface PagedUsers {
  items: User[]
  pagination: Pagination
}

export type SupplierPaymentMethod = 'EGP' | 'USD' | 'SILVER'

export const SUPPLIER_PAYMENT_METHOD_LABELS: Record<SupplierPaymentMethod, string> = {
  EGP: 'جنيه مصري',
  USD: 'دولار',
  SILVER: 'فضة',
}

export type SilverSource = 'MEN' | 'WOMEN' | 'KASR' | 'BULLION'

export const SILVER_SOURCE_LABELS: Record<SilverSource, string> = {
  MEN: 'رجالي',
  WOMEN: 'حريمي',
  KASR: 'كسر',
  BULLION: 'سبائك',
}

export interface Supplier {
  id: number
  name: string
  phone: string | null
  address: string | null
  invoiceCount: number
  balance: number
  remainingByMethod: Partial<Record<SupplierPaymentMethod, number>>
  createdAt: string
  updatedAt: string
}

export interface SupplierInvoiceItem {
  id: number
  systemTypeId: number
  systemType: { id: number; name: string; slug: string } | null
  silverType?: SilverSource
  weightGrams: number
  carat?: number | null
  categoryId?: number | null
  refinedWeightGrams?: number | null
  pricePerGram: number
  price: number
}

// تقسيم الدفعات — نصيب كل طريقة من المتبقي (جنيه / دولار / جرام).
// الأسعار تُسجَّل فقط وقت الدفع الفعلي، لذا تكون null وقت إنشاء الفاتورة.
export interface SupplierInvoiceTerm {
  id: number
  method: SupplierPaymentMethod
  amount: number
  usdRate: number | null
  silverType: SilverSource | null
  silverPricePerGram: number | null
}

export interface SupplierInvoiceSilverLine {
  id: number
  silverType: SilverSource
  categoryId: number | null
  carat: number | null
  weightGrams: number
  refinedWeightGrams: number
  category?: { id: number; name: string } | null
}

export interface SupplierPayment {
  id: number
  method: SupplierPaymentMethod
  amount: number
  silverType: SilverSource | null
  silverLines: SupplierInvoiceSilverLine[]
  usdRate: number | null
  silverPricePerGram: number | null
  egpValue: number
  isAdvance?: boolean
  remainingBefore?: string | null
  remainingAfter?: string | null
  note: string | null
  createdAt: string
  user: { id: number; name: string } | null
}

export interface SupplierInvoiceAdvance {
  id: number
  method: SupplierPaymentMethod
  amount: number
  silverType: SilverSource | null
  silverLines: SupplierInvoiceSilverLine[]
  usdRate: number | null
  silverPricePerGram: number | null
  egpValue: number
  note: string | null
  createdAt: string
}

export interface SupplierInvoice {
  id: number
  supplierId: number
  branchId: number
  branch: { id: number; name: string } | null
  userId: number
  user: { id: number; name: string } | null
  total: number
  advanceAmount: number
  paidAmount: number
  paidVsTotal: number
  remainingAmount: number
  remainingByMethod: Partial<Record<SupplierPaymentMethod, number>>
  fullyPaid: boolean
  note: string | null
  createdAt: string
  items: SupplierInvoiceItem[]
  terms: SupplierInvoiceTerm[]
  advances: SupplierInvoiceAdvance[]
  payments: SupplierPayment[]
}

export interface PagedSupplierInvoices {
  items: SupplierInvoice[]
  pagination: Pagination
}

export type SilverLogReason =
  | 'MANUAL'
  | 'PURCHASE'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'CONVERSION_OUT'
  | 'CONVERSION_IN'
  | 'SUPPLIER_INVOICE'
  | 'SUPPLIER_PAYMENT'
  | 'BULLION_ADD'
  | 'BULLION_TRANSFER_OUT'
  | 'BULLION_TRANSFER_IN'
  | 'ALLOCATE'

export const SILVER_LOG_REASON_LABELS: Record<SilverLogReason, string> = {
  MANUAL: 'تعديل يدوي',
  PURCHASE: 'إضافة أرصدة',
  TRANSFER_OUT: 'تحويل خارج',
  TRANSFER_IN: 'تحويل وارد',
  CONVERSION_OUT: 'تحويل كسر خارج',
  CONVERSION_IN: 'تحويل كسر وارد',
  SUPPLIER_INVOICE: 'فاتورة مورد',
  SUPPLIER_PAYMENT: 'دفعة مورد',
  BULLION_ADD: 'إضافة سبائك',
  BULLION_TRANSFER_OUT: 'تحويل سبائك خارج',
  BULLION_TRANSFER_IN: 'تحويل سبائك وارد',
  ALLOCATE: 'توزيع بدون عيار',
}

export interface ConvertSilverInput {
  weightGrams: number
  toType: 'MEN' | 'WOMEN'
  pricePerGramTarget: number
  note?: string
}

export interface SilverLog {
  id: number
  branchId: number
  type: SilverSource
  deltaGrams: number
  carat?: number | null
  categoryId?: number | null
  refinedWeightGrams?: number | null
  pricePerGram?: number | null
  reason: SilverLogReason
  note: string | null
  userId: number | null
  user: { id: number; name: string } | null
  createdAt: string
}

export interface PagedSilverLog {
  items: SilverLog[]
  pagination: Pagination
}

export interface BullionStockItem {
  id: number
  bullionTypeId: number | null
  bullionTypeName: string | null
  weightPerBullion: number
  count: number
  totalWeight: number
  refinedGrams: number
}

export interface BullionStock {
  items: BullionStockItem[]
  totalWeight: number
  totalRefined: number
  bullionCategoryId?: number
}

export interface AddBullionInput {
  bullionTypeId: number
  weightPerBullion: number
  count: number
}

export interface BullionTransferInput {
  toBranchId: number
  items: { bullionTypeId: number; weightPerBullion: number; count: number }[]
}

export type SaleItemInput =
  | {
      categoryId: number
      carat?: Carat | null
      weightGrams?: number
      pricePerGram?: number
      price: number
      workshopShare?: number
      id?: number
    }
  | {
      kind: 'BULLION'
      id?: number
      bullionTypeId: number
      weightPerBullion: number
      count: number
      pricePerGram: number
    }

export interface GoalLastPayment {
  id: number
  amount: number
  paidAt: string
  isLate: boolean
  lateDays: number
  note: string | null
}

export type GoalStatus = 'ACTIVE' | 'COMPLETED' | 'ARCHIVED'

export type GoalClassification = 'ongoing' | 'late_now' | 'completed_ontime' | 'completed_late'

export interface GoalType {
  id: number
  name: string
  createdAt: string
}

export interface BranchGoal {
  id: number
  branchId: number
  goalTypeId: number | null
  name: string
  targetAmount: number
  funded: number
  remaining: number
  percentage: number
  isMonthly: boolean
  dayOfMonth: number | null
  deadline: string | null
  cycleNo: number
  cycleStart: string
  cycleEnd: string
  status: GoalStatus
  deadlineDoneAt: string | null
  createdAt: string
  updatedAt: string
  lastPayment: GoalLastPayment | null
  classification: GoalClassification
  dueDate: string
  isLateNow: boolean
  lateDays: number
  completedOnTime: boolean | null
  completionMonth: string | null
}

export interface GoalPayment {
  id: number
  goalId: number
  cycleNo: number
  amount: number
  note: string | null
  userId: number | null
  paidAt: string
  isLate: boolean
  lateDays: number
}

export interface GoalHistoryRow {
  id: number
  goalId: number
  cycleNo: number
  goalName: string
  startedAt: string
  completedAt: string
  amount: number
  wasLate: boolean
  lateDays: number
}// ═══════════════ الوزن الافتتاحي الشهري (إجمالي الفضة في النظام) ═══════════════


export type MonthlyOpeningType = 'MEN' | 'WOMEN' | 'SCRAP' | 'BULLION'

export const MONTHLY_OPENING_TYPE_LABELS: Record<MonthlyOpeningType, string> = {
  MEN: 'رجالي',
  WOMEN: 'حريمي',
  SCRAP: 'كسر',
  BULLION: 'سبائك',
}

export const MONTHLY_OPENING_REASON_LABELS: Record<string, string> = {
  SALE: 'بيع',
  SALE_RETURN: 'مرتجع بيع',
  SCRAP_IN: 'شراء كسر',
  DELIVERY_OUT: 'تسليم كسر',
  SUPPLIER_INVOICE_IN: 'فاتورة مورد',
  SUPPLIER_PAYMENT_OUT: 'دفعة مورد بالفضة',
  TRANSFER_IN: 'تحويل وارد',
  TRANSFER_OUT: 'تحويل خارج',
  CONVERSION_IN: 'تحويل كسر وارد',
  CONVERSION_OUT: 'تحويل كسر خارج',
  MANUAL: 'تعديل يدوي',
  ALLOCATE: 'توزيع بدون عيار',
  BULLION_PURCHASE: 'شراء سبائك',
  BULLION_SALE: 'بيع سبائك',
}

export interface MonthlyOpeningLogRow {
  id: string
  at: string
  branchId: number
  branchName: string
  type: MonthlyOpeningType
  reason: string
  deltaGrams: number
  note: string | null
  userName: string | null
  carat: number | null
  count: number | null
  weightPerBullion: number | null
}

export interface MonthlyOpeningReport {
  month: { year: number; month: number; key: string }
  asOf: string
  opening: {
    grams: number
    silverGrams: number
    bullionGrams: number
    capturedAt: string | null
    recordedGrams: number | null
    reconciled: boolean
  }
  current: { grams: number; silverGrams: number; bullionGrams: number }
  change: { grams: number; percent: number | null }
  totals: { inGrams: number; outGrams: number; movements: number }
  byType: Array<{
    type: MonthlyOpeningType
    openingGrams: number
    currentGrams: number
    changeGrams: number
  }>
  byBranch: Array<{
    branchId: number
    branchName: string
    openingGrams: number
    currentGrams: number
    changeGrams: number
  }>
  movements: MonthlyOpeningLogRow[]
  pagination: Pagination
  months: Array<{
    year: number
    month: number
    key: string
    openingGrams: number
    capturedAt: string | null
  }>
}