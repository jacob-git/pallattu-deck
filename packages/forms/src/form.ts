import { resolveFieldStates } from './conditions.js';
import { parseLocalizedNumber } from './format.js';
import { createFormDom, renderForm, type FormDomHandles } from './render-form.js';
import { FORMS_SCHEMA_VERSION, cloneFormValue } from './serialize.js';
import {
  addArrayItem,
  createInitialValues,
  getDirtyFields,
  getSchemaFields,
  isFormDirty,
  moveArrayItem,
  removeArrayItem,
} from './state.js';
import type { FormDraftPayload, FormFieldError, FormFieldSchema, FormValidationResult } from './types.js';
import { ensureFormStyles } from './ui-styles.js';
import {
  defaultFormMessages,
  type FormMessages,
  type FormTextDirection,
  type FormTheme,
  type PallattuFormOptions,
  type PallattuFormState,
} from './ui-types.js';
import { validateFormAsync, validateFormSync } from './validate.js';

let formInstanceSeq = 1;

export class PallattuForm {
  private readonly container: HTMLElement;
  private readonly instanceId = `pfm-${formInstanceSeq++}`;
  private options: PallattuFormOptions;
  private baselineValues: Record<string, unknown>;
  private values: Record<string, unknown>;
  private stepIndex: number;
  private errors: FormFieldError[] = [];
  private validating = false;
  private asyncSeq = 0;
  private stateVersion = 0;
  private validationAbort: AbortController | null = null;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  private readonly dom: FormDomHandles;
  private readonly onClickBound: (e: MouseEvent) => void;
  private readonly onInputBound: (e: Event) => void;
  private readonly onChangeBound: (e: Event) => void;
  private readonly onSubmitBound: (e: Event) => void;

  constructor(container: HTMLElement, options: PallattuFormOptions) {
    if (typeof document === 'undefined') {
      throw new Error('PallattuForm requires a browser DOM environment.');
    }
    this.container = container;
    this.options = { ...options };
    this.baselineValues = createInitialValues(options.schema, options.initialValues);
    this.values = cloneFormValue(this.baselineValues);
    this.stepIndex = Math.max(0, options.stepIndex ?? 0);

    const rootNode = container.getRootNode?.();
    if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot) {
      ensureFormStyles(rootNode);
    } else {
      ensureFormStyles(container.ownerDocument);
    }

    this.dom = createFormDom(container.ownerDocument);
    this.container.replaceChildren(this.dom.root);

    this.onClickBound = (e) => this.handleClick(e);
    this.onInputBound = (e) => this.handleValueEvent(e, false);
    this.onChangeBound = (e) => this.handleValueEvent(e, true);
    this.onSubmitBound = (e) => {
      e.preventDefault();
      void this.submit();
    };

    this.dom.root.addEventListener('click', this.onClickBound);
    this.dom.root.addEventListener('input', this.onInputBound);
    this.dom.root.addEventListener('change', this.onChangeBound);
    this.dom.root.addEventListener('submit', this.onSubmitBound);

