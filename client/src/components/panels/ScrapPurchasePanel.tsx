import React, { useCallback, useEffect, useState } from "react";
import { Coins, History, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useCatalog } from "@/lib/useCatalog";
import { getSocket } from "@/lib/socket";
import type {
  PaymentMethod,
  PagedScrapPurchases,
  ScrapPurchase,
} from "@/lib/types";
import { PaymentChips, PaymentBadges } from "@/components/sales/PaymentChips";
import { badge, btn, cardCls, inputCls, labelCls, SCRAP_CARATS } from "@/constants/sales";
import { fmt, num, refine, round2, round3, splitPayments, valid } from "@/utils/sales";
import type { ScrapRow } from "@/types/sales";

export function ScrapPurchasePanel({ branchId }: { branchId: number }) {
  const { categories } = useCatalog();
  const [mode, setMode] = useState<"quick" | "detailed">("quick");

  const [quickWeight, setQuickWeight] = useState("");
  const [quickCarat, setQuickCarat] = useState("925");
  const [quickCateg, setQuickCateg] = useState("");
  const [quickPpg, setQuickPpg] = useState("");
  const [totalPaid, setTotalPaid] = useState("");
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([
    "CASH",
  ]);
  const [note, setNote] = useState("");

  const [rows, setRows] = useState<ScrapRow[]>([
    { key: "r1", name: "", weight: "", carat: "925", categoryId: "", ppg: "" },
  ]);
  const [saving, setSaving] = useState(false);

  const [purchases, setPurchases] = useState<ScrapPurchase[]>([]);
  const [histPage, setHistPage] = useState(1);
  const [histTotal, setHistTotal] = useState(0);
  const [histLoading, setHistLoading] = useState(false);
  const pageSize = 8;

  const load = useCallback(
    async (page = histPage) => {
      setHistLoading(true);
      try {
        const q = new URLSearchParams({
          page: String(page),
          limit: String(pageSize),
        });
        const data = await api.get<PagedScrapPurchases>(
          `/branches/${branchId}/scrap-purchases?${q.toString()}`,
        );
        setPurchases(data.items);
        setHistTotal(data.pagination.total);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "تعذر جلب مشتريات الكسر",
        );
      } finally {
        setHistLoading(false);
      }
    },
    [branchId, histPage],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const s = getSocket();
    const onCreated = () => load();
    s.on("scrap:created", onCreated);
    return () => {
      s.off("scrap:created", onCreated);
    };
  }, [load]);

  const qw = num(quickWeight);
  const qc = num(quickCarat);
  const qg = num(quickPpg);
  const quickRefined = valid(qw) && valid(qc) ? refine(qw, qc) : null;
  // السعر يُحسب على الوزن بعد التحييف
  const quickPrice =
    quickRefined != null && valid(qg) ? round2(quickRefined * qg) : 0;
  const autoTotal = quickPrice;
  const quickNeedsRefine = valid(qc) && Math.abs(qc - 925) >= 1e-9;

  const rowRefined = (r: ScrapRow) => {
    const rw = num(r.weight);
    const rc = num(r.carat);
    return valid(rw) && valid(rc) ? refine(rw, rc) : null;
  };
  const sumRaw = rows.reduce(
    (s, r) => (valid(num(r.weight)) ? s + num(r.weight) : s),
    0,
  );
  const sumRefined = rows.reduce((s, r) => s + (rowRefined(r) ?? 0), 0);
  // سعر كل قطعة = سعر الجرام × الوزن بعد التحييف
  const rowPrice = (r: ScrapRow) => {
    const rf = rowRefined(r);
    const p = num(r.ppg);
    return rf != null && valid(p) ? round2(rf * p) : 0;
  };
  const sumSuggested = rows.reduce((s, r) => s + rowPrice(r), 0);

  const setRow = (key: string, field: keyof ScrapRow, value: string) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );
  const addRow = () =>
    setRows((prev) => [
      ...prev,
      { key: `r${Date.now()}`, name: "", weight: "", carat: "925", categoryId: "", ppg: "" },
    ]);
  const removeRow = (key: string) =>
    setRows((prev) => prev.filter((r) => r.key !== key));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    let items: {
      name: string | null;
      rawWeightGrams: number;
      carat: number;
      categoryId?: number | null;
      pricePerGram: number;
      price: number;
    }[];
    let total: number;
    if (mode === "quick") {
      if (!valid(qw)) {
        toast.error("أدخل الوزن الكلي بالجرام");
        return;
      }
      if (!valid(qc)) {
        toast.error("أدخل العيار");
        return;
      }
      if (!valid(qg) && !(Number(totalPaid) > 0)) {
        toast.error("أدخل سعر الجرام أو المبلغ المدفوع");
        return;
      }
      items = [
        {
          name: null,
          rawWeightGrams: qw,
          carat: qc,
          ...(quickCateg ? { categoryId: Number(quickCateg) } : {}),
          pricePerGram: valid(qg) ? qg : 0,
          price: quickPrice,
        },
      ];
      total = Number(totalPaid) > 0 ? Number(totalPaid) : autoTotal;
    } else {
      const validRows = rows.filter(
        (r) => valid(num(r.weight)) && valid(num(r.carat)) && valid(num(r.ppg)),
      );
      if (validRows.length === 0) {
        toast.error("أضف قطعة واحدة صحيحة على الأقل (وزن + عيار + سعر جرام)");
        return;
      }
      if (!(Number(totalPaid) > 0) && sumSuggested <= 0) {
        toast.error("أدخل المبلغ المدفوع أو سعر الجرام");
        return;
      }
      items = validRows.map((r) => ({
        name: r.name.trim() || null,
        rawWeightGrams: num(r.weight),
        carat: num(r.carat),
        ...(r.categoryId ? { categoryId: Number(r.categoryId) } : {}),
        pricePerGram: valid(num(r.ppg)) ? num(r.ppg) : 0,
        price: rowPrice(r),
      }));
      total = Number(totalPaid) > 0 ? Number(totalPaid) : sumSuggested;
    }
    if (!paymentMethods.length) {
      toast.error("اختر طريقة دفع واحدة على الأقل");
      return;
    }

    setSaving(true);
    try {
      await api.post(`/branches/${branchId}/scrap-purchases`, {
        items,
        total: round2(total),
        payments: splitPayments(paymentMethods, round2(total)),
        note: note.trim() || null,
      });
      toast.success("تم تسجيل شراء الكسر");
      setQuickWeight("");
      setQuickPpg("");
      setQuickCarat("925");
      setQuickCateg("");
      setTotalPaid("");
      setNote("");
      setRows([{ key: "r1", name: "", weight: "", carat: "925", categoryId: "", ppg: "" }]);
      setHistPage(1);
      load(1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تسجيل شراء الكسر");
    } finally {
      setSaving(false);
    }
  }

  const histPages = Math.max(1, Math.ceil(histTotal / pageSize));

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Coins className="h-4 w-4" />
            شراء كسر
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            يزداد رصيد الكسر للفرع بعد التحييف — (الوزن ÷ 925) × العيار عندما
            يكون العيار غير 925، ويُحسب سعر الشراء على الوزن بعد التحييف (سعر
            الجرام × الوزن بعد التحييف).
          </p>
        </div>
        <div className="space-y-5 p-5">
          <div className="grid w-full max-w-xs grid-cols-2 rounded-xl border bg-muted/60 p-1">
            <button
              type="button"
              onClick={() => setMode("quick")}
              className={
                mode === "quick"
                  ? "h-10 rounded-lg bg-background text-sm font-semibold shadow-sm"
                  : "h-10 rounded-lg text-sm font-medium text-muted-foreground"
              }
            >
              سريع (إجمالي)
            </button>
            <button
              type="button"
              onClick={() => setMode("detailed")}
              className={
                mode === "detailed"
                  ? "h-10 rounded-lg bg-background text-sm font-semibold shadow-sm"
                  : "h-10 rounded-lg text-sm font-medium text-muted-foreground"
              }
            >
              تفصيلي
            </button>
          </div>

          {mode === "quick" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <label className={labelCls} htmlFor="sw">
                    الوزن الكلي (جرام)
                  </label>
                  <input
                    id="sw"
                    dir="ltr"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.001"
                    className={inputCls}
                    placeholder="15.500"
                    value={quickWeight}
                    onChange={(e) => setQuickWeight(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls} htmlFor="sc">
                    العيار
                  </label>
                  <input
                    id="sc"
                    dir="ltr"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="1"
                    className={inputCls}
                    placeholder="925"
                    value={quickCarat}
                    onChange={(e) => setQuickCarat(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls} htmlFor="scat">
                    الصنف (اختياري)
                  </label>
                  <select
                    id="scat"
                    dir="rtl"
                    className={inputCls}
                    value={quickCateg}
                    onChange={(e) => setQuickCateg(e.target.value)}
                  >
                    <option value="">بدون صنف</option>
                    {categories.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls} htmlFor="sg">
                    سعر الجرام (اختياري)
                  </label>
                  <input
                    id="sg"
                    dir="ltr"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    className={inputCls}
                    placeholder="35.00"
                    value={quickPpg}
                    onChange={(e) => setQuickPpg(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {SCRAP_CARATS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setQuickCarat(String(c))}
                    className={
                      quickCarat === String(c)
                        ? "h-9 rounded-lg border-2 border-primary bg-primary px-3 text-sm font-semibold text-primary-foreground"
                        : "h-9 rounded-lg border border-input bg-card px-3 text-sm font-medium text-muted-foreground"
                    }
                  >
                    {c}
                  </button>
                ))}
              </div>

              {quickRefined != null && (
                <div
                  className={
                    quickNeedsRefine
                      ? "rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm"
                      : "rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm"
                  }
                >
                  <p
                    className={
                      quickNeedsRefine
                        ? "font-medium text-amber-700 dark:text-amber-400"
                        : "font-medium text-emerald-700 dark:text-emerald-400"
                    }
                  >
                    {quickNeedsRefine ? (
                      <>
                        التحييف:{" "}
                        <bdi
                          dir="ltr"
                          className="inline-block whitespace-nowrap tabular-nums"
                        >
                          {fmt(qw)} ÷ 925 × {fmt(qc)} = {fmt(quickRefined)} جم
                        </bdi>{" "}
                        تُضاف لرصيد الكسر
                      </>
                    ) : (
                      <>
                        عيار 925 — <b>لا تحييف</b>، الوزن المضاف{" "}
                        <b dir="ltr" className="tabular-nums">
                          {fmt(quickRefined)} جم
                        </b>
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-2">
                {rows.map((r, i) => {
                  const rw = num(r.weight);
                  const rc = num(r.carat);
                  const rf = valid(rw) && valid(rc) ? refine(rw, rc) : null;
                  const needs = valid(rc) && Math.abs(rc - 925) >= 1e-9;
                  return (
                    <div
                      key={r.key}
                      className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/30 p-3 sm:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto_auto]"
                    >
                      <div className="col-span-2 space-y-1 sm:col-span-1">
                        <label className={labelCls} htmlFor={`n${i}`}>
                          الاسم (اختياري)
                        </label>
                        <input
                          id={`n${i}`}
                          className={inputCls}
                          placeholder="سلسلة / خاتم..."
                          value={r.name}
                          onChange={(e) =>
                            setRow(r.key, "name", e.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <label className={labelCls} htmlFor={`w${i}`}>
                          الوزن (جم)
                        </label>
                        <input
                          id={`w${i}`}
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.001"
                          className={inputCls}
                          placeholder="5.000"
                          value={r.weight}
                          onChange={(e) =>
                            setRow(r.key, "weight", e.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <label className={labelCls} htmlFor={`c${i}`}>
                          العيار
                        </label>
                        <input
                          id={`c${i}`}
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="1"
                          className={inputCls}
                          placeholder="925"
                          value={r.carat}
                          onChange={(e) =>
                            setRow(r.key, "carat", e.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <label className={labelCls} htmlFor={`cc${i}`}>
                          الصنف (اختياري)
                        </label>
                        <select
                          id={`cc${i}`}
                          dir="rtl"
                          className={inputCls}
                          value={r.categoryId}
                          onChange={(e) =>
                            setRow(r.key, "categoryId", e.target.value)
                          }
                        >
                          <option value="">بدون صنف</option>
                          {categories.map((c) => (
                            <option key={c.id} value={String(c.id)}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className={labelCls} htmlFor={`g${i}`}>
                          سعر الجرام
                        </label>
                        <input
                          id={`g${i}`}
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          className={inputCls}
                          placeholder="35.00"
                          value={r.ppg}
                          onChange={(e) => setRow(r.key, "ppg", e.target.value)}
                        />
                      </div>
                      <div className="hidden items-end sm:flex">
                        {rf != null && needs && (
                          <span className="mb-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            تحييف {fmt(rf)} جم
                          </span>
                        )}
                      </div>
                      <div className="flex items-end justify-end sm:justify-start">
                        <button
                          type="button"
                          onClick={() => removeRow(r.key)}
                          disabled={rows.length === 1}
                          className={btn.icon}
                          aria-label="حذف القطعة"
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button type="button" onClick={addRow} className={btn.outline}>
                <Plus className="h-4 w-4" />
                إضافة قطعة
              </button>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border bg-muted/40 px-4 py-2.5 text-center">
                  <p className="text-[11px] text-muted-foreground">
                    الوزن الخام
                  </p>
                  <p dir="ltr" className="text-base font-bold tabular-nums">
                    {fmt(sumRaw)}{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">
                      جم
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border bg-emerald-500/10 px-4 py-2.5 text-center">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    بعد التحييف
                  </p>
                  <p
                    dir="ltr"
                    className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400"
                  >
                    {fmt(sumRefined)}{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">
                      جم
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border bg-primary/10 px-4 py-2.5 text-center">
                  <p className="text-[11px] text-primary">إجمالي السعر</p>
                  <p
                    dir="ltr"
                    className="text-base font-bold tabular-nums text-primary"
                  >
                    {fmt(sumSuggested)}{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">
                      جنيه
                    </span>
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-1.5 sm:max-w-xs">
            <label className={labelCls} htmlFor="sp">
              المبلغ المدفوع (جنيه)
            </label>
            <input
              id="sp"
              dir="ltr"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className={inputCls}
              placeholder={
                mode === "quick"
                  ? autoTotal > 0
                    ? String(autoTotal)
                    : "0.00"
                  : sumSuggested > 0
                    ? String(sumSuggested)
                    : "0.00"
              }
              value={totalPaid}
              onChange={(e) => setTotalPaid(e.target.value)}
            />
            {mode === "quick" && autoTotal > 0 && (
              <p className="text-xs text-muted-foreground">
                الموصى به:{" "}
                <b dir="ltr" className="tabular-nums">
                  {fmt(autoTotal)} جنيه
                </b>{" "}
                (
                {quickNeedsRefine
                  ? "الوزن بعد التحييف × سعر الجرام"
                  : "الوزن × سعر الجرام"}
                )
              </p>
            )}
            {mode === "detailed" && sumSuggested > 0 && (
              <p className="text-xs text-muted-foreground">
                الموصى به:{" "}
                <b dir="ltr" className="tabular-nums">
                  {fmt(sumSuggested)} جنيه
                </b>{" "}
                (مجموع سعر القطع بعد التحييف)
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label className={labelCls}>طريقة الدفع (يمكن أكثر من طريقة)</label>
            <PaymentChips value={paymentMethods} onChange={setPaymentMethods} />
          </div>

          <div className="space-y-1.5">
            <label className={labelCls} htmlFor="sn2">
              ملاحظات (اختياري)
            </label>
            <input
              id="sn2"
              className={inputCls}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: عميل جديد"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className={`${btn.primary} w-full`}
          >
            {saving ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Coins className="h-5 w-5" />
            )}
            {saving ? "جارٍ التسجيل..." : "تسجيل شراء الكسر"}
          </button>
        </div>
      </form>

      <section className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <History className="h-4 w-4" />
            سجل شراء الكسر
          </h2>
        </div>
        <div className="space-y-3 p-5">
          {histLoading && purchases.length === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-20 w-full animate-pulse rounded-xl border bg-muted/50"
                />
              ))}
            </div>
          ) : purchases.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Coins className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                لا توجد مشتريات كسر بعد
              </p>
            </div>
          ) : (
            <>
              {purchases.map((p) => {
                const sumRef = round3(
                  p.items.reduce((s, it) => s + it.refinedWeightGrams, 0),
                );
                return (
                  <div key={p.id} className="rounded-xl border bg-muted/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">شراء كسر #{p.id}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(p.createdAt).toLocaleString("ar-EG")} ·{" "}
                          {p.user?.name ?? "—"}
                        </p>
                      </div>
                      <p dir="ltr" className="text-lg font-bold tabular-nums">
                        {fmt(p.total)} جنيه
                      </p>
                    </div>
                    <div className="mt-2">
                      <PaymentBadges methods={p.paymentMethods} />
                    </div>
                    <div className="mt-3 space-y-1.5 divide-y rounded-xl border bg-card">
                      {p.items.map((it) => (
                        <div
                          key={it.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                        >
                          <span className="flex items-center gap-1.5">
                            {it.name ?? "قطعة غير مخصصة"}
                            <span className={badge.outline}>{it.carat}</span>
                            {it.categoryId != null && (
                              <span className={badge.outline}>صنف #{it.categoryId}</span>
                            )}
                          </span>
                          <span
                            dir="ltr"
                            className="text-xs tabular-nums text-muted-foreground"
                          >
                            {fmt(it.weightGrams)} جم
                            {it.carat !== 925
                              ? ` → ${fmt(it.refinedWeightGrams)} جم`
                              : ""}
                            {it.pricePerGram > 0
                              ? ` × ${fmt(it.pricePerGram)} = ${fmt(it.price)}`
                              : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
                      يزيد رصيد الكسر بـ{" "}
                      <b dir="ltr" className="tabular-nums">
                        {fmt(sumRef)} جم
                      </b>{" "}
                      (بعد التحييف)
                    </p>
                    {p.note && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        ملاحظة: {p.note}
                      </p>
                    )}
                  </div>
                );
              })}

              {histTotal > pageSize && (
                <div className="flex items-center justify-between pt-1">
                  <p className="text-sm text-muted-foreground">
                    صفحة {histPage} من {histPages}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={histPage <= 1}
                      onClick={() => setHistPage((p) => p - 1)}
                      className={btn.outline}
                    >
                      السابق
                    </button>
                    <button
                      type="button"
                      disabled={histPage >= histPages}
                      onClick={() => setHistPage((p) => p + 1)}
                      className={btn.outline}
                    >
                      التالي
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
