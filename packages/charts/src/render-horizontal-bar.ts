import { computeLinearScale } from './scales.js';
import {
  buildSeriesColorMap,
  getVisibleSeries,
  reconcileHiddenSeries,
  toggleHiddenSeries,
} from './series-state.js';
import {
  annotateAccessibleSvg,
  appendLegendItem,
  bindSelectableSvg,
  createSvgEl,
  toNumber,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export function renderHorizontalBarChart(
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
  let maxCatLen = 3;
  for (const row of data) {
    const cat = String(xField ? row[xField] ?? '' : '');
    if (cat.length > maxCatLen) maxCatLen = cat.length;
    for (const s of seriesList) {
      const v = toNumber(row[s.key]);
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  }

  const xScale = computeLinearScale(minVal, maxVal, 4);
  const maxTickLen = xScale.ticks.reduce(
    (max, tick) => Math.max(max, ctx.formatVal(tick).length),
    3
  );
  const margin = {
    top: 10,
    right: Math.max(28, Math.ceil(maxTickLen * 4) + 10),
    bottom: 26,
    left: Math.min(120, Math.max(52, Math.ceil(maxCatLen * 7) + 14)),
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
    'Horizontal bar chart',
    `${data.length} categories across ${seriesList.length} visible series (${seriesList.map((s) => s.label ?? s.key).join(', ')}). Range ${ctx.formatVal(minVal)} to ${ctx.formatVal(maxVal)}.`
  );

  const g = createSvgEl('g', {
    transform: `translate(${margin.left}, ${margin.top})`,
  });
  svg.appendChild(g);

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
        })
      );
    }
    const label = createSvgEl('text', {
      x,
      y: plotH + 16,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    label.textContent = ctx.formatVal(tick);
    g.appendChild(label);
  }

  const zeroX = xScale.map(0, 0, plotW);
  const slotH = plotH / data.length;
  const groupPad = Math.min(12, slotH * 0.24);
  const barGap = seriesList.length > 1 ? 2 : 0;
  const barH = Math.max(
    4,
    (slotH - groupPad - barGap * (seriesList.length - 1)) / seriesList.length
  );

  const activeSelectedCategory = ctx.getSelectedCategory();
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

    seriesList.forEach((series, sIdx) => {
      const val = toNumber(row[series.key]);
      const xVal = xScale.map(val, 0, plotW);
      const rectX = Math.min(zeroX, xVal);
      const rectW = Math.max(1, Math.abs(xVal - zeroX));
      const rectY = i * slotH + groupPad / 2 + sIdx * (barH + barGap);
      const color =
        seriesColorMap.get(series.key) ?? series.color ?? palette[sIdx % palette.length]!;

      const bar = createSvgEl('rect', {
        x: rectX,
        y: rectY,
        width: rectW,
        height: barH,
        rx: 3,
        fill: color,
        opacity: isDimmed ? 0.35 : 0.92,
        style: ctx.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
      });

      bar.addEventListener('mousemove', (ev) => {
        bar.setAttribute('opacity', '1');
        const text =
          seriesList.length > 1
            ? `${String(category)} (${series.label ?? series.key}): ${ctx.formatVal(val)}`
            : `${String(category)}: ${ctx.formatVal(val)}`;
        ctx.showTooltip(ev, text);
      });
      bar.addEventListener('mouseleave', () => {
        bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
        ctx.hideTooltip();
      });
      if (ctx.options.onSelect || ctx.options.onDrillThrough) {
        bindSelectableSvg(
          bar,
          `${String(category)}, ${series.label ?? series.key}: ${ctx.formatVal(val)}`,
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

    const catText = String(category);
    const maxChars = Math.max(4, Math.floor((margin.left - 12) / 6.8));
    const catLabel = createSvgEl('text', {
      x: -8,
      y: i * slotH + slotH / 2 + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    catLabel.textContent =
      catText.length > maxChars ? `${catText.slice(0, maxChars - 1)}…` : catText;
    g.appendChild(catLabel);
  });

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
