import { useCallback, useEffect, useState } from 'react'
import { BadgePlus, Coins, Loader2, Plus, X } from 'lucide-react'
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

const fmt3 = (n: number) => fm(n, 3)

interface AddRow {
  bullionTypeId: string
  weight: string
  count: string
}

const EMPTY_ADD_ROW: AddRow = { bullionTypeId: '', weight: '', count: '' }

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

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    const items = addRows
      .map((r) => ({
        bullionTypeId: Number(r.bullionTypeId),
        weightPerBullion: Number(r.weight),
        count: Number(r.count),
      }))
      .filter((r) => r.bullionTypeId > 0 && r.weightPerBullion > 0 && r.count > 0)
    if (items.length === 0) {
      toast.error('اختر نوع السبيكة ووزنها وعددها')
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
            stock.items.map((it) => <BullionRow key={it.id} item={it} />)
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function BullionRow({ item }: { item: BullionStockItem }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="font-medium">{item.bullionTypeName ?? 'سبائك'}</span>
        <Badge variant="outline">{fmt3(item.weightPerBullion)} جم / سبيكة</Badge>
        <Badge variant="secondary">{item.count} عدد</Badge>
      </div>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
        وزن خام {fmt3(item.totalWeight)} جم · محيّف {fmt3(item.refinedGrams)} جم
      </span>
    </div>
  )
}