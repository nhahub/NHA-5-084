import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { EVENTS } from '@/lib/events'
import type { BranchGoal, GoalType } from '@/lib/types'
import { fmt } from '@/utils/sales'
import { Button } from '@/components/ui/button'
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
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

function localDateString(): string {
  const n = new Date()
  const p2 = (x: number) => String(x).padStart(2, '0')
  return `${n.getFullYear()}-${p2(n.getMonth() + 1)}-${p2(n.getDate())}`
}

function localDateValue(s: string): number {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

export function GoalFormDialog({
  open,
  onOpenChange,
  branchId,
  goal,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  branchId: number
  goal: BranchGoal | null
  onSaved: () => void
}) {
  const [goalTypes, setGoalTypes] = useState<GoalType[]>([])
  const [goalTypeId, setGoalTypeId] = useState('')
  const [targetInput, setTargetInput] = useState('')
  const [isMonthly, setIsMonthly] = useState(false)
  const [dayOfMonth, setDayOfMonth] = useState('1')
  const [deadline, setDeadline] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    let alive = true
    ;(async () => {
      try {
        const res = await api.get<{ items: GoalType[] }>('/goal-types')
        if (!alive) return
        setGoalTypes(res.items)
        if (!goal && res.items.length > 0) {
          setGoalTypeId(String(res.items[0].id))
        }
      } catch {
        /* تُعرض الحالة الحالية */
      }
    })()
    return () => {
      alive = false
    }
  }, [open, goal])

  useEffect(() => {
    const s = getSocket()
    const onTypesChanged = () => {
      api
        .get<{ items: GoalType[] }>('/goal-types')
        .then((res) => setGoalTypes(res.items))
        .catch(() => {})
    }
    s.on(EVENTS.GOAL_TYPE_CREATED, onTypesChanged)
    s.on(EVENTS.GOAL_TYPE_UPDATED, onTypesChanged)
    s.on(EVENTS.GOAL_TYPE_DELETED, onTypesChanged)
    return () => {
      s.off(EVENTS.GOAL_TYPE_CREATED, onTypesChanged)
      s.off(EVENTS.GOAL_TYPE_UPDATED, onTypesChanged)
      s.off(EVENTS.GOAL_TYPE_DELETED, onTypesChanged)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setGoalTypeId(goal?.goalTypeId != null ? String(goal.goalTypeId) : '')
      setTargetInput(goal ? String(goal.targetAmount) : '')
      setIsMonthly(goal?.isMonthly ?? false)
      setDayOfMonth(goal?.dayOfMonth != null ? String(goal.dayOfMonth) : '1')
      setDeadline(goal?.deadline ?? '')
    }
  }, [open, goal])

  const target = Number(targetInput)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!goalTypeId) {
      toast.error('اختر صنف الهدف')
      return
    }
    if (!(target > 0)) {
      toast.error('مبلغ الهدف يجب أن يكون أكبر من صفر')
      return
    }
    if (isMonthly) {
      const d = Number(dayOfMonth)
      if (!Number.isInteger(d) || d < 1 || d > 31) {
        toast.error('حدد يوم الدفع من الشهر (رقم من 1 إلى 31)')
        return
      }
    } else {
      if (!deadline) {
        toast.error('حدد تاريخ انتهاء الهدف')
        return
      }
      if (localDateValue(deadline) < localDateValue(localDateString())) {
        toast.error('تاريخ انتهاء الهدف لا يمكن أن يكون في الماضي')
        return
      }
    }

    setLoading(true)
    try {
      const body: Record<string, unknown> = {
        goalTypeId: Number(goalTypeId),
        targetAmount: target,
        isMonthly,
      }
      if (isMonthly) {
        body.dayOfMonth = Number(dayOfMonth)
      } else {
        body.deadline = deadline
      }
      if (goal) {
        await api.patch(`/branches/${branchId}/goals/${goal.id}`, body)
        toast.success('تم تعديل الهدف')
      } else {
        await api.post(`/branches/${branchId}/goals`, body)
        toast.success('تم إنشاء الهدف')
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
            <DialogTitle>{goal ? 'تعديل الهدف' : 'إضافة هدف جديد'}</DialogTitle>
            <DialogDescription>
              اختر صنف الهدف — يستخدم اسمه تلقائياً، والهدف المتكرر شهرياً يستكمل بنفس قيمته كل
              دورة جديدة بعد السداد.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="goal-type">صنف الهدف</Label>
              {goalTypes.length === 0 ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  {goal ? (
                    <p className="text-foreground">
                      يُعرض باسمه الحالي «{goal.name}» (بدون صنف). اختر صنفاً جديداً عند إعادة
                      التسمية إن أردت.
                    </p>
                  ) : (
                    <p className="text-foreground">
                      لا توجد أصناف أهداف بعد —{' '}
                      <Link to="/goal-types" className="font-semibold underline">
                        أضف الأصناف من صفحة إدارة الأصناف
                      </Link>
                      .
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <Select value={goalTypeId} onValueChange={setGoalTypeId}>
                    <SelectTrigger id="goal-type">
                      {goalTypeId ? (
                        <SelectValue />
                      ) : (
                        <span className="text-muted-foreground">
                          {goal ? `الاسم الحالي: ${goal.name} (بدون صنف)` : 'اختر صنف الهدف'}
                        </span>
                      )}
                    </SelectTrigger>
                    <SelectContent>
                      {goalTypes.map((t) => (
                        <SelectItem key={t.id} value={String(t.id)}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Link to="/goal-types" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                      <Plus className="h-3 w-3" />
                      إدارة الأصناف
                    </Link>
                  </p>
                </>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="goal-target">المبلغ المستهدف</Label>
              <Input
                id="goal-target"
                type="number"
                min={0}
                step="0.01"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="goal-monthly"
                checked={isMonthly}
                onCheckedChange={(v) => setIsMonthly(v === true)}
              />
              <Label htmlFor="goal-monthly" className="font-medium">
                هدف متكرر شهرياً
              </Label>
            </div>
            {isMonthly ? (
              <div className="space-y-2">
                <Label htmlFor="goal-day">يوم الدفع من كل شهر</Label>
                <Input
                  id="goal-day"
                  type="number"
                  min={1}
                  max={31}
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(e.target.value)}
                  placeholder="1-31"
                />
                <p className="text-xs text-muted-foreground">
                  مثال: الإيجار يوم 1 من كل شهر — بالنص يُكتب «يوم».
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="goal-deadline">تاريخ انتهاء الهدف</Label>
                <Input
                  id="goal-deadline"
                  type="date"
                  value={deadline}
                  min={localDateString()}
                  onChange={(e) => setDeadline(e.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading || !goalTypeId || !(target > 0)}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {goal ? 'حفظ' : 'إنشاء'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function PayGoalDialog({
  open,
  onOpenChange,
  goal,
  onPaid,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  goal: BranchGoal | null
  onPaid: () => void
}) {
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open && goal) {
      setAmount(String(goal.remaining > 0 ? goal.remaining : goal.targetAmount))
      setNote('')
    }
  }, [open, goal])

  const parsed = Number(amount)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!goal) return
    if (!(parsed > 0)) {
      toast.error('مبلغ الدفعة يجب أن يكون أكبر من صفر')
      return
    }
    setLoading(true)
    try {
      await api.post(`/branches/${goal.branchId}/goals/${goal.id}/payments`, {
        amount: parsed,
        note: note.trim() || undefined,
      })
      toast.success('تم تسجيل الدفعة')
      onPaid()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>تسجيل دفعة لهدف «{goal?.name}»</DialogTitle>
            <DialogDescription>
              {goal &&
                `الموفِّر حالياً ${fmt(goal.funded)} من ${fmt(goal.targetAmount)} والمتبقي ${fmt(goal.remaining)}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="pay-amount">مبلغ الدفعة</Label>
              <Input
                id="pay-amount"
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pay-note">ملاحظة (اختياري)</Label>
              <Input
                id="pay-note"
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
            <Button type="submit" disabled={loading || !(parsed > 0)}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              تسجيل الدفعة
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}