import {
  PallattuDeck,
  type DeckConfig,
  type DeckMode,
  type DeckOptions,
  type FilterRule,
} from '@pallattu/deck';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuDeck` Svelte action. */
export interface PallattuDeckActionParams extends DeckOptions, InstanceCallback<PallattuDeck> {
  onChange?: (config: DeckConfig) => void;
  onModeChange?: (mode: DeckMode) => void;
  onFilterChange?: (filters: FilterRule[]) => void;
}

/**
 * Svelte action mounting `@pallattu/deck` Studio onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuDeck(
  node: HTMLElement,
  params: PallattuDeckActionParams = {}
): SvelteActionReturn<PallattuDeckActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, onChange, onModeChange, onFilterChange, ...prev } = params;
  const deck = new PallattuDeck(prev);

  deck.on('change', ({ config }) => onChange?.(config));
  deck.on('modeChange', ({ mode }) => onModeChange?.(mode));
  deck.on('filterChange', ({ filters }) => onFilterChange?.(filters));

  deck.mount(node);
  onInstance?.(deck);

  return {
    update(next = {}) {
      const {
        onInstance: nextOnInstance,
        onChange: nextOnChange,
        onModeChange: nextOnModeChange,
        onFilterChange: nextOnFilterChange,
        ...rest
      } = next;

      onChange = nextOnChange;
      onModeChange = nextOnModeChange;
      onFilterChange = nextOnFilterChange;

      if (nextOnInstance && nextOnInstance !== onInstance) {
        onInstance = nextOnInstance;
        onInstance(deck);
      }
      if (rest.mode && rest.mode !== prev.mode) {
        deck.setMode(rest.mode);
      }
      if (rest.theme && rest.theme !== prev.theme) {
        deck.setTheme(rest.theme);
      }
      if (rest.themeTokens !== prev.themeTokens) {
        deck.setThemeTokens(rest.themeTokens);
      }
      if (rest.density && rest.density !== prev.density) {
        deck.setDensity(rest.density);
      }
      if (typeof rest.showToolbar === 'boolean' && rest.showToolbar !== prev.showToolbar) {
        deck.setShowToolbar(rest.showToolbar);
      }
      if (rest.datasets && rest.datasets !== prev.datasets) {
        for (const ds of rest.datasets) {
          deck.registerDataset(ds);
        }
      }
      prev = rest;
    },
    destroy() {
      deck.destroy();
      onInstance?.(null);
    },
  };
}
