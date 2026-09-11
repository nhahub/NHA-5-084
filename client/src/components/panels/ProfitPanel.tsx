import { useCallback, useEffect, useState } from "react";
import { CalendarDays, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import {
  PROFIT_TYPE_COLORS,
  PROFIT_TYPE_LABELS,
  cardCls,
  inputCls,
} from "@/constants/sales";
import { fmt, profitCls } from "@/utils/sales";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import type { ProfitReport, ProfitType } from "@/lib/types";

function ProfitPanel({
  branchId,
  dateParams,
}: {
  branchId: number;
  dateParams: { from: string; to: string };
}) {
  const [type, setType] = useState<"all" | ProfitType>("all");
  const [data, setData] = useState<ProfitReport | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({
        from: dateParams.from,
        to: dateParams.to,
        type,
      });
      const res = await api.get<ProfitReport>(
        `/branches/${branchId}/reports/profit?${q.toString()}`,
      );
      setData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر جلب تقرير الربح");
    } finally {
      setLoading(false);
    }
  }, [branchId, dateParams.from, dateParams.to, type]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const s = getSocket();
    const refresh = () => load();
    s.on("sale:created", refresh);
    s.on("sale:updated", refresh);
    s.on("sale:returned", refresh);
    s.on("scrap:created", refresh);
    s.on("scrap:delivered", refresh);
    return () => {
      s.off("sale:created", refresh);
      s.off("sale:updated", refresh);
      s.off("sale:returned", refresh);
      s.off("scrap:created", refresh);
      s.off("scrap:delivered", refresh);
    };
  }, [load]);

  return (
    <div className="space-y-4">
      <section className={cardCls}>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              الربح يتبع فلتر التاريخ العام للسجل أعلاه — اختر النوع فقط
            </p>
          </div>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as "all" | ProfitType)}
            className={`${inputCls} h-10 w-40 appearance-none pe-8 text-sm`}
            aria-label="نوع الفضة"
          >
            <option value="all">كل الأنواع</option>
            <option value="MEN">رجالي</option>
            <option value="WOMEN">حريمي</option>
            <option value="BULLION">سبائك</option>
            <option value="KASR">كسر</option>
            <option value="WORKSHOP">ورشة</option>
          </select>
        </div>
      </section>

      <div
        className={`rounded-xl border px-4 py-3 ${
          data != null && data.totalProfit < 0
            ? "border-red-500/40 bg-red-500/10"
            : "border-emerald-500/40 bg-emerald-500/10"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p
              className={`text-xs font-medium ${
                data != null && data.totalProfit < 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              ربح الفترة الموحد (البيع للعميل + تسليم الفضة للتجار) —{" "}
              {PROFIT_TYPE_LABELS[type]}
            </p>
            {!loading && data != null && data.expenses.total > 0 && (
              <p className="text-[11px] text-muted-foreground">
                بعد خصم مصروفات {fmt(data.expenses.total)} ج.م (
                {data.expenses.count} مصروف)
              </p>
            )}
            {loading && data == null && (
              <p className="text-[11px] text-muted-foreground">
                جارٍ الحساب...
              </p>
            )}
          </div>
          <p
            dir="ltr"
            className={`min-w-0 break-words text-end text-2xl font-bold tabular-nums ${
              data != null && data.totalProfit < 0
                ? "text-red-600 dark:text-red-400"
                : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {data != null
              ? `${data.totalProfit >= 0 ? "+" : ""}${fmt(data.totalProfit)}`
              : "—"}{" "}
            جنيه
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {(["MEN", "WOMEN", "BULLION", "KASR", "WORKSHOP"] as ProfitType[]).map((t) => (
          <div
            key={t}
            className="min-w-0 overflow-hidden rounded-xl border bg-muted/40 px-4 py-3"
          >
            <p className="text-[11px] text-muted-foreground">
              {PROFIT_TYPE_LABELS[t]}
            </p>
            <p
              dir="ltr"
              className={`break-words text-lg font-bold tabular-nums ${PROFIT_TYPE_COLORS[t]}`}
            >
              {data != null
                ? `${data.byType[t] >= 0 ? "+" : ""}${fmt(data.byType[t])}`
                : "—"}
            </p>
          </div>
        ))}
      </div>

      <section className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <TrendingUp className="h-4 w-4" />
            الربح يوم بيوم
          </h2>
        </div>
        <div className="overflow-x-auto p-5">
          {loading && data == null ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-12 w-full animate-pulse rounded-lg border bg-muted/50"
                />
              ))}
            </div>
          ) : data == null || data.daily.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              لا توجد أرباح في هذه الفترة
            </p>
          ) : (
            <table dir="ltr" className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-3 py-2 text-start font-medium">اليوم</th>
                  {type === "all" && (
                    <>
                      <th className="px-3 py-2 text-start font-medium">
                        رجالي
                      </th>
                      <th className="px-3 py-2 text-start font-medium">
                        حريمي
                      </th>
                      <th className="px-3 py-2 text-start font-medium">سبائك</th>
                      <th className="px-3 py-2 text-start font-medium">كسر</th>
                      <th className="px-3 py-2 text-start font-medium">ورشة</th>
                    </>
                  )}
                  <th className="px-3 py-2 text-start font-medium">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {data.daily.map((row) => (
                  <tr key={row.date} className="border-b last:border-0">
                    <td className="px-3 py-2" dir="ltr">
                      {row.date}
                    </td>
                    {type === "all" && (
                      <>
                        <td
                          dir="ltr"
                          className={`px-3 py-2 tabular-nums ${profitCls(row.MEN)}`}
                        >
                          {fmt(row.MEN)}
                        </td>
                        <td
                          dir="ltr"
                          className={`px-3 py-2 tabular-nums ${profitCls(row.WOMEN)}`}
                        >
                          {fmt(row.WOMEN)}
                        </td>
                        <td
                          dir="ltr"
                          className={`px-3 py-2 tabular-nums ${profitCls(row.BULLION)}`}
                        >
                          {fmt(row.BULLION)}
                        </td>
                        <td
                          dir="ltr"
                          className={`px-3 py-2 tabular-nums ${profitCls(row.KASR)}`}
                        >
                          {fmt(row.KASR)}
                        </td>
                        <td
                          dir="ltr"
                          className={`px-3 py-2 tabular-nums ${profitCls(row.WORKSHOP)}`}
                        >
                          {fmt(row.WORKSHOP)}
                        </td>
                      </>
                    )}
                    <td
                      dir="ltr"
                      className={`px-3 py-2 font-semibold tabular-nums ${profitCls(type === "all" ? row.total : row[type])}`}
                    >
                      {fmt(type === "all" ? row.total : row[type])}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

export { ProfitPanel };
