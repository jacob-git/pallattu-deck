import type {
  DeckConfig,
  DeckEventMap,
  DeckParameterValue,
  FilterRule,
} from './types.js';

export type DeckStateSyncScope =
  | 'filters'
  | 'parameters'
  | 'activePage'
  | 'selection'
  | 'bookmarks'
  | 'config';

export const DEFAULT_DECK_SYNC_SCOPES: readonly DeckStateSyncScope[] = [
  'filters',
  'parameters',
  'activePage',
  'selection',
  'bookmarks',
];

export interface DeckSyncedState {
  filters?: FilterRule[];
  parameters?: Record<string, DeckParameterValue>;
  activePageId?: string | null;
  selectedWidgetId?: string | null;
  activeBookmarkId?: string | null;
  config?: DeckConfig;
}

export interface DeckStateSyncEnvelope {
  kind: 'pallattu-deck-state';
  version: 1;
  originId: string;
  seq: number;
  timestamp: number;
  state: DeckSyncedState;
}

export interface DeckStateSyncTransport {
  publish: (envelope: DeckStateSyncEnvelope) => void;
  subscribe: (listener: (envelope: DeckStateSyncEnvelope) => void) => () => void;
  destroy?: () => void;
}

export interface DeckStateSyncTarget {
  on: <K extends keyof DeckEventMap>(
    event: K,
    handler: (payload: DeckEventMap[K]) => void
  ) => () => void;
  exportConfig: () => DeckConfig;
  applyConfigSnapshot: (nextConfig: DeckConfig) => void;
  setFilters: (filters: FilterRule[]) => void;
  getParameterValues: () => Record<string, DeckParameterValue>;
  setParameterValues: (values: Record<string, DeckParameterValue>) => void;
  getActivePageId: () => string | null;
  setActivePage: (pageId: string) => void;
  getSelectedWidgetId: () => string | null;
  selectWidget: (widgetId: string | null) => void;
  getActiveBookmarkId: () => string | null;
  applyBookmark: (bookmarkId: string) => unknown;
}

export interface DeckStateSyncOptions {
  transport: DeckStateSyncTransport;
  scopes?: DeckStateSyncScope[];
  originId?: string;
  debounceMs?: number;
  syncInitial?: boolean;
  onSyncApplied?: (envelope: DeckStateSyncEnvelope) => void;
}

export interface DeckStateSyncController {
  pushNow: () => void;
  pause: () => void;
  resume: () => void;
  isPaused: () => boolean;
  getOriginId: () => string;
  destroy: () => void;
}

const memoryDeckChannelRegistry = new Map<string, Set<(env: DeckStateSyncEnvelope) => void>>();

