import { clampViewport, isFullViewport } from './exploration.js';
import {
  buildFacetYScale,
  formatFacetAxisTick,
  renderFacetPanel,
  type RenderedPanelTracker,
} from './facet-panel-renderer.js';
import {
  computeFacetGridLayout,
  computeFacetSharedDomains,
  computePanelYRange,
  partitionFacetPanels,
  sliceFacetCategoriesByViewport,
} from './facets.js';
import { parseNumericOrNull, parseTimestampOrNull } from './scales.js';
import {
  getVisibleSeries,
  reconcileHiddenSeries,
  toggleHiddenSeries,
} from './series-state.js';
import {
  annotateAccessibleSvg,
  appendLegendItem,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export function renderFacetedChart(
  ctx: ChartRenderContext,
  fullData: ChartDatum[],
  width: number,
  height: number
): void {
  const facet = ctx.options.facet;
  if (!facet?.field) return;

  const xField = ctx.options.xField ?? '';
  const allSeries = ctx.resolveSeries();
  if (allSeries.length === 0) return;

  const yScaleMode = facet.yScale ?? 'shared';
  const xScaleMode = facet.xScale ?? 'shared';
  const sharedY = yScaleMode === 'shared';
  const sharedX = xScaleMode === 'shared';

  const panels = partitionFacetPanels(fullData, facet);
  if (panels.length === 0) return;

  const hiddenSeries = reconcileHiddenSeries(allSeries, ctx.getHiddenSeries());
  const seriesList = getVisibleSeries(allSeries, hiddenSeries);
  const seriesColorMap = new Map<string, string>();
  allSeries.forEach((s, idx) => seriesColorMap.set(s.key, ctx.getSeriesColor(s, idx)));

  const showGrid = ctx.options.showGrid ?? true;
  const showLegend = ctx.options.showLegend ?? allSeries.length > 1;
  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  const isScatter = ctx.options.type === 'scatter';
  const isNormalized = ctx.options.type === 'normalizedStackedBar';
  const isStacked = ctx.options.type === 'stackedBar' || isNormalized;
  const isCombo = ctx.options.type === 'combo' || seriesList.some((s) => s.type !== undefined);
  const isBarLayout =
    isStacked ||
    ctx.options.type === 'bar' ||
    (isCombo && seriesList.some((s) => (s.type ?? 'bar') === 'bar'));

  const leftSeries = seriesList.filter((s) => (s.yAxis ?? 'left') === 'left');
  const rightSeries = seriesList.filter((s) => s.yAxis === 'right');
  const hasRightAxis = rightSeries.length > 0 && !isScatter;

  const formatLeft = (v: number) =>
    isNormalized
      ? `${Math.round(v * 100)}%`
      : formatFacetAxisTick(v, ctx.options.yAxis, ctx.formatVal);
  const formatRight = (v: number) => formatFacetAxisTick(v, ctx.options.y2Axis, ctx.formatVal);

  const sharedDomains = computeFacetSharedDomains(panels, ctx.options, seriesList);
  const sharedYScale = buildFacetYScale(
    sharedDomains.sharedYRange.min,
    sharedDomains.sharedYRange.max,
    ctx.options.yAxis
  );
  const sharedY2Scale = sharedDomains.sharedY2Range
    ? buildFacetYScale(
        sharedDomains.sharedY2Range.min,
        sharedDomains.sharedY2Range.max,
        ctx.options.y2Axis
      )
    : null;

  let maxTickLen = sharedYScale.ticks.reduce((m, t) => Math.max(m, formatLeft(t).length), 3);
  if (!sharedY) {
    for (const p of panels) {
      if (p.isEmpty) continue;
      const r = computePanelYRange(
        p.rows,
        leftSeries.length > 0 ? leftSeries : seriesList,
        isStacked,
        isNormalized,
        ctx.options.referenceLine
      );
      const s = buildFacetYScale(r.min, r.max, ctx.options.yAxis);
      maxTickLen = s.ticks.reduce((m, t) => Math.max(m, formatLeft(t).length), maxTickLen);
    }
  }

  const maxRightTickLen = sharedY2Scale
    ? sharedY2Scale.ticks.reduce((m, t) => Math.max(m, formatRight(t).length), 3)
    : 0;
  const leftAxisWidth = Math.max(46, Math.ceil(maxTickLen * 7.2) + 14);
  const rightMargin = hasRightAxis ? Math.max(44, Math.ceil(maxRightTickLen * 7.2) + 14) : 14;
  const bottomAxisHeight = 26 + (ctx.options.xAxis?.title ? 14 : 0);

  const layout = computeFacetGridLayout({
    panelCount: panels.length,
    width,
    height,
    columns: facet.columns,
    gap: facet.gap,
    leftAxisWidth,
    rightMargin,
    bottomAxisHeight,
    sharedY,
    sharedX,
  });

  const viewport = ctx.getViewport();
  const xAxisType = ctx.options.xAxis?.type ?? (isScatter ? 'linear' : 'category');

  const svg = createSvgEl('svg', {
    width: layout.totalWidth,
    height: layout.totalHeight,
    viewBox: `0 0 ${layout.totalWidth} ${layout.totalHeight}`,
    style: 'display:block;max-width:100%;',
    'data-pc-faceted': 'true',
    'data-pc-facet-field': facet.field,
    'data-pc-facet-yscale': yScaleMode,
    'data-pc-facet-xscale': xScaleMode,
  });

  const emptyCount = panels.filter((p) => p.isEmpty).length;
  const chartTitle = ctx.options.caption ?? `${ctx.options.type} small multiples by ${facet.field}`;
  annotateAccessibleSvg(
    svg,
    chartTitle,
    `${panels.length} panels by ${facet.field}${emptyCount > 0 ? ` (${emptyCount} empty)` : ''} with ${yScaleMode} Y scale and ${xScaleMode} X scale across ${seriesList.map((s) => s.label ?? s.key).join(', ')}.`
  );

  const slicedSharedCategories =
    sharedX && xAxisType === 'category'
      ? sliceFacetCategoriesByViewport(sharedDomains.sharedCategories, viewport).categories
      : [];

  let sharedContinuousDomain: [number, number] | null = null;
  if (sharedX && sharedDomains.sharedXNumericRange) {
    const baseMin = ctx.options.xAxis?.min ?? sharedDomains.sharedXNumericRange.min;
    const baseMax = ctx.options.xAxis?.max ?? sharedDomains.sharedXNumericRange.max;
    const span = baseMax - baseMin;
    sharedContinuousDomain =
      isFullViewport(viewport) || span <= 0
        ? [baseMin, baseMax]
        : [baseMin + viewport.start * span, baseMin + viewport.end * span];
  }

  const enableCrosshair = Boolean(ctx.options.crosshair);
  const enableSharedTooltip = Boolean(ctx.options.sharedTooltip);
  const enableZoom = Boolean(ctx.options.interactiveZoom);

  const sharedState = {
    ctx,
    facetField: facet.field,
    emptyMessage: facet.emptyMessage ?? ctx.options.messages?.emptyPanel ?? 'No data',
    xField,
    xAxisType,
    seriesList,
    leftSeries,
    rightSeries,
    seriesColorMap,
    sharedY,
    sharedX,
    sharedYScale,
    sharedY2Scale,
    slicedSharedCategories,
    sharedContinuousDomain,
    viewport,
    activeSelectedCategory: ctx.getSelectedCategory(),
    gridCols: layout.cols,
    isScatter,
    isStacked,
    isNormalized,
    isCombo,
    isBarLayout,
    showGrid,
    hasRightAxis,
    enableCrosshair,
    enableSharedTooltip,
    formatLeft,
    formatRight,
  };

  const panelTrackers: RenderedPanelTracker[] = panels.map((panel, idx) =>
    renderFacetPanel(svg, panel, layout.panels[idx]!, sharedState)
  );

  if (enableCrosshair || enableSharedTooltip) {
    svg.addEventListener('pointermove', (ev) => {
      const rect = svg.getBoundingClientRect();
      const svgX = ev.clientX - rect.left;
      const svgY = ev.clientY - rect.top;

      let hovered: RenderedPanelTracker | null = null;
      for (const tracker of panelTrackers) {
        if (tracker.panel.isEmpty) continue;
        const p = tracker.placement;
        const relX = svgX - p.x - p.marginLeft;
        const relY = svgY - p.y - p.marginTop;
        if (relX >= 0 && relX <= p.plotWidth && relY >= 0 && relY <= p.plotHeight) {
          hovered = tracker;
          break;
        }
      }

      if (!hovered) {
        panelTrackers.forEach((t) => {
          if (t.crosshairLine) t.crosshairLine.style.display = 'none';
        });
        if (enableSharedTooltip) ctx.hideTooltip();
        return;
      }

      const relX = svgX - hovered.placement.x - hovered.placement.marginLeft;
      let matchedCat: string | null = null;
      let matchedNumericX: number | null = null;

      if (hovered.xScale) {
        let bestDist = Infinity;
        for (let i = 0; i < hovered.rows.length; i++) {
          const row = hovered.rows[i]!;
          const dist = Math.abs(hovered.getXForRow(row, i) - relX);
          if (dist < bestDist) {
            bestDist = dist;
            const raw = xField ? row[xField] : i;
            matchedCat = String(raw ?? '');
            matchedNumericX =
              xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
          }
        }
      } else if (hovered.categories.length > 0) {
        let bestDist = Infinity;
        for (const cat of hovered.categories) {
          const cx = hovered.getXForCategory(cat);
          if (cx === null) continue;
          const dist = Math.abs(cx - relX);
          if (dist < bestDist) {
            bestDist = dist;
            matchedCat = cat;
          }
        }
      }

      if (matchedCat === null) return;

      for (const tracker of panelTrackers) {
        if (!tracker.crosshairLine) continue;
        if (tracker.panel.isEmpty) {
          tracker.crosshairLine.style.display = 'none';
          continue;
        }
        let targetX: number | null = null;
        if (tracker.xScale && matchedNumericX !== null) {
          if (
            matchedNumericX >= tracker.xScale.domain[0] &&
            matchedNumericX <= tracker.xScale.domain[1]
          ) {
            targetX = tracker.xScale.map(matchedNumericX, tracker.xRangeStart, tracker.xRangeEnd);
          }
        } else {
          targetX = tracker.getXForCategory(matchedCat);
        }

        if (targetX !== null && enableCrosshair) {
          tracker.crosshairLine.setAttribute('x1', String(targetX));
          tracker.crosshairLine.setAttribute('x2', String(targetX));
          tracker.crosshairLine.style.display = '';
        } else {
          tracker.crosshairLine.style.display = 'none';
        }
      }

      if (enableSharedTooltip) {
        const lines: { label: string; value?: string; color?: string; isHeader?: boolean }[] = [
          {
            label:
              seriesList.length > 1 ? `${matchedCat} (${hovered.panel.title})` : matchedCat,
            isHeader: true,
          },
        ];

        const lookupRow = (tracker: RenderedPanelTracker) =>
          tracker.xScale
            ? tracker.rows.find((r) => String(xField ? r[xField] : '') === matchedCat)
            : tracker.rowByCategory.get(matchedCat);

        if (seriesList.length === 1) {
          const primary = seriesList[0]!;
          const color = seriesColorMap.get(primary.key);
          for (const tracker of panelTrackers) {
            const row = lookupRow(tracker);
            const val = row ? parseNumericOrNull(row[primary.key]) : null;
            lines.push({
              label: tracker.panel.title,
              value: val === null ? '-' : formatLeft(val),
              color: tracker === hovered ? color : undefined,
            });
          }
        } else {
          const hoveredRow = lookupRow(hovered);
          for (const s of seriesList) {
            const val = hoveredRow ? parseNumericOrNull(hoveredRow[s.key]) : null;
            const fmt = s.yAxis === 'right' && hovered.y2Scale ? formatRight : formatLeft;
            lines.push({
              label: s.label ?? s.key,
              value: val === null ? '-' : fmt(val),
              color: seriesColorMap.get(s.key),
            });
          }
          const primary = seriesList[0]!;
          for (const tracker of panelTrackers) {
            if (tracker === hovered) continue;
            const row = lookupRow(tracker);
            const val = row ? parseNumericOrNull(row[primary.key]) : null;
            lines.push({
              label: `${tracker.panel.title} (${primary.label ?? primary.key})`,
              value: val === null ? '-' : formatLeft(val),
            });
          }
        }
        ctx.showHtmlTooltip(ev.clientX, ev.clientY, lines);
      }
    });

    svg.addEventListener('pointerleave', () => {
      panelTrackers.forEach((t) => {
        if (t.crosshairLine) t.crosshairLine.style.display = 'none';
      });
      if (enableSharedTooltip) ctx.hideTooltip();
    });
  }

  if (enableZoom) {
    svg.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const rect = svg.getBoundingClientRect();
        const svgX = ev.clientX - rect.left;
        let anchor = 0.5;
        for (const tracker of panelTrackers) {
          const p = tracker.placement;
          const relX = svgX - p.x - p.marginLeft;
          if (relX >= 0 && relX <= p.plotWidth) {
            anchor = p.plotWidth > 0 ? relX / p.plotWidth : 0.5;
            break;
          }
        }
        if (ev.deltaY < 0) ctx.zoomIn(0.8, anchor);
        else if (ev.deltaY > 0) ctx.zoomOut(1.25, anchor);
      },
      { passive: false }
    );

    svg.addEventListener('pointerdown', (downEv) => {
      if (downEv.button !== 0 || isFullViewport(viewport)) return;
      const startX = downEv.clientX;
      const initialVp = { ...viewport };
      let dragged = false;
      const onMove = (moveEv: PointerEvent) => {
        if (!dragged && Math.abs(moveEv.clientX - startX) < 5) return;
        dragged = true;
        const deltaFrac =
          ((startX - moveEv.clientX) / Math.max(1, layout.plotWidth)) *
          (initialVp.end - initialVp.start);
        const span = initialVp.end - initialVp.start;
        let nextStart = initialVp.start + deltaFrac;
        if (nextStart < 0) nextStart = 0;
        if (nextStart + span > 1) nextStart = 1 - span;
        ctx.setViewport(clampViewport({ start: nextStart, end: nextStart + span }));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  if (showLegend) {
    allSeries.forEach((series) => {
      const isHidden = hiddenSeries.has(series.key);
      const color = seriesColorMap.get(series.key)!;
      const hasSwatchStyle =
        series.lineStyle !== undefined ||
        series.strokeDasharray !== undefined ||
        series.marker !== undefined;
      appendLegendItem(
        ctx.legendEl,
        series.label ?? series.key,
        color,
        allSeries.length > 1
          ? {
              hidden: isHidden,
              onToggle: () => {
                ctx.setHiddenSeries(
                  toggleHiddenSeries(allSeries, ctx.getHiddenSeries(), series.key)
                );
                ctx.rerender();
              },
            }
          : undefined,
        hasSwatchStyle
          ? {
              lineStyle: series.lineStyle,
              strokeDasharray: series.strokeDasharray,
              marker: series.marker,
            }
          : undefined
      );
    });
  }

  ctx.canvasEl.appendChild(svg);
}
