import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Boxes,
  Flower2,
  Gem,
  Infinity,
  Layers,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useCatalog } from '@/lib/useCatalog'
import { FadeIn, Stagger, StaggerItem, Tap } from '@/components/motion'
import type { Category, SystemType, BullionType } from '@/lib/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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

const TYPE_TILE: Record<string, { icon: typeof User; cls: string }> = {
  men: { icon: User, cls: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
  women: { icon: Flower2, cls: 'bg-rose-500/10 text-rose-600 dark:text-rose-400' },
  'not-specific': { icon: Infinity, cls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
  workshop: { icon: Wrench, cls: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
}

function tileFor(c: Category) {
  const key = c.categoryType === 'WORKSHOP' ? 'workshop' : c.type?.slug ?? ''
  return TYPE_TILE[key] ?? { icon: Gem, cls: 'bg-primary/10 text-primary' }
}

type AddKind = 'ITEM' | 'WORKSHOP' | 'BULLION'

function AddCategoryDialog({
  open,
  onOpenChange,
  types,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  types: SystemType[]
  onSaved: () => void
}) {
  const [kind, setKind] = useState<AddKind>('ITEM')
  const [name, setName] = useState('')
  const [typeId, setTypeId] = useState('')
  const [soldByWeight, setSoldByWeight] = useState(true)
  const [loading, setLoading] = useState(false)

  const nonWorkshopTypes = types.filter((t) => t.slug !== 'workshop')
  const workshopType = types.find((t) => t.slug === 'workshop')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      if (kind === 'BULLION') {
        await api.post('/catalog/bullion-types', { name: name.trim() })
      } else {
        if (kind === 'WORKSHOP' && !workshopType) {
          throw new Error('نوع أعمال الورشة غير موجود في النظام — أعد تهيئة النظام')
        }
        await api.post('/catalog/categories', {
          name: name.trim(),
          categoryType: kind,
          typeId: kind === 'ITEM' ? Number(typeId) : workshopType!.id,
          soldByWeight,
        })
      }
      toast.success('تمت الإضافة')
      onSaved()
      onOpenChange(false)
      setName('')
      setTypeId('')
      setKind('ITEM')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الإضافة')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>إضافة صنف أو عمل ورشة أو نوع سبيكة</DialogTitle>
            <DialogDescription>
              أضف صنف فضة، أو عملاً من أعمال الورشة، أو نوع سبيكة (يُصنف كفضة).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>التصنيف</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as AddKind)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ITEM">صنف فضة</SelectItem>
                  <SelectItem value="WORKSHOP">عمل ورشة</SelectItem>
                  <SelectItem value="BULLION">نوع سبيكة</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{kind === 'WORKSHOP' ? 'اسم العمل' : kind === 'BULLION' ? 'اسم نوع السبيكة' : 'اسم الصنف'}</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  kind === 'WORKSHOP'
                    ? 'مثال: تضييق دبلة'
                    : kind === 'BULLION'
                      ? 'مثال: سبائك فضية'
                      : 'مثال: أسورة'
                }
                required
              />
            </div>
            {kind === 'ITEM' && (
              <>
                <div className="space-y-2">
                  <Label>فئة (رجالي/حريمي)</Label>
                  <Select value={typeId} onValueChange={setTypeId} required>
                    <SelectTrigger>
                      <SelectValue placeholder="اختر الفئة" />
                    </SelectTrigger>
                    <SelectContent>
                      {nonWorkshopTypes.map((t) => (
                        <SelectItem key={t.id} value={String(t.id)}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border bg-muted/30 px-4 py-3">
                  <Checkbox checked={soldByWeight} onCheckedChange={(v) => setSoldByWeight(Boolean(v))} />
                  <div>
                    <p className="text-sm font-semibold">يُباع بالوزن</p>
                    <p className="text-xs text-muted-foreground">
                      ألغِها إذا كان الصنف يُباع بالقطعة (مثل البيرسنج)
                    </p>
                  </div>
                </label>
              </>
            )}
            {kind === 'BULLION' && (
              <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm">
                <p className="font-semibold">نوع سبيكة — يُصنف كفضة</p>
                <p className="text-xs text-muted-foreground">
                  يُعرض في قائمة أنواع السبائك وتُضاف مخزوناته بالوزن في صفحات الفروع.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              إضافة
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EditCategoryDialog({
  category,
  onOpenChange,
  onSaved,
}: {
  category: Category | null
  onOpenChange: (v: boolean) => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (category) setName(category.name)
  }, [category])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!category || !name.trim()) return
    setLoading(true)
    try {
      await api.patch(`/catalog/categories/${category.id}`, { name: name.trim() })
      toast.success('تم تعديل الاسم')
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تعديل الاسم')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={Boolean(category)} onOpenChange={(v) => !loading && !v && onOpenChange(false)}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>تعديل اسم الصنف</DialogTitle>
            <DialogDescription>
              تعديل «{category?.name}» — تبقى المبيعات القديمة مرتبطة بالصنف نفسه.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-2">
              <Label>الاسم الجديد</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="الاسم الجديد"
                autoFocus
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={loading} onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading || !name.trim()}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              حفظ الاسم
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CategoryCard({
  c,
  onDelete,
  onEdit,
}: {
  c: Category
  onDelete: (c: Category) => void
  onEdit: (c: Category) => void
}) {
  const tile = tileFor(c)
  const Icon = tile.icon
  return (
    <div className="group relative flex flex-col rounded-2xl border bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tile.cls}`}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight">{c.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {c.categoryType === 'WORKSHOP' ? 'عمل ورشة' : 'صنف فضة'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(c)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            aria-label={`تعديل اسم ${c.name}`}
            title="تعديل الاسم"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(c)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            aria-label={`حذف ${c.name}`}
            title="حذف"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge variant={c.soldByWeight ? 'secondary' : 'outline'}>
          {c.soldByWeight ? 'بالوزن' : 'بالقطعة'}
        </Badge>
        {c.categoryType === 'ITEM' && c.type && (
          <Badge variant="outline" className="text-muted-foreground">
            {c.type.name}
          </Badge>
        )}
      </div>
    </div>
  )
}

function BullionTypeCard({
  bt,
  onDelete,
  onEdit,
}: {
  bt: BullionType
  onDelete: (bt: BullionType) => void
  onEdit: (bt: BullionType) => void
}) {
  return (
    <div className="group relative flex flex-col rounded-2xl border bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <Gem className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight">{bt.name}</p>
            <p className="truncate text-xs text-muted-foreground">سبيكة — فضة</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(bt)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            aria-label={`تعديل اسم ${bt.name}`}
            title="تعديل الاسم"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(bt)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            aria-label={`حذف ${bt.name}`}
            title="حذف"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="mt-3">
        <Badge variant="outline" className="text-muted-foreground">فضة</Badge>
      </div>
    </div>
  )
}

function EditBullionTypeDialog({
  bullionType,
  onOpenChange,
  onSaved,
}: {
  bullionType: BullionType | null
  onOpenChange: (v: boolean) => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (bullionType) setName(bullionType.name)
  }, [bullionType])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!bullionType || !name.trim()) return
    setLoading(true)
    try {
      await api.patch(`/catalog/bullion-types/${bullionType.id}`, { name: name.trim() })
      toast.success('تم تعديل الاسم')
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تعديل الاسم')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={Boolean(bullionType)} onOpenChange={(v) => !loading && !v && onOpenChange(false)}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>تعديل اسم نوع السبيكة</DialogTitle>
            <DialogDescription>
              تعديل «{bullionType?.name}» — تبقى السبائك المرتبطة بالمخزون والمبيعات كما هي.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-2">
              <Label>الاسم الجديد</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="الاسم الجديد"
                autoFocus
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={loading} onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading || !name.trim()}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              حفظ الاسم
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function FilterChip({
  active,
  onClick,
  icon: Icon,
  name,
  count,
  tileCls,
}: {
  active: boolean
  onClick: () => void
  icon: typeof User
  name: string
  count: number
  tileCls: string
}) {
  return (
    <Tap
      onClick={onClick}
      scaleTap={0.93}
      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-all ${
        active
          ? 'border-primary bg-primary text-primary-foreground shadow-md'
          : 'border-input bg-card text-foreground shadow-sm hover:border-primary/50 hover:shadow'
      }`}
    >
      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
          active ? 'bg-white/20' : tileCls
        }`}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      {name}
      <span
        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
          active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
        }`}
      >
        {count}
      </span>
    </Tap>
  )
}

function SectionHeader({ title, count, tileCls, icon: Icon }: { title: string; count: number; tileCls: string; icon: typeof User }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`flex h-6 w-6 items-center justify-center rounded-lg ${tileCls}`}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
        {count}
      </span>
    </div>
  )
}

export default function CatalogPage() {
  const { types, workshopCategories, loading, refresh } = useCatalog()
  const [createOpen, setCreateOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null)
  const [editTarget, setEditTarget] = useState<Category | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState<string>('all')

  const [bullionTypes, setBullionTypes] = useState<BullionType[]>([])
  const [bullionEditTarget, setBullionEditTarget] = useState<BullionType | null>(null)
  const [bullionDeleteTarget, setBullionDeleteTarget] = useState<BullionType | null>(null)

  const refreshBullions = useCallback(async () => {
    try {
      const res = await api.get<{ items: BullionType[] }>('/catalog/bullion-types')
      setBullionTypes(res.items)
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    refreshBullions()
  }, [refreshBullions])

  async function removeBullionType(bt: BullionType) {
    setDeleting(true)
    try {
      await api.delete(`/catalog/bullion-types/${bt.id}`)
      toast.success(`تم حذف «${bt.name}»`)
      setBullionDeleteTarget(null)
      refreshBullions()
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحذف')
    } finally {
      setDeleting(false)
    }
  }

  const q = search.trim().toLowerCase()
  const matches = (c: Category) => !q || c.name.toLowerCase().includes(q)
  const matchesBullion = (bt: BullionType) => !q || bt.name.toLowerCase().includes(q)

  const groups = useMemo(() => {
    const result: {
      key: string
      title: string
      icon: typeof User
      tileCls: string
      isBullion?: boolean
      items: (Category | BullionType)[]
    }[] = []
    if (active === 'all' || active === 'bullion') {
      if (active === 'bullion') {
        result.push({
          key: 'bullion',
          title: 'سبائك',
          icon: Gem,
          tileCls: TYPE_TILE['not-specific'].cls,
          isBullion: true,
          items: bullionTypes.filter(matchesBullion),
        })
      } else {
        for (const t of types) {
          if (t.slug === 'workshop') continue
          const tile = TYPE_TILE[t.slug] ?? { icon: Gem, cls: 'bg-primary/10 text-primary' }
          result.push({ key: String(t.id), title: t.name, icon: tile.icon, tileCls: tile.cls, items: t.categories.filter(matches) })
        }
        result.push({ key: 'workshop', title: 'أعمال ورشة', icon: Wrench, tileCls: TYPE_TILE.workshop.cls, items: workshopCategories.filter(matches) })
        result.push({
          key: 'bullion',
          title: 'سبائك',
          icon: Gem,
          tileCls: TYPE_TILE['not-specific'].cls,
          isBullion: true,
          items: bullionTypes.filter(matchesBullion),
        })
      }
    } else if (active === 'workshop') {
      result.push({ key: 'workshop', title: 'أعمال ورشة', icon: Wrench, tileCls: TYPE_TILE.workshop.cls, items: workshopCategories.filter(matches) })
    } else {
      const t = types.find((x) => String(x.id) === active)
      if (t) {
        const tile = TYPE_TILE[t.slug] ?? { icon: Gem, cls: 'bg-primary/10 text-primary' }
        result.push({ key: String(t.id), title: t.name, icon: tile.icon, tileCls: tile.cls, items: t.categories.filter(matches) })
      }
    }
    return result
  }, [types, workshopCategories, bullionTypes, active, q])

  const totalVisible = groups.reduce((s, g) => s + g.items.length, 0)

  async function removeCategory(c: Category) {
    setDeleting(true)
    try {
      await api.delete(`/catalog/categories/${c.id}`)
      toast.success(`تم حذف «${c.name}»`)
      setDeleteTarget(null)
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحذف')
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="space-y-3">
          <Skeleton className="h-9 w-60" />
          <Skeleton className="h-5 w-80" />
        </div>
        <div className="flex gap-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-10 w-32 rounded-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      {/* Header */}
      <FadeIn>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Package className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">الأنواع والأصناف</h1>
              <p className="text-sm text-muted-foreground">
                اختر الفئة أو ابحث بالاسم — الحذف يُخفي الصنف وتبقى مبيعاته القديمة في السجل.
              </p>
            </div>
          </div>
          <Button onClick={() => setCreateOpen(true)} className="self-start sm:self-auto">
            <Plus className="h-4 w-4" />
            إضافة
          </Button>
        </div>
      </FadeIn>

      {/* Filter chips */}
      <FadeIn delay={0.05}>
        <div className="flex flex-wrap gap-2">
        <FilterChip
          active={active === 'all'}
          onClick={() => setActive('all')}
          icon={Layers}
          name="الكل"
          count={types.filter((t) => t.slug !== 'workshop').reduce((s, t) => s + t.categories.length, 0) + workshopCategories.length + bullionTypes.length}
          tileCls="bg-primary/10 text-primary"
        />
        {types
          .filter((t) => t.slug !== 'workshop')
          .map((t) => {
            const tile = TYPE_TILE[t.slug] ?? { icon: Gem, cls: 'bg-primary/10 text-primary' }
            return (
              <FilterChip
                key={t.id}
                active={active === String(t.id)}
                onClick={() => setActive(String(t.id))}
                icon={tile.icon}
                name={t.name}
                count={t.categories.length}
                tileCls={tile.cls}
              />
            )
          })}
        <FilterChip
          active={active === 'workshop'}
          onClick={() => setActive('workshop')}
          icon={Wrench}
          name="أعمال ورشة"
          count={workshopCategories.length}
          tileCls={TYPE_TILE.workshop.cls}
        />
        <FilterChip
          active={active === 'bullion'}
          onClick={() => setActive('bullion')}
          icon={Gem}
          name="سبائك"
          count={bullionTypes.length}
          tileCls={TYPE_TILE['not-specific'].cls}
        />
        </div>
      </FadeIn>

      {/* Search */}
      <FadeIn delay={0.1}>
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute end-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن صنف بالاسم..."
            className="flex h-11 w-full rounded-xl border border-input bg-card pe-10 ps-4 text-base transition-colors placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          />
        </div>
      </FadeIn>

      {/* Results */}
      {totalVisible === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed py-14 text-center">
          <Boxes className="h-9 w-9 text-muted-foreground/50" />
          <p className="text-sm font-medium text-muted-foreground">
            {q ? 'لا توجد نتائج مطابقة للبحث' : 'لا توجد أصناف هنا'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups
            .filter((g) => g.items.length > 0)
            .map((g) => (
              <section key={g.key} className="space-y-3">
                <SectionHeader title={g.title} count={g.items.length} icon={g.icon} tileCls={g.tileCls} />
                <Stagger className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {g.items.map((c) =>
                    g.isBullion ? (
                      <StaggerItem key={c.id}>
                        <BullionTypeCard
                          bt={c as BullionType}
                          onEdit={setBullionEditTarget}
                          onDelete={setBullionDeleteTarget}
                        />
                      </StaggerItem>
                    ) : (
                      <StaggerItem key={c.id}>
                        <CategoryCard c={c as Category} onDelete={setDeleteTarget} onEdit={setEditTarget} />
                      </StaggerItem>
                    ),
                  )}
                </Stagger>
              </section>
            ))}
        </div>
      )}

      <AddCategoryDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        types={types}
        onSaved={() => {
          refresh()
          refreshBullions()
        }}
      />

      <EditCategoryDialog category={editTarget} onOpenChange={(v) => !v && setEditTarget(null)} onSaved={refresh} />

      <EditBullionTypeDialog
        bullionType={bullionEditTarget}
        onOpenChange={(v) => !v && setBullionEditTarget(null)}
        onSaved={() => {
          refreshBullions()
        }}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(v) => !deleting && !v && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حذف الصنف</DialogTitle>
            <DialogDescription>
              هل تريد حذف «{deleteTarget?.name}»؟ سيُخفى من قوائم البيعة الجديدة، وستبقى مبيعاته القديمة كما
              هي في السجل.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={() => deleteTarget && removeCategory(deleteTarget)}>
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              تأكيد الحذف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── تأكيد حذف نوع سبيكة ── */}
      <Dialog open={Boolean(bullionDeleteTarget)} onOpenChange={(v) => !deleting && !v && setBullionDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حذف نوع السبيكة</DialogTitle>
            <DialogDescription>
              هل تريد حذف «{bullionDeleteTarget?.name}»؟ سيُحذف من قائمة السبائك، وتبقى السجلات المبيعات
              والمخزون المرتبطة به كما هي.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setBullionDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={() => bullionDeleteTarget && removeBullionType(bullionDeleteTarget)}
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              تأكيد الحذف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}