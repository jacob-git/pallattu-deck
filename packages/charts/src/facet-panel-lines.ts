import type { FacetPanelData, FacetPanelPlacement } from './facets.js';
import {
  buildCurveAreaPath,
  buildCurveLinePath,
  resolveSeriesCurve,
  type CurvePoint,
} from './curves.js';
import {
  appendErrorBarSvg,
  appendIntervalBandSvg,
  extractRowInterval,
  resolveIntervalStyle,
  segmentIntervalPoints,
  type RowInterval,
} from './intervals.js';
import { parseNumericOrNull, parseTimestampOrNull, type LinearScale } from './scales.js';
import {
  createMarkerSvgElement,
  formatDataLabelText,
  resolveDataLabelConfig,
  resolveSeriesStyle,
  resizeMarkerSvgElement,
  selectLabeledPointIndices,
  type DataLabelCandidate,
} from './series-style.js';
import { createSvgEl, type ChartRenderContext } from './svg-helpers.js';
import type { ChartDatum, ChartSeries } from './types.js';

export interface FacetPanelDrawContext {
  ctx: ChartRenderContext;
  panel: FacetPanelData;
  placement: FacetPanelPlacement;
  g: SVGGElement;
  xField: string;
  xAxisType: 'category' | 'linear' | 'time' | 'log';
  seriesList: ChartSeries[];
  seriesColorMap: Map<string, string>;
  panelYScale: LinearScale;
  panelY2Scale: LinearScale | null;
  panelXScale: LinearScale | null;
  xRangeStart: number;
  xRangeEnd: number;
  plotW: number;
  plotH: number;
  slotW: number;
  continuousGroupW: number;
  isScatter: boolean;
  isStacked: boolean;
  isNormalized: boolean;
  isCombo: boolean;
  activeSelectedCategory: unknown;
  panelCategories: string[];
  rowByCategory: Map<string, ChartDatum>;
  labelCandidates: DataLabelCandidate[];
  avoidOverlapFlags: boolean[];
  formatLeft: (v: number) => string;
  formatRight: (v: number) => string;
  getXForCategory: (cat: string) => number | null;
  getXForRow: (row: ChartDatum, rIdx: number) => number;
  makeTooltipText: (
    cat: unknown,
    series: ChartSeries,
    val: number,
    row: ChartDatum,
    fmt: (v: number) => string
  ) => string;
  bindMarkInteraction: (
    el: SVGElement,
    category: unknown,
    series: ChartSeries,
    val: number,
    row: ChartDatum,
    formatter: (v: number) => string
  ) => void;
  isSelectedCat: (cat: unknown) => boolean;
  isDimmedCat: (cat: unknown) => boolean;
}

/** Draws interval bands or error bars inside a single facet panel. */
export function renderFacetPanelIntervalLayer(
  dc: FacetPanelDrawContext,
  targetSeries: ChartSeries[],
  mode: 'band' | 'errorBar',
  getBarX?: (row: ChartDatum, sIdx: number, bIdx: number) => number
): void {
  const {
    ctx,
    panel,
    g,
    xField,
    xAxisType,
    seriesColorMap,
    panelYScale,
    panelY2Scale,
    panelXScale,
    plotW,
    plotH,
    isScatter,
    panelCategories,
    rowByCategory,
    getXForCategory,
    getXForRow,
    isDimmedCat,
  } = dc;

  targetSeries.forEach((series, bIdx) => {
    if (!series.interval) return;
    const ivStyle = resolveIntervalStyle(series, ctx.options.type);
    if (mode === 'band' && ivStyle.style !== 'band' && ivStyle.style !== 'both') return;
    if (mode === 'errorBar' && ivStyle.style !== 'errorBar' && ivStyle.style !== 'both') return;

    const color = ivStyle.color ?? seriesColorMap.get(series.key)!;
    const axisScale = series.yAxis === 'right' && panelY2Scale ? panelY2Scale : panelYScale;
    const pts: Array<{
      x: number;
      yLower: number;
      yUpper: number;
      interval: RowInterval | null;
      cat: unknown;
    }> = [];

    if (xAxisType === 'category' && !isScatter) {
      panelCategories.forEach((cat, cIdx) => {
        const row = rowByCategory.get(cat);
        const iv = row ? extractRowInterval(row, series.interval) : null;
        if (!row || !iv) {
          pts.push({ x: 0, yLower: 0, yUpper: 0, interval: null, cat });
          return;
        }
        const x = getBarX ? getBarX(row, cIdx, bIdx) : getXForCategory(cat)!;
        pts.push({
          x,
          yLower: axisScale.map(iv.lower, plotH, 0),
          yUpper: axisScale.map(iv.upper, plotH, 0),
          interval: iv,
          cat,
        });
      });
    } else {
      panel.rows.forEach((row, rIdx) => {
        const rawX = xField ? row[xField] : rIdx;
        const numX = xAxisType === 'time' ? parseTimestampOrNull(rawX) : parseNumericOrNull(rawX);
        const iv = extractRowInterval(row, series.interval);
        if (
          !iv ||
          (panelXScale &&
            numX !== null &&
            (numX < panelXScale.domain[0] || numX > panelXScale.domain[1]))
        ) {
          pts.push({ x: 0, yLower: 0, yUpper: 0, interval: null, cat: rawX });
          return;
        }
        const x = getBarX ? getBarX(row, rIdx, bIdx) : getXForRow(row, rIdx);
        pts.push({
          x,
          yLower: axisScale.map(iv.lower, plotH, 0),
          yUpper: axisScale.map(iv.upper, plotH, 0),
          interval: iv,
          cat: rawX,
        });
      });
    }

    if (mode === 'band') {
      for (const seg of segmentIntervalPoints(pts, ivStyle.connectNulls)) {
        appendIntervalBandSvg(g, seg, {
          seriesKey: series.key,
          color,
          opacity: ivStyle.opacity,
          strokeWidth: ivStyle.strokeWidth,
        });
      }
    } else {
      for (const pt of pts) {
        if (!pt.interval) continue;
        if (panelXScale && (pt.x < 0 || pt.x > plotW)) continue;
        appendErrorBarSvg(g, pt, {
          seriesKey: series.key,
          color,
          strokeWidth: ivStyle.strokeWidth,
          capWidth: ivStyle.capWidth,
          opacity: isDimmedCat(pt.cat) ? 0.32 : 0.92,
        });
      }
    }
  });
}

