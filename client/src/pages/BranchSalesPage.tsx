import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDollarSign,
  Clock,
  Coins,
  Download,
  FileText,
  Flower2,
  Gem,
  History,
  Infinity,
  Info,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Search,
  Send,
  ShoppingCart,
  Sparkles,
  Trash2,
  TrendingUp,
  Undo2,
  User,
  UserRound,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  AnimatePresence,
  animate,
  motion,
  useDragControls,
  useMotionValue,
} from "framer-motion";
import { FadeIn, Stagger, StaggerItem, Tap } from "@/components/motion";
import { api } from "@/lib/api";
import { useBranches } from "@/lib/useBranches";
import { useCatalog } from "@/lib/useCatalog";
import { getSocket } from "@/lib/socket";
import { fmtNumber } from "@/lib/format";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  SALE_STATUS_LABELS,
  SCRAP_DELIVERY_SOURCE_LABELS,
  type Carat,
  type Category,
  type DetailedReport,
  type Expense,
  type ExpenseCategory,
  type PagedExpenses,
  type PagedSales,
  type PagedScrapDeliveries,
  type PagedScrapPurchases,
  type PaymentMethod,
  type ProfitReport,
  type ProfitType,
  type ReportMovementKind,
  type ReportSummary,
  type Sale,
  type SaleItem,
  type SaleStatus,
  type ScrapDelivery,
  type ScrapDeliverySource,
  type ScrapPurchase,
  type Silver,
  type BullionStockItem,
} from "@/lib/types";
import {
  DateFilter,
  todayDateFilter,
  type DateFilterState,
} from "@/components/DateFilter";

const CARATS: Carat[] = ["925", "800", "999", "700"];
const SCRAP_CARATS = [925, 800, 999, 700];
const PAYMENT_METHODS: PaymentMethod[] = ["CASH", "CARD", "WALLET", "TRANSFER"];

const round2 = (n: number) => Math.round((n + Math.abs(n) * 1e-12) * 100) / 100;
const round3 = (n: number) =>
  Math.round((n + Math.abs(n) * 1e-12) * 1000) / 1000;
const fmt = (n: number) => fmtNumber(n, 2);
// تنسيق الوزن بدون أصفار زائدة (حتى 3 خانات عشرية)
const fmtWeight = (n: number) => {
  if (!(n > 0)) return "";
  return n.toFixed(3).replace(/\.?0+$/, "");
};
const num = (v: string) => (v === "" ? Number.NaN : Number(v));
const valid = (x: number) => !Number.isNaN(x) && x > 0;

const toDateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const endOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};
const endOfMonth = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
const endOfYear = (d: Date) =>
  new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999);

const p2 = (n: number) => String(n).padStart(2, "0");
const fmtDate = (d: Date | string | null | undefined): string => {
  if (d == null) return "—";
  const x = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(x.getTime())) return "—";
  return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`;
};
const fmtDateTime = (iso: string | null | undefined): string => {
  if (iso == null) return "—";
  const x = new Date(iso);
  if (Number.isNaN(x.getTime())) return "—";
  return `${fmtDate(x)} ${p2(x.getHours())}:${p2(x.getMinutes())}`;
};

// تحييف: stored weight = rawWeight when carat is 925, otherwise raw / 925 * carat
const refine = (raw: number, carat: number) =>
  Math.abs(carat - 925) < 1e-9 ? round3(raw) : round3((raw / 925) * carat);

// "منذ قد إيه" — Arabic human-friendly time ago
const timeAgoAr = (iso: string | null): string => {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 0) return "الآن";
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "منذ لحظات";
  if (mins < 60) return `منذ ${mins} دقيقة`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days < 7)
    return days === 1
      ? "منذ يوم"
      : days === 2
        ? "منذ يومين"
        : `منذ ${days} أيام`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return weeks === 1 ? "منذ أسبوع" : `منذ ${weeks} أسابيع`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? "منذ شهر" : `منذ ${months} أشهر`;
  const years = Math.floor(days / 365);
  return years === 1 ? "منذ سنة" : `منذ ${years} سنوات`;
};

type TypeKey = "men" | "women" | "neutral" | "workshop" | "bullion";
type CalcField = "weight" | "ppg" | "price";

const TYPE_OPTIONS: { key: TypeKey; label: string; icon: typeof User }[] = [
  { key: "men", label: "رجالي", icon: User },
  { key: "women", label: "حريمي", icon: Flower2 },
  { key: "neutral", label: "محايد", icon: Infinity },
  { key: "workshop", label: "أعمال ورشة", icon: Wrench },
  { key: "bullion", label: "سبائك", icon: Coins },
];

const TYPE_SLUG: Record<Exclude<TypeKey, "workshop" | "bullion">, string> = {
  men: "men",
  women: "women",
  neutral: "not-specific",
};

interface CartItem {
  key: string;
  categoryId: number;
  categoryName: string;
  categoryType: Category["categoryType"];
  typeSlug?: string;
  carat: Carat | null;
  weightGrams: number;
  pricePerGram: number;
  price: number;
  workshopShare?: number;
  bullionTypeId?: number | null;
  bullionTypeName?: string | null;
  weightPerBullion?: number | null;
  bullionCount?: number | null;
  originalGrams?: number | null;
  refinedGrams?: number | null;
}

interface ScrapRow {
  key: string;
  name: string;
  weight: string;
  carat: string;
  ppg: string;
}

const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";

const btn = {
  primary: `${btnBase} h-12 bg-primary px-5 text-base text-primary-foreground hover:bg-primary/90`,
  outline: `${btnBase} h-10 border border-input bg-card px-4 text-sm hover:bg-accent hover:text-accent-foreground`,
  ghost: `${btnBase} h-10 px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground`,
  icon: `${btnBase} h-9 w-9 text-muted-foreground hover:bg-accent hover:text-foreground`,
};

const inputCls =
  "flex h-12 w-full rounded-xl border border-input bg-card px-3.5 text-base transition-colors placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-50";

const labelCls = "text-sm font-medium";

const cardCls = "rounded-2xl border bg-card shadow-sm";

const badge = {
  outline:
    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
  secondary:
    "inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground",
};

function PaymentChips({
  value,
  onChange,
}: {
  value: PaymentMethod[];
  onChange: (v: PaymentMethod[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {PAYMENT_METHODS.map((m) => {
        const active = value.includes(m);
        return (
          <button
            key={m}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange(active ? value.filter((x) => x !== m) : [...value, m])
            }
            className={
              active
                ? "h-10 rounded-xl border-2 border-primary bg-primary px-4 text-sm font-semibold text-primary-foreground"
                : "h-10 rounded-xl border border-input bg-card px-4 text-sm font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground"
            }
          >
            {PAYMENT_METHOD_LABELS[m]}
          </button>
        );
      })}
    </div>
  );
}

function PaymentBadges({ methods }: { methods: PaymentMethod[] | undefined }) {
  if (!methods || methods.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {methods.map((m) => (
        <span key={m} className={badge.outline}>
          {PAYMENT_METHOD_LABELS[m]}
        </span>
      ))}
    </div>
  );
}

function StatusBadge({ status }: { status: SaleStatus }) {
  const cls =
    status === "COMPLETED"
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
      : status === "RESERVED"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
        : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400";
  return (
    <span className={`${badge.outline} ${cls}`}>
      {SALE_STATUS_LABELS[status]}
    </span>
  );
}

function buildReceiptHtml(sale: Sale, branchName: string) {
  const typeOf = (it: SaleItem): string => {
    if (it.category.categoryType === "WORKSHOP") return "خدمة";
    if (it.category.categoryType === "BULLION") return "سبيكة";
    if (it.systemType?.slug === "men") return "رجالي";
    if (it.systemType?.slug === "women") return "حريمي";
    return "";
  };

  // تجميع العناصر: نفس الصنف ونفس النوع (رجالي/حريمي) تُجمع في صف واحد مع جمع الوزن وعدد القطع.
  // السبائك تُجمع حسب الشركة المصنعة + وزن السبيكة، والوزن المعروض هو الوزن الخام قبل التحييف.
  const groupMap = new Map<
    string,
    {
      name: string;
      type: string;
      carats: Set<string>;
      count: number;
      weight: number;
      amount: number;
    }
  >();
  for (const it of sale.items) {
    if (it.returned) continue;
    const isBullion = it.category.categoryType === "BULLION";
    const type = typeOf(it);
    const key = isBullion
      ? `${it.category.name}|سبيكة|${it.bullionTypeId}|${it.weightPerBullion}`
      : `${it.category.name}|${type}`;
    let g = groupMap.get(key);
    if (!g) {
      g = {
        name: isBullion
          ? `${it.category.name} ${it.bullionTypeName ?? ""} (${it.weightPerBullion} جم)`
          : it.category.name,
        type,
        carats: new Set(),
        count: 0,
        weight: 0,
        amount: 0,
      };
      groupMap.set(key, g);
    }
    g.count += isBullion ? (it.bullionCount ?? 1) : 1;
    g.weight += it.originalGrams ?? it.weightGrams;
    g.amount += it.price;
    if (it.carat && !isBullion) g.carats.add(it.carat);
  }

  const splitWeight = (w: number) => {
    const s = w.toFixed(3).replace(/\.?0+$/, "");
    const dot = s.indexOf(".");
    if (dot === -1) return { whole: s, milli: "" };
    return { whole: s.slice(0, dot), milli: s.slice(dot + 1) };
  };

  const rowsHtml = [...groupMap.values()]
    .map((g) => {
      const isBullion = g.type === "سبيكة";
      const itemLabel = isBullion
        ? g.name
        : `${g.name}${g.type ? ` ${g.type}` : ""}${g.carats.size === 1 ? ` (${[...g.carats][0]})` : ""}`;
      const wt = g.weight > 0 ? splitWeight(g.weight) : null;
      return `<tr>
  <td dir="ltr">${g.amount.toFixed(2)}</td>
  <td dir="ltr">${wt ? wt.milli : ""}</td>
  <td dir="ltr">${wt ? wt.whole : "—"}</td>
  <td>${g.count}</td>
  <td>${itemLabel}</td>
