// دوال نقية لمنطق أهداف الفروع — بلا أي اعتماديات (قابلة للاختبار بدون DB).

const MS_DAY = 86_400_000;

/** 'YYYY-MM-DD' من Date (بالتوقيت المحلي) */
export function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Date من 'YYYY-MM-DD' (بالتوقيت المحلي — بلا تعويض UTC) */
export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** تاريخ اليوم فقط (بدون وقت) */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** عدد أيام الشهر (month 1-12) */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** تقييد يوم من الشهر إلى حدود الشهر (1..28/29/30/31) */
export function clampDayOfMonth(year: number, month: number, day: number): number {
  return Math.max(1, Math.min(day, daysInMonth(year, month)));
}

/**
 * أول تاريخ استحقاق أكبر من أو يساوي `from` بيوم معين في الشهر.
 * لو اليوم ده عدّى في الشهر الحالي → أول حدوث في الشهر التالي.
 */
export function nextDue(from: Date, dayOfMonth: number): Date {
  const first = new Date(
    from.getFullYear(),
    from.getMonth(),
    clampDayOfMonth(from.getFullYear(), from.getMonth() + 1, dayOfMonth),
  );
  if (first >= startOfDay(from)) return first;
  const next = new Date(from.getFullYear(), from.getMonth() + 1, 1);
  return new Date(
    next.getFullYear(),
    next.getMonth(),
    clampDayOfMonth(next.getFullYear(), next.getMonth() + 1, dayOfMonth),
  );
}

/** فرق الأيام: to - from (موجب لو to بعد from) */
export function dayDiff(from: Date, to: Date): number {
  const a = startOfDay(from).getTime();
  const b = startOfDay(to).getTime();
  return Math.round((b - a) / MS_DAY);
}

/** عدد أيام التأخير >= 0: max(0, today - due) */
export function overdueDays(today: Date, due: Date): number {
  const d = dayDiff(due, today);
  return d > 0 ? d : 0;
}

/** أيام متبقية للاستحقاق: موجب = باقي، صفر = اليوم، سالب = متأخر */
export function daysUntil(today: Date, due: Date): number {
  return dayDiff(today, due);
}

/** حساب حالة دفعة عند لحظة دفع: هل كانت متأخرة؟ وكم يومًا؟ */
export function paymentLateInfo(paidAt: Date, cycleEnd: Date): { isLate: boolean; lateDays: number } {
  const d = dayDiff(cycleEnd, paidAt);
  if (d > 0) return { isLate: true, lateDays: d };
  return { isLate: false, lateDays: 0 };
}

export interface MonthlyCycle {
  cycleNo: number;
  cycleStart: string;
  cycleEnd: string;
  dayOfMonth: number;
}

/**
 * تقديم دورة شهرية بعد اكتمالها:
 * الدورة الجديدة تبدأ من cycle_end القديم، واستحقاقها التالي = نفس اليوم بالشهر التالي.
 */
export function advanceMonthlyCycle(prev: MonthlyCycle): MonthlyCycle {
  const end = parseDate(prev.cycleEnd);
  const nextStart = end;
  const nextEnd = nextDue(addDays(end, 1), prev.dayOfMonth);
  return {
    cycleNo: prev.cycleNo + 1,
    cycleStart: fmtDate(nextStart),
    cycleEnd: fmtDate(nextEnd),
    dayOfMonth: prev.dayOfMonth,
  };
}

/** هل دفعة بهذا المبلغ تكمل الهدف الحالي؟ */
export function wouldComplete(funded: number, amount: number, target: number): boolean {
  return funded + amount >= target;
}

/** ملاحظة مصروف دفعة الهدف — تُحفظ مع المصروف للتقارير (نقية وقابلة للاختبار) */
export function goalLogicNote(name: string, cycleNo: number): string {
  return `دفعة هدف: ${name} (الدورة ${cycleNo})`;
}