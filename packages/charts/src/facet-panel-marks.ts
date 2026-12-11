import {
  renderFacetPanelIntervalLayer,
  renderFacetPanelLinesOrAreas,
  type FacetPanelDrawContext,
} from './facet-panel-lines.js';
import {
  appendErrorBarSvg,
  extractRowInterval,
  resolveIntervalStyle,
} from './intervals.js';
import {
  computeLinearRegression,
  formatTimeTick,
  parseNumericOrNull,
  parseTimestampOrNull,
} from './scales.js';
import {
  appendPlacedDataLabels,
  createMarkerSvgElement,
  layoutDataLabels,
  resolveSeriesStyle,
} from './series-style.js';
import {
  appendChartAnnotations,
  appendReferenceLine,
  appendXAxisLabel,
  createSvgEl,
} from './svg-helpers.js';
import type { ChartDatum, ChartSeries } from './types.js';

/** Draws scatter, stacked-bar, grouped-bar, or combo marks inside a facet panel. */
export function renderFacetPanelMarks(dc: FacetPanelDrawContext): void {
  const {
    ctx,
    panel,
    g,
    xField,
    xAxisType,
    seriesList,
    seriesColorMap,
    panelYScale,
    panelY2Scale,
    panelXScale,
    plotW,
    plotH,
    slotW,
    continuousGroupW,
    isScatter,
    isStacked,
    isNormalized,
    isCombo,
    panelCategories,
    rowByCategory,
    formatLeft,
    formatRight,
    getXForRow,
    makeTooltipText,
    bindMarkInteraction,
    isSelectedCat,
    isDimmedCat,
  } = dc;

  const renderBarSlot = (
    series: ChartSeries,
    cat: string,
    row: ChartDatum,
    val: number,
    rectX: number,
    rectY: number,
    barW: number,
    rectH: number,
    fmt: (v: number) => string
  ) => {
    const color = seriesColorMap.get(series.key)!;
    const baseOpacity = isDimmedCat(cat) ? 0.32 : resolveSeriesStyle(series).opacity;
    const bar = createSvgEl('rect', {
      x: rectX,
      y: rectY,
      width: barW,
      height: rectH,
      rx: 2,
      fill: color,
      opacity: baseOpacity,
      style: ctx.options.onSelect ? 'cursor:pointer;' : '',
    });
    bar.addEventListener('mousemove', (ev) => {
      bar.setAttribute('opacity', '1');
      ctx.showTooltip(ev, makeTooltipText(cat, series, val, row, fmt));
    });
    bar.addEventListener('mouseleave', () => {
      bar.setAttribute('opacity', String(baseOpacity));
      ctx.hideTooltip();
    });
    bindMarkInteraction(bar, cat, series, val, row, fmt);
    g.appendChild(bar);
  };

  if (isScatter) {
    const primarySeries = seriesList[0]!;
    const color = seriesColorMap.get(primarySeries.key)!;
    const style = resolveSeriesStyle(primarySeries);
    const mSize =
      typeof primarySeries.marker === 'object' &&
      primarySeries.marker !== null &&
      typeof primarySeries.marker.size === 'number'
        ? style.marker.size
        : 4.5;
    panel.rows.forEach((row) => {
      const xv = parseNumericOrNull(xField ? row[xField] : null);
      const yv = parseNumericOrNull(row[primarySeries.key]);
      if (xv === null || yv === null || !panelXScale) return;
      if (xv < panelXScale.domain[0] || xv > panelXScale.domain[1]) return;
      const cx = panelXScale.map(xv, 0, plotW);
      const iv = extractRowInterval(row, primarySeries.interval);
      if (iv) {
        const ivStyle = resolveIntervalStyle(primarySeries, ctx.options.type);
        if (ivStyle.style === 'errorBar' || ivStyle.style === 'both') {
          appendErrorBarSvg(
            g,
            {
              x: cx,
              yLower: panelYScale.map(iv.lower, plotH, 0),
              yUpper: panelYScale.map(iv.upper, plotH, 0),
            },
            {
              seriesKey: primarySeries.key,
              color: ivStyle.color ?? color,
              strokeWidth: ivStyle.strokeWidth,
              capWidth: ivStyle.capWidth,
              opacity: isDimmedCat(row[xField]) ? 0.32 : 0.9,
            }
          );
        }
      }
      const marker = createMarkerSvgElement({
        shape: style.marker.visible ? style.marker.shape : 'circle',
        cx,
        cy: panelYScale.map(yv, plotH, 0),
        size: isSelectedCat(row[xField]) ? mSize + 1.5 : mSize,
        color,
        hollow: style.marker.hollow,
        seriesKey: primarySeries.key,
        opacity: isDimmedCat(row[xField])
          ? 0.3
          : primarySeries.opacity !== undefined
            ? style.opacity
            : 0.85,
        interactive: Boolean(ctx.options.onSelect || ctx.options.onDrillThrough),
      });
      marker.addEventListener('mousemove', (ev) => {
        ctx.showTooltip(ev, makeTooltipText(row[xField], primarySeries, yv, row, formatLeft));
      });
      marker.addEventListener('mouseleave', () => ctx.hideTooltip());
      bindMarkInteraction(marker, row[xField], primarySeries, yv, row, formatLeft);
      g.appendChild(marker);
    });
    if (ctx.options.showTrendline && panel.rows.length >= 2 && panelXScale) {
      const pts: Array<[number, number]> = [];
      for (const r of panel.rows) {
        const xv = parseNumericOrNull(xField ? r[xField] : null);
        const yv = parseNumericOrNull(r[primarySeries.key]);
        if (xv !== null && yv !== null) pts.push([xv, yv]);
      }
      const reg = computeLinearRegression(pts);
      if (reg) {
        g.appendChild(
          createSvgEl('line', {
            x1: 0,
            x2: plotW,
            y1: panelYScale.map(reg.predict(panelXScale.domain[0]), plotH, 0),
            y2: panelYScale.map(reg.predict(panelXScale.domain[1]), plotH, 0),
            stroke: '#f59e0b',
            'stroke-width': 1.5,
            'stroke-dasharray': '5 3',
          })
        );
      }
    }
    return;
  }

  if (isStacked || ctx.options.type === 'bar' || isCombo) {
    const slots =
      xAxisType === 'category'
        ? panelCategories.map((cat) => ({ cat, row: rowByCategory.get(cat) }))
        : panel.rows.map((r, rIdx) => ({ cat: String(xField ? r[xField] : rIdx), row: r }));

    if (isStacked) {
      const groupPad = Math.min(14, slotW * 0.25);
      const barW = panelXScale ? continuousGroupW : Math.max(4, slotW - groupPad);
      slots.forEach(({ cat, row }, sIdx) => {
        if (!row) return;
        const rectX = panelXScale ? getXForRow(row, sIdx) - barW / 2 : sIdx * slotW + groupPad / 2;
        if (rectX + barW < 0 || rectX > plotW) return;
        let absTotal = 0;
        if (isNormalized) {
          for (const s of seriesList) {
            const v = parseNumericOrNull(row[s.key]);
            if (v !== null) absTotal += Math.abs(v);
          }
        }
        let posAcc = 0;
        let negAcc = 0;
        seriesList.forEach((series) => {
          const rawVal = parseNumericOrNull(row[series.key]);
          if (rawVal === null) return;
          const val = isNormalized ? (absTotal > 0 ? rawVal / absTotal : 0) : rawVal;
          const base = val >= 0 ? posAcc : negAcc;
          const top = base + val;
          if (val >= 0) posAcc = top;
          else negAcc = top;
          const yBase = panelYScale.map(base, plotH, 0);
          const yTop = panelYScale.map(top, plotH, 0);
          renderBarSlot(
            series,
            cat,
            row,
            val,
            rectX,
            Math.min(yBase, yTop),
            barW,
            Math.max(1, Math.abs(yBase - yTop)),
            formatLeft
          );
        });
      });
      return;
    }

    const barSeries = isCombo ? seriesList.filter((s) => (s.type ?? 'bar') === 'bar') : seriesList;
    const overlaySeries = isCombo
      ? seriesList.filter((s) => s.type === 'line' || s.type === 'area')
      : [];
    if (barSeries.length > 0) {
      const groupPad = Math.min(12, slotW * 0.22);
      const barGap = barSeries.length > 1 ? 2 : 0;
      const barW = panelXScale
        ? Math.max(3, (continuousGroupW - barGap * (barSeries.length - 1)) / barSeries.length)
        : Math.max(3, (slotW - groupPad - barGap * (barSeries.length - 1)) / barSeries.length);
      const totalGroupW = barSeries.length * barW + barGap * (barSeries.length - 1);
      const getBarCenterX = (row: ChartDatum, sIdx: number, bIdx: number) => {
        const rectX = panelXScale
          ? getXForRow(row, sIdx) - totalGroupW / 2 + bIdx * (barW + barGap)
          : sIdx * slotW + groupPad / 2 + bIdx * (barW + barGap);
        return rectX + barW / 2;
      };
      renderFacetPanelIntervalLayer(dc, barSeries, 'band', getBarCenterX);
      slots.forEach(({ cat, row }, sIdx) => {
        if (!row) return;
        const centerX = panelXScale ? getXForRow(row, sIdx) : 0;
        if (panelXScale && (centerX + totalGroupW / 2 < 0 || centerX - totalGroupW / 2 > plotW)) {
          return;
        }
        barSeries.forEach((series, bIdx) => {
          const val = parseNumericOrNull(row[series.key]);
          if (val === null) return;
          const axisScale = series.yAxis === 'right' && panelY2Scale ? panelY2Scale : panelYScale;
          const axisFmt = series.yAxis === 'right' && panelY2Scale ? formatRight : formatLeft;
          const axisZeroY = axisScale.map(
            Math.max(axisScale.domain[0], Math.min(axisScale.domain[1], 0)),
            plotH,
            0
          );
          const yVal = axisScale.map(val, plotH, 0);
          const rectX = panelXScale
            ? centerX - totalGroupW / 2 + bIdx * (barW + barGap)
            : sIdx * slotW + groupPad / 2 + bIdx * (barW + barGap);
          renderBarSlot(
            series,
            cat,
            row,
            val,
            rectX,
            Math.min(yVal, axisZeroY),
            barW,
            Math.max(1, Math.abs(axisZeroY - yVal)),
            axisFmt
          );
        });
      });
      renderFacetPanelIntervalLayer(dc, barSeries, 'errorBar', getBarCenterX);
    }
    if (overlaySeries.length > 0) renderFacetPanelLinesOrAreas(dc, overlaySeries, false);
    return;
  }

  renderFacetPanelLinesOrAreas(dc, seriesList, ctx.options.type === 'area');
}

