import { cn } from '@/lib/utils'

export function GoalsDonut({
  percentage,
  size = 76,
  strokeWidth = 9,
  className,
  barClass = 'stroke-primary',
  trackClass = 'stroke-muted',
}: {
  percentage: number
  size?: number
  strokeWidth?: number
  barClass?: string
  trackClass?: string
  className?: string
}) {
  const r = (size - strokeWidth) / 2
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, percentage))
  return (
    <div
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={strokeWidth}
          className={trackClass}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`}
          className={cn('transition-all duration-500', barClass)}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-sm font-bold tabular-nums text-foreground">
          {Math.round(pct)}%
        </span>
      </div>
    </div>
  )
}