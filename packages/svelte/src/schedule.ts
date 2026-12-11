import { PallattuSchedule, type PallattuScheduleOptions } from '@pallattu/schedule';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuSchedule` Svelte action. */
export type PallattuScheduleActionParams = PallattuScheduleOptions &
  InstanceCallback<PallattuSchedule>;

/**
 * Svelte action mounting a standalone `@pallattu/schedule` timeline onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuSchedule(
  node: HTMLElement,
  params: PallattuScheduleActionParams
): SvelteActionReturn<PallattuScheduleActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, ...initialOptions } = params;
  const instance = new PallattuSchedule(node, initialOptions);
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
