import { useCallback, useEffect, useState } from 'react'
import { Loader2, Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { EVENTS } from '@/lib/events'
import type { GoalType } from '@/lib/types'
import { FadeIn, Stagger, StaggerItem } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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

function GoalTypeFormDialog({
  open,
  onOpenChange,
  type,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  type: GoalType | null
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) setName(type?.name ?? '')
  }, [open, type])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('اسم الصنف مطلوب')
      return
    }
    setLoading(true)
    try {
      if (type) {
        await api.patch(`/goal-types/${type.id}`, { name: name.trim() })
        toast.success('تم تعديل اسم الصنف')
      } else {
        await api.post('/goal-types', { name: name.trim() })
        toast.success('تمت إضافة الصنف')
      }
      onSaved()
      onOpenChange(false)
      setName('')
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
            <DialogTitle>{type ? 'تعديل اسم الصنف' : 'إضافة صنف هدف جديد'}</DialogTitle>
            <DialogDescription>
              الأصناف تُستخدم عند اختيار الهدف — اسم الصنف يُحفظ مع الهدف، فتبقى أهدافك مرتبطة
              باسمها حتى بعد تعديل أو حذف الصنف لاحقاً.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-2">
              <Label htmlFor="goal-type-name">اسم الصنف</Label>
              <Input
                id="goal-type-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: إيجار فرع"
                autoFocus
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading || !name.trim()}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {type ? 'حفظ' : 'إضافة'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function GoalTypesPage() {
  const [types, setTypes] = useState<GoalType[]>([])
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<GoalType | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<GoalType | null>(null)
  const [deleting, setDeleting] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const res = await api.get<{ items: GoalType[] }>('/goal-types')
      setTypes(res.items)
    } catch {
      /* تُعرض الحالة الحالية */
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    const s = getSocket()
    const onChanged = () => refresh()
    s.on(EVENTS.GOAL_TYPE_CREATED, onChanged)
    s.on(EVENTS.GOAL_TYPE_UPDATED, onChanged)
    s.on(EVENTS.GOAL_TYPE_DELETED, onChanged)
    return () => {
      s.off(EVENTS.GOAL_TYPE_CREATED, onChanged)
      s.off(EVENTS.GOAL_TYPE_UPDATED, onChanged)
      s.off(EVENTS.GOAL_TYPE_DELETED, onChanged)
    }
  }, [refresh])

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.delete(`/goal-types/${deleteTarget.id}`)
      toast.success(`تم حذف صنف «${deleteTarget.name}»`)
      setDeleteTarget(null)
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحذف')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <FadeIn>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Tags className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">أصناف الأهداف</h1>
              <p className="text-sm text-muted-foreground">
                أصناف ثابتة تُختار عند إضافة هدف (إيجار فرع، كهرباء...) — حذف الصنف لا يمس الأهداف
                القديمة ويبقى اسمها محفوظاً.
              </p>
            </div>
          </div>
          <Button onClick={() => { setEditTarget(null); setFormOpen(true) }} className="self-start sm:self-auto">
            <Plus className="h-4 w-4" />
            إضافة صنف
          </Button>
        </div>
      </FadeIn>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : types.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed py-16 text-center">
          <Tags className="h-10 w-10 text-muted-foreground/60" />
          <p className="font-medium">لا توجد أصناف أهداف بعد</p>
          <p className="text-sm text-muted-foreground">
            أضف الأصناف أولاً لتتمكن من إنشاء أهداف في الفروع.
          </p>
          <Button className="gap-2" onClick={() => { setEditTarget(null); setFormOpen(true) }}>
            <Plus className="h-4 w-4" />
            إضافة أول صنف
          </Button>
        </div>
      ) : (
        <Stagger className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {types.map((t) => (
            <StaggerItem key={t.id}>
              <div className="group relative flex flex-col rounded-2xl border bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Tags className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold leading-tight">{t.name}</p>
                      <Badge variant="outline" className="mt-1 text-muted-foreground">
                        صنف هدف
                      </Badge>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => { setEditTarget(t); setFormOpen(true) }}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                      aria-label={`تعديل اسم ${t.name}`}
                      title="تعديل الاسم"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(t)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                      aria-label={`حذف ${t.name}`}
                      title="حذف"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      )}

      <GoalTypeFormDialog
        open={formOpen}
        onOpenChange={(v) => !v && setFormOpen(false)}
        type={editTarget}
        onSaved={refresh}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(v) => !deleting && !v && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حذف صنف الهدف</DialogTitle>
            <DialogDescription>
              هل تريد حذف «{deleteTarget?.name}»؟ تُحذف من قائمة الأنواع، وتبقى الأهداف التي أُنشئت
              به محفوظة باسمها وقيمتها كما هي.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={confirmDelete}>
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              تأكيد الحذف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}