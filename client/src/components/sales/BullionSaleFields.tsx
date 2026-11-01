import { ChevronDown } from "lucide-react";
import { inputCls, labelCls } from "@/constants/sales";
import { fmt, num, round2, round3, valid } from "@/utils/sales";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import type { BullionStockItem } from "@/lib/types";

export function BullionSaleFields({
  stock,
  pick,
  setPick,
  count,
  setCount,
  ppg,
  setPpg,
  price,
  setPrice,
}: {
  stock: BullionStockItem[];
  pick: string;
  setPick: (v: string) => void;
  count: string;
  setCount: (v: string) => void;
  ppg: string;
  setPpg: (v: string) => void;
  price: string;
  setPrice: (v: string) => void;
}) {
  const picked = stock.find((s) => String(s.id) === pick) ?? null;
  const c = num(count);
  const g = num(ppg);
  const original =
    picked && valid(c) ? round3(c * picked.weightPerBullion) : null;
  const refined = original != null ? round3((original / 925) * 999) : null;
  const autoTotal = original != null && valid(g) ? round2(original * g) : null;
  const typed = num(price);
  const totalPrice = valid(typed) ? round2(typed) : autoTotal;
  const totalRefined = stock.reduce((a, s) => a + s.refinedGrams, 0);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className={labelCls}>السبيكة من المخزون</label>
        {stock.length > 0 && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs">
            إجمالي رصيد السبائك المحيّف بالفرع:{" "}
            <b dir="ltr">
              <AnimatedNumber value={totalRefined} format={fmt} />
            </b>{" "}
            جم
          </div>
        )}
        <div className="relative">
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            disabled={stock.length === 0}
            className={`${inputCls} appearance-none pe-10 ${stock.length === 0 ? "text-muted-foreground" : ""}`}
          >
            <option value="" disabled>
              {stock.length === 0 ? "لا توجد سبائك في مخزون الفرع" : "اختر..."}
            </option>
            {stock.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.bullionTypeName ?? "سبائك"} — {fmt(s.weightPerBullion)} جم
                (متوفر {s.count} · محيّف {fmt(s.refinedGrams)} جم)
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        </div>
        {stock.length === 0 && (
          <p className="text-xs text-muted-foreground">
            أضف السبائك للمخزون من صفحة رصيد الفضة أولاً، أو اختر فرعاً آخر به
            سبائك.
          </p>
        )}
      </div>

      {picked && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="bc" className={labelCls}>
                العدد
              </label>
              <input
                id="bc"
                dir="ltr"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                className={inputCls}
                placeholder="1"
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                المتوفر في المخزون: {picked.count} سبيكة · المحيّف{" "}
                {fmt(picked.refinedGrams)} جم (الخام {fmt(picked.totalWeight)}{" "}
                جم)
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="bg" className={labelCls}>
                سعر الجرام (الوزن الخام)
              </label>
              <input
                id="bg"
                dir="ltr"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className={inputCls}
                placeholder="2000.00"
                value={ppg}
                onChange={(e) => setPpg(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="bt" className={labelCls}>
              الإجمالي (يمكن تعديله يدويًا)
            </label>
            <input
              id="bt"
              dir="ltr"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className={inputCls}
              placeholder={
                autoTotal != null ? `${fmt(autoTotal)} · تلقائي` : "0.00"
              }
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
            {autoTotal != null && (
              <p className="text-[11px] text-muted-foreground">
                الحساب التلقائي: {fmt(autoTotal)} ج (اتركه فارغًا لاستخدامه)
              </p>
            )}
          </div>

          {original != null && (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border bg-muted/40 px-3 py-2.5 text-center">
                <p className="text-[11px] text-muted-foreground">الوزن الخام</p>
                <p dir="ltr" className="text-sm font-bold tabular-nums">
                  {fmt(original)} جم
                </p>
              </div>
              <div className="rounded-xl border bg-emerald-500/10 px-3 py-2.5 text-center">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  بعد التحييف
                </p>
                <p
                  dir="ltr"
                  className="text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400"
                >
                  {refined != null ? `${fmt(refined)} جم` : "—"}
                </p>
              </div>
              <div className="rounded-xl border bg-primary/10 px-3 py-2.5 text-center">
                <p className="text-[11px] text-primary">الإجمالي</p>
                <p
                  dir="ltr"
                  className="text-sm font-bold tabular-nums text-primary"
                >
                  {totalPrice != null ? `${fmt(totalPrice)} ج` : "—"}
                </p>
              </div>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            السعر = الوزن الخام ({fmt(picked.weightPerBullion)} جم × العدد) ×
            سعر الجرام، ويُخصم الوزن المحيّف من رصيد السبائك.
          </p>
        </div>
      )}
    </div>
  );
}
