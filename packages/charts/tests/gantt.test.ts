import { describe, expect, it } from 'vitest';
import {
  computeGanttLayout,
  formatGanttDuration,
  parseGanttTimeMs,
} from '../src/gantt.js';
import type { ChartDatum } from '../src/types.js';

describe('gantt chart math engine', () => {
  it('parses numbers, Dates, and ISO date strings and formats durations', () => {
    const ms = Date.UTC(2026, 2, 10, 12, 0);
    expect(parseGanttTimeMs(ms)).toBe(ms);
    expect(parseGanttTimeMs(new Date(ms))).toBe(ms);
    expect(parseGanttTimeMs('2026-03-10T12:00:00Z')).toBe(ms);
    expect(parseGanttTimeMs('')).toBeNull();
    expect(parseGanttTimeMs('invalid')).toBeNull();

    expect(formatGanttDuration(0)).toBe('0d');
    expect(formatGanttDuration(6 * 3_600_000)).toBe('6h');
    expect(formatGanttDuration(3 * 86_400_000)).toBe('3d');
    expect(formatGanttDuration(2.5 * 86_400_000)).toBe('2.5d');
  });

  it('computes timeline items, milestones, clamped progress, group legend, ticks, and todayLine', () => {
    const rows: ChartDatum[] = [
      { task: 'Spec', phase: 'Design', start: '2026-03-01T00:00:00Z', end: '2026-03-04T00:00:00Z', progress: 120 },
      { task: 'Build', phase: 'Eng', start: '2026-03-04T00:00:00Z', end: '2026-03-09T00:00:00Z', progress: 45 },
      { task: 'Launch', phase: 'Eng', start: '2026-03-09T00:00:00Z', end: '2026-03-09T00:00:00Z', milestone: true },
      { task: 'Broken', phase: 'Eng', start: 'bad', end: 'bad' },
    ];

    const layout = computeGanttLayout(
      rows,
      'task',
      {
        startField: 'start',
        endField: 'end',
        groupField: 'phase',
        progressField: 'progress',
        milestoneField: 'milestone',
        todayLine: '2026-03-06T00:00:00Z',
      },
      ['#2563eb', '#0d9488']
    );

    expect(layout.items).toHaveLength(3);
    expect(layout.items[0]?.progress).toBe(100);
    expect(layout.items[0]?.durationMs).toBe(3 * 86_400_000);
    expect(layout.items[1]?.progress).toBe(45);
    expect(layout.items[2]?.milestone).toBe(true);
    expect(layout.milestoneCount).toBe(1);
    expect(layout.legendGroups).toEqual([
      { label: 'Design', color: '#2563eb' },
      { label: 'Eng', color: '#0d9488' },
    ]);
    expect(layout.ticks).toHaveLength(5);
    expect(layout.todayMs).toBe(Date.UTC(2026, 2, 6));
  });

  it('returns empty summary safely when no valid date rows exist', () => {
    const empty = computeGanttLayout([{ task: 'None', start: null, end: null }], 'task', undefined, []);
    expect(empty.items).toEqual([]);
    expect(empty.ticks).toEqual([]);
    expect(empty.legendGroups).toEqual([]);
  });
});
