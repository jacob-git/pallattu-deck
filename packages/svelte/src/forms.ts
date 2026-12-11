import { PallattuForm, type PallattuFormOptions } from '@pallattu/forms';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuForm` Svelte action. */
export type PallattuFormActionParams = PallattuFormOptions & InstanceCallback<PallattuForm>;

/**
 * Svelte action mounting a standalone `@pallattu/forms` renderer onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuForm(
  node: HTMLElement,
  params: PallattuFormActionParams
): SvelteActionReturn<PallattuFormActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, ...initialOptions } = params;
  const instance = new PallattuForm(node, initialOptions);
  onInstance?.(instance);

  return {
    update(nextParams) {
      const { onInstance: nextOnInstance, ...nextOptions } = nextParams;
      if (nextOnInstance && nextOnInstance !== onInstance) {
        onInstance = nextOnInstance;
        onInstance(instance);
      }
      instance.update(nextOptions);
    },
    destroy() {
      instance.destroy();
      onInstance?.(null);
    },
  };
}
