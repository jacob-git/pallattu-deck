import { describe, expect, it } from 'vitest';
import {
  buildHeaderGroupTiers,
  computeFillSeriesValues,
  computeFlexColumnWidths,
  fitViewportWidths,
  normalizeColumnGroupPath,
  toXlsx,
  type TableColumn,
  type TableColumnGroupConfig,
  type TableOptions,
  type TableRow,
} from '../src/index.js';
import {
  buildColumnGroupConfigMap,
  enforceColumnLocksOnOrder,
  isColumnVisibleForGroupState,
  resolveVisibleColumnsForGroupState,
} from '../src/column-groups.js';
import { buildSmartFillChanges } from '../src/fill-series.js';
import {
  buildDisplayRows,
  collectAllLocalGroupKeys,
  collectTreeDescendantRowKeys,
  collectTreeParentKeys,
} from '../src/row-model.js';

describe('smart fill series & fill range', () => {
  it('extrapolates numeric linear sequences up and down without float drift', () => {
    expect(computeFillSeriesValues([10, 20], 3, 1)).toEqual([30, 40, 50]);
    expect(computeFillSeriesValues([10, 20], 2, -1)).toEqual([0, -10]);
    expect(computeFillSeriesValues([0.1, 0.2], 3, 1)).toEqual([0.3, 0.4, 0.5]);
    expect(computeFillSeriesValues([42], 3, 1)).toEqual([42, 42, 42]);
  });

  it('extrapolates ISO YYYY-MM-DD date progressions for single and multi-step seeds', () => {
    expect(computeFillSeriesValues(['2026-01-30'], 3, 1)).toEqual([
      '2026-01-31',
      '2026-02-01',
      '2026-02-02',
    ]);
    expect(computeFillSeriesValues(['2026-01-01', '2026-01-08'], 2, 1)).toEqual([
      '2026-01-15',
      '2026-01-22',
    ]);
    expect(computeFillSeriesValues(['2026-01-10', '2026-01-15'], 1, -1)).toEqual(['2026-01-05']);
  });

  it('extrapolates prefixed/padded numbered labels and cycles non-progression fallbacks', () => {
    expect(computeFillSeriesValues(['Item 01', 'Item 02'], 2, 1)).toEqual(['Item 03', 'Item 04']);
    expect(computeFillSeriesValues(['Q1'], 3, 1)).toEqual(['Q2', 'Q3', 'Q4']);
    expect(computeFillSeriesValues(['Alpha', 'Beta'], 3, 1)).toEqual(['Alpha', 'Beta', 'Alpha']);
    expect(computeFillSeriesValues(['Alpha', 'Beta'], 3, -1)).toEqual(['Beta', 'Alpha', 'Beta']);
  });

  it('builds smart fill changes vertically and horizontally while respecting editable and validate', () => {
    const rows: TableRow[] = [
      { id: '1', qty: 10, jan: 1, feb: 2, mar: 0, apr: 0 },
      { id: '2', qty: 20, jan: 5, feb: 10, mar: 0, apr: 0 },
      { id: '3', qty: 0, jan: 0, feb: 0, mar: 0, apr: 0 },
      { id: '4', qty: 0, jan: 0, feb: 0, mar: 0, apr: 0 },
    ];
    const columns: TableColumn[] = [
      { key: 'id', editable: false },
      {
        key: 'qty',
        editable: true,
        validate: (v) => (Number(v) >= 40 ? 'Max 39' : null),
      },
      { key: 'jan', editable: true },
      { key: 'feb', editable: true },
      { key: 'mar', editable: true },
      { key: 'apr', editable: false },
    ];
    const options: TableOptions = { rows, columns, rowKey: 'id', editable: true };
    const displayRows = buildDisplayRows(rows, columns, undefined, new Set());
    const findDataRowByKey = (rk: string) => {
      const idx = rows.findIndex((r) => r.id === rk);
      return idx >= 0 ? { row: rows[idx]!, index: idx } : null;
    };

    const downChanges = buildSmartFillChanges({
      sourceRange: {
        start: { rowKey: '1', columnKey: 'qty' },
        end: { rowKey: '2', columnKey: 'qty' },
      },
      targetRange: {
        start: { rowKey: '1', columnKey: 'qty' },
        end: { rowKey: '4', columnKey: 'qty' },
      },
      visibleCols: columns,
      displayRows,
      options,
      findDataRowByKey,
    });
    // Row 3 gets 30; Row 4 would get 40 which violates validate -> skipped
    expect(downChanges.map((c) => [c.rowKey, c.columnKey, c.nextValue])).toEqual([
      ['3', 'qty', 30],
    ]);

    const rightChanges = buildSmartFillChanges({
      sourceRange: {
        start: { rowKey: '1', columnKey: 'jan' },
        end: { rowKey: '2', columnKey: 'feb' },
      },
      targetRange: {
        start: { rowKey: '1', columnKey: 'jan' },
        end: { rowKey: '2', columnKey: 'apr' },
      },
      visibleCols: columns,
      displayRows,
      options,
      findDataRowByKey,
    });
    // apr is read-only, so only mar receives 3 and 15
    expect(rightChanges.map((c) => [c.rowKey, c.columnKey, c.nextValue])).toEqual([
      ['1', 'mar', 3],
      ['2', 'mar', 15],
    ]);
  });
});

