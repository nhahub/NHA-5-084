import { AppError } from './errors.js';
import { poolExec } from './prisma.js';
import { round4 } from './silver.js';

/**
 * الوزن الافتتاحي الشهري — «كم كان إجمالي وزن الفضة في النظام أول يوم من الشهر، وكم صار الآن».
 *
 * المصادر:
 * - الأنواع الرجالي/الحريمي/الكسر: جدول silver_stocks (الرصيد الحالي) + دليل الحركات silver_movements
 *   (كل جرام داخل أو خارج يُسجَّل عبر moveSilver، فالمجموع التاريخي دقيق).
 * - السبائك: جدول branch_bullions (الرصيد الحالي) + مشتريات السبائك bullion_purchases (+) وبنود بيع
 *   السبائك bullion_lines المرتبطة بمبيعات (−). التحويل بين الفروع لا يغيّر إجمالي النظام.
 *
 * القاعدة الحاكمة: رصيد أول الشهر = الرصيد الآن − صافي الحركات من أول الشهر حتى الآن.
 * لذلك يمكن حساب افتتاحي أي شهر بأثر رجعي بدقة، ويُحفظ في silver_monthly_openings كسجل رسمي
 * بتاريخ تسجيله (أول يوم من الشهر أو أول إقلاع بعده).
 */

/** أنواع الفضة التي تُحسب من silver_stocks (السبائك لها مخزونها المستقل) */
export const WEIGHT_SILVER_TYPES = ['MEN', 'WOMEN', 'SCRAP'] as const;

const SILVER_TYPES_IN = `'MEN', 'WOMEN', 'SCRAP'`;

/** حركات داخلية لا تغيّر إجمالي وزن النظام: نقل بين الفروع، تحويل بين الأنواع، توزيع بدون عيار */
const INTERNAL_REASONS_IN = `'TRANSFER_IN', 'TRANSFER_OUT', 'CONVERSION_IN', 'CONVERSION_OUT', 'ALLOCATE'`;

/** عدد الشهور التي تُسجَّل تلقائيًا (الشهر الحالي + الاثنا عشر السابقة) */
export const OPENING_MONTHS = 13;

const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
};