/** Draws facet panel X-axis ticks, reference lines, annotations, data labels, and crosshair line. */
export function renderFacetPanelOverlays(
  dc: FacetPanelDrawContext,
  enableCrosshair: boolean,
  enableSharedTooltip: boolean
): SVGLineElement | null {
  const {
    ctx,
    panel,
    placement,
    g,
    xAxisType,
    panelYScale,
    panelY2Scale,
    panelXScale,
    xRangeStart,
    xRangeEnd,
    plotW,
    plotH,
    slotW,
    panelCategories,
    labelCandidates,
    avoidOverlapFlags,
    formatLeft,
    getXForCategory,
  } = dc;

  if (placement.showXAxis) {
    if (panelXScale) {
      const tz = ctx.options.xAxis?.timeZone ?? 'UTC';
      const step = Math.max(1, Math.ceil((panelXScale.ticks.length * 56) / plotW));
      panelXScale.ticks.forEach((tick, tIdx) => {
        if (tIdx % step !== 0 && tIdx !== panelXScale.ticks.length - 1) return;
        const x =
          panelXScale.domain[0] === panelXScale.domain[1]
            ? (xRangeStart + xRangeEnd) / 2
            : panelXScale.map(tick, xRangeStart, xRangeEnd);
        const text = ctx.options.xAxis?.format
          ? ctx.options.xAxis.format(tick)
          : xAxisType === 'time'
            ? formatTimeTick(tick, tz)
            : String(tick);
        appendXAxisLabel(g, text, x, plotH + 16, Math.max(44, plotW / panelXScale.ticks.length));
      });
    } else {
      const step = Math.max(1, Math.ceil(44 / Math.max(1, slotW)));
      panelCategories.forEach((cat, cIdx) => {
        if (cIdx % step !== 0) return;
        const x = getXForCategory(cat);
        if (x === null) return;
        const text = ctx.options.xAxis?.format ? ctx.options.xAxis.format(cat) : cat;
        appendXAxisLabel(g, text, x, plotH + 16, Math.max(38, slotW * step));
      });
    }
  }

  if (ctx.options.referenceLine && Number.isFinite(ctx.options.referenceLine.value)) {
    appendReferenceLine(
      g,
      ctx.options.referenceLine,
      panelYScale.map(ctx.options.referenceLine.value, plotH, 0),
      plotW,
      formatLeft
    );
  }

  if (ctx.options.annotations && ctx.options.annotations.length > 0) {
    appendChartAnnotations(g, ctx.options.annotations, {
      plotW,
      plotH,
      mapX: (val) => {
        if (panelXScale) {
          const num = xAxisType === 'time' ? parseTimestampOrNull(val) : parseNumericOrNull(val);
          if (num !== null) return panelXScale.map(num, xRangeStart, xRangeEnd);
        }
        return getXForCategory(String(val));
      },
      mapY: (v) => panelYScale.map(v, plotH, 0),
      mapY2: panelY2Scale ? (v) => panelY2Scale.map(v, plotH, 0) : undefined,
    });
  }

  if (labelCandidates.length > 0) {
    const avoidOverlap = !avoidOverlapFlags.every((flag) => !flag);
    const { placed } = layoutDataLabels(
      labelCandidates,
      {
        minX: -placement.marginLeft + 4,
        maxX: plotW + placement.marginRight - 4,
        minY: -placement.marginTop + 4,
        maxY: plotH + 4,
      },
      avoidOverlap
    );
    appendPlacedDataLabels(g, placed);
  }

  const crosshairLine =
    enableCrosshair || enableSharedTooltip
      ? createSvgEl('line', {
          x1: 0,
          x2: 0,
          y1: 0,
          y2: plotH,
          stroke: 'var(--pd-accent, #2563eb)',
          'stroke-width': 1,
          'stroke-dasharray': '3 3',
          'pointer-events': 'none',
          'data-pc-facet-crosshair': 'true',
          'data-facet-panel': panel.value,
          style: 'display:none;',
        })
      : null;
  if (crosshairLine) g.appendChild(crosshairLine);
  return crosshairLine;
}
