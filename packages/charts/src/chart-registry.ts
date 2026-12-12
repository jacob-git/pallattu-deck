import type { ChartRenderContext } from './svg-helpers.js';
import type {
  ChartDatum,
  ChartOptions,
  ChartRenderMeta,
  ChartSeries,
  ChartType,
  ChartViewport,
} from './types.js';

export interface ChartRenderDispatchDeps {
  options: ChartOptions;
  ctx: ChartRenderContext;
  data: ChartDatum[];
  width: number;
  height: number;
  prevLegendH: number;
  prevNavH: number;
  viewport: ChartViewport;
  canvasEl: HTMLElement;
  navigatorEl: HTMLElement;
  resetZoomBtn: HTMLButtonElement;
  downsampleBadgeEl: HTMLElement;
  resolveSeries: () => ChartSeries[];
  getSeriesColor: (series: ChartSeries, fallbackIndex: number) => string;
  setViewport: (next: ChartViewport) => void;
  getRenderMeta: () => ChartRenderMeta;
  setRenderMeta: (meta: ChartRenderMeta) => void;
  clearIncrementalHandle: () => void;
}

export type ChartBodyRenderer = (deps: ChartRenderDispatchDeps) => void;

export interface ChartRendererEntry {
  type: ChartType;
  render: ChartBodyRenderer;
  allowEmptyData?: (options: ChartOptions) => boolean;
}

export interface ChartRenderInterceptor {
  id: string;
  priority?: number;
  render: (deps: ChartRenderDispatchDeps) => boolean;
}

export interface ChartCoreConfig {
  renderers?: readonly ChartRendererEntry[];
  interceptors?: readonly ChartRenderInterceptor[];
}

const REGISTRY_STORE_SYMBOL = Symbol.for('@pallattu/charts/registry/v1');

interface ChartRegistryStore {
  renderers: Map<ChartType, ChartRendererEntry>;
  interceptors: Map<string, ChartRenderInterceptor>;
}

function getSharedRegistryStore(): ChartRegistryStore {
  const host = globalThis as Record<symbol, ChartRegistryStore | undefined>;
  let store = host[REGISTRY_STORE_SYMBOL];
  if (!store) {
    store = {
      renderers: new Map<ChartType, ChartRendererEntry>(),
      interceptors: new Map<string, ChartRenderInterceptor>(),
    };
    host[REGISTRY_STORE_SYMBOL] = store;
  }
  return store;
}

const sharedStore = getSharedRegistryStore();
const globalRendererRegistry = sharedStore.renderers;
const globalInterceptorRegistry = sharedStore.interceptors;

/** Registers one or more chart type renderers in the global chart registry. */
export function registerChartRenderers(entries: readonly ChartRendererEntry[]): void {
  for (const entry of entries) {
    globalRendererRegistry.set(entry.type, entry);
  }
}

/** Registers an optional render interceptor (for example canvas plot mode or small-multiple facets). */
export function registerChartInterceptor(interceptor: ChartRenderInterceptor): void {
  globalInterceptorRegistry.set(interceptor.id, interceptor);
}

/** Removes registered chart types (or clears the global registry when omitted). */
export function unregisterChartRenderers(types?: readonly ChartType[]): void {
  if (!types) {
    globalRendererRegistry.clear();
    return;
  }
  for (const type of types) {
    globalRendererRegistry.delete(type);
  }
}

/** Removes all global interceptors or a specific interceptor by id. */
export function unregisterChartInterceptors(id?: string): void {
  if (!id) {
    globalInterceptorRegistry.clear();
    return;
  }
  globalInterceptorRegistry.delete(id);
}

export function getRegisteredChartRenderer(type: ChartType): ChartRendererEntry | undefined {
  return globalRendererRegistry.get(type);
}

export function isChartTypeRegistered(type: ChartType): boolean {
  return globalRendererRegistry.has(type);
}

export function getRegisteredChartTypes(): ChartType[] {
  return Array.from(globalRendererRegistry.keys());
}

