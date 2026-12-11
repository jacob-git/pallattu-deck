import { downsampleChartData } from './downsample.js';
import {
  DEFAULT_VIEWPORT,
  clampViewport,
  isFullViewport,
  normalizeChartState,
  panViewport,
  zoomViewport,
} from './exploration.js';
import { buildSelfContainedSvg } from './export-svg.js';
import { formatChartValue } from './format.js';
import {
  appendBoundedPoints,
  patchLatestDatum,
  reconcileSelectionOnAppend,
  reconcileViewportOnAppend,
} from './incremental.js';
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

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'pc-chart-root';
    this.rootEl.style.position = 'relative';
    this.rootEl.style.width = '100%';
    this.rootEl.style.height = '100%';
    this.rootEl.style.display = 'flex';
    this.rootEl.style.flexDirection = 'column';
    this.rootEl.style.minHeight = '0';
    this.rootEl.style.fontFamily = 'var(--pd-font-family, inherit)';
    this.rootEl.style.color = 'var(--pd-text, #0f172a)';

    this.canvasEl = document.createElement('div');
    this.canvasEl.className = 'pc-chart-canvas';
    this.canvasEl.style.flex = '1';
    this.canvasEl.style.minHeight = '0';
    this.canvasEl.style.position = 'relative';

    this.navigatorEl = document.createElement('div');
    this.navigatorEl.className = 'pc-chart-navigator-slot';
    this.navigatorEl.style.display = 'none';
    this.navigatorEl.style.flexShrink = '0';

    this.legendEl = document.createElement('div');
    this.legendEl.className = 'pc-chart-legend';
    this.legendEl.style.display = 'flex';
    this.legendEl.style.flexWrap = 'wrap';
    this.legendEl.style.justifyContent = 'center';
    this.legendEl.style.gap = '12px';
    this.legendEl.style.paddingTop = '6px';
    this.legendEl.style.fontSize = '12px';

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'pc-chart-tooltip';
    this.tooltipEl.style.position = 'absolute';
    this.tooltipEl.style.pointerEvents = 'none';
    this.tooltipEl.style.display = 'none';
    this.tooltipEl.style.zIndex = '30';
    this.tooltipEl.style.padding = '6px 10px';
    this.tooltipEl.style.borderRadius = '6px';
    this.tooltipEl.style.background = 'rgba(15, 23, 42, 0.92)';
    this.tooltipEl.style.color = '#f8fafc';
    this.tooltipEl.style.fontSize = '12px';
    this.tooltipEl.style.lineHeight = '1.4';
    this.tooltipEl.style.maxWidth = 'calc(100% - 16px)';
    this.tooltipEl.style.boxSizing = 'border-box';
    this.tooltipEl.style.overflowWrap = 'anywhere';
    this.tooltipEl.style.boxShadow = '0 4px 12px rgba(0,0,0,0.2)';

    this.resetZoomBtn = document.createElement('button');
    this.resetZoomBtn.type = 'button';
    this.resetZoomBtn.textContent = 'Reset zoom';
    this.resetZoomBtn.setAttribute('data-pc-reset-zoom', 'true');
    this.resetZoomBtn.setAttribute('aria-label', 'Reset chart zoom');
    this.resetZoomBtn.style.position = 'absolute';
    this.resetZoomBtn.style.top = '6px';
    this.resetZoomBtn.style.right = '8px';
    this.resetZoomBtn.style.zIndex = '25';
    this.resetZoomBtn.style.display = 'none';
    this.resetZoomBtn.style.padding = '2px 8px';
    this.resetZoomBtn.style.fontSize = '11px';
    this.resetZoomBtn.style.fontWeight = '600';
    this.resetZoomBtn.style.borderRadius = '4px';
    this.resetZoomBtn.style.border = '1px solid var(--pd-border, #cbd5e1)';
    this.resetZoomBtn.style.background = 'var(--pd-surface, #ffffff)';
    this.resetZoomBtn.style.color = 'var(--pd-text, #0f172a)';
    this.resetZoomBtn.style.cursor = 'pointer';
    this.resetZoomBtn.addEventListener('click', () => this.resetZoom());

    this.clearSelectionBtn = document.createElement('button');
    this.clearSelectionBtn.type = 'button';
    this.clearSelectionBtn.textContent = 'Clear selection';
    this.clearSelectionBtn.setAttribute('data-pc-clear-selection', 'true');
    this.clearSelectionBtn.setAttribute('aria-label', 'Clear point selection');
    this.clearSelectionBtn.style.position = 'absolute';
    this.clearSelectionBtn.style.top = '6px';
    this.clearSelectionBtn.style.right = '8px';
    this.clearSelectionBtn.style.zIndex = '25';
    this.clearSelectionBtn.style.display = 'none';
    this.clearSelectionBtn.style.padding = '2px 8px';
    this.clearSelectionBtn.style.fontSize = '11px';
    this.clearSelectionBtn.style.fontWeight = '600';
    this.clearSelectionBtn.style.borderRadius = '4px';
    this.clearSelectionBtn.style.border = '1px solid var(--pd-border, #cbd5e1)';
    this.clearSelectionBtn.style.background = 'var(--pd-surface, #ffffff)';
    this.clearSelectionBtn.style.color = 'var(--pd-text, #0f172a)';
    this.clearSelectionBtn.style.cursor = 'pointer';
    this.clearSelectionBtn.addEventListener('click', () => this.clearSelection());

    this.selectionLiveEl = document.createElement('div');
    this.selectionLiveEl.setAttribute('data-pc-selection-status', 'true');
    this.selectionLiveEl.style.position = 'absolute';
    this.selectionLiveEl.style.width = '1px';
    this.selectionLiveEl.style.height = '1px';
    this.selectionLiveEl.style.overflow = 'hidden';
    this.selectionLiveEl.style.clip = 'rect(0 0 0 0)';
    this.selectionLiveEl.style.whiteSpace = 'nowrap';

    this.canvasEl.addEventListener('focusin', (event) => {
      const mark = event.target;
      if (!(mark instanceof SVGElement) || mark.getAttribute('role') !== 'button') return;
      const label = mark.getAttribute('aria-label');
      if (!label) return;
      const bounds = mark.getBoundingClientRect();
      this.showTextTooltip(bounds.left + bounds.width / 2, bounds.top, label);
    });
    this.canvasEl.addEventListener('focusout', (event) => {
      if (event.target instanceof SVGElement) this.hideTooltip();
    });
    this.canvasEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && this.tooltipEl.style.display !== 'none') {
        ev.preventDefault();
        this.hideTooltip();
        return;
      }
      if (ev.key === 'Escape' && this.selectedPointKeys.size > 0) {
        ev.preventDefault();
        this.clearSelection();
        return;
      }
      if (!this.options.interactiveZoom && !this.options.showNavigator) return;
      if (ev.key === '+' || ev.key === '=') {
        ev.preventDefault();
        this.zoomIn(0.75);
      } else if (ev.key === '-' || ev.key === '_') {
        ev.preventDefault();
        this.zoomOut(1.33);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        this.pan(-0.12);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        this.pan(0.12);
      } else if (ev.key === '0' || ev.key === 'Escape') {
        if (!isFullViewport(this.viewport)) {
          ev.preventDefault();
          this.resetZoom();
        }
      }
    });

    this.downsampleBadgeEl = document.createElement('div');
    this.downsampleBadgeEl.setAttribute('data-pc-downsample-badge', 'true');
    this.downsampleBadgeEl.style.position = 'absolute';
    this.downsampleBadgeEl.style.top = '6px';
    this.downsampleBadgeEl.style.left = '8px';
    this.downsampleBadgeEl.style.zIndex = '24';
    this.downsampleBadgeEl.style.display = 'none';
    this.downsampleBadgeEl.style.padding = '2px 7px';
    this.downsampleBadgeEl.style.fontSize = '10px';
    this.downsampleBadgeEl.style.fontWeight = '600';
    this.downsampleBadgeEl.style.borderRadius = '4px';
    this.downsampleBadgeEl.style.border = '1px solid var(--pd-border, #cbd5e1)';
    this.downsampleBadgeEl.style.background = 'var(--pd-surface-subtle, #f8fafc)';
    this.downsampleBadgeEl.style.color = 'var(--pd-text-muted, #64748b)';
    this.downsampleBadgeEl.style.pointerEvents = 'none';

    this.rootEl.append(
      this.canvasEl,
      this.navigatorEl,
      this.legendEl,
      this.downsampleBadgeEl,
      this.clearSelectionBtn,
      this.resetZoomBtn,
      this.selectionLiveEl,
      this.tooltipEl
    );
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

  appendPoints(
    points: ChartDatum | ChartDatum[],
    options?: ChartAppendOptions
  ): ChartIncrementalUpdateResult {
    const currentData = this.options.data ?? [];
    const maxPoints = options?.maxPoints ?? this.options.streaming?.maxPoints;
    const appendRes = appendBoundedPoints(currentData, points, maxPoints);
    if (appendRes.appendedCount === 0 && appendRes.evictedCount === 0) {
      return {
        mode: 'noop',
        appendedCount: 0,
        evictedCount: 0,
        updatedLatest: false,
        totalPoints: currentData.length,
        viewportAdjusted: false,
        selectionChanged: false,
      };
    }

    const prevLen = currentData.length;
    const nextData = appendRes.data;
    const policy =
      options?.viewportPolicy ?? this.options.streaming?.viewportPolicy ?? 'follow';
    const vpRes = reconcileViewportOnAppend(
      this.viewport,
      prevLen,
      appendRes.appendedCount,
      appendRes.evictedCount,
      policy
    );

    const psCfg = resolvePointSelectionConfig(this.options.pointSelection);
    const keyField = this.options.streaming?.keyField ?? psCfg.keyField;
    const selRes = reconcileSelectionOnAppend({
      nextData,
      evictedCount: appendRes.evictedCount,
      xField: this.options.xField,
      keyField,
      selectedCategory: this.selectedCategory,
      selectedRange: this.selectedRange,
      selectedPointKeys: this.selectedPointKeys,
    });

    this.options = {
      ...this.options,
      data: nextData,
    };

    if (vpRes.adjusted) {
      this.viewport = vpRes.viewport;
      this.options.onViewportChange?.({ ...this.viewport });
    }
    if (selRes.categoryChanged) {
      this.selectedCategory = selRes.selectedCategory;
    }
    if (selRes.rangeChanged) {
      this.selectedRange = selRes.selectedRange;
      this.options.onRangeSelect?.(null);
    }
    if (selRes.pointSelectionChanged) {
      this.selectedPointKeys = selRes.selectedPointKeys;
      if (psCfg.enabled) {
        const event = buildPointSelectionEvent(
          nextData,
          this.selectedPointKeys,
          keyField,
          'api'
        );
        this.selectionLiveEl.textContent =
          event.count === 0
            ? 'Selection cleared'
            : `${event.count} ${event.count === 1 ? 'point' : 'points'} selected`;
        this.options.onPointSelectionChange?.(event);
      }
    }
    if (vpRes.adjusted || selRes.selectionChanged) {
      this.emitStateChange();
    }

    const canFastPatch =
      !selRes.selectionChanged &&
      !this.options.showNavigator &&
      !this.options.facet?.field &&
      !this.renderMeta.downsampled &&
      this.incrementalHandle !== null;

    if (canFastPatch && this.incrementalHandle!.tryUpdate(nextData, this.viewport, false)) {
      this.renderMeta = {
        originalCount: nextData.length,
        renderedCount: nextData.length,
        downsampled: false,
      };
      const isZoomed =
        (this.options.interactiveZoom || this.options.showNavigator) &&
        !isFullViewport(this.viewport);
      this.resetZoomBtn.style.display = isZoomed ? 'inline-block' : 'none';
      return {
        mode: 'incremental',
        appendedCount: appendRes.appendedCount,
        evictedCount: appendRes.evictedCount,
        updatedLatest: false,
        totalPoints: nextData.length,
        viewportAdjusted: vpRes.adjusted,
        selectionChanged: selRes.selectionChanged,
      };
    }

    this.render();
    return {
      mode: 'full',
      appendedCount: appendRes.appendedCount,
      evictedCount: appendRes.evictedCount,
      updatedLatest: false,
      totalPoints: nextData.length,
      viewportAdjusted: vpRes.adjusted,
      selectionChanged: selRes.selectionChanged,
    };
  }

  patchLatestPoint(
    patch: Partial<ChartDatum> | ((latest: ChartDatum) => ChartDatum),
    options?: ChartPatchLatestOptions
  ): ChartIncrementalUpdateResult {
    const currentData = this.options.data ?? [];
    const patchRes = patchLatestDatum(currentData, patch, {
      xField: this.options.xField,
      matchX: options?.matchX,
    });
    if (!patchRes.updated) {
      return {
        mode: 'noop',
        appendedCount: 0,
        evictedCount: 0,
        updatedLatest: false,
        totalPoints: currentData.length,
        viewportAdjusted: false,
        selectionChanged: false,
      };
    }

    const nextData = patchRes.data;
    this.options = {
      ...this.options,
      data: nextData,
    };

    const canFastPatch =
      !this.options.showNavigator &&
      !this.options.facet?.field &&
      !this.renderMeta.downsampled &&
      this.incrementalHandle !== null;

    if (canFastPatch && this.incrementalHandle!.tryUpdate(nextData, this.viewport, true)) {
      return {
        mode: 'incremental',
        appendedCount: 0,
        evictedCount: 0,
        updatedLatest: true,
        totalPoints: nextData.length,
        viewportAdjusted: false,
        selectionChanged: false,
      };
    }

    this.render();
    return {
      mode: 'full',
      appendedCount: 0,
      evictedCount: 0,
      updatedLatest: true,
      totalPoints: nextData.length,
      viewportAdjusted: false,
      selectionChanged: false,
    };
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
    const svg = this.canvasEl.querySelector('svg');
    if (!svg) return null;
    const allSeries = this.resolveSeries();
    const showLegend = this.options.showLegend ?? allSeries.length > 1;
    const legendItems = showLegend
      ? allSeries.map((s, idx) => ({
          label: s.label ?? s.key,
          color: this.getSeriesColor(s, idx),
          hidden: this.hiddenSeries.has(s.key),
          lineStyle: s.lineStyle,
          strokeDasharray: s.strokeDasharray,
          marker: s.marker,
        }))
      : [];
    return buildSelfContainedSvg({
      rootEl: this.rootEl,
      svg,
      legendItems,
      includeLegend: exportOptions?.includeLegend ?? showLegend,
      background: exportOptions?.background,
    });
  }

  downloadSvg(filename = 'pallattu-chart.svg', exportOptions?: ChartExportOptions): boolean {
    const markup = this.exportSvg(exportOptions);
    if (!markup) return false;
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    return true;
  }

  async exportPngDataUrl(scale = 2, exportOptions?: ChartExportOptions): Promise<string | null> {
    const markup = this.exportSvg(exportOptions);
    if (!markup) return null;
    const parser = new DOMParser();
    const doc = parser.parseFromString(markup, 'image/svg+xml');
    const parsedSvg = doc.querySelector('svg');
    const width = Number(parsedSvg?.getAttribute('width')) || 600;
    const height = Number(parsedSvg?.getAttribute('height')) || 360;

    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async downloadPng(
    filename = 'pallattu-chart.png',
    scale = 2,
    exportOptions?: ChartExportOptions
  ): Promise<boolean> {
    const pngUrl = await this.exportPngDataUrl(scale, exportOptions);
    if (!pngUrl) return false;
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = filename;
    link.click();
    return true;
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
    const rect = this.rootEl.getBoundingClientRect();
    this.tooltipEl.textContent = text;
    this.tooltipEl.style.display = 'block';
    const x = Math.max(8, Math.min(rect.width - this.tooltipEl.offsetWidth - 8, clientX - rect.left + 10));
    const y = Math.max(8, clientY - rect.top - this.tooltipEl.offsetHeight - 8);
    this.tooltipEl.style.left = `${x}px`;
    this.tooltipEl.style.top = `${y}px`;
  }

  private showHtmlTooltip(
    clientX: number,
    clientY: number,
    lines: { label: string; value?: string; color?: string; isHeader?: boolean }[]
  ): void {
    const rect = this.rootEl.getBoundingClientRect();
    this.tooltipEl.innerHTML = '';
    for (const line of lines) {
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.alignItems = 'center';
      row.style.justifyContent = 'space-between';
      row.style.gap = '10px';
      if (line.isHeader) {
        row.style.fontWeight = '600';
        row.style.marginBottom = '3px';
        row.style.paddingBottom = '3px';
        row.style.borderBottom = '1px solid rgba(255,255,255,0.16)';
      }
      const left = document.createElement('span');
      left.style.display = 'inline-flex';
      left.style.alignItems = 'center';
      left.style.gap = '6px';
      if (line.color) {
        const dot = document.createElement('span');
        dot.style.width = '8px';
        dot.style.height = '8px';
        dot.style.borderRadius = '2px';
        dot.style.background = line.color;
        left.appendChild(dot);
      }
      const lbl = document.createElement('span');
      lbl.textContent = line.label;
      left.appendChild(lbl);
      row.appendChild(left);

      if (line.value !== undefined) {
        const val = document.createElement('span');
        val.style.fontWeight = '600';
        val.textContent = line.value;
        row.appendChild(val);
      }
      this.tooltipEl.appendChild(row);
    }
    this.tooltipEl.style.display = 'block';
    const x = Math.min(Math.max(8, rect.width - 180), Math.max(8, clientX - rect.left + 12));
    const y = Math.max(8, clientY - rect.top - 16);
    this.tooltipEl.style.left = `${x}px`;
    this.tooltipEl.style.top = `${y}px`;
  }

  private hideTooltip(): void {
    this.tooltipEl.style.display = 'none';
  }

  private applyThemeOverrides(): void {
    for (const prop of this.appliedThemeProps) {
      this.rootEl.style.removeProperty(prop);
    }
    this.appliedThemeProps = [];

    if (this.options.dir) {
      this.rootEl.setAttribute('dir', this.options.dir);
    } else {
      this.rootEl.removeAttribute('dir');
    }
    this.resetZoomBtn.textContent = this.options.messages?.resetZoom ?? 'Reset Zoom';

    const t = this.options.theme;
    if (!t) return;

    const setProp = (prop: string, value: string | undefined): void => {
      if (!value) return;
      this.rootEl.style.setProperty(prop, value);
      this.appliedThemeProps.push(prop);
    };

    setProp('--pd-font-family', t.fontFamily);
    setProp('--pd-bg', t.bg);
    setProp('--pd-surface', t.surface ?? t.background);
    setProp('--pd-surface-subtle', t.surfaceSubtle);
    setProp('--pd-text', t.text);
    setProp('--pd-text-muted', t.textMuted);
    setProp('--pd-border', t.border);
    setProp('--pd-accent', t.accent);
    setProp('--pd-accent-hover', t.accentHover);
    setProp('--pd-accent-text', t.accentText);
    setProp('--pd-radius', t.radius);
    setProp('--pd-shadow', t.shadow);
    if (t.colors && t.colors.length > 0) {
      t.colors.forEach((c, idx) => {
        setProp(`--pd-chart-${idx + 1}`, c);
      });
    }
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
        };
      } else {
        this.renderMeta = {
          originalCount: data.length,
          renderedCount: data.length,
          downsampled: false,
        };
      }
    } else {
      this.renderMeta = {
        originalCount: data.length,
        renderedCount: data.length,
        downsampled: false,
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
