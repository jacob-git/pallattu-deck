import { formatChartValue } from './format.js';
import { resolveDatumPointKey, resolvePointSelectionConfig } from './point-selection.js';
import { bindPointSelectionMark } from './point-selection-ui.js';
import {
  annotateAccessibleSvg,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import {
  computeTreemapLayout,
  getContrastingTextColor,
  getTreemapColorStops,
  muteTreemapColor,
  resolveTreemapColor,
} from './treemap.js';
import type { ChartDatum } from './types.js';

let treemapGradSeq = 0;

function truncateLabel(text: string, maxWidthPx: number, charPx = 6.6): string {
  const maxChars = Math.max(2, Math.floor(maxWidthPx / charPx));
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

export function renderTreemapChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  const layout = computeTreemapLayout(data, ctx.options, { width, height });
  const { hierarchy, groups, leaves, legendRect } = layout;
  ctx.legendEl.style.display = 'none';

  if (leaves.length === 0 || hierarchy.root.value <= 0) return;

  const palette = ctx.getPalette();
  const leafField = hierarchy.hierarchyFields[hierarchy.hierarchyFields.length - 1] ?? 'category';
  const colorField = hierarchy.colorField;
  const colorScale = ctx.options.treemap?.colorScale ?? 'diverging';

  const formatColorMetric = (v: number): string => {
    const spec = ctx.options.treemap?.colorFormat;
    if (spec) {
      const withLocale =
        typeof spec === 'string'
          ? ctx.options.locale
            ? { type: spec, locale: ctx.options.locale }
            : spec
          : spec.locale || !ctx.options.locale
            ? spec
            : { ...spec, locale: ctx.options.locale };
      return formatChartValue(v, withLocale);
    }
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  };

  const psCfg = resolvePointSelectionConfig(ctx.options.pointSelection);
  const selectedPointKeys = ctx.getSelectedPointKeys();
  const hasPointSelection = psCfg.enabled && selectedPointKeys.size > 0;
  const activeSelectedCategory = ctx.getSelectedCategory();
  const hasCategorySelection =
    activeSelectedCategory !== undefined && activeSelectedCategory !== null;

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    style: 'display:block;width:100%;height:100%;',
  });

  const colorSummary = colorField
    ? ` Color encodes ${colorField} from ${formatColorMetric(hierarchy.colorDomain[0])} to ${formatColorMetric(hierarchy.colorDomain[1])}.`
    : '';
  annotateAccessibleSvg(
    svg,
    ctx.options.caption ?? 'Treemap chart',
    `${leaves.length} tiles across ${Math.max(1, groups.length)} ${groups.length === 1 ? 'group' : 'groups'} totaling ${ctx.formatVal(hierarchy.root.value)}.${colorSummary}`
  );

  const g = createSvgEl('g');
  svg.appendChild(g);

  // Render parent category frames & reconciled group headers
  for (const grp of groups) {
    const { node, rect, headerHeight } = grp;
    if (rect.width < 2 || rect.height < 2) continue;
    const grpEl = createSvgEl('g', {
      'data-pc-treemap-group': node.name,
      'data-pc-group-total': node.value,
    });
    grpEl.appendChild(
      createSvgEl('rect', {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        rx: 5,
        fill: 'var(--pd-surface-subtle, rgba(148, 163, 184, 0.1))',
        stroke: 'var(--pd-border, #cbd5e1)',
        'stroke-width': 1,
      })
    );
    if (headerHeight > 0) {
      const headerStr = `${node.name} (${ctx.formatVal(node.value)})`;
      const headerTxt = createSvgEl('text', {
        x: rect.x + 6,
        y: rect.y + 14,
        'text-anchor': 'start',
        fill: 'var(--pd-text, #0f172a)',
        'font-size': 11,
        'font-weight': 700,
        'pointer-events': 'none',
      });
      headerTxt.textContent = truncateLabel(headerStr, rect.width - 12, 6.4);
      if (headerTxt.textContent !== headerStr) {
        const titleEl = createSvgEl('title');
        titleEl.textContent = headerStr;
        headerTxt.appendChild(titleEl);
      }
      grpEl.appendChild(headerTxt);
    }
    g.appendChild(grpEl);
  }

  const markList: SVGElement[] = [];

  // Render leaf tiles
  leaves.forEach((placed, idx) => {
    const { node, rect, groupIndex, parentNode } = placed;
    if (rect.width < 1 || rect.height < 1) return;

    const baseFill =
      colorField && node.colorValue !== null
        ? resolveTreemapColor(node.colorValue, hierarchy.colorDomain, colorScale)
        : palette[groupIndex % palette.length]!;

    const pointKey = resolveDatumPointKey(node.datum, idx, psCfg.keyField ?? leafField);
    const isPointSel = psCfg.enabled && selectedPointKeys.has(pointKey);
    const isCatSel =
      hasCategorySelection &&
      (activeSelectedCategory === node.name || activeSelectedCategory === node.path[0]);
    const isSelected = isPointSel || isCatSel;
    const isDimmed = (hasPointSelection || hasCategorySelection) && !isSelected;
    const fill = isDimmed ? muteTreemapColor(baseFill, 0.5) : baseFill;
    const textFill = getContrastingTextColor(fill);
    const baseOpacity = 0.96;

    const tileAttrs: Record<string, string | number> = {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      rx: 3,
      fill,
      opacity: baseOpacity,
      stroke: isSelected ? 'var(--pd-text, #0f172a)' : 'var(--pd-surface, #ffffff)',
      'stroke-width': isSelected ? 2.5 : 1,
      'data-pc-treemap-tile': node.id,
      'data-pc-treemap-label': node.name,
      'data-pc-treemap-value': node.value,
      style:
        ctx.options.onSelect || ctx.options.onDrillThrough || psCfg.enabled
          ? 'cursor:pointer;transition:opacity 0.15s ease;'
          : '',
    };
    if (node.path.length >= 2) {
      tileAttrs['data-pc-treemap-category'] = node.path[0]!;
    }
    if (node.colorValue !== null) {
      tileAttrs['data-pc-treemap-color'] = node.colorValue;
    }

    const tile = createSvgEl('rect', tileAttrs);

    const pathLabel = node.path.join(' > ');
    const sizeText = ctx.formatVal(node.value);
    const shareRootPct = `${(node.shareOfRoot * 100).toFixed(1)}%`;
    const colorPart =
      colorField && node.colorValue !== null
        ? `, ${colorField}: ${formatColorMetric(node.colorValue)}`
        : '';
    const parentPart = parentNode
      ? ` (${(node.shareOfParent * 100).toFixed(1)}% of ${parentNode.name}: ${ctx.formatVal(parentNode.value)})`
      : '';
    const tooltipText = `${pathLabel}: ${sizeText} (${shareRootPct} of total)${colorPart}${parentPart}`;

    tile.addEventListener('mousemove', (ev) => {
      tile.setAttribute('opacity', '1');
      ctx.showTooltip(ev, tooltipText);
    });
    tile.addEventListener('mouseleave', () => {
      tile.setAttribute('opacity', String(baseOpacity));
      ctx.hideTooltip();
    });

    const onSingleSelect = ctx.options.onSelect
      ? () => {
          ctx.emitSelect({
            field: leafField,
            value: node.name,
            seriesKey: hierarchy.sizeField,
            datum: node.datum,
            records: node.records,
          });
        }
      : undefined;
    const onDrillThrough = ctx.options.onDrillThrough
      ? () => {
          ctx.emitDrillThrough({
            field: leafField,
            value: node.name,
            seriesKey: hierarchy.sizeField,
            datum: node.datum,
            records: node.records,
            chartType: 'treemap',
          });
        }
      : undefined;

    if (psCfg.enabled) {
      bindPointSelectionMark({
        el: tile,
        key: pointKey,
        isSelected,
        ariaLabel: tooltipText,
        ctx,
        markList,
        onSingleSelect,
        onDrillThrough,
      });
      markList.push(tile);
    } else if (ctx.options.onSelect || ctx.options.onDrillThrough) {
      bindSelectableSvg(tile, tooltipText, () => onSingleSelect?.(), onDrillThrough);
    }

    g.appendChild(tile);

    // Tile text inside sufficiently sized rectangles
    if (rect.width >= 52 && rect.height >= 24) {
      const labelEl = createSvgEl('text', {
        x: rect.x + 6,
        y: rect.y + 15,
        'text-anchor': 'start',
        fill: textFill,
        'font-size': 11,
        'font-weight': 600,
        opacity: isDimmed ? 0.85 : 1,
        'pointer-events': 'none',
      });
      labelEl.textContent = truncateLabel(node.name, rect.width - 12, 6.4);
      g.appendChild(labelEl);

      if (rect.width >= 68 && rect.height >= 40) {
        const subParts = [sizeText];
        if (colorField && node.colorValue !== null) {
          subParts.push(formatColorMetric(node.colorValue));
        }
        const subStr = subParts.join(' | ');
        const subEl = createSvgEl('text', {
          x: rect.x + 6,
          y: rect.y + 29,
          'text-anchor': 'start',
          fill: textFill,
          'font-size': 10,
          opacity: isDimmed ? 0.82 : 0.92,
          'pointer-events': 'none',
        });
        subEl.textContent = truncateLabel(subStr, rect.width - 12, 5.8);
        g.appendChild(subEl);
      }
    }
  });

  // Render inline continuous color gradient legend when colorField is active
  if (colorField && legendRect) {
    treemapGradSeq += 1;
    const gradId = `pc-treemap-grad-${treemapGradSeq}`;
    const stops = getTreemapColorStops(colorScale);
    const defs = createSvgEl('defs');
    const linearGrad = createSvgEl('linearGradient', {
      id: gradId,
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '0%',
    });
    stops.forEach((stopColor, sIdx) => {
      const offset = stops.length <= 1 ? '0%' : `${Math.round((sIdx / (stops.length - 1)) * 100)}%`;
      linearGrad.appendChild(
        createSvgEl('stop', {
          offset,
          'stop-color': stopColor,
        })
      );
    });
    defs.appendChild(linearGrad);
    svg.prepend(defs);

    const legendGroup = createSvgEl('g', {
      'data-pc-treemap-color-legend': colorField,
    });
    const titleLabel = createSvgEl('text', {
      x: legendRect.x,
      y: legendRect.y + 13,
      'text-anchor': 'start',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 11,
      'font-weight': 600,
    });
    titleLabel.textContent = `${colorField}:`;
    legendGroup.appendChild(titleLabel);

    const titleOffset = Math.min(110, Math.max(54, colorField.length * 7 + 14));
    const minStr = formatColorMetric(hierarchy.colorDomain[0]);
    const maxStr = formatColorMetric(hierarchy.colorDomain[1]);
    const minLabelW = Math.max(30, minStr.length * 6.5 + 8);
    const maxLabelW = Math.max(30, maxStr.length * 6.5 + 8);
    const barX = legendRect.x + titleOffset + minLabelW;
    const barW = Math.min(200, Math.max(60, legendRect.width - titleOffset - minLabelW - maxLabelW - 12));

    const minLabel = createSvgEl('text', {
      x: barX - 6,
      y: legendRect.y + 13,
      'text-anchor': 'end',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10.5,
    });
    minLabel.textContent = minStr;
    legendGroup.appendChild(minLabel);

    legendGroup.appendChild(
      createSvgEl('rect', {
        x: barX,
        y: legendRect.y + 4,
        width: barW,
        height: 10,
        rx: 3,
        fill: `url(#${gradId})`,
        stroke: 'var(--pd-border, #cbd5e1)',
        'stroke-width': 0.75,
      })
    );

    const maxLabel = createSvgEl('text', {
      x: barX + barW + 6,
      y: legendRect.y + 13,
      'text-anchor': 'start',
      fill: 'var(--pd-text-muted, #64748b)',
      'font-size': 10.5,
    });
    maxLabel.textContent = maxStr;
    legendGroup.appendChild(maxLabel);

    svg.appendChild(legendGroup);
  }

  ctx.canvasEl.appendChild(svg);
}
