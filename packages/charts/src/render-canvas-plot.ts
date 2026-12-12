import { attachCanvasPlotInteractions } from './canvas-interactions.js';
import { buildSpatialIndex, type CanvasHitPoint } from './canvas-plot-math.js';
import { resolveSeriesCurve, traceCanvasCurvePath, type CurvePoint } from './curves.js';
import {
  removeAnnotationById,
  resolveInteractiveAnnotationConfig,
} from './chart-annotations-interactive.js';
import { sliceDataByViewport } from './exploration.js';
import { resolveDatumPointKey, resolvePointSelectionConfig } from './point-selection.js';
import { createHybridCanvasScaffold, renderCanvasHeatmap } from './render-canvas-heatmap.js';
import { computeLinearScale, parseNumericOrNull } from './scales.js';
import { resolveSeriesStyle } from './series-style.js';
import {
  appendChartAnnotations,
  appendLegendItem,
  appendReferenceLine,
  appendXAxisLabel,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export function renderCanvasPlotChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): { renderedCount: number } {
  if (ctx.options.type === 'heatmap') {
    return renderCanvasHeatmap(ctx, data, width, height);
  }

  const isScatter = ctx.options.type === 'scatter';
  const allSeries = ctx.resolveSeries();
  const seriesColorMap = new Map<string, string>();
  allSeries.forEach((s, idx) => seriesColorMap.set(s.key, ctx.getSeriesColor(s, idx)));
  const hidden = ctx.getHiddenSeries();
  const visibleSeries = allSeries.filter((s) => !hidden.has(s.key));
  const seriesToDraw = visibleSeries.length > 0 ? visibleSeries : allSeries.slice(0, 1);

  const showLegend = ctx.options.showLegend ?? allSeries.length > 1;
  if (showLegend && allSeries.length > 0) {
    allSeries.forEach((s) => {
      const color = seriesColorMap.get(s.key) ?? '#2563eb';
      const st = resolveSeriesStyle(s);
      appendLegendItem(
        ctx.legendEl,
        s.label ?? s.key,
        color,
        {
          hidden: hidden.has(s.key),
          onToggle: () => {
            const next = new Set(ctx.getHiddenSeries());
            if (next.has(s.key)) next.delete(s.key);
            else if (next.size + 1 < allSeries.length) next.add(s.key);
            ctx.setHiddenSeries(next);
            ctx.rerender();
          },
        },
        { lineStyle: st.lineStyle, strokeDasharray: st.dasharray, marker: st.marker }
      );
    });
  }

  const viewport = ctx.getViewport();
  const sliced = sliceDataByViewport(data, viewport);
  const rows = sliced.data;
  const xField = ctx.options.xField ?? (isScatter ? 'x' : 'category');

  let yMin = Infinity;
  let yMax = -Infinity;
  let xMin = Infinity;
  let xMax = -Infinity;
  let xIsNumeric = isScatter;

  for (const row of rows) {
    if (isScatter) {
      const nx = parseNumericOrNull(row[xField]);
      if (nx !== null) {
        if (nx < xMin) xMin = nx;
        if (nx > xMax) xMax = nx;
      } else {
        xIsNumeric = false;
      }
    }
    for (const s of seriesToDraw) {
      const nv = parseNumericOrNull(row[s.key]);
      if (nv !== null) {
        if (nv < yMin) yMin = nv;
        if (nv > yMax) yMax = nv;
      }
    }
  }
  if (ctx.options.referenceLine) {
    if (ctx.options.referenceLine.value < yMin) yMin = ctx.options.referenceLine.value;
    if (ctx.options.referenceLine.value > yMax) yMax = ctx.options.referenceLine.value;
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0;
    yMax = 1;
  }

  const yScale = computeLinearScale(yMin, yMax, ctx.options.yAxis?.ticks ?? 5, {
    min: ctx.options.yAxis?.min ?? (isScatter ? yMin : undefined),
    max: ctx.options.yAxis?.max,
  });
  const xScale =
    xIsNumeric && Number.isFinite(xMin) && Number.isFinite(xMax)
      ? computeLinearScale(xMin, xMax, 5, {
          min: ctx.options.xAxis?.min ?? xMin,
          max: ctx.options.xAxis?.max,
        })
      : null;

  const maxYLabelLen = Math.max(3, ...yScale.ticks.map((t) => ctx.formatVal(t).length));
  const margin = {
    top: ctx.options.referenceLine ? 24 : 16,
    right: 18,
    bottom: ctx.options.xAxis?.title ? 46 : 32,
    left: Math.min(108, Math.max(44, Math.ceil(maxYLabelLen * 6.8 + 14))),
  };
  const plotW = Math.max(80, width - margin.left - margin.right);
  const plotH = Math.max(60, height - margin.top - margin.bottom);

  const mapY = (val: number): number => yScale.map(val, plotH, 0);
  const mapRowX = (row: ChartDatum, i: number): number => {
    if (xScale) {
      const nx = parseNumericOrNull(row[xField]) ?? xScale.domain[0];
      return xScale.map(nx, 0, plotW);
    }
    return rows.length <= 1 ? plotW / 2 : (i / (rows.length - 1)) * plotW;
  };

  const titleText = `${ctx.options.type} chart`;
  const descText = `${rows.length.toLocaleString()} points across ${seriesToDraw.length} series rendered on high-density canvas layer.`;
  const { canvas2d, svg, g, hoverGroup, hitbox } = createHybridCanvasScaffold(
    ctx,
    width,
    height,
    { x: margin.left, y: margin.top, w: plotW, h: plotH },
    titleText,
    descText
  );

  const showGrid = ctx.options.showGrid ?? true;
  for (const tick of yScale.ticks) {
    const ty = mapY(tick);
    if (showGrid) {
      g.insertBefore(
        createSvgEl('line', {
          x1: 0,
          x2: plotW,
          y1: ty,
          y2: ty,
          stroke: 'var(--pd-border, #e2e8f0)',
          'stroke-dasharray': '3 3',
        }),
        hoverGroup
      );
    }
    const lbl = createSvgEl('text', {
      x: -8,
      y: ty + 4,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
    });
    lbl.textContent = ctx.formatVal(tick);
    g.insertBefore(lbl, hoverGroup);
  }
  g.insertBefore(
    createSvgEl('line', { x1: 0, x2: plotW, y1: plotH, y2: plotH, stroke: 'var(--pd-border, #cbd5e1)' }),
    hoverGroup
  );

  if (xScale) {
    for (const xt of xScale.ticks) {
      appendXAxisLabel(g, ctx.formatVal(xt), xScale.map(xt, 0, plotW), plotH + 18, 60);
    }
  } else if (rows.length > 0) {
    const maxLabels = Math.max(2, Math.floor(plotW / 72));
    const step = Math.max(1, Math.ceil(rows.length / maxLabels));
    for (let i = 0; i < rows.length; i += step) {
      appendXAxisLabel(g, String(rows[i]![xField] ?? ''), mapRowX(rows[i]!, i), plotH + 18, 70);
    }
  }

  if (ctx.options.referenceLine) {
    appendReferenceLine(g, ctx.options.referenceLine, mapY(ctx.options.referenceLine.value), plotW, ctx.formatVal);
  }
  const annCfg = resolveInteractiveAnnotationConfig(
    ctx.options.interactiveAnnotations,
    Boolean(ctx.options.onSelect)
  );
  appendChartAnnotations(g, ctx.options.annotations, {
    plotW,
    plotH,
    mapX: (val) => {
      if (xScale && typeof val === 'number') return xScale.map(val, 0, plotW);
      const idx = rows.findIndex((r) => String(r[xField]) === String(val));
      return idx >= 0 ? mapRowX(rows[idx]!, idx) : null;
    },
    mapY,
    onRemove: annCfg.enabled
      ? (id) => ctx.emitAnnotationsChange?.(removeAnnotationById(ctx.options.annotations ?? [], id))
      : undefined,
  });

  const pointSelCfg = resolvePointSelectionConfig(ctx.options.pointSelection);
  const selectedKeys = ctx.getSelectedPointKeys();
  const hasSelection = pointSelCfg.enabled && selectedKeys.size > 0;
  const hitPoints: CanvasHitPoint[] = [];
  const selectedOverlayPts: CanvasHitPoint[] = [];
  const denseScatter = isScatter && rows.length * seriesToDraw.length > 20_000;

  if (canvas2d) {
    seriesToDraw.forEach((s, sIdx) => {
      const color = seriesColorMap.get(s.key) ?? '#2563eb';
      const st = resolveSeriesStyle(s);

      if (isScatter) {
        canvas2d.save();
        canvas2d.globalAlpha = hasSelection ? 0.24 : 1;
        canvas2d.fillStyle = color;
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i]!;
          const nv = parseNumericOrNull(row[s.key]);
          if (nv === null) continue;
          const px = mapRowX(row, i);
          const py = mapY(nv);
          const pointKey = resolveDatumPointKey(row, sliced.startIndex + i, pointSelCfg.keyField);
          if (denseScatter) {
            canvas2d.fillRect(px - 1.25, py - 1.25, 2.5, 2.5);
          } else {
            canvas2d.beginPath();
            canvas2d.arc(px, py, 3.5, 0, Math.PI * 2);
            canvas2d.fill();
          }
          const hp: CanvasHitPoint = {
            px,
            py,
            index: sliced.startIndex + i,
            seriesIndex: sIdx,
            label: `${String(row[xField] ?? i)} (${s.label ?? s.key})`,
            color,
            xValue: row[xField],
            yValue: nv,
            row,
            key: pointKey,
          };
          hitPoints.push(hp);
          if (hasSelection && selectedKeys.has(pointKey)) {
            selectedOverlayPts.push(hp);
          }
        }
        canvas2d.restore();
        return;
      }

      const linePts: Array<{ px: number; py: number }> = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        const nv = parseNumericOrNull(row[s.key]);
        if (nv === null) continue;
        const px = mapRowX(row, i);
        const py = mapY(nv);
        const pointKey = resolveDatumPointKey(row, sliced.startIndex + i, pointSelCfg.keyField);
        linePts.push({ px, py });
        const hp: CanvasHitPoint = {
          px,
          py,
          index: sliced.startIndex + i,
          seriesIndex: sIdx,
          label: `${String(row[xField] ?? i)} (${s.label ?? s.key})`,
          color,
          xValue: row[xField],
          yValue: nv,
          row,
          key: pointKey,
        };
        hitPoints.push(hp);
        if (hasSelection && selectedKeys.has(pointKey)) {
          selectedOverlayPts.push(hp);
        }
      }
      if (linePts.length === 0) return;

      const curve = resolveSeriesCurve(s.curve, ctx.options.curve);
      const curvePts: CurvePoint[] = linePts.map((p) => ({ x: p.px, y: p.py }));

      if (ctx.options.type === 'area' && linePts.length > 1) {
        canvas2d.save();
        canvas2d.globalAlpha = (s.areaOpacity ?? 0.22) * (hasSelection ? 0.5 : 1);
        canvas2d.fillStyle = color;
        canvas2d.beginPath();
        canvas2d.moveTo(linePts[0]!.px, plotH);
        traceCanvasCurvePath(canvas2d, curvePts, curve, false);
        canvas2d.lineTo(linePts[linePts.length - 1]!.px, plotH);
        canvas2d.closePath();
        canvas2d.fill();
        canvas2d.restore();
      }

      canvas2d.save();
      canvas2d.globalAlpha = hasSelection ? 0.35 : 1;
      canvas2d.strokeStyle = color;
      canvas2d.lineWidth = st.strokeWidth || 1.75;
      canvas2d.lineJoin = 'round';
      canvas2d.beginPath();
      traceCanvasCurvePath(canvas2d, curvePts, curve, true);
      canvas2d.stroke();
      canvas2d.restore();
    });

    if (selectedOverlayPts.length > 0) {
      canvas2d.save();
      canvas2d.globalAlpha = 1;
      const drawStroke = selectedOverlayPts.length <= 2500;
      canvas2d.strokeStyle = '#ffffff';
      canvas2d.lineWidth = 1.25;
      for (const pt of selectedOverlayPts) {
        canvas2d.fillStyle = pt.color;
        canvas2d.beginPath();
        canvas2d.arc(pt.px, pt.py, denseScatter ? 3 : 4.2, 0, Math.PI * 2);
        canvas2d.fill();
        if (drawStroke) canvas2d.stroke();
      }
      canvas2d.restore();
    }
  }

  const spatialIndex = buildSpatialIndex(hitPoints, plotW, plotH, 24);
  attachCanvasPlotInteractions({
    ctx,
    svg,
    g,
    hoverGroup,
    hitbox,
    plotW,
    plotH,
    xField,
    rows,
    startIndex: sliced.startIndex,
    seriesToDraw,
    hitPoints,
    spatialIndex,
    pointSelection: pointSelCfg,
    selectedKeys,
    yDomain: yScale.domain,
  });

  return { renderedCount: rows.length };
}
