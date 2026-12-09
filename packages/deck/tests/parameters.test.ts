import { describe, expect, it } from 'vitest';
import {
  evaluateVisibilityRule,
  getParameterDisplayLabel,
  interpolateParameterTemplate,
  resolveParameterValues,
  resolveQueryWithParameters,
  resolveWidgetWithParameters,
  substituteExpressionParameters,
  validateParameterValue,
} from '../src/core/parameters.js';
import type { DeckParameterConfig, WidgetConfig } from '../src/core/types.js';
import {
  captureBookmarkSnapshot as bmCapture,
  computeBookmarkApplication as bmApply,
} from '../src/core/bookmarks.js';
import { createDefaultConfig } from '../src/core/config.js';

const PARAMS: DeckParameterConfig[] = [
  {
    id: 'metric',
    label: 'Metric',
    type: 'string',
    defaultValue: 'revenue',
    allowedValues: [
      { value: 'revenue', label: 'Revenue' },
      { value: 'margin', label: 'Gross Margin' },
    ],
  },
  {
    id: 'target',
    label: 'Target',
    type: 'number',
    defaultValue: 180000,
    min: 50000,
    max: 500000,
    step: 10000,
  },
  {
    id: 'showDetail',
    label: 'Show Detail',
    type: 'boolean',
    defaultValue: false,
  },
  {
    id: 'cutoffDate',
    label: 'Cutoff Date',
    type: 'date',
    defaultValue: '2026-06-01',
  },
];

