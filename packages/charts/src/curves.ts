import type { SeriesCurveType } from './types.js';

export interface CurvePoint {
  x: number;
  y: number;
}

interface CubicSegment {
  x1: number;
  y1: number;
  cp1x: number;
  cp1y: number;
  cp2x: number;
  cp2y: number;
  x2: number;
  y2: number;
}

const VALID_CURVES = new Set<SeriesCurveType>(['linear', 'smooth', 'stepBefore', 'stepAfter', 'step']);

/** Resolves effective curve interpolation from series-level and chart-level defaults. */
export function resolveSeriesCurve(
  seriesCurve?: SeriesCurveType,
  chartCurve?: SeriesCurveType
): SeriesCurveType {
  if (seriesCurve && VALID_CURVES.has(seriesCurve)) return seriesCurve;
  if (chartCurve && VALID_CURVES.has(chartCurve)) return chartCurve;
  return 'linear';
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
}

/**
 * Computes Fritsch-Carlson monotone cubic Hermite segments for ordered points.
 * Guarantees zero overshoot past local extrema or flat plateaus.
 */
function computeMonotoneCubicSegments(points: readonly CurvePoint[]): CubicSegment[] {
  const n = points.length;
  if (n < 2) return [];
  if (n === 2) {
    const p0 = points[0]!;
    const p1 = points[1]!;
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    return [
      {
        x1: p0.x,
        y1: p0.y,
        cp1x: p0.x + dx / 3,
        cp1y: p0.y + dy / 3,
        cp2x: p1.x - dx / 3,
        cp2y: p1.y - dy / 3,
        x2: p1.x,
        y2: p1.y,
      },
    ];
  }

  const h = new Array<number>(n - 1);
  const delta = new Array<number>(n - 1);
  for (let k = 0; k < n - 1; k++) {
    const dx = points[k + 1]!.x - points[k]!.x;
    const dy = points[k + 1]!.y - points[k]!.y;
    h[k] = dx;
    delta[k] = Math.abs(dx) > 1e-12 ? dy / dx : 0;
  }

  const m = new Array<number>(n).fill(0);
  m[0] = delta[0]!;
  m[n - 1] = delta[n - 2]!;

  for (let k = 1; k < n - 1; k++) {
    const dPrev = delta[k - 1]!;
    const dNext = delta[k]!;
    const hPrev = h[k - 1]!;
    const hNext = h[k]!;
    if (dPrev * dNext <= 0 || Math.abs(hPrev) <= 1e-12 || Math.abs(hNext) <= 1e-12) {
      m[k] = 0;
    } else {
      const w1 = 2 * hNext + hPrev;
      const w2 = hNext + 2 * hPrev;
      m[k] = (w1 + w2) / (w1 / dPrev + w2 / dNext);
    }
  }

  for (let k = 0; k < n - 1; k++) {
    const dk = delta[k]!;
    if (Math.abs(dk) <= 1e-12) {
      m[k] = 0;
      m[k + 1] = 0;
      continue;
    }
    const alpha = m[k]! / dk;
    const beta = m[k + 1]! / dk;
    const sq = alpha * alpha + beta * beta;
    if (sq > 9) {
      const tau = 3 / Math.sqrt(sq);
      m[k] = tau * alpha * dk;
      m[k + 1] = tau * beta * dk;
    }
  }

  const segments: CubicSegment[] = new Array(n - 1);
  for (let k = 0; k < n - 1; k++) {
    const p0 = points[k]!;
    const p1 = points[k + 1]!;
    const hk = h[k]!;
    segments[k] = {
      x1: p0.x,
      y1: p0.y,
      cp1x: p0.x + hk / 3,
      cp1y: p0.y + (m[k]! * hk) / 3,
      cp2x: p1.x - hk / 3,
      cp2y: p1.y - (m[k + 1]! * hk) / 3,
      x2: p1.x,
      y2: p1.y,
    };
  }
  return segments;
}

function appendForwardCommands(
  parts: string[],
  points: readonly CurvePoint[],
  curve: SeriesCurveType
): void {
  if (points.length < 2) return;
  if (curve === 'smooth') {
    const segs = computeMonotoneCubicSegments(points);
    for (const seg of segs) {
      parts.push(
        `C ${fmt(seg.cp1x)} ${fmt(seg.cp1y)} ${fmt(seg.cp2x)} ${fmt(seg.cp2y)} ${fmt(seg.x2)} ${fmt(seg.y2)}`
      );
    }
    return;
  }

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const cur = points[i]!;
    if (curve === 'stepAfter') {
      parts.push(`L ${fmt(cur.x)} ${fmt(prev.y)} L ${fmt(cur.x)} ${fmt(cur.y)}`);
    } else if (curve === 'stepBefore') {
      parts.push(`L ${fmt(prev.x)} ${fmt(cur.y)} L ${fmt(cur.x)} ${fmt(cur.y)}`);
    } else if (curve === 'step') {
      const midX = (prev.x + cur.x) / 2;
      parts.push(`L ${fmt(midX)} ${fmt(prev.y)} L ${fmt(midX)} ${fmt(cur.y)} L ${fmt(cur.x)} ${fmt(cur.y)}`);
    } else {
      parts.push(`L ${fmt(cur.x)} ${fmt(cur.y)}`);
    }
  }
}

