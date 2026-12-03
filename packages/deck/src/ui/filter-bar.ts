import type {
  DeckMode,
  FilterControlConfig,
  FilterControlKind,
  FilterRule,
  RegisteredDataset,
} from '../core/types.js';

export interface FilterBarCallbacks {
  mode?: DeckMode;
  datasets?: RegisteredDataset[];
  getDistinctValues: (datasetId: string, field: string) => unknown[];
  onFilterChange: (controlId: string, rule: FilterRule | null) => void;
  onAddFilterControl?: (control: FilterControlConfig) => void;
  onRemoveFilterControl?: (controlId: string) => void;
}

export function renderFilterBar(
  container: HTMLElement,
  controls: FilterControlConfig[],
  activeFilters: FilterRule[],
  callbacks: FilterBarCallbacks
): void {
  const openIds = new Set<string>();
  container
    .querySelectorAll<HTMLDetailsElement>('details.pd-multiselect[open]')
    .forEach((el) => {
      if (el.dataset.filterControlId) openIds.add(el.dataset.filterControlId);
    });

  container.innerHTML = '';

  const isEdit = callbacks.mode === 'edit' && (callbacks.datasets?.length ?? 0) > 0;

  if (controls.length === 0 && !isEdit) {
    container.style.display = 'none';
    return;
  }

  container.style.display = 'flex';

  for (const control of controls) {
    const kind = control.kind ?? 'select';
    const group = document.createElement('div');
    group.className = 'pd-filter-control';

    const labelEl = document.createElement('span');
    labelEl.className = 'pd-filter-control-label';
    labelEl.textContent = control.label ?? control.field;
    group.appendChild(labelEl);

    const active = activeFilters.find((f) => f.id === control.id);

    if (kind === 'multiSelect') {
      const details = document.createElement('details');
      details.className = 'pd-multiselect';
      details.dataset.filterControlId = control.id;
      if (openIds.has(control.id)) {
        details.open = true;
      }

      const selectedList: unknown[] =
        active && active.operator === 'in' && Array.isArray(active.value)
          ? active.value
          : [];
      const selectedStrings = new Set(selectedList.map((v) => String(v)));

      const summary = document.createElement('summary');
      summary.className = 'pd-select pd-multiselect-trigger';
      summary.textContent =
        selectedStrings.size === 0
          ? 'All'
          : selectedStrings.size === 1
            ? [...selectedStrings][0]!
            : `${selectedStrings.size} selected`;

      const menu = document.createElement('div');
      menu.className = 'pd-multiselect-menu';

      const values = callbacks.getDistinctValues(control.datasetId, control.field);
      for (const val of values) {
        const item = document.createElement('label');
        item.className = 'pd-multiselect-item';

        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = selectedStrings.has(String(val));
        chk.addEventListener('change', () => {
          const nextSelected = new Set(selectedStrings);
          if (chk.checked) nextSelected.add(String(val));
          else nextSelected.delete(String(val));

          if (nextSelected.size === 0) {
            callbacks.onFilterChange(control.id, null);
          } else {
            const matchedValues = values.filter((v) => nextSelected.has(String(v)));
            callbacks.onFilterChange(control.id, {
              id: control.id,
              datasetId: control.datasetId,
              field: control.field,
              operator: 'in',
              value: matchedValues,
            });
          }
        });

        const text = document.createElement('span');
        text.textContent = String(val);
        item.append(chk, text);
        menu.appendChild(item);
      }

      details.append(summary, menu);
      group.appendChild(details);
    } else if (kind === 'range') {
      const wrap = document.createElement('div');
      wrap.className = 'pd-range-group';

      let currentMin = '';
      let currentMax = '';
      if (active) {
        if (active.operator === 'between' && Array.isArray(active.value)) {
          currentMin = String(active.value[0] ?? '');
          currentMax = String(active.value[1] ?? '');
        } else if (active.operator === 'gte') {
          currentMin = String(active.value ?? '');
        } else if (active.operator === 'lte') {
          currentMax = String(active.value ?? '');
        }
      }

      const minInput = document.createElement('input');
      minInput.type = 'number';
      minInput.className = 'pd-input pd-range-input';
      minInput.placeholder = 'Min';
      minInput.value = currentMin;
      minInput.setAttribute('aria-label', `${control.label ?? control.field} min`);

      const sep = document.createElement('span');
      sep.className = 'pd-range-sep';
      sep.textContent = '-';

      const maxInput = document.createElement('input');
      maxInput.type = 'number';
      maxInput.className = 'pd-input pd-range-input';
      maxInput.placeholder = 'Max';
      maxInput.value = currentMax;
      maxInput.setAttribute('aria-label', `${control.label ?? control.field} max`);

      const commitRange = () => {
        const minVal = minInput.value.trim() !== '' ? Number(minInput.value) : null;
        const maxVal = maxInput.value.trim() !== '' ? Number(maxInput.value) : null;
        if (minVal !== null && maxVal !== null) {
          callbacks.onFilterChange(control.id, {
            id: control.id,
            datasetId: control.datasetId,
            field: control.field,
            operator: 'between',
            value: [minVal, maxVal],
          });
        } else if (minVal !== null) {
          callbacks.onFilterChange(control.id, {
            id: control.id,
            datasetId: control.datasetId,
            field: control.field,
            operator: 'gte',
            value: minVal,
          });
        } else if (maxVal !== null) {
          callbacks.onFilterChange(control.id, {
            id: control.id,
            datasetId: control.datasetId,
            field: control.field,
            operator: 'lte',
            value: maxVal,
          });
        } else {
          callbacks.onFilterChange(control.id, null);
        }
      };

      minInput.addEventListener('change', commitRange);
      maxInput.addEventListener('change', commitRange);

      wrap.append(minInput, sep, maxInput);
      group.appendChild(wrap);
    } else if (kind === 'dateRange') {
      const wrap = document.createElement('div');
      wrap.className = 'pd-range-group';

      let currentFrom = '';
      let currentTo = '';
      if (active) {
        if (active.operator === 'between' && Array.isArray(active.value)) {
          currentFrom = String(active.value[0] ?? '');
          currentTo = String(active.value[1] ?? '');
        } else if (active.operator === 'gte') {
          currentFrom = String(active.value ?? '');
        } else if (active.operator === 'lte') {
          currentTo = String(active.value ?? '');
        }
      }

      const fromInput = document.createElement('input');
      fromInput.type = 'date';
      fromInput.className = 'pd-input pd-date-input';
      fromInput.value = currentFrom;
      fromInput.setAttribute('aria-label', `${control.label ?? control.field} from`);

      const sep = document.createElement('span');
      sep.className = 'pd-range-sep';
      sep.textContent = 'to';

      const toInput = document.createElement('input');
      toInput.type = 'date';
      toInput.className = 'pd-input pd-date-input';
      toInput.value = currentTo;
      toInput.setAttribute('aria-label', `${control.label ?? control.field} to`);

      const commitDates = () => {
        const fromVal = fromInput.value.trim();
        const toVal = toInput.value.trim();
        if (fromVal && toVal) {
          callbacks.onFilterChange(control.id, {
            id: control.id,
            datasetId: control.datasetId,
            field: control.field,
            operator: 'between',
            value: [fromVal, toVal],
          });
        } else if (fromVal) {
          callbacks.onFilterChange(control.id, {
            id: control.id,
            datasetId: control.datasetId,
            field: control.field,
            operator: 'gte',
            value: fromVal,
          });
        } else if (toVal) {
          callbacks.onFilterChange(control.id, {
            id: control.id,
            datasetId: control.datasetId,
            field: control.field,
            operator: 'lte',
            value: toVal,
          });
        } else {
          callbacks.onFilterChange(control.id, null);
        }
      };

      fromInput.addEventListener('change', commitDates);
      toInput.addEventListener('change', commitDates);

      wrap.append(fromInput, sep, toInput);
      group.appendChild(wrap);
    } else {
      const select = document.createElement('select');
      select.className = 'pd-select';
      select.dataset.filterControlId = control.id;

      const allOption = document.createElement('option');
      allOption.value = '';
      allOption.textContent = 'All';
      select.appendChild(allOption);

      const activeVal = active ? String(active.value) : '';
      const values = callbacks.getDistinctValues(control.datasetId, control.field);
      for (const val of values) {
        const opt = document.createElement('option');
        opt.value = String(val);
        opt.textContent = String(val);
        if (String(val) === activeVal) {
          opt.selected = true;
        }
        select.appendChild(opt);
      }

      select.addEventListener('change', () => {
        if (select.value === '') {
          callbacks.onFilterChange(control.id, null);
        } else {
          const matched = values.find((v) => String(v) === select.value) ?? select.value;
          callbacks.onFilterChange(control.id, {
            id: control.id,
            datasetId: control.datasetId,
            field: control.field,
            operator: 'eq',
            value: matched,
          });
        }
      });

      group.appendChild(select);
    }

    if (isEdit && callbacks.onRemoveFilterControl) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'pd-btn-mini';
      rmBtn.textContent = '×';
      rmBtn.setAttribute('aria-label', `Remove ${control.label ?? control.field} filter`);
      rmBtn.addEventListener('click', () => callbacks.onRemoveFilterControl?.(control.id));
      group.appendChild(rmBtn);
    }

    container.appendChild(group);
  }

  if (isEdit && callbacks.onAddFilterControl && callbacks.datasets && callbacks.datasets.length > 0) {
    const details = document.createElement('details');
    details.className = 'pd-multiselect pd-add-filter-details';

    const summary = document.createElement('summary');
    summary.className = 'pd-btn';
    summary.textContent = '+ Add Filter';
    summary.style.listStyle = 'none';
    summary.style.padding = '4px 10px';
    summary.style.fontSize = '12px';

    const menu = document.createElement('div');
    menu.className = 'pd-multiselect-menu';
    menu.style.minWidth = '210px';
    menu.style.gap = '6px';

    const dsSelect = document.createElement('select');
    dsSelect.className = 'pd-select';
    dsSelect.setAttribute('aria-label', 'Filter dataset');
    for (const ds of callbacks.datasets) {
      const opt = document.createElement('option');
      opt.value = ds.id;
      opt.textContent = ds.name;
      dsSelect.appendChild(opt);
    }

    const fieldSelect = document.createElement('select');
    fieldSelect.className = 'pd-select';
    fieldSelect.setAttribute('aria-label', 'Filter field');
    const populateFields = () => {
      fieldSelect.innerHTML = '';
      const ds = callbacks.datasets?.find((d) => d.id === dsSelect.value);
      for (const f of ds?.schema ?? []) {
        const opt = document.createElement('option');
        opt.value = f.name;
        opt.textContent = f.label ?? f.name;
        fieldSelect.appendChild(opt);
      }
    };
    populateFields();
    dsSelect.addEventListener('change', populateFields);

    const kindSelect = document.createElement('select');
    kindSelect.className = 'pd-select';
    kindSelect.setAttribute('aria-label', 'Filter kind');
    for (const item of [
      { value: 'select', label: 'Dropdown' },
      { value: 'multiSelect', label: 'Multi-select' },
      { value: 'range', label: 'Numeric Range' },
      { value: 'dateRange', label: 'Date Range' },
    ]) {
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = item.label;
      kindSelect.appendChild(opt);
    }

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'pd-btn pd-btn-primary';
    addBtn.textContent = 'Add Filter Control';
    addBtn.addEventListener('click', () => {
      if (!dsSelect.value || !fieldSelect.value) return;
      const ds = callbacks.datasets?.find((d) => d.id === dsSelect.value);
      const fieldMeta = ds?.schema.find((f) => f.name === fieldSelect.value);
      callbacks.onAddFilterControl?.({
        id: `fc-${fieldSelect.value}-${Date.now().toString(36)}`,
        datasetId: dsSelect.value,
        field: fieldSelect.value,
        label: fieldMeta?.label ?? fieldSelect.value,
        kind: kindSelect.value as FilterControlKind,
      });
      details.open = false;
    });

    menu.append(dsSelect, fieldSelect, kindSelect, addBtn);
    details.append(summary, menu);
    container.appendChild(details);
  }
}
