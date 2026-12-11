import {
  createMarkerSvgElement,
  resolveLineDasharray,
  resolveMarkerConfig,
} from './series-style.js';
import type { CartesianIncrementalHandle } from './incremental-svg.js';
import type {
  ChartAnnotation,
  ChartDrillThroughEvent,
  ChartHoverEvent,
  ChartOptions,
  ChartPointSelectionSource,
  ChartRangeSelection,
  ChartSelectEvent,
  ChartSeries,
  ChartViewport,
  ReferenceLineSpec,
  SeriesLineStyle,
  SeriesMarkerConfig,
  SeriesMarkerShape,
} from './types.js';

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
  showHtmlTooltip: (clientX: number, clientY: number, lines: { label: string; value?: string; color?: string; isHeader?: boolean }[]) => void;
  hideTooltip: () => void;
  getHiddenSeries: () => Set<string>;
  setHiddenSeries: (next: Set<string>) => void;
  getViewport: () => ChartViewport;
  setViewport: (viewport: ChartViewport) => void;
  zoomIn: (factor?: number, anchor?: number) => void;
  zoomOut: (factor?: number, anchor?: number) => void;
  pan: (deltaFraction: number) => void;
  resetZoom: () => void;
  getSelectedCategory: () => unknown;
  getSelectedPointKeys: () => ReadonlySet<string>;
  applyPointSelection: (
    action: { type: 'replace' | 'toggle' | 'add' | 'clear'; keys?: string[] },
    source: ChartPointSelectionSource,
    focusPointKey?: string
  ) => void;
  emitSelect: (event: ChartSelectEvent) => void;
  emitDrillThrough: (event: ChartDrillThroughEvent) => void;
  emitRangeSelect: (selection: ChartRangeSelection | null) => void;
  emitHover?: (event: ChartHoverEvent | null) => void;
  registerCrosshairHandle?: (
    handle: { setPosition: (event: ChartHoverEvent | null) => void } | null
  ) => void;
  emitAnnotationsChange?: (next: ChartAnnotation[]) => void;
  setIncrementalHandle?: (handle: CartesianIncrementalHandle | null) => void;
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
  onActivate: () => void,
  onDrillThrough?: () => void
): void {
  el.setAttribute('tabindex', '0');
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', ariaLabel);
  el.addEventListener('click', onActivate);
  if (onDrillThrough) {
    el.addEventListener('dblclick', (ev) => {
      ev.stopPropagation();
      onDrillThrough();
    });
  }
  el.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key === 'Enter' && ev.shiftKey && onDrillThrough) {
      ev.preventDefault();
      ev.stopPropagation();
      onDrillThrough();
      return;
    }
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      onActivate();
    }
  });
}

