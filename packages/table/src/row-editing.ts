import { isColumnEditable, parseValueForColumn, resolveEditorType } from './edit-engine.js';
import type { ResolvedTableMessages } from './messages.js';
import { getTableCellValue, getTableRowKey } from './row-model.js';
import type {
  TableCellChange,
  TableColumn,
  TableOptions,
  TableRow,
} from './types.js';

export interface RowEditSession {
  rowKey: string;
  originalRow: TableRow;
  rowIndex: number;
  draftValues: Map<string, unknown>;
  errors: Map<string, string>;
  saving: boolean;
}

export function createRowEditSession(
  rowKey: string,
  row: TableRow,
  rowIndex: number,
  columns: TableColumn[],
  options: TableOptions
): RowEditSession {
  const draftValues = new Map<string, unknown>();
  for (const col of columns) {
    if (isColumnEditable(options, col, row)) {
      draftValues.set(col.key, getTableCellValue(row, col));
    }
  }
  return {
    rowKey,
    originalRow: row,
    rowIndex,
    draftValues,
    errors: new Map(),
    saving: false,
  };
}

export function updateRowEditField(
  session: RowEditSession,
  column: TableColumn,
  nextValue: unknown,
  messages: ResolvedTableMessages
): void {
  let finalVal = nextValue;
  if (typeof nextValue === 'string' && typeof column.valueParser === 'function') {
    const parsed = parseValueForColumn(nextValue, column, session.originalRow, session.draftValues.get(column.key), messages);
    if (parsed.ok) finalVal = parsed.value;
  }
  session.draftValues.set(column.key, finalVal);
  const err = column.validate?.(finalVal, {
    value: finalVal,
    row: session.originalRow,
    rowKey: session.rowKey,
    column,
    rowIndex: session.rowIndex,
  });
  if (err) session.errors.set(column.key, err);
  else session.errors.delete(column.key);
}

export function validateRowEditSession(
  session: RowEditSession,
  columns: TableColumn[],
  options: TableOptions
): boolean {
  session.errors.clear();
  for (const col of columns) {
    if (!isColumnEditable(options, col, session.originalRow)) continue;
    const val = session.draftValues.has(col.key)
      ? session.draftValues.get(col.key)
      : getTableCellValue(session.originalRow, col);
    const err = col.validate?.(val, {
      value: val,
      row: session.originalRow,
      rowKey: session.rowKey,
      column: col,
      rowIndex: session.rowIndex,
    });
    if (err) session.errors.set(col.key, err);
  }
  return session.errors.size === 0;
}

export function buildRowEditChanges(
  session: RowEditSession,
  columns: TableColumn[]
): TableCellChange[] {
  const changes: TableCellChange[] = [];
  for (const col of columns) {
    if (!session.draftValues.has(col.key)) continue;
    const prev = getTableCellValue(session.originalRow, col);
    const next = session.draftValues.get(col.key);
    if (prev !== next) {
      changes.push({
        rowKey: session.rowKey,
        columnKey: col.key,
        previousValue: prev,
        nextValue: next,
        row: session.originalRow,
      });
    }
  }
  return changes;
}

