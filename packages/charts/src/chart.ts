import { shouldUseCanvasRenderer } from './canvas-plot-math.js';
import {
  applyChartThemeOverrides,
  createChartDomScaffold,
} from './chart-dom-scaffold.js';
import {
  downloadChartPngDataUrl,
  downloadChartSvgMarkup,
  exportChartPngDataUrlAsync,
  exportChartSvgMarkup,
  positionChartHtmlTooltip,
  positionChartTextTooltip,
} from './chart-export-actions.js';
import {
  executeChartAppendPoints,
  executeChartPatchLatestPoint,
  type ChartStreamingDeps,
} from './chart-streaming.js';
import { downsampleChartData } from './downsample.js';
import {
  DEFAULT_VIEWPORT,
  clampViewport,
  isFullViewport,
  normalizeChartState,
  panViewport,
  zoomViewport,
} from './exploration.js';
import { formatChartValue } from './format.js';
import type { CartesianIncrementalHandle } from './incremental-svg.js';
import { renderNavigatorStrip } from './navigator.js';
import {
  applyPointSelectionChange,
  buildPointSelectionEvent,
  resolveDatumPointKey,
  resolvePointSelectionConfig,
} from './point-selection.js';
import {
  renderBoxPlotChart,
  renderBubbleChart,
  renderHeatmapChart,
  renderHistogramChart,
  renderWaterfallChart,
} from './render-analytical.js';
import { renderCartesianChart } from './render-cartesian.js';
import { renderCanvasPlotChart } from './render-canvas-plot.js';
import { renderFacetedChart } from './render-facets.js';
import { renderHorizontalBarChart } from './render-horizontal-bar.js';
import { renderKpiCard, renderPieOrDonutChart } from './render-pie.js';
import { renderScatterChart } from './render-scatter.js';
import { renderFunnelChart } from './render-funnel.js';
import { renderTreemapChart } from './render-treemap.js';
import { renderBulletChart } from './render-bullet.js';
import { renderSankeyChart } from './render-sankey.js';
import {
  getGeoZoomForCanvas,
  renderGeoMapChart,
  setGeoZoomForCanvas,
  zoomCanvasToGeoRegion,
} from './render-geo-map.js';
import { DEFAULT_GEO_ZOOM, type GeoMapZoomState } from './geo-zoom.js';
import { reconcileHiddenSeries } from './series-state.js';
import type { ChartRenderContext } from './svg-helpers.js';
import type {
  ChartAppendOptions,
  ChartDatum,
  ChartDrillThroughEvent,
  ChartExportOptions,
  ChartIncrementalUpdateResult,
  ChartOptions,
  ChartPatchLatestOptions,
  ChartPointSelectionEvent,
  ChartPointSelectionSource,
  ChartRangeSelection,
  ChartRenderMeta,
  ChartSelectEvent,
  ChartSeries,
  ChartState,
  ChartViewport,
} from './types.js';

export const DEFAULT_CHART_PALETTE = [
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
];

export const CHART_PALETTES: Record<string, string[]> = {
  ocean: ['#2563eb', '#0ea5e9', '#06b6d4', '#14b8a6', '#3b82f6', '#6366f1'],
  emerald: ['#059669', '#10b981', '#34d399', '#0d9488', '#84cc16', '#16a34a'],
  sunset: ['#ea580c', '#f59e0b', '#ef4444', '#ec4899', '#d97706', '#f43f5e'],
  violet: ['#7c3aed', '#8b5cf6', '#a855f7', '#6366f1', '#ec4899', '#c084fc'],
  slate: ['#334155', '#475569', '#64748b', '#94a3b8', '#1e293b', '#0f172a'],
};

