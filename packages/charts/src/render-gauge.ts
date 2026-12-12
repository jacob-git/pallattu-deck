import {
  computeGaugeLayout,
  describeArcRingPath,
  polarToCartesian,
} from './gauge.js';
import {
  annotateAccessibleSvg,
  appendLegendItem,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

/** Renders a radial arc or semi-circle gauge chart with optional bands, target marker, and needle. */
export function renderGaugeChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const gaugeCfg = ctx.options.gauge;
  const palette = ctx.getPalette();
  const layout = computeGaugeLayout(data, ctx.options, palette);

  const showBandLegend =
    (ctx.options.showLegend ?? true) &&
    gaugeCfg?.showBandLegend !== false &&
    layout.bands.length > 0;
  ctx.legendEl.style.display = showBandLegend ? 'flex' : 'none';

  if (!layout.hasValue) {
    const empty = document.createElement('div');
    empty.style.display = 'flex';
    empty.style.alignItems = 'center';
    empty.style.justifyContent = 'center';
    empty.style.height = '100%';
    empty.style.fontSize = '13px';
    empty.style.color = 'var(--pd-text-muted, #64748b)';
    empty.textContent = ctx.options.messages?.noData ?? 'No data available';
    ctx.canvasEl.appendChild(empty);
    return;
  }

  const sweep = layout.endAngle - layout.startAngle;
  const isSemi = layout.startAngle >= -185 && layout.endAngle <= 5 && sweep <= 190;
  const hasBands = layout.bands.length > 0;
  const bandMargin = hasBands ? 12 : 4;
  const textReserve = isSemi ? (layout.subtext ? 62 : layout.label ? 48 : 34) : 26;

  const cx = width / 2;
  const cy = isSemi
    ? Math.max(76, height - textReserve)
    : Math.round(height * 0.5);
  const maxVertR = isSemi
    ? cy - 18 - bandMargin
    : Math.min(cy - 18 - bandMargin, height - cy - (layout.subtext ? 34 : 22));
  const outerR = Math.max(34, Math.min(width * 0.4 - bandMargin, maxVertR));
  const innerR = Math.round(outerR * 0.68);

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });

  const formattedValue = ctx.formatVal(layout.value);
  const targetSummary =
    layout.target !== null ? ` vs target ${ctx.formatVal(layout.target)}` : '';
  const bandSummary =
    layout.bands.length > 0
      ? ` Threshold bands: ${layout.bands.map((b) => `${b.label} up to ${ctx.formatVal(b.to)}`).join(', ')}.`
      : '';
  annotateAccessibleSvg(
    svg,
    layout.label ? `${layout.label} gauge` : 'Gauge chart',
    `${layout.label ? `${layout.label}: ` : ''}${formattedValue}${targetSummary} on scale ${ctx.formatVal(layout.min)} to ${ctx.formatVal(layout.max)} (${Math.round(layout.percent * 100)}%).${bandSummary}`
  );

  // Track background arc
  const trackD = describeArcRingPath(cx, cy, innerR, outerR, layout.startAngle, layout.endAngle);
  if (trackD) {
    svg.appendChild(
      createSvgEl('path', {
        d: trackD,
        fill: 'var(--pd-surface-subtle, #e2e8f0)',
        'data-pc-gauge-track': 'true',
      })
    );
  }

  // Optional outer threshold bands
  if (hasBands) {
    const bandInner = outerR + 3;
    const bandOuter = outerR + 8;
    for (const band of layout.bands) {
      const bd = describeArcRingPath(cx, cy, bandInner, bandOuter, band.startAngle, band.endAngle);
      if (!bd) continue;
      svg.appendChild(
        createSvgEl('path', {
          d: bd,
          fill: band.color,
          opacity: 0.88,
          'data-pc-gauge-band': band.label,
        })
      );
    }
  }

  // Active value arc
  const hitGroup = createSvgEl('g', {
    style: ctx.options.onSelect || ctx.options.onDrillThrough ? 'cursor:pointer;' : '',
  });
  if (layout.valueAngle > layout.startAngle + 0.01) {
    const valD = describeArcRingPath(cx, cy, innerR, outerR, layout.startAngle, layout.valueAngle);
    if (valD) {
      hitGroup.appendChild(
        createSvgEl('path', {
          d: valD,
          fill: layout.activeColor,
          'data-pc-gauge-value-arc': 'true',
        })
      );
    }
  } else {
    // Invisible hit arc when value equals min so focus/hover still works
    hitGroup.appendChild(
      createSvgEl('path', {
        d: trackD,
        fill: 'transparent',
        'data-pc-gauge-value-arc': 'true',
      })
    );
  }

  // Optional needle
  if (gaugeCfg?.showNeedle !== false) {
    const tip = polarToCartesian(cx, cy, outerR - 4, layout.valueAngle);
    const leftBase = polarToCartesian(cx, cy, 4.5, layout.valueAngle - 90);
    const rightBase = polarToCartesian(cx, cy, 4.5, layout.valueAngle + 90);
    hitGroup.appendChild(
      createSvgEl('polygon', {
        points: `${leftBase.x},${leftBase.y} ${tip.x},${tip.y} ${rightBase.x},${rightBase.y}`,
        fill: 'var(--pd-text, #0f172a)',
        opacity: 0.9,
        'data-pc-gauge-needle': 'true',
      })
    );
    hitGroup.appendChild(
      createSvgEl('circle', {
        cx,
        cy,
        r: 5.5,
        fill: 'var(--pd-text, #0f172a)',
        'data-pc-gauge-hub': 'true',
      })
    );
  }

  // Target marker line
  if (layout.targetAngle !== null) {
    const tIn = polarToCartesian(cx, cy, innerR - 4, layout.targetAngle);
    const tOut = polarToCartesian(cx, cy, outerR + (hasBands ? 9 : 4), layout.targetAngle);
    hitGroup.appendChild(
      createSvgEl('line', {
        x1: tIn.x,
        y1: tIn.y,
        x2: tOut.x,
        y2: tOut.y,
        stroke: 'var(--pd-text, #0f172a)',
        'stroke-width': 2.5,
        'stroke-linecap': 'round',
        'data-pc-gauge-target': 'true',
      })
    );
  }

  const tipText = `${layout.label || 'Value'}: ${formattedValue}${layout.target !== null ? ` (Target: ${ctx.formatVal(layout.target)})` : ''}`;
  hitGroup.addEventListener('mousemove', (ev) => {
    ctx.showTooltip(ev, tipText);
  });
  hitGroup.addEventListener('mouseleave', () => {
    ctx.hideTooltip();
  });

  if (ctx.options.onSelect || ctx.options.onDrillThrough) {
    const selectField = ctx.options.xField || ctx.options.yField || 'value';
    const selectValue =
      ctx.options.xField && layout.datum[ctx.options.xField] !== undefined
        ? layout.datum[ctx.options.xField]
        : layout.label || layout.value;
    bindSelectableSvg(
      hitGroup,
      tipText,
      () => {
        ctx.emitSelect({
          field: selectField,
          value: selectValue,
          datum: layout.datum,
        });
      },
      ctx.options.onDrillThrough
        ? () => {
            ctx.emitDrillThrough({
              field: selectField,
              value: selectValue,
              datum: layout.datum,
              chartType: ctx.options.type,
            });
          }
        : undefined
    );
  }
  svg.appendChild(hitGroup);

  // Min & max endpoint tick labels
  if (gaugeCfg?.showTicks !== false) {
    const tickR = outerR + (hasBands ? 18 : 13);
    const minPt = polarToCartesian(cx, cy, tickR, layout.startAngle);
    const maxPt = polarToCartesian(cx, cy, tickR, layout.endAngle);
    const minLbl = createSvgEl('text', {
      x: minPt.x,
      y: minPt.y + (isSemi ? 10 : 4),
      'text-anchor': isSemi ? 'middle' : 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10,
      'data-pc-gauge-min-tick': 'true',
    });
    minLbl.textContent = ctx.formatVal(layout.min);
    svg.appendChild(minLbl);

    const maxLbl = createSvgEl('text', {
      x: maxPt.x,
      y: maxPt.y + (isSemi ? 10 : 4),
      'text-anchor': isSemi ? 'middle' : 'start',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10,
      'data-pc-gauge-max-tick': 'true',
    });
    maxLbl.textContent = ctx.formatVal(layout.max);
    svg.appendChild(maxLbl);
  }

  // Primary value, label, and subtext
  const valueY = isSemi
    ? cy + (gaugeCfg?.showNeedle !== false ? 22 : -4)
    : cy + (gaugeCfg?.showNeedle !== false ? Math.max(24, innerR * 0.45) : 6);
  const valueEl = createSvgEl('text', {
    x: cx,
    y: valueY,
    'text-anchor': 'middle',
    fill: 'var(--pd-text, #0f172a)',
    'font-size': Math.max(16, Math.min(24, Math.round(outerR * 0.24))),
    'font-weight': 700,
    'data-pc-gauge-value': 'true',
  });
  valueEl.textContent = formattedValue;
  svg.appendChild(valueEl);

  if (layout.label) {
    const lblEl = createSvgEl('text', {
      x: cx,
      y: valueY + 17,
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 12,
      'font-weight': 600,
      'data-pc-gauge-label': 'true',
    });
    lblEl.textContent = layout.label;
    svg.appendChild(lblEl);
  }

  if (layout.subtext) {
    const subEl = createSvgEl('text', {
      x: cx,
      y: valueY + (layout.label ? 32 : 17),
      'text-anchor': 'middle',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
      'data-pc-gauge-subtext': 'true',
    });
    subEl.textContent = layout.subtext;
    svg.appendChild(subEl);
  }

  if (showBandLegend) {
    for (const band of layout.bands) {
      appendLegendItem(
        ctx.legendEl,
        `${band.label} (<= ${ctx.formatVal(band.to)})`,
        band.color
      );
    }
  }

  ctx.canvasEl.appendChild(svg);
}
