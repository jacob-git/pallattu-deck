import {
  annotateAccessibleSvg,
  appendLegendItem,
  bindSelectableSvg,
  createSvgEl,
  describeArcSlice,
  toNumber,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export function renderPieOrDonutChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number,
  isDonut: boolean
): void {
  const xField = ctx.options.xField ?? '';
  const yField = ctx.options.yField ?? ctx.options.series?.[0]?.key ?? '';
  const palette = ctx.getPalette();
  const showLegend = ctx.options.showLegend ?? true;
  ctx.legendEl.style.display = showLegend ? 'flex' : 'none';

  const total = data.reduce((sum, row) => sum + Math.max(0, toNumber(row[yField])), 0);
  if (total <= 0) return;

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });
  annotateAccessibleSvg(
    svg,
    isDonut ? 'Donut chart' : 'Pie chart',
    `${data.length} slices totaling ${ctx.formatVal(total)}.`
  );

  const cx = width / 2;
  const cy = height / 2;
  const outerR = Math.max(24, Math.min(width, height) / 2 - 10);
  const innerR = isDonut ? outerR * 0.56 : 0;

  let currentAngle = 0;

  data.forEach((row, idx) => {
    const value = Math.max(0, toNumber(row[yField]));
    const category = xField ? row[xField] : idx;
    const pct = (value / total) * 100;
    const sweep = (value / total) * 360;
    const color = palette[idx % palette.length]!;

    const activeSelectedCategory = ctx.getSelectedCategory();
    const isSelected =
      activeSelectedCategory !== undefined &&
      activeSelectedCategory !== null &&
      activeSelectedCategory === category;
    const isDimmed =
      activeSelectedCategory !== undefined &&
      activeSelectedCategory !== null &&
      !isSelected;

    const slice = createSvgEl('path', {
      d: describeArcSlice(cx, cy, outerR, innerR, currentAngle, currentAngle + sweep),
      fill: color,
      stroke: 'var(--pd-surface, #ffffff)',
      'stroke-width': 1.5,
      opacity: isDimmed ? 0.35 : 0.94,
      style: ctx.options.onSelect ? 'cursor:pointer;transition:opacity 0.15s ease;' : '',
    });

    slice.addEventListener('mousemove', (ev) => {
      slice.setAttribute('opacity', '1');
      ctx.showTooltip(
        ev,
        `${String(category)}: ${ctx.formatVal(value)} (${pct.toFixed(1)}%)`
      );
    });
    slice.addEventListener('mouseleave', () => {
      slice.setAttribute('opacity', isDimmed ? '0.35' : '0.94');
      ctx.hideTooltip();
    });
    if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(
        slice,
        `${String(category)}: ${ctx.formatVal(value)} (${pct.toFixed(1)}%)`,
        () => {
          ctx.emitSelect({
            field: xField,
            value: category,
            seriesKey: yField,
            datum: row,
          });
        },
        ctx.options.onDrillThrough
          ? () => {
              ctx.emitDrillThrough({
                field: xField,
                value: category,
                seriesKey: yField,
                datum: row,
                chartType: ctx.options.type,
              });
            }
          : undefined
      );
    }

    svg.appendChild(slice);

    if (showLegend) {
      appendLegendItem(ctx.legendEl, `${String(category)} (${pct.toFixed(0)}%)`, color);
    }

    currentAngle += sweep;
  });

  ctx.canvasEl.appendChild(svg);
}
