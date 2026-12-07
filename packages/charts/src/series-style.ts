import type {
  ChartSeries,
  DataLabelConfig,
  DataLabelContext,
  DataLabelMode,
  DataLabelPosition,
  SeriesLineStyle,
  SeriesMarkerConfig,
  SeriesMarkerShape,
} from './types.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

export interface ResolvedMarkerConfig {
  shape: SeriesMarkerShape;
  size: number;
  visible: boolean;
  hollow: boolean;
}

export interface ResolvedSeriesStyle {
  lineStyle: SeriesLineStyle;
  dasharray?: string;
  strokeWidth: number;
  areaOpacity: number;
  opacity: number;
  marker: ResolvedMarkerConfig;
}

export interface ResolvedDataLabelConfig {
  show: DataLabelMode | Array<number | string>;
  position: DataLabelPosition;
  avoidOverlap: boolean;
  offset: number;
  showSeriesName: boolean;
  format?: (ctx: DataLabelContext) => string;
  color?: string;
}

export interface DataLabelCandidate {
  id: string;
  seriesKey: string;
  text: string;
  anchorX: number;
  anchorY: number;
  position: DataLabelPosition;
  offset: number;
  color: string;
  priority: number;
  fontSize?: number;
}

export interface LabelBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface LabelBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PlacedDataLabel {
  id: string;
  seriesKey: string;
  text: string;
  x: number;
  y: number;
  textAnchor: 'start' | 'middle' | 'end';
  color: string;
  fontSize: number;
  box: LabelBox;
  leaderLine?: { x1: number; y1: number; x2: number; y2: number };
}

function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function resolveLineDasharray(
  lineStyle?: SeriesLineStyle,
  customDasharray?: string
): string | undefined {
  if (typeof customDasharray === 'string' && customDasharray.trim().length > 0) {
    return customDasharray.trim();
  }
  if (lineStyle === 'dashed') return '7 4';
  if (lineStyle === 'dotted') return '2 3.5';
  return undefined;
}

export function resolveMarkerConfig(
  marker?: SeriesMarkerShape | SeriesMarkerConfig
): ResolvedMarkerConfig {
  if (marker === 'none') {
    return { shape: 'none', size: 4, visible: false, hollow: false };
  }
  if (typeof marker === 'string') {
    return { shape: marker, size: 4, visible: true, hollow: false };
  }
  if (marker && typeof marker === 'object') {
    const shape = marker.shape ?? 'circle';
    const visible = shape !== 'none' && marker.visible !== false;
    const size =
      typeof marker.size === 'number' && Number.isFinite(marker.size) && marker.size > 0
        ? Math.min(16, Math.max(1.5, marker.size))
        : 4;
    return {
      shape,
      size,
      visible,
      hollow: Boolean(marker.hollow),
    };
  }
  return { shape: 'circle', size: 4, visible: true, hollow: false };
}

export function resolveSeriesStyle(series: ChartSeries): ResolvedSeriesStyle {
  const lineStyle: SeriesLineStyle = series.lineStyle ?? 'solid';
  const dasharray = resolveLineDasharray(lineStyle, series.strokeDasharray);
  const strokeWidth =
    typeof series.strokeWidth === 'number' &&
    Number.isFinite(series.strokeWidth) &&
    series.strokeWidth > 0
      ? Math.min(12, series.strokeWidth)
      : 2.25;

  return {
    lineStyle,
    dasharray,
    strokeWidth,
    areaOpacity: clampUnit(series.areaOpacity, 0.16),
    opacity: clampUnit(series.opacity, 0.92),
    marker: resolveMarkerConfig(series.marker),
  };
}

export function describeMarkerPath(
  shape: Exclude<SeriesMarkerShape, 'circle' | 'none'>,
  cx: number,
  cy: number,
  r: number
): string {
  switch (shape) {
    case 'square': {
      const s = r * 0.92;
      const left = cx - s;
      const right = cx + s;
      const top = cy - s;
      const bottom = cy + s;
      return `M ${left} ${top} L ${right} ${top} L ${right} ${bottom} L ${left} ${bottom} Z`;
    }
    case 'diamond': {
      const d = r * 1.18;
      return `M ${cx} ${cy - d} L ${cx + d} ${cy} L ${cx} ${cy + d} L ${cx - d} ${cy} Z`;
    }
    case 'triangle': {
      const topY = cy - r * 1.15;
      const baseY = cy + r * 0.85;
      const halfW = r * 1.08;
      return `M ${cx} ${topY} L ${cx + halfW} ${baseY} L ${cx - halfW} ${baseY} Z`;
    }
    case 'cross': {
      const d = r * 0.95;
      return `M ${cx - d} ${cy - d} L ${cx + d} ${cy + d} M ${cx + d} ${cy - d} L ${cx - d} ${cy + d}`;
    }
  }
}

