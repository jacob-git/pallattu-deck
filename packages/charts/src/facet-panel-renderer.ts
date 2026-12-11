import { isFullViewport, sliceDataByViewport } from './exploration.js';
import type { FacetPanelDrawContext } from './facet-panel-lines.js';
import {
  renderFacetPanelMarks,
  renderFacetPanelOverlays,
} from './facet-panel-marks.js';
import {
  computePanelYRange,
  type FacetPanelData,
  type FacetPanelPlacement,
} from './facets.js';
import { formatChartValue } from './format.js';
import { extractRowInterval, formatIntervalBoundsText } from './intervals.js';
import {
  computeLinearScale,
  computeLogScale,
  computeTimeScale,
  parseNumericOrNull,
  parseTimestampOrNull,
  type LinearScale,
} from './scales.js';
import type { DataLabelCandidate } from './series-style.js';
import {
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { AxisConfig, ChartDatum, ChartSeries, ChartViewport } from './types.js';

export interface RenderedPanelTracker {
  panel: FacetPanelData;
  placement: FacetPanelPlacement;
  crosshairLine: SVGLineElement | null;
  categories: string[];
  rowByCategory: Map<string, ChartDatum>;
  rows: ChartDatum[];
  xScale: LinearScale | null;
  xRangeStart: number;
  xRangeEnd: number;
  y2Scale: LinearScale | null;
  getXForRow: (row: ChartDatum, index: number) => number;
  getXForCategory: (category: string) => number | null;
}

export interface FacetPanelRenderSharedState {
  ctx: ChartRenderContext;
  facetField: string;
  emptyMessage: string;
  xField: string;
  xAxisType: 'category' | 'linear' | 'time' | 'log';
  seriesList: ChartSeries[];
  leftSeries: ChartSeries[];
  rightSeries: ChartSeries[];
  seriesColorMap: Map<string, string>;
  sharedY: boolean;
  sharedX: boolean;
  sharedYScale: LinearScale;
  sharedY2Scale: LinearScale | null;
  slicedSharedCategories: string[];
  sharedContinuousDomain: [number, number] | null;
  viewport: ChartViewport;
  activeSelectedCategory: unknown;
  gridCols: number;
  isScatter: boolean;
  isStacked: boolean;
  isNormalized: boolean;
  isCombo: boolean;
  isBarLayout: boolean;
  showGrid: boolean;
  hasRightAxis: boolean;
  enableCrosshair: boolean;
  enableSharedTooltip: boolean;
  formatLeft: (v: number) => string;
  formatRight: (v: number) => string;
}

export function formatFacetAxisTick(
  val: number,
  axis: AxisConfig | undefined,
  fallbackFormat: (v: number) => string
): string {
  if (axis?.format) return axis.format(val);
  if (axis?.valueFormat) return formatChartValue(val, axis.valueFormat);
  return fallbackFormat(val);
}

export function buildFacetYScale(
  minVal: number,
  maxVal: number,
  axis: AxisConfig | undefined
): LinearScale {
  const bounds = { min: axis?.min, max: axis?.max };
  if (axis?.type === 'log') {
    return computeLogScale(minVal, maxVal, bounds);
  }
  return computeLinearScale(minVal, maxVal, axis?.ticks ?? 4, bounds);
}

/** Renders one small-multiple panel card, axes, marks, overlays, and returns tracking metadata. */
export function renderFacetPanel(
  svg: SVGSVGElement,
  panel: FacetPanelData,
  placement: FacetPanelPlacement,
  shared: FacetPanelRenderSharedState
): RenderedPanelTracker {
  const { ctx, xField, xAxisType, seriesList, leftSeries, rightSeries, seriesColorMap } = shared;
  const { isScatter, isStacked, isNormalized, isCombo, isBarLayout, formatLeft, formatRight } =
    shared;

  const panelGroup = createSvgEl('g', {
    transform: `translate(${placement.x}, ${placement.y})`,
    'data-pc-facet-panel': panel.value,
    'data-pc-facet-empty': panel.isEmpty ? 'true' : 'false',
    role: 'group',
    'aria-label': panel.isEmpty
      ? `${panel.title}: ${shared.emptyMessage}`
      : `${panel.title} (${panel.rows.length} rows)`,
  });
  svg.appendChild(panelGroup);

  panelGroup.appendChild(
    createSvgEl('rect', {
      x: 0,
      y: 0,
      width: placement.outerWidth,
      height: placement.outerHeight,
      rx: 6,
      fill: 'var(--pd-surface, #ffffff)',
      stroke: 'var(--pd-border, #e2e8f0)',
      'stroke-width': 1,
    })
  );
  panelGroup.appendChild(
    createSvgEl('line', {
      x1: 0,
      x2: placement.outerWidth,
      y1: placement.headerHeight,
      y2: placement.headerHeight,
      stroke: 'var(--pd-border, #e2e8f0)',
      'stroke-width': 1,
    })
  );
  const titleEl = createSvgEl('text', {
    x: 10,
    y: Math.round(placement.headerHeight * 0.68),
    fill: 'var(--pd-text, #0f172a)',
    'font-size': 12,
    'font-weight': 600,
    'data-pc-facet-title': panel.value,
  });
  titleEl.textContent = panel.title;
  panelGroup.appendChild(titleEl);

  const g = createSvgEl('g', {
    transform: `translate(${placement.marginLeft}, ${placement.marginTop})`,
  });
  panelGroup.appendChild(g);

  const plotW = placement.plotWidth;
  const plotH = placement.plotHeight;

  const panelYScale =
    shared.sharedY || panel.isEmpty
      ? shared.sharedYScale
      : (() => {
          const r = computePanelYRange(
            panel.rows,
            leftSeries.length > 0 ? leftSeries : seriesList,
            isStacked,
            isNormalized,
            ctx.options.referenceLine
          );
          return buildFacetYScale(r.min, r.max, ctx.options.yAxis);
        })();

  const panelY2Scale = !shared.hasRightAxis
    ? null
    : shared.sharedY || panel.isEmpty
      ? shared.sharedY2Scale
      : (() => {
          const r = computePanelYRange(panel.rows, rightSeries, false, false);
          return buildFacetYScale(r.min, r.max, ctx.options.y2Axis);
        })();

  if (!panel.isEmpty || shared.sharedY) {
    for (const tick of panelYScale.ticks) {
      const y = panelYScale.map(tick, plotH, 0);
      if (shared.showGrid) {
        g.appendChild(
          createSvgEl('line', {
            x1: 0,
            x2: plotW,
            y1: y,
            y2: y,
            stroke: 'var(--pd-border, #e2e8f0)',
            'stroke-width': 1,
            opacity: panel.isEmpty ? 0.5 : 1,
          })
        );
      }
      if (placement.showYAxis) {
        const yTick = createSvgEl('text', {
          x: -6,
          y: y + 3.5,
          'text-anchor': 'end',
          fill: 'var(--pd-text-muted, #64748b)',
          'font-size': 10,
          'data-pc-facet-ytick': 'true',
        });
        yTick.textContent = formatLeft(tick);
        g.appendChild(yTick);
      }
    }
  }

  if (panelY2Scale && !panel.isEmpty && (!shared.sharedY || placement.col === shared.gridCols - 1)) {
    for (const tick of panelY2Scale.ticks) {
      const y = panelY2Scale.map(tick, plotH, 0);
      const y2Tick = createSvgEl('text', {
        x: plotW + 6,
        y: y + 3.5,
        'text-anchor': 'start',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 10,
        'data-axis': 'y2',
      });
      y2Tick.textContent = formatRight(tick);
      g.appendChild(y2Tick);
    }
  }

  if (panel.isEmpty) {
    const emptyLabel = createSvgEl('text', {
      x: plotW / 2,
      y: plotH / 2,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 12,
      'data-pc-facet-empty-label': 'true',
    });
    emptyLabel.textContent = shared.emptyMessage;
    g.appendChild(emptyLabel);
    return {
      panel,
      placement,
      crosshairLine: null,
      categories: [],
      rowByCategory: new Map(),
      rows: [],
      xScale: null,
      xRangeStart: 0,
      xRangeEnd: plotW,
      y2Scale: panelY2Scale,
      getXForRow: () => 0,
      getXForCategory: () => null,
    };
  }

  const zeroY = panelYScale.map(
    Math.max(panelYScale.domain[0], Math.min(panelYScale.domain[1], 0)),
    plotH,
    0
  );
  g.appendChild(
    createSvgEl('line', {
      x1: 0,
      x2: plotW,
      y1: zeroY,
      y2: zeroY,
      stroke: 'var(--pd-border, #cbd5e1)',
      'stroke-width': 1,
    })
  );

  const panelRows =
    xAxisType === 'category' && !isScatter && !shared.sharedX
      ? sliceDataByViewport(panel.rows, shared.viewport).data
      : panel.rows;

  const panelCategories =
    xAxisType === 'category' && !isScatter
      ? shared.sharedX
        ? shared.slicedSharedCategories
        : panelRows.map((r, rIdx) => String(xField ? (r[xField] ?? rIdx) : rIdx))
      : [];

  const rowByCategory = new Map<string, ChartDatum>();
  if (xAxisType === 'category' && !isScatter) {
    for (const row of panel.rows) {
      const key = String(xField ? (row[xField] ?? '') : '');
      if (!rowByCategory.has(key)) rowByCategory.set(key, row);
    }
  }

  let panelXScale: LinearScale | null = null;
  if (xAxisType === 'time' || xAxisType === 'linear' || isScatter) {
    if (shared.sharedX && shared.sharedContinuousDomain) {
      const [d0, d1] = shared.sharedContinuousDomain;
      panelXScale =
        xAxisType === 'time'
          ? computeTimeScale([d0, d1], ctx.options.xAxis?.ticks ?? 4, { min: d0, max: d1 })
          : computeLinearScale(d0, d1, ctx.options.xAxis?.ticks ?? 4, { min: d0, max: d1 });
    } else {
      const vals = panel.rows
        .map((row) =>
          xAxisType === 'time'
            ? parseTimestampOrNull(xField ? row[xField] : null)
            : parseNumericOrNull(xField ? row[xField] : null)
        )
        .filter((v): v is number => v !== null);
      const rawMin = vals.length > 0 ? Math.min(...vals) : 0;
      const rawMax = vals.length > 0 ? Math.max(...vals) : 1;
      const span = rawMax - rawMin;
      const effMin =
        isFullViewport(shared.viewport) || span <= 0 ? rawMin : rawMin + shared.viewport.start * span;
      const effMax =
        isFullViewport(shared.viewport) || span <= 0 ? rawMax : rawMin + shared.viewport.end * span;
      panelXScale =
        xAxisType === 'time'
          ? computeTimeScale([effMin, effMax], ctx.options.xAxis?.ticks ?? 4, {
              min: ctx.options.xAxis?.min ?? effMin,
              max: ctx.options.xAxis?.max ?? effMax,
            })
          : computeLinearScale(effMin, effMax, ctx.options.xAxis?.ticks ?? 4, {
              min: ctx.options.xAxis?.min ?? effMin,
              max: ctx.options.xAxis?.max ?? effMax,
            });
    }
  }

  const catCount = Math.max(1, panelCategories.length);
  const slotW = plotW / catCount;
  let xRangeStart = 0;
  let xRangeEnd = plotW;
  let continuousGroupW = Math.max(6, Math.min(28, slotW * 0.7));

  if (panelXScale && isBarLayout) {
    const uniqueXs = Array.from(
      new Set(
        panel.rows
          .map((r) =>
            xAxisType === 'time'
              ? parseTimestampOrNull(xField ? r[xField] : null)
              : parseNumericOrNull(xField ? r[xField] : null)
          )
          .filter((v): v is number => v !== null)
      )
    ).sort((a, b) => a - b);
    if (uniqueXs.length <= 1) {
      continuousGroupW = Math.max(6, Math.min(36, plotW * 0.24));
    } else {
      let minGap = plotW;
      for (let u = 1; u < uniqueXs.length; u++) {
        const gap = Math.abs(
          panelXScale.map(uniqueXs[u]!, 0, plotW) - panelXScale.map(uniqueXs[u - 1]!, 0, plotW)
        );
        if (gap > 0.001 && gap < minGap) minGap = gap;
      }
      continuousGroupW = Math.max(4, Math.min(28, minGap * 0.7));
    }
    const pad = Math.min(continuousGroupW / 2 + 2, plotW * 0.14);
    xRangeStart = pad;
    xRangeEnd = Math.max(pad + 1, plotW - pad);
  }

  const getXForCategory = (cat: string): number | null => {
    const cIdx = panelCategories.indexOf(cat);
    if (cIdx < 0) return null;
    if (isBarLayout) return cIdx * slotW + slotW / 2;
    return panelCategories.length > 1 ? (cIdx * plotW) / (panelCategories.length - 1) : plotW / 2;
  };

  const getXForRow = (row: ChartDatum, rIdx: number): number => {
    if (panelXScale) {
      const raw = xField ? row[xField] : rIdx;
      const num = xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
      if (num !== null) {
        if (panelXScale.domain[0] === panelXScale.domain[1]) {
          return (xRangeStart + xRangeEnd) / 2;
        }
        return panelXScale.map(num, xRangeStart, xRangeEnd);
      }
    }
    if (isBarLayout) return rIdx * slotW + slotW / 2;
    return catCount > 1 ? (rIdx * plotW) / (catCount - 1) : plotW / 2;
  };

  const labelCandidates: DataLabelCandidate[] = [];
  const avoidOverlapFlags: boolean[] = [];

  const drawCtx: FacetPanelDrawContext = {
    ctx,
    panel,
    placement,
    g,
    xField,
    xAxisType,
    seriesList,
    seriesColorMap,
    panelYScale,
    panelY2Scale,
    panelXScale,
    xRangeStart,
    xRangeEnd,
    plotW,
    plotH,
    slotW,
    continuousGroupW,
    isScatter,
    isStacked,
    isNormalized,
    isCombo,
    activeSelectedCategory: shared.activeSelectedCategory,
    panelCategories,
    rowByCategory,
    labelCandidates,
    avoidOverlapFlags,
    formatLeft,
    formatRight,
    getXForCategory,
    getXForRow,
    makeTooltipText: (cat, series, val, row, fmt) => {
      const iv = extractRowInterval(row, series.interval);
      if (ctx.options.formatTooltip) {
        return ctx.options.formatTooltip({
          category: cat,
          series,
          value: val,
          datum: row,
          lower: iv?.lower ?? null,
          upper: iv?.upper ?? null,
        });
      }
      const base =
        seriesList.length > 1
          ? `${panel.title} - ${String(cat)} (${series.label ?? series.key}): ${fmt(val)}`
          : `${panel.title} - ${String(cat)}: ${fmt(val)}`;
      return iv
        ? `${base} (${formatIntervalBoundsText(iv.lower, iv.upper, fmt, series.interval?.label)})`
        : base;
    },
    bindMarkInteraction: (el, category, series, val, row, formatter) => {
      if (!ctx.options.onSelect && !ctx.options.onDrillThrough) return;
      const iv = extractRowInterval(row, series.interval);
      const ivSuffix = iv
        ? `, ${formatIntervalBoundsText(iv.lower, iv.upper, formatter, series.interval?.label)}`
        : '';
      bindSelectableSvg(
        el,
        `${panel.title}, ${String(category)}, ${series.label ?? series.key}: ${formatter(val)}${ivSuffix}`,
        () => {
          ctx.emitSelect({
            field: xField,
            value: category,
            seriesKey: series.key,
            datum: row,
            facetField: shared.facetField,
            facetValue: panel.value,
          });
        },
        ctx.options.onDrillThrough
          ? () => {
              ctx.emitDrillThrough({
                field: xField,
                value: category,
                seriesKey: series.key,
                datum: row,
                chartType: ctx.options.type,
                facetField: shared.facetField,
                facetValue: panel.value,
              });
            }
          : undefined
      );
    },
    isSelectedCat: (cat) =>
      shared.activeSelectedCategory !== undefined &&
      shared.activeSelectedCategory !== null &&
      String(shared.activeSelectedCategory) === String(cat),
    isDimmedCat: (cat) =>
      shared.activeSelectedCategory !== undefined &&
      shared.activeSelectedCategory !== null &&
      String(shared.activeSelectedCategory) !== String(cat),
  };

  renderFacetPanelMarks(drawCtx);
  const crosshairLine = renderFacetPanelOverlays(
    drawCtx,
    shared.enableCrosshair,
    shared.enableSharedTooltip
  );

  return {
    panel,
    placement,
    crosshairLine,
    categories: panelCategories,
    rowByCategory,
    rows: panelRows,
    xScale: panelXScale,
    xRangeStart,
    xRangeEnd,
    y2Scale: panelY2Scale,
    getXForRow,
    getXForCategory,
  };
}
