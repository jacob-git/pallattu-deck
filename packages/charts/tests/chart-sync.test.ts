import { describe, expect, it, vi } from 'vitest';
import {
  appendOrUpdateAnnotation,
  createAnnotationFromPlotClick,
  createChartSync,
  removeAnnotationById,
  resolveInteractiveAnnotationConfig,
  type ChartHoverEvent,
  type ChartRangeSelection,
  type ChartSyncTarget,
  type ChartViewport,
} from '../src/index.js';

function createMockSyncChart() {
  const hoverListeners = new Set<(ev: ChartHoverEvent | null) => void>();
  const viewportListeners = new Set<(vp: ChartViewport) => void>();
  const rangeListeners = new Set<(sel: ChartRangeSelection | null) => void>();

  const setExternalCrosshair = vi.fn();
  const setViewport = vi.fn((vp: ChartViewport) => {
    for (const cb of viewportListeners) cb(vp);
  });

  const target: ChartSyncTarget = {
    setExternalCrosshair,
    subscribeHover(listener) {
      hoverListeners.add(listener);
      return () => hoverListeners.delete(listener);
    },
    setViewport,
    subscribeViewport(listener) {
      viewportListeners.add(listener);
      return () => viewportListeners.delete(listener);
    },
    subscribeRange(listener) {
      rangeListeners.add(listener);
      return () => rangeListeners.delete(listener);
    },
  };

  return {
    target,
    setExternalCrosshair,
    setViewport,
    emitHover(ev: ChartHoverEvent | null) {
      for (const cb of hoverListeners) cb(ev);
    },
    emitViewport(vp: ChartViewport) {
      for (const cb of viewportListeners) cb(vp);
    },
    emitRange(sel: ChartRangeSelection | null) {
      for (const cb of rangeListeners) cb(sel);
    },
  };
}

describe('createChartSync', () => {
  it('broadcasts hover events across sibling charts without echoing back to source', () => {
    const sync = createChartSync();
    const a = createMockSyncChart();
    const b = createMockSyncChart();
    const c = createMockSyncChart();

    sync.attach(a.target, 'chart-a');
    sync.attach(b.target, 'chart-b');
    sync.attach(c.target, 'chart-c');

    const hoverEv: ChartHoverEvent = { xValue: '2026-03', index: 2, fraction: 0.4 };
    a.emitHover(hoverEv);

    expect(a.setExternalCrosshair).not.toHaveBeenCalled();
    expect(b.setExternalCrosshair).toHaveBeenCalledWith(hoverEv);
    expect(c.setExternalCrosshair).toHaveBeenCalledWith(hoverEv);

    a.emitHover(null);
    expect(b.setExternalCrosshair).toHaveBeenLastCalledWith(null);
    expect(c.setExternalCrosshair).toHaveBeenLastCalledWith(null);
  });

  it('suppresses viewport echo loops across synced charts', () => {
    const sync = createChartSync({ syncHover: true, syncViewport: true });
    const a = createMockSyncChart();
    const b = createMockSyncChart();

    sync.attach(a.target, 'a');
    sync.attach(b.target, 'b');

    a.emitViewport({ start: 0.25, end: 0.75 });

    expect(a.setViewport).not.toHaveBeenCalled();
    expect(b.setViewport).toHaveBeenCalledTimes(1);
    expect(b.setViewport).toHaveBeenCalledWith({ start: 0.25, end: 0.75 });
  });

  it('syncs brush selection when syncBrush is enabled and stops after detach/destroy', () => {
    const sync = createChartSync({ syncBrush: true });
    const a = createMockSyncChart();
    const b = createMockSyncChart();

    const detachA = sync.attach(a.target, 'a');
    sync.attach(b.target, 'b');
    expect(sync.getMemberIds()).toEqual(['a', 'b']);

    a.emitRange({ start: 'Feb', end: 'Apr', startIndex: 1, endIndex: 3, data: [] });
    expect(b.setExternalCrosshair).toHaveBeenCalledWith({
      xValue: 'Feb',
      index: 1,
      fraction: 0.5,
    });

    detachA();
    expect(sync.getMemberIds()).toEqual(['b']);

    a.emitHover({ xValue: 'May', index: 4, fraction: 0.8 });
    expect(b.setExternalCrosshair).toHaveBeenCalledTimes(1);

    sync.destroy();
    expect(sync.getMemberIds()).toEqual([]);
    b.emitHover({ xValue: 'Jun', index: 5, fraction: 1 });
  });
});

describe('interactive annotations helpers', () => {
  it('resolves modifier defaults based on onSelect presence', () => {
    expect(resolveInteractiveAnnotationConfig(false, false).enabled).toBe(false);
    expect(resolveInteractiveAnnotationConfig(true, false)).toMatchObject({
      enabled: true,
      mode: 'line',
      axis: 'x',
      requireModifier: false,
    });
    expect(resolveInteractiveAnnotationConfig(true, true).requireModifier).toBe(true);
    expect(
      resolveInteractiveAnnotationConfig(
        { mode: 'point', axis: 'y', color: '#dc2626', requireModifier: false },
        true
      )
    ).toMatchObject({
      enabled: true,
      mode: 'point',
      axis: 'y',
      color: '#dc2626',
      requireModifier: false,
    });
  });

  it('creates, updates, and removes deterministic annotations', () => {
    const cfg = resolveInteractiveAnnotationConfig({ mode: 'point', color: '#0ea5e9' });
    const first = createAnnotationFromPlotClick({
      config: cfg,
      xValue: '2026-03',
      yValue: 142.346,
      existing: [],
    });
    expect(first).toEqual({
      id: 'ann-1',
      type: 'point',
      axis: 'y',
      value: '2026-03',
      yValue: 142.35,
      label: '2026-03: 142.35',
      color: '#0ea5e9',
    });

    let list = appendOrUpdateAnnotation([], first);
    const second = createAnnotationFromPlotClick({
      config: resolveInteractiveAnnotationConfig({ axis: 'y', color: '#16a34a' }),
      xValue: '2026-04',
      yValue: 99.123,
      existing: list,
    });
    expect(second.id).toBe('ann-2');
    expect(second.axis).toBe('y');
    expect(second.value).toBe(99.12);

    list = appendOrUpdateAnnotation(list, second);
    expect(list).toHaveLength(2);

    list = removeAnnotationById(list, 'ann-1');
    expect(list.map((a) => a.id)).toEqual(['ann-2']);
  });
});
