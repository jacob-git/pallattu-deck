import { computeGeoMapLayout } from './geo-map.js';
import {
  annotateAccessibleSvg,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export function renderGeoMapChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  ctx.legendEl.style.display = 'none';
  const gOpts = ctx.options.geoMap ?? {};
  const layout = computeGeoMapLayout(
    data,
    {
      xField: ctx.options.xField,
      yField: ctx.options.yField,
      valueField: ctx.options.valueField,
      sizeField: ctx.options.sizeField,
      geoMap: gOpts,
    },
    width,
    height
  );

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    class: 'pc-chart-svg pc-geomap-svg',
  });
  svg.style.display = 'block';
  svg.style.width = '100%';
  svg.style.height = '100%';

  const palette = ctx.getPalette();
  const pointColor = palette[0] ?? '#2563eb';
  const regionField = gOpts.regionField ?? ctx.options.xField ?? 'region';
  const labelField = gOpts.labelField ?? regionField;
  const selected = ctx.getSelectedCategory();
  const hasSelection = selected !== undefined && selected !== null && selected !== '';
  const selectedStr = hasSelection ? String(selected) : '';

  const regionsGroup = createSvgEl('g', { class: 'pc-geomap-regions' });
  for (const reg of layout.regions) {
    if (!reg.pathD) continue;
    const isSel = hasSelection && (reg.id === selectedStr || reg.name === selectedStr);
    const fillOpacity =
      layout.mode === 'points'
        ? 0.5
        : hasSelection
          ? isSel
            ? 1
            : 0.35
          : reg.matched
            ? 0.92
            : 0.7;
    const pathEl = createSvgEl('path', {
      d: reg.pathD,
      fill: layout.mode === 'points' ? 'var(--pd-surface-subtle, #f1f5f9)' : reg.fill,
      'fill-opacity': fillOpacity,
      stroke: isSel ? 'var(--pd-text, #0f172a)' : 'var(--pd-border, #cbd5e1)',
      'stroke-width': isSel ? 2 : 1,
      'data-pc-geo-region': reg.id,
      style: layout.mode === 'choropleth' && reg.matched ? 'cursor:pointer;' : '',
    });

    if (layout.mode === 'choropleth') {
      const valText = reg.value !== null ? ctx.formatVal(reg.value) : 'No data';
      const tip = `${reg.name}: ${valText}`;
      if (reg.matched) {
        bindSelectableSvg(
          pathEl,
          tip,
          () =>
            ctx.emitSelect({
              field: regionField,
              value: isSel ? undefined : reg.id,
              datum: reg.records[0] ?? {},
              records: reg.records,
            }),
          () =>
            ctx.emitDrillThrough({
              field: regionField,
              value: reg.id,
              datum: reg.records[0] ?? {},
              chartType: 'geoMap',
              records: reg.records,
            })
        );
      }
      pathEl.addEventListener('mouseenter', (ev) => ctx.showTooltip(ev as MouseEvent, tip));
      pathEl.addEventListener('mouseleave', () => ctx.hideTooltip());
    }
    regionsGroup.appendChild(pathEl);

    if (gOpts.showLabels && layout.mode === 'choropleth') {
      const txt = createSvgEl('text', {
        x: reg.centroidX.toFixed(1),
        y: reg.centroidY.toFixed(1),
        'text-anchor': 'middle',
        fill: 'var(--pd-text, #0f172a)',
        'font-size': '10px',
        'font-weight': '600',
        'pointer-events': 'none',
      });
      txt.textContent = reg.name;
      regionsGroup.appendChild(txt);
    }
  }
  svg.appendChild(regionsGroup);

  if (layout.mode === 'points') {
    const ptsGroup = createSvgEl('g', { class: 'pc-geomap-points' });
    for (const pt of layout.points) {
      const isSel = hasSelection && pt.label === selectedStr;
      const circle = createSvgEl('circle', {
        cx: pt.x.toFixed(2),
        cy: pt.y.toFixed(2),
        r: pt.radius.toFixed(2),
        fill: pointColor,
        'fill-opacity': hasSelection ? (isSel ? 0.96 : 0.35) : 0.82,
        stroke: isSel ? 'var(--pd-text, #0f172a)' : 'var(--pd-surface, #ffffff)',
        'stroke-width': isSel ? 2 : 1.5,
        'data-pc-geo-point': pt.label,
        style: 'cursor:pointer;',
      });
      const tip = `${pt.label} (${pt.lat.toFixed(1)}, ${pt.lon.toFixed(1)}): ${ctx.formatVal(pt.value)}`;
      bindSelectableSvg(
        circle,
        tip,
        () =>
          ctx.emitSelect({
            field: labelField,
            value: isSel ? undefined : pt.label,
            datum: pt.record,
            records: [pt.record],
          }),
        () =>
          ctx.emitDrillThrough({
            field: labelField,
            value: pt.label,
            datum: pt.record,
            chartType: 'geoMap',
            records: [pt.record],
          })
      );
      circle.addEventListener('mouseenter', (ev) => ctx.showTooltip(ev as MouseEvent, tip));
      circle.addEventListener('mouseleave', () => ctx.hideTooltip());
      ptsGroup.appendChild(circle);

      if (gOpts.showLabels) {
        const lbl = createSvgEl('text', {
          x: pt.x.toFixed(1),
          y: (pt.y - pt.radius - 4).toFixed(1),
          'text-anchor': 'middle',
          fill: 'var(--pd-text, #0f172a)',
          'font-size': '10px',
          'font-weight': '600',
          'pointer-events': 'none',
        });
        lbl.textContent = pt.label;
        ptsGroup.appendChild(lbl);
      }
    }
    svg.appendChild(ptsGroup);
  }

  if (gOpts.showLegend !== false && layout.mode === 'choropleth') {
    const gradId = `pc-geo-grad-${Math.random().toString(36).slice(2, 8)}`;
    const defs = createSvgEl('defs');
    const grad = createSvgEl('linearGradient', { id: gradId, x1: '0%', x2: '100%' });
    layout.legendStops.forEach((c, idx) => {
      const offset = `${(idx / Math.max(1, layout.legendStops.length - 1)) * 100}%`;
      grad.appendChild(createSvgEl('stop', { offset, 'stop-color': c }));
    });
    defs.appendChild(grad);
    svg.appendChild(defs);

    const legendY = height - 28;
    const barW = Math.min(160, Math.max(90, width * 0.28));
    const barX = 14;
    svg.appendChild(
      createSvgEl('rect', {
        x: barX,
        y: legendY,
        width: barW,
        height: 8,
        rx: 3,
        fill: `url(#${gradId})`,
        stroke: 'var(--pd-border, #cbd5e1)',
        'stroke-width': 0.75,
      })
    );
    const minLbl = createSvgEl('text', {
      x: barX,
      y: height - 8,
      'font-size': '10px',
      fill: 'var(--pd-text-muted, #64748b)',
    });
    minLbl.textContent = ctx.formatVal(layout.domain[0]);
    const maxLbl = createSvgEl('text', {
      x: barX + barW,
      y: height - 8,
      'text-anchor': 'end',
      'font-size': '10px',
      fill: 'var(--pd-text-muted, #64748b)',
    });
    maxLbl.textContent = ctx.formatVal(layout.domain[1]);
    svg.append(minLbl, maxLbl);
  }

  const issueMessages: string[] = [];
  if (layout.mode === 'choropleth' && layout.unmatchedRowCount > 0) {
    const preview = layout.unmatchedKeys.slice(0, 2).join(', ');
    issueMessages.push(
      `${layout.unmatchedRowCount} unmatched ${layout.unmatchedRowCount === 1 ? 'key' : 'keys'}${preview ? `: ${preview}` : ''}`
    );
  }
  if (layout.mode === 'points' && layout.missingCoordCount > 0) {
    issueMessages.push(
      `${layout.missingCoordCount} row${layout.missingCoordCount === 1 ? '' : 's'} missing valid coordinates`
    );
  }
  if (gOpts.showDiagnostics !== false && issueMessages.length > 0) {
    const diagText = issueMessages.join(' | ');
    const badgeW = Math.min(width - 24, Math.max(150, diagText.length * 6.1 + 20));
    const bx = Math.max(12, width - badgeW - 12);
    const by = height - 28;
    const group = createSvgEl('g', { 'data-pc-geo-diagnostics': 'true' });
    group.appendChild(
      createSvgEl('rect', {
        x: bx.toFixed(1),
        y: by.toFixed(1),
        width: badgeW.toFixed(1),
        height: 20,
        rx: 4,
        fill: 'var(--pd-surface-subtle, #fef3c7)',
        stroke: '#d97706',
        'stroke-width': 1,
      })
    );
    const txt = createSvgEl('text', {
      x: (bx + 8).toFixed(1),
      y: (by + 13.5).toFixed(1),
      'font-size': '10.5px',
      fill: 'var(--pd-text, #92400e)',
    });
    txt.textContent = diagText;
    group.appendChild(txt);
    svg.appendChild(group);
  }

  const title = ctx.options.caption ?? (layout.mode === 'points' ? 'Geographic point map' : 'Geographic choropleth map');
  const desc =
    layout.mode === 'points'
      ? `${layout.points.length} plotted points (${layout.missingCoordCount} rows missing coordinates).`
      : `${layout.regions.filter((r) => r.matched).length} of ${layout.regions.length} regions matched (${layout.unmatchedRowCount} unmatched).`;
  annotateAccessibleSvg(svg, title, desc);
  ctx.canvasEl.appendChild(svg);
}
