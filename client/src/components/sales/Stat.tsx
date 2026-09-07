import { fmt } from '@/utils/sales'

export function Stat({
  label,
  count,
  value,
  tone,
}: {
  label: string
  count?: number
  value?: number
  tone: 'emerald' | 'primary' | 'amber' | 'red'
}) {
  const toneCls = {
    emerald: 'text-emerald-600 dark:text-emerald-400',
    primary: 'text-primary',
    amber: 'text-amber-600 dark:text-amber-400',
    red: 'text-red-600 dark:text-red-400',
  }[tone]
  return (
    <div className="rounded-xl border bg-muted/40 px-4 py-3">
      <div className="flex items-center justify-between gap-1">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        {count != null && (
          <span className="text-[10px] text-muted-foreground">{count} عملية</span>
        )}
      </div>
      <p dir="ltr" className={`text-lg font-bold tabular-nums ${toneCls}`}>
        {value != null ? fmt(value) : '—'}
      </p>
    </div>
  )
}