</tr>`;
    })
    .join("");

  const row = (label: string, value: string) =>
    `<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;font-size:12px"><span style="color:#555">${label}</span><b style="white-space:nowrap">${value}</b></div>`;

  const css = `
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;max-width:340px;margin:0 auto;padding:16px;color:#000;background:#fff}
  .header{text-align:center;border-bottom:2px solid #000;padding-bottom:8px}
  .header h1{margin:0;font-size:19px;font-weight:800;letter-spacing:.5px}
  .header .branch{margin:4px 0 0;font-size:13px;font-weight:700}
  .header .sub{margin:3px 0 0;font-size:12px}
  .header .meta{margin:2px 0 0;font-size:11px;color:#555}
  .info{padding:8px 0;font-size:12px}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-top:4px}
  th,td{border:1px solid #000;padding:4px 3px;text-align:center;vertical-align:middle}
  thead th{font-weight:700}
  thead tr:first-child th{border-bottom-width:2px}
  .totals{border-top:2px solid #000;margin-top:10px;padding-top:8px}
  .pay{font-size:10px;color:#555;margin-top:10px}`;

  const inner = `
  <div class="header">
    <h1>Elkhalil Silver</h1>
    <p class="branch">فرع: ${branchName}</p>
    <p class="sub">إيصال #${sale.id}</p>
    <p class="meta">${new Date(sale.createdAt).toLocaleString("ar-EG")}</p>
  </div>
  <table>
    <thead>
      <tr>
        <th>المبلغ</th>
         <th>الملي</th>
        <th>الجرامات</th>
        <th>العدد</th>
        <th>الصنف</th>
      </tr>
      <tr>
        <th>جنيه</th>
        <th>ملي</th>
        <th>جم</th>
        <th></th>
        <th></th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <div class="totals">
    ${row("الإجمالي", `${sale.total.toFixed(2)} جنيه`)}
    ${row("المدفوع", `${sale.paidAmount.toFixed(2)} جنيه`)}
    ${row("المتبقي", `${sale.remainingAmount.toFixed(2)} جنيه`)}
  </div>
  <div class="info">
    ${row("الحالة", SALE_STATUS_LABELS[sale.status] ?? sale.status)}
    ${sale.customerName ? row("العميل", sale.customerName) : ""}
    ${sale.customerPhone ? row("الهاتف", sale.customerPhone) : ""}
  </div>
  <p class="pay">${sale.paymentMethods.map((m) => PAYMENT_METHOD_LABELS[m]).join(" · ")}${sale.note ? ` — ${sale.note}` : ""}</p>
  ${sale.reservationNote ? `<p class="pay">ملاحظة حجز: ${sale.reservationNote}</p>` : ""}`;

  return `<!doctype html>
<html dir="rtl" lang="ar"><head><meta charset="utf-8"/><title>إيصال #${sale.id}</title>
<style>${css}</style></head>
<body>
  <div class="receipt">${inner}</div>
</body></html>`;
}

function printReceipt(sale: Sale, branchName: string) {
  const w = window.open("", "_blank", "width=380,height=640");
  if (!w) return;
  w.document.write(buildReceiptHtml(sale, branchName));
  w.document.close();
  w.focus();
  w.print();
}

function buildWhatsAppMessage(sale: Sale, branchName: string) {
  const typeOf = (it: SaleItem): string => {
    if (it.category.categoryType === "WORKSHOP") return "خدمة";
    if (it.category.categoryType === "BULLION") return "سبيكة";
    if (it.systemType?.slug === "men") return "رجالي";
    if (it.systemType?.slug === "women") return "حريمي";
    return "";
  };

  const groupMap = new Map<
    string,
    { label: string; count: number; weight: number; amount: number }
  >();
  for (const it of sale.items) {
    if (it.returned) continue;
    const isBullion = it.category.categoryType === "BULLION";
    const type = typeOf(it);
    const key = isBullion
      ? `${it.category.name}|سبيكة|${it.bullionTypeId}|${it.weightPerBullion}`
      : `${it.category.name}|${type}`;
    let g = groupMap.get(key);
    if (!g) {
      g = {
        label: isBullion
          ? `${it.category.name} ${it.bullionTypeName ?? ""} (${it.weightPerBullion} جم)`
          : `${it.category.name}${type ? ` ${type}` : ""}`,
        count: 0,
        weight: 0,
        amount: 0,
      };
      groupMap.set(key, g);
    }
    g.count += isBullion ? (it.bullionCount ?? 1) : 1;
    g.weight += it.originalGrams ?? it.weightGrams;
    g.amount += it.price;
  }

  const lines: string[] = [];
  lines.push(`🧾 إيصال #${sale.id} — فرع: ${branchName}`);
  lines.push(`📅 ${new Date(sale.createdAt).toLocaleString("ar-EG")}`);
  if (sale.customerName) lines.push(`👤 العميل: ${sale.customerName}`);
  lines.push("");
  for (const g of groupMap.values()) {
    const weight = g.weight > 0 ? `${fmtWeight(g.weight)} جم` : "";
    lines.push(
      `• ${g.label}${g.count > 1 ? ` (${g.count})` : ""}${weight ? ` — ${weight}` : ""}`,
    );
    lines.push(`   ${fmt(g.amount)} ج.م`);
  }
  lines.push("");
  lines.push(`💰 الإجمالي: ${fmt(sale.total)} ج.م`);
  if (sale.status !== "RETURNED") {
    lines.push(`💵 المدفوع: ${fmt(sale.paidAmount)} ج.م`);
    if (sale.remainingAmount > 0)
      lines.push(`⏳ المتبقي: ${fmt(sale.remainingAmount)} ج.م`);
  }
  if (sale.paymentMethods.length)
    lines.push(
      `💳 طرق الدفع: ${sale.paymentMethods.map((m) => PAYMENT_METHOD_LABELS[m]).join("، ")}`,
    );
  if (sale.note) lines.push(`📝 ملاحظة: ${sale.note}`);
  lines.push("");
  lines.push("Elkhalil Silver — شكرًا لتعاملكم معنا 🙏");
  return lines.join("\n");
}

function normalizeEgyptPhone(raw: string): string {
  let phone = (raw ?? "").replace(/[^\d]/g, "");
  if (!phone) return "";
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (phone.startsWith("0")) phone = `20${phone.slice(1)}`;
  else if (!phone.startsWith("20")) phone = `20${phone}`;
  return phone;
}

function whatsappSale(sale: Sale, branchName: string) {
  if (!sale.customerPhone) return;
  const phone = normalizeEgyptPhone(sale.customerPhone);
  if (!phone) return;
  const msg = buildWhatsAppMessage(sale, branchName);
  window.open(
    `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`,
    "_blank",
    "noopener,noreferrer",
  );
}