export function appendChartAnnotations(
  group: SVGGElement,
  annotations: ChartAnnotation[] | undefined,
  opts: {
    plotW: number;
    plotH: number;
    mapX: (val: number | string) => number | null;
    mapY: (val: number) => number;
    mapY2?: (val: number) => number;
    onRemove?: (id: string) => void;
  }
): void {
  if (!annotations || annotations.length === 0) return;

  const wireRemovableLabel = (
    lbl: SVGTextElement,
    ann: ChartAnnotation
  ): void => {
    const annId = ann.id;
    const onRemove = opts.onRemove;
    if (!onRemove || !annId) return;
    lbl.setAttribute('tabindex', '0');
    lbl.setAttribute('role', 'button');
    lbl.setAttribute('aria-label', `Remove annotation ${ann.label ?? annId}`);
    lbl.setAttribute('data-pc-annotation-remove', annId);
    lbl.style.pointerEvents = 'auto';
    lbl.style.cursor = 'pointer';
    lbl.textContent = `${ann.label ?? annId} ×`;
    lbl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onRemove(annId);
    });
    lbl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Delete' || ev.key === 'Backspace' || ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        ev.stopPropagation();
        onRemove(annId);
      }
    });
  };

  for (const ann of annotations) {
    const color = ann.color ?? '#f59e0b';
    const axis = ann.axis ?? 'y';
    const mapAxisY = axis === 'y2' && opts.mapY2 ? opts.mapY2 : opts.mapY;

    if (ann.type === 'band' && ann.from !== undefined && ann.to !== undefined) {
      if (axis === 'x') {
        const x1 = opts.mapX(ann.from);
        const x2 = opts.mapX(ann.to);
        if (x1 === null || x2 === null) continue;
        const left = Math.min(x1, x2);
        const w = Math.max(2, Math.abs(x2 - x1));
        group.appendChild(
          createSvgEl('rect', {
            x: left,
            y: 0,
            width: w,
            height: opts.plotH,
            fill: color,
            opacity: ann.opacity ?? 0.14,
            'pointer-events': 'none',
            'data-pc-annotation': ann.id ?? 'band-x',
          })
        );
        if (ann.label || (opts.onRemove && ann.id)) {
          const lbl = createSvgEl('text', {
            x: left + w / 2,
            y: 12,
            'text-anchor': 'middle',
            fill: color,
            'font-size': 10,
            'font-weight': 600,
            'pointer-events': 'none',
          });
          lbl.textContent = ann.label ?? ann.id ?? '';
          wireRemovableLabel(lbl, ann);
          group.appendChild(lbl);
        }
      } else {
        const y1 = mapAxisY(Number(ann.from));
        const y2 = mapAxisY(Number(ann.to));
        const top = Math.min(y1, y2);
        const h = Math.max(2, Math.abs(y2 - y1));
        group.appendChild(
          createSvgEl('rect', {
            x: 0,
            y: top,
            width: opts.plotW,
            height: h,
            fill: color,
            opacity: ann.opacity ?? 0.14,
            'pointer-events': 'none',
            'data-pc-annotation': ann.id ?? 'band-y',
          })
        );
        if (ann.label || (opts.onRemove && ann.id)) {
          const lbl = createSvgEl('text', {
            x: opts.plotW - 6,
            y: top + 12,
            'text-anchor': 'end',
            fill: color,
            'font-size': 10,
            'font-weight': 600,
            'pointer-events': 'none',
          });
          lbl.textContent = ann.label ?? ann.id ?? '';
          wireRemovableLabel(lbl, ann);
          group.appendChild(lbl);
        }
      }
      continue;
    }

    if (ann.type === 'line' && ann.value !== undefined) {
      if (axis === 'x') {
        const x = opts.mapX(ann.value);
        if (x === null) continue;
        group.appendChild(
          createSvgEl('line', {
            x1: x,
            x2: x,
            y1: 0,
            y2: opts.plotH,
            stroke: color,
            'stroke-width': 1.5,
            'stroke-dasharray': '4 3',
            'pointer-events': 'none',
            'data-pc-annotation': ann.id ?? 'line-x',
          })
        );
        if (ann.label || (opts.onRemove && ann.id)) {
          const lbl = createSvgEl('text', {
            x: Math.min(opts.plotW - 4, Math.max(4, x + 4)),
            y: 12,
            'text-anchor': x > opts.plotW * 0.75 ? 'end' : 'start',
            fill: color,
            'font-size': 10,
            'font-weight': 600,
            'pointer-events': 'none',
          });
          lbl.textContent = ann.label ?? ann.id ?? '';
          wireRemovableLabel(lbl, ann);
          group.appendChild(lbl);
        }
      } else {
        const y = mapAxisY(Number(ann.value));
        group.appendChild(
          createSvgEl('line', {
            x1: 0,
            x2: opts.plotW,
            y1: y,
            y2: y,
            stroke: color,
            'stroke-width': 1.5,
            'stroke-dasharray': '4 3',
            'pointer-events': 'none',
            'data-pc-annotation': ann.id ?? 'line-y',
          })
        );
        if (ann.label || (opts.onRemove && ann.id)) {
          const lbl = createSvgEl('text', {
            x: opts.plotW - 6,
            y: Math.max(12, y - 4),
            'text-anchor': 'end',
            fill: color,
            'font-size': 10,
            'font-weight': 600,
            'pointer-events': 'none',
          });
          lbl.textContent = ann.label ?? ann.id ?? '';
          wireRemovableLabel(lbl, ann);
          group.appendChild(lbl);
        }
      }
      continue;
    }

    if (ann.type === 'point' && ann.value !== undefined && ann.yValue !== undefined) {
      const x = opts.mapX(ann.value);
      if (x === null) continue;
      const y = mapAxisY(ann.yValue);
      group.appendChild(
        createSvgEl('circle', {
          cx: x,
          cy: y,
          r: 5,
          fill: color,
          stroke: 'var(--pd-surface, #ffffff)',
          'stroke-width': 2,
          'pointer-events': 'none',
          'data-pc-annotation': ann.id ?? 'point',
        })
      );
      if (ann.label || (opts.onRemove && ann.id)) {
        const lbl = createSvgEl('text', {
          x,
          y: Math.max(12, y - 10),
          'text-anchor': 'middle',
          fill: color,
          'font-size': 10,
          'font-weight': 600,
          'pointer-events': 'none',
        });
        lbl.textContent = ann.label ?? ann.id ?? '';
        wireRemovableLabel(lbl, ann);
        group.appendChild(lbl);
      }
    }
  }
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

