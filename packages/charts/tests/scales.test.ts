import { describe, expect, it } from 'vitest';
import {
  computeLinearRegression,
  computeLinearScale,
  computeLogScale,
  computeTimeScale,
  formatCompactNumber,
  formatTimeTick,
  parseNumericOrNull,
} from '../src/scales.js';

describe('@pallattu/charts scales & C1 helpers', () => {
  it('computes nice linear scale bounds and ticks', () => {
    const scale = computeLinearScale(0, 95, 5);
    expect(scale.domain[0]).toBe(0);
    expect(scale.domain[1]).toBeGreaterThanOrEqual(95);
    expect(scale.ticks.length).toBeGreaterThan(2);
    expect(scale.map(0, 100, 0)).toBe(100);
    expect(scale.map(scale.domain[1], 100, 0)).toBe(0);
  });

  it('respects explicit min/max bounds on linear scales', () => {
    const scale = computeLinearScale(20, 80, 4, { min: 10, max: 100 });
    expect(scale.domain).toEqual([10, 100]);
    expect(scale.map(10, 0, 100)).toBe(0);
    expect(scale.map(100, 0, 100)).toBe(100);
  });

  it('computes logarithmic scales across powers of 10 and clamps non-positive values safely', () => {
    const scale = computeLogScale(5, 850);
    expect(scale.domain).toEqual([1, 1000]);
    expect(scale.ticks).toEqual([1, 10, 100, 1000]);
    expect(scale.map(1, 0, 300)).toBeCloseTo(0);
    expect(scale.map(10, 0, 300)).toBeCloseTo(100);
    expect(scale.map(100, 0, 300)).toBeCloseTo(200);
    expect(scale.map(1000, 0, 300)).toBeCloseTo(300);
    expect(scale.map(0, 0, 300)).toBeCloseTo(0);
  });

  it('computes proportional time scales for irregular intervals and formats UTC ticks', () => {
    const t0 = Date.parse('2026-01-01T00:00:00Z');
    const t1 = Date.parse('2026-01-03T00:00:00Z');
    const t2 = Date.parse('2026-01-11T00:00:00Z');
    const scale = computeTimeScale([t0, t1, t2], 4);
    expect(scale.map(t0, 0, 100)).toBeCloseTo(0);
    expect(scale.map(t1, 0, 100)).toBeCloseTo(20); // 2 days out of 10
    expect(scale.map(t2, 0, 100)).toBeCloseTo(100);
    expect(formatTimeTick(t0, 'UTC')).toContain('Jan 1');
  });

  it('distinguishes null/empty/NaN from zero in parseNumericOrNull', () => {
    expect(parseNumericOrNull(0)).toBe(0);
    expect(parseNumericOrNull(-5)).toBe(-5);
    expect(parseNumericOrNull(null)).toBeNull();
    expect(parseNumericOrNull(undefined)).toBeNull();
    expect(parseNumericOrNull('')).toBeNull();
    expect(parseNumericOrNull(Number.NaN)).toBeNull();
  });

  it('formats compact numbers and computes linear regression', () => {
    expect(formatCompactNumber(1500)).toBe('1.5K');
    expect(formatCompactNumber(2_000_000)).toBe('2M');
    const reg = computeLinearRegression([
      [0, 10],
      [1, 20],
      [2, 30],
    ]);
    expect(reg?.slope).toBeCloseTo(10);
    expect(reg?.predict(3)).toBeCloseTo(40);
  });
});
