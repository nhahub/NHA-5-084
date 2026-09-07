import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CircleCheck,
  Clock,
  Loader2,
  Lock,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/sales/Modal";
import { EmptyBox, Pager, SkeletonRows } from "@/components/sales/Feedback";
import { btn, cardCls, inputCls } from "@/constants/sales";
import { fmt, round2, timeAgoAr } from "@/utils/sales";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import type { PagedSales, Sale } from "@/lib/types";

// يبحث محليًا لتخفيف الضغط على الخادم: نجلب الحجوزات أولًا ثم نفلترها بالرقم/الاسم/الهاتف
const FETCH_PAGE = 100;
const MAX_FETCH_PAGES = 10;
const pageSize = 10;

function ReservationsPanel({ branchId }: { branchId: number }) {
  const [all, setAll] = useState<Sale[]>([]);
  const [fetchedTotal, setFetchedTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  const [completeTarget, setCompleteTarget] = useState<Sale | null>(null);
  const [completing, setCompleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      let acc: Sale[] = [];
      let lastTotal = 0;
      for (let p = 1; p <= MAX_FETCH_PAGES; p++) {
        const q = new URLSearchParams({
          page: String(p),
          limit: String(FETCH_PAGE),
          reservedOnly: "true",
        });
        const data = await api.get<PagedSales>(
          `/branches/${branchId}/sales?${q.toString()}`,
        );
        acc = acc.concat(data.items);
        lastTotal = data.pagination.total;
        if (data.items.length < FETCH_PAGE) break;
      }
      setAll(acc);
      setFetchedTotal(lastTotal);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر جلب الحجوزات");
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  useEffect(() => {
    const s = getSocket();
    const refresh = () => load();
    s.on("sale:created", refresh);
    s.on("sale:completed", refresh);
    s.on("sale:returned", refresh);
    return () => {
      s.off("sale:created", refresh);
      s.off("sale:completed", refresh);
      s.off("sale:returned", refresh);
    };
  }, [load]);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return all;
    return all.filter((s) => {
      const id = String(s.id);
      const name = (s.customerName ?? "").toLowerCase();
      const phone = (s.customerPhone ?? "").toLowerCase();
      return (
        id.includes(q) || name.includes(q) || phone.includes(q)
      );
    });
  }, [all, q]);

  const paged = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page],
  );

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));

  async function doComplete() {
    if (!completeTarget) return;
    setCompleting(true);
    try {
      const res = await api.post<{ sale: Sale; balance: number }>(
        `/branches/${branchId}/sales/${completeTarget.id}/complete`,
        {},
      );
      toast.success(
        `تم إتمام الحجز #${completeTarget.id} — سداد ${fmt(res.balance)} جنيه`,
      );
      setCompleteTarget(null);
      setPage(1);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر إتمام الحجز");
    } finally {
      setCompleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className={cardCls}>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              className={`${inputCls} h-11 ps-10 text-sm`}
              placeholder="بحث برقم الفاتورة أو اسم العميل أو الهاتف..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="بحث برقم الفاتورة أو اسم العميل أو الهاتف"
            />
          </div>
          <p className="text-sm text-muted-foreground">
            {fetchedTotal} حجز معلّق
          </p>
        </div>
      </section>

      {loading && all.length === 0 ? (
        <SkeletonRows />
      ) : paged.length === 0 ? (
        <EmptyBox
          text={
            search.trim()
              ? "لا توجد حجوزات مطابقة للبحث"
              : "لا توجد حجوزات معلّقة"
          }
        />
      ) : (
        <div className="space-y-3">
          {paged.map((s) => (
            <section key={s.id} className={cardCls}>
              <div className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10">
                      <Lock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div>
                      <p className="font-semibold">
                        حجز فاتورة #{s.id}
                        <span className="ms-2 text-xs font-normal text-muted-foreground">
                          {new Date(s.createdAt).toLocaleString("ar-EG")}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {s.customerName || s.customerPhone
                          ? `العميل: ${s.customerName ?? "—"}${s.customerPhone ? ` · ${s.customerPhone}` : ""}`
                          : "لا يوجد اسم أو رقم مسجّل على الحجز"}
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        <Clock className="h-3 w-3" />
                        محجوز {timeAgoAr(s.createdAt)} — {s.items.length} قطعة
                      </p>
                    </div>
                  </div>
                  <div className="text-end">
                    <p dir="ltr" className="text-lg font-bold tabular-nums">
                      {fmt(s.total)}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        جنيه
                      </span>
                    </p>
                    <p
                      dir="ltr"
                      className="text-[11px] tabular-nums text-muted-foreground"
                    >
                      مدفوع {fmt(s.paidAmount)}
                    </p>
                    <p
                      dir="ltr"
                      className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400"
                    >
                      متبقي {fmt(s.remainingAmount)}
                    </p>
                  </div>
                </div>
                {s.reservationNote && (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400">
                    ملاحظة الحجز: {s.reservationNote}
                  </p>
                )}
                {(() => {
                  const wsProfit = s.items
                    .filter(
                      (i) =>
                        i.category.categoryType === "WORKSHOP" && !i.returned,
                    )
                    .reduce(
                      (a, i) => a + (i.price - (i.workshopShare ?? 0)),
                      0,
                    );
                  if (wsProfit <= 0) return null;
                  return (
                    <p
                      dir="ltr"
                      className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-semibold tabular-nums text-primary"
                    >
                      ربح الورشة المتوقع عند الإتمام: {fmt(round2(wsProfit))}{" "}
                      جنيه
                    </p>
                  );
                })()}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setCompleteTarget(s)}
                    className={`${btn.primary} h-10 flex-1 sm:flex-none`}
                  >
                    <CircleCheck className="h-4 w-4" />
                    إتمام عملية الشراء
                  </button>
                </div>
              </div>
            </section>
          ))}
          {filtered.length > pageSize && (
            <Pager
              page={page}
              pages={pages}
              onPrev={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => p + 1)}
            />
          )}
        </div>
      )}

      <Modal
        open={Boolean(completeTarget)}
        onClose={() => {
          if (!completing) setCompleteTarget(null);
        }}
      >
        <div className="flex items-center justify-between pb-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CircleCheck className="h-5 w-5 text-emerald-600" />
            إتمام عملية الشراء
          </h2>
          <button
            type="button"
            onClick={() => !completing && setCompleteTarget(null)}
            className={btn.icon}
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {completeTarget && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              حجز فاتورة <b>#{completeTarget.id}</b>
              {completeTarget.customerName
                ? ` للعميل ${completeTarget.customerName}`
                : ""}{" "}
              محجوزة منذ <b>{timeAgoAr(completeTarget.createdAt)}</b>.
            </p>
            <div className="space-y-1.5 rounded-xl border bg-muted/40 p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">إجمالي الفاتورة</span>
                <b dir="ltr" className="tabular-nums">
                  {fmt(completeTarget.total)} جنيه
                </b>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  المدفوع (عند الحجز)
                </span>
                <b dir="ltr" className="tabular-nums">
                  {fmt(completeTarget.paidAmount)} جنيه
                </b>
              </div>
              <div className="flex items-center justify-between border-t pt-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                <span>المتبقي للسداد الآن</span>
                <b dir="ltr" className="tabular-nums">
                  {fmt(completeTarget.remainingAmount)} جنيه
                </b>
              </div>
            </div>
            {(() => {
              const wsProfit = completeTarget.items
                .filter(
                  (i) => i.category.categoryType === "WORKSHOP" && !i.returned,
                )
                .reduce((a, i) => a + (i.price - (i.workshopShare ?? 0)), 0);
              if (wsProfit <= 0) return null;
              return (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      ربح الورشة المتوقع
                    </span>
                    <b dir="ltr" className="tabular-nums text-primary">
                      {fmt(round2(wsProfit))} جنيه
                    </b>
                  </div>
                </div>
              );
            })()}
            <p className="text-xs text-muted-foreground">
              سيُضاف مبلغ <b>{fmt(completeTarget.remainingAmount)}</b> جنيه إلى
              مبيعات اليوم ويظهر في سجل المبيعات بصفة «باقي حساب».
            </p>
          </div>
        )}
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            disabled={completing}
            onClick={doComplete}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
          >
            {completing ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <CircleCheck className="h-5 w-5" />
            )}
            {completing ? "جارٍ الإتمام..." : "تأكيد إتمام الشراء"}
          </button>
          <button
            type="button"
            disabled={completing}
            onClick={() => setCompleteTarget(null)}
            className={`${btn.outline} w-full`}
          >
            إلغاء
          </button>
        </div>
      </Modal>
    </div>
  );
}

export { ReservationsPanel };