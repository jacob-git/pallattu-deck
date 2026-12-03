import { describe, expect, it } from 'vitest';
import {
  computeLinearRegression,
  computeLinearScale,
  formatChartValue,
  formatCompactNumber,
  niceStep,
} from '../src/index.js';

describe('@pallattu/charts scales', () => {
  it('computes clean human-readable tick steps', () => {
    expect(niceStep(100, 5)).toBe(20);
    expect(niceStep(73, 5)).toBe(20);
    expect(niceStep(0.9, 5)).toBeCloseTo(0.2);
  });

  it('builds a linear scale with inclusive nice bounds and accurate mapping', () => {
    const scale = computeLinearScale(0, 84, 4);
    expect(scale.domain[0]).toBe(0);
    expect(scale.domain[1]).toBeGreaterThanOrEqual(84);
    expect(scale.ticks[0]).toBe(0);
    expect(scale.ticks[scale.ticks.length - 1]).toBe(scale.domain[1]);
    expect(scale.map(0, 100, 0)).toBe(100);
    expect(scale.map(scale.domain[1], 100, 0)).toBe(0);
  });

  it('formats compact numbers cleanly', () => {
    expect(formatCompactNumber(950)).toBe('950');
    expect(formatCompactNumber(1500)).toBe('1.5K');
    expect(formatCompactNumber(2_400_000)).toBe('2.4M');
    expect(formatCompactNumber(3_000_000_000)).toBe('3B');
  });

  it('formats declarative Intl valueFormat specs', () => {
    expect(formatChartValue(42000, { type: 'currency', currency: 'USD', locale: 'en-US' })).toBe('$42,000');
    expect(formatChartValue(0.256, { type: 'percent', decimals: 1, locale: 'en-US' })).toBe('25.6%');
    expect(formatChartValue(1234.5, { type: 'number', locale: 'en-US' })).toBe('1,234.5');
  });

  it('computes accurate OLS linear regression for trendlines', () => {
    const reg = computeLinearRegression([
      [1, 3],
      [2, 5],
      [3, 7],
      [4, 9],
    ]);
    expect(reg).not.toBeNull();
    expect(reg!.slope).toBeCloseTo(2);
    expect(reg!.intercept).toBeCloseTo(1);
    expect(reg!.predict(5)).toBeCloseTo(11);
  });
});
