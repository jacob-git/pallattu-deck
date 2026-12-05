import type { PallattuTable } from './table.js';
import type { TableCalculatedColumn } from './types.js';

export function openCalculatedColumnEditor(
  root: HTMLElement,
  table: PallattuTable,
  baseKeys: string[]
): void {
  const messages = table.getMessages();
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', messages.calculatedColumns);
  dialog.style.cssText = 'box-sizing:border-box;width:min(28rem,calc(100vw - 2rem));max-height:85vh;color:var(--pd-text,CanvasText);background:var(--pd-surface,Canvas);border:1px solid var(--pd-border,CanvasText);border-radius:8px';
  const form = document.createElement('form');
  form.style.cssText = 'display:grid;gap:.75rem';
  const definitions = table.getCalculatedColumns();
  const picker = document.createElement('select');
  picker.append(new Option(messages.newCalculatedColumn, ''), ...definitions.map((column) => new Option(column.label ?? column.key, column.key)));
  const key = document.createElement('input');
  const label = document.createElement('input');
  const formula = document.createElement('input');
  const format = document.createElement('select');
  format.append(
    new Option(messages.formatDefault, ''), new Option(messages.formatNumber, 'number'),
    new Option(messages.formatCurrency, 'currency'), new Option(messages.formatPercent, 'percent')
  );
  key.required = true;
  formula.required = true;
  formula.maxLength = 1024;
  formula.spellcheck = false;
  formula.dir = 'ltr';
  key.dir = 'ltr';
  for (const control of [picker, key, label, formula, format]) {
    control.style.cssText = 'box-sizing:border-box;min-height:28px;width:100%;color:inherit;background:var(--pd-surface,Canvas);border:1px solid var(--pd-border,CanvasText);border-radius:4px;padding:3px 6px';
  }

  function field(name: string, control: HTMLElement): HTMLLabelElement {
    const wrapper = document.createElement('label');
    wrapper.style.cssText = 'display:grid;gap:.2rem';
    wrapper.append(name, control);
    return wrapper;
  }

  function button(name: string, type: 'button' | 'submit' = 'button'): HTMLButtonElement {
    const control = document.createElement('button');
    control.type = type;
    control.textContent = name;
    control.style.cssText = 'min-height:28px;color:inherit;background:var(--pd-surface-subtle,ButtonFace);border:1px solid var(--pd-border,CanvasText);border-radius:4px;padding:3px 8px';
    return control;
  }

  const available = document.createElement('div');
  const error = document.createElement('div');
  error.setAttribute('role', 'alert');
  const save = button(messages.saveColumn, 'submit');
  const remove = button(messages.removeColumn);
  const cancel = button(messages.cancel);
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:.5rem';
  actions.append(save, remove, cancel);

  function selectColumn(): void {
    const index = definitions.findIndex((column) => column.key === picker.value);
    const existing = definitions[index];
    key.value = existing?.key ?? '';
    key.readOnly = Boolean(existing);
    label.value = existing?.label ?? '';
    formula.value = existing?.formula ?? '';
    format.value = typeof existing?.valueFormat === 'object' ? existing.valueFormat.type : (existing?.valueFormat ?? '');
    const fields = [...baseKeys, ...definitions.slice(0, index < 0 ? definitions.length : index).map((column) => column.key)];
    available.textContent = fields.length ? messages.formulaFields(fields) : messages.noFormulaFields;
    remove.disabled = !existing;
    formula.removeAttribute('aria-invalid');
    error.textContent = table.getCalculatedColumnErrors().get(picker.value) ?? '';
  }

  function commit(next: TableCalculatedColumn[], focus?: HTMLElement): void {
    const errors = table.setCalculatedColumns(next);
    if (errors.size) {
      error.textContent = Array.from(errors.values()).join(' ');
      focus?.setAttribute('aria-invalid', 'true');
      focus?.focus();
      return;
    }
    dialog.close();
  }

  picker.addEventListener('change', selectColumn);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    key.removeAttribute('aria-invalid');
    const previous = definitions.find((column) => column.key === picker.value);
    const formatType = format.value as 'number' | 'currency' | 'percent' | '';
    const next = {
      ...previous,
      key: key.value.trim(),
      label: label.value.trim() || undefined,
      formula: formula.value.trim(),
      valueFormat: typeof previous?.valueFormat === 'object' && previous.valueFormat.type === formatType
        ? previous.valueFormat
        : formatType || undefined,
    };
    const duplicate = !previous && (baseKeys.includes(next.key) || definitions.some((column) => column.key === next.key));
    if (duplicate) {
      key.setAttribute('aria-invalid', 'true');
      key.focus();
      error.textContent = messages.duplicateColumn(next.key);
      return;
    }
    commit(previous ? definitions.map((column) => column === previous ? next : column) : [...definitions, next], formula);
  });
  remove.addEventListener('click', () => commit(definitions.filter((column) => column.key !== picker.value)));
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    dialog.remove();
    root.querySelector<HTMLButtonElement>('[data-pt-calculated-columns]')?.focus();
  }, { once: true });

  form.append(field(messages.calculatedColumnPicker, picker), field(messages.calculatedColumnKey, key),
    field(messages.calculatedColumnLabel, label), field(messages.formula, formula), available,
    field(messages.format, format), error, actions);
  dialog.append(form);
  root.append(dialog);
  selectColumn();
  dialog.showModal();
}
