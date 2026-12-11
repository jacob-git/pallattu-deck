import { PallattuForm } from './form.js';
import { FORMS_SCHEMA_VERSION } from './serialize.js';
import type { FormDraftPayload, FormSchema } from './types.js';
import type {
  FormChangeEvent,
  FormMessages,
  FormStepChangeEvent,
  FormSubmitEvent,
  FormTextDirection,
  FormTheme,
  PallattuFormOptions,
} from './ui-types.js';

export interface PallattuFormElementAttributes {
  theme?: FormTheme;
  dir?: FormTextDirection;
  locale?: string;
  'read-only'?: boolean | string;
  'step-index'?: number | string;
  config?: string;
}

interface FormReconnectSnapshot {
  values: Record<string, unknown>;
  stepIndex: number;
}

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

function parseJsonConfig(raw: string): Partial<PallattuFormOptions> {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('<pallattu-form> config JSON must be an object.');
  }
  const obj = parsed as Record<string, unknown>;
  if ('schema' in obj && obj.schema && typeof obj.schema === 'object') {
    return obj as unknown as Partial<PallattuFormOptions>;
  }
  if ('fields' in obj || 'steps' in obj || 'schemaVersion' in obj) {
    return { schema: obj as unknown as FormSchema };
  }
  return obj as Partial<PallattuFormOptions>;
}

function parseBoolAttr(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'true' || trimmed === '1') return true;
  if (trimmed === 'false' || trimmed === '0') return false;
  return undefined;
}

