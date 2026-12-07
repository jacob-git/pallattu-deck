import { parseNumericOrNull } from './scales.js';
import { createSvgEl } from './svg-helpers.js';
import type {
  ChartDatum,
  ChartSeries,
  ChartType,
  SeriesIntervalConfig,
  SeriesIntervalStyle,
} from './types.js';

export interface RowInterval {
  lower: number;
  upper: number;
  swapped: boolean;
}

export interface ResolvedIntervalStyle {
  style: SeriesIntervalStyle;
  color: string | undefined;
  opacity: number;
  strokeWidth: number;
  capWidth: number;
  connectNulls: boolean;
  label: string | undefined;
}

export function extractRowInterval(
  row: ChartDatum,
  interval: SeriesIntervalConfig | undefined
): RowInterval | null {
  if (!interval?.lowerField || !interval?.upperField) return null;
  const lower = parseNumericOrNull(row[interval.lowerField]);
  const upper = parseNumericOrNull(row[interval.upperField]);
  if (lower === null || upper === null) return null;
  if (lower > upper) {
    return { lower: upper, upper: lower, swapped: true };
  }
  return { lower, upper, swapped: false };
}

export function resolveIntervalStyle(
  series: ChartSeries,
  chartType: ChartType
): ResolvedIntervalStyle {
  const interval = series.interval;
  const defaultStyle: SeriesIntervalStyle =
    chartType === 'bar' || chartType === 'scatter' || series.type === 'bar'
      ? 'errorBar'
      : 'band';
  const style: SeriesIntervalStyle = interval?.style ?? defaultStyle;
  const rawOpacity = interval?.opacity;
  const opacity =
    typeof rawOpacity === 'number' && Number.isFinite(rawOpacity)
      ? Math.max(0, Math.min(1, rawOpacity))
      : 0.18;
  const strokeWidth =
    typeof interval?.strokeWidth === 'number' &&
    Number.isFinite(interval.strokeWidth) &&
    interval.strokeWidth > 0
      ? interval.strokeWidth
      : 1.5;
  const capWidth =
    typeof interval?.capWidth === 'number' &&
    Number.isFinite(interval.capWidth) &&
    interval.capWidth > 0
      ? interval.capWidth
      : 8;

  return {
    style,
    color: interval?.color,
    opacity,
    strokeWidth,
    capWidth,
    connectNulls: Boolean(interval?.connectNulls ?? series.connectNulls),
    label: interval?.label,
  };
}

export function segmentIntervalPoints<T extends { interval: RowInterval | null }>(
  points: T[],
  connectNulls: boolean
): T[][] {
  if (connectNulls) {
    const valid = points.filter((p) => p.interval !== null);
    return valid.length > 0 ? [valid] : [];
  }
  const segments: T[][] = [];
  let current: T[] = [];
  for (const pt of points) {
    if (pt.interval === null) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
      continue;
    }
    current.push(pt);
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

export function buildIntervalBandPath(
  points: Array<{ x: number; yUpper: number; yLower: number }>
): string {
  if (points.length < 2) return '';
  const upperPath = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.yUpper}`);
  const lowerPath: string[] = [];
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i]!;
    lowerPath.push(`L ${p.x} ${p.yLower}`);
  }
  return `${upperPath.join(' ')} ${lowerPath.join(' ')} Z`;
}

export function expandRangeWithIntervals(
  rows: ChartDatum[],
  seriesList: ChartSeries[],
  range: { min: number; max: number }
): { min: number; max: number } {
  let min = range.min;
  let max = range.max;
  for (const row of rows) {
    for (const s of seriesList) {
      if (!s.interval) continue;
      const iv = extractRowInterval(row, s.interval);
      if (!iv) continue;
      if (!Number.isFinite(min) || iv.lower < min) min = iv.lower;
      if (!Number.isFinite(max) || iv.upper > max) max = iv.upper;
    }
  }
  return { min, max };
}

export function formatIntervalBoundsText(
  lower: number,
  upper: number,
  formatVal: (v: number) => string,
  label?: string
): string {
  const bounds = `${formatVal(lower)} to ${formatVal(upper)}`;
  return label ? `${label}: ${bounds}` : bounds;
}

export function appendIntervalBandSvg(
  group: SVGGElement,
  points: Array<{ x: number; yUpper: number; yLower: number }>,
  opts: { seriesKey: string; color: string; opacity: number; strokeWidth?: number }
): void {
  if (points.length === 0) return;
  if (points.length === 1) {
    const pt = points[0]!;
    group.appendChild(
      createSvgEl('line', {
        x1: pt.x,
        x2: pt.x,
        y1: pt.yUpper,
        y2: pt.yLower,
        stroke: opts.color,
        'stroke-width': Math.max(2, opts.strokeWidth ?? 1.5),
        opacity: Math.min(1, opts.opacity * 3),
        'pointer-events': 'none',
        'data-pc-interval-band': 'true',
        'data-series-key': opts.seriesKey,
      })
    );
    return;
  }
  group.appendChild(
    createSvgEl('path', {
      d: buildIntervalBandPath(points),
      fill: opts.color,
      opacity: opts.opacity,
      'pointer-events': 'none',
      'data-pc-interval-band': 'true',
      'data-series-key': opts.seriesKey,
    })
  );
}

export function appendErrorBarSvg(
  group: SVGGElement,
  pt: { x: number; yUpper: number; yLower: number },
  opts: {
    seriesKey: string;
    color: string;
    strokeWidth: number;
    capWidth: number;
    opacity?: number;
  }
): void {
  const halfCap = opts.capWidth / 2;
  const g = createSvgEl('g', {
    'data-pc-error-bar': 'true',
    'data-series-key': opts.seriesKey,
    'pointer-events': 'none',
    opacity: opts.opacity ?? 0.92,
  });
  g.appendChild(
    createSvgEl('line', {
      x1: pt.x,
      x2: pt.x,
      y1: pt.yUpper,
      y2: pt.yLower,
      stroke: opts.color,
      'stroke-width': opts.strokeWidth,
      'stroke-linecap': 'round',
    })
  );
  g.appendChild(
    createSvgEl('line', {
      x1: pt.x - halfCap,
      x2: pt.x + halfCap,
      y1: pt.yUpper,
      y2: pt.yUpper,
      stroke: opts.color,
      'stroke-width': opts.strokeWidth,
      'stroke-linecap': 'round',
    })
  );
  g.appendChild(
    createSvgEl('line', {
      x1: pt.x - halfCap,
      x2: pt.x + halfCap,
      y1: pt.yLower,
      y2: pt.yLower,
      stroke: opts.color,
      'stroke-width': opts.strokeWidth,
      'stroke-linecap': 'round',
    })
  );
  group.appendChild(g);
}
