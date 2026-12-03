import type { DatasetRow } from './types.js';

export interface PivotResult {
  rows: DatasetRow[];
  seriesKeys: string[];
}

export function pivotRows(
  rows: DatasetRow[],
  xField: string,
  seriesField: string,
  valueField: string
): PivotResult {
  const seriesOrder: string[] = [];
  const seriesSet = new Set<string>();
  const rowMap = new Map<string, DatasetRow>();

  for (const row of rows) {
    const xRaw = row[xField];
    const xKey = String(xRaw ?? '');
    const seriesKey = String(row[seriesField] ?? 'Other');
    const numVal = typeof row[valueField] === 'number' ? (row[valueField] as number) : Number(row[valueField] ?? 0);

    if (!seriesSet.has(seriesKey)) {
      seriesSet.add(seriesKey);
      seriesOrder.push(seriesKey);
    }

    let bucket = rowMap.get(xKey);
    if (!bucket) {
      bucket = { [xField]: xRaw };
      rowMap.set(xKey, bucket);
    }

    const prev = typeof bucket[seriesKey] === 'number' ? (bucket[seriesKey] as number) : 0;
    bucket[seriesKey] = prev + (Number.isFinite(numVal) ? numVal : 0);
  }

  const pivoted = [...rowMap.values()].map((bucket) => {
    for (const key of seriesOrder) {
      if (!(key in bucket)) {
        bucket[key] = 0;
      }
    }
    return bucket;
  });

  return {
    rows: pivoted,
    seriesKeys: seriesOrder,
  };
}
