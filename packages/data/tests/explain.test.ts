import { describe, expect, it } from 'vitest';
import {
  DataEngine,
  decodeQuestionFromHash,
  encodeQuestionToHash,
  explainQueryMetric,
  parseMetricQuestion,
  reopenMetricQuestion,
  serializeMetricQuestion,
  type DatasetRow,
  type QuerySpec,
  type SavedMetricQuestion,
} from '../src/index.js';

function makeReturnsFixture(): { orders: DatasetRow[]; returns: DatasetRow[] } {
  const orders: DatasetRow[] = [];
  const push = (start: number, count: number, product: string, month: string) => {
    for (let i = 0; i < count; i++) {
      orders.push({
        order_id: `O-${1000 + start + i}`,
        order_date: `${month}-${String((i % 26) + 1).padStart(2, '0')}`,
        order_month: month,
        product,
        region: product === 'Hardware' ? 'West' : 'East',
      });
    }
  };
  push(1, 15, 'Hardware', '2026-01');
  push(16, 13, 'Hardware', '2026-02');
  push(29, 12, 'Hardware', '2026-03');
  push(41, 14, 'Accessories', '2026-01');
  push(55, 13, 'Accessories', '2026-02');
  push(68, 13, 'Accessories', '2026-03');
  push(81, 5, 'Apparel', '2026-01');
  push(86, 7, 'Apparel', '2026-02');
  push(93, 8, 'Apparel', '2026-03');

  const returns: DatasetRow[] = [
    { return_id: 'R-1', order_id: 'O-1001', return_date: '2026-01-12', reason: 'Damaged' },
    { return_id: 'R-2', order_id: 'O-1001', return_date: '2026-01-14', reason: 'Missing cable' },
    { return_id: 'R-3', order_id: 'O-1002', return_date: '2026-01-18', reason: 'Defective' },
    { return_id: 'R-4', order_id: 'O-1003', return_date: '2026-01-22', reason: 'Wrong spec' },
    { return_id: 'R-5', order_id: 'O-1041', return_date: '2026-01-25', reason: 'Changed mind' },
    { return_id: 'R-6', order_id: 'O-1029', return_date: '2026-03-08', reason: 'Damaged' },
    { return_id: 'R-7', order_id: 'O-1030', return_date: '2026-03-11', reason: 'DOA' },
    { return_id: 'R-8', order_id: 'O-1068', return_date: '2026-03-15', reason: 'Compatibility' },
    { return_id: 'R-9', order_id: 'O-1093', return_date: '2026-03-21', reason: 'Size' },
  ];
  return { orders, returns };
}

function setupEngine() {
  const { orders, returns } = makeReturnsFixture();
  const engine = new DataEngine();
  engine.registerDataset({ id: 'explain_orders', rows: orders });
  engine.registerDataset({ id: 'explain_returns', rows: returns });
  engine.registerRelationship({
    id: 'rel-orders-returns',
    fromDataset: 'explain_orders',
    toDataset: 'explain_returns',
    fromField: 'order_id',
    toField: 'order_id',
    type: 'left',
    cardinality: 'one-to-many',
  });
  const spec: QuerySpec = {
    datasetId: 'explain_orders',
    joinRelationshipIds: ['rel-orders-returns'],
    aggregations: [
      { field: 'order_id', op: 'countDistinct', whereField: 'return_id', as: 'returned_orders' },
      { field: 'order_id', op: 'countDistinct', as: 'eligible_orders' },
    ],
    postCalculatedFields: [
      { as: 'return_rate', expression: 'returned_orders / eligible_orders' },
    ],
  };
  return { engine, spec, orders, returns };
}

