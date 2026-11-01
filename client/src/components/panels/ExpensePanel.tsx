import React, { useCallback, useEffect, useState } from "react";
import { History, Loader2, Trash2, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type Expense,
  type ExpenseCategory,
  type PagedExpenses,
} from "@/lib/types";
import { Modal } from "@/components/sales/Modal";
import { btn, cardCls, inputCls, labelCls } from "@/constants/sales";
import { fmt, num, valid } from "@/utils/sales";

function expenseTitle(e: Expense): string {
  if (e.category === "GOAL" && e.goalName) return `هدف · ${e.goalName}`;
  return EXPENSE_CATEGORY_LABELS[e.category];
}

export function ExpensePanel({ branchId }: { branchId: number }) {
  const [category, setCategory] = useState<ExpenseCategory>("OTHER");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);
  const pageSize = 8;

  const load = useCallback(
    async (p = page) => {
      setLoading(true);
      try {
        const q = new URLSearchParams({
          page: String(p),
          limit: String(pageSize),
        });
        const data = await api.get<PagedExpenses>(
          `/branches/${branchId}/expenses?${q.toString()}`,
        );
        setExpenses(data.items);
        setTotal(data.pagination.total);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "تعذر جلب المصروفات");
      } finally {
        setLoading(false);
      }
    },
    [branchId, page],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const s = getSocket();
    const onCreated = () => load();
    const onUpdated = () => load();
    const onDeleted = () => load();
    s.on("expense:created", onCreated);
    s.on("expense:updated", onUpdated);
    s.on("expense:deleted", onDeleted);
    return () => {
      s.off("expense:created", onCreated);
      s.off("expense:updated", onUpdated);
      s.off("expense:deleted", onDeleted);
    };
  }, [load]);

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const amt = num(amount);

  async function removeExpense(e: Expense) {
    setDeleting(true);
    try {
      await api.delete(`/branches/${branchId}/expenses/${e.id}`);
      toast.success("تم حذف المصروف");
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر حذف المصروف");
    } finally {
      setDeleting(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid(amt)) {
      toast.error("أدخل مبلغ المصروف");
      return;
    }
    if (!category) {
      toast.error("اختر نوع مصروف");
      return;
    }
    setSaving(true);
    try {
      await api.post(`/branches/${branchId}/expenses`, {
        category,
        amount: amt,
        note: note.trim() || null,
      });
      toast.success("تم تسجيل المصروف");
      setAmount("");
      setNote("");
      setPage(1);
      load(1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تسجيل المصروف");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Wallet className="h-4 w-4" />
            مصروفات
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            الإيجار، الكهرباء، المية، المنظفات، أدوات التلميع، اليومية... تُخصم
            من مبيعات الفرع في نفس يوم تسجيلها.
          </p>
        </div>
        <div className="space-y-5 p-5">
          <div className="space-y-2">
            <label className={labelCls}>نوع المصروف</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {EXPENSE_CATEGORIES.filter((c) => c !== "GOAL").map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  aria-pressed={category === c}
                  className={
                    category === c
                      ? "flex min-h-11 items-center justify-center rounded-xl border-2 border-primary bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
                      : "flex min-h-11 items-center justify-center rounded-xl border border-input bg-card px-3 py-2 text-sm font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground"
                  }
                >
                  {EXPENSE_CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:max-w-md">
            <div className="space-y-1.5">
              <label className={labelCls} htmlFor="ex-amount">
                المبلغ (جنيه)
              </label>
              <input
                id="ex-amount"
                dir="ltr"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className={inputCls}
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className={labelCls} htmlFor="ex-note">
                ملاحظات (اختياري)
              </label>
              <input
                id="ex-note"
                className={inputCls}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثال: فاتورة مايو"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className={`${btn.primary} w-full sm:max-w-md`}
          >
            {saving ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Wallet className="h-5 w-5" />
            )}
            {saving ? "جارٍ التسجيل..." : "تسجيل المصروف"}
          </button>
        </div>
      </form>

      <section className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <History className="h-4 w-4" />
            سجل المصروفات
          </h2>
        </div>
        <div className="space-y-3 p-5">
          {loading && expenses.length === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-16 w-full animate-pulse rounded-xl border bg-muted/50"
                />
              ))}
            </div>
          ) : expenses.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Wallet className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                لا توجد مصروفات مسجلة بعد
              </p>
            </div>
          ) : (
            <>
              {expenses.map((e) => (
                <div key={e.id} className="rounded-xl border bg-muted/30 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{expenseTitle(e)}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(e.createdAt).toLocaleString("ar-EG")} ·{" "}
                        {e.user?.name ?? "—"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <p
                        dir="ltr"
                        className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400"
                      >
                        − {fmt(e.amount)} جنيه
                      </p>
                      {e.goalPaymentId == null && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(e)}
                          className={btn.icon}
                          aria-label="حذف المصروف"
                          title="حذف المصروف"
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </button>
                      )}
                    </div>
                  </div>
                  {e.note && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      ملاحظة: {e.note}
                    </p>
                  )}
                </div>
              ))}

              {total > pageSize && (
                <div className="flex items-center justify-between pt-1">
                  <p className="text-sm text-muted-foreground">
                    صفحة {page} من {pages}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className={btn.outline}
                    >
                      السابق
                    </button>
                    <button
                      type="button"
                      disabled={page >= pages}
                      onClick={() => setPage((p) => p + 1)}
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

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
      >
        <div className="flex items-center justify-between pb-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Trash2 className="h-5 w-5 text-red-600" />
            حذف المصروف
          </h2>
          <button
            type="button"
            disabled={deleting}
            onClick={() => setDeleteTarget(null)}
            className={btn.icon}
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-muted-foreground">
          هل تريد حذف مصروف «
          {deleteTarget ? EXPENSE_CATEGORY_LABELS[deleteTarget.category] : ""}»
          بقيمة <b dir="ltr">{deleteTarget ? fmt(deleteTarget.amount) : ""}</b>{" "}
          جنيه؟ لن يُخصم من مبيعات اليوم بعد الحذف.
        </p>
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            disabled={deleting}
            onClick={() => deleteTarget && removeExpense(deleteTarget)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
          >
            {deleting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Trash2 className="h-5 w-5" />
            )}
            {deleting ? "جارٍ الحذف..." : "تأكيد الحذف"}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => setDeleteTarget(null)}
            className={`${btn.outline} w-full`}
          >
            إلغاء
          </button>
        </div>
      </Modal>
    </div>
  );
}