function parseIntAttr(raw: string | null): number | undefined {
  if (raw === null) return undefined;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export class PallattuFormElement extends BaseElement {
  static observedAttributes = ['theme', 'dir', 'locale', 'read-only', 'step-index', 'config'];

  private _form: PallattuForm | null = null;
  private _options: Partial<PallattuFormOptions> | undefined;
  private _schema: FormSchema | undefined;
  private _initialValues: Readonly<Record<string, unknown>> | undefined;
  private _stepIndex: number | undefined;
  private _theme: FormTheme | undefined;
  private _dir: FormTextDirection | undefined;
  private _locale: string | undefined;
  private _readOnly: boolean | undefined;
  private _messages: Partial<FormMessages> | undefined;
  private _autosaveDebounceMs: number | undefined;
  private _snapshot: FormReconnectSnapshot | null = null;

  get form(): PallattuForm | null {
    return this._form;
  }

  get options(): Partial<PallattuFormOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<PallattuFormOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonConfig(value) : value;
    this._snapshot = null;
    if (this._form) {
      this._form.update(this.buildResolvedOptions());
    }
  }

  get schema(): FormSchema | undefined {
    return this._schema ?? this._options?.schema;
  }

  set schema(value: FormSchema | undefined) {
    this._schema = value;
    this._snapshot = null;
    if (this._form) {
      this._form.update(this.buildResolvedOptions());
    }
  }

  get initialValues(): Readonly<Record<string, unknown>> | undefined {
    return this._form ? this._form.getValues() : (this._initialValues ?? this._options?.initialValues);
  }

  set initialValues(value: Readonly<Record<string, unknown>> | undefined) {
    this._initialValues = value;
    this._snapshot = null;
    if (this._form && value) {
      this._form.setValues(value);
    }
  }

  get stepIndex(): number | undefined {
    return this._form ? this._form.getState().stepIndex : (this._stepIndex ?? this._options?.stepIndex);
  }

  set stepIndex(value: number | undefined) {
    this._stepIndex = value;
    if (this._form && value !== undefined) {
      this._form.update({ stepIndex: value });
    }
  }

  get theme(): FormTheme | undefined {
    return this._theme ?? this._options?.theme;
  }

  set theme(value: FormTheme | undefined) {
    this._theme = value;
    if (this._form && value) {
      this._form.setTheme(value);
    }
  }

  get dir(): FormTextDirection {
    return this._dir ?? this._options?.dir ?? 'ltr';
  }

  set dir(value: FormTextDirection) {
    this._dir = value;
    if (this._form) {
      this._form.setDirection(value);
    }
  }

  get locale(): string | undefined {
    return this._locale ?? this._options?.locale;
  }

  set locale(value: string | undefined) {
    this._locale = value;
    if (this._form) {
      this._form.update(this.buildResolvedOptions());
    }
  }

  get readOnly(): boolean | undefined {
    return this._readOnly ?? this._options?.readOnly;
  }

  set readOnly(value: boolean | undefined) {
    this._readOnly = value;
    if (this._form) {
      this._form.update(this.buildResolvedOptions());
    }
  }

  get messages(): Partial<FormMessages> | undefined {
    return this._messages ?? this._options?.messages;
  }

  set messages(value: Partial<FormMessages> | undefined) {
    this._messages = value;
    if (this._form) {
      this._form.update(this.buildResolvedOptions());
    }
  }

  get autosaveDebounceMs(): number | undefined {
    return this._autosaveDebounceMs ?? this._options?.autosaveDebounceMs;
  }

  set autosaveDebounceMs(value: number | undefined) {
    this._autosaveDebounceMs = value;
    if (this._form) {
      this._form.update(this.buildResolvedOptions());
    }
  }

  connectedCallback(): void {
    if (this._form) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._snapshot) {
      const configAttr = this.readAttr('config')?.trim();
      if (configAttr) {
        this._options = parseJsonConfig(configAttr);
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>('script[type="application/json"]');
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          this._options = parseJsonConfig(slotJson);
          scriptSlot?.remove();
        }
      }
    }

    const resolved = this.buildResolvedOptions();
    if (this._snapshot) {
      resolved.initialValues = this._snapshot.values;
      resolved.stepIndex = this._snapshot.stepIndex;
    }

    this._form = new PallattuForm(this, resolved);
  }

  disconnectedCallback(): void {
    if (!this._form) return;
    const s = this._form.getState();
    this._snapshot = {
      values: s.values,
      stepIndex: s.stepIndex,
    };
    this._form.destroy();
    this._form = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'config' && newValue && newValue.trim()) {
      this._options = parseJsonConfig(newValue.trim());
      this._snapshot = null;
    }
    if (this._form) {
      this._form.update(this.buildResolvedOptions());
    }
  }

  private emitCustomEvent<T>(name: string, detail: T): void {
    if (typeof CustomEvent === 'undefined' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private readAttr(name: string): string | null {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  private buildResolvedOptions(): PallattuFormOptions {
    const base = this._options ?? {};
    const themeAttr = this.readAttr('theme')?.trim();
    const dirAttr = this.readAttr('dir')?.trim();
    const localeAttr = this.readAttr('locale')?.trim();
    const readOnlyAttr = parseBoolAttr(this.readAttr('read-only'));
    const stepIndexAttr = parseIntAttr(this.readAttr('step-index'));

    const fallbackSchema: FormSchema = {
      schemaVersion: FORMS_SCHEMA_VERSION,
      fields: [],
    };

    const userOnChange = base.onChange;
    const userOnStepChange = base.onStepChange;
    const userOnDraftSave = base.onDraftSave;
    const userOnSubmit = base.onSubmit;
    const userOnError = base.onError;

    const theme =
      this._theme ??
      (themeAttr === 'light' || themeAttr === 'dark' ? themeAttr : base.theme);
    const dir =
      this._dir ??
      (dirAttr === 'ltr' || dirAttr === 'rtl' ? dirAttr : base.dir);
    const locale = this._locale ?? (localeAttr || base.locale);
    const readOnly = this._readOnly ?? readOnlyAttr ?? base.readOnly;
    const stepIndex = this._stepIndex ?? stepIndexAttr ?? base.stepIndex;

    return {
      ...base,
      schema: this._schema ?? base.schema ?? fallbackSchema,
      initialValues: this._initialValues ?? base.initialValues,
      ...(theme ? { theme } : {}),
      ...(dir ? { dir } : {}),
      ...(locale ? { locale } : {}),
      ...(readOnly !== undefined ? { readOnly } : {}),
      ...(stepIndex !== undefined ? { stepIndex } : {}),
      ...(this._messages ?? base.messages ? { messages: this._messages ?? base.messages } : {}),
      ...((this._autosaveDebounceMs ?? base.autosaveDebounceMs) !== undefined
        ? { autosaveDebounceMs: this._autosaveDebounceMs ?? base.autosaveDebounceMs }
        : {}),
      onChange: (event: FormChangeEvent) => {
        userOnChange?.(event);
        this.emitCustomEvent('pfm-change', event);
      },
      onStepChange: (event: FormStepChangeEvent) => {
        userOnStepChange?.(event);
        this.emitCustomEvent('pfm-step-change', event);
      },
      onDraftSave: (draft: FormDraftPayload) => {
        userOnDraftSave?.(draft);
        this.emitCustomEvent('pfm-draft-save', draft);
      },
      onSubmit: (event: FormSubmitEvent) => {
        userOnSubmit?.(event);
        this.emitCustomEvent('pfm-submit', event);
      },
      onError: (error: Error) => {
        userOnError?.(error);
        this.emitCustomEvent('pfm-error', { error });
      },
    };
  }
}

export function registerPallattuFormElement(tagName = 'pallattu-form'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuFormElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-form': PallattuFormElement;
  }
}
