import { formatLocalizedCurrency, formatLocalizedNumber } from './format.js';
import type {
  FormFieldError,
  FormFieldRuntimeState,
  FormFieldSchema,
  FormSchema,
} from './types.js';
import type { FormMessages, FormTextDirection, FormTheme } from './ui-types.js';

export interface FormRenderContext {
  instanceId: string;
  schema: FormSchema;
  values: Readonly<Record<string, unknown>>;
  fieldStates: Readonly<Record<string, FormFieldRuntimeState>>;
  stepIndex: number;
  visibleFields: readonly FormFieldSchema[];
  errors: readonly FormFieldError[];
  validating: boolean;
  readOnly: boolean;
  dirty: boolean;
  theme: FormTheme;
  dir: FormTextDirection;
  locale: string;
  messages: FormMessages;
}

export interface FormDomHandles {
  root: HTMLElement;
  headerEl: HTMLElement;
  stepsEl: HTMLElement;
  errorSummaryEl: HTMLElement;
  fieldsEl: HTMLElement;
  footerEl: HTMLElement;
  liveRegion: HTMLElement;
}

export function createFormDom(doc: Document): FormDomHandles {
  const root = doc.createElement('form');
  root.className = 'pfm-root';
  root.noValidate = true;

  const headerEl = doc.createElement('div');
  const stepsEl = doc.createElement('nav');
  stepsEl.className = 'pfm-steps';

  const errorSummaryEl = doc.createElement('div');
  errorSummaryEl.className = 'pfm-error-summary';
  errorSummaryEl.setAttribute('role', 'alert');
  errorSummaryEl.tabIndex = -1;

  const fieldsEl = doc.createElement('div');
  fieldsEl.className = 'pfm-fields';

  const footerEl = doc.createElement('div');
  footerEl.className = 'pfm-footer';

  const liveRegion = doc.createElement('div');
  liveRegion.className = 'pfm-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  root.appendChild(headerEl);
  root.appendChild(stepsEl);
  root.appendChild(errorSummaryEl);
  root.appendChild(fieldsEl);
  root.appendChild(footerEl);
  root.appendChild(liveRegion);

  return { root, headerEl, stepsEl, errorSummaryEl, fieldsEl, footerEl, liveRegion };
}

function captureFocusKey(root: HTMLElement): string | null {
  const active = root.ownerDocument.activeElement;
  if (!active || !(active instanceof HTMLElement) || !root.contains(active)) return null;
  return active.dataset.pfmFocusKey ?? null;
}

