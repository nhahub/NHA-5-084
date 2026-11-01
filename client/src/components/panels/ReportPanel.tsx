import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BarChart3, Loader2, Trash2, Undo2, X } from "lucide-react";
import { FadeIn, Stagger, StaggerItem } from "@/components/motion";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { DateFilter, todayDateFilter, type DateFilterState } from "@/components/DateFilter";
import { Modal } from "@/components/sales/Modal";
import { DeliveryCard, ExpenseCard, PurchaseCard } from "@/components/sales/cards";
import { EmptyBox, Pager, SkeletonRows } from "@/components/sales/Feedback";
import { Stat } from "@/components/sales/Stat";
import { btn, cardCls, inputCls, labelCls, REPORT_SUBS } from "@/constants/sales";
import { fmt } from "@/utils/sales";
import { EXPENSE_CATEGORY_LABELS } from "@/lib/types";
import type { Category, Expense, PagedExpenses, PagedSales, PagedScrapDeliveries, PagedScrapPurchases, ReportSummary, Sale, SaleStatus, ScrapDelivery, ScrapPurchase } from "@/lib/types";
import type { ReportSub } from "@/types/sales";
import { ProfitPanel } from "@/components/panels/ProfitPanel";
import { SaleEditModal } from "@/components/panels/SaleEditModal";
import { DetailedReportModal } from "@/components/panels/DetailedReportModal";
import { HistoryList } from "@/components/sales/HistoryList";

