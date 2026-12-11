import { PallattuChart, type ChartOptions } from '@pallattu/charts';
import { isBrowserDom, type InstanceCallback, type SvelteActionReturn } from './types.js';

/** Parameters accepted by the `pallattuChart` Svelte action. */
export type PallattuChartActionParams = ChartOptions & InstanceCallback<PallattuChart>;

/**
 * Svelte action mounting a standalone `@pallattu/charts` instance onto a container element.
 * SSR-safe: returns no-op lifecycle hooks when `document` is unavailable.
 */
export function pallattuChart(
  node: HTMLElement,
  params: PallattuChartActionParams
): SvelteActionReturn<PallattuChartActionParams> {
  if (!isBrowserDom()) {
    return {};
  }

  let { onInstance, ...initialOptions } = params;
  const instance = new PallattuChart(node, initialOptions);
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
