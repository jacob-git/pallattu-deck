import { PallattuDeck } from './core/deck.js';
import type { DatasetDefinition, DeckConfig, DeckMode, DeckTheme } from './core/types.js';

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

export class PallattuDeckElement extends BaseElement {
  static observedAttributes = ['mode', 'theme', 'show-toolbar'];

  private _deck: PallattuDeck | null = null;
  private _config: DeckConfig | string | undefined;
  private _datasets: DatasetDefinition[] = [];
  private _lastMode: DeckMode | null = null;
  private _hasSnapshot = false;

  get deck(): PallattuDeck | null {
    return this._deck;
  }

  get config(): DeckConfig | string | undefined {
    return this._deck ? this._deck.exportConfig() : this._config;
  }

  set config(value: DeckConfig | string | undefined) {
    this._config = value;
    this._hasSnapshot = false;
    if (this._deck && value) {
      this._deck.loadConfig(value);
    }
  }

  get datasets(): DatasetDefinition[] {
    return this._datasets;
  }

  set datasets(value: DatasetDefinition[]) {
    this._datasets = value ?? [];
    if (this._deck) {
      for (const ds of this._datasets) {
        this._deck.registerDataset(ds);
      }
    }
  }

  connectedCallback(): void {
    if (this._deck) return;
    const mode = this._lastMode ?? (this.getAttribute('mode') as DeckMode | null) ?? 'view';
    const theme = this._hasSnapshot
      ? undefined
      : ((this.getAttribute('theme') as DeckTheme | null) ?? undefined);
    const showToolbarAttr = this.getAttribute('show-toolbar');
    const showToolbar = showToolbarAttr === null ? true : showToolbarAttr !== 'false';

    this._deck = new PallattuDeck({
      config: this._config,
      datasets: this._datasets,
      mode,
      theme,
      showToolbar,
    });

    this._deck.on('change', ({ config }) => {
      this.dispatchEvent(new CustomEvent('pd-change', { detail: { config }, bubbles: true }));
    });
    this._deck.on('save', ({ config }) => {
      this.dispatchEvent(new CustomEvent('pd-save', { detail: { config }, bubbles: true }));
    });

    this._deck.mount(this);
  }

  disconnectedCallback(): void {
    if (!this._deck) return;
    this._config = this._deck.exportConfig();
    this._lastMode = this._deck.getMode();
    this._hasSnapshot = true;
    this._deck.destroy();
    this._deck = null;
  }

  attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null): void {
    if (name === 'mode') {
      const resolved: DeckMode = newValue === 'edit' ? 'edit' : 'view';
      if (this._deck) {
        this._deck.setMode(resolved);
      } else {
        this._lastMode = resolved;
      }
      return;
    }

    if (name === 'theme') {
      const resolved: DeckTheme = newValue === 'dark' ? 'dark' : 'light';
      if (this._deck) {
        this._deck.setTheme(resolved);
      } else if (this._config && typeof this._config === 'object') {
        this._config = { ...this._config, theme: resolved };
      }
      return;
    }

    if (name === 'show-toolbar') {
      const resolved = newValue === null ? true : newValue !== 'false';
      if (this._deck) {
        this._deck.setShowToolbar(resolved);
      }
    }
  }
}

export function registerPallattuDeckElement(tagName = 'pallattu-deck'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuDeckElement);
  }
}