export function ReportPanel({
  branchId,
  branchName,
  categories,
  workshopCategories,
}: {
  branchId: number;
  branchName?: string;
  categories: Category[];
  workshopCategories: Category[];
}) {
  const [dateFilter, setDateFilter] =
    useState<DateFilterState>(todayDateFilter());
  const [saleStatus, setSaleStatus] = useState<SaleStatus | "">("");
  const [sub, setSub] = useState<ReportSub>("sales");
  const [reportOpen, setReportOpen] = useState(false);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [sumLoading, setSumLoading] = useState(false);
  const [pageSize] = useState(10);
  const [listPage, setListPage] = useState(1);
  const [listTotal, setListTotal] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [sales, setSales] = useState<Sale[]>([]);
  const [deliveries, setDeliveries] = useState<ScrapDelivery[]>([]);
  const [purchases, setPurchases] = useState<ScrapPurchase[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [editTarget, setEditTarget] = useState<Sale | null>(null);

  const [returnTarget, setReturnTarget] = useState<Sale | null>(null);
  const [returnItemTarget, setReturnItemTarget] = useState<{
    sale: Sale;
    item: Sale["items"][number];
  } | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returning, setReturning] = useState(false);

  const dateParams = useMemo(
    () => ({ from: dateFilter.from, to: dateFilter.to }),
    [dateFilter.from, dateFilter.to],
  );

  const loadSummary = useCallback(async () => {
    setSumLoading(true);
    try {
      const q = new URLSearchParams({
        from: dateParams.from,
        to: dateParams.to,
      });
      const data = await api.get<ReportSummary>(
        `/branches/${branchId}/reports/summary?${q.toString()}`,
      );
      setSummary(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر جلب ملخص الفترة");
    } finally {
      setSumLoading(false);
    }
  }, [branchId, dateParams.from, dateParams.to]);

  const loadList = useCallback(async () => {
    if (sub === "profit") return;
    setListLoading(true);
    try {
      const q = new URLSearchParams({
        page: String(listPage),
        limit: String(pageSize),
        from: dateParams.from,
        to: dateParams.to,
      });
      if (sub === "sales") {
        if (saleStatus) q.set("status", saleStatus);
        const data = await api.get<PagedSales>(
          `/branches/${branchId}/sales?${q.toString()}`,
        );
        setSales(data.items);
        setListTotal(data.pagination.total);
      } else if (sub === "deliveries") {
        const data = await api.get<PagedScrapDeliveries>(
          `/branches/${branchId}/scrap-deliveries?${q.toString()}`,
        );
        setDeliveries(data.items);
        setListTotal(data.pagination.total);
      } else if (sub === "purchases") {
        const data = await api.get<PagedScrapPurchases>(
          `/branches/${branchId}/scrap-purchases?${q.toString()}`,
        );
        setPurchases(data.items);
        setListTotal(data.pagination.total);
      } else {
        const data = await api.get<PagedExpenses>(
          `/branches/${branchId}/expenses?${q.toString()}`,
        );
        setExpenses(data.items);
        setListTotal(data.pagination.total);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر جلب السجل");
    } finally {
      setListLoading(false);
    }
  }, [branchId, sub, listPage, dateParams.from, dateParams.to, saleStatus]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    const s = getSocket();
    const refresh = () => {
      loadSummary();
      loadList();
    };
    s.on("sale:created", refresh);
    s.on("sale:updated", refresh);
    s.on("sale:returned", refresh);
    s.on("sale:completed", refresh);
    s.on("scrap:created", refresh);
    s.on("scrap:delivered", refresh);
    s.on("expense:created", refresh);
    s.on("expense:updated", refresh);
    s.on("expense:deleted", refresh);
    return () => {
      s.off("sale:created", refresh);
      s.off("sale:updated", refresh);
      s.off("sale:returned", refresh);
      s.off("sale:completed", refresh);
      s.off("scrap:created", refresh);
      s.off("scrap:delivered", refresh);
      s.off("expense:created", refresh);
      s.off("expense:updated", refresh);
      s.off("expense:deleted", refresh);
    };
  }, [loadSummary, loadList]);

  const doReturn = useCallback(
    async (kind: "sale" | "item") => {
      if (!returnTarget && !returnItemTarget) return;
      setReturning(true);
      try {
        const payload = { reason: returnReason.trim() || null };
        if (kind === "sale" && returnTarget) {
          await api.post(
            `/branches/${branchId}/sales/${returnTarget.id}/return`,
            payload,
          );
          toast.success(`تم إرجاع البيعة #${returnTarget.id}`);
        } else if (kind === "item" && returnItemTarget) {
          await api.post(
            `/branches/${branchId}/sales/${returnItemTarget.sale.id}/items/${returnItemTarget.item.id}/return`,
            payload,
          );
          toast.success("تم إرجاع المنتج وإضافة الوزن للمخزون");
        }
        setReturnTarget(null);
        setReturnItemTarget(null);
        setReturnReason("");
        setListPage(1);
        loadSummary();
        loadList();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "تعذر إرجاع الفاتورة");
      } finally {
        setReturning(false);
      }
    },
    [
      branchId,
      returnTarget,
      returnItemTarget,
      returnReason,
      loadSummary,
      loadList,
    ],
  );

  const pages = Math.max(1, Math.ceil(listTotal / pageSize));
  const net = summary?.net;

  const [expenseDeleteTarget, setExpenseDeleteTarget] =
    useState<Expense | null>(null);
  const [expenseDeleting, setExpenseDeleting] = useState(false);

  const removeExpense = useCallback(
    async (e: Expense) => {
      setExpenseDeleting(true);
      try {
        await api.delete(`/branches/${branchId}/expenses/${e.id}`);
        toast.success("تم حذف المصروف");
        setExpenseDeleteTarget(null);
        loadSummary();
        loadList();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "تعذر حذف المصروف");
      } finally {
        setExpenseDeleting(false);
      }
    },
    [branchId, loadSummary, loadList],
  );

  return (
    <div className="space-y-5">
      <section className={cardCls}>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <DateFilter
              value={dateFilter}
              onChange={(v) => {
                setDateFilter(v);
                setListPage(1);
              }}
            />
            {sub === "sales" && (
              <select
                value={saleStatus}
                onChange={(e) => {
                  setSaleStatus(e.target.value as SaleStatus | "");
                  setListPage(1);
                }}
                className={`${inputCls} h-10 w-40 appearance-none pe-8 text-sm`}
                aria-label="حالة البيعة"
              >
                <option value="">كل الحالات</option>
                <option value="COMPLETED">مكتملة</option>
                <option value="RESERVED">محجوزة</option>
                <option value="RETURNED">مرتجعة</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className={`${btn.outline} h-10`}
              title="تقرير مفصل عن كل حركة في الفترة"
            >
              <BarChart3 className="h-4 w-4" />
              التقرير اليومي
            </button>
          </div>
        </div>
      </section>

      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StaggerItem>
          <Stat
            label="البيعة"
            count={summary?.sales.count}
            value={summary?.sales.total}
            tone="emerald"
          />
        </StaggerItem>
        <StaggerItem>
          <Stat
            label="تسليم كسر"
            count={summary?.deliveries.count}
            value={summary?.deliveries.total}
            tone="primary"
          />
        </StaggerItem>
        <StaggerItem>
          <Stat
            label="شراء كسر"
            count={summary?.purchases.count}
            value={summary?.purchases.total}
            tone="amber"
          />
        </StaggerItem>
        <StaggerItem>
          <Stat
            label="المصروفات"
            count={summary?.expenses.count}
            value={summary?.expenses.total}
            tone="red"
          />
        </StaggerItem>
      </Stagger>
      <FadeIn delay={0.1}>
        <div
          className={`rounded-xl border px-4 py-3 ${
            net != null && net < 0
              ? "border-red-500/40 bg-red-500/10"
              : "border-emerald-500/40 bg-emerald-500/10"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p
                className={`text-xs font-medium ${
                  net != null && net < 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-emerald-700 dark:text-emerald-400"
                }`}
              >
                صافي مبيعات الفترة (بيعة + تسليم كسر − شراء كسر − مصروفات)
              </p>
              {sumLoading && summary == null && (
                <p className="text-[11px] text-muted-foreground">
                  جارٍ الحساب...
                </p>
              )}
            </div>
            <p
              dir="ltr"
              className={`text-2xl font-bold tabular-nums ${
                net != null && net < 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              {net != null ? `${net >= 0 ? "+" : ""}${fmt(net)}` : "—"} جنيه
            </p>
          </div>
        </div>
      </FadeIn>

      <div className="flex items-center gap-1 overflow-x-auto rounded-xl border bg-muted/60 p-1">
        {REPORT_SUBS.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-selected={sub === s.key}
            onClick={() => {
              setSub(s.key);
              setListPage(1);
            }}
            className={
              sub === s.key
                ? "flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-background px-4 text-xs font-semibold shadow-sm sm:text-sm"
                : "flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
            }
          >
            {s.label}
          </button>
        ))}
      </div>

      {sub === "sales" ? (
        <div className="space-y-4">
          <HistoryList
            sales={sales}
            loading={listLoading}
            total={listTotal}
            page={listPage}
            pages={pages}
            onPrev={() => setListPage((p) => Math.max(1, p - 1))}
            onNext={() => setListPage((p) => p + 1)}
            branchName={branchName}
            onEditSale={(sale) => setEditTarget(sale)}
            onReturnSale={(sale) => {
              setReturnTarget(sale);
              setReturnReason("");
            }}
            onReturnItem={(sale, item) => {
              setReturnItemTarget({ sale, item });
              setReturnReason("");
            }}
          />
        </div>
      ) : sub === "deliveries" ? (
        <div className="space-y-3">
          {listLoading && deliveries.length === 0 ? (
            <SkeletonRows />
          ) : deliveries.length === 0 ? (
            <EmptyBox text="لا توجد تسليمات كسر في هذه الفترة" />
          ) : (
            deliveries.map((d) => <DeliveryCard key={d.id} d={d} />)
          )}
          {listTotal > pageSize && (
            <Pager
              page={listPage}
              pages={pages}
              onPrev={() => setListPage((p) => Math.max(1, p - 1))}
              onNext={() => setListPage((p) => p + 1)}
            />
          )}
        </div>
      ) : sub === "purchases" ? (
        <div className="space-y-3">
          {listLoading && purchases.length === 0 ? (
            <SkeletonRows />
          ) : purchases.length === 0 ? (
            <EmptyBox text="لا توجد مشتريات كسر في هذه الفترة" />
          ) : (
            purchases.map((p) => <PurchaseCard key={p.id} p={p} />)
          )}
          {listTotal > pageSize && (
            <Pager
              page={listPage}
              pages={pages}
              onPrev={() => setListPage((p) => Math.max(1, p - 1))}
              onNext={() => setListPage((p) => p + 1)}
            />
          )}
        </div>
      ) : sub === "profit" ? (
        <ProfitPanel branchId={branchId} dateParams={dateParams} />
      ) : (
        <div className="space-y-3">
          {listLoading && expenses.length === 0 ? (
            <SkeletonRows />
          ) : expenses.length === 0 ? (
            <EmptyBox text="لا توجد مصروفات في هذه الفترة" />
          ) : (
            expenses.map((e) => (
              <ExpenseCard
                key={e.id}
                e={e}
                onDelete={() => setExpenseDeleteTarget(e)}
              />
            ))
          )}
          {listTotal > pageSize && (
            <Pager
              page={listPage}
              pages={pages}
              onPrev={() => setListPage((p) => Math.max(1, p - 1))}
              onNext={() => setListPage((p) => p + 1)}
            />
          )}
        </div>
      )}

      <Modal
        open={Boolean(returnTarget) || Boolean(returnItemTarget)}
        onClose={() => {
          if (returning) return;
          setReturnTarget(null);
          setReturnItemTarget(null);
          setReturnReason("");
        }}
      >
        <div className="flex items-center justify-between pb-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Undo2 className="h-5 w-5 text-red-600" />
            {returnItemTarget ? "إرجاع منتج من الفاتورة" : "إرجاع الفاتورة"}
          </h2>
          <button
            type="button"
            onClick={() => {
              if (!returning) {
                setReturnTarget(null);
                setReturnItemTarget(null);
                setReturnReason("");
              }
            }}
            className={btn.icon}
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {returnItemTarget ? (
          <p className="text-sm text-muted-foreground">
            سيتم إرجاع منتج «{returnItemTarget.item.category.name}» (بقيمة{" "}
            <b dir="ltr">{fmt(returnItemTarget.item.price)}</b> جنيه) وإضافة
            وزنه إلى مخزون الفضة وتقليل إجمالي الفاتورة.
          </p>
        ) : returnTarget ? (
          <p className="text-sm text-muted-foreground">
            سيتم إرجاع كامل فاتورة البيعة <b>#{returnTarget.id}</b> وإضافة وزن
            الفضة بالكامل إلى المخزون. لا يمكن التراجع عن هذه العملية.
          </p>
        ) : null}
        <div className="mt-4 space-y-1.5">
          <label className={labelCls} htmlFor="return-reason">
            سبب الإرجاع (اختياري)
          </label>
          <input
            id="return-reason"
            className={inputCls}
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            placeholder="مثال: استرجاع العميل للبضاعة"
          />
        </div>
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            disabled={returning}
            onClick={() => doReturn(returnItemTarget ? "item" : "sale")}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
          >
            {returning ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Undo2 className="h-5 w-5" />
            )}
            {returning ? "جارٍ الإرجاع..." : "تأكيد الإرجاع"}
          </button>
          <button
            type="button"
            disabled={returning}
            onClick={() => {
              setReturnTarget(null);
              setReturnItemTarget(null);
              setReturnReason("");
            }}
            className={`${btn.outline} w-full`}
          >
            إلغاء
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(expenseDeleteTarget)}
        onClose={() => !expenseDeleting && setExpenseDeleteTarget(null)}
      >
        <div className="flex items-center justify-between pb-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Trash2 className="h-5 w-5 text-red-600" />
            حذف المصروف
          </h2>
          <button
            type="button"
            disabled={expenseDeleting}
            onClick={() => setExpenseDeleteTarget(null)}
            className={btn.icon}
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-muted-foreground">
          هل تريد حذف مصروف «
          {expenseDeleteTarget
            ? EXPENSE_CATEGORY_LABELS[expenseDeleteTarget.category]
            : ""}
          » بقيمة{" "}
          <b dir="ltr">
            {expenseDeleteTarget ? fmt(expenseDeleteTarget.amount) : ""}
          </b>{" "}
          جنيه؟ لن يُخصم هذا المبلغ من مبيعات اليوم بعد الحذف.
        </p>
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            disabled={expenseDeleting}
            onClick={() =>
              expenseDeleteTarget && removeExpense(expenseDeleteTarget)
            }
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
          >
            {expenseDeleting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Trash2 className="h-5 w-5" />
            )}
            {expenseDeleting ? "جارٍ الحذف..." : "تأكيد الحذف"}
          </button>
          <button
            type="button"
            disabled={expenseDeleting}
            onClick={() => setExpenseDeleteTarget(null)}
            className={`${btn.outline} w-full`}
          >
            إلغاء
          </button>
        </div>
      </Modal>

      <SaleEditModal
        sale={editTarget}
        branchId={branchId}
        categories={categories}
        workshopCategories={workshopCategories}
        onClose={() => setEditTarget(null)}
        onSaved={() => {
          setListPage(1);
          loadSummary();
          loadList();
        }}
      />

      <DetailedReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        branchId={branchId}
        branchName={branchName}
      />
    </div>
  );
}

