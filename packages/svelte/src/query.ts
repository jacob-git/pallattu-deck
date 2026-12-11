import { PallattuQuery, type PallattuQueryOptions } from '@pallattu/query';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuQuery` Svelte action. */
export type PallattuQueryActionParams = PallattuQueryOptions & InstanceCallback<PallattuQuery>;

/**
 * Svelte action mounting a standalone `@pallattu/query` builder onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuQuery(
  node: HTMLElement,
  params: PallattuQueryActionParams
): SvelteActionReturn<PallattuQueryActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, ...initialOptions } = params;
  const instance = new PallattuQuery(node, initialOptions);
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
