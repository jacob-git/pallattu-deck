import { afterEach, describe, expect, it, vi } from 'vitest';

const mockSpies = vi.hoisted(() => ({
  tableUpdate: vi.fn(),
  tableDestroy: vi.fn(),
  chartUpdate: vi.fn(),
  chartDestroy: vi.fn(),
  ingestUpdate: vi.fn(),
  ingestDestroy: vi.fn(),
  exportUpdate: vi.fn(),
  exportDestroy: vi.fn(),
  scheduleUpdate: vi.fn(),
  scheduleDestroy: vi.fn(),
  deckMount: vi.fn(),
  deckDestroy: vi.fn(),
  deckSetMode: vi.fn(),
  deckSetTheme: vi.fn(),
  deckSetThemeTokens: vi.fn(),
  deckSetDensity: vi.fn(),
  deckSetShowToolbar: vi.fn(),
  deckRegisterDataset: vi.fn(),
  deckHandlers: new Map<string, (payload: unknown) => void>(),
}));

vi.mock('@pallattu/table', () => ({
  PallattuTable: class {
    constructor(
      public readonly host: HTMLElement,
      public readonly opts: Record<string, unknown>
    ) {}
    update = mockSpies.tableUpdate;
    destroy = mockSpies.tableDestroy;
  },
}));

vi.mock('@pallattu/charts', () => ({
  PallattuChart: class {
    constructor(
      public readonly host: HTMLElement,
      public readonly opts: Record<string, unknown>
    ) {}
    update = mockSpies.chartUpdate;
    destroy = mockSpies.chartDestroy;
  },
}));

vi.mock('@pallattu/ingest', () => ({
  PallattuIngest: class {
    constructor(
      public readonly host: HTMLElement,
      public readonly opts: Record<string, unknown>
    ) {}
    update = mockSpies.ingestUpdate;
    destroy = mockSpies.ingestDestroy;
  },
}));

vi.mock('@pallattu/export', () => ({
  PallattuExport: class {
    constructor(
      public readonly host: HTMLElement,
      public readonly opts: Record<string, unknown>
    ) {}
    update = mockSpies.exportUpdate;
    destroy = mockSpies.exportDestroy;
  },
}));

vi.mock('@pallattu/schedule', () => ({
  PallattuSchedule: class {
    constructor(
      public readonly host: HTMLElement,
      public readonly opts: Record<string, unknown>
    ) {}
    update = mockSpies.scheduleUpdate;
    destroy = mockSpies.scheduleDestroy;
  },
}));

vi.mock('@pallattu/deck', () => ({
  PallattuDeck: class {
    constructor(public readonly opts: Record<string, unknown>) {
      mockSpies.deckHandlers.clear();
    }
    on = (event: string, cb: (payload: unknown) => void) => {
      mockSpies.deckHandlers.set(event, cb);
    };
    mount = mockSpies.deckMount;
    destroy = mockSpies.deckDestroy;
    setMode = mockSpies.deckSetMode;
    setTheme = mockSpies.deckSetTheme;
    setThemeTokens = mockSpies.deckSetThemeTokens;
    setDensity = mockSpies.deckSetDensity;
    setShowToolbar = mockSpies.deckSetShowToolbar;
    registerDataset = mockSpies.deckRegisterDataset;
  },
}));

import {
  pallattuChart,
  pallattuDeck,
  pallattuExport,
  pallattuIngest,
  pallattuSchedule,
  pallattuTable,
} from '../src/index.js';

