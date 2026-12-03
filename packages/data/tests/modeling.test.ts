import { describe, expect, it } from 'vitest';
import { DataEngine } from '../src/engine.js';
import {
  applyCalculatedFields,
  joinDatasets,
  truncateDateToGrain,
  validateCalculatedFields,
} from '../src/modeling.js';

describe('@pallattu/data S2 modeling: safe expressions, date grains, measures, and relationships', () => {
  it('evaluates safe calculated expressions with dependencies, null propagation, and coalesce without eval', () => {
    const rows = [
      { revenue: 200, cost: 120, discount: null },
      { revenue: 0, cost: 50, discount: 10 },
    ];
    const out = applyCalculatedFields(rows, [
      { as: 'netRev', expression: 'revenue - coalesce(discount, 0)' },
      { as: 'margin', expression: 'round((netRev - cost) / netRev, 2)' },
    ]);
    expect(out[0]).toMatchObject({ netRev: 200, margin: 0.4 });
    // Division by zero yields null safely
    expect(out[1]).toMatchObject({ netRev: -10, margin: 6 });

    const zeroDiv = applyCalculatedFields([{ a: 10, b: 0 }], [{ as: 'q', expression: 'a / b' }]);
    expect(zeroDiv[0]!.q).toBeNull();
  });

  it('rejects circular dependencies and unsupported functions in calculated fields', () => {
    expect(() =>
      validateCalculatedFields([
        { as: 'a', expression: 'b + 1' },
        { as: 'b', expression: 'a + 1' },
      ])
    ).toThrow(/Circular calculated field dependency/);

    expect(() =>
      validateCalculatedFields([{ as: 'x', expression: 'eval(1)' }])
    ).toThrow(/Unsupported function/);
  });

  it('truncates dates cleanly across year, quarter, month, week, and day grains', () => {
    const ts = '2026-05-14T15:30:00Z'; // Thursday in Q2
    expect(truncateDateToGrain(ts, 'year')).toBe('2026');
    expect(truncateDateToGrain(ts, 'quarter')).toBe('2026-Q2');
    expect(truncateDateToGrain(ts, 'month')).toBe('2026-05');
    expect(truncateDateToGrain(ts, 'week')).toBe('2026-05-11'); // Monday
    expect(truncateDateToGrain(ts, 'day')).toBe('2026-05-14');
  });

  it('enforces many-to-one cardinality to prevent fan-out duplicated totals and resolves reusable measures', () => {
    const engine = new DataEngine();
    engine.registerDataset({
      id: 'orders',
      rows: [
        { orderId: 1, date: '2026-01-15', regionId: 'R1', revenue: 100, cost: 40 },
        { orderId: 2, date: '2026-02-20', regionId: 'R1', revenue: 200, cost: 80 },
        { orderId: 3, date: '2026-04-05', regionId: 'R2', revenue: 300, cost: 100 },
      ],
    });
    engine.registerDataset({
      id: 'regions',
      rows: [
        { regionId: 'R1', regionName: 'North' },
        { regionId: 'R2', regionName: 'South' },
      ],
    });
    engine.registerRelationship({
      id: 'orders-regions',
      fromDataset: 'orders',
      fromField: 'regionId',
      toDataset: 'regions',
      toField: 'regionId',
      cardinality: 'many-to-one',
    });
    engine.registerMeasure({
      id: 'totalProfit',
      label: 'Total Profit',
      field: 'profit',
      op: 'sum',
    });

    const res = engine.query({
      datasetId: 'orders',
      joinRelationshipIds: ['orders-regions'],
      calculatedFields: [{ as: 'profit', expression: 'revenue - cost' }],
      dateGrains: { date: 'quarter' },
      groupBy: ['date', 'regionName'],
      aggregations: [{ field: 'profit', op: 'sum', measureId: 'totalProfit' }],
      sort: [{ field: 'date', direction: 'asc' }],
    });
    expect(res.rows).toEqual([
      { date: '2026-Q1', regionName: 'North', totalProfit: 180 },
      { date: '2026-Q2', regionName: 'South', totalProfit: 200 },
    ]);

    // Fan-out violation on many-to-one throws instead of duplicating totals
    expect(() =>
      joinDatasets(
        [{ id: 1, regionId: 'R1', revenue: 100 }],
        [
          { regionId: 'R1', regionName: 'North-A' },
          { regionId: 'R1', regionName: 'North-B' },
        ],
        {
          id: 'bad-rel',
          fromDataset: 'orders',
          fromField: 'regionId',
          toDataset: 'regions',
          toField: 'regionId',
          cardinality: 'many-to-one',
        }
      )
    ).toThrow(/fan-out detected/);
  });
});
