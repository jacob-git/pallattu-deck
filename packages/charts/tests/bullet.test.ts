import { describe, expect, it } from 'vitest';
import { computeBulletLayout } from '../src/bullet.js';

describe('computeBulletLayout', () => {
  it('computes a comparable shared scale across all rows, targets, and performance bands', () => {
    const data = [
      { region: 'North America', actual: 1080000, target: 1000000 },
      { region: 'EMEA', actual: 740000, target: 900000 },
      { region: 'APAC', actual: 940000, target: 850000 },
      { region: 'UKI', actual: 520000, target: 650000 },
    ];

    const summary = computeBulletLayout(data, 'region', 'actual', {
      targetField: 'target',
      bands: [
        { label: 'Strong', max: 1200000 },
        { label: 'Below Plan', max: 600000 },
        { label: 'On Track', max: 950000 },
      ],
    });

    expect(summary.min).toBe(0);
    expect(summary.max).toBeGreaterThanOrEqual(1200000);
    expect(summary.sharedBands).toBe(true);
    expect(summary.aboveTargetCount).toBe(2);
    expect(summary.belowTargetCount).toBe(2);

    expect(summary.legendBands.map((b) => b.label)).toEqual(['Below Plan', 'On Track', 'Strong']);
    expect(summary.legendBands.map((b) => [b.from, b.to])).toEqual([
      [0, 600000],
      [600000, 950000],
      [950000, 1200000],
    ]);

    const na = summary.rows[0]!;
    expect(na.status).toBe('above');
    expect(na.variance).toBe(80000);
    expect(na.varianceRatio).toBeCloseTo(0.08, 6);
    expect(na.bandLabel).toBe('Strong');

    const emea = summary.rows[1]!;
    expect(emea.status).toBe('below');
    expect(emea.variance).toBe(-160000);
    expect(emea.bandLabel).toBe('On Track');

    const uki = summary.rows[3]!;
    expect(uki.status).toBe('below');
    expect(uki.bandLabel).toBe('Below Plan');
  });

  it('supports auto-derived default bands, per-row rangesField, and missing targets cleanly', () => {
    const autoSummary = computeBulletLayout(
      [
        { region: 'East', revenue: 90, target: 80 },
        { region: 'West', revenue: 55, target: null },
      ],
      'region',
      'revenue'
    );

    expect(autoSummary.sharedBands).toBe(true);
    expect(autoSummary.rows[0]!.status).toBe('above');
    expect(autoSummary.rows[1]!.status).toBe('none');
    expect(autoSummary.rows[1]!.variance).toBeNull();
    expect(autoSummary.legendBands.map((b) => b.label)).toEqual([
      'Below Plan',
      'On Track',
      'Strong',
    ]);

    const perRowSummary = computeBulletLayout(
      [
        { region: 'Enterprise', actual: 180, goal: 160, ranges: [100, 150, 200] },
        { region: 'SMB', actual: 95, goal: 110, ranges: [60, 100, 130] },
      ],
      'region',
      'actual',
      {
        targetField: 'goal',
        rangesField: 'ranges',
      }
    );

    expect(perRowSummary.sharedBands).toBe(false);
    expect(perRowSummary.max).toBeGreaterThanOrEqual(200);
    expect(perRowSummary.rows[0]!.bands.map((b) => b.to)).toEqual([100, 150, 200]);
    expect(perRowSummary.rows[1]!.bands.map((b) => b.to)).toEqual([60, 100, 130]);
    expect(perRowSummary.rows[0]!.status).toBe('above');
    expect(perRowSummary.rows[1]!.status).toBe('below');
  });

  it('honors explicit min/max bounds and handles empty or negative datasets cleanly', () => {
    const empty = computeBulletLayout([], 'region', 'actual');
    expect(empty.rows).toEqual([]);
    expect(empty.min).toBe(0);
    expect(empty.max).toBe(1);

    const bounded = computeBulletLayout(
      [
        { region: 'North', actual: -15, target: 10 },
        { region: 'South', actual: 35, target: 25 },
      ],
      'region',
      'actual',
      {
        min: -50,
        max: 50,
        bands: [
          { label: 'Risk', max: 0 },
          { label: 'Target Zone', max: 30 },
          { label: 'Exceed', max: 50 },
        ],
      }
    );

    expect(bounded.min).toBe(-50);
    expect(bounded.max).toBe(50);
    expect(bounded.rows[0]!.status).toBe('below');
    expect(bounded.rows[0]!.bandLabel).toBe('Risk');
    expect(bounded.rows[1]!.status).toBe('above');
    expect(bounded.rows[1]!.bandLabel).toBe('Exceed');
  });
});
