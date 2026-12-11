import {
  buildCartesianTooltipText,
  renderCartesianAxesAndGrid,
  renderCartesianXAxisLabels,
  type CartesianSharedContext,
} from './cartesian-axes.js';
import { renderCartesianGroupedOrComboSeries, renderCartesianStackedBars } from './cartesian-bars.js';
import { attachCartesianInteractions } from './cartesian-interactions.js';
import { renderCartesianLineOrAreaSeries } from './cartesian-lines.js';
import { renderCartesianStackedAreas } from './cartesian-stacked-area.js';
import { sliceDataByViewport } from './exploration.js';
import {
  removeAnnotationById,
  resolveInteractiveAnnotationConfig,
} from './chart-annotations-interactive.js';
import { formatChartValue } from './format.js';
import { expandRangeWithIntervals } from './intervals.js';
import {
  createCartesianIncrementalHandle,
  type CartesianLiveState,
  type IncrementalSeriesNode,
} from './incremental-svg.js';
import { resolvePointSelectionConfig } from './point-selection.js';
import {
  computeLinearRegression,
  computeLinearScale,
  computeLogScale,
  computeTimeScale,
  parseNumericOrNull,
  parseTimestampOrNull,
  type LinearScale,
} from './scales.js';
import {
  getVisibleSeries,
  reconcileHiddenSeries,
  toggleHiddenSeries,
} from './series-state.js';
import {
  appendPlacedDataLabels,
  estimateLabelSize,
  formatDataLabelText,
  layoutDataLabels,
  resolveDataLabelConfig,
  selectLabeledPointIndices,
  type DataLabelCandidate,
} from './series-style.js';
import {
  annotateAccessibleSvg,
  appendChartAnnotations,
  appendLegendItem,
  appendReferenceLine,
  createSvgEl,
  toNumber,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { AxisConfig, ChartDatum, ChartSeries } from './types.js';

function formatAxisTick(
  val: number,
  axis: AxisConfig | undefined,
  fallbackFormat: (v: number) => string
): string {
  if (axis?.format) return axis.format(val);
  if (axis?.valueFormat) return formatChartValue(val, axis.valueFormat);
  return fallbackFormat(val);
}

function buildYScale(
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

function computeSeriesRange(
  data: ChartDatum[],
  targetSeries: ChartSeries[],
  stacked: boolean,
  normalized: boolean
): { min: number; max: number } {
  if (normalized) {
    let hasNeg = false;
    let hasPos = false;
    for (const row of data) {
      for (const s of targetSeries) {
        const v = parseNumericOrNull(row[s.key]);
        if (v !== null && v < 0) hasNeg = true;
        if (v !== null && v > 0) hasPos = true;
      }
    }
    return { min: hasNeg ? -1 : 0, max: hasPos || !hasNeg ? 1 : 0 };
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  if (stacked) {
    minVal = 0;
    maxVal = 0;
    for (const row of data) {
      let posSum = 0;
      let negSum = 0;
      for (const s of targetSeries) {
        const v = parseNumericOrNull(row[s.key]);
        if (v === null) continue;
        if (v >= 0) posSum += v;
        else negSum += v;
      }
      if (posSum > maxVal) maxVal = posSum;
      if (negSum < minVal) minVal = negSum;
    }
  } else {
    for (const row of data) {
      for (const s of targetSeries) {
        const v = parseNumericOrNull(row[s.key]);
        if (v === null) continue;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    const expanded = expandRangeWithIntervals(data, targetSeries, { min: minVal, max: maxVal });
    minVal = expanded.min;
    maxVal = expanded.max;
    if (!Number.isFinite(minVal)) minVal = 0;
    if (!Number.isFinite(maxVal)) maxVal = 10;
  }
  return { min: minVal, max: maxVal };
}

export function renderCartesianChart(
  ctx: ChartRenderContext,
  fullData: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const allSeries = ctx.resolveSeries();
  if (allSeries.length === 0) return;

  const viewport = ctx.getViewport();
  const sliced = sliceDataByViewport(fullData, viewport);
  const data = sliced.data;
  const activeSelectedCategory = ctx.getSelectedCategory();
  const psCfg = resolvePointSelectionConfig(ctx.options.pointSelection);
  const selectedPointKeys = ctx.getSelectedPointKeys();
  const hasPointSelection = psCfg.enabled && selectedPointKeys.size > 0;
  const markList: SVGElement[] = [];

  const hiddenSeries = reconcileHiddenSeries(allSeries, ctx.getHiddenSeries());
  const seriesList = getVisibleSeries(allSeries, hiddenSeries);
  const seriesColorMap = new Map<string, string>();
  allSeries.forEach((s, idx) => {
    seriesColorMap.set(s.key, ctx.getSeriesColor(s, idx));
  });

  const showGrid = ctx.options.showGrid ?? true;
  const showLegend = ctx.options.showLegend ?? allSeries.length > 1;
  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  const isNormalizedBar = ctx.options.type === 'normalizedStackedBar';
  const isNormalizedArea = ctx.options.type === 'normalizedStackedArea';
  const isNormalized = isNormalizedBar || isNormalizedArea;
  const isStackedBar = ctx.options.type === 'stackedBar' || isNormalizedBar;
  const isStackedArea = ctx.options.type === 'stackedArea' || isNormalizedArea;
  const isStacked = isStackedBar || isStackedArea;
  const isCombo =
    ctx.options.type === 'combo' || seriesList.some((s) => s.type !== undefined);

  const leftSeries = seriesList.filter((s) => (s.yAxis ?? 'left') === 'left');
  const rightSeries = seriesList.filter((s) => s.yAxis === 'right');
  const hasRightAxis = rightSeries.length > 0;

  const formatLeft = (v: number) =>
    isNormalized
      ? `${Math.round(v * 100)}%`
      : formatAxisTick(v, ctx.options.yAxis, ctx.formatVal);
  const formatRight = (v: number) =>
    formatAxisTick(v, ctx.options.y2Axis, ctx.formatVal);

  const leftRange = computeSeriesRange(
    data,
    leftSeries.length > 0 ? leftSeries : seriesList,
    isStacked,
    isNormalized
  );
  if (ctx.options.referenceLine && Number.isFinite(ctx.options.referenceLine.value)) {
    const refVal = ctx.options.referenceLine.value;
    if (refVal > leftRange.max) leftRange.max = refVal;
    if (refVal < leftRange.min) leftRange.min = refVal;
  }

  const yScale = buildYScale(leftRange.min, leftRange.max, ctx.options.yAxis);
  const y2Scale = hasRightAxis
    ? (() => {
        const r = computeSeriesRange(data, rightSeries, false, false);
        return buildYScale(r.min, r.max, ctx.options.y2Axis);
      })()
    : null;

  const maxLeftTickLen = yScale.ticks.reduce(
    (max, tick) => Math.max(max, formatLeft(tick).length),
    3
  );
  const maxRightTickLen = y2Scale
    ? y2Scale.ticks.reduce((max, tick) => Math.max(max, formatRight(tick).length), 3)
    : 0;

  const hasXTitle = Boolean(ctx.options.xAxis?.title);
  const hasYTitle = Boolean(ctx.options.yAxis?.title);
  const hasY2Title = Boolean(hasRightAxis && ctx.options.y2Axis?.title);

  let hasAnyDataLabels = false;
  let needsTopLabelRoom = false;
  let maxRightLabelWidth = 0;
  let maxRightLabelOffset = 8;
  for (const s of seriesList) {
    const lblCfg = resolveDataLabelConfig(s.dataLabels, ctx.options.dataLabels);
    if (!lblCfg) continue;
    hasAnyDataLabels = true;
    if (lblCfg.position === 'top' || lblCfg.position === 'auto' || lblCfg.position === 'right') {
      needsTopLabelRoom = true;
    }
    if (lblCfg.position === 'right') {
      const axisFmt = s.yAxis === 'right' && y2Scale ? formatRight : formatLeft;
      const pts: Array<{ index: number; category: unknown; value: number; row: ChartDatum }> = [];
      data.forEach((row, idx) => {
        const val = parseNumericOrNull(row[s.key]);
        if (val !== null) {
          pts.push({ index: idx, category: xField ? row[xField] : idx, value: val, row });
        }
      });
      const chosen = selectLabeledPointIndices(pts, lblCfg.show, activeSelectedCategory);
      for (const pt of pts) {
        if (!chosen.has(pt.index)) continue;
        const text = formatDataLabelText(lblCfg, {
          category: pt.category,
          series: s,
          value: pt.value,
          index: pt.index,
          pointCount: data.length,
          datum: pt.row,
          formattedValue: axisFmt(pt.value),
        });
        const w = estimateLabelSize(text, 11).width;
        if (w > maxRightLabelWidth) {
          maxRightLabelWidth = w;
          maxRightLabelOffset = lblCfg.offset;
        }
      }
    }
  }

  const baseRightMargin = hasRightAxis
    ? Math.max(48, Math.ceil(maxRightTickLen * 7.2) + 16) + (hasY2Title ? 16 : 0)
    : 16;
  const rightLabelMargin =
    maxRightLabelWidth > 0 && !hasRightAxis
      ? Math.min(Math.floor(width * 0.42), Math.max(16, maxRightLabelWidth + maxRightLabelOffset + 12))
      : 16;

  const margin = {
    top: hasAnyDataLabels && needsTopLabelRoom ? 22 : 12,
    right: Math.max(baseRightMargin, rightLabelMargin),
    bottom: 28 + (hasXTitle ? 16 : 0),
    left: Math.max(48, Math.ceil(maxLeftTickLen * 7.2) + 16) + (hasYTitle ? 16 : 0),
  };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);
  const labelCandidates: DataLabelCandidate[] = [];
  const avoidOverlapFlags: boolean[] = [];

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  const chartTitle = ctx.options.caption ?? `${ctx.options.type} chart`;
  const hasIntervals = seriesList.some((s) => Boolean(s.interval));
  annotateAccessibleSvg(
    svg,
    chartTitle,
    `${data.length} categories across ${seriesList.length} visible series (${seriesList.map((s) => s.label ?? s.key).join(', ')})${hasIntervals ? ' with uncertainty intervals' : ''}. Range ${formatLeft(leftRange.min)} to ${formatLeft(leftRange.max)}.`
  );

  const g = createSvgEl('g', {
    transform: `translate(${margin.left}, ${margin.top})`,
  });
  svg.appendChild(g);
  const xTicksGroup = createSvgEl('g', { 'data-pc-x-ticks': 'true' });
  g.appendChild(xTicksGroup);

  const xAxisType = ctx.options.xAxis?.type ?? 'category';
  const slotW = plotW / Math.max(1, data.length);
  const hasBarSeries =
    isStackedBar ||
    ctx.options.type === 'bar' ||
    (isCombo && seriesList.some((s) => (s.type ?? 'bar') === 'bar'));
  let xScale: LinearScale | null = null;
  let continuousGroupW = Math.max(6, Math.min(36, slotW * 0.72));
  let xRangeStart = 0;
  let xRangeEnd = plotW;

  if (xAxisType === 'time') {
    const timestamps = data
      .map((row) => parseTimestampOrNull(xField ? row[xField] : null))
      .filter((t): t is number => t !== null);
    xScale = computeTimeScale(timestamps, ctx.options.xAxis?.ticks ?? 5, {
      min: ctx.options.xAxis?.min,
      max: ctx.options.xAxis?.max,
    });
  } else if (xAxisType === 'linear') {
    const nums = data
      .map((row) => parseNumericOrNull(xField ? row[xField] : null))
      .filter((n): n is number => n !== null);
    const xMin = nums.length > 0 ? Math.min(...nums) : 0;
    const xMax = nums.length > 0 ? Math.max(...nums) : 1;
    xScale = computeLinearScale(xMin, xMax, ctx.options.xAxis?.ticks ?? 5, {
      min: ctx.options.xAxis?.min ?? xMin,
      max: ctx.options.xAxis?.max ?? xMax,
    });
  }

  if (xScale && hasBarSeries) {
    const uniqueXs = Array.from(
      new Set(
        data
          .map((row) => {
            const raw = xField ? row[xField] : null;
            return xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
          })
          .filter((v): v is number => v !== null)
      )
    ).sort((a, b) => a - b);

    if (uniqueXs.length <= 1) {
      continuousGroupW = Math.max(8, Math.min(48, plotW * 0.25));
    } else {
      let minGapPx = plotW;
      for (let idx = 1; idx < uniqueXs.length; idx++) {
        const p1 = xScale.map(uniqueXs[idx - 1]!, 0, plotW);
        const p2 = xScale.map(uniqueXs[idx]!, 0, plotW);
        const gap = Math.abs(p2 - p1);
        if (gap > 0.001 && gap < minGapPx) minGapPx = gap;
      }
      continuousGroupW = Math.max(6, Math.min(36, minGapPx * 0.72, slotW * 0.72));
    }

    const edgePad = Math.min(continuousGroupW / 2 + 2, plotW * 0.15);
    xRangeStart = edgePad;
    xRangeEnd = Math.max(edgePad + 1, plotW - edgePad);
  }

  const liveState: CartesianLiveState = {
    data,
    xScale,
    xRangeStart,
    xRangeEnd,
  };

  const getRowX = (row: ChartDatum, i: number, forBar: boolean): number => {
    const activeXScale = liveState.xScale;
    const activeData = liveState.data;
    if (activeXScale) {
      const raw = xField ? row[xField] : i;
      const numeric =
        xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
      if (numeric !== null) {
        if (activeXScale.domain[0] === activeXScale.domain[1]) {
          return (liveState.xRangeStart + liveState.xRangeEnd) / 2;
        }
        return activeXScale.map(numeric, liveState.xRangeStart, liveState.xRangeEnd);
      }
    }
    if (forBar) return i * slotW + slotW / 2;
    return activeData.length > 1 ? (i * plotW) / (activeData.length - 1) : plotW / 2;
  };

  const incrementalSeriesNodes: IncrementalSeriesNode[] = [];
  const shared: CartesianSharedContext = {
    ctx,
    svg,
    g,
    xTicksGroup,
    data,
    fullSliceStartIndex: sliced.startIndex,
    xField,
    xAxisType,
    seriesList,
    seriesColorMap,
    yScale,
    y2Scale,
    xScale,
    xRangeStart,
    xRangeEnd,
    plotW,
    plotH,
    slotW,
    continuousGroupW,
    margin,
    hasRightAxis,
    isCombo,
    isNormalized,
    isNormalizedArea,
    isStackedBar,
    isStackedArea,
    activeSelectedCategory,
    psCfg,
    selectedPointKeys,
    hasPointSelection,
    markList,
    labelCandidates,
    avoidOverlapFlags,
    incrementalSeriesNodes,
    liveState,
    formatLeft,
    formatRight,
    getRowX,
    makeTooltipText: (cat, series, val, row, formatter) =>
      buildCartesianTooltipText(ctx, seriesList.length, cat, series, val, row, formatter),
  };

  renderCartesianAxesAndGrid(shared, showGrid);

  let incrementalEligibleSegments = true;
  let incrementalHasInteractiveMarks = false;

  if (isStackedBar) {
    renderCartesianStackedBars(shared);
    renderCartesianXAxisLabels(shared, true);
  } else if (isStackedArea) {
    renderCartesianStackedAreas(shared);
    renderCartesianXAxisLabels(shared, false);
  } else if (ctx.options.type === 'bar' || isCombo) {
    renderCartesianGroupedOrComboSeries(shared, (overlaySeries) => {
      const res = renderCartesianLineOrAreaSeries(shared, overlaySeries, false);
      incrementalEligibleSegments = res.eligibleSegments;
      incrementalHasInteractiveMarks = res.hasInteractiveMarks;
    });
    renderCartesianXAxisLabels(shared, true);
  } else {
    const res = renderCartesianLineOrAreaSeries(shared, seriesList, ctx.options.type === 'area');
    incrementalEligibleSegments = res.eligibleSegments;
    incrementalHasInteractiveMarks = res.hasInteractiveMarks;
    renderCartesianXAxisLabels(shared, false);

    if (ctx.options.showTrendline && data.length >= 2 && seriesList[0]) {
      const firstSeries = seriesList[0];
      const reg = computeLinearRegression(
        data.map((row, idx) => [idx, toNumber(row[firstSeries.key])])
      );
      if (reg) {
        const y1 = yScale.map(reg.predict(0), plotH, 0);
        const y2 = yScale.map(reg.predict(data.length - 1), plotH, 0);
        g.appendChild(
          createSvgEl('line', {
            x1: 0,
            x2: plotW,
            y1,
            y2,
            stroke: '#f59e0b',
            'stroke-width': 1.75,
            'stroke-dasharray': '6 4',
          })
        );
      }
    }
  }

  if (ctx.options.referenceLine && Number.isFinite(ctx.options.referenceLine.value)) {
    appendReferenceLine(
      g,
      ctx.options.referenceLine,
      yScale.map(ctx.options.referenceLine.value, plotH, 0),
      plotW,
      formatLeft
    );
  }

  if (ctx.options.annotations && ctx.options.annotations.length > 0) {
    const isBarLayout = isStackedBar || ctx.options.type === 'bar' || isCombo;
    const annCfg = resolveInteractiveAnnotationConfig(
      ctx.options.interactiveAnnotations,
      Boolean(ctx.options.onSelect)
    );
    appendChartAnnotations(g, ctx.options.annotations, {
      plotW,
      plotH,
      mapX: (val) => {
        if (xScale) {
          const numeric =
            xAxisType === 'time' ? parseTimestampOrNull(val) : parseNumericOrNull(val);
          if (numeric !== null) {
            return xScale.domain[0] === xScale.domain[1]
              ? (xRangeStart + xRangeEnd) / 2
              : xScale.map(numeric, xRangeStart, xRangeEnd);
          }
        }
        const idx = data.findIndex((row, i) => String(xField ? row[xField] : i) === String(val));
        if (idx >= 0) return getRowX(data[idx]!, idx, isBarLayout);
        return null;
      },
      mapY: (v) => yScale.map(v, plotH, 0),
      mapY2: y2Scale ? (v) => y2Scale.map(v, plotH, 0) : undefined,
      onRemove: annCfg.enabled
        ? (id) => ctx.emitAnnotationsChange?.(removeAnnotationById(ctx.options.annotations ?? [], id))
        : undefined,
    });
  }

  if (labelCandidates.length > 0) {
    const avoidOverlap = !avoidOverlapFlags.every((flag) => !flag);
    const { placed } = layoutDataLabels(
      labelCandidates,
      {
        minX: -margin.left + 4,
        maxX: plotW + margin.right - 4,
        minY: -margin.top + 4,
        maxY: plotH + 4,
      },
      avoidOverlap
    );
    appendPlacedDataLabels(g, placed);
  }

  attachCartesianInteractions(shared);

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
                ctx.setHiddenSeries(toggleHiddenSeries(allSeries, ctx.getHiddenSeries(), series.key));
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

  const isSimpleLineOrArea =
    (ctx.options.type === 'line' || ctx.options.type === 'area') && !isStacked && !isCombo;
  if (
    isSimpleLineOrArea &&
    incrementalEligibleSegments &&
    incrementalSeriesNodes.length > 0 &&
    data.length >= 2 &&
    !hasIntervals &&
    !hasAnyDataLabels &&
    !(ctx.options.annotations && ctx.options.annotations.length > 0) &&
    !ctx.options.showTrendline &&
    !hasPointSelection &&
    activeSelectedCategory === undefined
  ) {
    ctx.setIncrementalHandle?.(
      createCartesianIncrementalHandle({
        svg,
        xTicksGroup,
        xField,
        xAxisType,
        xAxisConfig: ctx.options.xAxis,
        yAxisConfig: ctx.options.yAxis,
        y2AxisConfig: ctx.options.y2Axis,
        referenceLine: ctx.options.referenceLine,
        leftScale: yScale,
        rightScale: y2Scale,
        plotW,
        plotH,
        chartTitle,
        formatLeft,
        hasInteractiveMarks: incrementalHasInteractiveMarks,
        seriesNodes: incrementalSeriesNodes,
        liveState,
      })
    );
  }
}
