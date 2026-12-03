import { computeLinearRegression, computeLinearScale } from './scales.js';
import {
  buildSeriesColorMap,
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
import type { ChartDatum } from './types.js';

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
  const palette = ctx.getPalette();
  const seriesColorMap = buildSeriesColorMap(allSeries, palette);

  const showGrid = ctx.options.showGrid ?? true;
  const showLegend = ctx.options.showLegend ?? allSeries.length > 1;
  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  let minVal = 0;
  let maxVal = 0;
  if (ctx.options.type === 'stackedBar') {
    for (const row of data) {
      let posSum = 0;
      let negSum = 0;
      for (const s of seriesList) {
        const v = toNumber(row[s.key]);
        if (v >= 0) posSum += v;
        else negSum += v;
      }
      if (posSum > maxVal) maxVal = posSum;
      if (negSum < minVal) minVal = negSum;
    }
  } else {
    for (const row of data) {
      for (const s of seriesList) {
        const v = toNumber(row[s.key]);
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
  }

  if (ctx.options.referenceLine && Number.isFinite(ctx.options.referenceLine.value)) {
    const refVal = ctx.options.referenceLine.value;
    if (refVal > maxVal) maxVal = refVal;
    if (refVal < minVal) minVal = refVal;
  }

  const yScale = computeLinearScale(minVal, maxVal, 4);
  const maxTickLen = yScale.ticks.reduce(
    (max, tick) => Math.max(max, ctx.formatVal(tick).length),
    3
  );
  const margin = {
    top: 12,
    right: 16,
    bottom: 28,
    left: Math.max(48, Math.ceil(maxTickLen * 7.2) + 16),
  };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);
  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    `${ctx.options.type} chart`,
    `${data.length} categories across ${seriesList.length} visible series (${seriesList.map((s) => s.label ?? s.key).join(', ')}). Range ${ctx.formatVal(minVal)} to ${ctx.formatVal(maxVal)}.`
  );

  const g = createSvgEl('g', {
    transform: `translate(${margin.left}, ${margin.top})`,
  });
  svg.appendChild(g);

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
    label.textContent = ctx.formatVal(tick);
    g.appendChild(label);
  }

  const zeroY = yScale.map(0, plotH, 0);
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

  const slotW = plotW / data.length;

  if (ctx.options.type === 'stackedBar') {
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

      let posAccum = 0;
      let negAccum = 0;
      const rectX = i * slotW + groupPad / 2;

      seriesList.forEach((series, sIdx) => {
        const val = toNumber(row[series.key]);
        const base = val >= 0 ? posAccum : negAccum;
        const top = base + val;
        if (val >= 0) posAccum = top;
        else negAccum = top;

        const yBase = yScale.map(base, plotH, 0);
        const yTop = yScale.map(top, plotH, 0);
        const rectY = Math.min(yBase, yTop);
        const rectH = Math.max(1, Math.abs(yBase - yTop));
        const color = seriesColorMap.get(series.key) ?? palette[sIdx % palette.length]!;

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
          ctx.showTooltip(
            ev,
            `${String(category)} (${series.label ?? series.key}): ${ctx.formatVal(val)}`
          );
        });
        bar.addEventListener('mouseleave', () => {
          bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
          ctx.hideTooltip();
        });
        if (ctx.options.onSelect) {
          bindSelectableSvg(
            bar,
            `${String(category)}, ${series.label ?? series.key}: ${ctx.formatVal(val)}`,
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

      appendXAxisLabel(g, String(category), i * slotW + slotW / 2, plotH + 18, slotW);
    });
  } else if (ctx.options.type === 'bar') {
    const groupPad = Math.min(16, slotW * 0.22);
    const barGap = seriesList.length > 1 ? 3 : 0;
    const barW = Math.max(
      4,
      (slotW - groupPad - barGap * (seriesList.length - 1)) / seriesList.length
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

      seriesList.forEach((series, sIdx) => {
        const val = toNumber(row[series.key]);
        const yVal = yScale.map(val, plotH, 0);
        const rectY = Math.min(yVal, zeroY);
        const rectH = Math.max(1, Math.abs(zeroY - yVal));
        const rectX = i * slotW + groupPad / 2 + sIdx * (barW + barGap);
        const color = seriesColorMap.get(series.key) ?? palette[sIdx % palette.length]!;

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
          const label =
            seriesList.length > 1
              ? `${String(category)} (${series.label ?? series.key}): ${ctx.formatVal(val)}`
              : `${String(category)}: ${ctx.formatVal(val)}`;
          ctx.showTooltip(ev, label);
        });
        bar.addEventListener('mouseleave', () => {
          bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
          ctx.hideTooltip();
        });
        if (ctx.options.onSelect) {
          bindSelectableSvg(
            bar,
            `${String(category)}, ${series.label ?? series.key}: ${ctx.formatVal(val)}`,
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

      appendXAxisLabel(g, String(category), i * slotW + slotW / 2, plotH + 18, slotW);
    });
  } else {
    const stepX = data.length > 1 ? plotW / (data.length - 1) : 0;

    seriesList.forEach((series, sIdx) => {
      const color = seriesColorMap.get(series.key) ?? palette[sIdx % palette.length]!;
      const points: Array<[number, number, ChartDatum, unknown, number]> = data.map((row, i) => {
        const x = data.length > 1 ? i * stepX : plotW / 2;
        const val = toNumber(row[series.key]);
        const y = yScale.map(val, plotH, 0);
        const category = xField ? row[xField] : i;
        return [x, y, row, category, val];
      });

      const pathPoints = points.map(([x, y]) => `${x},${y}`).join(' ');

      if (ctx.options.type === 'area' && points.length > 1) {
        const firstX = points[0]![0];
        const lastX = points[points.length - 1]![0];
        const areaPath = `M ${firstX} ${zeroY} L ${points.map(([x, y]) => `${x} ${y}`).join(' L ')} L ${lastX} ${zeroY} Z`;
        g.appendChild(
          createSvgEl('path', {
            d: areaPath,
            fill: color,
            opacity: 0.16,
          })
        );
      }

      g.appendChild(
        createSvgEl('polyline', {
          points: pathPoints,
          fill: 'none',
          stroke: color,
          'stroke-width': 2.25,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
        })
      );

      for (const [x, y, row, category, val] of points) {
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
          const label =
            seriesList.length > 1
              ? `${String(category)} (${series.label ?? series.key}): ${ctx.formatVal(val)}`
              : `${String(category)}: ${ctx.formatVal(val)}`;
          ctx.showTooltip(ev, label);
        });
        dot.addEventListener('mouseleave', () => {
          dot.setAttribute('r', '4');
          ctx.hideTooltip();
        });
        if (ctx.options.onSelect) {
          bindSelectableSvg(
            dot,
            `${String(category)}, ${series.label ?? series.key}: ${ctx.formatVal(val)}`,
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
    });

    data.forEach((row, i) => {
      const x = data.length > 1 ? i * stepX : plotW / 2;
      const category = xField ? row[xField] : i;
      appendXAxisLabel(g, String(category), x, plotH + 18, Math.max(40, slotW));
    });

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
      ctx.formatVal
    );
  }

  if (showLegend) {
    allSeries.forEach((series, idx) => {
      const isHidden = hiddenSeries.has(series.key);
      const color = seriesColorMap.get(series.key) ?? palette[idx % palette.length]!;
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
