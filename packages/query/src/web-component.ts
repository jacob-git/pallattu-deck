import { PallattuQuery } from './query.js';
import type { QueryAst, QueryFieldSchema } from './types.js';
import type {
  PallattuQueryOptions,
  QueryChangeEvent,
  QueryTextDirection,
  QueryTheme,
  QueryViewMode,
} from './ui-types.js';

export interface PallattuQueryElementAttributes {
  theme?: QueryTheme;
  dir?: QueryTextDirection;
  'view-mode'?: QueryViewMode;
  editable?: boolean | string;
  'show-summary'?: boolean | string;
  options?: string;
}

interface QueryReconnectSnapshot {
  ast: QueryAst;
  viewMode: QueryViewMode;
}

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

function parseJsonOptions(raw: string): Partial<PallattuQueryOptions> {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('<pallattu-query> options JSON must be an object.');
  }
  return parsed as Partial<PallattuQueryOptions>;
}

function parseBoolAttr(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'true' || trimmed === '1') return true;
  if (trimmed === 'false' || trimmed === '0') return false;
  return undefined;
}

export class PallattuQueryElement extends BaseElement {
  static observedAttributes = [
    'theme',
    'dir',
    'view-mode',
    'editable',
    'show-summary',
    'options',
  ];

  private _query: PallattuQuery | null = null;
  private _options: Partial<PallattuQueryOptions> | undefined;
  private _schema: QueryFieldSchema[] | undefined;
  private _ast: QueryAst | undefined;
  private _snapshot: QueryReconnectSnapshot | null = null;

  get query(): PallattuQuery | null {
    return this._query;
  }

  get options(): Partial<PallattuQueryOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<PallattuQueryOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonOptions(value) : value;
    this._snapshot = null;
    if (this._query) {
      this._query.update(this.buildResolvedOptions());
    }
  }

  get schema(): QueryFieldSchema[] | undefined {
    return this._schema ?? this._options?.schema;
  }

  set schema(value: QueryFieldSchema[] | undefined) {
    this._schema = value;
    if (this._query) {
      this._query.update(this.buildResolvedOptions());
    }
  }

  get ast(): QueryAst | undefined {
    return this._query ? this._query.getAst() : (this._ast ?? this._options?.ast);
  }

  set ast(value: QueryAst | undefined) {
    this._ast = value;
    this._snapshot = null;
    if (this._query) {
      this._query.update(this.buildResolvedOptions());
    }
  }

  connectedCallback(): void {
    if (this._query) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._snapshot) {
      const optionsAttr = this.readAttr('options')?.trim();
      if (optionsAttr) {
        this._options = parseJsonOptions(optionsAttr);
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>('script[type="application/json"]');
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          this._options = parseJsonOptions(slotJson);
          scriptSlot?.remove();
        }
      }
    }

    const resolved = this.buildResolvedOptions();
    if (this._snapshot) {
      resolved.ast = this._snapshot.ast;
      resolved.viewMode = this._snapshot.viewMode;
    }

    this._query = new PallattuQuery(this, resolved);
  }

  disconnectedCallback(): void {
    if (!this._query) return;
    const state = this._query.getState();
    this._snapshot = {
      ast: state.ast,
      viewMode: state.viewMode,
    };
    this._query.destroy();
    this._query = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'options' && newValue && newValue.trim()) {
      this._options = parseJsonOptions(newValue.trim());
      this._snapshot = null;
    }
    if (this._query) {
      this._query.update(this.buildResolvedOptions());
    }
  }

  private emitCustomEvent<T>(name: string, detail: T): void {
    if (typeof CustomEvent === 'undefined' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private readAttr(name: string): string | null {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  private buildResolvedOptions(): PallattuQueryOptions {
    const base = this._options ?? {};
    const themeAttr = this.readAttr('theme')?.trim();
    const dirAttr = this.readAttr('dir')?.trim();
    const modeAttr = this.readAttr('view-mode')?.trim();
    const editable = parseBoolAttr(this.readAttr('editable'));
    const showSummary = parseBoolAttr(this.readAttr('show-summary'));

    const userOnChange = base.onChange;
    const userOnError = base.onError;

    return {
      ...base,
      schema: this._schema ?? base.schema ?? [],
      ast: this._ast ?? base.ast,
      ...(themeAttr === 'light' || themeAttr === 'dark' ? { theme: themeAttr } : {}),
      ...(dirAttr === 'ltr' || dirAttr === 'rtl' ? { dir: dirAttr } : {}),
      ...(modeAttr === 'builder' || modeAttr === 'compact' ? { viewMode: modeAttr } : {}),
      ...(editable !== undefined ? { editable } : {}),
      ...(showSummary !== undefined ? { showSummary } : {}),
      onChange: (event: QueryChangeEvent) => {
        userOnChange?.(event);
        this.emitCustomEvent('pq-change', event);
      },
      onError: (error: Error) => {
        userOnError?.(error);
        this.emitCustomEvent('pq-error', { message: error.message });
      },
    };
  }
}

export function registerPallattuQueryElement(tagName = 'pallattu-query'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuQueryElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-query': PallattuQueryElement;
  }
}
