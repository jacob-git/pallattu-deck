import { describe, expect, it } from 'vitest';
import {
  buildCurveAreaPath,
  buildCurveBandPath,
  buildCurveLinePath,
  resolveSeriesCurve,
  type CurvePoint,
} from '../src/curves.js';

describe('series curve interpolation math', () => {
  it('resolves effective curve with series override taking precedence over chart default', () => {
    expect(resolveSeriesCurve(undefined, undefined)).toBe('linear');
    expect(resolveSeriesCurve(undefined, 'smooth')).toBe('smooth');
    expect(resolveSeriesCurve('stepAfter', 'smooth')).toBe('stepAfter');
    expect(resolveSeriesCurve('linear', 'step')).toBe('linear');
  });

  it('handles 0, 1, and 2 points safely across curve modes', () => {
    expect(buildCurveLinePath([], 'smooth')).toBe('');
    expect(buildCurveLinePath([{ x: 10, y: 20 }], 'stepAfter')).toBe('M 10 20');
    expect(
      buildCurveLinePath(
        [
          { x: 0, y: 100 },
          { x: 50, y: 40 },
        ],
        'smooth'
      )
    ).toContain('C ');
    expect(buildCurveAreaPath([{ x: 10, y: 20 }], 100, 'linear')).toBe(
      'M 10 100 L 10 20 L 10 100 Z'
    );
  });

  it('generates exact orthogonal segments for stepAfter, stepBefore, and step', () => {
    const pts: CurvePoint[] = [
      { x: 0, y: 80 },
      { x: 40, y: 20 },
      { x: 80, y: 60 },
    ];
    expect(buildCurveLinePath(pts, 'linear')).toBe('M 0 80 L 40 20 L 80 60');
    expect(buildCurveLinePath(pts, 'stepAfter')).toBe('M 0 80 L 40 80 L 40 20 L 80 20 L 80 60');
    expect(buildCurveLinePath(pts, 'stepBefore')).toBe('M 0 80 L 0 20 L 40 20 L 40 60 L 80 60');
    expect(buildCurveLinePath(pts, 'step')).toBe(
      'M 0 80 L 20 80 L 20 20 L 40 20 L 60 20 L 60 60 L 80 60'
    );
  });

  it('guarantees monotone cubic smooth curves do not overshoot plateaus or extrema', () => {
    // Plateau followed by a steep step down (flat at y=100, then drops to y=20, then flat at y=20)
    const pts: CurvePoint[] = [
      { x: 0, y: 100 },
      { x: 40, y: 100 },
      { x: 80, y: 20 },
      { x: 120, y: 20 },
    ];
    const d = buildCurveLinePath(pts, 'smooth');
    const cubicMatches = Array.from(
      d.matchAll(/C\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)/g)
    );
    expect(cubicMatches).toHaveLength(3);
    for (const match of cubicMatches) {
      const cp1y = Number(match[2]);
      const cp2y = Number(match[4]);
      const endY = Number(match[6]);
      expect(cp1y).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(cp1y).toBeLessThanOrEqual(100 + 1e-6);
      expect(cp2y).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(cp2y).toBeLessThanOrEqual(100 + 1e-6);
      expect(endY).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(endY).toBeLessThanOrEqual(100 + 1e-6);
    }
  });

  it('builds closed area and reversed-compatible stacked band paths for step and smooth curves', () => {
    const upper: CurvePoint[] = [
      { x: 0, y: 20 },
      { x: 50, y: 10 },
      { x: 100, y: 30 },
    ];
    const lower: CurvePoint[] = [
      { x: 0, y: 80 },
      { x: 50, y: 60 },
      { x: 100, y: 70 },
    ];

    const areaD = buildCurveAreaPath(upper, 100, 'stepAfter');
    expect(areaD).toBe('M 0 100 L 0 20 L 50 20 L 50 10 L 100 10 L 100 30 L 100 100 Z');

    // Step-after upper combined with reversed step-after lower visits (100,60) and (50,60), then (50,80) and (0,80)
    const bandStepAfter = buildCurveBandPath(upper, lower, 'stepAfter');
    expect(bandStepAfter).toBe(
      'M 0 20 L 50 20 L 50 10 L 100 10 L 100 30 L 100 70 L 100 60 L 50 60 L 50 80 L 0 80 Z'
    );

    const bandSmooth = buildCurveBandPath(upper, lower, 'smooth');
    expect(bandSmooth.startsWith('M 0 20 C ')).toBe(true);
    expect(bandSmooth.endsWith('0 80 Z')).toBe(true);
  });
});
