import { describe, expect, it } from 'vitest';
import { computeStackedAreaSeries } from '../src/index.js';

describe('Stacked area and 100% stacked area helpers', () => {
  const series = [
    { key: 'platform', label: 'Platform' },
    { key: 'analytics', label: 'Analytics' },
    { key: 'services', label: 'Services' },
  ];

  it('reconciles top stack height to monthly totals in absolute mode', () => {
    const monthly = [
      { month: 'Jan', platform: 40000, analytics: 25000, services: 15000 },
      { month: 'Feb', platform: 50000, analytics: 30000, services: 20000 },
      { month: 'Mar', platform: 60000, analytics: 40000, services: 25000 },
    ];

    const res = computeStackedAreaSeries(monthly, series, false);
    expect(res.monthTotals).toEqual([80000, 100000, 125000]);
    expect(res.zeroTotalIndices).toEqual([]);
    expect(res.maxY).toBe(125000);

    for (let m = 0; m < monthly.length; m++) {
      const p0 = res.bands[0]!.points[m]!;
      const p1 = res.bands[1]!.points[m]!;
      const p2 = res.bands[2]!.points[m]!;
      expect(p0.y0).toBe(0);
      expect(p0.y1).toBe(monthly[m]!.platform);
      expect(p1.y0).toBe(p0.y1);
      expect(p1.y1).toBe(monthly[m]!.platform + monthly[m]!.analytics);
      expect(p2.y0).toBe(p1.y1);
      expect(p2.y1).toBe(res.monthTotals[m]);
      expect(p0.share + p1.share + p2.share).toBeCloseTo(1, 9);
    }
  });

  it('normalizes nonzero months to 100% and handles zero-total months safely without division by zero', () => {
    const withZeroMonth = [
      { month: 'Jan', platform: 60, analytics: 30, services: 10 },
      { month: 'Feb', platform: 0, analytics: 0, services: 0 },
      { month: 'Mar', platform: null, analytics: 0, services: null },
      { month: 'Apr', platform: 80, analytics: 120, services: 0 },
    ];

    const res = computeStackedAreaSeries(withZeroMonth, series, true);
    expect(res.zeroTotalIndices).toEqual([1, 2]);
    expect(res.minY).toBe(0);
    expect(res.maxY).toBe(1);

    // Jan: normalizes to 1.0
    expect(res.bands[0]!.points[0]!.y1).toBeCloseTo(0.6, 6);
    expect(res.bands[1]!.points[0]!.y1).toBeCloseTo(0.9, 6);
    expect(res.bands[2]!.points[0]!.y1).toBe(1);

    // Feb & Mar: zero-total months stay strictly finite 0 across all bands
    for (const zIdx of [1, 2]) {
      for (let sIdx = 0; sIdx < series.length; sIdx++) {
        const pt = res.bands[sIdx]!.points[zIdx]!;
        expect(pt.isZeroTotal).toBe(true);
        expect(pt.y0).toBe(0);
        expect(pt.y1).toBe(0);
        expect(pt.share).toBe(0);
        expect(Number.isFinite(pt.y1)).toBe(true);
      }
    }

    // Apr: last nonzero positive series clamps top at exact 1
    expect(res.bands[0]!.points[3]!.y1).toBeCloseTo(0.4, 6);
    expect(res.bands[1]!.points[3]!.y1).toBe(1);
    expect(res.bands[2]!.points[3]!.y1).toBe(1);
  });

  it('keeps bounded [0, 1] scale when all months are zero in normalized mode and re-normalizes on subset series', () => {
    const allZero = [
      { month: 'Jan', platform: 0, analytics: 0 },
      { month: 'Feb', platform: 0, analytics: 0 },
    ];
    const zeroRes = computeStackedAreaSeries(allZero, series.slice(0, 2), true);
    expect(zeroRes.minY).toBe(0);
    expect(zeroRes.maxY).toBe(1);
    expect(zeroRes.zeroTotalIndices).toEqual([0, 1]);

    // Re-normalizing when a series is hidden
    const rows = [{ month: 'Jan', platform: 60, analytics: 40, services: 100 }];
    const hiddenRes = computeStackedAreaSeries(rows, series.slice(0, 2), true);
    expect(hiddenRes.bands[0]!.points[0]!.share).toBeCloseTo(0.6, 6);
    expect(hiddenRes.bands[1]!.points[0]!.y1).toBe(1);
  });
});