describe('multi-tier collapsible column groups, column locks & flex sizing', () => {
  it('builds multi-tier header spans, evaluates open/closed visibility, and exports multi-tier XLSX headers', () => {
    const columns: TableColumn[] = [
      { key: 'account', label: 'Account', width: 140 },
      { key: 'q1', label: 'Q1', group: ['Revenue', 'H1'], width: 100, columnGroupShow: 'open' },
      { key: 'q2', label: 'Q2', group: ['Revenue', 'H1'], width: 100, columnGroupShow: 'open' },
      { key: 'h1Total', label: 'H1 Total', group: ['Revenue', 'H1'], width: 120, columnGroupShow: 'closed' },
      { key: 'arr', label: 'ARR', group: ['Revenue'], width: 130 },
    ];
    const configs = buildColumnGroupConfigMap([
      { id: 'Revenue/H1', label: 'First Half', collapsible: true } satisfies TableColumnGroupConfig,
    ]);

    const openSet = new Set<string>();
    const openVisible = columns.filter((c) => isColumnVisibleForGroupState(c, openSet, configs));
    expect(openVisible.map((c) => c.key)).toEqual(['account', 'q1', 'q2', 'arr']);

    const openTiers = buildHeaderGroupTiers(openVisible, (c) => c.width ?? 140, openSet, configs);
    expect(openTiers).toHaveLength(2);
    expect(openTiers[0]!.map((s) => [s.label, s.width])).toEqual([
      ['', 140],
      ['Revenue', 330],
    ]);
    expect(openTiers[1]!.map((s) => [s.label, s.width, s.collapsible, s.collapsed])).toEqual([
      ['', 140, false, false],
      ['First Half', 200, true, false],
      ['', 130, false, false],
    ]);

    const collapsedSet = new Set(['Revenue/H1']);
    const closedVisible = columns.filter((c) => isColumnVisibleForGroupState(c, collapsedSet, configs));
    expect(closedVisible.map((c) => c.key)).toEqual(['account', 'h1Total', 'arr']);

    expect(normalizeColumnGroupPath('  Sales / Core  ')).toEqual(['Sales / Core']);
    expect(normalizeColumnGroupPath(['Revenue', ' H1 ', ''])).toEqual(['Revenue', 'H1']);

    const xlsxBytes = toXlsx(
      [{ account: 'Acme', q1: 10, q2: 20, h1Total: 30, arr: 60 }],
      openVisible
    );
    const xml = new TextDecoder().decode(xlsxBytes);
    expect(xml).toContain('<mergeCell ref="B1:D1"/>');
    expect(xml).toContain('<mergeCell ref="B2:C2"/>');
  });

  it('enforces lockPosition left, right, and fixed slots during column reordering', () => {
    const columns: TableColumn[] = [
      { key: 'id', lockPosition: 'left' },
      { key: 'fixed', lockPosition: true },
      { key: 'a' },
      { key: 'b' },
      { key: 'actions', lockPosition: 'right' },
    ];
    const prevOrder = ['id', 'fixed', 'a', 'b', 'actions'];
    const attempted = ['actions', 'b', 'id', 'a', 'fixed'];
    expect(enforceColumnLocksOnOrder(columns, attempted, prevOrder)).toEqual([
      'id',
      'fixed',
      'b',
      'a',
      'actions',
    ]);
  });

  it('computes proportional flex widths respecting minWidth/maxWidth and explicit overrides', () => {
    const cols: TableColumn[] = [
      { key: 'id', width: 100 },
      { key: 'name', flex: 2, minWidth: 120 },
      { key: 'notes', flex: 1, maxWidth: 160 },
    ];
    const explicit = new Map<string, number>();
    const flexWidths = computeFlexColumnWidths(cols, explicit, 700);
    // Remaining after 100px id = 600px; notes caps at 160 -> name gets 440
    expect(flexWidths.get('notes')).toBe(160);
    expect(flexWidths.get('name')).toBe(440);

    // Explicit user width skips flex computation for that column
    const withOverride = computeFlexColumnWidths(cols, new Map([['name', 250]]), 700);
    expect(withOverride.has('name')).toBe(false);
    expect(withOverride.get('notes')).toBe(160);

    // fitViewportWidths uses flex weights when distributing space
    const fitted = fitViewportWidths(
      [
        { key: 'a', flex: 1 },
        { key: 'b', flex: 3 },
      ],
      () => 100,
      600
    );
    expect(fitted.get('a')).toBe(200);
    expect(fitted.get('b')).toBe(400);
  });
});

