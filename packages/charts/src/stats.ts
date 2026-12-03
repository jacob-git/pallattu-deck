import { parseNumericOrNull } from './scales.js';
import type { ChartDatum } from './types.js';

export interface HistogramBin {
  min: number;
  max: number;
  count: number;
  label: string;
}

export function computeHistogramBins(
  values: number[],
  requestedBins?: number
): HistogramBin[] {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return [];

  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const count = Math.max(
    1,
    Math.min(
      50,
      requestedBins && requestedBins > 0
        ? Math.floor(requestedBins)
        : Math.max(4, Math.ceil(Math.log2(finite.length) + 1))
    )
  );

  if (min === max) {
    return [{ min, max, count: finite.length, label: String(min) }];
  }

  const step = (max - min) / count;
  const bins: HistogramBin[] = Array.from({ length: count }, (_, i) => {
    const lo = min + i * step;
    const hi = i === count - 1 ? max : min + (i + 1) * step;
    return {
      min: lo,
      max: hi,
      count: 0,
      label: `${Number(lo.toFixed(1))}-${Number(hi.toFixed(1))}`,
    };
  });

  for (const v of finite) {
    const idx = Math.min(count - 1, Math.max(0, Math.floor((v - min) / step)));
    bins[idx]!.count += 1;
  }

  return bins;
}

export interface WaterfallStep {
  category: string;
  delta: number;
  start: number;
  end: number;
  isTotal: boolean;
  row: ChartDatum;
}

export function computeWaterfallSteps(
  data: ChartDatum[],
  xField: string,
  yField: string,
  totalField?: string
): WaterfallStep[] {
  let running = 0;
  const steps: WaterfallStep[] = [];
  data.forEach((row, idx) => {
    const category = String(xField ? (row[xField] ?? idx) : idx);
    const val = parseNumericOrNull(row[yField]) ?? 0;
    const isTotal = Boolean(totalField && row[totalField]);
    if (isTotal) {
      const end = val !== 0 ? val : running;
      steps.push({ category, delta: end, start: 0, end, isTotal: true, row });
      running = end;
    } else {
      const start = running;
      const end = running + val;
      steps.push({ category, delta: val, start, end, isTotal: false, row });
      running = end;
    }
  });
  return steps;
}

export interface BoxPlotGroupStats {
  category: string;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  outliers: number[];
  count: number;
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = (sorted.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1] ?? sorted[base]!;
  return sorted[base]! + rest * (next - sorted[base]!);
}

export function computeBoxPlotStats(
  data: ChartDatum[],
  categoryField: string,
  valueField: string
): BoxPlotGroupStats[] {
  const buckets = new Map<string, number[]>();
  for (const row of data) {
    const cat = String(categoryField ? (row[categoryField] ?? 'All') : 'All');
    const val = parseNumericOrNull(row[valueField]);
    if (val === null) continue;
    const list = buckets.get(cat) ?? [];
    list.push(val);
    buckets.set(cat, list);
  }

  const results: BoxPlotGroupStats[] = [];
  for (const [category, vals] of buckets.entries()) {
    const sorted = [...vals].sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25);
    const median = quantile(sorted, 0.5);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;

    const inliers = sorted.filter((v) => v >= lowerFence && v <= upperFence);
    const outliers = sorted.filter((v) => v < lowerFence || v > upperFence);
    const whiskerMin = inliers.length > 0 ? inliers[0]! : sorted[0]!;
    const whiskerMax = inliers.length > 0 ? inliers[inliers.length - 1]! : sorted[sorted.length - 1]!;

    results.push({
      category,
      min: whiskerMin,
      q1,
      median,
      q3,
      max: whiskerMax,
      outliers,
      count: sorted.length,
    });
  }

  return results;
}
