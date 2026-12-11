import { PallattuTable, type TableOptions } from '@pallattu/table';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuTable` Svelte action. */
export type PallattuTableActionParams = TableOptions & InstanceCallback<PallattuTable>;

/**
 * Svelte action mounting a standalone `@pallattu/table` instance onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuTable(
  node: HTMLElement,
  params: PallattuTableActionParams
): SvelteActionReturn<PallattuTableActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, ...initialOptions } = params;
  const instance = new PallattuTable(node, initialOptions);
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
