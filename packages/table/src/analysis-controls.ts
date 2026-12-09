import type { ResolvedTableMessages } from './messages.js';
import type { PallattuTable } from './table.js';
import type { TableFilterExpression, TableState } from './types.js';

export interface TableNamedView {
  name: string;
  state: TableState;
}

export interface TableViewStore {
  load(): TableNamedView[];
  save(views: TableNamedView[]): void;
}

function button(label: string, action: () => void): HTMLButtonElement {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = label;
  control.addEventListener('click', action);
  return control;
}

function select(label: string, choices: string[]): HTMLSelectElement {
  const control = document.createElement('select');
  control.setAttribute('aria-label', label);
  control.replaceChildren(...choices.map(choice => new Option(choice, choice)));
  return control;
}

type ReadExpression = () => TableFilterExpression;

function groupEditor(fields: string[], initial: TableFilterExpression, messages: ResolvedTableMessages): {
  element: HTMLFieldSetElement;
  read: ReadExpression;
} {
  const element = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = messages.conditionGroup;
  const join = select(messages.matchConditions, []);
  join.append(new Option(messages.matchAll, 'All'), new Option(messages.matchAny, 'Any'));
  const content = document.createElement('div');
  const readers = new Map<HTMLElement, ReadExpression>();
  function append(node: HTMLElement, read: ReadExpression) {
    const remove = button(messages.removeCondition, () => {
      readers.delete(node);
      node.remove();
      addRule.focus();
    });
    node.append(remove);
    readers.set(node, read);
    content.append(node);
  }
  function add(expression: TableFilterExpression, focus = false) {
    if ('join' in expression) {
      const nested = groupEditor(fields, expression, messages);
      append(nested.element, nested.read);
      if (focus) nested.element.querySelector('select')?.focus();
      return;
    }
    const row = document.createElement('div');
    const field = select(messages.field, fields);
    field.value = expression.field;
    const op = select(messages.comparison, ['contains', 'equals', 'lt', 'gt', 'eq']);
    [messages.comparisonContains, messages.comparisonEquals, messages.comparisonLessThan,
      messages.comparisonGreaterThan, messages.comparisonNumericEquals].forEach((label, i) => {
      op.options[i]!.text = label;
    });
    op.value = expression.operator;
    const value = document.createElement('input');
    value.setAttribute('aria-label', messages.comparisonValue);
    value.value = String(expression.value);
    row.append(field, op, value);
    append(row, () => {
      if (!field.value || !value.value.trim()) throw new Error(messages.missingFilterFieldOrValue);
      if (op.value === 'contains' || op.value === 'equals') {
        return { field: field.value, operator: op.value, value: value.value };
      }
      const number = Number(value.value);
      if (!Number.isFinite(number)) throw new Error(messages.invalidFilterNumber);
      return { field: field.value, operator: op.value as 'lt' | 'gt' | 'eq', value: number };
    });
    if (focus) field.focus();
  }
  const emptyRule = (): TableFilterExpression => ({ field: fields[0] ?? '', operator: 'equals', value: '' });
  const addRule = button(messages.addCondition, () => add(emptyRule(), true));
  element.append(legend, join, content, addRule, button(messages.addGroup, () => add({ join: 'and', conditions: [emptyRule()] }, true)));
  join.value = 'join' in initial && initial.join === 'or' ? 'Any' : 'All';
  for (const entry of 'join' in initial ? initial.conditions : [initial]) add(entry);
  return {
    element,
    read() {
      if (!readers.size) throw new Error(messages.emptyFilter);
      return { join: join.value === 'Any' ? 'or' : 'and', conditions: Array.from(readers.values(), read => read()) };
    },
  };
}

