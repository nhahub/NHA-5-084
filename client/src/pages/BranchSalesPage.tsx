import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  CircleDollarSign,
  Coins,
  History,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  Send,
  ShoppingCart,
  Sparkles,
  Undo2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { FadeIn, Tap } from "@/components/motion";
import { api } from "@/lib/api";
import { useBranches } from "@/lib/useBranches";
import { useCatalog } from "@/lib/useCatalog";
import { getSocket } from "@/lib/socket";
import { EVENTS } from "@/lib/events";
import {
  SALE_STATUS_LABELS,
  type BullionStockItem,
  type Carat,
  type PaymentMethod,
  type Sale,
  type SaleStatus,
  type Silver,
} from "@/lib/types";
import { Modal } from "@/components/sales/Modal";
import { ExpensePanel } from "@/components/panels/ExpensePanel";
import { ReportPanel } from "@/components/panels/ReportPanel";
import { ReservationsPanel } from "@/components/panels/ReservationsPanel";
import { ReturnsPanel } from "@/components/panels/ReturnsPanel";
import { ScrapDeliveryPanel } from "@/components/panels/ScrapDeliveryPanel";
import { ScrapPurchasePanel } from "@/components/panels/ScrapPurchasePanel";
import { PaymentBadges, PaymentChips } from "@/components/sales/PaymentChips";
import { StatusBadge } from "@/components/sales/StatusBadge";
import { CartList } from "@/components/sales/CartList";
import { BullionSaleFields } from "@/components/sales/BullionSaleFields";
import { SilverStrip } from "@/components/sales/SilverStrip";
import {
  badge,
  btn,
  btnBase,
  cardCls,
  inputCls,
  labelCls,
  TYPE_OPTIONS,
  TYPE_SLUG,
  CARATS,
} from "@/constants/sales";
import {
  fmt,
  num,
  printReceipt,
  round2,
  round3,
  splitPayments,
  valid,
  whatsappSale,
} from "@/utils/sales";
import type { CartItem, CalcField, TypeKey } from "@/types/sales";