const SilverStrip = memo(function SilverStrip({
  silver,
}: {
  silver: Silver | null;
}) {
  const men = silver?.menGrams ?? 0;
  const women = silver?.womenGrams ?? 0;
  const kasr = silver?.kasrGrams ?? 0;
  const bullion = silver?.bullionGrams ?? 0;
  const rows = [
    { label: "رجالي", value: men },
    { label: "حريمي", value: women },
    { label: "كسر", value: kasr },
    { label: "سبائك (محيّف)", value: bullion },
    {
      label: "الإجمالي",
      value: round3(men + women + kasr + bullion),
      total: true,
    },
  ];
  return (
    <Stagger className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {rows.map((r) => (
        <StaggerItem key={r.label}>
          <div
            className={
              r.total
                ? "rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5 text-center"
                : "rounded-xl border bg-muted/40 px-3 py-2.5 text-center"
            }
          >
            <p
              className={
                r.total
                  ? "text-[11px] font-medium text-primary"
                  : "text-[11px] text-muted-foreground"
              }
            >
              {r.label}
            </p>
            <p dir="ltr" className="text-base font-bold tabular-nums">
              {fmt(r.value)}{" "}
              <span className="text-[10px] font-normal text-muted-foreground">
                جم
              </span>
            </p>
          </div>
        </StaggerItem>
      ))}
    </Stagger>
  );
});

const CartList = memo(function CartList({
  cart,
  onRemove,
}: {
  cart: CartItem[];
  onRemove: (key: string) => void;
}) {
  if (cart.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <ShoppingCart className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">لم تضف أي منتج بعد</p>
      </div>
    );
  }
  return (
    <div className="space-y-2.5">
      {cart.map((it) => (
        <div
          key={it.key}
          className="flex items-center justify-between gap-3 rounded-xl border bg-muted/30 px-3.5 py-3 transition-colors hover:border-primary/50"
        >
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
              {it.categoryName}
              <span className={badge.secondary}>
                {it.categoryType === "ITEM"
                  ? "فضة"
                  : it.categoryType === "BULLION"
                    ? "سبيكة"
                    : "ورشة"}
              </span>
              {it.carat && <span className={badge.outline}>{it.carat}</span>}
              {it.bullionTypeName && (
                <span className={badge.outline}>{it.bullionTypeName}</span>
              )}
            </p>
            <p
              dir="ltr"
              className="mt-1 text-xs tabular-nums text-muted-foreground"
            >
              {it.categoryType === "BULLION"
                ? `${it.bullionCount} × ${fmt(it.weightPerBullion ?? 0)} جم = ${fmt(it.originalGrams ?? 0)} جم خام`
                : it.categoryType === "WORKSHOP"
                  ? `نصيب الورشة ${fmt(it.workshopShare ?? 0)} ج`
                  : it.weightGrams > 0
                    ? `${fmt(it.weightGrams)} جم × ${fmt(it.pricePerGram)} = `
                    : ""}
              <span className="font-semibold text-foreground">
                {fmt(it.price)}
              </span>{" "}
              جنيه
              {it.categoryType === "ITEM" && it.carat && it.carat !== "925" && (
                <span className="text-primary">
                  {" "}
                  · يُخصم المحيّف {fmt(it.refinedGrams ?? 0)} جم
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRemove(it.key)}
            className={btn.icon}
            aria-label="حذف المنتج"
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </button>
        </div>
      ))}
    </div>
  );
});

