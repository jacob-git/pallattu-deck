import { parseNumericOrNull } from './scales.js';
import type { ChartDatum, ChartOptions, ChartSeries } from './types.js';

export interface DumbbellRowItem {
  index: number;
  category: unknown;
  label: string;
  start: number;
  end: number;
  min: number;
  max: number;
  delta: number;
  direction: 'up' | 'down' | 'flat';
  datum: ChartDatum;
}

export interface DumbbellLayoutResult {
  items: DumbbellRowItem[];
  startField: string;
  endField: string;
  startLabel: string;
  endLabel: string;
  startColor: string;
  endColor: string;
  minVal: number;
  maxVal: number;
  maxCategoryLength: number;
}

/**
 * Computes zero-DOM paired dumbbell / range-bar layout items, deltas, sorting,
 * and shared axis bounds.
 */
export function computeDumbbellLayout(
  data: readonly ChartDatum[],
  options: ChartOptions,
  seriesList: readonly ChartSeries[],
  palette: readonly string[]
): DumbbellLayoutResult {
  const cfg = options.dumbbell;
  const xField = options.xField ?? '';
  const startField = cfg?.startField ?? seriesList[0]?.key ?? 'start';
  const endField = cfg?.endField ?? seriesList[1]?.key ?? options.yField ?? 'end';

  const startSeries = seriesList.find((s) => s.key === startField);
  const endSeries = seriesList.find((s) => s.key === endField);

  const startLabel = cfg?.startLabel ?? startSeries?.label ?? startField;
  const endLabel = cfg?.endLabel ?? endSeries?.label ?? endField;
  const startColor = cfg?.startColor ?? startSeries?.color ?? palette[1] ?? '#64748b';
  const endColor = cfg?.endColor ?? endSeries?.color ?? palette[0] ?? '#2563eb';

  const items: DumbbellRowItem[] = [];
  let minVal = Infinity;
  let maxVal = -Infinity;
  let maxCategoryLength = 3;

  data.forEach((row, index) => {
    const start = parseNumericOrNull(row[startField]);
    const end = parseNumericOrNull(row[endField]);
    if (start === null || end === null) return;

    const category = xField ? row[xField] : index;
    const label = String(category ?? '');
    if (label.length > maxCategoryLength) maxCategoryLength = label.length;

    const min = Math.min(start, end);
    const max = Math.max(start, end);
    const delta = end - start;
    const direction: 'up' | 'down' | 'flat' =
      delta > 1e-9 ? 'up' : delta < -1e-9 ? 'down' : 'flat';

    if (min < minVal) minVal = min;
    if (max > maxVal) maxVal = max;

    items.push({
      index,
      category,
      label,
      start,
      end,
      min,
      max,
      delta,
      direction,
      datum: row,
    });
  });

  if (cfg?.sortBy === 'delta') {
    items.sort((a, b) => b.delta - a.delta);
  } else if (cfg?.sortBy === 'end') {
    items.sort((a, b) => b.end - a.end);
  } else if (cfg?.sortBy === 'start') {
    items.sort((a, b) => b.start - a.start);
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    minVal = 0;
    maxVal = 100;
  }

  return {
    items,
    startField,
    endField,
    startLabel,
    endLabel,
    startColor,
    endColor,
    minVal,
    maxVal,
    maxCategoryLength,
  };
}
