import { useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/sales/Modal";
import { StatusBadge } from "@/components/sales/StatusBadge";
import { PaymentChips } from "@/components/sales/PaymentChips";
import { CARATS, btn, inputCls, labelCls } from "@/constants/sales";
import { fmt, num, round2, valid } from "@/utils/sales";
import type { EditRow } from "@/types/sales";
import { api } from "@/lib/api";
import type { Category, PaymentMethod, Sale } from "@/lib/types";

function SaleEditModal({
  sale,
  branchId,
  categories,
  workshopCategories,
  onClose,
  onSaved,
}: {
  sale: Sale | null;
  branchId: number;
  categories: Category[];
  workshopCategories: Category[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const allCats = useMemo(() => {
    const set = new Map<number, Category>();
    for (const c of categories) set.set(c.id, c);
    for (const c of workshopCategories) set.set(c.id, c);
    if (sale) {
      for (const it of sale.items) {
        if (!set.has(it.categoryId)) {
          set.set(it.categoryId, {
            id: it.categoryId,
            name: it.category.name,
            slug: it.category.name,
            categoryType: it.category.categoryType,
            soldByWeight: it.category.soldByWeight,
            typeId: null,
            type: null,
          });
        }
      }
    }
    return [...set.values()];
  }, [categories, workshopCategories, sale]);

  const [rows, setRows] = useState<EditRow[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([
    "CASH",
  ]);
  const [note, setNote] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [reservationNote, setReservationNote] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [editReason, setEditReason] = useState("");

  useEffect(() => {
    if (!sale) return;
    setRows(
      sale.items.map((it, i) => ({
        key: `${it.id}-${i}`,
        id: it.id,
        categoryId: String(it.categoryId),
        itemType: it.itemType ?? "",
        carat: it.carat ?? "",
        weight:
          it.originalGrams && it.originalGrams > 0
            ? String(it.originalGrams)
            : it.weightGrams > 0
              ? String(it.weightGrams)
              : "",
        ppg: it.pricePerGram > 0 ? String(it.pricePerGram) : "",
        price: String(it.price),
        workshopShare:
          it.workshopShare != null && it.workshopShare > 0
            ? String(it.workshopShare)
            : "",
      })),
    );
    setPaymentMethods([...sale.paymentMethods]);
    setNote(sale.note ?? "");
    setCustomerName(sale.customerName ?? "");
    setCustomerPhone(sale.customerPhone ?? "");
    setReservationNote(sale.reservationNote ?? "");
    setEditReason(sale.editReason ?? "");
    setPaidAmount(sale.status === "RESERVED" ? String(sale.paidAmount) : "");
  }, [sale]);

  const isReserved = sale?.status === "RESERVED";

  const catOf = (r: EditRow) =>
    allCats.find((c) => c.id === Number(r.categoryId));

  const rowTotal = (r: EditRow): number => {
    const cat = catOf(r);
    if (cat?.categoryType === "ITEM" && cat.soldByWeight) {
      const w = num(r.weight);
      const p = num(r.ppg);
      const t = num(r.price);
      if (valid(w) && valid(p)) return round2(w * p);
      return valid(t) ? round2(t) : 0;
    }
    const t = num(r.price);
    return valid(t) ? round2(t) : 0;
  };

  const total = round2(rows.reduce((s, r) => s + rowTotal(r), 0));

  const setRow = (key: string, field: keyof EditRow, value: string) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );

  const removeRow = (key: string) =>
    setRows((prev) => prev.filter((r) => r.key !== key));

  const addRow = () =>
    setRows((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}-${prev.length}`,
        categoryId: "",
        itemType: "",
        carat: "",
        weight: "",
        ppg: "",
        price: "",
        workshopShare: "",
      },
    ]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sale) return;
    for (const r of rows) {
      const cat = catOf(r);
      if (!cat) {
        toast.error("اختر صنفاً لكل عنصر");
        return;
      }
      if (cat.categoryType === "ITEM" && cat.soldByWeight) {
        if (!valid(num(r.weight))) {
          toast.error(`أدخل الوزن لعنصر «${cat.name}»`);
          return;
        }
        if (!valid(num(r.ppg))) {
          toast.error(`أدخل سعر الجرام لعنصر «${cat.name}»`);
          return;
        }
      }
      if (!valid(rowTotal(r))) {
        toast.error(`أدخل السعر لعنصر «${cat.name}»`);
        return;
      }
      if (cat.categoryType === "WORKSHOP" && !valid(num(r.workshopShare))) {
        toast.error(`أدخل نصيب الورشة لعنصر «${cat.name}»`);
        return;
      }
    }
    if (!paymentMethods.length) {
      toast.error("اختر طريقة دفع واحدة على الأقل");
      return;
    }
    let paid: number | undefined;
    if (isReserved) {
      paid = Number(paidAmount) || 0;
      if (paid >= total) {
        toast.error("المبلغ المدفوع يجب أن يكون أقل من إجمالي البيعة");
        return;
      }
    }
    setSaving(true);
    try {
      await api.patch<{ sale: Sale }>(
        `/branches/${branchId}/sales/${sale.id}`,
        {
          note: note.trim() || null,
          paidAmount: paid,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          reservationNote: isReserved ? reservationNote.trim() || null : null,
          editReason: editReason.trim() || null,
          paymentMethods,
          items: rows.map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            categoryId: Number(r.categoryId) || undefined,
            itemType: r.itemType || null,
            carat: r.carat ? Number(r.carat) : null,
            originalGrams: Number(r.weight) || 0,
            weightGrams: Number(r.weight) || 0,
            pricePerGram: Number(r.ppg) || 0,
            price: rowTotal(r),
            workshopShare: Number(r.workshopShare) || 0,
          })),
        },
      );
      toast.success(`تم تعديل البيعة #${sale.id}`);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تعديل البيعة");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={Boolean(sale)} onClose={() => !saving && onClose()}>
      {sale && (
        <form onSubmit={submit}>
          <div className="flex items-center justify-between pb-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Pencil className="h-5 w-5 text-amber-600" />
              تعديل بيعة #{sale.id}
            </h2>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className={btn.icon}
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="flex flex-wrap items-center gap-2 pb-3 text-sm text-muted-foreground">
            الحالة: <StatusBadge status={sale.status} />
            صحّح الأصناف أو الأسعار أو بيانات العميل وسيظهر في السجل أن البيعة
            «معدلة».
          </p>

          <div className="space-y-3">
            {rows.map((r) => {
              const cat = catOf(r);
              const isWeight = cat?.categoryType === "ITEM" && cat.soldByWeight;
              const showSilverType = cat?.categoryType === "ITEM";
              return (
                <div key={r.key} className="rounded-xl border bg-muted/30 p-3">
                  <div className="flex items-center gap-2">
                    <select
                      value={r.categoryId}
                      onChange={(e) =>
                        setRow(r.key, "categoryId", e.target.value)
                      }
                      className={`${inputCls} h-10 flex-1 text-sm`}
                    >
                      <option value="" disabled>
                        اختر الصنف
                      </option>
                      {allCats.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name}{" "}
                          {c.categoryType === "WORKSHOP" ? "(ورشة)" : ""}
                        </option>
                      ))}
                    </select>
                    {showSilverType && (
                      <select
                        value={r.itemType}
                        onChange={(e) =>
                          setRow(r.key, "itemType", e.target.value)
                        }
                        className={`${inputCls} h-10 w-28 shrink-0 text-sm`}
                      >
                        <option value="">النوع</option>
                        <option value="MEN">رجالي</option>
                        <option value="WOMEN">حريمي</option>
                        <option value="SCRAP">كسر</option>
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => removeRow(r.key)}
                      className={btn.icon}
                      aria-label="حذف العنصر"
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {isWeight && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.001"
                        placeholder="وزن"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.weight}
                        onChange={(e) =>
                          setRow(r.key, "weight", e.target.value)
                        }
                      />
                    )}
                    {isWeight && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="سعر الجرام"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.ppg}
                        onChange={(e) => setRow(r.key, "ppg", e.target.value)}
                      />
                    )}
                    {isWeight && (
                      <select
                        value={r.carat}
                        onChange={(e) => setRow(r.key, "carat", e.target.value)}
                        className={`${inputCls} h-10 text-sm`}
                      >
                        <option value="">عيار</option>
                        {CARATS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      dir="ltr"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      placeholder="السعر"
                      className={`${inputCls} h-10 text-sm`}
                      value={r.price}
                      onChange={(e) => setRow(r.key, "price", e.target.value)}
                    />
                    {cat?.categoryType === "WORKSHOP" && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="نصيب الورشة"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.workshopShare}
                        onChange={(e) =>
                          setRow(r.key, "workshopShare", e.target.value)
                        }
                      />
                    )}
                  </div>
                  <p
                    dir="ltr"
                    className="mt-1.5 text-end text-xs font-semibold tabular-nums text-muted-foreground"
                  >
                    {fmt(rowTotal(r))} جنيه
                  </p>
                </div>
              );
            })}
            <button
              type="button"
              onClick={addRow}
              className={`${btn.outline} w-full`}
            >
              <Plus className="h-4 w-4" />
              إضافة عنصر
            </button>
          </div>

          <div className="mt-3 space-y-1.5">
            <label className={labelCls}>سبب التعديل (اختياري)</label>
            <input
              className={inputCls}
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="مثال: تصحيح الوزن أو السعر"
              maxLength={255}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <label className={labelCls}>اسم العميل</label>
              <input
                className={inputCls}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="مثال: أحمد"
              />
            </div>
            <div className="space-y-1.5">
              <label className={labelCls}>هاتف العميل</label>
              <input
                dir="ltr"
                className={inputCls}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </div>
          </div>

          {isReserved && (
            <div className="mt-3 space-y-1.5">
              <label className={labelCls} htmlFor="edit-paid">
                المبلغ المدفوع — المتبقي يُسدَّد عند الاستلام
              </label>
              <input
                id="edit-paid"
                dir="ltr"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className={inputCls}
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
              />
            </div>
          )}
          {isReserved && (
            <div className="mt-3 space-y-1.5">
              <label className={labelCls} htmlFor="edit-res-note">
                ملاحظة الحجز
              </label>
              <input
                id="edit-res-note"
                className={inputCls}
                value={reservationNote}
                onChange={(e) => setReservationNote(e.target.value)}
                placeholder="مثال: حجز حتى الجمعة"
              />
            </div>
          )}

          <div className="mt-3 space-y-2">
            <label className={labelCls}>طريقة الدفع</label>
            <PaymentChips value={paymentMethods} onChange={setPaymentMethods} />
          </div>
          <div className="mt-3 space-y-1.5">
            <label className={labelCls} htmlFor="edit-note">
              ملاحظات
            </label>
            <input
              id="edit-note"
              className={inputCls}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظات إضافية"
            />
          </div>

          <hr className="my-4 border-border" />
          <div className="flex items-center justify-between">
            <span className="font-semibold">الإجمالي بعد التعديل</span>
            <span dir="ltr" className="text-2xl font-bold tabular-nums">
              {fmt(total)} جنيه
            </span>
          </div>
          {isReserved && (
            <div className="mt-2 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
              <span className="text-amber-700 dark:text-amber-400">
                المتبقي بعد الدفع
              </span>
              <b
                dir="ltr"
                className="tabular-nums text-amber-700 dark:text-amber-400"
              >
                {fmt(round2(total - (Number(paidAmount) || 0)))} جنيه
              </b>
            </div>
          )}
          <div className="mt-5 grid gap-2">
            <button
              type="submit"
              disabled={saving}
              className={`${btn.primary} w-full`}
            >
              {saving ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Pencil className="h-5 w-5" />
              )}
              {saving ? "جارٍ الحفظ..." : "حفظ التعديل"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className={`${btn.outline} w-full`}
            >
              إلغاء
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export { SaleEditModal };
