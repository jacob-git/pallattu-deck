import { describe, expect, it } from 'vitest';
import { DataEngine, explainQueryMetric } from '@pallattu/data';
import { makeExplainNumberDemoConfig } from '../../../examples/returns-explain-fixture.js';
import {
  buildChartOptionsFromExplanation,
  buildDeckConfigFromExplanation,
  buildQuestionFromExplanation,
  buildTableOptionsFromExplanation,
  createDefaultConfig,
  validateDeckConfig,
  type SavedMetricQuestion,
  type WidgetConfig,
} from '../src/index.js';

function createSampleExplanation() {
  const engine = new DataEngine();
  engine.registerDataset({
    id: 'orders',
    rows: [
      { order_id: 'O-1', product: 'Hardware', region: 'West', amount: 200 },
      { order_id: 'O-2', product: 'Hardware', region: 'West', amount: 150 },
      { order_id: 'O-3', product: 'Apparel', region: 'East', amount: 80 },
    ],
  });
  const widget: WidgetConfig = {
    id: 'w-rev',
    type: 'kpi',
    title: 'Revenue KPI',
    position: { x: 0, y: 0, w: 4, h: 2 },
    query: {
      datasetId: 'orders',
      aggregations: [{ field: 'amount', op: 'sum', as: 'total_amount' }],
    },
  };
  const explanation = explainQueryMetric(engine, widget.query!, {
    measureField: 'total_amount',
    measureLabel: 'Total Amount',
    groupValues: { region: 'West' },
    splitByField: 'product',
    globalFilters: [{ id: 'f-prod', field: 'region', operator: 'eq', value: 'West' }],
  });
  return { widget, explanation };
}

describe('Deck explain builders and savedQuestions validation', () => {
  it('builds portable table, chart, and studio handoff artifacts preserving grouping & filters', () => {
    const { widget, explanation } = createSampleExplanation();
    const question = buildQuestionFromExplanation({
      id: 'q-west',
      widget,
      explanation,
      freshnessMode: 'live',
    });

    expect(question.id).toBe('q-west');
    expect(question.selection).toEqual({ region: 'West' });
    expect(question.filters.length).toBeGreaterThanOrEqual(1);

    const tableOpts = buildTableOptionsFromExplanation(explanation);
    expect(tableOpts.rows).toHaveLength(1);
    expect(tableOpts.rows[0]?.product).toBe('Hardware');

    const chartOpts = buildChartOptionsFromExplanation(explanation);
    expect(chartOpts.type).toBe('bar');
    expect(chartOpts.xField).toBe('product');
    expect(chartOpts.yField).toBe('total_amount');

    const studioConfig = buildDeckConfigFromExplanation(explanation, question);
    expect(studioConfig.savedQuestions).toHaveLength(1);
    expect(studioConfig.widgets.map((w) => w.type)).toEqual(['kpi', 'chart', 'table']);
    expect(studioConfig.widgets[0]?.options?.explainable).toBe(true);
  });

  it('validates savedQuestions on DeckConfig and rejects embedded source rows', () => {
    const validQuestion: SavedMetricQuestion = {
      version: 1,
      id: 'q-valid',
      title: 'West Revenue',
      datasetId: 'orders',
      query: { datasetId: 'orders' },
      measureField: 'total_amount',
      filters: [],
      freshnessMode: 'snapshot',
      snapshot: {
        capturedAt: '2026-04-01T00:00:00.000Z',
        value: 350,
      },
    };

    const okConfig = createDefaultConfig({ savedQuestions: [validQuestion] });
    expect(validateDeckConfig(okConfig)).toEqual({ valid: true, errors: [] });

    const badWithRows = createDefaultConfig({
      savedQuestions: [{ ...validQuestion, rows: [{ id: 1 }] } as unknown as SavedMetricQuestion],
    });
    const result = validateDeckConfig(badWithRows);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('rows'))).toBe(true);
  });

  it('validates the explain-number 8% demo fixture config without errors', () => {
    const cfg = makeExplainNumberDemoConfig();
    expect(validateDeckConfig(cfg)).toEqual({ valid: true, errors: [] });
  });
});