export class PallattuChart {
  private container: HTMLElement;
  private options: ChartOptions;
  private rootEl: HTMLElement;
  private canvasEl: HTMLElement;
  private navigatorEl: HTMLElement;
  private legendEl: HTMLElement;
  private tooltipEl: HTMLElement;
  private resetZoomBtn: HTMLButtonElement;
  private clearSelectionBtn: HTMLButtonElement;
  private selectionLiveEl: HTMLElement;
  private downsampleBadgeEl: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private lastCanvasWidth = 0;
  private lastCanvasHeight = 0;
  private hiddenSeries = new Set<string>();
  private viewport: ChartViewport = { ...DEFAULT_VIEWPORT };
  private selectedCategory: unknown = undefined;
  private selectedRange: { start: unknown; end: unknown } | null = null;
  private selectedPointKeys = new Set<string>();
  private pendingFocusPointKey: string | null = null;
  private renderMeta: ChartRenderMeta = {
    originalCount: 0,
    renderedCount: 0,
    downsampled: false,
  };
  private seriesColorRegistry = new Map<string, string>();
  private nextColorIndex = 0;
  private lastPaletteSignature = '';
  private appliedThemeProps: string[] = [];
  private incrementalHandle: CartesianIncrementalHandle | null = null;

  constructor(container: HTMLElement, options: ChartOptions) {
    this.container = container;
    this.options = options;

    const initial = normalizeChartState(
      options.state ?? options.initialState,
      options.selectedCategory
    );
    this.viewport = initial.viewport;
    this.selectedCategory = initial.selectedCategory;
    this.selectedRange = initial.selectedRange ?? null;
    this.selectedPointKeys = new Set(initial.selectedPointKeys ?? []);
    this.hiddenSeries = new Set(initial.hiddenSeries);

    const scaffold = createChartDomScaffold({
      getOptions: () => this.options,
      getViewport: () => this.viewport,
      hasPointSelection: () => this.selectedPointKeys.size > 0,
      onShowMarkTooltip: (bounds, label) => {
        this.showTextTooltip(bounds.left + bounds.width / 2, bounds.top, label);
      },
      onHideTooltip: () => this.hideTooltip(),
      onClearSelection: () => this.clearSelection(),
      onZoomIn: (factor) => this.zoomIn(factor),
      onZoomOut: (factor) => this.zoomOut(factor),
      onPan: (delta) => this.pan(delta),
      onResetZoom: () => this.resetZoom(),
    });
    this.rootEl = scaffold.rootEl;
    this.canvasEl = scaffold.canvasEl;
    this.navigatorEl = scaffold.navigatorEl;
    this.legendEl = scaffold.legendEl;
    this.tooltipEl = scaffold.tooltipEl;
    this.resetZoomBtn = scaffold.resetZoomBtn;
    this.clearSelectionBtn = scaffold.clearSelectionBtn;
    this.selectionLiveEl = scaffold.selectionLiveEl;
    this.downsampleBadgeEl = scaffold.downsampleBadgeEl;
    this.container.appendChild(this.rootEl);
    this.applyThemeOverrides();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (
          this.canvasEl.clientWidth === this.lastCanvasWidth &&
          this.canvasEl.clientHeight === this.lastCanvasHeight
        ) {
          return;
        }
        this.render();
      });
      this.resizeObserver.observe(this.canvasEl);
    }

    this.render();
  }

  update(nextOptions: ChartOptions): void {
    const paletteChanged =
      JSON.stringify(this.options.colors ?? null) !== JSON.stringify(nextOptions.colors ?? null);
    this.options = nextOptions;
    if (paletteChanged) {
      this.seriesColorRegistry.clear();
      this.nextColorIndex = 0;
    }
    if (nextOptions.state) {
      const normalized = normalizeChartState(nextOptions.state, nextOptions.selectedCategory);
      this.viewport = normalized.viewport;
      this.selectedCategory = normalized.selectedCategory;
      this.selectedRange = normalized.selectedRange ?? null;
      this.selectedPointKeys = new Set(normalized.selectedPointKeys ?? []);
      this.hiddenSeries = new Set(normalized.hiddenSeries);
    } else if ('selectedCategory' in nextOptions) {
      this.selectedCategory = nextOptions.selectedCategory;
    }
    this.applyThemeOverrides();
    this.hiddenSeries = reconcileHiddenSeries(this.resolveSeries(), this.hiddenSeries);
    this.render();
  }

  getState(): ChartState {
    const psCfg = resolvePointSelectionConfig(this.options.pointSelection);
    return {
      version: 1,
      viewport: { ...this.viewport },
      selectedCategory: this.selectedCategory,
      selectedRange: this.selectedRange ? { ...this.selectedRange } : null,
      ...(psCfg.enabled || this.selectedPointKeys.size > 0
        ? { selectedPointKeys: Array.from(this.selectedPointKeys) }
        : {}),
      hiddenSeries: Array.from(this.hiddenSeries),
    };
  }

  setState(next: Partial<ChartState>): void {
    const merged = normalizeChartState(
      {
        ...this.getState(),
        ...next,
      },
      this.selectedCategory
    );
    this.viewport = merged.viewport;
    this.selectedCategory = merged.selectedCategory;
    this.selectedRange = merged.selectedRange ?? null;
    this.selectedPointKeys = new Set(merged.selectedPointKeys ?? []);
    this.hiddenSeries = reconcileHiddenSeries(this.resolveSeries(), new Set(merged.hiddenSeries));
    this.emitStateChange();
    this.render();
  }

  setViewport(viewport: ChartViewport): void {
    const next = clampViewport(viewport);
    if (
      Math.abs(next.start - this.viewport.start) < 1e-6 &&
      Math.abs(next.end - this.viewport.end) < 1e-6
    ) {
      return;
    }
    this.viewport = next;
    this.options.onViewportChange?.({ ...next });
    this.emitStateChange();
    this.render();
  }

  zoomIn(factor = 0.75, anchor = 0.5): void {
    this.setViewport(zoomViewport(this.viewport, factor, anchor));
  }

  zoomOut(factor = 1.35, anchor = 0.5): void {
    this.setViewport(zoomViewport(this.viewport, factor, anchor));
  }

  pan(deltaFraction: number): void {
    this.setViewport(panViewport(this.viewport, deltaFraction));
  }

  resetZoom(): void {
    this.setViewport({ ...DEFAULT_VIEWPORT });
    if (this.options.type === 'geoMap') {
      this.resetGeoZoom();
    }
  }

  getGeoZoomState(): GeoMapZoomState {
    return getGeoZoomForCanvas(this.canvasEl);
  }

  zoomToGeoRegion(regionKey: string | null): boolean {
    if (this.options.type !== 'geoMap') return false;
    const ok = zoomCanvasToGeoRegion(this.canvasEl, regionKey);
    if (ok) this.render();
    return ok;
  }

  resetGeoZoom(): void {
    setGeoZoomForCanvas(this.canvasEl, { ...DEFAULT_GEO_ZOOM });
    if (this.options.type === 'geoMap') {
      this.render();
    }
  }

  setSelectedCategory(value: unknown): void {
    this.selectedCategory = value;
    this.emitStateChange();
    this.render();
  }

  getSelectedPoints(): ChartPointSelectionEvent {
    const psCfg = resolvePointSelectionConfig(this.options.pointSelection);
    return buildPointSelectionEvent(
      this.options.data ?? [],
      this.selectedPointKeys,
      psCfg.keyField,
      'api'
    );
  }

  setSelectedPointKeys(keys: string[]): void {
    this.applyPointSelection({ type: 'replace', keys: Array.from(new Set(keys)) }, 'api');
  }

  toggleSelectedPoint(keyOrIndex: string | number): void {
    const psCfg = resolvePointSelectionConfig(this.options.pointSelection);
    const data = this.options.data ?? [];
    const key =
      typeof keyOrIndex === 'number' && data[keyOrIndex]
        ? resolveDatumPointKey(data[keyOrIndex]!, keyOrIndex, psCfg.keyField)
        : String(keyOrIndex);
    this.applyPointSelection({ type: 'toggle', keys: [key] }, 'api');
  }

  private applyPointSelection(
    action: { type: 'replace' | 'toggle' | 'add' | 'clear'; keys?: string[] },
    source: ChartPointSelectionSource,
    focusPointKey?: string
  ): void {
    const psCfg = resolvePointSelectionConfig(this.options.pointSelection);
    const next = applyPointSelectionChange(this.selectedPointKeys, action);
    this.selectedPointKeys = next;
    if (focusPointKey) {
      this.pendingFocusPointKey = focusPointKey;
    }
    const event = buildPointSelectionEvent(
      this.options.data ?? [],
      next,
      psCfg.keyField,
      source
    );
    this.selectionLiveEl.textContent =
      event.count === 0
        ? 'Selection cleared'
        : `${event.count} ${event.count === 1 ? 'point' : 'points'} selected`;
    this.options.onPointSelectionChange?.(event);
    this.emitStateChange();
    this.render();
  }

  getData(): readonly ChartDatum[] {
    return this.options.data ?? [];
  }

  private getStreamingDeps(): ChartStreamingDeps {
    return {
      getOptions: () => this.options,
      setOptions: (next) => {
        this.options = next;
      },
      getViewport: () => this.viewport,
      setViewportValue: (next) => {
        this.viewport = next;
      },
      getSelectedCategory: () => this.selectedCategory,
      setSelectedCategory: (next) => {
        this.selectedCategory = next;
      },
      getSelectedRange: () => this.selectedRange,
      setSelectedRange: (next) => {
        this.selectedRange = next;
      },
      getSelectedPointKeys: () => this.selectedPointKeys,
      setSelectedPointKeys: (next) => {
        this.selectedPointKeys = next;
      },
      getRenderMeta: () => this.renderMeta,
      setRenderMeta: (next) => {
        this.renderMeta = next;
      },
      getIncrementalHandle: () => this.incrementalHandle,
      selectionLiveEl: this.selectionLiveEl,
      resetZoomBtn: this.resetZoomBtn,
      emitStateChange: () => this.emitStateChange(),
      render: () => this.render(),
    };
  }

  appendPoints(
    points: ChartDatum | ChartDatum[],
    options?: ChartAppendOptions
  ): ChartIncrementalUpdateResult {
    return executeChartAppendPoints(points, options, this.getStreamingDeps());
  }

  patchLatestPoint(
    patch: Partial<ChartDatum> | ((latest: ChartDatum) => ChartDatum),
    options?: ChartPatchLatestOptions
  ): ChartIncrementalUpdateResult {
    return executeChartPatchLatestPoint(patch, options, this.getStreamingDeps());
  }

  clearSelection(): void {
    const psCfg = resolvePointSelectionConfig(this.options.pointSelection);
    const hadPointSel = this.selectedPointKeys.size > 0;
    this.selectedCategory = undefined;
    this.selectedRange = null;
    this.selectedPointKeys = new Set();
    this.options.onRangeSelect?.(null);
    if (psCfg.enabled || hadPointSel) {
      const event = buildPointSelectionEvent(
        this.options.data ?? [],
        this.selectedPointKeys,
        psCfg.keyField,
        'clear'
      );
      this.selectionLiveEl.textContent = 'Selection cleared';
      this.options.onPointSelectionChange?.(event);
    }
    this.emitStateChange();
    this.render();
  }

  private emitStateChange(): void {
    this.options.onStateChange?.(this.getState());
  }

  resize(): void {
    this.render();
  }

  getRenderMeta(): ChartRenderMeta {
    return { ...this.renderMeta };
  }

  exportSvg(exportOptions?: ChartExportOptions): string | null {
    const allSeries = this.resolveSeries();
    return exportChartSvgMarkup({
      rootEl: this.rootEl,
      canvasEl: this.canvasEl,
      allSeries,
      showLegend: this.options.showLegend ?? allSeries.length > 1,
      hiddenSeries: this.hiddenSeries,
      getSeriesColor: (s, idx) => this.getSeriesColor(s, idx),
      exportOptions,
    });
  }

  downloadSvg(filename = 'pallattu-chart.svg', exportOptions?: ChartExportOptions): boolean {
    return downloadChartSvgMarkup(this.exportSvg(exportOptions), filename);
  }

  async exportPngDataUrl(scale = 2, exportOptions?: ChartExportOptions): Promise<string | null> {
    return exportChartPngDataUrlAsync(this.exportSvg(exportOptions), scale);
  }

  async downloadPng(
    filename = 'pallattu-chart.png',
    scale = 2,
    exportOptions?: ChartExportOptions
  ): Promise<boolean> {
    return downloadChartPngDataUrl(await this.exportPngDataUrl(scale, exportOptions), filename);
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.incrementalHandle = null;
    this.rootEl.remove();
  }

  private getPalette(): string[] {
    if (this.options.colors && this.options.colors.length > 0) {
      return this.options.colors;
    }
    if (this.options.theme?.colors && this.options.theme.colors.length > 0) {
      return this.options.theme.colors;
    }
    if (typeof getComputedStyle === 'function' && this.rootEl.isConnected) {
      const style = getComputedStyle(this.rootEl);
      const cssColors: string[] = [];
      for (let i = 1; i <= 8; i++) {
        const val = style.getPropertyValue(`--pd-chart-${i}`).trim();
        if (val) cssColors.push(val);
      }
      if (cssColors.length > 0) {
        return cssColors;
      }
    }
    return DEFAULT_CHART_PALETTE;
  }

  private resolveSeries(): ChartSeries[] {
    if (this.options.series && this.options.series.length > 0) {
      return this.options.series;
    }
    if (this.options.yField) {
      return [{ key: this.options.yField, label: this.options.yField }];
    }
    return [];
  }

  private formatVal(value: number): string {
    if (this.options.formatValue) {
      return this.options.formatValue(value);
    }
    return formatChartValue(value, this.options.valueFormat);
  }

  private showTooltip(event: MouseEvent, text: string): void {
    this.showTextTooltip(event.clientX, event.clientY, text);
  }

  private showTextTooltip(clientX: number, clientY: number, text: string): void {
    positionChartTextTooltip(this.rootEl, this.tooltipEl, clientX, clientY, text);
  }

  private showHtmlTooltip(
    clientX: number,
    clientY: number,
    lines: { label: string; value?: string; color?: string; isHeader?: boolean }[]
  ): void {
    positionChartHtmlTooltip(this.rootEl, this.tooltipEl, clientX, clientY, lines);
  }

  private hideTooltip(): void {
    this.tooltipEl.style.display = 'none';
  }

  private applyThemeOverrides(): void {
    this.appliedThemeProps = applyChartThemeOverrides(
      this.rootEl,
      this.resetZoomBtn,
      this.options,
      this.appliedThemeProps
    );
  }

  private getSeriesColor(series: ChartSeries, _fallbackIndex: number): string {
    const palette = this.getPalette();
    const signature = palette.join('|');
    if (signature !== this.lastPaletteSignature) {
      this.seriesColorRegistry.clear();
      this.nextColorIndex = 0;
      this.lastPaletteSignature = signature;
    }
    if (series.color) {
      this.seriesColorRegistry.set(series.key, series.color);
      return series.color;
    }
    const existing = this.seriesColorRegistry.get(series.key);
    if (existing) return existing;
    const assigned = palette[this.nextColorIndex % palette.length]!;
    this.nextColorIndex += 1;
    this.seriesColorRegistry.set(series.key, assigned);
    return assigned;
  }

  private createRenderContext(): ChartRenderContext {
    return {
      options: this.options,
      canvasEl: this.canvasEl,
      legendEl: this.legendEl,
      getPalette: () => this.getPalette(),
      getSeriesColor: (series, idx) => this.getSeriesColor(series, idx),
      resolveSeries: () => this.resolveSeries(),
      formatVal: (value) => this.formatVal(value),
      showTooltip: (ev, text) => this.showTooltip(ev, text),
      showHtmlTooltip: (clientX, clientY, lines) => this.showHtmlTooltip(clientX, clientY, lines),
      hideTooltip: () => this.hideTooltip(),
      getHiddenSeries: () => this.hiddenSeries,
      setHiddenSeries: (next) => {
        this.hiddenSeries = next;
        this.emitStateChange();
      },
      getViewport: () => ({ ...this.viewport }),
      setViewport: (vp) => this.setViewport(vp),
      zoomIn: (factor, anchor) => this.zoomIn(factor, anchor),
      zoomOut: (factor, anchor) => this.zoomOut(factor, anchor),
      pan: (delta) => this.pan(delta),
      resetZoom: () => this.resetZoom(),
      getSelectedCategory: () => this.selectedCategory,
      getSelectedPointKeys: () => this.selectedPointKeys,
      applyPointSelection: (action, source, focusPointKey) =>
        this.applyPointSelection(action, source, focusPointKey),
      emitSelect: (ev: ChartSelectEvent) => {
        this.selectedCategory = ev.value;
        this.options.onSelect?.(ev);
        this.emitStateChange();
      },
      emitDrillThrough: (ev: ChartDrillThroughEvent) => {
        this.options.onDrillThrough?.(ev);
      },
      emitRangeSelect: (selection: ChartRangeSelection | null) => {
        this.selectedRange = selection
          ? { start: selection.start, end: selection.end }
          : null;
        this.options.onRangeSelect?.(selection);
        this.emitStateChange();
      },
      setIncrementalHandle: (handle: CartesianIncrementalHandle | null) => {
        this.incrementalHandle = handle;
      },
      rerender: () => this.render(),
    };
  }

  private finalizeRenderUi(): void {
    const psCfg = resolvePointSelectionConfig(this.options.pointSelection);
    const isZoomed =
      (this.options.interactiveZoom || this.options.showNavigator) &&
      !isFullViewport(this.viewport);
    if (psCfg.enabled) {
      this.selectionLiveEl.setAttribute('role', 'status');
      this.selectionLiveEl.setAttribute('aria-live', 'polite');
    } else {
      this.selectionLiveEl.removeAttribute('role');
      this.selectionLiveEl.removeAttribute('aria-live');
    }

    if (psCfg.enabled && this.selectedPointKeys.size > 0) {
      const baseLabel = this.options.messages?.clearSelection ?? 'Clear selection';
      this.clearSelectionBtn.textContent = `${baseLabel} (${this.selectedPointKeys.size})`;
      this.clearSelectionBtn.style.right = isZoomed ? '96px' : '8px';
      this.clearSelectionBtn.style.display = 'inline-block';
    } else {
      this.clearSelectionBtn.style.display = 'none';
    }

    if (this.pendingFocusPointKey) {
      const targetKey = this.pendingFocusPointKey;
      this.pendingFocusPointKey = null;
      const marks = Array.from(this.canvasEl.querySelectorAll('[data-pc-point-key]'));
      const match = marks.find((el) => el.getAttribute('data-pc-point-key') === targetKey);
      if (match instanceof SVGElement && typeof match.focus === 'function') {
        match.focus();
      }
    }
  }

  private render(settleLayout = true): void {
    this.renderBody();
    if (
      settleLayout &&
      (this.canvasEl.clientWidth !== this.lastCanvasWidth ||
        this.canvasEl.clientHeight !== this.lastCanvasHeight)
    ) {
      this.renderBody();
      this.lastCanvasWidth = this.canvasEl.clientWidth;
      this.lastCanvasHeight = this.canvasEl.clientHeight;
    }
    this.finalizeRenderUi();
  }

  private renderBody(): void {
    const prevLegendH = this.legendEl.offsetHeight;
    const prevNavH = this.navigatorEl.offsetHeight;
    this.lastCanvasWidth = this.canvasEl.clientWidth;
    this.lastCanvasHeight = this.canvasEl.clientHeight;
    this.incrementalHandle = null;
    this.canvasEl.innerHTML = '';
    this.canvasEl.style.overflow = '';
    this.legendEl.innerHTML = '';
    this.navigatorEl.innerHTML = '';
    this.navigatorEl.style.display = 'none';
    this.resetZoomBtn.style.display = 'none';
    this.downsampleBadgeEl.style.display = 'none';
    this.hideTooltip();

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = Boolean(this.options.animate) && !prefersReducedMotion;
    this.rootEl.dataset.pcAnimated = shouldAnimate ? 'true' : 'false';
    this.canvasEl.style.transition = shouldAnimate ? 'opacity 180ms ease' : 'none';

    if (this.options.interactiveZoom || this.options.showNavigator) {
      this.canvasEl.setAttribute('tabindex', '0');
      this.canvasEl.setAttribute('aria-keyshortcuts', '+ - ArrowLeft ArrowRight 0 Escape');
    } else {
      this.canvasEl.removeAttribute('tabindex');
      this.canvasEl.removeAttribute('aria-keyshortcuts');
    }

    const ctx = this.createRenderContext();

    if (this.options.type === 'kpi') {
      renderKpiCard(ctx);
      return;
    }

    const data = this.options.data ?? [];
    if (data.length === 0) {
      const empty = document.createElement('div');
      empty.style.display = 'flex';
      empty.style.alignItems = 'center';
      empty.style.justifyContent = 'center';
      empty.style.height = '100%';
      empty.style.fontSize = '13px';
      empty.style.color = 'var(--pd-text-muted, #64748b)';
      empty.textContent = this.options.messages?.noData ?? 'No data available';
      this.canvasEl.appendChild(empty);
      return;
    }

    const width = Math.max(180, this.canvasEl.clientWidth || 360);
    const height = Math.max(120, this.canvasEl.clientHeight || 200);

    if (shouldUseCanvasRenderer(this.options.type, data.length, this.options.renderer, this.options.canvasThreshold)) {
      const { renderedCount } = renderCanvasPlotChart(ctx, data, width, height);
      this.renderMeta = {
        originalCount: data.length,
        renderedCount,
        downsampled: false,
        renderer: 'canvas',
      };
      if (data.length >= 5000) {
        this.downsampleBadgeEl.textContent = `Canvas: ${renderedCount.toLocaleString()} pts`;
        this.downsampleBadgeEl.style.display = 'inline-block';
      }
      if (this.options.type !== 'scatter' && this.options.type !== 'heatmap') {
        const isZoomed = !isFullViewport(this.viewport);
        if ((this.options.interactiveZoom || this.options.showNavigator) && isZoomed) {
          this.resetZoomBtn.style.display = 'inline-block';
        }
        if (this.options.showNavigator && data.length >= 2) {
          const allSeries = this.resolveSeries();
          this.navigatorEl.style.display = 'block';
          renderNavigatorStrip(this.navigatorEl, {
            data,
            series: allSeries,
            viewport: this.viewport,
            width,
            color: allSeries[0] ? this.getSeriesColor(allSeries[0], 0) : '#2563eb',
            onChange: (next) => this.setViewport(next),
          });
        }
      }
      return;
    }

    const facetableTypes = new Set([
      'line',
      'area',
      'bar',
      'stackedBar',
      'normalizedStackedBar',
      'combo',
      'scatter',
    ]);
    if (this.options.facet?.field && facetableTypes.has(this.options.type)) {
      const willShowLegend = this.options.showLegend ?? this.resolveSeries().length > 1;
      const legendReserve = willShowLegend ? (prevLegendH > 0 ? prevLegendH : 26) : 0;
      const navReserve = this.options.showNavigator ? (prevNavH > 0 ? prevNavH : 44) : 0;
      const facetHeight = Math.max(120, height - legendReserve - navReserve);
      this.canvasEl.style.overflowY = 'auto';
      this.canvasEl.style.overflowX = 'hidden';
      renderFacetedChart(ctx, data, width, facetHeight);
      this.renderMeta = {
        originalCount: data.length,
        renderedCount: data.length,
        downsampled: false,
        renderer: 'svg',
      };
      if ((this.options.interactiveZoom || this.options.showNavigator) && !isFullViewport(this.viewport)) {
        this.resetZoomBtn.style.display = 'inline-block';
      }
      if (this.options.showNavigator && data.length >= 2) {
        const allSeries = this.resolveSeries();
        const primaryKey = allSeries[0]?.key ?? this.options.yField ?? '';
        const xKey = this.options.xField ?? '';
        const navBuckets = new Map<string, Record<string, unknown>>();
        for (const row of data) {
          const cat = xKey ? String(row[xKey] ?? '') : String(navBuckets.size);
          let entry = navBuckets.get(cat);
          if (!entry) {
            entry = { [xKey || 'x']: row[xKey], [primaryKey]: 0 };
            navBuckets.set(cat, entry);
          }
          if (primaryKey && typeof row[primaryKey] === 'number') {
            entry[primaryKey] = (entry[primaryKey] as number) + (row[primaryKey] as number);
          }
        }
        const navData = Array.from(navBuckets.values());
        if (navData.length >= 2) {
          this.navigatorEl.style.display = 'block';
          renderNavigatorStrip(this.navigatorEl, {
            data: navData,
            series: allSeries,
            viewport: this.viewport,
            width,
            color: allSeries[0] ? this.getSeriesColor(allSeries[0], 0) : '#2563eb',
            onChange: (next) => this.setViewport(next),
          });
        }
      }
      return;
    }

    if (this.options.type === 'pie' || this.options.type === 'donut') {
      renderPieOrDonutChart(ctx, data, width, height, this.options.type === 'donut');
      return;
    }

    if (this.options.type === 'horizontalBar') {
      renderHorizontalBarChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'scatter') {
      renderScatterChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'histogram') {
      renderHistogramChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'bubble') {
      renderBubbleChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'heatmap') {
      renderHeatmapChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'waterfall') {
      renderWaterfallChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'boxPlot') {
      renderBoxPlotChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'funnel') {
      renderFunnelChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'treemap') {
      renderTreemapChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'bullet') {
      renderBulletChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'sankey') {
      renderSankeyChart(ctx, data, width, height);
      return;
    }

    if (this.options.type === 'geoMap') {
      renderGeoMapChart(ctx, data, width, height);
      return;
    }

    let renderData = data;
    const dsOpt = this.options.downsample;
    const isDenseLineOrArea =
      (this.options.type === 'line' || this.options.type === 'area') && data.length > 2000;
    const dsEnabled =
      dsOpt === false
        ? false
        : dsOpt === true || (typeof dsOpt === 'object' && dsOpt.enabled !== false) || isDenseLineOrArea;

    if (dsEnabled && data.length > 4) {
      const maxPoints =
        typeof dsOpt === 'object' && typeof dsOpt.maxPoints === 'number'
          ? dsOpt.maxPoints
          : 500;
      const strategy =
        typeof dsOpt === 'object' && dsOpt.strategy ? dsOpt.strategy : 'minmax';
      const primaryKey = this.resolveSeries()[0]?.key ?? this.options.yField ?? '';
      if (primaryKey) {
        const reduced = downsampleChartData(data, primaryKey, maxPoints, strategy);
        renderData = reduced.data;
        this.renderMeta = {
          originalCount: reduced.originalCount,
          renderedCount: reduced.renderedCount,
          downsampled: reduced.downsampled,
          strategy: reduced.strategy,
          renderer: 'svg',
        };
      } else {
        this.renderMeta = {
          originalCount: data.length,
          renderedCount: data.length,
          downsampled: false,
          renderer: 'svg',
        };
      }
    } else {
      this.renderMeta = {
        originalCount: data.length,
        renderedCount: data.length,
        downsampled: false,
        renderer: 'svg',
      };
    }

    renderCartesianChart(ctx, renderData, width, height);
    if (this.renderMeta.downsampled) {
      this.incrementalHandle = null;
    }

    if (this.renderMeta.downsampled) {
      this.downsampleBadgeEl.textContent = `Downsampled: ${this.renderMeta.renderedCount.toLocaleString()} of ${this.renderMeta.originalCount.toLocaleString()} pts (${this.renderMeta.strategy})`;
      this.downsampleBadgeEl.style.display = 'inline-block';
    }

    const isZoomed = !isFullViewport(this.viewport);
    if ((this.options.interactiveZoom || this.options.showNavigator) && isZoomed) {
      this.resetZoomBtn.style.display = 'inline-block';
    }

    if (this.options.showNavigator && data.length >= 2) {
      const allSeries = this.resolveSeries();
      this.navigatorEl.style.display = 'block';
      renderNavigatorStrip(this.navigatorEl, {
        data,
        series: allSeries,
        viewport: this.viewport,
        width,
        color: allSeries[0] ? this.getSeriesColor(allSeries[0], 0) : '#2563eb',
        onChange: (next) => this.setViewport(next),
      });
    }
  }
}
