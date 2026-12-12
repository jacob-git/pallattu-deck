import type { CartesianSharedContext } from './cartesian-axes.js';
import {
  buildCurveBandPath,
  buildCurveLinePath,
  resolveSeriesCurve,
  type CurvePoint,
} from './curves.js';
import { resolveDatumPointKey } from './point-selection.js';
import { bindPointSelectionMark } from './point-selection-ui.js';
import { createMarkerSvgElement, resolveSeriesStyle } from './series-style.js';
import { computeStackedAreaSeries } from './stacked-area.js';
import { bindSelectableSvg, createSvgEl } from './svg-helpers.js';

/** Renders stacked area and 100%-normalized stacked area series with zero-total indicators. */
export function renderCartesianStackedAreas(shared: CartesianSharedContext): void {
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
    plotH,
    isNormalizedArea,
    activeSelectedCategory,
    psCfg,
    selectedPointKeys,
    markList,
    getRowX,
  } = shared;

  const stacked = computeStackedAreaSeries(data, seriesList, isNormalizedArea);
  const xs = data.map((row, i) => getRowX(row, i, false));

  if (isNormalizedArea && stacked.zeroTotalIndices.length > 0) {
    for (const zIdx of stacked.zeroTotalIndices) {
      const zx = xs[zIdx]!;
      const cat = xField ? String(data[zIdx]![xField] ?? zIdx) : String(zIdx);
      g.appendChild(
        createSvgEl('line', {
          x1: zx,
          x2: zx,
          y1: 0,
          y2: plotH,
          stroke: 'var(--pd-text-muted, #94a3b8)',
          'stroke-width': 1.25,
          'stroke-dasharray': '3 3',
          'pointer-events': 'none',
          'data-pc-zero-total-month': cat,
        })
      );
    }
  }

  if (activeSelectedCategory !== undefined && activeSelectedCategory !== null) {
    const selIdx = data.findIndex(
      (row, idx) => (xField ? row[xField] : idx) === activeSelectedCategory
    );
    if (selIdx >= 0 && xs[selIdx] !== undefined) {
      g.appendChild(
        createSvgEl('line', {
          x1: xs[selIdx]!,
          x2: xs[selIdx]!,
          y1: 0,
          y2: plotH,
          stroke: 'var(--pd-text, #0f172a)',
          'stroke-width': 1.5,
          'stroke-dasharray': '4 2',
          'pointer-events': 'none',
          'data-pc-selected-month-line': String(activeSelectedCategory),
        })
      );
    }
  }

  stacked.bands.forEach((band) => {
    const { series, points } = band;
    if (points.length === 0) return;
    const color = seriesColorMap.get(series.key)!;
    const axisScale = series.yAxis === 'right' && y2Scale ? y2Scale : yScale;
    const style = resolveSeriesStyle(series);
    const curve = resolveSeriesCurve(series.curve, ctx.options.curve);
    const areaOpacity = series.areaOpacity ?? 0.68;

    if (points.length > 1) {
      const upperPts: CurvePoint[] = points.map((pt, i) => ({
        x: xs[i]!,
        y: axisScale.map(pt.y1, plotH, 0),
      }));
      const lowerPts: CurvePoint[] = points.map((pt, i) => ({
        x: xs[i]!,
        y: axisScale.map(pt.y0, plotH, 0),
      }));
      const areaD = buildCurveBandPath(upperPts, lowerPts, curve);
      g.appendChild(
        createSvgEl('path', {
          d: areaD,
          fill: color,
          opacity: areaOpacity,
          'data-curve': curve,
          'data-pc-stacked-area-series': series.key,
          'data-series-key': series.key,
        })
      );

      if (curve === 'linear') {
        const polyAttrs: Record<string, string | number> = {
          points: upperPts.map((p) => `${p.x},${p.y}`).join(' '),
          fill: 'none',
          stroke: color,
          'stroke-width': style.strokeWidth,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
          'data-series-key': series.key,
        };
        if (style.dasharray) {
          polyAttrs['stroke-dasharray'] = style.dasharray;
        }
        g.appendChild(createSvgEl('polyline', polyAttrs));
      } else {
        const pathAttrs: Record<string, string | number> = {
          d: buildCurveLinePath(upperPts, curve),
          fill: 'none',
          stroke: color,
          'stroke-width': style.strokeWidth,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
          'data-curve': curve,
          'data-series-key': series.key,
        };
        if (style.dasharray) {
          pathAttrs['stroke-dasharray'] = style.dasharray;
        }
        g.appendChild(createSvgEl('path', pathAttrs));
      }
    }

    if (data.length <= 120) {
      points.forEach((pt, i) => {
        const row = data[i]!;
        const category = xField ? row[xField] : i;
        const x = xs[i]!;
        const y = axisScale.map(pt.y1, plotH, 0);
        const pointKey = resolveDatumPointKey(row, fullSliceStartIndex + i, psCfg.keyField);
        const isPtSelected = psCfg.enabled && selectedPointKeys.has(pointKey);
        const sharePct = pt.isZeroTotal ? '0%' : `${(pt.share * 100).toFixed(1)}%`;
        const totalStr = ctx.formatVal(pt.monthTotal);
        const valStr = ctx.formatVal(pt.rawValue);
        const tip = isNormalizedArea
          ? `${String(category)}, ${series.label ?? series.key}: ${pt.isZeroTotal ? '0% (Zero-total month)' : `${sharePct} (${valStr} of ${totalStr})`}`
          : `${String(category)}, ${series.label ?? series.key}: ${valStr} (${pt.isZeroTotal ? '0% of 0 total' : `${sharePct} of ${totalStr}`})`;

        const ptEl = createMarkerSvgElement({
          shape: style.marker.visible ? style.marker.shape : 'circle',
          cx: x,
          cy: y,
          size: style.marker.visible ? (isPtSelected ? style.marker.size + 2 : style.marker.size) : 4.5,
          color: style.marker.visible ? color : 'transparent',
          hollow: style.marker.visible ? style.marker.hollow : false,
          seriesKey: series.key,
          opacity: style.marker.visible ? (isPtSelected ? 1 : 0.92) : 1,
          interactive: Boolean(ctx.options.onSelect || ctx.options.onDrillThrough || psCfg.enabled),
        });
        ptEl.setAttribute('data-pc-stacked-point', `${series.key}:${i}`);
        ptEl.setAttribute('data-pc-stack-y0', String(pt.y0));
        ptEl.setAttribute('data-pc-stack-y1', String(pt.y1));
        ptEl.setAttribute('data-pc-month-total', String(pt.monthTotal));
        ptEl.setAttribute('data-pc-zero-total', pt.isZeroTotal ? 'true' : 'false');

        ptEl.addEventListener('mousemove', (ev) => {
          if (!style.marker.visible) {
            ptEl.setAttribute('fill', color);
          }
          ctx.showTooltip(ev, tip);
        });
        ptEl.addEventListener('mouseleave', () => {
          if (!style.marker.visible) {
            ptEl.setAttribute('fill', 'transparent');
          }
          ctx.hideTooltip();
        });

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
            el: ptEl,
            key: pointKey,
            isSelected: isPtSelected,
            ariaLabel: tip,
            ctx,
            markList,
            onSingleSelect: onSingle,
            onDrillThrough: onDrill,
          });
          markList.push(ptEl);
        } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
          bindSelectableSvg(ptEl, tip, () => onSingle?.(), onDrill);
        }
        g.appendChild(ptEl);
      });
    }
  });
}
