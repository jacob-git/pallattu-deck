import { describe, expect, it } from 'vitest';
import {
  appendBoundedPoints,
  patchLatestDatum,
  reconcileSelectionOnAppend,
  reconcileViewportOnAppend,
} from '../src/index.js';

describe('Incremental series updates helpers', () => {
  it('appends single or batched samples and evicts oldest points when maxPoints is set', () => {
    const base = [
      { ts: 1, v: 10 },
      { ts: 2, v: 20 },
      { ts: 3, v: 30 },
    ];

    const unbounded = appendBoundedPoints(base, { ts: 4, v: 40 });
    expect(unbounded.appendedCount).toBe(1);
    expect(unbounded.evictedCount).toBe(0);
    expect(unbounded.data).toHaveLength(4);
    expect(base).toHaveLength(3);

    const bounded = appendBoundedPoints(
      base,
      [
        { ts: 4, v: 40 },
        { ts: 5, v: 50 },
      ],
      3
    );
    expect(bounded.appendedCount).toBe(2);
    expect(bounded.evictedCount).toBe(2);
    expect(bounded.data).toEqual([
      { ts: 3, v: 30 },
      { ts: 4, v: 40 },
      { ts: 5, v: 50 },
    ]);

    const empty = appendBoundedPoints(base, [], 3);
    expect(empty.appendedCount).toBe(0);
    expect(empty.evictedCount).toBe(0);
    expect(empty.data).toEqual(base);
  });

  it('patches the latest datum via partial object or updater and respects matchX guard', () => {
    const base = [
      { ts: '10:00', latency: 40, retries: 1 },
      { ts: '10:01', latency: 52, retries: 2 },
    ];

    const partial = patchLatestDatum(base, { latency: 48 });
    expect(partial.updated).toBe(true);
    expect(partial.latest).toEqual({ ts: '10:01', latency: 48, retries: 2 });
    expect(partial.data[0]).toEqual(base[0]);
    expect(base[1]!.latency).toBe(52);

    const fnPatch = patchLatestDatum(base, (latest) => ({
      ...latest,
      latency: Number(latest.latency) + 5,
    }));
    expect(fnPatch.updated).toBe(true);
    expect(fnPatch.latest?.latency).toBe(57);

    const stale = patchLatestDatum(
      base,
      { latency: 99 },
      { xField: 'ts', matchX: '10:00' }
    );
    expect(stale.updated).toBe(false);
    expect(stale.data).toEqual(base);

    const emptyPatch = patchLatestDatum([], { latency: 10 });
    expect(emptyPatch.updated).toBe(false);
    expect(emptyPatch.latest).toBeNull();
  });

  it('reconciles zoomed viewport under follow and freeze policies', () => {
    // Full viewport stays full
    expect(
      reconcileViewportOnAppend({ start: 0, end: 1 }, 50, 1, 1, 'follow')
    ).toEqual({ viewport: { start: 0, end: 1 }, adjusted: false });

    // Follow policy keeps right edge pinned to 1 when user is tailing live
    const liveFollow = reconcileViewportOnAppend(
      { start: 0.6, end: 1 },
      50,
      2,
      2,
      'follow'
    );
    expect(liveFollow.viewport.end).toBe(1);
    expect(liveFollow.viewport.start).toBe(0.6);

    // Follow policy shifts historical zoomed window left by evictedCount as new points arrive
    const histFollow = reconcileViewportOnAppend(
      { start: 0.4, end: 0.8 },
      101,
      5,
      5,
      'follow'
    );
    expect(histFollow.adjusted).toBe(true);
    expect(histFollow.viewport.start).toBeCloseTo(0.35, 5);
    expect(histFollow.viewport.end).toBeCloseTo(0.75, 5);

    // Freeze policy shifts zoomed window indices left as oldest points evict instead of jumping
    const freezeRightEdge = reconcileViewportOnAppend(
      { start: 0.6, end: 1 },
      101,
      10,
      10,
      'freeze'
    );
    expect(freezeRightEdge.adjusted).toBe(true);
    expect(freezeRightEdge.viewport.start).toBeCloseTo(0.5, 5);
    expect(freezeRightEdge.viewport.end).toBeCloseTo(0.9, 5);

    // Complete eviction of a zoomed window clamps cleanly to leading edge while preserving span
    const allEvicted = reconcileViewportOnAppend(
      { start: 0.1, end: 0.3 },
      101,
      50,
      50,
      'freeze'
    );
    expect(allEvicted.adjusted).toBe(true);
    expect(allEvicted.viewport.start).toBe(0);
    expect(allEvicted.viewport.end).toBeCloseTo(0.2, 5);
  });

  it('reconciles selectedCategory, selectedRange, and selectedPointKeys across eviction', () => {
    const nextData = [
      { id: 'P3', ts: 't3', val: 30 },
      { id: 'P4', ts: 't4', val: 40 },
      { id: 'P5', ts: 't5', val: 50 },
    ];

    // Kept key + evicted key with keyField
    const withKeys = reconcileSelectionOnAppend({
      nextData,
      evictedCount: 2,
      xField: 'ts',
      keyField: 'id',
      selectedCategory: 't3',
      selectedRange: { start: 't2', end: 't4' },
      selectedPointKeys: new Set(['P1', 'P4']),
    });
    expect(withKeys.selectedCategory).toBe('t3');
    expect(withKeys.categoryChanged).toBe(false);
    expect(withKeys.selectedRange).toEqual({ start: 't3', end: 't4' });
    expect(withKeys.rangeChanged).toBe(true);
    expect(Array.from(withKeys.selectedPointKeys)).toEqual(['P4']);
    expect(withKeys.pointSelectionChanged).toBe(true);

    // Index-based keys shift left by evictedCount and drop aged-out entries
    const withoutKeyField = reconcileSelectionOnAppend({
      nextData,
      evictedCount: 2,
      xField: 'ts',
      selectedCategory: 't1',
      selectedRange: { start: 't1', end: 't2' },
      selectedPointKeys: new Set(['1', '3', '4']),
    });
    expect(withoutKeyField.selectedCategory).toBeUndefined();
    expect(withoutKeyField.selectedRange).toBeNull();
    expect(Array.from(withoutKeyField.selectedPointKeys)).toEqual(['1', '2']);
  });
});
