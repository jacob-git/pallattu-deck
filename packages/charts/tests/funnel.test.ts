import { describe, expect, it } from 'vitest';
import { computeFunnelStages, formatFunnelPercent } from '../src/index.js';

describe('Funnel stage computation helpers', () => {
  it('computes ordered stages, conversion rates, drop-off, and width ratios from pre-aggregated rows', () => {
    const rows = [
      { stage: 'Signup', users: 1000, accounts: [{ id: 'A1' }, { id: 'A2' }] },
      { stage: 'Verified', users: 750, accounts: [{ id: 'A3' }] },
      { stage: 'Trial', users: 300, accounts: [{ id: 'A4' }] },
      { stage: 'Checkout', users: 120, accounts: [{ id: 'A5' }] },
      { stage: 'Payment', users: 90, accounts: [{ id: 'A6' }] },
    ];

    const stages = computeFunnelStages(rows, 'stage', 'users', {
      recordsField: 'accounts',
    });

    expect(stages.map((s) => s.stage)).toEqual([
      'Signup',
      'Verified',
      'Trial',
      'Checkout',
      'Payment',
    ]);
    expect(stages[0]!.widthRatio).toBe(1);
    expect(stages[0]!.conversionFromFirst).toBe(1);
    expect(stages[0]!.conversionFromPrev).toBeNull();
    expect(stages[0]!.dropOffCount).toBeNull();
    expect(stages[0]!.records).toEqual([{ id: 'A1' }, { id: 'A2' }]);

    expect(stages[1]!.conversionFromFirst).toBeCloseTo(0.75, 5);
    expect(stages[1]!.conversionFromPrev).toBeCloseTo(0.75, 5);
    expect(stages[1]!.dropOffCount).toBe(250);
    expect(stages[1]!.dropOffRate).toBeCloseTo(0.25, 5);

    expect(stages[2]!.conversionFromFirst).toBeCloseTo(0.3, 5);
    expect(stages[2]!.conversionFromPrev).toBeCloseTo(0.4, 5);
    expect(stages[2]!.dropOffCount).toBe(450);
    expect(stages[2]!.dropOffRate).toBeCloseTo(0.6, 5);

    expect(stages[4]!.conversionFromFirst).toBeCloseTo(0.09, 5);
    expect(stages[4]!.conversionFromPrev).toBeCloseTo(0.75, 5);
    expect(stages[4]!.dropOffCount).toBe(30);
    expect(stages[4]!.records).toEqual([{ id: 'A6' }]);
  });

  it('handles zero-count stages (leading, middle, and post-zero) without dividing by zero', () => {
    const middleZero = computeFunnelStages(
      [
        { stage: 'Signup', users: 400 },
        { stage: 'Security Review', users: 0 },
        { stage: 'Payment', users: 100 },
      ],
      'stage',
      'users'
    );

    expect(middleZero[1]!.count).toBe(0);
    expect(middleZero[1]!.widthRatio).toBe(0);
    expect(middleZero[1]!.conversionFromFirst).toBe(0);
    expect(middleZero[1]!.conversionFromPrev).toBe(0);
    expect(middleZero[1]!.dropOffCount).toBe(400);
    expect(middleZero[1]!.dropOffRate).toBe(1);

    // Stage after a zero-count stage must report null instead of Infinity or NaN
    expect(middleZero[2]!.conversionFromPrev).toBeNull();
    expect(middleZero[2]!.dropOffRate).toBeNull();
    expect(middleZero[2]!.dropOffCount).toBe(-100);
    expect(middleZero[2]!.conversionFromFirst).toBeCloseTo(0.25, 5);
    expect(formatFunnelPercent(middleZero[2]!.conversionFromPrev)).toBe('N/A');

    // Leading zero-count stage never divides conversionFromFirst by zero
    const leadingZero = computeFunnelStages(
      [
        { stage: 'Signup', users: 0 },
        { stage: 'Payment', users: 25 },
      ],
      'stage',
      'users'
    );
    expect(leadingZero[0]!.conversionFromFirst).toBeNull();
    expect(leadingZero[1]!.conversionFromFirst).toBeNull();
    expect(leadingZero[1]!.conversionFromPrev).toBeNull();
    expect(leadingZero[1]!.widthRatio).toBe(1);
    expect(formatFunnelPercent(leadingZero[1]!.conversionFromFirst)).toBe('N/A');
  });

  it('enforces explicit stageOrder and synthesizes missing stages at count 0', () => {
    const outOfOrder = [
      { stage: 'Payment', users: 60 },
      { stage: 'Signup', users: 500 },
      { stage: 'Trial', users: 180 },
    ];

    const ordered = computeFunnelStages(outOfOrder, 'stage', 'users', {
      stageOrder: ['Signup', 'Verified', 'Trial', 'Checkout', 'Payment'],
    });

    expect(ordered.map((s) => [s.stage, s.count])).toEqual([
      ['Signup', 500],
      ['Verified', 0],
      ['Trial', 180],
      ['Checkout', 0],
      ['Payment', 60],
    ]);
    expect(ordered[1]!.records).toEqual([]);
    expect(ordered[2]!.conversionFromPrev).toBeNull();
    expect(ordered[4]!.conversionFromPrev).toBeNull();
  });

  it('aggregates raw record rows when yField is omitted and retains contributing records', () => {
    const events = [
      { userId: 'u1', stage: 'Signup' },
      { userId: 'u2', stage: 'Signup' },
      { userId: 'u3', stage: 'Signup' },
      { userId: 'u1', stage: 'Trial' },
      { userId: 'u2', stage: 'Trial' },
      { userId: 'u1', stage: 'Payment' },
    ];

    const stages = computeFunnelStages(events, 'stage', undefined, {
      stageOrder: ['Signup', 'Verified', 'Trial', 'Payment'],
    });

    expect(stages.map((s) => [s.stage, s.count])).toEqual([
      ['Signup', 3],
      ['Verified', 0],
      ['Trial', 2],
      ['Payment', 1],
    ]);
    expect(stages[0]!.records.map((r) => r.userId)).toEqual(['u1', 'u2', 'u3']);
    expect(stages[2]!.records.map((r) => r.userId)).toEqual(['u1', 'u2']);
    expect(stages[3]!.conversionFromFirst).toBeCloseTo(1 / 3, 5);
  });
});