describe('explainQueryMetric & SavedMetricQuestion', () => {
  it('traces 8.0% return rate across 100 orders and deduplicates multiple returns for one order', () => {
    const { engine, spec } = setupEngine();
    const explanation = explainQueryMetric(engine, spec, {
      measureField: 'return_rate',
      measureLabel: 'Return Rate',
      title: 'Overall Return Rate',
      dateField: 'order_date',
    });

    expect(explanation.value).toBeCloseTo(0.08, 6);
    expect(explanation.ratio).toBeDefined();
    expect(explanation.ratio?.isZeroDenominator).toBe(false);
    expect(explanation.ratio?.numerator.value).toBe(8);
    expect(explanation.ratio?.numerator.rawRowCount).toBe(9);
    expect(explanation.ratio?.numerator.distinctCount).toBe(8);
    expect(explanation.ratio?.numerator.duplicateCount).toBe(1);
    expect(explanation.ratio?.denominator.distinctCount).toBe(100);
    expect(explanation.ratio?.deduplicationNote).toContain('deduplicated');
    expect(explanation.dateRange).toEqual({
      field: 'order_date',
      start: '2026-01-01',
      end: '2026-03-13',
    });
  });

  it('handles a zero-return month without failing ratio inspection', () => {
    const { engine, spec } = setupEngine();
    const feb = explainQueryMetric(engine, spec, {
      measureField: 'return_rate',
      measureLabel: 'Return Rate',
      groupValues: { order_month: '2026-02' },
    });

    expect(feb.value).toBe(0);
    expect(feb.ratio?.isZeroDenominator).toBe(false);
    expect(feb.ratio?.numerator.value).toBe(0);
    expect(feb.ratio?.denominator.value).toBe(33);
    expect(feb.grouping).toEqual([{ field: 'order_month', value: '2026-02' }]);
  });

  it('flags zero denominators explicitly instead of dividing by zero', () => {
    const { engine, spec } = setupEngine();
    const emptySlice = explainQueryMetric(engine, spec, {
      measureField: 'return_rate',
      measureLabel: 'Return Rate',
      groupValues: { region: 'NonExistent' },
    });

    expect(emptySlice.value).toBeNull();
    expect(emptySlice.matchedRowCount).toBe(0);
    expect(emptySlice.ratio?.isZeroDenominator).toBe(true);
    expect(emptySlice.ratio?.numerator.value).toBe(0);
    expect(emptySlice.ratio?.denominator.value).toBe(0);
  });

  it('reconciles split by product using distinct counts (8.0%) rather than naive averaging (7.5%)', () => {
    const { engine, spec } = setupEngine();
    const split = explainQueryMetric(engine, spec, {
      measureField: 'return_rate',
      measureLabel: 'Return Rate',
      splitByField: 'product',
    });

    expect(split.splitBreakdown).toHaveLength(3);
    const byProduct = new Map(split.splitBreakdown?.map((s) => [s.key, s]));
    expect(byProduct.get('Hardware')?.value).toBeCloseTo(0.125, 6);
    expect(byProduct.get('Accessories')?.value).toBeCloseTo(0.05, 6);
    expect(byProduct.get('Apparel')?.value).toBeCloseTo(0.05, 6);

    const naiveAverage =
      (split.splitBreakdown ?? []).reduce((sum, item) => sum + (item.value ?? 0), 0) / 3;
    expect(naiveAverage).toBeCloseTo(0.075, 6);
    expect(split.reconciledTotal?.value).toBeCloseTo(0.08, 6);
    expect(split.reconciledTotal?.numerator).toBe(8);
    expect(split.reconciledTotal?.denominator).toBe(100);
  });

  it('persists row-free question hashes and separates live recalculation from dated snapshot reopen', () => {
    const { engine, spec, returns } = setupEngine();
    const liveQuestion: SavedMetricQuestion = {
      version: 1,
      id: 'q-live',
      title: 'Return Rate Live',
      datasetId: 'explain_orders',
      query: spec,
      measureField: 'return_rate',
      measureLabel: 'Return Rate',
      filters: [],
      freshnessMode: 'live',
    };
    const snapshotQuestion: SavedMetricQuestion = {
      ...liveQuestion,
      id: 'q-snap',
      title: 'Return Rate Dated Snapshot',
      freshnessMode: 'snapshot',
      snapshot: {
        capturedAt: '2026-04-01T12:00:00.000Z',
        value: 0.08,
        numeratorValue: 8,
        denominatorValue: 100,
        matchedRowCount: 101,
      },
    };

    const json = serializeMetricQuestion(liveQuestion);
    expect(json).not.toContain('"rows"');
    expect(parseMetricQuestion(json).id).toBe('q-live');

    const hash = encodeQuestionToHash(liveQuestion);
    expect(hash.startsWith('#question=')).toBe(true);
    expect(hash).not.toContain('O-1001');
    const decoded = decodeQuestionFromHash(hash);
    expect(decoded?.id).toBe('q-live');

    // Mutate returns dataset: add 2 more distinct returned orders -> 10%
    engine.updateDatasetRows('explain_returns', [
      ...returns,
      { return_id: 'R-10', order_id: 'O-1016', return_date: '2026-02-15', reason: 'Late' },
      { return_id: 'R-11', order_id: 'O-1055', return_date: '2026-02-20', reason: 'Late' },
    ]);

    const reopenedLive = reopenMetricQuestion(liveQuestion, engine);
    expect(reopenedLive.sourceMode).toBe('live');
    expect(reopenedLive.value).toBeCloseTo(0.1, 6);

    const reopenedSnap = reopenMetricQuestion(snapshotQuestion, engine);
    expect(reopenedSnap.sourceMode).toBe('host-snapshot');
    expect(reopenedSnap.value).toBeCloseTo(0.08, 6);
    expect(reopenedSnap.snapshotTimestamp).toBe('2026-04-01T12:00:00.000Z');
  });
});
