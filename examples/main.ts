import { PallattuDeck, createDefaultConfig } from '../src/index.js';

const initialConfig = createDefaultConfig({
  id: 'demo-overview',
  title: 'Executive Overview',
  widgets: [
    {
      id: 'w-welcome',
      type: 'text',
      title: 'About Pallattu Deck',
      position: { x: 0, y: 0, w: 6, h: 2 },
      options: {
        content:
          'Dependency-free TypeScript dashboard toolkit built on native browser APIs. Click "Edit Dashboard" to toggle edit mode, remove widgets, or test undo/redo.',
      },
    },
    {
      id: 'w-roadmap',
      type: 'text',
      title: 'Upcoming Modules',
      position: { x: 6, y: 0, w: 6, h: 2 },
      options: {
        content:
          'Phase 2 adds the in-memory data engine (filters, grouping, aggregations). Phase 3 adds pointer-based drag-and-drop and resizing. Phase 4 adds native SVG charts and virtualized data tables.',
      },
    },
  ],
});

const previewEl = document.getElementById('config-preview')!;

const deck = new PallattuDeck({
  config: initialConfig,
  mode: 'view',
  onSave(config) {
    localStorage.setItem('pallattu-deck-demo', JSON.stringify(config));
    syncPreview();
  },
});

function syncPreview(): void {
  previewEl.textContent = deck.exportConfigJSON(true);
}

deck.on('change', syncPreview);
deck.mount('#deck-mount');
syncPreview();

let noteCounter = 1;

document.getElementById('btn-add-note')?.addEventListener('click', () => {
  const id = `w-note-${noteCounter++}`;
  const current = deck.exportConfig();
  const nextY = current.widgets.reduce(
    (max, w) => Math.max(max, w.position.y + w.position.h),
    0
  );
  deck.addWidget({
    id,
    type: 'text',
    title: `Note #${noteCounter - 1}`,
    position: { x: 0, y: nextY, w: 4, h: 2 },
    options: {
      content: 'Custom note added via PallattuDeck.addWidget().',
    },
  });
});

document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
  const currentTheme = deck.exportConfig().theme ?? 'light';
  deck.setTheme(currentTheme === 'light' ? 'dark' : 'light');
});
