import { SVG_NS, createSvgEl } from './svg-helpers.js';

export interface ResolvedSvgExportOptions {
  rootEl: HTMLElement;
  svg: SVGSVGElement;
  legendItems?: Array<{ label: string; color: string; hidden?: boolean }>;
  includeLegend?: boolean;
  background?: string;
}

const CSS_VAR_RE = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g;

function resolveCssVarsInString(raw: string, computed: CSSStyleDeclaration): string {
  return raw.replace(CSS_VAR_RE, (_match, varName: string, fallback?: string) => {
    const val = computed.getPropertyValue(varName).trim();
    return val || (fallback ? fallback.trim() : '#0f172a');
  });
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
  const legendH = visibleLegend.length > 0 ? 28 : 0;
  const totalH = origH + legendH;

  clone.setAttribute('width', String(origW));
  clone.setAttribute('height', String(totalH));
  clone.setAttribute('viewBox', `0 0 ${origW} ${totalH}`);

  // Resolve all CSS variables in attributes and inline styles across the SVG subtree
  const allEls = [clone, ...Array.from(clone.querySelectorAll('*'))];
  for (const el of allEls) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.value.includes('var(')) {
        el.setAttribute(attr.name, resolveCssVarsInString(attr.value, computed));
      }
    }
  }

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

  // Embed legend directly in exported SVG so standalone SVG/PNG exports retain legends
  if (visibleLegend.length > 0) {
    const legendGroup = createSvgEl('g', {
      'data-pc-export-legend': 'true',
      transform: `translate(0, ${origH + 6})`,
    });
    const itemWidths = visibleLegend.map((item) => Math.max(54, item.label.length * 6.8 + 24));
    const totalLegendW = itemWidths.reduce((a, b) => a + b, 0);
    let cursorX = Math.max(12, (origW - totalLegendW) / 2);

    visibleLegend.forEach((item, idx) => {
      const swatch = createSvgEl('rect', {
        x: cursorX,
        y: 3,
        width: 10,
        height: 10,
        rx: 2,
        fill: item.color,
        opacity: item.hidden ? 0.4 : 1,
      });
      const label = createSvgEl('text', {
        x: cursorX + 15,
        y: 12,
        fill: textColor,
        'font-size': 11,
        opacity: item.hidden ? 0.5 : 1,
      });
      label.textContent = item.label;
      legendGroup.append(swatch, label);
      cursorX += itemWidths[idx]!;
    });

    clone.appendChild(legendGroup);
  }

  return new XMLSerializer().serializeToString(clone);
}
