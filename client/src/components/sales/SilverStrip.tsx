import { memo } from 'react'
import { Stagger, StaggerItem } from '@/components/motion'
import { AnimatedNumber } from '@/components/AnimatedNumber'
import { fmt, round3 } from '@/utils/sales'
import type { Silver } from '@/lib/types'

export const SilverStrip = memo(function SilverStrip({
  silver,
  avg,
}: {
  silver: Silver | null
  avg?: { men: number; women: number; kasr: number; bullion: number } | null
}) {
  const men = silver?.menGrams ?? 0
  const women = silver?.womenGrams ?? 0
  const kasr = silver?.kasrGrams ?? 0
  const bullion = silver?.bullionGrams ?? 0
  const rows = [
    { label: 'رجالي', value: men, avg: avg?.men },
    { label: 'حريمي', value: women, avg: avg?.women },
    { label: 'كسر', value: kasr, avg: avg?.kasr },
    { label: 'سبائك (محيّف)', value: bullion, avg: avg?.bullion },
    {
      label: 'الإجمالي',
      value: round3(men + women + kasr + bullion),
      total: true,
    },
  ]
  return (
    <Stagger className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {rows.map((r) => (
        <StaggerItem key={r.label}>
          <div
            className={
              r.total
                ? 'rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5 text-center'
                : 'rounded-xl border bg-muted/40 px-3 py-2.5 text-center'
            }
          >
            <p
              className={
                r.total
                  ? 'text-[11px] font-medium text-primary'
                  : 'text-[11px] text-muted-foreground'
              }
            >
              {r.label}
            </p>
            <p dir="ltr" className="text-base font-bold tabular-nums">
              <AnimatedNumber value={r.value} format={fmt} />{' '}
              <span className="text-[10px] font-normal text-muted-foreground">
                جم
              </span>
            </p>
            {typeof r.avg === 'number' && r.avg > 0 && (
              <p dir="ltr" className="mt-0.5 w-full text-right text-[10px] leading-tight text-muted-foreground">
                <span className="font-normal">متوسط سعر الجرام </span>
                <span className="font-semibold tabular-nums text-primary">
                  <AnimatedNumber value={r.avg} format={fmt} />
                </span>
              </p>
            )}
          </div>
        </StaggerItem>
      ))}
    </Stagger>
  )
})
