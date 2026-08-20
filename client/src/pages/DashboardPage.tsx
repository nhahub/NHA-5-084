import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Activity,
  AlertTriangle,
  BadgeDollarSign,
  Building2,
  CalendarDays,
  Coins,
  CreditCard,
  Crown,
  FileText,
  Gem,
  Info,
  Landmark,
  Package,
  Scale,
  Send,
  ShoppingBag,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useBranches } from '@/lib/useBranches'
import { getSocket } from '@/lib/socket'
import type {
  DashboardActivity,
  DashboardBranchRow,
  DashboardSummary,
  DashboardSupplier,
  DashboardTopItem,
  SalesTrendPoint,
} from '@/lib/types'
import { EASE_OUT, FadeIn, Stagger, StaggerItem } from '@/components/motion'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const fmtG = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })

type PeriodKey = 'today' | '7d' | '30d' | 'month' | 'all'
const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'اليوم' },
  { key: '7d', label: 'آخر 7 أيام' },
  { key: '30d', label: 'آخر 30 يوم' },
  { key: 'month', label: 'هذا الشهر' },
  { key: 'all', label: 'كل الوقت' },
]

function periodRange(key: PeriodKey): { from?: string; to?: string } {
  const now = new Date()
  if (key === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    return { from: start.toISOString() }
  }
  if (key === '7d') return { from: new Date(now.getTime() - 7 * 86400000).toISOString() }
  if (key === '30d') return { from: new Date(now.getTime() - 30 * 86400000).toISOString() }
  if (key === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    return { from: start.toISOString() }
  }
  return {}
}

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const ACTIVITY_META: Record<
  DashboardActivity['kind'],
  { label: string; icon: typeof Send; cls: string }
