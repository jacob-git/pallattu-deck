import {
  computeGanttLayout,
  formatGanttDuration,
  formatUtcDateIso,
} from './gantt.js';
import { resolveDatumPointKey, resolvePointSelectionConfig } from './point-selection.js';
import { bindPointSelectionMark } from './point-selection-ui.js';
import {
  annotateAccessibleSvg,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

function truncateText(text: string, maxWidthPx: number, charPx = 6.4): string {
  const maxChars = Math.max(4, Math.floor(maxWidthPx / charPx));
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

export function renderGanttChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? 'task';
  const ganttOpts = ctx.options.gantt;
  const summary = computeGanttLayout(data, xField, ganttOpts, ctx.getPalette());
  ctx.legendEl.style.display = 'none';

  if (summary.items.length === 0) return;

  const showLegend = ganttOpts?.showLegend !== false && summary.legendGroups.length > 0;
  const showProgress = ganttOpts?.showProgress !== false;
  const showDuration = ganttOpts?.showDurationLabels !== false && width >= 420;
  const showGrid = ctx.options.showGrid !== false;

  const padLeft = 10;
  const padRight = 14;
  const padTop = 10;

  interface PlacedLegend {
    label: string;
    color: string;
    x: number;
    y: number;
  }
  const placedLegend: PlacedLegend[] = [];
  let legendRows = 0;
  if (showLegend) {
    let lx = padLeft;
    let ly = padTop + 11;
    legendRows = 1;
    const maxRight = width - padRight;
    for (const grp of summary.legendGroups) {
      const itemW = Math.ceil(grp.label.length * 6.5) + 26;
      if (lx > padLeft && lx + itemW > maxRight) {
        lx = padLeft;
        ly += 18;
        legendRows += 1;
      }
      placedLegend.push({ ...grp, x: lx, y: ly });
      lx += itemW + 8;
    }
  }

  const legendH = legendRows > 0 ? legendRows * 18 + 8 : 0;
  const axisH = 28;
  const longestLabelPx = summary.items.reduce(
    (max, item) => Math.max(max, item.label.length * 6.6 + 14),
    72
  );
  const maxLabelW = Math.min(180, Math.max(82, Math.floor(width * 0.28)));
  const labelW = Math.min(maxLabelW, Math.max(76, Math.ceil(longestLabelPx)));
  const plotX = padLeft + labelW;
  const plotW = Math.max(80, width - plotX - padRight);
  const plotTop = padTop + legendH;
  const plotH = Math.max(60, height - plotTop - axisH);
  const spanMs = Math.max(1, summary.maxMs - summary.minMs);
  const xPos = (ms: number): number => plotX + ((ms - summary.minMs) / spanMs) * plotW;

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    ctx.options.caption ?? 'Gantt timeline chart',
    `${summary.items.length} tasks (${summary.milestoneCount} milestones) from ${formatUtcDateIso(summary.minMs)} to ${formatUtcDateIso(summary.maxMs)}.`
  );

  if (placedLegend.length > 0) {
    const legGroup = createSvgEl('g', { 'data-pc-gantt-legend': 'true' });
    for (const item of placedLegend) {
      legGroup.appendChild(
        createSvgEl('rect', {
          x: item.x,
          y: item.y - 8,
          width: 10,
          height: 10,
          rx: 2,
          fill: item.color,
        })
      );
      const lbl = createSvgEl('text', {
        x: item.x + 15,
        y: item.y + 1,
        'text-anchor': 'start',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
      });
      lbl.textContent = item.label;
      legGroup.appendChild(lbl);
    }
    svg.appendChild(legGroup);
  }

  // Axis ticks & gridlines
  const axisGroup = createSvgEl('g', { 'data-pc-gantt-axis': 'true' });
  const axisBottom = plotTop + plotH;
  summary.ticks.forEach((tick, tIdx) => {
    const tx = xPos(tick.ms);
    if (showGrid) {
      axisGroup.appendChild(
        createSvgEl('line', {
          x1: tx,
          x2: tx,
          y1: plotTop,
          y2: axisBottom,
          stroke: 'var(--pd-border, #e2e8f0)',
          'stroke-width': 1,
          'pointer-events': 'none',
        })
      );
    }
    const anchor =
      tIdx === 0 ? 'start' : tIdx === summary.ticks.length - 1 ? 'end' : 'middle';
    const lbl = createSvgEl('text', {
      x: tx,
      y: axisBottom + 16,
      'text-anchor': anchor,
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10.5,
    });
    lbl.textContent = tick.label;
    axisGroup.appendChild(lbl);
  });
  axisGroup.appendChild(
    createSvgEl('line', {
      x1: plotX,
      x2: plotX + plotW,
      y1: axisBottom,
      y2: axisBottom,
      stroke: 'var(--pd-border, #cbd5e1)',
      'stroke-width': 1,
    })
  );
  svg.appendChild(axisGroup);

  if (summary.todayMs !== null && summary.todayMs >= summary.minMs && summary.todayMs <= summary.maxMs) {
    const todayX = xPos(summary.todayMs);
    svg.appendChild(
      createSvgEl('line', {
        x1: todayX,
        x2: todayX,
        y1: plotTop,
        y2: axisBottom,
        stroke: '#dc2626',
        'stroke-width': 1.5,
        'stroke-dasharray': '4 3',
        'data-pc-gantt-today': 'true',
        'pointer-events': 'none',
      })
    );
  }

  const psCfg = resolvePointSelectionConfig(ctx.options.pointSelection);
  const selectedPointKeys = ctx.getSelectedPointKeys();
  const hasPointSelection = psCfg.enabled && selectedPointKeys.size > 0;
  const activeSelectedCategory = ctx.getSelectedCategory();
  const hasCategorySelection = activeSelectedCategory !== undefined && activeSelectedCategory !== null;

  const rowsGroup = createSvgEl('g', { 'data-pc-gantt-rows': 'true' });
  const markList: SVGElement[] = [];
  const rowStep = plotH / summary.items.length;
  const barH = Math.max(10, Math.min(24, Math.floor(rowStep * 0.56)));

  summary.items.forEach((item, rIdx) => {
    const rowTop = plotTop + rIdx * rowStep;
    const midY = rowTop + rowStep / 2;
    const barY = midY - barH / 2;

    const pointKey = resolveDatumPointKey(item.datum, item.index, psCfg.keyField);
    const isSelected = psCfg.enabled
      ? selectedPointKeys.has(pointKey)
      : hasCategorySelection && String(activeSelectedCategory) === item.label;
    const isDimmed =
      (psCfg.enabled && hasPointSelection && !isSelected) ||
      (!psCfg.enabled && hasCategorySelection && !isSelected);

    rowsGroup.appendChild(
      createSvgEl('line', {
        x1: padLeft,
        x2: plotX + plotW,
        y1: rowTop + rowStep,
        y2: rowTop + rowStep,
        stroke: 'var(--pd-border, #e2e8f0)',
        'stroke-width': 0.75,
        'stroke-opacity': 0.65,
        'pointer-events': 'none',
      })
    );

    const rowLabel = createSvgEl('text', {
      x: plotX - 8,
      y: midY + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text, #0f172a)',
      'font-size': 11.5,
      'font-weight': isSelected ? 700 : 500,
      opacity: isDimmed ? 0.45 : 1,
    });
    rowLabel.textContent = truncateText(item.label, labelW - 14, 6.4);
    rowsGroup.appendChild(rowLabel);

    const x1 = xPos(item.startMs);
    const x2 = xPos(item.endMs);
    const durationStr = formatGanttDuration(item.durationMs);
    let markEl: SVGElement;

    if (item.milestone) {
      const r = Math.min(8, Math.max(5, barH * 0.42));
      markEl = createSvgEl('polygon', {
        points: `${x1},${midY - r} ${x1 + r},${midY} ${x1},${midY + r} ${x1 - r},${midY}`,
        fill: item.color,
        stroke: isSelected ? 'var(--pd-text, #0f172a)' : 'var(--pd-surface, #ffffff)',
        'stroke-width': isSelected ? 2 : 1.5,
        opacity: isDimmed ? 0.45 : 1,
        'data-pc-gantt-milestone': item.label,
      });
      rowsGroup.appendChild(markEl);
    } else {
      const barW = Math.max(6, x2 - x1);
      markEl = createSvgEl('rect', {
        x: x1,
        y: barY,
        width: barW,
        height: barH,
        rx: 4,
        fill: item.color,
        'fill-opacity': showProgress && item.progress !== null ? 0.35 : 0.92,
        stroke: isSelected ? 'var(--pd-text, #0f172a)' : item.color,
        'stroke-width': isSelected ? 2 : 1,
        opacity: isDimmed ? 0.45 : 1,
        'data-pc-gantt-bar': item.label,
      });
      rowsGroup.appendChild(markEl);

      if (showProgress && item.progress !== null && item.progress > 0) {
        const progW = Math.max(3, (barW * item.progress) / 100);
        rowsGroup.appendChild(
          createSvgEl('rect', {
            x: x1,
            y: barY,
            width: progW,
            height: barH,
            rx: 4,
            fill: item.color,
            opacity: isDimmed ? 0.45 : 0.95,
            'pointer-events': 'none',
            'data-pc-gantt-progress': String(item.progress),
          })
        );
      }

      if (showDuration && x1 + barW + 44 <= plotX + plotW) {
        const durLbl = createSvgEl('text', {
          x: x1 + barW + 6,
          y: midY + 4,
          'text-anchor': 'start',
          fill: 'var(--pd-text-muted, #475569)',
          'font-size': 10.5,
          opacity: isDimmed ? 0.45 : 1,
          'pointer-events': 'none',
        });
        durLbl.textContent = item.progress !== null ? `${durationStr} (${Math.round(item.progress)}%)` : durationStr;
        rowsGroup.appendChild(durLbl);
      }
    }

    const tooltipLines: Array<{ label: string; value?: string; color?: string; isHeader?: boolean }> = [
      { label: item.label, isHeader: true },
      ...(item.group ? [{ label: 'Phase', value: item.group, color: item.color }] : []),
      {
        label: item.milestone ? 'Date' : 'Window',
        value: item.milestone
          ? formatUtcDateIso(item.startMs)
          : `${formatUtcDateIso(item.startMs)} to ${formatUtcDateIso(item.endMs)}`,
      },
      { label: 'Duration', value: durationStr },
      ...(item.progress !== null ? [{ label: 'Progress', value: `${Math.round(item.progress)}%` }] : []),
    ];

    markEl.addEventListener('mousemove', (ev) => {
      ctx.showHtmlTooltip(ev.clientX, ev.clientY, tooltipLines);
    });
    markEl.addEventListener('mouseleave', () => {
      ctx.hideTooltip();
    });

    const ariaLabel = [
      item.label,
      item.group ? `Phase: ${item.group}` : null,
      item.milestone
        ? `Milestone ${formatUtcDateIso(item.startMs)}`
        : `${formatUtcDateIso(item.startMs)} to ${formatUtcDateIso(item.endMs)} (${durationStr})`,
      item.progress !== null ? `${Math.round(item.progress)}% complete` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const onSingleSelect = ctx.options.onSelect
      ? () => {
          ctx.emitSelect({
            field: xField,
            value: item.label,
            seriesKey: ganttOpts?.groupField ?? 'gantt',
            datum: item.datum,
          });
        }
      : undefined;
    const onDrillThrough = ctx.options.onDrillThrough
      ? () => {
          ctx.emitDrillThrough({
            field: xField,
            value: item.label,
            seriesKey: ganttOpts?.groupField ?? 'gantt',
            datum: item.datum,
            chartType: 'gantt',
          });
        }
      : undefined;

    if (psCfg.enabled) {
      bindPointSelectionMark({
        el: markEl,
        key: pointKey,
        isSelected,
        ariaLabel,
        ctx,
        markList,
        onSingleSelect,
        onDrillThrough,
      });
      markList.push(markEl);
    } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(markEl, ariaLabel, () => onSingleSelect?.(), onDrillThrough);
    } else {
      markEl.setAttribute('tabindex', '0');
      markEl.setAttribute('aria-label', ariaLabel);
    }
    markEl.addEventListener('focus', () => {
      const box = markEl.getBoundingClientRect();
      ctx.showHtmlTooltip(box.left + box.width / 2, box.top, tooltipLines);
    });
    markEl.addEventListener('blur', () => {
      ctx.hideTooltip();
    });
  });

  svg.appendChild(rowsGroup);
  ctx.canvasEl.appendChild(svg);
}
