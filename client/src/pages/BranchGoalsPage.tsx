import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock4,
  History,
  LayoutGrid,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  Tags,
  Target,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { EVENTS } from '@/lib/events'
import { useBranches } from '@/lib/useBranches'
import { useAuth } from '@/lib/auth'
import type { BranchGoal, GoalPayment } from '@/lib/types'
import { fmt, fmtDate } from '@/utils/sales'
import { FadeIn } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import GoalCard, { daysWord, goalDueState } from '@/components/goals/GoalCard'
import { GoalFormDialog, PayGoalDialog } from '@/components/goals/GoalDialogs'

const TABS: { key: string; label: string; icon: typeof Target }[] = [
  { key: 'all', label: 'الكل', icon: LayoutGrid },
  { key: 'ongoing', label: 'جاري', icon: PlayCircle },
  { key: 'late_now', label: 'متأخر الآن', icon: AlertTriangle },
  { key: 'completed_ontime', label: 'تمت في الميعاد', icon: CheckCircle2 },
  { key: 'completed_late', label: 'مكتمل متأخر', icon: Clock4 },
]

function goalMonth(g: BranchGoal): string {
  if (g.status === 'COMPLETED') return g.completionMonth ?? ''
  return (g.cycleEnd ?? '').slice(0, 7)
}

function matchesTab(g: BranchGoal, tab: string): boolean {
  if (tab === 'all') return true
  return g.classification === tab
}

