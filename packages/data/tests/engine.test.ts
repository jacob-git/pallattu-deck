import { describe, expect, it } from 'vitest';
import { DataEngine, inferSchema, pivotRows } from '../src/index.js';

const sampleOrders = [
  { id: 1, region: 'North', category: 'Hardware', revenue: 1200, units: 4, active: true, orderDate: '2026-01-10' },
  { id: 2, region: 'North', category: 'Software', revenue: 3400, units: 10, active: true, orderDate: '2026-01-15' },
  { id: 3, region: 'South', category: 'Hardware', revenue: 800, units: 2, active: false, orderDate: '2026-02-01' },
  { id: 4, region: 'South', category: 'Software', revenue: 2600, units: 8, active: true, orderDate: '2026-02-12' },
  { id: 5, region: 'West', category: 'Hardware', revenue: 1500, units: 5, active: true, orderDate: '2026-03-03' },
  { id: 6, region: 'North', category: 'Hardware', revenue: 900, units: 3, active: true, orderDate: '2026-03-20' },
];

describe('inferSchema', () => {
  it('infers field types, roles, labels, and nullability', () => {
    const rows = [
      { orderDate: '2026-01-01', totalAmount: 100, is_paid: true, region: 'North', note: null },
      { orderDate: '2026-01-02', totalAmount: 250, is_paid: false, region: 'South', note: 'VIP' },
    ];
    const schema = inferSchema(rows);
    const byName = Object.fromEntries(schema.map((f) => [f.name, f]));

    expect(byName.orderDate).toMatchObject({ type: 'date', role: 'dimension', label: 'Order Date' });
    expect(byName.totalAmount).toMatchObject({ type: 'number', role: 'measure', label: 'Total Amount' });
    expect(byName.is_paid).toMatchObject({ type: 'boolean', role: 'dimension', label: 'Is Paid' });
    expect(byName.region).toMatchObject({ type: 'string', role: 'dimension', nullable: false });
    expect(byName.note).toMatchObject({ type: 'string', nullable: true });
  });
});

