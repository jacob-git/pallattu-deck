import { StrictMode, createElement, createRef, type ElementType } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { PallattuChartView, PallattuDeckView, PallattuTableView } from '@pallattu/react';

export function checkRefReplacement() {
  const results = [];
  const components: Array<[ElementType, Record<string, unknown>]> = [
    [PallattuTableView, { rows: [{ id: '1', value: 10 }] }],
    [PallattuChartView, { type: 'bar', xField: 'x', yField: 'y', data: [{ x: 'A', y: 10 }] }],
    [PallattuDeckView, {}],
  ];
  for (const [Component, props] of components) {
    for (const kind of ['object', 'callback', 'cleanup']) {
      const host = document.createElement('div');
      host.style.cssText = 'width:600px;height:300px';
      document.body.appendChild(host);
      const root = createRoot(host);
      const old = createRef<unknown>();
      const next = createRef<unknown>();
      const callbacks: string[] = [];
      const makeRef = (target: typeof old, label: string) => {
        if (kind === 'object') return target;
        return (instance: unknown) => {
          target.current = instance;
          callbacks.push(`${label}:${instance ? 'attach' : 'detach'}`);
          if (kind === 'cleanup' && instance) {
            return () => {
              target.current = null;
              callbacks.push(`${label}:cleanup`);
            };
          }
        };
      };
      const oldRef = makeRef(old, 'old');
      const newRef = makeRef(next, 'new');
      const render = (ref: typeof oldRef) => flushSync(() => root.render(
        createElement(StrictMode, null, createElement(Component, { ...props, ref }))
      ));
      render(oldRef);
      const instance = old.current;
      render(newRef);
      const oldCleared = old.current === null;
      const sameInstance = next.current === instance && instance !== null;
      const assignments = callbacks.length;
      render(newRef);
      const stableRefNotReattached = callbacks.length === assignments;
      flushSync(() => root.unmount());
      results.push({ initialPresent: instance !== null, kind, oldCleared, sameInstance, stableRefNotReattached,
        bothCleared: old.current === null && next.current === null });
      host.remove();
    }
  }
  return results;
}
