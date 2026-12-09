import { computeBulletLayout, type BulletRow } from './bullet.js';
import { resolveDatumPointKey, resolvePointSelectionConfig } from './point-selection.js';
import { bindPointSelectionMark } from './point-selection-ui.js';
import {
  annotateAccessibleSvg,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

function truncateSvgText(text: string, maxWidthPx: number, charPx = 6.5): string {
  const maxChars = Math.max(4, Math.floor(maxWidthPx / charPx));
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

function formatSignedVariance(
  variance: number,
  ratio: number | null,
  formatVal: (v: number) => string
): string {
  const sign = variance >= 0 ? '+' : '-';
  const absStr = formatVal(Math.abs(variance));
  if (ratio === null || !Number.isFinite(ratio)) {
    return `${sign}${absStr}`;
  }
  const pct = (Math.abs(ratio) * 100).toFixed(1);
  return `${sign}${absStr} (${sign}${pct}%)`;
}

export function renderBulletChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const yField = ctx.options.yField ?? ctx.options.series?.[0]?.key ?? '';
  const bulletOpts = ctx.options.bullet;
  const summary = computeBulletLayout(data, xField, yField, bulletOpts, ctx.options.xAxis);
  ctx.legendEl.style.display = 'none';

  if (summary.rows.length === 0) return;

  const palette = ctx.getPalette();
  const aboveColor = bulletOpts?.aboveTargetColor ?? palette[0] ?? '#2563eb';
  const belowColor = bulletOpts?.belowTargetColor ?? '#d97706';
  const targetColor = bulletOpts?.targetColor ?? 'var(--pd-text, #0f172a)';
  const showBandLegend = bulletOpts?.showBandLegend !== false;
  const showValues = bulletOpts?.showValueLabels !== false && width >= 440;
  const showGrid = ctx.options.showGrid !== false;

  const padLeft = 10;
  const padRight = 12;
  const padTop = 10;

  interface LegendSpec {
    kind: 'band' | 'above' | 'below' | 'target';
    label: string;
    color: string;
    widthPx: number;
  }

  const legendItems: LegendSpec[] = showBandLegend
    ? [
        ...summary.legendBands.map((b) => ({
          kind: 'band' as const,
          label: b.label,
          color: b.color,
          widthPx: Math.ceil(b.label.length * 6.5) + 28,
        })),
        {
          kind: 'above',
          label: 'Actual (>= Target)',
          color: aboveColor,
          widthPx: Math.ceil('Actual (>= Target)'.length * 6.5) + 28,
        },
        {
          kind: 'below',
          label: 'Actual (< Target)',
          color: belowColor,
          widthPx: Math.ceil('Actual (< Target)'.length * 6.5) + 28,
        },
        {
          kind: 'target',
          label: 'Target',
          color: targetColor,
          widthPx: Math.ceil('Target'.length * 6.5) + 24,
        },
      ]
    : [];

  // Lay out legend items horizontally with automatic line wrapping so legend never clips
  interface PlacedLegendItem extends LegendSpec {
    x: number;
    y: number;
  }
  const placedLegend: PlacedLegendItem[] = [];
  let legendRows = 0;
  if (legendItems.length > 0) {
    let lx = padLeft;
    let ly = padTop + 11;
    legendRows = 1;
    const maxRight = width - padRight;
    for (const item of legendItems) {
      if (lx > padLeft && lx + item.widthPx > maxRight) {
        lx = padLeft;
        ly += 18;
        legendRows += 1;
      }
      placedLegend.push({ ...item, x: lx, y: ly });
      lx += item.widthPx + 6;
    }
  }

  const legendH = legendRows > 0 ? legendRows * 18 + 8 : 0;
  const bandHeaderH = summary.sharedBands && summary.legendBands.length > 0 ? 18 : 0;
  const axisTitle = ctx.options.xAxis?.title;
  const axisH = axisTitle ? 40 : 26;
  const labelW = Math.min(156, Math.max(88, Math.floor(width * 0.21)));
  const metricsW = showValues ? Math.min(220, Math.max(150, Math.floor(width * 0.25))) : 0;

  const plotX = padLeft + labelW;
  const plotW = Math.max(80, width - padLeft - padRight - labelW - metricsW);
  const plotTop = padTop + legendH + bandHeaderH;
  const plotH = Math.max(64, height - plotTop - axisH);
  const scaleSpan = Math.max(1e-9, summary.max - summary.min);
  const xPos = (v: number): number => plotX + ((v - summary.min) / scaleSpan) * plotW;

  const psCfg = resolvePointSelectionConfig(ctx.options.pointSelection);
  const selectedPointKeys = ctx.getSelectedPointKeys();
  const hasPointSelection = psCfg.enabled && selectedPointKeys.size > 0;
  const activeSelectedCategory = ctx.getSelectedCategory();
  const hasCategorySelection =
    activeSelectedCategory !== undefined && activeSelectedCategory !== null;

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  const bandNames = summary.legendBands.map((b) => b.label).join(', ');
  annotateAccessibleSvg(
    svg,
    ctx.options.caption ?? 'Bullet chart',
    `${summary.rows.length} rows on shared scale ${ctx.formatVal(summary.min)} to ${ctx.formatVal(summary.max)}. ${summary.aboveTargetCount} above or on target, ${summary.belowTargetCount} below target.${bandNames ? ` Performance bands: ${bandNames}.` : ''}`
  );

  // Top inline SVG legend
  if (placedLegend.length > 0) {
    const legendGroup = createSvgEl('g', { 'data-pc-bullet-legend': 'true' });
    for (const item of placedLegend) {
      if (item.kind === 'band') {
        legendGroup.appendChild(
          createSvgEl('rect', {
            x: item.x,
            y: item.y - 8,
            width: 11,
            height: 10,
            rx: 2,
            fill: item.color,
            stroke: 'var(--pd-border, #cbd5e1)',
            'stroke-width': 0.75,
          })
        );
      } else if (item.kind === 'above' || item.kind === 'below') {
        legendGroup.appendChild(
          createSvgEl('rect', {
            x: item.x,
            y: item.y - 6,
            width: 12,
            height: 6,
            rx: 1.5,
            fill: item.color,
          })
        );
      } else {
        legendGroup.appendChild(
          createSvgEl('line', {
            x1: item.x + 5,
            x2: item.x + 5,
            y1: item.y - 9,
            y2: item.y + 3,
            stroke: item.color,
            'stroke-width': 2.5,
            'stroke-linecap': 'round',
          })
        );
      }

      const textAttrs: Record<string, string | number> = {
        x: item.x + 16,
        y: item.y + 1,
        'text-anchor': 'start',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 11,
      };
      if (item.kind === 'band') {
        textAttrs['data-pc-bullet-legend-band'] = item.label;
      }
      const lbl = createSvgEl('text', textAttrs);
      lbl.textContent = item.label;
      legendGroup.appendChild(lbl);
    }
    svg.appendChild(legendGroup);
  }

  // Shared band headers along top of the plot area
  if (summary.sharedBands && summary.legendBands.length > 0) {
    const headerGroup = createSvgEl('g', { 'pointer-events': 'none' });
    for (const band of summary.legendBands) {
      const x1 = xPos(band.from);
      const x2 = xPos(band.to);
      const bandW = x2 - x1;
      if (bandW < 42) continue;
      const hdr = createSvgEl('text', {
        x: x1 + bandW / 2,
        y: plotTop - 6,
        'text-anchor': 'middle',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 10.5,
        'font-weight': 600,
        'data-pc-bullet-band-header': band.label,
      });
      hdr.textContent = truncateSvgText(band.label, bandW - 8, 6.2);
      headerGroup.appendChild(hdr);
    }
    svg.appendChild(headerGroup);
  }

  // Vertical gridlines across shared scale
  const axisGroup = createSvgEl('g', { 'data-pc-bullet-axis': 'true' });
  const axisBottom = plotTop + plotH;
  for (let tIdx = 0; tIdx < summary.ticks.length; tIdx++) {
    const tick = summary.ticks[tIdx]!;
    const tx = xPos(tick);
    if (tx < plotX - 1 || tx > plotX + plotW + 1) continue;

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

    axisGroup.appendChild(
      createSvgEl('line', {
        x1: tx,
        x2: tx,
        y1: axisBottom,
        y2: axisBottom + 4,
        stroke: 'var(--pd-border, #cbd5e1)',
        'stroke-width': 1,
      })
    );

    const anchor =
      tIdx === 0 && tx - plotX < 18
        ? 'start'
        : tIdx === summary.ticks.length - 1 && plotX + plotW - tx < 18
          ? 'end'
          : 'middle';
    const tickText = createSvgEl('text', {
      x: tx,
      y: axisBottom + 16,
      'text-anchor': anchor,
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10.5,
    });
    tickText.textContent = ctx.options.xAxis?.format
      ? ctx.options.xAxis.format(tick)
      : ctx.formatVal(tick);
    axisGroup.appendChild(tickText);
  }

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

  if (axisTitle) {
    const titleEl = createSvgEl('text', {
      x: plotX + plotW / 2,
      y: axisBottom + 33,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
      'font-weight': 600,
    });
    titleEl.textContent = axisTitle;
    axisGroup.appendChild(titleEl);
  }
  svg.appendChild(axisGroup);

  const rowsGroup = createSvgEl('g');
  svg.appendChild(rowsGroup);

  const rowStep = plotH / summary.rows.length;
  const trackH = Math.min(28, Math.max(14, Math.floor(rowStep * 0.62)));
  const barH = Math.max(8, Math.round(trackH * 0.44));
  const zeroAnchorVal = Math.max(summary.min, Math.min(0, summary.max));
  const zeroX = xPos(zeroAnchorVal);
  const markList: SVGElement[] = [];

  summary.rows.forEach((row: BulletRow, idx: number) => {
    const rowTop = plotTop + idx * rowStep;
    const trackY = rowTop + (rowStep - trackH) / 2;
    const midY = trackY + trackH / 2;

    const pointKey = resolveDatumPointKey(row.datum, idx, psCfg.keyField);
    const isPointSel = psCfg.enabled && selectedPointKeys.has(pointKey);
    const isCatSel = hasCategorySelection && activeSelectedCategory === row.label;
    const isSelected = isPointSel || isCatSel;
    const isDimmed = (hasPointSelection || hasCategorySelection) && !isSelected;

    // Left row label + optional subtitle
    const hasSubtitle = Boolean(row.subtitle && rowStep >= 34);
    const labelText = createSvgEl('text', {
      x: plotX - 10,
      y: hasSubtitle ? midY - 2 : midY + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text, #0f172a)',
      'font-size': 11.5,
      'font-weight': isSelected ? 700 : 600,
      opacity: isDimmed ? 0.45 : 1,
    });
    labelText.textContent = truncateSvgText(row.label, labelW - 14);
    if (labelText.textContent !== row.label) {
      const titleEl = createSvgEl('title');
      titleEl.textContent = row.label;
      labelText.appendChild(titleEl);
    }
    rowsGroup.appendChild(labelText);

    if (hasSubtitle && row.subtitle) {
      const subText = createSvgEl('text', {
        x: plotX - 10,
        y: midY + 11,
        'text-anchor': 'end',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 10,
        opacity: isDimmed ? 0.4 : 0.9,
      });
      subText.textContent = truncateSvgText(row.subtitle, labelW - 14, 5.6);
      rowsGroup.appendChild(subText);
    }

    // Labeled qualitative performance bands
    for (const band of row.bands) {
      const bx1 = xPos(band.from);
      const bx2 = xPos(band.to);
      const bw = Math.max(0, bx2 - bx1);
      if (bw <= 0) continue;
      rowsGroup.appendChild(
        createSvgEl('rect', {
          x: bx1,
          y: trackY,
          width: bw,
          height: trackH,
          fill: band.color,
          stroke: 'var(--pd-border, rgba(148, 163, 184, 0.32))',
          'stroke-width': 0.75,
          opacity: isDimmed ? 0.45 : 1,
          'pointer-events': 'none',
          'data-pc-bullet-band': band.label,
          'data-pc-bullet-band-row': row.label,
          'data-pc-bullet-band-max': band.to,
        })
      );
    }

    // Actual performance bar
    const actualX = xPos(row.actual);
    const barLeft = Math.min(zeroX, actualX);
    const barWidth = Math.max(2, Math.abs(actualX - zeroX));
    const barColor = row.status === 'below' ? belowColor : aboveColor;
    rowsGroup.appendChild(
      createSvgEl('rect', {
        x: barLeft,
        y: midY - barH / 2,
        width: barWidth,
        height: barH,
        rx: 2,
        fill: barColor,
        opacity: isDimmed ? 0.35 : 0.96,
        'pointer-events': 'none',
        'data-pc-bullet-actual-bar': row.label,
        'data-pc-bullet-status': row.status,
        'data-pc-bullet-actual': row.actual,
      })
    );

    // Target vertical marker
    if (row.target !== null) {
      const targetX = xPos(row.target);
      rowsGroup.appendChild(
        createSvgEl('line', {
          x1: targetX,
          x2: targetX,
          y1: trackY - 3,
          y2: trackY + trackH + 3,
          stroke: targetColor,
          'stroke-width': 2.75,
          'stroke-linecap': 'round',
          opacity: isDimmed ? 0.4 : 1,
          'pointer-events': 'none',
          'data-pc-bullet-target-marker': row.label,
          'data-pc-bullet-target': row.target,
        })
      );
    }

    // Right formatted actual + variance readout
    if (metricsW > 0) {
      const mx = plotX + plotW + 10;
      const showSubLine = row.target !== null && rowStep >= 34;
      const line1Y = showSubLine ? midY - 2 : midY + 4;
      const primaryMetric = createSvgEl('text', {
        x: mx,
        y: line1Y,
        'text-anchor': 'start',
        fill: 'var(--pd-text, #0f172a)',
        'font-size': 11.5,
        'font-weight': 600,
        opacity: isDimmed ? 0.45 : 1,
        'data-pc-bullet-metric': row.label,
      });

      if (showSubLine) {
        primaryMetric.textContent = ctx.formatVal(row.actual);
      } else if (row.target !== null && row.variance !== null) {
        const arrow = row.status === 'below' ? '▼' : '▲';
        primaryMetric.textContent = `${ctx.formatVal(row.actual)} (${arrow} ${formatSignedVariance(row.variance, row.varianceRatio, ctx.formatVal)})`;
      } else {
        primaryMetric.textContent = ctx.formatVal(row.actual);
      }
      primaryMetric.textContent = truncateSvgText(primaryMetric.textContent ?? '', metricsW - 14, 6.1);
      rowsGroup.appendChild(primaryMetric);

      if (showSubLine && row.target !== null && row.variance !== null) {
        const statusWord = row.status === 'below' ? '▼' : '▲';
        const subMetric = createSvgEl('text', {
          x: mx,
          y: midY + 11,
          'text-anchor': 'start',
          fill: 'var(--pd-text-muted, #64748b)',
          'font-size': 10,
          opacity: isDimmed ? 0.4 : 0.95,
        });
        const str = `${statusWord} ${formatSignedVariance(row.variance, row.varianceRatio, ctx.formatVal)} vs ${ctx.formatVal(row.target)}`;
        subMetric.textContent = truncateSvgText(str, metricsW - 14, 5.5);
        rowsGroup.appendChild(subMetric);
      }
    }

    // Full-row interactive hit overlay for hover tooltips, click, and keyboard focus
    const hitOverlay = createSvgEl('rect', {
      x: plotX,
      y: trackY - 2,
      width: plotW,
      height: trackH + 4,
      rx: 3,
      fill: 'transparent',
      stroke: isSelected ? 'var(--pd-text, #0f172a)' : 'transparent',
      'stroke-width': isSelected ? 2 : 1,
      'data-pc-bullet-row': row.label,
      'data-pc-bullet-status': row.status,
      'data-pc-bullet-actual': row.actual,
      'data-pc-bullet-target': row.target !== null ? row.target : '',
      'data-pc-bullet-band': row.bandLabel ?? '',
      style:
        ctx.options.onSelect || psCfg.enabled
          ? 'cursor:pointer;transition:stroke 0.12s ease;'
          : '',
    });

    const statusDesc =
      row.target === null
        ? 'No target'
        : row.status === 'above'
          ? 'Above or on target'
          : 'Below target';
    const varianceStr =
      row.variance !== null
        ? formatSignedVariance(row.variance, row.varianceRatio, ctx.formatVal)
        : '';
    const ariaLabel = [
      row.label,
      `Actual ${ctx.formatVal(row.actual)}`,
      row.target !== null ? `Target ${ctx.formatVal(row.target)}` : null,
      varianceStr ? `Variance ${varianceStr} (${statusDesc})` : null,
      row.bandLabel ? `Band: ${row.bandLabel}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const tooltipLines: Array<{ label: string; value?: string; color?: string; isHeader?: boolean }> = [
      { label: row.label, isHeader: true },
      { label: 'Actual', value: ctx.formatVal(row.actual), color: barColor },
    ];
    if (row.target !== null) {
      tooltipLines.push({ label: 'Target', value: ctx.formatVal(row.target), color: targetColor });
      tooltipLines.push({ label: statusDesc, value: varianceStr });
    }
    if (row.bandLabel) {
      tooltipLines.push({ label: 'Band', value: row.bandLabel });
    }

    hitOverlay.addEventListener('mousemove', (ev) => {
      if (!isSelected) {
        hitOverlay.setAttribute('stroke', 'var(--pd-text-muted, #64748b)');
      }
      ctx.showHtmlTooltip(ev.clientX, ev.clientY, tooltipLines);
    });
    hitOverlay.addEventListener('mouseleave', () => {
      hitOverlay.setAttribute('stroke', isSelected ? 'var(--pd-text, #0f172a)' : 'transparent');
      ctx.hideTooltip();
    });

    const onSingleSelect = ctx.options.onSelect
      ? () => {
          ctx.emitSelect({
            field: xField,
            value: row.label,
            seriesKey: yField,
            datum: row.datum,
          });
        }
      : undefined;
    const onDrillThrough = ctx.options.onDrillThrough
      ? () => {
          ctx.emitDrillThrough({
            field: xField,
            value: row.label,
            seriesKey: yField,
            datum: row.datum,
            chartType: 'bullet',
          });
        }
      : undefined;

    if (psCfg.enabled) {
      bindPointSelectionMark({
        el: hitOverlay,
        key: pointKey,
        isSelected,
        ariaLabel,
        ctx,
        markList,
        onSingleSelect,
        onDrillThrough,
      });
      markList.push(hitOverlay);
    } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(hitOverlay, ariaLabel, () => onSingleSelect?.(), onDrillThrough);
    }

    rowsGroup.appendChild(hitOverlay);
  });

  ctx.canvasEl.appendChild(svg);
}