export function createMarkerSvgElement(opts: {
  shape: SeriesMarkerShape;
  cx: number;
  cy: number;
  size: number;
  color: string;
  hollow: boolean;
  seriesKey: string;
  opacity?: number;
  interactive?: boolean;
  hollowFill?: string;
}): SVGElement {
  const surfaceFill = opts.hollowFill ?? 'var(--pd-surface, #ffffff)';
  const commonAttrs: Record<string, string | number> = {
    'data-pc-marker': opts.shape,
    'data-series-key': opts.seriesKey,
  };
  if (opts.opacity !== undefined) {
    commonAttrs.opacity = opts.opacity;
  }
  if (opts.interactive) {
    commonAttrs.style = 'cursor:pointer;';
  }

  if (opts.shape === 'cross') {
    return svgEl('path', {
      ...commonAttrs,
      d: describeMarkerPath('cross', opts.cx, opts.cy, opts.size),
      fill: 'none',
      stroke: opts.color,
      'stroke-width': Math.max(1.8, opts.size * 0.45),
      'stroke-linecap': 'round',
    });
  }

  const fill = opts.hollow ? surfaceFill : opts.color;
  const stroke = opts.hollow ? opts.color : surfaceFill;
  const strokeWidth = opts.hollow ? 2 : 1.5;

  if (opts.shape === 'circle' || opts.shape === 'none') {
    return svgEl('circle', {
      ...commonAttrs,
      cx: opts.cx,
      cy: opts.cy,
      r: opts.size,
      fill,
      stroke,
      'stroke-width': strokeWidth,
    });
  }

  return svgEl('path', {
    ...commonAttrs,
    d: describeMarkerPath(opts.shape, opts.cx, opts.cy, opts.size),
    fill,
    stroke,
    'stroke-width': strokeWidth,
  });
}

export function resizeMarkerSvgElement(
  el: SVGElement,
  shape: SeriesMarkerShape,
  cx: number,
  cy: number,
  nextSize: number
): void {
  if (shape === 'circle' || shape === 'none') {
    el.setAttribute('r', String(nextSize));
    return;
  }
  el.setAttribute('d', describeMarkerPath(shape, cx, cy, nextSize));
}

export function resolveDataLabelConfig(
  seriesLabels?: DataLabelMode | DataLabelConfig,
  chartLabels?: DataLabelMode | DataLabelConfig
): ResolvedDataLabelConfig | null {
  const raw = seriesLabels ?? chartLabels;
  if (!raw || raw === 'none') return null;

  if (typeof raw === 'string') {
    return {
      show: raw,
      position: 'auto',
      avoidOverlap: true,
      offset: 8,
      showSeriesName: false,
    };
  }

  const show = raw.show ?? 'all';
  if (show === 'none') return null;
  if (Array.isArray(show) && show.length === 0) return null;

  const fallbackConfig =
    typeof chartLabels === 'object' && chartLabels !== null ? chartLabels : undefined;

  return {
    show,
    position: raw.position ?? fallbackConfig?.position ?? 'auto',
    avoidOverlap: raw.avoidOverlap ?? fallbackConfig?.avoidOverlap ?? true,
    offset:
      typeof raw.offset === 'number' && Number.isFinite(raw.offset)
        ? Math.max(0, raw.offset)
        : typeof fallbackConfig?.offset === 'number' && Number.isFinite(fallbackConfig.offset)
          ? Math.max(0, fallbackConfig.offset)
          : 8,
    showSeriesName: raw.showSeriesName ?? fallbackConfig?.showSeriesName ?? false,
    format: raw.format ?? fallbackConfig?.format,
    color: raw.color ?? fallbackConfig?.color,
  };
}

