import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Coins,
  History,
  Loader2,
  Plus,
  Save,
  Settings2,
  Sparkles,
  TrendingUp,
  UserRound,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useBranches } from '@/lib/useBranches'
import { getSocket } from '@/lib/socket'
import { EVENTS } from '@/lib/events'
import { useAuth } from '@/lib/auth'
import type { ConvertSilverInput, Silver, SilverLog, SilverPurchaseInput, SilverSource, BullionType } from '@/lib/types'
import { SILVER_LOG_REASON_LABELS, SILVER_SOURCE_LABELS } from '@/lib/types'
import { fmtNumber as fm } from '@/lib/format'
import { cn } from '@/lib/utils'
import { FadeIn, Stagger, StaggerItem } from '@/components/motion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import BullionCard from '@/components/BullionCard'
import { AnimatedNumber } from '@/components/AnimatedNumber'

const fmt3 = (n: number) => fm(n, 3)
const fmtMoney = (n: number) => fm(n, 2)

const editFields = [
  { key: 'menGrams' as const, label: 'فضة رجالي (مشتراة من المورد)', step: '0.001' },
  { key: 'womenGrams' as const, label: 'فضة حريمي (مشتراة من المورد)', step: '0.001' },
  { key: 'kasrGrams' as const, label: 'كسر (مشتراة من العملاء)', step: '0.001' },
]

interface TransferItem {
  type: SilverSource
  weight: string
}

interface BullionTransferRow {
  bullionTypeId: string
  weight: string
  count: string
}

