import { computeCandlestickLayout } from './candlestick.js';
import { formatChartValue } from './format.js';
import { computeLinearScale } from './scales.js';
import {
  annotateAccessibleSvg,
  appendLegendItem,
  appendReferenceLine,
  appendXAxisLabel,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

/** Renders an OHLC candlestick or bar chart with hollow-up non-color distinction. */
export function renderCandlestickChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const cfg = ctx.options.candlestick;
  const variant = cfg?.variant === 'ohlc' ? 'ohlc' : 'candlestick';
  const upColor = cfg?.upColor ?? '#10b981';
  const downColor = cfg?.downColor ?? '#ef4444';
  const flatColor = '#64748b';
  const hollowUp = cfg?.hollowUp !== false;
  const showGrid = ctx.options.showGrid ?? true;
  const showLegend = (ctx.options.showLegend ?? true) && cfg?.showLegend !== false;

  const layout = computeCandlestickLayout(data, ctx.options);
  if (layout.items.length === 0) {
    ctx.legendEl.style.display = 'none';
    const empty = document.createElement('div');
    empty.style.display = 'flex';
    empty.style.alignItems = 'center';
    empty.style.justifyContent = 'center';
    empty.style.height = '100%';
    empty.style.fontSize = '13px';
    empty.style.color = 'var(--pd-text-muted, #64748b)';
    empty.textContent = ctx.options.messages?.noData ?? 'No data available';
    ctx.canvasEl.appendChild(empty);
    return;
  }

  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  const yFmt = ctx.options.yAxis?.valueFormat
    ? (v: number) => formatChartValue(v, ctx.options.yAxis!.valueFormat)
    : ctx.options.yAxis?.format
      ? (v: number) => ctx.options.yAxis!.format!(v)
      : ctx.formatVal;

  let yMin = layout.minVal;
  let yMax = layout.maxVal;
  if (ctx.options.referenceLine && Number.isFinite(ctx.options.referenceLine.value)) {
    if (ctx.options.referenceLine.value < yMin) yMin = ctx.options.referenceLine.value;
    if (ctx.options.referenceLine.value > yMax) yMax = ctx.options.referenceLine.value;
  }
  const yScale = computeLinearScale(yMin, yMax, ctx.options.yAxis?.ticks ?? 5, {
    min: ctx.options.yAxis?.min ?? yMin,
    max: ctx.options.yAxis?.max ?? yMax,
  });

  const maxTickLen = yScale.ticks.reduce((m, t) => Math.max(m, yFmt(t).length), 3);
  const hasYTitle = Boolean(ctx.options.yAxis?.title);
  const hasXTitle = Boolean(ctx.options.xAxis?.title);
  const margin = {
    top: ctx.options.referenceLine ? 22 : 14,
    right: 16,
    bottom: 28 + (hasXTitle ? 16 : 0),
    left: Math.max(52, Math.ceil(maxTickLen * 7.2) + 16) + (hasYTitle ? 16 : 0),
  };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    'data-pc-candlestick-variant': variant,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    variant === 'ohlc' ? 'OHLC bar chart' : 'Candlestick chart',
    `${layout.items.length} periods (${layout.upCount} rising, ${layout.downCount} falling, ${layout.flatCount} flat). Price range ${yFmt(layout.minVal)} to ${yFmt(layout.maxVal)}.`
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
    const lbl = createSvgEl('text', {
      x: -8,
      y: y + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    lbl.textContent = yFmt(tick);
    g.appendChild(lbl);
  }

  if (hasYTitle) {
    const yTitleEl = createSvgEl('text', {
      x: -plotH / 2,
      y: -margin.left + 14,
      transform: 'rotate(-90)',
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    yTitleEl.textContent = ctx.options.yAxis!.title!;
    g.appendChild(yTitleEl);
  }

  g.appendChild(
    createSvgEl('line', {
      x1: 0,
      x2: plotW,
      y1: plotH,
      y2: plotH,
      stroke: 'var(--pd-border, #cbd5e1)',
      'stroke-width': 1,
    })
  );

  if (hasXTitle) {
    const xTitleEl = createSvgEl('text', {
      x: plotW / 2,
      y: plotH + 38,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    xTitleEl.textContent = ctx.options.xAxis!.title!;
    g.appendChild(xTitleEl);
  }

  if (ctx.options.referenceLine && Number.isFinite(ctx.options.referenceLine.value)) {
    const refY = yScale.map(ctx.options.referenceLine.value, plotH, 0);
    appendReferenceLine(g, ctx.options.referenceLine, refY, plotW, yFmt);
  }

  const slotW = plotW / layout.items.length;
  const bodyW = Math.max(4, Math.min(28, slotW * 0.56));
  const labelStep = Math.max(1, Math.ceil(54 / Math.max(1, slotW)));
  const activeSelectedCategory = ctx.getSelectedCategory();
  const hasSelection = activeSelectedCategory !== undefined && activeSelectedCategory !== null;
  const xField = ctx.options.xField ?? '';

  layout.items.forEach((item, i) => {
    const cx = i * slotW + slotW / 2;
    const highY = yScale.map(item.high, plotH, 0);
    const lowY = yScale.map(item.low, plotH, 0);
    const openY = yScale.map(item.open, plotH, 0);
    const closeY = yScale.map(item.close, plotH, 0);
    const topY = yScale.map(item.bodyTop, plotH, 0);
    const botY = yScale.map(item.bodyBottom, plotH, 0);

    const isSelected = hasSelection && activeSelectedCategory === item.category;
    const isDimmed = hasSelection && !isSelected;
    const color =
      item.direction === 'up' ? upColor : item.direction === 'down' ? downColor : flatColor;

    const itemGroup = createSvgEl('g', {
      opacity: isDimmed ? 0.35 : 1,
      'data-pc-candle-item': item.label,
      'data-direction': item.direction,
      style: ctx.options.onSelect || ctx.options.onDrillThrough ? 'cursor:pointer;' : '',
    });

    if (variant === 'ohlc') {
      const tickW = Math.max(4, bodyW * 0.55);
      itemGroup.appendChild(
        createSvgEl('line', {
          x1: cx,
          x2: cx,
          y1: highY,
          y2: lowY,
          stroke: color,
          'stroke-width': 2,
          'data-pc-ohlc-bar': item.label,
        })
      );
      itemGroup.appendChild(
        createSvgEl('line', {
          x1: cx - tickW,
          x2: cx,
          y1: openY,
          y2: openY,
          stroke: color,
          'stroke-width': 2,
        })
      );
      itemGroup.appendChild(
        createSvgEl('line', {
          x1: cx,
          x2: cx + tickW,
          y1: closeY,
          y2: closeY,
          stroke: color,
          'stroke-width': 2,
        })
      );
    } else {
      itemGroup.appendChild(
        createSvgEl('line', {
          x1: cx,
          x2: cx,
          y1: highY,
          y2: lowY,
          stroke: color,
          'stroke-width': 1.75,
          'data-pc-candle-wick': item.label,
        })
      );
      const bodyH = Math.max(2, botY - topY);
      const isHollow = item.direction === 'up' && hollowUp;
      itemGroup.appendChild(
        createSvgEl('rect', {
          x: cx - bodyW / 2,
          y: topY,
          width: bodyW,
          height: bodyH,
          rx: 1.5,
          fill: isHollow ? 'var(--pd-surface, #ffffff)' : color,
          stroke: color,
          'stroke-width': 1.75,
          'data-pc-candle-body': item.label,
          'data-direction': item.direction,
        })
      );
    }

    // Transparent hit area covering full slot height for easy hover/tap
    itemGroup.appendChild(
      createSvgEl('rect', {
        x: i * slotW,
        y: Math.max(0, highY - 4),
        width: slotW,
        height: Math.max(12, lowY - highY + 8),
        fill: 'transparent',
      })
    );

    const sign = item.change > 0 ? '+' : '';
    const pctStr =
      item.changePct !== null ? ` (${sign}${(item.changePct * 100).toFixed(1)}%)` : '';
    const tipText = `${item.label}: O ${yFmt(item.open)} | H ${yFmt(item.high)} | L ${yFmt(item.low)} | C ${yFmt(item.close)} (${sign}${yFmt(item.change)}${pctStr})`;

    itemGroup.addEventListener('mousemove', (ev) => {
      ctx.showTooltip(ev, tipText);
    });
    itemGroup.addEventListener('mouseleave', () => {
      ctx.hideTooltip();
    });

    if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(
        itemGroup,
        tipText,
        () => {
          ctx.emitSelect({
            field: xField,
            value: item.category,
            datum: item.datum,
          });
        },
        ctx.options.onDrillThrough
          ? () => {
              ctx.emitDrillThrough({
                field: xField,
                value: item.category,
                datum: item.datum,
                chartType: ctx.options.type,
              });
            }
          : undefined
      );
    }

    g.appendChild(itemGroup);

    if (i % labelStep === 0 || i === layout.items.length - 1) {
      const catText = ctx.options.xAxis?.format
        ? ctx.options.xAxis.format(item.label)
        : item.label;
      appendXAxisLabel(g, catText, cx, plotH + 18, Math.max(44, slotW * labelStep));
    }
  });

  if (showLegend) {
    appendLegendItem(ctx.legendEl, 'Rising (Close >= Open)', upColor, undefined, {
      marker: { shape: 'square', hollow: hollowUp, visible: true, size: 4 },
    });
    appendLegendItem(ctx.legendEl, 'Falling (Close < Open)', downColor, undefined, {
      marker: { shape: 'square', hollow: false, visible: true, size: 4 },
    });
  }

  ctx.canvasEl.appendChild(svg);
}
