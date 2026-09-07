import { describe, expect, it } from 'vitest';
import { conversionSchema, manualAdjustSchema, transferSchema } from './silverops.schema.js';

describe('silverops schemas — قاعدة سبائك (BULLION خارج قنوات الفضة)', () => {
  it('transfer lines: BULLION مرفوض، MEN/WOMEN/SCRAP مقبولة', () => {
    expect(
      transferSchema.safeParse({ toBranchId: 2, lines: [{ type: 'BULLION', grams: 5 }] }).success,
    ).toBe(false);
    for (const t of ['MEN', 'WOMEN', 'SCRAP'] as const) {
      expect(transferSchema.safeParse({ toBranchId: 2, lines: [{ type: t, grams: 5 }] }).success).toBe(true);
    }
  });

  it('conversion: BULLION/SCRAP مرفوض، MEN/WOMEN مقبولة', () => {
    expect(conversionSchema.safeParse({ gramsIn: 10, toType: 'BULLION', pricePerGramTarget: 50 }).success).toBe(false);
    expect(conversionSchema.safeParse({ gramsIn: 10, toType: 'SCRAP', pricePerGramTarget: 50 }).success).toBe(false);
    for (const t of ['MEN', 'WOMEN'] as const) {
      expect(conversionSchema.safeParse({ gramsIn: 10, toType: t, pricePerGramTarget: 50 }).success).toBe(true);
    }
  });

  it('manual adjust: BULLION مرفوض، MEN/WOMEN/SCRAP مقبولة', () => {
    expect(manualAdjustSchema.safeParse({ type: 'BULLION', deltaGrams: 3 }).success).toBe(false);
    for (const t of ['MEN', 'WOMEN', 'SCRAP'] as const) {
      expect(manualAdjustSchema.safeParse({ type: t, deltaGrams: 3 }).success).toBe(true);
    }
  });

  it('وزن صفر/سالبة مرفوضة', () => {
    expect(transferSchema.safeParse({ toBranchId: 2, lines: [{ type: 'MEN', grams: 0 }] }).success).toBe(false);
    expect(transferSchema.safeParse({ toBranchId: 2, lines: [{ type: 'MEN', grams: -1 }] }).success).toBe(false);
  });
});