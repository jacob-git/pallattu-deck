import { parseNumericOrNull } from './scales.js';
import type { ChartDatum, ChartOptions } from './types.js';

export interface CandlestickItem {
  index: number;
  category: unknown;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  bodyTop: number;
  bodyBottom: number;
  change: number;
  changePct: number | null;
  direction: 'up' | 'down' | 'flat';
  datum: ChartDatum;
}

export interface CandlestickLayoutResult {
  items: CandlestickItem[];
  openField: string;
  highField: string;
  lowField: string;
  closeField: string;
  minVal: number;
  maxVal: number;
  upCount: number;
  downCount: number;
  flatCount: number;
}

/**
 * Computes normalized OHLC candlestick items, direction counts, and price range bounds.
 */
export function computeCandlestickLayout(
  data: readonly ChartDatum[],
  options: ChartOptions
): CandlestickLayoutResult {
  const cfg = options.candlestick;
  const xField = options.xField ?? '';
  const openField = cfg?.openField ?? 'open';
  const highField = cfg?.highField ?? 'high';
  const lowField = cfg?.lowField ?? 'low';
  const closeField = cfg?.closeField ?? 'close';

  const items: CandlestickItem[] = [];
  let minVal = Infinity;
  let maxVal = -Infinity;
  let upCount = 0;
  let downCount = 0;
  let flatCount = 0;

  data.forEach((row, index) => {
    const open = parseNumericOrNull(row[openField]);
    const rawHigh = parseNumericOrNull(row[highField]);
    const rawLow = parseNumericOrNull(row[lowField]);
    const close = parseNumericOrNull(row[closeField]);
    if (open === null || rawHigh === null || rawLow === null || close === null) return;

    const high = Math.max(rawHigh, open, close, rawLow);
    const low = Math.min(rawLow, open, close, rawHigh);
    const bodyTop = Math.max(open, close);
    const bodyBottom = Math.min(open, close);
    const change = close - open;
    const changePct = Math.abs(open) > 1e-12 ? change / Math.abs(open) : null;
    const direction: 'up' | 'down' | 'flat' =
      change > 1e-9 ? 'up' : change < -1e-9 ? 'down' : 'flat';

    if (direction === 'up') upCount += 1;
    else if (direction === 'down') downCount += 1;
    else flatCount += 1;

    if (low < minVal) minVal = low;
    if (high > maxVal) maxVal = high;

    const category = xField ? row[xField] : index;
    items.push({
      index,
      category,
      label: String(category ?? ''),
      open,
      high,
      low,
      close,
      bodyTop,
      bodyBottom,
      change,
      changePct,
      direction,
      datum: row,
    });
  });

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    minVal = 0;
    maxVal = 100;
  }

  return {
    items,
    openField,
    highField,
    lowField,
    closeField,
    minVal,
    maxVal,
    upCount,
    downCount,
    flatCount,
  };
}
