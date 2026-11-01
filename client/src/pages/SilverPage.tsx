import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  ChevronDown,
  Coins,
  Gem,
  History,
  Loader2,
  Pencil,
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
import { useCatalog } from '@/lib/useCatalog'
import { useBranches } from '@/lib/useBranches'
import { getSocket } from '@/lib/socket'
import { EVENTS } from '@/lib/events'
import { useAuth } from '@/lib/auth'
import type { ConvertSilverInput, Silver, SilverLog, SilverPurchaseInput, SilverSource, BullionType, Category } from '@/lib/types'
import { SILVER_LOG_REASON_LABELS, SILVER_SOURCE_LABELS } from '@/lib/types'
import { fmtNumber as fm } from '@/lib/format'
import { cn } from '@/lib/utils'
import { refine, round3 } from '@/utils/sales'
import { FadeIn, Stagger, StaggerItem } from '@/components/motion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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
  carat?: string
}

type SilverCardType = 'MEN' | 'WOMEN' | 'SCRAP'

const CARAT_TYPE_META: {
  type: SilverCardType
  label: string
  balance: 'men' | 'women' | 'kasr'
  icon: typeof TrendingUp
}[] = [
  { type: 'MEN', label: 'فضة رجالي', balance: 'men', icon: TrendingUp },
  { type: 'WOMEN', label: 'فضة حريمي', balance: 'women', icon: Sparkles },
  { type: 'SCRAP', label: 'كسر', balance: 'kasr', icon: Coins },
]

type SilverTab = 'overview' | 'ops' | 'log' | 'bullion'

const SILVER_TABS: { key: SilverTab; label: string; hint: string; icon: typeof Gem }[] = [
  {
    key: 'overview',
    label: 'نظرة عامة',
    hint: 'الأرصدة الحالية لكل نوع موزَّعة على العيارات — للعرض فقط.',
    icon: Gem,
  },
  {
    key: 'ops',
    label: 'العمليات',
    hint: 'كل ما يغيّر المخزون: إضافة بسعر الجرام، تحويل الكسر، والتحويل بين الفروع.',
    icon: Settings2,
  },
  {
    key: 'log',
    label: 'السجل',
    hint: 'كل حركة دخلت أو خرجت من المخزون مع النوع والعيار ومن نفّذها ووقتها.',
    icon: History,
  },
  {
    key: 'bullion',
    label: 'السبائك',
    hint: 'رصيد السبائك بالعدد (سبيكة × وزن) — مخزون مستقل عن الفضة المشغولة.',
    icon: Coins,
  },
]

const sourceToCardType = (s: SilverSource): SilverCardType =>
  s === 'MEN' ? 'MEN' : s === 'WOMEN' ? 'WOMEN' : 'SCRAP'

interface BullionTransferRow {
  bullionTypeId: string
  weight: string
  count: string
}

const EMPTY_BULLION_ROW: BullionTransferRow = { bullionTypeId: '', weight: '', count: '' }

