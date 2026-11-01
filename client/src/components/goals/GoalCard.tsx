import { CheckCircle2, CircleDollarSign, History, Pencil, Trash2 } from 'lucide-react'
import type { BranchGoal } from '@/lib/types'
import { fmt, fmtDate } from '@/utils/sales'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { GoalsDonut } from '@/components/goals/GoalsDonut'

function parseLocalDay(s: string): number {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

function todayMs(): number {
  const n = new Date()
  return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()
}

/** عدد أيام حتى الدورة: موجب = باقي، صفر = اليوم، سالب = متأخر */
function dueDiffMs(goal: BranchGoal): number {
  return parseLocalDay(goal.cycleEnd) - todayMs()
}
const DAY_MS = 86_400_000

export function daysWord(n: number): string {
  if (n <= 0) return ''
  if (n === 1) return 'يوم واحد'
  if (n === 2) return 'يومان'
  if (n >= 3 && n <= 10) return `${n} أيام`
  return `${n} يوم`
}

export function goalDueState(
  goal: BranchGoal,
): { diffDays: number; late: boolean; nearly: boolean } {
  const diffDays = Math.round(dueDiffMs(goal) / DAY_MS)
  const late = diffDays < 0
  const nearly = !late && diffDays >= 0 && diffDays <= 3
  return { diffDays, late, nearly }
}

export default function GoalCard({
  goal,
  isAdmin,
  onEdit,
  onDelete,
  onPay,
  onPayments,
}: {
  goal: BranchGoal
  isAdmin: boolean
  onEdit: (g: BranchGoal) => void
  onDelete: (g: BranchGoal) => void
  onPay: (g: BranchGoal) => void
  onPayments: (g: BranchGoal) => void
}) {
  const completed = goal.status === 'COMPLETED'
  const { diffDays, late, nearly } = goalDueState(goal)

  let barClass = 'stroke-primary'
  if (completed) barClass = 'stroke-emerald-500'
  else if (late) barClass = 'stroke-red-500'
  else if (nearly) barClass = 'stroke-amber-500'

  const percentage = completed ? 100 : Math.min(100, goal.percentage)

  return (
    <Card
      className={cn(
        'flex h-full flex-col overflow-hidden rounded-2xl border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md',
        completed ? 'border-emerald-500/40 hover:border-emerald-500/60' : 'hover:border-primary/40',
      )}
    >
      <CardContent className="flex-1 space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-bold">{goal.name}</h3>
              {completed ? (
                <>
                  <Badge variant="outline" className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" />
                    تم
                  </Badge>
                  {goal.completedOnTime ? (
                    <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      في الميعاد
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="gap-1">
                      متأخرة {lateToWord(goal)}
                    </Badge>
                  )}
                </>
              ) : (
                <Badge variant={goal.isMonthly ? 'default' : 'secondary'}>
                  {goal.isMonthly
                    ? `شهري — يوم ${goal.dayOfMonth}`
                    : 'هدف لمرة واحدة'}
                </Badge>
              )}
              {!completed && late && (
                <Badge variant="destructive" className="gap-1">
                  <span className="font-bold">متأخر {daysWord(Math.abs(diffDays))}</span>
                </Badge>
              )}
              {!completed && nearly && !late && diffDays > 0 && (
                <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  باقي {daysWord(diffDays)}
                </Badge>
              )}
              {!completed && !late && diffDays === 0 && (
                <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  الاستحقاق اليوم
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {goal.isMonthly
                ? `الدورة رقم ${goal.cycleNo} — من ${fmtDate(goal.cycleStart)} حتى ${fmtDate(goal.cycleEnd)}`
                : completed
                  ? `أُنجز ${goal.deadlineDoneAt ? fmtDate(goal.deadlineDoneAt) : fmtDate(goal.cycleEnd)}`
                  : `حتى ${fmtDate(goal.cycleEnd)}`}
            </p>
          </div>
          <GoalsDonut
            percentage={percentage}
            barClass={barClass}
            className="mt-1"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-muted-foreground">الموفِّر</span>
            <span className="font-semibold tabular-nums" dir="ltr">
              {fmt(goal.funded)} / {fmt(goal.targetAmount)}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                completed || (!late && !nearly)
                  ? 'bg-gradient-to-l from-emerald-500 to-emerald-400'
                  : late
                    ? 'bg-red-500'
                    : 'bg-amber-500',
              )}
              style={{ width: `${percentage}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-muted-foreground">المتبقي</span>
            <span className="font-semibold tabular-nums" dir="ltr">
              {fmt(completed ? 0 : goal.remaining)}
            </span>
          </div>
        </div>
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <div className="min-w-0 text-xs text-muted-foreground">
          {completed ? (
            <span className="font-medium text-emerald-600 dark:text-emerald-400">
              {goal.completedOnTime ? 'أُنجز في الميعاد' : `أُنجز متأخراً ${lateToWord(goal)}`}
            </span>
          ) : goal.lastPayment ? (
            goal.lastPayment.isLate ? (
              <span className="font-medium text-red-600 dark:text-red-400">
                آخر دفعة متأخرة {daysWord(goal.lastPayment.lateDays)}
              </span>
            ) : (
              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                تم السداد في الميعاد
              </span>
            )
          ) : (
            <span>لا يوجد بيانات سابقة لهذا الهدف</span>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" className="gap-1" onClick={() => onPayments(goal)}>
            <History className="h-4 w-4" />
            الدفعات
          </Button>
          {isAdmin && !completed && (
            <>
              <Button variant="outline" size="sm" className="gap-1" onClick={() => onPay(goal)}>
                <CircleDollarSign className="h-4 w-4" />
                دفعة
              </Button>
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onEdit(goal)} aria-label="تعديل">
                <Pencil className="h-4 w-4" />
              </Button>
            </>
          )}
          {isAdmin && (
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 text-red-500 hover:bg-red-500/10 hover:text-red-600"
              onClick={() => onDelete(goal)}
              aria-label="حذف"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </CardFooter>
    </Card>
  )
}

function lateToWord(goal: BranchGoal): string {
  const d = goal.lateDays > 0 ? goal.lateDays : Math.max(1, Math.round(dueDiffMs(goal) / DAY_MS) * -1)
  return daysWord(d)
}