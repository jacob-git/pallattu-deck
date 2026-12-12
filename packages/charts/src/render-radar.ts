import { computeRadarLayout } from './radar.js';
import {
  buildSeriesColorMap,
  getVisibleSeries,
  reconcileHiddenSeries,
  toggleHiddenSeries,
} from './series-state.js';
import {
  annotateAccessibleSvg,
  appendLegendItem,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

/** Renders a multi-axis radar/spider chart with polygonal or circular grid rings and legend toggling. */
export function renderRadarChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const xField = ctx.options.xField ?? '';
  const allSeries = ctx.resolveSeries();
  if (allSeries.length === 0 || data.length === 0) return;

  const hiddenSeries = reconcileHiddenSeries(allSeries, ctx.getHiddenSeries());
  ctx.setHiddenSeries(hiddenSeries);
  const seriesList = getVisibleSeries(allSeries, hiddenSeries);
  const palette = ctx.getPalette();
  const seriesColorMap = buildSeriesColorMap(allSeries, palette);

  const showGrid = ctx.options.showGrid ?? true;
  const showLegend = ctx.options.showLegend ?? allSeries.length > 1;
  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  const radarCfg = ctx.options.radar;
  const fillOpacity =
    typeof radarCfg?.fillOpacity === 'number' && Number.isFinite(radarCfg.fillOpacity)
      ? Math.max(0, Math.min(1, radarCfg.fillOpacity))
      : 0.2;
  const showMarkers = radarCfg?.showMarkers !== false;
  const showLevelLabels = radarCfg?.showLevelLabels !== false;

  const layout = computeRadarLayout(
    data,
    seriesList,
    xField,
    width,
    height,
    ctx.options,
    seriesColorMap,
    palette
  );

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    'data-pc-radar-shape': layout.gridShape,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    'Radar chart',
    `${data.length} axes (${layout.spokes.map((s) => s.label).join(', ')}) across ${seriesList.length} visible series (${seriesList.map((s) => s.label ?? s.key).join(', ')}). Range ${ctx.formatVal(layout.scale.domain[0])} to ${ctx.formatVal(layout.scale.domain[1])}.`
  );

  const g = createSvgEl('g');
  svg.appendChild(g);

  // Concentric rings
  if (showGrid) {
    for (const ring of layout.rings) {
      if (layout.gridShape === 'circle' || layout.spokes.length < 3) {
        g.appendChild(
          createSvgEl('circle', {
            cx: layout.cx,
            cy: layout.cy,
            r: ring.radius,
            fill: 'none',
            stroke: 'var(--pd-border, #e2e8f0)',
            'stroke-width': 1,
            'data-pc-radar-grid-ring': ring.level,
          })
        );
      } else {
        g.appendChild(
          createSvgEl('polygon', {
            points: ring.polygonPoints,
            fill: 'none',
            stroke: 'var(--pd-border, #e2e8f0)',
            'stroke-width': 1,
            'data-pc-radar-grid-ring': ring.level,
          })
        );
      }
      if (showLevelLabels) {
        const lbl = createSvgEl('text', {
          x: layout.cx + 4,
          y: layout.cy - ring.radius + 3,
          fill: 'var(--pd-text-muted, #64748b)',
          'font-size': 10,
          'pointer-events': 'none',
        });
        lbl.textContent = ctx.formatVal(ring.value);
        g.appendChild(lbl);
      }
    }
  }

  // Axis spokes & category labels
  for (const sp of layout.spokes) {
    if (showGrid) {
      g.appendChild(
        createSvgEl('line', {
          x1: layout.cx,
          y1: layout.cy,
          x2: sp.outerX,
          y2: sp.outerY,
          stroke: 'var(--pd-border, #e2e8f0)',
          'stroke-width': 1,
          'data-pc-radar-spoke': sp.label,
        })
      );
    }
    const lbl = createSvgEl('text', {
      x: sp.labelX,
      y: sp.labelY,
      'text-anchor': sp.textAnchor,
      'dominant-baseline': sp.dominantBaseline,
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
      'font-weight': 500,
    });
    lbl.textContent = sp.label;
    g.appendChild(lbl);
  }

  const activeSelectedCategory = ctx.getSelectedCategory();
  const hasSelection = activeSelectedCategory !== undefined && activeSelectedCategory !== null;

  // Series polygons & vertex points
  for (const poly of layout.seriesPolygons) {
    if (poly.hasMissing) {
      for (const pathD of poly.segmentPaths) {
        g.appendChild(
          createSvgEl('path', {
            d: pathD,
            fill: 'none',
            stroke: poly.color,
            'stroke-width': 2,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'data-pc-radar-series': poly.seriesKey,
          })
        );
      }
    } else if (poly.vertices.length >= 3) {
      g.appendChild(
        createSvgEl('polygon', {
          points: poly.pointsAttr,
          fill: poly.color,
          'fill-opacity': fillOpacity,
          stroke: poly.color,
          'stroke-width': 2,
          'stroke-linejoin': 'round',
          'data-pc-radar-series': poly.seriesKey,
        })
      );
    } else if (poly.vertices.length === 2) {
      g.appendChild(
        createSvgEl('polyline', {
          points: poly.pointsAttr,
          fill: 'none',
          stroke: poly.color,
          'stroke-width': 2,
          'data-pc-radar-series': poly.seriesKey,
        })
      );
    }

    for (const v of poly.vertices) {
      if (v.missing || v.value === null) continue;
      const isSelected = hasSelection && activeSelectedCategory === v.category;
      const isDimmed = hasSelection && !isSelected;
      const tipText = `${String(v.category)} (${poly.seriesLabel}): ${ctx.formatVal(v.value)}`;

      const marker = createSvgEl('circle', {
        cx: v.x,
        cy: v.y,
        r: showMarkers ? (isSelected ? 5.5 : 4) : 6,
        fill: showMarkers ? poly.color : 'transparent',
        stroke: showMarkers ? 'var(--pd-surface, #ffffff)' : 'none',
        'stroke-width': showMarkers ? 1.5 : 0,
        opacity: showMarkers ? (isDimmed ? 0.35 : 0.95) : 1,
        'data-pc-radar-point': `${poly.seriesKey}:${v.axisIndex}`,
        'data-series-key': poly.seriesKey,
        style:
          ctx.options.onSelect || ctx.options.onDrillThrough
            ? 'cursor:pointer;transition:r 0.12s ease;'
            : '',
      });

      marker.addEventListener('mousemove', (ev) => {
        if (showMarkers) marker.setAttribute('r', '5.5');
        ctx.showTooltip(ev, tipText);
      });
      marker.addEventListener('mouseleave', () => {
        if (showMarkers) marker.setAttribute('r', isSelected ? '5.5' : '4');
        ctx.hideTooltip();
      });

      if (ctx.options.onSelect || ctx.options.onDrillThrough) {
        bindSelectableSvg(
          marker,
          tipText,
          () => {
            ctx.emitSelect({
              field: xField,
              value: v.category,
              seriesKey: poly.seriesKey,
              datum: v.datum,
            });
          },
          ctx.options.onDrillThrough
            ? () => {
                ctx.emitDrillThrough({
                  field: xField,
                  value: v.category,
                  seriesKey: poly.seriesKey,
                  datum: v.datum,
                  chartType: ctx.options.type,
                });
              }
            : undefined
        );
      }
      g.appendChild(marker);
    }
  }

  if (showLegend) {
    allSeries.forEach((series, idx) => {
      const isHidden = hiddenSeries.has(series.key);
      const color = seriesColorMap.get(series.key) ?? palette[idx % palette.length]!;
      appendLegendItem(
        ctx.legendEl,
        series.label ?? series.key,
        color,
        allSeries.length > 1
          ? {
              hidden: isHidden,
              onToggle: () => {
                ctx.setHiddenSeries(toggleHiddenSeries(allSeries, ctx.getHiddenSeries(), series.key));
                ctx.rerender();
              },
            }
          : undefined
      );
    });
  }

  ctx.canvasEl.appendChild(svg);
}
