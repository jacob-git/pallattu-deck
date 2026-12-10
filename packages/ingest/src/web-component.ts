import type {
  ColumnMappingPreset,
  IngestBatchCommitResponse,
  IngestBatchPayload,
  IngestCommitProgress,
  IngestCommitResult,
  IngestSchema,
  IngestValidationResult,
  ParsedIngestTable,
} from './types.js';
import type {
  IngestDirection,
  IngestWizardSnapshot,
  IngestWizardStep,
  PallattuIngestOptions,
} from './ui-types.js';
import { PallattuIngest } from './wizard.js';

export interface PallattuIngestElementAttributes {
  theme?: 'light' | 'dark' | (string & {});
  dir?: IngestDirection;
  'batch-size'?: number | string;
  'max-concurrent'?: number | string;
  'max-retries'?: number | string;
  options?: string;
}

const DARK_THEME_VARS: Record<string, string> = {
  '--pd-bg': '#020617',
  '--pd-surface': '#0f172a',
  '--pd-surface-subtle': '#1e293b',
  '--pd-border': '#334155',
  '--pd-text': '#f8fafc',
  '--pd-text-muted': '#cbd5e1',
  '--pd-accent': '#3b82f6',
};

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

function parseJsonOptions(raw: string): Partial<PallattuIngestOptions> {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('<pallattu-ingest> options JSON must be an object.');
  }
  return parsed as Partial<PallattuIngestOptions>;
}

function parsePositiveIntAttr(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : undefined;
}

export class PallattuIngestElement extends BaseElement {
  static observedAttributes = [
    'theme',
    'dir',
    'batch-size',
    'max-concurrent',
    'max-retries',
    'options',
  ];

  private _ingest: PallattuIngest | null = null;
  private _schema: IngestSchema | undefined;
  private _options: Partial<PallattuIngestOptions> | undefined;
  private _onCommit: PallattuIngestOptions['onCommit'] | undefined;
  private _savedSnapshot: IngestWizardSnapshot | undefined;
  private _hasSnapshot = false;
  private _themeName: string | undefined;

  get ingest(): PallattuIngest | null {
    return this._ingest;
  }

  get schema(): IngestSchema | undefined {
    return this._schema ?? this._options?.schema;
  }

  set schema(value: IngestSchema | undefined) {
    this._schema = value;
    if (this._ingest) {
      this._ingest.update(this.buildResolvedOptions());
    }
  }

