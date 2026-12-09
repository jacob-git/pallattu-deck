import { withTableLocale } from './format.js';
import type { ResolvedTableMessages } from './messages.js';
import {
  compareCells,
  computeColumnAggregation,
  formatColumnLabel,
  getTableCellValue,
} from './row-model.js';
import type {
  TableColumn,
  TablePivotAggFunc,
  TablePivotConfig,
  TablePivotValueConfig,
  TableRow,
  TableSort,
} from './types.js';

export const PIVOT_KEY_FIELD = '__ptPivotKey';
export const PIVOT_SUBTOTAL_FIELD = '__ptPivotSubtotal';

export interface TablePivotResult {
  columns: TableColumn[];
  rows: TableRow[];
  grandTotals: Record<string, number>;
  dataRowCount: number;
}

interface DimensionBucket {
  token: string;
  label: string;
  rawValue: unknown;
  rows: TableRow[];
}

function getAggLabel(aggFunc: TablePivotAggFunc, messages: ResolvedTableMessages): string {
  switch (aggFunc) {
    case 'sum':
      return messages.pivotAggSum;
    case 'avg':
      return messages.pivotAggAvg;
    case 'min':
      return messages.pivotAggMin;
    case 'max':
      return messages.pivotAggMax;
    case 'count':
      return messages.pivotAggCount;
    case 'countDistinct':
      return messages.pivotAggCountDistinct;
  }
}

function toDimensionTokenAndLabel(
  raw: unknown,
  col: TableColumn | undefined,
  emptyLabel: string
): { token: string; label: string; rawValue: unknown } {
  if (raw === null || raw === undefined || raw === '') {
    return { token: 'empty:', label: emptyLabel, rawValue: '' };
  }
  const formatted = col?.format ? col.format(raw, {}) : String(raw);
  const label = formatted.trim() === '' ? emptyLabel : formatted;
  const token =
    raw instanceof Date ? `d:${raw.getTime()}` : `${typeof raw}:${String(raw)}`;
  return { token, label, rawValue: raw };
}

function compareBuckets(
  a: DimensionBucket,
  b: DimensionBucket,
  col: TableColumn | undefined,
  direction: 'asc' | 'desc' = 'asc'
): number {
  let cmp = 0;
  if (
    col?.comparator &&
    a.rawValue !== null &&
    a.rawValue !== undefined &&
    a.rawValue !== '' &&
    b.rawValue !== null &&
    b.rawValue !== undefined &&
    b.rawValue !== ''
  ) {
    cmp = col.comparator(a.rawValue, b.rawValue, {}, {});
  }
  if (cmp === 0) {
    cmp = compareCells(a.rawValue, b.rawValue);
  }
  if (cmp === 0) {
    cmp = a.label.localeCompare(b.label);
  }
  return direction === 'desc' ? -cmp : cmp;
}

function resolvePivotMeasureColumn(
  key: string,
  label: string,
  group: string | undefined,
  valSpec: TablePivotValueConfig,
  sourceCol: TableColumn | undefined,
  locale?: string
): TableColumn {
  const isCount = valSpec.aggFunc === 'count' || valSpec.aggFunc === 'countDistinct';
  const baseFormat = isCount
    ? withTableLocale({ type: 'number', decimals: 0 }, locale)
    : withTableLocale(sourceCol?.valueFormat ?? 'number', locale);

  return {
    key,
    label,
    ...(group !== undefined ? { group } : {}),
    align: 'right',
    width: 136,
    sortable: true,
    aggFunc: valSpec.aggFunc,
    valueFormat: baseFormat,
    ...(!isCount && sourceCol?.format ? { format: sourceCol.format } : {}),
  };
}

function computeMeasureCell(
  bucketRows: TableRow[],
  valSpec: TablePivotValueConfig,
  sourceCol: TableColumn | undefined
): number | null {
  if (bucketRows.length === 0) return null;
  return computeColumnAggregation(bucketRows, valSpec.field, valSpec.aggFunc, sourceCol);
}

/**
 * Pure zero-DOM pivot transformation operating over already-filtered local rows.
 * Computes all cell values, multi-level row subtotals, and column grand totals
 * directly from the underlying rows so avg, min, max, and countDistinct stay exact.
 */
