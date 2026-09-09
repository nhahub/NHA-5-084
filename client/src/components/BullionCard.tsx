import { useCallback, useEffect, useState } from 'react'
import { BadgePlus, Coins, Loader2, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import type { BullionStock, BullionStockItem, BullionType } from '@/lib/types'
import { fmtNumber as fm } from '@/lib/format'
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
import { AnimatedNumber } from '@/components/AnimatedNumber'

const fmt3 = (n: number) => fm(n, 3)

interface AddRow {
  bullionTypeId: string
  weight: string
  count: string
  costPerGram: string
}

const EMPTY_ADD_ROW: AddRow = { bullionTypeId: '', weight: '', count: '', costPerGram: '' }

export default function BullionCard({
  branchId,
  isAdmin,
  bullionTypes,
}: {
  branchId: number
  isAdmin: boolean
  bullionTypes: BullionType[]
}) {
  const [stock, setStock] = useState<BullionStock | null>(null)
  const [loading, setLoading] = useState(true)
  const [addRows, setAddRows] = useState<AddRow[]>([{ ...EMPTY_ADD_ROW }])
  const [adding, setAdding] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get<{ items: BullionStockItem[] }>(
        `/branches/${branchId}/bullions`,
      )
      const totalWeight = res.items.reduce(
        (a, s) => a + s.count * s.weightPerBullion,
        0,
      )
      const totalRefined = res.items.reduce((a, s) => a + s.refinedGrams, 0)
      setStock({ items: res.items, totalWeight, totalRefined })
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

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    const items = addRows
      .map((r) => ({
        bullionTypeId: Number(r.bullionTypeId),
        weightPerBullion: Number(r.weight),
        count: Number(r.count),
        costPerGram: Number(r.costPerGram),
      }))
      .filter((r) => r.bullionTypeId > 0 && r.weightPerBullion > 0 && r.count > 0)
    if (items.length === 0) {
      toast.error('اختر نوع السبيكة ووزنها وعددها')
      return
    }
    if (items.some((r) => !(r.costPerGram > 0))) {
      toast.error('أدخل سعر شراء الجرام لكل صنف')
      return
    }
    setAdding(true)
    try {
      await api.post(`/branches/${branchId}/bullions`, { items })
      toast.success('تمت إضافة السبائك للمخزون')
      setAddRows([{ ...EMPTY_ADD_ROW }])
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذرت الإضافة')
    } finally {
      setAdding(false)
    }
  }

  async function handleDelete(id: number) {
    setDeletingId(id)
    try {
      await api.delete(`/branches/${branchId}/bullions/${id}`)
      toast.success('تم حذف الصف من رصيد السبائك')
      load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحذف')
    } finally {
      setDeletingId(null)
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
            {stock ? <AnimatedNumber value={stock.totalRefined} format={(n) => `${fmt3(n)} جم محيّف`} /> : ''}
          </Badge>
        </CardTitle>
        {stock && (
          <p className="text-xs text-muted-foreground">
            إجمالي المخزون خام <AnimatedNumber value={stock.totalWeight} format={fmt3} /> جم · {stock.items.length}{' '}
            مجموعة
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {isAdmin && (
          <form onSubmit={handleAdd} className="space-y-3 rounded-lg border p-3">
            <p className="text-sm font-medium">إضافة سبائك للمخزون</p>
            <div className="space-y-2">
              {addRows.map((r, i) => (
                <div key={i} className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[8rem] flex-[2] space-y-1">
                    <Label>نوع السبيكة</Label>
                    <Select value={r.bullionTypeId} onValueChange={(v) => setAddRow(i, { bullionTypeId: v })}>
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
                    <Label>وزن السبيكة (جم)</Label>
                    <Input
                      dir="ltr"
                      type="number"
                      min={0}
                      step="0.001"
                      value={r.weight}
                      onChange={(e) => setAddRow(i, { weight: e.target.value })}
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
                      onChange={(e) => setAddRow(i, { count: e.target.value })}
                      placeholder="5"
                    />
                  </div>
                  <div className="min-w-[7rem] flex-1 space-y-1">
                    <Label>سعر شراء الجرام</Label>
                    <Input
                      dir="ltr"
                      type="number"
                      min={0}
                      step="0.01"
                      value={r.costPerGram}
                      onChange={(e) => setAddRow(i, { costPerGram: e.target.value })}
                      placeholder="30.00"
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
                onClick={() => setAddRows((prev) => [...prev, { ...EMPTY_ADD_ROW }])}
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
        )}

        <div className="space-y-2">
          <p className="text-sm font-medium">المخزون الحالي</p>
          {!stock || stock.items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">لا توجد سبائك في المخزون</p>
          ) : (
            stock.items.map((it) => (
              <BullionRow
                key={it.id}
                item={it}
                canDelete={isAdmin}
                deleting={deletingId === it.id}
                onDelete={handleDelete}
              />
            ))
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function BullionRow({
  item,
  canDelete,
  deleting,
  onDelete,
}: {
  item: BullionStockItem
  canDelete: boolean
  deleting: boolean
  onDelete: (id: number) => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 px-3.5 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="font-semibold">{item.bullionTypeName ?? 'سبائك'}</span>
        <Badge variant="outline">{fmt3(item.weightPerBullion)} جم / سبيكة</Badge>
        <Badge variant="secondary"><AnimatedNumber value={item.count} format={(n) => `${Math.round(n)} عدد`} /></Badge>
        {item.bullionTypeId === null && (
          <span className="text-[11px] text-destructive">
            نوع محذوف — لا يُباع
          </span>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-muted-foreground">
        <span>خام <AnimatedNumber value={item.totalWeight} format={fmt3} /> جم</span>
        <span>
          محيّف <b className="text-primary"><AnimatedNumber value={item.refinedGrams} format={fmt3} /> جم</b>
        </span>
        {canDelete && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            disabled={deleting}
            title="حذف الصف من الرصيد"
            onClick={() => onDelete(item.id)}
          >
            {deleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4 text-destructive" />
            )}
          </Button>
        )}
      </div>
    </div>
  )
}