export function monthStart(year: number, month: number): Date {
  return new Date(year, month - 1, 1, 0, 0, 0, 0);
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function shiftStart(base: Date, months: number): Date {
  return new Date(base.getFullYear(), base.getMonth() + months, 1);
}

// ════════════════════════ قراءات الأرصدة الحالية ════════════════════════

interface SilverRow {
  branchId: number;
  type: string;
  grams: unknown;
}

async function currentSilverRows(): Promise<SilverRow[]> {
  return (await poolExec(
    `SELECT branch_id AS branchId, type, COALESCE(SUM(current_grams), 0) AS grams
       FROM silver_stocks
      WHERE type IN (${SILVER_TYPES_IN})
      GROUP BY branch_id, type`,
    [],
  )) as SilverRow[];
}

async function currentBullionRows(): Promise<Array<{ branchId: number; grams: unknown }>> {
  return (await poolExec(
    `SELECT branch_id AS branchId, COALESCE(SUM(count * weight_per_bullion), 0) AS grams
       FROM branch_bullions
      GROUP BY branch_id`,
    [],
  )) as Array<{ branchId: number; grams: unknown }>;
}

async function branchList(): Promise<Array<{ id: number; name: string }>> {
  const rows = (await poolExec(
    `SELECT id, name FROM branches ORDER BY branch_order ASC, id ASC`,
    [],
  )) as Array<{ id: number; name: string }>;
  return rows.map((r) => ({ id: Number(r.id), name: r.name }));
}

// ════════════════════════ صافي الحركات في نافذة زمنية ════════════════════════

type SilverDeltaMap = Map<number, Record<string, number>>;

async function silverDeltas(from: Date, to: Date): Promise<SilverDeltaMap> {
  const rows = (await poolExec(
    `SELECT branch_id AS branchId, type, COALESCE(SUM(delta_grams), 0) AS grams
       FROM silver_movements
      WHERE created_at >= ? AND created_at < ? AND type IN (${SILVER_TYPES_IN})
      GROUP BY branch_id, type`,
    [from, to],
  )) as SilverRow[];

  const map: SilverDeltaMap = new Map();
  for (const r of rows) {
    const bid = Number(r.branchId);
    const rec = map.get(bid) ?? { MEN: 0, WOMEN: 0, SCRAP: 0 };
    rec[r.type] = num(r.grams);
    map.set(bid, rec);
  }
  return map;
}

async function bullionDeltas(from: Date, to: Date): Promise<Map<number, number>> {
  const [purchases, sold] = (await Promise.all([
    poolExec(
      `SELECT branch_id AS branchId, COALESCE(SUM(original_grams), 0) AS grams
         FROM bullion_purchases
        WHERE purchased_at >= ? AND purchased_at < ?
        GROUP BY branch_id`,
      [from, to],
    ),
    poolExec(
      // الوزن المستخدم هو وزن القطع الأصلي (نفس أساس مخزون branch_bullions) وليس المكرَّف 999/925
      `SELECT s.branch_id AS branchId, COALESCE(SUM(bl.original_grams), 0) AS grams
         FROM bullion_lines bl
         JOIN sale_items si ON si.id = bl.sale_item_id
         JOIN sales s ON s.id = si.sale_id
        WHERE s.sale_date >= ? AND s.sale_date < ? AND si.returned = 0
        GROUP BY s.branch_id`,
      [from, to],
    ),
  ])) as [Array<{ branchId: number; grams: unknown }>, Array<{ branchId: number; grams: unknown }>];

  const map = new Map<number, number>();
  for (const r of purchases) map.set(Number(r.branchId), num(r.grams));
  for (const r of sold) {
    const bid = Number(r.branchId);
    map.set(bid, (map.get(bid) ?? 0) - num(r.grams));
  }
  return map;
}

function sumSilverDelta(map: SilverDeltaMap): { byType: Record<string, number>; total: number } {
  const byType: Record<string, number> = { MEN: 0, WOMEN: 0, SCRAP: 0 };
  for (const rec of map.values()) {
    for (const t of WEIGHT_SILVER_TYPES) byType[t] = round4(byType[t] + (rec[t] ?? 0));
  }
  return { byType, total: round4(byType.MEN + byType.WOMEN + byType.SCRAP) };
}

function sumBullionDelta(map: Map<number, number>): number {
  let total = 0;
  for (const g of map.values()) total += g;
  return round4(total);
}

function silverTotalsByType(rows: SilverRow[]): { byType: Record<string, number>; byBranch: Map<number, number>; total: number } {
  const byType: Record<string, number> = { MEN: 0, WOMEN: 0, SCRAP: 0 };
  const byBranch = new Map<number, number>();
  for (const r of rows) {
    const bid = Number(r.branchId);
    const grams = num(r.grams);
    byType[r.type] = round4((byType[r.type] ?? 0) + grams);
    byBranch.set(bid, round4((byBranch.get(bid) ?? 0) + grams));
  }
  return { byType, byBranch, total: round4(byType.MEN + byType.WOMEN + byType.SCRAP) };
}

// ════════════════════════ الجدول: سجل الوزن الافتتاحي ════════════════════════

export interface OpeningSnapshot {
  year: number;
  month: number;
  key: string;
  totalGrams: number;
  silverGrams: number;
  bullionGrams: number;
  capturedAt: string | null;
}

async function readSnapshots(): Promise<OpeningSnapshot[]> {
  const rows = (await poolExec(
    `SELECT year, month, total_grams AS totalGrams, silver_grams AS silverGrams,
            bullion_grams AS bullionGrams, captured_at AS capturedAt
       FROM silver_monthly_openings
      ORDER BY year DESC, month DESC`,
    [],
  )) as Array<Record<string, any>>;

  return rows.map((r) => {
    const year = Number(r.year);
    const month = Number(r.month);
    const captured = r.capturedAt;
    return {
      year,
      month,
      key: monthKey(year, month),
      totalGrams: num(r.totalGrams),
      silverGrams: num(r.silverGrams),
      bullionGrams: num(r.bullionGrams),
      capturedAt: captured instanceof Date ? captured.toISOString() : captured ? String(captured) : null,
    };
  });
}

async function insertOpening(
  year: number,
  month: number,
  silverGrams: number,
  bullionGrams: number,
  method = 'AUTO',
): Promise<void> {
  const total = round4(silverGrams + bullionGrams);
  await poolExec(
    `INSERT IGNORE INTO silver_monthly_openings
       (year, month, total_grams, silver_grams, bullion_grams, method)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [year, month, total, silverGrams, bullionGrams, method],
  );
}

/**
 * حساب افتتاحي شهر واحد بأثر رجعي: الرصيد الآن − صافي الحركات من أول الشهر حتى اللحظة.
 * يعمل لأي شهر ماضٍ بدقة لأن الدليل يسجّل كل حركة.
 */
async function computeOpening(year: number, month: number): Promise<{ silverGrams: number; bullionGrams: number }> {
  const start = monthStart(year, month);
  const to = new Date(Date.now() + 1);

  const [silverRows, bullionRows, silverDelta, bullionDelta] = await Promise.all([
    currentSilverRows(),
    currentBullionRows(),
    silverDeltas(start, to),
    bullionDeltas(start, to),
  ]);

  const silverNow = silverTotalsByType(silverRows).total;
  const bullionNow = round4(bullionRows.reduce((a, r) => a + num(r.grams), 0));

  return {
    silverGrams: round4(silverNow - sumSilverDelta(silverDelta).total),
    bullionGrams: round4(bullionNow - sumBullionDelta(bullionDelta)),
  };
}

/** يضمن وجود سجل افتتاحي لشهر محدد (يُنشئه مرة واحدة فقط — INSERT IGNORE) */
export async function ensureMonthOpening(year: number, month: number): Promise<void> {
  const existing = await poolExec(
    `SELECT id FROM silver_monthly_openings WHERE year = ? AND month = ? LIMIT 1`,
    [year, month],
  );
  if (existing.length > 0) return;

  const opening = await computeOpening(year, month);
  await insertOpening(year, month, opening.silverGrams, opening.bullionGrams);
}

/**
 * تسجيل الوزن الافتتاحي تلقائيًا للشهور الناقصة (الشهر الحالي + السابقة).
 * يُعاد عدد الشهور المسجَّلة حديثًا.
 */
export async function ensureMonthlyOpenings(months = OPENING_MONTHS): Promise<number> {
  const now = new Date();
  const currentStart = monthStart(now.getFullYear(), now.getMonth() + 1);
  const from = shiftStart(currentStart, -(months - 1));

  const [silverRows, purchases, sold, silverNowRows, bullionNowRows, existing] = await Promise.all([
    poolExec(
      `SELECT YEAR(created_at) AS y, MONTH(created_at) AS m, COALESCE(SUM(delta_grams), 0) AS grams
         FROM silver_movements
        WHERE created_at >= ? AND type IN (${SILVER_TYPES_IN})
        GROUP BY y, m`,
      [from],
    ),
    poolExec(
      `SELECT YEAR(purchased_at) AS y, MONTH(purchased_at) AS m, COALESCE(SUM(original_grams), 0) AS grams
         FROM bullion_purchases
        WHERE purchased_at >= ?
        GROUP BY y, m`,
      [from],
    ),
    poolExec(
      `SELECT YEAR(s.sale_date) AS y, MONTH(s.sale_date) AS m, COALESCE(SUM(bl.original_grams), 0) AS grams
         FROM bullion_lines bl
         JOIN sale_items si ON si.id = bl.sale_item_id
         JOIN sales s ON s.id = si.sale_id
        WHERE s.sale_date >= ? AND si.returned = 0
        GROUP BY y, m`,
      [from],
    ),
    currentSilverRows(),
    currentBullionRows(),
    poolExec(`SELECT year, month FROM silver_monthly_openings`, []),
  ]);

  const perMonthSilver = new Map<string, number>();
  for (const r of silverRows as Array<Record<string, any>>) {
    perMonthSilver.set(monthKey(Number(r.y), Number(r.m)), num(r.grams));
  }
  const perMonthBullion = new Map<string, number>();
  for (const r of purchases as Array<Record<string, any>>) {
    perMonthBullion.set(monthKey(Number(r.y), Number(r.m)), num(r.grams));
  }
  for (const r of sold as Array<Record<string, any>>) {
    const k = monthKey(Number(r.y), Number(r.m));
    perMonthBullion.set(k, (perMonthBullion.get(k) ?? 0) - num(r.grams));
  }

  const silverNow = silverTotalsByType(silverNowRows as SilverRow[]).total;
  const bullionNow = round4((bullionNowRows as Array<{ grams: unknown }>).reduce((a, r) => a + num(r.grams), 0));

  const known = new Set(
    (existing as Array<Record<string, any>>).map((r) => monthKey(Number(r.year), Number(r.month))),
  );

  let cumSilver = 0;
  let cumBullion = 0;
  let inserted = 0;

  for (let i = 0; i < months; i++) {
    const d = shiftStart(currentStart, -i);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const k = monthKey(y, m);

    cumSilver += perMonthSilver.get(k) ?? 0;
    cumBullion += perMonthBullion.get(k) ?? 0;

    if (known.has(k)) continue;

    await insertOpening(y, m, round4(silverNow - cumSilver), round4(bullionNow - cumBullion));
    inserted++;
  }

  return inserted;
}

let schedulerStarted = false;

/** تسجيل أول يوم من كل شهر: مرة عند الإقلاع ثم فحص دوري كل 6 ساعات (خفيف وidempotent) */
export function startMonthlyOpeningScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const tick = () => {
    ensureMonthlyOpenings()
      .then((n) => {
        if (n > 0) console.log(`🗓️  الوزن الافتتاحي الشهري: سُجّل ${n} شهر`);
      })
      .catch((e) => console.warn('⚠️ تعذّر تسجيل الوزن الافتتاحي الشهري:', e?.message ?? e));
  };

  tick();
  const timer = setInterval(tick, 6 * 60 * 60 * 1000);
  timer.unref?.();
}

// ════════════════════════ التقرير ════════════════════════

export interface MonthlyOpeningQuery {
  year?: number;
  month?: number;
  asOf?: string;
  includeInternal?: boolean;
  page?: number;
  limit?: number;
}

interface LogRow {
  id: string;
  at: string;
  branchId: number;
  branchName: string;
  type: string;
  reason: string;
  deltaGrams: number;
  note: string | null;
  userName: string | null;
  carat: number | null;
  count: number | null;
  weightPerBullion: number | null;
}

function idKey(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** صيغة عربية سليمة لعدد القطع: 1 سبيكة، 2 سبيكتان، 4 سبائك، 11 سبيكة */
function pieces(n: number): string {
  if (n === 1) return 'سبيكة واحدة';
  if (n === 2) return 'سبيكتان';
  if (n >= 3 && n <= 10) return `${n} سبائك`;
  return `${n} سبيكة`;
}

async function movementLog(from: Date, to: Date, includeInternal: boolean): Promise<LogRow[]> {
  const [silver, purchases, sales] = (await Promise.all([
    poolExec(
      `SELECT m.id, m.created_at AS at, m.branch_id AS branchId, b.name AS branchName,
              m.type, m.reason, m.delta_grams AS deltaGrams, m.note, m.carat,
              u.name AS userName
         FROM silver_movements m
         JOIN branches b ON b.id = m.branch_id
         LEFT JOIN users u ON u.id = m.user_id
        WHERE m.created_at >= ? AND m.created_at < ? AND m.type IN (${SILVER_TYPES_IN})
          ${includeInternal ? '' : `AND m.reason NOT IN (${INTERNAL_REASONS_IN})`}
        ORDER BY m.created_at DESC`,
      [from, to],
    ),
    poolExec(
      `SELECT p.id, p.purchased_at AS at, p.branch_id AS branchId, b.name AS branchName,
              p.count, p.weight_per_bullion AS weightPerBullion, p.original_grams AS grams,
              u.name AS userName
         FROM bullion_purchases p
         JOIN branches b ON b.id = p.branch_id
         LEFT JOIN users u ON u.id = p.user_id
        WHERE p.purchased_at >= ? AND p.purchased_at < ?
        ORDER BY p.purchased_at DESC`,
      [from, to],
    ),
    poolExec(
      `SELECT bl.id, s.sale_date AS at, s.branch_id AS branchId, b.name AS branchName,
              si.item_name AS itemName, bl.count, bl.weight_per_bullion AS weightPerBullion,
              bl.original_grams AS grams, u.name AS userName
         FROM bullion_lines bl
         JOIN sale_items si ON si.id = bl.sale_item_id
         JOIN sales s ON s.id = si.sale_id
         JOIN branches b ON b.id = s.branch_id
         LEFT JOIN users u ON u.id = s.cashier_id
        WHERE s.sale_date >= ? AND s.sale_date < ? AND si.returned = 0
        ORDER BY s.sale_date DESC`,
      [from, to],
    ),
  ])) as [Array<Record<string, any>>, Array<Record<string, any>>, Array<Record<string, any>>];

  const rows: LogRow[] = [];

  for (const r of silver) {
    rows.push({
      id: `s${idKey(r.id)}`,
      at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
      branchId: Number(r.branchId),
      branchName: String(r.branchName),
      type: String(r.type),
      reason: String(r.reason),
      deltaGrams: num(r.deltaGrams),
      note: r.note ?? null,
      userName: r.userName ?? null,
      carat: r.carat == null ? null : num(r.carat),
      count: null,
      weightPerBullion: null,
    });
  }

  for (const r of purchases) {
    const count = Number(r.count ?? 0);
    const weight = num(r.weightPerBullion);
    rows.push({
      id: `b${idKey(r.id)}`,
      at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
      branchId: Number(r.branchId),
      branchName: String(r.branchName),
      type: 'BULLION',
      reason: 'BULLION_PURCHASE',
      deltaGrams: num(r.grams),
      note: `شراء ${pieces(count)} × ${weight} جم`,
      userName: r.userName ?? null,
      carat: null,
      count,
      weightPerBullion: weight,
    });
  }

  for (const r of sales) {
    const count = Number(r.count ?? 0);
    const weight = num(r.weightPerBullion);
    const grams = num(r.grams);
    rows.push({
      id: `l${idKey(r.id)}`,
      at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
      branchId: Number(r.branchId),
      branchName: String(r.branchName),
      type: 'BULLION',
      reason: 'BULLION_SALE',
      deltaGrams: round4(-grams),
      note: `${r.itemName ?? 'سبيكة'} — ${pieces(count)} × ${weight} جم`,
      userName: r.userName ?? null,
      carat: null,
      count,
      weightPerBullion: weight,
    });
  }

  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return rows;
}

export async function getMonthlyOpeningReport(query: MonthlyOpeningQuery) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const year = query.year ?? currentYear;
  const month = query.month ?? currentMonth;

  if (!Number.isInteger(year) || year < 2000 || year > 2200) throw new AppError(400, 'سنة غير صالحة');
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new AppError(400, 'شهر غير صالح');
  if (year * 12 + month > currentYear * 12 + currentMonth) {
    throw new AppError(400, 'لا يمكن عرض وزن افتتاحي لشهر لم يبدأ بعد');
  }

  const start = monthStart(year, month);
  const isCurrentMonth = year === currentYear && month === currentMonth;
  const nextStart = shiftStart(start, 1);
  const nowEnd = new Date(now.getTime() + 1);

  // نهاية الفترة المعروضة: آخر اليوم المختار (أو الآن/آخر الشهر إن لم يُحدَّد)
  let end: Date;
  if (query.asOf) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(query.asOf);
    if (!m) throw new AppError(400, 'تاريخ غير صالح — الصيغة YYYY-MM-DD');
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    end = new Date(y, mo - 1, d + 1, 0, 0, 0, 0);
  } else {
    end = isCurrentMonth ? nowEnd : nextStart;
  }
  if (end > (isCurrentMonth ? nowEnd : nextStart)) end = isCurrentMonth ? nowEnd : nextStart;
  const minEnd = new Date(start.getTime() + 1);
  if (end.getTime() < minEnd.getTime()) end = minEnd;

  // ضمان وجود السجل الرسمي لهذا الشهر (يُسجَّل مرة واحدة بتاريخ أول تسجيل)
  await ensureMonthOpening(year, month);

  const [silverRows, bullionRows, branches, silverNowMap, silverAsOfMap, bullionNowMap, bullionAsOfMap, snapshots] =
    await Promise.all([
      currentSilverRows(),
      currentBullionRows(),
      branchList(),
      silverDeltas(start, nowEnd),
      silverDeltas(start, end),
      bullionDeltas(start, nowEnd),
      bullionDeltas(start, end),
      readSnapshots(),
    ]);

  const silverNow = silverTotalsByType(silverRows);
  const silverDeltaNow = sumSilverDelta(silverNowMap);
  const silverDeltaAsOf = sumSilverDelta(silverAsOfMap);
  const bullionNow = round4(bullionRows.reduce((a, r) => a + num(r.grams), 0));
  const bullionNowByBranch = new Map<number, number>();
  for (const r of bullionRows) bullionNowByBranch.set(Number(r.branchId), num(r.grams));
  const bullionDeltaNow = sumBullionDelta(bullionNowMap);
  const bullionDeltaAsOf = sumBullionDelta(bullionAsOfMap);

  // افتتاحي كل نوع = الرصيد الآن − حركات الشهر حتى الآن
  const typeKeys = [...WEIGHT_SILVER_TYPES, 'BULLION'] as const;
  const byType = typeKeys.map((type) => {
    const openingSilver =
      type === 'BULLION' ? 0 : round4((silverNow.byType[type] ?? 0) - (silverDeltaNow.byType[type] ?? 0));
    const openingBullion = type === 'BULLION' ? round4(bullionNow - bullionDeltaNow) : 0;
    const deltaAsOf = type === 'BULLION' ? bullionDeltaAsOf : (silverDeltaAsOf.byType[type] ?? 0);
    const openingGrams = round4(openingSilver + openingBullion);
    return { type, openingGrams, currentGrams: round4(openingGrams + deltaAsOf), changeGrams: round4(deltaAsOf) };
  });

  const openingSilver = round4(byType.reduce((a, t) => a + (t.type === 'BULLION' ? 0 : t.openingGrams), 0));
  const openingBullion = byType.find((t) => t.type === 'BULLION')?.openingGrams ?? 0;
  const openingGrams = round4(openingSilver + openingBullion);

  const currentSilver = round4(byType.reduce((a, t) => a + (t.type === 'BULLION' ? 0 : t.currentGrams), 0));
  const currentBullion = byType.find((t) => t.type === 'BULLION')?.currentGrams ?? 0;
  const currentGrams = round4(currentSilver + currentBullion);
  const changeGrams = round4(currentGrams - openingGrams);

  // الفروع: نفس القاعدة لكل فرع (السبائك المنقولة بين الفروع لا تُسجَّل — الفرق يظهر في فروق التحويل فقط)
  const branchIds = new Set<number>([...branches.map((b) => b.id)]);
  const byBranch = [...branchIds]
    .map((branchId) => {
      const name = branches.find((b) => b.id === branchId)?.name ?? `فرع ${branchId}`;
      const silverNowBranch = silverNow.byBranch.get(branchId) ?? 0;
      const bullionNowBranch = bullionNowByBranch.get(branchId) ?? 0;
      const deltaNowSilver = silverNowMap.get(branchId);
      const deltaAsOfSilver = silverAsOfMap.get(branchId);
      const silverDeltaNowBranch = round4(
        (deltaNowSilver?.MEN ?? 0) + (deltaNowSilver?.WOMEN ?? 0) + (deltaNowSilver?.SCRAP ?? 0),
      );
      const silverDeltaAsOfBranch = round4(
        (deltaAsOfSilver?.MEN ?? 0) + (deltaAsOfSilver?.WOMEN ?? 0) + (deltaAsOfSilver?.SCRAP ?? 0),
      );
      const opening =
        round4(silverNowBranch - silverDeltaNowBranch) +
        round4(bullionNowBranch - (bullionNowMap.get(branchId) ?? 0));
      const change = round4(silverDeltaAsOfBranch + (bullionAsOfMap.get(branchId) ?? 0));
      return {
        branchId,
        branchName: name,
        openingGrams: round4(opening),
        currentGrams: round4(opening + change),
        changeGrams: change,
      };
    })
    .filter((b) => b.openingGrams !== 0 || b.currentGrams !== 0 || b.changeGrams !== 0)
    .sort((a, b) => b.currentGrams - a.currentGrams);

  // سجل الحركات (مع استثناء الحركات الداخلية افتراضيًا لأنها لا تغيّر الإجمالي)
  const log = await movementLog(start, end, query.includeInternal === true);

  const total = log.length;
  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100);
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(Math.max(query.page ?? 1, 1), pages);
  const items = log.slice((page - 1) * limit, page * limit);

  let inGrams = 0;
  let outGrams = 0;
  for (const r of log) {
    if (r.deltaGrams > 0) inGrams += r.deltaGrams;
    else if (r.deltaGrams < 0) outGrams += -r.deltaGrams;
  }

  const snapshot = snapshots.find((s) => s.year === year && s.month === month) ?? null;
  const reconciled = snapshot ? Math.abs(snapshot.totalGrams - openingGrams) < 0.05 : true;

  return {
    month: { year, month, key: monthKey(year, month) },
    asOf: new Date(end.getTime() - 1).toISOString(),
    opening: {
      grams: openingGrams,
      silverGrams: openingSilver,
      bullionGrams: openingBullion,
      capturedAt: snapshot?.capturedAt ?? null,
      recordedGrams: snapshot?.totalGrams ?? null,
      reconciled,
    },
    current: { grams: currentGrams, silverGrams: currentSilver, bullionGrams: currentBullion },
    change: {
      grams: changeGrams,
      percent: openingGrams > 0 ? Math.round((changeGrams / openingGrams) * 1000) / 10 : null,
    },
    totals: { inGrams: round4(inGrams), outGrams: round4(outGrams), movements: total },
    byType,
    byBranch,
    movements: items,
    pagination: { page, limit, total, pages },
    months: snapshots.map((s) => ({
      year: s.year,
      month: s.month,
      key: s.key,
      openingGrams: s.totalGrams,
      capturedAt: s.capturedAt,
    })),
  };
}
