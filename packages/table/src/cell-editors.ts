import { parseValueForEditor, resolveEditorType } from './edit-engine.js';
import type { TableCellEditorContext, TableCellEditorInstance } from './types.js';

export function createBuiltinCellEditor(ctx: TableCellEditorContext): TableCellEditorInstance {
  if (typeof ctx.column.editor === 'function') {
    return ctx.column.editor(ctx);
  }

  const editorType = resolveEditorType(ctx.column, ctx.value);
  let settled = false;

  const safeCommit = (value: unknown) => {
    if (settled) return;
    settled = true;
    ctx.commit(value);
  };

  const safeCancel = () => {
    if (settled) return;
    settled = true;
    ctx.cancel();
  };

  if (editorType === 'boolean') {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Boolean(ctx.value);
    input.setAttribute('aria-label', `Edit ${ctx.column.label ?? ctx.column.key}`);
    input.addEventListener('change', () => safeCommit(input.checked));
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') {
        ev.preventDefault();
        safeCancel();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        safeCommit(input.checked);
      }
    });
    return {
      element: input,
      focus: () => input.focus(),
      getValue: () => input.checked,
      destroy: () => {
        settled = true;
      },
    };
  }

  if (editorType === 'select') {
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Edit ${ctx.column.label ?? ctx.column.key}`);
    select.style.width = '100%';
    select.style.boxSizing = 'border-box';
    select.style.padding = '2px 4px';
    select.style.fontSize = '12px';
    select.style.border = '1px solid var(--pd-accent, #2563eb)';
    select.style.borderRadius = '4px';
    select.style.background = 'var(--pd-surface, #ffffff)';
    select.style.color = 'var(--pd-text, #0f172a)';

    const options = ctx.column.editorOptions ?? [];
    for (const opt of options) {
      const el = document.createElement('option');
      const val = typeof opt === 'string' ? opt : opt.value;
      const lbl = typeof opt === 'string' ? opt : opt.label;
      el.value = val;
      el.textContent = lbl;
      if (String(ctx.value ?? '') === val) el.selected = true;
      select.appendChild(el);
    }

    select.addEventListener('change', () => safeCommit(select.value));
    select.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') {
        ev.preventDefault();
        safeCancel();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        safeCommit(select.value);
      }
    });

    return {
      element: select,
      focus: () => select.focus(),
      getValue: () => select.value,
      destroy: () => {
        settled = true;
      },
    };
  }

  const input = document.createElement('input');
  input.type = editorType === 'number' ? 'number' : editorType === 'date' ? 'date' : 'text';
  input.value = ctx.value === null || ctx.value === undefined ? '' : String(ctx.value);
  input.setAttribute('aria-label', `Edit ${ctx.column.label ?? ctx.column.key}`);
  input.style.width = '100%';
  input.style.boxSizing = 'border-box';
  input.style.padding = '2px 6px';
  input.style.fontSize = '12px';
  input.style.border = '1px solid var(--pd-accent, #2563eb)';
  input.style.borderRadius = '4px';
  input.style.background = 'var(--pd-surface, #ffffff)';
  input.style.color = 'var(--pd-text, #0f172a)';

  const tryCommit = () => {
    if (settled) return;
    const parsed = parseValueForEditor(input.value, editorType, ctx.column.editorOptions);
    if (!parsed.ok) {
      input.style.borderColor = '#dc2626';
      input.title = parsed.error;
      return;
    }
    const validationErr = ctx.column.validate?.(parsed.value, ctx);
    if (validationErr && !ctx.allowInvalidCommit) {
      input.style.borderColor = '#dc2626';
      input.title = validationErr;
      return;
    }
    safeCommit(parsed.value);
  };

  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      ev.preventDefault();
      tryCommit();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      safeCancel();
    }
  });
  input.addEventListener('blur', () => {
    tryCommit();
  });

  return {
    element: input,
    focus: () => {
      input.focus();
      if (input.type === 'text') input.select();
    },
    getValue: () => {
      const parsed = parseValueForEditor(input.value, editorType, ctx.column.editorOptions);
      return parsed.ok ? parsed.value : input.value;
    },
    destroy: () => {
      settled = true;
    },
  };
}