export default function BranchSalesPage() {
  const { branchId } = useParams();
  const id = Number(branchId);
  const { branches, loading: branchesLoading } = useBranches();
  const { categories, workshopCategories } = useCatalog();
  const branch = useMemo(
    () => branches.find((b) => b.id === id),
    [branches, id],
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [branchId]);

  const [tab, setTab] = useState<
    | "new"
    | "scrap"
    | "deliver"
    | "expenses"
    | "reservations"
    | "returns"
    | "history"
  >("new");

  const [typeKey, setTypeKey] = useState<TypeKey>("men");
  const [categoryId, setCategoryId] = useState("");
  const [carat, setCarat] = useState<Carat | "">("");
  const [weight, setWeight] = useState("");
  const [ppg, setPpg] = useState("");
  const [price, setPrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [workshopShare, setWorkshopShare] = useState("");

  const [avgCosts, setAvgCosts] = useState<{
    men: number;
    women: number;
    kasr: number;
    bullion: number;
    combined: number;
  } | null>(null);

  const [bullionStock, setBullionStock] = useState<BullionStockItem[]>([]);
  const [bullionPick, setBullionPick] = useState("");
  const [bullionCount, setBullionCount] = useState("");
  const [bullionPpg, setBullionPpg] = useState("");
  const [bullionPrice, setBullionPrice] = useState("");

  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([
    "CASH",
  ]);
  const [note, setNote] = useState("");
  const [saleStatus, setSaleStatus] = useState<SaleStatus>("COMPLETED");
  const [paidAmount, setPaidAmount] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [reservationNote, setReservationNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [lastSale, setLastSale] = useState<Sale | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const loadBullionStock = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) return;
    try {
      const res = await api.get<{ items: BullionStockItem[] }>(
        `/branches/${id}/bullions`,
      );
      setBullionStock(res.items);
      setBullionPick((prev) =>
        prev && res.items.some((s) => String(s.id) === prev) ? prev : "",
      );
    } catch {
      /* ignore */
    }
  }, [id]);

  useEffect(() => {
    loadBullionStock();
  }, [loadBullionStock]);

  useEffect(() => {
    const s = getSocket();
    const onBullion = (p: { branchId: number }) => {
      if (p.branchId !== id) return;
      loadBullionStock();
    };
    s.on("bullion:updated", onBullion);
    return () => {
      s.off("bullion:updated", onBullion);
    };
  }, [id, loadBullionStock]);

  const loadAvgCosts = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) return;
    try {
      const res = await api.get<{
        men: number;
        women: number;
        kasr: number;
        bullion: number;
        combined: number;
      }>(`/branches/${id}/silver/avg-costs`);
      setAvgCosts(res);
    } catch {
      /* ignore */
    }
  }, [id]);

  useEffect(() => {
    loadAvgCosts();
  }, [loadAvgCosts]);

  useEffect(() => {
    const s = getSocket();
    const onStockChange = (p: { branchId: number }) => {
      if (p.branchId !== id) return;
      loadAvgCosts();
    };
    s.on(EVENTS.SILVER_STOCK_UPDATED, onStockChange);
    s.on(EVENTS.SILVER_CONVERT_CREATED, onStockChange);
    s.on(EVENTS.INVOICE_CREATED, onStockChange);
    s.on(EVENTS.INVOICE_PAID, onStockChange);
    return () => {
      s.off(EVENTS.SILVER_STOCK_UPDATED, onStockChange);
      s.off(EVENTS.SILVER_CONVERT_CREATED, onStockChange);
      s.off(EVENTS.INVOICE_CREATED, onStockChange);
      s.off(EVENTS.INVOICE_PAID, onStockChange);
    };
  }, [id, loadAvgCosts]);

  const currentCategories = useMemo(() => {
    if (typeKey === "bullion") return [];
    if (typeKey === "workshop") return workshopCategories;
    const slug = TYPE_SLUG[typeKey];
    return categories.filter((c) => c.type?.slug === slug);
  }, [typeKey, categories, workshopCategories]);

  const selectedCategory =
    currentCategories.find((c) => c.id === Number(categoryId)) ?? null;

  const isSilver = typeKey !== "workshop" && typeKey !== "bullion";
  const isWeightBased = isSilver && selectedCategory?.soldByWeight !== false;
  const isPiece = isSilver && selectedCategory?.soldByWeight === false;

  const clearNumberFields = useCallback(() => {
    setWeight("");
    setPpg("");
    setPrice("");
    setCostPrice("");
    setWorkshopShare("");
  }, []);

  const changeType = useCallback(
    (key: TypeKey) => {
      setTypeKey(key);
      setCategoryId("");
      setCarat("");
      clearNumberFields();
      setBullionPick("");
      setBullionCount("");
      setBullionPpg("");
      setBullionPrice("");
    },
    [clearNumberFields],
  );

  const setField = useCallback((field: CalcField, value: string) => {
    if (field === "weight") setWeight(value);
    else if (field === "ppg") setPpg(value);
    else setPrice(value);
  }, []);

  const calc = useMemo(() => {
    const w = num(weight);
    const p = num(ppg);
    const t = num(price);
    if (weight === "" && valid(p) && valid(t)) {
      return { field: "weight" as CalcField, value: round2(t / p) };
    }
    if (valid(w) && ppg === "" && valid(t)) {
      return { field: "ppg" as CalcField, value: round2(t / w) };
    }
    if (valid(w) && valid(p) && price === "") {
      return { field: "price" as CalcField, value: round2(w * p) };
    }
    return null;
  }, [weight, ppg, price]);

  const ghost = (field: CalcField) =>
    calc?.field === field ? calc.value : null;

  const cartTotal = useMemo(
    () => round2(cart.reduce((s, it) => s + it.price, 0)),
    [cart],
  );

  const expectedProfit = useMemo(() => {
    if (!avgCosts) return null;
    let total = 0;
    for (const it of cart) {
      if (it.categoryType === "ITEM") {
        if (it.costPrice != null) {
          total += it.price - it.costPrice;
          continue;
        }
        const basis =
          it.typeSlug === "women"
            ? avgCosts.women
            : it.typeSlug === "men"
              ? avgCosts.men
              : avgCosts.kasr;
        const grams = it.refinedGrams ?? it.weightGrams;
        total += it.price - grams * basis;
      } else if (it.categoryType === "WORKSHOP") {
        total += it.price - (it.workshopShare ?? 0);
      } else if (it.categoryType === "BULLION") {
        total += it.price - (it.refinedGrams ?? 0) * avgCosts.bullion;
      }
    }
    return round2(total);
  }, [cart, avgCosts]);

  const addToCart = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (typeKey === "bullion") {
        const picked = bullionStock.find((s) => String(s.id) === bullionPick);
        if (!picked) {
          toast.error("اختر السبيكة من المخزون");
          return;
        }
        if (picked.bullionTypeId === null) {
          toast.error(
            "نوع السبيكة محذوف من الأنواع — لا يمكن بيعه. احذف رصيده من مخزون الفرع أو أعد إنشاء النوع",
          );
          return;
        }
        const c = Number(bullionCount);
        const g = Number(bullionPpg);
        if (!c || c <= 0 || c > picked.count) {
          toast.error(`العدد غير صحيح — المتوفر ${picked.count}`);
          return;
        }
        if (!g || g <= 0) {
          toast.error("أدخل سعر الجرام");
          return;
        }
        const original = round3(c * picked.weightPerBullion);
        const refined = round3((original / 925) * 999);
        let t =
          bullionPrice !== ""
            ? round2(Number(bullionPrice))
            : round2(original * g);
        if (!t || t <= 0) {
          t = round2(original * g);
        }
        if (!t || t <= 0) {
          toast.error("أدخل الإجمالي أو سعر الجرام");
          return;
        }
        setCart((prev) => [
          ...prev,
          {
            key: `${Date.now()}-${prev.length}`,
            categoryId: 0,
            categoryName: "سبيكة",
            categoryType: "BULLION",
            carat: "999",
            weightGrams: refined,
            pricePerGram: g,
            price: t,
            bullionTypeId: picked.bullionTypeId,
            bullionTypeName: picked.bullionTypeName,
            weightPerBullion: picked.weightPerBullion,
            bullionCount: c,
            originalGrams: original,
            refinedGrams: refined,
          },
        ]);
        setBullionCount("");
        setBullionPpg("");
        setBullionPrice("");
        setBullionPick("");
        return;
      }
      if (!selectedCategory) {
        toast.error("اختر الصنف");
        return;
      }
      if (selectedCategory.categoryType === "WORKSHOP") {
        const p = Number(price);
        if (!p || p <= 0) {
          toast.error("أدخل سعر العمل");
          return;
        }
        const share = Number(workshopShare) || 0;
        if (share > p) {
          toast.error("نصيب الورشة أكبر من سعر العمل");
          return;
        }
        setCart((prev) => [
          ...prev,
          {
            key: `${Date.now()}-${prev.length}`,
            categoryId: selectedCategory.id,
            categoryName: selectedCategory.name,
            categoryType: "WORKSHOP",
            typeSlug: "workshop",
            carat: null,
            weightGrams: 0,
            pricePerGram: 0,
            price: round2(p),
            workshopShare: round2(share),
          },
        ]);
      } else {
        const w =
          weight !== ""
            ? Number(weight)
            : calc?.field === "weight"
              ? calc.value
              : 0;
        const p =
          ppg !== "" ? Number(ppg) : calc?.field === "ppg" ? calc.value : 0;
        let t =
          price !== ""
            ? Number(price)
            : calc?.field === "price"
              ? calc.value
              : 0;
        if (selectedCategory.soldByWeight) {
          if (!w || w <= 0) {
            toast.error("أدخل الوزن بالجرام");
            return;
          }
          if (!p || p <= 0) {
            toast.error("أدخل سعر الجرام");
            return;
          }
          if (!t || t <= 0) t = round2(w * p);
        } else {
          if (!t || t <= 0) {
            toast.error("أدخل سعر القطعة");
            return;
          }
        }
        const cp = Number(costPrice);
        if (selectedCategory.soldByWeight === false && !(cp >= 0)) {
          toast.error("أدخل تكلفة القطعة");
          return;
        }
        const c = carat || null;
        const refinedGrams =
          c && c !== "925" ? Math.min(w, round3((w * Number(c)) / 925)) : w;
        setCart((prev) => [
          ...prev,
          {
            key: `${Date.now()}-${prev.length}`,
            categoryId: selectedCategory.id,
            categoryName: selectedCategory.name,
            categoryType: "ITEM",
            typeSlug: selectedCategory.type?.slug ?? undefined,
            carat: c,
            weightGrams: w,
            pricePerGram: p,
            price: round2(t),
            costPrice: selectedCategory.soldByWeight === false ? round2(cp) : null,
            originalGrams: w,
            refinedGrams,
          },
        ]);
      }
      clearNumberFields();
    },
    [
      selectedCategory,
      weight,
      ppg,
      price,
      costPrice,
      carat,
      calc,
      clearNumberFields,
      typeKey,
      bullionStock,
      bullionPick,
      bullionCount,
      bullionPpg,
      bullionPrice,
      workshopShare,
    ],
  );

  const removeItem = useCallback((key: string) => {
    setCart((prev) => prev.filter((x) => x.key !== key));
  }, []);

  const submitSale = useCallback(async () => {
    if (!cart.length) {
      toast.error("البيعة فارغة");
      return;
    }
    if (!paymentMethods.length) {
      toast.error("اختر طريقة دفع واحدة على الأقل");
      return;
    }
    let paid: number | undefined;
    if (saleStatus === "RESERVED") {
      paid = Number(paidAmount) || 0;
      if (paid >= cartTotal) {
        toast.error("المبلغ المدفوع يجب أن يكون أقل من إجمالي البيعة");
        return;
      }
    }
    // فحص مسبق لعدد السبائك المتوفر بالمخزون قبل إرسال البيعة
    const bullionNeeded = new Map<string, number>();
    for (const it of cart) {
      if (it.categoryType !== "BULLION") continue;
      const key = `${it.bullionTypeId}|${it.weightPerBullion}`;
      bullionNeeded.set(
        key,
        (bullionNeeded.get(key) ?? 0) + (it.bullionCount ?? 1),
      );
    }
    for (const [key, required] of bullionNeeded) {
      const [btId, w] = key.split("|");
      const row = bullionStock.find(
        (s) =>
          s.bullionTypeId === Number(btId) &&
          s.weightPerBullion === Number(w),
      );
      if (row && required > row.count) {
        toast.error(
          `عدد سبائك غير كافٍ بالمخزون — المتوفر ${row.count} والمطلوب ${required}`,
        );
        return;
      }
    }
    setSaving(true);
    try {
      const res = await api.post<{ sale: Sale; silver: Silver }>(
        `/branches/${id}/sales`,
        {
          note: note.trim() || undefined,
          status: saleStatus,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          reservationNote:
            saleStatus === "RESERVED"
              ? reservationNote.trim() || undefined
              : undefined,
          payments: splitPayments(
            paymentMethods,
            saleStatus === "RESERVED" ? paid! : cartTotal,
          ),
          items: cart.map((it) =>
            it.categoryType === "BULLION"
              ? {
                  kind: "BULLION" as const,
                  bullionTypeId: it.bullionTypeId!,
                  weightPerBullion: it.weightPerBullion!,
                  count: it.bullionCount!,
                  pricePerGram: it.pricePerGram,
                  price: it.price,
                  itemName: it.categoryName,
                  itemType: "BULLION" as const,
                  quantity: it.bullionCount!,
                  weightGrams: it.originalGrams!,
                  unitPrice: it.pricePerGram,
                  bullion: {
                    bullionTypeId: it.bullionTypeId!,
                    weightPerBullion: it.weightPerBullion!,
                  },
                }
              : {
                  categoryId: it.categoryId,
                  carat: it.carat ? Number(it.carat) : null,
                  weightGrams: it.weightGrams,
                  pricePerGram: it.pricePerGram,
                  price: it.price,
                  itemName: it.categoryName,
                  itemType:
                    it.categoryType === "WORKSHOP"
                      ? null
                      : it.typeSlug === "women"
                        ? "WOMEN"
                        : "MEN",
                  quantity: 1,
                  unitPrice: it.price,
                  costPrice: it.costPrice != null ? it.costPrice : undefined,
                  workshopShare: it.workshopShare,
                },
          ),
        },
      );
      setLastSale(res.sale);
      setCart([]);
      setNote("");
      setSaleStatus("COMPLETED");
      setPaidAmount("");
      setCustomerName("");
      setCustomerPhone("");
      setReservationNote("");
      setPaymentMethods(["CASH"]);
      setCartOpen(false);
      toast.success(`تم تسجيل البيعة #${res.sale.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تسجيل البيعة");
    } finally {
      setSaving(false);
    }
  }, [
    cart,
    note,
    saleStatus,
    paidAmount,
    customerName,
    customerPhone,
    reservationNote,
    paymentMethods,
    id,
    cartTotal,
  ]);

  if (branchesLoading && !branch) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 sm:px-6">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-muted" />
        <div className="h-32 w-full animate-pulse rounded-2xl bg-muted" />
        <div className="h-64 w-full animate-pulse rounded-2xl bg-muted" />
      </div>
    );
  }

  if (!branch) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <div className="rounded-2xl border bg-card p-10 text-center">
          <p className="font-medium">
            الفرع غير موجود أو لا تملك صلاحية الوصول إليه
          </p>
          <Link to="/branches" className={`${btn.outline} mt-4`}>
            العودة للفروع
          </Link>
        </div>
      </div>
    );
  }

  const submitButton = (
    <button
      type="button"
      onClick={submitSale}
      disabled={cart.length === 0 || saving}
      className={`${btn.primary} w-full`}
    >
      {saving ? (
        <Loader2 className="h-5 w-5 animate-spin" />
      ) : (
        <BadgeCheck className="h-5 w-5" />
      )}
      {saving ? "جارٍ التسجيل..." : "تسجيل البيعة"}
    </button>
  );

  const cartPanel = (
    <div className="space-y-4">
      <CartList cart={cart} onRemove={removeItem} />

      <div className="space-y-2">
        <label className={labelCls}>حالة البيعة</label>
        <div className="grid grid-cols-2 gap-2">
          {(["COMPLETED", "RESERVED"] as const).map((st) => (
            <button
              key={st}
              type="button"
              aria-pressed={saleStatus === st}
              onClick={() => setSaleStatus(st)}
              className={
                saleStatus === st
                  ? "flex h-11 items-center justify-center gap-1.5 rounded-xl border-2 border-primary bg-primary/10 text-sm font-semibold text-primary"
                  : "flex h-11 items-center justify-center gap-1.5 rounded-xl border border-input bg-card text-sm font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground"
              }
            >
              {SALE_STATUS_LABELS[st]}
              {st === "RESERVED" && <Lock className="h-4 w-4" />}
            </button>
          ))}
        </div>
      </div>

      {saleStatus === "RESERVED" && (
        <div className="space-y-1.5">
          <label className={labelCls} htmlFor="sale-paid">
            المبلغ المدفوع — يمكن تركه 0 ودفع كامل المبلغ عند الاستلام
          </label>
          <input
            id="sale-paid"
            dir="ltr"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            className={inputCls}
            placeholder="0.00"
            value={paidAmount}
            onChange={(e) => setPaidAmount(e.target.value)}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <label className={labelCls} htmlFor="sale-customer">
            اسم العميل (اختياري)
          </label>
          <input
            id="sale-customer"
            className={inputCls}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="مثال: أحمد"
          />
        </div>
        <div className="space-y-1.5">
          <label className={labelCls} htmlFor="sale-customer-phone">
            هاتف العميل (اختياري)
          </label>
          <input
            id="sale-customer-phone"
            dir="ltr"
            className={inputCls}
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="01xxxxxxxxx"
          />
        </div>
      </div>

      {saleStatus === "RESERVED" && (
        <div className="space-y-1.5">
          <label className={labelCls} htmlFor="sale-res-note">
            ملاحظة الحجز (اختياري)
          </label>
          <input
            id="sale-res-note"
            className={inputCls}
            value={reservationNote}
            onChange={(e) => setReservationNote(e.target.value)}
            placeholder="مثال: حجز حتى نهاية الأسبوع"
          />
        </div>
      )}

      <div className="space-y-2">
        <label className={labelCls}>طريقة الدفع (يمكن أكثر من طريقة)</label>
        <PaymentChips value={paymentMethods} onChange={setPaymentMethods} />
      </div>
      <div className="space-y-1.5">
        <label className={labelCls} htmlFor="sale-note">
          ملاحظات (اختياري)
        </label>
        <input
          id="sale-note"
          className={inputCls}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="مثال: عميل نقداً"
        />
      </div>
      <hr className="border-border" />
      <div className="flex items-center justify-between">
        <span className="font-semibold">البيان</span>
        <span dir="ltr" className="text-2xl font-bold tabular-nums">
          {fmt(cartTotal)} جنيه
        </span>
      </div>
      {expectedProfit != null && (
        <div className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="font-medium text-primary">
            الربح المتوقع
          </span>
          <b dir="ltr" className="tabular-nums text-primary">
            {fmt(expectedProfit)} جنيه
          </b>
        </div>
      )}
      {saleStatus === "RESERVED" && (
        <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
          <span className="text-amber-700 dark:text-amber-400">
            المتبقي بعد الدفع
          </span>
          <b
            dir="ltr"
            className="tabular-nums text-amber-700 dark:text-amber-400"
          >
            {fmt(round2(cartTotal - (Number(paidAmount) || 0)))} جنيه
          </b>
        </div>
      )}
      {submitButton}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 sm:px-6">
      <FadeIn>
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-primary via-primary to-[#9C6BF0] p-6 text-primary-foreground shadow-lg sm:p-7">
          <div className="pointer-events-none absolute -end-8 -top-10 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-12 start-1/3 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
          <div className="relative">
            <Link
              to="/branches"
              className="mb-1 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-primary-foreground/90 transition-colors hover:bg-white/10 hover:text-primary-foreground"
            >
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              الفروع
            </Link>
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium backdrop-blur">
              <Receipt className="h-3.5 w-3.5" />
              مبيعات الفرع
            </div>
            <h1 className="text-xl font-bold sm:text-2xl">
              مبيعات الفرع — {branch.name}
            </h1>
          </div>
        </div>
      </FadeIn>

      <SilverStrip silver={branch.silver} avg={avgCosts} />

      <div
        className="flex w-full max-w-3xl items-center gap-1 overflow-x-auto rounded-xl border bg-muted/60 p-1"
        role="tablist"
        aria-label="أقسام المبيعات"
      >
        <button
          role="tab"
          type="button"
          aria-selected={tab === "new"}
          onClick={() => setTab("new")}
          className={
            tab === "new"
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-l from-primary to-[#9C6BF0] px-4 text-xs font-semibold text-white shadow-sm sm:text-sm"
              : "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          }
        >
          <ShoppingCart className="h-4 w-4" />
          بيعة
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === "scrap"}
          onClick={() => setTab("scrap")}
          className={
            tab === "scrap"
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-l from-primary to-[#9C6BF0] px-4 text-xs font-semibold text-white shadow-sm sm:text-sm"
              : "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          }
        >
          <Coins className="h-4 w-4" />
          شراء كسر
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === "deliver"}
          onClick={() => setTab("deliver")}
          className={
            tab === "deliver"
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-l from-primary to-[#9C6BF0] px-4 text-xs font-semibold text-white shadow-sm sm:text-sm"
              : "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          }
        >
          <Send className="h-4 w-4" />
          تسليم كسر
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === "expenses"}
          onClick={() => setTab("expenses")}
          className={
            tab === "expenses"
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-l from-primary to-[#9C6BF0] px-4 text-xs font-semibold text-white shadow-sm sm:text-sm"
              : "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          }
        >
          <Wallet className="h-4 w-4" />
          مصروفات
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === "reservations"}
          onClick={() => setTab("reservations")}
          className={
            tab === "reservations"
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-l from-primary to-[#9C6BF0] px-4 text-xs font-semibold text-white shadow-sm sm:text-sm"
              : "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          }
        >
          <Lock className="h-4 w-4" />
          الحجوزات
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === "returns"}
          onClick={() => setTab("returns")}
          className={
            tab === "returns"
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-l from-primary to-[#9C6BF0] px-4 text-xs font-semibold text-white shadow-sm sm:text-sm"
              : "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          }
        >
          <Undo2 className="h-4 w-4" />
          المرتجعات
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === "history"}
          onClick={() => setTab("history")}
          className={
            tab === "history"
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-l from-primary to-[#9C6BF0] px-4 text-xs font-semibold text-white shadow-sm sm:text-sm"
              : "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-4 text-xs font-medium text-muted-foreground hover:text-foreground sm:text-sm"
          }
        >
          <History className="h-4 w-4" />
          السجل
        </button>
      </div>

      {tab === "new" ? (
        <div className="grid gap-5 lg:grid-cols-5">
          <form
            onSubmit={addToCart}
            className="space-y-5 pb-24 lg:col-span-3 lg:pb-0"
          >
            <section className={cardCls}>
              <div className="border-b px-5 py-4">
                <h2 className="text-base font-semibold">إضافة منتج للبيعة</h2>
              </div>
              <div className="space-y-5 p-5">
                <div className="space-y-2">
                  <label className={labelCls}>نوع الصنف</label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {TYPE_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = typeKey === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => changeType(opt.key)}
                          aria-pressed={active}
                          className={
                            active
                              ? "flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-primary bg-primary/5 px-2 py-3 text-sm font-semibold text-primary"
                              : "flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border border-input bg-card px-2 py-3 text-sm font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground"
                          }
                        >
                          <Icon className="h-5 w-5" />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {typeKey !== "bullion" && (
                  <div className="space-y-2">
                    <label className={labelCls}>
                      {isSilver ? "الصنف" : "العمل"}
                    </label>
                    <div className="relative">
                      <select
                        value={categoryId}
                        onChange={(e) => setCategoryId(e.target.value)}
                        disabled={currentCategories.length === 0}
                        className={`${inputCls} appearance-none pe-10 ${currentCategories.length === 0 ? "text-muted-foreground" : ""}`}
                      >
                        <option value="" disabled>
                          {currentCategories.length === 0
                            ? "لا توجد أصناف في هذا النوع"
                            : "اختر..."}
                        </option>
                        {currentCategories.map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    </div>
                  </div>
                )}

                {typeKey === "bullion" && (
                  <BullionSaleFields
                    stock={bullionStock}
                    pick={bullionPick}
                    setPick={setBullionPick}
                    count={bullionCount}
                    setCount={setBullionCount}
                    ppg={bullionPpg}
                    setPpg={setBullionPpg}
                    price={bullionPrice}
                    setPrice={setBullionPrice}
                  />
                )}

                {isSilver && (
                  <div className="space-y-2">
                    <label className={labelCls}>العيار (قيراط)</label>
                    <div className="grid grid-cols-4 gap-2">
                      {CARATS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCarat(carat === c ? "" : c)}
                          aria-pressed={carat === c}
                          className={
                            carat === c
                              ? "h-11 rounded-xl border-2 border-primary bg-primary text-sm font-bold text-primary-foreground"
                              : "h-11 rounded-xl border border-input bg-card text-sm font-semibold tabular-nums text-muted-foreground hover:border-primary/50 hover:text-foreground"
                          }
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isWeightBased && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label htmlFor="w" className={labelCls}>
                            الوزن (جرام)
                          </label>
                          {ghost("weight") != null && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <Sparkles className="h-2.5 w-2.5" />
                              تلقائي
                            </span>
                          )}
                        </div>
                        <input
                          id="w"
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.001"
                          className={`${inputCls} ${ghost("weight") != null ? "border-emerald-500/70 ring-2 ring-emerald-500/20 placeholder:font-semibold placeholder:text-emerald-600 dark:placeholder:text-emerald-400" : ""}`}
                          placeholder={
                            ghost("weight") != null
                              ? `${fmt(ghost("weight")!)} · تلقائي`
                              : "2.550"
                          }
                          value={weight}
                          onChange={(e) => setField("weight", e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label htmlFor="g" className={labelCls}>
                            سعر الجرام
                          </label>
                          {ghost("ppg") != null && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <Sparkles className="h-2.5 w-2.5" />
                              تلقائي
                            </span>
                          )}
                        </div>
                        <input
                          id="g"
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          className={`${inputCls} ${ghost("ppg") != null ? "border-emerald-500/70 ring-2 ring-emerald-500/20 placeholder:font-semibold placeholder:text-emerald-600 dark:placeholder:text-emerald-400" : ""}`}
                          placeholder={
                            ghost("ppg") != null
                              ? `${fmt(ghost("ppg")!)} · تلقائي`
                              : "40.00"
                          }
                          value={ppg}
                          onChange={(e) => setField("ppg", e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label htmlFor="t" className={labelCls}>
                            السعر الإجمالي
                          </label>
                          {ghost("price") != null && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <Sparkles className="h-2.5 w-2.5" />
                              تلقائي
                            </span>
                          )}
                        </div>
                        <input
                          id="t"
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          className={`${inputCls} ${ghost("price") != null ? "border-emerald-500/70 ring-2 ring-emerald-500/20 placeholder:font-semibold placeholder:text-emerald-600 dark:placeholder:text-emerald-400" : ""}`}
                          placeholder={
                            ghost("price") != null
                              ? `${fmt(ghost("price")!)} · تلقائي`
                              : "102.00"
                          }
                          value={price}
                          onChange={(e) => setField("price", e.target.value)}
                        />
                      </div>
                    </div>

                    {calc && (
                      <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm">
                        <p className="font-medium text-emerald-700 dark:text-emerald-400">
                          {calc.field === "weight" && (
                            <>
                              نسيت الوزن؟ الوزن ={" "}
                              <bdi
                                dir="ltr"
                                className="inline-block whitespace-nowrap tabular-nums"
                              >
                                {fmt(num(price))} ÷ {fmt(num(ppg))} ={" "}
                                {fmt(calc.value)} جم
                              </bdi>
                            </>
                          )}
                          {calc.field === "ppg" && (
                            <>
                              نسيت سعر الجرام؟ سعر الجرام ={" "}
                              <bdi
                                dir="ltr"
                                className="inline-block whitespace-nowrap tabular-nums"
                              >
                                {fmt(num(price))} ÷ {fmt(num(weight))} ={" "}
                                {fmt(calc.value)}
                              </bdi>
                            </>
                          )}
                          {calc.field === "price" && (
                            <>
                              نسيت الإجمالي؟ الإجمالي ={" "}
                              <bdi
                                dir="ltr"
                                className="inline-block whitespace-nowrap tabular-nums"
                              >
                                {fmt(num(weight))} × {fmt(num(ppg))} ={" "}
                                {fmt(calc.value)} جنيه
                              </bdi>
                            </>
                          )}
                        </p>
                      </div>
                    )}

                    {isSilver &&
                      isWeightBased &&
                      avgCosts &&
                      (() => {
                        const wRaw =
                          weight !== ""
                            ? num(weight)
                            : calc?.field === "weight"
                              ? calc.value
                              : 0;
                        const t =
                          price !== ""
                            ? num(price)
                            : calc?.field === "price"
                              ? calc.value
                              : 0;
                        if (!wRaw || wRaw <= 0 || !t || t <= 0) return null;
                        const slug = selectedCategory?.type?.slug;
                        const basis =
                          slug === "women"
                            ? avgCosts.women
                            : slug === "men"
                              ? avgCosts.men
                              : avgCosts.kasr;
                        const basisLabel =
                          slug === "women"
                            ? "حريمي"
                            : slug === "men"
                              ? "رجالي"
                              : "كسر";
                        const effWeight =
                          carat && carat !== "925"
                            ? Math.min(
                                wRaw,
                                round3((wRaw * Number(carat)) / 925),
                              )
                            : wRaw;
                        const cost = round2(effWeight * basis);
                        return (
                          <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
                            <p className="font-semibold text-primary">
                              الربح المتوقع ≈ {fmt(round2(t - cost))} جنيه
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              التكلفة {fmt(cost)} ج = {fmt(effWeight)} جم ×
                              متوسط سعر الجرام {fmt(basis)} ({basisLabel})
                              {carat &&
                                carat !== "925" &&
                                ` — سيُخصم المحيّف من ${fmt(wRaw)} جم`}
                            </p>
                          </div>
                        );
                      })()}

                    <p className="text-xs text-muted-foreground">
                      املأ أي خانيتين وسيُحسب الثالث تلقائياً — اكتب قيمة يدوياً
                      لتجاوزها.
                    </p>
                  </div>
                )}

                {!isWeightBased && typeKey !== "bullion" && (
                  <div className="space-y-3">
                    <div
                      className={`grid gap-3 ${typeKey === "workshop" ? "sm:grid-cols-2" : isPiece ? "sm:grid-cols-2" : ""}`}
                    >
                      <div className="space-y-1.5">
                        <label htmlFor="t2" className={labelCls}>
                          {typeKey === "workshop"
                            ? "المبلغ المستلم من العميل"
                            : "سعر القطعة"}
                        </label>
                        <input
                          id="t2"
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          className={inputCls}
                          placeholder="50.00"
                          value={price}
                          onChange={(e) => setField("price", e.target.value)}
                        />
                      </div>
                      {isPiece && (
                        <div className="space-y-1.5">
                          <label htmlFor="cp" className={labelCls}>
                            تكلفة القطعة (مطلوب)
                          </label>
                          <input
                            id="cp"
                            dir="ltr"
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.01"
                            className={inputCls}
                            placeholder="التكلفة على المحل"
                            value={costPrice}
                            onChange={(e) => setCostPrice(e.target.value)}
                          />
                        </div>
                      )}
                      {typeKey === "workshop" && (
                        <div className="space-y-1.5">
                          <label htmlFor="ws" className={labelCls}>
                            نصيب الورشة (مطلوب)
                          </label>
                          <input
                            id="ws"
                            dir="ltr"
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.01"
                            className={inputCls}
                            placeholder="المبلغ المستحق للورشة"
                            value={workshopShare}
                            onChange={(e) => setWorkshopShare(e.target.value)}
                          />
                        </div>
                      )}
                    </div>
                    {isPiece && Number(price) > 0 && Number(costPrice) >= 0 && (
                      <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
                        <p className="font-semibold text-primary">
                          ربح القطعة المتوقع = {fmt(num(price))} − {fmt(Number(costPrice) || 0)} ={" "}
                          {fmt(round2(num(price) - (Number(costPrice) || 0)))} جنيه
                          <span className="ms-2 text-xs font-normal text-muted-foreground">
                            (تُحتسب التكلفة من القطعة مباشرة ولا تُخصم من رصيد الفضة)
                          </span>
                        </p>
                      </div>
                    )}
                    {typeKey === "workshop" && Number(price) > 0 && (
                      <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
                        <p className="font-semibold text-primary">
                          ربح الورشة المتوقع = {fmt(num(price))} −{" "}
                          {fmt(Number(workshopShare) || 0)} ={" "}
                          {fmt(
                            round2(num(price) - (Number(workshopShare) || 0)),
                          )}{" "}
                          جنيه
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <button type="submit" className={`${btn.primary} w-full`}>
                  <Plus className="h-5 w-5" />
                  إضافة للبيعة
                </button>
              </div>
            </section>
          </form>

          <aside className="hidden lg:col-span-2 lg:block">
            <div className="sticky top-4">
              <section className={cardCls}>
                <div className="flex items-center justify-between border-b px-5 py-4">
                  <h2 className="flex items-center gap-2 text-base font-semibold">
                    <ShoppingCart className="h-4 w-4" />
                    البيعة الحالية
                  </h2>
                  <span className={badge.outline}>{cart.length} منتج</span>
                </div>
                <div className="p-5">{cartPanel}</div>
              </section>
            </div>
          </aside>
        </div>
      ) : tab === "scrap" ? (
        <ScrapPurchasePanel branchId={id} />
      ) : tab === "deliver" ? (
        <ScrapDeliveryPanel branchId={id} silver={branch.silver} />
      ) : tab === "expenses" ? (
        <ExpensePanel branchId={id} />
      ) : tab === "reservations" ? (
        <ReservationsPanel branchId={id} />
      ) : tab === "returns" ? (
        <ReturnsPanel branchId={id} />
      ) : (
        <ReportPanel
          branchId={id}
          branchName={branch.name}
          categories={categories}
          workshopCategories={workshopCategories}
        />
      )}

      {tab === "new" && cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 rounded-t-3xl border-t border-border bg-background/95 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-12px_40px_rgba(0,0,0,0.14)] backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <ShoppingCart className="h-3.5 w-3.5 text-primary" />
                {cart.length} منتج في السلة
              </p>
              <p
                dir="ltr"
                className="text-2xl font-bold leading-none tabular-nums"
              >
                {fmt(cartTotal)}{" "}
                <span className="text-xs font-medium text-muted-foreground">
                  ج.م
                </span>
              </p>
            </div>
            <Tap
              onClick={() => setCartOpen(true)}
              scaleTap={0.96}
              className={`${btn.primary} h-12 shrink-0 rounded-xl px-6`}
            >
              <ShoppingCart className="h-4 w-4" />
              عرض السلة
            </Tap>
          </div>
        </div>
      )}

      <Modal open={cartOpen} onClose={() => setCartOpen(false)} dragToClose>
        <div className="flex items-center justify-between gap-3 pb-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <ShoppingCart className="h-4 w-4" />
            البيعة الحالية
            <span className={badge.outline}>{cart.length} منتج</span>
          </h2>
          <div className="flex items-center gap-3">
            <span dir="ltr" className="text-lg font-bold tabular-nums">
              {fmt(cartTotal)}{" "}
              <span className="text-xs font-medium text-muted-foreground">
                ج.م
              </span>
            </span>
            <button
              type="button"
              onClick={() => setCartOpen(false)}
              className={btn.icon}
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        {cartPanel}
      </Modal>

      <Modal open={Boolean(lastSale)} onClose={() => setLastSale(null)}>
        <div className="flex items-center justify-between pb-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <BadgeCheck className="h-5 w-5 text-emerald-600" />
            تم تسجيل البيعة بنجاح
          </h2>
          <button
            type="button"
            onClick={() => setLastSale(null)}
            className={btn.icon}
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="pb-4 text-sm text-muted-foreground">
          تم تسجيل بيعة #{lastSale?.id} في فرع {branch.name} وخصم الوزن من مخزون
          الفضة.
        </p>
        <div className="space-y-2 rounded-xl border p-4">
          {lastSale && (
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={lastSale.status} />
              {lastSale.customerName && (
                <span className="text-xs text-muted-foreground">
                  العميل: {lastSale.customerName}
                </span>
              )}
              {lastSale.customerPhone && (
                <span className="text-xs text-muted-foreground" dir="ltr">
                  {lastSale.customerPhone}
                </span>
              )}
            </div>
          )}
          {lastSale?.items.map((it) => (
            <div
              key={it.id}
              className="flex items-center justify-between gap-3 text-sm"
            >
              <span>{it.category.name}</span>
              <span dir="ltr" className="tabular-nums">
                {fmt(it.price)} جنيه
              </span>
            </div>
          ))}
          <hr className="border-border" />
          <div className="flex items-center justify-between font-semibold">
            <span>الإجمالي</span>
            <span dir="ltr" className="tabular-nums">
              {fmt(lastSale?.total ?? 0)} جنيه
            </span>
          </div>
          {lastSale?.status === "RESERVED" && (
            <>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">المدفوع</span>
                <span dir="ltr" className="tabular-nums">
                  {fmt(lastSale.paidAmount)} جنيه
                </span>
              </div>
              <div className="flex items-center justify-between text-sm font-semibold text-amber-700 dark:text-amber-400">
                <span>المتبقي</span>
                <span dir="ltr" className="tabular-nums">
                  {fmt(lastSale.remainingAmount)} جنيه
                </span>
              </div>
              {lastSale.reservationNote && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400">
                  ملاحظة حجز: {lastSale.reservationNote}
                </p>
              )}
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">طريقة الدفع:</span>
          <PaymentBadges methods={lastSale?.paymentMethods} />
        </div>
        <div className="mt-4 grid gap-2">
          {lastSale && (
            <button
              type="button"
              onClick={() => printReceipt(lastSale, branch.name)}
              className={`${btn.outline} w-full`}
            >
              <Printer className="h-4 w-4" />
              طباعة الإيصال
            </button>
          )}
          {lastSale?.customerPhone && (
            <button
              type="button"
              onClick={() => whatsappSale(lastSale, branch.name)}
              className={`${btnBase} h-11 w-full gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-600`}
            >
              <MessageCircle className="h-4 w-4" />
              إرسال الإيصال عبر واتساب
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setLastSale(null);
              setTab("history");
            }}
            className={`${btn.outline} w-full`}
          >
            <History className="h-4 w-4" />
            عرض سجل المبيعات
          </button>
          <button
            type="button"
            onClick={() => {
              setLastSale(null);
              setTab("new");
            }}
            className={`${btn.primary} w-full`}
          >
            <CircleDollarSign className="h-4 w-4" />
            بيعة جديدة
          </button>
        </div>
      </Modal>
    </div>
  );
}
