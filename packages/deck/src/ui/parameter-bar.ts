import { normalizeParameterOptions, validateParameterValue } from '../core/parameters.js';
import type {
  DeckMode,
  DeckParameterConfig,
  DeckParameterType,
  DeckParameterValue,
} from '../core/types.js';

export interface ParameterBarCallbacks {
  mode: DeckMode;
  onParameterChange: (parameterId: string, value: DeckParameterValue) => void;
  onResetParameters: () => void;
  onAddParameter?: (param: DeckParameterConfig) => void;
  onRemoveParameter?: (parameterId: string) => void;
}

const formOpenState = new WeakMap<HTMLElement, boolean>();

function parseRawValueForType(type: DeckParameterType, raw: string): unknown {
  if (type === 'number') {
    if (raw.trim() === '') return NaN;
    return Number(raw);
  }
  if (type === 'boolean') {
    return raw === 'true';
  }
  return raw;
}

export function renderParameterBar(
  container: HTMLElement,
  parameters: DeckParameterConfig[],
  values: Record<string, DeckParameterValue>,
  callbacks: ParameterBarCallbacks
): void {
  const activeEl =
    typeof document !== 'undefined' && container.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : null;
  const activeParamId = activeEl?.getAttribute('data-pd-param-input') ?? null;

  container.innerHTML = '';

  const isEdit = callbacks.mode === 'edit';
  if (parameters.length === 0 && !isEdit) {
    container.style.display = 'none';
    return;
  }

  container.style.display = 'flex';

  const heading = document.createElement('span');
  heading.className = 'pd-param-bar-label';
  heading.textContent = 'Parameters';
  container.appendChild(heading);

  const controlsWrap = document.createElement('div');
  controlsWrap.className = 'pd-param-controls';

  const errorBanner = document.createElement('div');
  errorBanner.className = 'pd-param-error';
  errorBanner.setAttribute('role', 'alert');
  errorBanner.style.display = 'none';

  const showError = (msg: string | null) => {
    if (!msg) {
      errorBanner.style.display = 'none';
      errorBanner.textContent = '';
    } else {
      errorBanner.style.display = 'block';
      errorBanner.textContent = msg;
    }
  };

  let anyModified = false;

  for (const param of parameters) {
    const currentVal = values[param.id] ?? param.defaultValue;
    if (currentVal !== param.defaultValue) {
      anyModified = true;
    }

    const group = document.createElement('div');
    group.className = 'pd-param-control';
    group.setAttribute('data-pd-param-id', param.id);
    if (param.description) group.title = param.description;

    const options = normalizeParameterOptions(param);
    const inputId = `pd-param-${param.id}`;

    if (param.type === 'boolean') {
      const label = document.createElement('label');
      label.className = 'pd-param-checkbox-label';
      label.htmlFor = inputId;

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.id = inputId;
      chk.checked = currentVal === true;
      chk.setAttribute('data-pd-param-input', param.id);
      chk.setAttribute('aria-label', param.label);
      chk.addEventListener('change', () => {
        showError(null);
        callbacks.onParameterChange(param.id, chk.checked);
      });

      const text = document.createElement('span');
      text.textContent = param.label;
      label.append(chk, text);
      group.appendChild(label);
    } else {
      const label = document.createElement('label');
      label.className = 'pd-param-label';
      label.htmlFor = inputId;
      label.textContent = param.label;
      group.appendChild(label);

      if (options.length > 0) {
        const select = document.createElement('select');
        select.className = 'pd-select pd-param-select';
        select.id = inputId;
        select.setAttribute('data-pd-param-input', param.id);
        select.setAttribute('aria-label', param.label);

        for (const opt of options) {
          const optEl = document.createElement('option');
          optEl.value = String(opt.value);
          optEl.textContent = opt.label;
          if (opt.value === currentVal) {
            optEl.selected = true;
          }
          select.appendChild(optEl);
        }

        select.addEventListener('change', () => {
          const parsed = parseRawValueForType(param.type, select.value);
          const check = validateParameterValue(param, parsed);
          if (!check.valid) {
            showError(check.error);
            return;
          }
          showError(null);
          callbacks.onParameterChange(param.id, check.value);
        });

        group.appendChild(select);
      } else if (param.type === 'number') {
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'pd-input pd-param-input';
        input.id = inputId;
        input.value = String(currentVal);
        if (param.min !== undefined) input.min = String(param.min);
        if (param.max !== undefined) input.max = String(param.max);
        if (param.step !== undefined) input.step = String(param.step);
        input.setAttribute('data-pd-param-input', param.id);
        input.setAttribute('aria-label', param.label);

        const commitNumber = () => {
          const parsed = parseRawValueForType('number', input.value);
          const check = validateParameterValue(param, parsed);
          if (!check.valid) {
            showError(check.error);
            return;
          }
          showError(null);
          if (check.value !== currentVal) {
            callbacks.onParameterChange(param.id, check.value);
          }
        };

        input.addEventListener('change', commitNumber);
        input.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            commitNumber();
          }
        });

        group.appendChild(input);
      } else if (param.type === 'date') {
        const input = document.createElement('input');
        input.type = 'date';
        input.className = 'pd-input pd-param-input pd-date-input';
        input.id = inputId;
        input.value = String(currentVal);
        input.setAttribute('data-pd-param-input', param.id);
        input.setAttribute('aria-label', param.label);
        input.addEventListener('change', () => {
          const check = validateParameterValue(param, input.value);
          if (!check.valid) {
            showError(check.error);
            return;
          }
          showError(null);
          callbacks.onParameterChange(param.id, check.value);
        });
        group.appendChild(input);
      } else {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'pd-input pd-param-input';
        input.id = inputId;
        input.value = String(currentVal);
        input.setAttribute('data-pd-param-input', param.id);
        input.setAttribute('aria-label', param.label);
        const commitText = () => {
          const check = validateParameterValue(param, input.value);
          if (!check.valid) {
            showError(check.error);
            return;
          }
          showError(null);
          if (check.value !== currentVal) {
            callbacks.onParameterChange(param.id, check.value);
          }
        };
        input.addEventListener('change', commitText);
        input.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            commitText();
          }
        });
        group.appendChild(input);
      }
    }

    if (isEdit && callbacks.onRemoveParameter) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'pd-btn-mini';
      rmBtn.textContent = '×';
      rmBtn.setAttribute('data-pd-param-remove', param.id);
      rmBtn.setAttribute('aria-label', `Remove parameter ${param.label}`);
      rmBtn.addEventListener('click', () => {
        callbacks.onRemoveParameter?.(param.id);
      });
      group.appendChild(rmBtn);
    }

    controlsWrap.appendChild(group);
  }

  container.appendChild(controlsWrap);

  if (anyModified) {
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'pd-btn-mini pd-param-reset-btn';
    resetBtn.setAttribute('data-pd-param-reset', 'true');
    resetBtn.textContent = 'Reset Parameters';
    resetBtn.addEventListener('click', () => {
      showError(null);
      callbacks.onResetParameters();
    });
    container.appendChild(resetBtn);
  }

  if (isEdit && callbacks.onAddParameter) {
    const isOpen = formOpenState.get(container) ?? false;
    if (isOpen) {
      const form = document.createElement('div');
      form.className = 'pd-param-add-form';

      const idInput = document.createElement('input');
      idInput.type = 'text';
      idInput.className = 'pd-input pd-param-form-input';
      idInput.placeholder = 'id (e.g. target)';
      idInput.setAttribute('aria-label', 'New parameter ID');
      idInput.setAttribute('data-pd-param-new-id', 'true');

      const labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.className = 'pd-input pd-param-form-input';
      labelInput.placeholder = 'Label (e.g. Target)';
      labelInput.setAttribute('aria-label', 'New parameter label');
      labelInput.setAttribute('data-pd-param-new-label', 'true');

      const typeSel = document.createElement('select');
      typeSel.className = 'pd-select';
      typeSel.setAttribute('aria-label', 'New parameter type');
      typeSel.setAttribute('data-pd-param-new-type', 'true');
      for (const [val, lbl] of [
        ['string', 'Text'],
        ['number', 'Number'],
        ['boolean', 'Boolean'],
        ['date', 'Date'],
      ] as const) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = lbl;
        typeSel.appendChild(opt);
      }

      const defaultInput = document.createElement('input');
      defaultInput.type = 'text';
      defaultInput.className = 'pd-input pd-param-form-input';
      defaultInput.placeholder = 'Default value';
      defaultInput.setAttribute('aria-label', 'New parameter default value');
      defaultInput.setAttribute('data-pd-param-new-default', 'true');

      const allowedInput = document.createElement('input');
      allowedInput.type = 'text';
      allowedInput.className = 'pd-input pd-param-form-input';
      allowedInput.placeholder = 'Allowed values (comma-separated, optional)';
      allowedInput.setAttribute('aria-label', 'Allowed values');
      allowedInput.setAttribute('data-pd-param-new-allowed', 'true');

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'pd-btn pd-btn-primary pd-param-add-confirm';
      addBtn.textContent = 'Add';
      addBtn.setAttribute('data-pd-param-add-confirm', 'true');
      addBtn.addEventListener('click', () => {
        const id = idInput.value.trim();
        const label = labelInput.value.trim() || id;
        const type = typeSel.value as DeckParameterType;
        if (!id) {
          showError('Parameter ID is required.');
          return;
        }
        const rawDef = defaultInput.value.trim();
        let defaultValue: DeckParameterValue;
        if (type === 'number') {
          const n = Number(rawDef);
          if (!Number.isFinite(n)) {
            showError('Default value must be a finite number.');
            return;
          }
          defaultValue = n;
        } else if (type === 'boolean') {
          defaultValue = rawDef.toLowerCase() === 'true';
        } else {
          if (!rawDef) {
            showError('Default value is required.');
            return;
          }
          defaultValue = rawDef;
        }

        const rawAllowed = allowedInput.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        let allowedValues: DeckParameterValue[] | undefined;
        if (rawAllowed.length > 0 && type !== 'boolean') {
          if (type === 'number') {
            const nums = rawAllowed.map(Number);
            if (nums.some((n) => !Number.isFinite(n))) {
              showError('Allowed values must be finite numbers.');
              return;
            }
            allowedValues = nums;
          } else {
            allowedValues = rawAllowed;
          }
        }

        const param: DeckParameterConfig = {
          id,
          label,
          type,
          defaultValue,
          ...(allowedValues ? { allowedValues } : {}),
        };
        const check = validateParameterValue(param, defaultValue);
        if (!check.valid) {
          showError(check.error);
          return;
        }
        showError(null);
        formOpenState.set(container, false);
        callbacks.onAddParameter?.(param);
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'pd-btn-mini';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        formOpenState.set(container, false);
        renderParameterBar(container, parameters, values, callbacks);
      });

      form.append(idInput, labelInput, typeSel, defaultInput, allowedInput, addBtn, cancelBtn);
      container.appendChild(form);
    } else {
      const addToggle = document.createElement('button');
      addToggle.type = 'button';
      addToggle.className = 'pd-btn-mini pd-param-add-toggle';
      addToggle.setAttribute('data-pd-param-add-toggle', 'true');
      addToggle.textContent = '+ Add Parameter';
      addToggle.addEventListener('click', () => {
        formOpenState.set(container, true);
        renderParameterBar(container, parameters, values, callbacks);
        container.querySelector<HTMLInputElement>('[data-pd-param-new-id="true"]')?.focus();
      });
      container.appendChild(addToggle);
    }
  }

  container.appendChild(errorBanner);

  if (activeParamId) {
    const nextInput = container.querySelector<HTMLElement>(
      `[data-pd-param-input="${activeParamId}"]`
    );
    nextInput?.focus();
  }
}
