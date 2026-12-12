import { parseNumericOrNull } from './scales.js';
import type {
  ChartDatum,
  ChartDivergingBarOptions,
  ChartSeries,
  ChartType,
} from './types.js';

export type HorizontalBarMode = 'grouped' | 'stacked' | 'normalized' | 'diverging';

export interface HorizontalBarSegment {
  rowIndex: number;
  seriesIndex: number;
  seriesKey: string;
  seriesLabel: string;
  category: unknown;
  datum: ChartDatum;
  rawValue: number;
  signedValue: number;
  x0: number;
  x1: number;
  share: number;
  rowTotal: number;
  isZeroTotal: boolean;
}

export interface HorizontalBarLayoutResult {
  mode: HorizontalBarMode;
  segments: HorizontalBarSegment[];
  minVal: number;
  maxVal: number;
  maxCategoryLength: number;
  zeroTotalRowIndices: number[];
  hasLeftRightMapping: boolean;
}

/** Resolves horizontal bar layout mode from ChartType. */
export function resolveHorizontalBarMode(type: ChartType): HorizontalBarMode {
  switch (type) {
    case 'horizontalStackedBar':
      return 'stacked';
    case 'horizontalNormalizedStackedBar':
      return 'normalized';
    case 'divergingBar':
      return 'diverging';
    default:
      return 'grouped';
  }
}

/**
 * Computes zero-DOM horizontal bar geometry for grouped, stacked, 100% normalized,
 * and diverging (tornado) bar layouts.
 */
export function computeHorizontalBarLayout(
  data: readonly ChartDatum[],
  seriesList: readonly ChartSeries[],
  xField: string,
  mode: HorizontalBarMode,
  divergingOpts?: ChartDivergingBarOptions
): HorizontalBarLayoutResult {
  const leftSet = new Set(divergingOpts?.leftSeries ?? []);
  const rightSet = new Set(divergingOpts?.rightSeries ?? []);
  const hasLeftRightMapping = mode === 'diverging' && (leftSet.size > 0 || rightSet.size > 0);

  const segments: HorizontalBarSegment[] = [];
  const zeroTotalRowIndices: number[] = [];
  let minVal = 0;
  let maxVal = 0;
  let maxCategoryLength = 3;

  data.forEach((row, rowIndex) => {
    const category = xField ? row[xField] : rowIndex;
    const catStr = String(category ?? '');
    if (catStr.length > maxCategoryLength) {
      maxCategoryLength = catStr.length;
    }

    const rowValues: number[] = seriesList.map((s) => {
      const parsed = parseNumericOrNull(row[s.key]);
      return parsed ?? 0;
    });

    if (mode === 'grouped') {
      seriesList.forEach((series, seriesIndex) => {
        const val = rowValues[seriesIndex]!;
        if (val < minVal) minVal = val;
        if (val > maxVal) maxVal = val;
        segments.push({
          rowIndex,
          seriesIndex,
          seriesKey: series.key,
          seriesLabel: series.label ?? series.key,
          category,
          datum: row,
          rawValue: val,
          signedValue: val,
          x0: 0,
          x1: val,
          share: 0,
          rowTotal: val,
          isZeroTotal: val === 0,
        });
      });
      return;
    }

    if (mode === 'normalized') {
      const absTotal = rowValues.reduce((sum, v) => sum + Math.abs(v), 0);
      const isZeroTotal = absTotal <= 0;
      if (isZeroTotal) {
        zeroTotalRowIndices.push(rowIndex);
      }
      let posAcc = 0;
      let negAcc = 0;
      seriesList.forEach((series, seriesIndex) => {
        const raw = rowValues[seriesIndex]!;
        const share = isZeroTotal ? 0 : raw / absTotal;
        const pct = share * 100;
        let x0: number;
        let x1: number;
        if (pct >= 0) {
          x0 = posAcc;
          posAcc += pct;
          x1 = posAcc;
        } else {
          x0 = negAcc;
          negAcc += pct;
          x1 = negAcc;
        }
        if (x0 < minVal) minVal = x0;
        if (x1 < minVal) minVal = x1;
        if (x0 > maxVal) maxVal = x0;
        if (x1 > maxVal) maxVal = x1;
        segments.push({
          rowIndex,
          seriesIndex,
          seriesKey: series.key,
          seriesLabel: series.label ?? series.key,
          category,
          datum: row,
          rawValue: raw,
          signedValue: raw,
          x0,
          x1,
          share,
          rowTotal: absTotal,
          isZeroTotal,
        });
      });
      return;
    }

    // Stacked or diverging mode: accumulate positive values rightward and negative values leftward from 0.
    const signedValues = rowValues.map((raw, idx) => {
      const key = seriesList[idx]!.key;
      if (mode === 'diverging') {
        if (leftSet.has(key)) return -Math.abs(raw);
        if (rightSet.has(key)) return Math.abs(raw);
      }
      return raw;
    });
    const absTotal = signedValues.reduce((sum, v) => sum + Math.abs(v), 0);
    let posAcc = 0;
    let negAcc = 0;

    seriesList.forEach((series, seriesIndex) => {
      const raw = rowValues[seriesIndex]!;
      const signed = signedValues[seriesIndex]!;
      let x0: number;
      let x1: number;
      if (signed >= 0) {
        x0 = posAcc;
        posAcc += signed;
        x1 = posAcc;
      } else {
        x0 = negAcc;
        negAcc += signed;
        x1 = negAcc;
      }
      if (x0 < minVal) minVal = x0;
      if (x1 < minVal) minVal = x1;
      if (x0 > maxVal) maxVal = x0;
      if (x1 > maxVal) maxVal = x1;
      segments.push({
        rowIndex,
        seriesIndex,
        seriesKey: series.key,
        seriesLabel: series.label ?? series.key,
        category,
        datum: row,
        rawValue: raw,
        signedValue: signed,
        x0,
        x1,
        share: absTotal > 0 ? Math.abs(signed) / absTotal : 0,
        rowTotal: absTotal,
        isZeroTotal: absTotal === 0,
      });
    });
  });

  if (mode === 'diverging' && divergingOpts?.symmetricAxis !== false) {
    const absMax = Math.max(Math.abs(minVal), Math.abs(maxVal));
    minVal = -absMax;
    maxVal = absMax;
  }

  return {
    mode,
    segments,
    minVal,
    maxVal,
    maxCategoryLength,
    zeroTotalRowIndices,
    hasLeftRightMapping,
  };
}
