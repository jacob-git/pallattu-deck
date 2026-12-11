/** Return contract matching Svelte `use:action` lifecycle hooks. */
export interface SvelteActionReturn<TParams = undefined> {
  update?: (params: TParams) => void;
  destroy?: () => void;
}

/** Structural Svelte action type compatible with Svelte 4 and Svelte 5 with zero external deps. */
export type SvelteAction<TNode extends HTMLElement = HTMLElement, TParams = undefined> = (
  node: TNode,
  params: TParams
) => SvelteActionReturn<TParams>;

/** Optional lifecycle callback exposing the mounted widget instance and null on teardown. */
export interface InstanceCallback<TInstance> {
  onInstance?: (instance: TInstance | null) => void;
}

/** Returns true when DOM globals are available (guards SSR / Node execution). */
export function isBrowserDom(): boolean {
  return typeof document !== 'undefined';
}
