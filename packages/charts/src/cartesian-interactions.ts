import type { CartesianSharedContext } from './cartesian-axes.js';
import { clampViewport, isFullViewport } from './exploration.js';
import { extractRowInterval } from './intervals.js';
import { parseNumericOrNull } from './scales.js';
import { createSvgEl } from './svg-helpers.js';

/** Wires crosshair, shared multi-series tooltip, wheel zoom, drag pan, and brush range selection. */
export function attachCartesianInteractions(shared: CartesianSharedContext): void {
  const {
    ctx,
    svg,
    g,
    plotW,
    plotH,
    margin,
    liveState,
    xField,
    fullSliceStartIndex,
    seriesList,
    seriesColorMap,
    y2Scale,
    isStackedBar,
    isStackedArea,
    isNormalizedArea,
    isCombo,
    formatLeft,
    formatRight,
    getRowX,
  } = shared;

  const enableCrosshair = Boolean(ctx.options.crosshair);
  const enableSharedTooltip = Boolean(ctx.options.sharedTooltip);
  const enableZoom = Boolean(ctx.options.interactiveZoom);
  const enableBrush = Boolean(ctx.options.brushSelection);

  if (!enableCrosshair && !enableSharedTooltip && !enableZoom && !enableBrush) return;

  const isBarLayout = isStackedBar || ctx.options.type === 'bar' || isCombo;
  const crosshairLine = enableCrosshair
    ? createSvgEl('line', {
        x1: 0,
        x2: 0,
        y1: 0,
        y2: plotH,
        stroke: 'var(--pd-accent, #2563eb)',
        'stroke-width': 1,
        'stroke-dasharray': '3 3',
        'pointer-events': 'none',
        'data-pc-crosshair': 'true',
        style: 'display:none;',
      })
    : null;
  if (crosshairLine) g.appendChild(crosshairLine);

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
  if (brushRect) g.appendChild(brushRect);

  const findNearestIndex = (relX: number): number => {
    const activeData = liveState.data;
    if (activeData.length <= 1) return 0;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < activeData.length; i++) {
      const rx = getRowX(activeData[i]!, i, isBarLayout);
      const dist = Math.abs(rx - relX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  if (enableCrosshair || enableSharedTooltip) {
    svg.addEventListener('pointermove', (ev) => {
      const rect = svg.getBoundingClientRect();
      const relX = ev.clientX - rect.left - margin.left;
      const relY = ev.clientY - rect.top - margin.top;
      if (relX < 0 || relX > plotW || relY < 0 || relY > plotH) {
        if (crosshairLine) crosshairLine.style.display = 'none';
        if (enableSharedTooltip) ctx.hideTooltip();
        return;
      }
      const activeData = liveState.data;
      const idx = findNearestIndex(relX);
      const row = activeData[idx];
      if (!row) return;
      const snapX = getRowX(row, idx, isBarLayout);
      if (crosshairLine) {
        crosshairLine.setAttribute('x1', String(snapX));
        crosshairLine.setAttribute('x2', String(snapX));
        crosshairLine.style.display = '';
      }
      if (enableSharedTooltip) {
        const category = xField ? row[xField] : idx;
        const lines: { label: string; value?: string; color?: string; isHeader?: boolean }[] = [
          { label: String(category), isHeader: true },
        ];
        const stackAbsTotal = isStackedArea
          ? seriesList.reduce((acc, s) => acc + Math.abs(parseNumericOrNull(row[s.key]) ?? 0), 0)
          : 0;
        const stackNetTotal = isStackedArea
          ? seriesList.reduce((acc, s) => acc + (parseNumericOrNull(row[s.key]) ?? 0), 0)
          : 0;
        for (const series of seriesList) {
          const val = parseNumericOrNull(row[series.key]);
          const axisFmt = series.yAxis === 'right' && y2Scale ? formatRight : formatLeft;
          const iv = extractRowInterval(row, series.interval);
          if (isStackedArea) {
            const numVal = val ?? 0;
            const pct = stackAbsTotal > 0 ? `${((numVal / stackAbsTotal) * 100).toFixed(1)}%` : '0%';
            lines.push({
              label: series.label ?? series.key,
              value: isNormalizedArea
                ? `${pct} (${ctx.formatVal(numVal)})`
                : `${ctx.formatVal(numVal)} (${pct})`,
              color: seriesColorMap.get(series.key),
            });
          } else if (val !== null || iv) {
            lines.push({
              label: series.label ?? series.key,
              value: val === null ? '-' : axisFmt(val),
              color: seriesColorMap.get(series.key),
            });
          }
          if (iv) {
            lines.push({
              label: series.interval?.label ?? `${series.label ?? series.key} range`,
              value: `${axisFmt(iv.lower)} to ${axisFmt(iv.upper)}`,
            });
          }
        }
        if (isStackedArea) {
          lines.push({
            label: 'Month Total',
            value: stackAbsTotal === 0 ? '0 (Zero-total month)' : ctx.formatVal(stackNetTotal),
          });
        }
        ctx.showHtmlTooltip(ev.clientX, ev.clientY, lines);
      }
    });

    svg.addEventListener('pointerleave', () => {
      if (crosshairLine) crosshairLine.style.display = 'none';
      if (enableSharedTooltip) ctx.hideTooltip();
    });
  }

  if (enableZoom) {
    svg.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const rect = svg.getBoundingClientRect();
        const relX = Math.max(0, Math.min(plotW, ev.clientX - rect.left - margin.left));
        const anchor = plotW > 0 ? relX / plotW : 0.5;
        if (ev.deltaY < 0) {
          ctx.zoomIn(0.8, anchor);
        } else if (ev.deltaY > 0) {
          ctx.zoomOut(1.25, anchor);
        }
      },
      { passive: false }
    );
  }

  if (enableBrush || enableZoom) {
    svg.addEventListener('pointerdown', (downEv) => {
      if (downEv.button !== 0) return;
      const rect = svg.getBoundingClientRect();
      const startRelX = downEv.clientX - rect.left - margin.left;
      const startRelY = downEv.clientY - rect.top - margin.top;
      if (startRelX < 0 || startRelX > plotW || startRelY < 0 || startRelY > plotH) return;

      const curVp = ctx.getViewport();
      const isBrushDrag = enableBrush || downEv.shiftKey;
      const isPanDrag = !isBrushDrag && enableZoom && !isFullViewport(curVp);
      if (!isBrushDrag && !isPanDrag) return;

      let dragged = false;
      const initialVp = { ...curVp };

      const onMove = (moveEv: PointerEvent) => {
        const curRelX = Math.max(0, Math.min(plotW, moveEv.clientX - rect.left - margin.left));
        if (!dragged && Math.abs(curRelX - startRelX) < 5) return;
        dragged = true;

        if (isBrushDrag && brushRect) {
          const left = Math.min(startRelX, curRelX);
          const w = Math.abs(curRelX - startRelX);
          brushRect.setAttribute('x', String(left));
          brushRect.setAttribute('width', String(w));
          brushRect.style.display = '';
        } else if (isPanDrag) {
          const deltaFrac =
            ((startRelX - curRelX) / Math.max(1, plotW)) * (initialVp.end - initialVp.start);
          const span = initialVp.end - initialVp.start;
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
        if (brushRect) brushRect.style.display = 'none';

        if (!dragged || !isBrushDrag) return;
        const endRelX = Math.max(0, Math.min(plotW, upEv.clientX - rect.left - margin.left));
        const leftPx = Math.min(startRelX, endRelX);
        const rightPx = Math.max(startRelX, endRelX);
        if (rightPx - leftPx < 6) return;

        const startIdx = findNearestIndex(leftPx);
        const endIdx = findNearestIndex(rightPx);
        const lo = Math.min(startIdx, endIdx);
        const hi = Math.max(startIdx, endIdx);
        const activeData = liveState.data;
        const selectedSlice = activeData.slice(lo, hi + 1);
        const startCat = xField ? selectedSlice[0]?.[xField] : fullSliceStartIndex + lo;
        const endCat = xField
          ? selectedSlice[selectedSlice.length - 1]?.[xField]
          : fullSliceStartIndex + hi;

        if (enableBrush) {
          ctx.emitRangeSelect({
            start: startCat,
            end: endCat,
            startIndex: fullSliceStartIndex + lo,
            endIndex: fullSliceStartIndex + hi,
            data: selectedSlice,
          });
        }
        if (enableZoom && !enableBrush) {
          const span = initialVp.end - initialVp.start;
          const nextStart = initialVp.start + (leftPx / Math.max(1, plotW)) * span;
          const nextEnd = initialVp.start + (rightPx / Math.max(1, plotW)) * span;
          ctx.setViewport(clampViewport({ start: nextStart, end: nextEnd }));
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }
}
