import {
  findNearestPoint,
  sampleKeyboardPoints,
  selectCanvasPointsInLasso,
  type CanvasHitPoint,
  type CanvasSpatialIndex,
} from './canvas-plot-math.js';
import { clampViewport, isFullViewport } from './exploration.js';
import {
  simplifyLassoPath,
  type Point2D,
  type ResolvedPointSelectionConfig,
} from './point-selection.js';
import { createSvgEl, type ChartRenderContext } from './svg-helpers.js';
import type { ChartDatum, ChartSeries } from './types.js';

export interface CanvasPlotInteractionOptions {
  ctx: ChartRenderContext;
  svg: SVGSVGElement;
  g: SVGGElement;
  hoverGroup: SVGGElement;
  hitbox: SVGRectElement;
  plotW: number;
  plotH: number;
  xField: string;
  rows: ChartDatum[];
  startIndex: number;
  seriesToDraw: ChartSeries[];
  hitPoints: CanvasHitPoint[];
  spatialIndex: CanvasSpatialIndex;
  pointSelection: ResolvedPointSelectionConfig;
  selectedKeys: ReadonlySet<string>;
}

function restoreHitboxFocus(canvasEl: HTMLElement): void {
  const next = canvasEl.querySelector<SVGElement>('[data-pc-canvas-hitbox="true"]');
  if (next && typeof next.focus === 'function') {
    next.focus();
  }
}

function findSliceIndexByPixelX(
  points: CanvasHitPoint[],
  targetX: number,
  startIndex: number,
  rowCount: number
): number {
  if (rowCount <= 1 || points.length === 0) return 0;
  let bestGlobalIdx = startIndex;
  let bestDist = Infinity;
  for (const pt of points) {
    const dist = Math.abs(pt.px - targetX);
    if (dist < bestDist) {
      bestDist = dist;
      bestGlobalIdx = pt.index;
    }
  }
  return Math.max(0, Math.min(rowCount - 1, bestGlobalIdx - startIndex));
}

