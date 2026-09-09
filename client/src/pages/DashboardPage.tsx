import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import { EVENTS } from '@/lib/events'
import { useBranches } from '@/lib/useBranches'
import { getSocket } from '@/lib/socket'
import type {
  DashboardActivity,
  DashboardSummary,
  DashboardSupplier,
  DashboardTopItem,
  SalesTrendPoint,
} from '@/lib/types'
import { EASE_OUT, FadeIn, Stagger, StaggerItem } from '@/components/motion'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

import { Skeleton } from '@/components/ui/skeleton'

const fmt = (n: number | null | undefined) => (n == null ? '0' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }))
const fmtG = (n: number | null | undefined) => (n == null ? '0' : n.toLocaleString('en-US', { maximumFractionDigits: 3 }))

function relTime(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'الآن'
  if (s < 3600) return `قبل ${Math.round(s / 60)} د`
  if (s < 86400) return `قبل ${Math.round(s / 3600)} س`
  return new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function fmtClock(t: number): string {
  return new Date(t).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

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
  SCRAP_IN: { label: 'شراء كسر', icon: Coins, cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  PURCHASE: { label: 'شراء كسر', icon: Coins, cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  RETURN: { label: 'مرتجع', icon: Package, cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  EXPENSE: { label: 'مصروف', icon: Wallet, cls: 'bg-red-500/15 text-red-600 dark:text-red-400' },
  SUPPLIER_INVOICE: { label: 'فاتورة مورد', icon: FileText, cls: 'bg-purple-500/15 text-purple-600 dark:text-purple-400' },
  SUPPLIER_PAYMENT: { label: 'دفعة مورد', icon: CreditCard, cls: 'bg-teal-500/15 text-teal-600 dark:text-teal-400' },
  MANUAL_SILVER: { label: 'فضة', icon: Scale, cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-400' },
}

const FALLBACK_ACTIVITY_META = { label: 'عملية', icon: Info, cls: 'bg-muted text-muted-foreground' }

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
  tone = 'default',
}: {
  label: string
  value: string
  suffix?: string
  sub?: string
  icon: typeof Send
  iconCls: string
  valueCls?: string
  delay?: number
  tone?: 'default' | 'danger'
}) {
  const loss = tone === 'danger'
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT, delay }}
    >
      <Card
        className={
          loss
            ? 'h-full bg-gradient-to-bl from-red-500 via-red-600 to-red-800 text-white ring-white/20'
            : 'h-full'
        }
      >
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className={`text-xs font-medium ${loss ? 'text-white/85' : 'text-muted-foreground'}`}>
            {label}
          </CardTitle>
          <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${iconCls}`}>
            <Icon className="h-4 w-4" />
          </span>
        </CardHeader>
        <CardContent>
          <p className={`text-2xl font-bold tabular-nums ${valueCls}`} dir="ltr">
            <span className="tabular-nums" style={{ unicodeBidi: 'isolate' }}>
              {value}
            </span>
            <span className={`ms-1 text-xs font-normal ${loss ? 'text-white/80' : 'text-muted-foreground'}`}>
              {suffix}
            </span>
          </p>
          {sub && (
            <p className={`mt-1 text-xs ${loss ? 'text-white/85' : 'text-muted-foreground'}`} dir="auto">
              {sub}
            </p>
          )}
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
  const wrapRef = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(620)
  const H = height
  const padX = 30
  const padY = 26

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => setW(Math.max(320, el.clientWidth || 620))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const max = Math.max(...points.map((p) => p.value), 0) * 1.12 || 1
  const n = points.length
  const x = (i: number) => padX + (i / Math.max(n - 1, 1)) * (w - padX * 2)
  const y = (v: number) => H - padY - (v / max) * (H - padY * 2)
  const pts = points.map((p, i) => ({ x: x(i), y: y(p.value) }))
  const line = smoothPath(pts)
  const area = n > 1 ? `${line} L ${pts[n - 1].x} ${H - padY} L ${pts[0].x} ${H - padY} Z` : ''
  const gridY = [0, 0.25, 0.5, 0.75, 1].map((f) => H - padY - f * (H - padY * 2))
  const tickIdx = n <= 6 ? points.map((_, i) => i) : [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round((3 * (n - 1)) / 4), n - 1]
  const hv = hover != null ? points[hover] : null

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const idx = Math.round(((px - padX) / (w - padX * 2)) * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, idx)))
  }

  return (
    <div ref={wrapRef} className="relative">
      <svg
        viewBox={`0 0 ${w} ${H}`}
        className="block w-full cursor-crosshair"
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
            <line x1={padX} y1={gy} x2={w - padX} y2={gy} stroke="var(--color-border)" strokeWidth="1" strokeDasharray="3 4" />
            <text x={w - padX} y={gy - 4} textAnchor="end" className="fill-muted-foreground" fontSize="10">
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
          <text key={ti} x={x(ti)} y={H - 6} textAnchor={ti === 0 ? 'start' : ti === n - 1 ? 'end' : 'middle'} className="fill-muted-foreground" fontSize="10">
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
          style={{ left: `${Math.max(8, Math.min(92, (pts[hover].x / w) * 100))}%`, top: `${Math.max(8, (pts[hover].y / H) * 100)}%` }}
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
          {item.count} عملية
          {item.grams > 0 ? ` · ${fmtG(item.grams)} جم` : ''}
        </p>
      </div>
      <div className="shrink-0 text-left">
        <p className="text-sm font-bold tabular-nums" dir="ltr">
          {fmt(item.profit)}
        </p>
        <p className="text-[11px] text-muted-foreground" dir="ltr">
          {fmt(item.revenue)} ج.م
        </p>
      </div>
    </motion.div>
  )
}

function ActivityRow({ act, delay = 0, live = false }: { act: DashboardActivity; delay?: number; live?: boolean }) {
  const meta = ACTIVITY_META[act.kind] ?? FALLBACK_ACTIVITY_META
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
          {live ? relTime(act.time) : fmtDate(act.time)}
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
                {m === 'SILVER' ? (
                  <span dir="ltr" className="tabular-nums">
                    {fmt(v.amount)} جم فضة
                    {v.egpValue > 0 && (
                      <span className="mr-1 text-muted-foreground">≈ {fmt(v.egpValue)} ج.م</span>
                    )}
                  </span>
                ) : (
                  <span dir="ltr" className="tabular-nums">
                    {fmt(v.amount)} {PAY_METHOD_LABELS[m]}
                    <span className="mr-1 text-muted-foreground">= {fmt(v.egpValue)} ج.م</span>
                  </span>
                )}
              </div>
            )
          })
        )}
        <div className="flex items-center justify-between border-t pt-1.5 text-[11px] font-medium">
          <span className="text-muted-foreground">إجمالي الدفعات (أموال)</span>
          <span dir="ltr" className="tabular-nums">
            {fmt(s.paidMoney)} ج.م
          </span>
        </div>
        {s.paidSilverGrams > 0.0005 && (
          <div className="flex items-center justify-between text-[11px] font-medium">
            <span className="text-muted-foreground">فضة مدفوعة للمورد</span>
            <span dir="ltr" className="tabular-nums">
              {fmtG(s.paidSilverGrams)} <span className="text-muted-foreground">جم</span>
            </span>
          </div>
        )}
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
  const [trend, setTrend] = useState<SalesTrendPoint[]>([])
  const [trendGran, setTrendGran] = useState<'year' | 'month' | 'day'>('month')
  const [trendLoading, setTrendLoading] = useState(true)
  const [connected, setConnected] = useState(false)
  const [lastUpdate, setLastUpdate] = useState<number>(Date.now())
  const [, setTick] = useState(0)

  useEffect(() => {
    const t = window.setInterval(() => setTick((v) => v + 1), 30000)
    return () => window.clearInterval(t)
  }, [])

  const query = useMemo(() => {
    const params = new URLSearchParams()
    if (branchFilter !== 'all') params.set('branchId', String(branchFilter))
    const r = periodRange(period)
    if (r.from) params.set('from', r.from)
    if (r.to) params.set('to', r.to)
    return params.toString()
  }, [branchFilter, period])

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true)
    try {
      const data = await api.get<DashboardSummary>(`/dashboard/summary${query ? `?${query}` : ''}`)
      setData(data)
      setLastUpdate(Date.now())
    } finally {
      if (!opts?.silent) setLoading(false)
    }
  }, [query])

  const trendQuery = useMemo(() => {
    const params = new URLSearchParams()
    if (branchFilter !== 'all') params.set('branchId', String(branchFilter))
    params.set('granularity', trendGran)
    return params.toString()
  }, [branchFilter, trendGran])

  const loadTrend = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setTrendLoading(true)
    try {
      const d = await api.get<{ points: SalesTrendPoint[] }>(`/dashboard/trend?${trendQuery}`)
      setTrend(d.points)
    } finally {
      if (!opts?.silent) setTrendLoading(false)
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
      EVENTS.SALE_CREATED,
      EVENTS.SALE_UPDATED,
      EVENTS.SALE_COMPLETED,
      EVENTS.SALE_RETURNED,
      EVENTS.EXPENSE_CREATED,
      EVENTS.EXPENSE_DELETED,
      EVENTS.SCRAP_CREATED,
      EVENTS.SCRAP_DELIVERED,
      EVENTS.SILVER_STOCK_UPDATED,
      EVENTS.SILVER_TRANSFER_CREATED,
      EVENTS.SILVER_CONVERT_CREATED,
      EVENTS.INVOICE_CREATED,
      EVENTS.INVOICE_PAID,
      EVENTS.SUPPLIERS_UPDATED,
      EVENTS.BRANCH_CREATED,
      EVENTS.BRANCH_UPDATED,
      EVENTS.BRANCH_DELETED,
    ]
    const handler = () => {
      load({ silent: true })
      loadTrend({ silent: true })
    }
    for (const ev of evs) s.on(ev, handler)
    const onConnect = () => {
      setConnected(true)
      handler()
    }
    const onDisconnect = () => setConnected(false)
    s.on(EVENTS.SOCKET_CONNECTED, onConnect)
    s.on(EVENTS.SOCKET_DISCONNECTED, onDisconnect)
    if (s.connected) setConnected(true)
    return () => {
      for (const ev of evs) s.off(ev, handler)
      s.off(EVENTS.SOCKET_CONNECTED, onConnect)
      s.off(EVENTS.SOCKET_DISCONNECTED, onDisconnect)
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
            <span className="ms-auto flex items-center gap-2 text-xs font-medium">
              <span
                className={`relative flex h-2.5 w-2.5`}
                title={connected ? 'متصل بالبث المباشر' : 'غير متصل'}
              >
                {connected && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                )}
                <span
                  className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                    connected ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
              </span>
              <span className={connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                {connected ? 'بث مباشر' : 'غير متصل'}
              </span>
              <span className="hidden text-muted-foreground sm:inline">· آخر تحديث</span>
              <span className="hidden tabular-nums text-muted-foreground sm:inline" dir="ltr">
                {fmtClock(lastUpdate)}
              </span>
            </span>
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
          iconCls={
            kpis.profit < 0
              ? 'bg-white/15 text-white'
              : 'bg-primary/15 text-primary'
          }
          valueCls={
            kpis.profit < 0
              ? 'text-white'
              : profitCls
          }
          tone={kpis.profit < 0 ? 'danger' : 'default'}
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
                data.topItems.map((it, i) => <TopItemRow key={`${it.name}-${i}`} rank={i + 1} item={it} delay={0.05 * i} />)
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
                  data.topSold.map((it, i) => <TopItemRow key={`${it.name}-${i}`} rank={i + 1} item={it} delay={0.05 * i} />)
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

      /* Recent activities */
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
