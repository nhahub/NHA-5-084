import { memo } from "react";
import { CalendarClock, CircleAlert, CircleCheck, FileText, Gem, History, Info, MessageCircle, Pencil, Printer, Undo2, UserRound, X } from "lucide-react";
import { badge, btn, cardCls } from "@/constants/sales";
import { fmt, printReceipt, round2, whatsappSale } from "@/utils/sales";
import { StatusBadge } from "@/components/sales/StatusBadge";
import { PaymentBadges } from "@/components/sales/PaymentChips";
import type { Sale } from "@/lib/types";

export const HistoryList = memo(function HistoryList({
  sales,
  loading,
  total,
  page,
  pages,
  onPrev,
  onNext,
  branchName,
  onReturnSale,
  onReturnItem,
  onEditSale,
}: {
  sales: Sale[];
  loading: boolean;
  total: number;
  page: number;
  pages: number;
  onPrev: () => void;
  onNext: () => void;
  branchName?: string;
  onReturnSale?: (sale: Sale) => void;
  onReturnItem?: (sale: Sale, item: Sale["items"][number]) => void;
  onEditSale?: (sale: Sale) => void;
}) {
  if (loading && sales.length === 0) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-24 w-full animate-pulse rounded-2xl border bg-muted/50"
          />
        ))}
      </div>
    );
  }
  if (sales.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed py-16 text-center">
        <History className="h-10 w-10 text-muted-foreground" />
        <p className="font-medium">لا توجد مبيعات مسجلة لهذا الفرع</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {sales.map((s) => {
        const returnedValue = s.items
          .filter((i) => i.returned)
          .reduce((a, i) => a + (i.price ?? 0), 0);
        const editable =
          s.status !== "RETURNED" && !s.items.some((i) => i.returned);
        const isReserved = s.status === "RESERVED";
        const isReturned = s.status === "RETURNED";
        const profit = s.items
          .filter(
            (i) =>
              !i.returned &&
              (i.category.categoryType === "ITEM" ||
                i.category.categoryType === "BULLION"),
          )
          .reduce((a, i) => a + (i.profit ?? 0), 0);
        return (
          <section key={s.id} className={`${cardCls} overflow-hidden`}>
            {/* ═══ الترويسة: الهوية + الحالة ═══ */}
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 p-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/15 to-primary/5 text-primary">
                  <Gem className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    بيعة #{s.id}
                    <StatusBadge status={s.status} />
                    {s.editedAt && (
                      <span
                        className={`${badge.outline} border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400`}
                      >
                        <Pencil className="h-3 w-3" />
                        معدلة
                      </span>
                    )}
                  </p>
                  <div className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <CalendarClock className="h-3.5 w-3.5" />
                      {new Date(s.createdAt).toLocaleString("ar-EG")}
                      {s.user?.name ? <> · {s.user.name}</> : null}
                    </span>
                    {(s.customerName || s.customerPhone) && (
                      <span className="flex items-center gap-1.5">
                        <UserRound className="h-3.5 w-3.5" />
                        {s.customerName ?? ""}
                        {s.customerPhone ? ` — ${s.customerPhone}` : ""}
                      </span>
                    )}
                  </div>
                  {s.editReason && (
                    <p className="mt-1.5 flex items-start gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-700 dark:text-amber-400">
                      <Pencil className="mt-0.5 h-3 w-3 shrink-0" />
                      سبب التعديل: {s.editReason}
                    </p>
                  )}
                </div>
              </div>

              {/* ملخص مالي */}
              <div
                className={`flex shrink-0 flex-col items-end gap-1 rounded-xl px-4 py-2.5 ${
                  isReturned ? "bg-red-500/10" : "bg-muted/50"
                }`}
              >
                <span className="text-[11px] font-medium text-muted-foreground">
                  {isReturned ? "قيمة المرتجع" : "إجمالي البيعة"}
                </span>
                <p
                  dir="ltr"
                  className={`text-xl font-bold leading-tight tabular-nums ${
                    isReturned
                      ? "text-red-600 dark:text-red-400"
                      : "text-foreground"
                  }`}
                >
                  {fmt(isReturned ? returnedValue : s.total)}{" "}
                  <span className="text-xs font-medium">ج.م</span>
                </p>
                {!isReturned && profit !== 0 && (
                  <p
                    dir="ltr"
                    className={`text-xs font-semibold tabular-nums ${
                      profit > 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    الربح {profit > 0 ? "+" : ""}
                    {fmt(profit)} ج.م
                  </p>
                )}
                {isReserved && (
                  <p
                    dir="ltr"
                    className="text-xs tabular-nums text-muted-foreground"
                  >
                    مدفوع <b className="font-semibold">{fmt(s.paidAmount)}</b> ·
                    متبقي{" "}
                    <b className="font-semibold">{fmt(s.remainingAmount)}</b>
                  </p>
                )}
                {!isReturned && returnedValue > 0 && (
                  <p
                    dir="ltr"
                    className="text-xs font-semibold tabular-nums text-red-600 dark:text-red-400"
                  >
                    مرتجع جزئي {fmt(returnedValue)} ج.م
                  </p>
                )}
              </div>
            </header>

            {/* ═══ ملاحظات الحالة ═══ */}
            <div className="space-y-2 px-5 pt-4">
              {s.returnReason && (
                <p className="flex items-start gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-700 dark:text-red-400">
                  <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  سبب الإرجاع: {s.returnReason}
                </p>
              )}
              {s.reservationNote && (
                <p className="flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ملاحظة حجز: {s.reservationNote}
                </p>
              )}
              {s.wasReserved && s.status === "COMPLETED" && (
                <p className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <CircleCheck className="h-3.5 w-3.5" />
                  استُلمت بعد حجز — باقي الحساب المسدد عند الاستلام
                  <b dir="ltr" className="font-semibold tabular-nums">
                    {fmt(round2((s.total ?? 0) - (s.depositAmount ?? 0)))} ج.م
                  </b>
                </p>
              )}
            </div>

            {/* ═══ الأصناف ═══ */}
            <div className="mt-4 overflow-hidden px-5 pb-5">
              <div className="flex items-center justify-between px-1 pb-2">
                <span className="text-xs font-semibold text-muted-foreground">
                  الأصناف ({s.items.length})
                </span>
              </div>
              <ul className="divide-y divide-border rounded-xl border">
                {s.items.map((it) => (
                  <li
                    key={it.id}
                    className={`flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between ${
                      it.returned ? "bg-muted/30 opacity-60" : ""
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-1.5 text-sm">
                      <span className="font-medium">{it.category.name}</span>
                      <span className={badge.secondary}>
                        {it.category.categoryType === "ITEM"
                          ? "فضة"
                          : it.category.categoryType === "BULLION"
                            ? "سبيكة"
                            : "ورشة"}
                      </span>
                      {it.bullionTypeName && (
                        <span className={badge.outline}>
                          {it.bullionTypeName}
                        </span>
                      )}
                      {it.carat && it.category.categoryType !== "BULLION" && (
                        <span className={badge.outline}>{it.carat}</span>
                      )}
                      {it.returned && (
                        <span
                          className={`${badge.outline} border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400`}
                        >
                          <X className="h-3 w-3" />
                          مرتجع
                          {it.returnReason && `: ${it.returnReason}`}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center justify-between gap-2 sm:justify-end">
                      <span
                        dir="ltr"
                        className="truncate text-xs tabular-nums text-muted-foreground"
                      >
                        {it.category.categoryType === "BULLION"
                          ? `${it.bullionCount} × ${fmt(it.weightPerBullion ?? 0)} جم = ${fmt(it.originalGrams ?? it.weightGrams)} جم خام`
                          : it.weightGrams > 0
                            ? `${fmt(it.weightGrams)} جم × ${fmt(it.pricePerGram)}`
                            : ""}
                      </span>
                      <span
                        dir="ltr"
                        className="shrink-0 text-sm font-semibold tabular-nums"
                      >
                        {fmt(it.price)}{" "}
                        <span className="text-[11px] font-medium text-muted-foreground">
                          ج.م
                        </span>
                      </span>
                      {s.status !== "RETURNED" &&
                        !it.returned &&
                        onReturnItem && (
                          <button
                            type="button"
                            onClick={() => onReturnItem(s, it)}
                            className={`${btn.outline} h-7 shrink-0 gap-1 px-2 text-[11px] text-red-600 hover:text-red-700 dark:text-red-400`}
                          >
                            <Undo2 className="h-3 w-3" />
                            إرجاع
                          </button>
                        )}
                    </span>
                  </li>
                ))}
              </ul>

              {s.note && (
                <p className="mt-2 flex items-start gap-1.5 px-1 text-xs text-muted-foreground">
                  <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {s.note}
                </p>
              )}
            </div>

            {/* ═══ الإجراءات ═══ */}
            <div className="flex flex-wrap items-center gap-2 border-t border-border/60 bg-muted/20 px-5 py-3">
              <PaymentBadges methods={s.paymentMethods} />
              <div className="ms-auto flex flex-wrap items-center gap-2">
                {branchName && (
                  <button
                    type="button"
                    onClick={() => printReceipt(s, branchName)}
                    className={btn.icon}
                    title="طباعة الإيصال"
                    aria-label="طباعة الإيصال"
                  >
                    <Printer className="h-4 w-4" />
                  </button>
                )}
                {branchName && s.customerPhone && (
                  <button
                    type="button"
                    onClick={() => whatsappSale(s, branchName)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white transition-colors hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                    title="إرسال الفاتورة عبر واتساب"
                    aria-label="إرسال الفاتورة عبر واتساب"
                  >
                    <MessageCircle className="h-4 w-4" />
                  </button>
                )}
                {editable && onEditSale && (
                  <button
                    type="button"
                    onClick={() => onEditSale(s)}
                    className={`${btn.outline} h-8 gap-1 px-3 text-xs text-amber-700 hover:text-amber-800 dark:text-amber-400`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    تعديل
                  </button>
                )}
                {s.status !== "RETURNED" && onReturnSale && (
                  <button
                    type="button"
                    onClick={() => onReturnSale(s)}
                    className={`${btn.outline} h-8 gap-1 px-3 text-xs text-red-600 hover:text-red-700 dark:text-red-400`}
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    إرجاع الفاتورة
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })}

      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          إجمالي {total} بيعة — صفحة {page} من {pages}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onPrev}
            disabled={page <= 1}
            className={btn.outline}
          >
            السابق
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={page >= pages}
            className={btn.outline}
          >
            التالي
          </button>
        </div>
      </div>
    </div>
  );
});

