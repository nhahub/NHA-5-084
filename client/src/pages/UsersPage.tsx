import { useCallback, useEffect, useState } from 'react'
import { Ban, CircleCheck, Loader2, Pencil, Plus, Search, Trash2, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useBranches } from '@/lib/useBranches'
import { useAuth } from '@/lib/auth'
import { getSocket } from '@/lib/socket'
import { normalizeDigits } from '@/lib/format'
import type { PagedUsers, Role, User } from '@/lib/types'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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

interface UserForm {
  name: string
  phone: string
  password: string
  role: Role
  branchIds: number[]
}

const emptyForm: UserForm = { name: '', phone: '', password: '', role: 'CASHIER', branchIds: [] }

function BranchPicker({
  selected,
  onChange,
}: {
  selected: number[]
  onChange: (ids: number[]) => void
}) {
  const { branches } = useBranches()
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Label>الفروع المتاحة</Label>
      {branches.length === 0 ? (
        <p className="text-sm text-muted-foreground">لا توجد فروع</p>
      ) : (
        branches.map((b) => (
          <label
            key={b.id}
            className="flex cursor-pointer items-center gap-2 text-sm font-medium"
          >
            <Checkbox
              checked={selected.includes(b.id)}
              onCheckedChange={(checked) =>
                onChange(
                  checked ? [...selected, b.id] : selected.filter((x) => x !== b.id),
                )
              }
            />
            {b.name}
          </label>
        ))
      )}
    </div>
  )
}

