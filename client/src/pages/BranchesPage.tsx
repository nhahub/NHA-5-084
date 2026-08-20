import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Loader2, Pencil, Plus, Receipt, Scale, Store, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useBranches } from '@/lib/useBranches'
import { Stagger, StaggerItem } from '@/components/motion'
import { AnimatedNumber } from '@/components/AnimatedNumber'
import type { Branch } from '@/lib/types'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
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
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) setName(branch?.name ?? '')
  }, [open, branch])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setLoading(true)
    try {
      if (branch) {
        await api.patch(`/branches/${branch.id}`, { name: name.trim() })
        toast.success('تم تعديل الفرع')
      } else {
        await api.post('/branches', { name: name.trim() })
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

export default function BranchesPage() {
  const { branches, loading, refresh } = useBranches()
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Branch | null>(null)
  const [deleting, setDeleting] = useState<Branch | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)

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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">الفروع</h1>
          <p className="text-sm text-muted-foreground">إدارة الفروع وأرصدتها — متزامنة لحظياً</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          إضافة فرع
        </Button>
      </div>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-52 w-full" />
          ))}
        </div>
      ) : branches.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <Store className="h-10 w-10 text-muted-foreground" />
          <p className="font-medium">لا توجد فروع بعد</p>
        </div>
      ) : (
        <Stagger className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {branches.map((b) => (
            <StaggerItem key={b.id}>
              <Card className="flex flex-col">
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                    <Store className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-base">{b.name}</CardTitle>
                    <p className="text-xs text-muted-foreground">فرع #{b.id}</p>
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" onClick={() => setEditing(b)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setDeleting(b)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </CardHeader>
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