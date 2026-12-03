import { clampViewport, isFullViewport, sliceDataByViewport } from './exploration.js';
import { formatChartValue } from './format.js';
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

  const hiddenSeries = reconcileHiddenSeries(allSeries, ctx.getHiddenSeries());
  const seriesList = getVisibleSeries(allSeries, hiddenSeries);
  const seriesColorMap = new Map<string, string>();
  allSeries.forEach((s, idx) => {
    seriesColorMap.set(s.key, ctx.getSeriesColor(s, idx));
  });

  const showGrid = ctx.options.showGrid ?? true;
  const showLegend = ctx.options.showLegend ?? allSeries.length > 1;
  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  const isNormalized = ctx.options.type === 'normalizedStackedBar';
  const isStacked = ctx.options.type === 'stackedBar' || isNormalized;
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
      return { min: hasNeg ? -1 : 0, max: hasPos ? 1 : 0 };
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

  const margin = {
    top: 12,
    right: hasRightAxis
      ? Math.max(48, Math.ceil(maxRightTickLen * 7.2) + 16) + (hasY2Title ? 16 : 0)
      : 16,
    bottom: 28 + (hasXTitle ? 16 : 0),
    left: Math.max(48, Math.ceil(maxLeftTickLen * 7.2) + 16) + (hasYTitle ? 16 : 0),
  };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  const chartTitle = ctx.options.caption ?? `${ctx.options.type} chart`;
  annotateAccessibleSvg(
    svg,
    chartTitle,
    `${data.length} categories across ${seriesList.length} visible series (${seriesList.map((s) => s.label ?? s.key).join(', ')}). Range ${formatLeft(leftRange.min)} to ${formatLeft(leftRange.max)}.`
  );

  const g = createSvgEl('g', {
    transform: `translate(${margin.left}, ${margin.top})`,
  });
  svg.appendChild(g);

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
    isStacked ||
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

  const getRowX = (row: ChartDatum, i: number, forBar: boolean): number => {
    if (xScale) {
      const raw = xField ? row[xField] : i;
      const numeric =
        xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
      if (numeric !== null) {
        if (xScale.domain[0] === xScale.domain[1]) {
          return (xRangeStart + xRangeEnd) / 2;
        }
        return xScale.map(numeric, xRangeStart, xRangeEnd);
      }
    }
    if (forBar) return i * slotW + slotW / 2;
    return data.length > 1 ? (i * plotW) / (data.length - 1) : plotW / 2;
  };

  const makeTooltipText = (
    category: unknown,
    series: ChartSeries,
    val: number,
    row: ChartDatum,
    formatter: (v: number) => string
  ): string => {
    if (ctx.options.formatTooltip) {
      return ctx.options.formatTooltip({ category, series, value: val, datum: row });
    }
    return seriesList.length > 1
      ? `${String(category)} (${series.label ?? series.key}): ${formatter(val)}`
      : `${String(category)}: ${formatter(val)}`;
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
        appendXAxisLabel(g, text, x, plotH + 18, Math.max(54, plotW / xScale!.ticks.length));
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
      appendXAxisLabel(g, text, x, plotH + 18, Math.max(44, slotW * step));
    });
  };

  const renderLineOrAreaSeries = (targetSeries: ChartSeries[], forceArea: boolean) => {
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

      // Split into contiguous non-null segments unless connectNulls is true
      const segments: Array<Array<[number, number, ChartDatum, unknown, number]>> = [];
      let currentSeg: Array<[number, number, ChartDatum, unknown, number]> = [];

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
        currentSeg.push([x, y, row, category, val]);
      });
      if (currentSeg.length > 0) segments.push(currentSeg);

      for (const seg of segments) {
        if (isArea && seg.length > 1) {
          const firstX = seg[0]![0];
          const lastX = seg[seg.length - 1]![0];
          const areaPath = `M ${firstX} ${axisZeroY} L ${seg.map(([x, y]) => `${x} ${y}`).join(' L ')} L ${lastX} ${axisZeroY} Z`;
          g.appendChild(createSvgEl('path', { d: areaPath, fill: color, opacity: 0.16 }));
        }

        if (seg.length > 1) {
          g.appendChild(
            createSvgEl('polyline', {
              points: seg.map(([x, y]) => `${x},${y}`).join(' '),
              fill: 'none',
              stroke: color,
              'stroke-width': 2.25,
              'stroke-linejoin': 'round',
              'stroke-linecap': 'round',
            })
          );
        }

        if (data.length <= 120) {
          for (const [x, y, row, category, val] of seg) {
            const dot = createSvgEl('circle', {
              cx: x,
              cy: y,
              r: 4,
              fill: color,
              stroke: 'var(--pd-surface, #ffffff)',
              'stroke-width': 1.5,
              style: ctx.options.onSelect ? 'cursor:pointer;' : '',
            });
            dot.addEventListener('mousemove', (ev) => {
              dot.setAttribute('r', '5.5');
              ctx.showTooltip(ev, makeTooltipText(category, series, val, row, axisFormatter));
            });
            dot.addEventListener('mouseleave', () => {
              dot.setAttribute('r', '4');
              ctx.hideTooltip();
            });
            if (ctx.options.onSelect || ctx.options.onDrillThrough) {
              bindSelectableSvg(
                dot,
                `${String(category)}, ${series.label ?? series.key}: ${axisFormatter(val)}`,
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
            g.appendChild(dot);
          }
        }
      }
    });
  };

  if (isStacked) {
    const groupPad = Math.min(20, slotW * 0.28);
    const barW = xScale ? continuousGroupW : Math.max(6, slotW - groupPad);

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

        const bar = createSvgEl('rect', {
          x: rectX,
          y: rectY,
          width: barW,
          height: rectH,
          rx: 2,
          fill: color,
          opacity: isDimmed ? 0.35 : 0.92,
          style: ctx.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
        });

        bar.addEventListener('mousemove', (ev) => {
          bar.setAttribute('opacity', '1');
          ctx.showTooltip(ev, makeTooltipText(category, series, val, row, formatLeft));
        });
        bar.addEventListener('mouseleave', () => {
          bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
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
      });
    });

    renderXAxisLabels(true);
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

          const bar = createSvgEl('rect', {
            x: rectX,
            y: rectY,
            width: barW,
            height: rectH,
            rx: 3,
            fill: color,
            opacity: isDimmed ? 0.35 : 0.92,
            style: ctx.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
          });

          bar.addEventListener('mousemove', (ev) => {
            bar.setAttribute('opacity', '1');
            ctx.showTooltip(ev, makeTooltipText(category, series, val, row, axisFormatter));
          });
          bar.addEventListener('mouseleave', () => {
            bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
            ctx.hideTooltip();
          });
          if (ctx.options.onSelect || ctx.options.onDrillThrough) {
            bindSelectableSvg(
              bar,
              `${String(category)}, ${series.label ?? series.key}: ${axisFormatter(val)}`,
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
        });
      });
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
    const isBarLayout = isStacked || ctx.options.type === 'bar' || isCombo;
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

  // Crosshair, shared tooltip, wheel zoom, drag pan, and brush range selection
  const enableCrosshair = Boolean(ctx.options.crosshair);
  const enableSharedTooltip = Boolean(ctx.options.sharedTooltip);
  const enableZoom = Boolean(ctx.options.interactiveZoom);
  const enableBrush = Boolean(ctx.options.brushSelection);

  if (enableCrosshair || enableSharedTooltip || enableZoom || enableBrush) {
    const isBarLayout = isStacked || ctx.options.type === 'bar' || isCombo;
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
      if (data.length <= 1) return 0;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < data.length; i++) {
        const rx = getRowX(data[i]!, i, isBarLayout);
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
        const idx = findNearestIndex(relX);
        const row = data[idx];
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
          for (const series of seriesList) {
            const val = parseNumericOrNull(row[series.key]);
            const axisFmt = series.yAxis === 'right' && y2Scale ? formatRight : formatLeft;
            lines.push({
              label: series.label ?? series.key,
              value: val === null ? '-' : axisFmt(val),
              color: seriesColorMap.get(series.key),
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

        const isBrushDrag = enableBrush || downEv.shiftKey;
        const isPanDrag = !isBrushDrag && enableZoom && !isFullViewport(viewport);
        if (!isBrushDrag && !isPanDrag) return;

        let dragged = false;
        const initialVp = { ...viewport };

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
          const selectedSlice = data.slice(lo, hi + 1);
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
          : undefined
      );
    });
  }

  ctx.canvasEl.appendChild(svg);
}
