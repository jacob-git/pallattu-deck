import { PallattuExport, type PallattuExportOptions } from '@pallattu/export';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuExport` Svelte action. */
export type PallattuExportActionParams = PallattuExportOptions & InstanceCallback<PallattuExport>;

/**
 * Svelte action mounting a standalone `@pallattu/export` panel onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuExport(
  node: HTMLElement,
  params: PallattuExportActionParams = {}
): SvelteActionReturn<PallattuExportActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, ...initialOptions } = params;
  const instance = new PallattuExport(node, initialOptions);
  onInstance?.(instance);

  return {
    update(nextParams = {}) {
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