describe('Typed parameters and conditional presentation', () => {
  it('validates parameter types, bounds, and permitted values with default fallback', () => {
    expect(validateParameterValue(PARAMS[0]!, 'margin')).toEqual({
      valid: true,
      value: 'margin',
    });
    expect(validateParameterValue(PARAMS[0]!, 'profit').valid).toBe(false);

    expect(validateParameterValue(PARAMS[1]!, 250000)).toEqual({
      valid: true,
      value: 250000,
    });
    expect(validateParameterValue(PARAMS[1]!, 10000).valid).toBe(false);
    expect(validateParameterValue(PARAMS[1]!, 600000).valid).toBe(false);
    expect(validateParameterValue(PARAMS[1]!, Number.NaN).valid).toBe(false);

    expect(validateParameterValue(PARAMS[2]!, true)).toEqual({ valid: true, value: true });
    expect(validateParameterValue(PARAMS[2]!, 'true').valid).toBe(false);

    expect(validateParameterValue(PARAMS[3]!, '2026-09-15')).toEqual({
      valid: true,
      value: '2026-09-15',
    });
    expect(validateParameterValue(PARAMS[3]!, 'not-a-date').valid).toBe(false);

    const resolved = resolveParameterValues(PARAMS, {
      metric: 'profit', // invalid -> falls back to default 'revenue'
      target: 220000,
      showDetail: true,
      cutoffDate: 'bad-date', // invalid -> falls back to '2026-06-01'
    });
    expect(resolved).toEqual({
      metric: 'revenue',
      target: 220000,
      showDetail: true,
      cutoffDate: '2026-06-01',
    });
  });

  it('interpolates templates and substitutes expression bindings safely', () => {
    const values = { metric: 'margin', target: 220000, showDetail: true, cutoffDate: '2026-06-01' };
    expect(getParameterDisplayLabel(PARAMS[0], 'margin')).toBe('Gross Margin');
    expect(
      interpolateParameterTemplate(
        '{{paramLabel.metric}} ({{param.metric}}) vs {{param.target}}',
        PARAMS,
        values
      )
    ).toBe('Gross Margin (margin) vs 220000');

    expect(substituteExpressionParameters('metric_total - param.target', values)).toBe(
      'metric_total - 220000'
    );
    expect(substituteExpressionParameters('param.metric * 1.1', values)).toBe('margin * 1.1');
    expect(
      substituteExpressionParameters('revenue + param.offset', { offset: -50 })
    ).toBe('revenue + (-50)');
    expect(
      substituteExpressionParameters('revenue * param.flag', { flag: true })
    ).toBe('revenue * 1');
    expect(() =>
      substituteExpressionParameters('param.bad + 1', { bad: '1; drop table' })
    ).toThrow(/cannot be substituted/);
  });

  it('evaluates single condition rules and AND/OR groups across all operators', () => {
    const values = { metric: 'margin', target: 220000, showDetail: true, cutoffDate: '2026-06-15' };
    expect(evaluateVisibilityRule(undefined, values)).toBe(true);
    expect(evaluateVisibilityRule({ parameterId: 'showDetail', operator: 'isTrue' }, values)).toBe(
      true
    );
    expect(evaluateVisibilityRule({ parameterId: 'showDetail', operator: 'isFalse' }, values)).toBe(
      false
    );
    expect(
      evaluateVisibilityRule({ parameterId: 'metric', operator: 'eq', value: 'margin' }, values)
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ parameterId: 'metric', operator: 'neq', value: 'revenue' }, values)
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ parameterId: 'target', operator: 'gt', value: 200000 }, values)
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ parameterId: 'target', operator: 'gte', value: 220000 }, values)
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ parameterId: 'target', operator: 'lt', value: 250000 }, values)
    ).toBe(true);
    expect(
      evaluateVisibilityRule({ parameterId: 'target', operator: 'lte', value: 220000 }, values)
    ).toBe(true);
    expect(
      evaluateVisibilityRule(
        { parameterId: 'metric', operator: 'in', value: ['revenue', 'margin'] },
        values
      )
    ).toBe(true);
    expect(
      evaluateVisibilityRule(
        { parameterId: 'metric', operator: 'notIn', value: ['revenue', 'cost'] },
        values
      )
    ).toBe(true);
    expect(
      evaluateVisibilityRule(
        { parameterId: 'cutoffDate', operator: 'gt', value: '2026-06-01' },
        values
      )
    ).toBe(true);

    expect(
      evaluateVisibilityRule(
        {
          match: 'and',
          rules: [
            { parameterId: 'showDetail', operator: 'isTrue' },
            { parameterId: 'target', operator: 'gt', value: 200000 },
          ],
        },
        values
      )
    ).toBe(true);

    expect(
      evaluateVisibilityRule(
        {
          match: 'or',
          rules: [
            { parameterId: 'showDetail', operator: 'isFalse' },
            { parameterId: 'metric', operator: 'eq', value: 'margin' },
          ],
        },
        values
      )
    ).toBe(true);
  });

  it('resolves widget queries, options, and conditional presentations without mutating stored config', () => {
    const fmt = (v: number) => `$${v}`;
    const widget: WidgetConfig = {
      id: 'w-chart',
      type: 'chart',
      title: 'Quarterly {{paramLabel.metric}}',
      position: { x: 0, y: 0, w: 8, h: 4 },
      visibleWhen: { parameterId: 'showDetail', operator: 'isTrue' },
      query: {
        datasetId: 'sales',
        groupBy: ['quarter'],
        aggregations: [{ field: '$param.metric', op: 'sum', as: 'metric_total' }],
        postCalculatedFields: [
          { as: 'variance', expression: 'metric_total - param.target' },
        ],
      },
      options: {
        chartType: 'bar',
        xField: 'quarter',
        yField: 'metric_total',
        palette: 'ocean',
        formatValue: fmt,
        referenceLine: { value: '$param.target', label: 'Target' },
      },
      conditionalPresentation: [
        {
          id: 'margin-style',
          when: { parameterId: 'metric', operator: 'eq', value: 'margin' },
          title: 'Margin Focus: {{paramLabel.metric}}',
          options: { palette: 'emerald' },
          tone: 'positive',
        },
      ],
    };

    const resolved = resolveWidgetWithParameters(widget, PARAMS, {
      metric: 'margin',
      target: 240000,
      showDetail: true,
    });

    expect(resolved.visible).toBe(true);
    expect(resolved.tone).toBe('positive');
    expect(resolved.widget.title).toBe('Margin Focus: Gross Margin');
    expect(resolved.widget.options?.palette).toBe('emerald');
    expect(resolved.widget.options?.formatValue).toBe(fmt);
    expect((resolved.widget.options?.referenceLine as { value: number }).value).toBe(240000);
    expect(resolved.widget.query?.aggregations?.[0]?.field).toBe('margin');
    expect(resolved.widget.query?.postCalculatedFields?.[0]?.expression).toBe(
      'metric_total - 240000'
    );

    // Stored widget remains unmutated
    expect(widget.title).toBe('Quarterly {{paramLabel.metric}}');
    expect(widget.options?.palette).toBe('ocean');
    expect((widget.options?.referenceLine as { value: unknown }).value).toBe('$param.target');
    expect(widget.query?.aggregations?.[0]?.field).toBe('$param.metric');

    const queryResolved = resolveQueryWithParameters(
      {
        datasetId: 'sales',
        groupBy: ['$param.dim'],
        aggregations: [{ field: '$param.metric', op: '$param.aggOp' as never, as: 'val' }],
        filters: [{ field: 'amount', operator: 'gte', value: '$param.target' }],
      },
      { dim: 'region', metric: 'margin', aggOp: 'avg', target: 150000 }
    );
    expect(queryResolved.groupBy).toEqual(['region']);
    expect(queryResolved.aggregations?.[0]?.op).toBe('avg');
    expect(queryResolved.filters?.[0]?.value).toBe(150000);
  });

  it('captures and restores parameterValues in bookmarks', () => {
    const cfg = createDefaultConfig({
      id: 'bm-param-test',
      title: 'Test',
      parameters: PARAMS,
      parameterValues: { metric: 'revenue', target: 180000, showDetail: false },
    });
    const bm = bmCapture({
      id: 'bm-1',
      name: 'Margin Target 220K',
      activePageId: null,
      filters: [],
      widgetStates: {},
      parameterValues: { metric: 'margin', target: 220000, showDetail: true },
      scope: { includeParameters: true },
    });
    const applied = bmApply(cfg, bm);
    expect(applied.nextParameterValues).toEqual({
      metric: 'margin',
      target: 220000,
      showDetail: true,
    });
  });
});
