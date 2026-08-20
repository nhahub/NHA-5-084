import { useCallback, useEffect, useState } from 'react'
import { ArrowLeftRight, BadgePlus, Coins, Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import type { Branch, BullionStock, BullionStockItem } from '@/lib/types'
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

function fmt3(n: number): string {
  return (Math.round((n + Math.abs(n) * 1e-12) * 1000) / 1000).toLocaleString('ar-EG', {
    maximumFractionDigits: 3,
  })
}

interface AddRow {
  manufacturer: string
  weight: string
  count: string
}

interface TransferRow {
  manufacturer: string
  weight: string
  count: string
}

export default function BullionCard({
  branchId,
  isAdmin,
  branches,
}: {
  branchId: number
  isAdmin: boolean
  branches: Branch[]
}) {
  const [stock, setStock] = useState<BullionStock | null>(null)
  const [loading, setLoading] = useState(true)
  const [addRows, setAddRows] = useState<AddRow[]>([{ manufacturer: '', weight: '', count: '' }])
  const [adding, setAdding] = useState(false)
  const [transferTo, setTransferTo] = useState('')
  const [transferRows, setTransferRows] = useState<TransferRow[]>([
    { manufacturer: '', weight: '', count: '' },
  ])
  const [transferring, setTransferring] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<BullionStock>(`/branches/${branchId}/bullions`)
      setStock(res)
    } catch {
      /* ignore */
    } finally {
      setLoading(false)
    }
  }, [branchId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const s = getSocket()
    const onBullion = (p: { branchId: number }) => {
      if (p.branchId !== branchId) return
      load()
    }
    s.on('bullion:updated', onBullion)
    return () => {
      s.off('bullion:updated', onBullion)
    }
  }, [branchId, load])

  function setAddRow(i: number, patch: Partial<AddRow>) {
    setAddRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }

  function setTransferRow(i: number, patch: Partial<TransferRow>) {
    setTransferRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    const items = addRows
      .map((r) => ({
        manufacturer: r.manufacturer.trim(),
        weightPerBullion: Number(r.weight),
        count: Number(r.count),
      }))
      .filter((r) => r.manufacturer && r.weightPerBullion > 0 && r.count > 0)
    if (items.length === 0) {
      toast.error('أدخل الشركة المصنعة ووزن السبيكة والعدد')
      return
    }
    setAdding(true)
    try {
      await api.post(`/branches/${branchId}/bullions`, { items })
      toast.success('تمت إضافة السبائك للمخزون')
      setAddRows([{ manufacturer: '', weight: '', count: '' }])
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذرت الإضافة')
    } finally {
      setAdding(false)
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault()
    if (!transferTo) {
      toast.error('اختر الفرع الوجهة')
      return
    }
    const items = transferRows
      .map((r) => ({
        manufacturer: r.manufacturer.trim(),
        weightPerBullion: Number(r.weight),
        count: Number(r.count),
      }))
      .filter((r) => r.manufacturer && r.weightPerBullion > 0 && r.count > 0)
    if (items.length === 0) {
      toast.error('أدخل صنفاً واحداً على الأقل للتحويل')
      return
    }
    setTransferring(true)
    try {
      await api.post(`/branches/${branchId}/bullions/transfer`, {
        toBranchId: Number(transferTo),
        items,
      })
      toast.success('تم تحويل السبائك للفرع الآخر')
      setTransferTo('')
      setTransferRows([{ manufacturer: '', weight: '', count: '' }])
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر التحويل')
    } finally {
      setTransferring(false)
    }
  }

  if (loading && !stock) {
    return <Skeleton className="h-64 w-full" />
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Coins className="h-4 w-4" />
          رصيد السبائك
          <Badge variant="secondary" className="ms-auto tabular-nums">
            {stock ? `${fmt3(stock.totalRefined)} جم محيّف` : ''}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleAdd} className="space-y-3 rounded-lg border p-3">
          <p className="text-sm font-medium">إضافة سبائك للمخزون</p>
          <div className="space-y-2">
            {addRows.map((r, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="flex-[2] space-y-1">
                  <Label>الشركة المصنعة</Label>
                  <Input
                    value={r.manufacturer}
                    onChange={(e) => setAddRow(i, { manufacturer: e.target.value })}
                    placeholder="مثال: سلسلة الماس"
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label>وزن السبيكة (جم)</Label>
                  <Input
                    dir="ltr"
                    type="number"
                    min={0}
                    step="0.001"
                    value={r.weight}
                    onChange={(e) => setAddRow(i, { weight: e.target.value })}
                    placeholder="مثال: 100"
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label>العدد</Label>
                  <Input
                    dir="ltr"
                    type="number"
                    min={1}
                    step={1}
                    value={r.count}
                    onChange={(e) => setAddRow(i, { count: e.target.value })}
                    placeholder="مثال: 5"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setAddRows((prev) => prev.filter((_, idx) => idx !== i))}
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
              onClick={() => setAddRows((prev) => [...prev, { manufacturer: '', weight: '', count: '' }])}
            >
              <Plus className="h-4 w-4" />
              إضافة صنف
            </Button>
          </div>
          <Button type="submit" className="w-full gap-2" disabled={adding}>
            {adding && <Loader2 className="h-4 w-4 animate-spin" />}
            <BadgePlus className="h-4 w-4" />
            إضافة السبائك
          </Button>
        </form>

        <div className="space-y-2">
          <p className="text-sm font-medium">المخزون الحالي</p>
          {!stock || stock.items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">لا توجد سبائك في المخزون</p>
          ) : (
            stock.items.map((it) => <BullionRow key={it.id} item={it} />)
          )}
        </div>

        {isAdmin && (
          <form onSubmit={handleTransfer} className="space-y-3 rounded-lg border p-3">
            <p className="text-sm font-medium">تحويل سبائك لفرع آخر</p>
            <div className="space-y-2">
              <Label>الفرع الوجهة</Label>
              <Select value={transferTo} onValueChange={setTransferTo}>
                <SelectTrigger>
                  <SelectValue placeholder="اختر الفرع" />
                </SelectTrigger>
                <SelectContent>
                  {branches
                    .filter((b) => b.id !== branchId)
                    .map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {b.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>السبائك المرسلة</Label>
              {transferRows.map((r, i) => (
                <div key={i} className="flex items-end gap-2">
                  <div className="flex-[2] space-y-1">
                    <Label>الشركة المصنعة</Label>
                    <Input
                      value={r.manufacturer}
                      onChange={(e) => setTransferRow(i, { manufacturer: e.target.value })}
                      placeholder="نفس اسم الشركة في المخزون"
                    />
                  </div>
                  <div className="flex-1 space-y-1">
                    <Label>وزن السبيكة (جم)</Label>
                    <Input
                      dir="ltr"
                      type="number"
                      min={0}
                      step="0.001"
                      value={r.weight}
                      onChange={(e) => setTransferRow(i, { weight: e.target.value })}
                    />
                  </div>
                  <div className="flex-1 space-y-1">
                    <Label>العدد</Label>
                    <Input
                      dir="ltr"
                      type="number"
                      min={1}
                      step={1}
                      value={r.count}
                      onChange={(e) => setTransferRow(i, { count: e.target.value })}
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
                onClick={() =>
                  setTransferRows((prev) => [...prev, { manufacturer: '', weight: '', count: '' }])
                }
              >
                <Plus className="h-4 w-4" />
                إضافة صنف
              </Button>
            </div>
            <Button type="submit" className="w-full gap-2" disabled={transferring}>
              {transferring && <Loader2 className="h-4 w-4 animate-spin" />}
              <ArrowLeftRight className="h-4 w-4" />
              تحويل السبائك
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}

function BullionRow({ item }: { item: BullionStockItem }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="font-medium">{item.manufacturer}</span>
        <Badge variant="outline">{fmt3(item.weightPerBullion)} جم / سبيكة</Badge>
        <Badge variant="secondary">{item.count} عدد</Badge>
      </div>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        وزن خام {fmt3(item.totalWeight)} جم · محيّف {fmt3(item.refinedGrams)} جم
      </span>
    </div>
  )
}