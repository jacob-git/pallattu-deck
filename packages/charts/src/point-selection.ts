import type {
  ChartDatum,
  ChartOptions,
  ChartPointSelectionEvent,
  ChartPointSelectionMode,
  ChartPointSelectionSource,
} from './types.js';

export interface Point2D {
  x: number;
  y: number;
}

export interface ResolvedPointSelectionConfig {
  enabled: boolean;
  mode: ChartPointSelectionMode;
  keyField?: string;
}

export function resolvePointSelectionConfig(
  opt: ChartOptions['pointSelection']
): ResolvedPointSelectionConfig {
  if (!opt) {
    return { enabled: false, mode: 'both' };
  }
  if (opt === true) {
    return { enabled: true, mode: 'both' };
  }
  return {
    enabled: opt.enabled !== false,
    mode: opt.mode ?? 'both',
    keyField: opt.keyField,
  };
}

export function resolveDatumPointKey(
  row: ChartDatum,
  index: number,
  keyField?: string
): string {
  if (keyField) {
    const raw = row[keyField];
    if (raw !== null && raw !== undefined && String(raw) !== '') {
      return String(raw);
    }
  }
  return String(index);
}

export function isPointInPolygon(point: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]!.x;
    const yi = polygon[i]!.y;
    const xj = polygon[j]!.x;
    const yj = polygon[j]!.y;
    const intersects =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function simplifyLassoPath(points: Point2D[], minDistPx = 4): Point2D[] {
  if (points.length <= 2) return points.slice();
  const minSq = minDistPx * minDistPx;
  const out: Point2D[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1]!;
    const cur = points[i]!;
    const dx = cur.x - prev.x;
    const dy = cur.y - prev.y;
    if (dx * dx + dy * dy >= minSq) {
      out.push(cur);
    }
  }
  const last = points[points.length - 1]!;
  const prev = out[out.length - 1]!;
  if (last.x !== prev.x || last.y !== prev.y) {
    out.push(last);
  }
  return out;
}

export function selectPointsInLasso<T extends { key: string; x: number; y: number }>(
  points: T[],
  polygon: Point2D[]
): string[] {
  if (polygon.length < 3 || points.length === 0) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const selected: string[] = [];
  const seen = new Set<string>();
  for (const pt of points) {
    if (pt.x < minX || pt.x > maxX || pt.y < minY || pt.y > maxY) continue;
    if (isPointInPolygon({ x: pt.x, y: pt.y }, polygon) && !seen.has(pt.key)) {
      seen.add(pt.key);
      selected.push(pt.key);
    }
  }
  return selected;
}

export function applyPointSelectionChange(
  currentKeys: ReadonlySet<string>,
  action: { type: 'replace' | 'toggle' | 'add' | 'clear'; keys?: string[] }
): Set<string> {
  if (action.type === 'clear') {
    return new Set();
  }
  const incoming = action.keys ?? [];
  if (action.type === 'replace') {
    if (incoming.length === 1 && currentKeys.size === 1 && currentKeys.has(incoming[0]!)) {
      return new Set();
    }
    return new Set(incoming);
  }
  const next = new Set(currentKeys);
  if (action.type === 'toggle') {
    for (const k of incoming) {
      if (next.has(k)) next.delete(k);
      else next.add(k);
    }
    return next;
  }
  for (const k of incoming) {
    next.add(k);
  }
  return next;
}

export function buildPointSelectionEvent(
  data: ChartDatum[],
  selectedKeys: ReadonlySet<string>,
  keyField: string | undefined,
  source: ChartPointSelectionSource
): ChartPointSelectionEvent {
  const keys: string[] = [];
  const indices: number[] = [];
  const matchedData: ChartDatum[] = [];
  if (selectedKeys.size > 0) {
    data.forEach((row, idx) => {
      const key = resolveDatumPointKey(row, idx, keyField);
      if (selectedKeys.has(key)) {
        keys.push(key);
        indices.push(idx);
        matchedData.push(row);
      }
    });
  }
  return {
    keys,
    indices,
    data: matchedData,
    count: matchedData.length,
    source,
  };
}
