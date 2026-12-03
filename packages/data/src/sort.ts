import { isDateLike } from './schema.js';
import type { DatasetRow, SortSpec } from './types.js';

function compareValues(a: unknown, b: unknown): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;

  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }

  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b);
  }

  if (isDateLike(a) && isDateLike(b)) {
    const ta = a instanceof Date ? a.getTime() : Date.parse(String(a));
    const tb = b instanceof Date ? b.getTime() : Date.parse(String(b));
    return ta - tb;
  }

  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

export function sortRows(rows: DatasetRow[], specs: SortSpec[] = []): DatasetRow[] {
  if (specs.length === 0 || rows.length <= 1) return [...rows];

  return [...rows].sort((rowA, rowB) => {
    for (const spec of specs) {
      const a = rowA[spec.field];
      const b = rowB[spec.field];
      const aNull = a === null || a === undefined;
      const bNull = b === null || b === undefined;
      if (aNull && bNull) continue;
      if (aNull) return 1;
      if (bNull) return -1;

      const cmp = compareValues(a, b);
      if (cmp !== 0) {
        return spec.direction === 'desc' ? -cmp : cmp;
      }
    }
    return 0;
  });
}
