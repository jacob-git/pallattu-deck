import { describe, expect, it } from 'vitest';
import {
  describeMarkerPath,
  formatDataLabelText,
  layoutDataLabels,
  resolveDataLabelConfig,
  resolveLineDasharray,
  resolveMarkerConfig,
  resolveSeriesStyle,
  selectLabeledPointIndices,
  type DataLabelCandidate,
  type LabelBounds,
} from '../src/series-style.js';

describe('series-style helpers', () => {
  it('resolves line dasharrays and series styles with clamping', () => {
    expect(resolveLineDasharray('solid')).toBeUndefined();
    expect(resolveLineDasharray('dashed')).toBe('7 4');
    expect(resolveLineDasharray('dotted')).toBe('2 3.5');
    expect(resolveLineDasharray('solid', ' 10 3 2 3 ')).toBe('10 3 2 3');

    const resolved = resolveSeriesStyle({
      key: 'forecast',
      lineStyle: 'dashed',
      strokeWidth: 3,
      areaOpacity: 1.5,
      opacity: -0.2,
      marker: { shape: 'diamond', size: 6, hollow: true },
    });
    expect(resolved.lineStyle).toBe('dashed');
    expect(resolved.dasharray).toBe('7 4');
    expect(resolved.strokeWidth).toBe(3);
    expect(resolved.areaOpacity).toBe(1);
    expect(resolved.opacity).toBe(0);
    expect(resolved.marker).toEqual({
      shape: 'diamond',
      size: 6,
      visible: true,
      hollow: true,
    });
  });

  it('resolves marker configurations and generates valid SVG paths', () => {
    expect(resolveMarkerConfig()).toEqual({
      shape: 'circle',
      size: 4,
      visible: true,
      hollow: false,
    });
    expect(resolveMarkerConfig('none')).toEqual({
      shape: 'none',
      size: 4,
      visible: false,
      hollow: false,
    });
    expect(resolveMarkerConfig({ shape: 'square', visible: false })).toMatchObject({
      shape: 'square',
      visible: false,
    });

    for (const shape of ['square', 'diamond', 'triangle', 'cross'] as const) {
      const path = describeMarkerPath(shape, 50, 40, 5);
      expect(path).toMatch(/^M\s+/);
    }
  });

  it('selects selective data label indices across modes including null-trimmed endpoints', () => {
    const actualPoints = [
      { index: 0, category: 'Jan', value: 180 },
      { index: 1, category: 'Feb', value: 165 },
      { index: 2, category: 'Mar', value: 240 },
      { index: 3, category: 'Apr', value: 210 },
      { index: 4, category: 'May', value: 275 },
    ];

    expect(Array.from(selectLabeledPointIndices(actualPoints, 'none'))).toEqual([]);
    expect(Array.from(selectLabeledPointIndices(actualPoints, 'all'))).toEqual([0, 1, 2, 3, 4]);
    expect(Array.from(selectLabeledPointIndices(actualPoints, 'first'))).toEqual([0]);
    expect(Array.from(selectLabeledPointIndices(actualPoints, 'last'))).toEqual([4]);
    expect(Array.from(selectLabeledPointIndices(actualPoints, 'firstAndLast'))).toEqual([0, 4]);
    expect(Array.from(selectLabeledPointIndices(actualPoints, 'minMax'))).toEqual([1, 4]);
    expect(Array.from(selectLabeledPointIndices(actualPoints, 'selected', 'Mar'))).toEqual([2]);
    expect(Array.from(selectLabeledPointIndices(actualPoints, [0, 'Apr']))).toEqual([0, 3]);

    // Trailing null points are omitted before calling selectLabeledPointIndices
    const partialPoints = actualPoints.slice(0, 3);
    expect(Array.from(selectLabeledPointIndices(partialPoints, 'last'))).toEqual([2]);
  });

  it('resolves data label config and formats text with custom formatter or series prefix', () => {
    expect(resolveDataLabelConfig('none', 'all')).toBeNull();
    const cfg = resolveDataLabelConfig(
      { show: 'last', position: 'right', showSeriesName: true },
      { show: 'all', position: 'top' }
    )!;
    expect(cfg.show).toBe('last');
    expect(cfg.position).toBe('right');
    expect(
      formatDataLabelText(cfg, {
        category: 'Dec',
        series: { key: 'forecast', label: 'Forecast' },
        value: 325000,
        index: 11,
        pointCount: 12,
        datum: { month: 'Dec', forecast: 325000 },
        formattedValue: '$325K',
      })
    ).toBe('Forecast: $325K');
  });

  it('nudges colliding right labels with leader lines and suppresses crowded labels within bounds', () => {
    const bounds: LabelBounds = { minX: -40, maxX: 560, minY: -10, maxY: 240 };

    // Close right labels at identical Y should separate vertically and attach a leader line
    const rightCandidates: DataLabelCandidate[] = [
      {
        id: 'forecast:11',
        seriesKey: 'forecast',
        text: 'Forecast: $325K',
        anchorX: 380,
        anchorY: 80,
        position: 'right',
        offset: 8,
        color: '#0f172a',
        priority: 10,
      },
      {
        id: 'target:11',
        seriesKey: 'target',
        text: 'Target Plan: $322K',
        anchorX: 380,
        anchorY: 82,
        position: 'right',
        offset: 8,
        color: '#0f172a',
        priority: 9,
      },
    ];

    const rightResult = layoutDataLabels(rightCandidates, bounds, true);
    expect(rightResult.suppressedCount).toBe(0);
    expect(rightResult.placed).toHaveLength(2);
    const [first, second] = rightResult.placed;
    expect(first!.box.bottom <= second!.box.top || second!.box.bottom <= first!.box.top).toBe(true);
    expect(second!.leaderLine).toBeDefined();

    // Crowded labels in a narrow box should avoid overlaps and suppress excess candidates
    const narrowBounds: LabelBounds = { minX: 0, maxX: 180, minY: 0, maxY: 80 };
    const crowded: DataLabelCandidate[] = Array.from({ length: 12 }, (_, i) => ({
      id: `s:${i}`,
      seriesKey: 's',
      text: `$${100 + i}K`,
      anchorX: 20 + i * 12,
      anchorY: 40,
      position: 'top',
      offset: 8,
      color: '#0f172a',
      priority: 5,
    }));

    const crowdedResult = layoutDataLabels(crowded, narrowBounds, true);
    expect(crowdedResult.placed.length).toBeGreaterThan(0);
    expect(crowdedResult.suppressedCount).toBeGreaterThan(0);

    for (let i = 0; i < crowdedResult.placed.length; i++) {
      const a = crowdedResult.placed[i]!;
      expect(a.box.left).toBeGreaterThanOrEqual(narrowBounds.minX - 0.5);
      expect(a.box.right).toBeLessThanOrEqual(narrowBounds.maxX + 0.5);
      expect(a.box.top).toBeGreaterThanOrEqual(narrowBounds.minY - 0.5);
      expect(a.box.bottom).toBeLessThanOrEqual(narrowBounds.maxY + 0.5);
      for (let j = i + 1; j < crowdedResult.placed.length; j++) {
        const b = crowdedResult.placed[j]!;
        const separated =
          a.box.right <= b.box.left ||
          a.box.left >= b.box.right ||
          a.box.bottom <= b.box.top ||
          a.box.top >= b.box.bottom;
        expect(separated).toBe(true);
      }
    }
  });
});
