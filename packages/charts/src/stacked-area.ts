import { parseNumericOrNull } from './scales.js';
import type { ChartDatum, ChartSeries } from './types.js';

export interface StackedAreaBandPoint {
  index: number;
  rawValue: number;
  plottedValue: number;
  y0: number;
  y1: number;
  share: number;
  monthTotal: number;
  isZeroTotal: boolean;
}

export interface StackedAreaSeriesBand {
  series: ChartSeries;
  points: StackedAreaBandPoint[];
}

export interface StackedAreaResult {
  bands: StackedAreaSeriesBand[];
  monthTotals: number[];
  zeroTotalIndices: number[];
  minY: number;
  maxY: number;
}

export function computeStackedAreaSeries(
  data: readonly ChartDatum[],
  seriesList: readonly ChartSeries[],
  normalized: boolean
): StackedAreaResult {
  const bands: StackedAreaSeriesBand[] = seriesList.map((series) => ({
    series,
    points: [],
  }));
  const monthTotals: number[] = [];
  const zeroTotalIndices: number[] = [];

  let minY = normalized ? 0 : 0;
  let maxY = normalized ? 0 : 0;
  let hasAnyPos = false;
  let hasAnyNeg = false;

  data.forEach((row, index) => {
    const rawValues = seriesList.map((s) => parseNumericOrNull(row[s.key]) ?? 0);
    let posTotal = 0;
    let absTotal = 0;
    let netTotal = 0;
    for (const v of rawValues) {
      netTotal += v;
      absTotal += Math.abs(v);
      if (v > 0) posTotal += v;
    }

    const isZeroTotal = absTotal === 0;
    if (isZeroTotal) {
      zeroTotalIndices.push(index);
    }
    monthTotals.push(netTotal);

    if (isZeroTotal) {
      seriesList.forEach((_, sIdx) => {
        bands[sIdx]!.points.push({
          index,
          rawValue: 0,
          plottedValue: 0,
          y0: 0,
          y1: 0,
          share: 0,
          monthTotal: 0,
          isZeroTotal: true,
        });
      });
      return;
    }

    let posAccum = 0;
    let negAccum = 0;

    let lastPosSeriesIdx = -1;
    if (normalized) {
      for (let sIdx = 0; sIdx < rawValues.length; sIdx++) {
        if (rawValues[sIdx]! > 0) lastPosSeriesIdx = sIdx;
      }
    }

    seriesList.forEach((_, sIdx) => {
      const raw = rawValues[sIdx]!;
      const share = raw / absTotal;
      const plotted = normalized ? share : raw;

      let y0: number;
      let y1: number;
      if (plotted >= 0) {
        hasAnyPos = true;
        y0 = posAccum;
        y1 = posAccum + plotted;
        if (normalized && sIdx === lastPosSeriesIdx && Math.abs(y1 - 1) < 1e-9) {
          y1 = 1;
        }
        posAccum = y1;
      } else {
        hasAnyNeg = true;
        y0 = negAccum;
        y1 = negAccum + plotted;
        negAccum = y1;
      }

      if (y1 > maxY) maxY = y1;
      if (y0 > maxY) maxY = y0;
      if (y1 < minY) minY = y1;
      if (y0 < minY) minY = y0;

      bands[sIdx]!.points.push({
        index,
        rawValue: raw,
        plottedValue: plotted,
        y0,
        y1,
        share,
        monthTotal: netTotal,
        isZeroTotal: false,
      });
    });
  });

  if (normalized) {
    minY = hasAnyNeg ? -1 : 0;
    maxY = hasAnyPos || !hasAnyNeg ? 1 : 0;
  }

  return {
    bands,
    monthTotals,
    zeroTotalIndices,
    minY,
    maxY,
  };
}
