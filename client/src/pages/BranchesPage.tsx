import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  Coins,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Scale,
  Sparkles,
  Store,
  Target,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useBranches } from '@/lib/useBranches'
import { FadeIn, Stagger, StaggerItem } from '@/components/motion'
import { AnimatedNumber } from '@/components/AnimatedNumber'
import type { Branch } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '@/components/ui/card'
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
import { Skeleton } from '@/components/ui/skeleton'

const fmtG = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })

function BranchFormDialog({
  open,
  onOpenChange,
  branch,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  branch: Branch | null
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [orderInput, setOrderInput] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) {
      setName(branch?.name ?? '')
      setOrderInput(branch?.branchOrder != null ? String(branch.branchOrder) : '')
    }
  }, [open, branch])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setLoading(true)
    try {
      const body: Record<string, unknown> = { name: name.trim() }
      const order = Number(orderInput.trim())
      if (orderInput.trim() !== '' && Number.isInteger(order) && order >= 0) body.branchOrder = order
      if (branch) {
        await api.patch(`/branches/${branch.id}`, body)
        toast.success('تم تعديل الفرع')
      } else {
        await api.post('/branches', body)
        toast.success('تم إنشاء الفرع')
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحفظ')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{branch ? 'تعديل الفرع' : 'إضافة فرع جديد'}</DialogTitle>
            <DialogDescription>اسم الفرع يجب أن يكون مميزاً.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4">
            <Label htmlFor="branch-name">اسم الفرع</Label>
            <Input
              id="branch-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: فرع وسط البلد"
              autoFocus
            />
            <Label htmlFor="branch-order">الترتيب (اختياري)</Label>
            <Input
              id="branch-order"
              type="number"
              min={0}
              value={orderInput}
              onChange={(e) => setOrderInput(e.target.value)}
              placeholder="الأصغر يظهر أولاً — فارغ = آخر الفروع"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading || !name.trim()}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {branch ? 'حفظ' : 'إنشاء'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SilverRow({
  label,
  value,
  highlight,
  money,
}: {
  label: string
  value: number
  highlight?: boolean
  money?: boolean
}) {
  return (
    <div
      className={
        highlight
          ? 'flex items-center justify-between rounded-lg bg-primary/5 px-3 py-2'
          : 'flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2'
      }
    >
      <span className={highlight ? 'text-sm font-semibold text-primary' : 'text-sm font-medium'}>
        {label}
      </span>
      <span
        dir="ltr"
        className={highlight ? 'text-sm font-bold tabular-nums text-primary' : 'text-sm font-semibold tabular-nums'}
      >
        <AnimatedNumber
          value={value}
          format={(n) =>
            money
              ? `${n.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} جنيه`
              : n.toLocaleString('en-US', { maximumFractionDigits: 3 })
          }
        />
        {!money && <span className="text-xs font-normal text-muted-foreground"> جم</span>}
      </span>
    </div>
  )
}

function StatCard({
  icon: Icon,
  iconCls,
  label,
  value,
  suffix,
  sub,
}: {
  icon: typeof Store
  iconCls: string
  label: string
  value: string
  suffix?: string
  sub?: string
}) {
  return (
    <StaggerItem className="h-full">
      <Card className="h-full border-transparent bg-gradient-to-b from-card to-muted/40 shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg', iconCls)}>
            <Icon className="h-4 w-4" />
          </span>
        </CardHeader>
        <CardContent className="pb-3">
          <p className="text-2xl font-bold tabular-nums" dir="ltr">
            {value}
            {suffix && <span className="ms-1 text-xs font-normal text-muted-foreground">{suffix}</span>}
          </p>
          {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
        </CardContent>
      </Card>
    </StaggerItem>
  )
}

export default function BranchesPage() {
  const { branches, loading, refresh } = useBranches()
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Branch | null>(null)
  const [deleting, setDeleting] = useState<Branch | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const totals = branches.reduce(
    (acc, b) => {
      const grams =
        (b.silver?.menGrams ?? 0) +
        (b.silver?.womenGrams ?? 0) +
        (b.silver?.kasrGrams ?? 0) +
        (b.silver?.bullionGrams ?? 0)
      return {
        count: acc.count + 1,
        grams: acc.grams + grams,
        men: acc.men + (b.silver?.menGrams ?? 0),
        women: acc.women + (b.silver?.womenGrams ?? 0),
        kasr: acc.kasr + (b.silver?.kasrGrams ?? 0),
      }
    },
    { count: 0, grams: 0, men: 0, women: 0, kasr: 0 },
  )

  async function confirmDelete() {
    if (!deleting) return
    setDeletingId(deleting.id)
    try {
      await api.delete(`/branches/${deleting.id}`)
      toast.success('تم حذف الفرع')
      setDeleting(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحذف')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Hero header */}
      <FadeIn>
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-primary via-primary to-[#9C6BF0] p-6 text-primary-foreground shadow-lg sm:p-8">
          <div className="pointer-events-none absolute -end-8 -top-10 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-12 start-1/3 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium backdrop-blur">
                <Building2 className="h-3.5 w-3.5" />
                إدارة الفروع
              </div>
              <h1 className="text-2xl font-bold sm:text-3xl">الفروع والأرصدة</h1>
              <p className="mt-1 text-sm text-primary-foreground/80">
                إدارة الفروع وأرصدتها — متزامنة لحظياً
              </p>
            </div>
            <Button
              className="gap-2 bg-white text-primary shadow-md hover:bg-white/90"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="h-4 w-4" />
              إضافة فرع
            </Button>
          </div>
        </div>
      </FadeIn>

      {/* Summary stats */}
      <Stagger className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={Store}
          iconCls="bg-primary/15 text-primary"
          label="عدد الفروع"
          value={String(totals.count)}
          sub="إجمالي الفروع المسجلة"
        />
        <StatCard
          icon={Scale}
          iconCls="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          label="إجمالي الفضة"
          value={fmtG(totals.grams)}
          suffix="جم"
          sub="رجالي + حريمي + كسر + سبائك"
        />
        <StatCard
          icon={Coins}
          iconCls="bg-sky-500/15 text-sky-600 dark:text-sky-400"
          label="رجالي + حريمي"
          value={fmtG(totals.men + totals.women)}
          suffix="جم"
          sub="فضة مشغولات بالمخازن"
        />
        <StatCard
          icon={Sparkles}
          iconCls="bg-amber-500/15 text-amber-600 dark:text-amber-400"
          label="رصيد كسر"
          value={fmtG(totals.kasr)}
          suffix="جم"
          sub="مشترى من العملاء"
        />
      </Stagger>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-52 w-full" />
          ))}
        </div>
      ) : branches.length === 0 ? (
        <FadeIn>
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
            <Store className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium">لا توجد فروع بعد</p>
            <Button variant="outline" className="gap-2" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              إضافة أول فرع
            </Button>
          </div>
        </FadeIn>
      ) : (
        <Stagger className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {branches.map((b) => (
            <StaggerItem key={b.id} className="h-full">
              <Card className="group flex h-full flex-col overflow-hidden rounded-2xl border pt-0 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
                <div className="relative bg-gradient-to-l from-primary to-[#9C6BF0] pt-4 pb-8 text-primary-foreground">
                  <div className="flex items-center justify-between gap-2 px-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur">
                        <Store className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-bold">{b.name}</p>
                        <p className="text-xs text-primary-foreground/80">
                          الترتيب #{b.branchOrder ?? b.id}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-primary-foreground hover:bg-white/15 hover:text-white"
                        onClick={() => setEditing(b)}
                        aria-label="تعديل"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-primary-foreground hover:bg-white/15 hover:text-white"
                        onClick={() => setDeleting(b)}
                        aria-label="حذف"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <svg viewBox="0 0 1440 32" preserveAspectRatio="none" className="absolute bottom-0 left-0 right-0 block w-full" style={{ height: '24px' }}>
                    <path
                      d="M0,16 C120,28 240,4 360,16 C480,28 600,4 720,16 C840,28 960,4 1080,16 C1200,28 1320,4 1440,16 L1440,32 L0,32 Z"
                      fill="#8B5CF6"
                    />
                  </svg>
                </div>
                <CardContent className="flex-1 space-y-2">
                  <SilverRow
                    label="إجمالي الفضة"
                    value={
                      (b.silver?.menGrams ?? 0) +
                      (b.silver?.womenGrams ?? 0) +
                      (b.silver?.kasrGrams ?? 0) +
                      (b.silver?.bullionGrams ?? 0)
                    }
                    highlight
                  />
                  <SilverRow label="رصيد رجالي" value={b.silver?.menGrams ?? 0} />
                  <SilverRow label="رصيد حريمي" value={b.silver?.womenGrams ?? 0} />
                  <SilverRow label="رصيد كسر" value={b.silver?.kasrGrams ?? 0} />
                  <SilverRow label="رصيد سبائك (محيّف)" value={b.silver?.bullionGrams ?? 0} />
                  <SilverRow
                    label="متوسط سعر الجرام (رجالي + حريمي)"
                    value={b.avgSilverPrice ?? 0}
                    highlight
                    money
                  />
                </CardContent>
                <CardFooter className="flex-col gap-2 border-t pt-4">
                  <Button asChild className="w-full gap-2">
                    <Link to={`/branches/${b.id}/silver`}>
                      <Scale className="h-4 w-4" />
                      مخزون الفرع من الفضة
                      <ArrowLeft className="ms-auto h-4 w-4 rtl:rotate-180" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="w-full gap-2">
                    <Link to={`/branches/${b.id}/sales`}>
                      <Receipt className="h-4 w-4" />
                      مبيعات الفرع
                      <ArrowLeft className="ms-auto h-4 w-4 rtl:rotate-180" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="w-full gap-2">
                    <Link to={`/branches/${b.id}/goals`}>
                      <Target className="h-4 w-4" />
                      أهداف الفرع
                      <ArrowLeft className="ms-auto h-4 w-4 rtl:rotate-180" />
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>
      )}

      <BranchFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        branch={null}
        onSaved={refresh}
      />
      <BranchFormDialog
        open={Boolean(editing)}
        onOpenChange={(v) => !v && setEditing(null)}
        branch={editing}
        onSaved={refresh}
      />
      <Dialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حذف الفرع</DialogTitle>
            <DialogDescription>
              سيتم حذف فرع «{deleting?.name}» وكل بياناته وأرصدته نهائياً. هل أنت متأكد؟
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              إلغاء
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deletingId !== null}
            >
              {deletingId !== null && <Loader2 className="h-4 w-4 animate-spin" />}
              حذف نهائي
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
