import {
  findHeatmapCell,
  interpolateCanvasHeatmapColor,
  sampleKeyboardPoints,
  type CanvasHitPoint,
} from './canvas-plot-math.js';
import {
  annotateAccessibleSvg,
  appendXAxisLabel,
  createSvgEl,
  toNumber,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export interface HybridPlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function createHybridCanvasScaffold(
  ctx: ChartRenderContext,
  width: number,
  height: number,
  plot: HybridPlotRect,
  titleText: string,
  descText: string
): {
  canvas2d: CanvasRenderingContext2D | null;
  svg: SVGSVGElement;
  g: SVGGElement;
  hoverGroup: SVGGElement;
  hitbox: SVGRectElement;
} {
  const wrap = document.createElement('div');
  wrap.style.cssText = `position:relative;width:${width}px;height:${height}px;`;

  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('data-pc-canvas-layer', 'true');
  canvas.setAttribute('data-pc-plot-x', String(plot.x));
  canvas.setAttribute('data-pc-plot-y', String(plot.y));
  canvas.setAttribute('data-pc-plot-w', String(plot.w));
  canvas.setAttribute('data-pc-plot-h', String(plot.h));
  canvas.width = Math.max(1, Math.round(plot.w * dpr));
  canvas.height = Math.max(1, Math.round(plot.h * dpr));
  canvas.style.cssText = `position:absolute;left:${plot.x}px;top:${plot.y}px;width:${plot.w}px;height:${plot.h}px;pointer-events:none;z-index:0;`;
  const canvas2d = canvas.getContext('2d');
  if (canvas2d) {
    canvas2d.scale(dpr, dpr);
  }

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'position:relative;z-index:1;display:block;',
  });
  annotateAccessibleSvg(svg, titleText, descText);

  const g = createSvgEl('g', { transform: `translate(${plot.x}, ${plot.y})` });
  const hoverGroup = createSvgEl('g', { 'data-pc-canvas-hover': 'true', 'pointer-events': 'none' });
  const hitbox = createSvgEl('rect', {
    x: 0,
    y: 0,
    width: plot.w,
    height: plot.h,
    fill: 'transparent',
    tabindex: '0',
    role: 'application',
    'aria-label': `${titleText} plot area. Use Left or Right Arrow keys to inspect sample points, Enter to select, Escape to clear.`,
    'data-pc-canvas-hitbox': 'true',
    style: 'cursor:crosshair;outline:none;',
  });

  g.append(hoverGroup, hitbox);
  svg.appendChild(g);
  wrap.append(canvas, svg);
  ctx.canvasEl.appendChild(wrap);

  return { canvas2d, svg, g, hoverGroup, hitbox };
}

