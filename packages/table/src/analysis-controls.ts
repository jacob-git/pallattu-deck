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

function groupEditor(fields: string[], initial: TableFilterExpression): {
  element: HTMLFieldSetElement;
  read: ReadExpression;
} {
  const element = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = 'Condition group';
  const join = select('Match conditions', ['All', 'Any']);
  const content = document.createElement('div');
  const readers = new Map<HTMLElement, ReadExpression>();
  function append(node: HTMLElement, read: ReadExpression) {
    const remove = button('Remove', () => {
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
      const nested = groupEditor(fields, expression);
      append(nested.element, nested.read);
      if (focus) nested.element.querySelector('select')?.focus();
      return;
    }
    const row = document.createElement('div');
    const field = select('Field', fields);
    field.value = expression.field;
    const op = select('Comparison', ['contains', 'equals', 'lt', 'gt', 'eq']);
    ['contains', 'equals text', 'less than', 'greater than', 'equals number'].forEach((label, i) => {
      op.options[i]!.text = label;
    });
    op.value = expression.operator;
    const value = document.createElement('input');
    value.setAttribute('aria-label', 'Comparison value');
    value.value = String(expression.value);
    row.append(field, op, value);
    append(row, () => {
      if (!field.value || !value.value.trim()) throw new Error('Choose a field and enter a value for each condition.');
      if (op.value === 'contains' || op.value === 'equals') {
        return { field: field.value, operator: op.value, value: value.value };
      }
      const number = Number(value.value);
      if (!Number.isFinite(number)) throw new Error('Enter a finite number for a numeric comparison.');
      return { field: field.value, operator: op.value as 'lt' | 'gt' | 'eq', value: number };
    });
    if (focus) field.focus();
  }
  const emptyRule = (): TableFilterExpression => ({ field: fields[0] ?? '', operator: 'equals', value: '' });
  const addRule = button('Add condition', () => add(emptyRule(), true));
  element.append(legend, join, content, addRule, button('Add group', () => add({ join: 'and', conditions: [emptyRule()] }, true)));
  join.value = 'join' in initial && initial.join === 'or' ? 'Any' : 'All';
  for (const entry of 'join' in initial ? initial.conditions : [initial]) add(entry);
  return {
    element,
    read() {
      if (!readers.size) throw new Error('Add a condition or use Clear filter.');
      return { join: join.value === 'Any' ? 'or' : 'and', conditions: Array.from(readers.values(), read => read()) };
    },
  };
}

/** Mount optional standalone controls. The host owns persistence and calls the returned cleanup on teardown. */
export function mountTableAnalysisControls(host: HTMLElement, table: PallattuTable, store: TableViewStore): () => void {
  const baseline = structuredClone(table.getState());
  const panel = document.createElement('div');
  panel.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:.4rem';
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Cross-column filter');
  dialog.style.cssText = 'max-height:80vh;max-width:90vw;color:var(--pd-text,CanvasText);background:var(--pd-surface,Canvas)';
  dialog.style.overflow = 'auto';
  const notice = document.createElement('span');
  notice.setAttribute('role', 'status');
  const edit = button('Edit cross-column filter', () => {
    const state = table.getState();
    const group = groupEditor(state.columnOrder, state.filterExpression ?? { join: 'and', conditions: [] });
    const error = document.createElement('div');
    error.setAttribute('role', 'alert');
    dialog.replaceChildren(group.element, error, button('Apply filter', () => {
      try {
        table.setFilterExpression(group.read());
        dialog.close();
        notice.textContent = 'Filter applied.';
      } catch (err) {
        error.textContent = String(err);
      }
    }), button('Clear filter', () => {
      table.setFilterExpression(null);
      dialog.close();
      notice.textContent = 'Filter cleared.';
    }), button('Cancel', () => dialog.close()));
    dialog.showModal();
  });
  const views = select('Saved views', []);
  const name = document.createElement('input');
  name.placeholder = 'View name';
  name.setAttribute('aria-label', 'View name');
  const refresh = (entries: TableNamedView[], selected: string) => {
    views.replaceChildren(new Option('Choose a view', ''), ...entries.map(entry => new Option(entry.name, entry.name)));
    views.value = selected;
  };
  function restore(state: TableState) {
    if (state.version !== 1) throw new Error('Unsupported saved view version.');
    const keys = new Set(table.getState().columnOrder);
    const groups = typeof state.groupBy === 'string' ? [state.groupBy] : state.groupBy ?? [];
    const used = [...groups, ...state.sorts.map(sort => sort.key), ...Object.keys(state.columnFilters)];
    function check(node: TableFilterExpression) {
      if ('join' in node) node.conditions.forEach(check);
      else used.push(node.field);
    }
    if (state.filterExpression) check(state.filterExpression);
    const missing = used.find(key => !keys.has(key));
    if (missing) throw new Error('Saved view requires missing field: ' + missing);
    table.setState({ ...structuredClone(state), groupBy: state.groupBy, pinnedRowKeys: state.pinnedRowKeys ?? [], rowOrder: state.rowOrder ?? [], filterExpression: state.filterExpression ?? null });
  }
  function run(action: () => void) {
    try { action(); } catch (err) { notice.textContent = String(err); }
  }
  function write(rename: boolean) {
    const entries = store.load();
    const next = name.value.trim();
    if (!next) throw new Error('Enter a view name.');
    if (entries.some(entry => entry.name === next)) throw new Error('That view name already exists.');
    if (rename && !entries.some(entry => entry.name === views.value)) throw new Error('Choose a saved view to rename.');
    const updated = rename
      ? entries.map(entry => entry.name === views.value ? { ...entry, name: next } : entry)
      : [...entries, { name: next, state: structuredClone(table.getState()) }];
    store.save(updated);
    refresh(updated, next);
    notice.textContent = (rename ? 'Renamed view to ' : 'Saved view ') + next + '.';
  }
  panel.append(edit, views, button('Open view', () => run(() => {
    const selected = store.load().find(entry => entry.name === views.value);
    if (!selected) throw new Error('Choose a saved view.');
    restore(selected.state);
    name.value = selected.name;
    notice.textContent = 'Opened view ' + selected.name + '.';
  })), name, button('Save new view', () => run(() => write(false))), button('Rename view', () => run(() => write(true))),
  button('Reset view', () => run(() => {
    restore(baseline);
    views.value = '';
    name.value = '';
    notice.textContent = 'Default view restored.';
  })), notice, dialog);
  host.append(panel);
  run(() => refresh(store.load(), ''));
  return () => { if (dialog.open) dialog.close(); panel.remove(); };
}
