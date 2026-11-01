import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  AlertTriangle,
  CalendarDays,
  Gem,
  Minus,
  RefreshCw,
  Scale,
  ScrollText,
} from 'lucide-react'
import { api } from '@/lib/api'
import { fmtNumber } from '@/lib/format'
import {
  MONTHLY_OPENING_REASON_LABELS,
  MONTHLY_OPENING_TYPE_LABELS,
  type MonthlyOpeningReport,
  type MonthlyOpeningType,
} from '@/lib/types'
import { cn } from '@/lib/utils'
import { FadeIn } from '@/components/motion'
import { AnimatedNumber } from '@/components/AnimatedNumber'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const AR_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
]

const pad = (n: number) => String(n).padStart(2, '0')
const plural = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`
const movementsLabel = (n: number) => plural(n, 'حركة واحدة', 'حركتان', 'حركات', 'حركة')
const fmtG = (n: number) => fmtNumber(n, 3)
const keyOf = (y: number, m: number) => `${y}-${pad(m)}`
const monthLabel = (y: number, m: number) => `${AR_MONTHS[m - 1] ?? m} ${y}`
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('ar-EG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })

function Delta({ grams, className }: { grams: number; className?: string }) {
  const positive = grams > 0.0001
  const negative = grams < -0.0001
  return (
    <span
      dir="ltr"
      className={cn(
        'inline-flex items-center gap-1 font-semibold tabular-nums',
        positive && 'text-emerald-600 dark:text-emerald-400',
        negative && 'text-red-600 dark:text-red-400',
        !positive && !negative && 'text-muted-foreground',
        className,
      )}
    >
      {positive ? (
        <ArrowUpRight className="h-3.5 w-3.5" />
      ) : negative ? (
        <ArrowDownRight className="h-3.5 w-3.5" />
      ) : (
        <Minus className="h-3.5 w-3.5" />
      )}
      {positive ? '+' : ''}
      {fmtG(grams)}
    </span>
  )
}

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  iconCls,
}: {
  label: string
  value: React.ReactNode
  sub?: React.ReactNode
  icon: typeof Gem
  iconCls: string
}) {
  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle>
        <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg', iconCls)}>
          <Icon className="h-4 w-4" />
        </span>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-bold tabular-nums">{value}</p>
        {sub && <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  )
}

const TYPE_BADGE: Record<MonthlyOpeningType, string> = {
  MEN: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  WOMEN: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300',
  SCRAP: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  BULLION: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
}

const INTERNAL_REASONS = new Set(['TRANSFER_IN', 'TRANSFER_OUT', 'CONVERSION_IN', 'CONVERSION_OUT', 'ALLOCATE'])

export default function MonthlyOpeningPage() {
  const now = useMemo(() => new Date(), [])
  const currentKey = keyOf(now.getFullYear(), now.getMonth() + 1)

  const [monthKey, setMonthKey] = useState(currentKey)
  const [asOf, setAsOf] = useState('')
  const [includeInternal, setIncludeInternal] = useState(false)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<MonthlyOpeningReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const [yearStr, monthStr] = monthKey.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const isCurrentMonth = monthKey === currentKey
  const lastDay = new Date(year, month, 0).getDate()
  const todayInput = keyOf(now.getFullYear(), now.getMonth() + 1) + `-${pad(now.getDate())}`
  const maxDate = isCurrentMonth ? todayInput : `${monthKey}-${pad(lastDay)}`
  const minDate = `${monthKey}-01`

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)

    const params = new URLSearchParams({
      year: String(year),
      month: String(month),
      page: String(page),
      limit: '25',
    })
    if (asOf) params.set('asOf', asOf)
    if (includeInternal) params.set('includeInternal', '1')

    api
      .get<MonthlyOpeningReport>(`/silver-openings?${params.toString()}`)
      .then((res) => {
        if (alive) setData(res)
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'تعذّر تحميل تقرير الوزن الافتتاحي')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    return () => {
      alive = false
    }
  }, [year, month, asOf, includeInternal, page, reloadToken])

  function changeMonth(next: string) {
    setMonthKey(next)
    setAsOf('')
    setPage(1)
  }

  const fallbackMonths = useMemo(
    () =>
      Array.from({ length: 13 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        return { year: d.getFullYear(), month: d.getMonth() + 1, key: keyOf(d.getFullYear(), d.getMonth() + 1) }
      }),
    [now],
  )

  const monthOptions = useMemo(() => {
    const list: Array<{ year: number; month: number; key: string }> =
      data?.months && data.months.length > 0 ? data.months : fallbackMonths
    if (!list.some((m) => m.key === monthKey)) {
      return [{ year, month, key: monthKey }, ...list]
    }
    return list
  }, [data, fallbackMonths, monthKey, year, month])

  const report = data
  const showInitialSkeleton = loading && !report

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <FadeIn>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Scale className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">الوزن الافتتاحي الشهري</h1>
              <p className="text-sm text-muted-foreground">
                إجمالي وزن الفضة في النظام (رجالي، حريمي، كسر، سبائك) في أول يوم من الشهر — وكل حركة
                أثّرت عليه بعد ذلك بتاريخها وفرعها.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            className="gap-2 self-start sm:self-auto"
            onClick={() => setReloadToken((t) => t + 1)}
            disabled={loading}
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            تحديث
          </Button>
        </div>
      </FadeIn>

      <Card>
        <CardContent className="flex flex-col gap-3 py-1 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">الشهر</label>
              <Select value={monthKey} onValueChange={changeMonth}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthOptions.map((m) => (
                    <SelectItem key={m.key} value={m.key}>
                      {monthLabel(m.year, m.month)}
                      {m.key === currentKey ? ' — الحالي' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">الرصيد حتى تاريخ</label>
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  dir="ltr"
                  min={minDate}
                  max={maxDate}
                  value={asOf}
                  onChange={(e) => {
                    setAsOf(e.target.value)
                    setPage(1)
                  }}
                  className="h-10"
                />
                {asOf && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 shrink-0 px-2 text-xs"
                    onClick={() => {
                      setAsOf('')
                      setPage(1)
                    }}
                  >
                    الآن
                  </Button>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border bg-muted/30 px-3 py-2">
            <Switch
              id="include-internal"
              checked={includeInternal}
              onCheckedChange={(v) => {
                setIncludeInternal(Boolean(v))
                setPage(1)
              }}
            />
            <div className="text-xs leading-tight">
              <label htmlFor="include-internal" className="cursor-pointer font-medium">
                إظهار الحركات الداخلية
              </label>
              <p className="text-muted-foreground">تحويل بين الفروع/الأنواع لا يغيّر الإجمالي</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <AlertTriangle className="h-9 w-9 text-amber-500" />
            <p className="font-medium">{error}</p>
            <Button variant="outline" onClick={() => setReloadToken((t) => t + 1)}>
              إعادة المحاولة
            </Button>
          </CardContent>
        </Card>
      ) : showInitialSkeleton ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : report ? (
        <>
          {/* ملخص الشهر */}
          <div className={cn('grid gap-3 sm:grid-cols-2 xl:grid-cols-4', loading && 'opacity-60')}>
            <StatCard
              label={`الوزن الافتتاحي — ${monthLabel(report.month.year, report.month.month)}`}
              icon={Gem}
              iconCls="bg-slate-500/15 text-slate-600 dark:text-slate-300"
              value={
                <>
                  <AnimatedNumber value={report.opening.grams} format={fmtG} />
                  <span className="ms-1 text-xs font-normal text-muted-foreground">جم</span>
                </>
              }
              sub={
                <>
                  <span className="block" dir="ltr">
                    رجالي/حريمي/كسر: {fmtG(report.opening.silverGrams)} · سبائك:{' '}
                    {fmtG(report.opening.bullionGrams)}
                  </span>
                  <span className="mt-0.5 block">
                    {report.opening.capturedAt
                      ? `سُجِّل في ${fmtDate(report.opening.capturedAt)}`
                      : 'سيُسجَّل تلقائيًا أول الشهر'}
                  </span>
                </>
              }
            />

            <StatCard
              label="الوزن الحالي"
              icon={Scale}
              iconCls="bg-primary/10 text-primary"
              value={
                <>
                  <AnimatedNumber value={report.current.grams} format={fmtG} />
                  <span className="ms-1 text-xs font-normal text-muted-foreground">جم</span>
                </>
              }
              sub={
                <>
                  <span className="block">حتى {fmtDateTime(report.asOf)}</span>
                  <span className="mt-0.5 block" dir="ltr">
                    رجالي/حريمي/كسر: {fmtG(report.current.silverGrams)} · سبائك:{' '}
                    {fmtG(report.current.bullionGrams)}
                  </span>
                </>
              }
            />

            <StatCard
              label="صافي التغيير"
              icon={report.change.grams >= 0 ? ArrowUpRight : ArrowDownRight}
              iconCls={
                report.change.grams > 0
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : report.change.grams < 0
                    ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                    : 'bg-muted text-muted-foreground'
              }
              value={<Delta grams={report.change.grams} className="text-2xl" />}
              sub={
                <>
                  {report.change.percent != null
                    ? `${report.change.percent > 0 ? '+' : ''}${report.change.percent}% من الوزن الافتتاحي`
                    : 'الوزن الافتتاحي صفر — لا نسبة'}
                </>
              }
            />

            <StatCard
              label="حركة الوزن خلال الفترة"
              icon={ArrowLeftRight}
              iconCls="bg-sky-500/15 text-sky-600 dark:text-sky-400"
              value={
                <span className="text-lg">
                  <span className="text-emerald-600 dark:text-emerald-400" dir="ltr">
                    +{fmtG(report.totals.inGrams)}
                  </span>
                  <span className="mx-1 text-muted-foreground">/</span>
                  <span className="text-red-600 dark:text-red-400" dir="ltr">
                    −{fmtG(report.totals.outGrams)}
                  </span>
                </span>
              }
              sub={`${movementsLabel(report.totals.movements)} — داخل / خارج (جم)`}
            />
          </div>

          {!report.opening.reconciled && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                السجل المحفوظ لهذا الشهر ({fmtG(report.opening.recordedGrams ?? 0)} جم) يختلف عن
                الأرصدة الحالية بمقدار بسيط — قد يكون هناك تعديل/إصلاح رصيد غير مسجَّل كحركة. الأرقام
                المعروضة محسوبة من الأرصدة الفعلية والحركات.
              </p>
            </div>
          )}

          {/* التوزيع حسب النوع */}
          <div>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Gem className="h-4 w-4" />
              حسب نوع الفضة
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {report.byType.map((t) => (
                <Card key={t.type} className="py-3">
                  <CardContent className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span
                        className={cn(
                          'inline-flex rounded-md px-2 py-0.5 text-xs font-semibold',
                          TYPE_BADGE[t.type],
                        )}
                      >
                        {MONTHLY_OPENING_TYPE_LABELS[t.type]}
                      </span>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        افتتاحي: <span className="tabular-nums">{fmtG(t.openingGrams)}</span> جم
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="text-lg font-bold tabular-nums">
                        {fmtG(t.currentGrams)}
                        <span className="ms-1 text-[11px] font-normal text-muted-foreground">جم</span>
                      </p>
                      <Delta grams={t.changeGrams} className="text-xs" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>

          {/* حسب الفرع */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">حسب الفرع</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {report.byBranch.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                  لا توجد أرصدة في الفروع لهذا الشهر.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-4">الفرع</TableHead>
                      <TableHead className="text-end">الوزن الافتتاحي</TableHead>
                      <TableHead className="text-end">الوزن الحالي</TableHead>
                      <TableHead className="pe-4 text-end">التغيير</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.byBranch.map((b) => (
                      <TableRow key={b.branchId}>
                        <TableCell className="ps-4 font-medium">{b.branchName}</TableCell>
                        <TableCell className="text-end tabular-nums">{fmtG(b.openingGrams)} جم</TableCell>
                        <TableCell className="text-end tabular-nums">{fmtG(b.currentGrams)} جم</TableCell>
                        <TableCell className="pe-4 text-end">
                          <Delta grams={b.changeGrams} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* السجل */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <ScrollText className="h-4 w-4 text-muted-foreground" />
                سجل الحركات على الوزن الافتتاحي
              </CardTitle>
              <Badge variant="outline" className="tabular-nums">
                {movementsLabel(report.pagination.total)}
              </Badge>
            </CardHeader>
            <CardContent className="px-0">
              {report.movements.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                  <CalendarDays className="h-8 w-8 text-muted-foreground/60" />
                  <p className="text-sm font-medium">لا توجد حركات في هذه الفترة</p>
                  <p className="text-xs text-muted-foreground">
                    لم يتغيّر إجمالي الوزن منذ بداية الشهر حتى التاريخ المحدد.
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-4">التاريخ</TableHead>
                      <TableHead>الفرع</TableHead>
                      <TableHead>النوع</TableHead>
                      <TableHead>العملية</TableHead>
                      <TableHead className="hidden lg:table-cell">البيان</TableHead>
                      <TableHead className="hidden md:table-cell">المستخدم</TableHead>
                      <TableHead className="pe-4 text-end">التغيير (جم)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.movements.map((row) => {
                      const internal = INTERNAL_REASONS.has(row.reason)
                      return (
                        <TableRow key={row.id} className={cn(internal && 'opacity-70')}>
                          <TableCell className="ps-4 whitespace-nowrap text-xs text-muted-foreground">
                            {fmtDateTime(row.at)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{row.branchName}</TableCell>
                          <TableCell>
                            <span
                              className={cn(
                                'inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold',
                                TYPE_BADGE[row.type],
                              )}
                            >
                              {MONTHLY_OPENING_TYPE_LABELS[row.type]}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {MONTHLY_OPENING_REASON_LABELS[row.reason] ?? row.reason}
                            {row.carat ? (
                              <span className="ms-1 text-[11px] text-muted-foreground">
                                عيار {row.carat}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="hidden max-w-[22rem] truncate text-xs text-muted-foreground lg:table-cell">
                            {row.note ?? '—'}
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground md:table-cell">
                            {row.userName ?? '—'}
                          </TableCell>
                          <TableCell className="pe-4 text-end">
                            <Delta grams={row.deltaGrams} />
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              )}

              {report.pagination.pages > 1 && (
                <div className="flex items-center justify-between gap-2 border-t px-4 pt-3">
                  <p className="text-xs text-muted-foreground">
                    صفحة {report.pagination.page} من {report.pagination.pages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={report.pagination.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      السابق
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={report.pagination.page >= report.pagination.pages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      التالي
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  )
}
