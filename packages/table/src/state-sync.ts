import type { TableState } from './types.js';

export type TableStateSyncScope =
  | 'sorts'
  | 'filters'
  | 'search'
  | 'columns'
  | 'selection'
  | 'grouping'
  | 'pivot'
  | 'calculatedColumns';

export const ALL_TABLE_SYNC_SCOPES: readonly TableStateSyncScope[] = [
  'sorts',
  'filters',
  'search',
  'columns',
  'selection',
  'grouping',
  'pivot',
  'calculatedColumns',
];

export interface TableStateSyncEnvelope {
  kind: 'pallattu-table-state';
  version: 1;
  originId: string;
  seq: number;
  timestamp: number;
  state: Partial<TableState>;
}

export interface TableStateSyncTransport {
  publish: (envelope: TableStateSyncEnvelope) => void;
  subscribe: (listener: (envelope: TableStateSyncEnvelope) => void) => () => void;
  destroy?: () => void;
}

export interface TableStateSyncTarget {
  getState: () => TableState;
  setState: (patch: Partial<TableState>) => void;
  subscribeState?: (listener: (state: TableState) => void) => () => void;
}

export type TableSyncConflictPolicy = 'last-write-wins' | 'ignore-remote-when-dirty';

export interface TableStateSyncOptions {
  transport: TableStateSyncTransport;
  scopes?: TableStateSyncScope[];
  originId?: string;
  debounceMs?: number;
  syncInitial?: boolean;
  conflictPolicy?: TableSyncConflictPolicy;
  onSyncApplied?: (envelope: TableStateSyncEnvelope) => void;
}

export interface TableStateSyncController {
  pushNow: () => void;
  notifyLocalChange: () => void;
  pause: () => void;
  resume: () => void;
  isPaused: () => boolean;
  getOriginId: () => string;
  destroy: () => void;
}

/** Extracts only the requested sync scopes from a full TableState snapshot. */
export function extractScopedTableState(
  state: TableState,
  scopes: readonly TableStateSyncScope[] = ALL_TABLE_SYNC_SCOPES
): Partial<TableState> {
  const scopeSet = new Set(scopes);
  const patch: Partial<TableState> = {};

  if (scopeSet.has('sorts')) {
    patch.sorts = state.sorts.map((s) => ({ ...s }));
  }
  if (scopeSet.has('filters')) {
    patch.columnFilters = { ...state.columnFilters };
    if (state.filterExpression !== undefined) {
      patch.filterExpression = state.filterExpression;
    }
  }
  if (scopeSet.has('search')) {
    patch.searchQuery = state.searchQuery;
  }
  if (scopeSet.has('columns')) {
    patch.columnOrder = [...state.columnOrder];
    patch.columnWidths = { ...state.columnWidths };
    patch.hiddenColumns = [...state.hiddenColumns];
    patch.pinnedColumns = { ...state.pinnedColumns };
  }
  if (scopeSet.has('selection')) {
    patch.selectedRowKeys = [...state.selectedRowKeys];
    if (state.selectionMode !== undefined) patch.selectionMode = state.selectionMode;
    if (state.excludedRowKeys !== undefined) patch.excludedRowKeys = [...state.excludedRowKeys];
    patch.focusedRowKey = state.focusedRowKey;
  }
  if (scopeSet.has('grouping')) {
    patch.collapsedGroups = [...state.collapsedGroups];
    if (state.groupBy !== undefined) patch.groupBy = state.groupBy;
  }
  if (scopeSet.has('pivot') && state.pivot !== undefined) {
    patch.pivot = state.pivot;
  }
  if (scopeSet.has('calculatedColumns') && state.calculatedColumns !== undefined) {
    patch.calculatedColumns = state.calculatedColumns;
  }

  return patch;
}

const memoryChannelRegistry = new Map<string, Set<(env: TableStateSyncEnvelope) => void>>();