function appendReversedCommands(
  parts: string[],
  points: readonly CurvePoint[],
  curve: SeriesCurveType
): void {
  if (points.length < 2) return;
  if (curve === 'smooth') {
    const segs = computeMonotoneCubicSegments(points);
    for (let i = segs.length - 1; i >= 0; i--) {
      const seg = segs[i]!;
      parts.push(
        `C ${fmt(seg.cp2x)} ${fmt(seg.cp2y)} ${fmt(seg.cp1x)} ${fmt(seg.cp1y)} ${fmt(seg.x1)} ${fmt(seg.y1)}`
      );
    }
    return;
  }

  for (let i = points.length - 1; i >= 1; i--) {
    const cur = points[i]!;
    const prev = points[i - 1]!;
    if (curve === 'stepAfter') {
      // Forward was (prev -> (cur.x, prev.y) -> cur); reverse goes (cur -> (cur.x, prev.y) -> prev).
      parts.push(`L ${fmt(cur.x)} ${fmt(prev.y)} L ${fmt(prev.x)} ${fmt(prev.y)}`);
    } else if (curve === 'stepBefore') {
      // Forward was (prev -> (prev.x, cur.y) -> cur); reverse goes (cur -> (prev.x, cur.y) -> prev).
      parts.push(`L ${fmt(prev.x)} ${fmt(cur.y)} L ${fmt(prev.x)} ${fmt(prev.y)}`);
    } else if (curve === 'step') {
      const midX = (prev.x + cur.x) / 2;
      parts.push(`L ${fmt(midX)} ${fmt(cur.y)} L ${fmt(midX)} ${fmt(prev.y)} L ${fmt(prev.x)} ${fmt(prev.y)}`);
    } else {
      parts.push(`L ${fmt(prev.x)} ${fmt(prev.y)}`);
    }
  }
}

/** Builds an SVG path string for a line series using the selected curve interpolation. */
export function buildCurveLinePath(points: readonly CurvePoint[], curve: SeriesCurveType): string {
  if (points.length === 0) return '';
  const p0 = points[0]!;
  if (points.length === 1) {
    return `M ${fmt(p0.x)} ${fmt(p0.y)}`;
  }
  const parts: string[] = [`M ${fmt(p0.x)} ${fmt(p0.y)}`];
  appendForwardCommands(parts, points, curve);
  return parts.join(' ');
}

/** Builds a closed SVG path string for an area fill anchored to baselineY. */
export function buildCurveAreaPath(
  points: readonly CurvePoint[],
  baselineY: number,
  curve: SeriesCurveType
): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (points.length === 1) {
    return `M ${fmt(first.x)} ${fmt(baselineY)} L ${fmt(first.x)} ${fmt(first.y)} L ${fmt(first.x)} ${fmt(baselineY)} Z`;
  }
  const parts: string[] = [
    `M ${fmt(first.x)} ${fmt(baselineY)}`,
    `L ${fmt(first.x)} ${fmt(first.y)}`,
  ];
  appendForwardCommands(parts, points, curve);
  parts.push(`L ${fmt(last.x)} ${fmt(baselineY)} Z`);
  return parts.join(' ');
}

/** Builds a closed SVG path string for a stacked area band bounded by upper and lower curves. */
export function buildCurveBandPath(
  upper: readonly CurvePoint[],
  lower: readonly CurvePoint[],
  curve: SeriesCurveType
): string {
  if (upper.length === 0 || lower.length === 0) return '';
  const firstUpper = upper[0]!;
  const lastLower = lower[lower.length - 1]!;
  const parts: string[] = [`M ${fmt(firstUpper.x)} ${fmt(firstUpper.y)}`];
  appendForwardCommands(parts, upper, curve);
  parts.push(`L ${fmt(lastLower.x)} ${fmt(lastLower.y)}`);
  appendReversedCommands(parts, lower, curve);
  parts.push('Z');
  return parts.join(' ');
}

/** Traces line or area upper boundary points onto a 2D Canvas context using the selected curve. */
export function traceCanvasCurvePath(
  ctx2d: CanvasRenderingContext2D,
  points: readonly CurvePoint[],
  curve: SeriesCurveType,
  moveToFirst = true
): void {
  if (points.length === 0) return;
  const p0 = points[0]!;
  if (moveToFirst) {
    ctx2d.moveTo(p0.x, p0.y);
  } else {
    ctx2d.lineTo(p0.x, p0.y);
  }
  if (points.length === 1) return;

  if (curve === 'smooth') {
    const segs = computeMonotoneCubicSegments(points);
    for (const seg of segs) {
      ctx2d.bezierCurveTo(seg.cp1x, seg.cp1y, seg.cp2x, seg.cp2y, seg.x2, seg.y2);
    }
    return;
  }

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const cur = points[i]!;
    if (curve === 'stepAfter') {
      ctx2d.lineTo(cur.x, prev.y);
      ctx2d.lineTo(cur.x, cur.y);
    } else if (curve === 'stepBefore') {
      ctx2d.lineTo(prev.x, cur.y);
      ctx2d.lineTo(cur.x, cur.y);
    } else if (curve === 'step') {
      const midX = (prev.x + cur.x) / 2;
      ctx2d.lineTo(midX, prev.y);
      ctx2d.lineTo(midX, cur.y);
      ctx2d.lineTo(cur.x, cur.y);
    } else {
      ctx2d.lineTo(cur.x, cur.y);
    }
  }
}
