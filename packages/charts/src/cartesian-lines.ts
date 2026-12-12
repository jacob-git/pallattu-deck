import type { CartesianSharedContext } from './cartesian-axes.js';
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
  formatIntervalBoundsText,
  resolveIntervalStyle,
  segmentIntervalPoints,
  type RowInterval,
} from './intervals.js';
import { resolveDatumPointKey } from './point-selection.js';
import { bindPointSelectionMark } from './point-selection-ui.js';
import { parseNumericOrNull } from './scales.js';
import {
  createMarkerSvgElement,
  formatDataLabelText,
  resolveDataLabelConfig,
  resolveSeriesStyle,
  resizeMarkerSvgElement,
  selectLabeledPointIndices,
} from './series-style.js';
import { bindSelectableSvg, createSvgEl } from './svg-helpers.js';
import type { ChartDatum, ChartSeries } from './types.js';

/** Renders interval bands or error bars across target cartesian series. */
export function renderCartesianIntervalLayer(
  shared: CartesianSharedContext,
  targetSeries: ChartSeries[],
  mode: 'band' | 'errorBar',
  getPointX: (row: ChartDatum, index: number, seriesIndex: number) => number
): void {
  const {
    ctx,
    g,
    data,
    xField,
    yScale,
    y2Scale,
    xScale,
    plotW,
    plotH,
    seriesColorMap,
    activeSelectedCategory,
  } = shared;

  targetSeries.forEach((series, sIdx) => {
    if (!series.interval) return;
    const ivStyle = resolveIntervalStyle(series, ctx.options.type);
    const wantsBand = ivStyle.style === 'band' || ivStyle.style === 'both';
    const wantsErrorBar = ivStyle.style === 'errorBar' || ivStyle.style === 'both';
    if (mode === 'band' && !wantsBand) return;
    if (mode === 'errorBar' && !wantsErrorBar) return;

    const color = ivStyle.color ?? seriesColorMap.get(series.key)!;
    const axisScale = series.yAxis === 'right' && y2Scale ? y2Scale : yScale;
    const points: Array<{
      x: number;
      yLower: number;
      yUpper: number;
      interval: RowInterval | null;
      category: unknown;
    }> = [];

    data.forEach((row, i) => {
      const iv = extractRowInterval(row, series.interval);
      const category = xField ? row[xField] : i;
      if (!iv) {
        points.push({ x: 0, yLower: 0, yUpper: 0, interval: null, category });
        return;
      }
      const x = getPointX(row, i, sIdx);
      points.push({
        x,
        yLower: axisScale.map(iv.lower, plotH, 0),
        yUpper: axisScale.map(iv.upper, plotH, 0),
        interval: iv,
        category,
      });
    });

    if (mode === 'band') {
      const segs = segmentIntervalPoints(points, ivStyle.connectNulls);
      for (const seg of segs) {
        appendIntervalBandSvg(g, seg, {
          seriesKey: series.key,
          color,
          opacity: ivStyle.opacity,
          strokeWidth: ivStyle.strokeWidth,
        });
      }
    } else {
      for (const pt of points) {
        if (!pt.interval) continue;
        if (xScale && (pt.x < 0 || pt.x > plotW)) continue;
        const isSelected =
          activeSelectedCategory !== undefined &&
          activeSelectedCategory !== null &&
          activeSelectedCategory === pt.category;
        const isDimmed =
          activeSelectedCategory !== undefined &&
          activeSelectedCategory !== null &&
          !isSelected;
        appendErrorBarSvg(g, pt, {
          seriesKey: series.key,
          color,
          strokeWidth: ivStyle.strokeWidth,
          capWidth: ivStyle.capWidth,
          opacity: isDimmed ? 0.32 : 0.92,
        });
      }
    }
  });
}

