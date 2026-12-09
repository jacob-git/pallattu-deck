import { describe, expect, it } from 'vitest';
import {
  captureBookmarkSnapshot,
  computeBookmarkApplication,
  deleteBookmark,
  sanitizeWidgetState,
  upsertBookmark,
} from '../src/core/bookmarks.js';
import { DeckStore } from '../src/core/store.js';
import type { DeckBookmarkConfig, DeckConfig, FilterRule } from '../src/core/types.js';

describe('Named Views & Bookmarks', () => {
  it('sanitizes widget states by stripping functions and capturing clean JSON snapshots', () => {
    const clean = sanitizeWidgetState({
      searchQuery: 'Delayed',
      sorts: [{ key: 'revenue', direction: 'desc' }],
      nonSerializable: () => 'drop me',
      nanVal: Number.NaN,
    });

    expect(clean).toEqual({
      searchQuery: 'Delayed',
      sorts: [{ key: 'revenue', direction: 'desc' }],
      nanVal: null,
    });

    const bm = captureBookmarkSnapshot({
      id: 'bm-ex',
      name: 'Regional Exceptions',
      description: 'EMEA delays',
      activePageId: 'exceptions',
      filters: [{ id: 'f1', field: 'region', operator: 'eq', value: 'EMEA' }],
      widgetStates: {
        'tbl-1': clean!,
      },
      nowIso: '2026-06-01T12:00:00.000Z',
    });

    expect(bm).toEqual({
      id: 'bm-ex',
      name: 'Regional Exceptions',
      description: 'EMEA delays',
      activePageId: 'exceptions',
      filters: [{ id: 'f1', field: 'region', operator: 'eq', value: 'EMEA' }],
      widgetStates: {
        'tbl-1': {
          searchQuery: 'Delayed',
          sorts: [{ key: 'revenue', direction: 'desc' }],
          nanVal: null,
        },
      },
      scope: {
        includePage: true,
        includeFilters: true,
        includeWidgetStates: true,
      },
      createdAt: '2026-06-01T12:00:00.000Z',
      updatedAt: '2026-06-01T12:00:00.000Z',
    });
  });

  it('computes full and partial bookmark application across page, filters, and widget states', () => {
    const existingFilter: FilterRule = { id: 'f-cur', field: 'year', operator: 'eq', value: 2026 };
    const cfg: DeckConfig = {
      version: 1,
      id: 'bm-cfg',
      title: 'Reports',
      pages: [
        { id: 'overview', title: 'National Overview' },
        { id: 'exceptions', title: 'Regional Exceptions' },
      ],
      activePageId: 'overview',
      layout: { columns: 12, rowHeight: 72, gap: 12 },
      widgets: [],
      filters: [existingFilter],
    };

    const fullBm: DeckBookmarkConfig = {
      id: 'bm-full',
      name: 'Exceptions',
      activePageId: 'exceptions',
      filters: [{ id: 'f-reg', field: 'region', operator: 'eq', value: 'EMEA' }],
      widgetStates: { 'tbl-ex': { searchQuery: 'Delayed' } },
      scope: { includePage: true, includeFilters: true, includeWidgetStates: true },
    };

    expect(computeBookmarkApplication(cfg, fullBm)).toEqual({
      nextActivePageId: 'exceptions',
      nextFilters: [{ id: 'f-reg', field: 'region', operator: 'eq', value: 'EMEA' }],
      nextWidgetStates: { 'tbl-ex': { searchQuery: 'Delayed' } },
    });

    const filterOnlyBm: DeckBookmarkConfig = {
      ...fullBm,
      id: 'bm-filter-only',
      scope: { includePage: false, includeFilters: true, includeWidgetStates: false },
    };

    expect(computeBookmarkApplication(cfg, filterOnlyBm)).toEqual({
      nextActivePageId: 'overview',
      nextFilters: [{ id: 'f-reg', field: 'region', operator: 'eq', value: 'EMEA' }],
      nextWidgetStates: null,
    });
  });

  it('upserts/deletes bookmarks and DeckStore separates view switching from edit-mode undo', () => {
    const bm1: DeckBookmarkConfig = {
      id: 'bm-1',
      name: 'National Overview',
      activePageId: 'overview',
      filters: [],
      widgetStates: {},
    };
    const updated = upsertBookmark([bm1], { ...bm1, name: 'National Updated' });
    expect(updated).toHaveLength(1);
    expect(updated[0]!.name).toBe('National Updated');
    expect(deleteBookmark(updated, 'bm-1')).toEqual({ nextBookmarks: [], removed: true });

    const store = new DeckStore(
      {
        version: 1,
        id: 'store-bm',
        title: 'Store Bookmarks',
        pages: [
          { id: 'overview', title: 'National Overview' },
          { id: 'exceptions', title: 'Regional Exceptions' },
        ],
        activePageId: 'overview',
        layout: { columns: 12, rowHeight: 72, gap: 12 },
        widgets: [
          { id: 'w1', type: 'text', title: 'Intro', position: { x: 0, y: 0, w: 4, h: 2 } },
        ],
        filters: [],
        bookmarks: [bm1],
        activeBookmarkId: 'bm-1',
      },
      'edit'
    );

    store.updateWidget('w1', { title: 'Edited Title' });
    expect(store.canUndo).toBe(true);

    // Switching view state does not clobber edit undo history
    store.applyBookmarkState('exceptions', [{ id: 'f1', field: 'region', operator: 'eq', value: 'EMEA' }], 'bm-2');
    expect(store.getConfig().activePageId).toBe('exceptions');
    expect(store.getConfig().activeBookmarkId).toBe('bm-2');
    expect(store.canUndo).toBe(true);

    // Editing bookmarks participates in undo/redo
    store.setBookmarks([bm1, { id: 'bm-2', name: 'Exceptions', activePageId: 'exceptions', filters: [] }], 'bm-2');
    expect(store.getConfig().bookmarks).toHaveLength(2);
    expect(store.undo()).toBe(true);
    expect(store.getConfig().bookmarks).toHaveLength(1);
    expect(store.redo()).toBe(true);
    expect(store.getConfig().bookmarks).toHaveLength(2);
  });
});
