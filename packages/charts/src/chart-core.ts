import { appendOrUpdateAnnotation, removeAnnotationById } from './chart-annotations-interactive.js';
import {
  applyChartThemeOverrides,
  captureCanvasFocusKey,
  createChartDomScaffold,
  restoreCanvasFocus,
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
  renderUnregisteredChartFallback,
  resolveChartRenderer,
  runChartInterceptors,
  type ChartCoreConfig,
  type ChartRenderDispatchDeps,
  type ChartRenderInterceptor,
  type ChartRendererEntry,
} from './chart-registry.js';
import {
  executeChartAppendPoints,
  executeChartPatchLatestPoint,
  type ChartStreamingDeps,
} from './chart-streaming.js';
import {
  DEFAULT_VIEWPORT,
  clampViewport,
  isFullViewport,
  normalizeChartState,
  panViewport,
  zoomViewport,
} from './exploration.js';
import { formatChartValue } from './format.js';
import {
  getGeoZoomForCanvasBridge,
  setGeoZoomForCanvasBridge,
  zoomCanvasToGeoRegionBridge,
} from './geo-zoom-bridge.js';
import { DEFAULT_GEO_ZOOM, type GeoMapZoomState } from './geo-zoom.js';
import type { CartesianIncrementalHandle } from './incremental-svg.js';
import {
  applyPointSelectionChange,
  buildPointSelectionEvent,
  resolveDatumPointKey,
  resolvePointSelectionConfig,
} from './point-selection.js';
import { reconcileHiddenSeries } from './series-state.js';
import type { ChartRenderContext } from './svg-helpers.js';
import type {
  ChartAnnotation,
  ChartAppendOptions,
  ChartDatum,
  ChartDrillThroughEvent,
  ChartExportOptions,
  ChartHoverEvent,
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
  ChartType,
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

/** Modular chart core controller decoupled from individual chart-family renderers. */
export class PallattuChartCore {
  private container: HTMLElement;
  private options: ChartOptions;
  private localRenderers = new Map<ChartType, ChartRendererEntry>();
  private localInterceptors: ChartRenderInterceptor[] = [];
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
  private crosshairHandle: { setPosition: (event: ChartHoverEvent | null) => void } | null = null;
  private hoverListeners = new Set<(event: ChartHoverEvent | null) => void>();
  private viewportListeners = new Set<(viewport: ChartViewport) => void>();
  private rangeListeners = new Set<(selection: ChartRangeSelection | null) => void>();

  constructor(container: HTMLElement, options: ChartOptions, config?: ChartCoreConfig) {
    this.container = container;
    this.options = options;
    if (config?.renderers) {
      for (const entry of config.renderers) {
        this.localRenderers.set(entry.type, entry);
      }
    }
    if (config?.interceptors) {
      this.localInterceptors = [...config.interceptors];
    }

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
    const copy = { ...next };
    this.options.onViewportChange?.(copy);
    for (const listener of this.viewportListeners) {
      listener(copy);
    }
    this.emitStateChange();
    this.render();
  }

  private addSetListener<T>(set: Set<(value: T) => void>, listener: (value: T) => void): () => void {
    set.add(listener);
    return () => set.delete(listener);
  }

  setExternalCrosshair(event: ChartHoverEvent | null): void {
    this.crosshairHandle?.setPosition(event);
  }

  subscribeHover(listener: (event: ChartHoverEvent | null) => void): () => void {
    return this.addSetListener(this.hoverListeners, listener);
  }

  subscribeViewport(listener: (viewport: ChartViewport) => void): () => void {
    return this.addSetListener(this.viewportListeners, listener);
  }

  subscribeRange(listener: (selection: ChartRangeSelection | null) => void): () => void {
    return this.addSetListener(this.rangeListeners, listener);
  }

  getAnnotations(): ChartAnnotation[] {
    return [...(this.options.annotations ?? [])];
  }

  addAnnotation(annotation: ChartAnnotation): ChartAnnotation[] {
    const next = appendOrUpdateAnnotation(this.options.annotations ?? [], annotation);
    this.options = { ...this.options, annotations: next };
    this.options.onAnnotationsChange?.(next);
    this.render();
    return next;
  }

  removeAnnotation(id: string): ChartAnnotation[] {
    const next = removeAnnotationById(this.options.annotations ?? [], id);
    this.options = {
      ...this.options,
      annotations: next.length > 0 ? next : undefined,
    };
    this.options.onAnnotationsChange?.(next);
    this.render();
    return next;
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
    return getGeoZoomForCanvasBridge(this.canvasEl);
  }

  zoomToGeoRegion(regionKey: string | null): boolean {
    if (this.options.type !== 'geoMap') return false;
    const ok = zoomCanvasToGeoRegionBridge(this.canvasEl, regionKey);
    if (ok) this.render();
    return ok;
  }

  resetGeoZoom(): void {
    setGeoZoomForCanvasBridge(this.canvasEl, { ...DEFAULT_GEO_ZOOM });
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
    for (const listener of this.rangeListeners) {
      listener(null);
    }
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
    this.crosshairHandle = null;
    this.hoverListeners.clear();
    this.viewportListeners.clear();
    this.rangeListeners.clear();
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
        for (const listener of this.rangeListeners) {
          listener(selection);
        }
        this.emitStateChange();
      },
      emitHover: (event: ChartHoverEvent | null) => {
        this.options.onHover?.(event);
        for (const listener of this.hoverListeners) {
          listener(event);
        }
      },
      registerCrosshairHandle: (handle) => {
        this.crosshairHandle = handle;
      },
      emitAnnotationsChange: (next) => {
        this.options = {
          ...this.options,
          annotations: next.length > 0 ? next : undefined,
        };
        this.options.onAnnotationsChange?.(next);
        this.render();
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
    const focusKey = captureCanvasFocusKey(this.canvasEl);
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
    restoreCanvasFocus(this.canvasEl, focusKey);
  }

  private renderBody(): void {
    const prevLegendH = this.legendEl.offsetHeight;
    const prevNavH = this.navigatorEl.offsetHeight;
    this.lastCanvasWidth = this.canvasEl.clientWidth;
    this.lastCanvasHeight = this.canvasEl.clientHeight;
    this.incrementalHandle = null;
    this.crosshairHandle = null;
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

    const entry = resolveChartRenderer(this.options.type, this.localRenderers);
    if (!entry) {
      renderUnregisteredChartFallback(this.canvasEl, this.options.type);
      return;
    }

    const data = this.options.data ?? [];
    if (data.length === 0 && !entry.allowEmptyData?.(this.options)) {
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

    const ctx = this.createRenderContext();
    const width = Math.max(180, this.canvasEl.clientWidth || 360);
    const height = Math.max(120, this.canvasEl.clientHeight || 200);

    const deps: ChartRenderDispatchDeps = {
      options: this.options,
      ctx,
      data,
      width,
      height,
      prevLegendH,
      prevNavH,
      viewport: this.viewport,
      canvasEl: this.canvasEl,
      navigatorEl: this.navigatorEl,
      resetZoomBtn: this.resetZoomBtn,
      downsampleBadgeEl: this.downsampleBadgeEl,
      resolveSeries: () => this.resolveSeries(),
      getSeriesColor: (s, idx) => this.getSeriesColor(s, idx),
      setViewport: (next) => this.setViewport(next),
      getRenderMeta: () => this.renderMeta,
      setRenderMeta: (next) => {
        this.renderMeta = next;
      },
      clearIncrementalHandle: () => {
        this.incrementalHandle = null;
      },
    };

    if (runChartInterceptors(deps, this.localInterceptors)) {
      return;
    }

    entry.render(deps);
  }
}

/** Creates a modular PallattuChartCore instance with explicit local or global renderers. */
export function createChart(
  container: HTMLElement,
  options: ChartOptions,
  config?: ChartCoreConfig
): PallattuChartCore {
  return new PallattuChartCore(container, options, config);
}
