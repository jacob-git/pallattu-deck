import type { FilterControlConfig, FilterRule } from '../core/types.js';

export interface FilterBarCallbacks {
  getDistinctValues: (datasetId: string, field: string) => unknown[];
  onFilterChange: (controlId: string, rule: FilterRule | null) => void;
}

export function renderFilterBar(
  container: HTMLElement,
  controls: FilterControlConfig[],
  activeFilters: FilterRule[],
  callbacks: FilterBarCallbacks
): void {
  container.innerHTML = '';

  if (controls.length === 0) {
    container.style.display = 'none';
    return;
  }

  container.style.display = 'flex';

  for (const control of controls) {
    const group = document.createElement('label');
    group.className = 'pd-filter-control';

    const labelEl = document.createElement('span');
    labelEl.className = 'pd-filter-control-label';
    labelEl.textContent = control.label ?? control.field;

    const select = document.createElement('select');
    select.className = 'pd-select';
    select.dataset.filterControlId = control.id;

    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = 'All';
    select.appendChild(allOption);

    const active = activeFilters.find((f) => f.id === control.id);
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

    group.append(labelEl, select);
    container.appendChild(group);
  }
}
