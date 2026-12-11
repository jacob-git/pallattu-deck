import {
  createMarkerSvgElement,
  resolveLineDasharray,
  resolveMarkerConfig,
} from './series-style.js';
import { SVG_NS, createSvgEl } from './svg-helpers.js';
import type { SeriesLineStyle, SeriesMarkerConfig, SeriesMarkerShape } from './types.js';

interface ExportLegendItem {
  label: string;
  color: string;
  hidden?: boolean;
  lineStyle?: SeriesLineStyle;
  strokeDasharray?: string;
  marker?: SeriesMarkerShape | SeriesMarkerConfig;
}

export interface ResolvedSvgExportOptions {
  rootEl: HTMLElement;
  svg: SVGSVGElement;
  legendItems?: ExportLegendItem[];
  includeLegend?: boolean;
  background?: string;
  rasterLayer?: { href: string; x: number; y: number; width: number; height: number };
}

const CSS_VAR_RE = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g;

function resolveCssVarsInString(
  raw: string,
  computed: CSSStyleDeclaration,
  surfaceOverride?: string
): string {
  return raw.replace(CSS_VAR_RE, (_match, varName: string, fallback?: string) => {
    if (varName === '--pd-surface' && surfaceOverride) {
      return surfaceOverride;
    }
    const val = computed.getPropertyValue(varName).trim();
    return val || (fallback ? fallback.trim() : '#0f172a');
  });
}

