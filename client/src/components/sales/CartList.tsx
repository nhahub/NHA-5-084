import { memo } from 'react'
import { ShoppingCart, Trash2 } from 'lucide-react'
import { badge, btn } from '@/constants/sales'
import { categoryTypeLabel, fmt } from '@/utils/sales'
import type { CartItem } from '@/types/sales'

export const CartList = memo(function CartList({
  cart,
  onRemove,
}: {
  cart: CartItem[]
  onRemove: (key: string) => void
}) {
  if (cart.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <ShoppingCart className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">لم تضف أي منتج بعد</p>
      </div>
    )
  }
  return (
    <div className="space-y-2.5">
      {cart.map((it) => (
        <div
          key={it.key}
          className="flex items-center justify-between gap-3 rounded-xl border bg-muted/30 px-3.5 py-3 transition-colors hover:border-primary/50"
        >
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
              {it.categoryName}
              <span className={badge.secondary}>
                {categoryTypeLabel(it.categoryType)}
              </span>
              {it.carat && <span className={badge.outline}>{it.carat}</span>}
              {it.bullionTypeName && (
                <span className={badge.outline}>{it.bullionTypeName}</span>
              )}
            </p>
            <p
              dir="ltr"
              className="mt-1 text-xs tabular-nums text-muted-foreground"
            >
              {it.categoryType === 'BULLION'
                ? `${it.bullionCount} × ${fmt(it.weightPerBullion ?? 0)} جم = ${fmt(it.originalGrams ?? 0)} جم خام`
                : it.categoryType === 'WORKSHOP'
                  ? `نصيب الورشة ${fmt(it.workshopShare ?? 0)} ج`
                  : it.weightGrams > 0
                    ? `${fmt(it.weightGrams)} جم × ${fmt(it.pricePerGram)} = `
                    : ''}
              <span className="font-semibold text-foreground">
                {fmt(it.price)}
              </span>{' '}
              جنيه
              {it.categoryType === 'ITEM' && it.carat && it.carat !== '925' && (
                <span className="text-primary">
                  {' '}
                  · يُخصم المحيّف {fmt(it.refinedGrams ?? 0)} جم
                </span>
              )}
              {it.categoryType === 'ITEM' && it.costPrice != null && (
                <span className="text-emerald-600 dark:text-emerald-400">
                  {' '}
                  · تكلفة {fmt(it.costPrice)} ج · ربح{' '}
                  {fmt(it.price - it.costPrice)} ج
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRemove(it.key)}
            className={btn.icon}
            aria-label="حذف المنتج"
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </button>
        </div>
      ))}
    </div>
  )
})
