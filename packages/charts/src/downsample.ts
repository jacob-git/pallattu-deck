import { parseNumericOrNull } from './scales.js';
import type { ChartDatum, ChartDownsampleStrategy } from './types.js';

export interface DownsampleResult {
  data: ChartDatum[];
  originalCount: number;
  renderedCount: number;
  downsampled: boolean;
  strategy: ChartDownsampleStrategy;
}

/**
 * Min-max bucket downsampling: preserves the exact first point, last point,
 * and every bucket's exact minimum and maximum value (in original order) so
 * peaks and valleys are never lost on dense datasets.
 */
export function downsampleMinMax(
  data: ChartDatum[],
  valueKey: string,
  maxPoints: number
): DownsampleResult {
  const originalCount = data.length;
  const target = Math.max(4, Math.floor(maxPoints));
  if (originalCount <= target) {
    return {
      data,
      originalCount,
      renderedCount: originalCount,
      downsampled: false,
      strategy: 'minmax',
    };
  }

  const bucketCount = Math.max(1, Math.floor((target - 2) / 2));
  const interiorCount = originalCount - 2;
  const bucketSize = interiorCount / bucketCount;

  const pickedIndices = new Set<number>([0, originalCount - 1]);

  for (let b = 0; b < bucketCount; b++) {
    const start = 1 + Math.floor(b * bucketSize);
    const end = Math.min(originalCount - 1, 1 + Math.floor((b + 1) * bucketSize));
    if (start >= end) continue;

    let minIdx = start;
    let maxIdx = start;
    let minVal = Infinity;
    let maxVal = -Infinity;

    for (let i = start; i < end; i++) {
      const v = parseNumericOrNull(data[i]?.[valueKey]);
      if (v === null) continue;
      if (v < minVal) {
        minVal = v;
        minIdx = i;
      }
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    }

    pickedIndices.add(minIdx);
    pickedIndices.add(maxIdx);
  }

  const sorted = Array.from(pickedIndices).sort((a, b) => a - b);
  const reduced = sorted.map((i) => data[i]!);

  return {
    data: reduced,
    originalCount,
    renderedCount: reduced.length,
    downsampled: true,
    strategy: 'minmax',
  };
}

/**
 * Largest-Triangle-Three-Buckets (LTTB) downsampling preserving visual shape
 * and exact start/end points.
 */
export function downsampleLttb(
  data: ChartDatum[],
  valueKey: string,
  maxPoints: number
): DownsampleResult {
  const originalCount = data.length;
  const target = Math.max(3, Math.floor(maxPoints));
  if (originalCount <= target) {
    return {
      data,
      originalCount,
      renderedCount: originalCount,
      downsampled: false,
      strategy: 'lttb',
    };
  }

  const getY = (idx: number): number => parseNumericOrNull(data[idx]?.[valueKey]) ?? 0;
  const reduced: ChartDatum[] = [data[0]!];
  const every = (originalCount - 2) / (target - 2);
  let a = 0;

  for (let i = 0; i < target - 2; i++) {
    const avgRangeStart = Math.floor((i + 1) * every) + 1;
    const avgRangeEnd = Math.min(originalCount, Math.floor((i + 2) * every) + 1);
    const avgLen = Math.max(1, avgRangeEnd - avgRangeStart);
    let avgX = 0;
    let avgY = 0;
    for (let j = avgRangeStart; j < avgRangeEnd; j++) {
      avgX += j;
      avgY += getY(j);
    }
    avgX /= avgLen;
    avgY /= avgLen;

    const rangeOffs = Math.floor(i * every) + 1;
    const rangeTo = Math.min(originalCount - 1, Math.floor((i + 1) * every) + 1);
    const pointAX = a;
    const pointAY = getY(a);

    let maxArea = -1;
    let nextA = rangeOffs;
    for (let j = rangeOffs; j < rangeTo; j++) {
      const area =
        Math.abs(
          (pointAX - avgX) * (getY(j) - pointAY) - (pointAX - j) * (avgY - pointAY)
        ) * 0.5;
      if (area > maxArea) {
        maxArea = area;
        nextA = j;
      }
    }

    reduced.push(data[nextA]!);
    a = nextA;
  }

  reduced.push(data[originalCount - 1]!);

  return {
    data: reduced,
    originalCount,
    renderedCount: reduced.length,
    downsampled: true,
    strategy: 'lttb',
  };
}

export function downsampleChartData(
  data: ChartDatum[],
  valueKey: string,
  maxPoints: number,
  strategy: ChartDownsampleStrategy = 'minmax'
): DownsampleResult {
  return strategy === 'lttb'
    ? downsampleLttb(data, valueKey, maxPoints)
    : downsampleMinMax(data, valueKey, maxPoints);
}