describe('DataEngine', () => {
  it('filters rows across eq, neq, in, contains, numeric, and date between operators', () => {
    const engine = new DataEngine();
    engine.registerDataset({ id: 'orders', rows: sampleOrders });

    const inResult = engine.query({
      datasetId: 'orders',
      filters: [
        { field: 'region', operator: 'in', value: ['North', 'West'] },
        { field: 'revenue', operator: 'gte', value: 1200 },
      ],
    });
    expect(inResult.totalRows).toBe(3);

    const dateResult = engine.query({
      datasetId: 'orders',
      filters: [
        { field: 'orderDate', operator: 'between', value: ['2026-01-15', '2026-02-15'] },
        { field: 'category', operator: 'contains', value: 'soft' },
      ],
    });
    expect(dateResult.rows.map((r) => r.id)).toEqual([2, 4]);
  });

  it('groups and computes sum, avg, min, max, count, and countDistinct', () => {
    const engine = new DataEngine();
    engine.registerDataset({ id: 'orders', rows: sampleOrders });

    const grouped = engine.query({
      datasetId: 'orders',
      groupBy: ['region'],
      aggregations: [
        { field: 'revenue', op: 'sum', as: 'totalRevenue' },
        { field: 'revenue', op: 'avg', as: 'avgRevenue' },
        { field: 'units', op: 'min', as: 'minUnits' },
        { field: 'units', op: 'max', as: 'maxUnits' },
        { field: '*', op: 'count', as: 'orderCount' },
        { field: 'category', op: 'countDistinct', as: 'categories' },
      ],
      sort: [{ field: 'totalRevenue', direction: 'desc' }],
    });

    expect(grouped.rows).toEqual([
      {
        region: 'North',
        totalRevenue: 5500,
        avgRevenue: 5500 / 3,
        minUnits: 3,
        maxUnits: 10,
        orderCount: 3,
        categories: 2,
      },
      {
        region: 'South',
        totalRevenue: 3400,
        avgRevenue: 1700,
        minUnits: 2,
        maxUnits: 8,
        orderCount: 2,
        categories: 2,
      },
      {
        region: 'West',
        totalRevenue: 1500,
        avgRevenue: 1500,
        minUnits: 5,
        maxUnits: 5,
        orderCount: 1,
        categories: 1,
      },
    ]);

    expect(grouped.schema.map((s) => s.name)).toEqual([
      'region',
      'totalRevenue',
      'avgRevenue',
      'minUnits',
      'maxUnits',
      'orderCount',
      'categories',
    ]);
  });

  it('supports ungrouped KPI aggregations, pagination, and global filters', () => {
    const engine = new DataEngine();
    engine.registerDataset({ id: 'orders', rows: sampleOrders });

    const kpi = engine.query(
      {
        datasetId: 'orders',
        aggregations: [
          { field: 'revenue', op: 'sum', as: 'revenue' },
          { field: '*', op: 'count', as: 'orders' },
        ],
      },
      [{ field: 'active', operator: 'eq', value: true }]
    );

    expect(kpi.rows).toEqual([{ revenue: 9600, orders: 5 }]);

    const page = engine.query({
      datasetId: 'orders',
      sort: [{ field: 'revenue', direction: 'desc' }],
      offset: 1,
      limit: 2,
    });
    expect(page.totalRows).toBe(6);
    expect(page.rows.map((r) => r.id)).toEqual([4, 5]);
  });

  it('returns distinct values and notifies subscribers on dataset updates', () => {
    const engine = new DataEngine();
    const changed: string[] = [];
    const unsubscribe = engine.subscribe((id) => changed.push(id));

    engine.registerDataset({ id: 'orders', rows: sampleOrders });
    expect(engine.getDistinctValues('orders', 'region')).toEqual(['North', 'South', 'West']);

    engine.updateDatasetRows('orders', sampleOrders.slice(0, 2));
    expect(engine.getDistinctValues('orders', 'region')).toEqual(['North']);
    expect(changed).toEqual(['orders', 'orders']);

    unsubscribe();
  });

  it('pivots grouped rows into multi-series records', () => {
    const pivoted = pivotRows(
      [
        { month: 'Jan', category: 'Platform', revenue: 100 },
        { month: 'Jan', category: 'Analytics', revenue: 50 },
        { month: 'Feb', category: 'Platform', revenue: 120 },
      ],
      'month',
      'category',
      'revenue'
    );

    expect(pivoted.seriesKeys).toEqual(['Platform', 'Analytics']);
    expect(pivoted.rows).toEqual([
      { month: 'Jan', Platform: 100, Analytics: 50 },
      { month: 'Feb', Platform: 120, Analytics: 0 },
    ]);
  });

  it('delegates queryAsync to registered async adapters with scoped global filters', async () => {
    const engine = new DataEngine();
    engine.registerAsyncSource('remote-sql', async (spec, globalFilters) => ({
      rows: [{ source: spec.datasetId, filterCount: globalFilters.length }],
      totalRows: 1,
      schema: [],
    }));

    const result = await engine.queryAsync(
      { datasetId: 'remote-sql' },
      [
        { field: 'region', operator: 'eq', value: 'North', datasetId: 'remote-sql' },
        { field: 'other', operator: 'eq', value: 'X', datasetId: 'different-ds' },
      ]
    );

    expect(result.rows).toEqual([{ source: 'remote-sql', filterCount: 1 }]);
  });

  it('evaluates declarative computedFields before filtering and aggregation', () => {
    const engine = new DataEngine();
    engine.registerDataset({ id: 'orders', rows: sampleOrders });

    const res = engine.query({
      datasetId: 'orders',
      computedFields: [{ as: 'unitPrice', op: 'div', left: 'revenue', right: 'units' }],
      filters: [{ field: 'unitPrice', operator: 'gte', value: 340 }],
      sort: [{ field: 'unitPrice', direction: 'desc' }],
    });

    expect(res.rows.map((r) => r.id)).toEqual([3, 2]);
    expect(res.rows[0]?.unitPrice).toBe(400);
    expect(res.schema.some((f) => f.name === 'unitPrice' && f.role === 'measure')).toBe(true);
  });
});
