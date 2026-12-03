import { describe, expect, it } from 'vitest';
import { createDefaultConfig, diagnoseDeckConfig } from '../src/index.js';

describe('diagnoseDeckConfig', () => {
  it('detects missing datasets, unknown fields, unknown pages, unregistered themes, and overlaps', () => {
    const cfg = createDefaultConfig({
      theme: 'unregistered-brand',
      pages: [{ id: 'p1', title: 'Main' }],
      widgets: [
        {
          id: 'w1',
          type: 'bar',
          title: 'Sales',
          pageId: 'p1',
          datasetId: 'sales',
          position: { x: 0, y: 0, w: 6, h: 4 },
          query: {
            datasetId: 'sales',
            groupBy: ['regin'], // typo
            aggregations: [{ field: 'revenue', op: 'sum', as: 'total' }],
          },
        },
        {
          id: 'w2',
          type: 'kpi',
          title: 'Overlap & Missing DS',
          pageId: 'p1',
          datasetId: 'missing_ds',
          position: { x: 2, y: 1, w: 4, h: 3 },
        },
        {
          id: 'w3',
          type: 'text',
          title: 'Bad Page',
          pageId: 'p99',
          position: { x: 0, y: 5, w: 4, h: 2 },
        },
      ],
    });

    const results = diagnoseDeckConfig(cfg, {
      datasetIds: ['sales'],
      datasetSchemas: {
        sales: [
          { name: 'region', type: 'string', role: 'dimension' },
          { name: 'revenue', type: 'number', role: 'measure' },
        ],
      },
    });

    const codes = results.map((r) => r.code);
    expect(codes).toContain('UNREGISTERED_THEME');
    expect(codes).toContain('UNKNOWN_FIELD');
    expect(codes).toContain('MISSING_DATASET');
    expect(codes).toContain('UNKNOWN_PAGE');
    expect(codes).toContain('OVERLAPPING_WIDGETS');
  });

  it('returns an empty array for a clean config', () => {
    const cfg = createDefaultConfig({
      theme: 'light',
      widgets: [
        {
          id: 'w1',
          type: 'bar',
          title: 'Clean',
          datasetId: 'sales',
          position: { x: 0, y: 0, w: 6, h: 4 },
          query: {
            datasetId: 'sales',
            groupBy: ['region'],
            aggregations: [{ field: 'revenue', op: 'sum', as: 'total' }],
          },
        },
      ],
    });
    const results = diagnoseDeckConfig(cfg, {
      datasetIds: ['sales'],
      datasetSchemas: {
        sales: [
          { name: 'region', type: 'string', role: 'dimension' },
          { name: 'revenue', type: 'number', role: 'measure' },
        ],
      },
    });
    expect(results).toEqual([]);
  });
});
