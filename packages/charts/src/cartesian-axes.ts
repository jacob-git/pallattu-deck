import type { CartesianLiveState, IncrementalSeriesNode } from './incremental-svg.js';
import { extractRowInterval, formatIntervalBoundsText } from './intervals.js';
import { resolvePointSelectionConfig } from './point-selection.js';
import { formatTimeTick, type LinearScale } from './scales.js';
import type { DataLabelCandidate } from './series-style.js';
import { appendXAxisLabel, createSvgEl, type ChartRenderContext } from './svg-helpers.js';
import type { ChartDatum, ChartSeries } from './types.js';

export interface CartesianSharedContext {
  ctx: ChartRenderContext;
  svg: SVGSVGElement;
  g: SVGGElement;
  xTicksGroup: SVGGElement;
  data: ChartDatum[];
  fullSliceStartIndex: number;
  xField: string;
  xAxisType: 'category' | 'linear' | 'time' | 'log';
  seriesList: ChartSeries[];
  seriesColorMap: Map<string, string>;
  yScale: LinearScale;
  y2Scale: LinearScale | null;
  xScale: LinearScale | null;
  xRangeStart: number;
  xRangeEnd: number;
  plotW: number;
  plotH: number;
  slotW: number;
  continuousGroupW: number;
  margin: { top: number; right: number; bottom: number; left: number };
  hasRightAxis: boolean;
  isCombo: boolean;
  isNormalized: boolean;
  isNormalizedArea: boolean;
  isStackedBar: boolean;
  isStackedArea: boolean;
  activeSelectedCategory: unknown;
  psCfg: ReturnType<typeof resolvePointSelectionConfig>;
  selectedPointKeys: ReadonlySet<string>;
  hasPointSelection: boolean;
  markList: SVGElement[];
  labelCandidates: DataLabelCandidate[];
  avoidOverlapFlags: boolean[];
  incrementalSeriesNodes: IncrementalSeriesNode[];
  liveState: CartesianLiveState;
  formatLeft: (v: number) => string;
  formatRight: (v: number) => string;
  getRowX: (row: ChartDatum, i: number, forBar: boolean) => number;
  makeTooltipText: (
    category: unknown,
    series: ChartSeries,
    val: number,
    row: ChartDatum,
    formatter: (v: number) => string
  ) => string;
}

/** Formats axis/tooltip text with optional uncertainty interval range suffix. */
export function buildCartesianTooltipText(
  ctx: ChartRenderContext,
  seriesListLength: number,
  category: unknown,
  series: ChartSeries,
  val: number,
  row: ChartDatum,
  formatter: (v: number) => string
): string {
  const iv = extractRowInterval(row, series.interval);
  if (ctx.options.formatTooltip) {
    return ctx.options.formatTooltip({
      category,
      series,
      value: val,
      datum: row,
      lower: iv?.lower ?? null,
      upper: iv?.upper ?? null,
    });
  }
  const base =
    seriesListLength > 1
      ? `${String(category)} (${series.label ?? series.key}): ${formatter(val)}`
      : `${String(category)}: ${formatter(val)}`;
  return iv
    ? `${base} (${formatIntervalBoundsText(iv.lower, iv.upper, formatter, series.interval?.label)})`
    : base;
}

/** Renders left Y, optional right Y2, gridlines, zero baseline, and axis titles. */
export function renderCartesianAxesAndGrid(
  shared: CartesianSharedContext,
  showGrid: boolean
): void {
  const {
    ctx,
    g,
    yScale,
    y2Scale,
    plotW,
    plotH,
    margin,
    hasRightAxis,
    formatLeft,
    formatRight,
  } = shared;

  for (const tick of yScale.ticks) {
    const y = yScale.map(tick, plotH, 0);
    if (showGrid) {
      g.appendChild(
        createSvgEl('line', {
          x1: 0,
          x2: plotW,
          y1: y,
          y2: y,
          stroke: 'var(--pd-border, #e2e8f0)',
          'stroke-width': 1,
        })
      );
    }
    const label = createSvgEl('text', {
      x: -8,
      y: y + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    label.textContent = formatLeft(tick);
    g.appendChild(label);
  }

  if (y2Scale) {
    for (const tick of y2Scale.ticks) {
      const y = y2Scale.map(tick, plotH, 0);
      const label = createSvgEl('text', {
        x: plotW + 8,
        y: y + 4,
        'text-anchor': 'start',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
        'data-axis': 'y2',
      });
      label.textContent = formatRight(tick);
      g.appendChild(label);
    }
  }

  if (ctx.options.xAxis?.title) {
    const t = createSvgEl('text', {
      x: plotW / 2,
      y: plotH + 38,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
      'font-weight': 600,
    });
    t.textContent = ctx.options.xAxis.title;
    g.appendChild(t);
  }
  if (ctx.options.yAxis?.title) {
    const t = createSvgEl('text', {
      x: -margin.left + 12,
      y: plotH / 2,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
      'font-weight': 600,
      transform: `rotate(-90, ${-margin.left + 12}, ${plotH / 2})`,
    });
    t.textContent = ctx.options.yAxis.title;
    g.appendChild(t);
  }
  if (hasRightAxis && ctx.options.y2Axis?.title) {
    const rx = plotW + margin.right - 12;
    const t = createSvgEl('text', {
      x: rx,
      y: plotH / 2,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
      'font-weight': 600,
      transform: `rotate(90, ${rx}, ${plotH / 2})`,
    });
    t.textContent = ctx.options.y2Axis.title;
    g.appendChild(t);
  }

  const zeroY = yScale.map(Math.max(yScale.domain[0], Math.min(yScale.domain[1], 0)), plotH, 0);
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
}

/** Renders collision-skipped continuous or category X-axis tick labels. */
export function renderCartesianXAxisLabels(
  shared: CartesianSharedContext,
  forBar: boolean
): void {
  const {
    ctx,
    xTicksGroup,
    xScale,
    xRangeStart,
    xRangeEnd,
    xAxisType,
    data,
    xField,
    plotW,
    plotH,
    slotW,
    getRowX,
  } = shared;

  if (xScale) {
    const tz = ctx.options.xAxis?.timeZone ?? 'UTC';
    const labelStep = Math.max(1, Math.ceil((xScale.ticks.length * 64) / plotW));
    xScale.ticks.forEach((tick, idx) => {
      if (idx % labelStep !== 0 && idx !== xScale.ticks.length - 1) return;
      const x =
        xScale.domain[0] === xScale.domain[1]
          ? (xRangeStart + xRangeEnd) / 2
          : xScale.map(tick, xRangeStart, xRangeEnd);
      const text = ctx.options.xAxis?.format
        ? ctx.options.xAxis.format(tick)
        : xAxisType === 'time'
          ? formatTimeTick(tick, tz)
          : String(tick);
      appendXAxisLabel(xTicksGroup, text, x, plotH + 18, Math.max(54, plotW / xScale.ticks.length));
    });
    return;
  }

  const minLabelGap = 48;
  const step = Math.max(1, Math.ceil(minLabelGap / Math.max(1, slotW)));
  data.forEach((row, i) => {
    if (i % step !== 0) return;
    const category = xField ? row[xField] : i;
    const text = ctx.options.xAxis?.format
      ? ctx.options.xAxis.format(String(category ?? ''))
      : String(category ?? '');
    const x = getRowX(row, i, forBar);
    appendXAxisLabel(xTicksGroup, text, x, plotH + 18, Math.max(44, slotW * step));
  });
}
