import { isFullViewport } from './exploration.js';
import {
  appendBoundedPoints,
  patchLatestDatum,
  reconcileSelectionOnAppend,
  reconcileViewportOnAppend,
} from './incremental.js';
import type { CartesianIncrementalHandle } from './incremental-svg.js';
import { buildPointSelectionEvent, resolvePointSelectionConfig } from './point-selection.js';
import type {
  ChartAppendOptions,
  ChartDatum,
  ChartIncrementalUpdateResult,
  ChartOptions,
  ChartPatchLatestOptions,
  ChartRenderMeta,
  ChartViewport,
} from './types.js';

export interface ChartStreamingDeps {
  getOptions: () => ChartOptions;
  setOptions: (next: ChartOptions) => void;
  getViewport: () => ChartViewport;
  setViewportValue: (next: ChartViewport) => void;
  getSelectedCategory: () => unknown;
  setSelectedCategory: (next: unknown) => void;
  getSelectedRange: () => { start: unknown; end: unknown } | null;
  setSelectedRange: (next: { start: unknown; end: unknown } | null) => void;
  getSelectedPointKeys: () => Set<string>;
  setSelectedPointKeys: (next: Set<string>) => void;
  getRenderMeta: () => ChartRenderMeta;
  setRenderMeta: (next: ChartRenderMeta) => void;
  getIncrementalHandle: () => CartesianIncrementalHandle | null;
  selectionLiveEl: HTMLElement;
  resetZoomBtn: HTMLButtonElement;
  emitStateChange: () => void;
  render: () => void;
}

/** Appends streaming points with sliding-window eviction, selection reconciliation, and fast SVG patching. */
export function executeChartAppendPoints(
  points: ChartDatum | ChartDatum[],
  appendOptions: ChartAppendOptions | undefined,
  deps: ChartStreamingDeps
): ChartIncrementalUpdateResult {
  const opts = deps.getOptions();
  const currentData = opts.data ?? [];
  const maxPoints = appendOptions?.maxPoints ?? opts.streaming?.maxPoints;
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
  const policy = appendOptions?.viewportPolicy ?? opts.streaming?.viewportPolicy ?? 'follow';
  const currentViewport = deps.getViewport();
  const vpRes = reconcileViewportOnAppend(
    currentViewport,
    prevLen,
    appendRes.appendedCount,
    appendRes.evictedCount,
    policy
  );

  const psCfg = resolvePointSelectionConfig(opts.pointSelection);
  const keyField = opts.streaming?.keyField ?? psCfg.keyField;
  const selRes = reconcileSelectionOnAppend({
    nextData,
    evictedCount: appendRes.evictedCount,
    xField: opts.xField,
    keyField,
    selectedCategory: deps.getSelectedCategory(),
    selectedRange: deps.getSelectedRange(),
    selectedPointKeys: deps.getSelectedPointKeys(),
  });

  deps.setOptions({ ...opts, data: nextData });

  if (vpRes.adjusted) {
    deps.setViewportValue(vpRes.viewport);
    deps.getOptions().onViewportChange?.({ ...vpRes.viewport });
  }
  if (selRes.categoryChanged) {
    deps.setSelectedCategory(selRes.selectedCategory);
  }
  if (selRes.rangeChanged) {
    deps.setSelectedRange(selRes.selectedRange);
    deps.getOptions().onRangeSelect?.(null);
  }
  if (selRes.pointSelectionChanged) {
    deps.setSelectedPointKeys(selRes.selectedPointKeys);
    if (psCfg.enabled) {
      const event = buildPointSelectionEvent(nextData, selRes.selectedPointKeys, keyField, 'api');
      deps.selectionLiveEl.textContent =
        event.count === 0
          ? 'Selection cleared'
          : `${event.count} ${event.count === 1 ? 'point' : 'points'} selected`;
      deps.getOptions().onPointSelectionChange?.(event);
    }
  }
  if (vpRes.adjusted || selRes.selectionChanged) {
    deps.emitStateChange();
  }

  const latestOpts = deps.getOptions();
  const activeVp = deps.getViewport();
  const handle = deps.getIncrementalHandle();
  const canFastPatch =
    !selRes.selectionChanged &&
    !latestOpts.showNavigator &&
    !latestOpts.facet?.field &&
    !deps.getRenderMeta().downsampled &&
    handle !== null;

  if (canFastPatch && handle.tryUpdate(nextData, activeVp, false)) {
    deps.setRenderMeta({
      originalCount: nextData.length,
      renderedCount: nextData.length,
      downsampled: false,
    });
    const isZoomed =
      (latestOpts.interactiveZoom || latestOpts.showNavigator) && !isFullViewport(activeVp);
    deps.resetZoomBtn.style.display = isZoomed ? 'inline-block' : 'none';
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

  deps.render();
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

/** Patches the latest datum in-place or via incremental SVG update when eligible. */
export function executeChartPatchLatestPoint(
  patch: Partial<ChartDatum> | ((latest: ChartDatum) => ChartDatum),
  patchOptions: ChartPatchLatestOptions | undefined,
  deps: ChartStreamingDeps
): ChartIncrementalUpdateResult {
  const opts = deps.getOptions();
  const currentData = opts.data ?? [];
  const patchRes = patchLatestDatum(currentData, patch, {
    xField: opts.xField,
    matchX: patchOptions?.matchX,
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
  deps.setOptions({ ...opts, data: nextData });

  const latestOpts = deps.getOptions();
  const handle = deps.getIncrementalHandle();
  const canFastPatch =
    !latestOpts.showNavigator &&
    !latestOpts.facet?.field &&
    !deps.getRenderMeta().downsampled &&
    handle !== null;

  if (canFastPatch && handle.tryUpdate(nextData, deps.getViewport(), true)) {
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

  deps.render();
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
