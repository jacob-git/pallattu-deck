import { describe, expect, it } from 'vitest';
import {
  buildIntervalBandPath,
  expandRangeWithIntervals,
  extractRowInterval,
  resolveIntervalStyle,
  segmentIntervalPoints,
} from '../src/intervals.js';

describe('Interval series and error bar helpers', () => {
  it('extracts bounds, ignores missing/NaN values, and normalizes swapped lower > upper', () => {
    const cfg = { lowerField: 'lo', upperField: 'hi' };

    expect(extractRowInterval({ lo: 120, hi: 180 }, cfg)).toEqual({
      lower: 120,
      upper: 180,
      swapped: false,
    });
    expect(extractRowInterval({ lo: -40, hi: -10 }, cfg)).toEqual({
      lower: -40,
      upper: -10,
      swapped: false,
    });
    expect(extractRowInterval({ lo: 200, hi: 150 }, cfg)).toEqual({
      lower: 150,
      upper: 200,
      swapped: true,
    });
    expect(extractRowInterval({ lo: null, hi: 180 }, cfg)).toBeNull();
    expect(extractRowInterval({ lo: 120, hi: undefined }, cfg)).toBeNull();
    expect(extractRowInterval({ lo: 'abc', hi: 180 }, cfg)).toBeNull();
  });

  it('segments interval points on missing bounds unless connectNulls is true', () => {
    const pts = [
      { x: 0, interval: { lower: 10, upper: 20, swapped: false } },
      { x: 1, interval: { lower: 12, upper: 24, swapped: false } },
      { x: 2, interval: null },
      { x: 3, interval: { lower: 15, upper: 30, swapped: false } },
    ];

    const broken = segmentIntervalPoints(pts, false);
    expect(broken).toHaveLength(2);
    expect(broken[0]!.map((p) => p.x)).toEqual([0, 1]);
    expect(broken[1]!.map((p) => p.x)).toEqual([3]);

    const bridged = segmentIntervalPoints(pts, true);
    expect(bridged).toHaveLength(1);
    expect(bridged[0]!.map((p) => p.x)).toEqual([0, 1, 3]);
  });

  it('builds a closed SVG band path tracing upper forward and lower backward', () => {
    const path = buildIntervalBandPath([
      { x: 10, yUpper: 20, yLower: 50 },
      { x: 30, yUpper: 15, yLower: 45 },
      { x: 50, yUpper: 10, yLower: 40 },
    ]);
    expect(path).toBe('M 10 20 L 30 15 L 50 10 L 50 40 L 30 45 L 10 50 Z');
    expect(buildIntervalBandPath([{ x: 10, yUpper: 20, yLower: 50 }])).toBe('');
  });

  it('expands Y domain to cover all valid interval bounds while ignoring null bounds', () => {
    const rows = [
      { m: 'Jan', val: 100, lo: 80, hi: 120 },
      { m: 'Feb', val: 110, lo: null, hi: 500 },
      { m: 'Mar', val: 105, lo: 60, hi: 190 },
    ];
    const series = [{ key: 'val', interval: { lowerField: 'lo', upperField: 'hi' } }];
    expect(expandRangeWithIntervals(rows, series, { min: 100, max: 110 })).toEqual({
      min: 60,
      max: 190,
    });
  });

  it('resolves default style as band for line/area and errorBar for bar/scatter', () => {
    expect(resolveIntervalStyle({ key: 'a', interval: { lowerField: 'l', upperField: 'u' } }, 'line').style).toBe(
      'band'
    );
    expect(resolveIntervalStyle({ key: 'a', interval: { lowerField: 'l', upperField: 'u' } }, 'area').style).toBe(
      'band'
    );
    expect(resolveIntervalStyle({ key: 'a', interval: { lowerField: 'l', upperField: 'u' } }, 'bar').style).toBe(
      'errorBar'
    );
    expect(resolveIntervalStyle({ key: 'a', interval: { lowerField: 'l', upperField: 'u' } }, 'scatter').style).toBe(
      'errorBar'
    );
    expect(
      resolveIntervalStyle({ key: 'a', type: 'bar', interval: { lowerField: 'l', upperField: 'u' } }, 'combo').style
    ).toBe('errorBar');
  });
});