export function attachCanvasPlotInteractions(opts: CanvasPlotInteractionOptions): void {
  const {
    ctx,
    svg,
    g,
    hoverGroup,
    hitbox,
    plotW,
    plotH,
    xField,
    rows,
    startIndex,
    seriesToDraw,
    hitPoints,
    spatialIndex,
    pointSelection,
    selectedKeys,
  } = opts;

  const enableZoom = Boolean(ctx.options.interactiveZoom);
  const enableBrush = Boolean(ctx.options.brushSelection);
  const allowLasso =
    pointSelection.enabled && (pointSelection.mode === 'lasso' || pointSelection.mode === 'both');

  const brushRect =
    enableBrush || enableZoom
      ? createSvgEl('rect', {
          x: 0,
          y: 0,
          width: 0,
          height: plotH,
          fill: 'rgba(37, 99, 235, 0.16)',
          stroke: 'var(--pd-accent, #2563eb)',
          'stroke-width': 1,
          'pointer-events': 'none',
          'data-pc-brush': 'true',
          style: 'display:none;',
        })
      : null;
  if (brushRect) g.insertBefore(brushRect, hitbox);

  const lassoPoly = allowLasso
    ? createSvgEl('polygon', {
        points: '',
        fill: 'rgba(37, 99, 235, 0.14)',
        stroke: 'var(--pd-accent, #2563eb)',
        'stroke-width': 1.5,
        'stroke-dasharray': '4 3',
        'pointer-events': 'none',
        'data-pc-lasso': 'true',
        style: 'display:none;',
      })
    : null;
  if (lassoPoly) g.insertBefore(lassoPoly, hitbox);
  if (allowLasso || enableBrush || enableZoom) {
    svg.style.userSelect = 'none';
  }

  let isDragging = false;
  let suppressNextClick = false;

  const highlightPoint = (pt: CanvasHitPoint | null): void => {
    hoverGroup.replaceChildren();
    if (!pt) {
      ctx.hideTooltip();
      return;
    }
    hoverGroup.appendChild(
      createSvgEl('circle', {
        cx: pt.px,
        cy: pt.py,
        r: 5.5,
        fill: pt.color,
        stroke: 'var(--pd-surface, #ffffff)',
        'stroke-width': 2,
      })
    );
    const box = hitbox.getBoundingClientRect();
    ctx.showHtmlTooltip(box.left + pt.px, box.top + pt.py, [
      { label: pt.label, value: ctx.formatVal(pt.yValue), color: pt.color },
    ]);
  };

  hitbox.addEventListener('pointermove', (ev) => {
    if (isDragging) return;
    const rect = hitbox.getBoundingClientRect();
    highlightPoint(findNearestPoint(spatialIndex, ev.clientX - rect.left, ev.clientY - rect.top, 16));
  });
  hitbox.addEventListener('pointerleave', () => {
    if (!isDragging) highlightPoint(null);
  });

  if (enableZoom) {
    svg.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const rect = hitbox.getBoundingClientRect();
        const relX = Math.max(0, Math.min(plotW, ev.clientX - rect.left));
        const anchor = plotW > 0 ? relX / plotW : 0.5;
        if (ev.deltaY < 0) ctx.zoomIn(0.8, anchor);
        else if (ev.deltaY > 0) ctx.zoomOut(1.25, anchor);
      },
      { passive: false }
    );
  }

  if (allowLasso || enableBrush || enableZoom) {
    hitbox.addEventListener('pointerdown', (downEv) => {
      if (downEv.button !== 0) return;
      const rect = hitbox.getBoundingClientRect();
      const startX = Math.max(0, Math.min(plotW, downEv.clientX - rect.left));
      const startY = Math.max(0, Math.min(plotH, downEv.clientY - rect.top));
      const curVp = ctx.getViewport();

      let gesture: 'lasso' | 'brush' | 'pan' | null = null;
      if (enableBrush || (enableZoom && downEv.shiftKey)) {
        gesture = 'brush';
      } else if (allowLasso && (pointSelection.mode === 'lasso' || !enableZoom || isFullViewport(curVp))) {
        gesture = 'lasso';
      } else if (enableZoom && !isFullViewport(curVp)) {
        gesture = 'pan';
      }
      if (!gesture) return;

      isDragging = true;
      let dragged = false;
      const initialVp = { ...curVp };
      const rawPath: Point2D[] = [{ x: startX, y: startY }];

      const onMove = (moveEv: PointerEvent) => {
        const curX = Math.max(0, Math.min(plotW, moveEv.clientX - rect.left));
        const curY = Math.max(0, Math.min(plotH, moveEv.clientY - rect.top));
        const dx = curX - startX;
        const dy = curY - startY;
        if (!dragged && dx * dx + dy * dy < 36) return;
        dragged = true;

        if (gesture === 'lasso' && lassoPoly) {
          rawPath.push({ x: curX, y: curY });
          const simplified = simplifyLassoPath(rawPath, 3);
          lassoPoly.setAttribute('points', simplified.map((p) => `${p.x},${p.y}`).join(' '));
          lassoPoly.style.display = '';
        } else if (gesture === 'brush' && brushRect) {
          brushRect.setAttribute('x', String(Math.min(startX, curX)));
          brushRect.setAttribute('width', String(Math.abs(curX - startX)));
          brushRect.style.display = '';
        } else if (gesture === 'pan') {
          const span = initialVp.end - initialVp.start;
          const deltaFrac = ((startX - curX) / Math.max(1, plotW)) * span;
          let nextStart = initialVp.start + deltaFrac;
          if (nextStart < 0) nextStart = 0;
          if (nextStart + span > 1) nextStart = 1 - span;
          ctx.setViewport(clampViewport({ start: nextStart, end: nextStart + span }));
        }
      };

      const onUp = (upEv: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        isDragging = false;
        if (brushRect) brushRect.style.display = 'none';
        if (lassoPoly) {
          lassoPoly.style.display = 'none';
          lassoPoly.setAttribute('points', '');
        }
        if (!dragged) return;
        suppressNextClick = true;

        if (gesture === 'lasso') {
          const polygon = simplifyLassoPath(rawPath, 3);
          if (polygon.length >= 3) {
            const matchedKeys = selectCanvasPointsInLasso(hitPoints, polygon);
            ctx.applyPointSelection(
              { type: upEv.shiftKey ? 'add' : 'replace', keys: matchedKeys },
              'lasso'
            );
          }
          return;
        }

        if (gesture === 'brush') {
          const endX = Math.max(0, Math.min(plotW, upEv.clientX - rect.left));
          const leftPx = Math.min(startX, endX);
          const rightPx = Math.max(startX, endX);
          if (rightPx - leftPx < 6) return;

          if (enableBrush && rows.length > 0) {
            const rawLo = findSliceIndexByPixelX(hitPoints, leftPx, startIndex, rows.length);
            const rawHi = findSliceIndexByPixelX(hitPoints, rightPx, startIndex, rows.length);
            const lo = Math.min(rawLo, rawHi);
            const hi = Math.max(rawLo, rawHi);
            const slice = rows.slice(lo, hi + 1);
            ctx.emitRangeSelect({
              start: slice[0]?.[xField] ?? startIndex + lo,
              end: slice[slice.length - 1]?.[xField] ?? startIndex + hi,
              startIndex: startIndex + lo,
              endIndex: startIndex + hi,
              data: slice,
            });
          } else if (enableZoom) {
            const span = initialVp.end - initialVp.start;
            ctx.setViewport(
              clampViewport({
                start: initialVp.start + (leftPx / Math.max(1, plotW)) * span,
                end: initialVp.start + (rightPx / Math.max(1, plotW)) * span,
              })
            );
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  hitbox.addEventListener('click', (ev) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    const rect = hitbox.getBoundingClientRect();
    const hit = findNearestPoint(spatialIndex, ev.clientX - rect.left, ev.clientY - rect.top, 16);
    if (pointSelection.enabled) {
      if (hit) {
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey) {
          ctx.applyPointSelection({ type: 'toggle', keys: [hit.key] }, 'click');
        } else {
          ctx.applyPointSelection({ type: 'replace', keys: [hit.key] }, 'click');
          const series = seriesToDraw[hit.seriesIndex];
          ctx.emitSelect({ field: xField, value: hit.xValue, seriesKey: series?.key, datum: hit.row });
        }
      } else if (selectedKeys.size > 0) {
        ctx.applyPointSelection({ type: 'clear' }, 'clear');
      }
      return;
    }
    if (hit) {
      const series = seriesToDraw[hit.seriesIndex];
      ctx.emitSelect({ field: xField, value: hit.xValue, seriesKey: series?.key, datum: hit.row });
    }
  });

  const kbPoints = sampleKeyboardPoints(hitPoints, 28);
  let kbIndex = -1;
  hitbox.addEventListener('keydown', (ev) => {
    if (kbPoints.length === 0) return;
    if (ev.key === 'Escape') {
      kbIndex = -1;
      highlightPoint(null);
      if (pointSelection.enabled && selectedKeys.size > 0) {
        ev.preventDefault();
        ev.stopPropagation();
        ctx.applyPointSelection({ type: 'clear' }, 'keyboard');
        restoreHitboxFocus(ctx.canvasEl);
      }
      return;
    }
    if (ev.key === 'ArrowRight') kbIndex = Math.min(kbPoints.length - 1, kbIndex + 1);
    else if (ev.key === 'ArrowLeft') kbIndex = Math.max(0, kbIndex <= 0 ? 0 : kbIndex - 1);
    else if (ev.key === 'Home') kbIndex = 0;
    else if (ev.key === 'End') kbIndex = kbPoints.length - 1;
    else if (ev.key === 'Enter' && kbIndex >= 0) {
      const pt = kbPoints[kbIndex]!;
      const series = seriesToDraw[pt.seriesIndex];
      if (pointSelection.enabled) {
        ev.preventDefault();
        ev.stopPropagation();
        ctx.applyPointSelection({ type: 'replace', keys: [pt.key] }, 'keyboard');
        restoreHitboxFocus(ctx.canvasEl);
      }
      ctx.emitSelect({ field: xField, value: pt.xValue, seriesKey: series?.key, datum: pt.row });
      return;
    } else return;

    ev.preventDefault();
    ev.stopPropagation();
    highlightPoint(kbPoints[kbIndex]!);
  });
}
