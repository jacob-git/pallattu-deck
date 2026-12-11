import { describe, expect, it } from 'vitest';
import {
  createDefaultConfig,
  createDeckStateSync,
  createMemoryDeckSyncHub,
  validateDeckConfig,
  type DeckStateSyncTarget,
} from '../src/index.js';
import { evaluateFormulaPreview } from '../src/ui/formula-bar.js';
import { EventEmitter } from '../src/core/events.js';
import type { DeckConfig, DeckEventMap, DeckParameterValue, FilterRule } from '../src/core/types.js';

function createMockDeckTarget(): DeckStateSyncTarget {
  const events = new EventEmitter<DeckEventMap>();
  let cfg: DeckConfig = createDefaultConfig({
    pages: [
      { id: 'overview', title: 'Overview' },
      { id: 'details', title: 'Details' },
    ],
    activePageId: 'overview',
  });
  let selectedId: string | null = null;
  let params: Record<string, DeckParameterValue> = { targetRate: 0.1 };

  return {
    on: (ev, h) => events.on(ev, h),
    exportConfig: () => structuredClone(cfg),
    applyConfigSnapshot: (next) => {
      cfg = structuredClone(next);
      events.emit('change', { config: cfg });
    },
    setFilters: (filters: FilterRule[]) => {
      cfg = { ...cfg, filters: structuredClone(filters) };
      events.emit('filterChange', { filters: cfg.filters });
    },
    getParameterValues: () => ({ ...params }),
    setParameterValues: (values) => {
      params = { ...params, ...values };
      events.emit('parameterChange', { values: { ...params } });
    },
    getActivePageId: () => cfg.activePageId ?? null,
    setActivePage: (pageId) => {
      cfg = { ...cfg, activePageId: pageId };
      events.emit('navigationChange', { stack: [], activePageId: pageId });
    },
    getSelectedWidgetId: () => selectedId,
    selectWidget: (widgetId) => {
      selectedId = widgetId;
      events.emit('widgetSelect', { widgetId });
    },
    getActiveBookmarkId: () => cfg.activeBookmarkId ?? null,
    applyBookmark: (bookmarkId) => {
      cfg = { ...cfg, activeBookmarkId: bookmarkId };
      events.emit('bookmarkChange', { bookmarks: [], activeBookmarkId: bookmarkId });
      return null;
    },
  };
}

describe('@pallattu/deck state sync, formula preview, and geo/table validation', () => {
  it('synchronizes filters, parameters, active page, and widget selection between two decks', () => {
    const hub = createMemoryDeckSyncHub();
    const deckA = createMockDeckTarget();
    const deckB = createMockDeckTarget();

    const syncA = createDeckStateSync(deckA, { transport: hub, originId: 'deck-a' });
    const syncB = createDeckStateSync(deckB, { transport: hub, originId: 'deck-b' });

    deckA.setFilters([{ id: 'f1', field: 'region', operator: 'eq', value: 'EMEA' }]);
    expect(deckB.exportConfig().filters).toEqual([
      { id: 'f1', field: 'region', operator: 'eq', value: 'EMEA' },
    ]);

    deckB.setActivePage('details');
    expect(deckA.getActivePageId()).toBe('details');

    deckA.selectWidget('w-main');
    expect(deckB.getSelectedWidgetId()).toBe('w-main');

    deckB.setParameterValues({ targetRate: 0.25 });
    expect(deckA.getParameterValues().targetRate).toBe(0.25);

    syncA.destroy();
    syncB.destroy();
  });

  it('validates geoMap us-states, world-countries, interactiveZoom, and table.calculatedColumns', () => {
    const validCfg = createDefaultConfig({
      widgets: [
        {
          id: 'map1',
          type: 'chart',
          title: 'US States',
          position: { x: 0, y: 0, w: 6, h: 4 },
          options: {
            chartType: 'geoMap',
            geoMap: {
              map: 'us-states',
              interactiveZoom: true,
              zoomOnSelect: true,
              minZoom: 1,
              maxZoom: 6,
            },
          },
        },
        {
          id: 'tbl1',
          type: 'table',
          title: 'Metrics Table',
          position: { x: 6, y: 0, w: 6, h: 4 },
          options: {
            calculatedColumns: [{ key: 'margin', label: 'Margin', formula: '(revenue - cost) / revenue' }],
          },
        },
      ],
    });
    expect(validateDeckConfig(validCfg).valid).toBe(true);

    const invalidCfg = createDefaultConfig({
      widgets: [
        {
          id: 'map-bad',
          type: 'chart',
          title: 'Bad Zoom',
          position: { x: 0, y: 0, w: 6, h: 4 },
          options: {
            chartType: 'geoMap',
            geoMap: { map: 'us-states', minZoom: 5, maxZoom: 2 },
          },
        },
      ],
    });
    const res = validateDeckConfig(invalidCfg);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('maxZoom'))).toBe(true);
  });

  it('evaluateFormulaPreview computes live sample output and catches unknown fields', () => {
    const ok = evaluateFormulaPreview(
      'round((revenue - cost) / revenue, 2)',
      { revenue: 1000, cost: 350 },
      ['revenue', 'cost']
    );
    expect(ok).toEqual({ ok: true, formatted: '0.65' });

    const missing = evaluateFormulaPreview('revenue - bogus', { revenue: 1000 }, ['revenue', 'cost']);
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain('bogus');
  });
});