  get options(): Partial<PallattuIngestOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<PallattuIngestOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonOptions(value) : value;
    this._hasSnapshot = false;
    if (this._ingest) {
      this._ingest.update(this.buildResolvedOptions());
    }
  }

  get onCommit(): PallattuIngestOptions['onCommit'] | undefined {
    return this._onCommit;
  }

  set onCommit(value: PallattuIngestOptions['onCommit'] | undefined) {
    this._onCommit = value;
    if (this._ingest) {
      this._ingest.update(this.buildResolvedOptions());
    }
  }

  connectedCallback(): void {
    if (this._ingest) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._hasSnapshot) {
      const optionsAttr = this.readAttr('options')?.trim();
      if (optionsAttr) {
        this._options = parseJsonOptions(optionsAttr);
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>(
          'script[type="application/json"]'
        );
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          this._options = parseJsonOptions(slotJson);
          scriptSlot?.remove();
        }
      }
    }

    const attrTheme = this.readAttr('theme');
    if (attrTheme !== null) {
      this._themeName = attrTheme.trim() || 'light';
    }
    this.applyThemeAttribute();

    this._ingest = new PallattuIngest(this, this.buildResolvedOptions());
    if (this._hasSnapshot && this._savedSnapshot) {
      this._ingest.restoreSnapshot(this._savedSnapshot);
    }
  }

  disconnectedCallback(): void {
    if (!this._ingest) return;
    this._savedSnapshot = this._ingest.getSnapshot();
    this._hasSnapshot = true;
    this._ingest.destroy();
    this._ingest = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'theme') {
      this._themeName = newValue && newValue.trim() ? newValue.trim() : undefined;
      this.applyThemeAttribute();
      if (this._ingest) {
        this._ingest.update({ theme: this._themeName });
      }
      return;
    }

    if (name === 'options' && newValue && newValue.trim()) {
      this._options = parseJsonOptions(newValue.trim());
      this._hasSnapshot = false;
    }

    if (this._ingest) {
      this._ingest.update(this.buildResolvedOptions());
    }
  }

  private applyThemeAttribute(): void {
    if (typeof this.dataset !== 'undefined' && this.dataset) {
      if (this._themeName) {
        this.dataset.theme = this._themeName;
      } else {
        delete this.dataset.theme;
      }
    }
    if (
      typeof this.style !== 'undefined' &&
      this.style &&
      typeof this.style.setProperty === 'function'
    ) {
      if (this._themeName === 'dark') {
        for (const [prop, val] of Object.entries(DARK_THEME_VARS)) {
          this.style.setProperty(prop, val);
        }
      } else {
        for (const prop of Object.keys(DARK_THEME_VARS)) {
          this.style.removeProperty(prop);
        }
      }
    }
  }

  private emitCustomEvent<T>(name: string, detail: T): void {
    if (typeof CustomEvent === 'undefined' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private readAttr(name: string): string | null {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  private buildResolvedOptions(): PallattuIngestOptions {
    const base = this._options ?? {};
    const schema = this._schema ?? base.schema ?? { fields: [] };
    const dirAttr = this.readAttr('dir');
    const batchSize = parsePositiveIntAttr(this.readAttr('batch-size'));
    const maxConcurrent = parsePositiveIntAttr(this.readAttr('max-concurrent'));
    const maxRetries = parsePositiveIntAttr(this.readAttr('max-retries'));

    const userOnCommit = this._onCommit ?? base.onCommit;
    const userOnStepChange = base.onStepChange;
    const userOnParse = base.onParse;
    const userOnValidationChange = base.onValidationChange;
    const userOnProgress = base.onProgress;
    const userOnComplete = base.onComplete;
    const userOnError = base.onError;
    const userOnPresetSave = base.onPresetSave;

    return {
      ...base,
      schema,
      ...(this._themeName !== undefined ? { theme: this._themeName } : {}),
      ...(dirAttr === 'ltr' || dirAttr === 'rtl' ? { dir: dirAttr } : {}),
      ...(batchSize !== undefined ? { batchSize } : {}),
      ...(maxConcurrent !== undefined ? { maxConcurrent } : {}),
      ...(maxRetries !== undefined ? { maxRetries } : {}),
      ...(userOnCommit
        ? {
            onCommit: (
              payload: IngestBatchPayload
            ): Promise<IngestBatchCommitResponse | void> | IngestBatchCommitResponse | void =>
              userOnCommit(payload),
          }
        : {}),
      onStepChange: (step: IngestWizardStep) => {
        userOnStepChange?.(step);
        this.emitCustomEvent('pi-step-change', { step });
      },
      onParse: (table: ParsedIngestTable) => {
        userOnParse?.(table);
        this.emitCustomEvent('pi-parse', { table });
      },
      onValidationChange: (validation: IngestValidationResult) => {
        userOnValidationChange?.(validation);
        this.emitCustomEvent('pi-validation-change', { validation });
      },
      onProgress: (progress: IngestCommitProgress) => {
        userOnProgress?.(progress);
        this.emitCustomEvent('pi-progress', { progress });
      },
      onComplete: (result: IngestCommitResult) => {
        userOnComplete?.(result);
        this.emitCustomEvent('pi-complete', { result });
      },
      onError: (error: Error) => {
        userOnError?.(error);
        this.emitCustomEvent('pi-error', { error });
      },
      onPresetSave: (preset: ColumnMappingPreset, json: string) => {
        userOnPresetSave?.(preset, json);
        this.emitCustomEvent('pi-preset-save', { preset, json });
      },
    };
  }
}

export function registerPallattuIngestElement(tagName = 'pallattu-ingest'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuIngestElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-ingest': PallattuIngestElement;
  }
}