export function renderCanvasHeatmap(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): { renderedCount: number } {
  const xField = ctx.options.xField ?? 'x';
  const yField = ctx.options.yField ?? 'y';
  const valueField = ctx.options.valueField ?? 'value';

  const xLabels: string[] = [];
  const xMap = new Map<string, number>();
  const yLabels: string[] = [];
  const yMap = new Map<string, number>();
  const grid = new Map<string, { value: number; row: ChartDatum }>();
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (const row of data) {
    const xv = String(row[xField] ?? '');
    const yv = String(row[yField] ?? '');
    const val = toNumber(row[valueField]);
    if (!xMap.has(xv)) {
      xMap.set(xv, xLabels.length);
      xLabels.push(xv);
    }
    if (!yMap.has(yv)) {
      yMap.set(yv, yLabels.length);
      yLabels.push(yv);
    }
    grid.set(`${xMap.get(xv)}:${yMap.get(yv)}`, { value: val, row });
    if (val < minVal) minVal = val;
    if (val > maxVal) maxVal = val;
  }

  if (!Number.isFinite(minVal)) minVal = 0;
  if (!Number.isFinite(maxVal) || maxVal <= minVal) maxVal = minVal + 1;

  const maxYChars = Math.max(3, ...yLabels.slice(0, 40).map((l) => l.length));
  const margin = { top: 18, right: 16, bottom: 34, left: Math.min(110, Math.max(48, maxYChars * 6.5 + 14)) };
  const plotW = Math.max(60, width - margin.left - margin.right);
  const plotH = Math.max(50, height - margin.top - margin.bottom);
  const xCount = Math.max(1, xLabels.length);
  const yCount = Math.max(1, yLabels.length);

  const { canvas2d, g, hoverGroup, hitbox } = createHybridCanvasScaffold(
    ctx,
    width,
    height,
    { x: margin.left, y: margin.top, w: plotW, h: plotH },
    'Heatmap chart',
    `${grid.size.toLocaleString()} heatmap cells rendered on high-density canvas layer.`
  );

  const cellW = plotW / xCount;
  const cellH = plotH / yCount;
  const span = maxVal - minVal || 1;
  const hitPoints: CanvasHitPoint[] = [];

  if (canvas2d) {
    for (let yi = 0; yi < yCount; yi++) {
      for (let xi = 0; xi < xCount; xi++) {
        const entry = grid.get(`${xi}:${yi}`);
        if (!entry) continue;
        canvas2d.fillStyle = interpolateCanvasHeatmapColor((entry.value - minVal) / span);
        canvas2d.fillRect(xi * cellW, yi * cellH, Math.max(1, Math.ceil(cellW)), Math.max(1, Math.ceil(cellH)));
      }
    }
  }

  const maxXTicks = Math.max(2, Math.floor(plotW / 54));
  const xStep = Math.max(1, Math.ceil(xCount / maxXTicks));
  for (let xi = 0; xi < xCount; xi += xStep) {
    appendXAxisLabel(g, xLabels[xi]!, xi * cellW + cellW / 2, plotH + 18, cellW * xStep);
  }
  const maxYTicks = Math.max(2, Math.floor(plotH / 18));
  const yStep = Math.max(1, Math.ceil(yCount / maxYTicks));
  for (let yi = 0; yi < yCount; yi += yStep) {
    const lbl = createSvgEl('text', {
      x: -8,
      y: yi * cellH + cellH / 2 + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10,
    });
    lbl.textContent = yLabels[yi]!.slice(0, 14);
    g.appendChild(lbl);
  }

  for (let yi = 0; yi < yCount; yi += yStep) {
    for (let xi = 0; xi < xCount; xi += xStep) {
      const entry = grid.get(`${xi}:${yi}`);
      if (!entry) continue;
      hitPoints.push({
        px: xi * cellW + cellW / 2,
        py: yi * cellH + cellH / 2,
        index: xi * yCount + yi,
        seriesIndex: 0,
        label: `${xLabels[xi]} / ${yLabels[yi]}`,
        color: '#2563eb',
        xValue: xLabels[xi],
        yValue: entry.value,
        row: entry.row,
        key: `${xi}:${yi}`,
      });
    }
  }

  const showCellHighlight = (xi: number, yi: number): void => {
    const entry = grid.get(`${xi}:${yi}`);
    hoverGroup.replaceChildren();
    if (!entry) {
      ctx.hideTooltip();
      return;
    }
    hoverGroup.appendChild(
      createSvgEl('rect', {
        x: xi * cellW,
        y: yi * cellH,
        width: Math.max(2, cellW),
        height: Math.max(2, cellH),
        fill: 'none',
        stroke: 'var(--pd-text, #0f172a)',
        'stroke-width': 2,
      })
    );
    const box = hitbox.getBoundingClientRect();
    ctx.showHtmlTooltip(box.left + xi * cellW + cellW / 2, box.top + yi * cellH, [
      { label: `${xLabels[xi]} / ${yLabels[yi]}`, value: ctx.formatVal(entry.value), color: '#2563eb' },
    ]);
  };

  hitbox.addEventListener('pointermove', (ev) => {
    const rect = hitbox.getBoundingClientRect();
    const cell = findHeatmapCell(ev.clientX - rect.left, ev.clientY - rect.top, plotW, plotH, xCount, yCount);
    if (!cell) {
      hoverGroup.replaceChildren();
      ctx.hideTooltip();
      return;
    }
    showCellHighlight(cell.xi, cell.yi);
  });
  hitbox.addEventListener('pointerleave', () => {
    hoverGroup.replaceChildren();
    ctx.hideTooltip();
  });
  hitbox.addEventListener('click', (ev) => {
    const rect = hitbox.getBoundingClientRect();
    const cell = findHeatmapCell(ev.clientX - rect.left, ev.clientY - rect.top, plotW, plotH, xCount, yCount);
    const entry = cell ? grid.get(`${cell.xi}:${cell.yi}`) : null;
    if (cell && entry) {
      ctx.emitSelect({ field: xField, value: xLabels[cell.xi], datum: entry.row });
    }
  });

  const kbSample = sampleKeyboardPoints(hitPoints, 24);
  let kbIdx = -1;
  hitbox.addEventListener('keydown', (ev) => {
    if (kbSample.length === 0) return;
    if (ev.key === 'Escape') {
      kbIdx = -1;
      hoverGroup.replaceChildren();
      ctx.hideTooltip();
      return;
    }
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') kbIdx = Math.min(kbSample.length - 1, kbIdx + 1);
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') kbIdx = Math.max(0, kbIdx <= 0 ? 0 : kbIdx - 1);
    else if (ev.key === 'Home') kbIdx = 0;
    else if (ev.key === 'End') kbIdx = kbSample.length - 1;
    else if (ev.key === 'Enter' && kbIdx >= 0) {
      const pt = kbSample[kbIdx]!;
      ctx.emitSelect({ field: xField, value: pt.xValue, datum: pt.row });
      return;
    } else return;

    ev.preventDefault();
    const pt = kbSample[kbIdx]!;
    const xi = Math.max(0, Math.min(xCount - 1, Math.floor(pt.px / cellW)));
    const yi = Math.max(0, Math.min(yCount - 1, Math.floor(pt.py / cellH)));
    showCellHighlight(xi, yi);
  });

  return { renderedCount: grid.size };
}