/** Creates an in-memory pub/sub transport hub for syncing multiple tables in the same page or worker. */
export function createMemoryTableSyncHub(): TableStateSyncTransport {
  const listeners = new Set<(envelope: TableStateSyncEnvelope) => void>();
  return {
    publish(envelope) {
      for (const listener of listeners) {
        listener(envelope);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      listeners.clear();
    },
  };
}

/** Creates a cross-tab BroadcastChannel transport (falling back to in-memory channel per name if unavailable). */
export function createBroadcastChannelTableTransport(channelName: string): TableStateSyncTransport {
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(channelName);
    const listeners = new Set<(envelope: TableStateSyncEnvelope) => void>();
    const onMessage = (event: MessageEvent<unknown>) => {
      const data = event.data as Partial<TableStateSyncEnvelope> | null;
      if (!data || data.kind !== 'pallattu-table-state' || data.version !== 1) return;
      for (const listener of listeners) {
        listener(data as TableStateSyncEnvelope);
      }
    };
    channel.addEventListener('message', onMessage);
    return {
      publish(envelope) {
        channel.postMessage(envelope);
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      destroy() {
        channel.removeEventListener('message', onMessage);
        listeners.clear();
        channel.close();
      },
    };
  }

  let channelListeners = memoryChannelRegistry.get(channelName);
  if (!channelListeners) {
    channelListeners = new Set();
    memoryChannelRegistry.set(channelName, channelListeners);
  }
  const localSubs = new Set<(envelope: TableStateSyncEnvelope) => void>();
  return {
    publish(envelope) {
      for (const fn of channelListeners!) {
        fn(envelope);
      }
    },
    subscribe(listener) {
      channelListeners!.add(listener);
      localSubs.add(listener);
      return () => {
        channelListeners!.delete(listener);
        localSubs.delete(listener);
      };
    },
    destroy() {
      for (const fn of localSubs) {
        channelListeners!.delete(fn);
      }
      localSubs.clear();
    },
  };
}

/** Connects a PallattuTable instance to a multi-view/collaborative state sync transport. */
export function createTableStateSync(
  table: TableStateSyncTarget,
  options: TableStateSyncOptions
): TableStateSyncController {
  const originId =
    options.originId ?? `tbl-${Math.random().toString(36).slice(2, 10)}`;
  const scopes = options.scopes ?? ALL_TABLE_SYNC_SCOPES;
  const debounceMs = Math.max(0, options.debounceMs ?? 0);
  const conflictPolicy = options.conflictPolicy ?? 'last-write-wins';

  let paused = false;
  let applyingRemote = false;
  let seq = 0;
  let lastPublishedSig = '';
  let localDirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clearTimer = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const publishCurrent = () => {
    clearTimer();
    if (paused || applyingRemote) return;
    const scoped = extractScopedTableState(table.getState(), scopes);
    const sig = JSON.stringify(scoped);
    if (sig === lastPublishedSig) return;
    lastPublishedSig = sig;
    localDirty = false;
    seq += 1;
    options.transport.publish({
      kind: 'pallattu-table-state',
      version: 1,
      originId,
      seq,
      timestamp: Date.now(),
      state: scoped,
    });
  };

  const schedulePublish = () => {
    if (paused || applyingRemote) return;
    localDirty = true;
    if (debounceMs <= 0) {
      publishCurrent();
      return;
    }
    clearTimer();
    timer = setTimeout(publishCurrent, debounceMs);
  };

  const unsubTable = table.subscribeState?.(() => {
    schedulePublish();
  });

  const unsubTransport = options.transport.subscribe((envelope) => {
    if (paused || envelope.originId === originId) return;
    if (conflictPolicy === 'ignore-remote-when-dirty' && localDirty) return;
    const nextSig = JSON.stringify(envelope.state);
    if (nextSig === lastPublishedSig) return;

    applyingRemote = true;
    try {
      lastPublishedSig = nextSig;
      localDirty = false;
      table.setState(envelope.state);
      lastPublishedSig = JSON.stringify(extractScopedTableState(table.getState(), scopes));
      options.onSyncApplied?.(envelope);
    } finally {
      applyingRemote = false;
    }
  });

  if (options.syncInitial) {
    publishCurrent();
  } else {
    lastPublishedSig = JSON.stringify(extractScopedTableState(table.getState(), scopes));
  }

  return {
    pushNow: publishCurrent,
    notifyLocalChange: schedulePublish,
    pause: () => {
      paused = true;
      clearTimer();
    },
    resume: () => {
      paused = false;
    },
    isPaused: () => paused,
    getOriginId: () => originId,
    destroy: () => {
      clearTimer();
      unsubTable?.();
      unsubTransport();
    },
  };
}