const HistoryList = memo(function HistoryList({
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

const SHEET_CLS =
  "modal-scroll relative max-h-[88vh] w-full overflow-y-auto rounded-t-2xl border-t border-border bg-background p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:border";

function DragSheet({
  onClose,
  children,
}: {
  onClose: () => void;
  children: React.ReactNode;
}) {
  const y = useMotionValue(0);
  const dragControls = useDragControls();
  return (
    <motion.div
      className={SHEET_CLS}
      style={{ y }}
      drag="y"
      dragListener={false}
      dragControls={dragControls}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.5 }}
      onDragEnd={(_, info) => {
        if (info.offset.y > 140 || info.velocity.y > 550) {
          animate(y, window.innerHeight, {
            type: "tween",
            duration: 0.22,
            ease: "easeIn",
          }).then(() => onClose());
        }
      }}
    >
      <div
        className="-mx-5 -mt-5 mb-2 flex w-[calc(100%+2.5rem)] touch-none cursor-grab select-none items-center justify-center pt-3 pb-4 active:cursor-grabbing lg:hidden"
        onPointerDown={(e) => dragControls.start(e)}
        aria-hidden
      >
        <span className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-border" />
      </div>
      {children}
    </motion.div>
  );
}

function Modal({
  open,
  onClose,
  children,
  size = "md",
  dragToClose = false,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  size?: "md" | "lg" | "xl";
  dragToClose?: boolean;
}) {
  const widthCls =
    size === "xl"
      ? "sm:max-w-5xl"
      : size === "lg"
        ? "sm:max-w-3xl"
        : "sm:max-w-md";
  return (
    <AnimatePresence>
      {open && (
        <div
          className="modal-root fixed inset-0 z-50 flex items-end justify-center sm:items-center"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            className="modal-backdrop absolute inset-0 bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            className={`relative z-10 w-full ${widthCls}`}
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 36, scale: 0.98 }}
            transition={{ type: "tween", duration: 0.2, ease: "easeOut" }}
          >
            {dragToClose ? (
              <DragSheet onClose={onClose}>{children}</DragSheet>
            ) : (
              <div className={SHEET_CLS}>{children}</div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function ScrapPurchasePanel({ branchId }: { branchId: number }) {
  const [mode, setMode] = useState<"quick" | "detailed">("quick");

  const [quickWeight, setQuickWeight] = useState("");
  const [quickCarat, setQuickCarat] = useState("925");
  const [quickPpg, setQuickPpg] = useState("");
  const [totalPaid, setTotalPaid] = useState("");
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([
    "CASH",
  ]);
  const [note, setNote] = useState("");

  const [rows, setRows] = useState<ScrapRow[]>([
    { key: "r1", name: "", weight: "", carat: "925", ppg: "" },
  ]);
  const [saving, setSaving] = useState(false);

  const [purchases, setPurchases] = useState<ScrapPurchase[]>([]);
  const [histPage, setHistPage] = useState(1);
  const [histTotal, setHistTotal] = useState(0);
  const [histLoading, setHistLoading] = useState(false);
  const pageSize = 8;

  const load = useCallback(
    async (page = histPage) => {
      setHistLoading(true);
      try {
        const q = new URLSearchParams({
          page: String(page),
          limit: String(pageSize),
        });
        const data = await api.get<PagedScrapPurchases>(
          `/branches/${branchId}/scrap-purchases?${q.toString()}`,
        );
        setPurchases(data.items);
        setHistTotal(data.pagination.total);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "تعذر جلب مشتريات الكسر",
        );
      } finally {
        setHistLoading(false);
      }
    },
    [branchId, histPage],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const s = getSocket();
    const onCreated = () => load();
    s.on("scrap:created", onCreated);
    return () => {
      s.off("scrap:created", onCreated);
    };
  }, [load]);

  const qw = num(quickWeight);
  const qc = num(quickCarat);
  const qg = num(quickPpg);
  const quickRefined = valid(qw) && valid(qc) ? refine(qw, qc) : null;
  // السعر يُحسب على الوزن بعد التحييف
  const quickPrice =
    quickRefined != null && valid(qg) ? round2(quickRefined * qg) : 0;
  const autoTotal = quickPrice;
  const quickNeedsRefine = valid(qc) && Math.abs(qc - 925) >= 1e-9;

  const rowRefined = (r: ScrapRow) => {
    const rw = num(r.weight);
    const rc = num(r.carat);
    return valid(rw) && valid(rc) ? refine(rw, rc) : null;
  };
  const sumRaw = rows.reduce(
    (s, r) => (valid(num(r.weight)) ? s + num(r.weight) : s),
    0,
  );
  const sumRefined = rows.reduce((s, r) => s + (rowRefined(r) ?? 0), 0);
  // سعر كل قطعة = سعر الجرام × الوزن بعد التحييف
  const rowPrice = (r: ScrapRow) => {
    const rf = rowRefined(r);
    const p = num(r.ppg);
    return rf != null && valid(p) ? round2(rf * p) : 0;
  };
  const sumSuggested = rows.reduce((s, r) => s + rowPrice(r), 0);

  const setRow = (key: string, field: keyof ScrapRow, value: string) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );
  const addRow = () =>
    setRows((prev) => [
      ...prev,
      { key: `r${Date.now()}`, name: "", weight: "", carat: "925", ppg: "" },
    ]);
  const removeRow = (key: string) =>
    setRows((prev) => prev.filter((r) => r.key !== key));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    let items: {
      name: string | null;
      rawWeightGrams: number;
      carat: number;
      pricePerGram: number;
      price: number;
    }[];
    let total: number;
    if (mode === "quick") {
      if (!valid(qw)) {
        toast.error("أدخل الوزن الكلي بالجرام");
        return;
      }
      if (!valid(qc)) {
        toast.error("أدخل العيار");
        return;
      }
      if (!valid(qg) && !(Number(totalPaid) > 0)) {
        toast.error("أدخل سعر الجرام أو المبلغ المدفوع");
        return;
      }
      items = [
        {
          name: null,
          rawWeightGrams: qw,
          carat: qc,
          pricePerGram: valid(qg) ? qg : 0,
          price: quickPrice,
        },
      ];
      total = Number(totalPaid) > 0 ? Number(totalPaid) : autoTotal;
    } else {
      const validRows = rows.filter(
        (r) => valid(num(r.weight)) && valid(num(r.carat)) && valid(num(r.ppg)),
      );
      if (validRows.length === 0) {
        toast.error("أضف قطعة واحدة صحيحة على الأقل (وزن + عيار + سعر جرام)");
        return;
      }
      if (!(Number(totalPaid) > 0) && sumSuggested <= 0) {
        toast.error("أدخل المبلغ المدفوع أو سعر الجرام");
        return;
      }
      items = validRows.map((r) => ({
        name: r.name.trim() || null,
        rawWeightGrams: num(r.weight),
        carat: num(r.carat),
        pricePerGram: valid(num(r.ppg)) ? num(r.ppg) : 0,
        price: rowPrice(r),
      }));
      total = Number(totalPaid) > 0 ? Number(totalPaid) : sumSuggested;
    }
    if (!paymentMethods.length) {
      toast.error("اختر طريقة دفع واحدة على الأقل");
      return;
    }

    setSaving(true);
    try {
      await api.post(`/branches/${branchId}/scrap-purchases`, {
        items,
        total: round2(total),
        payments: [{ paymentMethod: paymentMethods[0], amount: round2(total) }],
        note: note.trim() || null,
      });
      toast.success("تم تسجيل شراء الكسر");
      setQuickWeight("");
      setQuickPpg("");
      setQuickCarat("925");
      setTotalPaid("");
      setNote("");
      setRows([{ key: "r1", name: "", weight: "", carat: "925", ppg: "" }]);
      setHistPage(1);
      load(1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تسجيل شراء الكسر");
    } finally {
      setSaving(false);
    }
  }

  const histPages = Math.max(1, Math.ceil(histTotal / pageSize));

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Coins className="h-4 w-4" />
            شراء كسر
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            يزداد رصيد الكسر للفرع بعد التحييف — (الوزن ÷ 925) × العيار عندما
            يكون العيار غير 925، ويُحسب سعر الشراء على الوزن بعد التحييف (سعر
            الجرام × الوزن بعد التحييف).
          </p>
        </div>
        <div className="space-y-5 p-5">
          <div className="grid w-full max-w-xs grid-cols-2 rounded-xl border bg-muted/60 p-1">
            <button
              type="button"
              onClick={() => setMode("quick")}
              className={
                mode === "quick"
                  ? "h-10 rounded-lg bg-background text-sm font-semibold shadow-sm"
                  : "h-10 rounded-lg text-sm font-medium text-muted-foreground"
              }
            >
              سريع (إجمالي)
            </button>
            <button
              type="button"
              onClick={() => setMode("detailed")}
              className={
                mode === "detailed"
                  ? "h-10 rounded-lg bg-background text-sm font-semibold shadow-sm"
                  : "h-10 rounded-lg text-sm font-medium text-muted-foreground"
              }
            >
              تفصيلي
            </button>
          </div>

          {mode === "quick" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label className={labelCls} htmlFor="sw">
                    الوزن الكلي (جرام)
                  </label>
                  <input
                    id="sw"
                    dir="ltr"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.001"
                    className={inputCls}
                    placeholder="15.500"
                    value={quickWeight}
                    onChange={(e) => setQuickWeight(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls} htmlFor="sc">
                    العيار
                  </label>
                  <input
                    id="sc"
                    dir="ltr"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="1"
                    className={inputCls}
                    placeholder="925"
                    value={quickCarat}
                    onChange={(e) => setQuickCarat(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls} htmlFor="sg">
                    سعر الجرام (اختياري)
                  </label>
                  <input
                    id="sg"
                    dir="ltr"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    className={inputCls}
                    placeholder="35.00"
                    value={quickPpg}
                    onChange={(e) => setQuickPpg(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {SCRAP_CARATS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setQuickCarat(String(c))}
                    className={
                      quickCarat === String(c)
                        ? "h-9 rounded-lg border-2 border-primary bg-primary px-3 text-sm font-semibold text-primary-foreground"
                        : "h-9 rounded-lg border border-input bg-card px-3 text-sm font-medium text-muted-foreground"
                    }
                  >
                    {c}
                  </button>
                ))}
              </div>

              {quickRefined != null && (
                <div
                  className={
                    quickNeedsRefine
                      ? "rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm"
                      : "rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm"
                  }
                >
                  <p
                    className={
                      quickNeedsRefine
                        ? "font-medium text-amber-700 dark:text-amber-400"
                        : "font-medium text-emerald-700 dark:text-emerald-400"
                    }
                  >
                    {quickNeedsRefine ? (
                      <>
                        التحييف:{" "}
                        <bdi
                          dir="ltr"
                          className="inline-block whitespace-nowrap tabular-nums"
                        >
                          {fmt(qw)} ÷ 925 × {fmt(qc)} = {fmt(quickRefined)} جم
                        </bdi>{" "}
                        تُضاف لرصيد الكسر
                      </>
                    ) : (
                      <>
                        عيار 925 — <b>لا تحييف</b>، الوزن المضاف{" "}
                        <b dir="ltr" className="tabular-nums">
                          {fmt(quickRefined)} جم
                        </b>
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-2">
                {rows.map((r, i) => {
                  const rw = num(r.weight);
                  const rc = num(r.carat);
                  const rf = valid(rw) && valid(rc) ? refine(rw, rc) : null;
                  const needs = valid(rc) && Math.abs(rc - 925) >= 1e-9;
                  return (
                    <div
                      key={r.key}
                      className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/30 p-3 sm:grid-cols-[1fr_1fr_1fr_1fr_auto_auto]"
                    >
                      <div className="col-span-2 space-y-1 sm:col-span-1">
                        <label className={labelCls} htmlFor={`n${i}`}>
                          الاسم (اختياري)
                        </label>
                        <input
                          id={`n${i}`}
                          className={inputCls}
                          placeholder="سلسلة / خاتم..."
                          value={r.name}
                          onChange={(e) =>
                            setRow(r.key, "name", e.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <label className={labelCls} htmlFor={`w${i}`}>
                          الوزن (جم)
                        </label>
                        <input
                          id={`w${i}`}
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.001"
                          className={inputCls}
                          placeholder="5.000"
                          value={r.weight}
                          onChange={(e) =>
                            setRow(r.key, "weight", e.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <label className={labelCls} htmlFor={`c${i}`}>
                          العيار
                        </label>
                        <input
                          id={`c${i}`}
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="1"
                          className={inputCls}
                          placeholder="925"
                          value={r.carat}
                          onChange={(e) =>
                            setRow(r.key, "carat", e.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <label className={labelCls} htmlFor={`g${i}`}>
                          سعر الجرام
                        </label>
                        <input
                          id={`g${i}`}
                          dir="ltr"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          className={inputCls}
                          placeholder="35.00"
                          value={r.ppg}
                          onChange={(e) => setRow(r.key, "ppg", e.target.value)}
                        />
                      </div>
                      <div className="hidden items-end sm:flex">
                        {rf != null && needs && (
                          <span className="mb-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            تحييف {fmt(rf)} جم
                          </span>
                        )}
                      </div>
                      <div className="flex items-end justify-end sm:justify-start">
                        <button
                          type="button"
                          onClick={() => removeRow(r.key)}
                          disabled={rows.length === 1}
                          className={btn.icon}
                          aria-label="حذف القطعة"
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button type="button" onClick={addRow} className={btn.outline}>
                <Plus className="h-4 w-4" />
                إضافة قطعة
              </button>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border bg-muted/40 px-4 py-2.5 text-center">
                  <p className="text-[11px] text-muted-foreground">
                    الوزن الخام
                  </p>
                  <p dir="ltr" className="text-base font-bold tabular-nums">
                    {fmt(sumRaw)}{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">
                      جم
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border bg-emerald-500/10 px-4 py-2.5 text-center">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    بعد التحييف
                  </p>
                  <p
                    dir="ltr"
                    className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400"
                  >
                    {fmt(sumRefined)}{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">
                      جم
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border bg-primary/10 px-4 py-2.5 text-center">
                  <p className="text-[11px] text-primary">إجمالي السعر</p>
                  <p
                    dir="ltr"
                    className="text-base font-bold tabular-nums text-primary"
                  >
                    {fmt(sumSuggested)}{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">
                      جنيه
                    </span>
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-1.5 sm:max-w-xs">
            <label className={labelCls} htmlFor="sp">
              المبلغ المدفوع (جنيه)
            </label>
            <input
              id="sp"
              dir="ltr"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className={inputCls}
              placeholder={
                mode === "quick"
                  ? autoTotal > 0
                    ? String(autoTotal)
                    : "0.00"
                  : sumSuggested > 0
                    ? String(sumSuggested)
                    : "0.00"
              }
              value={totalPaid}
              onChange={(e) => setTotalPaid(e.target.value)}
            />
            {mode === "quick" && autoTotal > 0 && (
              <p className="text-xs text-muted-foreground">
                الموصى به:{" "}
                <b dir="ltr" className="tabular-nums">
                  {fmt(autoTotal)} جنيه
                </b>{" "}
                (
                {quickNeedsRefine
                  ? "الوزن بعد التحييف × سعر الجرام"
                  : "الوزن × سعر الجرام"}
                )
              </p>
            )}
            {mode === "detailed" && sumSuggested > 0 && (
              <p className="text-xs text-muted-foreground">
                الموصى به:{" "}
                <b dir="ltr" className="tabular-nums">
                  {fmt(sumSuggested)} جنيه
                </b>{" "}
                (مجموع سعر القطع بعد التحييف)
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label className={labelCls}>طريقة الدفع (يمكن أكثر من طريقة)</label>
            <PaymentChips value={paymentMethods} onChange={setPaymentMethods} />
          </div>

          <div className="space-y-1.5">
            <label className={labelCls} htmlFor="sn2">
              ملاحظات (اختياري)
            </label>
            <input
              id="sn2"
              className={inputCls}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: عميل جديد"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className={`${btn.primary} w-full`}
          >
            {saving ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Coins className="h-5 w-5" />
            )}
            {saving ? "جارٍ التسجيل..." : "تسجيل شراء الكسر"}
          </button>
        </div>
      </form>

      <section className={cardCls}>
        <div className="border-b px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <History className="h-4 w-4" />
            سجل شراء الكسر
          </h2>
        </div>
        <div className="space-y-3 p-5">
          {histLoading && purchases.length === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-20 w-full animate-pulse rounded-xl border bg-muted/50"
                />
              ))}
            </div>
          ) : purchases.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Coins className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                لا توجد مشتريات كسر بعد
              </p>
            </div>
          ) : (
            <>
              {purchases.map((p) => {
                const sumRef = round3(
                  p.items.reduce((s, it) => s + it.refinedWeightGrams, 0),
                );
                return (
                  <div key={p.id} className="rounded-xl border bg-muted/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">شراء كسر #{p.id}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(p.createdAt).toLocaleString("ar-EG")} ·{" "}
                          {p.user?.name ?? "—"}
                        </p>
                      </div>
                      <p dir="ltr" className="text-lg font-bold tabular-nums">
                        {fmt(p.total)} جنيه
                      </p>
                    </div>
                    <div className="mt-2">
                      <PaymentBadges methods={p.paymentMethods} />
                    </div>
                    <div className="mt-3 space-y-1.5 divide-y rounded-xl border bg-card">
                      {p.items.map((it) => (
                        <div
                          key={it.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                        >
                          <span className="flex items-center gap-1.5">
                            {it.name ?? "قطعة غير مخصصة"}
                            <span className={badge.outline}>{it.carat}</span>
                          </span>
                          <span
                            dir="ltr"
                            className="text-xs tabular-nums text-muted-foreground"
                          >
                            {fmt(it.weightGrams)} جم
                            {it.carat !== 925
                              ? ` → ${fmt(it.refinedWeightGrams)} جم`
                              : ""}
                            {it.pricePerGram > 0
                              ? ` × ${fmt(it.pricePerGram)} = ${fmt(it.price)}`
                              : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
                      يزيد رصيد الكسر بـ{" "}
                      <b dir="ltr" className="tabular-nums">
                        {fmt(sumRef)} جم
                      </b>{" "}
                      (بعد التحييف)
                    </p>
                    {p.note && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        ملاحظة: {p.note}
                      </p>
                    )}
                  </div>
                );
              })}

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

function ScrapDeliveryPanel({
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
        payments: [{ paymentMethod: paymentMethods[0], amount: round2(w * p) }],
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

function ExpensePanel({ branchId }: { branchId: number }) {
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
    const onDeleted = () => load();
    s.on("expense:created", onCreated);
    s.on("expense:deleted", onDeleted);
    return () => {
      s.off("expense:created", onCreated);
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
              {EXPENSE_CATEGORIES.map((c) => (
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
                      <p className="font-semibold">
                        {EXPENSE_CATEGORY_LABELS[e.category]}
                      </p>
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
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(e)}
                        className={btn.icon}
                        aria-label="حذف المصروف"
                        title="حذف المصروف"
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </button>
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

type ReportSub = "sales" | "deliveries" | "purchases" | "expenses" | "profit";

const REPORT_SUBS: { key: ReportSub; label: string }[] = [
  { key: "sales", label: "فواتير البيعة" },
  { key: "deliveries", label: "تسليم كسر" },
  { key: "purchases", label: "شراء كسر" },
  { key: "expenses", label: "مصروفات" },
  { key: "profit", label: "الربح" },
];

function Stat({
  label,
  count,
  value,
  tone,
}: {
  label: string;
  count?: number;
  value?: number;
  tone: "emerald" | "primary" | "amber" | "red";
}) {
  const toneCls = {
    emerald: "text-emerald-600 dark:text-emerald-400",
    primary: "text-primary",
    amber: "text-amber-600 dark:text-amber-400",
    red: "text-red-600 dark:text-red-400",
  }[tone];
  return (
    <div className="rounded-xl border bg-muted/40 px-4 py-3">
      <div className="flex items-center justify-between gap-1">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        {count != null && (
          <span className="text-[10px] text-muted-foreground">
            {count} عملية
          </span>
        )}
      </div>
      <p dir="ltr" className={`text-lg font-bold tabular-nums ${toneCls}`}>
        {value != null ? fmt(value) : "—"}
      </p>
    </div>
  );
}

function DeliveryCard({ d }: { d: ScrapDelivery }) {
  return (
    <section className={cardCls}>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">
              تسليم كسر #{d.id}
              <span className={`${badge.outline} ms-2`}>
                {SCRAP_DELIVERY_SOURCE_LABELS[d.sourceType] ?? d.sourceType}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(d.createdAt).toLocaleString("ar-EG")} ·{" "}
              {d.user?.name ?? "—"}
            </p>
          </div>
          <p dir="ltr" className="text-lg font-bold tabular-nums">
            {fmt(d.total)} جنيه
          </p>
        </div>
        <PaymentBadges methods={d.paymentMethods} />
        <div className="grid gap-1 rounded-xl border px-3 py-2 text-xs tabular-nums sm:grid-cols-2">
          <span className="text-muted-foreground">
            الوزن{" "}
            <b dir="ltr">
              {fmt(d.weightGrams)} جم × {fmt(d.pricePerGram)}
            </b>
          </span>
          <span className="text-muted-foreground">
            متوسط الشراء <b dir="ltr">{fmt(d.avgCostPerGram)} /جم</b>
          </span>
          <span className="text-muted-foreground">
            التكلفة <b dir="ltr">{fmt(d.costTotal)}</b>
          </span>
          <span
            className={
              d.profit >= 0
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-red-600 dark:text-red-400"
            }
          >
            {d.profit >= 0 ? "الربح" : "الخسارة"}{" "}
            <b dir="ltr">
              {d.profit >= 0 ? "+" : ""}
              {fmt(d.profit)}
            </b>
          </span>
        </div>
        {d.note && (
          <p className="text-xs text-muted-foreground">ملاحظة: {d.note}</p>
        )}
      </div>
    </section>
  );
}

function PurchaseCard({ p }: { p: ScrapPurchase }) {
  const sumRef = round3(
    p.items.reduce((s, it) => s + it.refinedWeightGrams, 0),
  );
  return (
    <section className={cardCls}>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">شراء كسر #{p.id}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(p.createdAt).toLocaleString("ar-EG")} ·{" "}
              {p.user?.name ?? "—"}
            </p>
          </div>
          <p dir="ltr" className="text-lg font-bold tabular-nums">
            {fmt(p.total)} جنيه
          </p>
        </div>
        <PaymentBadges methods={p.paymentMethods} />
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs text-muted-foreground">
          <span>{p.items.length} قطعة</span>
          <span dir="ltr" className="tabular-nums">
            الوزن بعد التحييف {fmt(sumRef)} جم
          </span>
        </div>
        {p.note && (
          <p className="text-xs text-muted-foreground">ملاحظة: {p.note}</p>
        )}
      </div>
    </section>
  );
}

function ExpenseCard({ e, onDelete }: { e: Expense; onDelete?: () => void }) {
  return (
    <section className={cardCls}>
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/10">
            <Wallet className="h-5 w-5 text-red-600 dark:text-red-400" />
          </div>
          <div>
            <p className="font-semibold">
              {EXPENSE_CATEGORY_LABELS[e.category]}
            </p>
            <p className="text-xs text-muted-foreground">
              {new Date(e.createdAt).toLocaleString("ar-EG")} ·{" "}
              {e.user?.name ?? "—"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <p
            dir="ltr"
            className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400"
          >
            − {fmt(e.amount)} جنيه
          </p>
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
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
        <div className="px-4 pb-3">
          <p className="text-xs text-muted-foreground">ملاحظة: {e.note}</p>
        </div>
      )}
    </section>
  );
}

interface EditRow {
  key: string;
  id?: number;
  categoryId: string;
  itemType: string;
  carat: string;
  weight: string;
  ppg: string;
  price: string;
  workshopShare: string;
}

function SaleEditModal({
  sale,
  branchId,
  categories,
  workshopCategories,
  onClose,
  onSaved,
}: {
  sale: Sale | null;
  branchId: number;
  categories: Category[];
  workshopCategories: Category[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const allCats = useMemo(() => {
    const set = new Map<number, Category>();
    for (const c of categories) set.set(c.id, c);
    for (const c of workshopCategories) set.set(c.id, c);
    if (sale) {
      for (const it of sale.items) {
        if (!set.has(it.categoryId)) {
          set.set(it.categoryId, {
            id: it.categoryId,
            name: it.category.name,
            slug: it.category.name,
            categoryType: it.category.categoryType,
            soldByWeight: it.category.soldByWeight,
            typeId: null,
            type: null,
          });
        }
      }
    }
    return [...set.values()];
  }, [categories, workshopCategories, sale]);

  const [rows, setRows] = useState<EditRow[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([
    "CASH",
  ]);
  const [note, setNote] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [reservationNote, setReservationNote] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [editReason, setEditReason] = useState("");

  useEffect(() => {
    if (!sale) return;
    setRows(
      sale.items.map((it, i) => ({
        key: `${it.id}-${i}`,
        id: it.id,
        categoryId: String(it.categoryId),
        itemType: it.itemType ?? "",
        carat: it.carat ?? "",
        weight:
          it.originalGrams && it.originalGrams > 0
            ? String(it.originalGrams)
            : it.weightGrams > 0
              ? String(it.weightGrams)
              : "",
        ppg: it.pricePerGram > 0 ? String(it.pricePerGram) : "",
        price: String(it.price),
        workshopShare:
          it.workshopShare != null && it.workshopShare > 0
            ? String(it.workshopShare)
            : "",
      })),
    );
    setPaymentMethods([...sale.paymentMethods]);
    setNote(sale.note ?? "");
    setCustomerName(sale.customerName ?? "");
    setCustomerPhone(sale.customerPhone ?? "");
    setReservationNote(sale.reservationNote ?? "");
    setEditReason(sale.editReason ?? "");
    setPaidAmount(sale.status === "RESERVED" ? String(sale.paidAmount) : "");
  }, [sale]);

  const isReserved = sale?.status === "RESERVED";

  const catOf = (r: EditRow) =>
    allCats.find((c) => c.id === Number(r.categoryId));

  const rowTotal = (r: EditRow): number => {
    const cat = catOf(r);
    if (cat?.categoryType === "ITEM" && cat.soldByWeight) {
      const w = num(r.weight);
      const p = num(r.ppg);
      const t = num(r.price);
      if (valid(w) && valid(p)) return round2(w * p);
      return valid(t) ? round2(t) : 0;
    }
    const t = num(r.price);
    return valid(t) ? round2(t) : 0;
  };

  const total = round2(rows.reduce((s, r) => s + rowTotal(r), 0));

  const setRow = (key: string, field: keyof EditRow, value: string) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );

  const removeRow = (key: string) =>
    setRows((prev) => prev.filter((r) => r.key !== key));

  const addRow = () =>
    setRows((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}-${prev.length}`,
        categoryId: "",
        itemType: "",
        carat: "",
        weight: "",
        ppg: "",
        price: "",
        workshopShare: "",
      },
    ]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sale) return;
    for (const r of rows) {
      const cat = catOf(r);
      if (!cat) {
        toast.error("اختر صنفاً لكل عنصر");
        return;
      }
      if (cat.categoryType === "ITEM" && cat.soldByWeight) {
        if (!valid(num(r.weight))) {
          toast.error(`أدخل الوزن لعنصر «${cat.name}»`);
          return;
        }
        if (!valid(num(r.ppg))) {
          toast.error(`أدخل سعر الجرام لعنصر «${cat.name}»`);
          return;
        }
      }
      if (!valid(rowTotal(r))) {
        toast.error(`أدخل السعر لعنصر «${cat.name}»`);
        return;
      }
      if (cat.categoryType === "WORKSHOP" && !valid(num(r.workshopShare))) {
        toast.error(`أدخل نصيب الورشة لعنصر «${cat.name}»`);
        return;
      }
    }
    if (!paymentMethods.length) {
      toast.error("اختر طريقة دفع واحدة على الأقل");
      return;
    }
    let paid: number | undefined;
    if (isReserved) {
      paid = Number(paidAmount) || 0;
      if (paid >= total) {
        toast.error("المبلغ المدفوع يجب أن يكون أقل من إجمالي البيعة");
        return;
      }
    }
    setSaving(true);
    try {
      await api.patch<{ sale: Sale }>(
        `/branches/${branchId}/sales/${sale.id}`,
        {
          note: note.trim() || null,
          paidAmount: paid,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          reservationNote: isReserved ? reservationNote.trim() || null : null,
          editReason: editReason.trim() || null,
          paymentMethods,
          items: rows.map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            categoryId: Number(r.categoryId) || undefined,
            itemType: r.itemType || null,
            carat: r.carat ? Number(r.carat) : null,
            originalGrams: Number(r.weight) || 0,
            weightGrams: Number(r.weight) || 0,
            pricePerGram: Number(r.ppg) || 0,
            price: rowTotal(r),
            workshopShare: Number(r.workshopShare) || 0,
          })),
        },
      );
      toast.success(`تم تعديل البيعة #${sale.id}`);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تعديل البيعة");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={Boolean(sale)} onClose={() => !saving && onClose()}>
      {sale && (
        <form onSubmit={submit}>
          <div className="flex items-center justify-between pb-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Pencil className="h-5 w-5 text-amber-600" />
              تعديل بيعة #{sale.id}
            </h2>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className={btn.icon}
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="flex flex-wrap items-center gap-2 pb-3 text-sm text-muted-foreground">
            الحالة: <StatusBadge status={sale.status} />
            صحّح الأصناف أو الأسعار أو بيانات العميل وسيظهر في السجل أن البيعة
            «معدلة».
          </p>

          <div className="space-y-3">
            {rows.map((r) => {
              const cat = catOf(r);
              const isWeight = cat?.categoryType === "ITEM" && cat.soldByWeight;
              const showSilverType = cat?.categoryType === "ITEM";
              return (
                <div key={r.key} className="rounded-xl border bg-muted/30 p-3">
                  <div className="flex items-center gap-2">
                    <select
                      value={r.categoryId}
                      onChange={(e) =>
                        setRow(r.key, "categoryId", e.target.value)
                      }
                      className={`${inputCls} h-10 flex-1 text-sm`}
                    >
                      <option value="" disabled>
                        اختر الصنف
                      </option>
                      {allCats.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name}{" "}
                          {c.categoryType === "WORKSHOP" ? "(ورشة)" : ""}
                        </option>
                      ))}
                    </select>
                    {showSilverType && (
                      <select
                        value={r.itemType}
                        onChange={(e) =>
                          setRow(r.key, "itemType", e.target.value)
                        }
                        className={`${inputCls} h-10 w-28 shrink-0 text-sm`}
                      >
                        <option value="">النوع</option>
                        <option value="MEN">رجالي</option>
                        <option value="WOMEN">حريمي</option>
                        <option value="SCRAP">كسر</option>
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => removeRow(r.key)}
                      className={btn.icon}
                      aria-label="حذف العنصر"
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {isWeight && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.001"
                        placeholder="وزن"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.weight}
                        onChange={(e) =>
                          setRow(r.key, "weight", e.target.value)
                        }
                      />
                    )}
                    {isWeight && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="سعر الجرام"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.ppg}
                        onChange={(e) => setRow(r.key, "ppg", e.target.value)}
                      />
                    )}
                    {isWeight && (
                      <select
                        value={r.carat}
                        onChange={(e) => setRow(r.key, "carat", e.target.value)}
                        className={`${inputCls} h-10 text-sm`}
                      >
                        <option value="">عيار</option>
                        {CARATS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      dir="ltr"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      placeholder="السعر"
                      className={`${inputCls} h-10 text-sm`}
                      value={r.price}
                      onChange={(e) => setRow(r.key, "price", e.target.value)}
                    />
                    {cat?.categoryType === "WORKSHOP" && (
                      <input
                        dir="ltr"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        placeholder="نصيب الورشة"
                        className={`${inputCls} h-10 text-sm`}
                        value={r.workshopShare}
                        onChange={(e) =>
                          setRow(r.key, "workshopShare", e.target.value)
                        }
                      />
                    )}
                  </div>
                  <p
                    dir="ltr"
                    className="mt-1.5 text-end text-xs font-semibold tabular-nums text-muted-foreground"
                  >
                    {fmt(rowTotal(r))} جنيه
                  </p>
                </div>
              );
            })}
            <button
              type="button"
              onClick={addRow}
              className={`${btn.outline} w-full`}
            >
              <Plus className="h-4 w-4" />
              إضافة عنصر
            </button>
          </div>

          <div className="mt-3 space-y-1.5">
            <label className={labelCls}>سبب التعديل (اختياري)</label>
            <input
              className={inputCls}
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="مثال: تصحيح الوزن أو السعر"
              maxLength={255}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <label className={labelCls}>اسم العميل</label>
              <input
                className={inputCls}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="مثال: أحمد"
              />
            </div>
            <div className="space-y-1.5">
              <label className={labelCls}>هاتف العميل</label>
              <input
                dir="ltr"
                className={inputCls}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </div>
          </div>

          {isReserved && (
            <div className="mt-3 space-y-1.5">
              <label className={labelCls} htmlFor="edit-paid">
                المبلغ المدفوع — المتبقي يُسدَّد عند الاستلام
              </label>
              <input
                id="edit-paid"
                dir="ltr"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className={inputCls}
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
              />
            </div>
          )}
          {isReserved && (
            <div className="mt-3 space-y-1.5">
              <label className={labelCls} htmlFor="edit-res-note">
                ملاحظة الحجز
              </label>
              <input
                id="edit-res-note"
                className={inputCls}
                value={reservationNote}
                onChange={(e) => setReservationNote(e.target.value)}
                placeholder="مثال: حجز حتى الجمعة"
              />
            </div>
          )}

          <div className="mt-3 space-y-2">
            <label className={labelCls}>طريقة الدفع</label>
            <PaymentChips value={paymentMethods} onChange={setPaymentMethods} />
          </div>
          <div className="mt-3 space-y-1.5">
            <label className={labelCls} htmlFor="edit-note">
              ملاحظات
            </label>
            <input
              id="edit-note"
              className={inputCls}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظات إضافية"
            />
          </div>

          <hr className="my-4 border-border" />
          <div className="flex items-center justify-between">
            <span className="font-semibold">الإجمالي بعد التعديل</span>
            <span dir="ltr" className="text-2xl font-bold tabular-nums">
              {fmt(total)} جنيه
            </span>
          </div>
          {isReserved && (
            <div className="mt-2 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
              <span className="text-amber-700 dark:text-amber-400">
                المتبقي بعد الدفع
              </span>
              <b
                dir="ltr"
                className="tabular-nums text-amber-700 dark:text-amber-400"
              >
                {fmt(round2(total - (Number(paidAmount) || 0)))} جنيه
              </b>
            </div>
          )}
          <div className="mt-5 grid gap-2">
            <button
              type="submit"
              disabled={saving}
              className={`${btn.primary} w-full`}
            >
              {saving ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Pencil className="h-5 w-5" />
              )}
              {saving ? "جارٍ الحفظ..." : "حفظ التعديل"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className={`${btn.outline} w-full`}
            >
              إلغاء
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function ReservationsPanel({ branchId }: { branchId: number }) {
  const [reservations, setReservations] = useState<Sale[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const pageSize = 10;

  const [completeTarget, setCompleteTarget] = useState<Sale | null>(null);
  const [completing, setCompleting] = useState(false);

  const load = useCallback(
    async (p = page) => {
      setLoading(true);
      try {
        const q = new URLSearchParams({
          page: String(p),
          limit: String(pageSize),
        });
        if (debouncedSearch.trim()) q.set("search", debouncedSearch.trim());
        q.set("reservedOnly", "true");
        const data = await api.get<PagedSales>(
          `/branches/${branchId}/sales?${q.toString()}`,
        );
        setReservations(data.items);
        setTotal(data.pagination.total);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "تعذر جلب الحجوزات");
      } finally {
        setLoading(false);
      }
    },
    [branchId, debouncedSearch, page],
  );

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(search);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    load(1);
  }, [load]);

  useEffect(() => {
    const s = getSocket();
    const refresh = () => load(1);
    s.on("sale:created", refresh);
    s.on("sale:completed", refresh);
    s.on("sale:returned", refresh);
    return () => {
      s.off("sale:created", refresh);
      s.off("sale:completed", refresh);
      s.off("sale:returned", refresh);
    };
  }, [load]);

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
      load(1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر إتمام الحجز");
    } finally {
      setCompleting(false);
    }
  }

  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      <section className={cardCls}>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              className={`${inputCls} h-11 ps-10 text-sm`}
              placeholder="بحث بالاسم أو رقم الهاتف..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="بحث بالاسم أو رقم الهاتف"
            />
          </div>
          <p className="text-sm text-muted-foreground">{total} حجز معلّق</p>
        </div>
      </section>

      {loading && reservations.length === 0 ? (
        <SkeletonRows />
      ) : reservations.length === 0 ? (
        <EmptyBox
          text={
            debouncedSearch.trim()
              ? "لا توجد حجوزات مطابقة للبحث"
              : "لا توجد حجوزات معلّقة"
          }
        />
      ) : (
        <div className="space-y-3">
          {reservations.map((s) => (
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

const PROFIT_TYPE_LABELS: Record<"all" | ProfitType, string> = {
  all: "كل الأنواع",
  MEN: "رجالي",
  WOMEN: "حريمي",
  KASR: "كسر",
};

const PROFIT_TYPE_COLORS: Record<ProfitType, string> = {
  MEN: "text-primary",
  WOMEN: "text-emerald-600 dark:text-emerald-400",
  KASR: "text-amber-600 dark:text-amber-400",
};

function profitCls(v: number): string {
  return v >= 0
    ? "text-emerald-600 dark:text-emerald-400"
    : "text-red-600 dark:text-red-400";
}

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
            <option value="KASR">كسر</option>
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
            className={`text-2xl font-bold tabular-nums ${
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

      <div className="grid grid-cols-3 gap-2">
        {(["MEN", "WOMEN", "KASR"] as ProfitType[]).map((t) => (
          <div key={t} className="rounded-xl border bg-muted/40 px-4 py-3">
            <p className="text-[11px] text-muted-foreground">
              {PROFIT_TYPE_LABELS[t]}
            </p>
            <p
              dir="ltr"
              className={`text-lg font-bold tabular-nums ${PROFIT_TYPE_COLORS[t]}`}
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
            <table className="w-full text-sm">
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
                      <th className="px-3 py-2 text-start font-medium">كسر</th>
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
                          className={`px-3 py-2 tabular-nums ${profitCls(row.KASR)}`}
                        >
                          {fmt(row.KASR)}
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

type ReportPeriod = "day" | "month" | "year" | "range";

const REPORT_PERIODS: { key: ReportPeriod; label: string }[] = [
  { key: "day", label: "يومي" },
  { key: "month", label: "شهري" },
  { key: "year", label: "سنوي" },
  { key: "range", label: "رنج مخصص" },
];

const MOVEMENT_META: Record<
  ReportMovementKind,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    iconCls: string;
  }
> = {
  SALE: {
    label: "بيعة",
    icon: ShoppingCart,
    iconCls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  RESERVATION: {
    label: "حجز",
    icon: Clock,
    iconCls: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  RETURN: {
    label: "مرتجع بيع",
    icon: Undo2,
    iconCls: "bg-red-500/10 text-red-600 dark:text-red-400",
  },
  DELIVERY: {
    label: "تسليم كسر",
    icon: Send,
    iconCls: "bg-primary/10 text-primary",
  },
  PURCHASE: {
    label: "شراء كسر",
    icon: Coins,
    iconCls: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  EXPENSE: {
    label: "مصروف",
    icon: Wallet,
    iconCls: "bg-red-500/10 text-red-600 dark:text-red-400",
  },
  SUPPLIER_INVOICE: {
    label: "فاتورة مورد",
    icon: Receipt,
    iconCls: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  SUPPLIER_PAYMENT: {
    label: "دفعة مورد",
    icon: Coins,
    iconCls: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  MANUAL_SILVER: {
    label: "تعديل يدوي للفضة",
    icon: Pencil,
    iconCls: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
};

const SILVER_TYPE_LABELS_MOVE: Record<string, string> = {
  MEN: "رجالي",
  WOMEN: "حريمي",
  KASR: "كسر",
};

const SUMMARY_KINDS: { kind: ReportMovementKind; label: string }[] = [
  { kind: "SALE", label: "مبيعات للعملاء" },
  { kind: "DELIVERY", label: "تسليم كسر للتجار" },
  { kind: "PURCHASE", label: "شراء كسر" },
  { kind: "EXPENSE", label: "مصروفات" },
  { kind: "SUPPLIER_INVOICE", label: "فواتير موردين (استلام فضة)" },
  { kind: "MANUAL_SILVER", label: "تعديل يدوي للفضة" },
];

// أقسام الحركات المفصّلة بالترتيب المطلوب — الأقسام الفارغة لا تظهر في التقرير
const REPORT_SECTIONS: Array<{ kind: ReportMovementKind; title: string }> = [
  { kind: "SALE", title: "المبيعات" },
  { kind: "RESERVATION", title: "الحجوزات" },
  { kind: "RETURN", title: "المرتجعات" },
  { kind: "EXPENSE", title: "المصروفات" },
  { kind: "SUPPLIER_PAYMENT", title: "الدفعات" },
  { kind: "SUPPLIER_INVOICE", title: "فواتير الموردين" },
];

const REPORT_ORDINALS = [
  "رابعاً",
  "خامساً",
  "سادساً",
  "سابعاً",
  "ثامناً",
  "تاسعاً",
  "عاشراً",
];

function DetailedReportModal({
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

function ReportPanel({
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
    s.on("expense:deleted", refresh);
    return () => {
      s.off("sale:created", refresh);
      s.off("sale:updated", refresh);
      s.off("sale:returned", refresh);
      s.off("sale:completed", refresh);
      s.off("scrap:created", refresh);
      s.off("scrap:delivered", refresh);
      s.off("expense:created", refresh);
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

function SkeletonRows() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="h-20 w-full animate-pulse rounded-xl border bg-muted/50"
        />
      ))}
    </div>
  );
}

function EmptyBox({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-12 text-center">
      <History className="h-8 w-8 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function Pager({
  page,
  pages,
  onPrev,
  onNext,
}: {
  page: number;
  pages: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center justify-between pt-1">
      <p className="text-sm text-muted-foreground">
        صفحة {page} من {pages}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={onPrev}
          className={btn.outline}
        >
          السابق
        </button>
        <button
          type="button"
          disabled={page >= pages}
          onClick={onNext}
          className={btn.outline}
        >
          التالي
        </button>
      </div>
    </div>
  );
}

function BullionSaleFields({
  stock,
  pick,
  setPick,
  count,
  setCount,
  ppg,
  setPpg,
}: {
  stock: BullionStockItem[];
  pick: string;
  setPick: (v: string) => void;
  count: string;
  setCount: (v: string) => void;
  ppg: string;
  setPpg: (v: string) => void;
}) {
  const picked = stock.find((s) => String(s.id) === pick) ?? null;
  const c = num(count);
  const g = num(ppg);
  const original =
    picked && valid(c) ? round3(c * picked.weightPerBullion) : null;
  const refined = original != null ? round3((original / 925) * 999) : null;
  const totalPrice = original != null && valid(g) ? round2(original * g) : null;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className={labelCls}>السبيكة من المخزون</label>
        {stock.length > 0 && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs">
            إجمالي رصيد السبائك المحيّف بالفرع:{" "}
            <b dir="ltr">
              {fmt(stock.reduce((a, s) => a + s.refinedGrams, 0))}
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

export default function BranchSalesPage() {
  const { branchId } = useParams();
  const id = Number(branchId);
  const { branches, loading: branchesLoading } = useBranches();
  const { categories, workshopCategories } = useCatalog();
  const branch = useMemo(
    () => branches.find((b) => b.id === id),
    [branches, id],
  );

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
  const [workshopShare, setWorkshopShare] = useState("");

  const [avgCosts, setAvgCosts] = useState<{
    men: number;
    women: number;
    kasr: number;
    combined: number;
  } | null>(null);

  const [bullionStock, setBullionStock] = useState<BullionStockItem[]>([]);
  const [bullionPick, setBullionPick] = useState("");
  const [bullionCount, setBullionCount] = useState("");
  const [bullionPpg, setBullionPpg] = useState("");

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
    const onSilver = (p: { branchId: number }) => {
      if (p.branchId !== id) return;
      loadAvgCosts();
    };
    s.on("silver:updated", onSilver);
    return () => {
      s.off("silver:updated", onSilver);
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

  const clearNumberFields = useCallback(() => {
    setWeight("");
    setPpg("");
    setPrice("");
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
            price: round2(original * g),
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
      carat,
      calc,
      clearNumberFields,
      typeKey,
      bullionStock,
      bullionPick,
      bullionCount,
      bullionPpg,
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
          payments: [
            {
              paymentMethod: paymentMethods[0],
              amount: saleStatus === "RESERVED" ? paid! : cartTotal,
            },
          ],
          items: cart.map((it) =>
            it.categoryType === "BULLION"
              ? {
                  kind: "BULLION" as const,
                  bullionTypeId: it.bullionTypeId!,
                  weightPerBullion: it.weightPerBullion!,
                  count: it.bullionCount!,
                  pricePerGram: it.pricePerGram,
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
            الربح المتوقع (متوسط سعر الجرام)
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
        <div>
          <Link to="/branches" className={`${btn.ghost} -ms-2 mb-1`}>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            الفروع
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
            <Receipt className="h-5 w-5 sm:h-6 sm:w-6" />
            مبيعات الفرع — {branch.name}
          </h1>
        </div>

        <SilverStrip silver={branch.silver} />
      </FadeIn>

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
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-background px-4 text-xs font-semibold shadow-sm sm:text-sm"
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
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-background px-4 text-xs font-semibold shadow-sm sm:text-sm"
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
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-background px-4 text-xs font-semibold shadow-sm sm:text-sm"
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
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-background px-4 text-xs font-semibold shadow-sm sm:text-sm"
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
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-background px-4 text-xs font-semibold shadow-sm sm:text-sm"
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
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-background px-4 text-xs font-semibold shadow-sm sm:text-sm"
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
              ? "flex h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-background px-4 text-xs font-semibold shadow-sm sm:text-sm"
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
                      className={`grid gap-3 ${typeKey === "workshop" ? "sm:grid-cols-2" : ""}`}
                    >
                      <div className="space-y-1.5">
                        <label htmlFor="t2" className={labelCls}>
                          {typeKey === "workshop"
                            ? "المبلغ المستلم من العميل"
                            : "السعر"}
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
                      {typeKey === "workshop" && (
                        <div className="space-y-1.5">
                          <label htmlFor="ws" className={labelCls}>
                            نصيب الورشة
                          </label>
                          <input
                            id="ws"
                            dir="ltr"
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.01"
                            className={inputCls}
                            placeholder="0.00"
                            value={workshopShare}
                            onChange={(e) => setWorkshopShare(e.target.value)}
                          />
                        </div>
                      )}
                    </div>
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
