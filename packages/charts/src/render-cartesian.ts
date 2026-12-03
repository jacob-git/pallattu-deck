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
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const allSeries = ctx.resolveSeries();
  if (allSeries.length === 0) return;

  const hiddenSeries = reconcileHiddenSeries(allSeries, ctx.getHiddenSeries());
  ctx.setHiddenSeries(hiddenSeries);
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
  let xScale: LinearScale | null = null;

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

  const getRowX = (row: ChartDatum, i: number, forBar: boolean): number => {
    if (xScale) {
      const raw = xField ? row[xField] : i;
      const numeric =
        xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
      if (numeric !== null) {
        return xScale.map(numeric, 0, plotW);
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
        const x = xScale!.map(tick, 0, plotW);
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
          if (ctx.options.onSelect) {
            bindSelectableSvg(
              dot,
              `${String(category)}, ${series.label ?? series.key}: ${axisFormatter(val)}`,
              () => {
                ctx.options.onSelect?.({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                });
              }
            );
          }
          g.appendChild(dot);
        }
      }
    });
  };

  if (isStacked) {
    const groupPad = Math.min(20, slotW * 0.28);
    const barW = Math.max(6, slotW - groupPad);

    data.forEach((row, i) => {
      const category = xField ? row[xField] : i;
      const isSelected =
        ctx.options.selectedCategory !== undefined &&
        ctx.options.selectedCategory !== null &&
        ctx.options.selectedCategory === category;
      const isDimmed =
        ctx.options.selectedCategory !== undefined &&
        ctx.options.selectedCategory !== null &&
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
      const rectX = i * slotW + groupPad / 2;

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
        if (ctx.options.onSelect) {
          bindSelectableSvg(
            bar,
            `${String(category)}, ${series.label ?? series.key}: ${formatLeft(val)}`,
            () => {
              ctx.options.onSelect?.({
                field: xField,
                value: category,
                seriesKey: series.key,
                datum: row,
              });
            }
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
      const barW = Math.max(
        4,
        (slotW - groupPad - barGap * (barSeries.length - 1)) / barSeries.length
      );

      data.forEach((row, i) => {
        const category = xField ? row[xField] : i;
        const isSelected =
          ctx.options.selectedCategory !== undefined &&
          ctx.options.selectedCategory !== null &&
          ctx.options.selectedCategory === category;
        const isDimmed =
          ctx.options.selectedCategory !== undefined &&
          ctx.options.selectedCategory !== null &&
          !isSelected;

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
          const rectX = i * slotW + groupPad / 2 + sIdx * (barW + barGap);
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
          if (ctx.options.onSelect) {
            bindSelectableSvg(
              bar,
              `${String(category)}, ${series.label ?? series.key}: ${axisFormatter(val)}`,
              () => {
                ctx.options.onSelect?.({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                });
              }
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
