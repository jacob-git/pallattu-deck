import {
  computeHorizontalBarLayout,
  resolveHorizontalBarMode,
  type HorizontalBarMode,
} from './horizontal-bar.js';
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
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

function getHorizontalChartTitle(mode: HorizontalBarMode): string {
  switch (mode) {
    case 'stacked':
      return 'Horizontal stacked bar chart';
    case 'normalized':
      return '100% horizontal stacked bar chart';
    case 'diverging':
      return 'Diverging bar chart';
    default:
      return 'Horizontal bar chart';
  }
}

export function renderHorizontalBarChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const allSeries = ctx.resolveSeries();
  if (allSeries.length === 0) return;

  const mode = resolveHorizontalBarMode(ctx.options.type);
  const divergingOpts = ctx.options.divergingBar;
  const hiddenSeries = reconcileHiddenSeries(allSeries, ctx.getHiddenSeries());
  ctx.setHiddenSeries(hiddenSeries);
  const seriesList = getVisibleSeries(allSeries, hiddenSeries);
  const palette = ctx.getPalette();
  const seriesColorMap = buildSeriesColorMap(allSeries, palette);
  const showGrid = ctx.options.showGrid ?? true;
  const showLegend = ctx.options.showLegend ?? allSeries.length > 1;
  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  const layout = computeHorizontalBarLayout(data, seriesList, xField, mode, divergingOpts);
  const formatLeftAbsolute =
    mode === 'diverging'
      ? (divergingOpts?.formatLeftAbsolute ?? Boolean(divergingOpts?.leftSeries?.length))
      : false;

  const formatTickValue = (tick: number): string => {
    if (mode === 'normalized') {
      const displayVal = formatLeftAbsolute && tick < 0 ? Math.abs(tick) : tick;
      return `${Math.round(displayVal)}%`;
    }
    if (formatLeftAbsolute && tick < 0) {
      return ctx.formatVal(Math.abs(tick));
    }
    return ctx.formatVal(tick);
  };

  let scaleMin = layout.minVal;
  let scaleMax = layout.maxVal;
  if (mode === 'normalized' && scaleMin === 0 && scaleMax === 0) {
    scaleMax = 100;
  }

  const xScale = computeLinearScale(
    scaleMin,
    scaleMax,
    ctx.options.xAxis?.ticks ?? 4,
    mode === 'normalized'
      ? { min: scaleMin < 0 ? -100 : 0, max: scaleMax > 0 ? 100 : 0 }
      : { min: ctx.options.xAxis?.min, max: ctx.options.xAxis?.max }
  );

  const maxTickLen = xScale.ticks.reduce(
    (max, tick) => Math.max(max, formatTickValue(tick).length),
    3
  );
  const showValueLabels = mode === 'diverging' && divergingOpts?.showValueLabels === true;
  const margin = {
    top: ctx.options.referenceLine ? 22 : 10,
    right: Math.max(showValueLabels ? 50 : 28, Math.ceil(maxTickLen * 4) + (showValueLabels ? 24 : 10)),
    bottom: ctx.options.xAxis?.title ? 42 : 26,
    left: Math.min(130, Math.max(52, Math.ceil(layout.maxCategoryLength * 7) + 14)),
  };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    'data-pc-horizontal-mode': mode,
    style: 'display:block;width:100%;height:100%;',
  });
  const chartTitle = getHorizontalChartTitle(mode);
  const rangeSummary =
    mode === 'normalized'
      ? `${formatTickValue(xScale.domain[0])} to ${formatTickValue(xScale.domain[1])}`
      : `${formatTickValue(layout.minVal)} to ${formatTickValue(layout.maxVal)}`;
  annotateAccessibleSvg(
    svg,
    chartTitle,
    `${data.length} categories across ${seriesList.length} visible series (${seriesList.map((s) => s.label ?? s.key).join(', ')}). Range ${rangeSummary}.`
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
    label.textContent = formatTickValue(tick);
    g.appendChild(label);
  }

  if (ctx.options.xAxis?.title) {
    const titleEl = createSvgEl('text', {
      x: plotW / 2,
      y: plotH + 34,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    titleEl.textContent = ctx.options.xAxis.title;
    g.appendChild(titleEl);
  }

  const zeroX = xScale.map(0, 0, plotW);
  const showCenterAxis =
    (layout.minVal < 0 && layout.maxVal > 0) ||
    (mode === 'diverging' && divergingOpts?.showCenterAxis !== false);
  if (showCenterAxis && zeroX >= 0 && zeroX <= plotW) {
    g.appendChild(
      createSvgEl('line', {
        x1: zeroX,
        x2: zeroX,
        y1: 0,
        y2: plotH,
        stroke: 'var(--pd-text-muted, #64748b)',
        'stroke-width': 1.5,
        'data-pc-zero-axis': 'true',
      })
    );
  }

  if (ctx.options.referenceLine && Number.isFinite(ctx.options.referenceLine.value)) {
    const refX = xScale.map(ctx.options.referenceLine.value, 0, plotW);
    if (refX >= 0 && refX <= plotW) {
      const refColor = ctx.options.referenceLine.color ?? '#ef4444';
      g.appendChild(
        createSvgEl('line', {
          x1: refX,
          x2: refX,
          y1: 0,
          y2: plotH,
          stroke: refColor,
          'stroke-width': 1.5,
          'stroke-dasharray': '5 4',
        })
      );
      if (ctx.options.referenceLine.label) {
        const refLbl = createSvgEl('text', {
          x: refX,
          y: -6,
          'text-anchor': 'middle',
          fill: refColor,
          'font-size': 10,
          'font-weight': 600,
        });
        refLbl.textContent = ctx.options.referenceLine.label;
        g.appendChild(refLbl);
      }
    }
  }

  const rowCount = Math.max(1, data.length);
  const slotH = plotH / rowCount;
  const groupPad = Math.min(12, slotH * 0.24);
  const barGap = mode === 'grouped' && seriesList.length > 1 ? 2 : 0;
  const barH =
    mode === 'grouped'
      ? Math.max(4, (slotH - groupPad - barGap * (seriesList.length - 1)) / seriesList.length)
      : Math.max(6, slotH - groupPad);

  const activeSelectedCategory = ctx.getSelectedCategory();

  // Track min/max X extent per row for optional diverging value labels.
  const rowLeftExtent = new Array<number>(data.length).fill(0);
  const rowRightExtent = new Array<number>(data.length).fill(0);

  for (const seg of layout.segments) {
    const isSelected =
      activeSelectedCategory !== undefined &&
      activeSelectedCategory !== null &&
      activeSelectedCategory === seg.category;
    const isDimmed =
      activeSelectedCategory !== undefined &&
      activeSelectedCategory !== null &&
      !isSelected;

    if (seg.x0 < rowLeftExtent[seg.rowIndex]!) {
      rowLeftExtent[seg.rowIndex] = seg.x0;
    }
    if (seg.x1 < rowLeftExtent[seg.rowIndex]!) {
      rowLeftExtent[seg.rowIndex] = seg.x1;
    }
    if (seg.x0 > rowRightExtent[seg.rowIndex]!) {
      rowRightExtent[seg.rowIndex] = seg.x0;
    }
    if (seg.x1 > rowRightExtent[seg.rowIndex]!) {
      rowRightExtent[seg.rowIndex] = seg.x1;
    }

    const px0 = xScale.map(seg.x0, 0, plotW);
    const px1 = xScale.map(seg.x1, 0, plotW);
    const rectX = Math.min(px0, px1);
    const rectW = seg.isZeroTotal && mode === 'normalized' ? 0 : Math.max(1, Math.abs(px1 - px0));
    const rectY =
      mode === 'grouped'
        ? seg.rowIndex * slotH + groupPad / 2 + seg.seriesIndex * (barH + barGap)
        : seg.rowIndex * slotH + groupPad / 2;

    const series = seriesList[seg.seriesIndex]!;
    const color =
      seriesColorMap.get(seg.seriesKey) ??
      series.color ??
      palette[seg.seriesIndex % palette.length]!;

    if (rectW <= 0) continue;

    const bar = createSvgEl('rect', {
      x: rectX,
      y: rectY,
      width: rectW,
      height: barH,
      rx: mode === 'grouped' ? 3 : 2,
      fill: color,
      opacity: isDimmed ? 0.35 : 0.92,
      'data-series-key': seg.seriesKey,
      'data-pc-horizontal-mode': mode,
      style: ctx.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
    });

    const formattedRaw =
      formatLeftAbsolute && seg.signedValue < 0
        ? ctx.formatVal(Math.abs(seg.rawValue))
        : ctx.formatVal(seg.rawValue);
    const shareText = `${(Math.abs(seg.share) * 100).toFixed(1)}%`;

    let tipText: string;
    if (mode === 'normalized') {
      tipText = `${String(seg.category)} (${seg.seriesLabel}): ${shareText} (${formattedRaw} of ${ctx.formatVal(seg.rowTotal)})`;
    } else if (mode === 'stacked' && seriesList.length > 1) {
      tipText = `${String(seg.category)} (${seg.seriesLabel}): ${formattedRaw} (${shareText} of ${ctx.formatVal(seg.rowTotal)})`;
    } else if (mode === 'diverging') {
      const sideTag = seg.signedValue < 0 ? 'Left' : seg.signedValue > 0 ? 'Right' : '';
      const valDisplay =
        formatLeftAbsolute && seg.signedValue < 0
          ? `${ctx.formatVal(Math.abs(seg.rawValue))} (${sideTag})`
          : ctx.formatVal(seg.signedValue);
      tipText =
        seriesList.length > 1
          ? `${String(seg.category)} (${seg.seriesLabel}): ${valDisplay}`
          : `${String(seg.category)}: ${valDisplay}`;
    } else {
      tipText =
        seriesList.length > 1
          ? `${String(seg.category)} (${seg.seriesLabel}): ${ctx.formatVal(seg.rawValue)}`
          : `${String(seg.category)}: ${ctx.formatVal(seg.rawValue)}`;
    }

    bar.addEventListener('mousemove', (ev) => {
      bar.setAttribute('opacity', '1');
      ctx.showTooltip(ev, tipText);
    });
    bar.addEventListener('mouseleave', () => {
      bar.setAttribute('opacity', isDimmed ? '0.35' : '0.92');
      ctx.hideTooltip();
    });
    if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(
        bar,
        tipText,
        () => {
          ctx.emitSelect({
            field: xField,
            value: seg.category,
            seriesKey: seg.seriesKey,
            datum: seg.datum,
          });
        },
        ctx.options.onDrillThrough
          ? () => {
              ctx.emitDrillThrough({
                field: xField,
                value: seg.category,
                seriesKey: seg.seriesKey,
                datum: seg.datum,
                chartType: ctx.options.type,
              });
            }
          : undefined
      );
    }

    g.appendChild(bar);
  }

  data.forEach((row, i) => {
    const category = xField ? row[xField] : i;
    const catText = String(category ?? '');
    const maxChars = Math.max(4, Math.floor((margin.left - 12) / 6.8));
    const labelY = i * slotH + slotH / 2 + 4;
    const catLabel = createSvgEl('text', {
      x: -8,
      y: labelY,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    catLabel.textContent =
      catText.length > maxChars ? `${catText.slice(0, maxChars - 1)}…` : catText;
    g.appendChild(catLabel);

    if (showValueLabels) {
      const leftVal = rowLeftExtent[i] ?? 0;
      const rightVal = rowRightExtent[i] ?? 0;
      if (leftVal < 0) {
        const lx = xScale.map(leftVal, 0, plotW);
        const insideLeft = lx < 36;
        const lbl = createSvgEl('text', {
          x: insideLeft ? lx + 4 : lx - 4,
          y: labelY,
          'text-anchor': insideLeft ? 'start' : 'end',
          fill: 'var(--pd-text-muted, #64748b)',
          'font-size': 10,
          'pointer-events': 'none',
        });
        lbl.textContent = formatLeftAbsolute
          ? ctx.formatVal(Math.abs(leftVal))
          : ctx.formatVal(leftVal);
        g.appendChild(lbl);
      }
      if (rightVal > 0) {
        const rx = xScale.map(rightVal, 0, plotW);
        const lbl = createSvgEl('text', {
          x: rx + 4,
          y: labelY,
          'text-anchor': 'start',
          fill: 'var(--pd-text-muted, #64748b)',
          'font-size': 10,
          'pointer-events': 'none',
        });
        lbl.textContent = ctx.formatVal(rightVal);
        g.appendChild(lbl);
      }
    }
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