export interface LegendSwatchStyle {
  lineStyle?: SeriesLineStyle;
  strokeDasharray?: string;
  marker?: SeriesMarkerShape | SeriesMarkerConfig;
}

export function appendLegendItem(
  legendEl: HTMLElement,
  label: string,
  color: string,
  interactive?: { hidden: boolean; onToggle: () => void },
  swatchStyle?: LegendSwatchStyle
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

  const hasLineStyle =
    swatchStyle?.lineStyle !== undefined || swatchStyle?.strokeDasharray !== undefined;
  const hasMarkerStyle = swatchStyle?.marker !== undefined;
  const markerCfg = hasMarkerStyle ? resolveMarkerConfig(swatchStyle?.marker) : null;

  if (hasLineStyle || (markerCfg && markerCfg.visible)) {
    const swatchW = hasLineStyle ? 22 : 12;
    const swatchSvg = createSvgEl('svg', {
      width: swatchW,
      height: 12,
      viewBox: `0 0 ${swatchW} 12`,
      'aria-hidden': 'true',
      style: 'flex-shrink:0;display:block;',
    });
    if (hasLineStyle) {
      const dash = resolveLineDasharray(swatchStyle?.lineStyle, swatchStyle?.strokeDasharray);
      const lineAttrs: Record<string, string | number> = {
        x1: 1,
        x2: swatchW - 1,
        y1: 6,
        y2: 6,
        stroke: color,
        'stroke-width': 2.25,
        'stroke-linecap': 'round',
      };
      if (dash) lineAttrs['stroke-dasharray'] = dash;
      swatchSvg.appendChild(createSvgEl('line', lineAttrs));
    }
    if (markerCfg && markerCfg.visible) {
      swatchSvg.appendChild(
        createMarkerSvgElement({
          shape: markerCfg.shape,
          cx: swatchW / 2,
          cy: 6,
          size: 3.5,
          color,
          hollow: markerCfg.hollow,
          seriesKey: label,
        })
      );
    }
    item.append(swatchSvg);
  } else {
    const swatch = document.createElement('span');
    swatch.style.width = '10px';
    swatch.style.height = '10px';
    swatch.style.borderRadius = '2px';
    swatch.style.background = color;
    swatch.style.flexShrink = '0';
    item.append(swatch);
  }

  const text = document.createElement('span');
  text.textContent = label;

  item.append(text);
  legendEl.appendChild(item);
}
