import type { ComponentType } from 'react'
import {
  Clock,
  Coins,
  Flower2,
  Pencil,
  Receipt,
  Send,
  ShoppingCart,
  Undo2,
  User,
  Wallet,
  Wrench,
} from 'lucide-react'
import type { PaymentMethod, ProfitType, ReportMovementKind } from '@/lib/types'
import type { TypeKey } from '@/types/sales'

export const CARATS = ['925', '800', '999', '700'] as const
export const SCRAP_CARATS = [925, 800, 999, 700]
export const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'CARD', 'WALLET', 'TRANSFER']

export const TYPE_OPTIONS: { key: TypeKey; label: string; icon: typeof User }[] = [
  { key: 'men', label: 'رجالي', icon: User },
  { key: 'women', label: 'حريمي', icon: Flower2 },
  { key: 'workshop', label: 'أعمال ورشة', icon: Wrench },
  { key: 'bullion', label: 'سبائك', icon: Coins },
]

export const TYPE_SLUG: Record<Exclude<TypeKey, 'workshop' | 'bullion'>, string> = {
  men: 'men',
  women: 'women',
  neutral: 'not-specific',
}

export const btnBase =
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50'

export const btn = {
  primary: `${btnBase} h-12 bg-primary px-5 text-base text-primary-foreground hover:bg-primary/90`,
  outline: `${btnBase} h-10 border border-input bg-card px-4 text-sm hover:bg-accent hover:text-accent-foreground`,
  ghost: `${btnBase} h-10 px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground`,
  icon: `${btnBase} h-9 w-9 text-muted-foreground hover:bg-accent hover:text-foreground`,
}

export const inputCls =
  'flex h-12 w-full rounded-xl border border-input bg-card px-3.5 text-base transition-colors placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-50'

export const labelCls = 'text-sm font-medium'

export const cardCls = 'rounded-2xl border bg-card shadow-sm'

export const badge = {
  outline:
    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
  secondary:
    'inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground',
}

export const SHEET_CLS =
  'modal-scroll relative max-h-[88vh] w-full overflow-y-auto rounded-t-2xl border-t border-border bg-background p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:border'

export type ReportSubKey = 'sales' | 'deliveries' | 'purchases' | 'expenses' | 'profit'

export const REPORT_SUBS: { key: ReportSubKey; label: string }[] = [
  { key: 'sales', label: 'فواتير البيعة' },
  { key: 'deliveries', label: 'تسليم كسر' },
  { key: 'purchases', label: 'شراء كسر' },
  { key: 'expenses', label: 'مصروفات' },
  { key: 'profit', label: 'الربح' },
]

export const PROFIT_TYPE_LABELS: Record<'all' | ProfitType, string> = {
  all: 'كل الأنواع',
  MEN: 'رجالي',
  WOMEN: 'حريمي',
  KASR: 'كسر',
  BULLION: 'سبائك',
  WORKSHOP: 'ورشة',
}

export const PROFIT_TYPE_COLORS: Record<ProfitType, string> = {
  MEN: 'text-primary',
  WOMEN: 'text-emerald-600 dark:text-emerald-400',
  KASR: 'text-amber-600 dark:text-amber-400',
  BULLION: 'text-violet-600 dark:text-violet-400',
  WORKSHOP: 'text-blue-600 dark:text-blue-400',
}

export type ReportPeriodKey = 'day' | 'month' | 'year' | 'range'

export const REPORT_PERIODS: { key: ReportPeriodKey; label: string }[] = [
  { key: 'day', label: 'يومي' },
  { key: 'month', label: 'شهري' },
  { key: 'year', label: 'سنوي' },
  { key: 'range', label: 'رنج مخصص' },
]

export const MOVEMENT_META: Record<
  ReportMovementKind,
  { label: string; icon: ComponentType<{ className?: string }>; iconCls: string }
> = {
  SALE: {
    label: 'بيعة',
    icon: ShoppingCart,
    iconCls: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  },
  RESERVATION: {
    label: 'حجز',
    icon: Clock,
    iconCls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  RETURN: {
    label: 'مرتجع بيع',
    icon: Undo2,
    iconCls: 'bg-red-500/10 text-red-600 dark:text-red-400',
  },
  DELIVERY: {
    label: 'تسليم كسر',
    icon: Send,
    iconCls: 'bg-primary/10 text-primary',
  },
  PURCHASE: {
    label: 'شراء كسر',
    icon: Coins,
    iconCls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  EXPENSE: {
    label: 'مصروف',
    icon: Wallet,
    iconCls: 'bg-red-500/10 text-red-600 dark:text-red-400',
  },
  SUPPLIER_INVOICE: {
    label: 'فاتورة مورد',
    icon: Receipt,
    iconCls: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  },
  SUPPLIER_PAYMENT: {
    label: 'دفعة مورد',
    icon: Coins,
    iconCls: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  },
  MANUAL_SILVER: {
    label: 'تعديل يدوي للفضة',
    icon: Pencil,
    iconCls: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  },
}

export const SILVER_TYPE_LABELS_MOVE: Record<string, string> = {
  MEN: 'رجالي',
  WOMEN: 'حريمي',
  KASR: 'كسر',
}

export const SUMMARY_KINDS: { kind: ReportMovementKind; label: string }[] = [
  { kind: 'SALE', label: 'مبيعات للعملاء' },
  { kind: 'DELIVERY', label: 'تسليم كسر للتجار' },
  { kind: 'PURCHASE', label: 'شراء كسر' },
  { kind: 'EXPENSE', label: 'مصروفات' },
  { kind: 'SUPPLIER_INVOICE', label: 'فواتير موردين (استلام فضة)' },
  { kind: 'MANUAL_SILVER', label: 'تعديل يدوي للفضة' },
]

export const REPORT_SECTIONS: Array<{ kind: ReportMovementKind; title: string }> = [
  { kind: 'SALE', title: 'المبيعات' },
  { kind: 'RESERVATION', title: 'الحجوزات' },
  { kind: 'RETURN', title: 'المرتجعات' },
  { kind: 'EXPENSE', title: 'المصروفات' },
  { kind: 'SUPPLIER_PAYMENT', title: 'الدفعات' },
  { kind: 'SUPPLIER_INVOICE', title: 'فواتير الموردين' },
]

export const REPORT_ORDINALS = [
  'رابعاً',
  'خامساً',
  'سادساً',
  'سابعاً',
  'ثامناً',
  'تاسعاً',
  'عاشراً',
]
