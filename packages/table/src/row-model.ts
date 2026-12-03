import type { TableColumn, TableOptions, TableRow, TableSort } from './types.js';

export type DisplayRow =
  | {
      kind: 'group';
      groupKey: string;
      label: string;
      count: number;
      subtotals: Record<string, number>;
      collapsed: boolean;
    }
  | {
      kind: 'data';
      row: TableRow;
      dataIndex: number;
    };

export function formatColumnLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function compareCells(a: unknown, b: unknown): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

export function resolveTableColumns(options: TableOptions): TableColumn[] {
  if (options.columns && options.columns.length > 0) {
    return options.columns.map((col) => ({
      ...col,
      label: col.label ?? formatColumnLabel(col.key),
      width: col.width ?? 140,
      sortable: col.sortable ?? true,
    }));
  }
  const first = options.rows[0];
  if (!first) return [];
  return Object.keys(first).map((key) => ({
    key,
    label: formatColumnLabel(key),
    width: 140,
    sortable: true,
    align: typeof first[key] === 'number' ? 'right' : 'left',
  }));
}

export function getTableRowKey(
  options: TableOptions,
  row: TableRow,
  fallbackIndex: number
): string {
  const keyField = options.rowKey ?? 'id';
  const raw = row[keyField];
  if (raw !== null && raw !== undefined && raw !== '') {
    return String(raw);
  }
  return `__row_${fallbackIndex}`;
}

export function computePinnedLeftOffsets(
  cols: TableColumn[],
  selectColWidth: number,
  getColumnWidth: (col: TableColumn) => number
): Map<string, number> {
  const offsets = new Map<string, number>();
  let left = selectColWidth;
  for (const col of cols) {
    if (col.pinned === 'left') {
      offsets.set(col.key, left);
      left += getColumnWidth(col);
    }
  }
  return offsets;
}

export function processTableRows(
  allRows: TableRow[],
  columns: TableColumn[],
  searchQuery: string,
  columnFilterValues: Map<string, string>,
  sorts: TableSort[]
): { processedRows: TableRow[]; columnMaxValues: Map<string, number> } {
  let rows = allRows;

  if (searchQuery !== '') {
    const q = searchQuery;
    rows = rows.filter((row) =>
      columns.some((col) => {
        const val = row[col.key];
        return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
      })
    );
  }

  if (columnFilterValues.size > 0) {
    for (const [colKey, query] of columnFilterValues.entries()) {
      if (!query) continue;
      rows = rows.filter((row) => {
        const val = row[colKey];
        return val !== null && val !== undefined && String(val).toLowerCase().includes(query);
      });
    }
  }

  if (sorts.length > 0) {
    rows = [...rows].sort((a, b) => {
      for (const s of sorts) {
        const cmp = compareCells(a[s.key], b[s.key]);
        if (cmp !== 0) {
          return s.direction === 'desc' ? -cmp : cmp;
        }
      }
      return 0;
    });
  }

  const columnMaxValues = new Map<string, number>();
  for (const col of columns) {
    if (!col.dataBar) continue;
    const customMax = typeof col.dataBar === 'object' ? col.dataBar.max : undefined;
    if (customMax !== undefined && customMax > 0) {
      columnMaxValues.set(col.key, customMax);
      continue;
    }
    let maxVal = 0;
    for (const r of rows) {
      const v = r[col.key];
      if (typeof v === 'number' && Number.isFinite(v) && v > maxVal) {
        maxVal = v;
      }
    }
    if (maxVal > 0) columnMaxValues.set(col.key, maxVal);
  }

  return { processedRows: rows, columnMaxValues };
}

export function buildDisplayRows(
  processedRows: TableRow[],
  columns: TableColumn[],
  groupBy: string | undefined,
  collapsedGroups: ReadonlySet<string>
): DisplayRow[] {
  if (!groupBy) {
    return processedRows.map((row, dataIndex) => ({
      kind: 'data',
      row,
      dataIndex,
    }));
  }

  const groups = new Map<string, { label: string; rows: TableRow[] }>();
  for (const row of processedRows) {
    const raw = row[groupBy];
    const label = raw === null || raw === undefined || raw === '' ? '(Empty)' : String(raw);
    let bucket = groups.get(label);
    if (!bucket) {
      bucket = { label, rows: [] };
      groups.set(label, bucket);
    }
    bucket.rows.push(row);
  }

  const result: DisplayRow[] = [];
  for (const [groupKey, bucket] of groups.entries()) {
    const subtotals: Record<string, number> = {};
    for (const col of columns) {
      if (col.key === groupBy) continue;
      let sum = 0;
      let hasNumber = false;
      for (const r of bucket.rows) {
        const val = r[col.key];
        if (typeof val === 'number' && Number.isFinite(val)) {
          sum += val;
          hasNumber = true;
        }
      }
      if (hasNumber) {
        subtotals[col.key] = sum;
      }
    }

    const collapsed = collapsedGroups.has(groupKey);
    result.push({
      kind: 'group',
      groupKey,
      label: bucket.label,
      count: bucket.rows.length,
      subtotals,
      collapsed,
    });

    if (!collapsed) {
      bucket.rows.forEach((row, idx) => {
        result.push({ kind: 'data', row, dataIndex: idx });
      });
    }
  }

  return result;
}
