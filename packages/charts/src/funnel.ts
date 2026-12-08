import { parseNumericOrNull } from './scales.js';
import type { ChartDatum, ChartFunnelOptions } from './types.js';

export interface FunnelStage {
  stage: string;
  index: number;
  count: number;
  widthRatio: number;
  conversionFromFirst: number | null;
  conversionFromPrev: number | null;
  dropOffCount: number | null;
  dropOffRate: number | null;
  datum: ChartDatum;
  records: ChartDatum[];
}

interface StageBucket {
  count: number;
  datum: ChartDatum | null;
  records: ChartDatum[];
}

function isRecordObject(value: unknown): value is ChartDatum {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function formatFunnelPercent(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return 'N/A';
  const pct = rate * 100;
  if (Math.abs(pct) < 1e-6) return '0%';
  if (Math.abs(pct - 100) < 1e-6) return '100%';
  return `${pct.toFixed(1)}%`;
}

export function computeFunnelStages(
  data: readonly ChartDatum[],
  xField: string,
  yField?: string,
  options?: ChartFunnelOptions
): FunnelStage[] {
  if (!xField) return [];

  const buckets = new Map<string, StageBucket>();
  const seenOrder: string[] = [];
  const recordsField = options?.recordsField;

  for (const row of data) {
    const rawStage = row[xField];
    if (rawStage === undefined || rawStage === null || String(rawStage).trim() === '') {
      continue;
    }
    const stageName = String(rawStage);
    let bucket = buckets.get(stageName);
    if (!bucket) {
      bucket = { count: 0, datum: null, records: [] };
      buckets.set(stageName, bucket);
      seenOrder.push(stageName);
    }

    const numericVal = yField ? parseNumericOrNull(row[yField]) : null;
    if (yField && numericVal !== null) {
      const safeCount = Math.max(0, numericVal);
      bucket.count += safeCount;
      if (!bucket.datum) bucket.datum = row;
      if (recordsField && Array.isArray(row[recordsField])) {
        for (const entry of row[recordsField] as unknown[]) {
          if (isRecordObject(entry)) {
            bucket.records.push(entry);
          }
        }
      } else if (safeCount > 0) {
        bucket.records.push(row);
      }
    } else {
      bucket.count += 1;
      if (!bucket.datum) bucket.datum = row;
      if (recordsField && Array.isArray(row[recordsField])) {
        for (const entry of row[recordsField] as unknown[]) {
          if (isRecordObject(entry)) {
            bucket.records.push(entry);
          }
        }
      } else {
        bucket.records.push(row);
      }
    }
  }

  const orderedNames: string[] = [];
  const seenInFinal = new Set<string>();
  if (options?.stageOrder && options.stageOrder.length > 0) {
    for (const name of options.stageOrder) {
      if (!seenInFinal.has(name)) {
        seenInFinal.add(name);
        orderedNames.push(name);
      }
    }
  }
  for (const name of seenOrder) {
    if (!seenInFinal.has(name)) {
      seenInFinal.add(name);
      orderedNames.push(name);
    }
  }

  if (orderedNames.length === 0) return [];

  const rawCounts = orderedNames.map((name) => buckets.get(name)?.count ?? 0);
  const firstCount = rawCounts[0] ?? 0;
  const maxCount = Math.max(...rawCounts, 0);

  return orderedNames.map((stageName, index) => {
    const bucket = buckets.get(stageName);
    const count = bucket?.count ?? 0;
    const widthRatio = maxCount > 0 ? Math.max(0, Math.min(1, count / maxCount)) : 0;
    const conversionFromFirst = firstCount > 0 ? count / firstCount : null;

    let conversionFromPrev: number | null = null;
    let dropOffCount: number | null = null;
    let dropOffRate: number | null = null;

    if (index > 0) {
      const prevCount = rawCounts[index - 1] ?? 0;
      dropOffCount = prevCount - count;
      if (prevCount > 0) {
        conversionFromPrev = count / prevCount;
        dropOffRate = (prevCount - count) / prevCount;
      }
    }

    const datum: ChartDatum = bucket?.datum ?? {
      [xField]: stageName,
      ...(yField ? { [yField]: 0 } : {}),
    };

    return {
      stage: stageName,
      index,
      count,
      widthRatio,
      conversionFromFirst,
      conversionFromPrev,
      dropOffCount,
      dropOffRate,
      datum,
      records: bucket?.records.slice() ?? [],
    };
  });
}
