import { describe, expect, it } from 'vitest';
import {
  applyBackResetBehavior,
  buildActionFilters,
  mergeActionFilters,
  resolveActionParameterValue,
  resolveMatchingActions,
} from '../src/core/actions.js';
import { DeckStore } from '../src/core/store.js';
import type {
  DeckActionConfig,
  DeckConfig,
  DeckNavigationEntry,
  FilterRule,
  WidgetConfig,
} from '../src/core/types.js';

function makeWidget(overrides?: Partial<WidgetConfig>): WidgetConfig {
  return {
    id: 'w-q-rev',
    type: 'chart',
    title: 'Quarterly Revenue',
    pageId: 'overview',
    datasetId: 'orders',
    position: { x: 0, y: 0, w: 6, h: 4 },
    ...overrides,
  };
}

describe('Dashboard Actions & Drill Paths', () => {
  it('matches widget-specific and wildcard actions by trigger', () => {
    const actions: DeckActionConfig[] = [
      { id: 'a1', sourceWidgetId: 'w-q-rev', trigger: 'select', kind: 'navigatePage', targetPageId: 'details' },
      { id: 'a2', sourceWidgetId: '*', trigger: 'drillThrough', kind: 'filter' },
      { id: 'a3', sourceWidgetId: 'other', trigger: 'select', kind: 'resetFilters' },
    ];

    expect(resolveMatchingActions(actions, 'w-q-rev', 'select').map((a) => a.id)).toEqual(['a1']);
    expect(resolveMatchingActions(actions, 'w-q-rev', 'drillThrough').map((a) => a.id)).toEqual(['a2']);
    expect(resolveMatchingActions(actions, 'other', 'select').map((a) => a.id)).toEqual(['a3']);
  });

  it('resolves datum fields, $value, and $seriesKey and builds scoped FilterRules', () => {
    const widget = makeWidget();
    const payload = {
      field: 'quarter',
      value: 'Q3',
      seriesKey: 'EMEA',
      datum: { quarter: 'Q3', fiscalYear: 2026, revenue: 168000 },
    };

    expect(resolveActionParameterValue({ sourceField: '$value', targetField: 'quarter' }, payload)).toBe('Q3');
    expect(resolveActionParameterValue({ sourceField: '$seriesKey', targetField: 'region' }, payload)).toBe('EMEA');
    expect(resolveActionParameterValue({ sourceField: 'fiscalYear', targetField: 'fy' }, payload)).toBe(2026);
    expect(resolveActionParameterValue({ sourceField: 'missing', targetField: 'x' }, payload)).toBeUndefined();

    const action: DeckActionConfig = {
      id: 'drill-q3',
      label: 'Open Q3 Orders',
      sourceWidgetId: 'w-q-rev',
      trigger: 'select',
      kind: 'navigatePage',
      targetPageId: 'details',
      parameterMappings: [
        { sourceField: 'quarter', targetField: 'quarter', operator: 'eq' },
        { sourceField: '$seriesKey', targetField: 'region', targetDatasetId: 'order_lines' },
      ],
      filterScope: 'widget',
      targetWidgetIds: ['tbl-orders'],
    };

    const { rules, summary } = buildActionFilters(action, widget, payload);
    expect(summary).toBe('quarter = Q3, region = EMEA');
    expect(rules).toHaveLength(2);
    expect(rules[0]).toMatchObject({
      id: 'action:drill-q3:quarter',
      field: 'quarter',
      operator: 'eq',
      value: 'Q3',
      scope: 'widget',
      datasetId: 'orders',
      targetWidgetIds: ['tbl-orders'],
      provenance: { source: 'drill-down', label: 'Open Q3 Orders', sourceWidgetId: 'w-q-rev' },
    });
    expect(rules[1]).toMatchObject({
      id: 'action:drill-q3:region',
      datasetId: 'order_lines',
      value: 'EMEA',
    });

    const resetAction: DeckActionConfig = {
      id: 'clr',
      sourceWidgetId: 'w-q-rev',
      trigger: 'select',
      kind: 'resetFilters',
    };
    expect(buildActionFilters(resetAction, widget, payload)).toEqual({ rules: [], summary: '' });
  });

  it('merges action filters and applies restoreOrigin, clearActionFilters, and keepFilters on back', () => {
    const originFilters: FilterRule[] = [
      { id: 'region-bar', field: 'region', operator: 'eq', value: 'EMEA', datasetId: 'orders' },
    ];
    const drillRules: FilterRule[] = [
      {
        id: 'action:drill-q:quarter',
        field: 'quarter',
        operator: 'eq',
        value: 'Q3',
        datasetId: 'orders',
        scope: 'dataset',
        targetDatasetId: 'orders',
      },
    ];
    const merged = mergeActionFilters(originFilters, drillRules);
    expect(merged).toHaveLength(2);

    const extraDetailFilter: FilterRule = {
      id: 'detail-status',
      field: 'status',
      operator: 'eq',
      value: 'Pending',
      datasetId: 'orders',
    };
    const currentOnDetail = [...merged, extraDetailFilter];

    const entry: DeckNavigationEntry = {
      actionId: 'drill-q',
      actionLabel: 'Open Order Detail',
      sourceWidgetId: 'w-q-rev',
      fromPageId: 'overview',
      toPageId: 'order-detail',
      originFilters,
      appliedFilterIds: ['action:drill-q:quarter'],
      parameterSummary: 'quarter = Q3',
      resetBehavior: 'restoreOrigin',
    };

    expect(applyBackResetBehavior(currentOnDetail, entry)).toEqual(originFilters);
    expect(applyBackResetBehavior(currentOnDetail, entry, 'clearActionFilters')).toEqual([
      originFilters[0],
      extraDetailFilter,
    ]);
    expect(applyBackResetBehavior(currentOnDetail, entry, 'keepFilters')).toEqual(currentOnDetail);
  });

  it('DeckStore preserves edit undo across setActivePage, tracks action edits in undo/redo, and prunes orphaned actions', () => {
    const cfg: DeckConfig = {
      version: 1,
      id: 'store-actions',
      title: 'Store Actions',
      pages: [
        { id: 'p1', title: 'Overview' },
        { id: 'p2', title: 'Detail' },
      ],
      activePageId: 'p1',
      layout: { columns: 12, rowHeight: 72, gap: 12 },
      widgets: [makeWidget()],
      filters: [],
      actions: [],
    };
    const store = new DeckStore(cfg, 'edit');

    store.updateWidget('w-q-rev', { title: 'Updated Title' });
    expect(store.canUndo).toBe(true);

    // Navigating between pages must not clobber or push onto the edit undo stack
    store.setActivePage('p2', [
      { id: 'action:a:quarter', field: 'quarter', operator: 'eq', value: 'Q3' },
    ]);
    expect(store.getConfig().activePageId).toBe('p2');
    expect(store.canUndo).toBe(true);

    store.addAction({
      id: 'act-1',
      sourceWidgetId: 'w-q-rev',
      trigger: 'select',
      kind: 'navigatePage',
      targetPageId: 'p2',
    });
    expect(store.getConfig().actions).toHaveLength(1);

    expect(store.undo()).toBe(true);
    expect(store.getConfig().actions).toHaveLength(0);
    expect(store.redo()).toBe(true);
    expect(store.getConfig().actions).toHaveLength(1);

    // Removing the source widget prunes its actions cleanly
    store.removeWidget('w-q-rev');
    expect(store.getConfig().actions).toEqual([]);
  });
});
