import type { LayoutItem } from './types.js';

export function cloneLayout(items: LayoutItem[]): LayoutItem[] {
  return items.map((item) => ({ ...item }));
}

export function collides(a: LayoutItem, b: LayoutItem): boolean {
  if (a.id === b.id) return false;
  if (a.x + a.w <= b.x) return false;
  if (a.x >= b.x + b.w) return false;
  if (a.y + a.h <= b.y) return false;
  if (a.y >= b.y + b.h) return false;
  return true;
}

export function clampItem(item: LayoutItem, columns: number): LayoutItem {
  const minW = Math.max(1, item.minW ?? 1);
  const maxW = Math.min(columns, item.maxW ?? columns);
  const minH = Math.max(1, item.minH ?? 1);
  const maxH = item.maxH !== undefined ? Math.max(minH, item.maxH) : Infinity;

  const w = Math.min(Math.max(Math.round(item.w), minW), maxW);
  const h = Math.min(Math.max(Math.round(item.h), minH), maxH);
  const x = Math.min(Math.max(Math.round(item.x), 0), Math.max(0, columns - w));
  const y = Math.max(0, Math.round(item.y));

  return { ...item, x, y, w, h };
}

export function sortLayoutItems(items: LayoutItem[]): LayoutItem[] {
  return [...items].sort((a, b) => {
    if (a.y !== b.y) return a.y - b.y;
    if (a.x !== b.x) return a.x - b.x;
    return a.id.localeCompare(b.id);
  });
}

function pushCollidingItems(items: LayoutItem[], anchor: LayoutItem, columns: number): void {
  const sorted = sortLayoutItems(items);
  for (const other of sorted) {
    if (other.id === anchor.id || other.static) continue;
    if (collides(anchor, other)) {
      other.y = anchor.y + anchor.h;
      const clamped = clampItem(other, columns);
      other.x = clamped.x;
      other.y = clamped.y;
      pushCollidingItems(items, other, columns);
    }
  }
}

export function compactVertical(items: LayoutItem[], columns: number): LayoutItem[] {
  const working = cloneLayout(items).map((item) => clampItem(item, columns));
  const sorted = sortLayoutItems(working);
  const placed: LayoutItem[] = [];

  for (const item of sorted) {
    if (item.static) {
      placed.push(item);
      continue;
    }

    while (item.y > 0) {
      const candidate: LayoutItem = { ...item, y: item.y - 1 };
      const hasCollision = placed.some((other) => collides(candidate, other));
      if (hasCollision) break;
      item.y -= 1;
    }

    // If a static item blocks the current spot, push down until free
    while (placed.some((other) => collides(item, other))) {
      item.y += 1;
    }

    placed.push(item);
  }

  // Restore original order by id
  const byId = new Map(placed.map((item) => [item.id, item]));
  return items.map((orig) => byId.get(orig.id) ?? orig);
}

export function resolveCollisions(
  items: LayoutItem[],
  movedId: string,
  columns: number
): LayoutItem[] {
  const working = cloneLayout(items).map((item) => clampItem(item, columns));
  const moved = working.find((item) => item.id === movedId);
  if (!moved) return working;

  pushCollidingItems(working, moved, columns);
  return compactVertical(working, columns);
}

export function moveItem(
  items: LayoutItem[],
  id: string,
  nextX: number,
  nextY: number,
  columns: number
): LayoutItem[] {
  const working = cloneLayout(items);
  const target = working.find((item) => item.id === id);
  if (!target || target.static) return working;

  const clamped = clampItem({ ...target, x: nextX, y: nextY }, columns);
  target.x = clamped.x;
  target.y = clamped.y;
  target.w = clamped.w;
  target.h = clamped.h;

  return resolveCollisions(working, id, columns);
}

export function resizeItem(
  items: LayoutItem[],
  id: string,
  nextW: number,
  nextH: number,
  columns: number
): LayoutItem[] {
  const working = cloneLayout(items);
  const target = working.find((item) => item.id === id);
  if (!target || target.static) return working;

  const maxAllowedW = Math.min(target.maxW ?? columns, columns - target.x);
  const clamped = clampItem(
    { ...target, w: Math.min(nextW, maxAllowedW), h: nextH },
    columns
  );
  target.w = clamped.w;
  target.h = clamped.h;

  return resolveCollisions(working, id, columns);
}

export function findFirstAvailablePosition(
  items: LayoutItem[],
  w: number,
  h: number,
  columns: number
): { x: number; y: number } {
  const width = Math.min(Math.max(1, Math.round(w)), columns);
  const height = Math.max(1, Math.round(h));
  const maxY = items.reduce((max, item) => Math.max(max, item.y + item.h), 0);

  for (let y = 0; y <= maxY + 1; y++) {
    for (let x = 0; x <= columns - width; x++) {
      const candidate: LayoutItem = { id: '__candidate__', x, y, w: width, h: height };
      if (!items.some((item) => collides(candidate, item))) {
        return { x, y };
      }
    }
  }

  return { x: 0, y: maxY };
}

export function pixelDeltaToGridDelta(
  dx: number,
  dy: number,
  colWidth: number,
  rowHeight: number,
  gap: number
): { dCols: number; dRows: number } {
  const colStep = Math.max(1, colWidth + gap);
  const rowStep = Math.max(1, rowHeight + gap);
  return {
    dCols: Math.round(dx / colStep),
    dRows: Math.round(dy / rowStep),
  };
}

export function computeResponsiveColumns(
  containerWidth: number,
  baseColumns: number
): number {
  if (containerWidth <= 0) return baseColumns;
  if (containerWidth < 600) return 1;
  if (containerWidth < 900) return Math.min(baseColumns, 6);
  return baseColumns;
}

export function reflowForColumns(
  items: LayoutItem[],
  targetColumns: number,
  baseColumns = 12
): LayoutItem[] {
  if (targetColumns >= baseColumns) {
    return cloneLayout(items);
  }

  const sorted = sortLayoutItems(items);
  const placed: LayoutItem[] = [];

  for (const item of sorted) {
    if (targetColumns === 1) {
      const y = placed.reduce((max, p) => Math.max(max, p.y + p.h), 0);
      placed.push({ ...item, x: 0, y, w: 1 });
      continue;
    }

    const scaledW = Math.min(
      targetColumns,
      Math.max(1, Math.round((item.w / Math.max(1, baseColumns)) * targetColumns))
    );
    const slot = findFirstAvailablePosition(placed, scaledW, item.h, targetColumns);
    placed.push({ ...item, x: slot.x, y: slot.y, w: scaledW });
  }

  const byId = new Map(placed.map((p) => [p.id, p]));
  return items.map((orig) => byId.get(orig.id) ?? orig);
}