describe('group and tree key helpers for expand/collapse-all & cascading selection', () => {
  it('collects multi-level group keys, tree parent keys, and descendant row keys', () => {
    const rows: TableRow[] = [
      { id: '1', region: 'North', tier: 'Enterprise', parentId: null },
      { id: '2', region: 'North', tier: 'SMB', parentId: '1' },
      { id: '3', region: 'South', tier: 'Enterprise', parentId: '2' },
    ];
    expect(collectAllLocalGroupKeys(rows, ['region', 'tier'])).toEqual([
      'North',
      'North::Enterprise',
      'North::SMB',
      'South',
      'South::Enterprise',
    ]);
    expect(collectTreeParentKeys(rows, { idField: 'id', parentField: 'parentId' })).toEqual([
      'tree::1',
      'tree::2',
    ]);
    expect(
      collectTreeDescendantRowKeys(
        rows,
        { idField: 'id', parentField: 'parentId' },
        '1',
        { rows, rowKey: 'id' }
      )
    ).toEqual(['1', '2', '3']);
  });

  it('retains a visible anchor column when a collapsible group has only open columns', () => {
    const cols: TableColumn[] = [
      { key: 'id' },
      { key: 'rev', group: 'fin', columnGroupShow: 'open' },
      { key: 'cost', group: 'fin', columnGroupShow: 'open' },
      { key: 'notes' },
    ];
    const cfgs = buildColumnGroupConfigMap([
      { id: 'fin', label: 'Financials', collapsible: true, defaultCollapsed: true },
    ]);
    const collapsed = new Set(['fin']);
    const visible = resolveVisibleColumnsForGroupState(cols, new Set(), collapsed, cfgs);
    expect(visible.map((c) => c.key)).toEqual(['id', 'rev', 'notes']);

    const tiers = buildHeaderGroupTiers(visible, () => 100, collapsed, cfgs);
    const finSpan = tiers[0]!.find((s) => s.id === 'fin');
    expect(finSpan?.collapsible).toBe(true);
    expect(finSpan?.collapsed).toBe(true);
  });
});
