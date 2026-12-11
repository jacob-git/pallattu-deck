import { isPointInPolygon, type Point2D } from './point-selection.js';
import type { ChartDatum, ChartRendererMode, ChartType } from './types.js';

export const DEFAULT_CANVAS_THRESHOLD = 5000;

export const CANVAS_SUPPORTED_TYPES = new Set<ChartType>([
  'scatter',
  'line',
  'area',
  'heatmap',
]);

export interface CanvasHitPoint {
  px: number;
  py: number;
  index: number;
  seriesIndex: number;
  label: string;
  color: string;
  xValue: unknown;
  yValue: number;
  row: ChartDatum;
  key: string;
}

export interface CanvasSpatialIndex {
  cellSize: number;
  cols: number;
  rows: number;
  width: number;
  height: number;
  buckets: Map<number, number[]>;
  points: CanvasHitPoint[];
}

export function shouldUseCanvasRenderer(
  type: ChartType,
  dataCount: number,
  renderer?: ChartRendererMode,
  threshold = DEFAULT_CANVAS_THRESHOLD
): boolean {
  if (!CANVAS_SUPPORTED_TYPES.has(type)) return false;
  if (renderer === 'canvas') return true;
  if (renderer === 'auto') {
    const safeThreshold = Number.isFinite(threshold) && threshold > 0 ? threshold : DEFAULT_CANVAS_THRESHOLD;
    return dataCount >= safeThreshold;
  }
  return false;
}

export function buildSpatialIndex(
  points: CanvasHitPoint[],
  width: number,
  height: number,
  cellSize = 24
): CanvasSpatialIndex {
  const safeCell = Math.max(8, cellSize);
  const cols = Math.max(1, Math.ceil(Math.max(1, width) / safeCell));
  const rows = Math.max(1, Math.ceil(Math.max(1, height) / safeCell));
  const buckets = new Map<number, number[]>();

  for (let i = 0; i < points.length; i++) {
    const pt = points[i]!;
    const cx = Math.max(0, Math.min(cols - 1, Math.floor(pt.px / safeCell)));
    const cy = Math.max(0, Math.min(rows - 1, Math.floor(pt.py / safeCell)));
    const key = cy * cols + cx;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = [];
      buckets.set(key, bucket);
    }
    bucket.push(i);
  }

  return { cellSize: safeCell, cols, rows, width, height, buckets, points };
}

export function findNearestPoint(
  index: CanvasSpatialIndex,
  mx: number,
  my: number,
  maxRadiusPx = 14
): CanvasHitPoint | null {
  if (index.points.length === 0) return null;
  const { cellSize, cols, rows, buckets, points } = index;
  const cx = Math.max(0, Math.min(cols - 1, Math.floor(mx / cellSize)));
  const cy = Math.max(0, Math.min(rows - 1, Math.floor(my / cellSize)));
  const span = Math.max(1, Math.ceil(maxRadiusPx / cellSize));
  const maxDistSq = maxRadiusPx * maxRadiusPx;

  let bestIdx = -1;
  let bestDistSq = maxDistSq;

  for (let dy = -span; dy <= span; dy++) {
    const ny = cy + dy;
    if (ny < 0 || ny >= rows) continue;
    for (let dx = -span; dx <= span; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= cols) continue;
      const bucket = buckets.get(ny * cols + nx);
      if (!bucket) continue;
      for (const idx of bucket) {
        const pt = points[idx]!;
        const ddx = pt.px - mx;
        const ddy = pt.py - my;
        const dSq = ddx * ddx + ddy * ddy;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }
  }

  return bestIdx >= 0 ? points[bestIdx]! : null;
}

export function findHeatmapCell(
  mx: number,
  my: number,
  plotW: number,
  plotH: number,
  xCount: number,
  yCount: number
): { xi: number; yi: number } | null {
  if (xCount <= 0 || yCount <= 0 || plotW <= 0 || plotH <= 0) return null;
  if (mx < 0 || my < 0 || mx > plotW || my > plotH) return null;
  const xi = Math.max(0, Math.min(xCount - 1, Math.floor((mx / plotW) * xCount)));
  const yi = Math.max(0, Math.min(yCount - 1, Math.floor((my / plotH) * yCount)));
  return { xi, yi };
}

export function interpolateCanvasHeatmapColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const stops: [number, number, number][] = [
    [239, 246, 255],
    [59, 130, 246],
    [30, 58, 138],
  ];
  const scaled = clamped * 2;
  const idx = scaled >= 2 ? 1 : Math.floor(scaled);
  const localT = scaled - idx;
  const a = stops[idx]!;
  const b = stops[idx + 1]!;
  const r = Math.round(a[0] + (b[0] - a[0]) * localT);
  const g = Math.round(a[1] + (b[1] - a[1]) * localT);
  const bl = Math.round(a[2] + (b[2] - a[2]) * localT);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function sampleKeyboardPoints(points: CanvasHitPoint[], maxCount = 24): CanvasHitPoint[] {
  if (points.length <= maxCount) return points;
  const selected = new Set<number>([0, points.length - 1]);
  let minIdx = 0;
  let maxIdx = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i]!.yValue < points[minIdx]!.yValue) minIdx = i;
    if (points[i]!.yValue > points[maxIdx]!.yValue) maxIdx = i;
  }
  selected.add(minIdx);
  selected.add(maxIdx);

  const step = Math.max(1, (points.length - 1) / Math.max(1, maxCount - 1));
  for (let p = 0; p < points.length && selected.size < maxCount; p += step) {
    selected.add(Math.min(points.length - 1, Math.round(p)));
  }

  return Array.from(selected)
    .sort((a, b) => a - b)
    .map((idx) => points[idx]!);
}

/**
 * Selects deduplicated Canvas point keys contained inside a lasso polygon,
 * pre-filtering by polygon bounding box so 100K+ point checks stay fast.
 */
export function selectCanvasPointsInLasso(
  points: CanvasHitPoint[],
  polygon: Point2D[]
): string[] {
  if (polygon.length < 3 || points.length === 0) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of polygon) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }

  const matched = new Set<string>();
  for (const pt of points) {
    if (pt.px < minX || pt.px > maxX || pt.py < minY || pt.py > maxY) continue;
    if (isPointInPolygon({ x: pt.px, y: pt.py }, polygon)) {
      matched.add(pt.key);
    }
  }
  return Array.from(matched);
}
