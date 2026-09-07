import { useCallback, useEffect, useState } from "react";
import { Clock, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyBox, Pager, SkeletonRows } from "@/components/sales/Feedback";
import { badge, cardCls } from "@/constants/sales";
import { fmt, timeAgoAr } from "@/utils/sales";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import type { PagedSales, Sale } from "@/lib/types";

function ReturnsPanel({ branchId }: { branchId: number }) {
  const [returns, setReturns] = useState<Sale[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const pageSize = 10;

  const load = useCallback(
    async (p = page) => {
      setLoading(true);
      try {
        const q = new URLSearchParams({
          page: String(p),
          limit: String(pageSize),
        });
        q.set("hasReturns", "true");
        const data = await api.get<PagedSales>(
          `/branches/${branchId}/sales?${q.toString()}`,
        );
        setReturns(data.items);
        setTotal(data.pagination.total);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "تعذر جلب المرتجعات");
      } finally {
        setLoading(false);
      }
    },
    [branchId, page],
  );

  useEffect(() => {
    load(1);
  }, [load]);

  useEffect(() => {
    const s = getSocket();
    const refresh = () => load(1);
    s.on("sale:returned", refresh);
    return () => {
      s.off("sale:returned", refresh);
    };
  }, [load]);

  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      {loading && returns.length === 0 ? (
        <SkeletonRows />
      ) : returns.length === 0 ? (
        <EmptyBox text="لا توجد مرتجعات" />
      ) : (
        <div className="space-y-3">
          {returns.map((s) => {
            const returnedItems = s.items.filter((it) => it.returned);
            const fullReturn = s.status === "RETURNED";
            return (
              <section key={s.id} className={cardCls}>
                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/10">
                        <Undo2 className="h-5 w-5 text-red-600 dark:text-red-400" />
                      </div>
                      <div>
                        <p className="font-semibold">
                          فاتورة #{s.id}
                          <span className={`${badge.outline} ms-2`}>
                            {fullReturn ? "مرتجعة بالكامل" : "مرتجع جزئي"}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(s.createdAt).toLocaleString("ar-EG")} ·{" "}
                          {s.customerName || s.customerPhone
                            ? `${s.customerName ?? "—"}${s.customerPhone ? ` · ${s.customerPhone}` : ""}`
                            : "لا يوجد اسم أو رقم"}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400">
                          <Clock className="h-3 w-3" />
                          تم الإرجاع {timeAgoAr(s.returnedAt ?? s.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-0.5">
                      {s.status !== "RETURNED" && s.total > 0 && (
                        <p
                          dir="ltr"
                          className="text-[11px] tabular-nums text-muted-foreground"
                        >
                          متبقي بعد الإرجاع {fmt(s.total)}
                        </p>
                      )}
                      <p className="text-xs text-red-600 dark:text-red-400">
                        قيمة المرتجع
                      </p>
                      <p
                        dir="ltr"
                        className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400"
                      >
                        {fmt(
                          returnedItems.reduce(
                            (a, it) => a + (it.price ?? 0),
                            0,
                          ),
                        )}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          جنيه
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="divide-y rounded-xl border">
                    {s.items.map((it) => (
                      <div
                        key={it.id}
                        className={`flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm ${it.returned ? "" : "opacity-50"}`}
                      >
                        <span className="flex flex-wrap items-center gap-1.5">
                          {it.category.name}
                          {!it.returned && (
                            <span className={badge.secondary}>لم يُرجع</span>
                          )}
                          {it.returned && (
                            <span className={badge.outline}>مرتجع</span>
                          )}
                        </span>
                        <span className="flex flex-col items-end gap-0.5">
                          <span
                            dir="ltr"
                            className="text-xs tabular-nums text-muted-foreground"
                          >
                            {fmt(it.price)} جنيه
                          </span>
                          {it.returned && it.returnReason && (
                            <span className="text-[11px] text-red-600 dark:text-red-400">
                              السبب: {it.returnReason}
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                  {fullReturn && s.returnReason && (
                    <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-700 dark:text-red-400">
                      سبب الإرجاع: {s.returnReason}
                    </p>
                  )}
                </div>
              </section>
            );
          })}
          {total > pageSize && (
            <Pager
              page={page}
              pages={pages}
              onPrev={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => p + 1)}
            />
          )}
        </div>
      )}
    </div>
  );
}

export { ReturnsPanel };
