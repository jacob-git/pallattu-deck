import { PallattuIngest, type PallattuIngestOptions } from '@pallattu/ingest';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuIngest` Svelte action. */
export type PallattuIngestActionParams = PallattuIngestOptions & InstanceCallback<PallattuIngest>;

/**
 * Svelte action mounting a standalone `@pallattu/ingest` wizard onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuIngest(
  node: HTMLElement,
  params: PallattuIngestActionParams
): SvelteActionReturn<PallattuIngestActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, ...initialOptions } = params;
  const instance = new PallattuIngest(node, initialOptions);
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
