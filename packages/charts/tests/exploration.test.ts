import { describe, expect, it } from 'vitest';
import {
  clampViewport,
  createChartTableSyncAdapter,
  isFullViewport,
  normalizeChartState,
  panViewport,
  sliceDataByViewport,
  zoomViewport,
} from '../src/exploration.js';

describe('@pallattu/charts C2 exploration math and state', () => {
  it('clamps, zooms, and pans viewport within [0, 1] with minimum span', () => {
    expect(clampViewport({ start: -0.2, end: 1.4 })).toEqual({ start: 0, end: 1 });
    expect(clampViewport({ start: 0.8, end: 0.2 })).toEqual({ start: 0.2, end: 0.8 });
    expect(isFullViewport({ start: 0, end: 1 })).toBe(true);

    const zoomed = zoomViewport({ start: 0, end: 1 }, 0.5, 0.5);
    expect(zoomed.start).toBeCloseTo(0.25, 4);
    expect(zoomed.end).toBeCloseTo(0.75, 4);
    expect(isFullViewport(zoomed)).toBe(false);

    const pannedRight = panViewport(zoomed, 0.4);
    expect(pannedRight.end).toBeCloseTo(1, 4);
    expect(pannedRight.start).toBeCloseTo(0.5, 4);

    const pannedLeft = panViewport(zoomed, -0.5);
    expect(pannedLeft.start).toBeCloseTo(0, 4);
    expect(pannedLeft.end).toBeCloseTo(0.5, 4);
  });

  it('slices data accurately by normalized viewport', () => {
    const rows = Array.from({ length: 11 }, (_, i) => ({ x: `P${i}`, y: i * 10 }));
    const full = sliceDataByViewport(rows, { start: 0, end: 1 });
    expect(full.data).toHaveLength(11);
    expect(full.startIndex).toBe(0);
    expect(full.endIndex).toBe(10);

    const middle = sliceDataByViewport(rows, { start: 0.2, end: 0.6 });
    expect(middle.startIndex).toBe(2);
    expect(middle.endIndex).toBe(6);
    expect(middle.data.map((r) => r.x)).toEqual(['P2', 'P3', 'P4', 'P5', 'P6']);
  });

  it('normalizes serialized chart state cleanly', () => {
    const state = normalizeChartState(
      {
        viewport: { start: 0.1, end: 0.7 },
        selectedCategory: 'Mar',
        hiddenSeries: ['cost', 'cost'],
      },
      'Jan'
    );
    expect(state).toEqual({
      version: 1,
      viewport: { start: 0.1, end: 0.7 },
      selectedCategory: 'Mar',
      selectedRange: null,
      hiddenSeries: ['cost'],
    });
  });

  it('coordinates chart and table selections via explicit sync adapter', () => {
    const log: string[] = [];
    const adapter = createChartTableSyncAdapter({
      applyTableFilter: (field, val) => log.push(`tableFilter:${field}=${String(val)}`),
      applyTableRange: (field, vals) => log.push(`tableRange:${field}=${vals.join(',')}`),
      applyChartSelection: (cat) => log.push(`chartSelect:${String(cat)}`),
    });

    adapter.handleChartSelect({ field: 'month', value: 'Feb', datum: { month: 'Feb' } });
    expect(adapter.getActiveCategory()).toBe('Feb');
    // Clicking same category toggles off
    adapter.handleChartSelect({ field: 'month', value: 'Feb', datum: { month: 'Feb' } });
    expect(adapter.getActiveCategory()).toBeUndefined();

    adapter.handleChartRangeSelect('month', {
      start: 'Mar',
      end: 'May',
      startIndex: 2,
      endIndex: 4,
      data: [{ month: 'Mar' }, { month: 'Apr' }, { month: 'May' }],
    });
    adapter.handleTableRowSelect([{ month: 'Jun' }], 'month');
    expect(adapter.getActiveCategory()).toBe('Jun');

    adapter.clear('month');
    expect(adapter.getActiveCategory()).toBeUndefined();
    expect(log).toEqual([
      'tableFilter:month=Feb',
      'chartSelect:Feb',
      'tableFilter:month=undefined',
      'chartSelect:undefined',
      'tableRange:month=Mar,Apr,May',
      'chartSelect:Jun',
      'tableFilter:month=undefined',
      'tableRange:month=',
      'chartSelect:undefined',
    ]);
  });
});
