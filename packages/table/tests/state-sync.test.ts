import { describe, expect, it } from 'vitest';
import {
  createBroadcastChannelTableTransport,
  createMemoryTableSyncHub,
  createTableStateSync,
  type TableStateSyncTarget,
} from '../src/state-sync.js';
import type { TableState } from '../src/types.js';

function createMockTable(initial?: Partial<TableState>): TableStateSyncTarget & {
  setCallCount: () => number;
} {
  let state: TableState = {
    version: 1,
    sorts: [],
    searchQuery: '',
    columnFilters: {},
    filterExpression: null,
    columnOrder: ['id', 'region', 'revenue'],
    columnWidths: {},
    hiddenColumns: [],
    pinnedRowKeys: [],
    rowOrder: [],
    pinnedColumns: {},
    selectedRowKeys: [],
    focusedRowKey: null,
    collapsedGroups: [],
    ...initial,
  };
  let sets = 0;
  const listeners = new Set<(s: TableState) => void>();

  return {
    getState: () => structuredClone(state),
    setState: (patch) => {
      sets += 1;
      state = { ...state, ...structuredClone(patch) };
      const snap = structuredClone(state);
      for (const l of listeners) l(snap);
    },
    subscribeState: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setCallCount: () => sets,
  };
}

describe('@pallattu/table multi-view state sync', () => {
  it('syncs two table instances bidirectionally with scoped patches and zero echo loops', () => {
    const hub = createMemoryTableSyncHub();
    const tableA = createMockTable();
    const tableB = createMockTable();

    const syncA = createTableStateSync(tableA, {
      transport: hub,
      scopes: ['sorts', 'search'],
      originId: 'view-a',
    });
    const syncB = createTableStateSync(tableB, {
      transport: hub,
      scopes: ['sorts', 'search'],
      originId: 'view-b',
    });

    tableA.setState({ sorts: [{ key: 'revenue', direction: 'desc' }], searchQuery: 'EMEA' });
    expect(tableB.getState().sorts).toEqual([{ key: 'revenue', direction: 'desc' }]);
    expect(tableB.getState().searchQuery).toBe('EMEA');
    // Unscoped changes should not cross over
    tableA.setState({ hiddenColumns: ['id'] });
    expect(tableB.getState().hiddenColumns).toEqual([]);

    // Verify no infinite ping-pong calls
    expect(tableA.setCallCount()).toBe(2);
    expect(tableB.setCallCount()).toBe(1);

    syncB.pause();
    tableA.setState({ searchQuery: 'APAC' });
    expect(tableB.getState().searchQuery).toBe('EMEA');
    syncB.resume();

    syncA.destroy();
    syncB.destroy();
  });

  it('supports ignore-remote-when-dirty and BroadcastChannel memory fallback', () => {
    const transportA = createBroadcastChannelTableTransport('pallattu-test-channel');
    const transportB = createBroadcastChannelTableTransport('pallattu-test-channel');
    const tableA = createMockTable();
    const tableB = createMockTable();

    const syncA = createTableStateSync(tableA, { transport: transportA, originId: 'a' });
    const syncB = createTableStateSync(tableB, {
      transport: transportB,
      originId: 'b',
      debounceMs: 50,
      conflictPolicy: 'ignore-remote-when-dirty',
    });

    // Simulate local pending edit on B
    tableB.setState({ searchQuery: 'Local' });
    tableA.setState({ searchQuery: 'Remote' });
    expect(tableB.getState().searchQuery).toBe('Local');

    syncA.destroy();
    syncB.destroy();
    transportA.destroy?.();
    transportB.destroy?.();
  });
});
