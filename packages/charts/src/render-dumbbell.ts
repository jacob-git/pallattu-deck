import { computeDumbbellLayout } from './dumbbell.js';
import { computeLinearScale } from './scales.js';
import {
  annotateAccessibleSvg,
  appendLegendItem,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

/** Renders a paired dumbbell or range-bar comparison chart with optional delta labels. */
export function renderDumbbellChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const allSeries = ctx.resolveSeries();
  const palette = ctx.getPalette();
  const cfg = ctx.options.dumbbell;
  const variant = cfg?.variant === 'rangeBar' ? 'rangeBar' : 'dumbbell';
  const showGrid = ctx.options.showGrid ?? true;
  const showLegend = ctx.options.showLegend ?? true;
  const showDeltaLabels = cfg?.showDeltaLabels !== false;
  const colorByDirection = cfg?.colorByDirection === true;
  const dotRadius =
    typeof cfg?.dotRadius === 'number' && Number.isFinite(cfg.dotRadius) && cfg.dotRadius > 0
      ? cfg.dotRadius
      : 5.5;

  const layout = computeDumbbellLayout(data, ctx.options, allSeries, palette);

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

  const xScale = computeLinearScale(
    layout.minVal,
    layout.maxVal,
    ctx.options.xAxis?.ticks ?? 5,
    { min: ctx.options.xAxis?.min, max: ctx.options.xAxis?.max }
  );

  const maxDeltaLen = showDeltaLabels
    ? layout.items.reduce((m, item) => {
        const s = `${item.delta > 0 ? '+' : ''}${ctx.formatVal(item.delta)}`;
        return Math.max(m, s.length);
      }, 3)
    : 0;

  const margin = {
    top: ctx.options.referenceLine ? 22 : 12,
    right: showDeltaLabels
      ? Math.max(54, Math.ceil(maxDeltaLen * 6.8) + 18)
      : 20,
    bottom: ctx.options.xAxis?.title ? 42 : 26,
    left: Math.min(140, Math.max(58, Math.ceil(layout.maxCategoryLength * 7) + 16)),
  };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    'data-pc-dumbbell-variant': variant,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    variant === 'rangeBar' ? 'Range bar chart' : 'Dumbbell comparison chart',
    `${layout.items.length} categories comparing ${layout.startLabel} and ${layout.endLabel}. Range ${ctx.formatVal(layout.minVal)} to ${ctx.formatVal(layout.maxVal)}.`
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
    const lbl = createSvgEl('text', {
      x,
      y: plotH + 16,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    lbl.textContent = ctx.formatVal(tick);
    g.appendChild(lbl);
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

  const slotH = plotH / layout.items.length;
  const rangeBarH = Math.max(8, Math.min(20, slotH * 0.45));
  const activeSelectedCategory = ctx.getSelectedCategory();
  const hasSelection = activeSelectedCategory !== undefined && activeSelectedCategory !== null;
  const xField = ctx.options.xField ?? '';

  layout.items.forEach((item, i) => {
    const cy = i * slotH + slotH / 2;
    const startX = xScale.map(item.start, 0, plotW);
    const endX = xScale.map(item.end, 0, plotW);
    const isSelected = hasSelection && activeSelectedCategory === item.category;
    const isDimmed = hasSelection && !isSelected;

    const stemColor =
      cfg?.connectorColor ??
      (colorByDirection
        ? item.direction === 'up'
          ? '#10b981'
          : item.direction === 'down'
            ? '#ef4444'
            : '#94a3b8'
        : variant === 'rangeBar'
          ? layout.endColor
          : 'var(--pd-border, #cbd5e1)');

    const rowGroup = createSvgEl('g', {
      opacity: isDimmed ? 0.32 : 1,
      'data-pc-dumbbell-row': item.label,
      style: ctx.options.onSelect || ctx.options.onDrillThrough ? 'cursor:pointer;' : '',
    });

    if (variant === 'rangeBar') {
      const rx = Math.min(startX, endX);
      const rw = Math.max(3, Math.abs(endX - startX));
      rowGroup.appendChild(
        createSvgEl('rect', {
          x: rx,
          y: cy - rangeBarH / 2,
          width: rw,
          height: rangeBarH,
          rx: 4,
          fill: stemColor,
          opacity: 0.88,
          'data-pc-dumbbell-range': item.label,
        })
      );
      rowGroup.appendChild(
        createSvgEl('circle', {
          cx: startX,
          cy,
          r: Math.max(3, dotRadius - 1.5),
          fill: 'var(--pd-surface, #ffffff)',
          stroke: layout.startColor,
          'stroke-width': 2,
          'data-pc-dumbbell-start': item.label,
        })
      );
      rowGroup.appendChild(
        createSvgEl('circle', {
          cx: endX,
          cy,
          r: Math.max(3, dotRadius - 1.5),
          fill: layout.endColor,
          stroke: 'var(--pd-surface, #ffffff)',
          'stroke-width': 1.5,
          'data-pc-dumbbell-end': item.label,
        })
      );
    } else {
      rowGroup.appendChild(
        createSvgEl('line', {
          x1: startX,
          x2: endX,
          y1: cy,
          y2: cy,
          stroke: stemColor,
          'stroke-width': 3,
          'stroke-linecap': 'round',
          'data-pc-dumbbell-stem': item.label,
        })
      );
      rowGroup.appendChild(
        createSvgEl('circle', {
          cx: startX,
          cy,
          r: dotRadius,
          fill: 'var(--pd-surface, #ffffff)',
          stroke: layout.startColor,
          'stroke-width': 2.5,
          'data-pc-dumbbell-start': item.label,
        })
      );
      rowGroup.appendChild(
        createSvgEl('circle', {
          cx: endX,
          cy,
          r: dotRadius,
          fill: layout.endColor,
          stroke: 'var(--pd-surface, #ffffff)',
          'stroke-width': 1.5,
          'data-pc-dumbbell-end': item.label,
        })
      );
    }

    const sign = item.delta > 0 ? '+' : '';
    const deltaStr = `${sign}${ctx.formatVal(item.delta)}`;
    const tipText = `${item.label}: ${layout.startLabel} ${ctx.formatVal(item.start)} -> ${layout.endLabel} ${ctx.formatVal(item.end)} (${deltaStr})`;

    rowGroup.addEventListener('mousemove', (ev) => {
      ctx.showTooltip(ev, tipText);
    });
    rowGroup.addEventListener('mouseleave', () => {
      ctx.hideTooltip();
    });

    if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(
        rowGroup,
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

    g.appendChild(rowGroup);

    const maxChars = Math.max(4, Math.floor((margin.left - 14) / 6.8));
    const catLbl = createSvgEl('text', {
      x: -10,
      y: cy + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
      'font-weight': isSelected ? 700 : 400,
    });
    catLbl.textContent =
      item.label.length > maxChars ? `${item.label.slice(0, maxChars - 1)}…` : item.label;
    g.appendChild(catLbl);

    if (showDeltaLabels) {
      const deltaLbl = createSvgEl('text', {
        x: plotW + 10,
        y: cy + 4,
        'text-anchor': 'start',
        fill:
          item.direction === 'up'
            ? '#059669'
            : item.direction === 'down'
              ? '#dc2626'
              : 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
        'font-weight': 600,
        'data-pc-dumbbell-delta': item.label,
      });
      deltaLbl.textContent = deltaStr;
      g.appendChild(deltaLbl);
    }
  });

  if (showLegend) {
    appendLegendItem(ctx.legendEl, layout.startLabel, layout.startColor, undefined, {
      marker: { shape: 'circle', hollow: true, visible: true, size: 4 },
    });
    appendLegendItem(ctx.legendEl, layout.endLabel, layout.endColor, undefined, {
      marker: { shape: 'circle', hollow: false, visible: true, size: 4 },
    });
  }

  ctx.canvasEl.appendChild(svg);
}