export function resolveChartRenderer(
  type: ChartType,
  localRenderers?: ReadonlyMap<ChartType, ChartRendererEntry>
): ChartRendererEntry | undefined {
  return localRenderers?.get(type) ?? globalRendererRegistry.get(type);
}

export function runChartInterceptors(
  deps: ChartRenderDispatchDeps,
  localInterceptors?: readonly ChartRenderInterceptor[]
): boolean {
  if (globalInterceptorRegistry.size === 0 && (!localInterceptors || localInterceptors.length === 0)) {
    return false;
  }
  const merged = new Map<string, ChartRenderInterceptor>();
  for (const [id, entry] of globalInterceptorRegistry.entries()) {
    merged.set(id, entry);
  }
  if (localInterceptors) {
    for (const entry of localInterceptors) {
      merged.set(entry.id, entry);
    }
  }
  const ordered = Array.from(merged.values()).sort(
    (a, b) => (a.priority ?? 100) - (b.priority ?? 100)
  );
  for (const interceptor of ordered) {
    if (interceptor.render(deps)) {
      return true;
    }
  }
  return false;
}

const CHART_TYPE_SUBPATH_HINTS: Record<ChartType, string> = {
  bar: '@pallattu/charts/cartesian',
  stackedBar: '@pallattu/charts/cartesian',
  normalizedStackedBar: '@pallattu/charts/cartesian',
  line: '@pallattu/charts/cartesian',
  area: '@pallattu/charts/cartesian',
  stackedArea: '@pallattu/charts/cartesian',
  normalizedStackedArea: '@pallattu/charts/cartesian',
  combo: '@pallattu/charts/cartesian',
  horizontalBar: '@pallattu/charts/horizontal-bar',
  horizontalStackedBar: '@pallattu/charts/horizontal-bar',
  horizontalNormalizedStackedBar: '@pallattu/charts/horizontal-bar',
  divergingBar: '@pallattu/charts/horizontal-bar',
  pie: '@pallattu/charts/pie',
  donut: '@pallattu/charts/pie',
  kpi: '@pallattu/charts/kpi',
  scatter: '@pallattu/charts/scatter',
  histogram: '@pallattu/charts/analytical',
  bubble: '@pallattu/charts/analytical',
  heatmap: '@pallattu/charts/analytical',
  waterfall: '@pallattu/charts/analytical',
  boxPlot: '@pallattu/charts/analytical',
  funnel: '@pallattu/charts/funnel',
  treemap: '@pallattu/charts/treemap',
  bullet: '@pallattu/charts/bullet',
  gantt: '@pallattu/charts/gantt',
  sankey: '@pallattu/charts/sankey',
  geoMap: '@pallattu/charts/geo',
  gauge: '@pallattu/charts/gauge',
  radar: '@pallattu/charts/radar',
  dumbbell: '@pallattu/charts/dumbbell',
  calendarHeatmap: '@pallattu/charts/calendar',
  candlestick: '@pallattu/charts/candlestick',
  sunburst: '@pallattu/charts/sunburst',
};

/** Renders an accessible status placeholder when a chart type has not been registered. */
export function renderUnregisteredChartFallback(canvasEl: HTMLElement, type: ChartType): void {
  const subpathHint = CHART_TYPE_SUBPATH_HINTS[type] ?? '@pallattu/charts';
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  box.setAttribute('data-pc-unregistered-type', type);
  box.style.display = 'flex';
  box.style.flexDirection = 'column';
  box.style.alignItems = 'center';
  box.style.justifyContent = 'center';
  box.style.gap = '4px';
  box.style.height = '100%';
  box.style.padding = '16px';
  box.style.textAlign = 'center';
  box.style.fontSize = '13px';
  box.style.color = 'var(--pd-text-muted, #64748b)';

  const heading = document.createElement('strong');
  heading.style.color = 'var(--pd-text, #0f172a)';
  heading.style.fontWeight = '600';
  heading.textContent = `Chart renderer "${type}" is not registered.`;

  const detail = document.createElement('span');
  detail.style.fontSize = '12px';
  detail.textContent = `Register it with registerChartRenderers(...) or import from "${subpathHint}".`;

  box.append(heading, detail);
  canvasEl.appendChild(box);
}
