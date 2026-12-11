import {
  applyChangesToRows,
  isColumnEditable,
  resolveEditorType,
} from './edit-engine.js';
import { getTableCellValue } from './row-model.js';
import type {
  TableCellChange,
  TableCellCoords,
  TableColumn,
  TableOptions,
  TableRow,
} from './types.js';

export interface CellCommitTrack {
  acceptedValue: unknown;
  acceptedCommitId: number;
  pending: Array<{ commitId: number; nextValue: unknown }>;
}

/** Returns the latest pending or committed value for a tracked cell commit. */
export function resolveEffectiveTrackedValue(track: CellCommitTrack): unknown {
  for (let i = track.pending.length - 1; i >= 0; i--) {
    const entry = track.pending[i]!;
    if (entry.commitId > track.acceptedCommitId) {
      return entry.nextValue;
    }
  }
  return track.acceptedValue;
}

/** Rolls back a rejected commit batch against newer optimistic commits without clobbering them. */
export function reconcileRejectedCommitBatch(
  changes: TableCellChange[],
  commitId: number,
  cellCommitTracks: Map<string, CellCommitTrack>,
  rows: TableRow[],
  options: TableOptions,
  colByKey: Map<string, TableColumn>,
  findRow: (rowKey: string) => { row: TableRow; index: number } | null
): TableRow[] {
  const reconciliationChanges: TableCellChange[] = [];
  for (const ch of changes) {
    const key = `${ch.rowKey}\0${ch.columnKey}`;
    const track = cellCommitTracks.get(key);
    if (!track) continue;
    track.pending = track.pending.filter((p) => p.commitId !== commitId);
    const desiredValue = resolveEffectiveTrackedValue(track);
    if (track.pending.length === 0) {
      cellCommitTracks.delete(key);
    }
    const currentEntry = findRow(ch.rowKey);
    const currentVal = currentEntry ? currentEntry.row[ch.columnKey] : ch.nextValue;
    if (currentVal !== desiredValue) {
      reconciliationChanges.push({
        ...ch,
        previousValue: currentVal,
        nextValue: desiredValue,
      });
    }
  }
  if (reconciliationChanges.length === 0) return rows;
  return applyChangesToRows(
    rows,
    options,
    reconciliationChanges,
    Boolean(options.mutateRows),
    colByKey
  );
}

/** Collects clear-value changes (or batch drafts) for editable cells in the selected range. */
export function collectClearedCellChanges(
  coords: TableCellCoords[],
  columns: TableColumn[],
  options: TableOptions,
  findRow: (rowKey: string) => { row: TableRow; index: number } | null,
  stageDraft: (rowKey: string, columnKey: string, nextValue: unknown) => void
): TableCellChange[] {
  const colByKey = new Map(columns.map((c) => [c.key, c]));
  const changes: TableCellChange[] = [];
  for (const c of coords) {
    const col = colByKey.get(c.columnKey);
    const entry = findRow(c.rowKey);
    if (!col || !entry || !isColumnEditable(options, col, entry.row)) continue;
    const curVal = getTableCellValue(entry.row, col);
    const editorType = resolveEditorType(col, curVal);
    const nextVal =
      editorType === 'number'
        ? null
        : editorType === 'boolean'
          ? false
          : editorType === 'multiselect'
            ? []
            : '';
    if (
      curVal === nextVal ||
      (curVal === null && nextVal === '') ||
      (curVal === undefined && nextVal === '')
    ) {
      continue;
    }
    const err = col.validate?.(nextVal, {
      value: nextVal,
      row: entry.row,
      rowKey: c.rowKey,
      column: col,
      rowIndex: entry.index,
    });
    if (err) continue;
    if (options.editMode === 'batch') {
      stageDraft(c.rowKey, c.columnKey, nextVal);
    } else {
      changes.push({
        rowKey: c.rowKey,
        columnKey: c.columnKey,
        previousValue: curVal,
        nextValue: nextVal,
        row: entry.row,
      });
    }
  }
  return changes;
}
