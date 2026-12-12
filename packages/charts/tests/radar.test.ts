import { describe, expect, it } from 'vitest';
import { computeRadarLayout } from '../src/radar.js';
import type { ChartDatum, ChartSeries } from '../src/types.js';

describe('radar chart math engine', () => {
  const series: ChartSeries[] = [
    { key: 'a', label: 'Team A' },
    { key: 'b', label: 'Team B' },
  ];

  it('computes evenly spaced radial spokes, concentric rings, and polygon vertices', () => {
    const data: ChartDatum[] = [
      { dim: 'Speed', a: 80, b: 60 },
      { dim: 'Quality', a: 90, b: 70 },
      { dim: 'Cost', a: 50, b: 85 },
      { dim: 'Scale', a: 75, b: 65 },
    ];
    const colorMap = new Map([
      ['a', '#2563eb'],
      ['b', '#10b981'],
    ]);

    const layout = computeRadarLayout(
      data,
      series,
      'dim',
      400,
      300,
      { type: 'radar', xField: 'dim', data, radar: { gridShape: 'polygon', levels: 4, min: 0, max: 100 } },
      colorMap,
      ['#2563eb', '#10b981']
    );

    expect(layout.spokes).toHaveLength(4);
    expect(layout.spokes[0]!.angleDeg).toBe(-90);
    expect(layout.spokes[0]!.textAnchor).toBe('middle');
    expect(layout.spokes[1]!.angleDeg).toBe(0);
    expect(layout.spokes[1]!.textAnchor).toBe('start');
    expect(layout.spokes[2]!.angleDeg).toBe(90);
    expect(layout.spokes[3]!.angleDeg).toBe(180);
    expect(layout.spokes[3]!.textAnchor).toBe('end');

    expect(layout.rings.length).toBeGreaterThanOrEqual(2);
    expect(layout.seriesPolygons).toHaveLength(2);
    expect(layout.seriesPolygons[0]!.vertices).toHaveLength(4);
    // Top spoke (Speed = 80 / 100) should sit above center at x = cx
    expect(layout.seriesPolygons[0]!.vertices[0]!.x).toBeCloseTo(layout.cx, 4);
    expect(layout.seriesPolygons[0]!.vertices[0]!.y).toBeCloseTo(layout.cy - layout.radius * 0.8, 4);
  });

  it('handles empty or non-numeric data safely without NaN', () => {
    const data: ChartDatum[] = [
      { dim: 'X', a: null, b: null },
      { dim: 'Y', a: undefined, b: undefined },
      { dim: 'Z', a: '', b: '' },
    ];
    const layout = computeRadarLayout(
      data,
      series,
      'dim',
      300,
      240,
      { type: 'radar', xField: 'dim', data },
      new Map(),
      ['#2563eb']
    );
    expect(layout.seriesPolygons[0]!.vertices.every((v) => Number.isFinite(v.x) && Number.isFinite(v.y))).toBe(true);
  });
});