/** Draws line/area cartesian series, markers/hit targets, interval layers, and collects incremental nodes. */
export function renderCartesianLineOrAreaSeries(
  shared: CartesianSharedContext,
  targetSeries: ChartSeries[],
  forceArea: boolean
): { eligibleSegments: boolean; hasInteractiveMarks: boolean } {
  const {
    ctx,
    g,
    data,
    fullSliceStartIndex,
    xField,
    yScale,
    y2Scale,
    plotH,
    seriesColorMap,
    psCfg,
    selectedPointKeys,
    hasPointSelection,
    markList,
    labelCandidates,
    avoidOverlapFlags,
    incrementalSeriesNodes,
    activeSelectedCategory,
    isCombo,
    formatLeft,
    formatRight,
    getRowX,
    makeTooltipText,
  } = shared;

  let eligibleSegments = true;
  let hasInteractiveMarks = false;

  renderCartesianIntervalLayer(shared, targetSeries, 'band', (row, i) => getRowX(row, i, isCombo));
  targetSeries.forEach((series) => {
    const color = seriesColorMap.get(series.key)!;
    const axisScale = series.yAxis === 'right' && y2Scale ? y2Scale : yScale;
    const axisFormatter = series.yAxis === 'right' && y2Scale ? formatRight : formatLeft;
    const axisZeroY = axisScale.map(
      Math.max(axisScale.domain[0], Math.min(axisScale.domain[1], 0)),
      plotH,
      0
    );
    const isArea = forceArea || series.type === 'area';
    const style = resolveSeriesStyle(series);
    const curve = resolveSeriesCurve(series.curve, ctx.options.curve);
    const labelCfg = resolveDataLabelConfig(series.dataLabels, ctx.options.dataLabels);
    if (labelCfg) {
      avoidOverlapFlags.push(labelCfg.avoidOverlap);
    }

    const segments: Array<Array<[number, number, ChartDatum, unknown, number, number]>> = [];
    let currentSeg: Array<[number, number, ChartDatum, unknown, number, number]> = [];
    const validPoints: Array<{
      index: number;
      category: unknown;
      value: number;
      row: ChartDatum;
      x: number;
      y: number;
    }> = [];

    data.forEach((row, i) => {
      const val = parseNumericOrNull(row[series.key]);
      if (val === null) {
        if (!series.connectNulls && currentSeg.length > 0) {
          segments.push(currentSeg);
          currentSeg = [];
        }
        return;
      }
      const x = getRowX(row, i, isCombo);
      const y = axisScale.map(val, plotH, 0);
      const category = xField ? row[xField] : i;
      currentSeg.push([x, y, row, category, val, i]);
      validPoints.push({ index: i, category, value: val, row, x, y });
    });
    if (currentSeg.length > 0) segments.push(currentSeg);

    if (segments.length !== 1) {
      eligibleSegments = false;
    }
    let seriesAreaEl: SVGPathElement | null = null;
    let seriesPolyEl: SVGPolylineElement | null = null;
    let seriesLinePathEl: SVGPathElement | null = null;
    let seriesLastMarkerEl: SVGElement | null = null;
    let seriesLastMarkerShape = style.marker.shape;
    let seriesLastMarkerSize = style.marker.size;
    let seriesLastMarkerHitOnly = false;

    for (const seg of segments) {
      const segPts: CurvePoint[] = seg.map(([x, y]) => ({ x, y }));
      if (isArea && seg.length > 1) {
        const areaPath = buildCurveAreaPath(segPts, axisZeroY, curve);
        seriesAreaEl = createSvgEl('path', {
          d: areaPath,
          fill: color,
          opacity: style.areaOpacity,
          'data-curve': curve,
          'data-series-key': series.key,
        });
        g.appendChild(seriesAreaEl);
      }

      if (seg.length > 1) {
        if (curve === 'linear') {
          const polyAttrs: Record<string, string | number> = {
            points: seg.map(([x, y]) => `${x},${y}`).join(' '),
            fill: 'none',
            stroke: color,
            'stroke-width': style.strokeWidth,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
            'data-line-style': style.lineStyle,
            'data-series-key': series.key,
          };
          if (style.dasharray) {
            polyAttrs['stroke-dasharray'] = style.dasharray;
          }
          if (series.opacity !== undefined) {
            polyAttrs.opacity = style.opacity;
          }
          seriesPolyEl = createSvgEl('polyline', polyAttrs);
          g.appendChild(seriesPolyEl);
        } else {
          const pathAttrs: Record<string, string | number> = {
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
          if (style.dasharray) {
            pathAttrs['stroke-dasharray'] = style.dasharray;
          }
          if (series.opacity !== undefined) {
            pathAttrs.opacity = style.opacity;
          }
          seriesLinePathEl = createSvgEl('path', pathAttrs);
          g.appendChild(seriesLinePathEl);
        }
      }

      if (data.length <= 120) {
        if (style.marker.visible || ctx.options.onSelect || ctx.options.onDrillThrough || psCfg.enabled) {
          hasInteractiveMarks = true;
        }
        for (const [x, y, row, category, val, ptIdx] of seg) {
          const globalIdx = fullSliceStartIndex + ptIdx;
          const pointKey = resolveDatumPointKey(row, globalIdx, psCfg.keyField);
          const isPtSelected = psCfg.enabled && selectedPointKeys.has(pointKey);
          const ptOpacity = hasPointSelection
            ? isPtSelected
              ? 1
              : 0.28
            : series.opacity;
          const iv = extractRowInterval(row, series.interval);
          const ivSuffix = iv
            ? `, ${formatIntervalBoundsText(iv.lower, iv.upper, axisFormatter, series.interval?.label)}`
            : '';
          const markLabel = `${String(category)}, ${series.label ?? series.key}: ${axisFormatter(val)}${ivSuffix}`;
          const onSingle = ctx.options.onSelect
            ? () =>
                ctx.emitSelect({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                })
            : undefined;
          const onDrill = ctx.options.onDrillThrough
            ? () =>
                ctx.emitDrillThrough({
                  field: xField,
                  value: category,
                  seriesKey: series.key,
                  datum: row,
                  chartType: ctx.options.type,
                })
            : undefined;

          if (style.marker.visible) {
            const markerSize = isPtSelected ? style.marker.size + 2 : style.marker.size;
            if (isPtSelected) {
              g.appendChild(
                createSvgEl('circle', {
                  cx: x,
                  cy: y,
                  r: markerSize + 3,
                  fill: 'none',
                  stroke: 'var(--pd-text, #0f172a)',
                  'stroke-width': 2,
                  'pointer-events': 'none',
                  'data-pc-selection-ring': 'true',
                })
              );
            }
            const markerEl = createMarkerSvgElement({
              shape: style.marker.shape,
              cx: x,
              cy: y,
              size: markerSize,
              color,
              hollow: style.marker.hollow,
              seriesKey: series.key,
              opacity: ptOpacity,
              interactive: Boolean(ctx.options.onSelect || psCfg.enabled),
            });
            markerEl.addEventListener('mousemove', (ev) => {
              resizeMarkerSvgElement(markerEl, style.marker.shape, x, y, markerSize + 1.5);
              ctx.showTooltip(ev, makeTooltipText(category, series, val, row, axisFormatter));
            });
            markerEl.addEventListener('mouseleave', () => {
              resizeMarkerSvgElement(markerEl, style.marker.shape, x, y, markerSize);
              ctx.hideTooltip();
            });
            if (psCfg.enabled) {
              bindPointSelectionMark({
                el: markerEl,
                key: pointKey,
                isSelected: isPtSelected,
                ariaLabel: markLabel,
                ctx,
                markList,
                onSingleSelect: onSingle,
                onDrillThrough: onDrill,
              });
              markList.push(markerEl);
            } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
              bindSelectableSvg(markerEl, markLabel, () => onSingle?.(), onDrill);
            }
            g.appendChild(markerEl);
            seriesLastMarkerEl = markerEl;
            seriesLastMarkerShape = style.marker.shape;
            seriesLastMarkerSize = markerSize;
            seriesLastMarkerHitOnly = false;
          } else if (ctx.options.onSelect || ctx.options.onDrillThrough || psCfg.enabled) {
            const hit = createSvgEl('circle', {
              cx: x,
              cy: y,
              r: 6,
              fill: 'transparent',
              stroke: 'none',
              'data-pc-marker': 'none',
              'data-pc-hit-target': 'true',
              'data-series-key': series.key,
              style: 'cursor:pointer;',
            });
            hit.addEventListener('mousemove', (ev) => {
              ctx.showTooltip(ev, makeTooltipText(category, series, val, row, axisFormatter));
            });
            hit.addEventListener('mouseleave', () => {
              ctx.hideTooltip();
            });
            if (psCfg.enabled) {
              bindPointSelectionMark({
                el: hit,
                key: pointKey,
                isSelected: isPtSelected,
                ariaLabel: markLabel,
                ctx,
                markList,
                onSingleSelect: onSingle,
                onDrillThrough: onDrill,
              });
              markList.push(hit);
            } else {
              bindSelectableSvg(hit, markLabel, () => onSingle?.(), onDrill);
            }
            g.appendChild(hit);
            seriesLastMarkerEl = hit;
            seriesLastMarkerShape = 'none';
            seriesLastMarkerSize = 6;
            seriesLastMarkerHitOnly = true;
          }
        }
      }
    }

    incrementalSeriesNodes.push({
      series,
      isArea,
      curve,
      axisSide: series.yAxis === 'right' && y2Scale ? 'right' : 'left',
      axisScale,
      axisZeroY,
      polyline: seriesPolyEl,
      linePath: seriesLinePathEl,
      areaPath: seriesAreaEl,
      lastMarkerEl: seriesLastMarkerEl,
      lastMarkerShape: seriesLastMarkerShape,
      lastMarkerSize: seriesLastMarkerSize,
      lastMarkerHitOnly: seriesLastMarkerHitOnly,
      formatter: axisFormatter,
    });

    if (labelCfg && validPoints.length > 0) {
      const labeledSet = selectLabeledPointIndices(
        validPoints,
        labelCfg.show,
        activeSelectedCategory
      );
      for (const pt of validPoints) {
        if (!labeledSet.has(pt.index)) continue;
        const text = formatDataLabelText(labelCfg, {
          category: pt.category,
          series,
          value: pt.value,
          index: pt.index,
          pointCount: data.length,
          datum: pt.row,
          formattedValue: axisFormatter(pt.value),
        });
        labelCandidates.push({
          id: `${series.key}:${pt.index}`,
          seriesKey: series.key,
          text,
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
  renderCartesianIntervalLayer(shared, targetSeries, 'errorBar', (row, i) => getRowX(row, i, isCombo));

  return { eligibleSegments, hasInteractiveMarks };
}