const EMPTY_BULLION_ROW: BullionTransferRow = { bullionTypeId: '', weight: '', count: '' }

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            value === o.value
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function SilverPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { branches, loading: branchesLoading, refresh: refreshBranches } = useBranches()
  const { user } = useAuth()
  const [silver, setSilver] = useState<Silver | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [avgCosts, setAvgCosts] = useState<{ men: number; women: number; kasr: number; bullion: number } | null>(null)

  // سجل الأرصدة مع ترقيم الصفحات
  const [log, setLog] = useState<SilverLog[]>([])
  const [logLoading, setLogLoading] = useState(true)
  const [logPage, setLogPage] = useState(1)
  const [logTotal, setLogTotal] = useState(0)
  const [logPages, setLogPages] = useState(1)
  const [netGrams, setNetGrams] = useState(0)
  const LOG_PAGE_SIZE = 15

  // إضافة / تعديل الفضة
  const [addMode, setAddMode] = useState<'edit' | 'purchase'>('edit')
  const [purchaseType, setPurchaseType] = useState<SilverPurchaseInput['type']>('MEN')
  const [purchaseWeight, setPurchaseWeight] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [purchaseNote, setPurchaseNote] = useState('')
  const [purchasing, setPurchasing] = useState(false)

  // تحويل الكسر
  const [convWeight, setConvWeight] = useState('')
  const [convTo, setConvTo] = useState<ConvertSilverInput['toType']>('WOMEN')
  const [convTargetPpg, setConvTargetPpg] = useState('')
  const [convNote, setConvNote] = useState('')
  const [converting, setConverting] = useState(false)

  // تحويل بين الفروع (فضة أو سبائك)
  const [transferKind, setTransferKind] = useState<'silver' | 'bullion'>('silver')
  const [transferTo, setTransferTo] = useState('')
  const [transferItems, setTransferItems] = useState<TransferItem[]>([
    { type: 'MEN', weight: '' },
    { type: 'WOMEN', weight: '' },
  ])
  const [transferRows, setTransferRows] = useState<BullionTransferRow[]>([{ ...EMPTY_BULLION_ROW }])
  const [transferring, setTransferring] = useState(false)
  const [bullionTypes, setBullionTypes] = useState<BullionType[]>([])

  const branch = useMemo(() => branches.find((b) => b.id === id), [branches, id])
  const isAdmin = user?.role === 'ADMIN'

  const totals = useMemo(() => {
    const men = silver?.menGrams ?? 0
    const women = silver?.womenGrams ?? 0
    const kasr = silver?.kasrGrams ?? 0
    return { men, women, kasr, total: men + women + kasr }
  }, [silver])

  const loadLog = useCallback(
    async (page = 1) => {
      if (!Number.isInteger(id) || id <= 0) return
      setLogLoading(true)
      try {
        const res = await api.get<{ items: SilverLog[]; netGrams: number; pagination: { page: number; limit: number; total: number; pages: number } }>(
          `/branches/${id}/silver/movements?page=${page}&limit=${LOG_PAGE_SIZE}`,
        )
        setLog(res.items)
        setNetGrams(res.netGrams ?? 0)
        setLogTotal(res.pagination.total)
        setLogPages(Math.max(1, res.pagination.pages))
        setLogPage(page)
      } catch {
        /* ignore */
      } finally {
        setLogLoading(false)
      }
    },
    [id],
  )

  useEffect(() => {
    loadLog(1)
  }, [loadLog])

  const loadAvgCosts = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) return
    try {
      const res = await api.get<{ men: number; women: number; kasr: number; bullion: number }>(
        `/branches/${id}/silver/avg-costs`,
      )
      setAvgCosts(res)
    } catch {
      /* ignore */
    }
  }, [id])

  useEffect(() => {
    loadAvgCosts()
  }, [loadAvgCosts])

  useEffect(() => {
    if (branch?.silver) {
      setSilver(branch.silver)
      setForm({
        menGrams: String(branch.silver.menGrams),
        womenGrams: String(branch.silver.womenGrams),
        kasrGrams: String(branch.silver.kasrGrams),
      })
    }
  }, [branch])

  useEffect(() => {
    api
      .get<{ items: BullionType[] }>('/catalog/bullion-types')
      .then((res) => setBullionTypes(res.items))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const s = getSocket()
    const onSilverStock = (raw: { branchId: number; type?: 'MEN' | 'WOMEN' | 'SCRAP'; currentGrams?: number; stock?: { branchId: number; type: 'MEN' | 'WOMEN' | 'SCRAP'; currentGrams: number } }) => {
      const p = 'stock' in raw && raw.stock ? { branchId: raw.stock.branchId, type: raw.stock.type, currentGrams: raw.stock.currentGrams } : raw
      if (p.branchId !== id || p.type == null || p.currentGrams == null) return
      setUpdating(true)
      setSilver((prev) => {
        if (!prev) return prev
        const key = p.type === 'MEN' ? 'menGrams' : p.type === 'WOMEN' ? 'womenGrams' : 'kasrGrams'
        const next = { ...prev, [key]: p.currentGrams }
        setForm({
          menGrams: String(next.menGrams),
          womenGrams: String(next.womenGrams),
          kasrGrams: String(next.kasrGrams),
        })
        return next
      })
      toast.info('تم تحديث رصيد هذه الفضة تلقائيًا من عملية أخرى', { id: 'silver-update' })
      window.setTimeout(() => setUpdating(false), 1500)
    }
    s.on(EVENTS.SILVER_STOCK_UPDATED, onSilverStock)
    const onStockChanged = (raw: { branchId?: number }) => {
      if (raw.branchId == null || raw.branchId !== id) return
      loadAvgCosts()
    }
    s.on(EVENTS.SILVER_STOCK_UPDATED, onStockChanged)
    s.on(EVENTS.SILVER_CONVERT_CREATED, onStockChanged)
    return () => {
      s.off(EVENTS.SILVER_STOCK_UPDATED, onSilverStock)
      s.off(EVENTS.SILVER_STOCK_UPDATED, onStockChanged)
      s.off(EVENTS.SILVER_CONVERT_CREATED, onStockChanged)
    }
  }, [id, loadAvgCosts])

  function setTransferItem(i: number, patch: Partial<TransferItem>) {
    setTransferItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)))
  }

  function setTransferRow(i: number, patch: Partial<BullionTransferRow>) {
    setTransferRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }

  // ═══════════════ تعديل الأرصدة يدوياً ═══════════════
  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const typeMap: Record<string, 'MEN' | 'WOMEN' | 'SCRAP'> = {
        menGrams: 'MEN',
        womenGrams: 'WOMEN',
        kasrGrams: 'SCRAP',
      }
      for (const f of editFields) {
        const v = Number(form[f.key])
        if (Number.isNaN(v) || v < 0) continue
        await api.patch<{ stock: { currentGrams: number } }>(`/branches/${id}/silver-stocks/${typeMap[f.key]}`, {
          currentGrams: v,
        })
      }
      await refreshBranches()
      toast.success('تم حفظ أرصدة الفضة')
      loadLog(1)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحفظ')
    } finally {
      setSaving(false)
    }
  }

  // ═══════════════ إضافة فضة بسعر الجرام ═══════════════
  async function handleAddPurchase(e: React.FormEvent) {
    e.preventDefault()
    const weight = Number(purchaseWeight)
    const ppg = Number(purchasePrice)
    if (!(weight > 0)) {
      toast.error('أدخل الوزن المضاف')
      return
    }
    if (!(ppg >= 0)) {
      toast.error('أدخل سعر الجرام')
      return
    }
    setPurchasing(true)
    try {
      const res = await api.post<{ stock: { currentGrams: number } }>(`/branches/${id}/silver/adjust`, {
        type: purchaseType === 'KASR' ? 'SCRAP' : purchaseType,
        deltaGrams: weight,
        pricePerGram: ppg,
        note: purchaseNote.trim() || undefined,
      })
      if (silver)
        setSilver({ ...silver, [purchaseType === 'KASR' ? 'kasrGrams' : `${purchaseType.toLowerCase()}Grams`]: res.stock.currentGrams })
      toast.success('تم إضافة وزن الفضة وتسجيل سعر الجرام')
      setPurchaseWeight('')
      setPurchasePrice('')
      setPurchaseNote('')
      loadLog(1)
      refreshBranches()
      loadAvgCosts()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الإضافة')
    } finally {
      setPurchasing(false)
    }
  }

  // ═══════════════ تحويل الكسر ═══════════════
  async function handleConvert(e: React.FormEvent) {
    e.preventDefault()
    const weight = Number(convWeight)
    const targetPpg = Number(convTargetPpg)
    if (!(weight > 0)) {
      toast.error('أدخل وزن التحويل')
      return
    }
    if (!(targetPpg > 0)) {
      toast.error('أدخل سعر جرام التحويل')
      return
    }
    setConverting(true)
    try {
      const res = await api.post<{ conversion: { toType: 'MEN' | 'WOMEN' } }>(`/branches/${id}/silver/convert`, {
        gramsIn: weight,
        toType: convTo,
        pricePerGramTarget: targetPpg,
        note: convNote.trim() || undefined,
      })
      if (silver)
        setSilver({
          ...silver,
          kasrGrams: Math.max(0, silver.kasrGrams - weight),
          [`${res.conversion.toType.toLowerCase()}Grams`]: (silver[`${res.conversion.toType.toLowerCase()}Grams` as 'menGrams' | 'womenGrams'] ?? 0) + weight,
        })
      toast.success('تم تحويل الكسر وتسجيل سعر الجرام للمتوسط')
      setConvWeight('')
      setConvTargetPpg('')
      setConvNote('')
      loadLog(1)
      refreshBranches()
      loadAvgCosts()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر التحويل')
    } finally {
      setConverting(false)
    }
  }

  // ═══════════════ تحويل بين الفروع (فضة أو سبائك) ═══════════════
  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault()
    if (!transferTo) {
      toast.error('اختر الفرع الوجهة')
      return
    }
    setTransferring(true)
    try {
      if (transferKind === 'silver') {
        const items = transferItems.filter((it) => Number(it.weight) > 0)
        if (items.length === 0) {
          toast.error('أدخل وزناً واحداً على الأقل')
          return
        }
        const res = await api.post<{ transfer: { from?: Silver; to?: Silver } }>(`/branches/${id}/silver/transfer`, {
          toBranchId: Number(transferTo),
          lines: items.map((it) => ({ type: it.type === 'KASR' ? 'SCRAP' : it.type, grams: Number(it.weight) })),
        })
        if (res.transfer.from) setSilver(res.transfer.from)
        toast.success('تم تحويل الفضة للفرع الآخر')
        setTransferItems([
          { type: 'MEN', weight: '' },
          { type: 'WOMEN', weight: '' },
        ])
      } else {
        const items = transferRows
          .map((r) => ({
            bullionTypeId: Number(r.bullionTypeId),
            weightPerBullion: Number(r.weight),
            count: Number(r.count),
          }))
          .filter((r) => r.bullionTypeId > 0 && r.weightPerBullion > 0 && r.count > 0)
        if (items.length === 0) {
          toast.error('أدخل صنفاً واحداً على الأقل للتحويل')
          return
        }
        await api.post(`/branches/${id}/bullions/transfer`, {
          toBranchId: Number(transferTo),
          items,
        })
        toast.success('تم تحويل السبائك للفرع الآخر')
        setTransferRows([{ ...EMPTY_BULLION_ROW }])
      }
      setTransferTo('')
      loadLog(1)
      refreshBranches()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر التحويل')
    } finally {
      setTransferring(false)
    }
  }

  if (branchesLoading && !branch) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!branch) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="font-medium">الفرع غير موجود أو لا تملك صلاحية الوصول إليه</p>
          <Button asChild variant="outline" className="mt-4">
            <Link to="/branches">العودة للفروع</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Hero header */}
      <FadeIn>
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-primary via-primary to-[#9C6BF0] p-6 text-primary-foreground shadow-lg sm:p-8">
          <div className="pointer-events-none absolute -end-8 -top-10 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-12 start-1/3 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Button asChild variant="ghost" size="sm" className="-ms-2 mb-1 text-primary-foreground/90 hover:bg-white/10 hover:text-primary-foreground">
                <Link to="/branches">
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                  الفروع
                </Link>
              </Button>
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium backdrop-blur">
                <Building2 className="h-3.5 w-3.5" />
                مخزون الفضة
              </div>
              <h1 className="text-2xl font-bold sm:text-3xl">مخزون الفضة — {branch.name}</h1>
            </div>
            {updating && (
              <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-emerald-500/90 px-3 py-1 text-xs font-medium text-white sm:self-center">
                <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                تم التحديث مباشر
              </span>
            )}
          </div>
        </div>
      </FadeIn>

      {/* بطاقات الأرصدة الحالية */}
      <Stagger className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StaggerItem className="h-full">
          <Card className={cn('h-full', updating ? 'ring-2 ring-emerald-300' : '')}>
            <CardContent className="space-y-1 p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">فضة رجالي</p>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                  <TrendingUp className="h-3.5 w-3.5" />
                </span>
              </div>
              <p dir="ltr" className="text-2xl font-bold tabular-nums">
                <AnimatedNumber value={totals.men} format={fmt3} />
                <span className="ms-1 text-xs font-normal text-muted-foreground">جم</span>
              </p>
              {avgCosts && avgCosts.men > 0 && (
                <p dir="ltr" className="w-full text-right text-[11px] font-semibold tabular-nums text-primary">
                  <span className="font-normal text-muted-foreground">متوسط سعر الجرام: </span>
                  <AnimatedNumber value={avgCosts.men} format={(n) => fm(n, 2)} />
                </p>
              )}
            </CardContent>
          </Card>
        </StaggerItem>
        <StaggerItem className="h-full">
          <Card className={cn('h-full', updating ? 'ring-2 ring-emerald-300' : '')}>
            <CardContent className="space-y-1 p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">فضة حريمي</p>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-pink-500/15 text-pink-600 dark:text-pink-400">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
              </div>
              <p dir="ltr" className="text-2xl font-bold tabular-nums">
                <AnimatedNumber value={totals.women} format={fmt3} />
                <span className="ms-1 text-xs font-normal text-muted-foreground">جم</span>
              </p>
              {avgCosts && avgCosts.women > 0 && (
                <p dir="ltr" className="w-full text-right text-[11px] font-semibold tabular-nums text-primary">
                  <span className="font-normal text-muted-foreground">متوسط سعر الجرام: </span>
                  <AnimatedNumber value={avgCosts.women} format={(n) => fm(n, 2)} />
                </p>
              )}
            </CardContent>
          </Card>
        </StaggerItem>
        <StaggerItem className="h-full">
          <Card className={cn('h-full', updating ? 'ring-2 ring-emerald-300' : '')}>
            <CardContent className="space-y-1 p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">كسر</p>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <Coins className="h-3.5 w-3.5" />
                </span>
              </div>
              <p dir="ltr" className="text-2xl font-bold tabular-nums">
                <AnimatedNumber value={totals.kasr} format={fmt3} />
                <span className="ms-1 text-xs font-normal text-muted-foreground">جم</span>
              </p>
              {avgCosts && avgCosts.kasr > 0 && (
                <p dir="ltr" className="w-full text-right text-[11px] font-semibold tabular-nums text-primary">
                  <span className="font-normal text-muted-foreground">متوسط سعر الجرام: </span>
                  <AnimatedNumber value={avgCosts.kasr} format={(n) => fm(n, 2)} />
                </p>
              )}
            </CardContent>
          </Card>
        </StaggerItem>
        <StaggerItem className="h-full">
          <Card className="h-full bg-gradient-to-br from-primary to-[#723EC3] text-primary-foreground">
            <CardContent className="space-y-1 p-4">
              <p className="text-xs font-medium text-primary-foreground/80">إجمالي رصيد الفضة</p>
              <p dir="ltr" className="text-2xl font-bold tabular-nums">
                <AnimatedNumber value={totals.total} format={fmt3} />
                <span className="ms-1 text-xs font-normal text-primary-foreground/80">جم</span>
              </p>
            </CardContent>
          </Card>
        </StaggerItem>
      </Stagger>

      {/* إضافة / تعديل الفضة */}
      {isAdmin && (
        <Card>
          <CardHeader className="space-y-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings2 className="h-4 w-4 text-primary" />
              إدارة الفضة
            </CardTitle>
            <Segmented
              value={addMode}
              onChange={setAddMode}
              options={[
                { value: 'edit', label: 'تعديل يدوي للأرصدة' },
                { value: 'purchase', label: 'إضافة بسعر الجرام' },
              ]}
            />
          </CardHeader>

          {addMode === 'edit' ? (
            <form onSubmit={handleSave}>
              <CardContent className="space-y-3">
                {editFields.map((f) => (
                  <div key={f.key} className="grid grid-cols-1 gap-1 sm:grid-cols-[1fr_10rem] sm:items-center sm:gap-3">
                    <Label htmlFor={f.key} className="sm:pt-0">
                      {f.label}
                    </Label>
                    <Input
                      id={f.key}
                      dir="ltr"
                      type="number"
                      min={0}
                      step={f.step}
                      value={form[f.key] ?? ''}
                      onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                    />
                  </div>
                ))}
                {silver?.updatedAt && (
                  <p className="text-xs text-muted-foreground">
                    آخر تحديث: {new Date(silver.updatedAt).toLocaleString('ar-EG')} · بواسطة{' '}
                    {silver.updatedBy ? `#${silver.updatedBy}` : 'النظام'}
                  </p>
                )}
              </CardContent>
              <CardContent className="pt-0">
                <Button type="submit" className="w-full" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? 'جارٍ الحفظ...' : 'حفظ الأرصدة'}
                </Button>
              </CardContent>
            </form>
          ) : (
            <form onSubmit={handleAddPurchase}>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>نوع الفضة</Label>
                    <Select value={purchaseType} onValueChange={(t) => setPurchaseType(t as SilverPurchaseInput['type'])}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MEN">رجالي</SelectItem>
                        <SelectItem value="WOMEN">حريمي</SelectItem>
                        <SelectItem value="KASR">كسر</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="purchase-weight">الوزن المضاف (جم)</Label>
                    <Input
                      id="purchase-weight"
                      dir="ltr"
                      type="number"
                      min={0}
                      step="0.001"
                      value={purchaseWeight}
                      onChange={(e) => setPurchaseWeight(e.target.value)}
                      placeholder="مثال: 100"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="purchase-price">سعر الجرام (جنيه)</Label>
                    <Input
                      id="purchase-price"
                      dir="ltr"
                      type="number"
                      min={0}
                      step="0.01"
                      value={purchasePrice}
                      onChange={(e) => setPurchasePrice(e.target.value)}
                      placeholder="مثال: 2,000"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="purchase-note">ملاحظة (اختياري)</Label>
                  <Input
                    id="purchase-note"
                    value={purchaseNote}
                    onChange={(e) => setPurchaseNote(e.target.value)}
                    placeholder="مثال: شراء دفعة من السوق"
                  />
                </div>
                {Number(purchaseWeight) > 0 && Number(purchasePrice) >= 0 && (
                  <p dir="ltr" className="text-sm font-semibold tabular-nums text-primary">
                    الإجمالي: {fmtMoney(Math.round(Number(purchaseWeight) * Number(purchasePrice) * 100) / 100)} جنيه
                  </p>
                )}
              </CardContent>
              <CardContent className="pt-0">
                <Button type="submit" className="w-full" disabled={purchasing}>
                  {purchasing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {purchasing ? 'جارٍ الإضافة...' : 'إضافة الوزن'}
                </Button>
              </CardContent>
            </form>
          )}
        </Card>
      )}

      {/* تحويل الكسر */}
      {isAdmin && (
        <Card>
          <form onSubmit={handleConvert}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ArrowLeftRight className="h-4 w-4 text-primary" />
                تحويل كسر إلى حريمي / رجالي
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                أَدخل الوزن المحوَّل والنوع الهدف وسعر جرام التحويل — يُخصم الوزن من الكسر ويُضاف للهدف، ويُسجَّل سعر
                الجرام ليدخل في حساب متوسط شراء {convTo === 'WOMEN' ? 'الحريمي' : 'الرجالي'}.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="conv-weight">الوزن المحول (جم)</Label>
                  <Input
                    id="conv-weight"
                    dir="ltr"
                    type="number"
                    min={0}
                    step="0.001"
                    value={convWeight}
                    onChange={(e) => setConvWeight(e.target.value)}
                    placeholder="مثال: 50"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>التحويل إلى</Label>
                  <Select value={convTo} onValueChange={(t) => setConvTo(t as ConvertSilverInput['toType'])}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="WOMEN">حريمي</SelectItem>
                      <SelectItem value="MEN">رجالي</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="conv-target-ppg">سعر جرام التحويل — {convTo === 'WOMEN' ? 'الحريمي' : 'الرجالي'} (جنيه)</Label>
                  <Input
                    id="conv-target-ppg"
                    dir="ltr"
                    type="number"
                    min={0}
                    step="0.01"
                    value={convTargetPpg}
                    onChange={(e) => setConvTargetPpg(e.target.value)}
                    placeholder="مثال: 2,000"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    يُسجَّل هذا السعر ضمن حساب متوسط شراء {convTo === 'WOMEN' ? 'الحريمي' : 'الرجالي'}.
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="conv-note">ملاحظة (اختياري)</Label>
                <Input
                  id="conv-note"
                  value={convNote}
                  onChange={(e) => setConvNote(e.target.value)}
                  placeholder="مثال: تحويل دفعة من الشغل"
                />
              </div>
            </CardContent>
            <CardContent className="pt-0">
              <Button type="submit" className="w-full" disabled={converting}>
                {converting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowLeftRight className="h-4 w-4" />}
                {converting ? 'جارٍ التحويل...' : 'تحويل الكسر'}
              </Button>
            </CardContent>
          </form>
        </Card>
      )}

      {/* تحويل الفضة / السبائك بين الفروع */}
      {isAdmin && (
        <Card>
          <CardHeader className="space-y-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ArrowLeftRight className="h-4 w-4 text-primary" />
              تحويل لفرع آخر
            </CardTitle>
            <Segmented
              value={transferKind}
              onChange={setTransferKind}
              options={[
                { value: 'silver', label: 'فضة مشغولات' },
                { value: 'bullion', label: 'سبائك' },
              ]}
            />
          </CardHeader>
          <form onSubmit={handleTransfer}>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label>الفرع الوجهة</Label>
                <Select value={transferTo} onValueChange={setTransferTo}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر الفرع" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches
                      .filter((b) => b.id !== id)
                      .map((b) => (
                        <SelectItem key={b.id} value={String(b.id)}>
                          {b.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              {transferKind === 'silver' ? (
                <div className="space-y-2">
                  <Label>الأصناف المرسلة</Label>
                  {transferItems.map((it, i) => (
                    <div key={i} className="flex flex-wrap items-end gap-2">
                      <div className="min-w-[7rem] flex-1 space-y-1">
                        <Label>النوع</Label>
                        <Select value={it.type} onValueChange={(t) => setTransferItem(i, { type: t as SilverSource })}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="MEN">رجالي</SelectItem>
                            <SelectItem value="WOMEN">حريمي</SelectItem>
                            <SelectItem value="KASR">كسر</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="min-w-[7rem] flex-1 space-y-1">
                        <Label>الوزن (جم)</Label>
                        <Input
                          dir="ltr"
                          type="number"
                          min={0}
                          step="0.001"
                          value={it.weight}
                          onChange={(e) => setTransferItem(i, { weight: e.target.value })}
                          placeholder="مثال: 100"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setTransferItems((prev) => prev.filter((_, idx) => idx !== i))}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-2"
                    onClick={() => setTransferItems((prev) => [...prev, { type: 'MEN', weight: '' }])}
                  >
                    <Plus className="h-4 w-4" />
                    إضافة صنف
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>السبائك المرسلة</Label>
                  {transferRows.map((r, i) => (
                    <div key={i} className="flex flex-wrap items-end gap-2">
                      <div className="min-w-[8rem] flex-[2] space-y-1">
                        <Label>نوع السبيكة</Label>
                        <Select value={r.bullionTypeId} onValueChange={(v) => setTransferRow(i, { bullionTypeId: v })}>
                          <SelectTrigger>
                            <SelectValue placeholder="اختر النوع" />
                          </SelectTrigger>
                          <SelectContent>
                            {bullionTypes.map((bt) => (
                              <SelectItem key={bt.id} value={String(bt.id)}>
                                {bt.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="min-w-[6rem] flex-1 space-y-1">
                        <Label>الوزن (جم)</Label>
                        <Input
                          dir="ltr"
                          type="number"
                          min={0}
                          step="0.001"
                          value={r.weight}
                          onChange={(e) => setTransferRow(i, { weight: e.target.value })}
                          placeholder="100"
                        />
                      </div>
                      <div className="min-w-[5rem] flex-1 space-y-1">
                        <Label>العدد</Label>
                        <Input
                          dir="ltr"
                          type="number"
                          min={1}
                          step={1}
                          value={r.count}
                          onChange={(e) => setTransferRow(i, { count: e.target.value })}
                          placeholder="5"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setTransferRows((prev) => prev.filter((_, idx) => idx !== i))}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-2"
                    onClick={() => setTransferRows((prev) => [...prev, { ...EMPTY_BULLION_ROW }])}
                  >
                    <Plus className="h-4 w-4" />
                    إضافة صنف
                  </Button>
                </div>
              )}

              <Button type="submit" className="w-full" disabled={transferring}>
                {transferring && <Loader2 className="h-4 w-4 animate-spin" />}
                <ArrowLeftRight className="h-4 w-4" />
                {transferKind === 'silver' ? 'تحويل الفضة' : 'تحويل السبائك'}
              </Button>
            </CardContent>
          </form>
        </Card>
      )}

      <BullionCard branchId={id} isAdmin={isAdmin} bullionTypes={bullionTypes} />

      {/* سجل حركة الأرصدة */}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <History className="h-4 w-4" />
            سجل حركة الأرصدة
            {!logLoading && log.length > 0 && (
              <Badge variant={netGrams >= 0 ? 'secondary' : 'outline'} className="tabular-nums">
                صافي الصفحة {netGrams >= 0 ? '+' : '−'}
                {fmt3(Math.abs(netGrams))} جم
              </Badge>
            )}
            <Badge variant="secondary" className="ms-auto tabular-nums">
              {logTotal} حركة
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {logLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : log.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">لا توجد حركات مسجلة بعد</p>
          ) : (
            <>
              {log.map((l) => {
                const positive = l.deltaGrams >= 0
                return (
                  <div
                    key={l.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span
                        className={
                          positive
                            ? 'inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-bold tabular-nums text-emerald-600 dark:text-emerald-400'
                            : 'inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-0.5 font-bold tabular-nums text-red-600 dark:text-red-400'
                        }
                      >
                        {positive ? '+' : '−'}
                        {fmt3(Math.abs(l.deltaGrams))} جم
                      </span>
                      <Badge variant="outline">{SILVER_SOURCE_LABELS[l.type]}</Badge>
                      <Badge variant="secondary">{SILVER_LOG_REASON_LABELS[l.reason]}</Badge>
                      {l.note && (
                        <span className="max-w-[12rem] truncate text-xs text-muted-foreground">{l.note}</span>
                      )}
                      {l.user && (
                        <Badge variant="outline" className="gap-1 border-primary/30 text-foreground">
                          <UserRound className="h-3 w-3 text-primary" />
                          {l.user.name}
                        </Badge>
                      )}
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {new Date(l.createdAt).toLocaleString('ar-EG')}
                    </span>
                  </div>
                )
              })}
              {logPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-sm text-muted-foreground">صفحة {logPage} من {logPages}</p>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={logPage <= 1} onClick={() => loadLog(logPage - 1)}>
                      السابق
                    </Button>
                    <Button type="button" variant="outline" size="sm" disabled={logPage >= logPages} onClick={() => loadLog(logPage + 1)}>
                      التالي
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        أنت تعمل كـ {isAdmin ? 'مدير (تصل لكل الفروع)' : `موظف بفرع ${branch.name}`} — التعديلات والتحويلات تُبث لحظياً
        لكل المستخدمين المتصلين.
      </p>
    </div>
  )
}