> = {
  SALE: { label: 'بيعة', icon: ShoppingBag, cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  RESERVATION: { label: 'حجز', icon: Package, cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  DELIVERY: { label: 'تسليم كسر', icon: Send, cls: 'bg-primary/15 text-primary' },
  PURCHASE: { label: 'شراء كسر', icon: Coins, cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  EXPENSE: { label: 'مصروف', icon: Wallet, cls: 'bg-red-500/15 text-red-600 dark:text-red-400' },
  SUPPLIER_INVOICE: { label: 'فاتورة مورد', icon: FileText, cls: 'bg-purple-500/15 text-purple-600 dark:text-purple-400' },
  SUPPLIER_PAYMENT: { label: 'دفعة مورد', icon: CreditCard, cls: 'bg-teal-500/15 text-teal-600 dark:text-teal-400' },
  MANUAL_SILVER: { label: 'فضة', icon: Scale, cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-400' },
}

const INSIGHT_META: Record<
  DashboardSummary['insights'][number]['type'],
  { icon: typeof Info; cls: string; ring: string }
> = {
  positive: { icon: TrendingUp, cls: 'text-emerald-600 dark:text-emerald-400', ring: 'border-emerald-500/30' },
  warning: { icon: AlertTriangle, cls: 'text-amber-600 dark:text-amber-400', ring: 'border-amber-500/30' },
  negative: { icon: TrendingDown, cls: 'text-red-600 dark:text-red-400', ring: 'border-red-500/30' },
  info: { icon: Info, cls: 'text-sky-600 dark:text-sky-400', ring: 'border-sky-500/30' },
}

function KpiCard({
  label,
  value,
  suffix = 'ج.م',
  sub,
  icon: Icon,
  iconCls,
  valueCls = '',
  delay = 0,
}: {
  label: string
  value: string
  suffix?: string
  sub?: string
  icon: typeof Send
  iconCls: string
  valueCls?: string
  delay?: number
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT, delay }}
    >
      <Card className="h-full">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle>
          <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${iconCls}`}>
            <Icon className="h-4 w-4" />
          </span>
        </CardHeader>
        <CardContent>
          <p className={`text-2xl font-bold tabular-nums ${valueCls}`} dir="ltr">
            {value}
            <span className="ms-1 text-xs font-normal text-muted-foreground">{suffix}</span>
          </p>
          {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
        </CardContent>
      </Card>
    </motion.div>
  )
}

function HBar({
  label,
  value,
  max,
  barCls,
  textCls,
  delay = 0,
  link,
}: {
  label: string
  value: number
  max: number
  barCls: string
  textCls?: string
  delay?: number
  link?: string
}) {
  const pct = max > 0 ? Math.max((value / max) * 100, value > 0 ? 1.5 : 0) : 0
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-1 font-medium">
          {link ? (
            <Link
              to={link}
              className="truncate text-primary hover:underline"
            >
              {label}
            </Link>
          ) : (
            <span className="truncate">{label}</span>
          )}
        </span>
        <b dir="ltr" className={`shrink-0 tabular-nums ${textCls ?? ''}`}>
          {fmt(value)}
        </b>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <motion.div
          className={`h-full rounded-full ${barCls}`}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: EASE_OUT, delay }}
        />
      </div>
    </div>
  )
}

const SILVER_SEGMENTS = [
  { key: 'men', label: 'رجالي', color: '#0EA5E9' },
  { key: 'women', label: 'حريمي', color: '#EC4899' },
  { key: 'kasr', label: 'كسر', color: '#F59E0B' },
  { key: 'bullion', label: 'سبائك', color: '#8B5CF6' },
] as const

function DonutChart({
  segments,
  size = 150,
  thickness = 22,
  centerTop,
  centerBottom,
}: {
  segments: { label: string; value: number; color: string }[]
  size?: number
  thickness?: number
  centerTop?: string
  centerBottom?: string
}) {
  const total = segments.reduce((a, s) => a + s.value, 0)
  const r = (size - thickness) / 2
  const C = 2 * Math.PI * r
  let acc = 0
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-muted)" strokeWidth={thickness} />
        {total > 0 &&
          segments.map((s) => {
            const len = (s.value / total) * C
            const el = (
              <circle
                key={s.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={thickness}
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-acc}
              />
            )
            acc += len
            return (
              <motion.g key={s.label} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, ease: EASE_OUT }}>
                {el}
              </motion.g>
            )
          })}
      </svg>
      {total > 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {centerTop && (
            <span className="text-xl font-bold tabular-nums" dir="ltr">
              {centerTop}
            </span>
          )}
          {centerBottom && <span className="text-[11px] text-muted-foreground">{centerBottom}</span>}
        </div>
      )}
    </div>
  )
}

function BranchSilverPie({ row, delay = 0 }: { row: DashboardBranchRow; delay?: number }) {
  const segs = SILVER_SEGMENTS.map((s) => ({ label: s.label, value: row.silver[s.key], color: s.color }))
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT, delay }}
      className="flex items-center gap-4 rounded-xl border bg-card p-4"
    >
      <DonutChart
        segments={segs}
        centerTop={fmtG(row.silver.total)}
        centerBottom={row.silver.total > 0 ? 'جم' : 'بدون مخزون'}
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Link
          to={`/branches/${row.id}/silver`}
          className="block truncate text-sm font-semibold text-primary hover:underline"
        >
          {row.name}
        </Link>
        {segs.map((s) => (
          <div key={s.label} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
              {s.label}
            </span>
            <b dir="ltr" className="tabular-nums text-muted-foreground">
              {fmtG(s.value)} جم
            </b>
          </div>
        ))}
      </div>
    </motion.div>
  )
}

function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return pts[0] ? `M ${pts[0].x} ${pts[0].y}` : ''
  let d = `M ${pts[0].x} ${pts[0].y}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`
  }
  return d
}

function fmtTrendLabel(label: string): string {
  const [y, m, d] = label.split('-').map(Number)
  if (!m) return String(y)
  if (!d) return new Date(y, m - 1, 1).toLocaleString('ar-EG', { month: 'short', year: 'numeric' })
  return new Date(y, m - 1, d).toLocaleString('ar-EG', { day: 'numeric', month: 'short' })
}

function LineChart({ points, color = '#723EC3', height = 250 }: { points: SalesTrendPoint[]; color?: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 620
  const H = height
  const padX = 12
  const padY = 26
  const max = Math.max(...points.map((p) => p.value), 0) * 1.12 || 1
  const n = points.length
  const x = (i: number) => padX + (i / Math.max(n - 1, 1)) * (W - padX * 2)
  const y = (v: number) => H - padY - (v / max) * (H - padY * 2)
  const pts = points.map((p, i) => ({ x: x(i), y: y(p.value) }))
  const line = smoothPath(pts)
  const area = n > 1 ? `${line} L ${pts[n - 1].x} ${H - padY} L ${pts[0].x} ${H - padY} Z` : ''
  const gridY = [0, 0.25, 0.5, 0.75, 1].map((f) => H - padY - f * (H - padY * 2))
  const tickIdx = n <= 6 ? points.map((_, i) => i) : [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round((3 * (n - 1)) / 4), n - 1]
  const hv = hover != null ? points[hover] : null

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * W
    const idx = Math.round(((px - padX) / (W - padX * 2)) * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, idx)))
  }

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-crosshair"
        style={{ height }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {gridY.map((gy, i) => (
          <g key={i}>
            <line x1={padX} y1={gy} x2={W - padX} y2={gy} stroke="var(--color-border)" strokeWidth="1" strokeDasharray="3 4" />
            <text x={W - padX} y={gy - 4} textAnchor="end" className="fill-muted-foreground" fontSize="10">
              {fmt(max * (1 - i / 4))}
            </text>
          </g>
        ))}
        {area && <path d={area} fill="url(#trendFill)" />}
        {n > 1 && (
          <motion.path
            d={line}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.8, ease: EASE_OUT }}
          />
        )}
        {tickIdx.map((ti) => (
          <text key={ti} x={x(ti)} y={H - 6} textAnchor="middle" className="fill-muted-foreground" fontSize="10">
            {fmtTrendLabel(points[ti].label)}
          </text>
        ))}
        {hv && hover != null && (
          <g>
            <line x1={pts[hover].x} y1={padY} x2={pts[hover].x} y2={H - padY} stroke={color} strokeWidth="1" strokeDasharray="2 3" />
            <circle cx={pts[hover].x} cy={pts[hover].y} r="5" fill={color} stroke="var(--color-card)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hv && hover != null && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border bg-popover px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: `${Math.max(8, Math.min(92, (pts[hover].x / W) * 100))}%`, top: `${Math.max(8, (pts[hover].y / H) * 100)}%` }}
        >
          <p className="font-medium">{fmtTrendLabel(hv.label)}</p>
          <p className="tabular-nums text-muted-foreground" dir="ltr">
            {fmt(hv.value)} ج.م
          </p>
        </div>
      )}
    </div>
  )
}

function TopItemRow({ rank, item, delay = 0 }: { rank: number; item: DashboardTopItem; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT, delay }}
      className="flex items-center gap-3"
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
          rank === 1
            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            : 'bg-muted text-muted-foreground'
        }`}
      >
        {rank}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.name}</p>
        <p className="text-[11px] text-muted-foreground">
          {item.type === 'WORKSHOP' ? 'خدمة' : 'قطعة'} · {item.count} عملية
          {item.grams > 0 ? ` · ${fmtG(item.grams)} جم` : ''}
        </p>
      </div>
      <div className="shrink-0 text-left">
        <p className="text-sm font-bold tabular-nums" dir="ltr">
          {fmt(item.profit)}
        </p>
        <p className="text-[11px] text-muted-foreground" dir="ltr">
          {fmt(item.sales)} ج.م
        </p>
      </div>
    </motion.div>
  )
}

