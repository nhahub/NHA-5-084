import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { BarChart3, Download, Loader2, Printer, X } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "@/components/sales/Modal";
import { btn, cardCls, inputCls, labelCls, MOVEMENT_META, REPORT_ORDINALS, REPORT_PERIODS, REPORT_SECTIONS, SILVER_TYPE_LABELS_MOVE, SUMMARY_KINDS } from "@/constants/sales";
import { endOfDay, endOfMonth, endOfYear, fmt, fmtDate, fmtDateTime, startOfDay, toDateInput } from "@/utils/sales";
import type { DetailedReport, ReportMovementKind } from "@/lib/types";
import type { ReportPeriod } from "@/types/sales";

export function DetailedReportModal({
  open,
  onClose,
  branchId,
  branchName,
}: {
  open: boolean;
  onClose: () => void;
  branchId: number;
  branchName?: string;
}) {
  const [period, setPeriod] = useState<ReportPeriod>("day");
  const [fromStr, setFromStr] = useState(() => toDateInput(new Date()));
  const [toStr, setToStr] = useState(() => toDateInput(new Date()));
  const [data, setData] = useState<DetailedReport | null>(null);
  const [loading, setLoading] = useState(false);

  const apply = useCallback(async () => {
    const now = new Date();
    let from: Date;
    let to: Date;
    if (period === "day") {
      from = startOfDay(now);
      to = endOfDay(now);
    } else if (period === "month") {
      from = new Date(now.getFullYear(), now.getMonth(), 1);
      to = endOfMonth(now);
    } else if (period === "year") {
      from = new Date(now.getFullYear(), 0, 1);
      to = endOfYear(now);
    } else {
      const [y1, m1, d1] = fromStr.split("-").map(Number);
      const [y2, m2, d2] = toStr.split("-").map(Number);
      if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) {
        toast.error("اختر التاريخين");
        return;
      }
      from = new Date(y1, m1 - 1, d1);
      to = new Date(y2, m2 - 1, d2, 23, 59, 59, 999);
    }
    if (from.getTime() > to.getTime()) {
      toast.error("تاريخ البداية بعد تاريخ النهاية");
      return;
    }
    setLoading(true);
    try {
      const q = new URLSearchParams({
        from: from.toISOString(),
        to: to.toISOString(),
      });
      const res = await api.get<DetailedReport>(
        `/branches/${branchId}/reports/detailed?${q.toString()}`,
      );
      setData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر جلب التقرير");
    } finally {
      setLoading(false);
    }
  }, [period, fromStr, toStr, branchId]);

  useEffect(() => {
    if (open) apply();
  }, [open, apply]);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add("printing-report");
    return () => document.body.classList.remove("printing-report");
  }, [open]);

  const perKind = useMemo(() => {
    const map = new Map<
      ReportMovementKind,
      { count: number; money: number; silver: number }
    >();
    for (const mv of data?.movements ?? []) {
      const cur = map.get(mv.kind) ?? { count: 0, money: 0, silver: 0 };
      cur.count += 1;
      cur.money += mv.money ?? 0;
      cur.silver += mv.silverDelta ?? 0;
      map.set(mv.kind, cur);
    }
    return map;
  }, [data]);

  // تنزيل التقرير: جلب البيانات ثم فتح حفظ PDF من المتصفح بعد ظهور التقرير
  const download = useCallback(async () => {
    await apply();
    window.setTimeout(() => window.print(), 600);
  }, [apply]);

  if (!open) return null;

  return createPortal(
    <Modal open={open} onClose={onClose} size="xl">
      <div className="print-toolbar space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <BarChart3 className="h-5 w-5 text-primary" />
            التقرير المفصل — {branchName}
          </h2>
          <div className="flex items-center gap-2">
            {data && (
              <button
                type="button"
                onClick={() => window.print()}
                className={`${btn.primary} h-10`}
              >
                <Printer className="h-4 w-4" />
                طباعة
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={btn.icon}
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <section className={cardCls}>
          <div className="p-4">
            <p className={labelCls}>الفترة</p>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {REPORT_PERIODS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={period === p.key}
                  onClick={() => setPeriod(p.key)}
                  className={
                    period === p.key
                      ? "h-10 min-w-0 truncate rounded-xl border-2 border-primary bg-primary/10 px-2 text-xs font-semibold text-primary sm:text-sm"
                      : "h-10 min-w-0 truncate rounded-xl border border-input bg-card px-2 text-xs font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground sm:text-sm"
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>
            {period === "range" && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    من
                  </label>
                  <input
                    type="date"
                    value={fromStr}
                    onChange={(e) => setFromStr(e.target.value)}
                    className={`${inputCls} h-10 text-sm`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    إلى
                  </label>
                  <input
                    type="date"
                    value={toStr}
                    onChange={(e) => setToStr(e.target.value)}
                    className={`${inputCls} h-10 text-sm`}
                  />
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={download}
              disabled={loading}
              className={`${btn.primary} mt-2 h-10 w-full text-sm`}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {loading ? "جارٍ التحميل..." : "تنزيل التقرير"}
            </button>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">
              سيُفتح حفظ التقرير بصيغة PDF من المتصفح بعد تحميل البيانات.
            </p>
          </div>
        </section>
      </div>

      {!data ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 w-full animate-pulse rounded-xl border bg-muted/50"
            />
          ))}
        </div>
      ) : (
        <div className="report-print mx-auto w-full max-w-[210mm] rounded-xl border bg-card px-5 py-6 shadow-sm sm:px-8">
          <header className="report-section border-b-2 border-foreground/30 pb-4 text-center">
            <p
              dir="ltr"
              className="text-[11px] font-bold uppercase tracking-[0.3em] text-muted-foreground"
            >
              Elkhalil Silver
            </p>
            <h1 className="mt-1 text-xl font-extrabold tracking-tight">
              التقرير اليومي المفصل
            </h1>
            <p className="mt-1 text-sm font-semibold">{branchName}</p>
            <div className="mx-auto mt-3 grid max-w-2xl grid-cols-1 gap-1.5 text-xs text-muted-foreground sm:grid-cols-3">
              <p>
                الفترة: من{" "}
                <b className="font-semibold tabular-nums">
                  {fmtDate(data.range.from)}
                </b>{" "}
                إلى{" "}
                <b className="font-semibold tabular-nums">
                  {fmtDate(data.range.to)}
                </b>
              </p>
              <p>
                عدد الحركات:{" "}
                <b className="font-semibold tabular-nums">
                  {data.movements.length}
                </b>
              </p>
              <p>
                تاريخ الإصدار:{" "}
                <b className="font-semibold tabular-nums">
                  {fmtDateTime(new Date().toISOString())}
                </b>
              </p>
            </div>
          </header>

          <section className="report-section report-avoid mt-5">
            <h2 className="mb-2 text-xs font-bold">أولاً: ملخص الفترة</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {SUMMARY_KINDS.map((row) => {
                const k = perKind.get(row.kind);
                // بطاقة فواتير الموردين تعرض قيمة الدفعات المدفوعة للموردين في الفترة
                const money =
                  row.kind === "SUPPLIER_INVOICE"
                    ? (perKind.get("SUPPLIER_PAYMENT")?.money ?? 0)
                    : (k?.money ?? 0);
                return (
                  <div key={row.kind} className="report-card">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[11px] font-medium leading-tight">
                        {row.label}
                      </p>
                      {k && k.count > 0 && (
                        <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                          {k.count}
                        </span>
                      )}
                    </div>
                    <p
                      dir="ltr"
                      className="mt-1 text-base font-bold tabular-nums"
                    >
                      {k && k.count > 0 ? fmt(money) : "—"}{" "}
                      <span className="text-[10px] font-normal text-muted-foreground">
                        ج.م
                      </span>
                    </p>
                    <p
                      dir="ltr"
                      className="mt-0.5 text-[11px] tabular-nums text-muted-foreground"
                    >
                      الفضة (جرام):{" "}
                      <b className="font-semibold text-foreground">
                        {k && k.count > 0
                          ? `${k.silver >= 0 ? "+" : ""}${fmt(k.silver)}`
                          : "—"}
                      </b>
                    </p>
                  </div>
                );
              })}
              <div className="report-card border-2">
                <p className="text-[11px] font-semibold leading-tight">
                  إجمالي حركات الفترة
                </p>
                <p dir="ltr" className="mt-1 text-base font-bold tabular-nums">
                  {data.movements.length}{" "}
                  <span className="text-[10px] font-normal text-muted-foreground">
                    عملية
                  </span>
                </p>
              </div>
            </div>
          </section>

          <section className="report-section report-avoid mt-5">
            <h2 className="mb-2 text-xs font-bold">
              ثانياً: رصيد الفضة الحالي بالفرع
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(
                [
                  { label: "فضة رجالي", value: data.silver.menGrams },
                  { label: "فضة حريمي", value: data.silver.womenGrams },
                  { label: "فضة كسر", value: data.silver.kasrGrams },
                  { label: "سبائك (محيّف)", value: data.silver.bullionGrams },
                  {
                    label: "إجمالي الفضة بالفرع",
                    value: data.silver.totalGrams,
                    total: true,
                  },
                ] as Array<{ label: string; value: number; total?: boolean }>
              ).map((r) => (
                <div
                  key={r.label}
                  className={`report-card ${r.total ? "border-2" : ""}`}
                >
                  <p className="text-[11px] font-medium leading-tight">
                    {r.label}
                  </p>
                  <p
                    dir="ltr"
                    className="mt-1 text-base font-bold tabular-nums"
                  >
                    {fmt(r.value)}{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">
                      جرام
                    </span>
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="report-section report-avoid mt-5">
            <h2 className="mb-2 text-xs font-bold">ثالثاً: نتيجة الفترة</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <div className="report-card">
                <p className="text-[11px] font-medium leading-tight">
                  إجمالي مبيعات الفترة (بيع للعميل)
                </p>
                <p dir="ltr" className="mt-1 text-base font-bold tabular-nums">
                  {fmt(data.totals.salesMoney)}{" "}
                  <span className="text-[10px] font-normal text-muted-foreground">
                    ج.م
                  </span>
                </p>
              </div>
              <div className="report-card">
                <p className="text-[11px] font-medium leading-tight">
                  أرباح تسليم الكسر للتجار
                </p>
                <p dir="ltr" className="mt-1 text-base font-bold tabular-nums">
                  {fmt(data.totals.deliveriesProfit)}{" "}
                  <span className="text-[10px] font-normal text-muted-foreground">
                    ج.م
                  </span>
                </p>
              </div>
              <div className="report-card border-2">
                <p className="text-[11px] font-semibold leading-tight">
                  ربح الفترة بعد خصم المصروفات
                </p>
                <p dir="ltr" className="mt-1 text-base font-bold tabular-nums">
                  {data.totals.profit >= 0 ? "+" : ""}
                  {fmt(data.totals.profit)}{" "}
                  <span className="text-[10px] font-normal text-muted-foreground">
                    ج.م
                  </span>
                </p>
              </div>
              <div className="report-card">
                <p className="text-[11px] font-medium leading-tight">
                  نسبة الربح من المبيعات
                </p>
                <p dir="ltr" className="mt-1 text-base font-bold tabular-nums">
                  {fmt(data.totals.profitRate)}%
                </p>
              </div>
            </div>
          </section>

          {(() => {
            const sections = REPORT_SECTIONS.filter((s) =>
              data.movements.some((m) => m.kind === s.kind),
            ).map((s, i) => ({
              ...s,
              ordinal: REPORT_ORDINALS[i] ?? `قسم ${i + 1}`,
            }));
            if (sections.length === 0) {
              return (
                <section className="mt-5">
                  <h2 className="mb-2 text-xs font-bold">
                    رابعاً: حركات الفترة
                  </h2>
                  <p className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">
                    لا توجد حركات في هذه الفترة
                  </p>
                </section>
              );
            }
            return (
              <div className="mt-5 space-y-5">
                {sections.map((sec) => {
                  const items = data.movements.filter(
                    (m) => m.kind === sec.kind,
                  );
                  return (
                    <section key={sec.kind} className="report-avoid">
                      <h2 className="mb-2 text-xs font-bold">
                        {sec.ordinal}: {sec.title} ({items.length})
                      </h2>
                      <div className="space-y-2">
                        {items.map((m, i) => {
                          const meta = MOVEMENT_META[m.kind];
                          return (
                            <div
                              key={`${sec.kind}-${m.time}-${i}`}
                              className="report-card"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold leading-tight">
                                  <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-bold tabular-nums">
                                    {i + 1}
                                  </span>
                                  {m.title}
                                </p>
                                <p
                                  dir="ltr"
                                  className="text-[11px] tabular-nums text-muted-foreground"
                                >
                                  {fmtDateTime(m.time)}
                                </p>
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                                {meta.label}
                                {m.meta ? ` — ${m.meta}` : ""}
                                {m.note ? ` — ${m.note}` : ""}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-dashed pt-1.5">
                                <p
                                  dir="ltr"
                                  className="text-sm font-bold tabular-nums"
                                >
                                  {m.money != null ? fmt(m.money) : "—"}{" "}
                                  <span className="text-[10px] font-normal text-muted-foreground">
                                    ج.م
                                  </span>
                                </p>
                                <p
                                  dir="ltr"
                                  className="text-[11px] tabular-nums text-muted-foreground"
                                >
                                  الفضة (جرام):{" "}
                                  <b className="font-semibold text-foreground">
                                    {m.silverDelta != null
                                      ? `${m.silverDelta >= 0 ? "+" : ""}${fmt(m.silverDelta)}${
                                          m.silverType
                                            ? ` ${SILVER_TYPE_LABELS_MOVE[m.silverType] ?? ""}`
                                            : ""
                                        }`
                                      : "—"}
                                  </b>
                                </p>
                                <span className="text-[11px] text-muted-foreground">
                                  {m.user ?? "—"}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            );
          })()}

          <footer className="report-section mt-8">
            <p className="mb-6 border-t-2 border-foreground/30 pt-3 text-center text-[10px] text-muted-foreground">
              تم إصدار هذا التقرير تلقائياً من نظام Elkhalil Silver
            </p>
            <div className="grid grid-cols-2 gap-6 text-xs">
              <div className="text-center">
                <div className="mb-8 border-b border-dotted border-foreground" />
                <p className="font-semibold">إعداد / المدير المسؤول</p>
                <div className="mt-10 border-b border-dotted border-foreground" />
                <p className="mt-1">التوقيع</p>
              </div>
              <div className="text-center">
                <div className="mb-8 border-b border-dotted border-foreground" />
                <p className="font-semibold">اعتماد إدارة الفرع</p>
                <div className="mt-10 border-b border-dotted border-foreground" />
                <p className="mt-1">التوقيع</p>
              </div>
            </div>
          </footer>
        </div>
      )}
    </Modal>,
    document.body,
  );
}

