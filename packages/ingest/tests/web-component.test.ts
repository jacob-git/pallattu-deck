import { afterEach, describe, expect, it, vi } from 'vitest';

const wizardInstances: Array<{
  container: unknown;
  options: Record<string, unknown>;
  update: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  getSnapshot: ReturnType<typeof vi.fn>;
  restoreSnapshot: ReturnType<typeof vi.fn>;
}> = [];

vi.mock('../src/wizard.js', () => ({
  PallattuIngest: class MockPallattuIngest {
    container: unknown;
    options: Record<string, unknown>;
    update = vi.fn((next: Record<string, unknown>) => {
      this.options = { ...this.options, ...next };
    });
    destroy = vi.fn();
    getSnapshot = vi.fn(() => ({
      step: 'review',
      fileName: 'orders.csv',
      sheetNames: [],
      headerRowIndex: 0,
      table: null,
      mapping: null,
      validation: null,
      showErrorsOnly: true,
      commitResult: null,
    }));
    restoreSnapshot = vi.fn();

    constructor(container: unknown, options: Record<string, unknown>) {
      this.container = container;
      this.options = options;
      wizardInstances.push(this);
    }
  },
}));

import { PallattuIngestElement, registerPallattuIngestElement } from '../src/web-component.js';
import { defaultIngestMessages } from '../src/ui-types.js';

function makeHostElement(
  attrs: Record<string, string> = {},
  scriptJson?: string
): {
  el: PallattuIngestElement;
  dispatched: Array<{ type: string; detail: unknown }>;
  removedScript: boolean;
} {
  const attrMap = new Map<string, string>(Object.entries(attrs));
  const dispatched: Array<{ type: string; detail: unknown }> = [];
  let removedScript = false;
  const dataset: Record<string, string> = {};
  const styleProps = new Map<string, string>();

  const el = new PallattuIngestElement();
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

  return {
    el,
    dispatched,
    get removedScript() {
      return removedScript;
    },
  };
}

describe('PallattuIngestElement (<pallattu-ingest>)', () => {
  afterEach(() => {
    wizardInstances.length = 0;
    vi.restoreAllMocks();
  });

  it('is SSR-safe when customElements and document are undefined', () => {
    expect(() => registerPallattuIngestElement()).not.toThrow();
    const el = new PallattuIngestElement();
    expect(el.ingest).toBeNull();
    expect(el.schema).toBeUndefined();
    expect(defaultIngestMessages.chooseFile).toBe('Choose file');
  });

  it('parses declarative <script type="application/json">, emits custom events, and preserves snapshot across reconnect', () => {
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
        schema: { fields: [{ key: 'orderId', type: 'string', required: true }] },
        batchSize: 50,
      });
      const harness = makeHostElement({ theme: 'dark', dir: 'rtl', 'batch-size': '100' }, json);
      const { el, dispatched } = harness;

      el.connectedCallback();
      expect(harness.removedScript).toBe(true);
      expect(wizardInstances).toHaveLength(1);

      const first = wizardInstances[0]!;
      expect(first.options.theme).toBe('dark');
      expect(first.options.dir).toBe('rtl');
      expect(first.options.batchSize).toBe(100);

      (first.options.onStepChange as (step: string) => void)('map');
      expect(dispatched.some((e) => e.type === 'pi-step-change')).toBe(true);

      el.disconnectedCallback();
      expect(first.destroy).toHaveBeenCalledTimes(1);

      el.connectedCallback();
      expect(wizardInstances).toHaveLength(2);
      const second = wizardInstances[1]!;
      expect(second.restoreSnapshot).toHaveBeenCalledWith(
        expect.objectContaining({ step: 'review', fileName: 'orders.csv' })
      );
    } finally {
      if (typeof origCustomEvent === 'undefined') {
        delete (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent;
      }
    }
  });
});
