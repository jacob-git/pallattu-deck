import { computeSunburstLayout } from './sunburst.js';
import {
  annotateAccessibleSvg,
  appendLegendItem,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

/** Renders a multi-level concentric partition sunburst chart with center total and contrast-checked labels. */
export function renderSunburstChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const cfg = ctx.options.sunburst;
  const palette = ctx.getPalette();
  const showLabels = cfg?.showLabels !== false;
  const showCenterTotal = cfg?.showCenterTotal !== false;
  const layout = computeSunburstLayout(data, ctx.options, width, height, palette);

  const showLegend = (ctx.options.showLegend ?? true) && layout.rootLegend.length > 0;
  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  if (layout.arcs.length === 0 || layout.totalValue <= 0) {
    ctx.legendEl.style.display = 'none';
    const empty = document.createElement('div');
    empty.style.display = 'flex';
    empty.style.alignItems = 'center';
    empty.style.justifyContent = 'center';
    empty.style.height = '100%';
    empty.style.fontSize = '13px';
    empty.style.color = 'var(--pd-text-muted, #64748b)';
    empty.textContent = ctx.options.messages?.noData ?? 'No positive values available';
    ctx.canvasEl.appendChild(empty);
    return;
  }

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    'data-pc-sunburst-depth': layout.maxDepth,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    'Sunburst chart',
    `${layout.arcs.length} hierarchy segments across ${layout.maxDepth} levels (${layout.hierarchyFields.join(' > ')}). Total ${ctx.formatVal(layout.totalValue)}.`
  );

  const g = createSvgEl('g');
  svg.appendChild(g);

  const activeSelectedCategory = ctx.getSelectedCategory();
  const hasSelection = activeSelectedCategory !== undefined && activeSelectedCategory !== null;

  for (const arc of layout.arcs) {
    if (!arc.pathD) continue;
    const isSelected =
      hasSelection &&
      (String(activeSelectedCategory) === arc.name ||
        arc.path.some((seg) => seg === String(activeSelectedCategory)));
    const isDimmed = hasSelection && !isSelected;
    const fieldName = layout.hierarchyFields[arc.depth - 1] ?? ctx.options.xField ?? 'category';

    const pathEl = createSvgEl('path', {
      d: arc.pathD,
      fill: arc.color,
      opacity: isDimmed ? 0.32 : arc.fillOpacity,
      stroke: isSelected ? 'var(--pd-text, #0f172a)' : 'var(--pd-surface, #ffffff)',
      'stroke-width': isSelected ? 2 : 1,
      'data-pc-sunburst-arc': arc.id,
      'data-depth': arc.depth,
      style:
        ctx.options.onSelect || ctx.options.onDrillThrough
          ? 'cursor:pointer;transition:opacity 0.14s ease;'
          : '',
    });

    const pctText = `${(arc.share * 100).toFixed(1)}%`;
    const tipText = `${arc.path.join(' > ')}: ${ctx.formatVal(arc.value)} (${pctText})`;

    pathEl.addEventListener('mousemove', (ev) => {
      pathEl.setAttribute('opacity', '1');
      ctx.showTooltip(ev, tipText);
    });
    pathEl.addEventListener('mouseleave', () => {
      pathEl.setAttribute('opacity', String(isDimmed ? 0.32 : arc.fillOpacity));
      ctx.hideTooltip();
    });

    if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(
        pathEl,
        tipText,
        () => {
          ctx.emitSelect({
            field: fieldName,
            value: arc.name,
            datum: arc.datum,
            records: arc.records,
          });
        },
        ctx.options.onDrillThrough
          ? () => {
              ctx.emitDrillThrough({
                field: fieldName,
                value: arc.name,
                datum: arc.datum,
                records: arc.records,
                chartType: ctx.options.type,
              });
            }
          : undefined
      );
    }

    g.appendChild(pathEl);

    if (showLabels && arc.canLabel) {
      const lbl = createSvgEl('text', {
        x: arc.labelX,
        y: arc.labelY + 3.5,
        'text-anchor': 'middle',
        fill: arc.textColor,
        'font-size': 10,
        'font-weight': 600,
        'pointer-events': 'none',
        'data-pc-sunburst-label': arc.id,
      });
      lbl.textContent = arc.name.length > 10 ? `${arc.name.slice(0, 9)}…` : arc.name;
      g.appendChild(lbl);
    }
  }

  if (showCenterTotal && layout.innerRadius >= 22) {
    const totalEl = createSvgEl('text', {
      x: layout.cx,
      y: layout.cy + 2,
      'text-anchor': 'middle',
      fill: 'var(--pd-text, #0f172a)',
      'font-size': Math.max(11, Math.min(16, Math.round(layout.innerRadius * 0.34))),
      'font-weight': 700,
      'pointer-events': 'none',
      'data-pc-sunburst-total': 'true',
    });
    totalEl.textContent = ctx.formatVal(layout.totalValue);
    g.appendChild(totalEl);

    const capEl = createSvgEl('text', {
      x: layout.cx,
      y: layout.cy + 16,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 9.5,
      'pointer-events': 'none',
    });
    capEl.textContent = 'Total';
    g.appendChild(capEl);
  }

  if (showLegend) {
    for (const item of layout.rootLegend) {
      appendLegendItem(ctx.legendEl, item.name, item.color);
    }
  }

  ctx.canvasEl.appendChild(svg);
}
