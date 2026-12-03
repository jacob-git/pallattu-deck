import { describe, expect, it } from 'vitest';
import { downsampleChartData, downsampleLttb, downsampleMinMax } from '../src/downsample.js';

describe('@pallattu/charts C3 downsampling', () => {
  it('min-max downsampling preserves exact global spike, valley, and endpoints', () => {
    const data = Array.from({ length: 10000 }, (_, i) => ({
      x: i,
      y: Math.sin(i / 100) * 50,
    }));
    // Inject extreme spike and valley in the middle
    data[3456]!.y = 9999;
    data[7890]!.y = -8888;

    const result = downsampleMinMax(data, 'y', 200);
    expect(result.downsampled).toBe(true);
    expect(result.originalCount).toBe(10000);
    expect(result.renderedCount).toBeLessThanOrEqual(200);
    expect(result.data[0]!.x).toBe(0);
    expect(result.data[result.data.length - 1]!.x).toBe(9999);
    expect(result.data.some((d) => d.y === 9999)).toBe(true);
    expect(result.data.some((d) => d.y === -8888)).toBe(true);
  });

  it('LTTB downsampling reduces dense series to exact target while preserving endpoints', () => {
    const data = Array.from({ length: 5000 }, (_, i) => ({
      x: i,
      y: Math.cos(i / 50) * 100 + i * 0.05,
    }));
    const result = downsampleLttb(data, 'y', 150);
    expect(result.downsampled).toBe(true);
    expect(result.renderedCount).toBe(150);
    expect(result.data[0]!.x).toBe(0);
    expect(result.data[result.data.length - 1]!.x).toBe(4999);
  });

  it('skips reduction when point count is already within maxPoints', () => {
    const small = Array.from({ length: 50 }, (_, i) => ({ x: i, y: i }));
    const res = downsampleChartData(small, 'y', 200, 'minmax');
    expect(res.downsampled).toBe(false);
    expect(res.data).toBe(small);
  });
});