function wrapLegendLabel(label: string, maxWidth: number, measure: (text: string) => number): string[] {
  if (measure(label) <= maxWidth) return [label];

  const lines: string[] = [];
  let line = '';
  for (const word of label.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= maxWidth) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (line && measure(line + character) > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  lines.push(line);
  return lines;
}

function buildExportLegend(
  items: ExportLegendItem[],
  chartWidth: number,
  chartHeight: number,
  fontFamily: string,
  textColor: string,
  bgColor: string
): { element: SVGGElement; height: number } {
  const fontSize = 11;
  const lineHeight = 14;
  const padding = 12;
  const itemGap = 12;
  const rowGap = 6;
  const availableWidth = chartWidth - padding * 2;
  const context = document.createElement('canvas').getContext('2d');
  if (context) context.font = `${fontSize}px ${fontFamily}`;
  const measure = (text: string) => context?.measureText(text).width ?? text.length * fontSize;

  const element = createSvgEl('g', {
    'data-pc-export-legend': 'true',
    transform: `translate(0, ${chartHeight})`,
  });
  const entries = items.map(item => {
    const hasLineStyle =
      item.lineStyle !== undefined || item.strokeDasharray !== undefined;
    const markerCfg =
      item.marker !== undefined ? resolveMarkerConfig(item.marker) : null;
    const useStyledSwatch = hasLineStyle || Boolean(markerCfg && markerCfg.visible);
    const swatchWidth = hasLineStyle ? 20 : useStyledSwatch ? 12 : 10;
    const labelOffset = swatchWidth + 5;
    const lines = wrapLegendLabel(item.label, availableWidth - labelOffset - 2, measure);
    const width = labelOffset + Math.ceil(Math.max(...lines.map(measure))) + 2;
    return { item, lines, width, swatchWidth, labelOffset, hasLineStyle, markerCfg, useStyledSwatch };
  });

  let row: typeof entries = [];
  let rowWidth = 0;
  let y = rowGap;
  function appendRow(): void {
    let x = (chartWidth - rowWidth) / 2;
    let lineCount = 1;
    for (const entry of row) {
      const { item, lines, width, swatchWidth, labelOffset, hasLineStyle, markerCfg, useStyledSwatch } = entry;
      if (useStyledSwatch) {
        if (hasLineStyle) {
          const dash = resolveLineDasharray(item.lineStyle, item.strokeDasharray);
          const lineAttrs: Record<string, string | number> = {
            x1: x,
            x2: x + swatchWidth,
            y1: y + 8,
            y2: y + 8,
            stroke: item.color,
            'stroke-width': 2.25,
            'stroke-linecap': 'round',
            opacity: item.hidden ? 0.4 : 1,
          };
          if (dash) lineAttrs['stroke-dasharray'] = dash;
          element.append(createSvgEl('line', lineAttrs));
        }
        if (markerCfg && markerCfg.visible) {
          element.append(
            createMarkerSvgElement({
              shape: markerCfg.shape,
              cx: x + swatchWidth / 2,
              cy: y + 8,
              size: 3.5,
              color: item.color,
              hollow: markerCfg.hollow,
              seriesKey: item.label,
              opacity: item.hidden ? 0.4 : 1,
              hollowFill: bgColor,
            })
          );
        }
      } else {
        element.append(createSvgEl('rect', {
          x, y: y + 3, width: swatchWidth, height: 10, rx: 2,
          fill: item.color, opacity: item.hidden ? 0.4 : 1,
        }));
      }
      const text = createSvgEl('text', {
        fill: textColor, 'font-size': fontSize, opacity: item.hidden ? 0.5 : 1, 'aria-label': item.label,
      });
      lines.forEach((line, index) => {
        const span = createSvgEl('tspan', { x: x + labelOffset, y: y + 12 + index * lineHeight });
        span.textContent = line;
        text.append(span);
      });
      element.append(text);
      x += width + itemGap;
      lineCount = Math.max(lineCount, lines.length);
    }
    y += lineCount * lineHeight + rowGap;
  }

  for (const entry of entries) {
    if (row.length && rowWidth + itemGap + entry.width > availableWidth) {
      appendRow();
      row = [];
      rowWidth = 0;
    }
    rowWidth += (row.length ? itemGap : 0) + entry.width;
    row.push(entry);
  }
  appendRow();
  return { element, height: y + 2 };
}

/**
 * Produces a self-contained SVG string with resolved CSS custom properties,
 * explicit theme background, font-family, and optional embedded legend.
 */
export function buildSelfContainedSvg(opts: ResolvedSvgExportOptions): string {
  const computed = getComputedStyle(opts.rootEl);
  const bg =
    opts.background ??
    (computed.getPropertyValue('--pd-surface').trim() || '#ffffff');
  const textColor =
    computed.getPropertyValue('--pd-text-muted').trim() || '#64748b';
  const fontFamily =
    computed.fontFamily ||
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  const clone = opts.svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('font-family', fontFamily);

  const origW = Number(clone.getAttribute('width')) || 600;
  const origH = Number(clone.getAttribute('height')) || 360;
  const visibleLegend =
    opts.includeLegend !== false && opts.legendItems && opts.legendItems.length > 0
      ? opts.legendItems
      : [];
  const legend = visibleLegend.length > 0
    ? buildExportLegend(visibleLegend, origW, origH, fontFamily, textColor, bg)
    : null;
  const totalH = origH + (legend?.height ?? 0);

  clone.setAttribute('width', String(origW));
  clone.setAttribute('height', String(totalH));
  clone.setAttribute('viewBox', `0 0 ${origW} ${totalH}`);

  // Insert solid theme background behind chart content (after <title>/<desc> if present)
  const bgRect = createSvgEl('rect', {
    x: 0,
    y: 0,
    width: origW,
    height: totalH,
    fill: bg,
    'data-pc-export-bg': 'true',
  });
  const firstDrawable = Array.from(clone.children).find(
    (c) => c.tagName.toLowerCase() !== 'title' && c.tagName.toLowerCase() !== 'desc'
  );
  if (firstDrawable) {
    clone.insertBefore(bgRect, firstDrawable);
  } else {
    clone.appendChild(bgRect);
  }

  if (opts.rasterLayer) {
    const imgEl = createSvgEl('image', {
      x: opts.rasterLayer.x,
      y: opts.rasterLayer.y,
      width: opts.rasterLayer.width,
      height: opts.rasterLayer.height,
      href: opts.rasterLayer.href,
      preserveAspectRatio: 'none',
      'data-pc-export-canvas': 'true',
    });
    clone.insertBefore(imgEl, bgRect.nextSibling);
  }

  // Embed legend directly in exported SVG so standalone SVG/PNG exports retain legends
  if (legend) clone.appendChild(legend.element);

  // Resolve all CSS variables in attributes and inline styles across the SVG subtree
  const allEls = [clone, ...Array.from(clone.querySelectorAll('*'))];
  for (const el of allEls) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.value.includes('var(')) {
        el.setAttribute(attr.name, resolveCssVarsInString(attr.value, computed, opts.background));
      }
    }
  }

  return new XMLSerializer().serializeToString(clone);
}
