import { PallattuDiff, type PallattuDiffOptions } from '@pallattu/diff';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuDiff` Svelte action. */
export type PallattuDiffActionParams = PallattuDiffOptions & InstanceCallback<PallattuDiff>;

/**
 * Svelte action mounting a standalone `@pallattu/diff` viewer onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuDiff(
  node: HTMLElement,
  params: PallattuDiffActionParams
): SvelteActionReturn<PallattuDiffActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, ...initialOptions } = params;
  const instance = new PallattuDiff(node, initialOptions);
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
