import type {
  ExportArtifact,
  ExportDocument,
  ExportOrientation,
  ExportPdfSize,
  ExportSlideAspect,
} from './types.js';
import type {
  ExportDeliveryMode,
  ExportDirection,
  ExportFormatChoice,
  ExportServerResult,
  PallattuExportOptions,
  PallattuExportState,
} from './ui-types.js';
import { PallattuExport } from './ui.js';

export interface PallattuExportElementAttributes {
  theme?: 'light' | 'dark' | (string & {});
  dir?: ExportDirection;
  format?: ExportFormatChoice;
  mode?: ExportDeliveryMode;
  aspect?: ExportSlideAspect;
  'pdf-size'?: ExportPdfSize;
  orientation?: ExportOrientation;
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

function parseJsonObject<T>(raw: string, label: string): T {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`<pallattu-export> ${label} JSON must be an object.`);
  }
  return parsed as T;
}

export class PallattuExportElement extends BaseElement {
  static observedAttributes = [
    'theme',
    'dir',
    'format',
    'mode',
    'aspect',
    'pdf-size',
    'orientation',
    'options',
  ];

  private _exporter: PallattuExport | null = null;
  private _document: ExportDocument | undefined;
  private _options: Partial<PallattuExportOptions> | undefined;
  private _onServerExport: PallattuExportOptions['onServerExport'] | undefined;
  private _onPrintPreview: PallattuExportOptions['onPrintPreview'] | undefined;
  private _savedState: PallattuExportState | undefined;
  private _hasSavedState = false;
  private _themeName: string | undefined;

  get exporter(): PallattuExport | null {
    return this._exporter;
  }

  get document(): ExportDocument | undefined {
    return this._document ?? this._options?.document;
  }

  set document(value: ExportDocument | undefined) {
    this._document = value;
    this._exporter?.setDocument(value);
  }

  get options(): Partial<PallattuExportOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<PallattuExportOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonObject<Partial<PallattuExportOptions>>(value, 'options') : value;
    this._hasSavedState = false;
    this._exporter?.update(this.buildResolvedOptions());
  }

  get onServerExport(): PallattuExportOptions['onServerExport'] | undefined {
    return this._onServerExport;
  }

  set onServerExport(value: PallattuExportOptions['onServerExport'] | undefined) {
    this._onServerExport = value;
    this._exporter?.update(this.buildResolvedOptions());
  }

  get onPrintPreview(): PallattuExportOptions['onPrintPreview'] | undefined {
    return this._onPrintPreview;
  }

  set onPrintPreview(value: PallattuExportOptions['onPrintPreview'] | undefined) {
    this._onPrintPreview = value;
    this._exporter?.update(this.buildResolvedOptions());
  }

  connectedCallback(): void {
    if (this._exporter) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._hasSavedState) {
      const optionsAttr = this.readAttr('options')?.trim();
      if (optionsAttr) {
        this._options = parseJsonObject<Partial<PallattuExportOptions>>(optionsAttr, 'options');
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>('script[type="application/json"]');
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          const parsed = parseJsonObject<Record<string, unknown>>(slotJson, 'script');
          if (parsed.version === 1 && Array.isArray(parsed.sections)) {
            this._document = parsed as unknown as ExportDocument;
          } else {
            this._options = parsed as unknown as Partial<PallattuExportOptions>;
          }
          scriptSlot?.remove();
        }
      }
    }

    const attrTheme = this.readAttr('theme');
    if (attrTheme !== null) {
      this._themeName = attrTheme.trim() || 'light';
    }
    this.applyThemeAttribute();

    this._exporter = new PallattuExport(this, this.buildResolvedOptions());
    if (this._hasSavedState && this._savedState) {
      this._exporter.setState({ ...this._savedState, busy: false });
    }
  }

  disconnectedCallback(): void {
    if (!this._exporter) return;
    this._savedState = this._exporter.getState();
    this._hasSavedState = true;
    this._exporter.destroy();
    this._exporter = null;
  }

  attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null): void {
    if (name === 'theme') {
      this._themeName = newValue && newValue.trim() ? newValue.trim() : undefined;
      this.applyThemeAttribute();
      this._exporter?.update({ theme: this._themeName });
      return;
    }

    if (name === 'options' && newValue && newValue.trim()) {
      this._options = parseJsonObject<Partial<PallattuExportOptions>>(newValue.trim(), 'options');
      this._hasSavedState = false;
    }

    this._exporter?.update(this.buildResolvedOptions());
  }

  private applyThemeAttribute(): void {
    if (typeof this.dataset !== 'undefined' && this.dataset) {
      if (this._themeName) this.dataset.theme = this._themeName;
      else delete this.dataset.theme;
    }
    if (typeof this.style !== 'undefined' && this.style && typeof this.style.setProperty === 'function') {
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

  private buildResolvedOptions(): PallattuExportOptions {
    const base = this._options ?? {};
    const doc = this._document ?? base.document;
    const dirAttr = this.readAttr('dir');
    const formatAttr = this.readAttr('format');
    const modeAttr = this.readAttr('mode');
    const aspectAttr = this.readAttr('aspect');
    const pdfSizeAttr = this.readAttr('pdf-size');
    const orientationAttr = this.readAttr('orientation');

    const userServer = this._onServerExport ?? base.onServerExport;
    const userPreview = this._onPrintPreview ?? base.onPrintPreview;
    const userComplete = base.onExportComplete;
    const userError = base.onExportError;
    const userCancel = base.onExportCancel;

    return {
      ...base,
      ...(doc ? { document: doc } : {}),
      ...(this._themeName !== undefined ? { theme: this._themeName } : {}),
      ...(dirAttr === 'ltr' || dirAttr === 'rtl' ? { dir: dirAttr } : {}),
      ...(formatAttr === 'pptx' || formatAttr === 'pdf' || formatAttr === 'printHtml'
        ? { defaultFormat: formatAttr }
        : {}),
      ...(modeAttr === 'instant' || modeAttr === 'server' ? { defaultMode: modeAttr } : {}),
      ...(aspectAttr === '16:9' || aspectAttr === '4:3' ? { slideAspect: aspectAttr } : {}),
      ...(pdfSizeAttr === 'letter' || pdfSizeAttr === 'a4' ? { pdfSize: pdfSizeAttr } : {}),
      ...(orientationAttr === 'portrait' || orientationAttr === 'landscape'
        ? { orientation: orientationAttr }
        : {}),
      ...(userServer ? { onServerExport: userServer } : {}),
      ...(userPreview ? { onPrintPreview: userPreview } : {}),
      onExportComplete: (result: {
        format: ExportFormatChoice;
        mode: ExportDeliveryMode;
        artifact?: ExportArtifact;
        html?: string;
        serverResult?: ExportServerResult;
      }) => {
        userComplete?.(result);
        this.emitCustomEvent('pe-export-complete', result);
      },
      onExportError: (error: Error) => {
        userError?.(error);
        this.emitCustomEvent('pe-export-error', { error });
      },
      onExportCancel: () => {
        userCancel?.();
        this.emitCustomEvent('pe-export-cancel', {});
      },
    };
  }
}

export function registerPallattuExportElement(tagName = 'pallattu-export'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuExportElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-export': PallattuExportElement;
  }
}
