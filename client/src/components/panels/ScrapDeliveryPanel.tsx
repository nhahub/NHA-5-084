import React, { useCallback, useEffect, useState } from "react";
import { History, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import {
  SCRAP_DELIVERY_SOURCE_LABELS,
  type PaymentMethod,
  type PagedScrapDeliveries,
  type ScrapDelivery,
  type ScrapDeliverySource,
  type Silver,
} from "@/lib/types";
import { PaymentChips, PaymentBadges } from "@/components/sales/PaymentChips";
import { btn, cardCls, inputCls, labelCls } from "@/constants/sales";
import { fmt, num, round2, round3, splitPayments, valid } from "@/utils/sales";

export function ScrapDeliveryPanel({
  branchId,
  silver,
}: {
  branchId: number;
  silver: Silver | null | undefined;
}) {
  const [weight, setWeight] = useState("");
  const [ppg, setPpg] = useState("");
  const [source, setSource] = useState<ScrapDeliverySource>("SCRAP");
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([
    "CASH",
  ]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const [avgCost, setAvgCost] = useState<number | null>(null);
  const [avgLoading, setAvgLoading] = useState(false);

  const [deliveries, setDeliveries] = useState<ScrapDelivery[]>([]);
  const [histPage, setHistPage] = useState(1);
  const [histTotal, setHistTotal] = useState(0);
  const [histLoading, setHistLoading] = useState(false);
  const pageSize = 8;

  const sourceBalances: Record<ScrapDeliverySource, number> = {
    KASR: silver?.kasrGrams ?? 0,
    SCRAP: silver?.kasrGrams ?? 0,
    MEN: silver?.menGrams ?? 0,
    WOMEN: silver?.womenGrams ?? 0,
  };
  const available = sourceBalances[source];

  const deliverySources = Object.keys(sourceBalances).filter(
    (k) => k !== "KASR",
  ) as ScrapDeliverySource[];

  const loadAvg = useCallback(async () => {
    setAvgLoading(true);
    try {
      const st = source === "KASR" ? "SCRAP" : source;
      const data = await api.get<{ avgCostPerGram: number }>(
        `/branches/${branchId}/scrap-deliveries/avg-cost?sourceType=${st}`,
      );
      setAvgCost(data.avgCostPerGram);
    } catch {
      setAvgCost(null);
    } finally {
      setAvgLoading(false);
    }
  }, [branchId, source]);

  const load = useCallback(
    async (page = histPage) => {
      setHistLoading(true);
      try {
        const q = new URLSearchParams({
          page: String(page),
          limit: String(pageSize),
        });
        const data = await api.get<PagedScrapDeliveries>(
          `/branches/${branchId}/scrap-deliveries?${q.toString()}`,
        );
        setDeliveries(data.items);
        setHistTotal(data.pagination.total);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "تعذر جلب تسليمات الكسر",
        );
      } finally {
        setHistLoading(false);
      }
    },
    [branchId, histPage],
  );

  useEffect(() => {
    loadAvg();
    load();
  }, [loadAvg, load]);

  useEffect(() => {
    const s = getSocket();
    const onCreated = () => loadAvg();
    const onDelivered = () => load();
    s.on("scrap:created", onCreated);
    s.on("scrap:delivered", onDelivered);
    return () => {
      s.off("scrap:created", onCreated);
      s.off("scrap:delivered", onDelivered);
    };
  }, [load, loadAvg]);

  const w = num(weight);
  const p = num(ppg);
  const previewTotal = valid(w) && valid(p) ? round2(w * p) : null;
  const previewCost =
    valid(w) && avgCost != null && avgCost > 0 ? round2(w * avgCost) : null;
  const previewProfit =
    previewTotal != null && previewCost != null
      ? round2(previewTotal - previewCost)
      : null;

  const histPages = Math.max(1, Math.ceil(histTotal / pageSize));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid(w)) {
      toast.error("أدخل وزن التسليم بالجرام");
      return;
    }
    if (!valid(p)) {
      toast.error("أدخل سعر بيع الجرام");
      return;
    }
    if (w > round3(available)) {
      toast.error(
        `رصيد ${SCRAP_DELIVERY_SOURCE_LABELS[source]} غير كافٍ — المتوفر ${fmt(available)} جم`,
      );
      return;
    }
    if (!paymentMethods.length) {
      toast.error("اختر طريقة دفع واحدة على الأقل");
      return;
    }

    setSaving(true);
    try {
      await api.post(`/branches/${branchId}/scrap-deliveries`, {
        sourceType: source,
        weightGrams: w,
        pricePerGram: p,
        payments: splitPayments(paymentMethods, round2(w * p)),
        note: note.trim() || null,
      });
      toast.success("تم تسليم الكسر");
      setWeight("");
      setPpg("");
      setNote("");
      setHistPage(1);
      load(1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تسليم الكسر");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Send className="h-4 w-4" />
            تسليم كسر
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            بيع الفضة للتجار — يُحسب الربح = (الوزن × سعر بيع الجرام) − (الوزن ×
            متوسط سعر الشراء للنوع المختار)، ويُخصم الوزن من رصيد النوع المختار.
          </p>
        </div>
        <div className="space-y-5 p-5">
          <div className="space-y-2 sm:max-w-md">
            <label className={labelCls}>مصدر التسليم</label>
            <div className="grid grid-cols-3 gap-2">
              {deliverySources.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSource(key)}
                  aria-pressed={source === key}
                  className={
                    source === key
                      ? "rounded-xl border-2 border-primary bg-primary/10 px-2 py-2.5 text-center"
                      : "rounded-xl border bg-muted/40 px-2 py-2.5 text-center hover:border-primary/40"
                  }
                >
                  <p
                    className={`text-[11px] ${source === key ? "text-primary" : "text-muted-foreground"}`}
                  >
                    رصيد {SCRAP_DELIVERY_SOURCE_LABELS[key]}
                  </p>
                  <p dir="ltr" className="text-sm font-bold tabular-nums">
                    {fmt(sourceBalances[key])}{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">
                      جم
                    </span>
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border bg-primary/10 px-4 py-2.5 text-center sm:max-w-md">
            <p className="text-[11px] text-primary">
              متوسط شراء {SCRAP_DELIVERY_SOURCE_LABELS[source]}
            </p>
            <p
              dir="ltr"
              className="text-base font-bold tabular-nums text-primary"
            >
              {avgLoading && avgCost == null ? (
                "..."
              ) : avgCost != null ? (
                <>
                  {fmt(avgCost)}{" "}
                  <span className="text-[10px] font-normal text-muted-foreground">
                    /جم
                  </span>
                </>
              ) : (
                "—"
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:max-w-md">
            <div className="space-y-1.5">
              <label className={labelCls} htmlFor="dw">
                وزن التسليم (جرام)
              </label>
              <input
                id="dw"
                dir="ltr"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.001"
                className={inputCls}
                placeholder="0.000"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className={labelCls} htmlFor="dp">
                سعر بيع الجرام (جنيه)
              </label>
              <input
                id="dp"
                dir="ltr"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className={inputCls}
                placeholder="40.00"
                value={ppg}
                onChange={(e) => setPpg(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">المبلغ المستلم</span>
              <b dir="ltr" className="tabular-nums">
                {previewTotal != null ? fmt(previewTotal) : "—"} جنيه
              </b>
            </div>
            {avgCost != null && avgCost > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">
                    التكلفة (متوسط {fmt(avgCost)} × الوزن)
                  </span>
                  <b dir="ltr" className="tabular-nums">
                    {previewCost != null ? fmt(previewCost) : "—"} جنيه
                  </b>
                </div>
                <div
                  className={`flex items-center justify-between gap-2 border-t pt-2 text-sm font-semibold ${
                    previewProfit != null && previewProfit >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  <span>
                    {previewProfit != null && previewProfit < 0
                      ? "الخسارة المتوقعة"
                      : "الربح المتوقع"}
                  </span>
                  <b dir="ltr" className="tabular-nums">
                    {previewProfit != null
                      ? `${previewProfit >= 0 ? "+" : ""}${fmt(previewProfit)}`
                      : "—"}{" "}
                    جنيه
                  </b>
                </div>
              </>
            ) : (
              <p className="border-t pt-2 text-xs text-muted-foreground">
                {avgLoading
                  ? "جارٍ حساب متوسط سعر الشراء..."
                  : "لا توجد مشتريات كسر سابقة لحساب متوسط سعر الشراء — الربح لن يُحسب"}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label className={labelCls}>طريقة الدفع (يمكن أكثر من طريقة)</label>
            <PaymentChips value={paymentMethods} onChange={setPaymentMethods} />
          </div>

          <div className="space-y-1.5 sm:max-w-md">
            <label className={labelCls} htmlFor="dn">
              ملاحظات (اختياري)
            </label>
            <input
              id="dn"
              className={inputCls}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: تاجر الفضة"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className={`${btn.primary} w-full sm:max-w-md`}
          >
            {saving ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Send className="h-5 w-5" />
            )}
            {saving ? "جارٍ التسليم..." : "تسليم الكسر"}
          </button>
        </div>
      </form>

      <section className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <History className="h-4 w-4" />
            سجل تسليم الكسر
          </h2>
        </div>
        <div className="space-y-3 p-5">
          {histLoading && deliveries.length === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-20 w-full animate-pulse rounded-xl border bg-muted/50"
                />
              ))}
            </div>
          ) : deliveries.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Send className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                لا توجد تسليمات كسر بعد
              </p>
            </div>
          ) : (
            <>
              {deliveries.map((d) => (
                <div key={d.id} className="rounded-xl border bg-muted/30 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">تسليم كسر #{d.id}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(d.createdAt).toLocaleString("ar-EG")} ·{" "}
                        {d.user?.name ?? "—"}
                      </p>
                    </div>
                    <p dir="ltr" className="text-lg font-bold tabular-nums">
                      {fmt(d.total)} جنيه
                    </p>
                  </div>
                  <div className="mt-2">
                    <PaymentBadges methods={d.paymentMethods} />
                  </div>
                  <div className="mt-3 grid gap-2 rounded-xl border bg-card px-4 py-3 sm:grid-cols-2">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-muted-foreground">الوزن</span>
                      <b dir="ltr" className="tabular-nums">
                        {fmt(d.weightGrams)} جم × {fmt(d.pricePerGram)}
                      </b>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-muted-foreground">
                        متوسط الشراء
                      </span>
                      <b dir="ltr" className="tabular-nums">
                        {fmt(d.avgCostPerGram)} /جم
                      </b>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-muted-foreground">التكلفة</span>
                      <b dir="ltr" className="tabular-nums">
                        {fmt(d.costTotal)} جنيه
                      </b>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-muted-foreground">
                        الربح / الخسارة
                      </span>
                      <b
                        dir="ltr"
                        className={`tabular-nums ${d.profit >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
                      >
                        {d.profit >= 0 ? "+" : ""}
                        {fmt(d.profit)} جنيه
                      </b>
                    </div>
                  </div>
                  {d.note && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      ملاحظة: {d.note}
                    </p>
                  )}
                </div>
              ))}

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
