import { describe, expect, it } from 'vitest';
import {
  computeHorizontalBarLayout,
  resolveHorizontalBarMode,
} from '../src/horizontal-bar.js';
import type { ChartDatum, ChartSeries } from '../src/types.js';

describe('horizontal bar layout engine', () => {
  const series: ChartSeries[] = [
    { key: 'a', label: 'Series A' },
    { key: 'b', label: 'Series B' },
  ];

  it('resolves horizontal bar modes from ChartType', () => {
    expect(resolveHorizontalBarMode('horizontalBar')).toBe('grouped');
    expect(resolveHorizontalBarMode('horizontalStackedBar')).toBe('stacked');
    expect(resolveHorizontalBarMode('horizontalNormalizedStackedBar')).toBe('normalized');
    expect(resolveHorizontalBarMode('divergingBar')).toBe('diverging');
  });

  it('computes stacked segments including mixed-sign rows', () => {
    const data: ChartDatum[] = [
      { cat: 'North', a: 40, b: 25 },
      { cat: 'South', a: 30, b: -15 },
    ];
    const layout = computeHorizontalBarLayout(data, series, 'cat', 'stacked');
    expect(layout.minVal).toBe(-15);
    expect(layout.maxVal).toBe(65);
    expect(layout.segments).toHaveLength(4);
    expect(layout.segments[0]).toMatchObject({ category: 'North', seriesKey: 'a', x0: 0, x1: 40 });
    expect(layout.segments[1]).toMatchObject({ category: 'North', seriesKey: 'b', x0: 40, x1: 65 });
    expect(layout.segments[2]).toMatchObject({ category: 'South', seriesKey: 'a', x0: 0, x1: 30 });
    expect(layout.segments[3]).toMatchObject({ category: 'South', seriesKey: 'b', x0: 0, x1: -15 });
  });

  it('normalizes stacked rows to 100% and guards zero-total rows cleanly', () => {
    const data: ChartDatum[] = [
      { cat: 'Q1', a: 30, b: 70 },
      { cat: 'Q2', a: 0, b: 0 },
      { cat: 'Q3', a: 60, b: -40 },
    ];
    const layout = computeHorizontalBarLayout(data, series, 'cat', 'normalized');
    expect(layout.zeroTotalRowIndices).toEqual([1]);
    expect(layout.segments[0]).toMatchObject({ x0: 0, x1: 30, share: 0.3, isZeroTotal: false });
    expect(layout.segments[1]).toMatchObject({ x0: 30, x1: 100, share: 0.7, isZeroTotal: false });
    expect(layout.segments[2]).toMatchObject({ x0: 0, x1: 0, share: 0, isZeroTotal: true });
    expect(layout.segments[4]).toMatchObject({ x0: 0, x1: 60 });
    expect(layout.segments[5]).toMatchObject({ x0: 0, x1: -40 });
  });

  it('computes diverging left/right series and optional symmetric axis bounds', () => {
    const divergingSeries: ChartSeries[] = [
      { key: 'neg', label: 'Disagree' },
      { key: 'posStrong', label: 'Strongly Agree' },
      { key: 'posMild', label: 'Agree' },
    ];
    const data: ChartDatum[] = [
      { item: 'Speed', neg: 12, posStrong: 40, posMild: 25 },
      { item: 'Docs', neg: 30, posStrong: 20, posMild: 15 },
    ];
    const sym = computeHorizontalBarLayout(data, divergingSeries, 'item', 'diverging', {
      leftSeries: ['neg'],
      rightSeries: ['posStrong', 'posMild'],
      symmetricAxis: true,
    });
    expect(sym.hasLeftRightMapping).toBe(true);
    expect(sym.minVal).toBe(-65);
    expect(sym.maxVal).toBe(65);
    expect(sym.segments[0]).toMatchObject({ seriesKey: 'neg', signedValue: -12, x0: 0, x1: -12 });
    expect(sym.segments[1]).toMatchObject({ seriesKey: 'posStrong', signedValue: 40, x0: 0, x1: 40 });
    expect(sym.segments[2]).toMatchObject({ seriesKey: 'posMild', signedValue: 25, x0: 40, x1: 65 });

    const asym = computeHorizontalBarLayout(data, divergingSeries, 'item', 'diverging', {
      leftSeries: ['neg'],
      rightSeries: ['posStrong', 'posMild'],
      symmetricAxis: false,
    });
    expect(asym.minVal).toBe(-30);
    expect(asym.maxVal).toBe(65);
  });
});
