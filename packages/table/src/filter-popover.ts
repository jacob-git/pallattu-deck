import type { ResolvedTableMessages } from './messages.js';
import { collectDistinctColumnValues, getTableCellValue } from './row-model.js';
import type {
  TableColumn,
  TableColumnFilter,
  TableRemoteDistinctValueItem,
  TableRow,
} from './types.js';

export interface FilterPopoverParams {
  column: TableColumn;
  rows: TableRow[];
  currentFilter: TableColumnFilter | undefined;
  messages: ResolvedTableMessages;
  locale?: string;
  loadDistinctValues?: (
    filterSearch: string,
    signal: AbortSignal
  ) => Promise<Array<TableRemoteDistinctValueItem | string | number | boolean | null>>;
  onApply: (filter: TableColumnFilter | null) => void;
  onClosed?: () => void;
}

type InferredKind = 'text' | 'number' | 'date';

function inferColumnFilterKind(column: TableColumn, rows: TableRow[]): InferredKind {
  if (column.filterType === 'number') return 'number';
  if (column.filterType === 'date') return 'date';
  if (column.filterType === 'text') return 'text';
  if (
    column.valueFormat === 'currency' ||
    column.valueFormat === 'number' ||
    column.valueFormat === 'percent' ||
    (typeof column.valueFormat === 'object' && column.valueFormat !== null)
  ) {
    return 'number';
  }
  let numericSeen = 0;
  let dateSeen = 0;
  let checked = 0;
  for (const row of rows) {
    const val = getTableCellValue(row, column);
    if (val === null || val === undefined || val === '') continue;
    checked += 1;
    if (typeof val === 'number' && Number.isFinite(val)) numericSeen += 1;
    else if (val instanceof Date) dateSeen += 1;
    else if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) dateSeen += 1;
    if (checked >= 25) break;
  }
  if (checked > 0 && numericSeen === checked) return 'number';
  if (checked > 0 && dateSeen === checked) return 'date';
  return 'text';
}

function makeButton(label: string, accent = false): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pd-btn';
  btn.textContent = label;
  btn.style.fontSize = '12px';
  btn.style.padding = '4px 10px';
  if (accent) {
    btn.style.background = 'var(--pd-accent, #2563eb)';
    btn.style.color = 'var(--pd-accent-text, #ffffff)';
    btn.style.borderColor = 'var(--pd-accent, #2563eb)';
  }
  return btn;
}

function makeInput(type: string, placeholder = ''): HTMLInputElement {
  const input = document.createElement('input');
  input.type = type;
  input.placeholder = placeholder;
  input.style.width = '100%';
  input.style.boxSizing = 'border-box';
  input.style.padding = '4px 8px';
  input.style.fontSize = '12px';
  input.style.borderRadius = '4px';
  input.style.border = '1px solid var(--pd-border, #cbd5e1)';
  input.style.background = 'var(--pd-surface, #ffffff)';
  input.style.color = 'var(--pd-text, #0f172a)';
  return input;
}

