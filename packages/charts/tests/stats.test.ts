import { describe, expect, it } from 'vitest';
import {
  computeBoxPlotStats,
  computeHistogramBins,
  computeWaterfallSteps,
} from '../src/stats.js';

describe('@pallattu/charts C4 analytical chart statistics', () => {
  it('computes histogram bins covering all finite values', () => {
    const bins = computeHistogramBins([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
    expect(bins).toHaveLength(5);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(10);
  });

  it('computes waterfall cumulative steps and total rows', () => {
    const steps = computeWaterfallSteps(
      [
        { step: 'Start', delta: 100 },
        { step: 'Sales', delta: 40 },
        { step: 'Costs', delta: -30 },
        { step: 'Net', delta: 0, isTotal: true },
      ],
      'step',
      'delta',
      'isTotal'
    );
    expect(steps.map((s) => [s.category, s.start, s.end, s.isTotal])).toEqual([
      ['Start', 0, 100, false],
      ['Sales', 100, 140, false],
      ['Costs', 140, 110, false],
      ['Net', 0, 110, true],
    ]);
  });

  it('computes box plot quartiles, whiskers, and Tukey outliers', () => {
    const data = [
      { group: 'A', val: 10 },
      { group: 'A', val: 12 },
      { group: 'A', val: 14 },
      { group: 'A', val: 15 },
      { group: 'A', val: 16 },
      { group: 'A', val: 18 },
      { group: 'A', val: 80 }, // outlier
    ];
    const stats = computeBoxPlotStats(data, 'group', 'val');
    expect(stats).toHaveLength(1);
    expect(stats[0]!.median).toBe(15);
    expect(stats[0]!.outliers).toEqual([80]);
    expect(stats[0]!.min).toBe(10);
    expect(stats[0]!.max).toBe(18);
  });
});
