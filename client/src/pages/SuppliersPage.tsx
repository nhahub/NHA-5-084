import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Coins,
  FilePlus2,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Phone,
  Plus,
  ReceiptText,
  Trash2,
  Truck,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { getSocket } from '@/lib/socket'
import { Stagger, StaggerItem } from '@/components/motion'
import { useBranches } from '@/lib/useBranches'
import { useCatalog } from '@/lib/useCatalog'
import type {
  Branch,
  SilverSource,
  Supplier,
  SupplierInvoice,
  SupplierPaymentMethod,
  SystemType,
} from '@/lib/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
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

function fmt(n: number | null | undefined): string {
  const v = Number(n)
  if (!Number.isFinite(v)) return '٠'
  return (
    Math.round((v + Math.abs(v) * 1e-12) * 100) / 100
  ).toLocaleString('ar-EG', { maximumFractionDigits: 2 })
}

function fmt3(n: number | null | undefined): string {
  const v = Number(n)
  if (!Number.isFinite(v)) return '٠'
  return (
    Math.round((v + Math.abs(v) * 1e-12) * 1000) / 1000
  ).toLocaleString('ar-EG', { maximumFractionDigits: 3 })
}

const PAYMENT_LABELS: Record<SupplierPaymentMethod, string> = {
  EGP: 'جنيه مصري',
  USD: 'دولار',
  SILVER: 'فضة',
}

const SILVER_TYPE_LABELS: Record<string, string> = {
  MEN: 'رجالي',
  WOMEN: 'حريمي',
  KASR: 'كسر',
  SCRAP: 'كسر',
  BULLION: 'سبائك',
}

const apiSilverType = (t: SilverSource): 'MEN' | 'WOMEN' | 'SCRAP' | 'BULLION' =>
  t === 'KASR' ? 'SCRAP' : t

interface PaymentRow {
  method: SupplierPaymentMethod
  amount: string
  usdRate: string
  silverType: SilverSource
  silverPricePerGram: string
}

const emptyPayment = (): PaymentRow => ({
  method: 'EGP',
  amount: '',
  usdRate: '',
  silverType: 'KASR',
  silverPricePerGram: '',
})

function paymentEgpValue(p: PaymentRow): number {
  const amount = Number(p.amount)
  if (!amount || amount <= 0) return 0
  if (p.method === 'USD') return amount * (Number(p.usdRate) || 0)
  if (p.method === 'SILVER') return amount * (Number(p.silverPricePerGram) || 0)
  return amount
}

function PaymentRowEditor({
  value,
  onChange,
  onRemove,
}: {
  value: PaymentRow
  onChange: (v: PaymentRow) => void
  onRemove: () => void
}) {
  const egpValue = paymentEgpValue(value)
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
      <div className="flex items-start gap-2">
        <div className="flex-1 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>طريقة الدفع</Label>
              <Select
                value={value.method}
                onValueChange={(m) => onChange({ ...value, method: m as SupplierPaymentMethod })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EGP">جنيه مصري</SelectItem>
                  <SelectItem value="USD">دولار</SelectItem>
                  <SelectItem value="SILVER">فضة</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{value.method === 'SILVER' ? 'الوزن (جم)' : 'المبلغ'}</Label>
              <Input
                dir="ltr"
                type="number"
                min={0}
                step={value.method === 'SILVER' ? '0.001' : '0.01'}
                value={value.amount}
                onChange={(e) => onChange({ ...value, amount: e.target.value })}
                placeholder={value.method === 'SILVER' ? 'الوزن بالجرام' : 'المبلغ'}
              />
            </div>
          </div>
          {value.method === 'USD' && (
            <div className="space-y-1">
              <Label>سعر الدولار بالجنيه</Label>
              <Input
                dir="ltr"
                type="number"
                min={0}
                step="0.01"
                value={value.usdRate}
                onChange={(e) => onChange({ ...value, usdRate: e.target.value })}
                placeholder="سعر الدولار"
              />
            </div>
          )}
          {value.method === 'SILVER' && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>يُخصم من رصيد</Label>
                <Select
                  value={value.silverType}
                  onValueChange={(t) => onChange({ ...value, silverType: t as SilverSource })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="KASR">كسر</SelectItem>
                    <SelectItem value="MEN">رجالي</SelectItem>
                    <SelectItem value="WOMEN">حريمي</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>سعر جرام الفضة (اختياري)</Label>
                <Input
                  dir="ltr"
                  type="number"
                  min={0}
                  step="0.01"
                  value={value.silverPricePerGram}
                  onChange={(e) => onChange({ ...value, silverPricePerGram: e.target.value })}
                  placeholder="اختياري"
                />
              </div>
            </div>
          )}
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onRemove} className="mt-6 shrink-0">
          <X className="h-4 w-4" />
        </Button>
      </div>
      {egpValue > 0 && (
        <p className="text-xs text-muted-foreground">
          القيمة بالجنيه: <span className="font-semibold tabular-nums">{fmt(egpValue)}</span>
        </p>
      )}
    </div>
  )
}

