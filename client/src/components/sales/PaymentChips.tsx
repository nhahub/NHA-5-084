import { badge, PAYMENT_METHODS } from '@/constants/sales'
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from '@/lib/types'

export function PaymentChips({
  value,
  onChange,
}: {
  value: PaymentMethod[]
  onChange: (v: PaymentMethod[]) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {PAYMENT_METHODS.map((m) => {
        const active = value.includes(m)
        return (
          <button
            key={m}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange(active ? value.filter((x) => x !== m) : [...value, m])
            }
            className={
              active
                ? 'h-10 rounded-xl border-2 border-primary bg-primary px-4 text-sm font-semibold text-primary-foreground'
                : 'h-10 rounded-xl border border-input bg-card px-4 text-sm font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground'
            }
          >
            {PAYMENT_METHOD_LABELS[m]}
          </button>
        )
      })}
    </div>
  )
}

export function PaymentBadges({ methods }: { methods: PaymentMethod[] | undefined }) {
  if (!methods || methods.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {methods.map((m) => (
        <span key={m} className={badge.outline}>
          {PAYMENT_METHOD_LABELS[m]}
        </span>
      ))}
    </div>
  )
}
