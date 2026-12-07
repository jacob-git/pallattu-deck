import { computeLinearScale, parseNumericOrNull } from './scales.js';
import { resolveDatumPointKey, resolvePointSelectionConfig } from './point-selection.js';
import { bindPointSelectionMark, bindScatterLassoOverlay } from './point-selection-ui.js';
import {
  computeBoxPlotStats,
  computeHistogramBins,
  computeWaterfallSteps,
} from './stats.js';
import {
  annotateAccessibleSvg,
  appendXAxisLabel,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export function renderHistogramChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const field = ctx.options.yField ?? ctx.options.xField ?? '';
  const values = data
    .map((r) => parseNumericOrNull(r[field]))
    .filter((v): v is number => v !== null);
  const bins = computeHistogramBins(values, ctx.options.bins);
  if (bins.length === 0) return;

  ctx.legendEl.style.display = 'none';
  const maxCount = Math.max(...bins.map((b) => b.count), 1);
  const yScale = computeLinearScale(0, maxCount, 4);
  const margin = { top: 14, right: 16, bottom: 32, left: 48 };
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
    ctx.options.caption ?? `Histogram of ${field}`,
    `${bins.length} bins across ${values.length} observations. Peak bin count ${maxCount}.`
  );
  const g = createSvgEl('g', { transform: `translate(${margin.left}, ${margin.top})` });
  svg.appendChild(g);

  for (const tick of yScale.ticks) {
    const y = yScale.map(tick, plotH, 0);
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
    const lbl = createSvgEl('text', {
      x: -8,
      y: y + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    lbl.textContent = String(Math.round(tick));
    g.appendChild(lbl);
  }

  const color = ctx.getPalette()[0]!;
  const binW = plotW / bins.length;
  const labelStep = Math.max(1, Math.ceil((bins.length * 64) / plotW));

  bins.forEach((bin, i) => {
    const y = yScale.map(bin.count, plotH, 0);
    const rectH = Math.max(1, plotH - y);
    const bar = createSvgEl('rect', {
      x: i * binW + 1,
      y,
      width: Math.max(2, binW - 2),
      height: rectH,
      rx: 2,
      fill: color,
      opacity: 0.88,
      'data-pc-histogram-bin': String(i),
    });
    bar.addEventListener('mousemove', (ev) => {
      bar.setAttribute('opacity', '1');
      ctx.showTooltip(ev, `${bin.label}: ${bin.count} items`);
    });
    bar.addEventListener('mouseleave', () => {
      bar.setAttribute('opacity', '0.88');
      ctx.hideTooltip();
    });
    if (ctx.options.onSelect) {
      bindSelectableSvg(bar, `Bin ${bin.label}: ${bin.count} items`, () => {
        ctx.emitSelect({
          field,
          value: bin.label,
          datum: { min: bin.min, max: bin.max, count: bin.count },
        });
      });
    }
    g.appendChild(bar);

    if (i % labelStep === 0) {
      appendXAxisLabel(g, bin.label, i * binW + binW / 2, plotH + 18, Math.max(54, binW * labelStep - 6));
    }
  });

  ctx.canvasEl.appendChild(svg);
}

export function renderBubbleChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const yField = ctx.options.yField ?? '';
  const sizeField = ctx.options.sizeField ?? yField;
  ctx.legendEl.style.display = 'none';

  const xs = data.map((r) => parseNumericOrNull(r[xField]) ?? 0);
  const ys = data.map((r) => parseNumericOrNull(r[yField]) ?? 0);
  const sizes = data.map((r) => Math.max(0, parseNumericOrNull(r[sizeField]) ?? 1));

  const xScale = computeLinearScale(Math.min(...xs), Math.max(...xs), 4);
  const yScale = computeLinearScale(Math.min(...ys), Math.max(...ys), 4);
  const maxSize = Math.max(...sizes, 1);

  const margin = { top: 18, right: 24, bottom: 32, left: 54 };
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
    ctx.options.caption ?? `Bubble chart (${xField} vs ${yField})`,
    `${data.length} bubbles sized by ${sizeField}.`
  );
  const g = createSvgEl('g', { transform: `translate(${margin.left}, ${margin.top})` });
  svg.appendChild(g);

  for (const tick of yScale.ticks) {
    const y = yScale.map(tick, plotH, 0);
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
    const lbl = createSvgEl('text', {
      x: -8,
      y: y + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    lbl.textContent = ctx.formatVal(tick);
    g.appendChild(lbl);
  }
  for (const tick of xScale.ticks) {
    const x = xScale.map(tick, 0, plotW);
    appendXAxisLabel(g, ctx.formatVal(tick), x, plotH + 18, 56);
  }

  const palette = ctx.getPalette();
  const psCfg = resolvePointSelectionConfig(ctx.options.pointSelection);
  const selectedKeys = ctx.getSelectedPointKeys();
  const hasPointSelection = psCfg.enabled && selectedKeys.size > 0;
  const plottedPoints: Array<{ key: string; x: number; y: number }> = [];
  const markList: SVGElement[] = [];

  data.forEach((row, idx) => {
    const xv = xs[idx]!;
    const yv = ys[idx]!;
    const sv = sizes[idx]!;
    const cx = xScale.map(xv, 0, plotW);
    const cy = yScale.map(yv, plotH, 0);
    const r = 5 + Math.sqrt(sv / maxSize) * 18;
    const color = palette[idx % palette.length]!;
    const pointKey = resolveDatumPointKey(row, idx, psCfg.keyField);
    const isPointSelected = psCfg.enabled && selectedKeys.has(pointKey);
    if (psCfg.enabled) {
      plottedPoints.push({ key: pointKey, x: cx, y: cy });
    }
    const baseOpacity = hasPointSelection ? (isPointSelected ? 0.96 : 0.22) : 0.72;

    if (isPointSelected) {
      g.appendChild(
        createSvgEl('circle', {
          cx,
          cy,
          r: r + 3,
          fill: 'none',
          stroke: 'var(--pd-text, #0f172a)',
          'stroke-width': 2,
          'pointer-events': 'none',
          'data-pc-selection-ring': 'true',
        })
      );
    }

    const bubble = createSvgEl('circle', {
      cx,
      cy,
      r,
      fill: color,
      opacity: baseOpacity,
      stroke: 'var(--pd-surface, #ffffff)',
      'stroke-width': 1.5,
      'data-pc-bubble': String(idx),
    });
    const tip = `${xField}: ${ctx.formatVal(xv)}, ${yField}: ${ctx.formatVal(yv)}, ${sizeField}: ${ctx.formatVal(sv)}`;
    bubble.addEventListener('mousemove', (ev) => {
      bubble.setAttribute('opacity', '0.96');
      ctx.showTooltip(ev, tip);
    });
    bubble.addEventListener('mouseleave', () => {
      bubble.setAttribute('opacity', String(baseOpacity));
      ctx.hideTooltip();
    });
    const onSingleSelect = ctx.options.onSelect
      ? () => ctx.emitSelect({ field: xField, value: row[xField], seriesKey: yField, datum: row })
      : undefined;
    const onDrillThrough = ctx.options.onDrillThrough
      ? () =>
          ctx.emitDrillThrough({
            field: xField,
            value: row[xField],
            seriesKey: yField,
            datum: row,
            chartType: 'bubble',
          })
      : undefined;
    if (psCfg.enabled) {
      bindPointSelectionMark({
        el: bubble,
        key: pointKey,
        isSelected: isPointSelected,
        ariaLabel: tip,
        ctx,
        markList,
        onSingleSelect,
        onDrillThrough,
      });
      markList.push(bubble);
    } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(
        bubble,
        tip,
        () => {
          onSingleSelect?.();
        },
        onDrillThrough
      );
    }
    g.appendChild(bubble);
  });

  if (psCfg.enabled) {
    bindScatterLassoOverlay({
      svg,
      plotGroup: g,
      marginLeft: margin.left,
      marginTop: margin.top,
      plotW,
      plotH,
      mode: psCfg.mode,
      points: plottedPoints,
      hasSelection: selectedKeys.size > 0,
      ctx,
    });
  }

  ctx.canvasEl.appendChild(svg);
}