/** Creates an in-memory pub/sub transport hub for syncing multiple Studio dashboards in one page. */
export function createMemoryDeckSyncHub(): DeckStateSyncTransport {
  const listeners = new Set<(envelope: DeckStateSyncEnvelope) => void>();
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

/** Creates a cross-tab BroadcastChannel transport for Studio state synchronization. */
export function createBroadcastChannelDeckTransport(channelName: string): DeckStateSyncTransport {
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(channelName);
    const listeners = new Set<(envelope: DeckStateSyncEnvelope) => void>();
    const onMessage = (event: MessageEvent<unknown>) => {
      const data = event.data as Partial<DeckStateSyncEnvelope> | null;
      if (!data || data.kind !== 'pallattu-deck-state' || data.version !== 1) return;
      for (const listener of listeners) {
        listener(data as DeckStateSyncEnvelope);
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

  let channelListeners = memoryDeckChannelRegistry.get(channelName);
  if (!channelListeners) {
    channelListeners = new Set();
    memoryDeckChannelRegistry.set(channelName, channelListeners);
  }
  const localSubs = new Set<(envelope: DeckStateSyncEnvelope) => void>();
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

function captureDeckSyncedState(
  deck: DeckStateSyncTarget,
  scopes: ReadonlySet<DeckStateSyncScope>
): DeckSyncedState {
  const cfg = deck.exportConfig();
  const state: DeckSyncedState = {};
  if (scopes.has('config')) {
    state.config = cfg;
    return state;
  }
  if (scopes.has('filters')) {
    state.filters = cfg.filters;
  }
  if (scopes.has('parameters')) {
    state.parameters = deck.getParameterValues();
  }
  if (scopes.has('activePage')) {
    state.activePageId = deck.getActivePageId();
  }
  if (scopes.has('selection')) {
    state.selectedWidgetId = deck.getSelectedWidgetId();
  }
  if (scopes.has('bookmarks')) {
    state.activeBookmarkId = deck.getActiveBookmarkId();
  }
  return state;
}

/** Connects a PallattuDeck controller to a multi-view/collaborative sync transport. */
export function createDeckStateSync(
  deck: DeckStateSyncTarget,
  options: DeckStateSyncOptions
): DeckStateSyncController {
  const originId =
    options.originId ?? `deck-${Math.random().toString(36).slice(2, 10)}`;
  const scopeSet = new Set<DeckStateSyncScope>(options.scopes ?? DEFAULT_DECK_SYNC_SCOPES);
  const debounceMs = Math.max(0, options.debounceMs ?? 0);

  let paused = false;
  let applyingRemote = false;
  let seq = 0;
  let lastSig = '';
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
    const state = captureDeckSyncedState(deck, scopeSet);
    const sig = JSON.stringify(state);
    if (sig === lastSig) return;
    lastSig = sig;
    seq += 1;
    options.transport.publish({
      kind: 'pallattu-deck-state',
      version: 1,
      originId,
      seq,
      timestamp: Date.now(),
      state,
    });
  };

  const schedulePublish = () => {
    if (paused || applyingRemote) return;
    if (debounceMs <= 0) {
      publishCurrent();
      return;
    }
    clearTimer();
    timer = setTimeout(publishCurrent, debounceMs);
  };

  const unsubs: Array<() => void> = [];
  if (scopeSet.has('config')) {
    unsubs.push(deck.on('change', schedulePublish));
  }
  if (scopeSet.has('filters')) {
    unsubs.push(deck.on('filterChange', schedulePublish));
  }
  if (scopeSet.has('parameters')) {
    unsubs.push(deck.on('parameterChange', schedulePublish));
  }
  if (scopeSet.has('activePage')) {
    unsubs.push(deck.on('navigationChange', schedulePublish));
  }
  if (scopeSet.has('selection')) {
    unsubs.push(deck.on('widgetSelect', schedulePublish));
  }
  if (scopeSet.has('bookmarks')) {
    unsubs.push(deck.on('bookmarkChange', schedulePublish));
  }

  const unsubTransport = options.transport.subscribe((envelope) => {
    if (paused || envelope.originId === originId) return;
    const incomingSig = JSON.stringify(envelope.state);
    if (incomingSig === lastSig) return;

    applyingRemote = true;
    try {
      const s = envelope.state;
      if (scopeSet.has('config') && s.config) {
        deck.applyConfigSnapshot(s.config);
      } else {
        if (scopeSet.has('bookmarks') && s.activeBookmarkId && s.activeBookmarkId !== deck.getActiveBookmarkId()) {
          deck.applyBookmark(s.activeBookmarkId);
        }
        if (scopeSet.has('activePage') && s.activePageId && s.activePageId !== deck.getActivePageId()) {
          deck.setActivePage(s.activePageId);
        }
        if (scopeSet.has('parameters') && s.parameters) {
          const curParams = deck.getParameterValues();
          const changed: Record<string, DeckParameterValue> = {};
          for (const [k, v] of Object.entries(s.parameters)) {
            if (curParams[k] !== v) changed[k] = v;
          }
          if (Object.keys(changed).length > 0) {
            deck.setParameterValues(changed);
          }
        }
        if (scopeSet.has('filters') && s.filters) {
          const curFiltersSig = JSON.stringify(deck.exportConfig().filters);
          if (JSON.stringify(s.filters) !== curFiltersSig) {
            deck.setFilters(s.filters);
          }
        }
        if (scopeSet.has('selection') && s.selectedWidgetId !== undefined && s.selectedWidgetId !== deck.getSelectedWidgetId()) {
          deck.selectWidget(s.selectedWidgetId);
        }
      }
      lastSig = JSON.stringify(captureDeckSyncedState(deck, scopeSet));
      options.onSyncApplied?.(envelope);
    } finally {
      applyingRemote = false;
    }
  });

  if (options.syncInitial) {
    publishCurrent();
  } else {
    lastSig = JSON.stringify(captureDeckSyncedState(deck, scopeSet));
  }

  return {
    pushNow: publishCurrent,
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
      for (const u of unsubs) u();
      unsubTransport();
    },
  };
}
