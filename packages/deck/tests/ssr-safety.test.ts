import { describe, expect, it } from 'vitest';
import * as dataPkg from '@pallattu/data';
import * as layoutPkg from '@pallattu/layout';
import * as chartsPkg from '@pallattu/charts';
import * as tablePkg from '@pallattu/table';
import * as deckPkg from '../src/index.js';

describe('SSR import safety (Node environment without DOM globals)', () => {
  it('imports all five packages cleanly without window, document, or customElements', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
    expect(typeof dataPkg.DataEngine).toBe('function');
    expect(typeof layoutPkg.computeResponsiveColumns).toBe('function');
    expect(typeof chartsPkg.PallattuChart).toBe('function');
    expect(typeof tablePkg.PallattuTable).toBe('function');
    expect(typeof deckPkg.PallattuDeck).toBe('function');
    expect(typeof deckPkg.PallattuDeckElement).toBe('function');
  });

  it('runs pure data, layout, chart, table, and deck config helpers safely on the server', () => {
    const engine = new dataPkg.DataEngine();
    engine.registerDataset({
      id: 'sales',
      rows: [
        { region: 'NA', revenue: 100 },
        { region: 'EMEA', revenue: 250 },
      ],
    });
    const res = engine.query({
      datasetId: 'sales',
      groupBy: ['region'],
      aggregations: [{ field: 'revenue', op: 'sum', as: 'total' }],
    });
    expect(res.rows.length).toBe(2);

    expect(layoutPkg.computeResponsiveColumns(1200, 12)).toBe(12);

    const reduced = chartsPkg.downsampleChartData(
      Array.from({ length: 100 }, (_, i) => ({ x: i, y: i * 2 })),
      'y',
      20,
      'minmax'
    );
    expect(reduced.downsampled).toBe(true);

    const csv = tablePkg.toCsv(
      [{ name: 'Alice', amount: 42 }],
      [
        { key: 'name', label: 'Name' },
        { key: 'amount', label: 'Amount' },
      ]
    );
    expect(csv).toContain('Alice');

    // registerPallattuDeckElement must be a safe no-op without customElements
    expect(() => deckPkg.registerPallattuDeckElement()).not.toThrow();

    const cfg = deckPkg.createDefaultConfig({ title: 'SSR Report' });
    const roundTrip = deckPkg.parseDeckConfig(deckPkg.serializeDeckConfig(cfg));
    expect(roundTrip.title).toBe('SSR Report');
  });
});