function fmtDate(d: string): string {
  return new Date(d).toLocaleString('ar-EG', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// المتبقي بكل طريقة دفع — يظهر على كارت المورد وداخل الفاتورة
function RemainingChips({
  rem,
  className = '',
}: {
  rem?: Partial<Record<SupplierPaymentMethod, number>>
  className?: string
}) {
  const items: Array<{ label: string; value: string }> = []
  if (rem?.EGP && rem.EGP > 0.005) items.push({ label: 'ج.م', value: fmt(rem.EGP) })
  if (rem?.USD && rem.USD > 0.005) items.push({ label: '$', value: fmt(rem.USD) })
  if (rem?.SILVER && rem.SILVER > 0.005) items.push({ label: 'جم فضة', value: fmt3(rem.SILVER) })
  if (items.length === 0) return null
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {items.map((it) => (
        <span
          key={it.label}
          className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2.5 py-1 text-xs font-bold tabular-nums text-red-600"
        >
          {it.value} <span className="font-normal">{it.label}</span>
        </span>
      ))}
    </div>
  )
}

interface TermRow {
  method: SupplierPaymentMethod
  amount: string
}

const emptyTerm = (): TermRow => ({
  method: 'EGP',
  amount: '',
})

function TermRowEditor({
  value,
  onChange,
  onRemove,
}: {
  value: TermRow
  onChange: (v: TermRow) => void
  onRemove: () => void
}) {
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
      <div className="flex items-start gap-2">
        <div className="flex-1 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>طريقة الدفع</Label>
              <Select
                value={value.method}
                onValueChange={(m) => onChange({ ...value, method: m as SupplierPaymentMethod })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EGP">جنيه مصري</SelectItem>
                  <SelectItem value="USD">دولار</SelectItem>
                  <SelectItem value="SILVER">فضة</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{value.method === 'SILVER' ? 'الوزن (جم)' : 'المبلغ'}</Label>
              <Input
                dir="ltr"
                type="number"
                min={0}
                step={value.method === 'SILVER' ? '0.001' : '0.01'}
                value={value.amount}
                onChange={(e) => onChange({ ...value, amount: e.target.value })}
                placeholder={value.method === 'SILVER' ? 'الوزن بالجرام' : 'المبلغ'}
              />
            </div>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onRemove} className="mt-6 shrink-0">
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

function SupplierFormDialog({
  open,
  onOpenChange,
  supplier,
  branches,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  supplier: Supplier | null
  branches: Branch[]
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [branchId, setBranchId] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) {
      setName(supplier?.name ?? '')
      setPhone(supplier?.phone ?? '')
      setAddress(supplier?.address ?? '')
      setBranchId(supplier?.branchId ? String(supplier.branchId) : '')
    }
  }, [open, supplier])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setLoading(true)
    try {
      if (supplier) {
        await api.patch(`/suppliers/${supplier.id}`, { name: name.trim(), phone: phone.trim() || null, address: address.trim() || null, branchId: Number(branchId) })
        toast.success('تم تعديل المورد')
      } else {
        await api.post('/suppliers', { name: name.trim(), phone: phone.trim() || null, address: address.trim() || null, branchId: Number(branchId) })
        toast.success('تمت إضافة المورد')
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
            <DialogTitle>{supplier ? 'تعديل المورد' : 'إضافة مورد جديد'}</DialogTitle>
            <DialogDescription>اسم المورد مطلوب — الهاتف والعنوان اختياريان.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-1">
              <Label>اسم المورد</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: شركة النور للفضة" autoFocus />
            </div>
            <div className="space-y-1">
              <Label>رقم الهاتف (اختياري)</Label>
              <Input dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="مثال: 01000000000" />
            </div>
            <div className="space-y-1">
              <Label>العنوان (اختياري)</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="مثال: وسط البلد، القاهرة" />
            </div>
            <div className="space-y-1">
              <Label>الفرع</Label>
              <Select value={branchId} onValueChange={setBranchId} required>
                <SelectTrigger><SelectValue placeholder="اختر الفرع" /></SelectTrigger>
                <SelectContent>{branches.map((b) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading || !name.trim() || !branchId}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {supplier ? 'حفظ' : 'إضافة'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AddInvoiceDialog({
  open,
  onOpenChange,
  supplier,
  branches,
  types,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  supplier: Supplier | null
  branches: Branch[]
  types: SystemType[]
  onSaved: () => void
}) {
  const invoiceTypes = types.filter((type) => type.slug === 'men' || type.slug === 'women')
  const [branchId, setBranchId] = useState('')
  const [items, setItems] = useState<Array<{ systemTypeId: number; weight: string; ppg: string }>>([])
  const [terms, setTerms] = useState<TermRow[]>([])
  const [advanceEnabled, setAdvanceEnabled] = useState(false)
  const [advanceRow, setAdvanceRow] = useState<PaymentRow>(emptyPayment())
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) {
      setBranchId('')
      setItems(invoiceTypes.length ? [{ systemTypeId: invoiceTypes[0].id, weight: '', ppg: '' }] : [])
      setTerms([])
      setAdvanceEnabled(false)
      setAdvanceRow(emptyPayment())
      setNote('')
    }
  }, [open, types])

  const totalWeight = useMemo(() => items.reduce((acc, it) => acc + (Number(it.weight) || 0), 0), [items])

  function setItem(i: number, patch: Partial<(typeof items)[number]>) {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const validItems = items.filter((it) => it.systemTypeId > 0 && Number(it.weight) > 0)
    if (!branchId) {
      toast.error('اختر الفرع')
      return
    }
    if (validItems.length === 0) {
      toast.error('أضف منتجاً واحداً على الأقل بوزن صحيح')
      return
    }
    const termRows = terms.filter((t) => Number(t.amount) > 0)
    if (termRows.length === 0) {
      toast.error('أضف طريقة سداد واحدة على الأقل')
      return
    }
    const termMethods = new Set<string>()
    for (const t of termRows) {
      if (termMethods.has(t.method)) {
        toast.error('طريقة الدفع مكررة في تقسيم الدفعات')
        return
      }
      termMethods.add(t.method)
    }
    if (advanceEnabled) {
      const a = Number(advanceRow.amount)
      if (!a || a <= 0) {
        toast.error('أدخل قيمة المقدم')
        return
      }
      if (advanceRow.method === 'USD' && !(Number(advanceRow.usdRate) > 0)) {
        toast.error('أدخل سعر الدولار للمقدم')
        return
      }
      if (advanceRow.method === 'SILVER' && Number(advanceRow.silverPricePerGram) < 0) {
        toast.error('سعر جرام الفضة لا يمكن أن يكون سالبًا')
        return
      }
    }
    setLoading(true)
    try {
      await api.post(`/suppliers/${supplier?.id}/invoices`, {
        branchId: Number(branchId),
        items: validItems.map((it) => ({
          silverType: invoiceTypes.find((type) => type.id === it.systemTypeId)?.slug.toUpperCase(),
          weightGrams: Number(it.weight),
          pricePerGram: Number(it.ppg) > 0 ? Number(it.ppg) : 0,
        })),
        terms: termRows.map((t) => ({
          method: t.method,
          amount: Number(t.amount),
        })),
        advance:
          advanceEnabled && Number(advanceRow.amount) > 0
            ? {
                method: advanceRow.method,
                amount: Number(advanceRow.amount),
                silverType: advanceRow.method === 'SILVER' ? apiSilverType(advanceRow.silverType) : undefined,
                usdRate: advanceRow.method === 'USD' ? Number(advanceRow.usdRate) : undefined,
                silverPricePerGram:
                  advanceRow.method === 'SILVER' && Number(advanceRow.silverPricePerGram) > 0
                    ? Number(advanceRow.silverPricePerGram)
                    : undefined,
              }
            : null,
        note: note.trim() || null,
      })
      toast.success('تمت إضافة الفاتورة')
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر إضافة الفاتورة')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>فاتورة مورد — {supplier?.name}</DialogTitle>
            <DialogDescription>
              الفضة المستلمة تُضاف لرصيد الفرع (رجالي/حريمي حسب النوع) وتُسجّل في سجل الأرصدة.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-6 py-4">
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Package className="h-4 w-4 text-primary" />
                المنتجات
              </p>
              <div className="space-y-1">
                <Label>الفرع المستلم</Label>
                <Select value={branchId} onValueChange={setBranchId} required>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر الفرع" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                {items.map((it, i) => (
                  <div key={i} className="space-y-2 rounded-lg border bg-muted/30 p-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label>نوع الفضة</Label>
                        <Select
                          value={String(it.systemTypeId)}
                          onValueChange={(v) => setItem(i, { systemTypeId: Number(v) })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {invoiceTypes.map((t) => (
                              <SelectItem key={t.id} value={String(t.id)}>
                                {t.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label>الوزن (جم)</Label>
                        <Input
                          dir="ltr"
                          type="number"
                          min={0}
                          step="0.001"
                          value={it.weight}
                          onChange={(e) => setItem(i, { weight: e.target.value })}
                          placeholder="الوزن بالجرام"
                        />
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label>سعر الجرام (اختياري)</Label>
                        <Input
                          dir="ltr"
                          type="number"
                          min={0}
                          step="0.01"
                          value={it.ppg}
                          onChange={(e) => setItem(i, { ppg: e.target.value })}
                          placeholder="سعر الجرام"
                        />
                      </div>
                      <div className="flex items-end justify-between gap-2">
                        <p className="text-sm text-muted-foreground">
                          الوزن:{' '}
                          <span className="font-semibold tabular-nums">
                            {Number(it.weight) || 0} جم
                          </span>
                        </p>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== i))}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  className="w-full gap-2"
                  onClick={() =>
                    setItems((prev) => [...prev, { systemTypeId: invoiceTypes[0]?.id ?? 0, weight: '', ppg: '' }])
                  }
                >
                  <Plus className="h-4 w-4" />
                  إضافة منتج
                </Button>
              </div>
              <div className="rounded-lg border bg-primary/5 px-4 py-3">
                <p className="text-sm font-semibold text-primary">
                  إجمالي الوزن: {fmt(totalWeight)} <span className="text-xs">جرام</span>
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Coins className="h-4 w-4 text-primary" />
                طرق السداد (إجمالي الفاتورة)
              </p>
              <p className="text-xs text-muted-foreground">
                اكتب القيمة الكاملة لكل طريقة كما ستُسدد (فلوس / فضة / دولار). المقدم الذي تُدخله أدناه هو جزء من
                هذه القيمة ويُخصم تلقائيًا من المتبقي لكل طريقة — فلا تُقصّر القيم هنا بسبب المقدم.
              </p>
              {terms.map((t, i) => (
                <TermRowEditor
                  key={i}
                  value={t}
                  onChange={(v) => setTerms((prev) => prev.map((pp, idx) => (idx === i ? v : pp)))}
                  onRemove={() => setTerms((prev) => prev.filter((_, idx) => idx !== i))}
                />
              ))}
              <Button
                type="button"
                variant="outline"
                className="w-full gap-2"
                onClick={() => setTerms((prev) => [...prev, emptyTerm()])}
              >
                <Plus className="h-4 w-4" />
                إضافة طريقة سداد
              </Button>
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Coins className="h-4 w-4 text-primary" />
                المقدم
              </p>
              <p className="text-xs text-muted-foreground">
                مبلغ عاجل يُدفع للمورد الآن من ضمن إجمالي الفاتورة — الجنيه أو الدولار أو الفضة هنا تُخصم من
                المتبقي لطريقة السداد نفسها.
              </p>
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox
                  checked={advanceEnabled}
                  onCheckedChange={(v) => setAdvanceEnabled(Boolean(v))}
                />
                مقدم من الفاتورة
              </label>
              {advanceEnabled && (
                <PaymentRowEditor
                  value={advanceRow}
                  onChange={setAdvanceRow}
                  onRemove={() => setAdvanceEnabled(false)}
                />
              )}
            </div>

            <div className="space-y-1">
              <Label>ملاحظة (اختياري)</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة على الفاتورة" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              حفظ الفاتورة
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PaymentDialog({
  open,
  onOpenChange,
  invoice,
  onSaved,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  invoice: SupplierInvoice | null
  onSaved: () => void
}) {
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open) setPayments([])
  }, [open])

  const paid = payments.reduce((acc, p) => acc + paymentEgpValue(p), 0)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!invoice) return
    const rows = payments.filter((p) => Number(p.amount) > 0)
    if (rows.length === 0) {
      toast.error('أدخل دفعة واحدة على الأقل')
      return
    }
    const perMethod = invoice.remainingByMethod ?? {}
    const hasTerms = (invoice.terms?.length ?? 0) > 0
    if (hasTerms) {
      const used: Record<string, number> = {}
      for (const p of rows) {
        const amount = Number(p.amount)
        if (!amount || amount <= 0) continue
        const remaining = perMethod[p.method]
        if (remaining === undefined) {
          toast.error(`طريقة الدفع «${PAYMENT_LABELS[p.method]}» غير منصوص عليها في تقسيم الفاتورة`)
          return
        }
        used[p.method] = (used[p.method] ?? 0) + amount
        if (used[p.method] > remaining + 0.005) {
          toast.error(`الدفعة تتجاوز المتبقي لهذه الطريقة — المتبقي ${fmt(remaining)}`)
          return
        }
      }
    } else if (paid > invoice.remainingAmount) {
      toast.error(`المبلغ يتجاوز المتبقي (${fmt(invoice.remainingAmount)})`)
      return
    }
    setLoading(true)
    try {
      await api.post(`/suppliers/invoices/${invoice.id}/payments`, {
        payments: rows.map((p) => ({
          method: p.method,
          amount: Number(p.amount),
          silverType: p.method === 'SILVER' ? apiSilverType(p.silverType) : undefined,
          usdRate: p.method === 'USD' ? Number(p.usdRate) : undefined,
          silverPricePerGram:
            p.method === 'SILVER' && Number(p.silverPricePerGram) > 0
              ? Number(p.silverPricePerGram)
              : undefined,
        })),
      })
      toast.success('تمت إضافة الدفعة')
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر إضافة الدفعة')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>إضافة دفعة</DialogTitle>
            <DialogDescription className="space-y-2">
              {Object.keys(invoice?.remainingByMethod ?? {}).length > 0 && (
                <RemainingChips rem={invoice?.remainingByMethod} />
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4">
            {payments.map((p, i) => (
              <PaymentRowEditor
                key={i}
                value={p}
                onChange={(v) => setPayments((prev) => prev.map((pp, idx) => (idx === i ? v : pp)))}
                onRemove={() => setPayments((prev) => prev.filter((_, idx) => idx !== i))}
              />
            ))}
            <Button
              type="button"
              variant="outline"
              className="w-full gap-2"
              onClick={() => setPayments((prev) => [...prev, emptyPayment()])}
            >
              <Plus className="h-4 w-4" />
              إضافة طريقة دفع
            </Button>
            {paid > 0 && (
              <p className="text-xs text-muted-foreground">
                الدفعة بالجنيه: <span className="font-semibold tabular-nums">{fmt(paid)}</span>
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              إضافة الدفعة
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function InvoicesDialog({
  open,
  onOpenChange,
  supplierId,
  onChanged,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  supplierId: number | null
  onChanged: () => void
}) {
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const [payTarget, setPayTarget] = useState<SupplierInvoice | null>(null)

  const load = useCallback(async () => {
    if (!supplierId) return
    setLoading(true)
    try {
      const res = await api.get<{ items: SupplierInvoice[] }>(`/suppliers/${supplierId}/invoices`)
      setInvoices(res.items)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تحميل الفواتير')
    } finally {
      setLoading(false)
    }
  }, [supplierId])

  useEffect(() => {
    if (open) {
      setPayTarget(null)
      load()
    }
  }, [open, load])

  function afterSaved() {
    load()
    onChanged()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>فواتير المورد</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          {loading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <Skeleton key={i} className="h-32 w-full" />
              ))}
            </div>
          ) : invoices.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">لا توجد فواتير لهذا المورد</p>
          ) : (
            invoices.map((inv) => (
              <div key={inv.id} className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm">
                    <p className="font-semibold">
                      فاتورة #{inv.id} · {inv.branch?.name ?? '—'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(inv.createdAt).toLocaleString('ar-EG')} · {inv.user?.name ?? '—'}
                    </p>
                  </div>
                  {inv.fullyPaid ? (
                    <Badge className="bg-emerald-600">مدفوعة</Badge>
                  ) : (
                    <Badge variant="destructive">متبقي</Badge>
                  )}
                </div>

                {!inv.fullyPaid && Object.keys(inv.remainingByMethod ?? {}).length > 0 && (
                  <RemainingChips rem={inv.remainingByMethod} />
                )}

                {inv.terms.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-medium text-muted-foreground">تقسيم الدفعات:</span>
                    {inv.terms.map((t) => (
                      <span
                        key={t.id}
                        className="inline-flex items-center gap-1 rounded-full border bg-muted/40 px-2.5 py-1"
                      >
                        {PAYMENT_LABELS[t.method]}
                        <span className="font-semibold tabular-nums">{fmt3(t.amount)}</span>
                        <span className="text-muted-foreground">
                          {t.method === 'SILVER' ? 'جم فضة' : t.method === 'USD' ? '$' : 'ج.م'}
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                        <th className="px-3 py-2 text-start font-medium">النوع</th>
                        <th className="px-3 py-2 text-start font-medium">الوزن</th>
                        <th className="px-3 py-2 text-start font-medium">سعر الجرام</th>
                        <th className="px-3 py-2 text-start font-medium">القيمة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inv.items.map((it) => (
                        <tr key={it.id} className="border-b last:border-0">
                          <td className="px-3 py-2">{it.systemType?.name ?? (it.silverType ? SILVER_TYPE_LABELS[it.silverType] : '—')}</td>
                          <td className="px-3 py-2 tabular-nums">{fmt3(it.weightGrams)} جم</td>
                          <td className="px-3 py-2 tabular-nums">{fmt(it.pricePerGram)}</td>
                          <td className="px-3 py-2 tabular-nums font-medium">{fmt(it.price)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t bg-primary/5">
                        <td className="px-3 py-2 font-semibold" colSpan={2}>
                          إجمالي الوزن
                        </td>
                        <td className="px-3 py-2 font-bold tabular-nums" colSpan={2}>
                          {fmt3(inv.items.reduce((acc, it) => acc + Number(it.weightGrams), 0))} جم
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      سجل الدفعات ({inv.payments.length}) · المدفوع {fmt(inv.paidAmount)} ج.م
                      {inv.advanceAmount > 0 && <> · مقدم {fmt(inv.advanceAmount)} ج.م</>}
                    </p>
                    {inv.remainingByMethod && Object.keys(inv.remainingByMethod).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(inv.remainingByMethod).map(([method, rem]) => (
                          <span
                            key={method}
                            className="inline-flex items-center gap-1 rounded-full border bg-primary/5 px-2 py-0.5 text-[11px] font-semibold"
                          >
                            المتبقي {PAYMENT_LABELS[method as SupplierPaymentMethod] ?? method}:{' '}
                            {fmt3(rem ?? 0)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {inv.payments.length === 0 ? (
                    <p className="text-xs text-muted-foreground">لا توجد دفعات بعد</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {inv.payments.map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex flex-wrap items-center gap-1 rounded-full border bg-muted/40 px-2.5 py-1 text-xs"
                        >
                          {PAYMENT_LABELS[p.method]}
                          <span className="font-semibold tabular-nums">{fmt3(p.amount)}</span>
                          {p.method === 'USD' && (
                            <span className="text-muted-foreground">× {fmt(p.usdRate ?? 0)}</span>
                          )}
                          {p.method === 'SILVER' && (
                            <span className="text-muted-foreground">{SILVER_TYPE_LABELS[p.silverType ?? 'KASR']} × {fmt(p.silverPricePerGram ?? 0)}</span>
                          )}
                          <span className="text-muted-foreground">= {fmt(p.egpValue)} ج.م</span>
                          <span className="text-muted-foreground">· {fmtDate(p.createdAt)}</span>
                          <span className="text-muted-foreground">· {p.user?.name ?? '—'}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {!inv.fullyPaid && (
                  <Button variant="outline" size="sm" className="gap-2" onClick={() => setPayTarget(inv)}>
                    <Coins className="h-4 w-4" />
                    إضافة دفعة
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
        <PaymentDialog
          open={Boolean(payTarget)}
          onOpenChange={(v) => !v && setPayTarget(null)}
          invoice={payTarget}
          onSaved={afterSaved}
        />
      </DialogContent>
    </Dialog>
  )
}

function SupplierCard({
  supplier,
  onEdit,
  onDelete,
  onAddInvoice,
  onViewInvoices,
}: {
  supplier: Supplier
  onEdit: (s: Supplier) => void
  onDelete: (s: Supplier) => void
  onAddInvoice: (s: Supplier) => void
  onViewInvoices: (s: Supplier) => void
}) {
  const hasPayments =
    supplier.balance > 0.005 ||
    Object.values(supplier.remainingByMethod ?? {}).some((v) => (v ?? 0) > 0.005)
  const remaining = supplier.remainingByMethod ?? {}
  const egpRemaining = remaining.EGP ?? 0
  const usdRemaining = remaining.USD ?? 0
  const silverRemaining = remaining.SILVER ?? 0

  return (
    <Card className="flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
            <Truck className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-base font-semibold leading-tight">{supplier.name}</p>
            <div className="mt-0.5 space-y-0.5 text-xs text-muted-foreground">
              {supplier.phone && (
                <p className="flex items-center gap-1" dir="ltr">
                  <Phone className="h-3 w-3" /> {supplier.phone}
                </p>
              )}
              {supplier.address && (
                <p className="flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {supplier.address}
                </p>
              )}
              {!supplier.phone && !supplier.address && <p>—</p>}
            </div>
          </div>
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={() => onEdit(supplier)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => onDelete(supplier)}>
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex-1 space-y-2">
        {supplier.invoiceCount === 0 ? (
          <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2">
            <span className="text-sm font-medium">الحالة</span>
            <Badge variant="outline">ليس لديه فواتير</Badge>
          </div>
        ) : !hasPayments ? (
          <div className="flex items-center justify-between rounded-lg bg-emerald-500/10 px-3 py-2">
            <span className="text-sm font-medium">الحالة</span>
            <Badge className="bg-emerald-600">مدفوع بالكامل</Badge>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-lg bg-red-500/10 px-3 py-2">
            <span className="text-sm font-medium">مستحق له</span>
            <Badge variant="destructive">باقي له دفعات</Badge>
          </div>
        )}
        {hasPayments && (
          <div className="rounded-lg bg-muted/60 px-3 py-2">
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">مجموع الدفعات</p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="flex items-center gap-1">
                <span className="text-primary">ج.م</span>
                <span className="font-semibold tabular-nums">{fmt3(egpRemaining)}</span>
              </div>
              {usdRemaining > 0 && (
                <div className="flex items-center gap-1">
                  <span className="text-primary">$</span>
                  <span className="font-semibold tabular-nums">{fmt(usdRemaining)}</span>
                </div>
              )}
              <div className="flex items-center gap-1">
                <span className="text-primary">جم فضة</span>
                <span className="font-semibold tabular-nums">{fmt3(silverRemaining)}</span>
              </div>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2">
          <span className="text-sm font-medium">عدد الفواتير</span>
          <span className="text-sm font-semibold tabular-nums">{supplier.invoiceCount}</span>
        </div>
      </CardContent>
      <div className="flex flex-col gap-2 border-t p-4 pt-3">
        <Button className="w-full gap-2" onClick={() => onAddInvoice(supplier)}>
          <FilePlus2 className="h-4 w-4" />
          إضافة فاتورة
        </Button>
        <Button variant="outline" className="w-full gap-2" onClick={() => onViewInvoices(supplier)}>
          <ReceiptText className="h-4 w-4" />
          تفقد الفواتير
        </Button>
      </div>
    </Card>
  )
}

export default function SuppliersPage() {
  const { branches, loading: branchesLoading } = useBranches()
  const { types, loading: typesLoading } = useCatalog()
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [deleting, setDeleting] = useState<Supplier | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [invoiceFor, setInvoiceFor] = useState<Supplier | null>(null)
  const [invoicesFor, setInvoicesFor] = useState<Supplier | null>(null)

  const refresh = useCallback(async () => {
    try {
      const res = await api.get<{ items: Supplier[] }>('/suppliers')
      setSuppliers(res.items)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تحميل الموردين')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    const s = getSocket()
    s.on('suppliers:updated', refresh)
    return () => {
      s.off('suppliers:updated', refresh)
    }
  }, [refresh])

  async function confirmDelete() {
    if (!deleting) return
    setDeleteLoading(true)
    try {
      const res = await api.delete<{ soft: boolean }>(`/suppliers/${deleting.id}`)
      toast.success(res.soft ? 'تم إخفاء المورد (فواتيره محفوظة)' : 'تم حذف المورد')
      setDeleting(null)
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر الحذف')
    } finally {
      setDeleteLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Truck className="h-6 w-6" />
            الموردين
          </h1>
          <p className="text-sm text-muted-foreground">
            موردو الفضة الذين نتعامل معهم — فواتيرهم تزيد رصيد الفضة في الفرع، والدفع ممكن يكون مصري أو دولار أو فضة.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          إضافة مورد
        </Button>
      </div>

      {loading || branchesLoading || typesLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-60 w-full" />
          ))}
        </div>
      ) : suppliers.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <Truck className="h-10 w-10 text-muted-foreground" />
          <p className="font-medium">لا يوجد موردون بعد</p>
        </div>
      ) : (
        <Stagger className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {suppliers.map((s) => (
            <StaggerItem key={s.id}>
              <SupplierCard
                supplier={s}
                onEdit={setEditing}
                onDelete={setDeleting}
                onAddInvoice={setInvoiceFor}
                onViewInvoices={setInvoicesFor}
              />
            </StaggerItem>
          ))}
        </Stagger>
      )}

      <SupplierFormDialog open={createOpen} onOpenChange={setCreateOpen} supplier={null} branches={branches} onSaved={refresh} />
      <SupplierFormDialog open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)} supplier={editing} branches={branches} onSaved={refresh} />

      <Dialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>حذف المورد</DialogTitle>
            <DialogDescription>
              {deleting?.invoiceCount ? (
                <>
                  «{deleting.name}» له {deleting.invoiceCount} فاتورة — سيُخفى من القائمة وتبقى فواتيره
                  محفوظة في السجل.
                </>
              ) : (
                <>سيتم حذف «{deleting?.name}» نهائياً.</>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleteLoading} onClick={() => setDeleting(null)}>
              إلغاء
            </Button>
            <Button variant="destructive" disabled={deleteLoading} onClick={confirmDelete}>
              {deleteLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              {deleting?.invoiceCount ? 'إخفاء' : 'حذف نهائي'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AddInvoiceDialog
        open={Boolean(invoiceFor)}
        onOpenChange={(v) => !v && setInvoiceFor(null)}
        supplier={invoiceFor}
        branches={branches}
        types={types}
        onSaved={refresh}
      />

      <InvoicesDialog
        open={Boolean(invoicesFor)}
        onOpenChange={(v) => !v && setInvoicesFor(null)}
        supplierId={invoicesFor?.id ?? null}
        onChanged={refresh}
      />
    </div>
  )
}