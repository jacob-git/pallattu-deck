import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultConfig } from '../src/core/config.js';
import { PallattuDeck } from '../src/core/deck.js';
import { PallattuDeckElement } from '../src/web-component.js';

function createElement(attrs: Record<string, string> = {}): PallattuDeckElement {
  const el = new PallattuDeckElement();
  const attrMap = new Map<string, string>(Object.entries(attrs));
  Object.assign(el, {
    getAttribute: (name: string) => attrMap.get(name) ?? null,
    dispatchEvent: () => true,
  });
  return el;
}

describe('PallattuDeckElement reconnection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves dashboard edits, theme, and mode across disconnect and reconnect', () => {
    const mountSpy = vi.spyOn(PallattuDeck.prototype, 'mount').mockImplementation(function (
      this: PallattuDeck
    ) {
      return this;
    });
    const destroySpy = vi.spyOn(PallattuDeck.prototype, 'destroy').mockImplementation(() => {});

    const el = createElement({ mode: 'view', theme: 'light' });
    el.config = createDefaultConfig({
      id: 'wc-reconnect',
      title: 'Initial Title',
      theme: 'light',
      widgets: [
        {
          id: 'w1',
          type: 'text',
          title: 'Original Widget',
          position: { x: 0, y: 0, w: 4, h: 2 },
          options: { content: 'hello' },
        },
      ],
    });

    el.connectedCallback();
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(el.deck).not.toBeNull();

    // Perform user edits while connected.
    el.deck!.setMode('edit');
    el.deck!.setTheme('dark');
    el.deck!.updateWidget('w1', { title: 'Edited Widget' });
    el.deck!.addWidget({
      id: 'w2',
      type: 'text',
      title: 'Added Widget',
      position: { x: 4, y: 0, w: 4, h: 2 },
      options: { content: 'world' },
    });

    // Detach and reattach the custom element.
    el.disconnectedCallback();
    expect(destroySpy).toHaveBeenCalledTimes(1);
    expect(el.deck).toBeNull();

    el.connectedCallback();
    expect(mountSpy).toHaveBeenCalledTimes(2);
    expect(el.deck).not.toBeNull();

    const restored = el.deck!.exportConfig();
    expect(restored.theme).toBe('dark');
    expect(el.deck!.getMode()).toBe('edit');
    expect(restored.widgets.map((w) => ({ id: w.id, title: w.title }))).toEqual([
      { id: 'w1', title: 'Edited Widget' },
      { id: 'w2', title: 'Added Widget' },
    ]);
  });

  it('supports live mode, theme, and show-toolbar updates plus attribute removal defaults', () => {
    vi.spyOn(PallattuDeck.prototype, 'mount').mockImplementation(function (this: PallattuDeck) {
      return this;
    });
    vi.spyOn(PallattuDeck.prototype, 'destroy').mockImplementation(() => {});

    const el = createElement({ mode: 'view', theme: 'light', 'show-toolbar': 'true' });
    el.config = createDefaultConfig({ id: 'wc-attrs', title: 'Attrs' });
    el.connectedCallback();

    expect(el.deck!.getMode()).toBe('view');
    expect(el.deck!.exportConfig().theme).toBe('light');
    expect(el.deck!.getShowToolbar()).toBe(true);

    // Live updates
    el.attributeChangedCallback('mode', 'view', 'edit');
    el.attributeChangedCallback('theme', 'light', 'dark');
    el.attributeChangedCallback('show-toolbar', 'true', 'false');
    expect(el.deck!.getMode()).toBe('edit');
    expect(el.deck!.exportConfig().theme).toBe('dark');
    expect(el.deck!.getShowToolbar()).toBe(false);

    // Attribute removals reset to defaults
    el.attributeChangedCallback('mode', 'edit', null);
    el.attributeChangedCallback('theme', 'dark', null);
    el.attributeChangedCallback('show-toolbar', 'false', null);
    expect(el.deck!.getMode()).toBe('view');
    expect(el.deck!.exportConfig().theme).toBe('light');
    expect(el.deck!.getShowToolbar()).toBe(true);
  });
});