export function selectLabeledPointIndices(
  points: Array<{ index: number; category: unknown; value: number }>,
  show: DataLabelMode | Array<number | string>,
  selectedCategory?: unknown
): Set<number> {
  const selected = new Set<number>();
  if (points.length === 0 || show === 'none') return selected;

  if (Array.isArray(show)) {
    const numTargets = new Set<number>();
    const strTargets = new Set<string>();
    for (const entry of show) {
      if (typeof entry === 'number' && Number.isFinite(entry)) {
        numTargets.add(entry);
      } else if (typeof entry === 'string') {
        strTargets.add(entry);
      }
    }
    for (const pt of points) {
      if (numTargets.has(pt.index) || strTargets.has(String(pt.category))) {
        selected.add(pt.index);
      }
    }
    return selected;
  }

  switch (show) {
    case 'all':
      for (const pt of points) selected.add(pt.index);
      break;
    case 'first':
      selected.add(points[0]!.index);
      break;
    case 'last':
      selected.add(points[points.length - 1]!.index);
      break;
    case 'firstAndLast':
      selected.add(points[0]!.index);
      selected.add(points[points.length - 1]!.index);
      break;
    case 'minMax': {
      let minPt = points[0]!;
      let maxPt = points[0]!;
      for (const pt of points) {
        if (pt.value < minPt.value) minPt = pt;
        if (pt.value > maxPt.value) maxPt = pt;
      }
      selected.add(minPt.index);
      selected.add(maxPt.index);
      break;
    }
    case 'selected':
      if (selectedCategory !== undefined && selectedCategory !== null) {
        for (const pt of points) {
          if (pt.category === selectedCategory) {
            selected.add(pt.index);
          }
        }
      }
      break;
  }
  return selected;
}

export function formatDataLabelText(
  config: ResolvedDataLabelConfig,
  ctx: DataLabelContext
): string {
  if (config.format) {
    return config.format(ctx);
  }
  if (config.showSeriesName) {
    return `${ctx.series.label ?? ctx.series.key}: ${ctx.formattedValue}`;
  }
  return ctx.formattedValue;
}

export function estimateLabelSize(
  text: string,
  fontSize = 11
): { width: number; height: number } {
  return {
    width: Math.ceil(text.length * fontSize * 0.66) + 8,
    height: fontSize + 5,
  };
}

function boxesOverlap(a: LabelBox, b: LabelBox, pad = 2): boolean {
  return !(
    a.right + pad <= b.left ||
    a.left >= b.right + pad ||
    a.bottom + pad <= b.top ||
    a.top >= b.bottom + pad
  );
}

function fitsWithinBounds(box: LabelBox, bounds: LabelBounds): boolean {
  return (
    box.left >= bounds.minX - 0.5 &&
    box.right <= bounds.maxX + 0.5 &&
    box.top >= bounds.minY - 0.5 &&
    box.bottom <= bounds.maxY + 0.5
  );
}

function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, val));
}

function buildLabelPlacement(
  candidate: DataLabelCandidate,
  position: DataLabelPosition,
  width: number,
  height: number,
  fontSize: number,
  bounds: LabelBounds,
  dyShift = 0,
  dxShift = 0
): PlacedDataLabel {
  const offset = candidate.offset;

  if (position === 'right') {
    const desiredLeft = candidate.anchorX + offset + dxShift;
    if (desiredLeft + width <= bounds.maxX) {
      const left = clamp(desiredLeft, bounds.minX, bounds.maxX - width);
      const top = clamp(
        candidate.anchorY - height / 2 + dyShift,
        bounds.minY,
        bounds.maxY - height
      );
      const box: LabelBox = {
        left,
        top,
        right: left + width,
        bottom: top + height,
      };
      const centerY = (box.top + box.bottom) / 2;
      const leaderLine =
        Math.abs(centerY - candidate.anchorY) >= 8
          ? {
              x1: candidate.anchorX + 4,
              y1: candidate.anchorY,
              x2: left - 2,
              y2: centerY,
            }
          : undefined;
      return {
        id: candidate.id,
        seriesKey: candidate.seriesKey,
        text: candidate.text,
        x: left + 3,
        y: top + fontSize,
        textAnchor: 'start',
        color: candidate.color,
        fontSize,
        box,
        leaderLine,
      };
    }
    // Overflowed right bound: fall back to 'top'
    return buildLabelPlacement(candidate, 'top', width, height, fontSize, bounds, dyShift, dxShift);
  }

  let rawTop: number;
  if (position === 'bottom') {
    rawTop = candidate.anchorY + offset + dyShift;
  } else if (position === 'center') {
    rawTop = candidate.anchorY - height / 2 + dyShift;
  } else {
    // 'top' or 'auto'
    rawTop = candidate.anchorY - offset - height + dyShift;
  }

  const left = clamp(
    candidate.anchorX - width / 2 + dxShift,
    bounds.minX,
    bounds.maxX - width
  );
  const top = clamp(rawTop, bounds.minY, bounds.maxY - height);
  const box: LabelBox = {
    left,
    top,
    right: left + width,
    bottom: top + height,
  };

  return {
    id: candidate.id,
    seriesKey: candidate.seriesKey,
    text: candidate.text,
    x: left + width / 2,
    y: top + fontSize,
    textAnchor: 'middle',
    color: candidate.color,
    fontSize,
    box,
  };
}

