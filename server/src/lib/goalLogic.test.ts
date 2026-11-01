import { describe, expect, it } from 'vitest';
import {
  dayDiff,
  fmtDate,
  nextDue,
  overdueDays,
  paymentLateInfo,
  parseDate,
  advanceMonthlyCycle,
  goalLogicNote,
} from './goalLogic.js';

describe('fmtDate / parseDate', () => {
  it('round-trips YYYY-MM-DD', () => {
    const s = '2026-05-17';
    expect(fmtDate(parseDate(s))).toBe(s);
  });
});

describe('nextDue — أول استحقاق ليوم في الشهر', () => {
  it('day قبل اليوم الحالي → الشهر التالي', () => {
    // 17 مايو، يوم 1 → أول استحقاق 1 يونيو
    expect(fmtDate(nextDue(parseDate('2026-05-17'), 1))).toBe('2026-06-01');
  });

  it('day بعد اليوم الحالي → نفس الشهر', () => {
    // 17 مايو، يوم 25 → 25 مايو
    expect(fmtDate(nextDue(parseDate('2026-05-17'), 25))).toBe('2026-05-25');
  });

  it('اليوم نفسه → اليوم', () => {
    expect(fmtDate(nextDue(parseDate('2026-05-17'), 17))).toBe('2026-05-17');
  });

  it('آخر السنة → يلتفت لشهر يناير', () => {
    expect(fmtDate(nextDue(parseDate('2026-12-29'), 5))).toBe('2027-01-05');
  });

  it('يمنع يوم 31 في شهر 30 يوم', () => {
    // أبريل فيه 30 يوم → 31 يُقيَّد لـ30
    expect(fmtDate(nextDue(parseDate('2026-04-01'), 31))).toBe('2026-04-30');
  });
});

describe('overdueDays / dayDiff / paymentLateInfo', () => {
  it('تأخير 3 أيام', () => {
    expect(overdueDays(parseDate('2026-05-20'), parseDate('2026-05-17'))).toBe(3);
  });

  it('صفر لو الدفع في الميعاد أو قبله', () => {
    expect(overdueDays(parseDate('2026-05-17'), parseDate('2026-05-17'))).toBe(0);
    expect(overdueDays(parseDate('2026-05-15'), parseDate('2026-05-17'))).toBe(0);
  });

  it('paymentLateInfo: متأخرة 4 أيام', () => {
    expect(paymentLateInfo(parseDate('2026-05-21'), parseDate('2026-05-17'))).toEqual({
      isLate: true,
      lateDays: 4,
    });
  });

  it('paymentLateInfo: في الميعاد', () => {
    expect(paymentLateInfo(parseDate('2026-05-16'), parseDate('2026-05-17'))).toEqual({
      isLate: false,
      lateDays: 0,
    });
  });

  it('dayDiff سالب لما الدفع قبل الاستحقاق', () => {
    expect(dayDiff(parseDate('2026-05-17'), parseDate('2026-05-15'))).toBe(-2);
  });
});

describe('goalLogicNote — ملاحظة مصروف دفعة الهدف', () => {
  it('يضم اسم الهدف ورقم الدورة', () => {
    expect(goalLogicNote('إيجار', 3)).toBe('دفعة هدف: إيجار (الدورة 3)');
  });

  it('يعمل بسطر نظيف لأي اسم (بدون كسر)', () => {
    expect(goalLogicNote('توفير رأس مال', 1)).toBe('دفعة هدف: توفير رأس مال (الدورة 1)');
  });
});

describe('advanceMonthlyCycle — دورة شهرية جديدة بعد الإكمال', () => {
  it('دورة تالية بنفس اليوم من الشهر', () => {
    const next = advanceMonthlyCycle({
      cycleNo: 1,
      cycleStart: '2026-05-17',
      cycleEnd: '2026-06-01',
      dayOfMonth: 1,
    });
    expect(next).toEqual({
      cycleNo: 2,
      cycleStart: '2026-06-01',
      cycleEnd: '2026-07-01',
      dayOfMonth: 1,
    });
  });

  it('يوم 31 يتقلّص في الشهر التالي', () => {
    // بسبب 30-ish: يونيو 31؟ -> يوليو له 31، لكن أغسطس 31 → سبتمبر 30
    const next = advanceMonthlyCycle({
      cycleNo: 1,
      cycleStart: '2026-07-01',
      cycleEnd: '2026-08-31',
      dayOfMonth: 31,
    });
    expect(next.cycleNo).toBe(2);
    expect(next.cycleStart).toBe('2026-08-31');
    expect(next.cycleEnd).toBe('2026-09-30');
    expect(next.dayOfMonth).toBe(31);
  });
});