/** Mount optional standalone controls. The host owns persistence and calls the returned cleanup on teardown. */
export function mountTableAnalysisControls(host: HTMLElement, table: PallattuTable, store: TableViewStore): () => void {
  const baseline = structuredClone(table.getState());
  const messages = table.getMessages();
  const panel = document.createElement('div');
  panel.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:.4rem';
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', messages.crossColumnFilter);
  dialog.style.cssText = 'max-height:80vh;max-width:90vw;color:var(--pd-text,CanvasText);background:var(--pd-surface,Canvas)';
  dialog.style.overflow = 'auto';
  const notice = document.createElement('span');
  notice.setAttribute('role', 'status');
  const edit = button(messages.editCrossColumnFilter, () => {
    const state = table.getState();
    const group = groupEditor(state.columnOrder, state.filterExpression ?? { join: 'and', conditions: [] }, messages);
    const error = document.createElement('div');
    error.setAttribute('role', 'alert');
    dialog.replaceChildren(group.element, error, button(messages.applyFilter, () => {
      try {
        table.setFilterExpression(group.read());
        dialog.close();
        notice.textContent = messages.filterApplied;
      } catch (err) {
        error.textContent = err instanceof Error ? err.message : String(err);
      }
    }), button(messages.clearFilter, () => {
      table.setFilterExpression(null);
      dialog.close();
      notice.textContent = messages.filterCleared;
    }), button(messages.cancel, () => dialog.close()));
    dialog.showModal();
  });
  const views = select(messages.savedViews, []);
  const name = document.createElement('input');
  name.placeholder = messages.viewName;
  name.setAttribute('aria-label', messages.viewName);
  const refresh = (entries: TableNamedView[], selected: string) => {
    views.replaceChildren(new Option(messages.chooseView, ''), ...entries.map(entry => new Option(entry.name, entry.name)));
    views.value = selected;
  };
  function restore(state: TableState) {
    if (state.version !== 1) throw new Error(messages.unsupportedViewVersion);
    const current = table.getState();
    const calculatedColumns = state.calculatedColumns ?? baseline.calculatedColumns ?? [];
    const currentCalculatedKeys = new Set(current.calculatedColumns?.map(column => column.key));
    const keys = new Set([
      ...current.columnOrder.filter(key => !currentCalculatedKeys.has(key)),
      ...calculatedColumns.map(column => column.key),
    ]);
    const groups = typeof state.groupBy === 'string' ? [state.groupBy] : state.groupBy ?? [];
    const used = [...groups, ...state.sorts.map(sort => sort.key), ...Object.keys(state.columnFilters)];
    if (state.pivot) {
      used.push(
        ...state.pivot.rowFields,
        ...state.pivot.columnFields,
        ...state.pivot.values.map(v => v.field)
      );
    }
    function check(node: TableFilterExpression) {
      if ('join' in node) node.conditions.forEach(check);
      else used.push(node.field);
    }
    if (state.filterExpression) check(state.filterExpression);
    const missing = used.find(key => !keys.has(key));
    if (missing) throw new Error(messages.missingViewField(missing));
    table.setState({ ...structuredClone(state), calculatedColumns, groupBy: state.groupBy, pinnedRowKeys: state.pinnedRowKeys ?? [], rowOrder: state.rowOrder ?? [], filterExpression: state.filterExpression ?? null, pivot: state.pivot ?? null });
  }
  function run(action: () => void) {
    try { action(); } catch (err) { notice.textContent = err instanceof Error ? err.message : String(err); }
  }
  function write(rename: boolean) {
    const entries = store.load();
    const next = name.value.trim();
    if (!next) throw new Error(messages.missingViewName);
    if (entries.some(entry => entry.name === next)) throw new Error(messages.duplicateViewName);
    if (rename && !entries.some(entry => entry.name === views.value)) throw new Error(messages.chooseViewToRename);
    const updated = rename
      ? entries.map(entry => entry.name === views.value ? { ...entry, name: next } : entry)
      : [...entries, { name: next, state: structuredClone(table.getState()) }];
    store.save(updated);
    refresh(updated, next);
    notice.textContent = rename ? messages.viewRenamed(next) : messages.viewSaved(next);
  }
  panel.append(edit, views, button(messages.openView, () => run(() => {
    const selected = store.load().find(entry => entry.name === views.value);
    if (!selected) throw new Error(messages.chooseViewToOpen);
    restore(selected.state);
    name.value = selected.name;
    notice.textContent = messages.viewOpened(selected.name);
  })), name, button(messages.saveView, () => run(() => write(false))), button(messages.renameView, () => run(() => write(true))),
  button(messages.resetView, () => run(() => {
    restore(baseline);
    views.value = '';
    name.value = '';
    notice.textContent = messages.viewReset;
  })), notice, dialog);
  host.append(panel);
  run(() => refresh(store.load(), ''));
  return () => { if (dialog.open) dialog.close(); panel.remove(); };
}
