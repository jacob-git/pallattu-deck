import { applyChangesToRows, type EditHistoryStack } from './edit-engine.js';
import type { ResolvedTableMessages } from './messages.js';
import type {
  TableCellChange,
  TableColumn,
  TableDraftCellChange,
  TableOptions,
  TableRow,
} from './types.js';

export function stageDraftCellChange(
  draftChanges: Map<string, TableDraftCellChange>,
  rowEntry: { row: TableRow; index: number } | null,
  col: TableColumn | undefined,
  rowKey: string,
  nextValue: unknown
): boolean {
  if (!rowEntry || !col) return false;
  const cellKey = `${rowKey}::${col.key}`;
  const existing = draftChanges.get(cellKey);
  const originalValue = existing ? existing.originalValue : rowEntry.row[col.key];
  if (nextValue === originalValue) {
    draftChanges.delete(cellKey);
  } else {
    const validationRes = col.validate
      ? col.validate(nextValue, {
          value: nextValue,
          row: rowEntry.row,
          rowKey,
          column: col,
          rowIndex: rowEntry.index,
        })
      : null;
    const validationError =
      typeof validationRes === 'string' && validationRes.length > 0 ? validationRes : null;
    draftChanges.set(cellKey, {
      rowKey,
      columnKey: col.key,
      originalValue,
      draftValue: nextValue,
      validationError,
      saveError: null,
    });
  }
  return true;
}

export async function commitDraftChanges(params: {
  allDrafts: TableDraftCellChange[];
  draftChanges: Map<string, TableDraftCellChange>;
  editHistory: EditHistoryStack;
  messages: ResolvedTableMessages;
  getOptions: () => TableOptions;
  setOptions: (next: TableOptions) => void;
  getDataEpoch: () => number;
  isDestroyed: () => boolean;
  isSaving: () => boolean;
  setSaving: (saving: boolean) => void;
  setStatusText: (text: string | null) => void;
  findDataRowByKey: (rowKey: string) => { row: TableRow; index: number } | null;
  recomputeRows: () => void;
  renderDraftBar: () => void;
  renderVisibleRows: () => void;
  getDraftChangesSnapshot: () => TableDraftCellChange[];
}): Promise<{
  savedRowKeys: string[];
  rejectedRows: Record<string, string>;
  validationErrors: number;
}> {
  const { allDrafts, draftChanges, editHistory, messages } = params;
  if (allDrafts.length === 0 || params.isSaving()) {
    return { savedRowKeys: [], rejectedRows: {}, validationErrors: 0 };
  }
  const validationErrors = allDrafts.filter((d) => d.validationError !== null).length;
  if (validationErrors > 0) {
    params.setStatusText(messages.fixValidationErrors(validationErrors));
    params.renderDraftBar();
    return { savedRowKeys: [], rejectedRows: {}, validationErrors };
  }

  params.setSaving(true);
  params.setStatusText(messages.draftSaving);
  params.renderDraftBar();

  const epoch = params.getDataEpoch();
  try {
    const currentOpts = params.getOptions();
    const result = currentOpts.onSaveDrafts ? await currentOpts.onSaveDrafts(allDrafts) : undefined;
    if (params.isDestroyed() || epoch !== params.getDataEpoch()) {
      return { savedRowKeys: [], rejectedRows: {}, validationErrors: 0 };
    }

    const rejectedRows: Record<string, string> = { ...(result?.rejectedRows ?? {}) };
    const allRowKeys = Array.from(new Set(allDrafts.map((d) => d.rowKey)));
    const acceptedSet = new Set<string>(
      result?.acceptedRowKeys
        ? result.acceptedRowKeys.filter((rk) => !(rk in rejectedRows))
        : allRowKeys.filter((rk) => !(rk in rejectedRows))
    );

    const acceptedChanges: TableCellChange[] = [];
    for (const draft of allDrafts) {
      const cellKey = `${draft.rowKey}::${draft.columnKey}`;
      if (acceptedSet.has(draft.rowKey)) {
        const entry = params.findDataRowByKey(draft.rowKey);
        if (entry) {
          acceptedChanges.push({
            rowKey: draft.rowKey,
            columnKey: draft.columnKey,
            previousValue: draft.originalValue,
            nextValue: draft.draftValue,
            row: entry.row,
          });
        }
        draftChanges.delete(cellKey);
      } else {
        const reason = rejectedRows[draft.rowKey] ?? messages.saveRejected;
        rejectedRows[draft.rowKey] = reason;
        const liveDraft = draftChanges.get(cellKey);
        if (liveDraft) {
          liveDraft.saveError = reason;
        }
      }
    }

    const latestOpts = params.getOptions();
    if (acceptedChanges.length > 0) {
      params.setOptions({
        ...latestOpts,
        rows: applyChangesToRows(
          latestOpts.rows,
          latestOpts,
          acceptedChanges,
          latestOpts.mutateRows ?? false
        ),
      });
      editHistory.push(acceptedChanges);
      params.recomputeRows();
      latestOpts.onCellEdit?.(acceptedChanges);
    }

    const savedRowKeys = Array.from(acceptedSet);
    const rejectedEntries = Object.entries(rejectedRows);
    if (rejectedEntries.length > 0) {
      const summary = rejectedEntries.map(([rk, msg]) => messages.draftRowError(rk, msg)).join('; ');
      params.setStatusText(
        savedRowKeys.length > 0
          ? messages.draftsPartiallySaved(savedRowKeys.length, rejectedEntries.length, summary)
          : messages.draftRowsFailed(rejectedEntries.length, summary)
      );
    } else {
      params.setStatusText(messages.draftsSaved(savedRowKeys.length));
    }

    params.renderDraftBar();
    params.renderVisibleRows();
    params.getOptions().onDraftsChange?.(params.getDraftChangesSnapshot());
    return { savedRowKeys, rejectedRows, validationErrors: 0 };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const rejectedRows: Record<string, string> = {};
    for (const draft of draftChanges.values()) {
      draft.saveError = msg;
      rejectedRows[draft.rowKey] = msg;
    }
    params.setStatusText(messages.draftSaveError(msg));
    params.renderDraftBar();
    params.renderVisibleRows();
    params.getOptions().onDraftsChange?.(params.getDraftChangesSnapshot());
    return { savedRowKeys: [], rejectedRows, validationErrors: 0 };
  } finally {
    params.setSaving(false);
    params.renderDraftBar();
  }
}