/** Draws line or area series inside a single facet panel. */
export function renderFacetPanelLinesOrAreas(
  dc: FacetPanelDrawContext,
  targetSeries: ChartSeries[],
  forceArea: boolean
): void {
  const {
    ctx,
    panel,
    g,
    xField,
    xAxisType,
    seriesColorMap,
    panelYScale,
    panelY2Scale,
    panelXScale,
    plotH,
    isScatter,
    activeSelectedCategory,
    panelCategories,
    rowByCategory,
    labelCandidates,
    avoidOverlapFlags,
    formatLeft,
    formatRight,
    getXForCategory,
    getXForRow,
    makeTooltipText,
    bindMarkInteraction,
    isSelectedCat,
    isDimmedCat,
  } = dc;

  renderFacetPanelIntervalLayer(dc, targetSeries, 'band');
  targetSeries.forEach((series) => {
    const color = seriesColorMap.get(series.key)!;
    const axisScale = series.yAxis === 'right' && panelY2Scale ? panelY2Scale : panelYScale;
    const axisFmt = series.yAxis === 'right' && panelY2Scale ? formatRight : formatLeft;
    const axisZeroY = axisScale.map(
      Math.max(axisScale.domain[0], Math.min(axisScale.domain[1], 0)),
      plotH,
      0
    );
    const isArea = forceArea || series.type === 'area';
    const style = resolveSeriesStyle(series);
    const curve = resolveSeriesCurve(series.curve, ctx.options.curve);
    const labelCfg = resolveDataLabelConfig(series.dataLabels, ctx.options.dataLabels);
    if (labelCfg) avoidOverlapFlags.push(labelCfg.avoidOverlap);

    type SegPt = [number, number, ChartDatum, unknown, number, number];
    const segments: SegPt[][] = [];
    let curSeg: SegPt[] = [];
    const validPoints: Array<{
      index: number;
      category: unknown;
      value: number;
      row: ChartDatum;
      x: number;
      y: number;
    }> = [];

    const pushOrBreak = (
      row: ChartDatum | undefined,
      cat: unknown,
      idx: number,
      xPos: number
    ) => {
      const val = row ? parseNumericOrNull(row[series.key]) : null;
      if (!row || val === null) {
        if (!series.connectNulls && curSeg.length > 0) {
          segments.push(curSeg);
          curSeg = [];
        }
        return;
      }
      const yPos = axisScale.map(val, plotH, 0);
      curSeg.push([xPos, yPos, row, cat, val, idx]);
      validPoints.push({ index: idx, category: cat, value: val, row, x: xPos, y: yPos });
    };

    if (xAxisType === 'category' && !isScatter) {
      panelCategories.forEach((cat, cIdx) => {
        pushOrBreak(rowByCategory.get(cat), cat, cIdx, getXForCategory(cat)!);
      });
    } else {
      panel.rows.forEach((row, rIdx) => {
        const rawX = xField ? row[xField] : rIdx;
        const numX = xAxisType === 'time' ? parseTimestampOrNull(rawX) : parseNumericOrNull(rawX);
        if (
          panelXScale &&
          numX !== null &&
          (numX < panelXScale.domain[0] || numX > panelXScale.domain[1])
        ) {
          pushOrBreak(undefined, rawX, rIdx, 0);
          return;
        }
        pushOrBreak(row, xField ? row[xField] : rIdx, rIdx, getXForRow(row, rIdx));
      });
    }
    if (curSeg.length > 0) segments.push(curSeg);

    for (const seg of segments) {
      const segPts: CurvePoint[] = seg.map(([x, y]) => ({ x, y }));
      if (isArea && seg.length > 1) {
        const d = buildCurveAreaPath(segPts, axisZeroY, curve);
        g.appendChild(
          createSvgEl('path', {
            d,
            fill: color,
            opacity: style.areaOpacity,
            'data-curve': curve,
            'data-series-key': series.key,
          })
        );
      }
      if (seg.length > 1) {
        if (curve === 'linear') {
          const attrs: Record<string, string | number> = {
            points: seg.map(([x, y]) => `${x},${y}`).join(' '),
            fill: 'none',
            stroke: color,
            'stroke-width': style.strokeWidth,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
            'data-line-style': style.lineStyle,
            'data-series-key': series.key,
          };
          if (style.dasharray) attrs['stroke-dasharray'] = style.dasharray;
          if (series.opacity !== undefined) attrs.opacity = style.opacity;
          g.appendChild(createSvgEl('polyline', attrs));
        } else {
          const attrs: Record<string, string | number> = {
            d: buildCurveLinePath(segPts, curve),
            fill: 'none',
            stroke: color,
            'stroke-width': style.strokeWidth,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
            'data-curve': curve,
            'data-line-style': style.lineStyle,
            'data-series-key': series.key,
          };
          if (style.dasharray) attrs['stroke-dasharray'] = style.dasharray;
          if (series.opacity !== undefined) attrs.opacity = style.opacity;
          g.appendChild(createSvgEl('path', attrs));
        }
      }

      if (validPoints.length <= 120) {
        for (const [x, y, row, cat, val] of seg) {
          const markerOpacity = isDimmedCat(cat) ? 0.3 : series.opacity;
          if (style.marker.visible) {
            const mSize = isSelectedCat(cat) ? style.marker.size + 1.5 : style.marker.size;
            const markerEl = createMarkerSvgElement({
              shape: style.marker.shape,
              cx: x,
              cy: y,
              size: mSize,
              color,
              hollow: style.marker.hollow,
              seriesKey: series.key,
              opacity: markerOpacity,
              interactive: Boolean(ctx.options.onSelect || ctx.options.onDrillThrough),
            });
            markerEl.addEventListener('mousemove', (ev) => {
              resizeMarkerSvgElement(markerEl, style.marker.shape, x, y, style.marker.size + 1.5);
              ctx.showTooltip(ev, makeTooltipText(cat, series, val, row, axisFmt));
            });
            markerEl.addEventListener('mouseleave', () => {
              resizeMarkerSvgElement(markerEl, style.marker.shape, x, y, mSize);
              ctx.hideTooltip();
            });
            bindMarkInteraction(markerEl, cat, series, val, row, axisFmt);
            g.appendChild(markerEl);
          } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
            const hit = createSvgEl('circle', {
              cx: x,
              cy: y,
              r: 5,
              fill: 'transparent',
              'data-pc-hit-target': 'true',
              'data-series-key': series.key,
              style: 'cursor:pointer;',
            });
            hit.addEventListener('mousemove', (ev) => {
              ctx.showTooltip(ev, makeTooltipText(cat, series, val, row, axisFmt));
            });
            hit.addEventListener('mouseleave', () => ctx.hideTooltip());
            bindMarkInteraction(hit, cat, series, val, row, axisFmt);
            g.appendChild(hit);
          }
        }
      }
    }

    if (labelCfg && validPoints.length > 0) {
      const labeledSet = selectLabeledPointIndices(
        validPoints,
        labelCfg.show,
        activeSelectedCategory
      );
      for (const pt of validPoints) {
        if (!labeledSet.has(pt.index)) continue;
        labelCandidates.push({
          id: `${panel.value}:${series.key}:${pt.index}`,
          seriesKey: series.key,
          text: formatDataLabelText(labelCfg, {
            category: pt.category,
            series,
            value: pt.value,
            index: pt.index,
            pointCount: validPoints.length,
            datum: pt.row,
            formattedValue: axisFmt(pt.value),
          }),
          anchorX: pt.x,
          anchorY: pt.y,
          position: labelCfg.position,
          offset: labelCfg.offset,
          color: labelCfg.color ?? 'var(--pd-text, #0f172a)',
          priority: labelCfg.show === 'all' ? 5 : 10,
        });
      }
    }
  });
  renderFacetPanelIntervalLayer(dc, targetSeries, 'errorBar');
}
