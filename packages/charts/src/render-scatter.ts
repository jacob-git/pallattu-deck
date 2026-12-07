import { computeLinearRegression, computeLinearScale } from './scales.js';
import {
  appendErrorBarSvg,
  expandRangeWithIntervals,
  extractRowInterval,
  formatIntervalBoundsText,
  resolveIntervalStyle,
} from './intervals.js';
import {
  appendPlacedDataLabels,
  createMarkerSvgElement,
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
  appendReferenceLine,
  bindSelectableSvg,
  createSvgEl,
  toNumber,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export function renderScatterChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const yField = ctx.options.yField ?? ctx.options.series?.[0]?.key ?? '';
  if (!xField || !yField) return;

  const palette = ctx.getPalette();
  const showGrid = ctx.options.showGrid ?? true;
  ctx.legendEl.style.display = 'none';

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  const primarySeries = ctx.options.series?.[0] ?? { key: yField, label: yField };

  for (const row of data) {
    const xv = toNumber(row[xField]);
    const yv = toNumber(row[yField]);
    if (xv < xMin) xMin = xv;
    if (xv > xMax) xMax = xv;
    if (yv < yMin) yMin = yv;
    if (yv > yMax) yMax = yv;
  }

  if (primarySeries.interval) {
    const expanded = expandRangeWithIntervals(data, [primarySeries], { min: yMin, max: yMax });
    yMin = expanded.min;
    yMax = expanded.max;
  }

  const xScale = computeLinearScale(xMin, xMax, 4);
  const yScale = computeLinearScale(yMin, yMax, 4);
  const maxYTickLen = yScale.ticks.reduce(
    (max, tick) => Math.max(max, ctx.formatVal(tick).length),
    3
  );

  const margin = {
    top: 12,
    right: 18,
    bottom: 28,
    left: Math.max(48, Math.ceil(maxYTickLen * 7.2) + 16),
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
    'Scatter plot',
    `${data.length} points plotting ${yField} against ${xField}. Y range ${ctx.formatVal(yMin)} to ${ctx.formatVal(yMax)}.`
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

  for (const tick of xScale.ticks) {
    const x = xScale.map(tick, 0, plotW);
    if (showGrid) {
      g.appendChild(
        createSvgEl('line', {
          x1: x,
          x2: x,
          y1: 0,
          y2: plotH,
          stroke: 'var(--pd-border, #e2e8f0)',
          'stroke-width': 1,
          opacity: 0.6,
        })
      );
    }
    const label = createSvgEl('text', {
      x,
      y: plotH + 18,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    label.textContent = String(tick);
    g.appendChild(label);
  }

  const color = ctx.options.series?.[0]?.color ?? palette[0]!;
  const style = resolveSeriesStyle(primarySeries);
  const scatterMarkerSize =
    typeof primarySeries.marker === 'object' &&
    primarySeries.marker !== null &&
    typeof primarySeries.marker.size === 'number'
      ? style.marker.size
      : 5;
  const scatterOpacity = primarySeries.opacity !== undefined ? style.opacity : 0.82;
  const labelCfg = resolveDataLabelConfig(primarySeries.dataLabels, ctx.options.dataLabels);
  const validPoints: Array<{
    index: number;
    category: unknown;
    value: number;
    row: ChartDatum;
    cx: number;
    cy: number;
  }> = [];

  data.forEach((row, index) => {
    const xv = toNumber(row[xField]);
    const yv = toNumber(row[yField]);
    const cx = xScale.map(xv, 0, plotW);
    const cy = yScale.map(yv, plotH, 0);
    validPoints.push({ index, category: row[xField], value: yv, row, cx, cy });
    const iv = extractRowInterval(row, primarySeries.interval);
    const ivSuffix = iv
      ? ` (${formatIntervalBoundsText(iv.lower, iv.upper, ctx.formatVal, primarySeries.interval?.label)})`
      : '';

    if (iv) {
      const ivStyle = resolveIntervalStyle(primarySeries, ctx.options.type);
      if (ivStyle.style === 'errorBar' || ivStyle.style === 'both') {
        appendErrorBarSvg(
          g,
          {
            x: cx,
            yLower: yScale.map(iv.lower, plotH, 0),
            yUpper: yScale.map(iv.upper, plotH, 0),
          },
          {
            seriesKey: primarySeries.key,
            color: ivStyle.color ?? color,
            strokeWidth: ivStyle.strokeWidth,
            capWidth: ivStyle.capWidth,
            opacity: 0.9,
          }
        );
      }
    }

    if (style.marker.visible) {
      const dot = createMarkerSvgElement({
        shape: style.marker.shape,
        cx,
        cy,
        size: scatterMarkerSize,
        color,
        hollow: style.marker.hollow,
        seriesKey: primarySeries.key,
        opacity: scatterOpacity,
        interactive: Boolean(ctx.options.onSelect),
      });

      dot.addEventListener('mousemove', (ev) => {
        resizeMarkerSvgElement(dot, style.marker.shape, cx, cy, scatterMarkerSize + 2);
        dot.setAttribute('opacity', '1');
        ctx.showTooltip(ev, `${xField}: ${xv}, ${yField}: ${ctx.formatVal(yv)}${ivSuffix}`);
      });
      dot.addEventListener('mouseleave', () => {
        resizeMarkerSvgElement(dot, style.marker.shape, cx, cy, scatterMarkerSize);
        dot.setAttribute('opacity', String(scatterOpacity));
        ctx.hideTooltip();
      });
      if (ctx.options.onSelect || ctx.options.onDrillThrough) {
        bindSelectableSvg(
          dot,
          `${xField}: ${xv}, ${yField}: ${ctx.formatVal(yv)}${ivSuffix}`,
          () => {
            ctx.emitSelect({
              field: xField,
              value: row[xField],
              seriesKey: yField,
              datum: row,
            });
          },
          ctx.options.onDrillThrough
            ? () => {
                ctx.emitDrillThrough({
                  field: xField,
                  value: row[xField],
                  seriesKey: yField,
                  datum: row,
                  chartType: ctx.options.type,
                });
              }
            : undefined
        );
      }

      g.appendChild(dot);
    }
  });

  if (labelCfg && validPoints.length > 0) {
    const labeledSet = selectLabeledPointIndices(
      validPoints,
      labelCfg.show,
      ctx.getSelectedCategory()
    );
    const candidates: DataLabelCandidate[] = [];
    for (const pt of validPoints) {
      if (!labeledSet.has(pt.index)) continue;
      const text = formatDataLabelText(labelCfg, {
        category: pt.category,
        series: primarySeries,
        value: pt.value,
        index: pt.index,
        pointCount: data.length,
        datum: pt.row,
        formattedValue: ctx.formatVal(pt.value),
      });
      candidates.push({
        id: `${primarySeries.key}:${pt.index}`,
        seriesKey: primarySeries.key,
        text,
        anchorX: pt.cx,
        anchorY: pt.cy,
        position: labelCfg.position,
        offset: labelCfg.offset,
        color: labelCfg.color ?? 'var(--pd-text, #0f172a)',
        priority: labelCfg.show === 'all' ? 5 : 10,
      });
    }
    const { placed } = layoutDataLabels(
      candidates,
      {
        minX: -margin.left + 4,
        maxX: plotW + margin.right - 4,
        minY: -margin.top + 4,
        maxY: plotH + 4,
      },
      labelCfg.avoidOverlap
    );
    appendPlacedDataLabels(g, placed);
  }

  if (ctx.options.showTrendline && data.length >= 2) {
    const reg = computeLinearRegression(
      data.map((row) => [toNumber(row[xField]), toNumber(row[yField])])
    );
    if (reg) {
      const clampY = (val: number) => Math.max(0, Math.min(plotH, val));
      const x1 = xScale.map(xMin, 0, plotW);
      const x2 = xScale.map(xMax, 0, plotW);
      const y1 = clampY(yScale.map(reg.predict(xMin), plotH, 0));
      const y2 = clampY(yScale.map(reg.predict(xMax), plotH, 0));
      g.appendChild(
        createSvgEl('line', {
          x1,
          x2,
          y1,
          y2,
          stroke: '#f59e0b',
          'stroke-width': 1.75,
          'stroke-dasharray': '6 4',
        })
      );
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

  ctx.canvasEl.appendChild(svg);
}
