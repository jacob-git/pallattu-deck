import type { DatasetRow, SortSpec, WindowFieldSpec } from './types.js';

function toNumeric(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

function sortIndices(
  rows: DatasetRow[],
  indices: number[],
  orderBy: SortSpec[]
): number[] {
  if (orderBy.length === 0) return indices;
  return [...indices].sort((ia, ib) => {
    const ra = rows[ia]!;
    const rb = rows[ib]!;
    for (const spec of orderBy) {
      const cmp = compareValues(ra[spec.field], rb[spec.field]);
      if (cmp !== 0) {
        return spec.direction === 'asc' ? cmp : -cmp;
      }
    }
    return ia - ib;
  });
}

function buildPartitionKey(row: DatasetRow, partitionBy: string[]): string {
  if (partitionBy.length === 0) return '__all__';
  return partitionBy
    .map((field) => {
      const v = row[field];
      if (v === null || v === undefined) return '\u0000';
      if (v instanceof Date) return `d:${v.getTime()}`;
      return `${typeof v}:${String(v)}`;
    })
    .join('\u001f');
}

/**
 * Evaluates prior-period and window calculations (`lag`, `lead`, `diff`, `pctChange`,
 * `rollingAvg`, `rollingSum`, `runningSum`, `rank`, `denseRank`, `shareOfTotal`)
 * over aggregated or raw rows without mutating caller row objects.
 *
 * Missing comparison periods and zero denominators evaluate cleanly to `null`.
 */
export function applyWindowFields(
  rows: DatasetRow[],
  windowFields?: WindowFieldSpec[],
  fallbackOrderBy?: SortSpec[]
): DatasetRow[] {
  if (!windowFields || windowFields.length === 0 || rows.length === 0) {
    return rows;
  }

  const output: DatasetRow[] = rows.map((row) => ({ ...row }));

  for (const spec of windowFields) {
    if (!spec.as || spec.as.trim() === '') {
      throw new Error('Window field must define a non-empty "as" name.');
    }

    const partitionBy = spec.partitionBy ?? [];
    const orderBy =
      spec.orderBy && spec.orderBy.length > 0
        ? spec.orderBy
        : fallbackOrderBy && fallbackOrderBy.length > 0
          ? fallbackOrderBy
          : [];
    const stepOffset = Math.max(1, Math.floor(spec.offset ?? 1));
    const frameSize = Math.max(1, Math.floor(spec.frameSize ?? 3));

    const partitions = new Map<string, number[]>();
    for (let i = 0; i < output.length; i++) {
      const key = buildPartitionKey(output[i]!, partitionBy);
      const bucket = partitions.get(key);
      if (bucket) {
        bucket.push(i);
      } else {
        partitions.set(key, [i]);
      }
    }

    for (const rawIndices of partitions.values()) {
      const ordered = sortIndices(output, rawIndices, orderBy);
      const values = ordered.map((idx) => toNumeric(output[idx]![spec.field]));

      if (spec.op === 'shareOfTotal') {
        let total = 0;
        let hasValid = false;
        for (const v of values) {
          if (v !== null) {
            total += v;
            hasValid = true;
          }
        }
        for (let pos = 0; pos < ordered.length; pos++) {
          const val = values[pos]!;
          output[ordered[pos]!]![spec.as] =
            !hasValid || total === 0 || val === null ? null : val / total;
        }
        continue;
      }

      if (spec.op === 'rank' || spec.op === 'denseRank') {
        let dense = 0;
        let lastKey: unknown = Symbol('init');
        for (let pos = 0; pos < ordered.length; pos++) {
          const rawVal = output[ordered[pos]!]![spec.field];
          if (rawVal === null || rawVal === undefined) {
            output[ordered[pos]!]![spec.as] = null;
            continue;
          }
          const isTie = pos > 0 && compareValues(rawVal, lastKey) === 0;
          if (!isTie) {
            dense += 1;
            lastKey = rawVal;
          }
          output[ordered[pos]!]![spec.as] =
            spec.op === 'rank'
              ? isTie
                ? output[ordered[pos - 1]!]![spec.as]
                : pos + 1
              : dense;
        }
        continue;
      }

      let running = 0;
      let hasRunning = false;

      for (let pos = 0; pos < ordered.length; pos++) {
        const idx = ordered[pos]!;
        const current = values[pos]!;

        if (spec.op === 'lag') {
          const refPos = pos - stepOffset;
          output[idx]![spec.as] = refPos >= 0 ? output[ordered[refPos]!]![spec.field] ?? null : null;
        } else if (spec.op === 'lead') {
          const refPos = pos + stepOffset;
          output[idx]![spec.as] =
            refPos < ordered.length ? output[ordered[refPos]!]![spec.field] ?? null : null;
        } else if (spec.op === 'diff') {
          const refPos = pos - stepOffset;
          const prior = refPos >= 0 ? values[refPos]! : null;
          output[idx]![spec.as] =
            current !== null && prior !== null ? current - prior : null;
        } else if (spec.op === 'pctChange') {
          const refPos = pos - stepOffset;
          const prior = refPos >= 0 ? values[refPos]! : null;
          output[idx]![spec.as] =
            current !== null && prior !== null && prior !== 0
              ? (current - prior) / prior
              : null;
        } else if (spec.op === 'rollingAvg' || spec.op === 'rollingSum') {
          const start = Math.max(0, pos - frameSize + 1);
          let sum = 0;
          let count = 0;
          for (let j = start; j <= pos; j++) {
            const v = values[j]!;
            if (v !== null) {
              sum += v;
              count += 1;
            }
          }
          output[idx]![spec.as] =
            count === 0 ? null : spec.op === 'rollingSum' ? sum : sum / count;
        } else if (spec.op === 'runningSum') {
          if (current !== null) {
            running += current;
            hasRunning = true;
          }
          output[idx]![spec.as] = hasRunning ? running : null;
        }
      }
    }
  }

  return output;
}
