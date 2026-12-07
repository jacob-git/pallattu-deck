import { describe, expect, it } from 'vitest';
import { normalizeChartState } from '../src/exploration.js';
import {
  applyPointSelectionChange,
  buildPointSelectionEvent,
  isPointInPolygon,
  resolveDatumPointKey,
  resolvePointSelectionConfig,
  selectPointsInLasso,
  simplifyLassoPath,
} from '../src/point-selection.js';

describe('Noncontiguous point selection and lasso helpers', () => {
  it('resolves point selection config and stable datum keys', () => {
    expect(resolvePointSelectionConfig(undefined)).toEqual({ enabled: false, mode: 'both' });
    expect(resolvePointSelectionConfig(true)).toEqual({ enabled: true, mode: 'both' });
    expect(resolvePointSelectionConfig({ mode: 'lasso', keyField: 'id' })).toEqual({
      enabled: true,
      mode: 'lasso',
      keyField: 'id',
    });
    expect(resolveDatumPointKey({ id: 'A-10' }, 3, 'id')).toBe('A-10');
    expect(resolveDatumPointKey({ name: 'x' }, 3, 'id')).toBe('3');
  });

  it('performs ray-casting point-in-polygon checks on convex and concave polygons', () => {
    const square = [
      { x: 10, y: 10 },
      { x: 50, y: 10 },
      { x: 50, y: 50 },
      { x: 10, y: 50 },
    ];
    expect(isPointInPolygon({ x: 30, y: 30 }, square)).toBe(true);
    expect(isPointInPolygon({ x: 5, y: 30 }, square)).toBe(false);
    expect(isPointInPolygon({ x: 30, y: 30 }, square.slice(0, 2))).toBe(false);

    // Concave U-shape polygon
    const uShape = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 80 },
      { x: 60, y: 80 },
      { x: 60, y: 0 },
      { x: 80, y: 0 },
      { x: 80, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(isPointInPolygon({ x: 10, y: 40 }, uShape)).toBe(true);
    expect(isPointInPolygon({ x: 40, y: 40 }, uShape)).toBe(false);
    expect(isPointInPolygon({ x: 40, y: 90 }, uShape)).toBe(true);
  });

  it('simplifies lasso paths and selects points inside polygon', () => {
    const simplified = simplifyLassoPath(
      [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 10, y: 0 },
        { x: 11, y: 1 },
        { x: 20, y: 20 },
      ],
      4
    );
    expect(simplified).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 20 },
    ]);

    const pts = [
      { key: 'p1', x: 15, y: 15 },
      { key: 'p2', x: 25, y: 25 },
      { key: 'p3', x: 80, y: 80 },
    ];
    const poly = [
      { x: 10, y: 10 },
      { x: 40, y: 10 },
      { x: 40, y: 40 },
      { x: 10, y: 40 },
    ];
    expect(selectPointsInLasso(pts, poly)).toEqual(['p1', 'p2']);
  });

  it('applies replace, sole-point toggle off, toggle, add, and clear actions and builds deterministic events', () => {
    let set = applyPointSelectionChange(new Set(), { type: 'replace', keys: ['a'] });
    expect(Array.from(set)).toEqual(['a']);

    // Re-selecting the sole selected point clears selection
    set = applyPointSelectionChange(set, { type: 'replace', keys: ['a'] });
    expect(Array.from(set)).toEqual([]);

    set = applyPointSelectionChange(set, { type: 'toggle', keys: ['a'] });
    set = applyPointSelectionChange(set, { type: 'toggle', keys: ['c'] });
    expect(Array.from(set)).toEqual(['a', 'c']);

    set = applyPointSelectionChange(set, { type: 'add', keys: ['b', 'c'] });
    expect(Array.from(set)).toEqual(['a', 'c', 'b']);

    const rows = [
      { id: 'a', v: 10 },
      { id: 'b', v: 20 },
      { id: 'c', v: 30 },
    ];
    const ev = buildPointSelectionEvent(rows, set, 'id', 'lasso');
    expect(ev).toEqual({
      keys: ['a', 'b', 'c'],
      indices: [0, 1, 2],
      data: rows,
      count: 3,
      source: 'lasso',
    });

    set = applyPointSelectionChange(set, { type: 'clear' });
    expect(set.size).toBe(0);
  });

  it('preserves deduplicated selectedPointKeys in normalizeChartState', () => {
    const state = normalizeChartState({ selectedPointKeys: ['p2', 'p1', 'p2'] });
    expect(state.selectedPointKeys).toEqual(['p2', 'p1']);
  });
});
