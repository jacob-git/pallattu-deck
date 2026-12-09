import { withTableLocale } from './format.js';
import { defaultTableMessages } from './messages.js';
import type {
  TableAggFunc,
  TableColumn,
  TableColumnFilter,
  TableFilterExpression,
  TableOptions,
  TableRow,
  TableSort,
  TableTreeDataOptions,
} from './types.js';

export type DisplayRow =
  | {
      kind: 'group';
      groupKey: string;
      groupField?: string;
      groupValue?: unknown;
      label: string;
      depth: number;
      count: number;
      subtotals: Record<string, number>;
      collapsed: boolean;
      rows?: TableRow[];
    }
  | {
      kind: 'data';
      row: TableRow;
      dataIndex: number;
      treeDepth?: number;
      hasChildren?: boolean;
      treeExpanded?: boolean;
    }
  | {
      kind: 'detail';
      row: TableRow;
      rowKey: string;
      dataIndex: number;
    }
  | {
      kind: 'loading';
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
      valueFormat: withTableLocale(col.valueFormat, options.locale),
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
  if (typeof options.rowKey === 'function') {
    return options.rowKey(row, fallbackIndex);
  }
  const keyField = options.rowKey ?? 'id';
  const raw = row[keyField];
  if (raw !== null && raw !== undefined && raw !== '') {
    return String(raw);
  }
  return `__row_${fallbackIndex}`;
}

export function clampColumnWidth(col: TableColumn, width: number): number {
  const minW = col.minWidth ?? 60;
  const maxW = col.maxWidth ?? Number.POSITIVE_INFINITY;
  return Math.min(maxW, Math.max(minW, width));
}

