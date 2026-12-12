import { isDeepEqual } from './json-diff.js';
import { DiffConfigError, cloneDiffValue } from './serialize.js';
import type {
  DiffApprovalDecision,
  TableDiffCellDelta,
  TableDiffOptions,
  TableDiffResult,
  TableDiffRow,
} from './types.js';

function resolveKeyFields(options: TableDiffOptions): string[] {
  if (options.keyFields && options.keyFields.length > 0) return [...options.keyFields];
  if (options.keyField) return [options.keyField];
  return ['id'];
}

function buildRowKey(row: Readonly<Record<string, unknown>>, keyFields: readonly string[]): string {
  return keyFields.map((f) => JSON.stringify(row[f] ?? null)).join('|');
}

function assertUniqueRowKeys(
  rows: readonly Record<string, unknown>[],
  keyFields: readonly string[],
  source: string
): void {
  const seen = new Map<string, number>();
  for (let i = 0; i < rows.length; i++) {
    const key = buildRowKey(rows[i]!, keyFields);
    const prevIdx = seen.get(key);
    if (prevIdx !== undefined) {
      throw new DiffConfigError(
        `Duplicate row key ${key} in ${source} at row indices ${prevIdx} and ${i} for keyFields [${keyFields.join(', ')}]. Provide a unique keyField or composite keyFields.`
      );
    }
    seen.set(key, i);
  }
}

export function diffTable(
  oldRows: readonly Record<string, unknown>[],
  newRows: readonly Record<string, unknown>[],
  options: TableDiffOptions = {}
): TableDiffResult {
  const keyFields = resolveKeyFields(options);
  assertUniqueRowKeys(oldRows, keyFields, 'oldRows');
  assertUniqueRowKeys(newRows, keyFields, 'newRows');
  const ignoreSet = new Set(options.ignoreColumns ?? []);
  const includeUnchanged = options.includeUnchanged ?? false;

  const colSet = new Set<string>(options.columns ?? []);
  if (colSet.size === 0) {
    for (const r of oldRows) {
      for (const k of Object.keys(r)) {
        if (!ignoreSet.has(k)) colSet.add(k);
      }
    }
    for (const r of newRows) {
      for (const k of Object.keys(r)) {
        if (!ignoreSet.has(k)) colSet.add(k);
      }
    }
  }
  const columns = [...colSet];

  const oldMap = new Map<string, Record<string, unknown>>();
  for (const row of oldRows) {
    oldMap.set(buildRowKey(row, keyFields), row);
  }
  const newMap = new Map<string, Record<string, unknown>>();
  for (const row of newRows) {
    newMap.set(buildRowKey(row, keyFields), row);
  }

  const orderedKeys: string[] = [];
  const seenKeys = new Set<string>();
  for (const row of oldRows) {
    const k = buildRowKey(row, keyFields);
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      orderedKeys.push(k);
    }
  }
  for (const row of newRows) {
    const k = buildRowKey(row, keyFields);
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      orderedKeys.push(k);
    }
  }

  const rows: TableDiffRow[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  for (const key of orderedKeys) {
    const oRow = oldMap.get(key);
    const nRow = newMap.get(key);

    if (!oRow && nRow) {
      added += 1;
      const cells: TableDiffCellDelta[] = columns
        .filter((c) => nRow[c] !== undefined)
        .map((c) => ({ column: c, status: 'added', newValue: cloneDiffValue(nRow[c]) }));
      rows.push({
        id: `row-${rows.length + 1}`,
        key,
        status: 'added',
        newRow: cloneDiffValue(nRow),
        cells,
      });
      continue;
    }

    if (oRow && !nRow) {
      removed += 1;
      const cells: TableDiffCellDelta[] = columns
        .filter((c) => oRow[c] !== undefined)
        .map((c) => ({ column: c, status: 'removed', oldValue: cloneDiffValue(oRow[c]) }));
      rows.push({
        id: `row-${rows.length + 1}`,
        key,
        status: 'removed',
        oldRow: cloneDiffValue(oRow),
        cells,
      });
      continue;
    }

    if (oRow && nRow) {
      const cells: TableDiffCellDelta[] = [];
      for (const col of columns) {
        if (ignoreSet.has(col)) continue;
        const ov = oRow[col];
        const nv = nRow[col];
        if (!isDeepEqual(ov, nv)) {
          cells.push({
            column: col,
            status: ov === undefined ? 'added' : nv === undefined ? 'removed' : 'modified',
            ...(ov !== undefined ? { oldValue: cloneDiffValue(ov) } : {}),
            ...(nv !== undefined ? { newValue: cloneDiffValue(nv) } : {}),
          });
        }
      }
      if (cells.length > 0) {
        modified += 1;
        rows.push({
          id: `row-${rows.length + 1}`,
          key,
          status: 'modified',
          oldRow: cloneDiffValue(oRow),
          newRow: cloneDiffValue(nRow),
          cells,
        });
      } else {
        unchanged += 1;
        if (includeUnchanged) {
          rows.push({
            id: `row-${rows.length + 1}`,
            key,
            status: 'unchanged',
            oldRow: cloneDiffValue(oRow),
            newRow: cloneDiffValue(nRow),
            cells: [],
          });
        }
      }
    }
  }

  return {
    schemaVersion: 1,
    kind: 'table',
    keyFields,
    columns,
    rows,
    summary: {
      added,
      removed,
      modified,
      unchanged,
      totalChanges: added + removed + modified,
    },
  };
}

export function applyTableDiffDecisions<T extends Record<string, unknown>>(
  oldRows: readonly T[],
  diff: TableDiffResult,
  decisions: Readonly<Record<string, DiffApprovalDecision>>
): T[] {
  if (!Array.isArray(diff.keyFields) || diff.keyFields.length === 0) {
    throw new DiffConfigError('Table diff must specify a non-empty keyFields array.');
  }
  assertUniqueRowKeys(oldRows, diff.keyFields, 'oldRows');

  const rowDiffByKey = new Map<string, TableDiffRow>();
  for (const r of diff.rows) {
    if (rowDiffByKey.has(r.key)) {
      throw new DiffConfigError(`Duplicate diff row key ${r.key} in table diff.`);
    }
    rowDiffByKey.set(r.key, r);
  }

  const out: T[] = [];
  const handledKeys = new Set<string>();

  for (const row of oldRows) {
    const key = buildRowKey(row, diff.keyFields);
    handledKeys.add(key);
    const entry = rowDiffByKey.get(key);
    if (!entry || entry.status === 'unchanged') {
      out.push(cloneDiffValue(row));
      continue;
    }
    const decision = decisions[entry.id] ?? 'pending';
    if (entry.status === 'removed') {
      if (decision !== 'accepted') {
        out.push(cloneDiffValue(row));
      }
    } else if (entry.status === 'modified') {
      if (decision === 'accepted' && entry.newRow) {
        out.push(cloneDiffValue(entry.newRow) as T);
      } else {
        out.push(cloneDiffValue(row));
      }
    }
  }

  for (const entry of diff.rows) {
    if (entry.status === 'added' && !handledKeys.has(entry.key) && entry.newRow) {
      const decision = decisions[entry.id] ?? 'pending';
      if (decision === 'accepted') {
        out.push(cloneDiffValue(entry.newRow) as T);
      }
    }
  }

  return out;
}