function PaymentEditDialog({
  open,
  onOpenChange,
  goal,
  payment,
  branchId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  goal: BranchGoal | null
  payment: GoalPayment | null
  branchId: number
  onSaved: () => void
}) {
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open && payment) {
      setAmount(String(payment.amount))
      setNote(payment.note ?? '')
    }
  }, [open, payment])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!goal || !payment) return
    const val = Number(amount)
    if (!(val > 0)) {
      toast.error('مبلغ الدفعة يجب أن يكون أكبر من صفر')
      return
    }
    setLoading(true)
    try {
      await api.patch(`/branches/${branchId}/goals/${goal.id}/payments/${payment.id}`, {
        amount: val,
        note: note.trim() || null,
      })
      toast.success('تم تعديل الدفعة')
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تعديل الدفعة')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>تعديل الدفعة</DialogTitle>
            <DialogDescription>
              سيُحدَّث مبلغ المصروف المرتبط تلقائياً — الدفعة من دورة مكتملة لا تقبل التعديل.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="pay-edit-amount">مبلغ الدفعة</Label>
              <Input
                id="pay-edit-amount"
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pay-edit-note">ملاحظة (اختياري)</Label>
              <Input
                id="pay-edit-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثال: الدفعة الأولى للإيجار"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading || !(Number(amount) > 0)}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              حفظ
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PaymentsDialog({
  goal,
  onClose,
  payments,
  loading,
  onEdit,
  onDelete,
}: {
  goal: BranchGoal | null
  onClose: () => void
  payments: GoalPayment[]
  loading: boolean
  onEdit: (p: GoalPayment) => void
  onDelete: (p: GoalPayment) => void
}) {
  const canEdit = (p: GoalPayment) => goal?.status === 'ACTIVE' && p.cycleNo === goal.cycleNo
  return (
    <Dialog open={Boolean(goal)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>سجل دفعات «{goal?.name}»</DialogTitle>
          <DialogDescription>
            {goal
              ? goal.isMonthly
                ? `الهدف شهري — الدورة الحالية رقم ${goal.cycleNo} (من ${fmtDate(goal.cycleStart)} حتى ${fmtDate(goal.cycleEnd)})`
                : `هدف لمرة واحدة — حتى ${fmtDate(goal.cycleEnd)}`
              : ''}{' '}
            الدفعات من الدورة الحالية فقط تقبل التعديل أو الحذف.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-3">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : payments.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <History className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">لا توجد دفعات مسجلة لهذا الهدف</p>
            </div>
          ) : (
            payments.map((p) => (
              <div key={p.id} className="rounded-xl border bg-muted/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Badge variant={canEdit(p) ? 'default' : 'outline'}>
                      الدورة {p.cycleNo}
                    </Badge>
                    {p.isLate ? (
                      <Badge variant="destructive" className="gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        متأخرة {daysWord(p.lateDays)}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" />
                        في الميعاد
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <p dir="ltr" className="font-bold tabular-nums">
                      {fmt(p.amount)} جنيه
                    </p>
                    {canEdit(p) && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEdit(p)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-primary/10 hover:text-primary"
                          aria-label="تعديل الدفعة"
                          title="تعديل الدفعة"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(p)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-red-500/10 hover:text-red-600"
                          aria-label="حذف الدفعة"
                          title="حذف الدفعة"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {new Date(p.paidAt).toLocaleString('ar-EG')}
                  {p.note ? ` · ملاحظة: ${p.note}` : ''}
                </p>
              </div>
            ))
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            إغلاق
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function BranchGoalsPage() {
  const params = useParams()
  const id = Number(params.branchId)
  const { user } = useAuth()
  const { branches } = useBranches()
  const branch = useMemo(() => branches.find((b) => b.id === id), [branches, id])
  const isAdmin = user?.role === 'ADMIN'

  const [classTab, setClassTab] = useState('all')
  const [month, setMonth] = useState('all')
  const [goals, setGoals] = useState<BranchGoal[]>([])
  const [loading, setLoading] = useState(true)

  const [formGoal, setFormGoal] = useState<BranchGoal | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [payGoal, setPayGoal] = useState<BranchGoal | null>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [deleting, setDeleting] = useState<BranchGoal | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const [paymentsGoal, setPaymentsGoal] = useState<BranchGoal | null>(null)
  const [payments, setPayments] = useState<GoalPayment[]>([])
  const [paymentsLoading, setPaymentsLoading] = useState(false)
  const [paymentEditTarget, setPaymentEditTarget] = useState<GoalPayment | null>(null)
  const [paymentDeleteTarget, setPaymentDeleteTarget] = useState<GoalPayment | null>(null)
  const [paymentBusy, setPaymentBusy] = useState(false)

  const loadGoals = useCallback(async () => {
    try {
      const res = await api.get<{ items: BranchGoal[] }>(`/branches/${id}/goals`)
      setGoals(res.items)
    } catch {
      /* تُعرض الحالة الحالية */
    }
  }, [id])

  const loadPayments = useCallback(async (g: BranchGoal) => {
    setPaymentsLoading(true)
    try {
      const res = await api.get<{ items: GoalPayment[] }>(`/branches/${id}/goals/${g.id}/payments`)
      setPayments(res.items)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر جلب سجل الدفعات')
    } finally {
      setPaymentsLoading(false)
    }
  }, [id])

  useEffect(() => {
    let alive = true
    ;(async () => {
      setLoading(true)
      await loadGoals()
      if (alive) setLoading(false)
    })()
    return () => {
      alive = false
    }
  }, [loadGoals])

  useEffect(() => {
    const s = getSocket()
    const onGoalChanged = (raw: { goal?: { branchId?: number }; branchId?: number; goalId?: number }) => {
      const b = raw.goal?.branchId ?? raw.branchId ?? null
      if (b != null && Number(b) !== id) return
      loadGoals()
      if (paymentsGoal) loadPayments(paymentsGoal)
    }
    s.on(EVENTS.GOAL_CREATED, onGoalChanged)
    s.on(EVENTS.GOAL_UPDATED, onGoalChanged)
    s.on(EVENTS.GOAL_DELETED, onGoalChanged)
    s.on(EVENTS.GOAL_COMPLETED, onGoalChanged)
    s.on(EVENTS.GOAL_PAYMENT_CREATED, onGoalChanged)
    s.on(EVENTS.GOAL_PAYMENT_UPDATED, onGoalChanged)
    s.on(EVENTS.GOAL_PAYMENT_DELETED, onGoalChanged)
    return () => {
      s.off(EVENTS.GOAL_CREATED, onGoalChanged)
      s.off(EVENTS.GOAL_UPDATED, onGoalChanged)
      s.off(EVENTS.GOAL_DELETED, onGoalChanged)
      s.off(EVENTS.GOAL_COMPLETED, onGoalChanged)
      s.off(EVENTS.GOAL_PAYMENT_CREATED, onGoalChanged)
      s.off(EVENTS.GOAL_PAYMENT_UPDATED, onGoalChanged)
      s.off(EVENTS.GOAL_PAYMENT_DELETED, onGoalChanged)
    }
  }, [id, loadGoals, loadPayments, paymentsGoal])

  const months = useMemo(
    () => Array.from(new Set(goals.map(goalMonth).filter(Boolean))).sort().reverse(),
    [goals],
  )

  const activeGoals = useMemo(() => goals.filter((g) => g.status === 'ACTIVE'), [goals])
  const overdueCount = useMemo(
    () => activeGoals.filter((g) => g.classification === 'late_now').length,
    [activeGoals],
  )
  const nearingCount = useMemo(
    () =>
      activeGoals.filter((g) => {
        if (g.classification === 'late_now') return false
        const { diffDays } = goalDueState(g)
        return diffDays >= 0 && diffDays <= 3
      }).length,
    [activeGoals],
  )

  const filtered = useMemo(
    () => goals.filter((g) => matchesTab(g, classTab) && (month === 'all' || goalMonth(g) === month)),
    [goals, classTab, month],
  )

  function openCreate() {
    setFormGoal(null)
    setFormOpen(true)
  }

  function openEdit(g: BranchGoal) {
    setFormGoal(g)
    setFormOpen(true)
  }

  async function confirmDelete() {
    if (!deleting) return
    setDeletingId(deleting.id)
    try {
      await api.delete(`/branches/${deleting.branchId}/goals/${deleting.id}`)
      toast.success('تم حذف الهدف مع أرشفة سجل دفعاته')
      setDeleting(null)
      await loadGoals()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحذف')
    } finally {
      setDeletingId(null)
    }
  }

  async function deletePayment() {
    if (!paymentsGoal || !paymentDeleteTarget) return
    setPaymentBusy(true)
    try {
      await api.delete(`/branches/${id}/goals/${paymentsGoal.id}/payments/${paymentDeleteTarget.id}`)
      toast.success('تم حذف الدفعة ومرتبطها من المصروفات')
      setPaymentDeleteTarget(null)
      loadPayments(paymentsGoal)
      await loadGoals()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر حذف الدفعة')
    } finally {
      setPaymentBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <FadeIn>
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-primary via-primary to-[#9C6BF0] p-6 text-primary-foreground shadow-lg sm:p-8">
          <div className="pointer-events-none absolute -end-8 -top-10 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur">
                <Target className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-lg font-bold sm:text-xl">
                  أهداف فرع «{branch?.name ?? '...'}»
                </p>
                <p className="mt-0.5 text-sm text-primary-foreground/80">
                  التزامات شهرية وللمرة الواحدة — تتحدث لحظياً
                </p>
              </div>
            </div>
            {isAdmin && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button asChild className="gap-2 bg-white/15 text-white shadow-md backdrop-blur hover:bg-white/25">
                  <Link to="/goal-types">
                    <Tags className="h-4 w-4" />
                    إدارة الأصناف
                  </Link>
                </Button>
                <Button
                  className="gap-2 bg-white text-primary shadow-md hover:bg-white/90"
                  onClick={openCreate}
                >
                  <Plus className="h-4 w-4" />
                  إضافة هدف
                </Button>
              </div>
            )}
          </div>
        </div>
      </FadeIn>

      {(overdueCount > 0 || nearingCount > 0) && (
        <FadeIn className="space-y-2">
          {overdueCount > 0 && (
            <div className="flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
              <p className="font-medium text-red-700 dark:text-red-400">
                لديك {overdueCount} {overdueCount === 1 ? 'هدف متأخر' : 'أهداف متأخرة'} الآن — يُنصح
                بالسداد فوراً.
              </p>
            </div>
          )}
          {nearingCount > 0 && (
            <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
              <Clock4 className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="font-medium text-amber-700 dark:text-amber-400">
                {nearingCount} {nearingCount === 1 ? 'هدف يستحق' : 'أهداف تستحق'} خلال 3 أيام أو
                أقل.
              </p>
            </div>
          )}
        </FadeIn>
      )}

      <div className="space-y-4">
        {!loading && goals.length > 0 && (
          <FadeIn className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-2">
              {TABS.map((t) => {
                const count =
                  t.key === 'all'
                    ? goals.length
                    : goals.filter((g) => matchesTab(g, t.key)).length
                const Icon = t.icon
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={classTab === t.key}
                    onClick={() => setClassTab(t.key)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-all',
                      classTab === t.key
                        ? 'border-primary bg-primary text-primary-foreground shadow-md'
                        : 'border-input bg-card text-foreground shadow-sm hover:border-primary/50 hover:shadow',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {t.label}
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                        classTab === t.key
                          ? 'bg-white/20 text-white'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
            {months.length > 1 && (
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="ms-auto flex h-10 items-center rounded-xl border border-input bg-card px-3 text-sm font-medium shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                aria-label="تصفية حسب الشهر"
              >
                <option value="all">كل الشهور</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {fmtMonth(m)}
                  </option>
                ))}
              </select>
            )}
          </FadeIn>
        )}

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-52 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
            <Target className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium">
              {goals.length === 0
                ? 'لا توجد أهداف لهذا الفرع'
                : month !== 'all'
                  ? 'لا توجد أهداف في هذا الشهر ضمن هذا التصنيف'
                  : 'لا توجد أهداف ضمن هذا التصنيف'}
            </p>
            {goals.length === 0 && isAdmin && (
              <Button variant="outline" className="gap-2" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                إضافة أول هدف
              </Button>
            )}
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((g) => (
              <GoalCard
                key={g.id}
                goal={g}
                isAdmin={isAdmin}
                onEdit={openEdit}
                onDelete={setDeleting}
                onPay={(goal) => {
                  setPayGoal(goal)
                  setPayOpen(true)
                }}
                onPayments={(goal) => {
                  setPayments([])
                  setPaymentsGoal(goal)
                  loadPayments(goal)
                }}
              />
            ))}
          </div>
        )}
      </div>

      <Button asChild variant="ghost" className="gap-2">
        <Link to={`/branches/${id}`}>
          <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          العودة للفروع
        </Link>
      </Button>

      <GoalFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        branchId={id}
        goal={formGoal}
        onSaved={() => {
          loadGoals()
        }}
      />
      <PayGoalDialog
        open={payOpen}
        onOpenChange={(v) => {
          setPayOpen(v)
          if (!v) setPayGoal(null)
        }}
        goal={payGoal}
        onPaid={() => {
          loadGoals()
        }}
      />

      <PaymentsDialog
        goal={paymentsGoal}
        onClose={() => setPaymentsGoal(null)}
        payments={payments}
        loading={paymentsLoading}
        onEdit={(p) => setPaymentEditTarget(p)}
        onDelete={(p) => setPaymentDeleteTarget(p)}
      />

      <PaymentEditDialog
        open={Boolean(paymentEditTarget)}
        onOpenChange={(v) => !v && setPaymentEditTarget(null)}
        goal={paymentsGoal}
        payment={paymentEditTarget}
        branchId={id}
        onSaved={() => {
          if (paymentsGoal) loadPayments(paymentsGoal)
          loadGoals()
        }}
      />

      <Dialog
        open={Boolean(paymentDeleteTarget)}
        onOpenChange={(v) => !paymentBusy && !v && setPaymentDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حذف الدفعة</DialogTitle>
            <DialogDescription>
              سيُحذف مصروف الهدف المرتبط بهذه الدفعة أيضاً، ويُخصم مبلغها من الموفِّر في هدف «
              {paymentsGoal?.name}». لا يمكن حذف دفعات من دورة مكتملة.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={paymentBusy} onClick={() => setPaymentDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button variant="destructive" disabled={paymentBusy} onClick={deletePayment}>
              {paymentBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              تأكيد الحذف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حذف الهدف</DialogTitle>
            <DialogDescription>
              سيتم حذف هدف «{deleting?.name}» وأرشفته — وتبقى دفعاته وسجل إنجازاته محفوظة
              كاملة. هل أنت متأكد؟
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              إلغاء
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deletingId !== null}>
              {deletingId !== null && <Loader2 className="h-4 w-4 animate-spin" />}
              حذف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function fmtMonth(m: string): string {
  const [y, mm] = m.split('-').map(Number)
  const names = [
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
  return `${names[(mm ?? 1) - 1]} ${y}`
}