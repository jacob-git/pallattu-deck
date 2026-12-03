import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/core/config.js';
import { DeckStore } from '../src/core/store.js';

describe('DeckStore', () => {
  it('adds, updates, removes widgets, and supports undo/redo', () => {
    const store = new DeckStore(createDefaultConfig({ id: 'test' }), 'edit');

    expect(store.canUndo).toBe(false);
    expect(store.canRedo).toBe(false);

    store.addWidget({
      id: 'w1',
      type: 'text',
      title: 'Initial',
      position: { x: 0, y: 0, w: 4, h: 2 },
      options: { content: 'A' },
    });

    expect(store.getConfig().widgets).toHaveLength(1);
    expect(store.canUndo).toBe(true);

    store.updateWidget('w1', { title: 'Renamed', options: { content: 'B' } });
    expect(store.getConfig().widgets[0]?.title).toBe('Renamed');
    expect(store.getConfig().widgets[0]?.options?.content).toBe('B');

    expect(store.undo()).toBe(true);
    expect(store.getConfig().widgets[0]?.title).toBe('Initial');
    expect(store.canRedo).toBe(true);

    expect(store.redo()).toBe(true);
    expect(store.getConfig().widgets[0]?.title).toBe('Renamed');

    expect(store.removeWidget('w1')).toBe(true);
    expect(store.getConfig().widgets).toHaveLength(0);

    expect(store.undo()).toBe(true);
    expect(store.getConfig().widgets).toHaveLength(1);
  });

  it('clears selectedWidgetId when switching to view mode', () => {
    const store = new DeckStore(createDefaultConfig({ id: 'test' }), 'edit');
    store.selectWidget('w1');
    expect(store.getSelectedWidgetId()).toBe('w1');

    store.setMode('view');
    expect(store.getSelectedWidgetId()).toBeNull();
  });

  it('throws when adding a duplicate widget id', () => {
    const store = new DeckStore(createDefaultConfig({ id: 'test' }));
    const widget = {
      id: 'w1',
      type: 'text',
      title: 'A',
      position: { x: 0, y: 0, w: 4, h: 2 },
    };
    store.addWidget(widget);
    expect(() => store.addWidget(widget)).toThrow(/already exists/);
  });
});
