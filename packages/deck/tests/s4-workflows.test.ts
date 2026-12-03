import { describe, expect, it } from 'vitest';
import {
  PallattuDeck,
  createDefaultConfig,
  createNaturalLanguageAuthoringAdapter,
  parseDeckConfig,
  serializeDeckConfig,
} from '../src/index.js';

describe('S4 widget comments and natural-language authoring adapter', () => {
  it('adds, resolves, removes, undoes, and serializes widget comments', () => {
    const deck = new PallattuDeck({
      config: createDefaultConfig({
        widgets: [
          {
            id: 'w1',
            type: 'text',
            title: 'Summary',
            position: { x: 0, y: 0, w: 6, h: 3 },
          },
        ],
      }),
    });

    const added = deck.addComment({
      widgetId: 'w1',
      author: 'Alex',
      text: 'Verify Q4 margin spike',
    });
    expect(deck.getComments('w1')).toHaveLength(1);
    expect(deck.getComments('w1')[0]?.text).toBe('Verify Q4 margin spike');

    expect(deck.resolveComment(added.id, true)).toBe(true);
    expect(deck.getComments('w1')[0]?.resolved).toBe(true);

    // Round-trip through JSON serialization
    const parsed = parseDeckConfig(serializeDeckConfig(deck.exportConfig()));
    expect(parsed.comments).toHaveLength(1);
    expect(parsed.comments?.[0]?.resolved).toBe(true);

    // Undo unresolves, then remove deletes
    expect(deck.undo()).toBe(true);
    expect(deck.getComments('w1')[0]?.resolved).toBeUndefined();
    expect(deck.removeComment(added.id)).toBe(true);
    expect(deck.getComments('w1')).toHaveLength(0);
  });

  it('previews, validates, applies, and atomically undoes NL authoring proposals', async () => {
    const deck = new PallattuDeck({
      config: createDefaultConfig({ title: 'Initial Board' }),
      datasets: [
        {
          id: 'sales',
          rows: [{ region: 'NA', revenue: 1200 }],
        },
      ],
    });

    const adapter = createNaturalLanguageAuthoringAdapter({
      generateProposal: ({ prompt, config }) => {
        if (prompt === 'invalid') {
          return {
            nextConfig: { ...config, version: 999 as unknown as 1 },
          };
        }
        return {
          explanation: 'Added a regional revenue bar chart',
          nextConfig: {
            ...config,
            title: 'Regional Revenue',
            widgets: [
              ...config.widgets,
              {
                id: 'w-nl-1',
                type: 'bar',
                title: 'Revenue by Region',
                datasetId: 'sales',
                position: { x: 0, y: 0, w: 6, h: 4 },
                query: {
                  datasetId: 'sales',
                  groupBy: ['region'],
                  aggregations: [{ field: 'revenue', op: 'sum', as: 'total' }],
                },
              },
            ],
          },
        };
      },
    });

    const badPreview = await adapter.propose('invalid', deck);
    expect(badPreview.valid).toBe(false);
    expect(badPreview.apply()).toBe(false);
    expect(deck.exportConfig().title).toBe('Initial Board');

    const preview = await adapter.propose('Add revenue by region bar chart', deck);
    expect(preview.valid).toBe(true);
    expect(preview.diagnostics).toEqual([]);
    expect(preview.summary.some((s) => s.includes('Revenue by Region'))).toBe(true);

    // Not applied until explicitly confirmed
    expect(deck.exportConfig().widgets).toHaveLength(0);

    expect(preview.apply()).toBe(true);
    expect(deck.exportConfig().title).toBe('Regional Revenue');
    expect(deck.exportConfig().widgets).toHaveLength(1);

    // Atomic undo reverts the entire proposal
    expect(deck.undo()).toBe(true);
    expect(deck.exportConfig().title).toBe('Initial Board');
    expect(deck.exportConfig().widgets).toHaveLength(0);
  });
});
