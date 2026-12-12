import { computeCalendarHeatmapLayout } from './calendar-heatmap.js';
import {
  annotateAccessibleSvg,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

let calendarGradCounter = 0;

/** Renders a UTC calendar heatmap grid with week columns, weekday rows, month headers, and color scale legend. */
export function renderCalendarHeatmapChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  ctx.legendEl.style.display = 'none';
  const cfg = ctx.options.calendarHeatmap;
  const dateField = cfg?.dateField ?? ctx.options.xField ?? 'date';
  const showWeekdays = cfg?.showWeekdayLabels !== false;
  const showMonths = cfg?.showMonthLabels !== false;
  const showLegend = (ctx.options.showLegend ?? true) && cfg?.showLegend !== false;
  const cellGap =
    typeof cfg?.cellGap === 'number' && Number.isFinite(cfg.cellGap) && cfg.cellGap >= 0
      ? Math.min(16, cfg.cellGap)
      : 2;

  const layout = computeCalendarHeatmapLayout(data, ctx.options);

  if (layout.cells.length === 0 || layout.weekCount === 0) {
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

  const leftMargin = showWeekdays ? (width < 360 ? 28 : 36) : 10;
  const rightMargin = width < 360 ? 8 : 12;
  const topMargin = showMonths ? 22 : 10;
  const bottomMargin = showLegend ? 32 : 10;

  const availW = Math.max(1, width - leftMargin - rightMargin);
  const availH = Math.max(1, height - topMargin - bottomMargin);
  const gapCountX = Math.max(0, layout.weekCount - 1);
  let effectiveGap = cellGap;
  if (gapCountX > 0 && (availW - cellGap * gapCountX) / layout.weekCount < 4) {
    effectiveGap = Math.max(0, Math.min(cellGap, (availW - layout.weekCount * 3) / gapCountX));
    if (effectiveGap < 0.5) effectiveGap = 0;
  }
  const rawCellW = (availW - effectiveGap * gapCountX) / layout.weekCount;
  const rawCellH = (availH - effectiveGap * 6) / 7;
  const rawCell = Math.min(rawCellW, rawCellH);
  const cellSize =
    rawCell >= 4
      ? Math.floor(rawCell)
      : Math.max(1, Math.floor(rawCell * 100) / 100);
  const gridW = layout.weekCount * cellSize + gapCountX * effectiveGap;
  const gridH = 7 * cellSize + 6 * effectiveGap;
  const offsetX = leftMargin + Math.max(0, Math.floor((availW - gridW) / 2));
  const offsetY = topMargin + Math.max(0, Math.floor((availH - gridH) / 2));

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    'data-pc-calendar-weeks': layout.weekCount,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    'Calendar heatmap',
    `${layout.activeDays} active days across ${layout.weekCount} weeks. Total ${ctx.formatVal(layout.totalValue)}, range ${ctx.formatVal(layout.domain[0])} to ${ctx.formatVal(layout.domain[1])}.`
  );

  const g = createSvgEl('g', {
    transform: `translate(${offsetX}, ${offsetY})`,
  });
  svg.appendChild(g);

  // Month headers
  if (showMonths) {
    let prevMonthX = -Infinity;
    for (const m of layout.monthLabels) {
      const mx = Math.min(Math.max(0, gridW - 20), m.weekIndex * (cellSize + effectiveGap));
      if (mx - prevMonthX < 22) continue;
      prevMonthX = mx;
      const lbl = createSvgEl('text', {
        x: mx,
        y: -7,
        'text-anchor': 'start',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 10,
        'font-weight': 500,
        'data-pc-calendar-month': m.label,
      });
      lbl.textContent = m.label;
      g.appendChild(lbl);
    }
  }

  // Weekday labels
  if (showWeekdays) {
    layout.weekdayLabels.forEach((dayName, rowIdx) => {
      if (cellSize < 10 && rowIdx % 2 === 0) return;
      const ry = rowIdx * (cellSize + effectiveGap) + cellSize / 2 + 3.5;
      const lbl = createSvgEl('text', {
        x: -6,
        y: ry,
        'text-anchor': 'end',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 10,
      });
      lbl.textContent = dayName;
      g.appendChild(lbl);
    });
  }

  const activeSelectedCategory = ctx.getSelectedCategory();
  const radius = Math.min(3, Math.max(0.5, Math.floor(cellSize * 0.18)));

  for (const cell of layout.cells) {
    const cx = cell.weekIndex * (cellSize + effectiveGap);
    const cy = cell.rowIndex * (cellSize + effectiveGap);
    const isActive = cell.value !== null;
    const isSelected =
      activeSelectedCategory !== undefined &&
      activeSelectedCategory !== null &&
      String(activeSelectedCategory) === cell.dateKey;

    const rect = createSvgEl('rect', {
      x: cx,
      y: cy,
      width: cellSize,
      height: cellSize,
      rx: radius,
      fill: cell.color,
      stroke: isSelected
        ? 'var(--pd-text, #0f172a)'
        : isActive
          ? 'var(--pd-border, rgba(148,163,184,0.25))'
          : 'none',
      'stroke-width': isSelected ? 2 : isActive ? 0.5 : 0,
      'data-pc-calendar-day': cell.dateKey,
      'data-pc-calendar-active': isActive ? 'true' : 'false',
      style:
        isActive && (ctx.options.onSelect || ctx.options.onDrillThrough)
          ? 'cursor:pointer;'
          : '',
    });

    const tipText = isActive
      ? `${cell.dateKey}: ${ctx.formatVal(cell.value!)}${cell.count > 1 ? ` (${cell.count} records)` : ''}`
      : `${cell.dateKey}: No activity`;

    rect.addEventListener('mousemove', (ev) => {
      if (!isSelected) rect.setAttribute('stroke', 'var(--pd-text, #0f172a)');
      ctx.showTooltip(ev, tipText);
    });
    rect.addEventListener('mouseleave', () => {
      rect.setAttribute(
        'stroke',
        isSelected
          ? 'var(--pd-text, #0f172a)'
          : isActive
            ? 'var(--pd-border, rgba(148,163,184,0.25))'
            : 'none'
      );
      ctx.hideTooltip();
    });

    if (isActive && (ctx.options.onSelect || ctx.options.onDrillThrough)) {
      const datum: ChartDatum = cell.records[0] ?? {
        [dateField]: cell.dateKey,
        value: cell.value,
      };
      bindSelectableSvg(
        rect,
        tipText,
        () => {
          ctx.emitSelect({
            field: dateField,
            value: cell.dateKey,
            datum,
            records: cell.records,
          });
        },
        ctx.options.onDrillThrough
          ? () => {
              ctx.emitDrillThrough({
                field: dateField,
                value: cell.dateKey,
                datum,
                records: cell.records,
                chartType: ctx.options.type,
              });
            }
          : undefined
      );
    }

    g.appendChild(rect);
  }

  // Continuous color scale legend
  if (showLegend) {
    calendarGradCounter += 1;
    const gradId = `pc-cal-grad-${calendarGradCounter}`;
    const defs = createSvgEl('defs');
    const grad = createSvgEl('linearGradient', {
      id: gradId,
      x1: '0%',
      x2: '100%',
      y1: '0%',
      y2: '0%',
    });
    layout.colorStops.forEach((stopColor, idx) => {
      const pct =
        layout.colorStops.length <= 1
          ? '0%'
          : `${Math.round((idx / (layout.colorStops.length - 1)) * 100)}%`;
      grad.appendChild(createSvgEl('stop', { offset: pct, 'stop-color': stopColor }));
    });
    defs.appendChild(grad);
    svg.appendChild(defs);

    const legendW = Math.min(140, Math.max(64, gridW * 0.4));
    const maxLabelReserve = 28;
    const lx = Math.max(
      leftMargin,
      Math.min(offsetX + Math.max(0, gridW - legendW), width - rightMargin - legendW - maxLabelReserve)
    );
    const ly = offsetY + gridH + 14;
    const minLbl = createSvgEl('text', {
      x: lx - 6,
      y: ly + 8,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10,
    });
    minLbl.textContent = ctx.formatVal(layout.domain[0]);
    svg.appendChild(minLbl);

    svg.appendChild(
      createSvgEl('rect', {
        x: lx,
        y: ly,
        width: legendW,
        height: 8,
        rx: 3,
        fill: `url(#${gradId})`,
        'data-pc-calendar-legend': 'true',
      })
    );

    const maxLbl = createSvgEl('text', {
      x: lx + legendW + 6,
      y: ly + 8,
      'text-anchor': 'start',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10,
    });
    maxLbl.textContent = ctx.formatVal(layout.domain[1]);
    svg.appendChild(maxLbl);
  }

  ctx.canvasEl.appendChild(svg);
}
