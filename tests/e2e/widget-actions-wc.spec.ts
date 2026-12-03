import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('widget convenience actions (duplicate, expand, inline rename, async refresh) and Web Component JSON slot', async ({
  page,
}) => {
  await page.goto(DEV_BASE);
  await page.waitForSelector('.pd-root');

  const result = await page.evaluate(async () => {
    const { PallattuDeck, createDefaultConfig, registerPallattuDeckElement } = await import(
      '/packages/deck/src/index.ts'
    );

    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;width:900px;background:#fff;z-index:9999;';
    document.body.appendChild(host);

    let asyncCallCount = 0;
    const deckEl = document.createElement('div');
    host.appendChild(deckEl);

    const cfg = createDefaultConfig({
      title: 'Actions Test',
      widgets: [
        {
          id: 'w1',
          type: 'kpi',
          title: 'Live ARR',
          datasetId: 'remote_sales',
          position: { x: 0, y: 0, w: 4, h: 3 },
          query: {
            datasetId: 'remote_sales',
            aggregations: [{ field: 'amount', op: 'sum', as: 'total' }],
          },
          options: { yField: 'total', kpiLabel: 'ARR' },
        },
      ],
    });

    const deck = new PallattuDeck({
      config: cfg,
      mode: 'edit',
      asyncSources: [
        {
          id: 'remote_sales',
          cacheTtlMs: 60_000,
          query: async () => {
            asyncCallCount += 1;
            return {
              rows: [{ total: asyncCallCount * 1000 }],
              totalRows: 1,
            };
          },
        },
      ],
    }).mount(deckEl);

    await new Promise((r) => setTimeout(r, 40));
    const initialAsyncCalls = asyncCallCount;

    // 1. Manual async refresh clears TTL cache and re-fetches
    const refreshBtn = deckEl.querySelector<HTMLButtonElement>('.pd-widget-refresh');
    const refreshVisible = refreshBtn ? refreshBtn.style.display !== 'none' : false;
    refreshBtn?.click();
    await new Promise((r) => setTimeout(r, 40));
    const afterRefreshCalls = asyncCallCount;

    // 2. Duplicate widget via header button + undo
    deckEl.querySelector<HTMLButtonElement>('.pd-widget-duplicate')?.click();
    const countAfterDuplicate = deck.exportConfig().widgets.length;
    const dupTitle = deck.exportConfig().widgets[1]?.title ?? '';
    deck.undo();
    const countAfterUndo = deck.exportConfig().widgets.length;

    // 3. Expand fullscreen + Escape closes
    const expandBtn = deckEl.querySelector<HTMLButtonElement>('.pd-widget-expand')!;
    expandBtn.click();
    const expandedTrue = deckEl
      .querySelector('.pd-widget')
      ?.classList.contains('pd-widget-expanded');
    deckEl
      .querySelector('.pd-root')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const expandedAfterEsc = deckEl
      .querySelector('.pd-widget')
      ?.classList.contains('pd-widget-expanded');

    // 4. Inline title editing via double-click
    const titleEl = deckEl.querySelector<HTMLElement>('.pd-widget-title')!;
    titleEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const titleInput = deckEl.querySelector<HTMLInputElement>('.pd-widget-title-input')!;
    titleInput.value = 'Renamed ARR';
    titleInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const renamedTitle = deck.exportConfig().widgets[0]?.title ?? '';

    deck.destroy();

    // 5. Web Component declarative <script type="application/json"> slot + live density attr
    registerPallattuDeckElement();
    const wcWrap = document.createElement('div');
    wcWrap.innerHTML = `
      <pallattu-deck mode="view" density="compact">
        <script type="application/json">
          ${JSON.stringify(createDefaultConfig({ id: 'slot-deck', title: 'Slot Loaded Title' }))}
        </script>
      </pallattu-deck>
    `;
    host.appendChild(wcWrap);
    const wcEl = wcWrap.querySelector<HTMLElement>('pallattu-deck')!;
    const wcTitle = wcEl.querySelector('.pd-toolbar-title')?.textContent ?? '';
    const wcCompactDensity = wcEl.querySelector('.pd-root')?.getAttribute('data-density');
    wcEl.setAttribute('density', 'spacious');
    const wcSpaciousDensity = wcEl.querySelector('.pd-root')?.getAttribute('data-density');

    wcWrap.remove();
    host.remove();

    return {
      initialAsyncCalls,
      refreshVisible,
      afterRefreshCalls,
      countAfterDuplicate,
      dupTitle,
      countAfterUndo,
      expandedTrue,
      expandedAfterEsc,
      renamedTitle,
      wcTitle,
      wcCompactDensity,
      wcSpaciousDensity,
    };
  });

  expect(result.initialAsyncCalls).toBe(1);
  expect(result.refreshVisible).toBe(true);
  expect(result.afterRefreshCalls).toBe(2);
  expect(result.countAfterDuplicate).toBe(2);
  expect(result.dupTitle).toBe('Live ARR (Copy)');
  expect(result.countAfterUndo).toBe(1);
  expect(result.expandedTrue).toBe(true);
  expect(result.expandedAfterEsc).toBe(false);
  expect(result.renamedTitle).toBe('Renamed ARR');
  expect(result.wcTitle).toBe('Slot Loaded Title');
  expect(result.wcCompactDensity).toBe('compact');
  expect(result.wcSpaciousDensity).toBe('spacious');
});
