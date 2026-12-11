import { describe, expect, it, vi } from 'vitest';
import { inferSchema } from '@pallattu/data';
import {
  DECK_PATCH_JSON_SCHEMA,
  applyDeckPatch,
  createDefaultConfig,
  previewDeckPatch,
  validateDeckPatch,
  type DeckConfig,
} from '../src/index.js';

describe('safe-patch protocol (DECK_PATCH_JSON_SCHEMA, previewDeckPatch, applyDeckPatch)', () => {
  const schemas = {
    orders: inferSchema([
      { id: 'O-1', region: 'North', revenue: 42000, month: 'Jan' },
    ]),
  };

  function makeBaseConfig(): DeckConfig {
    const cfg = createDefaultConfig({ id: 'sales-board', title: 'Sales Overview' });
    cfg.datasets = [{ id: 'orders', name: 'Orders', rowCount: 1 }];
    cfg.widgets = [
      {
        id: 'w-table',
        type: 'table',
        title: 'Orders Grid',
        position: { x: 0, y: 0, w: 6, h: 4 },
        query: { datasetId: 'orders' },
        options: { searchable: true },
      },
      {
        id: 'w-chart',
        type: 'chart',
        title: 'Revenue Chart',
        position: { x: 6, y: 0, w: 6, h: 4 },
        query: { datasetId: 'orders' },
        options: { chartType: 'bar', xField: 'month', yField: 'revenue' },
      },
    ];
    return cfg;
  }

  it('rejects prototype pollution keys and malformed patch documents', () => {
    const polluted = JSON.parse('{"version":1,"operations":[{"op":"setMetadata","__proto__":{"polluted":true}}]}');
    const res = validateDeckPatch(polluted);
    expect(res.valid).toBe(false);
    expect(res.errors.join(' ')).toContain('__proto__');

    expect(validateDeckPatch({ version: 2, operations: [] }).valid).toBe(false);
  });

  it('dry-runs patches via previewDeckPatch without mutating the source config', () => {
    const base = makeBaseConfig();
    const preview = previewDeckPatch(
      base,
      {
        version: 1,
        operations: [
          { op: 'setMetadata', title: 'Updated Sales Overview' },
          {
            op: 'addWidget',
            widget: {
              id: 'w-kpi',
              type: 'kpi',
              title: 'Total Revenue',
              query: {
                datasetId: 'orders',
                aggregations: [{ field: 'revenue', op: 'sum', as: 'revSum' }],
              },
              options: { chartType: 'kpi', yField: 'revSum' },
            },
          },
          {
            op: 'updateWidget',
            widgetId: 'w-chart',
            patch: { options: { crosshair: true } },
          },
          {
            op: 'setTableConditionalFormats',
            widgetId: 'w-table',
            rules: [
              {
                id: 'cf-1',
                kind: 'highlight',
                columnKey: 'revenue',
                operator: 'gte',
                value: 30000,
                style: { backgroundColor: '#dcfce7', textColor: '#166534' },
              },
            ],
          },
          {
            op: 'setChartAnnotations',
            widgetId: 'w-chart',
            annotations: [{ id: 'a1', type: 'line', axis: 'y', value: 40000, label: 'Target' }],
          },
        ],
      },
      { datasetSchemas: schemas, strictDiagnostics: true }
    );

    expect(preview.valid).toBe(true);
    expect(preview.nextConfig).not.toBeNull();
    expect(preview.nextConfig!.title).toBe('Updated Sales Overview');
    expect(preview.nextConfig!.widgets).toHaveLength(3);
    const added = preview.nextConfig!.widgets.find((w) => w.id === 'w-kpi');
    expect(added?.position.w).toBe(4);
    expect(preview.nextConfig!.widgets[1]!.options).toMatchObject({
      chartType: 'bar',
      crosshair: true,
    });
    expect(preview.nextConfig!.widgets[0]!.options?.conditionalFormats).toHaveLength(1);
    expect(preview.nextConfig!.widgets[1]!.options?.annotations).toHaveLength(1);

    // Source config remains untouched
    expect(base.title).toBe('Sales Overview');
    expect(base.widgets).toHaveLength(2);
    expect(DECK_PATCH_JSON_SCHEMA.properties.version.const).toBe(1);
  });

  it('rejects missing widget references and unknown query fields under strictDiagnostics', () => {
    const base = makeBaseConfig();

    const missingTarget = previewDeckPatch(base, {
      version: 1,
      operations: [{ op: 'removeWidget', widgetId: 'does-not-exist' }],
    });
    expect(missingTarget.valid).toBe(false);
    expect(missingTarget.errors[0]).toContain('does-not-exist');

    const badQuery = previewDeckPatch(
      base,
      {
        version: 1,
        operations: [
          {
            op: 'addWidget',
            widget: {
              id: 'w-bad',
              type: 'chart',
              title: 'Bad Query',
              query: {
                datasetId: 'orders',
                groupBy: ['nonexistentField'],
              },
              options: { chartType: 'bar', xField: 'nonexistentField', yField: 'revenue' },
            },
          },
        ],
      },
      { datasetSchemas: schemas, strictDiagnostics: true }
    );
    expect(badQuery.valid).toBe(false);
    expect(badQuery.errors.join(' ')).toContain('nonexistentField');
  });

  it('atomically applies valid patches and no-ops invalid patches via applyDeckPatch', () => {
    let active = makeBaseConfig();
    const applyConfigSnapshot = vi.fn((next: DeckConfig) => {
      active = next;
    });
    const target = {
      exportConfig: () => active,
      applyConfigSnapshot,
      getDatasetSchemas: () => schemas,
    };

    const failRes = applyDeckPatch(target, {
      version: 1,
      operations: [{ op: 'updateWidget', widgetId: 'missing', patch: { title: 'Nope' } }],
    });
    expect(failRes.applied).toBe(false);
    expect(applyConfigSnapshot).not.toHaveBeenCalled();

    const okRes = applyDeckPatch(target, {
      version: 1,
      operations: [{ op: 'setMetadata', title: 'Copilot Applied Title' }],
    });
    expect(okRes.applied).toBe(true);
    expect(applyConfigSnapshot).toHaveBeenCalledTimes(1);
    expect(active.title).toBe('Copilot Applied Title');
  });
});
