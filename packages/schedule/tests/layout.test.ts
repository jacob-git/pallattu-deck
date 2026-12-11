import { describe, expect, it } from 'vitest';
import {
  computeScheduleLayout,
  detectResourceConflicts,
  getVisibleResourceRange,
  packResourceLanes,
} from '../src/layout.js';
import type { ScheduleResource, ScheduleTask } from '../src/types.js';

describe('layout, lane packing, virtualization, and conflicts', () => {
  it('packs overlapping tasks into deterministic lanes while reusing lanes for sequential tasks', () => {
    const tasks: ScheduleTask[] = [
      { id: 't1', resourceId: 'r1', title: 'A', start: '2026-03-01T00:00:00Z', end: '2026-03-04T00:00:00Z' },
      { id: 't2', resourceId: 'r1', title: 'B', start: '2026-03-02T00:00:00Z', end: '2026-03-05T00:00:00Z' },
      { id: 't3', resourceId: 'r1', title: 'C', start: '2026-03-04T00:00:00Z', end: '2026-03-06T00:00:00Z' },
      { id: 'm1', resourceId: 'r1', title: 'M1', start: '2026-03-06T00:00:00Z', end: '2026-03-06T00:00:00Z', milestone: true },
      { id: 'm2', resourceId: 'r1', title: 'M2', start: '2026-03-06T00:00:00Z', end: '2026-03-06T00:00:00Z', milestone: true },
    ];

    const packed = packResourceLanes(tasks);
    expect(packed.laneCount).toBe(2);
    expect(packed.laneByTaskId.t1).toBe(0);
    expect(packed.laneByTaskId.t2).toBe(1);
    expect(packed.laneByTaskId.t3).toBe(0);
    expect(packed.laneByTaskId.m1).toBe(0);
    expect(packed.laneByTaskId.m2).toBe(1);
  });

  it('computes resource rows, cumulative offsets, bar geometries, and progress widths', () => {
    const resources: ScheduleResource[] = [
      { id: 'r1', label: 'Alpha' },
      { id: 'r2', label: 'Beta' },
    ];
    const tasks: ScheduleTask[] = [
      { id: 'a1', resourceId: 'r1', title: 'First', start: '2026-03-02T00:00:00Z', end: '2026-03-04T00:00:00Z', progress: 50 },
      { id: 'a2', resourceId: 'r1', title: 'Overlap', start: '2026-03-03T00:00:00Z', end: '2026-03-05T00:00:00Z' },
      { id: 'b1', resourceId: 'r2', title: 'Gate', start: '2026-03-05T00:00:00Z', end: '2026-03-05T00:00:00Z', milestone: true },
    ];

    const layout = computeScheduleLayout({
      resources,
      tasks,
      zoom: 'day',
      laneHeight: 28,
      laneGap: 6,
      rowPadding: 8,
      milestoneSize: 14,
      criticalTaskIds: new Set(['a2', 'b1']),
    });

    expect(layout.rows).toHaveLength(2);
    expect(layout.rows[0]?.laneCount).toBe(2);
    expect(layout.rows[0]?.height).toBe(8 * 2 + 2 * 28 + 6); // 78
    expect(layout.rowOffsets).toEqual([0, 78]);
    expect(layout.rows[1]?.height).toBe(8 * 2 + 28); // 44
    expect(layout.totalHeight).toBe(122);

    const a1 = layout.barByTaskId.a1!;
    expect(a1.progressWidth).toBeCloseTo(a1.width * 0.5, 6);
    expect(a1.critical).toBe(false);

    const b1 = layout.barByTaskId.b1!;
    expect(b1.milestone).toBe(true);
    expect(b1.width).toBe(14);
    expect(b1.critical).toBe(true);
  });

  it('finds visible row slice via O(log N) binary search for large schedules', () => {
    const resources: ScheduleResource[] = Array.from({ length: 1200 }, (_, i) => ({
      id: `r-${i}`,
      label: `Resource ${i}`,
    }));
    const tasks: ScheduleTask[] = resources.map((r, i) => ({
      id: `t-${i}`,
      resourceId: r.id,
      title: `Task ${i}`,
      start: '2026-03-01T00:00:00Z',
      end: '2026-03-03T00:00:00Z',
    }));

    const layout = computeScheduleLayout({ resources, tasks, zoom: 'day', laneHeight: 28, rowPadding: 6 });
    const rowHeight = layout.rows[0]!.height; // 40
    const slice = getVisibleResourceRange(layout.rowOffsets, layout.rows, 500 * rowHeight, 5 * rowHeight, 2);

    expect(slice.startIndex).toBe(498);
    expect(slice.endIndex).toBe(506);
  });

  it('detects strict overlap conflicts while ignoring touching intervals and milestones', () => {
    const tasks: ScheduleTask[] = [
      { id: 't1', resourceId: 'r1', title: 'A', start: Date.UTC(2026, 2, 1), end: Date.UTC(2026, 2, 4) },
      { id: 't2', resourceId: 'r1', title: 'B', start: Date.UTC(2026, 2, 3), end: Date.UTC(2026, 2, 6) },
      { id: 't3', resourceId: 'r1', title: 'C', start: Date.UTC(2026, 2, 6), end: Date.UTC(2026, 2, 8) },
      { id: 'm1', resourceId: 'r1', title: 'M', start: Date.UTC(2026, 2, 3, 12), end: Date.UTC(2026, 2, 3, 12), milestone: true },
    ];

    const conflicts = detectResourceConflicts(tasks);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toEqual({
      resourceId: 'r1',
      taskAId: 't1',
      taskBId: 't2',
      overlapStartMs: Date.UTC(2026, 2, 3),
      overlapEndMs: Date.UTC(2026, 2, 4),
      overlapMs: 86_400_000,
    });
  });
});
