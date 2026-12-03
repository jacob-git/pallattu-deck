import { describe, expect, it } from 'vitest';
import {
  clampItem,
  collides,
  compactVertical,
  findFirstAvailablePosition,
  moveItem,
  pixelDeltaToGridDelta,
  resizeItem,
  type LayoutItem,
} from '../src/index.js';

describe('@pallattu/layout math', () => {
  it('detects collisions accurately', () => {
    const a: LayoutItem = { id: 'a', x: 0, y: 0, w: 4, h: 2 };
    const b: LayoutItem = { id: 'b', x: 3, y: 1, w: 4, h: 2 };
    const c: LayoutItem = { id: 'c', x: 4, y: 0, w: 4, h: 2 };

    expect(collides(a, b)).toBe(true);
    expect(collides(a, c)).toBe(false);
    expect(collides(a, a)).toBe(false);
  });

  it('clamps items within grid bounds and min/max limits', () => {
    const clamped = clampItem(
      { id: 'a', x: 10, y: -3, w: 5, h: 0, minW: 2, minH: 2 },
      12
    );
    expect(clamped).toMatchObject({ x: 7, y: 0, w: 5, h: 2 });
  });

  it('pushes colliding neighbors down and compacts vertically on move', () => {
    const items: LayoutItem[] = [
      { id: 'a', x: 0, y: 0, w: 6, h: 2 },
      { id: 'b', x: 6, y: 0, w: 6, h: 2 },
      { id: 'c', x: 0, y: 2, w: 6, h: 2 },
    ];

    const moved = moveItem(items, 'b', 0, 0, 12);
    const byId = Object.fromEntries(moved.map((i) => [i.id, i]));

    expect(byId.b).toMatchObject({ x: 0, y: 0, w: 6, h: 2 });
    expect(byId.a).toMatchObject({ x: 0, y: 2, w: 6, h: 2 });
    expect(byId.c).toMatchObject({ x: 0, y: 4, w: 6, h: 2 });
  });

  it('reflows neighbors when resizing an item wider or taller', () => {
    const items: LayoutItem[] = [
      { id: 'a', x: 0, y: 0, w: 4, h: 2 },
      { id: 'b', x: 4, y: 0, w: 4, h: 2 },
    ];

    const resized = resizeItem(items, 'a', 8, 2, 12);
    const byId = Object.fromEntries(resized.map((i) => [i.id, i]));

    expect(byId.a).toMatchObject({ x: 0, y: 0, w: 8, h: 2 });
    expect(byId.b).toMatchObject({ x: 4, y: 2, w: 4, h: 2 });
  });

  it('compacts gaps vertically while respecting static items', () => {
    const items: LayoutItem[] = [
      { id: 'pinned', x: 0, y: 2, w: 4, h: 2, static: true },
      { id: 'belowPinned', x: 0, y: 6, w: 4, h: 2 },
      { id: 'besidePinned', x: 4, y: 6, w: 4, h: 2 },
    ];

    const compacted = compactVertical(items, 12);
    const byId = Object.fromEntries(compacted.map((i) => [i.id, i]));

    expect(byId.pinned?.y).toBe(2);
    expect(byId.belowPinned?.y).toBe(4);
    expect(byId.besidePinned?.y).toBe(0);
  });

  it('finds the first available slot and converts pixel deltas to grid deltas', () => {
    const items: LayoutItem[] = [
      { id: 'a', x: 0, y: 0, w: 6, h: 2 },
      { id: 'b', x: 6, y: 0, w: 4, h: 2 },
    ];

    expect(findFirstAvailablePosition(items, 2, 2, 12)).toEqual({ x: 10, y: 0 });
    expect(findFirstAvailablePosition(items, 4, 2, 12)).toEqual({ x: 0, y: 2 });
    expect(pixelDeltaToGridDelta(175, 160, 80, 72, 12)).toEqual({ dCols: 2, dRows: 2 });
  });
});
