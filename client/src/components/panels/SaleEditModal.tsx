import { useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/sales/Modal";
import { StatusBadge } from "@/components/sales/StatusBadge";
import { PaymentChips } from "@/components/sales/PaymentChips";
import {
  CARATS,
  TYPE_OPTIONS,
  TYPE_SLUG,
  btn,
  inputCls,
  labelCls,
} from "@/constants/sales";
import { fmt, num, round2, valid } from "@/utils/sales";
import type { EditRow, TypeKey } from "@/types/sales";
import { api } from "@/lib/api";
import type {
  BullionStockItem,
  Category,
  PaymentMethod,
  Sale,
} from "@/lib/types";

const emptyRow = (key: string): EditRow => ({
  key,
  categoryId: "",
  typeKey: "men",
  itemType: "",
  carat: "",
  weight: "",
  ppg: "",
  costPrice: "",
  price: "",
  workshopShare: "",
  bullionTypeId: "",
  weightPerBullion: "",
  bullionCount: "",
});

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
  const [bullionStock, setBullionStock] = useState<BullionStockItem[]>([]);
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
    const findCat = (id: number) =>
      categories.find((c) => c.id === id) ??
      workshopCategories.find((c) => c.id === id) ??
      null;
    const typeKeyOf = (it: Sale["items"][number]): TypeKey => {
      if (it.itemType === "BULLION" || it.category.categoryType === "BULLION")
        return "bullion";
      if (it.category.categoryType === "WORKSHOP") return "workshop";
      if (it.itemType === "WOMEN") return "women";
      if (it.itemType === "MEN") return "men";
      return findCat(it.categoryId)?.type?.slug === "women" ? "women" : "men";
    };
    setRows(
      sale.items.map((it, i) => ({
        key: `${it.id}-${i}`,
        id: it.id,
        typeKey: typeKeyOf(it),
        categoryId: String(it.categoryId ?? ""),
        itemType: it.itemType ?? "",
        carat: it.carat ?? "",
        weight:
          it.originalGrams && it.originalGrams > 0
            ? String(it.originalGrams)
            : it.weightGrams > 0
              ? String(it.weightGrams)
              : "",
        ppg: it.pricePerGram > 0 ? String(it.pricePerGram) : "",
        costPrice:
          it.category.soldByWeight === false && it.cost > 0
            ? String(it.cost)
            : "",
        price: String(it.price),
        workshopShare:
          it.workshopShare != null && it.workshopShare > 0
            ? String(it.workshopShare)
            : "",
        bullionTypeId:
          it.bullionTypeId != null ? String(it.bullionTypeId) : "",
        weightPerBullion:
          it.weightPerBullion != null ? String(it.weightPerBullion) : "",
        bullionCount: it.bullionCount != null ? String(it.bullionCount) : "",
      })),
    );
    setPaymentMethods([...sale.paymentMethods]);
    setNote(sale.note ?? "");
    setCustomerName(sale.customerName ?? "");
    setCustomerPhone(sale.customerPhone ?? "");
    setReservationNote(sale.reservationNote ?? "");
    setEditReason(sale.editReason ?? "");
    setPaidAmount(sale.status === "RESERVED" ? String(sale.paidAmount) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sale]);

  useEffect(() => {
    if (!sale) return;
    let cancelled = false;
    api
      .get<{ items: BullionStockItem[] }>(`/branches/${branchId}/bullions`)
      .then((res) => {
        if (!cancelled) setBullionStock(res.items);
      })
      .catch(() => {
        if (!cancelled) setBullionStock([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sale, branchId]);

  const isReserved = sale?.status === "RESERVED";

  const catOf = (r: EditRow) =>
    allCats.find((c) => c.id === Number(r.categoryId));

  const isBullionRow = (r: EditRow) => r.typeKey === "bullion";

  const isWeightedRow = (r: EditRow) => {
    if (r.typeKey !== "men" && r.typeKey !== "women") return false;
    const cat = catOf(r);
    return cat ? cat.soldByWeight !== false : true;
  };

  const isPieceRow = (r: EditRow) => {
    if (r.typeKey !== "men" && r.typeKey !== "women") return false;
    const cat = catOf(r);
    return cat ? cat.soldByWeight === false : false;
  };

  const catsForType = (tk: TypeKey) => {
    if (tk === "workshop")
      return allCats.filter((c) => c.categoryType === "WORKSHOP");
    if (tk === "bullion") return [];
    const slug = TYPE_SLUG[tk];
    return allCats.filter(
      (c) =>
        c.categoryType === "ITEM" && (!c.type?.slug || c.type?.slug === slug),
    );
  };

  // القيمة المحسوبة تلقائيًا (تظهر كاقتراح فقط — الإجمالي المُدخل يدويًا هو المرجع)
  const rowAuto = (r: EditRow): number => {
    if (isBullionRow(r)) {
      const c = num(r.bullionCount);
      const wpb = num(r.weightPerBullion);
      const p = num(r.ppg);
      if (valid(c) && valid(wpb) && valid(p)) return round2(c * wpb * p);
      return 0;
    }
    if (isWeightedRow(r)) {
      const w = num(r.weight);
      const p = num(r.ppg);
      if (valid(w) && valid(p)) return round2(w * p);
      return 0;
    }
    return 0;
  };

  // الإجمالي المعتمد: المُدخل يدويًا إن وُجد، وإلا القيمة المحسوبة
  const rowTotal = (r: EditRow): number => {
    const t = num(r.price);
    if (valid(t)) return round2(t);
    return rowAuto(r);
  };

  const total = round2(rows.reduce((s, r) => s + rowTotal(r), 0));

  const bullionOptions = useMemo(() => {
    const list = [...bullionStock];
    for (const r of rows) {
      if (r.typeKey !== "bullion") continue;
      const bt = Number(r.bullionTypeId);
      const w = Number(r.weightPerBullion);
      if (!bt || !(w > 0)) continue;
      if (
        !list.some((s) => s.bullionTypeId === bt && s.weightPerBullion === w)
      ) {
        list.push({
          id: -1,
          bullionTypeId: bt,
          bullionTypeName: null,
          weightPerBullion: w,
          count: 0,
          totalWeight: 0,
          refinedGrams: 0,
        });
      }
    }
    return list;
  }, [bullionStock, rows]);

  const setRow = (key: string, patch: Partial<EditRow>) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );

  const changeType = (r: EditRow, tk: TypeKey) =>
    setRow(r.key, {
      typeKey: tk,
      categoryId: "",
      carat: "",
      weight: "",
      ppg: "",
      costPrice: "",
      price: "",
      workshopShare: "",
      bullionTypeId: "",
      weightPerBullion: "",
      bullionCount: "",
    });

  const removeRow = (key: string) =>
    setRows((prev) => prev.filter((r) => r.key !== key));

  const addRow = () =>
    setRows((prev) => [...prev, emptyRow(`new-${Date.now()}-${prev.length}`)]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sale) return;
    for (const r of rows) {
      if (isBullionRow(r)) {
        if (!Number(r.bullionTypeId) || !valid(num(r.weightPerBullion))) {
          toast.error("اختر سبيكة من المخزون");
          return;
        }
        if (!valid(num(r.bullionCount))) {
          toast.error("أدخل عدد السبائك");
          return;
        }
        if (!valid(num(r.ppg))) {
          toast.error("أدخل سعر الجرام للسبيكة");
          return;
        }
      } else {
        const cat = catOf(r);
        if (!cat) {
          toast.error("اختر صنفاً لكل عنصر");
          return;
        }
        if (isWeightedRow(r)) {
          if (!valid(num(r.weight))) {
            toast.error(`أدخل الوزن لعنصر «${cat.name}»`);
            return;
          }
          if (!valid(num(r.ppg))) {
            toast.error(`أدخل سعر الجرام لعنصر «${cat.name}»`);
            return;
          }
        }
        if (isPieceRow(r) && !(Number(r.costPrice) >= 0)) {
          toast.error(`أدخل تكلفة القطعة لعنصر «${cat.name}»`);
          return;
        }
        if (r.typeKey === "workshop") {
          // نصيب الورشة يجوز أن يكون صفرًا — نرفض فقط السالب أو الأكبر من الإجمالي
          const share = r.workshopShare.trim() === "" ? 0 : num(r.workshopShare);
          if (Number.isNaN(share) || share < 0) {
            toast.error(`نصيب الورشة غير صالح لعنصر «${cat.name}»`);
            return;
          }
          if (share > rowTotal(r)) {
            toast.error(`نصيب الورشة أكبر من سعر العمل «${cat.name}»`);
            return;
          }
        }
      }
      if (!valid(rowTotal(r))) {
        toast.error("أدخل السعر الإجمالي لكل عنصر");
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
          items: rows.map((r) => {
            if (isBullionRow(r)) {
              return {
                ...(r.id ? { id: r.id } : {}),
                categoryId: Number(r.categoryId) || undefined,
                itemType: "BULLION" as const,
                quantity: Math.max(1, Math.trunc(Number(r.bullionCount) || 1)),
                bullion: {
                  bullionTypeId: Number(r.bullionTypeId),
                  weightPerBullion: Number(r.weightPerBullion),
                },
                pricePerGram: Number(r.ppg) || 0,
                price: rowTotal(r),
              };
            }
            const weighted = isWeightedRow(r);
            const piece = isPieceRow(r);
            return {
              ...(r.id ? { id: r.id } : {}),
              categoryId: Number(r.categoryId) || undefined,
              itemType: weighted
                ? r.typeKey === "women"
                  ? "WOMEN"
                  : "MEN"
                : null,
              carat: weighted && r.carat ? Number(r.carat) : null,
              weightGrams: weighted ? Number(r.weight) || 0 : 0,
              originalGrams: weighted ? Number(r.weight) || 0 : 0,
              pricePerGram: weighted ? Number(r.ppg) || 0 : 0,
              price: rowTotal(r),
              ...(piece ? { costPrice: Number(r.costPrice) || 0 } : {}),
              workshopShare:
                r.typeKey === "workshop"
                  ? Number(r.workshopShare) || 0
                  : undefined,
            };
          }),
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
    <Modal open={Boolean(sale)} size="lg" onClose={() => !saving && onClose()}>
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
            «معدلة». يمكنك كتابة السعر الإجمالي يدويًا كما اتفقت مع العميل.
          </p>

          <div className="space-y-3">
            {rows.map((r) => {
              const weighted = isWeightedRow(r);
              const isWorkshop = r.typeKey === "workshop";
              const isPiece = isPieceRow(r);
              const auto = rowAuto(r);
              const cats = catsForType(r.typeKey);
              return (
                <div key={r.key} className="rounded-xl border bg-muted/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={r.typeKey}
                      onChange={(e) =>
                        changeType(r, e.target.value as TypeKey)
                      }
                      className={`${inputCls} h-10 w-28 shrink-0 text-sm`}
                    >
                      {TYPE_OPTIONS.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    {!isBullionRow(r) ? (
                      <select
                        value={r.categoryId}
                        onChange={(e) =>
                          setRow(r.key, { categoryId: e.target.value })
                        }
                        className={`${inputCls} h-10 min-w-40 flex-1 text-sm`}
                      >
                        <option value="" disabled>
                          اختر الصنف
                        </option>
                        {cats.map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        value={
                          r.bullionTypeId
                            ? `${r.bullionTypeId}|${r.weightPerBullion}`
                            : ""
                        }
                        onChange={(e) => {
                          const [bt, w] = e.target.value.split("|");
                          setRow(r.key, {
                            bullionTypeId: bt ?? "",
                            weightPerBullion: w ?? "",
                          });
                        }}
                        className={`${inputCls} h-10 min-w-40 flex-1 text-sm`}
                      >
                        <option value="" disabled>
                          {bullionOptions.length === 0
                            ? "لا توجد سبائك في مخزون الفرع"
                            : "اختر السبيكة"}
                        </option>
                        {bullionOptions.map((s) => (
                          <option
                            key={`${s.bullionTypeId}|${s.weightPerBullion}`}
                            value={`${s.bullionTypeId}|${s.weightPerBullion}`}
                          >
                            {s.bullionTypeName ?? "سبائك"} —{" "}
                            {fmt(s.weightPerBullion)} جم (متوفر {s.count})
                          </option>
                        ))}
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

                  {isBullionRow(r) && (
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      المحيّف من الرصيد = العدد × وزن السبيكة × 999 ÷ 925
                    </p>
                  )}

                  <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
                    {isBullionRow(r) && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={1}
                        placeholder="العدد"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.bullionCount}
                        onChange={(e) =>
                          setRow(r.key, { bullionCount: e.target.value })
                        }
                      />
                    )}
                    {weighted && (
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
                          setRow(r.key, { weight: e.target.value })
                        }
                      />
                    )}
                    {(weighted || isBullionRow(r)) && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="سعر الجرام"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.ppg}
                        onChange={(e) => setRow(r.key, { ppg: e.target.value })}
                      />
                    )}
                    {weighted && (
                      <select
                        value={r.carat}
                        onChange={(e) =>
                          setRow(r.key, { carat: e.target.value })
                        }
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
                      placeholder={
                        auto > 0 ? `${fmt(auto)} · تلقائي` : "السعر الإجمالي"
                      }
                      className={`${inputCls} h-10 text-sm`}
                      value={r.price}
                      onChange={(e) => setRow(r.key, { price: e.target.value })}
                    />
                    {isPiece && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="تكلفة القطعة"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.costPrice}
                        onChange={(e) =>
                          setRow(r.key, { costPrice: e.target.value })
                        }
                      />
                    )}
                    {isWorkshop && (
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
                          setRow(r.key, { workshopShare: e.target.value })
                        }
                      />
                    )}
                  </div>

                  <p
                    dir="ltr"
                    className="mt-1.5 flex items-center justify-end gap-1.5 text-end text-xs font-semibold tabular-nums text-muted-foreground"
                  >
                    {auto > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                        <Sparkles className="h-2.5 w-2.5" />
                        الحساب {fmt(auto)}
                      </span>
                    )}
                    {fmt(rowTotal(r))} جنيه
                    {isPiece && r.costPrice.trim() !== ""
                      ? ` · ربح ${fmt(
                          round2(
                            (Number(r.price) || 0) -
                              (Number(r.costPrice) || 0),
                          ),
                        )}`
                      : ""}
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
