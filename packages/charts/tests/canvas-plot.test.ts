import { describe, expect, it } from 'vitest';
import {
  buildSpatialIndex,
  findHeatmapCell,
  findNearestPoint,
  interpolateCanvasHeatmapColor,
  sampleKeyboardPoints,
  selectCanvasPointsInLasso,
  shouldUseCanvasRenderer,
  type CanvasHitPoint,
} from '../src/index.js';

describe('@pallattu/charts high-density canvas plot math & spatial index', () => {
  it('selects svg vs canvas renderer based on mode, threshold, and chart type', () => {
    expect(shouldUseCanvasRenderer('scatter', 100, 'canvas')).toBe(true);
    expect(shouldUseCanvasRenderer('line', 100, 'canvas')).toBe(true);
    expect(shouldUseCanvasRenderer('area', 100, 'canvas')).toBe(true);
    expect(shouldUseCanvasRenderer('heatmap', 100, 'canvas')).toBe(true);
    expect(shouldUseCanvasRenderer('bar', 100000, 'canvas')).toBe(false);

    expect(shouldUseCanvasRenderer('scatter', 100000, 'svg')).toBe(false);
    expect(shouldUseCanvasRenderer('scatter', 100000)).toBe(false);
    expect(shouldUseCanvasRenderer('scatter', 4999, 'auto', 5000)).toBe(false);
    expect(shouldUseCanvasRenderer('scatter', 5000, 'auto', 5000)).toBe(true);
    expect(shouldUseCanvasRenderer('line', 2500, 'auto', 2000)).toBe(true);
  });

  it('indexes 100,000 points and locates the exact nearest neighbor within radius', () => {
    const points: CanvasHitPoint[] = Array.from({ length: 100_000 }, (_, i) => ({
      px: (i % 500) * 1.1,
      py: Math.floor(i / 500) * 1.5,
      index: i,
      seriesIndex: 0,
      label: `P${i}`,
      color: '#2563eb',
      xValue: i,
      yValue: i * 0.5,
      row: { x: i, y: i * 0.5 },
      key: `0:${i}`,
    }));

    const target = points[54321]!;
    const idx = buildSpatialIndex(points, 600, 320, 24);
    const hit = findNearestPoint(idx, target.px + 0.15, target.py - 0.1, 14);
    expect(hit?.index).toBe(54321);

    const miss = findNearestPoint(idx, 9999, 9999, 14);
    expect(miss).toBeNull();

    const sample = sampleKeyboardPoints(points, 24);
    expect(sample.length).toBeLessThanOrEqual(24);
    expect(sample[0]?.index).toBe(0);
    expect(sample[sample.length - 1]?.index).toBe(99_999);
  });

  it('maps heatmap cells in O(1) and interpolates sequential ramp colors', () => {
    expect(findHeatmapCell(0, 0, 400, 200, 100, 100)).toEqual({ xi: 0, yi: 0 });
    expect(findHeatmapCell(399, 199, 400, 200, 100, 100)).toEqual({ xi: 99, yi: 99 });
    expect(findHeatmapCell(-5, 10, 400, 200, 100, 100)).toBeNull();
    expect(interpolateCanvasHeatmapColor(0)).toBe('rgb(239, 246, 255)');
    expect(interpolateCanvasHeatmapColor(1)).toBe('rgb(30, 58, 138)');
  });

  it('filters and deduplicates 100,000 canvas points inside a lasso polygon quickly', () => {
    const points: CanvasHitPoint[] = Array.from({ length: 100_000 }, (_, i) => ({
      px: (i % 500) * 1.2,
      py: Math.floor(i / 500) * 1.5,
      index: i,
      seriesIndex: 0,
      label: `P${i}`,
      color: '#2563eb',
      xValue: i,
      yValue: i,
      row: { x: i, y: i },
      key: String(i % 90_000),
    }));

    const polygon = [
      { x: 10, y: 10 },
      { x: 90, y: 10 },
      { x: 90, y: 70 },
      { x: 10, y: 70 },
    ];
    const t0 = performance.now();
    const keys = selectCanvasPointsInLasso(points, polygon);
    const elapsedMs = performance.now() - t0;

    expect(keys.length).toBeGreaterThan(2000);
    expect(new Set(keys).size).toBe(keys.length);
    expect(selectCanvasPointsInLasso(points, [{ x: 0, y: 0 }, { x: 10, y: 10 }])).toEqual([]);
    expect(elapsedMs).toBeLessThan(250);
  });
});
