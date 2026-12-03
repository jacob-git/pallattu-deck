import type { ChartOptions, ChartSeries, ReferenceLineSpec } from './types.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';

export interface ChartRenderContext {
  options: ChartOptions;
  canvasEl: HTMLElement;
  legendEl: HTMLElement;
  getPalette: () => string[];
  getSeriesColor: (series: ChartSeries, fallbackIndex: number) => string;
  resolveSeries: () => ChartSeries[];
  formatVal: (value: number) => string;
  showTooltip: (event: MouseEvent, text: string) => void;
  hideTooltip: () => void;
  getHiddenSeries: () => Set<string>;
  setHiddenSeries: (next: Set<string>) => void;
  rerender: () => void;
}

export function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

export function annotateAccessibleSvg(
  svg: SVGSVGElement,
  titleText: string,
  descText: string
): void {
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${titleText}. ${descText}`);

  const titleEl = createSvgEl('title');
  titleEl.textContent = titleText;

  const descEl = createSvgEl('desc');
  descEl.textContent = descText;

  svg.prepend(titleEl, descEl);
}

export function toNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number
): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)];
}

export function describeArcSlice(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = Math.min(359.99, endAngle - startAngle);
  const end = startAngle + sweep;
  const largeArc = sweep > 180 ? 1 : 0;

  const [ox1, oy1] = polarToCartesian(cx, cy, outerR, startAngle);
  const [ox2, oy2] = polarToCartesian(cx, cy, outerR, end);

  if (innerR <= 0) {
    return [
      `M ${cx} ${cy}`,
      `L ${ox1} ${oy1}`,
      `A ${outerR} ${outerR} 0 ${largeArc} 1 ${ox2} ${oy2}`,
      'Z',
    ].join(' ');
  }

  const [ix1, iy1] = polarToCartesian(cx, cy, innerR, end);
  const [ix2, iy2] = polarToCartesian(cx, cy, innerR, startAngle);

  return [
    `M ${ox1} ${oy1}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${ox2} ${oy2}`,
    `L ${ix1} ${iy1}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix2} ${iy2}`,
    'Z',
  ].join(' ');
}

export function bindSelectableSvg(
  el: SVGElement,
  ariaLabel: string,
  onActivate: () => void
): void {
  el.setAttribute('tabindex', '0');
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', ariaLabel);
  el.addEventListener('click', onActivate);
  el.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      onActivate();
    }
  });
}

export function appendXAxisLabel(
  group: SVGGElement,
  text: string,
  x: number,
  y: number,
  maxWidth: number
): void {
  const maxChars = Math.max(3, Math.floor(maxWidth / 7));
  const display = text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
  const el = createSvgEl('text', {
    x,
    y,
    'text-anchor': 'middle',
    fill: 'var(--pd-text-muted, #64748b)',
    'font-size': 11,
  });
  el.textContent = display;
  group.appendChild(el);
}

export function appendReferenceLine(
  group: SVGGElement,
  spec: ReferenceLineSpec,
  y: number,
  plotW: number,
  formatVal: (value: number) => string
): void {
  const color = spec.color ?? '#ef4444';
  group.appendChild(
    createSvgEl('line', {
      x1: 0,
      x2: plotW,
      y1: y,
      y2: y,
      stroke: color,
      'stroke-width': 1.5,
      'stroke-dasharray': '5 4',
    })
  );
  const labelText = spec.label ?? formatVal(spec.value);
  const pillW = Math.max(44, Math.ceil(labelText.length * 6.8) + 12);
  const pillH = 18;
  const pillY = Math.max(2, y - pillH - 3);
  group.appendChild(
    createSvgEl('rect', {
      x: plotW - pillW - 2,
      y: pillY,
      width: pillW,
      height: pillH,
      rx: 4,
      fill: 'var(--pd-surface, #ffffff)',
      stroke: color,
      'stroke-width': 1,
      opacity: 0.96,
    })
  );
  const text = createSvgEl('text', {
    x: plotW - 8,
    y: pillY + 12.5,
    'text-anchor': 'end',
    fill: color,
    'font-size': 11,
    'font-weight': 600,
  });
  text.textContent = labelText;
  group.appendChild(text);
}

export function appendLegendItem(
  legendEl: HTMLElement,
  label: string,
  color: string,
  interactive?: { hidden: boolean; onToggle: () => void }
): void {
  const item = document.createElement(interactive ? 'button' : 'span');
  if (interactive) {
    (item as HTMLButtonElement).type = 'button';
    item.style.border = 'none';
    item.style.background = 'transparent';
    item.style.padding = '2px 4px';
    item.style.cursor = 'pointer';
    item.style.fontFamily = 'inherit';
    item.style.fontSize = 'inherit';
    item.style.opacity = interactive.hidden ? '0.45' : '1';
    item.style.textDecoration = interactive.hidden ? 'line-through' : 'none';
    item.title = interactive.hidden ? `Show ${label}` : `Hide ${label}`;
    item.setAttribute('aria-pressed', String(!interactive.hidden));
    item.setAttribute(
      'aria-label',
      interactive.hidden ? `Show ${label} series` : `Hide ${label} series`
    );
    item.addEventListener('click', (ev) => {
      ev.stopPropagation();
      interactive.onToggle();
    });
  }
  item.style.display = 'inline-flex';
  item.style.alignItems = 'center';
  item.style.gap = '6px';
  item.style.color = 'var(--pd-text-muted, #64748b)';

  const swatch = document.createElement('span');
  swatch.style.width = '10px';
  swatch.style.height = '10px';
  swatch.style.borderRadius = '2px';
  swatch.style.background = color;
  swatch.style.flexShrink = '0';

  const text = document.createElement('span');
  text.textContent = label;

  item.append(swatch, text);
  legendEl.appendChild(item);
}
