import { afterEach, describe, expect, it, vi } from 'vitest';

const tableInstances: Array<{
  container: unknown;
  options: Record<string, unknown>;
  update: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  setState: ReturnType<typeof vi.fn>;
  getState: ReturnType<typeof vi.fn>;
}> = [];

vi.mock('../src/table.js', () => ({
  PallattuTable: class MockPallattuTable {
    container: unknown;
    options: Record<string, unknown>;
    update = vi.fn((next: Record<string, unknown>) => {
      this.options = next;
    });
    destroy = vi.fn();
    setState = vi.fn();
    getState = vi.fn(() => ({
      searchQuery: 'North',
      sorts: [{ key: 'revenue', direction: 'desc' }],
      selectedRowKeys: ['R-1'],
    }));

    constructor(container: unknown, options: Record<string, unknown>) {
      this.container = container;
      this.options = options;
      tableInstances.push(this);
    }
  },
}));

import { PallattuTableElement, registerPallattuTableElement } from '../src/web-component.js';

function makeHostElement(
  attrs: Record<string, string> = {},
  scriptJson?: string
): {
  el: PallattuTableElement;
  dispatched: Array<{ type: string; detail: unknown }>;
  removedScript: boolean;
} {
  const attrMap = new Map<string, string>(Object.entries(attrs));
  const dispatched: Array<{ type: string; detail: unknown }> = [];
  let removedScript = false;
  const dataset: Record<string, string> = {};
  const styleProps = new Map<string, string>();

  const el = new PallattuTableElement();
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

describe('PallattuTableElement (<pallattu-table>)', () => {
  afterEach(() => {
    tableInstances.length = 0;
    vi.restoreAllMocks();
  });

  it('is SSR-safe when customElements and document are undefined', () => {
    expect(() => registerPallattuTableElement()).not.toThrow();
    const el = new PallattuTableElement();
    expect(el.table).toBeNull();
    expect(el.rows).toEqual([]);
  });

  it('parses declarative <script type="application/json">, emits custom events, and preserves state on reconnect', () => {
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
        rows: [{ id: 'R-1', revenue: 420 }],
        columns: [{ key: 'id', label: 'ID' }],
      });
      const harness = makeHostElement(
        { theme: 'dark', searchable: 'true', selectable: 'true' },
        json
      );
      const { el, dispatched } = harness;

      el.connectedCallback();
      expect(harness.removedScript).toBe(true);
      expect(tableInstances).toHaveLength(1);
      const first = tableInstances[0]!;
      expect(first.options.rows).toEqual([{ id: 'R-1', revenue: 420 }]);
      expect(first.options.searchable).toBe(true);
      expect(first.options.selectable).toBe(true);
      expect((el as unknown as { dataset: Record<string, string> }).dataset.theme).toBe('dark');

      // Custom event dispatch from wrapped callbacks
      (first.options.onStateChange as (s: unknown) => void)({ searchQuery: 'North' });
      (first.options.onSelectionChange as (r: unknown[]) => void)([{ id: 'R-1' }]);
      expect(dispatched.map((e) => e.type)).toEqual(['pt-state-change', 'pt-selection-change']);

      // Live property & attribute updates
      el.rows = [{ id: 'R-2', revenue: 900 }];
      expect(first.update).toHaveBeenCalledTimes(1);
      el.attributeChangedCallback('theme', 'dark', 'light');
      expect((el as unknown as { dataset: Record<string, string> }).dataset.theme).toBe('light');

      // Disconnect & reconnect preserves state snapshot
      el.disconnectedCallback();
      expect(first.destroy).toHaveBeenCalledTimes(1);
      expect(el.table).toBeNull();

      el.connectedCallback();
      expect(tableInstances).toHaveLength(2);
      const second = tableInstances[1]!;
      expect(second.options.initialState).toEqual({
        searchQuery: 'North',
        sorts: [{ key: 'revenue', direction: 'desc' }],
        selectedRowKeys: ['R-1'],
      });
    } finally {
      if (typeof origCustomEvent === 'undefined') {
        delete (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent;
      }
    }
  });
});
