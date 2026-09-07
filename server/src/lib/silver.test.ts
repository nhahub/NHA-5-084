import { describe, expect, it } from 'vitest';
import { refineBullion, refineWeight, round2, round3, round4 } from './silver.js';

describe('round helpers', () => {
  it('round2 keeps two decimals للقيم الموجبة', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(12.345)).toBe(12.35);
    expect(round2(0.0001)).toBe(0);
  });

  it('قيم تحت دقة التقريب تصبح صفرًا (مخرج مبكر لـ moveSilver)', () => {
    expect(round4(-1e-13) === 0).toBe(true);
    expect(round4(1e-13) === 0).toBe(true);
    expect(round2(1.005)).toBe(1.01);
  });

  it('round4 precision', () => {
    expect(round4(0.12345)).toBe(0.1235);
  });
});

describe('refineWeight (عيار 925 يبقى كما هو، غيره يُحيَّف)', () => {
  it('925 unchanged', () => {
    expect(refineWeight(12.5, 925)).toBe(12.5);
  });

  it('999 refines up', () => {
    expect(refineWeight(925, 999)).toBe(round3(999));
  });

  it('750 refines down', () => {
    expect(refineWeight(925, 750)).toBe(round3(750));
  });
});

describe('refineBullion (سبيكة 999 على أساس 925)', () => {
  it('100g silver → refined', () => {
    expect(refineBullion(100)).toBe(round3((100 * 999) / 925));
  });
});