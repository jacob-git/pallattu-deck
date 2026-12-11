import type { CartesianSharedContext } from './cartesian-axes.js';
import { renderCartesianIntervalLayer } from './cartesian-lines.js';
import { extractRowInterval, formatIntervalBoundsText } from './intervals.js';
import { resolveDatumPointKey } from './point-selection.js';
import { bindPointSelectionMark } from './point-selection-ui.js';
import { parseNumericOrNull } from './scales.js';
import {
  formatDataLabelText,
  resolveDataLabelConfig,
  resolveSeriesStyle,
  selectLabeledPointIndices,
} from './series-style.js';
import { bindSelectableSvg, createSvgEl } from './svg-helpers.js';
import type { ChartDatum, ChartSeries } from './types.js';

type BarLabelMap = Map<
  string,
  { cfg: NonNullable<ReturnType<typeof resolveDataLabelConfig>>; indices: Set<number> }
>;

function buildBarLabelMap(
  shared: CartesianSharedContext,
  targetSeries: ChartSeries[]
): BarLabelMap {
  const { ctx, data, xField, avoidOverlapFlags, activeSelectedCategory } = shared;
  const map: BarLabelMap = new Map();
  for (const s of targetSeries) {
    const cfg = resolveDataLabelConfig(s.dataLabels, ctx.options.dataLabels);
    if (!cfg) continue;
    avoidOverlapFlags.push(cfg.avoidOverlap);
    const pts: Array<{ index: number; category: unknown; value: number }> = [];
    data.forEach((row, idx) => {
      const val = parseNumericOrNull(row[s.key]);
      if (val !== null) {
        pts.push({ index: idx, category: xField ? row[xField] : idx, value: val });
      }
    });
    map.set(s.key, {
      cfg,
      indices: selectLabeledPointIndices(pts, cfg.show, activeSelectedCategory),
    });
  }
  return map;
}

function pushBarLabelCandidate(
  shared: CartesianSharedContext,
  entry: BarLabelMap extends Map<string, infer V> ? V | undefined : never,
  series: ChartSeries,
  row: ChartDatum,
  index: number,
  category: unknown,
  val: number,
  rectX: number,
  rectY: number,
  barW: number,
  rectH: number,
  formatter: (v: number) => string
): void {
  if (!entry || !entry.indices.has(index)) return;
  const { cfg } = entry;
  const text = formatDataLabelText(cfg, {
    category,
    series,
    value: val,
    index,
    pointCount: shared.data.length,
    datum: row,
    formattedValue: formatter(val),
  });
  let anchorX = rectX + barW / 2;
  let anchorY = val < 0 ? rectY + rectH : rectY;
  let position = cfg.position;
  if (position === 'center') {
    anchorY = rectY + rectH / 2;
  } else if (position === 'bottom') {
    anchorY = rectY + rectH;
  } else if (position === 'right') {
    anchorX = rectX + barW;
    anchorY = rectY + rectH / 2;
  } else if (val < 0) {
    position = 'bottom';
    anchorY = rectY + rectH;
  }
  shared.labelCandidates.push({
    id: `${series.key}:${index}`,
    seriesKey: series.key,
    text,
    anchorX,
    anchorY,
    position,
    offset: cfg.offset,
    color: cfg.color ?? 'var(--pd-text, #0f172a)',
    priority: cfg.show === 'all' ? 5 : 10,
  });
}