export function layoutDataLabels(
  candidates: DataLabelCandidate[],
  bounds: LabelBounds,
  avoidOverlap = true
): { placed: PlacedDataLabel[]; suppressedCount: number } {
  if (candidates.length === 0) {
    return { placed: [], suppressedCount: 0 };
  }

  const ordered = candidates
    .map((candidate, order) => ({ candidate, order }))
    .sort((a, b) => {
      if (b.candidate.priority !== a.candidate.priority) {
        return b.candidate.priority - a.candidate.priority;
      }
      return a.order - b.order;
    });

  const placed: PlacedDataLabel[] = [];
  let suppressedCount = 0;

  for (const { candidate } of ordered) {
    const fontSize = candidate.fontSize ?? 11;
    const { width, height } = estimateLabelSize(candidate.text, fontSize);
    const step = height + 3;

    if (!avoidOverlap) {
      const placement = buildLabelPlacement(
        candidate,
        candidate.position,
        width,
        height,
        fontSize,
        bounds
      );
      placed.push(placement);
      continue;
    }

    const attempts: Array<{ pos: DataLabelPosition; dy: number; dx: number }> = [];
    if (candidate.position === 'right') {
      attempts.push({ pos: 'right', dy: 0, dx: 0 });
      for (let mul = 1; mul <= 4; mul++) {
        attempts.push({ pos: 'right', dy: -mul * step, dx: 0 });
        attempts.push({ pos: 'right', dy: mul * step, dx: 0 });
      }
      attempts.push({ pos: 'top', dy: 0, dx: 0 });
      attempts.push({ pos: 'bottom', dy: 0, dx: 0 });
    } else if (candidate.position === 'bottom') {
      attempts.push(
        { pos: 'bottom', dy: 0, dx: 0 },
        { pos: 'top', dy: 0, dx: 0 },
        { pos: 'bottom', dy: step, dx: 0 },
        { pos: 'top', dy: -step, dx: 0 }
      );
    } else if (candidate.position === 'center') {
      attempts.push(
        { pos: 'center', dy: 0, dx: 0 },
        { pos: 'top', dy: 0, dx: 0 },
        { pos: 'bottom', dy: 0, dx: 0 }
      );
    } else {
      attempts.push(
        { pos: 'top', dy: 0, dx: 0 },
        { pos: 'bottom', dy: 0, dx: 0 },
        { pos: 'top', dy: -step, dx: 0 },
        { pos: 'bottom', dy: step, dx: 0 }
      );
    }

    let accepted: PlacedDataLabel | null = null;
    for (const attempt of attempts) {
      const next = buildLabelPlacement(
        candidate,
        attempt.pos,
        width,
        height,
        fontSize,
        bounds,
        attempt.dy,
        attempt.dx
      );
      if (!fitsWithinBounds(next.box, bounds)) continue;
      const collides = placed.some((existing) => boxesOverlap(existing.box, next.box));
      if (!collides) {
        accepted = next;
        break;
      }
    }

    if (accepted) {
      placed.push(accepted);
    } else {
      suppressedCount += 1;
    }
  }

  return { placed, suppressedCount };
}

export function appendPlacedDataLabels(
  group: SVGGElement,
  placed: PlacedDataLabel[]
): void {
  if (placed.length === 0) return;
  const labelGroup = svgEl('g', {
    'data-pc-data-labels': 'true',
    'pointer-events': 'none',
  });
  for (const item of placed) {
    if (item.leaderLine) {
      labelGroup.appendChild(
        svgEl('line', {
          x1: item.leaderLine.x1,
          y1: item.leaderLine.y1,
          x2: item.leaderLine.x2,
          y2: item.leaderLine.y2,
          stroke: 'var(--pd-border, #94a3b8)',
          'stroke-width': 1,
          'data-pc-label-leader': 'true',
        })
      );
    }
    const textEl = svgEl('text', {
      x: item.x,
      y: item.y,
      'text-anchor': item.textAnchor,
      fill: item.color,
      'font-size': item.fontSize,
      'font-weight': 600,
      'paint-order': 'stroke',
      stroke: 'var(--pd-surface, #ffffff)',
      'stroke-width': 3,
      'stroke-linejoin': 'round',
      'data-pc-data-label': 'true',
      'data-series-key': item.seriesKey,
    });
    textEl.textContent = item.text;
    labelGroup.appendChild(textEl);
  }
  group.appendChild(labelGroup);
}
