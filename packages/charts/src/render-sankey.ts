import { computeSankeyLayout } from './sankey.js';
import {
  annotateAccessibleSvg,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

export function renderSankeyChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  ctx.legendEl.style.display = 'none';
  const layout = computeSankeyLayout(
    data,
    {
      xField: ctx.options.xField,
      yField: ctx.options.yField,
      valueField: ctx.options.valueField,
      colors: ctx.getPalette(),
      sankey: ctx.options.sankey,
    },
    width,
    height
  );

  if (layout.nodes.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText =
      'display:flex;align-items:center;justify-content:center;height:100%;font-size:13px;color:var(--pd-text-muted, #64748b)';
    empty.textContent = ctx.options.messages?.noData ?? 'No positive flow links to display';
    ctx.canvasEl.appendChild(empty);
    return;
  }

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    class: 'pc-chart-svg pc-sankey-svg',
  });
  svg.style.display = 'block';
  svg.style.width = '100%';
  svg.style.height = '100%';

  const sOpts = ctx.options.sankey ?? {};
  const sourceField = sOpts.sourceField ?? ctx.options.xField ?? 'source';
  const targetField = sOpts.targetField ?? 'target';
  const baseLinkOpacity = Math.max(0.15, Math.min(0.9, sOpts.linkOpacity ?? 0.42));
  const showValues = sOpts.showValues !== false;
  const selected = ctx.getSelectedCategory();
  const hasSelection = selected !== undefined && selected !== null && selected !== '';
  const selectedStr = hasSelection ? String(selected) : '';

  const linksGroup = createSvgEl('g', { class: 'pc-sankey-links' });
  const linkEls: Array<{ el: SVGPathElement; source: string; target: string }> = [];

  for (const link of layout.links) {
    const isMatch =
      hasSelection &&
      (link.source === selectedStr ||
        link.target === selectedStr ||
        `${link.source} -> ${link.target}` === selectedStr);
    const linkOpacity = hasSelection ? (isMatch ? 0.78 : 0.14) : baseLinkOpacity;
    const pathEl = createSvgEl('path', {
      d: link.ribbonPath,
      fill: link.color,
      'fill-opacity': linkOpacity,
      stroke: isMatch ? link.color : 'none',
      'stroke-width': isMatch ? 1 : 0,
      'data-pc-sankey-link': `${link.source} -> ${link.target}`,
      'data-pc-sankey-value': String(link.value),
      style: 'cursor:pointer;transition:fill-opacity 120ms ease;',
    });

    const formatted = ctx.formatVal(link.value);
    const label = `${link.source} -> ${link.target}: ${formatted}`;
    const activate = () => {
      const nextCat =
        hasSelection && selectedStr === link.source ? undefined : link.source;
      ctx.emitSelect({
        field: sourceField,
        value: nextCat,
        seriesKey: link.target,
        datum: link.records[0] ?? {},
        records: link.records,
      });
    };
    const drill = () => {
      ctx.emitDrillThrough({
        field: sourceField,
        value: link.source,
        seriesKey: link.target,
        datum: link.records[0] ?? {},
        chartType: 'sankey',
        records: link.records,
      });
    };

    bindSelectableSvg(pathEl, label, activate, drill);
    pathEl.addEventListener('mouseenter', (ev) => {
      ctx.showTooltip(ev as MouseEvent, label);
      for (const entry of linkEls) {
        entry.el.setAttribute(
          'fill-opacity',
          entry.el === pathEl ? '0.82' : '0.16'
        );
      }
    });
    pathEl.addEventListener('mouseleave', () => {
      ctx.hideTooltip();
      for (const entry of linkEls) {
        const matchSel =
          hasSelection &&
          (entry.source === selectedStr || entry.target === selectedStr);
        entry.el.setAttribute(
          'fill-opacity',
          String(hasSelection ? (matchSel ? 0.78 : 0.14) : baseLinkOpacity)
        );
      }
    });

    linkEls.push({ el: pathEl, source: link.source, target: link.target });
    linksGroup.appendChild(pathEl);
  }
  svg.appendChild(linksGroup);

  const nodesGroup = createSvgEl('g', { class: 'pc-sankey-nodes' });
  const maxCol = Math.max(0, layout.columnCount - 1);

  for (const node of layout.nodes) {
    const isNodeSelected = hasSelection && node.name === selectedStr;
    const nodeOpacity = hasSelection ? (isNodeSelected ? 1 : 0.45) : 0.96;
    const rect = createSvgEl('rect', {
      x: node.x0.toFixed(2),
      y: node.y0.toFixed(2),
      width: (node.x1 - node.x0).toFixed(2),
      height: Math.max(4, node.y1 - node.y0).toFixed(2),
      rx: 2,
      fill: node.color,
      'fill-opacity': nodeOpacity,
      stroke: isNodeSelected ? 'var(--pd-text, #0f172a)' : 'var(--pd-surface, #ffffff)',
      'stroke-width': isNodeSelected ? 2 : 1,
      'data-pc-sankey-node': node.name,
      style: 'cursor:pointer;',
    });

    const formatted = ctx.formatVal(node.value);
    const aria = `${node.name}: ${formatted}`;
    const nodeField = node.outValue === 0 && node.inValue > 0 ? targetField : sourceField;
    bindSelectableSvg(
      rect,
      aria,
      () =>
        ctx.emitSelect({
          field: nodeField,
          value: isNodeSelected ? undefined : node.name,
          datum: node.records[0] ?? {},
          records: node.records,
        }),
      () =>
        ctx.emitDrillThrough({
          field: nodeField,
          value: node.name,
          datum: node.records[0] ?? {},
          chartType: 'sankey',
          records: node.records,
        })
    );
    rect.addEventListener('mouseenter', (ev) => ctx.showTooltip(ev as MouseEvent, aria));
    rect.addEventListener('mouseleave', () => ctx.hideTooltip());
    nodesGroup.appendChild(rect);

    const placeLeft = node.column > 0 && node.column === maxCol;
    const textX = placeLeft ? node.x0 - 6 : node.x1 + 6;
    const textAnchor = placeLeft ? 'end' : 'start';
    const centerY = (node.y0 + node.y1) / 2;

    const labelEl = createSvgEl('text', {
      x: textX.toFixed(2),
      y: (centerY + 4).toFixed(2),
      'text-anchor': textAnchor,
      fill: 'var(--pd-text, #0f172a)',
      'font-size': '11px',
      'font-weight': '600',
      'pointer-events': 'none',
    });
    labelEl.textContent = showValues ? `${node.name} (${formatted})` : node.name;
    nodesGroup.appendChild(labelEl);
  }
  svg.appendChild(nodesGroup);

  const title = ctx.options.caption ?? 'Sankey flow diagram';
  const desc = `${layout.nodes.length} nodes across ${layout.columnCount} stages, ${layout.links.length} weighted flows totaling ${ctx.formatVal(layout.totalFlow)}.`;
  annotateAccessibleSvg(svg, title, desc);
  ctx.canvasEl.appendChild(svg);
}
