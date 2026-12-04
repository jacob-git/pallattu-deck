import { describe, expect, it } from 'vitest';
import { DataEngine, applyWindowFields } from '../src/index.js';

describe('prior-period and window calculations', () => {
  const quarterlyRows = [
    // 2025 Q1..Q4 for North and South (South Q2 has 0 revenue to test zero denominator)
    { quarter: '2025-Q1', region: 'North', revenue: 100 },
    { quarter: '2025-Q2', region: 'North', revenue: 120 },
    { quarter: '2025-Q3', region: 'North', revenue: 140 },
    { quarter: '2025-Q4', region: 'North', revenue: 160 },
    { quarter: '2026-Q1', region: 'North', revenue: 150 }, // YoY = (150 - 100) / 100 = 0.5
    { quarter: '2026-Q2', region: 'North', revenue: 180 }, // YoY = (180 - 120) / 120 = 0.5

    { quarter: '2025-Q1', region: 'South', revenue: 100 },
    { quarter: '2025-Q2', region: 'South', revenue: 0 }, // zero denominator for 2026-Q2 YoY
    { quarter: '2025-Q3', region: 'South', revenue: 60 },
    { quarter: '2025-Q4', region: 'South', revenue: 80 },
    { quarter: '2026-Q1', region: 'South', revenue: 150 }, // ties North for rank 1 in 2026-Q1
    { quarter: '2026-Q2', region: 'South', revenue: 90 }, // YoY = null (prior = 0)
  ];

  it('computes quarterly YoY change, rolling average, regional rank, and share of parent with null edge cases', () => {
    const engine = new DataEngine();
    engine.registerDataset({ id: 'quarterly', rows: quarterlyRows });

    const res = engine.query({
      datasetId: 'quarterly',
      groupBy: ['quarter', 'region'],
      aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
      windowFields: [
        {
          as: 'yoyChange',
          op: 'pctChange',
          field: 'revenue',
          partitionBy: ['region'],
          orderBy: [{ field: 'quarter', direction: 'asc' }],
          offset: 4,
        },
        {
          as: 'rolling3QAvg',
          op: 'rollingAvg',
          field: 'revenue',
          partitionBy: ['region'],
          orderBy: [{ field: 'quarter', direction: 'asc' }],
          frameSize: 3,
        },
        {
          as: 'regionalRank',
          op: 'rank',
          field: 'revenue',
          partitionBy: ['quarter'],
          orderBy: [{ field: 'revenue', direction: 'desc' }],
        },
        {
          as: 'shareOfQuarter',
          op: 'shareOfTotal',
          field: 'revenue',
          partitionBy: ['quarter'],
        },
      ],
      sort: [
        { field: 'quarter', direction: 'asc' },
        { field: 'region', direction: 'asc' },
      ],
    });

    const byKey = new Map(res.rows.map((r) => [`${r.quarter}:${r.region}`, r]));

    // Missing comparison period -> null
    expect(byKey.get('2025-Q1:North')?.yoyChange).toBeNull();
    expect(byKey.get('2025-Q4:North')?.yoyChange).toBeNull();

    // Exact YoY growth
    expect(byKey.get('2026-Q1:North')?.yoyChange).toBeCloseTo(0.5, 6);
    expect(byKey.get('2026-Q2:North')?.yoyChange).toBeCloseTo(0.5, 6);

    // Zero denominator -> null (never Infinity or NaN)
    expect(byKey.get('2026-Q2:South')?.yoyChange).toBeNull();

    // Rolling 3-quarter average for North 2025-Q3 = (100 + 120 + 140) / 3 = 120
    expect(byKey.get('2025-Q3:North')?.rolling3QAvg).toBeCloseTo(120, 6);
    // Rolling 3-quarter average for North 2026-Q1 = (140 + 160 + 150) / 3 = 150
    expect(byKey.get('2026-Q1:North')?.rolling3QAvg).toBeCloseTo(150, 6);

    // Regional rank (ties get same rank)
    expect(byKey.get('2026-Q1:North')?.regionalRank).toBe(1);
    expect(byKey.get('2026-Q1:South')?.regionalRank).toBe(1);
    expect(byKey.get('2026-Q2:North')?.regionalRank).toBe(1);
    expect(byKey.get('2026-Q2:South')?.regionalRank).toBe(2);

    // Share of parent quarter
    expect(byKey.get('2026-Q1:North')?.shareOfQuarter).toBeCloseTo(0.5, 6);
    expect(byKey.get('2026-Q2:North')?.shareOfQuarter).toBeCloseTo(180 / 270, 6);
    expect(byKey.get('2026-Q2:South')?.shareOfQuarter).toBeCloseTo(90 / 270, 6);
  });

  it('keeps KPI, chart, and grid results consistent via postWindowFilters without dropping prior periods', () => {
    const engine = new DataEngine();
    engine.registerDataset({ id: 'quarterly', rows: quarterlyRows });

    const baseQuery = {
      datasetId: 'quarterly',
      groupBy: ['quarter', 'region'],
      aggregations: [{ field: 'revenue', op: 'sum' as const, as: 'revenue' }],
      windowFields: [
        {
          as: 'yoyChange',
          op: 'pctChange' as const,
          field: 'revenue',
          partitionBy: ['region'],
          orderBy: [{ field: 'quarter', direction: 'asc' as const }],
          offset: 4,
        },
      ],
    };

    const allRows = engine.query(baseQuery).rows;
    const kpiRows = engine.query({
      ...baseQuery,
      postWindowFilters: [
        { id: 'f-q', field: 'quarter', operator: 'eq', value: '2026-Q1' },
        { id: 'f-r', field: 'region', operator: 'eq', value: 'North' },
      ],
    }).rows;

    const fullRow = allRows.find((r) => r.quarter === '2026-Q1' && r.region === 'North');
    expect(kpiRows).toHaveLength(1);
    expect(kpiRows[0]?.yoyChange).toBe(fullRow?.yoyChange);
    expect(kpiRows[0]?.yoyChange).toBeCloseTo(0.5, 6);
  });

  it('returns null for shareOfTotal when partition sum is zero and handles lag/lead/diff/runningSum', () => {
    const out = applyWindowFields(
      [
        { period: 'P1', val: 0 },
        { period: 'P2', val: 0 },
      ],
      [
        { as: 'share', op: 'shareOfTotal', field: 'val' },
        { as: 'prev', op: 'lag', field: 'val', orderBy: [{ field: 'period', direction: 'asc' }] },
        { as: 'next', op: 'lead', field: 'val', orderBy: [{ field: 'period', direction: 'asc' }] },
        { as: 'delta', op: 'diff', field: 'val', orderBy: [{ field: 'period', direction: 'asc' }] },
        { as: 'cum', op: 'runningSum', field: 'val', orderBy: [{ field: 'period', direction: 'asc' }] },
      ]
    );

    expect(out[0]?.share).toBeNull();
    expect(out[1]?.share).toBeNull();
    expect(out[0]?.prev).toBeNull();
    expect(out[1]?.prev).toBe(0);
    expect(out[0]?.next).toBe(0);
    expect(out[1]?.next).toBeNull();
    expect(out[0]?.delta).toBeNull();
    expect(out[1]?.delta).toBe(0);
    expect(out[1]?.cum).toBe(0);
  });
});