describe('@pallattu/svelte actions', () => {
  const originalDocument = globalThis.document;

  afterEach(() => {
    if (originalDocument === undefined) {
      Reflect.deleteProperty(globalThis, 'document');
    } else {
      globalThis.document = originalDocument;
    }
    vi.clearAllMocks();
  });

  it('safely returns no-op hooks during SSR when document is undefined', () => {
    Reflect.deleteProperty(globalThis, 'document');
    const fakeNode = {} as HTMLElement;
    const onInstance = vi.fn();

    const tableHook = pallattuTable(fakeNode, { rows: [], onInstance });
    const chartHook = pallattuChart(fakeNode, { type: 'bar', xField: 'x', yField: 'y', data: [], onInstance });
    const ingestHook = pallattuIngest(fakeNode, {
      schema: { fields: [{ key: 'id', type: 'string', required: true }] },
      onInstance,
    });
    const exportHook = pallattuExport(fakeNode, { onInstance });
    const scheduleHook = pallattuSchedule(fakeNode, { resources: [], tasks: [], onInstance });
    const deckHook = pallattuDeck(fakeNode, { mode: 'view', onInstance });

    for (const hook of [tableHook, chartHook, ingestHook, exportHook, scheduleHook, deckHook]) {
      expect(hook).toEqual({});
    }
    expect(onInstance).not.toHaveBeenCalled();
  });

  it('mounts, updates, and destroys Table, Chart, Ingest, and Export actions with live onInstance callbacks', () => {
    globalThis.document = {} as Document;
    const node = {} as HTMLElement;

    const onTable = vi.fn();
    const tAction = pallattuTable(node, { rows: [{ id: '1' }], onInstance: onTable });
    expect(onTable).toHaveBeenCalledTimes(1);
    expect(onTable.mock.calls[0]?.[0]).not.toBeNull();
    tAction.update?.({ rows: [{ id: '2' }], onInstance: onTable });
    expect(mockSpies.tableUpdate).toHaveBeenCalledWith({ rows: [{ id: '2' }] });
    tAction.destroy?.();
    expect(mockSpies.tableDestroy).toHaveBeenCalledTimes(1);
    expect(onTable).toHaveBeenLastCalledWith(null);

    const onChart = vi.fn();
    const cAction = pallattuChart(node, { type: 'bar', xField: 'a', yField: 'b', data: [], onInstance: onChart });
    expect(onChart).toHaveBeenCalledTimes(1);
    cAction.update?.({ type: 'line', xField: 'a', yField: 'b', data: [] });
    expect(mockSpies.chartUpdate).toHaveBeenCalledTimes(1);
    cAction.destroy?.();
    expect(mockSpies.chartDestroy).toHaveBeenCalledTimes(1);
    expect(onChart).toHaveBeenLastCalledWith(null);

    const onIngest = vi.fn();
    const iAction = pallattuIngest(node, {
      schema: { fields: [{ key: 'id', type: 'string', required: true }] },
      onInstance: onIngest,
    });
    iAction.update?.({ schema: { fields: [{ key: 'id', type: 'string', required: false }] } });
    expect(mockSpies.ingestUpdate).toHaveBeenCalledTimes(1);
    iAction.destroy?.();
    expect(mockSpies.ingestDestroy).toHaveBeenCalledTimes(1);

    const onExport = vi.fn();
    const eAction = pallattuExport(node, { defaultFormat: 'pdf', onInstance: onExport });
    eAction.update?.({ defaultFormat: 'pptx' });
    expect(mockSpies.exportUpdate).toHaveBeenCalledWith({ defaultFormat: 'pptx' });
    eAction.destroy?.();
    expect(mockSpies.exportDestroy).toHaveBeenCalledTimes(1);

    const onSchedule = vi.fn();
    const sAction = pallattuSchedule(node, { resources: [{ id: 'r1', label: 'A' }], tasks: [], onInstance: onSchedule });
    sAction.update?.({ resources: [{ id: 'r1', label: 'B' }], tasks: [] });
    expect(mockSpies.scheduleUpdate).toHaveBeenCalledTimes(1);
    sAction.destroy?.();
    expect(mockSpies.scheduleDestroy).toHaveBeenCalledTimes(1);
    expect(onSchedule).toHaveBeenLastCalledWith(null);
  });

  it('mounts PallattuDeck, forwards live event handlers, and applies reactive Studio updates', () => {
    globalThis.document = {} as Document;
    const node = {} as HTMLElement;
    const onModeA = vi.fn();
    const onModeB = vi.fn();
    const onDeck = vi.fn();

    const dAction = pallattuDeck(node, {
      mode: 'view',
      theme: 'light',
      density: 'comfortable',
      showToolbar: true,
      onModeChange: onModeA,
      onInstance: onDeck,
    });

    expect(mockSpies.deckMount).toHaveBeenCalledWith(node);
    expect(onDeck).toHaveBeenCalledTimes(1);

    mockSpies.deckHandlers.get('modeChange')?.({ mode: 'edit' });
    expect(onModeA).toHaveBeenCalledWith('edit');

    dAction.update?.({
      mode: 'edit',
      theme: 'dark',
      density: 'compact',
      showToolbar: false,
      datasets: [{ id: 'orders', rows: [{ id: '1' }] }],
      onModeChange: onModeB,
    });

    expect(mockSpies.deckSetMode).toHaveBeenCalledWith('edit');
    expect(mockSpies.deckSetTheme).toHaveBeenCalledWith('dark');
    expect(mockSpies.deckSetDensity).toHaveBeenCalledWith('compact');
    expect(mockSpies.deckSetShowToolbar).toHaveBeenCalledWith(false);
    expect(mockSpies.deckRegisterDataset).toHaveBeenCalledWith({ id: 'orders', rows: [{ id: '1' }] });

    mockSpies.deckHandlers.get('modeChange')?.({ mode: 'view' });
    expect(onModeB).toHaveBeenCalledWith('view');

    dAction.destroy?.();
    expect(mockSpies.deckDestroy).toHaveBeenCalledTimes(1);
    expect(onDeck).toHaveBeenLastCalledWith(null);
  });
});