function CategoryGramsBlock({
  open,
  onToggle,
  categories,
  gramsFor,
}: {
  open: boolean
  onToggle: () => void
  categories: Category[]
  gramsFor: (catId: number) => number
}) {
  const withGrams = categories.filter((c) => gramsFor(c.id) > 0)
  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <span>جرامات الأصناف ({withGrams.length})</span>
        <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-2 max-h-44 space-y-0.5 overflow-auto rounded-lg border p-2">
          {categories.length === 0 && (
            <p className="px-1 py-1 text-[11px] text-muted-foreground">لا توجد أصناف مضافة بعد</p>
          )}
          {categories.map((c) => {
            const g = gramsFor(c.id)
            const none = g <= 0
            return (
              <div key={c.id} className="flex items-center justify-between gap-2 rounded px-2 py-1.5">
                <span className={cn('truncate text-[11px]', none && 'text-muted-foreground')}>{c.name}</span>
                {none ? (
                  <span className="shrink-0 text-[10px] text-muted-foreground">بدون رصيد</span>
                ) : (
                  <span
                    dir="ltr"
                    className="shrink-0 text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400"
                  >
                    {fmt3(g)} جم
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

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

function MovementEditDialog({
  open,
  onOpenChange,
  branchId,
  movement,
  categories,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  branchId: number
  movement: SilverLog | null
  categories: Category[]
  onSaved: () => void
}) {
  const [delta, setDelta] = useState('')
  const [carat, setCarat] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [refined, setRefined] = useState('')
  const [ppg, setPpg] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (movement) {
      setDelta(String(movement.deltaGrams))
      setCarat(movement.carat != null ? String(movement.carat) : '')
      setCategoryId(movement.categoryId != null ? String(movement.categoryId) : '')
      setRefined(movement.refinedWeightGrams != null ? String(movement.refinedWeightGrams) : '')
      setPpg(movement.pricePerGram != null ? String(movement.pricePerGram) : '')
      setNote(movement.note ?? '')
    }
  }, [movement])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!movement) return
    const d = Number(delta)
    if (Number.isNaN(d) || d === 0) {
      toast.error('القيمة يجب أن تكون رقماً غير صفري')
      return
    }
    setSaving(true)
    try {
      const caratV = carat ? Number(carat) : null
      const catV = categoryId ? Number(categoryId) : null
      const refinedV = refined ? Number(refined) : null
      await api.patch(`/branches/${branchId}/silver/movements/${movement.id}`, {
        deltaGrams: d,
        carat: caratV,
        categoryId: catV,
        refinedWeightGrams: refinedV,
        ...(d > 0 && ppg ? { pricePerGram: Number(ppg) } : {}),
        note: note.trim() || null,
      })
      toast.success('تم تعديل الحركة وإعادة احتساب الأرصدة')
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تعديل الحركة')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>تعديل حركة يدوية #{movement?.id}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>القيمة (موقعة بالجم)</Label>
              <Input dir="ltr" type="number" step="0.001" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="100 أو -50" />
            </div>
            <div className="space-y-1.5">
              <Label>العيار</Label>
              <Select value={carat} onValueChange={setCarat}>
                <SelectTrigger>
                  <SelectValue placeholder="بدون عيار" />
                </SelectTrigger>
                <SelectContent>
                  {[925, 800, 999, 700].map((c) => (
                    <SelectItem key={c} value={String(c)}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>الصنف</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger>
                  <SelectValue placeholder="بدون صنف" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>الوزن المُكرَّر (جم)</Label>
              <Input dir="ltr" type="number" min={0} step="0.001" value={refined} onChange={(e) => setRefined(e.target.value)} placeholder="اختياري" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>سعر الجرام (للإضافة فقط)</Label>
              <Input dir="ltr" type="number" min={0} step="0.01" value={ppg} onChange={(e) => setPpg(e.target.value)} placeholder="اختياري" />
            </div>
            <div className="space-y-1.5">
              <Label>ملاحظة</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة" />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              حفظ التعديل
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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

  // أرصدة الأصناف (جرامات كل صنف داخل كل نوع فضة)
  const [catGrams, setCatGrams] = useState<Map<string, number>>(new Map())
  const [openCat, setOpenCat] = useState<SilverCardType | null>(null)
  const [editingMove, setEditingMove] = useState<SilverLog | null>(null)

  // أرصدة العيارات (توزيع رصيد كل نوع على العيارات/الأصناف)
  const [caratGrams, setCaratGrams] = useState<Map<string, number>>(new Map())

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
  const [purchaseCarat, setPurchaseCarat] = useState('')
  const [purchaseCategoryId, setPurchaseCategoryId] = useState('')
  const [purchaseRefined, setPurchaseRefined] = useState('')
  const [purchaseNote, setPurchaseNote] = useState('')
  const [purchasing, setPurchasing] = useState(false)

  // تحويل الكسر
  const [convWeight, setConvWeight] = useState('')
  const [convTo, setConvTo] = useState<ConvertSilverInput['toType']>('WOMEN')
  const [convCarat, setConvCarat] = useState('')
  const [convTargetPpg, setConvTargetPpg] = useState('')
  const [convNote, setConvNote] = useState('')
  const [converting, setConverting] = useState(false)

  // توزيع رصيد «بدون عيار / بدون صنف» على أصناف بعيارات
  const [distributeType, setDistributeType] = useState<SilverCardType>('MEN')
  const [distributeOpen, setDistributeOpen] = useState(false)
  const [distributeLines, setDistributeLines] = useState<{ categoryId: string; carat: string; grams: string }[]>([])
  const [distributeNote, setDistributeNote] = useState('')
  const [distributing, setDistributing] = useState(false)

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
  const [tab, setTab] = useState<SilverTab>('overview')

  const branch = useMemo(() => branches.find((b) => b.id === id), [branches, id])
  const isAdmin = user?.role === 'ADMIN'
  const { categories } = useCatalog()
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories])
  const soldByWeightCats = useMemo(
    () => categories.filter((c) => c.categoryType === 'ITEM' && c.soldByWeight),
    [categories],
  )
  const menCats = useMemo(() => categories.filter((c) => c.categoryType === 'ITEM' && c.soldByWeight && c.type?.slug === 'men'), [categories])
  const womenCats = useMemo(() => categories.filter((c) => c.categoryType === 'ITEM' && c.soldByWeight && c.type?.slug === 'women'), [categories])
  const rowsByType = useMemo(() => {
    const byType: Record<SilverCardType, Category[]> = { MEN: [], WOMEN: [], SCRAP: [] }
    const catById = new Map(categories.map((c) => [c.id, c]))
    for (const [key, g] of catGrams) {
      if (g <= 0) continue
      const colon = key.indexOf(':')
      if (colon < 0) continue
      const t = key.slice(0, colon) as SilverCardType
      if (t !== 'MEN' && t !== 'WOMEN' && t !== 'SCRAP') continue
      const cat = catById.get(Number(key.slice(colon + 1)))
      if (cat) byType[t].push(cat)
    }
    return byType
  }, [catGrams, categories])
  const cardCategories = useMemo(() => {
    const base: Record<SilverCardType, Category[]> = { MEN: menCats, WOMEN: womenCats, SCRAP: soldByWeightCats }
    const out: Record<SilverCardType, Category[]> = { MEN: [], WOMEN: [], SCRAP: [] }
    for (const t of ['MEN', 'WOMEN', 'SCRAP'] as const) {
      const seen = new Set<number>()
      const acc: Category[] = []
      for (const c of [...rowsByType[t], ...base[t]]) {
        if (!seen.has(c.id)) {
          seen.add(c.id)
          acc.push(c)
        }
      }
      out[t] = acc
    }
    return out
  }, [rowsByType, menCats, womenCats, soldByWeightCats])
  const gramsFor = (type: SilverCardType, catId: number) => catGrams.get(`${type}:${catId}`) ?? 0

  // تجميع أرصدة العيارات: كل نوع ← مجموعة (عيار → إجمالي + تفاصيله بالأصناف)
  const caratRows = useMemo(() => {
    const out: Record<
      SilverCardType,
      { carat: number; grams: number; parts: { name: string; grams: number; negative: boolean; catId: number }[] }[]
    > = { MEN: [], WOMEN: [], SCRAP: [] }
    const acc: Record<SilverCardType, Map<number, { grams: number; parts: Map<number, number> }>> = {
      MEN: new Map(),
      WOMEN: new Map(),
      SCRAP: new Map(),
    }
    for (const [key, g] of caratGrams) {
      const parts = key.split(':')
      if (parts.length !== 3) continue
      const [t, caratRaw, catRaw] = parts
      if (t !== 'MEN' && t !== 'WOMEN' && t !== 'SCRAP') continue
      const carat = Number(caratRaw)
      const cat = Number(catRaw)
      const m = acc[t]
      const row = m.get(carat) ?? { grams: 0, parts: new Map<number, number>() }
      row.grams = round3(row.grams + g)
      row.parts.set(cat, round3((row.parts.get(cat) ?? 0) + g))
      m.set(carat, row)
    }
for (const t of ['MEN', 'WOMEN', 'SCRAP'] as const) {
    out[t] = [...acc[t].entries()]
      .map(([carat, r]) => {
        const parts = [...r.parts.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([catId, grams]) => ({
            name: catId === 0 ? 'بدون صنف' : catMap.get(catId) ?? `صنف #${catId}`,
            grams,
            negative: grams < 0,
            catId,
          }))
        // صف «بدون عيار»: نعرض فقط الأجزاء الموجبة (القابلة للتوزيع) — لا إظهار سالب/أحمر بجانب «بدون صنف»
        const shown = carat === 0 ? parts.filter((p) => p.grams > 0) : parts
        return {
          carat,
          grams: round3(shown.reduce((s, p) => s + p.grams, 0)),
          parts: shown,
        }
      })
      .sort((a, b) => (a.carat === 0 ? 1 : 0) - (b.carat === 0 ? 1 : 0) || a.carat - b.carat)
  }
    return out
  }, [caratGrams, catMap])

  // العيارات المتاحة بكل نوع (لأدوات الاختيار: التحويل/التحويل بين الفروع)
  const caratOptionsByType = useMemo(() => {
    const out: Record<SilverCardType, { value: string; label: string }[]> = { MEN: [], WOMEN: [], SCRAP: [] }
    for (const [key, g] of caratGrams) {
      if (g <= 0) continue
      const parts = key.split(':')
      if (parts.length !== 3) continue
      const [t, caratRaw] = parts
      if (t !== 'MEN' && t !== 'WOMEN' && t !== 'SCRAP') continue
      const carat = Number(caratRaw)
      if (!(carat > 0)) continue
      const arr = out[t]
      if (!arr.some((o) => o.value === caratRaw)) arr.push({ value: caratRaw, label: `عيار ${carat}` })
    }
    for (const t of ['MEN', 'WOMEN', 'SCRAP'] as const) out[t].sort((a, b) => Number(a.value) - Number(b.value))
    return out
  }, [caratGrams])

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

  const loadCatGrams = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) return
    try {
      const res = await api.get<{ items: { type: 'MEN' | 'WOMEN' | 'SCRAP'; categoryId: number; currentGrams: number }[] }>(
        `/branches/${id}/silver/category-grams`,
      )
      const map = new Map<string, number>()
      for (const it of res.items) map.set(`${it.type}:${it.categoryId}`, it.currentGrams)
      setCatGrams(map)
    } catch {
      /* ignore */
    }
  }, [id])

  const loadCaratGrams = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) return
    try {
      const res = await api.get<{ items: { type: 'MEN' | 'WOMEN' | 'SCRAP'; carat: number; categoryId: number; currentGrams: number }[] }>(
        `/branches/${id}/silver/carat-grams`,
      )
      const map = new Map<string, number>()
      for (const it of res.items) map.set(`${it.type}:${it.carat}:${it.categoryId}`, it.currentGrams)
      setCaratGrams(map)
    } catch {
      /* ignore */
    }
  }, [id])

  useEffect(() => {
    loadCatGrams()
  }, [loadCatGrams])

  useEffect(() => {
    loadCaratGrams()
  }, [loadCaratGrams])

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
      loadCatGrams()
      loadCaratGrams()
    }
    s.on(EVENTS.SILVER_STOCK_UPDATED, onStockChanged)
    s.on(EVENTS.SILVER_CONVERT_CREATED, onStockChanged)
    s.on(EVENTS.SILVER_CARAT_UPDATED, (raw: { branchId?: number }) => {
      if (raw.branchId == null || raw.branchId !== id) return
      loadCatGrams()
      loadCaratGrams()
      loadLog(1)
    })
    return () => {
      s.off(EVENTS.SILVER_STOCK_UPDATED, onSilverStock)
      s.off(EVENTS.SILVER_STOCK_UPDATED, onStockChanged)
      s.off(EVENTS.SILVER_CONVERT_CREATED, onStockChanged)
      s.off(EVENTS.SILVER_CARAT_UPDATED)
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
      loadCatGrams()
      loadCaratGrams()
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
      const caratV = purchaseCarat ? Number(purchaseCarat) : null
      const catV = purchaseCategoryId ? Number(purchaseCategoryId) : null
      const autoRefined = caratV && caratV !== 925 ? round3((weight / 925) * caratV) : weight
      const refinedV = purchaseRefined ? Number(purchaseRefined) : autoRefined
      const res = await api.post<{ stock: { currentGrams: number } }>(`/branches/${id}/silver/adjust`, {
        type: purchaseType === 'KASR' ? 'SCRAP' : purchaseType,
        deltaGrams: weight,
        pricePerGram: ppg,
        ...(caratV != null ? { carat: caratV } : {}),
        ...(catV != null ? { categoryId: catV } : {}),
        ...(catV != null && refinedV > 0 ? { refinedWeightGrams: refinedV } : {}),
        note: purchaseNote.trim() || undefined,
      })
      if (silver)
        setSilver({ ...silver, [purchaseType === 'KASR' ? 'kasrGrams' : `${purchaseType.toLowerCase()}Grams`]: res.stock.currentGrams })
      toast.success('تم إضافة وزن الفضة وتسجيل سعر الجرام')
      setPurchaseWeight('')
      setPurchasePrice('')
      setPurchaseCarat('')
      setPurchaseCategoryId('')
      setPurchaseRefined('')
      setPurchaseNote('')
      loadLog(1)
      refreshBranches()
      loadAvgCosts()
      loadCatGrams()
      loadCaratGrams()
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
        ...(convCarat ? { carat: Number(convCarat) } : {}),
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
      setConvCarat('')
      setConvTargetPpg('')
      setConvNote('')
      loadLog(1)
      refreshBranches()
      loadAvgCosts()
      loadCatGrams()
      loadCaratGrams()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر التحويل')
    } finally {
      setConverting(false)
    }
  }

  // ═══════════════ توزيع رصيد «بدون عيار» على أصناف بعيارات ═══════════════
  // المتاح للتوزيع = كل صناديق العيار 0 الموجبة لهذا النوع (بدون صنف أو بصنف) — لكل الأنواع
  const unallocatedFor = (t: SilverCardType) => {
    let sum = 0
    for (const [key, g] of caratGrams) {
      const parts = key.split(':')
      if (parts.length !== 3) continue
      if (parts[0] !== t) continue
      if (Number(parts[1]) !== 0) continue
      if (g > 0) sum += g
    }
    return round3(sum)
  }

  function openDistribute(t: SilverCardType) {
    setDistributeType(t)
    setDistributeLines([{ categoryId: '', carat: '', grams: '' }])
    setDistributeNote('')
    setDistributeOpen(true)
  }

  async function handleDistribute(e: React.FormEvent) {
    e.preventDefault()
    const lines = distributeLines
      .map((l) => ({
        categoryId: Number(l.categoryId),
        carat: Number(l.carat),
        grams: Number(l.grams),
      }))
      .filter((l) => l.categoryId > 0 && l.grams > 0)
    if (lines.length === 0) {
      toast.error('أضف سطر توزيع واحدًا على الأقل (صنف + عيار + وزن)')
      return
    }
    const total = round3(lines.reduce((a, l) => a + l.grams, 0))
    const avail = unallocatedFor(distributeType)
    if (total > avail + 1e-9) {
      toast.error(`المجموع الموزع (${fmt3(total)} جم) يتجاوز المتاح «بدون عيار» (${fmt3(avail)} جم)`)
      return
    }
    setDistributing(true)
    try {
      await api.post<{ moved: number }>(`/branches/${id}/silver/distribute-unallocated`, {
        type: distributeType,
        lines: lines.map((l) => ({ categoryId: l.categoryId, carat: l.carat, grams: round3(l.grams) })),
        note: distributeNote.trim() || undefined,
      })
      toast.success(`تم توزيع ${fmt3(total)} جم على الأصناف — والباقي يظل «بدون عيار»`)
      setDistributeOpen(false)
      loadLog(1)
      loadCatGrams()
      loadCaratGrams()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر التوزيع')
    } finally {
      setDistributing(false)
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
          lines: items.map((it) => ({
            type: it.type === 'KASR' ? 'SCRAP' : it.type,
            grams: Number(it.weight),
            ...(it.carat ? { carat: Number(it.carat) } : {}),
          })),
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
      loadCatGrams()
      loadCaratGrams()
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
    <div className="mx-auto w-full max-w-5xl space-y-6">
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

      {/* شريط الأقسام — كل قسم يعرض مهمة واحدة فقط بدل تمرير طويل */}
      <div className="space-y-2">
      <div
        className="flex w-full max-w-3xl items-center gap-1 overflow-x-auto rounded-xl border bg-muted/60 p-1"
        role="tablist"
        aria-label="أقسام مخزون الفضة"
      >
        {SILVER_TABS.map((t) => {
          const Icon = t.icon
          const tabActive = tab === t.key
          return (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={tabActive}
              onClick={() => setTab(t.key)}
              className={
                tabActive
                  ? 'flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-l from-primary to-[#9C6BF0] px-4 text-xs font-semibold text-white shadow-sm sm:text-sm'
                  : 'flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm'
              }
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          )
        })}
      </div>
        <p className="px-1 text-xs text-muted-foreground">{SILVER_TABS.find((t) => t.key === tab)?.hint}</p>
      </div>

      {/* نظرة عامة — الأرصدة الحالية وتوزيعها بالعيارات */}
      {tab === 'overview' && (
        <>
      {/* بطاقات الأرصدة الحالية */}
      <Stagger className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StaggerItem className="h-full">
          <Card className={cn('h-full', updating ? 'ring-2 ring-emerald-300' : '')}>
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">فضة رجالي</p>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                  <TrendingUp className="h-4 w-4" />
                </span>
              </div>
              <p dir="ltr" className="text-2xl font-bold leading-none tabular-nums sm:text-3xl">
                <AnimatedNumber value={totals.men} format={fmt3} />
                <span className="ms-1.5 text-sm font-normal text-muted-foreground">جم</span>
              </p>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5">
                <span className="text-[11px] text-muted-foreground">متوسط سعر الجرام</span>
                <span dir="ltr" className="text-xs font-semibold tabular-nums text-primary">
                  {avgCosts && avgCosts.men > 0 ? <AnimatedNumber value={avgCosts.men} format={(n) => fm(n, 2)} /> : '—'}
                </span>
              </div>
              <CategoryGramsBlock
                open={openCat === 'MEN'}
                onToggle={() => setOpenCat(openCat === 'MEN' ? null : 'MEN')}
                categories={cardCategories.MEN}
                gramsFor={(catId) => gramsFor('MEN', catId)}
              />
            </CardContent>
          </Card>
        </StaggerItem>
        <StaggerItem className="h-full">
          <Card className={cn('h-full', updating ? 'ring-2 ring-emerald-300' : '')}>
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">فضة حريمي</p>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-pink-500/15 text-pink-600 dark:text-pink-400">
                  <Sparkles className="h-4 w-4" />
                </span>
              </div>
              <p dir="ltr" className="text-2xl font-bold leading-none tabular-nums sm:text-3xl">
                <AnimatedNumber value={totals.women} format={fmt3} />
                <span className="ms-1.5 text-sm font-normal text-muted-foreground">جم</span>
              </p>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5">
                <span className="text-[11px] text-muted-foreground">متوسط سعر الجرام</span>
                <span dir="ltr" className="text-xs font-semibold tabular-nums text-primary">
                  {avgCosts && avgCosts.women > 0 ? <AnimatedNumber value={avgCosts.women} format={(n) => fm(n, 2)} /> : '—'}
                </span>
              </div>
              <CategoryGramsBlock
                open={openCat === 'WOMEN'}
                onToggle={() => setOpenCat(openCat === 'WOMEN' ? null : 'WOMEN')}
                categories={cardCategories.WOMEN}
                gramsFor={(catId) => gramsFor('WOMEN', catId)}
              />
            </CardContent>
          </Card>
        </StaggerItem>
        <StaggerItem className="h-full">
          <Card className={cn('h-full', updating ? 'ring-2 ring-emerald-300' : '')}>
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">كسر</p>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <Coins className="h-4 w-4" />
                </span>
              </div>
              <p dir="ltr" className="text-2xl font-bold leading-none tabular-nums sm:text-3xl">
                <AnimatedNumber value={totals.kasr} format={fmt3} />
                <span className="ms-1.5 text-sm font-normal text-muted-foreground">جم</span>
              </p>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5">
                <span className="text-[11px] text-muted-foreground">متوسط سعر الجرام</span>
                <span dir="ltr" className="text-xs font-semibold tabular-nums text-primary">
                  {avgCosts && avgCosts.kasr > 0 ? <AnimatedNumber value={avgCosts.kasr} format={(n) => fm(n, 2)} /> : '—'}
                </span>
              </div>
              <CategoryGramsBlock
                open={openCat === 'SCRAP'}
                onToggle={() => setOpenCat(openCat === 'SCRAP' ? null : 'SCRAP')}
                categories={cardCategories.SCRAP}
                gramsFor={(catId) => gramsFor('SCRAP', catId)}
              />
            </CardContent>
          </Card>
        </StaggerItem>
        <StaggerItem className="h-full">
          <Card className="h-full bg-gradient-to-br from-primary to-[#723EC3] text-primary-foreground">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">إجمالي رصيد الفضة</p>
                <Gem className="h-4 w-4 text-primary-foreground/80" />
              </div>
              <p dir="ltr" className="text-2xl font-bold leading-none tabular-nums sm:text-3xl">
                <AnimatedNumber value={totals.total} format={fmt3} />
                <span className="ms-1.5 text-sm font-normal text-primary-foreground/80">جم</span>
              </p>
              <p className="text-[11px] text-primary-foreground/70">رجالي + حريمي + كسر (بدون السبائك)</p>
            </CardContent>
          </Card>
        </StaggerItem>
      </Stagger>

      {/* توزيع الأرصدة بالعيارات */}
      <Card>
        <CardHeader className="space-y-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gem className="h-4 w-4 text-primary" />
            توزيع الأرصدة بالعيارات
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            رصيد كل نوع موزَّع على العيارات المسجَّلة (مشتريات المورد/الكسر/الإضافات اليدوية). «بدون عيار» = رصيد لم
            يُسند لعيار محدد (قد يكون سالبًا عند خصم بلا عيار من رصيد مُسند).
          </p>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {CARAT_TYPE_META.map(({ type, label, balance, icon: Icon }) => {
            const rows = caratRows[type]
            return (
              <div key={type} className="rounded-xl border bg-card p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    <Icon className="h-4 w-4" />
                    {label}
                  </span>
                  <span dir="ltr" className="text-xs font-bold tabular-nums text-primary">
                    {fmt3(totals[balance])} جم
                  </span>
                </div>
                {rows.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-muted-foreground">
                    لا توجد أرصدة مسجَّلة بالعيارات لهذا النوع
                  </p>
                ) : (
                  <div className="space-y-2">
                    {rows.map((row) => (
                      <div key={row.carat} className="rounded-lg bg-muted/60 p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              'rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                              row.carat === 0
                                ? 'bg-muted text-muted-foreground'
                                : 'bg-primary/10 text-primary',
                            )}
                          >
                            {row.carat === 0 ? 'بدون عيار' : `عيار ${row.carat}`}
                          </span>
                          <span
                            dir="ltr"
                            className={cn(
                              'text-xs font-semibold tabular-nums',
                              row.grams < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400',
                            )}
                          >
                            {fmt3(row.grams)} جم
                          </span>
                        </div>
                        {row.parts.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {row.parts.map((p) => (
                              <span
                                key={p.name}
                                dir="ltr"
                                className={cn(
                                  'rounded-md px-2 py-0.5 text-[11px] tabular-nums',
                                  p.catId === 0
                                    ? 'bg-primary/15 font-bold text-primary ring-1 ring-primary/30'
                                    : p.negative
                                      ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                      : 'bg-background text-muted-foreground',
                                )}
                              >
                                {p.name} {fmt3(p.grams)}
                              </span>
                            ))}
                          </div>
                        )}
                        {/* توزيع رصيد «بدون عيار» إلى أصناف بعيارات — تبقى البقية بدون عيار */}
                        {isAdmin && row.carat === 0 && unallocatedFor(type) > 0 && (
                          <button
                            type="button"
                            onClick={() => openDistribute(type)}
                            className="mt-2 flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                            توزيع «بدون عيار» ({fmt3(unallocatedFor(type))} جم) إلى أصناف
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>

        </>
      )}

      {/* العمليات — إضافة / تحويل كسر / تحويل بين الفروع */}
      {tab === 'ops' && (
        <>
          {!isAdmin && (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                العمليات (الإضافة والتحويلات) متاحة لمدير النظام فقط — يمكنك عرض الأرصدة والسجل.
              </CardContent>
            </Card>
          )}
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
                    <Select value={purchaseType} onValueChange={(t) => {
                      setPurchaseType(t as SilverPurchaseInput['type'])
                      setPurchaseCategoryId('')
                    }}>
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>العيار (اختياري)</Label>
                    <Select value={purchaseCarat} onValueChange={setPurchaseCarat}>
                      <SelectTrigger>
                        <SelectValue placeholder="بدون عيار" />
                      </SelectTrigger>
                      <SelectContent>
                        {[925, 800, 999, 700].map((c) => (
                          <SelectItem key={c} value={String(c)}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>الصنف (اختياري)</Label>
                    <Select value={purchaseCategoryId} onValueChange={setPurchaseCategoryId}>
                      <SelectTrigger>
                        <SelectValue placeholder="بدون صنف" />
                      </SelectTrigger>
                      <SelectContent>
                        {(purchaseType === 'KASR' ? soldByWeightCats : purchaseType === 'MEN' ? menCats : womenCats).map(
                          (c) => (
                            <SelectItem key={c.id} value={String(c.id)}>
                              {c.name}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="purchase-refined">الوزن المُكرَّر (جم) — اختياري</Label>
                    <Input
                      id="purchase-refined"
                      dir="ltr"
                      type="number"
                      min={0}
                      step="0.001"
                      value={purchaseRefined}
                      onChange={(e) => setPurchaseRefined(e.target.value)}
                      placeholder="يُحسب تلقائيًا من العيار"
                    />
                  </div>
                </div>
                {purchaseCarat && Number(purchaseWeight) > 0 && (
                  <p className="text-xs text-muted-foreground">
                    بعد التحييف:{' '}
                    <b dir="ltr" className="tabular-nums">
                      {fmt3(refine(Number(purchaseWeight), Number(purchaseCarat)))}
                    </b>{' '}
                    جم — يُسجَّل مع الصنف لزيادة رصيد الصنف
                  </p>
                )}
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
                <div className="space-y-1.5">
                  <Label>عيار الكسر المحوَّل (اختياري)</Label>
                  <Select value={convCarat} onValueChange={setConvCarat}>
                    <SelectTrigger>
                      <SelectValue placeholder="بدون عيار" />
                    </SelectTrigger>
                    <SelectContent>
                      {caratOptionsByType.SCRAP.length === 0 ? (
                        <SelectItem value="__none__" disabled>
                          لا توجد عيارات مسجلة في الكسر
                        </SelectItem>
                      ) : (
                        <>
                          {caratOptionsByType.SCRAP.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </>
                      )}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    يُخصم الوزن من الكسر بهذا العيار — مُحكَم: لا يمر إن كان رصيد العيار غير كافٍ.
                  </p>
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
                        <Select value={it.type} onValueChange={(t) => {
                          setTransferItem(i, { type: t as SilverSource, carat: '' })
                        }}>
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
                        <Label>العيار (اختياري)</Label>
                        <Select value={it.carat ?? ''} onValueChange={(c) => setTransferItem(i, { carat: c })}>
                          <SelectTrigger>
                            <SelectValue placeholder="بدون عيار" />
                          </SelectTrigger>
                          <SelectContent>
                            {(caratOptionsByType[sourceToCardType(it.type)]).length === 0 ? (
                              <SelectItem value="__none__" disabled>
                                لا توجد عيارات مسجلة
                              </SelectItem>
                            ) : (
                              caratOptionsByType[sourceToCardType(it.type)].map((o) => (
                                <SelectItem key={o.value} value={o.value}>
                                  {o.label}
                                </SelectItem>
                              ))
                            )}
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

        </>
      )}

      {/* السبائك — مخزون مستقل بالعدد */}
      {tab === 'bullion' && (
        <BullionCard branchId={id} isAdmin={isAdmin} bullionTypes={bullionTypes} />
      )}

      <MovementEditDialog
        open={Boolean(editingMove)}
        onOpenChange={(v) => !v && setEditingMove(null)}
        branchId={id}
        movement={editingMove}
        categories={
          editingMove?.type === 'MEN' ? menCats : editingMove?.type === 'WOMEN' ? womenCats : soldByWeightCats
        }
        onSaved={() => {
          loadLog(1)
          refreshBranches()
          loadAvgCosts()
          loadCatGrams()
          loadCaratGrams()
        }}
      />

      {/* السجل — كل حركة دخلت أو خرجت من المخزون */}
      {tab === 'log' && (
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
                      {l.carat != null && <Badge variant="outline">عيار {l.carat}</Badge>}
                      {l.categoryId != null && (
                        <Badge variant="outline">{catMap.get(l.categoryId) ?? `صنف #${l.categoryId}`}</Badge>
                      )}
                      {l.refinedWeightGrams != null && l.refinedWeightGrams > 0 && (
                        <Badge variant="secondary" className="tabular-nums">
                          مُكرَّر {fmt3(l.refinedWeightGrams)} جم
                        </Badge>
                      )}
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
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isAdmin && l.reason === 'MANUAL' && (
                        <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingMove(l)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {new Date(l.createdAt).toLocaleString('ar-EG')}
                      </span>
                    </div>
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
      )}

      <p className="text-xs text-muted-foreground">
        أنت تعمل كـ {isAdmin ? 'مدير (تصل لكل الفروع)' : `موظف بفرع ${branch.name}`} — التعديلات والتحويلات تُبث لحظياً
        لكل المستخدمين المتصلين.
      </p>

      {/* توزيع رصيد «بدون عيار» إلى أصناف بعيارات */}
      <Dialog open={distributeOpen} onOpenChange={(v) => !distributing && setDistributeOpen(v)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-primary" />
              توزيع «بدون عيار» — {CARAT_TYPE_META.find((m) => m.type === distributeType)?.label}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDistribute} className="space-y-3">
            <div className="rounded-lg border bg-muted/40 p-2 text-xs text-muted-foreground">
              أضف سطرًا واحدًا أو أكثر (صنف + عيار + وزن) — يُخصم مجموع الأسطر من رصيد «بدون عيار»
              والمتبقي يظل «بدون عيار»: المتاح الآن{' '}
              <b dir="ltr" className="tabular-nums text-primary">{fmt3(unallocatedFor(distributeType))} جم</b>
            </div>

            <div className="space-y-2">
              {distributeLines.map((line, i) => (
                <div key={i} className="grid grid-cols-1 gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_5rem_6rem_2rem]">
                  <div className="space-y-1">
                    <Label className="text-[11px]">الصنف</Label>
                    <Select
                      value={line.categoryId}
                      onValueChange={(v) =>
                        setDistributeLines((prev) => prev.map((l, j) => (j === i ? { ...l, categoryId: v } : l)))
                      }
                    >
                      <SelectTrigger className="h-8" dir="rtl">
                        <SelectValue placeholder="اختر الصنف" />
                      </SelectTrigger>
                      <SelectContent>
                        {(distributeType === 'MEN' ? menCats : distributeType === 'WOMEN' ? womenCats : soldByWeightCats).map(
                          (c) => (
                            <SelectItem key={c.id} value={String(c.id)}>
                              {c.name}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">العيار</Label>
                    <Input
                      dir="ltr"
                      className="h-8"
                      type="number"
                      min={0}
                      step="0.001"
                      placeholder="925"
                      value={line.carat}
                      onChange={(e) =>
                        setDistributeLines((prev) => prev.map((l, j) => (j === i ? { ...l, carat: e.target.value } : l)))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">الوزن (جم)</Label>
                    <Input
                      dir="ltr"
                      className="h-8"
                      type="number"
                      min={0}
                      step="0.001"
                      placeholder="10"
                      value={line.grams}
                      onChange={(e) =>
                        setDistributeLines((prev) => prev.map((l, j) => (j === i ? { ...l, grams: e.target.value } : l)))
                      }
                    />
                  </div>
                  <div className="flex items-end justify-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-rose-500"
                      disabled={distributeLines.length <= 1}
                      onClick={() => setDistributeLines((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => setDistributeLines((prev) => [...prev, { categoryId: '', carat: '', grams: '' }])}
            >
              <Plus className="h-4 w-4" />
              إضافة سطر
            </Button>

            <div className="space-y-1.5">
              <Label htmlFor="distribute-note">ملاحظة (اختياري)</Label>
              <Input id="distribute-note" value={distributeNote} onChange={(e) => setDistributeNote(e.target.value)} placeholder="مثال: توزيع رصيد قديم ليظهر بالعيارات" />
            </div>

            {(() => {
              const sum = round3(distributeLines.reduce((a, l) => a + (Number(l.grams) || 0), 0))
              const avail = unallocatedFor(distributeType)
              const remaining = round3(avail - sum)
              return (
                <div className="rounded-lg border bg-muted/40 p-2 text-xs">
                  <span className="text-muted-foreground">مجموع الأسطر:</span>{' '}
                  <b dir="ltr" className="tabular-nums text-primary">{fmt3(sum)} جم</b>
                  <span className="mx-1 text-muted-foreground">·</span>
                  <span className="text-muted-foreground">المتبقي «بدون عيار»:</span>{' '}
                  <b dir="ltr" className={cn('tabular-nums', remaining < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>
                    {fmt3(remaining)} جم
                  </b>
                </div>
              )
            })()}

            <DialogFooter>
              <Button type="submit" disabled={distributing}>
                {distributing && <Loader2 className="h-4 w-4 animate-spin" />}
                توزيع الأرصدة
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}