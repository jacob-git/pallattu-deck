import type { ResolvedTableMessages } from './messages.js';
import { formatColumnLabel } from './row-model.js';
import type {
  TableColumn,
  TablePivotAggFunc,
  TablePivotConfig,
  TablePivotValueConfig,
} from './types.js';

const AGG_FUNCS: TablePivotAggFunc[] = [
  'sum',
  'avg',
  'min',
  'max',
  'count',
  'countDistinct',
];

function getAggLabel(agg: TablePivotAggFunc, messages: ResolvedTableMessages): string {
  switch (agg) {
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

export function normalizePivotConfig(config?: TablePivotConfig | null): TablePivotConfig {
  const rowFields: string[] = [];
  for (const field of config?.rowFields ?? []) {
    if (field && !rowFields.includes(field)) rowFields.push(field);
  }
  const columnFields: string[] = [];
  for (const field of config?.columnFields ?? []) {
    if (field && !rowFields.includes(field) && !columnFields.includes(field)) {
      columnFields.push(field);
    }
  }
  const values: TablePivotValueConfig[] = (config?.values ?? []).map((v) => ({
    field: v.field,
    aggFunc: v.aggFunc,
    ...(v.label ? { label: v.label } : {}),
  }));
  return {
    enabled: Boolean(config?.enabled),
    rowFields,
    columnFields,
    values,
    showRowTotals: config?.showRowTotals ?? true,
    showGrandTotals: config?.showGrandTotals ?? true,
  };
}

function styledSelect(ariaLabel: string): HTMLSelectElement {
  const select = document.createElement('select');
  select.setAttribute('aria-label', ariaLabel);
  select.style.cssText =
    'min-height:26px;font-size:12px;padding:2px 6px;border-radius:4px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a)';
  return select;
}

function smallBtn(label: string, onClick: () => void, ariaLabel?: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  btn.className = 'pd-btn';
  btn.style.cssText = 'padding:2px 8px;font-size:12px;min-height:26px';
  if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
  btn.addEventListener('click', onClick);
  return btn;
}

function chipBtn(label: string, ariaLabel: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  btn.setAttribute('aria-label', ariaLabel);
  btn.style.cssText =
    'border:none;background:transparent;color:inherit;cursor:pointer;padding:0 3px;font-size:11px;line-height:1.2;border-radius:3px';
  btn.addEventListener('click', onClick);
  return btn;
}

export interface PivotPanelRenderOptions {
  container: HTMLElement;
  sourceColumns: TableColumn[];
  config: TablePivotConfig;
  messages: ResolvedTableMessages;
  statusText: string;
  onChange: (next: TablePivotConfig, announcement: string) => void;
}

export function renderPivotPanel({
  container,
  sourceColumns,
  config,
  messages,
  statusText,
  onChange,
}: PivotPanelRenderOptions): void {
  const activeFocusId = container.contains(document.activeElement)
    ? (document.activeElement as HTMLElement).dataset.ptPivotFocus
    : undefined;

  const normalized = normalizePivotConfig(config);
  const labelFor = (key: string): string => {
    const col = sourceColumns.find((c) => c.key === key);
    return col?.label ?? formatColumnLabel(key);
  };
  const allKeys = sourceColumns.map((c) => c.key);

  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', messages.pivotPanelLabel);
  container.dataset.ptPivotPanel = 'true';
  container.style.display = 'flex';
  container.style.flexDirection = 'column';
  container.style.gap = '8px';
  container.style.padding = '10px 12px';
  container.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';
  container.style.background = 'var(--pd-surface-subtle, #f8fafc)';
  container.style.color = 'var(--pd-text, #0f172a)';
  container.style.fontSize = '12px';

  // Top bar: Enable, Swap, Totals checkboxes, Reset, Live Status
  const topBar = document.createElement('div');
  topBar.style.display = 'flex';
  topBar.style.flexWrap = 'wrap';
  topBar.style.alignItems = 'center';
  topBar.style.justifyContent = 'space-between';
  topBar.style.gap = '8px';

  const toggles = document.createElement('div');
  toggles.style.display = 'flex';
  toggles.style.flexWrap = 'wrap';
  toggles.style.alignItems = 'center';
  toggles.style.gap = '12px';

  const makeCheck = (
    checked: boolean,
    label: string,
    attrName: string,
    focusId: string,
    onToggle: (nextChecked: boolean) => void
  ): HTMLLabelElement => {
    const lbl = document.createElement('label');
    lbl.style.display = 'inline-flex';
    lbl.style.alignItems = 'center';
    lbl.style.gap = '5px';
    lbl.style.cursor = 'pointer';
    lbl.style.fontWeight = attrName === 'ptPivotEnabled' ? '600' : '500';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = checked;
    chk.dataset[attrName] = 'true';
    chk.dataset.ptPivotFocus = focusId;
    chk.addEventListener('change', () => onToggle(chk.checked));
    lbl.append(chk, label);
    return lbl;
  };

  toggles.append(
    makeCheck(normalized.enabled, messages.pivotEnable, 'ptPivotEnabled', 'enabled', (checked) => {
      onChange(
        { ...normalized, enabled: checked },
        checked ? messages.pivotStatusUpdated : messages.pivotStatusDisabled
      );
    }),
    makeCheck(
      normalized.showRowTotals ?? true,
      messages.pivotRowTotals,
      'ptPivotRowTotals',
      'row-totals',
      (checked) => {
        onChange({ ...normalized, showRowTotals: checked }, messages.pivotStatusUpdated);
      }
    ),
    makeCheck(
      normalized.showGrandTotals ?? true,
      messages.pivotGrandTotals,
      'ptPivotGrandTotals',
      'grand-totals',
      (checked) => {
        onChange({ ...normalized, showGrandTotals: checked }, messages.pivotStatusUpdated);
      }
    )
  );

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.flexWrap = 'wrap';
  actions.style.alignItems = 'center';
  actions.style.gap = '6px';

  const swapBtn = smallBtn(messages.pivotSwapDimensions, () => {
    onChange(
      {
        ...normalized,
        enabled: true,
        rowFields: [...normalized.columnFields],
        columnFields: [...normalized.rowFields],
      },
      messages.pivotStatusSwapped
    );
  });
  swapBtn.dataset.ptPivotSwap = 'true';
  swapBtn.dataset.ptPivotFocus = 'swap';
  swapBtn.disabled = normalized.rowFields.length === 0 && normalized.columnFields.length === 0;

  const clearBtn = smallBtn(messages.pivotClear, () => {
    onChange(
      {
        enabled: false,
        rowFields: [],
        columnFields: [],
        values: [],
        showRowTotals: true,
        showGrandTotals: true,
      },
      messages.pivotStatusDisabled
    );
  });
  clearBtn.dataset.ptPivotClear = 'true';
  clearBtn.dataset.ptPivotFocus = 'clear';

  actions.append(swapBtn, clearBtn);
  topBar.append(toggles, actions);

  // Dimension builders: Rows, Columns, Values
  const grid = document.createElement('div');
  grid.style.display = 'grid';
  grid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(220px, 1fr))';
  grid.style.gap = '8px';

  const buildDimensionCard = (axis: 'row' | 'col'): HTMLElement => {
    const isRow = axis === 'row';
    const fields = isRow ? normalized.rowFields : normalized.columnFields;
    const otherFields = isRow ? normalized.columnFields : normalized.rowFields;
    const title = isRow ? messages.pivotRowDimensions : messages.pivotColumnDimensions;
    const addLabel = isRow ? messages.pivotAddRowDimension : messages.pivotAddColumnDimension;

    const card = document.createElement('div');
    card.style.cssText =
      'display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:6px;border:1px solid var(--pd-border, #e2e8f0);background:var(--pd-surface, #ffffff)';

    const heading = document.createElement('div');
    heading.textContent = title;
    heading.style.fontWeight = '600';

    const chipList = document.createElement('div');
    chipList.style.display = 'flex';
    chipList.style.flexWrap = 'wrap';
    chipList.style.gap = '4px';
    chipList.style.minHeight = '24px';
    chipList.style.alignItems = 'center';

    if (fields.length === 0) {
      const empty = document.createElement('span');
      empty.textContent = messages.pivotNoFields;
      empty.style.color = 'var(--pd-text-muted, #64748b)';
      chipList.append(empty);
    } else {
      fields.forEach((fieldKey, idx) => {
        const chip = document.createElement('span');
        chip.dataset.ptPivotChip = `${axis}:${fieldKey}`;
        chip.style.cssText =
          'display:inline-flex;align-items:center;gap:3px;padding:2px 6px;border-radius:999px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface-subtle, #f1f5f9)';
        const lblText = labelFor(fieldKey);
        const nameEl = document.createElement('span');
        nameEl.textContent = lblText;
        chip.append(nameEl);

        if (fields.length > 1) {
          const up = chipBtn('↑', messages.pivotMoveUp(lblText), () => {
            if (idx <= 0) return;
            const copy = [...fields];
            const [item] = copy.splice(idx, 1);
            copy.splice(idx - 1, 0, item!);
            onChange(
              {
                ...normalized,
                enabled: true,
                ...(isRow ? { rowFields: copy } : { columnFields: copy }),
              },
              messages.pivotStatusUpdated
            );
          });
          up.disabled = idx === 0;
          up.dataset.ptPivotFocus = `${axis}-up-${fieldKey}`;
          const down = chipBtn('↓', messages.pivotMoveDown(lblText), () => {
            if (idx >= fields.length - 1) return;
            const copy = [...fields];
            const [item] = copy.splice(idx, 1);
            copy.splice(idx + 1, 0, item!);
            onChange(
              {
                ...normalized,
                enabled: true,
                ...(isRow ? { rowFields: copy } : { columnFields: copy }),
              },
              messages.pivotStatusUpdated
            );
          });
          down.disabled = idx === fields.length - 1;
          down.dataset.ptPivotFocus = `${axis}-down-${fieldKey}`;
          chip.append(up, down);
        }

        const remove = chipBtn('×', messages.pivotRemoveField(lblText), () => {
          const copy = fields.filter((k) => k !== fieldKey);
          onChange(
            {
              ...normalized,
              ...(isRow ? { rowFields: copy } : { columnFields: copy }),
            },
            messages.pivotStatusUpdated
          );
        });
        remove.dataset.ptPivotRemove = `${axis}:${fieldKey}`;
        remove.dataset.ptPivotFocus = `${axis}-remove-${fieldKey}`;
        chip.append(remove);
        chipList.append(chip);
      });
    }

    const available = allKeys.filter((k) => !fields.includes(k) && !otherFields.includes(k));
    const addRow = document.createElement('div');
    addRow.style.display = 'flex';
    addRow.style.gap = '4px';
    addRow.style.alignItems = 'center';

    const picker = styledSelect(addLabel);
    picker.dataset[isRow ? 'ptPivotRowSelect' : 'ptPivotColSelect'] = 'true';
    picker.dataset.ptPivotFocus = `${axis}-select`;
    picker.style.flex = '1';
    picker.disabled = available.length === 0;
    for (const key of available) {
      picker.append(new Option(labelFor(key), key));
    }

    const addBtn = smallBtn(messages.pivotAddAction, () => {
      if (!picker.value) return;
      const nextList = [...fields, picker.value];
      onChange(
        {
          ...normalized,
          enabled: true,
          ...(isRow ? { rowFields: nextList } : { columnFields: nextList }),
        },
        messages.pivotStatusUpdated
      );
    });
    addBtn.dataset[isRow ? 'ptPivotAddRow' : 'ptPivotAddCol'] = 'true';
    addBtn.dataset.ptPivotFocus = `${axis}-add`;
    addBtn.disabled = available.length === 0;

    addRow.append(picker, addBtn);
    card.append(heading, chipList, addRow);
    return card;
  };

  // Values builder
  const valuesCard = document.createElement('div');
  valuesCard.style.cssText =
    'display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:6px;border:1px solid var(--pd-border, #e2e8f0);background:var(--pd-surface, #ffffff)';
  const valHeading = document.createElement('div');
  valHeading.textContent = messages.pivotValues;
  valHeading.style.fontWeight = '600';

  const valList = document.createElement('div');
  valList.style.display = 'flex';
  valList.style.flexDirection = 'column';
  valList.style.gap = '4px';
  valList.style.minHeight = '24px';

  if (normalized.values.length === 0) {
    const empty = document.createElement('span');
    empty.textContent = messages.pivotNoFields;
    empty.style.color = 'var(--pd-text-muted, #64748b)';
    valList.append(empty);
  } else {
    normalized.values.forEach((valSpec, idx) => {
      const row = document.createElement('div');
      row.dataset.ptPivotValueItem = `${valSpec.field}:${valSpec.aggFunc}`;
      row.style.display = 'flex';
      row.style.alignItems = 'center';
      row.style.gap = '4px';

      const nameEl = document.createElement('span');
      nameEl.textContent = valSpec.label ?? labelFor(valSpec.field);
      nameEl.style.flex = '1';

      const aggSelect = styledSelect(`${valSpec.label ?? labelFor(valSpec.field)} ${messages.pivotAddValueAgg}`);
      aggSelect.dataset.ptPivotValueAgg = valSpec.field;
      aggSelect.dataset.ptPivotFocus = `val-agg-${idx}`;
      for (const agg of AGG_FUNCS) {
        const opt = new Option(getAggLabel(agg, messages), agg);
        opt.selected = agg === valSpec.aggFunc;
        aggSelect.append(opt);
      }
      aggSelect.addEventListener('change', () => {
        const nextValues = normalized.values.map((entry, entryIdx) =>
          entryIdx === idx ? { ...entry, aggFunc: aggSelect.value as TablePivotAggFunc } : entry
        );
        onChange({ ...normalized, enabled: true, values: nextValues }, messages.pivotStatusUpdated);
      });

      const removeBtn = chipBtn('×', messages.pivotRemoveField(labelFor(valSpec.field)), () => {
        const nextValues = normalized.values.filter((_, entryIdx) => entryIdx !== idx);
        onChange({ ...normalized, values: nextValues }, messages.pivotStatusUpdated);
      });
      removeBtn.dataset.ptPivotRemoveValue = String(idx);
      removeBtn.dataset.ptPivotFocus = `val-remove-${idx}`;

      row.append(nameEl, aggSelect, removeBtn);
      valList.append(row);
    });
  }

  const addValRow = document.createElement('div');
  addValRow.style.display = 'flex';
  addValRow.style.gap = '4px';
  addValRow.style.alignItems = 'center';

  const valFieldSelect = styledSelect(messages.pivotAddValueField);
  valFieldSelect.dataset.ptPivotValueField = 'true';
  valFieldSelect.dataset.ptPivotFocus = 'val-field-select';
  valFieldSelect.style.flex = '1';
  const defaultNumeric = sourceColumns.find((col) => {
    const ft = typeof col.valueFormat === 'string' ? col.valueFormat : col.valueFormat?.type;
    return ft === 'number' || ft === 'currency' || ft === 'percent' || col.align === 'right';
  });
  for (const col of sourceColumns) {
    const opt = new Option(labelFor(col.key), col.key);
    if (defaultNumeric && col.key === defaultNumeric.key) opt.selected = true;
    valFieldSelect.append(opt);
  }

  const newAggSelect = styledSelect(messages.pivotAddValueAgg);
  newAggSelect.dataset.ptPivotValueAggNew = 'true';
  newAggSelect.dataset.ptPivotFocus = 'val-agg-new';
  for (const agg of AGG_FUNCS) {
    newAggSelect.append(new Option(getAggLabel(agg, messages), agg));
  }

  const addValBtn = smallBtn(messages.pivotAddAction, () => {
    if (!valFieldSelect.value) return;
    const aggFunc = (newAggSelect.value || 'sum') as TablePivotAggFunc;
    const exists = normalized.values.some(
      (v) => v.field === valFieldSelect.value && v.aggFunc === aggFunc
    );
    const nextValues = exists
      ? normalized.values
      : [...normalized.values, { field: valFieldSelect.value, aggFunc }];
    onChange({ ...normalized, enabled: true, values: nextValues }, messages.pivotStatusUpdated);
  });
  addValBtn.dataset.ptPivotAddValue = 'true';
  addValBtn.dataset.ptPivotFocus = 'val-add';
  addValBtn.disabled = sourceColumns.length === 0;

  addValRow.append(valFieldSelect, newAggSelect, addValBtn);
  valuesCard.append(valHeading, valList, addValRow);

  grid.append(buildDimensionCard('row'), buildDimensionCard('col'), valuesCard);

  const liveRegion = document.createElement('div');
  liveRegion.setAttribute('role', 'status');
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.dataset.ptPivotStatus = 'true';
  liveRegion.style.fontSize = '11px';
  liveRegion.style.color = 'var(--pd-text-muted, #64748b)';
  liveRegion.textContent = statusText;

  container.replaceChildren(topBar, grid, liveRegion);

  if (activeFocusId) {
    const exact = container.querySelector<HTMLElement>(`[data-pt-pivot-focus="${activeFocusId}"]`);
    if (exact && !(exact as HTMLButtonElement).disabled) {
      exact.focus();
      return;
    }
    const axisPrefix = activeFocusId.startsWith('row-')
      ? 'row-add'
      : activeFocusId.startsWith('col-')
        ? 'col-add'
        : activeFocusId.startsWith('val-')
          ? 'val-add'
          : 'enabled';
    const fallback = container.querySelector<HTMLElement>(`[data-pt-pivot-focus="${axisPrefix}"]`);
    if (fallback && !(fallback as HTMLButtonElement).disabled) {
      fallback.focus();
    } else {
      container.querySelector<HTMLElement>('[data-pt-pivot-focus="enabled"]')?.focus();
    }
  }
}