export function computePinnedOffsets(
  cols: TableColumn[],
  pinnedColumns: ReadonlyMap<string, 'left' | 'right'>,
  selectColWidth: number,
  getColumnWidth: (col: TableColumn) => number
): { leftOffsets: Map<string, number>; rightOffsets: Map<string, number> } {
  const leftOffsets = new Map<string, number>();
  let left = selectColWidth;
  for (const col of cols) {
    if (pinnedColumns.get(col.key) === 'left') {
      leftOffsets.set(col.key, left);
      left += getColumnWidth(col);
    }
  }

  const rightOffsets = new Map<string, number>();
  let right = 0;
  for (let i = cols.length - 1; i >= 0; i--) {
    const col = cols[i]!;
    if (pinnedColumns.get(col.key) === 'right') {
      rightOffsets.set(col.key, right);
      right += getColumnWidth(col);
    }
  }

  return { leftOffsets, rightOffsets };
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toTimestamp(val: unknown): number | null {
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const t = Date.parse(val);
    return Number.isFinite(t) ? t : null;
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return null;
}

export function matchesColumnFilter(cellValue: unknown, filter: TableColumnFilter): boolean {
  if (typeof filter === 'string') {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return cellValue !== null && cellValue !== undefined && String(cellValue).toLowerCase().includes(q);
  }

  if (filter.type === 'and') {
    return filter.conditions.every((cond) => matchesColumnFilter(cellValue, cond));
  }
  if (filter.type === 'or') {
    return filter.conditions.length === 0 || filter.conditions.some((cond) => matchesColumnFilter(cellValue, cond));
  }

  if (filter.type === 'set') {
    if (filter.values.length === 0) return true;
    return filter.values.some((v) => v === cellValue || String(v) === String(cellValue));
  }

  if (filter.type === 'text') {
    const q = filter.value.trim().toLowerCase();
    if (!q) return true;
    if (cellValue === null || cellValue === undefined) return false;
    const text = String(cellValue).toLowerCase();
    switch (filter.operator) {
      case 'eq':
        return text === q;
      case 'startsWith':
        return text.startsWith(q);
      case 'endsWith':
        return text.endsWith(q);
      case 'contains':
      default:
        return text.includes(q);
    }
  }

  if (filter.type === 'number') {
    const num = toFiniteNumber(cellValue);
    if (num === null) return false;
    if (filter.operator === 'between') {
      if (!Array.isArray(filter.value)) return true;
      const [min, max] = filter.value;
      if (min !== null && num < min) return false;
      if (max !== null && num > max) return false;
      return true;
    }
    if (typeof filter.value !== 'number' || !Number.isFinite(filter.value)) return true;
    switch (filter.operator) {
      case 'eq':
        return num === filter.value;
      case 'gt':
        return num > filter.value;
      case 'gte':
        return num >= filter.value;
      case 'lt':
        return num < filter.value;
      case 'lte':
        return num <= filter.value;
      default:
        return true;
    }
  }

  if (filter.type === 'date') {
    const ts = toTimestamp(cellValue);
    if (ts === null) return false;
    if (filter.operator === 'between') {
      if (!Array.isArray(filter.value)) return true;
      const [from, to] = filter.value;
      const fromTs = from ? toTimestamp(from) : null;
      const toTs = to ? toTimestamp(to) : null;
      if (fromTs !== null && ts < fromTs) return false;
      if (toTs !== null && ts > toTs) return false;
      return true;
    }
    if (typeof filter.value !== 'string') return true;
    const targetTs = toTimestamp(filter.value);
    if (targetTs === null) return true;
    switch (filter.operator) {
      case 'eq':
        return ts === targetTs;
      case 'after':
        return ts >= targetTs;
      case 'before':
        return ts <= targetTs;
      default:
        return true;
    }
  }

  return true;
}

export function getTableCellValue(row: TableRow, col: TableColumn): unknown {
  if (typeof col.valueGetter === 'function') {
    return col.valueGetter(row, col);
  }
  return row[col.key];
}

/** Compile once per query so derived column lookups are shared across rows. */
export function compileTableFilter(expression: TableFilterExpression, columns: TableColumn[]): (row: TableRow) => boolean {
  const fields = new Map(columns.map(column => [column.key, column]));
  function compile(node: TableFilterExpression): (row: TableRow) => boolean {
    if ('join' in node) {
      const children = node.conditions.map(compile);
      return node.join === 'and'
        ? row => children.every(test => test(row))
        : row => children.some(test => test(row));
    }
    const column = fields.get(node.field);
    if (!column) return () => false;
    const filter: TableColumnFilter = typeof node.value === 'string'
      ? { type: 'text', operator: node.operator === 'contains' ? 'contains' : 'eq', value: node.value }
      : { type: 'number', operator: node.operator as 'eq' | 'gt' | 'lt', value: node.value };
    return row => matchesColumnFilter(getTableCellValue(row, column), filter);
  }
  return compile(expression);
}

export function processTableRows(
  allRows: TableRow[],
  columns: TableColumn[],
  searchQuery: string,
  columnFilterValues: Map<string, TableColumnFilter>,
  sorts: TableSort[],
  expression?: TableFilterExpression | null
): { processedRows: TableRow[]; columnMaxValues: Map<string, number> } {
  const colByKey = new Map(columns.map((c) => [c.key, c]));
  const getVal = (row: TableRow, key: string): unknown => {
    const col = colByKey.get(key);
    return col ? getTableCellValue(row, col) : row[key];
  };

  let rows = expression ? allRows.filter(compileTableFilter(expression, columns)) : allRows;

  if (searchQuery !== '') {
    const q = searchQuery;
    rows = rows.filter((row) =>
      columns.some((col) => {
        const val = getTableCellValue(row, col);
        return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
      })
    );
  }

  if (columnFilterValues.size > 0) {
    for (const [colKey, filter] of columnFilterValues.entries()) {
      rows = rows.filter((row) => matchesColumnFilter(getVal(row, colKey), filter));
    }
  }

  if (sorts.length > 0) {
    rows = [...rows].sort((a, b) => {
      for (const s of sorts) {
        const av = getVal(a, s.key);
        const bv = getVal(b, s.key);
        const aNull = av === null || av === undefined;
        const bNull = bv === null || bv === undefined;
        if (aNull && bNull) continue;
        if (aNull) return 1;
        if (bNull) return -1;
        const comparator = colByKey.get(s.key)?.comparator;
        const cmp = comparator ? comparator(av, bv, a, b) : compareCells(av, bv);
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
      const v = getTableCellValue(r, col);
      if (typeof v === 'number' && Number.isFinite(v) && v > maxVal) {
        maxVal = v;
      }
    }
    if (maxVal > 0) columnMaxValues.set(col.key, maxVal);
  }

  return { processedRows: rows, columnMaxValues };
}

export function computeColumnAggregation(
  rows: TableRow[],
  key: string,
  aggFunc: TableAggFunc = 'sum',
  column?: TableColumn
): number | null {
  const col: TableColumn = column ?? { key };
  const extract = (r: TableRow): unknown => getTableCellValue(r, col);

  if (typeof aggFunc === 'function') {
    const values = rows.map(extract);
    const result = aggFunc(rows, col, values);
    return typeof result === 'number' && Number.isFinite(result) ? result : null;
  }

  if (aggFunc === 'count') return rows.length;

  if (aggFunc === 'countDistinct') {
    const seen = new Set<string>();
    for (const r of rows) {
      const val = extract(r);
      if (val === null || val === undefined || val === '') continue;
      const token =
        val instanceof Date ? `d:${val.getTime()}` : `${typeof val}:${String(val)}`;
      seen.add(token);
    }
    return seen.size;
  }

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (const r of rows) {
    const val = extract(r);
    if (typeof val === 'number' && Number.isFinite(val)) {
      sum += val;
      if (val < min) min = val;
      if (val > max) max = val;
      count += 1;
    }
  }
  if (count === 0) return null;
  if (aggFunc === 'avg') return sum / count;
  if (aggFunc === 'min') return min;
  if (aggFunc === 'max') return max;
  return sum;
}

export function computeColumnTotals(
  rows: TableRow[],
  columns: TableColumn[],
  skipKeys: ReadonlySet<string> = new Set()
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const col of columns) {
    if (skipKeys.has(col.key)) continue;
    const agg = computeColumnAggregation(rows, col.key, col.aggFunc ?? 'sum', col);
    if (agg !== null) {
      totals[col.key] = agg;
    }
  }
  return totals;
}

export interface BuildDisplayRowsExtra {
  emptyGroupLabel?: string;
  treeData?: TableTreeDataOptions;
  expandedDetailKeys?: ReadonlySet<string>;
  getRowKey?: (row: TableRow, fallbackIndex: number) => string;
}

export function buildDisplayRows(
  processedRows: TableRow[],
  columns: TableColumn[],
  groupBy: string | string[] | undefined,
  collapsedGroups: ReadonlySet<string>,
  sourceIndexMap?: ReadonlyMap<TableRow, number>,
  extra?: BuildDisplayRowsExtra
): DisplayRow[] {
  const appendRowWithDetail = (
    out: DisplayRow[],
    row: TableRow,
    dataIndex: number,
    treeMeta?: { treeDepth?: number; hasChildren?: boolean; treeExpanded?: boolean }
  ) => {
    out.push({
      kind: 'data',
      row,
      dataIndex,
      ...treeMeta,
    });
    if (extra?.expandedDetailKeys && extra.expandedDetailKeys.size > 0 && extra.getRowKey) {
      const rk = extra.getRowKey(row, dataIndex);
      if (extra.expandedDetailKeys.has(rk)) {
        out.push({ kind: 'detail', row, rowKey: rk, dataIndex });
      }
    }
  };

  // Tree data mode (parent-child hierarchy)
  if (extra?.treeData) {
    const idField = extra.treeData.idField ?? 'id';
    const parentField = extra.treeData.parentField;
    const byParent = new Map<string, TableRow[]>();
    const allIds = new Set<string>();
    for (const r of processedRows) {
      if (r[idField] !== null && r[idField] !== undefined) {
        allIds.add(String(r[idField]));
      }
    }
    const roots: TableRow[] = [];
    for (const r of processedRows) {
      const p = r[parentField];
      const pKey = p === null || p === undefined || p === '' ? null : String(p);
      if (!pKey || !allIds.has(pKey)) {
        roots.push(r);
      } else {
        const list = byParent.get(pKey) ?? [];
        list.push(r);
        byParent.set(pKey, list);
      }
    }

    const out: DisplayRow[] = [];
    const walk = (nodes: TableRow[], depth: number, visited: Set<string>) => {
      nodes.forEach((node, idx) => {
        const nodeId = String(node[idField] ?? idx);
        if (visited.has(nodeId)) return;
        visited.add(nodeId);
        const children = byParent.get(nodeId) ?? [];
        const hasChildren = children.length > 0;
        const collapsed = collapsedGroups.has(`tree::${nodeId}`);
        appendRowWithDetail(out, node, sourceIndexMap?.get(node) ?? idx, {
          treeDepth: depth,
          hasChildren,
          treeExpanded: !collapsed,
        });
        if (hasChildren && !collapsed) {
          walk(children, depth + 1, visited);
        }
      });
    };
    walk(roots, 0, new Set());
    return out;
  }

  const groupFields = Array.isArray(groupBy)
    ? groupBy.filter(Boolean)
    : groupBy
      ? [groupBy]
      : [];

  if (groupFields.length === 0) {
    const out: DisplayRow[] = [];
    processedRows.forEach((row, idx) => {
      appendRowWithDetail(out, row, sourceIndexMap?.get(row) ?? idx);
    });
    return out;
  }

  const skipKeys = new Set(groupFields);
  const result: DisplayRow[] = [];

  const groupRecursive = (rows: TableRow[], level: number, parentKey: string) => {
    const field = groupFields[level]!;
    const buckets = new Map<string, { label: string; rawValue: unknown; rows: TableRow[] }>();
    for (const row of rows) {
      const raw = row[field];
      const label = raw === null || raw === undefined || raw === ''
        ? extra?.emptyGroupLabel ?? defaultTableMessages.emptyGroup
        : String(raw);
      let bucket = buckets.get(label);
      if (!bucket) {
        bucket = { label, rawValue: raw, rows: [] };
        buckets.set(label, bucket);
      }
      bucket.rows.push(row);
    }

    for (const [label, bucket] of buckets.entries()) {
      const groupKey = parentKey ? `${parentKey}::${label}` : label;
      const subtotals = computeColumnTotals(bucket.rows, columns, skipKeys);
      const collapsed = collapsedGroups.has(groupKey);
      result.push({
        kind: 'group',
        groupKey,
        groupField: field,
        groupValue: bucket.rawValue,
        label: bucket.label,
        depth: level,
        count: bucket.rows.length,
        subtotals,
        collapsed,
        rows: bucket.rows,
      });

      if (!collapsed) {
        if (level + 1 < groupFields.length) {
          groupRecursive(bucket.rows, level + 1, groupKey);
        } else {
          bucket.rows.forEach((row, idx) => {
            appendRowWithDetail(result, row, sourceIndexMap?.get(row) ?? idx);
          });
        }
      }
    }
  };

  groupRecursive(processedRows, 0, '');
  return result;
}