export function computeTablePivot(
  filteredRows: TableRow[],
  sourceColumns: TableColumn[],
  pivot: TablePivotConfig,
  sorts: TableSort[],
  messages: ResolvedTableMessages,
  locale?: string
): TablePivotResult {
  const colByKey = new Map(sourceColumns.map((col) => [col.key, col]));
  const rowFields: string[] = [];
  for (const key of pivot.rowFields) {
    if (!rowFields.includes(key)) rowFields.push(key);
  }
  const colFields: string[] = [];
  for (const key of pivot.columnFields) {
    if (!rowFields.includes(key) && !colFields.includes(key)) {
      colFields.push(key);
    }
  }
  const values: TablePivotValueConfig[] =
    pivot.values.length > 0
      ? pivot.values
      : [
          {
            field: sourceColumns[0]?.key ?? 'id',
            aggFunc: 'count',
          },
        ];

  const showRowTotals = colFields.length > 0 && pivot.showRowTotals !== false;
  const sortByKey = new Map(sorts.map((s) => [s.key, s.direction]));

  // 1. Collect unique sorted column dimension tuples
  interface ColumnSlice {
    tupleKey: string;
    labels: string[];
    buckets: DimensionBucket[];
    rows: TableRow[];
  }

  const columnSlices: ColumnSlice[] = [];
  if (colFields.length > 0) {
    const sliceMap = new Map<string, ColumnSlice>();
    for (const row of filteredRows) {
      const tupleParts: string[] = [];
      const labels: string[] = [];
      const buckets: DimensionBucket[] = [];
      for (const field of colFields) {
        const col = colByKey.get(field);
        const raw = col ? getTableCellValue(row, col) : row[field];
        const info = toDimensionTokenAndLabel(raw, col, messages.emptyGroup);
        tupleParts.push(info.token);
        labels.push(info.label);
        buckets.push({ ...info, rows: [] });
      }
      const tupleKey = tupleParts.join('\u0000');
      let entry = sliceMap.get(tupleKey);
      if (!entry) {
        entry = { tupleKey, labels, buckets, rows: [] };
        sliceMap.set(tupleKey, entry);
      }
      entry.rows.push(row);
    }
    columnSlices.push(...sliceMap.values());
    columnSlices.sort((left, right) => {
      for (let i = 0; i < colFields.length; i++) {
        const field = colFields[i]!;
        const cmp = compareBuckets(
          left.buckets[i]!,
          right.buckets[i]!,
          colByKey.get(field),
          sortByKey.get(field) ?? 'asc'
        );
        if (cmp !== 0) return cmp;
      }
      return 0;
    });
  }

  // 2. Build output columns: pinned-left row dimensions, column slices, optional row totals
  const outColumns: TableColumn[] = rowFields.map((field) => {
    const sourceCol = colByKey.get(field);
    return {
      key: field,
      label: sourceCol?.label ?? formatColumnLabel(field),
      width: sourceCol?.width ?? 160,
      minWidth: sourceCol?.minWidth,
      maxWidth: sourceCol?.maxWidth,
      align: 'left',
      pinned: rowFields.length <= 2 ? 'left' : false,
      sortable: true,
      ...(sourceCol?.valueFormat ? { valueFormat: withTableLocale(sourceCol.valueFormat, locale) } : {}),
      ...(sourceCol?.format ? { format: sourceCol.format } : {}),
    };
  });

  if (outColumns.length === 0) {
    outColumns.push({
      key: '__ptPivotScope',
      label: messages.pivotAllValuesLabel,
      width: 160,
      align: 'left',
      sortable: false,
    });
  }

  interface ValueSlot {
    colKey: string;
    sliceIndex: number | null; // null = row total / overall value
    valSpec: TablePivotValueConfig;
    sourceCol: TableColumn | undefined;
  }

  const valueSlots: ValueSlot[] = [];

  const measureHeader = (valSpec: TablePivotValueConfig): string => {
    const src = colByKey.get(valSpec.field);
    const base = valSpec.label ?? src?.label ?? formatColumnLabel(valSpec.field);
    return `${base} (${getAggLabel(valSpec.aggFunc, messages)})`;
  };

  if (colFields.length === 0) {
    values.forEach((valSpec, valIdx) => {
      const colKey = `__ptPivotVal:${valIdx}:${valSpec.field}:${valSpec.aggFunc}`;
      const src = colByKey.get(valSpec.field);
      outColumns.push(
        resolvePivotMeasureColumn(colKey, measureHeader(valSpec), undefined, valSpec, src, locale)
      );
      valueSlots.push({ colKey, sliceIndex: null, valSpec, sourceCol: src });
    });
  } else {
    columnSlices.forEach((slice, sliceIdx) => {
      const groupTitle = slice.labels.join(' / ');
      values.forEach((valSpec, valIdx) => {
        const colKey = `__ptPivotSlice:${sliceIdx}:${valIdx}:${valSpec.field}:${valSpec.aggFunc}`;
        const src = colByKey.get(valSpec.field);
        outColumns.push(
          resolvePivotMeasureColumn(
            colKey,
            measureHeader(valSpec),
            groupTitle,
            valSpec,
            src,
            locale
          )
        );
        valueSlots.push({ colKey, sliceIndex: sliceIdx, valSpec, sourceCol: src });
      });
    });

    if (showRowTotals) {
      values.forEach((valSpec, valIdx) => {
        const colKey = `__ptPivotRowTotal:${valIdx}:${valSpec.field}:${valSpec.aggFunc}`;
        const src = colByKey.get(valSpec.field);
        outColumns.push(
          resolvePivotMeasureColumn(
            colKey,
            measureHeader(valSpec),
            messages.pivotRowTotalHeader,
            valSpec,
            src,
            locale
          )
        );
        valueSlots.push({ colKey, sliceIndex: null, valSpec, sourceCol: src });
      });
    }
  }

  const sliceIndexByTupleKey = new Map<string, number>();
  columnSlices.forEach((slice, idx) => sliceIndexByTupleKey.set(slice.tupleKey, idx));

  const getSliceKeyForRow = (row: TableRow): string => {
    if (colFields.length === 0) return '';
    return colFields
      .map((field) => {
        const col = colByKey.get(field);
        const raw = col ? getTableCellValue(row, col) : row[field];
        return toDimensionTokenAndLabel(raw, col, messages.emptyGroup).token;
      })
      .join('\u0000');
  };

  const buildAggregatedRow = (
    key: string,
    bucketRows: TableRow[],
    dimensionLabels: Record<string, unknown>,
    isSubtotal: boolean
  ): TableRow => {
    const out: TableRow = {
      [PIVOT_KEY_FIELD]: key,
      ...(isSubtotal ? { [PIVOT_SUBTOTAL_FIELD]: true } : {}),
      ...dimensionLabels,
    };

    if (colFields.length === 0) {
      for (const slot of valueSlots) {
        out[slot.colKey] = computeMeasureCell(bucketRows, slot.valSpec, slot.sourceCol);
      }
      return out;
    }

    const rowsBySlice = new Map<number, TableRow[]>();
    for (const r of bucketRows) {
      const idx = sliceIndexByTupleKey.get(getSliceKeyForRow(r));
      if (idx === undefined) continue;
      let list = rowsBySlice.get(idx);
      if (!list) {
        list = [];
        rowsBySlice.set(idx, list);
      }
      list.push(r);
    }

    for (const slot of valueSlots) {
      if (slot.sliceIndex === null) {
        out[slot.colKey] = computeMeasureCell(bucketRows, slot.valSpec, slot.sourceCol);
      } else {
        const cellRows = rowsBySlice.get(slot.sliceIndex) ?? [];
        out[slot.colKey] = computeMeasureCell(cellRows, slot.valSpec, slot.sourceCol);
      }
    }
    return out;
  };

  // 3. Recursively build pivot rows and multi-level subtotals
  const outRows: TableRow[] = [];
  let dataRowCount = 0;

  if (rowFields.length === 0) {
    outRows.push(
      buildAggregatedRow(
        'pivot:summary',
        filteredRows,
        { __ptPivotScope: messages.pivotAllValuesLabel },
        false
      )
    );
    dataRowCount = filteredRows.length > 0 ? 1 : 0;
  } else {
    const buildLevel = (
      levelRows: TableRow[],
      depth: number,
      prefixLabels: Record<string, unknown>,
      prefixTokens: string[]
    ): void => {
      const field = rowFields[depth]!;
      const col = colByKey.get(field);
      const groups = new Map<string, DimensionBucket>();
      for (const r of levelRows) {
        const raw = col ? getTableCellValue(r, col) : r[field];
        const info = toDimensionTokenAndLabel(raw, col, messages.emptyGroup);
        let entry = groups.get(info.token);
        if (!entry) {
          entry = { ...info, rows: [] };
          groups.set(info.token, entry);
        }
        entry.rows.push(r);
      }

      const sortedGroups = Array.from(groups.values()).sort((a, b) =>
        compareBuckets(a, b, col, sortByKey.get(field) ?? 'asc')
      );

      for (const bucket of sortedGroups) {
        const nextTokens = [...prefixTokens, bucket.token];
        const pathKey = nextTokens.join('|');
        const nextLabels = {
          ...prefixLabels,
          [field]: bucket.label,
        };
        if (depth === rowFields.length - 1) {
          outRows.push(buildAggregatedRow(`pivot:${pathKey}`, bucket.rows, nextLabels, false));
          dataRowCount += 1;
        } else {
          const subtotalLabels: Record<string, unknown> = {
            ...prefixLabels,
            [field]: `${bucket.label} (${messages.pivotSubtotalSuffix})`,
          };
          outRows.push(
            buildAggregatedRow(`pivot:sub:${pathKey}`, bucket.rows, subtotalLabels, true)
          );
          buildLevel(bucket.rows, depth + 1, nextLabels, nextTokens);
        }
      }
    };

    buildLevel(filteredRows, 0, {}, []);

    // When 1 row dimension is active and user sorts by a value column, apply that sort directly
    if (rowFields.length === 1 && sorts.length > 0) {
      const primarySort = sorts[0]!;
      if (primarySort.key !== rowFields[0]) {
        outRows.sort((left, right) => {
          const cmp = compareCells(left[primarySort.key], right[primarySort.key]);
          return primarySort.direction === 'desc' ? -cmp : cmp;
        });
      }
    }
  }

  // 4. Exact grand totals directly over filteredRows (never averaging subtotals)
  const grandTotals: Record<string, number> = {};
  for (const slot of valueSlots) {
    const sourceSubset =
      slot.sliceIndex === null ? filteredRows : columnSlices[slot.sliceIndex]!.rows;
    const val = computeMeasureCell(sourceSubset, slot.valSpec, slot.sourceCol);
    if (val !== null) {
      grandTotals[slot.colKey] = val;
    }
  }

  return {
    columns: outColumns,
    rows: outRows,
    grandTotals,
    dataRowCount,
  };
}