export function renderRowEditInput(params: {
  column: TableColumn;
  session: RowEditSession;
  messages: ResolvedTableMessages;
  onFieldChange: (columnKey: string, nextValue: unknown) => void;
  onSave: () => void;
  onCancel: () => void;
}): HTMLElement {
  const { column, session, messages } = params;
  const currentVal = session.draftValues.has(column.key)
    ? session.draftValues.get(column.key)
    : getTableCellValue(session.originalRow, column);
  const editorType = resolveEditorType(column, currentVal);
  const err = session.errors.get(column.key);
  const borderColor = err ? '#dc2626' : 'var(--pd-accent, #2563eb)';

  if (editorType === 'boolean') {
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(currentVal);
    chk.dataset.ptRowEditField = column.key;
    chk.setAttribute('aria-label', messages.editCell(column.label ?? column.key));
    chk.addEventListener('change', () => params.onFieldChange(column.key, chk.checked));
    chk.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        ev.preventDefault();
        params.onSave();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        params.onCancel();
      }
    });
    return chk;
  }

  if (editorType === 'select' || editorType === 'autocomplete') {
    const select = document.createElement('select');
    select.dataset.ptRowEditField = column.key;
    select.setAttribute('aria-label', messages.editCell(column.label ?? column.key));
    select.style.cssText = `width:100%;box-sizing:border-box;padding:2px 4px;font-size:12px;border:1px solid ${borderColor};border-radius:4px;background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)`;
    for (const opt of column.editorOptions ?? []) {
      const val = typeof opt === 'string' ? opt : opt.value;
      const lbl = typeof opt === 'string' ? opt : opt.label;
      const optionEl = document.createElement('option');
      optionEl.value = val;
      optionEl.textContent = lbl;
      if (String(currentVal ?? '') === val) optionEl.selected = true;
      select.appendChild(optionEl);
    }
    select.addEventListener('change', () => params.onFieldChange(column.key, select.value));
    select.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        ev.preventDefault();
        params.onSave();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        params.onCancel();
      }
    });
    return select;
  }

  const input = document.createElement('input');
  input.type = editorType === 'number' ? 'number' : editorType === 'date' ? 'date' : 'text';
  input.dataset.ptRowEditField = column.key;
  input.setAttribute('aria-label', messages.editCell(column.label ?? column.key));
  input.value = currentVal === null || currentVal === undefined ? '' : String(currentVal);
  if (err) {
    input.title = err;
    input.setAttribute('aria-invalid', 'true');
  }
  input.style.cssText = `width:100%;box-sizing:border-box;padding:2px 6px;font-size:12px;border:1px solid ${borderColor};border-radius:4px;background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)`;
  input.addEventListener('input', () => {
    const parsed = parseValueForColumn(input.value, column, session.originalRow, currentVal, messages);
    if (parsed.ok) {
      params.onFieldChange(column.key, parsed.value);
      const nextErr = session.errors.get(column.key);
      input.style.borderColor = nextErr ? '#dc2626' : 'var(--pd-accent, #2563eb)';
      if (nextErr) {
        input.title = nextErr;
        input.setAttribute('aria-invalid', 'true');
      } else {
        input.removeAttribute('title');
        input.removeAttribute('aria-invalid');
      }
    } else {
      session.errors.set(column.key, parsed.error);
      input.style.borderColor = '#dc2626';
      input.title = parsed.error;
      input.setAttribute('aria-invalid', 'true');
    }
  });
  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      ev.preventDefault();
      params.onSave();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      params.onCancel();
    }
  });
  return input;
}

export function renderRowEditBar(
  barEl: HTMLElement,
  session: RowEditSession | null,
  messages: ResolvedTableMessages,
  callbacks: { onSave: () => void; onCancel: () => void }
): void {
  if (!session) {
    barEl.style.display = 'none';
    barEl.innerHTML = '';
    return;
  }
  barEl.innerHTML = '';
  barEl.style.display = 'flex';
  const errCount = session.errors.size;
  barEl.style.border = errCount > 0 ? '1px solid rgba(220, 38, 38, 0.35)' : '1px solid var(--pd-accent, #2563eb)';
  barEl.style.background =
    errCount > 0 ? 'rgba(220, 38, 38, 0.08)' : 'color-mix(in srgb, var(--pd-accent, #2563eb) 8%, var(--pd-surface, #ffffff))';

  const status = document.createElement('span');
  status.textContent =
    errCount > 0
      ? `${messages.editRow}: ${Array.from(session.errors.values())[0]}`
      : `${messages.editRow} (${session.rowKey})`;

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:6px';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'pd-btn';
  saveBtn.dataset.ptRowEditSave = 'true';
  saveBtn.textContent = messages.saveRow;
  saveBtn.disabled = session.saving;
  saveBtn.addEventListener('click', callbacks.onSave);

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'pd-btn';
  cancelBtn.dataset.ptRowEditCancel = 'true';
  cancelBtn.textContent = messages.cancelRowEdit;
  cancelBtn.disabled = session.saving;
  cancelBtn.addEventListener('click', callbacks.onCancel);

  actions.append(saveBtn, cancelBtn);
  barEl.append(status, actions);
}

export function createDefaultNewRow(
  columns: TableColumn[],
  existingRows: TableRow[],
  options: TableOptions
): TableRow {
  if (typeof options.createEmptyRow === 'function') {
    return { ...options.createEmptyRow() };
  }
  const keyField = typeof options.rowKey === 'string' ? options.rowKey : 'id';
  const existingKeys = new Set(
    existingRows.map((r, i) => getTableRowKey(options, r, i))
  );
  let seq = existingRows.length + 1;
  while (existingKeys.has(`NEW-${seq}`)) seq += 1;

  const row: TableRow = { [keyField]: `NEW-${seq}` };
  for (const col of columns) {
    if (col.key === keyField || col.key in row) continue;
    if (col.editor === 'number' || col.filterType === 'number') row[col.key] = 0;
    else if (col.editor === 'boolean') row[col.key] = false;
    else if (col.editor === 'multiselect') row[col.key] = [];
    else row[col.key] = '';
  }
  return row;
}
