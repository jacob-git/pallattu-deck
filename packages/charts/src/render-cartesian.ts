import { clampViewport, isFullViewport, sliceDataByViewport } from './exploration.js';
import { formatChartValue } from './format.js';
import {
  appendErrorBarSvg,
  appendIntervalBandSvg,
  expandRangeWithIntervals,
  extractRowInterval,
  formatIntervalBoundsText,
  resolveIntervalStyle,
  segmentIntervalPoints,
  type RowInterval,
} from './intervals.js';
import {
  createCartesianIncrementalHandle,
  type CartesianLiveState,
  type IncrementalSeriesNode,
} from './incremental-svg.js';
import { resolveDatumPointKey, resolvePointSelectionConfig } from './point-selection.js';
import { bindPointSelectionMark } from './point-selection-ui.js';
import { computeStackedAreaSeries } from './stacked-area.js';
import {
  computeLinearRegression,
  computeLinearScale,
  computeLogScale,
  computeTimeScale,
  formatTimeTick,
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
  createMarkerSvgElement,
  estimateLabelSize,
  formatDataLabelText,
  layoutDataLabels,
  resolveDataLabelConfig,
  resolveSeriesStyle,
  resizeMarkerSvgElement,
  selectLabeledPointIndices,
  type DataLabelCandidate,
} from './series-style.js';
import {
  annotateAccessibleSvg,
  appendChartAnnotations,
  appendLegendItem,
  appendReferenceLine,
  appendXAxisLabel,
  bindSelectableSvg,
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

  const computeRange = (targetSeries: ChartSeries[], stacked: boolean, normalized: boolean) => {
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
  };

  const leftRange = computeRange(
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
        const r = computeRange(rightSeries, false, false);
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

  // Left Y-axis ticks & gridlines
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

  // Right Y2-axis ticks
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

  // Axis titles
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

  // X-axis positioning (category, linear, or time)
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

  const makeTooltipText = (
    category: unknown,
    series: ChartSeries,
    val: number,
    row: ChartDatum,
    formatter: (v: number) => string
  ): string => {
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
      seriesList.length > 1
        ? `${String(category)} (${series.label ?? series.key}): ${formatter(val)}`
        : `${String(category)}: ${formatter(val)}`;
    return iv
      ? `${base} (${formatIntervalBoundsText(iv.lower, iv.upper, formatter, series.interval?.label)})`
      : base;
  };

  const renderXAxisLabels = (forBar: boolean) => {
    if (xScale) {
      const tz = ctx.options.xAxis?.timeZone ?? 'UTC';
      const labelStep = Math.max(1, Math.ceil((xScale.ticks.length * 64) / plotW));
      xScale.ticks.forEach((tick, idx) => {
        if (idx % labelStep !== 0 && idx !== xScale!.ticks.length - 1) return;
        const x =
          xScale!.domain[0] === xScale!.domain[1]
            ? (xRangeStart + xRangeEnd) / 2
            : xScale!.map(tick, xRangeStart, xRangeEnd);
        const text = ctx.options.xAxis?.format
          ? ctx.options.xAxis.format(tick)
          : xAxisType === 'time'
            ? formatTimeTick(tick, tz)
            : String(tick);
        appendXAxisLabel(xTicksGroup, text, x, plotH + 18, Math.max(54, plotW / xScale!.ticks.length));
      });
      return;
    }

    // Category label collision skipping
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
  };

  const renderIntervalLayer = (
    targetSeries: ChartSeries[],
    mode: 'band' | 'errorBar',
    getPointX: (row: ChartDatum, index: number, seriesIndex: number) => number
  ) => {
    targetSeries.forEach((series, sIdx) => {
      if (!series.interval) return;
      const ivStyle = resolveIntervalStyle(series, ctx.options.type);
      const wantsBand = ivStyle.style === 'band' || ivStyle.style === 'both';
      const wantsErrorBar = ivStyle.style === 'errorBar' || ivStyle.style === 'both';
      if (mode === 'band' && !wantsBand) return;
      if (mode === 'errorBar' && !wantsErrorBar) return;

      const color = ivStyle.color ?? seriesColorMap.get(series.key)!;
      const axisScale = series.yAxis === 'right' && y2Scale ? y2Scale : yScale;
      const points: Array<{
        x: number;
        yLower: number;
        yUpper: number;
        interval: RowInterval | null;
        category: unknown;
      }> = [];

      data.forEach((row, i) => {
        const iv = extractRowInterval(row, series.interval);
        const category = xField ? row[xField] : i;
        if (!iv) {
          points.push({ x: 0, yLower: 0, yUpper: 0, interval: null, category });
          return;
        }
        const x = getPointX(row, i, sIdx);
        points.push({
          x,
          yLower: axisScale.map(iv.lower, plotH, 0),
          yUpper: axisScale.map(iv.upper, plotH, 0),
          interval: iv,
          category,
        });
      });

      if (mode === 'band') {
        const segs = segmentIntervalPoints(points, ivStyle.connectNulls);
        for (const seg of segs) {
          appendIntervalBandSvg(g, seg, {
            seriesKey: series.key,
            color,
            opacity: ivStyle.opacity,
            strokeWidth: ivStyle.strokeWidth,
          });
        }
      } else {
        for (const pt of points) {
          if (!pt.interval) continue;
          if (xScale && (pt.x < 0 || pt.x > plotW)) continue;
          const isSelected =
            activeSelectedCategory !== undefined &&
            activeSelectedCategory !== null &&
            activeSelectedCategory === pt.category;
          const isDimmed =
            activeSelectedCategory !== undefined &&
            activeSelectedCategory !== null &&
            !isSelected;
          appendErrorBarSvg(g, pt, {
            seriesKey: series.key,
            color,
            strokeWidth: ivStyle.strokeWidth,
            capWidth: ivStyle.capWidth,
            opacity: isDimmed ? 0.32 : 0.92,
          });
        }
      }
    });
  };

  const incrementalSeriesNodes: IncrementalSeriesNode[] = [];
  let incrementalEligibleSegments = true;
  let incrementalHasInteractiveMarks = false;

  const renderLineOrAreaSeries = (targetSeries: ChartSeries[], forceArea: boolean) => {
    renderIntervalLayer(targetSeries, 'band', (row, i) => getRowX(row, i, isCombo));
    targetSeries.forEach((series) => {
      const color = seriesColorMap.get(series.key)!;
      const axisScale = series.yAxis === 'right' && y2Scale ? y2Scale : yScale;
      const axisFormatter = series.yAxis === 'right' && y2Scale ? formatRight : formatLeft;
      const axisZeroY = axisScale.map(
        Math.max(axisScale.domain[0], Math.min(axisScale.domain[1], 0)),
        plotH,
        0
      );
      const isArea = forceArea || series.type === 'area';
      const style = resolveSeriesStyle(series);
      const labelCfg = resolveDataLabelConfig(series.dataLabels, ctx.options.dataLabels);
      if (labelCfg) {
        avoidOverlapFlags.push(labelCfg.avoidOverlap);
      }

      // Split into contiguous non-null segments unless connectNulls is true
      const segments: Array<Array<[number, number, ChartDatum, unknown, number, number]>> = [];
      let currentSeg: Array<[number, number, ChartDatum, unknown, number, number]> = [];
      const validPoints: Array<{
        index: number;
        category: unknown;
        value: number;
        row: ChartDatum;
        x: number;
        y: number;
      }> = [];

      data.forEach((row, i) => {
        const val = parseNumericOrNull(row[series.key]);
        if (val === null) {
          if (!series.connectNulls && currentSeg.length > 0) {
            segments.push(currentSeg);
            currentSeg = [];
          }
          return;
        }
        const x = getRowX(row, i, isCombo);
        const y = axisScale.map(val, plotH, 0);
        const category = xField ? row[xField] : i;
        currentSeg.push([x, y, row, category, val, i]);
        validPoints.push({ index: i, category, value: val, row, x, y });
      });
      if (currentSeg.length > 0) segments.push(currentSeg);

      if (segments.length !== 1) {
        incrementalEligibleSegments = false;
      }
      let seriesAreaEl: SVGPathElement | null = null;
      let seriesPolyEl: SVGPolylineElement | null = null;
      let seriesLastMarkerEl: SVGElement | null = null;
      let seriesLastMarkerShape = style.marker.shape;
      let seriesLastMarkerSize = style.marker.size;
      let seriesLastMarkerHitOnly = false;

      for (const seg of segments) {
        if (isArea && seg.length > 1) {
          const firstX = seg[0]![0];
          const lastX = seg[seg.length - 1]![0];
          const areaPath = `M ${firstX} ${axisZeroY} L ${seg.map(([x, y]) => `${x} ${y}`).join(' L ')} L ${lastX} ${axisZeroY} Z`;
          seriesAreaEl = createSvgEl('path', {
            d: areaPath,
            fill: color,
            opacity: style.areaOpacity,
            'data-series-key': series.key,
          });
          g.appendChild(seriesAreaEl);
        }

        if (seg.length > 1) {
          const polyAttrs: Record<string, string | number> = {
            points: seg.map(([x, y]) => `${x},${y}`).join(' '),
            fill: 'none',
            stroke: color,
            'stroke-width': style.strokeWidth,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
            'data-line-style': style.lineStyle,
            'data-series-key': series.key,
          };
          if (style.dasharray) {
            polyAttrs['stroke-dasharray'] = style.dasharray;
          }
          if (series.opacity !== undefined) {
            polyAttrs.opacity = style.opacity;
          }
          seriesPolyEl = createSvgEl('polyline', polyAttrs);
          g.appendChild(seriesPolyEl);
        }

        if (data.length <= 120) {
          if (style.marker.visible || ctx.options.onSelect || ctx.options.onDrillThrough || psCfg.enabled) {
            incrementalHasInteractiveMarks = true;
          }
          for (const [x, y, row, category, val, ptIdx] of seg) {
            const globalIdx = sliced.startIndex + ptIdx;
            const pointKey = resolveDatumPointKey(row, globalIdx, psCfg.keyField);
            const isPtSelected = psCfg.enabled && selectedPointKeys.has(pointKey);
            const ptOpacity = hasPointSelection
              ? isPtSelected
                ? 1
                : 0.28
              : series.opacity;
            const iv = extractRowInterval(row, series.interval);
            const ivSuffix = iv
              ? `, ${formatIntervalBoundsText(iv.lower, iv.upper, axisFormatter, series.interval?.label)}`
              : '';
            const markLabel = `${String(category)}, ${series.label ?? series.key}: ${axisFormatter(val)}${ivSuffix}`;
            const onSingle = ctx.options.onSelect
              ? () =>
                  ctx.emitSelect({
                    field: xField,
                    value: category,
                    seriesKey: series.key,
                    datum: row,
                  })
              : undefined;
            const onDrill = ctx.options.onDrillThrough
              ? () =>
                  ctx.emitDrillThrough({
                    field: xField,
                    value: category,
                    seriesKey: series.key,
                    datum: row,
                    chartType: ctx.options.type,
                  })
              : undefined;

            if (style.marker.visible) {
              const markerSize = isPtSelected ? style.marker.size + 2 : style.marker.size;
              if (isPtSelected) {
                g.appendChild(
                  createSvgEl('circle', {
                    cx: x,
                    cy: y,
                    r: markerSize + 3,
                    fill: 'none',
                    stroke: 'var(--pd-text, #0f172a)',
                    'stroke-width': 2,
                    'pointer-events': 'none',
                    'data-pc-selection-ring': 'true',
                  })
                );
              }
              const markerEl = createMarkerSvgElement({
                shape: style.marker.shape,
                cx: x,
                cy: y,
                size: markerSize,
                color,
                hollow: style.marker.hollow,
                seriesKey: series.key,
                opacity: ptOpacity,
                interactive: Boolean(ctx.options.onSelect || psCfg.enabled),
              });
              markerEl.addEventListener('mousemove', (ev) => {
                resizeMarkerSvgElement(
                  markerEl,
                  style.marker.shape,
                  x,
                  y,
                  markerSize + 1.5
                );
                ctx.showTooltip(ev, makeTooltipText(category, series, val, row, axisFormatter));
              });
              markerEl.addEventListener('mouseleave', () => {
                resizeMarkerSvgElement(markerEl, style.marker.shape, x, y, markerSize);
                ctx.hideTooltip();
              });
              if (psCfg.enabled) {
                bindPointSelectionMark({
                  el: markerEl,
                  key: pointKey,
                  isSelected: isPtSelected,
                  ariaLabel: markLabel,
                  ctx,
                  markList,
                  onSingleSelect: onSingle,
                  onDrillThrough: onDrill,
                });
                markList.push(markerEl);
              } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
                bindSelectableSvg(
                  markerEl,
                  markLabel,
                  () => onSingle?.(),
                  onDrill
                );
              }
              g.appendChild(markerEl);
              seriesLastMarkerEl = markerEl;
              seriesLastMarkerShape = style.marker.shape;
              seriesLastMarkerSize = markerSize;
              seriesLastMarkerHitOnly = false;
            } else if (ctx.options.onSelect || ctx.options.onDrillThrough || psCfg.enabled) {
              const hit = createSvgEl('circle', {
                cx: x,
                cy: y,
                r: 6,
                fill: 'transparent',
                stroke: 'none',
                'data-pc-marker': 'none',
                'data-pc-hit-target': 'true',
                'data-series-key': series.key,
                style: 'cursor:pointer;',
              });
              hit.addEventListener('mousemove', (ev) => {
                ctx.showTooltip(ev, makeTooltipText(category, series, val, row, axisFormatter));
              });
              hit.addEventListener('mouseleave', () => {
                ctx.hideTooltip();
              });
              if (psCfg.enabled) {
                bindPointSelectionMark({
                  el: hit,
                  key: pointKey,
                  isSelected: isPtSelected,
                  ariaLabel: markLabel,
                  ctx,
                  markList,
                  onSingleSelect: onSingle,
                  onDrillThrough: onDrill,
                });
                markList.push(hit);
              } else {
                bindSelectableSvg(
                  hit,
                  markLabel,
                  () => onSingle?.(),
                  onDrill
                );
              }
              g.appendChild(hit);
              seriesLastMarkerEl = hit;
              seriesLastMarkerShape = 'none';
              seriesLastMarkerSize = 6;
              seriesLastMarkerHitOnly = true;
            }
          }
        }
      }

      incrementalSeriesNodes.push({
        series,
        isArea,
        axisSide: series.yAxis === 'right' && y2Scale ? 'right' : 'left',
        axisScale,
        axisZeroY,
        polyline: seriesPolyEl,
        areaPath: seriesAreaEl,
        lastMarkerEl: seriesLastMarkerEl,
        lastMarkerShape: seriesLastMarkerShape,
        lastMarkerSize: seriesLastMarkerSize,
        lastMarkerHitOnly: seriesLastMarkerHitOnly,
        formatter: axisFormatter,
      });

      if (labelCfg && validPoints.length > 0) {
        const labeledSet = selectLabeledPointIndices(
          validPoints,
          labelCfg.show,
          activeSelectedCategory
        );
        for (const pt of validPoints) {
          if (!labeledSet.has(pt.index)) continue;
          const text = formatDataLabelText(labelCfg, {
            category: pt.category,
            series,
            value: pt.value,
            index: pt.index,
            pointCount: data.length,
            datum: pt.row,
            formattedValue: axisFormatter(pt.value),
          });
          labelCandidates.push({
            id: `${series.key}:${pt.index}`,
            seriesKey: series.key,
            text,
            anchorX: pt.x,
            anchorY: pt.y,
            position: labelCfg.position,
            offset: labelCfg.offset,
            color: labelCfg.color ?? 'var(--pd-text, #0f172a)',
            priority: labelCfg.show === 'all' ? 5 : 10,
          });
        }
      }
    });
    renderIntervalLayer(targetSeries, 'errorBar', (row, i) => getRowX(row, i, isCombo));
  };

  const buildBarLabelMap = (targetSeries: ChartSeries[]) => {
    const map = new Map<
      string,
      { cfg: NonNullable<ReturnType<typeof resolveDataLabelConfig>>; indices: Set<number> }
    >();
    for (const s of targetSeries) {
      const cfg = resolveDataLabelConfig(s.dataLabels, ctx.options.dataLabels);
      if (!cfg) continue;
      avoidOverlapFlags.push(cfg.avoidOverlap);
      const pts: Array<{ index: number; category: unknown; value: number }> = [];
      data.forEach((row, idx) => {
        const val = parseNumericOrNull(row[s.key]);
        if (val !== null) {
          pts.push({ index: idx, category: xField ? row[xField] : idx, value: val });
        }
      });
      map.set(s.key, {
        cfg,
        indices: selectLabeledPointIndices(pts, cfg.show, activeSelectedCategory),
      });
    }
    return map;
  };

  const pushBarLabelCandidate = (
    entry: { cfg: NonNullable<ReturnType<typeof resolveDataLabelConfig>>; indices: Set<number> } | undefined,
    series: ChartSeries,
    row: ChartDatum,
    index: number,
    category: unknown,
    val: number,
    rectX: number,
    rectY: number,
    barW: number,
    rectH: number,
    formatter: (v: number) => string
  ) => {
    if (!entry || !entry.indices.has(index)) return;
    const { cfg } = entry;
    const text = formatDataLabelText(cfg, {
      category,
      series,
      value: val,
      index,
      pointCount: data.length,
      datum: row,
      formattedValue: formatter(val),
    });
    let anchorX = rectX + barW / 2;
    let anchorY = val < 0 ? rectY + rectH : rectY;
    let position = cfg.position;
    if (position === 'center') {
      anchorY = rectY + rectH / 2;
    } else if (position === 'bottom') {
      anchorY = rectY + rectH;
    } else if (position === 'right') {
      anchorX = rectX + barW;
      anchorY = rectY + rectH / 2;
    } else if (val < 0) {
      position = 'bottom';
      anchorY = rectY + rectH;
    }
    labelCandidates.push({
      id: `${series.key}:${index}`,
      seriesKey: series.key,
      text,
      anchorX,
      anchorY,
      position,
      offset: cfg.offset,
      color: cfg.color ?? 'var(--pd-text, #0f172a)',
      priority: cfg.show === 'all' ? 5 : 10,
    });
  };

  if (isStackedBar) {
    const groupPad = Math.min(20, slotW * 0.28);
    const barW = xScale ? continuousGroupW : Math.max(6, slotW - groupPad);
    const stackedLabelMap = buildBarLabelMap(seriesList);

    data.forEach((row, i) => {
      const category = xField ? row[xField] : i;
      const isSelected =
        activeSelectedCategory !== undefined &&
        activeSelectedCategory !== null &&
        activeSelectedCategory === category;
      const isDimmed =
        activeSelectedCategory !== undefined &&
        activeSelectedCategory !== null &&
        !isSelected;

      let absTotal = 0;
      if (isNormalized) {
        for (const s of seriesList) {
          const v = parseNumericOrNull(row[s.key]);
          if (v !== null) absTotal += Math.abs(v);
        }
      }

      let posAccum = 0;
      let negAccum = 0;
      const rectX = xScale
        ? getRowX(row, i, true) - barW / 2
        : i * slotW + groupPad / 2;
      if (xScale && (rectX + barW < 0 || rectX > plotW)) return;

      seriesList.forEach((series) => {
        const rawVal = parseNumericOrNull(row[series.key]);
        if (rawVal === null) return;
        const val = isNormalized ? (absTotal > 0 ? rawVal / absTotal : 0) : rawVal;
        const base = val >= 0 ? posAccum : negAccum;
        const top = base + val;
        if (val >= 0) posAccum = top;
        else negAccum = top;

        const yBase = yScale.map(base, plotH, 0);
        const yTop = yScale.map(top, plotH, 0);
        const rectY = Math.min(yBase, yTop);
        const rectH = Math.max(1, Math.abs(yBase - yTop));
        const color = seriesColorMap.get(series.key)!;
        const seriesStyle = resolveSeriesStyle(series);
        const baseOpacity = isDimmed ? 0.35 : seriesStyle.opacity;

        const bar = createSvgEl('rect', {
          x: rectX,
          y: rectY,
          width: barW,
          height: rectH,
          rx: 2,
          fill: color,
          opacity: baseOpacity,
          style: ctx.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
        });

        bar.addEventListener('mousemove', (ev) => {
          bar.setAttribute('opacity', '1');
          ctx.showTooltip(ev, makeTooltipText(category, series, val, row, formatLeft));
        });
        bar.addEventListener('mouseleave', () => {
          bar.setAttribute('opacity', String(baseOpacity));
          ctx.hideTooltip();
        });
        if (ctx.options.onSelect || ctx.options.onDrillThrough) {
          bindSelectableSvg(
            bar,
            `${String(category)}, ${series.label ?? series.key}: ${formatLeft(val)}`,
            () => {
              ctx.emitSelect({
                field: xField,
                value: category,
                seriesKey: series.key,
                datum: row,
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
                  });
                }
              : undefined
          );
        }

        g.appendChild(bar);
        pushBarLabelCandidate(
          stackedLabelMap.get(series.key),
          series,
          row,
          i,
          category,
          val,
          rectX,
          rectY,
          barW,
          rectH,
          formatLeft
        );
      });
    });

    renderXAxisLabels(true);
  } else if (isStackedArea) {
    const stacked = computeStackedAreaSeries(data, seriesList, isNormalizedArea);
    const xs = data.map((row, i) => getRowX(row, i, false));

    if (isNormalizedArea && stacked.zeroTotalIndices.length > 0) {
      for (const zIdx of stacked.zeroTotalIndices) {
        const zx = xs[zIdx]!;
        const cat = xField ? String(data[zIdx]![xField] ?? zIdx) : String(zIdx);
        g.appendChild(
          createSvgEl('line', {
            x1: zx,
            x2: zx,
            y1: 0,
            y2: plotH,
            stroke: 'var(--pd-text-muted, #94a3b8)',
            'stroke-width': 1.25,
            'stroke-dasharray': '3 3',
            'pointer-events': 'none',
            'data-pc-zero-total-month': cat,
          })
        );
      }
    }

    if (
      activeSelectedCategory !== undefined &&
      activeSelectedCategory !== null
    ) {
      const selIdx = data.findIndex(
        (row, idx) => (xField ? row[xField] : idx) === activeSelectedCategory
      );
      if (selIdx >= 0 && xs[selIdx] !== undefined) {
        g.appendChild(
          createSvgEl('line', {
            x1: xs[selIdx]!,
            x2: xs[selIdx]!,
            y1: 0,
            y2: plotH,
            stroke: 'var(--pd-text, #0f172a)',
            'stroke-width': 1.5,
            'stroke-dasharray': '4 2',
            'pointer-events': 'none',
            'data-pc-selected-month-line': String(activeSelectedCategory),
          })
        );
      }
    }

    stacked.bands.forEach((band) => {
      const { series, points } = band;
      if (points.length === 0) return;
      const color = seriesColorMap.get(series.key)!;
      const axisScale = series.yAxis === 'right' && y2Scale ? y2Scale : yScale;
      const style = resolveSeriesStyle(series);
      const areaOpacity = series.areaOpacity ?? 0.68;

      if (points.length > 1) {
        const upperSeg = points.map((pt, i) => `${xs[i]!} ${axisScale.map(pt.y1, plotH, 0)}`);
        const lowerSeg: string[] = [];
        for (let i = points.length - 1; i >= 0; i--) {
          lowerSeg.push(`${xs[i]!} ${axisScale.map(points[i]!.y0, plotH, 0)}`);
        }
        const areaD = `M ${upperSeg.join(' L ')} L ${lowerSeg.join(' L ')} Z`;
        g.appendChild(
          createSvgEl('path', {
            d: areaD,
            fill: color,
            opacity: areaOpacity,
            'data-pc-stacked-area-series': series.key,
            'data-series-key': series.key,
          })
        );

        const polyAttrs: Record<string, string | number> = {
          points: points.map((pt, i) => `${xs[i]!},${axisScale.map(pt.y1, plotH, 0)}`).join(' '),
          fill: 'none',
          stroke: color,
          'stroke-width': style.strokeWidth,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
          'data-series-key': series.key,
        };
        if (style.dasharray) {
          polyAttrs['stroke-dasharray'] = style.dasharray;
        }
        g.appendChild(createSvgEl('polyline', polyAttrs));
      }

      if (data.length <= 120) {
        points.forEach((pt, i) => {
          const row = data[i]!;
          const category = xField ? row[xField] : i;
          const x = xs[i]!;
          const y = axisScale.map(pt.y1, plotH, 0);
          const pointKey = resolveDatumPointKey(row, sliced.startIndex + i, psCfg.keyField);
          const isPtSelected = psCfg.enabled && selectedPointKeys.has(pointKey);
          const sharePct = pt.isZeroTotal ? '0%' : `${(pt.share * 100).toFixed(1)}%`;
          const totalStr = ctx.formatVal(pt.monthTotal);
          const valStr = ctx.formatVal(pt.rawValue);
          const tip = isNormalizedArea
            ? `${String(category)}, ${series.label ?? series.key}: ${pt.isZeroTotal ? '0% (Zero-total month)' : `${sharePct} (${valStr} of ${totalStr})`}`
            : `${String(category)}, ${series.label ?? series.key}: ${valStr} (${pt.isZeroTotal ? '0% of 0 total' : `${sharePct} of ${totalStr}`})`;

          const ptEl = createMarkerSvgElement({
            shape: style.marker.visible ? style.marker.shape : 'circle',
            cx: x,
            cy: y,
            size: style.marker.visible ? (isPtSelected ? style.marker.size + 2 : style.marker.size) : 4.5,
            color: style.marker.visible ? color : 'transparent',
            hollow: style.marker.visible ? style.marker.hollow : false,
            seriesKey: series.key,
            opacity: style.marker.visible ? (isPtSelected ? 1 : 0.92) : 1,
            interactive: Boolean(ctx.options.onSelect || ctx.options.onDrillThrough || psCfg.enabled),
          });
          ptEl.setAttribute('data-pc-stacked-point', `${series.key}:${i}`);
          ptEl.setAttribute('data-pc-stack-y0', String(pt.y0));
          ptEl.setAttribute('data-pc-stack-y1', String(pt.y1));
          ptEl.setAttribute('data-pc-month-total', String(pt.monthTotal));
          ptEl.setAttribute('data-pc-zero-total', pt.isZeroTotal ? 'true' : 'false');

          ptEl.addEventListener('mousemove', (ev) => {
            if (!style.marker.visible) {
              ptEl.setAttribute('fill', color);
            }
            ctx.showTooltip(ev, tip);
          });
          ptEl.addEventListener('mouseleave', () => {
            if (!style.marker.visible) {
              ptEl.setAttribute('fill', 'transparent');
            }
            ctx.hideTooltip();
          });

          const onSingle = ctx.options.onSelect
            ? () =>
                ctx.emitSelect({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                })
            : undefined;
          const onDrill = ctx.options.onDrillThrough
            ? () =>
                ctx.emitDrillThrough({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                  chartType: ctx.options.type,
                })
            : undefined;

          if (psCfg.enabled) {
            bindPointSelectionMark({
              el: ptEl,
              key: pointKey,
              isSelected: isPtSelected,
              ariaLabel: tip,
              ctx,
              markList,
              onSingleSelect: onSingle,
              onDrillThrough: onDrill,
            });
            markList.push(ptEl);
          } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
            bindSelectableSvg(ptEl, tip, () => onSingle?.(), onDrill);
          }
          g.appendChild(ptEl);
        });
      }
    });

    renderXAxisLabels(false);
  } else if (ctx.options.type === 'bar' || isCombo) {
    const barSeries = isCombo
      ? seriesList.filter((s) => (s.type ?? 'bar') === 'bar')
      : seriesList;
    const overlaySeries = isCombo
      ? seriesList.filter((s) => s.type === 'line' || s.type === 'area')
      : [];

    if (barSeries.length > 0) {
      const groupPad = Math.min(16, slotW * 0.22);
      const barGap = barSeries.length > 1 ? 3 : 0;
      const barW = xScale
        ? Math.max(
            3,
            (continuousGroupW - barGap * (barSeries.length - 1)) / barSeries.length
          )
        : Math.max(
            4,
            (slotW - groupPad - barGap * (barSeries.length - 1)) / barSeries.length
          );
      const totalGroupW = barSeries.length * barW + barGap * (barSeries.length - 1);
      const barLabelMap = buildBarLabelMap(barSeries);
      const getBarCenterX = (row: ChartDatum, i: number, sIdx: number) => {
        const rectX = xScale
          ? getRowX(row, i, true) - totalGroupW / 2 + sIdx * (barW + barGap)
          : i * slotW + groupPad / 2 + sIdx * (barW + barGap);
        return rectX + barW / 2;
      };
      renderIntervalLayer(barSeries, 'band', getBarCenterX);

      data.forEach((row, i) => {
        const category = xField ? row[xField] : i;
        const isSelected =
          activeSelectedCategory !== undefined &&
          activeSelectedCategory !== null &&
          activeSelectedCategory === category;
        const isDimmed =
          activeSelectedCategory !== undefined &&
          activeSelectedCategory !== null &&
          !isSelected;
        const centerX = xScale ? getRowX(row, i, true) : 0;
        if (xScale && (centerX + totalGroupW / 2 < 0 || centerX - totalGroupW / 2 > plotW)) {
          return;
        }

        barSeries.forEach((series, sIdx) => {
          const val = parseNumericOrNull(row[series.key]);
          if (val === null) return;
          const axisScale = series.yAxis === 'right' && y2Scale ? y2Scale : yScale;
          const axisFormatter = series.yAxis === 'right' && y2Scale ? formatRight : formatLeft;
          const axisZeroY = axisScale.map(
            Math.max(axisScale.domain[0], Math.min(axisScale.domain[1], 0)),
            plotH,
            0
          );
          const yVal = axisScale.map(val, plotH, 0);
          const rectY = Math.min(yVal, axisZeroY);
          const rectH = Math.max(1, Math.abs(axisZeroY - yVal));
          const rectX = xScale
            ? centerX - totalGroupW / 2 + sIdx * (barW + barGap)
            : i * slotW + groupPad / 2 + sIdx * (barW + barGap);
          const color = seriesColorMap.get(series.key)!;
          const seriesStyle = resolveSeriesStyle(series);
          const pointKey = resolveDatumPointKey(row, sliced.startIndex + i, psCfg.keyField);
          const isPtSelected = psCfg.enabled && selectedPointKeys.has(pointKey);
          const baseOpacity = hasPointSelection
            ? isPtSelected
              ? 1
              : 0.28
            : isDimmed
              ? 0.35
              : seriesStyle.opacity;

          const bar = createSvgEl('rect', {
            x: rectX,
            y: rectY,
            width: barW,
            height: rectH,
            rx: 3,
            fill: color,
            opacity: baseOpacity,
            stroke: isPtSelected ? 'var(--pd-text, #0f172a)' : 'none',
            'stroke-width': isPtSelected ? 2 : 0,
            style: ctx.options.onSelect || psCfg.enabled ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
          });

          bar.addEventListener('mousemove', (ev) => {
            bar.setAttribute('opacity', '1');
            ctx.showTooltip(ev, makeTooltipText(category, series, val, row, axisFormatter));
          });
          bar.addEventListener('mouseleave', () => {
            bar.setAttribute('opacity', String(baseOpacity));
            ctx.hideTooltip();
          });
          const iv = extractRowInterval(row, series.interval);
          const ivSuffix = iv
            ? `, ${formatIntervalBoundsText(iv.lower, iv.upper, axisFormatter, series.interval?.label)}`
            : '';
          const barLabel = `${String(category)}, ${series.label ?? series.key}: ${axisFormatter(val)}${ivSuffix}`;
          const onSingle = ctx.options.onSelect
            ? () =>
                ctx.emitSelect({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                })
            : undefined;
          const onDrill = ctx.options.onDrillThrough
            ? () =>
                ctx.emitDrillThrough({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                  chartType: ctx.options.type,
                })
            : undefined;
          if (psCfg.enabled) {
            bindPointSelectionMark({
              el: bar,
              key: pointKey,
              isSelected: isPtSelected,
              ariaLabel: barLabel,
              ctx,
              markList,
              onSingleSelect: onSingle,
              onDrillThrough: onDrill,
            });
            markList.push(bar);
          } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
            bindSelectableSvg(bar, barLabel, () => onSingle?.(), onDrill);
          }

          g.appendChild(bar);
          pushBarLabelCandidate(
            barLabelMap.get(series.key),
            series,
            row,
            i,
            category,
            val,
            rectX,
            rectY,
            barW,
            rectH,
            axisFormatter
          );
        });
      });
      renderIntervalLayer(barSeries, 'errorBar', getBarCenterX);
    }

    if (overlaySeries.length > 0) {
      renderLineOrAreaSeries(overlaySeries, false);
    }

    renderXAxisLabels(true);
  } else {
    renderLineOrAreaSeries(seriesList, ctx.options.type === 'area');
    renderXAxisLabels(false);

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

  // Annotations (line, band, point)
  if (ctx.options.annotations && ctx.options.annotations.length > 0) {
    const isBarLayout = isStackedBar || ctx.options.type === 'bar' || isCombo;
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
    });
  }

  // Selective data labels with collision avoidance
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

  // Crosshair, shared tooltip, wheel zoom, drag pan, and brush range selection
  const enableCrosshair = Boolean(ctx.options.crosshair);
  const enableSharedTooltip = Boolean(ctx.options.sharedTooltip);
  const enableZoom = Boolean(ctx.options.interactiveZoom);
  const enableBrush = Boolean(ctx.options.brushSelection);

  if (enableCrosshair || enableSharedTooltip || enableZoom || enableBrush) {
    const isBarLayout = isStackedBar || ctx.options.type === 'bar' || isCombo;
    const crosshairLine = enableCrosshair
      ? createSvgEl('line', {
          x1: 0,
          x2: 0,
          y1: 0,
          y2: plotH,
          stroke: 'var(--pd-accent, #2563eb)',
          'stroke-width': 1,
          'stroke-dasharray': '3 3',
          'pointer-events': 'none',
          'data-pc-crosshair': 'true',
          style: 'display:none;',
        })
      : null;
    if (crosshairLine) g.appendChild(crosshairLine);

    const brushRect =
      enableBrush || enableZoom
        ? createSvgEl('rect', {
            x: 0,
            y: 0,
            width: 0,
            height: plotH,
            fill: 'rgba(37, 99, 235, 0.16)',
            stroke: 'var(--pd-accent, #2563eb)',
            'stroke-width': 1,
            'pointer-events': 'none',
            'data-pc-brush': 'true',
            style: 'display:none;',
          })
        : null;
    if (brushRect) g.appendChild(brushRect);

    const findNearestIndex = (relX: number): number => {
      const activeData = liveState.data;
      if (activeData.length <= 1) return 0;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < activeData.length; i++) {
        const rx = getRowX(activeData[i]!, i, isBarLayout);
        const dist = Math.abs(rx - relX);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    if (enableCrosshair || enableSharedTooltip) {
      svg.addEventListener('pointermove', (ev) => {
        const rect = svg.getBoundingClientRect();
        const relX = ev.clientX - rect.left - margin.left;
        const relY = ev.clientY - rect.top - margin.top;
        if (relX < 0 || relX > plotW || relY < 0 || relY > plotH) {
          if (crosshairLine) crosshairLine.style.display = 'none';
          if (enableSharedTooltip) ctx.hideTooltip();
          return;
        }
        const activeData = liveState.data;
        const idx = findNearestIndex(relX);
        const row = activeData[idx];
        if (!row) return;
        const snapX = getRowX(row, idx, isBarLayout);
        if (crosshairLine) {
          crosshairLine.setAttribute('x1', String(snapX));
          crosshairLine.setAttribute('x2', String(snapX));
          crosshairLine.style.display = '';
        }
        if (enableSharedTooltip) {
          const category = xField ? row[xField] : idx;
          const lines: { label: string; value?: string; color?: string; isHeader?: boolean }[] = [
            { label: String(category), isHeader: true },
          ];
          const stackAbsTotal = isStackedArea
            ? seriesList.reduce((acc, s) => acc + Math.abs(parseNumericOrNull(row[s.key]) ?? 0), 0)
            : 0;
          const stackNetTotal = isStackedArea
            ? seriesList.reduce((acc, s) => acc + (parseNumericOrNull(row[s.key]) ?? 0), 0)
            : 0;
          for (const series of seriesList) {
            const val = parseNumericOrNull(row[series.key]);
            const axisFmt = series.yAxis === 'right' && y2Scale ? formatRight : formatLeft;
            const iv = extractRowInterval(row, series.interval);
            if (isStackedArea) {
              const numVal = val ?? 0;
              const pct = stackAbsTotal > 0 ? `${((numVal / stackAbsTotal) * 100).toFixed(1)}%` : '0%';
              lines.push({
                label: series.label ?? series.key,
                value: isNormalizedArea
                  ? `${pct} (${ctx.formatVal(numVal)})`
                  : `${ctx.formatVal(numVal)} (${pct})`,
                color: seriesColorMap.get(series.key),
              });
            } else if (val !== null || iv) {
              lines.push({
                label: series.label ?? series.key,
                value: val === null ? '-' : axisFmt(val),
                color: seriesColorMap.get(series.key),
              });
            }
            if (iv) {
              lines.push({
                label: series.interval?.label ?? `${series.label ?? series.key} range`,
                value: `${axisFmt(iv.lower)} to ${axisFmt(iv.upper)}`,
              });
            }
          }
          if (isStackedArea) {
            lines.push({
              label: 'Month Total',
              value: stackAbsTotal === 0 ? '0 (Zero-total month)' : ctx.formatVal(stackNetTotal),
            });
          }
          ctx.showHtmlTooltip(ev.clientX, ev.clientY, lines);
        }
      });

      svg.addEventListener('pointerleave', () => {
        if (crosshairLine) crosshairLine.style.display = 'none';
        if (enableSharedTooltip) ctx.hideTooltip();
      });
    }

    if (enableZoom) {
      svg.addEventListener(
        'wheel',
        (ev) => {
          ev.preventDefault();
          const rect = svg.getBoundingClientRect();
          const relX = Math.max(0, Math.min(plotW, ev.clientX - rect.left - margin.left));
          const anchor = plotW > 0 ? relX / plotW : 0.5;
          if (ev.deltaY < 0) {
            ctx.zoomIn(0.8, anchor);
          } else if (ev.deltaY > 0) {
            ctx.zoomOut(1.25, anchor);
          }
        },
        { passive: false }
      );
    }

    if (enableBrush || enableZoom) {
      svg.addEventListener('pointerdown', (downEv) => {
        if (downEv.button !== 0) return;
        const rect = svg.getBoundingClientRect();
        const startRelX = downEv.clientX - rect.left - margin.left;
        const startRelY = downEv.clientY - rect.top - margin.top;
        if (startRelX < 0 || startRelX > plotW || startRelY < 0 || startRelY > plotH) return;

        const curVp = ctx.getViewport();
        const isBrushDrag = enableBrush || downEv.shiftKey;
        const isPanDrag = !isBrushDrag && enableZoom && !isFullViewport(curVp);
        if (!isBrushDrag && !isPanDrag) return;

        let dragged = false;
        const initialVp = { ...curVp };

        const onMove = (moveEv: PointerEvent) => {
          const curRelX = Math.max(0, Math.min(plotW, moveEv.clientX - rect.left - margin.left));
          if (!dragged && Math.abs(curRelX - startRelX) < 5) return;
          dragged = true;

          if (isBrushDrag && brushRect) {
            const left = Math.min(startRelX, curRelX);
            const w = Math.abs(curRelX - startRelX);
            brushRect.setAttribute('x', String(left));
            brushRect.setAttribute('width', String(w));
            brushRect.style.display = '';
          } else if (isPanDrag) {
            const deltaFrac = ((startRelX - curRelX) / Math.max(1, plotW)) * (initialVp.end - initialVp.start);
            const span = initialVp.end - initialVp.start;
            let nextStart = initialVp.start + deltaFrac;
            if (nextStart < 0) nextStart = 0;
            if (nextStart + span > 1) nextStart = 1 - span;
            ctx.setViewport(clampViewport({ start: nextStart, end: nextStart + span }));
          }
        };

        const onUp = (upEv: PointerEvent) => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          if (brushRect) brushRect.style.display = 'none';

          if (!dragged || !isBrushDrag) return;
          const endRelX = Math.max(0, Math.min(plotW, upEv.clientX - rect.left - margin.left));
          const leftPx = Math.min(startRelX, endRelX);
          const rightPx = Math.max(startRelX, endRelX);
          if (rightPx - leftPx < 6) return;

          const startIdx = findNearestIndex(leftPx);
          const endIdx = findNearestIndex(rightPx);
          const lo = Math.min(startIdx, endIdx);
          const hi = Math.max(startIdx, endIdx);
          const activeData = liveState.data;
          const selectedSlice = activeData.slice(lo, hi + 1);
          const startCat = xField ? selectedSlice[0]?.[xField] : sliced.startIndex + lo;
          const endCat = xField
            ? selectedSlice[selectedSlice.length - 1]?.[xField]
            : sliced.startIndex + hi;

          if (enableBrush) {
            ctx.emitRangeSelect({
              start: startCat,
              end: endCat,
              startIndex: sliced.startIndex + lo,
              endIndex: sliced.startIndex + hi,
              data: selectedSlice,
            });
          }
          if (enableZoom && !enableBrush) {
            const span = initialVp.end - initialVp.start;
            const nextStart = initialVp.start + (leftPx / Math.max(1, plotW)) * span;
            const nextEnd = initialVp.start + (rightPx / Math.max(1, plotW)) * span;
            ctx.setViewport(clampViewport({ start: nextStart, end: nextEnd }));
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
    }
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