function ActivityRow({ act, delay = 0 }: { act: DashboardActivity; delay?: number }) {
  const meta = ACTIVITY_META[act.kind]
  const Icon = meta.icon
  const positive = (act.money ?? 0) >= 0
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE_OUT, delay }}
      className="flex items-center gap-3"
    >
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.cls}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {act.title}
          {act.branch ? <span className="text-muted-foreground"> — {act.branch}</span> : null}
        </p>
        <p className="truncate text-[11px] text-muted-foreground">
          {fmtDate(act.time)}
          {act.user ? ` · ${act.user}` : ''}
        </p>
      </div>
      <div className="shrink-0 text-left">
        {act.money != null && (
          <p
            dir="ltr"
            className={`text-sm font-bold tabular-nums ${
              positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {positive ? '+' : ''}
            {fmt(act.money)}
          </p>
        )}
        {act.silverDelta != null && (
          <p
            dir="ltr"
            className={`text-[11px] font-medium tabular-nums ${
              act.silverDelta >= 0 ? 'text-sky-600 dark:text-sky-400' : 'text-muted-foreground'
            }`}
          >
            {act.silverDelta >= 0 ? '+' : ''}
            {fmtG(act.silverDelta)} جم
          </p>
        )}
      </div>
    </motion.div>
  )
}

const PAY_METHOD_LABELS: Record<string, string> = { EGP: 'ج.م', USD: 'دولار', SILVER: 'فضة' }
const PAY_METHOD_ICONS: Record<string, typeof Send> = { EGP: Landmark, USD: BadgeDollarSign, SILVER: Scale }

function SupplierCard({ s, delay = 0 }: { s: DashboardSupplier; delay?: number }) {
  const methods = Object.keys(s.byMethod)
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE_OUT, delay }}
      className="rounded-lg border bg-muted/30 p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-400">
            <Truck className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">{s.name}</p>
            <p className="text-[11px] text-muted-foreground">
              عدد الفواتير {fmt(s.invoicesCount)} فاتورة
            </p>
          </div>
        </div>
        <div className="shrink-0 text-left">
          <p className="text-[11px] text-muted-foreground">متوسط سعر الجرام</p>
          <p dir="ltr" className="text-lg font-bold tabular-nums text-primary">
            {s.avgPricePerGram != null ? fmt(s.avgPricePerGram) : '—'}
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-center">
        <div className="rounded-lg bg-background/60 p-2">
          <p className="text-[11px] text-muted-foreground">وزن الفضة المستلمة</p>
          <p dir="ltr" className="mt-0.5 text-base font-bold tabular-nums">
            {fmtG(s.weightGrams)} <span className="text-xs font-normal text-muted-foreground">جم</span>
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground" dir="ltr">
            رجالي {fmtG(s.menGrams)} · حريمي {fmtG(s.womenGrams)} جم
          </p>
        </div>
        <div className="rounded-lg bg-background/60 p-2">
          <p className="text-[11px] text-muted-foreground">إجمالي المقدمات</p>
          <p dir="ltr" className="mt-0.5 text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {fmt(s.advances)} <span className="text-xs font-normal text-muted-foreground">ج.م</span>
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-1.5 border-t pt-3">
        {methods.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">لا توجد دفعات في هذه الفترة</p>
        ) : (
          Object.entries(s.byMethod).map(([m, v]) => {
            const Icon = PAY_METHOD_ICONS[m] ?? Scale
            return (
              <div key={m} className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Icon className="h-3.5 w-3.5" />
                  دفعات {PAY_METHOD_LABELS[m]}
                </span>
                <span dir="ltr" className="tabular-nums">
                  {fmt(v.amount)} {PAY_METHOD_LABELS[m]}
                  <span className="mr-1 text-muted-foreground">= {fmt(v.egpValue)} ج.م</span>
                </span>
              </div>
            )
          })
        )}
        <div className="flex items-center justify-between border-t pt-1.5 text-[11px] font-medium">
          <span className="text-muted-foreground">إجمالي الدفعات</span>
          <span dir="ltr" className="tabular-nums">
            {fmt(s.paidEgpValue)} ج.م
          </span>
        </div>
      </div>
    </motion.div>
  )
}

export default function DashboardPage() {
  const { branches, loading: branchesLoading } = useBranches()
  const [branchFilter, setBranchFilter] = useState<'all' | number>('all')
  const [period, setPeriod] = useState<PeriodKey>('30d')
  const [data, setData] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [silverBranch, setSilverBranch] = useState<'all' | number>('all')
  const [trend, setTrend] = useState<SalesTrendPoint[]>([])
  const [trendGran, setTrendGran] = useState<'year' | 'month' | 'day'>('month')
  const [trendLoading, setTrendLoading] = useState(true)

  const query = useMemo(() => {
    const params = new URLSearchParams()
    if (branchFilter !== 'all') params.set('branchId', String(branchFilter))
    const r = periodRange(period)
    if (r.from) params.set('from', r.from)
    if (r.to) params.set('to', r.to)
    return params.toString()
  }, [branchFilter, period])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<DashboardSummary>(`/dashboard/summary${query ? `?${query}` : ''}`)
      setData(data)
    } finally {
      setLoading(false)
    }
  }, [query])

  const trendQuery = useMemo(() => {
    const params = new URLSearchParams()
    if (branchFilter !== 'all') params.set('branchId', String(branchFilter))
    params.set('granularity', trendGran)
    return params.toString()
  }, [branchFilter, trendGran])

  const loadTrend = useCallback(async () => {
    setTrendLoading(true)
    try {
      const d = await api.get<{ points: SalesTrendPoint[] }>(`/dashboard/trend?${trendQuery}`)
      setTrend(d.points)
    } finally {
      setTrendLoading(false)
    }
  }, [trendQuery])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    loadTrend()
  }, [loadTrend])

  useEffect(() => {
    const s = getSocket()
    const evs = [
      'sale:created',
      'sale:updated',
      'sale:completed',
      'sale:returned',
      'expense:created',
      'expense:deleted',
      'scrap:created',
      'scrap:delivered',
      'silver:updated',
      'branch:created',
      'branch:updated',
      'branch:deleted',
    ]
    const handler = () => {
      load()
      loadTrend()
    }
    for (const ev of evs) s.on(ev, handler)
    return () => {
      for (const ev of evs) s.off(ev, handler)
    }
  }, [load, loadTrend])

  useEffect(() => {
    if (branchFilter !== 'all' && !branches.some((b) => b.id === branchFilter)) {
      setBranchFilter('all')
    }
  }, [branches, branchFilter])

  const kpis = data?.kpis

  if (branchesLoading || (loading && !data)) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-9 w-32" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    )
  }

  if (!kpis) {
    return (
      <div className="space-y-6">
        <FadeIn>
          <h1 className="text-2xl font-bold">لوحة التحكم</h1>
        </FadeIn>
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
            <Gem className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium">لا توجد بيانات لعرضها</p>
            <p className="text-sm text-muted-foreground">لم تحدث أي عمليات في هذه الفترة بعد.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const profitCls = kpis.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
  const netCls = kpis.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
  const maxSales = Math.max(...data.byBranch.map((b) => b.sales), 0)
  const profitRanked = [...data.byBranch].sort((a, b) => b.profit - a.profit)
  const maxProfit = Math.max(...profitRanked.map((b) => Math.max(b.profit, 0)), 0)

  return (
    <div className="space-y-6">
      <FadeIn>
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-bold">لوحة التحكم</h1>
          <p className="text-sm text-muted-foreground">
            نظرة شاملة على أداء النظام والفروع — مبيعات، ربح، مصروفات، فضة، وأحدث الأنشطة
          </p>
        </div>
      </FadeIn>

      {/* Slicers */}
      <FadeIn delay={0.05}>
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 py-3">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Building2 className="h-4 w-4" />
              <span>الفرع</span>
            </div>
            <select
              aria-label="اختيار الفرع"
              value={branchFilter === 'all' ? 'all' : String(branchFilter)}
              onChange={(e) => setBranchFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <option value="all">كل الفروع</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <span className="ms-auto flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <CalendarDays className="h-4 w-4" />
              <span>الفترة</span>
            </span>
            <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
              {PERIODS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriod(p.key)}
                  aria-pressed={period === p.key}
                  className={
                    period === p.key
                      ? 'rounded-md bg-background px-3 py-1 text-xs font-semibold shadow-sm'
                      : 'rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </FadeIn>

      {/* KPIs */}
      <Stagger className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="إجمالي المبيعات"
          value={fmt(kpis.sales)}
          sub={`${kpis.salesCount} فاتورة`}
          icon={BadgeDollarSign}
          iconCls="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
        />
        <KpiCard
          label="الربح"
          value={fmt(kpis.profit)}
          sub={`بعد خصم المصروفات · بنسبة ${kpis.profitRate}% من المبيعات`}
          icon={TrendingUp}
          iconCls="bg-primary/15 text-primary"
          valueCls={profitCls}
        />
        <KpiCard
          label="المصروفات"
          value={fmt(kpis.expenses)}
          sub={`${kpis.expensesCount} مصروف`}
          icon={Wallet}
          iconCls="bg-red-500/15 text-red-600 dark:text-red-400"
        />
        <KpiCard
          label="صافي الإيرادات"
          value={fmt(kpis.net)}
          sub="مبيعات + تسليم − شراء − مصروفات"
          icon={Landmark}
          iconCls="bg-sky-500/15 text-sky-600 dark:text-sky-400"
          valueCls={netCls}
        />
        <KpiCard
          label="شراء كسر"
          value={fmt(kpis.purchases)}
          sub={`${kpis.purchasesCount} عملية`}
          icon={Coins}
          iconCls="bg-amber-500/15 text-amber-600 dark:text-amber-400"
        />
        <KpiCard
          label="تسليم كسر"
          value={fmt(kpis.deliveries)}
          sub={`${kpis.deliveriesCount} عملية`}
          icon={Send}
          iconCls="bg-primary/15 text-primary"
        />
      </Stagger>

      {/* Insights */}
      {data.insights.length > 0 && (
        <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.insights.map((ins, i) => {
            const meta = INSIGHT_META[ins.type]
            const Icon = meta.icon
            return (
              <StaggerItem key={i}>
                <div className={`flex items-start gap-3 rounded-xl border ${meta.ring} bg-card p-4`}>
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted ${meta.cls}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{ins.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{ins.detail}</p>
                  </div>
                </div>
              </StaggerItem>
            )
          })}
        </Stagger>
      )}

      {/* Branch charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <FadeIn>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-500" />
                مبيعات الفروع
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.byBranch.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">لا توجد فروع</p>
              ) : (
                data.byBranch.map((b, i) => (
                  <HBar
                    key={b.id}
                    label={b.name}
                    value={b.sales}
                    max={maxSales}
                    delay={0.08 * i}
                    barCls={i === 0 ? 'bg-gradient-to-l from-[#8B5CF6] to-[#723EC3]' : 'bg-primary/40'}
                    textCls={i === 0 ? 'text-primary' : ''}
                    link={`/branches/${b.id}/sales`}
                  />
                ))
              )}
            </CardContent>
          </Card>
        </FadeIn>

        <FadeIn delay={0.05}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-500" />
                ربح الفروع
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.byBranch.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">لا توجد فروع</p>
              ) : (
                profitRanked.map((b, i) => (
                  <HBar
                    key={b.id}
                    label={b.name}
                    value={b.profit}
                    max={maxProfit}
                    delay={0.08 * i}
                    barCls={b.profit >= 0 ? 'bg-emerald-500/70' : 'bg-red-500/70'}
                    textCls={b.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}
                    link={`/branches/${b.id}/sales`}
                  />
                ))
              )}
            </CardContent>
          </Card>
        </FadeIn>
      </div>

      {/* Sales trend */}
      <FadeIn delay={0.05}>
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                اتجاه المبيعات
              </CardTitle>
              <div className="flex gap-1 rounded-lg bg-muted p-1">
                {(
                  [
                    ['year', 'بالسنة'],
                    ['month', 'بالشهر'],
                    ['day', 'باليوم'],
                  ] as const
                ).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTrendGran(k)}
                    aria-pressed={trendGran === k}
                    className={
                      trendGran === k
                        ? 'rounded-md bg-background px-3 py-1 text-xs font-semibold shadow-sm'
                        : 'rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground'
                    }
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {trendLoading && trend.length === 0 ? (
              <Skeleton className="h-64 w-full" />
            ) : trend.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">لا توجد بيانات مبيعات في هذه الفترة</p>
            ) : (
              <LineChart points={trend} />
            )}
          </CardContent>
        </Card>
      </FadeIn>

      {/* Silver inventory */}
      <FadeIn delay={0.05}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-primary" />
              مخزون الفضة بالجرام — حسب الفرع
            </CardTitle>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              {SILVER_SEGMENTS.map((s) => (
                <span key={s.key} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} /> {s.label}
                </span>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-4 sm:hidden">
              <select
                aria-label="اختيار فرع الفضة"
                value={silverBranch === 'all' ? 'all' : String(silverBranch)}
                onChange={(e) => setSilverBranch(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="all">كل الفروع</option>
                {data.byBranch.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            {data.byBranch.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">لا توجد فروع</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {data.byBranch.map((b, i) => (
                  <div key={b.id} className={silverBranch === 'all' || silverBranch === b.id ? '' : 'hidden sm:block'}>
                    <BranchSilverPie row={b} delay={0.08 * i} />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </FadeIn>

      {/* Top items + silver ops */}
      <div className="grid gap-6 lg:grid-cols-2">
        <FadeIn>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Gem className="h-4 w-4 text-primary" />
                الأكثر ربحًا — أصناف وخدمات
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.topItems.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">لا توجد مبيعات في هذه الفترة</p>
              ) : (
                data.topItems.map((it, i) => <TopItemRow key={it.id} rank={i + 1} item={it} delay={0.05 * i} />)
              )}
            </CardContent>
          </Card>
        </FadeIn>

        <div className="space-y-6">
          <FadeIn>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  الأكثر مبيعًا
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.topSold.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">لا توجد مبيعات في هذه الفترة</p>
                ) : (
                  data.topSold.map((it, i) => <TopItemRow key={it.id} rank={i + 1} item={it} delay={0.05 * i} />)
                )}
              </CardContent>
            </Card>
          </FadeIn>

          <FadeIn delay={0.05}>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-primary" />
                  متوسطات عمليات الفضة
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">متوسط شراء الكسر /جم</p>
                  <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-primary">
                    {data.silverOps.kasrBuy.avg != null ? fmt(data.silverOps.kasrBuy.avg) : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                    {fmtG(data.silverOps.kasrBuy.grams)} جم · {fmt(data.silverOps.kasrBuy.money)} ج.م
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">متوسط بيع الجرام (بيعة)</p>
                  <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-primary">
                    {data.silverOps.sales.avg != null ? fmt(data.silverOps.sales.avg) : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                    {fmtG(data.silverOps.sales.grams)} جم · ربح {fmt(data.silverOps.sales.profit)} ج.م
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">متوسط تسليم الكسر /جم</p>
                  <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-primary">
                    {data.silverOps.delivery.avg != null ? fmt(data.silverOps.delivery.avg) : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                    {fmtG(data.silverOps.delivery.grams)} جم · ربح {fmt(data.silverOps.delivery.profit)} ج.م
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">متوسط شراء الرجالي من الموردين /جم</p>
                  <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-purple-600 dark:text-purple-400">
                    {data.silverOps.supplierMen.avg != null ? fmt(data.silverOps.supplierMen.avg) : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                    {fmtG(data.silverOps.supplierMen.grams)} جم · {fmt(data.silverOps.supplierMen.money)} ج.م
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">متوسط شراء الحريمي من الموردين /جم</p>
                  <p dir="ltr" className="mt-1 text-lg font-bold tabular-nums text-purple-600 dark:text-purple-400">
                    {data.silverOps.supplierWomen.avg != null ? fmt(data.silverOps.supplierWomen.avg) : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                    {fmtG(data.silverOps.supplierWomen.grams)} جم · {fmt(data.silverOps.supplierWomen.money)} ج.م
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">حجم حركات الفضة</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {data.silverOps.logs + data.silverOps.kasrBuy.grams > 0 ? `${data.silverOps.logs} سجل` : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    إجمالي الجرامات المباعة {fmtG(data.silverOps.sales.grams)} جم
                  </p>
                </div>
              </CardContent>
            </Card>
          </FadeIn>
        </div>
      </div>

      {/* Supplier dealings */}
      <FadeIn delay={0.05}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-primary" />
              التعاملات مع الموردين
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.suppliers.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">لا توجد تعاملات مع موردين في هذه الفترة</p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {data.suppliers.map((s, i) => <SupplierCard key={s.id} s={s} delay={0.05 * i} />)}
              </div>
            )}
          </CardContent>
        </Card>
      </FadeIn>

      {/* Recent activities */}
      <FadeIn delay={0.05}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              آخر الأنشطة على النظام
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.recent.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">لا توجد أنشطة في هذه الفترة</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {data.recent.map((act, i) => (
                  <ActivityRow key={`${act.kind}-${act.time}-${i}`} act={act} delay={0.04 * i} />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </FadeIn>
    </div>
  )
}