    this.render();
  }

  private getTheme(): FormTheme {
    return this.options.theme ?? 'light';
  }

  private getDirection(): FormTextDirection {
    return this.options.dir ?? 'ltr';
  }

  private getLocale(): string {
    return this.options.locale ?? 'en-US';
  }

  private getMessages(): FormMessages {
    return { ...defaultFormMessages, ...(this.options.messages ?? {}) };
  }

  private announce(message: string): void {
    if (!this.destroyed) {
      this.dom.liveRegion.textContent = message;
    }
  }

  private invalidatePendingValidation(): boolean {
    this.stateVersion += 1;
    this.asyncSeq += 1;
    if (this.validationAbort) {
      this.validationAbort.abort();
      this.validationAbort = null;
    }
    const wasValidating = this.validating;
    this.validating = false;
    return wasValidating;
  }

  private scheduleAutosave(): void {
    if (!this.options.onDraftSave) return;
    if (this.autosaveTimer !== null) clearTimeout(this.autosaveTimer);
    const delay = Math.max(10, this.options.autosaveDebounceMs ?? 250);
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      if (!this.destroyed) {
        this.saveDraft();
      }
    }, delay);
  }

  private emitChange(changedField: string | null): void {
    const dirtyFields = getDirtyFields(this.baselineValues, this.values);
    this.options.onChange?.({
      values: cloneFormValue(this.values),
      changedField,
      dirtyFields,
      dirty: dirtyFields.length > 0,
    });
    this.scheduleAutosave();
  }

  private applyControlValue(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
    const path = el.dataset.fieldPath ?? '';
    const fieldType = el.dataset.fieldType ?? 'text';
    let parsed: unknown = el.value;

    if (fieldType === 'checkbox' && el instanceof HTMLInputElement) {
      parsed = el.checked;
    } else if (fieldType === 'number' || fieldType === 'currency') {
      const trimmed = el.value.trim();
      if (trimmed === '') parsed = '';
      else {
        const num = parseLocalizedNumber(trimmed, this.getLocale());
        parsed = num !== null ? num : el.value;
      }
    }

    if (el.dataset.arrayField && el.dataset.arraySubfield) {
      const arrField = el.dataset.arrayField;
      const idx = Number(el.dataset.arrayIndex ?? '-1');
      const subField = el.dataset.arraySubfield;
      const existing = Array.isArray(this.values[arrField])
        ? cloneFormValue(this.values[arrField] as Array<Record<string, unknown>>)
        : [];
      if (idx >= 0 && idx < existing.length) {
        existing[idx] = { ...existing[idx], [subField]: parsed };
        this.values = { ...this.values, [arrField]: existing };
      }
      return path;
    }

    this.values = { ...this.values, [path]: parsed };
    return path;
  }

  private handleValueEvent(e: Event, isChangeEvent: boolean): void {
    const target = e.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
    if (!target || !target.dataset.fieldPath) return;

    const prevStates = resolveFieldStates(this.options.schema, this.values);
    const changedField = this.applyControlValue(target);
    const wasValidating = this.invalidatePendingValidation();
    const nextStates = resolveFieldStates(this.options.schema, this.values);

    const visibilityOrDisabledChanged =
      JSON.stringify(prevStates) !== JSON.stringify(nextStates);
    const fieldType = target.dataset.fieldType;
    const needsReformat = isChangeEvent && (fieldType === 'number' || fieldType === 'currency');

    this.emitChange(changedField);
    if (visibilityOrDisabledChanged || needsReformat || wasValidating) {
      this.render();
    } else {
      const resetBtn = this.dom.footerEl.querySelector<HTMLButtonElement>('button[data-action="reset"]');
      if (resetBtn) {
        resetBtn.disabled = !isFormDirty(this.baselineValues, this.values);
      }
    }
  }

  private handleClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;

    if (action === 'focus-error') {
      const fieldPath = btn.dataset.targetField;
      if (fieldPath) {
        const escaped = fieldPath.replace(/"/g, '\\"');
        const target = this.dom.root.querySelector<HTMLElement>(`[data-field-path="${escaped}"]`);
        target?.focus();
      }
      return;
    }

    if (action === 'save-draft') {
      this.saveDraft();
      return;
    }
    if (action === 'reset') {
      this.reset();
      return;
    }
    if (action === 'prev-step') {
      this.prevStep();
      return;
    }
    if (action === 'next-step') {
      void this.nextStep();
      return;
    }
    if (action === 'go-step') {
      const idx = Number(btn.dataset.stepIndex ?? '0');
      void this.goToStep(idx);
      return;
    }

    const fieldName = btn.dataset.fieldName;
    if (!fieldName) return;
    const fieldDef = this.findFieldDef(fieldName);
    if (!fieldDef) return;

    if (action === 'array-add') {
      this.values = addArrayItem(this.values, fieldName, fieldDef.items ?? []);
      this.invalidatePendingValidation();
      this.emitChange(fieldName);
      this.render();
    } else if (action === 'array-remove') {
      const idx = Number(btn.dataset.index ?? '-1');
      this.values = removeArrayItem(this.values, fieldName, idx);
      this.invalidatePendingValidation();
      this.emitChange(fieldName);
      this.render();
    } else if (action === 'array-up' || action === 'array-down') {
      const idx = Number(btn.dataset.index ?? '-1');
      this.values = moveArrayItem(this.values, fieldName, idx, action === 'array-up' ? -1 : 1);
      this.invalidatePendingValidation();
      this.emitChange(fieldName);
      this.render();
    }
  }

  private findFieldDef(name: string): FormFieldSchema | undefined {
    const all = getSchemaFields(this.options.schema);
    return all.find((f) => f.name === name);
  }

  update(nextOptions: Partial<PallattuFormOptions>): void {
    if (this.destroyed) return;
    const prevSchema = this.options.schema;
    if (
      nextOptions.schema !== undefined ||
      nextOptions.initialValues !== undefined ||
      nextOptions.locale !== undefined ||
      nextOptions.readOnly !== undefined ||
      nextOptions.stepIndex !== undefined
    ) {
      this.invalidatePendingValidation();
    }
    this.options = { ...this.options, ...nextOptions };
    if (nextOptions.schema && nextOptions.schema !== prevSchema) {
      this.baselineValues = createInitialValues(nextOptions.schema, nextOptions.initialValues);
      this.values = cloneFormValue(this.baselineValues);
      this.stepIndex = Math.max(0, nextOptions.stepIndex ?? 0);
      this.errors = [];
    } else if (nextOptions.stepIndex !== undefined) {
      this.stepIndex = Math.max(0, nextOptions.stepIndex);
    }
    this.render();
  }

  getValues(): Record<string, unknown> {
    return cloneFormValue(this.values);
  }

  setValues(nextValues: Readonly<Record<string, unknown>>): void {
    if (this.destroyed) return;
    this.values = cloneFormValue({ ...this.values, ...nextValues });
    this.invalidatePendingValidation();
    this.emitChange(null);
    this.render();
  }

  setFieldValue(fieldName: string, value: unknown): void {
    this.setValues({ [fieldName]: value });
  }

  private async runValidation(stepOnly: boolean): Promise<{
    result: FormValidationResult;
    snapshot: Record<string, unknown>;
    stepIndex: number;
    current: boolean;
  }> {
    if (this.destroyed) {
      return { result: { valid: false, errors: [] }, snapshot: {}, stepIndex: this.stepIndex, current: false };
    }
    if (this.validationAbort) {
      this.validationAbort.abort();
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this.validationAbort = controller;
    this.asyncSeq += 1;
    const seq = this.asyncSeq;
    const version = this.stateVersion;
    const schema = this.options.schema;
    const locale = this.getLocale();
    const stepIndex = this.stepIndex;
    const snapshot = cloneFormValue(this.values);
    this.validating = true;
    this.render();

    try {
      const res = await validateFormAsync(schema, snapshot, {
        stepIndex: stepOnly ? stepIndex : undefined,
        locale,
        signal: controller?.signal,
      });
      const current =
        !this.destroyed &&
        this.asyncSeq === seq &&
        this.stateVersion === version &&
        !(controller?.signal.aborted);
      if (!current) {
        return { result: { valid: false, errors: [] }, snapshot, stepIndex, current: false };
      }
      if (this.validationAbort === controller) {
        this.validationAbort = null;
      }
      this.errors = res.errors;
      this.validating = false;
      this.render();
      if (!res.valid) {
        this.announce(
          this.getMessages().validationFailedAnnouncement.replace(
            '{count}',
            String(res.errors.length)
          )
        );
        this.dom.errorSummaryEl.focus();
      }
      return { result: res, snapshot, stepIndex, current: true };
    } catch (err) {
      const current =
        !this.destroyed &&
        this.asyncSeq === seq &&
        this.stateVersion === version &&
        !(controller?.signal.aborted);
      if (this.validationAbort === controller) {
        this.validationAbort = null;
      }
      if (current) {
        this.validating = false;
        this.render();
        const error = err instanceof Error ? err : new Error(String(err));
        this.options.onError?.(error);
        throw err;
      }
      return { result: { valid: false, errors: [] }, snapshot, stepIndex, current: false };
    }
  }

  async validate(stepOnly = false): Promise<FormValidationResult> {
    return (await this.runValidation(stepOnly)).result;
  }

  validateSync(stepOnly = false): FormValidationResult {
    if (this.destroyed) return { valid: false, errors: [] };
    const res = validateFormSync(this.options.schema, this.values, {
      stepIndex: stepOnly ? this.stepIndex : undefined,
      locale: this.getLocale(),
    });
    this.errors = res.errors;
    this.render();
    return res;
  }

  async nextStep(): Promise<boolean> {
    if (this.destroyed) return false;
    const steps = this.options.schema.steps ?? [];
    if (this.stepIndex >= steps.length - 1) return false;
    const { result, current } = await this.runValidation(true);
    if (!current || !result.valid || this.destroyed) return false;
    this.stepIndex += 1;
    this.errors = [];
    this.render();
    const step = steps[this.stepIndex];
    if (step) {
      this.options.onStepChange?.({
        stepIndex: this.stepIndex,
        stepId: step.id,
        stepTitle: step.title,
      });
      this.announce(
        this.getMessages()
          .stepChangedAnnouncement.replace('{current}', String(this.stepIndex + 1))
          .replace('{title}', step.title)
      );
    }
    return true;
  }

  prevStep(): boolean {
    if (this.destroyed) return false;
    const steps = this.options.schema.steps ?? [];
    if (this.stepIndex <= 0) return false;
    this.invalidatePendingValidation();
    this.stepIndex -= 1;
    this.errors = [];
    this.render();
    const step = steps[this.stepIndex];
    if (step) {
      this.options.onStepChange?.({
        stepIndex: this.stepIndex,
        stepId: step.id,
        stepTitle: step.title,
      });
    }
    return true;
  }

  async goToStep(targetIndex: number): Promise<boolean> {
    if (this.destroyed) return false;
    const steps = this.options.schema.steps ?? [];
    if (targetIndex < 0 || targetIndex >= steps.length || targetIndex === this.stepIndex) {
      return false;
    }
    if (targetIndex > this.stepIndex) {
      const { result, current } = await this.runValidation(true);
      if (!current || !result.valid || this.destroyed) return false;
    } else {
      this.invalidatePendingValidation();
    }
    this.stepIndex = targetIndex;
    this.errors = [];
    this.render();
    const step = steps[this.stepIndex];
    if (step) {
      this.options.onStepChange?.({
        stepIndex: this.stepIndex,
        stepId: step.id,
        stepTitle: step.title,
      });
    }
    return true;
  }

  async submit(): Promise<boolean> {
    if (this.destroyed || this.options.readOnly) return false;
    const { result, snapshot, stepIndex, current } = await this.runValidation(false);
    if (!current || !result.valid || this.destroyed || this.options.readOnly) return false;
    this.options.onSubmit?.({
      values: cloneFormValue(snapshot),
      stepIndex,
    });
    this.announce(this.getMessages().submittedAnnouncement);
    return true;
  }

  saveDraft(): FormDraftPayload {
    const draft: FormDraftPayload = {
      schemaVersion: FORMS_SCHEMA_VERSION,
      ...(this.options.schema.id ? { formId: this.options.schema.id } : {}),
      stepIndex: this.stepIndex,
      values: cloneFormValue(this.values),
      updatedAt: Date.now(),
    };
    this.options.onDraftSave?.(draft);
    this.announce(this.getMessages().draftSavedAnnouncement);
    return draft;
  }

  loadDraft(draft: FormDraftPayload): void {
    if (this.destroyed) return;
    this.invalidatePendingValidation();
    this.values = createInitialValues(this.options.schema, draft.values);
    const totalSteps = Math.max(1, this.options.schema.steps?.length ?? 1);
    this.stepIndex = Math.max(0, Math.min(totalSteps - 1, draft.stepIndex));
    this.errors = [];
    this.render();
  }

  reset(): void {
    if (this.destroyed) return;
    this.invalidatePendingValidation();
    this.values = cloneFormValue(this.baselineValues);
    this.stepIndex = 0;
    this.errors = [];
    this.render();
    this.emitChange(null);
  }

  setTheme(theme: FormTheme): void {
    this.update({ theme });
  }

  setDirection(dir: FormTextDirection): void {
    this.update({ dir });
  }

  getState(): PallattuFormState {
    const dirtyFields = getDirtyFields(this.baselineValues, this.values);
    return {
      values: cloneFormValue(this.values),
      stepIndex: this.stepIndex,
      totalSteps: Math.max(1, this.options.schema.steps?.length ?? 1),
      dirtyFields,
      dirty: dirtyFields.length > 0,
      errors: [...this.errors],
      valid: this.errors.length === 0,
      validating: this.validating,
    };
  }

  private render(): void {
    if (this.destroyed) return;
    const visibleFields = getSchemaFields(
      this.options.schema,
      this.options.schema.steps?.length ? this.stepIndex : undefined
    );
    const fieldStates = resolveFieldStates(this.options.schema, this.values);
    renderForm(this.dom, {
      instanceId: this.instanceId,
      schema: this.options.schema,
      values: this.values,
      fieldStates,
      stepIndex: this.stepIndex,
      visibleFields,
      errors: this.errors,
      validating: this.validating,
      readOnly: this.options.readOnly ?? false,
      dirty: isFormDirty(this.baselineValues, this.values),
      theme: this.getTheme(),
      dir: this.getDirection(),
      locale: this.getLocale(),
      messages: this.getMessages(),
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.invalidatePendingValidation();
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
    this.dom.root.removeEventListener('click', this.onClickBound);
    this.dom.root.removeEventListener('input', this.onInputBound);
    this.dom.root.removeEventListener('change', this.onChangeBound);
    this.dom.root.removeEventListener('submit', this.onSubmitBound);
    this.container.replaceChildren();
  }
}
