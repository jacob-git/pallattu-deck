import { describe, expect, it } from 'vitest';
import {
  buildSeriesColorMap,
  getVisibleSeries,
  reconcileHiddenSeries,
  toggleHiddenSeries,
} from '../src/series-state.js';

const PALETTE = ['#2563eb', '#0ea5e9', '#10b981'];

describe('chart series state helpers', () => {
  it('preserves original palette colors when earlier series are hidden', () => {
    const allSeries = [
      { key: 'a', label: 'Series A' },
      { key: 'b', label: 'Series B' },
      { key: 'c', label: 'Series C' },
    ];

    const colorMap = buildSeriesColorMap(allSeries, PALETTE);
    const hidden = toggleHiddenSeries(allSeries, new Set(), 'a');
    const visible = getVisibleSeries(allSeries, hidden);

    expect(visible.map((s) => s.key)).toEqual(['b', 'c']);
    // Remaining visible series keep their original legend colors instead of shifting to palette[0].
    expect(colorMap.get(visible[0]!.key)).toBe('#0ea5e9');
    expect(colorMap.get(visible[1]!.key)).toBe('#10b981');
  });

  it('prunes obsolete hidden keys when series are replaced', () => {
    const nextSeries = [
      { key: 'x', label: 'X' },
      { key: 'y', label: 'Y' },
    ];
    const hidden = new Set(['oldA', 'oldB']);

    const reconciled = reconcileHiddenSeries(nextSeries, hidden);
    expect([...reconciled]).toEqual([]);

    // Toggling after replacement should still allow hiding one of the two current series.
    const afterToggle = toggleHiddenSeries(nextSeries, hidden, 'x');
    expect([...afterToggle]).toEqual(['x']);
  });

  it('ensures at least one current series remains visible when reduced to previously hidden entries', () => {
    const reducedSeries = [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ];
    const previouslyHidden = new Set(['a', 'b']);

    const reconciled = reconcileHiddenSeries(reducedSeries, previouslyHidden);
    expect([...reconciled]).toEqual([]);
    expect(getVisibleSeries(reducedSeries, reconciled).map((s) => s.key)).toEqual(['a', 'b']);
  });

  it('prevents hiding the last remaining visible series', () => {
    const allSeries = [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ];

    const afterFirst = toggleHiddenSeries(allSeries, new Set(), 'a');
    expect([...afterFirst]).toEqual(['a']);

    const afterSecond = toggleHiddenSeries(allSeries, afterFirst, 'b');
    expect([...afterSecond]).toEqual(['a']);

    const afterUnhide = toggleHiddenSeries(allSeries, afterSecond, 'a');
    expect([...afterUnhide]).toEqual([]);
  });
});