/** Draws stacked or 100%-normalized stacked vertical bar series. */
export function renderCartesianStackedBars(shared: CartesianSharedContext): void {
  const {
    ctx,
    g,
    data,
    xField,
    seriesList,
    seriesColorMap,
    yScale,
    xScale,
    plotW,
    plotH,
    slotW,
    continuousGroupW,
    isNormalized,
    activeSelectedCategory,
    formatLeft,
    getRowX,
    makeTooltipText,
  } = shared;

  const groupPad = Math.min(20, slotW * 0.28);
  const barW = xScale ? continuousGroupW : Math.max(6, slotW - groupPad);
  const stackedLabelMap = buildBarLabelMap(shared, seriesList);

  data.forEach((row, i) => {
    const category = xField ? row[xField] : i;
    const isSelected =
      activeSelectedCategory !== undefined &&
      activeSelectedCategory !== null &&
      activeSelectedCategory === category;
    const isDimmed =
      activeSelectedCategory !== undefined &&
      activeSelectedCategory !== null &&
      !isSelected;

    let absTotal = 0;
    if (isNormalized) {
      for (const s of seriesList) {
        const v = parseNumericOrNull(row[s.key]);
        if (v !== null) absTotal += Math.abs(v);
      }
    }

    let posAccum = 0;
    let negAccum = 0;
    const rectX = xScale ? getRowX(row, i, true) - barW / 2 : i * slotW + groupPad / 2;
    if (xScale && (rectX + barW < 0 || rectX > plotW)) return;

    seriesList.forEach((series) => {
      const rawVal = parseNumericOrNull(row[series.key]);
      if (rawVal === null) return;
      const val = isNormalized ? (absTotal > 0 ? rawVal / absTotal : 0) : rawVal;
      const base = val >= 0 ? posAccum : negAccum;
      const top = base + val;
      if (val >= 0) posAccum = top;
      else negAccum = top;

      const yBase = yScale.map(base, plotH, 0);
      const yTop = yScale.map(top, plotH, 0);
      const rectY = Math.min(yBase, yTop);
      const rectH = Math.max(1, Math.abs(yBase - yTop));
      const color = seriesColorMap.get(series.key)!;
      const seriesStyle = resolveSeriesStyle(series);
      const baseOpacity = isDimmed ? 0.35 : seriesStyle.opacity;

      const bar = createSvgEl('rect', {
        x: rectX,
        y: rectY,
        width: barW,
        height: rectH,
        rx: 2,
        fill: color,
        opacity: baseOpacity,
        style: ctx.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
      });

      bar.addEventListener('mousemove', (ev) => {
        bar.setAttribute('opacity', '1');
        ctx.showTooltip(ev, makeTooltipText(category, series, val, row, formatLeft));
      });
      bar.addEventListener('mouseleave', () => {
        bar.setAttribute('opacity', String(baseOpacity));
        ctx.hideTooltip();
      });
      if (ctx.options.onSelect || ctx.options.onDrillThrough) {
        bindSelectableSvg(
          bar,
          `${String(category)}, ${series.label ?? series.key}: ${formatLeft(val)}`,
          () => {
            ctx.emitSelect({
              field: xField,
              value: category,
              seriesKey: series.key,
              datum: row,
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
                });
              }
            : undefined
        );
      }

      g.appendChild(bar);
      pushBarLabelCandidate(
        shared,
        stackedLabelMap.get(series.key),
        series,
        row,
        i,
        category,
        val,
        rectX,
        rectY,
        barW,
        rectH,
        formatLeft
      );
    });
  });
}

