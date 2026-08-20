import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, ArrowLeftRight, Coins, History, Loader2, Plus, Save, Scale, X } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useBranches } from '@/lib/useBranches'
import { getSocket } from '@/lib/socket'
import { useAuth } from '@/lib/auth'
import type { ConvertSilverInput, Silver, SilverLog, SilverPurchaseInput, SilverSource } from '@/lib/types'
import { SILVER_LOG_REASON_LABELS, SILVER_SOURCE_LABELS } from '@/lib/types'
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
import BullionCard from '@/components/BullionCard'

const fields = [
  { key: 'menGrams' as const, label: 'فضة رجالي (مشتراة من المورد)', step: '0.001' },
  { key: 'womenGrams' as const, label: 'فضة حريمي (مشتراة من المورد)', step: '0.001' },
  { key: 'kasrGrams' as const, label: 'كسر (مشتراة من العملاء)', step: '0.001' },
]

function fmt3(n: number): string {
  return (
    Math.round((n + Math.abs(n) * 1e-12) * 1000) / 1000
  ).toLocaleString('ar-EG', { maximumFractionDigits: 3 })
}

interface TransferItem {
  type: SilverSource
  weight: string
}

export default function SilverPage() {
  const { branchId } = useParams()
  const id = Number(branchId)
  const { branches, loading: branchesLoading, refresh: refreshBranches } = useBranches()
  const { user } = useAuth()
  const [silver, setSilver] = useState<Silver | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [log, setLog] = useState<SilverLog[]>([])
  const [logLoading, setLogLoading] = useState(true)
  const [transferTo, setTransferTo] = useState('')
  const [transferItems, setTransferItems] = useState<TransferItem[]>([
    { type: 'MEN', weight: '' },
    { type: 'WOMEN', weight: '' },
  ])
  const [transferring, setTransferring] = useState(false)
  const [purchaseType, setPurchaseType] = useState<SilverPurchaseInput['type']>('MEN')
  const [purchaseWeight, setPurchaseWeight] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [purchaseNote, setPurchaseNote] = useState('')
  const [purchasing, setPurchasing] = useState(false)
  const [convWeight, setConvWeight] = useState('')
  const [convTo, setConvTo] = useState<ConvertSilverInput['toType']>('WOMEN')
  const [convKasrPpg, setConvKasrPpg] = useState('')
  const [convTargetPpg, setConvTargetPpg] = useState('')
  const [convNote, setConvNote] = useState('')
  const [converting, setConverting] = useState(false)

  const branch = useMemo(() => branches.find((b) => b.id === id), [branches, id])
  const isAdmin = user?.role === 'ADMIN'

  const loadLog = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) return
    setLogLoading(true)
    try {
      const res = await api.get<{ items: SilverLog[] }>(`/branches/${id}/silver/log?limit=50`)
      setLog(res.items)
    } catch {
      /* ignore */
    } finally {
      setLogLoading(false)
    }
  }, [id])

  useEffect(() => {
    loadLog()
  }, [loadLog])

  useEffect(() => {
    if (branch?.silver) {
      setSilver(branch.silver)
      setForm({
        menGrams: String(branch.silver.menGrams),
        womenGrams: String(branch.silver.womenGrams),
        kasrGrams: String(branch.silver.kasrGrams),
      })
    }
  }, [branch])

  useEffect(() => {
    const s = getSocket()
    const onSilver = (p: { branchId: number; silver: Silver }) => {
      if (p.branchId !== id) return
      setUpdating(true)
      setSilver(p.silver)
      setForm({
        menGrams: String(p.silver.menGrams),
        womenGrams: String(p.silver.womenGrams),
        kasrGrams: String(p.silver.kasrGrams),
      })
      toast.info('تم تحديث الفضة بواسطة مستخدم آخر', { id: 'silver-update' })
      window.setTimeout(() => setUpdating(false), 1500)
    }
    s.on('silver:updated', onSilver)
    return () => {
      s.off('silver:updated', onSilver)
    }
  }, [id])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const body: Partial<Record<string, number>> = {}
      for (const f of fields) {
        const v = Number(form[f.key])
        if (!Number.isNaN(v) && v >= 0) body[f.key] = v
      }
      const res = await api.patch<{ silver: Silver }>(`/branches/${id}/silver`, body)
      setSilver(res.silver)
      toast.success('تم حفظ أرصدة الفضة')
      loadLog()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحفظ')
    } finally {
      setSaving(false)
    }
  }

  function setTransferItem(i: number, patch: Partial<TransferItem>) {
    setTransferItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)))
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault()
    if (!transferTo) {
      toast.error('اختر الفرع الوجهة')
      return
    }
    const items = transferItems.filter((it) => Number(it.weight) > 0)
    if (items.length === 0) {
      toast.error('أدخل وزناً واحداً على الأقل')
      return
    }
    setTransferring(true)
    try {
      const res = await api.post<{ from: Silver; to: Silver }>(`/branches/${id}/silver/transfer`, {
        toBranchId: Number(transferTo),
        items: items.map((it) => ({ type: it.type, weightGrams: Number(it.weight) })),
      })
      setSilver(res.from)
      toast.success('تم تحويل الفضة للفرع الآخر')
      setTransferTo('')
      setTransferItems([
        { type: 'MEN', weight: '' },
        { type: 'WOMEN', weight: '' },
      ])
      loadLog()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر التحويل')
    } finally {
      setTransferring(false)
    }
  }

  async function handleAddPurchase(e: React.FormEvent) {
    e.preventDefault()
    const weight = Number(purchaseWeight)
    const ppg = Number(purchasePrice)
    if (!(weight > 0)) {
      toast.error('أدخل الوزن المضاف')
      return
    }
    if (!(ppg >= 0)) {
      toast.error('أدخل سعر الجرام')
      return
    }
    setPurchasing(true)
    try {
      const body: SilverPurchaseInput = {
        type: purchaseType,
        weightGrams: weight,
        pricePerGram: ppg,
        note: purchaseNote.trim() || undefined,
      }
      const res = await api.post<{ silver: Silver }>(`/branches/${id}/silver/purchases`, body)
      setSilver(res.silver)
      toast.success('تم إضافة وزن الفضة وتسجيل سعر الجرام')
      setPurchaseWeight('')
      setPurchasePrice('')
      setPurchaseNote('')
      loadLog()
      refreshBranches()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الإضافة')
    } finally {
      setPurchasing(false)
    }
  }

  async function handleConvert(e: React.FormEvent) {
    e.preventDefault()
    const weight = Number(convWeight)
    const kasrPpg = Number(convKasrPpg)
    const targetPpg = Number(convTargetPpg)
    if (!(weight > 0)) {
      toast.error('أدخل وزن التحويل')
      return
    }
    if (!(kasrPpg >= 0)) {
      toast.error('أدخل سعر جرام الكسر')
      return
    }
    if (!(targetPpg >= 0)) {
      toast.error('أدخل سعر جرام الهدف')
      return
    }
    setConverting(true)
    try {
      const body: ConvertSilverInput = {
        weightGrams: weight,
        toType: convTo,
        pricePerGramKasr: kasrPpg,
        pricePerGramTarget: targetPpg,
        note: convNote.trim() || undefined,
      }
      const res = await api.post<{ silver: Silver }>(`/branches/${id}/silver/convert`, body)
      setSilver(res.silver)
      toast.success('تم تحويل الكسر وتسجيل سعر الجرام للمتوسط')
      setConvWeight('')
      setConvKasrPpg('')
      setConvTargetPpg('')
      setConvNote('')
      loadLog()
      refreshBranches()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر التحويل')
    } finally {
      setConverting(false)
    }
  }

  if (branchesLoading && !branch) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!branch) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="font-medium">الفرع غير موجود أو لا تملك صلاحية الوصول إليه</p>
          <Button asChild variant="outline" className="mt-4">
            <Link to="/branches">العودة للفروع</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Button asChild variant="ghost" size="sm" className="mb-1 -ms-2">
            <Link to="/branches">
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              الفروع
            </Link>
          </Button>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Scale className="h-6 w-6" />
            أرصدة الفضة — {branch.name}
          </h1>
        </div>
        {updating && (
          <span className="animate-pulse rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700">
            تم التحديث مباشر
          </span>
        )}
      </div>

      <Card className={updating ? 'ring-2 ring-emerald-300' : ''}>
        <form onSubmit={handleSave}>
          <CardHeader>
            <CardTitle className="text-base">تعديل الأرصدة (بالجرام)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {fields.map((f) => (
              <div key={f.key} className="space-y-2">
                <Label htmlFor={f.key}>{f.label}</Label>
                <Input
                  id={f.key}
                  dir="ltr"
                  type="number"
                  min={0}
                  step={f.step}
                  value={form[f.key] ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                />
              </div>
            ))}
            {silver?.updatedAt && (
              <p className="text-xs text-muted-foreground">
                آخر تحديث: {new Date(silver.updatedAt).toLocaleString('ar-EG')} · بواسطة{' '}
                {silver.updatedBy ? `#${silver.updatedBy}` : 'النظام'}
              </p>
            )}
          </CardContent>
          <CardContent className="pt-0">
            <Button type="submit" className="w-full" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? 'جارٍ الحفظ...' : 'حفظ الأرصدة'}
            </Button>
          </CardContent>
        </form>
      </Card>

      {isAdmin && (
        <Card>
          <form onSubmit={handleAddPurchase}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Coins className="h-4 w-4 text-primary" />
                إضافة وزن الفضة بسعر الجرام
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                اختر النوع وأدخل الوزن وسعر الجرام — يُحفظ السعر ويُحتسب في متوسط سعر شراء الفضة بالفرع.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>نوع الفضة</Label>
                  <Select value={purchaseType} onValueChange={(t) => setPurchaseType(t as SilverPurchaseInput['type'])}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MEN">رجالي</SelectItem>
                      <SelectItem value="WOMEN">حريمي</SelectItem>
                      <SelectItem value="KASR">كسر</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="purchase-weight">الوزن المضاف (جم)</Label>
                  <Input
                    id="purchase-weight"
                    dir="ltr"
                    type="number"
                    min={0}
                    step="0.001"
                    value={purchaseWeight}
                    onChange={(e) => setPurchaseWeight(e.target.value)}
                    placeholder="مثال: 100"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="purchase-price">سعر الجرام (جنيه)</Label>
                  <Input
                    id="purchase-price"
                    dir="ltr"
                    type="number"
                    min={0}
                    step="0.01"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    placeholder="مثال: 2000"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="purchase-note">ملاحظة (اختياري)</Label>
                <Input
                  id="purchase-note"
                  value={purchaseNote}
                  onChange={(e) => setPurchaseNote(e.target.value)}
                  placeholder="مثال: شراء دفعة من السوق"
                />
              </div>
              {Number(purchaseWeight) > 0 && Number(purchasePrice) >= 0 && (
                <p dir="ltr" className="text-sm font-semibold tabular-nums text-primary">
                  الإجمالي:{' '}
                  {(Math.round(Number(purchaseWeight) * Number(purchasePrice) * 100) / 100).toLocaleString('ar-EG', {
                    maximumFractionDigits: 2,
                  })}{' '}
                  جنيه
                </p>
              )}
            </CardContent>
            <CardContent className="pt-0">
              <Button type="submit" className="w-full" disabled={purchasing}>
                {purchasing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {purchasing ? 'جارٍ الإضافة...' : 'إضافة الوزن'}
              </Button>
            </CardContent>
          </form>
        </Card>
      )}

      {isAdmin && (
        <Card>
          <form onSubmit={handleConvert}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ArrowLeftRight className="h-4 w-4 text-primary" />
                تحويل كسر إلى حريمي / رجالي
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                يُخصم الوزن من الكسر ويُضاف للهدف — ويُسجل سعر جرام الهدف ليدخل في حساب متوسط شراء الرجالي
                والحريمي كل نوع بمفرده وكلاهما معاً.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="conv-weight">الوزن المحول (جم)</Label>
                  <Input
                    id="conv-weight"
                    dir="ltr"
                    type="number"
                    min={0}
                    step="0.001"
                    value={convWeight}
                    onChange={(e) => setConvWeight(e.target.value)}
                    placeholder="مثال: 50"
                  />
                </div>
                <div className="space-y-2">
                  <Label>التحويل إلى</Label>
                  <Select value={convTo} onValueChange={(t) => setConvTo(t as ConvertSilverInput['toType'])}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="WOMEN">حريمي</SelectItem>
                      <SelectItem value="MEN">رجالي</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="conv-kasr-ppg">سعر جرام الكسر (جنيه)</Label>
                  <Input
                    id="conv-kasr-ppg"
                    dir="ltr"
                    type="number"
                    min={0}
                    step="0.01"
                    value={convKasrPpg}
                    onChange={(e) => setConvKasrPpg(e.target.value)}
                    placeholder="مثال: 1800"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="conv-target-ppg">سعر جرام {convTo === 'WOMEN' ? 'الحريمي' : 'الرجالي'} (جنيه)</Label>
                  <Input
                    id="conv-target-ppg"
                    dir="ltr"
                    type="number"
                    min={0}
                    step="0.01"
                    value={convTargetPpg}
                    onChange={(e) => setConvTargetPpg(e.target.value)}
                    placeholder="مثال: 2000"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="conv-note">ملاحظة (اختياري)</Label>
                <Input
                  id="conv-note"
                  value={convNote}
                  onChange={(e) => setConvNote(e.target.value)}
                  placeholder="مثال: تحويل دفعة من الشغل"
                />
              </div>
              {Number(convWeight) > 0 && (
                <p className="text-sm font-semibold text-primary">
                  سيُخصم {fmt3(Number(convWeight))} جم من الكسر ويُضاف إلى {convTo === 'WOMEN' ? 'الحريمي' : 'الرجالي'} —{' '}
                  {Number(convTargetPpg) > 0 &&
                    `إجمالي مسجل للمتوسط: ${(Math.round(Number(convWeight) * Number(convTargetPpg) * 100) / 100).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} جنيه`}
                </p>
              )}
            </CardContent>
            <CardContent className="pt-0">
              <Button type="submit" className="w-full" disabled={converting}>
                {converting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowLeftRight className="h-4 w-4" />}
                {converting ? 'جارٍ التحويل...' : 'تحويل الكسر'}
              </Button>
            </CardContent>
          </form>
        </Card>
      )}

      <BullionCard branchId={id} isAdmin={isAdmin} branches={branches} />

      {isAdmin && (
        <Card>
          <form onSubmit={handleTransfer}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ArrowLeftRight className="h-4 w-4" />
                تحويل فضة لفرع آخر
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>الفرع الوجهة</Label>
                <Select value={transferTo} onValueChange={setTransferTo}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر الفرع" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches
                      .filter((b) => b.id !== id)
                      .map((b) => (
                        <SelectItem key={b.id} value={String(b.id)}>
                          {b.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>الأصناف المرسلة</Label>
                {transferItems.map((it, i) => (
                  <div key={i} className="flex items-end gap-2">
                    <div className="flex-1 space-y-1">
                      <Label>النوع</Label>
                      <Select
                        value={it.type}
                        onValueChange={(t) => setTransferItem(i, { type: t as SilverSource })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="MEN">رجالي</SelectItem>
                          <SelectItem value="WOMEN">حريمي</SelectItem>
                          <SelectItem value="KASR">كسر</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex-1 space-y-1">
                      <Label>الوزن (جم)</Label>
                      <Input
                        dir="ltr"
                        type="number"
                        min={0}
                        step="0.001"
                        value={it.weight}
                        onChange={(e) => setTransferItem(i, { weight: e.target.value })}
                        placeholder="مثال: 100"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setTransferItems((prev) => prev.filter((_, idx) => idx !== i))}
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
                    setTransferItems((prev) => [...prev, { type: 'MEN', weight: '' }])
                  }
                >
                  <Plus className="h-4 w-4" />
                  إضافة صنف
                </Button>
              </div>
              <Button type="submit" className="w-full" disabled={transferring}>
                {transferring && <Loader2 className="h-4 w-4 animate-spin" />}
                <ArrowLeftRight className="h-4 w-4" />
                تحويل الفضة
              </Button>
            </CardContent>
          </form>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4" />
            سجل الأرصدة
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {logLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : log.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">لا توجد حركات مسجلة بعد</p>
          ) : (
            log.map((l) => {
              const positive = l.deltaGrams >= 0
              return (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span
                      className={
                        positive
                          ? 'font-bold tabular-nums text-emerald-600'
                          : 'font-bold tabular-nums text-red-600'
                      }
                    >
                      {positive ? '+' : '−'}
                      {fmt3(Math.abs(l.deltaGrams))} جم
                    </span>
                    <Badge variant="outline">{SILVER_SOURCE_LABELS[l.type]}</Badge>
                    <Badge variant="secondary">{SILVER_LOG_REASON_LABELS[l.reason]}</Badge>
                    {l.note && (
                      <span className="max-w-[12rem] truncate text-xs text-muted-foreground">{l.note}</span>
                    )}
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(l.createdAt).toLocaleString('ar-EG')} · {l.user?.name ?? '—'}
                  </span>
                </div>
              )
            })
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        أنت تعمل كـ {user?.role === 'ADMIN' ? 'مدير (تصل لكل الفروع)' : `موظف بفرع ${branch.name}`} — التعديلات
        والتحويلات تُبث لحظياً لكل المستخدمين المتصلين.
      </p>
    </div>
  )
}