function restoreFocusKey(root: HTMLElement, focusKey: string | null): void {
  if (!focusKey) return;
  const escaped = focusKey.replace(/"/g, '\\"');
  const el = root.querySelector<HTMLElement>(`[data-pfm-focus-key="${escaped}"]`);
  if (el && el !== root.ownerDocument.activeElement) {
    el.focus({ preventScroll: true });
  }
}

function renderSingleField(
  doc: Document,
  field: FormFieldSchema,
  value: unknown,
  fieldPath: string,
  disabled: boolean,
  errorMap: ReadonlyMap<string, string>,
  ctx: FormRenderContext,
  arrayInfo?: { arrayField: string; index: number }
): HTMLElement {
  const fieldWrap = doc.createElement('div');
  fieldWrap.className = 'pfm-field';
  fieldWrap.dataset.fieldWrap = fieldPath;

  const controlId = `${ctx.instanceId}-${fieldPath.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const errorMsg = errorMap.get(fieldPath);
  const errorId = `${controlId}-err`;
  const descId = `${controlId}-desc`;

  if (field.type === 'checkbox') {
    const row = doc.createElement('div');
    row.className = 'pfm-checkbox-row';
    const cb = doc.createElement('input');
    cb.type = 'checkbox';
    cb.id = controlId;
    cb.checked = value === true;
    cb.disabled = disabled || ctx.readOnly;
    cb.dataset.fieldPath = fieldPath;
    cb.dataset.fieldType = 'checkbox';
    if (arrayInfo) {
      cb.dataset.arrayField = arrayInfo.arrayField;
      cb.dataset.arrayIndex = String(arrayInfo.index);
      cb.dataset.arraySubfield = field.name;
    }
    cb.dataset.pfmFocusKey = fieldPath;
    if (errorMsg) cb.setAttribute('aria-invalid', 'true');

    const lbl = doc.createElement('label');
    lbl.className = 'pfm-label';
    lbl.htmlFor = controlId;
    lbl.textContent = field.label;
    if (field.required) {
      const req = doc.createElement('span');
      req.className = 'pfm-required';
      req.textContent = ctx.messages.requiredBadge;
      lbl.appendChild(req);
    }
    row.appendChild(cb);
    row.appendChild(lbl);
    fieldWrap.appendChild(row);
    if (errorMsg) {
      const errEl = doc.createElement('span');
      errEl.id = errorId;
      errEl.className = 'pfm-field-error';
      errEl.textContent = errorMsg;
      fieldWrap.appendChild(errEl);
    }
    return fieldWrap;
  }

  const label = doc.createElement('label');
  label.className = 'pfm-label';
  label.htmlFor = controlId;
  label.textContent = field.label;
  if (field.required) {
    const req = doc.createElement('span');
    req.className = 'pfm-required';
    req.setAttribute('aria-hidden', 'true');
    req.textContent = ctx.messages.requiredBadge;
    label.appendChild(req);
  }
  fieldWrap.appendChild(label);

  const describedBy: string[] = [];
  if (field.description) {
    const descEl = doc.createElement('span');
    descEl.id = descId;
    descEl.className = 'pfm-desc';
    descEl.textContent = field.description;
    fieldWrap.appendChild(descEl);
    describedBy.push(descId);
  }

  let control: HTMLElement;
  if (field.type === 'select') {
    const sel = doc.createElement('select');
    sel.className = 'pfm-select';
    sel.disabled = disabled || ctx.readOnly;
    const emptyOpt = doc.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = field.placeholder ?? 'Select...';
    sel.appendChild(emptyOpt);
    for (const o of field.options ?? []) {
      const opt = doc.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      opt.selected = String(value ?? '') === o.value;
      sel.appendChild(opt);
    }
    control = sel;
  } else if (field.type === 'textarea') {
    const ta = doc.createElement('textarea');
    ta.className = 'pfm-textarea';
    ta.value = value === undefined || value === null ? '' : String(value);
    ta.placeholder = field.placeholder ?? '';
    ta.disabled = disabled || ctx.readOnly;
    control = ta;
  } else if (field.type === 'radio') {
    const group = doc.createElement('div');
    group.setAttribute('role', 'radiogroup');
    group.style.display = 'flex';
    group.style.gap = '12px';
    for (const o of field.options ?? []) {
      const rWrap = doc.createElement('label');
      rWrap.style.display = 'inline-flex';
      rWrap.style.alignItems = 'center';
      rWrap.style.gap = '4px';
      const radio = doc.createElement('input');
      radio.type = 'radio';
      radio.name = controlId;
      radio.value = o.value;
      radio.checked = String(value ?? '') === o.value;
      radio.disabled = disabled || ctx.readOnly;
      radio.dataset.fieldPath = fieldPath;
      radio.dataset.fieldType = 'radio';
      radio.dataset.pfmFocusKey = `${fieldPath}:${o.value}`;
      rWrap.appendChild(radio);
      const span = doc.createElement('span');
      span.textContent = o.label;
      rWrap.appendChild(span);
      group.appendChild(rWrap);
    }
    control = group;
  } else {
    const input = doc.createElement('input');
    input.className = 'pfm-input';
    input.type =
      field.type === 'email'
        ? 'email'
        : field.type === 'date'
          ? 'date'
          : field.type === 'number'
            ? 'number'
            : 'text';
    if (field.type === 'currency' && typeof value === 'number') {
      input.value = formatLocalizedCurrency(value, field.currency ?? 'USD', ctx.locale);
    } else if (field.type === 'number' && typeof value === 'number') {
      input.value = formatLocalizedNumber(value, ctx.locale);
      if (input.type === 'number') input.value = String(value);
    } else {
      input.value = value === undefined || value === null ? '' : String(value);
    }
    input.placeholder = field.placeholder ?? '';
    input.disabled = disabled || ctx.readOnly;
    control = input;
  }

  control.id = controlId;
  if (field.type !== 'radio') {
    control.dataset.fieldPath = fieldPath;
    control.dataset.fieldType = field.type;
    control.dataset.pfmFocusKey = fieldPath;
    if (arrayInfo) {
      control.dataset.arrayField = arrayInfo.arrayField;
      control.dataset.arrayIndex = String(arrayInfo.index);
      control.dataset.arraySubfield = field.name;
    }
    if (field.required) control.setAttribute('aria-required', 'true');
    if (errorMsg) {
      control.setAttribute('aria-invalid', 'true');
      describedBy.push(errorId);
    }
    if (describedBy.length > 0) {
      control.setAttribute('aria-describedby', describedBy.join(' '));
    }
  }
  fieldWrap.appendChild(control);

  if (errorMsg) {
    const errEl = doc.createElement('span');
    errEl.id = errorId;
    errEl.className = 'pfm-field-error';
    errEl.textContent = errorMsg;
    fieldWrap.appendChild(errEl);
  }

  return fieldWrap;
}

function renderArrayField(
  doc: Document,
  field: FormFieldSchema,
  disabled: boolean,
  errorMap: ReadonlyMap<string, string>,
  ctx: FormRenderContext
): HTMLElement {
  const wrap = doc.createElement('div');
  wrap.className = 'pfm-array';
  wrap.dataset.fieldWrap = field.name;

  const header = doc.createElement('div');
  header.style.display = 'flex';
  header.style.justifyContent = 'space-between';
  header.style.alignItems = 'center';

  const lbl = doc.createElement('span');
  lbl.className = 'pfm-label';
  lbl.textContent = field.label;
  header.appendChild(lbl);

  const items = Array.isArray(ctx.values[field.name])
    ? (ctx.values[field.name] as Array<Record<string, unknown>>)
    : [];

  const addBtn = doc.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'pfm-btn';
  addBtn.dataset.action = 'array-add';
  addBtn.dataset.fieldName = field.name;
  addBtn.dataset.pfmFocusKey = `array-add:${field.name}`;
  addBtn.textContent = ctx.messages.addItemButton;
  addBtn.disabled =
    disabled ||
    ctx.readOnly ||
    (field.maxItems !== undefined && items.length >= field.maxItems);
  header.appendChild(addBtn);
  wrap.appendChild(header);

  const errMsg = errorMap.get(field.name);
  if (errMsg) {
    const errEl = doc.createElement('span');
    errEl.className = 'pfm-field-error';
    errEl.textContent = errMsg;
    wrap.appendChild(errEl);
  }

  for (let idx = 0; idx < items.length; idx++) {
    const rowData = items[idx] ?? {};
    const rowCard = doc.createElement('div');
    rowCard.className = 'pfm-array-item';
    rowCard.dataset.arrayIndex = String(idx);

    for (const sub of field.items ?? []) {
      const subPath = `${field.name}[${idx}].${sub.name}`;
      rowCard.appendChild(
        renderSingleField(doc, sub, rowData[sub.name], subPath, disabled, errorMap, ctx, {
          arrayField: field.name,
          index: idx,
        })
      );
    }

    const ctrlRow = doc.createElement('div');
    ctrlRow.className = 'pfm-array-item-controls';

    const mkCtrlBtn = (action: string, text: string, btnDisabled: boolean) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'pfm-btn';
      b.dataset.action = action;
      b.dataset.fieldName = field.name;
      b.dataset.index = String(idx);
      b.dataset.pfmFocusKey = `${action}:${field.name}:${idx}`;
      b.textContent = text;
      b.disabled = disabled || ctx.readOnly || btnDisabled;
      ctrlRow.appendChild(b);
    };

    mkCtrlBtn('array-up', ctx.messages.moveUpButton, idx === 0);
    mkCtrlBtn('array-down', ctx.messages.moveDownButton, idx >= items.length - 1);
    mkCtrlBtn('array-remove', ctx.messages.removeItemButton, false);

    rowCard.appendChild(ctrlRow);
    wrap.appendChild(rowCard);
  }

  return wrap;
}

export function renderForm(dom: FormDomHandles, ctx: FormRenderContext): void {
  const doc = dom.root.ownerDocument;
  const focusKey = captureFocusKey(dom.root);

  dom.root.dataset.theme = ctx.theme;
  dom.root.dir = ctx.dir;
  dom.root.setAttribute('aria-label', ctx.schema.title ?? ctx.messages.regionLabel);

  // Header
  dom.headerEl.replaceChildren();
  if (ctx.schema.title) {
    const h = doc.createElement('h2');
    h.className = 'pfm-title';
    h.textContent = ctx.schema.title;
    dom.headerEl.appendChild(h);
  }

  // Wizard Steps
  const steps = ctx.schema.steps ?? [];
  dom.stepsEl.hidden = steps.length <= 1;
  dom.stepsEl.replaceChildren();
  if (steps.length > 1) {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'pfm-step-pill';
      btn.dataset.action = 'go-step';
      btn.dataset.stepIndex = String(i);
      btn.dataset.pfmFocusKey = `step:${i}`;
      btn.textContent = `${i + 1}. ${step.title}`;
      if (i === ctx.stepIndex) btn.setAttribute('aria-current', 'step');
      dom.stepsEl.appendChild(btn);
    }
  }

  // Error Summary
  dom.errorSummaryEl.replaceChildren();
  dom.errorSummaryEl.hidden = ctx.errors.length === 0;
  if (ctx.errors.length > 0) {
    const heading = doc.createElement('h3');
    heading.textContent = ctx.messages.errorSummaryHeading.replace(
      '{count}',
      String(ctx.errors.length)
    );
    dom.errorSummaryEl.appendChild(heading);

    const list = doc.createElement('ul');
    for (const err of ctx.errors) {
      const li = doc.createElement('li');
      const linkBtn = doc.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'pfm-err-link';
      linkBtn.dataset.action = 'focus-error';
      linkBtn.dataset.targetField = err.field;
      linkBtn.textContent = err.message;
      li.appendChild(linkBtn);
      list.appendChild(li);
    }
    dom.errorSummaryEl.appendChild(list);
  }

  // Fields
  const errorMap = new Map<string, string>();
  for (const err of ctx.errors) {
    if (!errorMap.has(err.field)) errorMap.set(err.field, err.message);
  }

  dom.fieldsEl.replaceChildren();
  for (const field of ctx.visibleFields) {
    const state = ctx.fieldStates[field.name];
    if (state && !state.visible) continue;
    const disabled = state?.disabled ?? false;

    if (field.type === 'array') {
      dom.fieldsEl.appendChild(renderArrayField(doc, field, disabled, errorMap, ctx));
    } else {
      dom.fieldsEl.appendChild(
        renderSingleField(doc, field, ctx.values[field.name], field.name, disabled, errorMap, ctx)
      );
    }
  }

  // Footer controls (update in place when action list matches so mousedown -> blur -> click is never dropped)
  const leftSpecs: Array<{ action: string; label: string; primary: boolean; disabled: boolean; type: 'button' | 'submit' }> = [];
  const rightSpecs: Array<{ action: string; label: string; primary: boolean; disabled: boolean; type: 'button' | 'submit' }> = [];

  if (!ctx.readOnly) {
    leftSpecs.push({ action: 'save-draft', label: ctx.messages.saveDraftButton, primary: false, disabled: false, type: 'button' });
    leftSpecs.push({ action: 'reset', label: ctx.messages.resetButton, primary: false, disabled: !ctx.dirty, type: 'button' });
  }

  const totalSteps = Math.max(1, steps.length);
  if (steps.length > 1 && ctx.stepIndex > 0) {
    rightSpecs.push({ action: 'prev-step', label: ctx.messages.backButton, primary: false, disabled: false, type: 'button' });
  }
  if (steps.length > 1 && ctx.stepIndex < totalSteps - 1) {
    rightSpecs.push({ action: 'next-step', label: ctx.messages.nextButton, primary: true, disabled: ctx.validating, type: 'button' });
  } else if (!ctx.readOnly) {
    rightSpecs.push({
      action: 'submit',
      label: ctx.validating ? ctx.messages.validatingAsync : ctx.messages.submitButton,
      primary: true,
      disabled: ctx.validating,
      type: 'submit',
    });
  }

  const footerSig = [
    ...leftSpecs.map((s) => `L:${s.action}`),
    ...rightSpecs.map((s) => `R:${s.action}`),
  ].join('|');

  const syncFooterBtn = (
    b: HTMLButtonElement,
    spec: { action: string; label: string; primary: boolean; disabled: boolean; type: 'button' | 'submit' }
  ) => {
    b.type = spec.type;
    b.className = spec.primary ? 'pfm-btn pfm-btn-primary' : 'pfm-btn';
    b.dataset.action = spec.action;
    b.dataset.pfmFocusKey = `footer:${spec.action}`;
    b.textContent = spec.label;
    b.disabled = spec.disabled;
  };

  if (dom.footerEl.dataset.footerSig === footerSig) {
    for (const spec of [...leftSpecs, ...rightSpecs]) {
      const existing = dom.footerEl.querySelector<HTMLButtonElement>(`button[data-action="${spec.action}"]`);
      if (existing) syncFooterBtn(existing, spec);
    }
  } else {
    dom.footerEl.dataset.footerSig = footerSig;
    dom.footerEl.replaceChildren();
    const left = doc.createElement('div');
    left.className = 'pfm-btn-group';
    const right = doc.createElement('div');
    right.className = 'pfm-btn-group';
    for (const spec of leftSpecs) {
      const b = doc.createElement('button');
      syncFooterBtn(b, spec);
      left.appendChild(b);
    }
    for (const spec of rightSpecs) {
      const b = doc.createElement('button');
      syncFooterBtn(b, spec);
      right.appendChild(b);
    }
    dom.footerEl.appendChild(left);
    dom.footerEl.appendChild(right);
  }

  restoreFocusKey(dom.root, focusKey);
}
