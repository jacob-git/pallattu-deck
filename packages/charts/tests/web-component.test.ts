import { afterEach, describe, expect, it, vi } from 'vitest';

const chartInstances: Array<{
  container: unknown;
  options: Record<string, unknown>;
  update: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  setState: ReturnType<typeof vi.fn>;
  getState: ReturnType<typeof vi.fn>;
}> = [];

vi.mock('../src/chart.js', () => ({
  PallattuChart: class MockPallattuChart {
    container: unknown;
    options: Record<string, unknown>;
    update = vi.fn((next: Record<string, unknown>) => {
      this.options = next;
    });
    destroy = vi.fn();
    setState = vi.fn();
    getState = vi.fn(() => ({
      viewport: { startIndex: 0, endIndex: 1 },
      hiddenSeries: ['forecast'],
      selectedCategory: 'Q2',
    }));

    constructor(container: unknown, options: Record<string, unknown>) {
      this.container = container;
      this.options = options;
      chartInstances.push(this);
    }
  },
}));

import { PallattuChartElement, registerPallattuChartElement } from '../src/web-component.js';

function makeHostElement(
  attrs: Record<string, string> = {},
  scriptJson?: string
): {
  el: PallattuChartElement;
  dispatched: Array<{ type: string; detail: unknown }>;
  removedScript: boolean;
} {
  const attrMap = new Map<string, string>(Object.entries(attrs));
  const dispatched: Array<{ type: string; detail: unknown }> = [];
  let removedScript = false;
  const dataset: Record<string, string> = {};
  const styleProps = new Map<string, string>();

  const el = new PallattuChartElement();
  Object.assign(el, {
    dataset,
    style: {
      display: '',
      setProperty: (k: string, v: string) => styleProps.set(k, v),
      removeProperty: (k: string) => styleProps.delete(k),
    },
    getAttribute: (name: string) => attrMap.get(name) ?? null,
    querySelector: (selector: string) => {
      if (selector === 'script[type="application/json"]' && scriptJson !== undefined) {
        return {
          textContent: scriptJson,
          remove: () => {
            removedScript = true;
          },
        };
      }
      return null;
    },
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      dispatched.push({ type: ev.type, detail: ev.detail });
      return true;
    },
  });

  return { el, dispatched, get removedScript() { return removedScript; } };
}

describe('PallattuChartElement (<pallattu-chart>)', () => {
  afterEach(() => {
    chartInstances.length = 0;
    vi.restoreAllMocks();
  });

  it('is SSR-safe when customElements and document are undefined', () => {
    expect(() => registerPallattuChartElement()).not.toThrow();
    const el = new PallattuChartElement();
    expect(el.chart).toBeNull();
    expect(el.data).toEqual([]);
  });

  it('parses declarative <script type="application/json">, emits custom events, updates attributes/props, and preserves state on reconnect', () => {
    const origCustomEvent = globalThis.CustomEvent;
    if (typeof origCustomEvent === 'undefined') {
      (globalThis as unknown as { CustomEvent: unknown }).CustomEvent = class {
        type: string;
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      };
    }

    try {
      const json = JSON.stringify({
        data: [
          { quarter: 'Q1', actual: 100, forecast: 90 },
          { quarter: 'Q2', actual: 140, forecast: 120 },
        ],
        series: [
          { key: 'actual', label: 'Actual' },
          { key: 'forecast', label: 'Forecast' },
        ],
      });
      const harness = makeHostElement(
        { type: 'bar', 'x-field': 'quarter', theme: 'dark', 'show-legend': 'true' },
        json
      );
      const { el, dispatched } = harness;

      el.connectedCallback();
      expect(harness.removedScript).toBe(true);
      expect(chartInstances).toHaveLength(1);
      const first = chartInstances[0]!;
      expect(first.options.type).toBe('bar');
      expect(first.options.xField).toBe('quarter');
      expect(first.options.showLegend).toBe(true);
      expect((el as unknown as { dataset: Record<string, string> }).dataset.theme).toBe('dark');

      // Custom event dispatch from wrapped callbacks
      (first.options.onSelect as (ev: unknown) => void)({ field: 'quarter', value: 'Q2' });
      (first.options.onStateChange as (s: unknown) => void)({ hiddenSeries: ['forecast'] });
      expect(dispatched.map((e) => e.type)).toEqual(['pc-select', 'pc-state-change']);

      // Live attribute & property updates
      el.attributeChangedCallback('type', 'bar', 'line');
      expect(first.update).toHaveBeenCalledTimes(1);
      expect(first.options.type).toBe('line');

      el.data = [{ quarter: 'Q3', actual: 180, forecast: 160 }];
      expect(first.update).toHaveBeenCalledTimes(2);
      expect(first.options.data).toEqual([{ quarter: 'Q3', actual: 180, forecast: 160 }]);

      // Disconnect & reconnect preserves state snapshot
      el.disconnectedCallback();
      expect(first.destroy).toHaveBeenCalledTimes(1);
      expect(el.chart).toBeNull();

      el.connectedCallback();
      expect(chartInstances).toHaveLength(2);
      const second = chartInstances[1]!;
      expect(second.options.initialState).toEqual({
        viewport: { startIndex: 0, endIndex: 1 },
        hiddenSeries: ['forecast'],
        selectedCategory: 'Q2',
      });
    } finally {
      if (typeof origCustomEvent === 'undefined') {
        delete (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent;
      }
    }
  });
});
