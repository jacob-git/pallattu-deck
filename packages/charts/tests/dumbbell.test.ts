import { describe, expect, it } from 'vitest';
import { computeDumbbellLayout } from '../src/dumbbell.js';
import type { ChartDatum } from '../src/types.js';

describe('dumbbell chart math engine', () => {
  it('computes paired values, deltas, directions, bounds, and sorting', () => {
    const rows: ChartDatum[] = [
      { region: 'North', q1: 45, q4: 75 },
      { region: 'South', q1: 60, q4: 50 },
      { region: 'East', q1: 30, q4: 30 },
      { region: 'Bad', q1: null, q4: 40 },
    ];

    const layout = computeDumbbellLayout(
      rows,
      {
        type: 'dumbbell',
        xField: 'region',
        data: rows,
        dumbbell: { startField: 'q1', endField: 'q4', sortBy: 'delta' },
      },
      [],
      ['#2563eb', '#64748b']
    );

    expect(layout.items).toHaveLength(3);
    expect(layout.items[0]).toMatchObject({ label: 'North', delta: 30, direction: 'up' });
    expect(layout.items[1]).toMatchObject({ label: 'East', delta: 0, direction: 'flat' });
    expect(layout.items[2]).toMatchObject({ label: 'South', delta: -10, direction: 'down' });
    expect(layout.minVal).toBe(30);
    expect(layout.maxVal).toBe(75);
  });

  it('returns safe default bounds when no valid numeric pairs exist', () => {
    const layout = computeDumbbellLayout(
      [{ region: 'Empty', start: 'x', end: null }],
      { type: 'dumbbell', xField: 'region', data: [] },
      [],
      ['#2563eb']
    );
    expect(layout.items).toEqual([]);
    expect(layout.minVal).toBe(0);
    expect(layout.maxVal).toBe(100);
  });
});