function UserFormDialog({
  open,
  onOpenChange,
  user,
  selfId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  user: User | null
  selfId: number | null
  onSaved: () => void
}) {
  const [form, setForm] = useState<UserForm>(emptyForm)
  const [loading, setLoading] = useState(false)
  const isSelf = user != null && user.id === selfId

  useEffect(() => {
    if (open) {
      setForm({
        ...emptyForm,
        ...(user
          ? { name: user.name, phone: user.phone, role: user.role, branchIds: user.branchIds }
          : {}),
      })
    }
  }, [open, user])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      if (user) {
        await api.patch(`/users/${user.id}`, {
          name: form.name,
          phone: form.phone,
          role: form.role,
          branchId: form.branchIds[0] ?? null,
          ...(form.password ? { password: form.password } : {}),
        })
        toast.success('تم تحديث المستخدم')
      } else {
        await api.post('/auth/register', {
          name: form.name,
          phone: form.phone,
          password: form.password,
          role: form.role,
          branchId: form.branchIds[0] ?? undefined,
        })
        toast.success('تم إنشاء المستخدم')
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
            <DialogTitle>{user ? `تعديل المستخدم — ${user.name}` : 'إضافة مستخدم'}</DialogTitle>
            <DialogDescription>
              {user ? 'عدّل بيانات المستخدم وصلاحياته.' : 'أنشئ حساباً لموظف أو مدير.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="u-name">الاسم</Label>
              <Input
                id="u-name"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-phone">رقم الهاتف</Label>
              <Input
                id="u-phone"
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: normalizeDigits(e.target.value) }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-password">
                {user ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور'}
              </Label>
              <Input
                id="u-password"
                dir="ltr"
                type="password"
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                required={!user}
              />
            </div>
            <div className="space-y-2">
              <Label>الدور</Label>
              <Select
                value={form.role}
                disabled={isSelf}
                onValueChange={(v) => setForm((p) => ({ ...p, role: v as Role }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CASHIER">كاشير</SelectItem>
                  <SelectItem value="BRANCH_MANAGER">مدير فرع</SelectItem>
                  <SelectItem value="ADMIN">مدير</SelectItem>
                </SelectContent>
              </Select>
              {isSelf && (
                <p className="text-xs text-muted-foreground">
                  لا يمكنك تغيير دور حسابك الحالي.
                </p>
              )}
            </div>
            <BranchPicker
              selected={form.branchIds}
              onChange={(ids) => setForm((p) => ({ ...p, branchIds: ids }))}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {user ? 'حفظ' : 'إنشاء'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function UsersPage() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [deleting, setDeleting] = useState<User | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const pageSize = 10

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams({ page: String(page), limit: String(pageSize) })
      if (search) q.set('search', search)
      const data = await api.get<PagedUsers>(`/users?${q.toString()}`)
      setUsers(data.items)
      setTotal(data.pagination.total)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر جلب المستخدمين')
    } finally {
      setLoading(false)
    }
  }, [page, search])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const s = getSocket()
    const onUserChange = () => load()
    s.on('user:created', onUserChange)
    s.on('user:updated', onUserChange)
    s.on('user:deleted', onUserChange)
    return () => {
      s.off('user:created', onUserChange)
      s.off('user:updated', onUserChange)
      s.off('user:deleted', onUserChange)
    }
  }, [load])

  const pages = Math.max(1, Math.ceil(total / pageSize))

  async function confirmDelete() {
    if (!deleting) return
    setDeletingId(deleting.id)
    try {
      await api.delete(`/users/${deleting.id}`)
      toast.success('تم حذف المستخدم')
      setDeleting(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحذف')
    } finally {
      setDeletingId(null)
    }
  }

  async function toggleActive(u: User) {
    if (u.id === currentUser?.id) return
    setTogglingId(u.id)
    try {
      await api.patch(`/users/${u.id}`, { isActive: !u.isActive })
      toast.success(u.isActive ? `تم تعطيل حساب «${u.name}»` : `تم تفعيل حساب «${u.name}»`)
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تغيير حالة الحساب')
    } finally {
      setTogglingId(null)
    }
  }

  const branchLabel = (u: User) =>
    u.branchIds.length
      ? `${u.branchIds.length} فرع`
      : u.role === 'ADMIN'
        ? 'كل الفروع'
        : 'بدون فروع'

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">المستخدمين</h1>
          <p className="text-sm text-muted-foreground">إدارة الموظفين والفروع المرتبطة بهم</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          إضافة مستخدم
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pr-9"
          placeholder="ابحث بالهاتف أو الاسم..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
        />
      </div>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <UserRound className="h-10 w-10 text-muted-foreground" />
          <p className="font-medium">لا يوجد مستخدمون</p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {users.map((u) => (
            <Card key={u.id} className="flex flex-col">
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10">
                    <AvatarFallback className="bg-primary/10 text-primary">
                      {u.name?.charAt(0) || '؟'}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      {u.name}
                      {u.id === currentUser?.id && <Badge variant="outline">أنت</Badge>}
                    </CardTitle>
                    <p dir="ltr" className="text-xs text-muted-foreground">
                      {u.phone}
                    </p>
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => toggleActive(u)}
                    disabled={u.id === currentUser?.id || togglingId === u.id}
                    title={u.isActive ? 'تعطيل (حظر) الحساب' : 'تفعيل الحساب'}
                  >
                    {togglingId === u.id && <Loader2 className="h-4 w-4 animate-spin" />}
                    {u.isActive ? (
                      <Ban className="h-4 w-4 text-amber-600" />
                    ) : (
                      <CircleCheck className="h-4 w-4 text-emerald-600" />
                    )}
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setEditing(u)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleting(u)}
                    disabled={u.id === currentUser?.id}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <div className="flex flex-wrap gap-2">
                  <Badge variant={u.role === 'ADMIN' ? 'default' : 'secondary'}>
                    {u.role === 'ADMIN' ? 'مدير' : 'موظف'}
                  </Badge>
                  <Badge variant={u.isActive ? 'default' : 'destructive'}>
                    {u.isActive ? 'نشط' : 'محظور'}
                  </Badge>
                  <Badge variant="outline">{branchLabel(u)}</Badge>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          إجمالي {total} مستخدم — صفحة {page} من {pages}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            السابق
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            التالي
          </Button>
        </div>
      </div>

      <UserFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        user={null}
        selfId={currentUser?.id ?? null}
        onSaved={load}
      />
      <UserFormDialog
        open={Boolean(editing)}
        onOpenChange={(v) => !v && setEditing(null)}
        user={editing}
        selfId={currentUser?.id ?? null}
        onSaved={load}
      />
      <Dialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حذف المستخدم</DialogTitle>
            <DialogDescription>
              هل تريد حذف «{deleting?.name}» ({deleting?.phone}) نهائياً؟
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