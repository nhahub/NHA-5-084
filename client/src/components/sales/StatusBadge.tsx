import { badge } from '@/constants/sales'
import { SALE_STATUS_LABELS, type SaleStatus } from '@/lib/types'

export function StatusBadge({ status }: { status: SaleStatus }) {
  const cls =
    status === 'COMPLETED'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
      : status === 'RESERVED'
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
        : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400'
  return <span className={`${badge.outline} ${cls}`}>{SALE_STATUS_LABELS[status]}</span>
}
