import type { ChartSeries } from './types.js';

export function buildSeriesColorMap(
  allSeries: ChartSeries[],
  palette: string[]
): Map<string, string> {
  const map = new Map<string, string>();
  allSeries.forEach((series, idx) => {
    map.set(series.key, series.color ?? palette[idx % palette.length]!);
  });
  return map;
}

export function reconcileHiddenSeries(
  allSeries: ChartSeries[],
  hiddenSeries: ReadonlySet<string>
): Set<string> {
  if (allSeries.length <= 1 || hiddenSeries.size === 0) {
    return new Set<string>();
  }

  const validKeys = new Set(allSeries.map((series) => series.key));
  const next = new Set<string>();
  for (const key of hiddenSeries) {
    if (validKeys.has(key)) {
      next.add(key);
    }
  }

  // Ensure at least one current series remains visible.
  if (next.size >= validKeys.size) {
    return new Set<string>();
  }

  return next;
}

export function toggleHiddenSeries(
  allSeries: ChartSeries[],
  hiddenSeries: ReadonlySet<string>,
  key: string
): Set<string> {
  const next = reconcileHiddenSeries(allSeries, hiddenSeries);
  if (allSeries.length <= 1) {
    return next;
  }

  const validKeys = new Set(allSeries.map((series) => series.key));
  if (!validKeys.has(key)) {
    return next;
  }

  if (next.has(key)) {
    next.delete(key);
  } else if (validKeys.size - next.size > 1) {
    next.add(key);
  }

  return next;
}

export function getVisibleSeries(
  allSeries: ChartSeries[],
  hiddenSeries: ReadonlySet<string>
): ChartSeries[] {
  if (allSeries.length <= 1) {
    return allSeries;
  }
  const visible = allSeries.filter((series) => !hiddenSeries.has(series.key));
  return visible.length > 0 ? visible : allSeries;
}