export function openColumnFilterPopover(
  anchorEl: HTMLElement,
  params: FilterPopoverParams
): { popoverEl: HTMLElement; close: () => void } {
  const { column, rows, currentFilter, messages, locale } = params;
  const kind = inferColumnFilterKind(column, rows);
  const colLabel = column.label ?? column.key;

  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', messages.filterPopoverLabel(colLabel));
  dialog.dataset.ptFilterPopover = column.key;

  const rect = anchorEl.getBoundingClientRect();
  const maxLeft = Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 1024) - 290);
  const left = Math.min(Math.max(8, rect.left), maxLeft);
  const top = Math.min(rect.bottom + 4, (typeof window !== 'undefined' ? window.innerHeight : 768) - 340);
  dialog.style.cssText = [
    'position:fixed',
    `left:${left}px`,
    `top:${Math.max(8, top)}px`,
    'z-index:70',
    'width:276px',
    'max-height:360px',
    'overflow:auto',
    'padding:10px',
    'border-radius:8px',
    'border:1px solid var(--pd-border, #cbd5e1)',
    'background:var(--pd-surface, #ffffff)',
    'color:var(--pd-text, #0f172a)',
    'box-shadow:0 12px 28px rgba(15,23,42,0.18)',
    'display:flex',
    'flex-direction:column',
    'gap:8px',
    'font-size:12px',
  ].join(';');

  let closed = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let activeAbort: AbortController | null = null;
  const close = (restoreFocus = true): void => {
    if (closed) return;
    closed = true;
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    activeAbort?.abort();
    activeAbort = null;
    dialog.remove();
    window.removeEventListener('mousedown', onOutside);
    window.removeEventListener('keydown', onKeyDown);
    if (restoreFocus && anchorEl.isConnected) {
      anchorEl.focus();
    }
    params.onClosed?.();
  };

  const title = document.createElement('div');
  title.style.fontWeight = '600';
  title.textContent = colLabel;
  dialog.appendChild(title);

  const showValuesTab = kind === 'text' || column.filterType === 'set';
  let activeTab: 'values' | 'condition' =
    !showValuesTab
      ? 'condition'
      : currentFilter && typeof currentFilter === 'object' && currentFilter.type !== 'set'
        ? 'condition'
        : 'values';

  const valuesPane = document.createElement('div');
  valuesPane.style.display = 'flex';
  valuesPane.style.flexDirection = 'column';
  valuesPane.style.gap = '6px';

  const condPane = document.createElement('div');
  condPane.style.display = 'flex';
  condPane.style.flexDirection = 'column';
  condPane.style.gap = '6px';

  if (showValuesTab) {
    const tabs = document.createElement('div');
    tabs.setAttribute('role', 'tablist');
    tabs.style.display = 'flex';
    tabs.style.gap = '4px';

    const valTabBtn = makeButton(messages.filterValuesTab);
    valTabBtn.setAttribute('role', 'tab');
    valTabBtn.dataset.ptFilterTab = 'values';
    const condTabBtn = makeButton(messages.filterConditionTab);
    condTabBtn.setAttribute('role', 'tab');
    condTabBtn.dataset.ptFilterTab = 'condition';

    const syncTabs = () => {
      valTabBtn.setAttribute('aria-selected', String(activeTab === 'values'));
      condTabBtn.setAttribute('aria-selected', String(activeTab === 'condition'));
      valTabBtn.style.borderColor = activeTab === 'values' ? 'var(--pd-accent, #2563eb)' : '';
      condTabBtn.style.borderColor = activeTab === 'condition' ? 'var(--pd-accent, #2563eb)' : '';
      valuesPane.style.display = activeTab === 'values' ? 'flex' : 'none';
      condPane.style.display = activeTab === 'condition' ? 'flex' : 'none';
    };

    valTabBtn.addEventListener('click', () => {
      activeTab = 'values';
      syncTabs();
    });
    condTabBtn.addEventListener('click', () => {
      activeTab = 'condition';
      syncTabs();
    });
    tabs.append(valTabBtn, condTabBtn);
    dialog.appendChild(tabs);
    syncTabs();
  }

  // Values checklist (Set Filter)
  interface DistinctEntry {
    value: string | number | boolean;
    label: string;
    count?: number;
  }
  const hasRemoteDistinct = typeof params.loadDistinctValues === 'function';
  const localDistinct = hasRemoteDistinct
    ? { values: [] as DistinctEntry[], blankCount: 0 }
    : collectDistinctColumnValues(rows, column);
  let distinctValues: DistinctEntry[] = localDistinct.values;
  let blankCount = localDistinct.blankCount;

  const existingSet =
    currentFilter && typeof currentFilter === 'object' && currentFilter.type === 'set'
      ? currentFilter
      : null;
  const knownItemsByToken = new Map<string, DistinctEntry>();
  for (const item of distinctValues) {
    knownItemsByToken.set(String(item.value), item);
  }
  if (existingSet) {
    for (const val of existingSet.values) {
      const tok = String(val);
      if (!knownItemsByToken.has(tok)) {
        knownItemsByToken.set(tok, { value: val, label: tok });
      }
    }
  }

  let allSelectedMode = !existingSet;
  const selectedTokens = new Set<string>(
    existingSet
      ? existingSet.values.map((v) => String(v))
      : distinctValues.map((d) => String(d.value))
  );
  let includeBlank = existingSet ? existingSet.includeBlank !== false : true;
  let hasKnownBlanks = localDistinct.blankCount > 0 || Boolean(existingSet?.includeBlank);
  let remoteLoading = false;
  let remoteError: string | null = null;
  let requestSeq = 0;

  const valueSearch = makeInput('search', messages.filterSearchValues);
  valueSearch.dataset.ptFilterValueSearch = 'true';
  valueSearch.setAttribute('aria-label', messages.filterSearchValues);

  const quickRow = document.createElement('div');
  quickRow.style.display = 'flex';
  quickRow.style.gap = '6px';
  const selectAllBtn = makeButton(messages.filterSelectAll);
  selectAllBtn.dataset.ptFilterSelectAll = 'true';
  const clearAllBtn = makeButton(messages.filterClearAll);
  clearAllBtn.dataset.ptFilterClearAll = 'true';
  quickRow.append(selectAllBtn, clearAllBtn);

  const listBox = document.createElement('div');
  listBox.style.maxHeight = '165px';
  listBox.style.overflow = 'auto';
  listBox.style.border = '1px solid var(--pd-border, #e2e8f0)';
  listBox.style.borderRadius = '4px';
  listBox.style.padding = '4px';
  listBox.style.display = 'flex';
  listBox.style.flexDirection = 'column';
  listBox.style.gap = '3px';

  const renderChecklist = (query: string) => {
    listBox.innerHTML = '';
    if (hasRemoteDistinct && remoteLoading) {
      const status = document.createElement('div');
      status.setAttribute('role', 'status');
      status.dataset.ptFilterLoading = 'true';
      status.style.color = 'var(--pd-text-muted, #64748b)';
      status.style.padding = '6px 4px';
      status.textContent = messages.filterLoadingValues;
      listBox.appendChild(status);
      return;
    }
    if (hasRemoteDistinct && remoteError) {
      const errWrap = document.createElement('div');
      errWrap.setAttribute('role', 'alert');
      errWrap.dataset.ptFilterError = 'true';
      errWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding:6px 4px';
      const errText = document.createElement('span');
      errText.textContent = remoteError;
      const retryBtn = makeButton(messages.retry);
      retryBtn.dataset.ptFilterRetry = 'true';
      retryBtn.addEventListener('click', () => {
        void fetchRemoteValues(valueSearch.value.trim());
      });
      errWrap.append(errText, retryBtn);
      listBox.appendChild(errWrap);
      return;
    }

    const q = query.trim().toLowerCase();
    let renderedCount = 0;
    if (blankCount > 0 && (!q || messages.filterBlanks.toLowerCase().includes(q))) {
      renderedCount += 1;
      const lbl = document.createElement('label');
      lbl.style.display = 'flex';
      lbl.style.alignItems = 'center';
      lbl.style.gap = '6px';
      lbl.style.cursor = 'pointer';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.dataset.ptSetBlank = 'true';
      chk.checked = includeBlank;
      chk.addEventListener('change', () => {
        includeBlank = chk.checked;
        if (!chk.checked) allSelectedMode = false;
      });
      const txt = document.createElement('span');
      txt.textContent = `${messages.filterBlanks} (${blankCount.toLocaleString(locale)})`;
      lbl.append(chk, txt);
      listBox.appendChild(lbl);
    }

    for (const item of distinctValues) {
      if (!hasRemoteDistinct && q && !item.label.toLowerCase().includes(q)) continue;
      renderedCount += 1;
      const lbl = document.createElement('label');
      lbl.style.display = 'flex';
      lbl.style.alignItems = 'center';
      lbl.style.justifyContent = 'space-between';
      lbl.style.gap = '6px';
      lbl.style.cursor = 'pointer';

      const left = document.createElement('span');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '6px';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.dataset.ptSetValue = item.label;
      const token = String(item.value);
      chk.checked = selectedTokens.has(token);
      chk.addEventListener('change', () => {
        if (chk.checked) {
          selectedTokens.add(token);
        } else {
          allSelectedMode = false;
          selectedTokens.delete(token);
        }
      });
      const txt = document.createElement('span');
      txt.textContent = item.label;
      left.append(chk, txt);

      if (item.count !== undefined) {
        const cnt = document.createElement('span');
        cnt.style.color = 'var(--pd-text-muted, #64748b)';
        cnt.style.fontSize = '11px';
        cnt.textContent = item.count.toLocaleString(locale);
        lbl.append(left, cnt);
      } else {
        lbl.append(left);
      }
      listBox.appendChild(lbl);
    }

    if (renderedCount === 0) {
      const empty = document.createElement('div');
      empty.style.color = 'var(--pd-text-muted, #64748b)';
      empty.style.padding = '6px 4px';
      empty.textContent = messages.filterNoValues;
      listBox.appendChild(empty);
    }
  };

  async function fetchRemoteValues(filterSearch: string): Promise<void> {
    if (!params.loadDistinctValues) return;
    const seq = ++requestSeq;
    activeAbort?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    activeAbort = controller;
    remoteLoading = true;
    remoteError = null;
    renderChecklist(filterSearch);
    try {
      const rawItems = await params.loadDistinctValues(
        filterSearch,
        controller ? controller.signal : (undefined as unknown as AbortSignal)
      );
      if (closed || seq !== requestSeq) return;
      const nextEntries: DistinctEntry[] = [];
      let nextBlanks = 0;
      for (const item of rawItems) {
        const isObj = typeof item === 'object' && item !== null && 'value' in item;
        const rawVal = isObj ? item.value : item;
        if (rawVal === null || rawVal === undefined || rawVal === '') {
          nextBlanks += isObj && typeof item.count === 'number' ? item.count : 1;
          continue;
        }
        const tok = String(rawVal);
        const entry: DistinctEntry = {
          value: rawVal,
          label: isObj && item.label !== undefined ? item.label : tok,
          count: isObj && typeof item.count === 'number' ? item.count : undefined,
        };
        nextEntries.push(entry);
        knownItemsByToken.set(tok, entry);
        if (allSelectedMode) {
          selectedTokens.add(tok);
        }
      }
      distinctValues = nextEntries;
      blankCount = nextBlanks;
      if (filterSearch === '') {
        hasKnownBlanks = nextBlanks > 0 || Boolean(existingSet?.includeBlank);
      } else if (nextBlanks > 0) {
        hasKnownBlanks = true;
      }
      remoteLoading = false;
      remoteError = null;
      renderChecklist(filterSearch);
    } catch (err) {
      if (closed || seq !== requestSeq) return;
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError')
      ) {
        return;
      }
      remoteLoading = false;
      remoteError = messages.filterLoadValuesError;
      renderChecklist(filterSearch);
    }
  }

  valueSearch.addEventListener('input', () => {
    if (hasRemoteDistinct) {
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void fetchRemoteValues(valueSearch.value.trim());
      }, 120);
    } else {
      renderChecklist(valueSearch.value);
    }
  });
  selectAllBtn.addEventListener('click', () => {
    allSelectedMode = true;
    for (const d of distinctValues) selectedTokens.add(String(d.value));
    for (const tok of knownItemsByToken.keys()) selectedTokens.add(tok);
    includeBlank = true;
    renderChecklist(valueSearch.value);
  });
  clearAllBtn.addEventListener('click', () => {
    allSelectedMode = false;
    selectedTokens.clear();
    includeBlank = false;
    renderChecklist(valueSearch.value);
  });
  if (hasRemoteDistinct) {
    void fetchRemoteValues('');
  } else {
    renderChecklist('');
  }
  valuesPane.append(valueSearch, quickRow, listBox);

  // Condition editor
  const opSelect = document.createElement('select');
  opSelect.dataset.ptFilterOperator = 'true';
  opSelect.setAttribute('aria-label', messages.filterOperatorLabel);
  opSelect.style.padding = '4px 6px';
  opSelect.style.borderRadius = '4px';
  opSelect.style.border = '1px solid var(--pd-border, #cbd5e1)';
  opSelect.style.background = 'var(--pd-surface, #ffffff)';
  opSelect.style.color = 'var(--pd-text, #0f172a)';

  const operators: Array<[string, string]> =
    kind === 'number'
      ? [
          ['eq', messages.filterOpEquals],
          ['neq', messages.filterOpNotEquals],
          ['gt', messages.filterOpGt],
          ['gte', messages.filterOpGte],
          ['lt', messages.filterOpLt],
          ['lte', messages.filterOpLte],
          ['between', messages.filterOpBetween],
          ['blank', messages.filterOpBlank],
          ['notBlank', messages.filterOpNotBlank],
        ]
      : kind === 'date'
        ? [
            ['eq', messages.filterOpEquals],
            ['neq', messages.filterOpNotEquals],
            ['after', messages.filterOpAfter],
            ['before', messages.filterOpBefore],
            ['between', messages.filterOpBetween],
            ['blank', messages.filterOpBlank],
            ['notBlank', messages.filterOpNotBlank],
          ]
        : [
            ['contains', messages.filterOpContains],
            ['notContains', messages.filterOpNotContains],
            ['eq', messages.filterOpEquals],
            ['notEquals', messages.filterOpNotEquals],
            ['startsWith', messages.filterOpStartsWith],
            ['endsWith', messages.filterOpEndsWith],
            ['blank', messages.filterOpBlank],
            ['notBlank', messages.filterOpNotBlank],
          ];

  for (const [val, label] of operators) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    opSelect.appendChild(opt);
  }

  const inputType = kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text';
  const valInput1 = makeInput(inputType, kind === 'number' ? messages.filterMinPlaceholder : '');
  valInput1.dataset.ptFilterValue1 = 'true';
  const valInput2 = makeInput(inputType, kind === 'number' ? messages.filterMaxPlaceholder : '');
  valInput2.dataset.ptFilterValue2 = 'true';

  if (typeof currentFilter === 'string') {
    opSelect.value = 'contains';
    valInput1.value = currentFilter;
  } else if (currentFilter && currentFilter.type === kind) {
    opSelect.value = currentFilter.operator;
    if (Array.isArray(currentFilter.value)) {
      valInput1.value = currentFilter.value[0] !== null ? String(currentFilter.value[0]) : '';
      valInput2.value = currentFilter.value[1] !== null ? String(currentFilter.value[1]) : '';
    } else if (currentFilter.value !== undefined && currentFilter.value !== null) {
      valInput1.value = String(currentFilter.value);
    }
  }

  const syncCondInputs = () => {
    const op = opSelect.value;
    const isBlankOp = op === 'blank' || op === 'notBlank';
    valInput1.style.display = isBlankOp ? 'none' : 'block';
    valInput2.style.display = op === 'between' ? 'block' : 'none';
  };
  opSelect.addEventListener('change', syncCondInputs);
  syncCondInputs();
  condPane.append(opSelect, valInput1, valInput2);

  if (showValuesTab) dialog.append(valuesPane, condPane);
  else dialog.append(condPane);

  // Actions
  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.justifyContent = 'flex-end';
  actions.style.gap = '6px';
  const clearBtn = makeButton(messages.clearFilter);
  clearBtn.dataset.ptFilterPopoverClear = 'true';
  clearBtn.addEventListener('click', () => {
    close(true);
    params.onApply(null);
  });

  const applyBtn = makeButton(messages.applyFilter, true);
  applyBtn.dataset.ptFilterPopoverApply = 'true';
  applyBtn.addEventListener('click', () => {
    if (showValuesTab && activeTab === 'values') {
      const allSelected = hasRemoteDistinct
        ? allSelectedMode && (!hasKnownBlanks || includeBlank)
        : selectedTokens.size === distinctValues.length && (!hasKnownBlanks || includeBlank);
      if (allSelected) {
        close(true);
        params.onApply(null);
        return;
      }
      const values = hasRemoteDistinct
        ? Array.from(selectedTokens)
            .map((tok) => knownItemsByToken.get(tok)?.value)
            .filter((v): v is string | number | boolean => v !== undefined)
        : distinctValues
            .filter((d) => selectedTokens.has(String(d.value)))
            .map((d) => d.value);
      close(true);
      params.onApply({
        type: 'set',
        values,
        includeBlank: hasKnownBlanks ? includeBlank : false,
      });
      return;
    }

    const op = opSelect.value;
    if (kind === 'number') {
      if (op === 'blank' || op === 'notBlank') {
        close(true);
        params.onApply({ type: 'number', operator: op });
        return;
      }
      if (op === 'between') {
        const min = valInput1.value.trim() === '' ? null : Number(valInput1.value);
        const max = valInput2.value.trim() === '' ? null : Number(valInput2.value);
        close(true);
        if (min === null && max === null) params.onApply(null);
        else params.onApply({ type: 'number', operator: 'between', value: [min, max] });
        return;
      }
      const num = valInput1.value.trim() === '' ? NaN : Number(valInput1.value);
      close(true);
      if (!Number.isFinite(num)) params.onApply(null);
      else {
        params.onApply({
          type: 'number',
          operator: op as 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte',
          value: num,
        });
      }
      return;
    }

    if (kind === 'date') {
      if (op === 'blank' || op === 'notBlank') {
        close(true);
        params.onApply({ type: 'date', operator: op });
        return;
      }
      if (op === 'between') {
        const v1 = valInput1.value.trim() || null;
        const v2 = valInput2.value.trim() || null;
        close(true);
        if (!v1 && !v2) params.onApply(null);
        else params.onApply({ type: 'date', operator: 'between', value: [v1, v2] });
        return;
      }
      const v1 = valInput1.value.trim();
      close(true);
      if (!v1) params.onApply(null);
      else params.onApply({ type: 'date', operator: op as 'eq' | 'neq' | 'after' | 'before', value: v1 });
      return;
    }

    if (op === 'blank' || op === 'notBlank') {
      close(true);
      params.onApply({ type: 'text', operator: op });
      return;
    }
    const text = valInput1.value;
    close(true);
    if (text.trim() === '') params.onApply(null);
    else {
      params.onApply({
        type: 'text',
        operator: op as 'contains' | 'notContains' | 'eq' | 'notEquals' | 'startsWith' | 'endsWith',
        value: text,
      });
    }
  });

  actions.append(clearBtn, applyBtn);
  dialog.appendChild(actions);

  const onOutside = (ev: MouseEvent) => {
    if (!dialog.contains(ev.target as Node) && ev.target !== anchorEl) {
      close(false);
    }
  };
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      close(true);
    }
  };
  window.addEventListener('mousedown', onOutside);
  window.addEventListener('keydown', onKeyDown);

  document.body.appendChild(dialog);
  if (showValuesTab && activeTab === 'values') valueSearch.focus();
  else opSelect.focus();

  return { popoverEl: dialog, close: () => close(false) };
}

