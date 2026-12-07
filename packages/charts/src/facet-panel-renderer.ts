import { isFullViewport, sliceDataByViewport } from './exploration.js';
import {
  computePanelYRange,
  type FacetPanelData,
  type FacetPanelPlacement,
} from './facets.js';
import { formatChartValue } from './format.js';
import {
  appendErrorBarSvg,
  appendIntervalBandSvg,
  extractRowInterval,
  formatIntervalBoundsText,
  resolveIntervalStyle,
  segmentIntervalPoints,
  type RowInterval,
} from './intervals.js';
import {
  computeLinearRegression,
  computeLinearScale,
  computeLogScale,
  computeTimeScale,
  formatTimeTick,
  parseNumericOrNull,
  parseTimestampOrNull,
  type LinearScale,
} from './scales.js';
import {
  appendPlacedDataLabels,
  createMarkerSvgElement,
  formatDataLabelText,
  layoutDataLabels,
  resolveDataLabelConfig,
  resolveSeriesStyle,
  resizeMarkerSvgElement,
  selectLabeledPointIndices,
  type DataLabelCandidate,
} from './series-style.js';
import {
  appendChartAnnotations,
  appendReferenceLine,
  appendXAxisLabel,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { AxisConfig, ChartDatum, ChartSeries, ChartViewport } from './types.js';

export interface RenderedPanelTracker {
  panel: FacetPanelData;
  placement: FacetPanelPlacement;
  crosshairLine: SVGLineElement | null;
  categories: string[];
  rowByCategory: Map<string, ChartDatum>;
  rows: ChartDatum[];
  xScale: LinearScale | null;
  xRangeStart: number;
  xRangeEnd: number;
  y2Scale: LinearScale | null;
  getXForRow: (row: ChartDatum, index: number) => number;
  getXForCategory: (category: string) => number | null;
}

export interface FacetPanelRenderSharedState {
  ctx: ChartRenderContext;
  facetField: string;
  emptyMessage: string;
  xField: string;
  xAxisType: 'category' | 'linear' | 'time' | 'log';
  seriesList: ChartSeries[];
  leftSeries: ChartSeries[];
  rightSeries: ChartSeries[];
  seriesColorMap: Map<string, string>;
  sharedY: boolean;
  sharedX: boolean;
  sharedYScale: LinearScale;
  sharedY2Scale: LinearScale | null;
  slicedSharedCategories: string[];
  sharedContinuousDomain: [number, number] | null;
  viewport: ChartViewport;
  activeSelectedCategory: unknown;
  gridCols: number;
  isScatter: boolean;
  isStacked: boolean;
  isNormalized: boolean;
  isCombo: boolean;
  isBarLayout: boolean;
  showGrid: boolean;
  hasRightAxis: boolean;
  enableCrosshair: boolean;
  enableSharedTooltip: boolean;
  formatLeft: (v: number) => string;
  formatRight: (v: number) => string;
}

export function formatFacetAxisTick(
  val: number,
  axis: AxisConfig | undefined,
  fallbackFormat: (v: number) => string
): string {
  if (axis?.format) return axis.format(val);
  if (axis?.valueFormat) return formatChartValue(val, axis.valueFormat);
  return fallbackFormat(val);
}

export function buildFacetYScale(
  minVal: number,
  maxVal: number,
  axis: AxisConfig | undefined
): LinearScale {
  const bounds = { min: axis?.min, max: axis?.max };
  if (axis?.type === 'log') {
    return computeLogScale(minVal, maxVal, bounds);
  }
  return computeLinearScale(minVal, maxVal, axis?.ticks ?? 4, bounds);
}

export function renderFacetPanel(
  svg: SVGSVGElement,
  panel: FacetPanelData,
  placement: FacetPanelPlacement,
  shared: FacetPanelRenderSharedState
): RenderedPanelTracker {
  const { ctx, xField, xAxisType, seriesList, leftSeries, rightSeries, seriesColorMap } = shared;
  const { isScatter, isStacked, isNormalized, isCombo, isBarLayout, formatLeft, formatRight } =
    shared;

  const panelGroup = createSvgEl('g', {
    transform: `translate(${placement.x}, ${placement.y})`,
    'data-pc-facet-panel': panel.value,
    'data-pc-facet-empty': panel.isEmpty ? 'true' : 'false',
    role: 'group',
    'aria-label': panel.isEmpty
      ? `${panel.title}: ${shared.emptyMessage}`
      : `${panel.title} (${panel.rows.length} rows)`,
  });
  svg.appendChild(panelGroup);

  panelGroup.appendChild(
    createSvgEl('rect', {
      x: 0,
      y: 0,
      width: placement.outerWidth,
      height: placement.outerHeight,
      rx: 6,
      fill: 'var(--pd-surface, #ffffff)',
      stroke: 'var(--pd-border, #e2e8f0)',
      'stroke-width': 1,
    })
  );
  panelGroup.appendChild(
    createSvgEl('line', {
      x1: 0,
      x2: placement.outerWidth,
      y1: placement.headerHeight,
      y2: placement.headerHeight,
      stroke: 'var(--pd-border, #e2e8f0)',
      'stroke-width': 1,
    })
  );
  const titleEl = createSvgEl('text', {
    x: 10,
    y: Math.round(placement.headerHeight * 0.68),
    fill: 'var(--pd-text, #0f172a)',
    'font-size': 12,
    'font-weight': 600,
    'data-pc-facet-title': panel.value,
  });
  titleEl.textContent = panel.title;
  panelGroup.appendChild(titleEl);

  const g = createSvgEl('g', {
    transform: `translate(${placement.marginLeft}, ${placement.marginTop})`,
  });
  panelGroup.appendChild(g);

  const plotW = placement.plotWidth;
  const plotH = placement.plotHeight;

  const panelYScale =
    shared.sharedY || panel.isEmpty
      ? shared.sharedYScale
      : (() => {
          const r = computePanelYRange(
            panel.rows,
            leftSeries.length > 0 ? leftSeries : seriesList,
            isStacked,
            isNormalized,
            ctx.options.referenceLine
          );
          return buildFacetYScale(r.min, r.max, ctx.options.yAxis);
        })();

  const panelY2Scale = !shared.hasRightAxis
    ? null
    : shared.sharedY || panel.isEmpty
      ? shared.sharedY2Scale
      : (() => {
          const r = computePanelYRange(panel.rows, rightSeries, false, false);
          return buildFacetYScale(r.min, r.max, ctx.options.y2Axis);
        })();

  if (!panel.isEmpty || shared.sharedY) {
    for (const tick of panelYScale.ticks) {
      const y = panelYScale.map(tick, plotH, 0);
      if (shared.showGrid) {
        g.appendChild(
          createSvgEl('line', {
            x1: 0,
            x2: plotW,
            y1: y,
            y2: y,
            stroke: 'var(--pd-border, #e2e8f0)',
            'stroke-width': 1,
            opacity: panel.isEmpty ? 0.5 : 1,
          })
        );
      }
      if (placement.showYAxis) {
        const yTick = createSvgEl('text', {
          x: -6,
          y: y + 3.5,
          'text-anchor': 'end',
          fill: 'var(--pd-text-muted, #64748b)',
          'font-size': 10,
          'data-pc-facet-ytick': 'true',
        });
        yTick.textContent = formatLeft(tick);
        g.appendChild(yTick);
      }
    }
  }

  if (panelY2Scale && !panel.isEmpty && (!shared.sharedY || placement.col === shared.gridCols - 1)) {
    for (const tick of panelY2Scale.ticks) {
      const y = panelY2Scale.map(tick, plotH, 0);
      const y2Tick = createSvgEl('text', {
        x: plotW + 6,
        y: y + 3.5,
        'text-anchor': 'start',
        fill: 'var(--pd-text-muted, #64748b)',
        'font-size': 10,
        'data-axis': 'y2',
      });
      y2Tick.textContent = formatRight(tick);
      g.appendChild(y2Tick);
    }
  }

  if (panel.isEmpty) {
    const emptyLabel = createSvgEl('text', {
      x: plotW / 2,
      y: plotH / 2,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 12,
      'data-pc-facet-empty-label': 'true',
    });
    emptyLabel.textContent = shared.emptyMessage;
    g.appendChild(emptyLabel);
    return {
      panel,
      placement,
      crosshairLine: null,
      categories: [],
      rowByCategory: new Map(),
      rows: [],
      xScale: null,
      xRangeStart: 0,
      xRangeEnd: plotW,
      y2Scale: panelY2Scale,
      getXForRow: () => 0,
      getXForCategory: () => null,
    };
  }

  const zeroY = panelYScale.map(
    Math.max(panelYScale.domain[0], Math.min(panelYScale.domain[1], 0)),
    plotH,
    0
  );
  g.appendChild(
    createSvgEl('line', {
      x1: 0,
      x2: plotW,
      y1: zeroY,
      y2: zeroY,
      stroke: 'var(--pd-border, #cbd5e1)',
      'stroke-width': 1,
    })
  );

  const panelRows =
    xAxisType === 'category' && !isScatter && !shared.sharedX
      ? sliceDataByViewport(panel.rows, shared.viewport).data
      : panel.rows;

  const panelCategories =
    xAxisType === 'category' && !isScatter
      ? shared.sharedX
        ? shared.slicedSharedCategories
        : panelRows.map((r, rIdx) => String(xField ? (r[xField] ?? rIdx) : rIdx))
      : [];

  const rowByCategory = new Map<string, ChartDatum>();
  if (xAxisType === 'category' && !isScatter) {
    for (const row of panel.rows) {
      const key = String(xField ? (row[xField] ?? '') : '');
      if (!rowByCategory.has(key)) rowByCategory.set(key, row);
    }
  }

  let panelXScale: LinearScale | null = null;
  if (xAxisType === 'time' || xAxisType === 'linear' || isScatter) {
    if (shared.sharedX && shared.sharedContinuousDomain) {
      const [d0, d1] = shared.sharedContinuousDomain;
      panelXScale =
        xAxisType === 'time'
          ? computeTimeScale([d0, d1], ctx.options.xAxis?.ticks ?? 4, { min: d0, max: d1 })
          : computeLinearScale(d0, d1, ctx.options.xAxis?.ticks ?? 4, { min: d0, max: d1 });
    } else {
      const vals = panel.rows
        .map((row) =>
          xAxisType === 'time'
            ? parseTimestampOrNull(xField ? row[xField] : null)
            : parseNumericOrNull(xField ? row[xField] : null)
        )
        .filter((v): v is number => v !== null);
      const rawMin = vals.length > 0 ? Math.min(...vals) : 0;
      const rawMax = vals.length > 0 ? Math.max(...vals) : 1;
      const span = rawMax - rawMin;
      const effMin =
        isFullViewport(shared.viewport) || span <= 0 ? rawMin : rawMin + shared.viewport.start * span;
      const effMax =
        isFullViewport(shared.viewport) || span <= 0 ? rawMax : rawMin + shared.viewport.end * span;
      panelXScale =
        xAxisType === 'time'
          ? computeTimeScale([effMin, effMax], ctx.options.xAxis?.ticks ?? 4, {
              min: ctx.options.xAxis?.min ?? effMin,
              max: ctx.options.xAxis?.max ?? effMax,
            })
          : computeLinearScale(effMin, effMax, ctx.options.xAxis?.ticks ?? 4, {
              min: ctx.options.xAxis?.min ?? effMin,
              max: ctx.options.xAxis?.max ?? effMax,
            });
    }
  }

  const catCount = Math.max(1, panelCategories.length);
  const slotW = plotW / catCount;
  let xRangeStart = 0;
  let xRangeEnd = plotW;
  let continuousGroupW = Math.max(6, Math.min(28, slotW * 0.7));

  if (panelXScale && isBarLayout) {
    const uniqueXs = Array.from(
      new Set(
        panel.rows
          .map((r) =>
            xAxisType === 'time'
              ? parseTimestampOrNull(xField ? r[xField] : null)
              : parseNumericOrNull(xField ? r[xField] : null)
          )
          .filter((v): v is number => v !== null)
      )
    ).sort((a, b) => a - b);
    if (uniqueXs.length <= 1) {
      continuousGroupW = Math.max(6, Math.min(36, plotW * 0.24));
    } else {
      let minGap = plotW;
      for (let u = 1; u < uniqueXs.length; u++) {
        const gap = Math.abs(
          panelXScale.map(uniqueXs[u]!, 0, plotW) - panelXScale.map(uniqueXs[u - 1]!, 0, plotW)
        );
        if (gap > 0.001 && gap < minGap) minGap = gap;
      }
      continuousGroupW = Math.max(4, Math.min(28, minGap * 0.7));
    }
    const pad = Math.min(continuousGroupW / 2 + 2, plotW * 0.14);
    xRangeStart = pad;
    xRangeEnd = Math.max(pad + 1, plotW - pad);
  }

  const getXForCategory = (cat: string): number | null => {
    const cIdx = panelCategories.indexOf(cat);
    if (cIdx < 0) return null;
    if (isBarLayout) return cIdx * slotW + slotW / 2;
    return panelCategories.length > 1 ? (cIdx * plotW) / (panelCategories.length - 1) : plotW / 2;
  };

  const getXForRow = (row: ChartDatum, rIdx: number): number => {
    if (panelXScale) {
      const raw = xField ? row[xField] : rIdx;
      const num = xAxisType === 'time' ? parseTimestampOrNull(raw) : parseNumericOrNull(raw);
      if (num !== null) {
        if (panelXScale.domain[0] === panelXScale.domain[1]) {
          return (xRangeStart + xRangeEnd) / 2;
        }
        return panelXScale.map(num, xRangeStart, xRangeEnd);
      }
    }
    if (isBarLayout) return rIdx * slotW + slotW / 2;
    return catCount > 1 ? (rIdx * plotW) / (catCount - 1) : plotW / 2;
  };

  const makeTooltipText = (
    cat: unknown,
    series: ChartSeries,
    val: number,
    row: ChartDatum,
    fmt: (v: number) => string
  ) => {
    const iv = extractRowInterval(row, series.interval);
    if (ctx.options.formatTooltip) {
      return ctx.options.formatTooltip({
        category: cat,
        series,
        value: val,
        datum: row,
        lower: iv?.lower ?? null,
        upper: iv?.upper ?? null,
      });
    }
    const base =
      seriesList.length > 1
        ? `${panel.title} - ${String(cat)} (${series.label ?? series.key}): ${fmt(val)}`
        : `${panel.title} - ${String(cat)}: ${fmt(val)}`;
    return iv
      ? `${base} (${formatIntervalBoundsText(iv.lower, iv.upper, fmt, series.interval?.label)})`
      : base;
  };

  const bindMarkInteraction = (
    el: SVGElement,
    category: unknown,
    series: ChartSeries,
    val: number,
    row: ChartDatum,
    formatter: (v: number) => string
  ) => {
    if (!ctx.options.onSelect && !ctx.options.onDrillThrough) return;
    const iv = extractRowInterval(row, series.interval);
    const ivSuffix = iv
      ? `, ${formatIntervalBoundsText(iv.lower, iv.upper, formatter, series.interval?.label)}`
      : '';
    bindSelectableSvg(
      el,
      `${panel.title}, ${String(category)}, ${series.label ?? series.key}: ${formatter(val)}${ivSuffix}`,
      () => {
        ctx.emitSelect({
          field: xField,
          value: category,
          seriesKey: series.key,
          datum: row,
          facetField: shared.facetField,
          facetValue: panel.value,
        });
      },
      ctx.options.onDrillThrough
        ? () => {
            ctx.emitDrillThrough({
              field: xField,
              value: category,
              seriesKey: series.key,
              datum: row,
              chartType: ctx.options.type,
              facetField: shared.facetField,
              facetValue: panel.value,
            });
          }
        : undefined
    );
  };

  const isSelectedCat = (cat: unknown) =>
    shared.activeSelectedCategory !== undefined &&
    shared.activeSelectedCategory !== null &&
    String(shared.activeSelectedCategory) === String(cat);
  const isDimmedCat = (cat: unknown) =>
    shared.activeSelectedCategory !== undefined &&
    shared.activeSelectedCategory !== null &&
    !isSelectedCat(cat);

  const labelCandidates: DataLabelCandidate[] = [];
  const avoidOverlapFlags: boolean[] = [];

  const renderPanelIntervalLayer = (
    targetSeries: ChartSeries[],
    mode: 'band' | 'errorBar',
    getBarX?: (row: ChartDatum, sIdx: number, bIdx: number) => number
  ) => {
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
  };

  const renderLinesOrAreas = (targetSeries: ChartSeries[], forceArea: boolean) => {
    renderPanelIntervalLayer(targetSeries, 'band');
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
          if (panelXScale && numX !== null && (numX < panelXScale.domain[0] || numX > panelXScale.domain[1])) {
            pushOrBreak(undefined, rawX, rIdx, 0);
            return;
          }
          pushOrBreak(row, xField ? row[xField] : rIdx, rIdx, getXForRow(row, rIdx));
        });
      }
      if (curSeg.length > 0) segments.push(curSeg);

      for (const seg of segments) {
        if (isArea && seg.length > 1) {
          const d = `M ${seg[0]![0]} ${axisZeroY} L ${seg.map(([x, y]) => `${x} ${y}`).join(' L ')} L ${seg[seg.length - 1]![0]} ${axisZeroY} Z`;
          g.appendChild(
            createSvgEl('path', {
              d,
              fill: color,
              opacity: style.areaOpacity,
              'data-series-key': series.key,
            })
          );
        }
        if (seg.length > 1) {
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
          shared.activeSelectedCategory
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
    renderPanelIntervalLayer(targetSeries, 'errorBar');
  };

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
  } else if (isStacked || ctx.options.type === 'bar' || isCombo) {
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
    } else {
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
        renderPanelIntervalLayer(barSeries, 'band', getBarCenterX);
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
        renderPanelIntervalLayer(barSeries, 'errorBar', getBarCenterX);
      }
      if (overlaySeries.length > 0) renderLinesOrAreas(overlaySeries, false);
    }
  } else {
    renderLinesOrAreas(seriesList, ctx.options.type === 'area');
  }

  if (placement.showXAxis) {
    if (panelXScale) {
      const tz = ctx.options.xAxis?.timeZone ?? 'UTC';
      const step = Math.max(1, Math.ceil((panelXScale.ticks.length * 56) / plotW));
      panelXScale.ticks.forEach((tick, tIdx) => {
        if (tIdx % step !== 0 && tIdx !== panelXScale!.ticks.length - 1) return;
        const x =
          panelXScale!.domain[0] === panelXScale!.domain[1]
            ? (xRangeStart + xRangeEnd) / 2
            : panelXScale!.map(tick, xRangeStart, xRangeEnd);
        const text = ctx.options.xAxis?.format
          ? ctx.options.xAxis.format(tick)
          : xAxisType === 'time'
            ? formatTimeTick(tick, tz)
            : String(tick);
        appendXAxisLabel(g, text, x, plotH + 16, Math.max(44, plotW / panelXScale!.ticks.length));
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
    shared.enableCrosshair || shared.enableSharedTooltip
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

  return {
    panel,
    placement,
    crosshairLine,
    categories: panelCategories,
    rowByCategory,
    rows: panelRows,
    xScale: panelXScale,
    xRangeStart,
    xRangeEnd,
    y2Scale: panelY2Scale,
    getXForRow,
    getXForCategory,
  };
}