/** Draws grouped vertical bars and optional combo overlay line/area series. */
export function renderCartesianGroupedOrComboSeries(
  shared: CartesianSharedContext,
  renderOverlayLines: (overlaySeries: ChartSeries[]) => void
): void {
  const {
    ctx,
    g,
    data,
    fullSliceStartIndex,
    xField,
    seriesList,
    seriesColorMap,
    yScale,
    y2Scale,
    xScale,
    plotW,
    plotH,
    slotW,
    continuousGroupW,
    isCombo,
    activeSelectedCategory,
    psCfg,
    selectedPointKeys,
    hasPointSelection,
    markList,
    formatLeft,
    formatRight,
    getRowX,
    makeTooltipText,
  } = shared;

  const barSeries = isCombo ? seriesList.filter((s) => (s.type ?? 'bar') === 'bar') : seriesList;
  const overlaySeries = isCombo
    ? seriesList.filter((s) => s.type === 'line' || s.type === 'area')
    : [];

  if (barSeries.length > 0) {
    const groupPad = Math.min(16, slotW * 0.22);
    const barGap = barSeries.length > 1 ? 3 : 0;
    const barW = xScale
      ? Math.max(3, (continuousGroupW - barGap * (barSeries.length - 1)) / barSeries.length)
      : Math.max(4, (slotW - groupPad - barGap * (barSeries.length - 1)) / barSeries.length);
    const totalGroupW = barSeries.length * barW + barGap * (barSeries.length - 1);
    const barLabelMap = buildBarLabelMap(shared, barSeries);
    const getBarCenterX = (row: ChartDatum, i: number, sIdx: number) => {
      const rectX = xScale
        ? getRowX(row, i, true) - totalGroupW / 2 + sIdx * (barW + barGap)
        : i * slotW + groupPad / 2 + sIdx * (barW + barGap);
      return rectX + barW / 2;
    };
    renderCartesianIntervalLayer(shared, barSeries, 'band', getBarCenterX);

    data.forEach((row, i) => {
      const category = xField ? row[xField] : i;
      const isSelected =
        activeSelectedCategory !== undefined &&
        activeSelectedCategory !== null &&
        activeSelectedCategory === category;
      const isDimmed =
        activeSelectedCategory !== undefined &&
        activeSelectedCategory !== null &&
        !isSelected;
      const centerX = xScale ? getRowX(row, i, true) : 0;
      if (xScale && (centerX + totalGroupW / 2 < 0 || centerX - totalGroupW / 2 > plotW)) {
        return;
      }

      barSeries.forEach((series, sIdx) => {
        const val = parseNumericOrNull(row[series.key]);
        if (val === null) return;
        const axisScale = series.yAxis === 'right' && y2Scale ? y2Scale : yScale;
        const axisFormatter = series.yAxis === 'right' && y2Scale ? formatRight : formatLeft;
        const axisZeroY = axisScale.map(
          Math.max(axisScale.domain[0], Math.min(axisScale.domain[1], 0)),
          plotH,
          0
        );
        const yVal = axisScale.map(val, plotH, 0);
        const rectY = Math.min(yVal, axisZeroY);
        const rectH = Math.max(1, Math.abs(axisZeroY - yVal));
        const rectX = xScale
          ? centerX - totalGroupW / 2 + sIdx * (barW + barGap)
          : i * slotW + groupPad / 2 + sIdx * (barW + barGap);
        const color = seriesColorMap.get(series.key)!;
        const seriesStyle = resolveSeriesStyle(series);
        const pointKey = resolveDatumPointKey(row, fullSliceStartIndex + i, psCfg.keyField);
        const isPtSelected = psCfg.enabled && selectedPointKeys.has(pointKey);
        const baseOpacity = hasPointSelection
          ? isPtSelected
            ? 1
            : 0.28
          : isDimmed
            ? 0.35
            : seriesStyle.opacity;

        const bar = createSvgEl('rect', {
          x: rectX,
          y: rectY,
          width: barW,
          height: rectH,
          rx: 3,
          fill: color,
          opacity: baseOpacity,
          stroke: isPtSelected ? 'var(--pd-text, #0f172a)' : 'none',
          'stroke-width': isPtSelected ? 2 : 0,
          style: ctx.options.onSelect || psCfg.enabled ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
        });

        bar.addEventListener('mousemove', (ev) => {
          bar.setAttribute('opacity', '1');
          ctx.showTooltip(ev, makeTooltipText(category, series, val, row, axisFormatter));
        });
        bar.addEventListener('mouseleave', () => {
          bar.setAttribute('opacity', String(baseOpacity));
          ctx.hideTooltip();
        });
        const iv = extractRowInterval(row, series.interval);
        const ivSuffix = iv
          ? `, ${formatIntervalBoundsText(iv.lower, iv.upper, axisFormatter, series.interval?.label)}`
          : '';
        const barLabel = `${String(category)}, ${series.label ?? series.key}: ${axisFormatter(val)}${ivSuffix}`;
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
        if (psCfg.enabled) {
          bindPointSelectionMark({
            el: bar,
            key: pointKey,
            isSelected: isPtSelected,
            ariaLabel: barLabel,
            ctx,
            markList,
            onSingleSelect: onSingle,
            onDrillThrough: onDrill,
          });
          markList.push(bar);
        } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
          bindSelectableSvg(bar, barLabel, () => onSingle?.(), onDrill);
        }

        g.appendChild(bar);
        pushBarLabelCandidate(
          shared,
          barLabelMap.get(series.key),
          series,
          row,
          i,
          category,
          val,
          rectX,
          rectY,
          barW,
          rectH,
          axisFormatter
        );
      });
    });
    renderCartesianIntervalLayer(shared, barSeries, 'errorBar', getBarCenterX);
  }

  if (overlaySeries.length > 0) {
    renderOverlayLines(overlaySeries);
  }
}