function summarizeColumnFilter(colLabel: string, filter: TableColumnFilter): string {
  if (typeof filter === 'string') return `${colLabel}: "${filter}"`;
  switch (filter.type) {
    case 'set': {
      const count = filter.values.length + (filter.includeBlank ? 1 : 0);
      return `${colLabel}: ${count} selected`;
    }
    case 'and':
    case 'or':
      return `${colLabel}: ${filter.conditions.length} rules`;
    case 'text':
    case 'number':
    case 'date': {
      if (filter.operator === 'blank') return `${colLabel}: blank`;
      if (filter.operator === 'notBlank') return `${colLabel}: not blank`;
      if (Array.isArray(filter.value)) {
        return `${colLabel}: ${filter.value[0] ?? '...'} .. ${filter.value[1] ?? '...'}`;
      }
      return `${colLabel}: ${filter.operator} ${String(filter.value ?? '')}`;
    }
  }
}

export function renderActiveFilterChips(
  containerEl: HTMLElement,
  params: {
    columns: TableColumn[];
    columnFilters: ReadonlyMap<string, TableColumnFilter>;
    hasFilterExpression: boolean;
    messages: ResolvedTableMessages;
    onRemoveColumnFilter: (key: string) => void;
    onClearFilterExpression: () => void;
    onClearAll: () => void;
  }
): void {
  const entries = Array.from(params.columnFilters.entries());
  if (entries.length === 0 && !params.hasFilterExpression) {
    containerEl.style.display = 'none';
    containerEl.innerHTML = '';
    return;
  }

  containerEl.innerHTML = '';
  containerEl.style.display = 'flex';
  containerEl.setAttribute('aria-label', params.messages.activeFiltersLabel);

  const colByKey = new Map(params.columns.map((c) => [c.key, c]));

  const appendChip = (label: string, keyAttr: string, onRemove: () => void) => {
    const chip = document.createElement('span');
    chip.dataset.ptFilterChip = keyAttr;
    chip.style.cssText = [
      'display:inline-flex',
      'align-items:center',
      'gap:4px',
      'padding:2px 8px',
      'border-radius:999px',
      'font-size:11px',
      'border:1px solid var(--pd-border, #cbd5e1)',
      'background:var(--pd-surface-subtle, #f1f5f9)',
      'color:var(--pd-text, #0f172a)',
    ].join(';');
    const txt = document.createElement('span');
    txt.textContent = label;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.ptRemoveFilterChip = keyAttr;
    btn.setAttribute('aria-label', `${params.messages.removeCondition} ${label}`);
    btn.textContent = '×';
    btn.style.cssText = 'border:none;background:transparent;color:inherit;cursor:pointer;padding:0 2px;font-size:13px;line-height:1';
    btn.addEventListener('click', onRemove);
    chip.append(txt, btn);
    containerEl.appendChild(chip);
  };

  for (const [key, filter] of entries) {
    const colLabel = colByKey.get(key)?.label ?? key;
    appendChip(summarizeColumnFilter(colLabel, filter), key, () => params.onRemoveColumnFilter(key));
  }

  if (params.hasFilterExpression) {
    appendChip(params.messages.crossColumnFilter, '__expression', params.onClearFilterExpression);
  }

  const clearAll = document.createElement('button');
  clearAll.type = 'button';
  clearAll.className = 'pd-btn';
  clearAll.dataset.ptClearAllFilters = 'true';
  clearAll.textContent = params.messages.filterClearAllChips;
  clearAll.style.fontSize = '11px';
  clearAll.style.padding = '2px 8px';
  clearAll.addEventListener('click', params.onClearAll);
  containerEl.appendChild(clearAll);
}
