import { parseValueForColumn, resolveEditorType } from './edit-engine.js';
import type { ResolvedTableMessages } from './messages.js';
import type { TableCellEditorContext, TableCellEditorInstance } from './types.js';

export function createBuiltinCellEditor(
  ctx: TableCellEditorContext,
  messages: ResolvedTableMessages,
  extra?: { enterNavigatesVertically?: boolean }
): TableCellEditorInstance {
  if (typeof ctx.column.editor === 'function') {
    return ctx.column.editor(ctx);
  }

  const editorType = resolveEditorType(ctx.column, ctx.value);
  const editorLabel = messages.editCell(ctx.column.label ?? ctx.column.key);
  let settled = false;

  const safeCommit = (value: unknown, move?: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow') => {
    if (settled) return;
    settled = true;
    if (move && ctx.commitAndMove) {
      ctx.commitAndMove(value, move);
    } else {
      ctx.commit(value);
    }
  };

  const safeCancel = () => {
    if (settled) return;
    settled = true;
    ctx.cancel();
  };

  const parseRaw = (raw: string) =>
    parseValueForColumn(raw, ctx.column, ctx.row, ctx.value, messages);

  const normalizeOptions = () =>
    (ctx.column.editorOptions ?? []).map((opt) =>
      typeof opt === 'string' ? { value: opt, label: opt } : opt
    );

  if (editorType === 'boolean') {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Boolean(ctx.value);
    input.setAttribute('aria-label', editorLabel);
    input.addEventListener('change', () => safeCommit(input.checked));
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') {
        ev.preventDefault();
        safeCancel();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        safeCommit(input.checked, extra?.enterNavigatesVertically ? 'nextRow' : undefined);
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        safeCommit(input.checked, ev.shiftKey ? 'prevCol' : 'nextCol');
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
    select.setAttribute('aria-label', editorLabel);
    select.style.cssText =
      'width:100%;box-sizing:border-box;padding:2px 4px;font-size:12px;border:1px solid var(--pd-accent, #2563eb);border-radius:4px;background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)';

    for (const opt of normalizeOptions()) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      if (String(ctx.value ?? '') === opt.value) el.selected = true;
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
        safeCommit(select.value, extra?.enterNavigatesVertically ? 'nextRow' : undefined);
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        safeCommit(select.value, ev.shiftKey ? 'prevCol' : 'nextCol');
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

  if (editorType === 'textarea') {
    const anchor = document.createElement('span');
    anchor.style.cssText = 'display:block;width:100%;height:100%';
    anchor.textContent = ctx.value === null || ctx.value === undefined ? '' : String(ctx.value);

    const popup = document.createElement('div');
    popup.dataset.ptEditorPopup = 'textarea';
    popup.style.cssText =
      'position:fixed;z-index:85;padding:6px;border-radius:6px;border:1px solid var(--pd-accent, #2563eb);background:var(--pd-surface, #ffffff);box-shadow:0 8px 24px rgba(15,23,42,0.18);display:flex;flex-direction:column;gap:4px';

    const textarea = document.createElement('textarea');
    textarea.setAttribute('aria-label', editorLabel);
    textarea.rows = 3;
    textarea.value =
      ctx.initialChar !== undefined
        ? ctx.initialChar
        : ctx.value === null || ctx.value === undefined
          ? ''
          : String(ctx.value);
    textarea.style.cssText =
      'width:240px;min-height:68px;box-sizing:border-box;padding:4px 6px;font-size:12px;font-family:inherit;border:1px solid var(--pd-border, #cbd5e1);border-radius:4px;background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)';
    popup.appendChild(textarea);

    const tryCommit = (move?: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow') => {
      if (settled) return;
      const parsed = parseRaw(textarea.value);
      if (!parsed.ok) return;
      const err = ctx.column.validate?.(parsed.value, ctx);
      if (err && !ctx.allowInvalidCommit) {
        textarea.style.borderColor = '#dc2626';
        textarea.title = err;
        return;
      }
      safeCommit(parsed.value, move);
    };

    textarea.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') {
        ev.preventDefault();
        safeCancel();
      } else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        tryCommit(extra?.enterNavigatesVertically ? 'nextRow' : undefined);
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        tryCommit(ev.shiftKey ? 'prevCol' : 'nextCol');
      }
    });
    textarea.addEventListener('blur', () => tryCommit());

    return {
      element: anchor,
      focus: () => {
        const rect = anchor.getBoundingClientRect();
        popup.style.left = `${Math.max(8, rect.left)}px`;
        popup.style.top = `${Math.max(8, rect.top)}px`;
        document.body.appendChild(popup);
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      },
      getValue: () => {
        const parsed = parseRaw(textarea.value);
        return parsed.ok ? parsed.value : textarea.value;
      },
      destroy: () => {
        settled = true;
        popup.remove();
      },
    };
  }

  if (editorType === 'autocomplete') {
    const input = document.createElement('input');
    input.type = 'text';
    input.setAttribute('aria-label', editorLabel);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.value =
      ctx.initialChar !== undefined
        ? ctx.initialChar
        : ctx.value === null || ctx.value === undefined
          ? ''
          : String(ctx.value);
    input.style.cssText =
      'width:100%;box-sizing:border-box;padding:2px 6px;font-size:12px;border:1px solid var(--pd-accent, #2563eb);border-radius:4px;background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)';

    const listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    listbox.dataset.ptEditorPopup = 'autocomplete';
    listbox.style.cssText =
      'position:fixed;z-index:85;max-height:160px;overflow:auto;min-width:160px;padding:4px;border-radius:6px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a);box-shadow:0 8px 20px rgba(15,23,42,0.16);display:flex;flex-direction:column;gap:2px';

    const opts = normalizeOptions();
    let activeIdx = 0;
    let filtered = opts;
    let hasTyped = ctx.initialChar !== undefined;

    const renderList = () => {
      const q = hasTyped ? input.value.trim().toLowerCase() : '';
      filtered = q
        ? opts.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q))
        : opts;
      if (activeIdx >= filtered.length) activeIdx = Math.max(0, filtered.length - 1);
      listbox.innerHTML = '';
      filtered.forEach((opt, idx) => {
        const item = document.createElement('div');
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(idx === activeIdx));
        item.textContent = opt.label;
        item.style.cssText = `padding:4px 8px;border-radius:4px;font-size:12px;cursor:pointer;background:${idx === activeIdx ? 'color-mix(in srgb, var(--pd-accent, #2563eb) 14%, transparent)' : 'transparent'}`;
        item.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          input.value = opt.value;
          safeCommit(opt.value);
        });
        listbox.appendChild(item);
      });
    };

    const tryCommit = (move?: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow') => {
      if (settled) return;
      const parsed = parseRaw(input.value);
      if (!parsed.ok) {
        input.style.borderColor = '#dc2626';
        input.title = parsed.error;
        return;
      }
      const err = ctx.column.validate?.(parsed.value, ctx);
      if (err && !ctx.allowInvalidCommit) {
        input.style.borderColor = '#dc2626';
        input.title = err;
        return;
      }
      safeCommit(parsed.value, move);
    };

    input.addEventListener('input', () => {
      hasTyped = true;
      activeIdx = 0;
      renderList();
    });
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'ArrowDown' && filtered.length > 0) {
        ev.preventDefault();
        activeIdx = (activeIdx + 1) % filtered.length;
        renderList();
      } else if (ev.key === 'ArrowUp' && filtered.length > 0) {
        ev.preventDefault();
        activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
        renderList();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        if (filtered[activeIdx]) {
          input.value = filtered[activeIdx]!.value;
        }
        tryCommit(extra?.enterNavigatesVertically ? 'nextRow' : undefined);
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        if (filtered[activeIdx] && !opts.some((o) => o.value === input.value)) {
          input.value = filtered[activeIdx]!.value;
        }
        tryCommit(ev.shiftKey ? 'prevCol' : 'nextCol');
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        safeCancel();
      }
    });
    input.addEventListener('blur', () => tryCommit());

    return {
      element: input,
      focus: () => {
        const rect = input.getBoundingClientRect();
        listbox.style.left = `${Math.max(8, rect.left)}px`;
        listbox.style.top = `${rect.bottom + 2}px`;
        listbox.style.width = `${Math.max(160, rect.width)}px`;
        renderList();
        document.body.appendChild(listbox);
        input.focus();
        if (ctx.initialChar !== undefined) {
          input.setSelectionRange(input.value.length, input.value.length);
        } else {
          input.select();
        }
      },
      getValue: () => {
        const parsed = parseRaw(input.value);
        return parsed.ok ? parsed.value : input.value;
      },
      destroy: () => {
        settled = true;
        listbox.remove();
      },
    };
  }

  if (editorType === 'multiselect') {
    const currentSet = new Set(
      Array.isArray(ctx.value)
        ? ctx.value.map((v) => String(v))
        : typeof ctx.value === 'string' && ctx.value.trim() !== ''
          ? ctx.value.split(',').map((s) => s.trim()).filter(Boolean)
          : []
    );
    const anchor = document.createElement('span');
    anchor.style.cssText = 'display:block;width:100%;font-size:12px;overflow:hidden;text-overflow:ellipsis';
    anchor.textContent = Array.from(currentSet).join(', ');

    const popup = document.createElement('div');
    popup.dataset.ptEditorPopup = 'multiselect';
    popup.style.cssText =
      'position:fixed;z-index:85;min-width:190px;max-height:220px;overflow:auto;padding:8px;border-radius:6px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a);box-shadow:0 8px 24px rgba(15,23,42,0.18);display:flex;flex-direction:column;gap:6px;font-size:12px';

    for (const opt of normalizeOptions()) {
      const lbl = document.createElement('label');
      lbl.style.cssText = 'display:flex;align-items:center;gap:6px;cursor:pointer';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = currentSet.has(opt.value);
      chk.addEventListener('change', () => {
        if (chk.checked) currentSet.add(opt.value);
        else currentSet.delete(opt.value);
      });
      const txt = document.createElement('span');
      txt.textContent = opt.label;
      lbl.append(chk, txt);
      popup.appendChild(lbl);
    }

    const footer = document.createElement('div');
    footer.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;padding-top:4px';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'pd-btn';
    cancelBtn.textContent = messages.cancel;
    cancelBtn.addEventListener('click', safeCancel);
    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'pd-btn';
    applyBtn.textContent = messages.applyFilter;
    applyBtn.dataset.ptMultiselectApply = 'true';
    applyBtn.addEventListener('click', () => safeCommit(Array.from(currentSet)));
    footer.append(cancelBtn, applyBtn);
    popup.appendChild(footer);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        safeCancel();
      }
    };
    popup.addEventListener('keydown', onKeyDown);

    return {
      element: anchor,
      focus: () => {
        const rect = anchor.getBoundingClientRect();
        popup.style.left = `${Math.max(8, rect.left)}px`;
        popup.style.top = `${rect.bottom + 2}px`;
        document.body.appendChild(popup);
        (popup.querySelector('input[type="checkbox"]') as HTMLElement | null)?.focus();
      },
      getValue: () => Array.from(currentSet),
      destroy: () => {
        settled = true;
        popup.remove();
      },
    };
  }

  const input = document.createElement('input');
  input.type = editorType === 'number' ? 'number' : editorType === 'date' ? 'date' : 'text';
  if (ctx.initialChar !== undefined && (input.type === 'text' || input.type === 'number')) {
    input.value = ctx.initialChar;
  } else {
    input.value = ctx.value === null || ctx.value === undefined ? '' : String(ctx.value);
  }
  input.setAttribute('aria-label', editorLabel);
  input.style.cssText =
    'width:100%;box-sizing:border-box;padding:2px 6px;font-size:12px;border:1px solid var(--pd-accent, #2563eb);border-radius:4px;background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)';

  const feedback = document.createElement('span');
  feedback.setAttribute('role', 'alert');
  feedback.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)';
  const field = document.createElement('span');
  field.style.width = '100%';
  field.append(input, feedback);

  const showError = (message: string) => {
    input.style.borderColor = '#dc2626';
    input.title = message;
    input.setAttribute('aria-invalid', 'true');
    feedback.textContent = message;
  };
  input.addEventListener('input', () => {
    input.style.borderColor = 'var(--pd-accent, #2563eb)';
    input.removeAttribute('title');
    input.removeAttribute('aria-invalid');
    feedback.textContent = '';
  });

  const tryCommit = (move?: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow') => {
    if (settled) return;
    const parsed = parseRaw(input.value);
    if (!parsed.ok) {
      showError(parsed.error);
      return;
    }
    const validationErr = ctx.column.validate?.(parsed.value, ctx);
    if (validationErr && !ctx.allowInvalidCommit) {
      showError(validationErr);
      return;
    }
    safeCommit(parsed.value, move);
  };

  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      ev.preventDefault();
      tryCommit(extra?.enterNavigatesVertically ? 'nextRow' : undefined);
    } else if (ev.key === 'Tab') {
      ev.preventDefault();
      tryCommit(ev.shiftKey ? 'prevCol' : 'nextCol');
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      safeCancel();
    }
  });
  input.addEventListener('blur', () => {
    tryCommit();
  });

  return {
    element: field,
    focus: () => {
      input.focus();
      if (ctx.initialChar !== undefined) {
        if (input.type === 'text') {
          input.setSelectionRange(input.value.length, input.value.length);
        }
      } else if (input.type === 'text') {
        input.select();
      }
    },
    getValue: () => {
      const parsed = parseRaw(input.value);
      return parsed.ok ? parsed.value : input.value;
    },
    destroy: () => {
      settled = true;
    },
  };
}