export function renderHeatmapChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const yField = ctx.options.yField ?? '';
  const valueField = ctx.options.valueField ?? ctx.resolveSeries()[0]?.key ?? 'value';
  ctx.legendEl.style.display = 'none';

  const xCats = Array.from(new Set(data.map((r) => String(r[xField] ?? ''))));
  const yCats = Array.from(new Set(data.map((r) => String(r[yField] ?? ''))));
  if (xCats.length === 0 || yCats.length === 0) return;

  const vals = data
    .map((r) => parseNumericOrNull(r[valueField]))
    .filter((v): v is number => v !== null);
  const minVal = vals.length > 0 ? Math.min(...vals) : 0;
  const maxVal = vals.length > 0 ? Math.max(...vals) : 1;
  const span = maxVal - minVal || 1;

  const lookup = new Map<string, { val: number; row: ChartDatum }>();
  for (const row of data) {
    const v = parseNumericOrNull(row[valueField]);
    if (v === null) continue;
    lookup.set(`${String(row[xField] ?? '')}\0${String(row[yField] ?? '')}`, { val: v, row });
  }

  const maxYLabel = yCats.reduce((m, s) => Math.max(m, s.length), 3);
  const margin = {
    top: 12,
    right: 16,
    bottom: 30,
    left: Math.min(120, Math.max(48, Math.ceil(maxYLabel * 7.2) + 12)),
  };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);
  const cellW = plotW / xCats.length;
  const cellH = plotH / yCats.length;
  const baseColor = ctx.getPalette()[0] ?? '#2563eb';

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    ctx.options.caption ?? `Heatmap (${xField} by ${yField})`,
    `${xCats.length} columns by ${yCats.length} rows, values ${ctx.formatVal(minVal)} to ${ctx.formatVal(maxVal)}.`
  );
  const g = createSvgEl('g', { transform: `translate(${margin.left}, ${margin.top})` });
  svg.appendChild(g);

  yCats.forEach((yc, rIdx) => {
    const yLbl = createSvgEl('text', {
      x: -8,
      y: rIdx * cellH + cellH / 2 + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    yLbl.textContent = yc;
    g.appendChild(yLbl);

    xCats.forEach((xc, cIdx) => {
      const entry = lookup.get(`${xc}\0${yc}`);
      const norm = entry ? (entry.val - minVal) / span : 0;
      const opacity = entry ? Number((0.15 + norm * 0.85).toFixed(3)) : 0.05;
      const rect = createSvgEl('rect', {
        x: cIdx * cellW + 1,
        y: rIdx * cellH + 1,
        width: Math.max(2, cellW - 2),
        height: Math.max(2, cellH - 2),
        rx: 3,
        fill: baseColor,
        opacity,
        'data-pc-heatmap-cell': `${xc}:${yc}`,
      });
      if (entry) {
        const tip = `${xc} / ${yc}: ${ctx.formatVal(entry.val)}`;
        rect.addEventListener('mousemove', (ev) => ctx.showTooltip(ev, tip));
        rect.addEventListener('mouseleave', () => ctx.hideTooltip());
        if (ctx.options.onSelect) {
          bindSelectableSvg(rect, tip, () =>
            ctx.emitSelect({ field: xField, value: xc, seriesKey: yc, datum: entry.row })
          );
        }
      }
      g.appendChild(rect);
    });
  });

  xCats.forEach((xc, cIdx) => {
    appendXAxisLabel(g, xc, cIdx * cellW + cellW / 2, plotH + 18, cellW);
  });

  ctx.canvasEl.appendChild(svg);
}

export function renderWaterfallChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const yField = ctx.options.yField ?? ctx.resolveSeries()[0]?.key ?? '';
  const steps = computeWaterfallSteps(data, xField, yField, ctx.options.totalField);
  if (steps.length === 0) return;

  ctx.legendEl.style.display = 'none';
  const allVals = [0, ...steps.flatMap((s) => [s.start, s.end])];
  const yScale = computeLinearScale(Math.min(...allVals), Math.max(...allVals), 4);
  const maxTickLen = yScale.ticks.reduce((m, t) => Math.max(m, ctx.formatVal(t).length), 3);

  const margin = {
    top: 14,
    right: 16,
    bottom: 30,
    left: Math.max(54, Math.ceil(maxTickLen * 7.4) + 16),
  };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);
  const slotW = plotW / steps.length;
  const barW = Math.max(8, slotW * 0.64);

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    ctx.options.caption ?? `Waterfall chart (${yField})`,
    `${steps.length} cumulative steps ending at ${ctx.formatVal(steps[steps.length - 1]!.end)}.`
  );
  const g = createSvgEl('g', { transform: `translate(${margin.left}, ${margin.top})` });
  svg.appendChild(g);

  for (const tick of yScale.ticks) {
    const y = yScale.map(tick, plotH, 0);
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
    const lbl = createSvgEl('text', {
      x: -8,
      y: y + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    lbl.textContent = ctx.formatVal(tick);
    g.appendChild(lbl);
  }

  steps.forEach((step, i) => {
    const x = i * slotW + (slotW - barW) / 2;
    const yStart = yScale.map(step.start, plotH, 0);
    const yEnd = yScale.map(step.end, plotH, 0);
    const rectY = Math.min(yStart, yEnd);
    const rectH = Math.max(2, Math.abs(yEnd - yStart));
    const fill = step.isTotal
      ? '#2563eb'
      : step.delta >= 0
        ? '#10b981'
        : '#ef4444';

    const bar = createSvgEl('rect', {
      x,
      y: rectY,
      width: barW,
      height: rectH,
      rx: 3,
      fill,
      opacity: 0.92,
      'data-pc-waterfall-step': step.category,
    });
    const tip = step.isTotal
      ? `${step.category}: ${ctx.formatVal(step.end)} (Total)`
      : `${step.category}: ${step.delta >= 0 ? '+' : ''}${ctx.formatVal(step.delta)} (Total: ${ctx.formatVal(step.end)})`;
    bar.addEventListener('mousemove', (ev) => {
      bar.setAttribute('opacity', '1');
      ctx.showTooltip(ev, tip);
    });
    bar.addEventListener('mouseleave', () => {
      bar.setAttribute('opacity', '0.92');
      ctx.hideTooltip();
    });
    if (ctx.options.onSelect) {
      bindSelectableSvg(bar, tip, () =>
        ctx.emitSelect({ field: xField, value: step.category, seriesKey: yField, datum: step.row })
      );
    }
    g.appendChild(bar);

    // Connector line to next bar
    if (i < steps.length - 1) {
      const nextX = (i + 1) * slotW + (slotW - barW) / 2;
      g.appendChild(
        createSvgEl('line', {
          x1: x + barW,
          x2: nextX,
          y1: yEnd,
          y2: yEnd,
          stroke: 'var(--pd-text-muted, #94a3b8)',
          'stroke-width': 1,
          'stroke-dasharray': '3 2',
        })
      );
    }

    appendXAxisLabel(g, step.category, i * slotW + slotW / 2, plotH + 18, slotW);
  });

  ctx.canvasEl.appendChild(svg);
}

export function renderBoxPlotChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const yField = ctx.options.yField ?? ctx.resolveSeries()[0]?.key ?? '';
  const groups = computeBoxPlotStats(data, xField, yField);
  if (groups.length === 0) return;

  ctx.legendEl.style.display = 'none';
  const allVals = groups.flatMap((gr) => [gr.min, gr.max, ...gr.outliers]);
  const yScale = computeLinearScale(Math.min(...allVals), Math.max(...allVals), 4);

  const margin = { top: 14, right: 16, bottom: 30, left: 54 };
  const plotW = Math.max(40, width - margin.left - margin.right);
  const plotH = Math.max(40, height - margin.top - margin.bottom);
  const slotW = plotW / groups.length;
  const boxW = Math.max(12, Math.min(44, slotW * 0.48));
  const palette = ctx.getPalette();

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    ctx.options.caption ?? `Box plot (${yField} by ${xField})`,
    `${groups.length} groups showing quartiles, medians, whiskers, and outliers.`
  );
  const g = createSvgEl('g', { transform: `translate(${margin.left}, ${margin.top})` });
  svg.appendChild(g);

  for (const tick of yScale.ticks) {
    const y = yScale.map(tick, plotH, 0);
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
    const lbl = createSvgEl('text', {
      x: -8,
      y: y + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    lbl.textContent = ctx.formatVal(tick);
    g.appendChild(lbl);
  }

  groups.forEach((gr, i) => {
    const cx = i * slotW + slotW / 2;
    const color = palette[i % palette.length]!;
    const yMin = yScale.map(gr.min, plotH, 0);
    const yQ1 = yScale.map(gr.q1, plotH, 0);
    const yMed = yScale.map(gr.median, plotH, 0);
    const yQ3 = yScale.map(gr.q3, plotH, 0);
    const yMax = yScale.map(gr.max, plotH, 0);

    // Whisker stem + caps
    g.appendChild(
      createSvgEl('line', { x1: cx, x2: cx, y1: yMax, y2: yMin, stroke: color, 'stroke-width': 1.5 })
    );
    g.appendChild(
      createSvgEl('line', {
        x1: cx - boxW * 0.35,
        x2: cx + boxW * 0.35,
        y1: yMax,
        y2: yMax,
        stroke: color,
        'stroke-width': 1.5,
      })
    );
    g.appendChild(
      createSvgEl('line', {
        x1: cx - boxW * 0.35,
        x2: cx + boxW * 0.35,
        y1: yMin,
        y2: yMin,
        stroke: color,
        'stroke-width': 1.5,
      })
    );

    // IQR box
    const box = createSvgEl('rect', {
      x: cx - boxW / 2,
      y: Math.min(yQ3, yQ1),
      width: boxW,
      height: Math.max(2, Math.abs(yQ1 - yQ3)),
      rx: 2,
      fill: color,
      'fill-opacity': 0.25,
      stroke: color,
      'stroke-width': 1.75,
      'data-pc-boxplot-group': gr.category,
    });
    const tip = `${gr.category} (n=${gr.count}): min ${ctx.formatVal(gr.min)}, Q1 ${ctx.formatVal(gr.q1)}, median ${ctx.formatVal(gr.median)}, Q3 ${ctx.formatVal(gr.q3)}, max ${ctx.formatVal(gr.max)}`;
    box.addEventListener('mousemove', (ev) => ctx.showTooltip(ev, tip));
    box.addEventListener('mouseleave', () => ctx.hideTooltip());
    if (ctx.options.onSelect) {
      bindSelectableSvg(box, tip, () =>
        ctx.emitSelect({ field: xField, value: gr.category, seriesKey: yField, datum: gr as unknown as ChartDatum })
      );
    }
    g.appendChild(box);

    // Median line
    g.appendChild(
      createSvgEl('line', {
        x1: cx - boxW / 2,
        x2: cx + boxW / 2,
        y1: yMed,
        y2: yMed,
        stroke: color,
        'stroke-width': 2.5,
      })
    );

    // Outliers
    for (const out of gr.outliers) {
      g.appendChild(
        createSvgEl('circle', {
          cx,
          cy: yScale.map(out, plotH, 0),
          r: 3.5,
          fill: 'var(--pd-surface, #ffffff)',
          stroke: color,
          'stroke-width': 1.5,
          'data-pc-boxplot-outlier': gr.category,
        })
      );
    }

    appendXAxisLabel(g, gr.category, cx, plotH + 18, slotW);
  });

  ctx.canvasEl.appendChild(svg);
}
