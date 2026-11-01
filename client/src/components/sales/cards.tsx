import { Trash2, Wallet } from 'lucide-react'
import { badge, btn, cardCls } from '@/constants/sales'
import { fmt, round3 } from '@/utils/sales'
import { PaymentBadges } from '@/components/sales/PaymentChips'
import {
  EXPENSE_CATEGORY_LABELS,
  SCRAP_DELIVERY_SOURCE_LABELS,
  type Expense,
  type ScrapDelivery,
  type ScrapPurchase,
} from '@/lib/types'

export function DeliveryCard({ d }: { d: ScrapDelivery }) {
  return (
    <section className={cardCls}>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">
              تسليم كسر #{d.id}
              <span className={`${badge.outline} ms-2`}>
                {SCRAP_DELIVERY_SOURCE_LABELS[d.sourceType] ?? d.sourceType}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(d.createdAt).toLocaleString('ar-EG')} ·{' '}
              {d.user?.name ?? '—'}
            </p>
          </div>
          <p dir="ltr" className="text-lg font-bold tabular-nums">
            {fmt(d.total)} جنيه
          </p>
        </div>
        <PaymentBadges methods={d.paymentMethods} />
        <div className="grid gap-1 rounded-xl border px-3 py-2 text-xs tabular-nums sm:grid-cols-2">
          <span className="text-muted-foreground">
            الوزن{' '}
            <b dir="ltr">
              {fmt(d.weightGrams)} جم × {fmt(d.pricePerGram)}
            </b>
          </span>
          <span className="text-muted-foreground">
            متوسط الشراء <b dir="ltr">{fmt(d.avgCostPerGram)} /جم</b>
          </span>
          <span className="text-muted-foreground">
            التكلفة <b dir="ltr">{fmt(d.costTotal)}</b>
          </span>
          <span
            className={
              d.profit >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }
          >
            {d.profit >= 0 ? 'الربح' : 'الخسارة'}{' '}
            <b dir="ltr">
              {d.profit >= 0 ? '+' : ''}
              {fmt(d.profit)}
            </b>
          </span>
        </div>
        {d.note && <p className="text-xs text-muted-foreground">ملاحظة: {d.note}</p>}
      </div>
    </section>
  )
}

export function PurchaseCard({ p }: { p: ScrapPurchase }) {
  const sumRef = round3(p.items.reduce((s, it) => s + it.refinedWeightGrams, 0))
  return (
    <section className={cardCls}>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">شراء كسر #{p.id}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(p.createdAt).toLocaleString('ar-EG')} ·{' '}
              {p.user?.name ?? '—'}
            </p>
          </div>
          <p dir="ltr" className="text-lg font-bold tabular-nums">
            {fmt(p.total)} جنيه
          </p>
        </div>
        <PaymentBadges methods={p.paymentMethods} />
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs text-muted-foreground">
          <span>{p.items.length} قطعة</span>
          <span dir="ltr" className="tabular-nums">
            الوزن بعد التحييف {fmt(sumRef)} جم
          </span>
        </div>
        {p.note && <p className="text-xs text-muted-foreground">ملاحظة: {p.note}</p>}
      </div>
    </section>
  )
}

export function ExpenseCard({ e, onDelete }: { e: Expense; onDelete?: () => void }) {
  const title = e.category === 'GOAL' && e.goalName ? `هدف · ${e.goalName}` : EXPENSE_CATEGORY_LABELS[e.category]
  return (
    <section className={cardCls}>
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/10">
            <Wallet className="h-5 w-5 text-red-600 dark:text-red-400" />
          </div>
          <div>
            <p className="font-semibold">{title}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(e.createdAt).toLocaleString('ar-EG')} · {e.user?.name ?? '—'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <p
            dir="ltr"
            className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400"
          >
            − {fmt(e.amount)} جنيه
          </p>
          {onDelete && e.goalPaymentId == null && (
            <button
              type="button"
              onClick={onDelete}
              className={btn.icon}
              aria-label="حذف المصروف"
              title="حذف المصروف"
            >
              <Trash2 className="h-4 w-4 text-red-600" />
            </button>
          )}
        </div>
      </div>
      {e.note && (
        <div className="px-4 pb-3">
          <p className="text-xs text-muted-foreground">ملاحظة: {e.note}</p>
        </div>
      )}
    </section>
  )
}
