import { expect, test } from '@playwright/test';

const HARNESS_URL = 'http://127.0.0.1:4173/tests/e2e/fixtures/react-harness.html';

test('React wrappers in StrictMode expose live forwarded refs, handle prop updates/callbacks, and clean up on unmount', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(HARNESS_URL);
  await page.waitForSelector('.pd-root');
  await page.waitForSelector('.pt-table-root');
  await page.waitForSelector('.pc-chart-root svg');

  const result = await page.evaluate(async () => {
    const h = (window as any).__reactHarness;
    const refs = h.getRefs();
    const hasTableRef = Boolean(refs.table && typeof refs.table.setRows === 'function');
    const hasChartRef = Boolean(refs.chart && typeof refs.chart.resetZoom === 'function');
    const hasDeckRef = Boolean(refs.deck && typeof refs.deck.exportConfig === 'function');

    // Call imperative methods on all 3 forwarded refs
    refs.table.setRows([{ id: '9', name: 'Gamma', amount: 99 }]);
    const tableHasGamma = (document.body.textContent ?? '').includes('Gamma');

    refs.chart.zoomIn();
    const zoomedSpan =
      refs.chart.getState().viewport.end - refs.chart.getState().viewport.start;
    refs.chart.resetZoom();
    const resetSpan =
      refs.chart.getState().viewport.end - refs.chart.getState().viewport.start;

    const exportedTitle = refs.deck.exportConfig().title;

    // Live React prop updates propagate cleanly
    h.setDeckMode('edit');
    h.setDeckTheme('dark');
    await new Promise((r) => setTimeout(r, 40));

    const deckRoot = document.querySelector<HTMLElement>('.pd-root')!;
    const deckModeAfterProp = deckRoot.dataset.mode;
    const deckThemeAfterProp = deckRoot.dataset.theme;
    const deckCountInStrictMode = document.querySelectorAll('.pd-root').length;

    // Unmount and verify cleanup + refs reset to null
    h.unmount();
    await new Promise((r) => setTimeout(r, 40));
    const afterRefs = h.getRefs();
    const refsNullAfterUnmount =
      afterRefs.table === null && afterRefs.chart === null && afterRefs.deck === null;
    const domEmptyAfterUnmount =
      document.querySelectorAll('.pd-root, .pt-table-root, .pc-chart-root').length === 0;
    const metrics = h.getMetrics();

    return {
      hasTableRef,
      hasChartRef,
      hasDeckRef,
      tableHasGamma,
      zoomedSpan,
      resetSpan,
      exportedTitle,
      deckModeAfterProp,
      deckThemeAfterProp,
      deckCountInStrictMode,
      modeChanges: metrics.modeChanges,
      changeEvents: metrics.changeEvents,
      lastCallbackRef: metrics.callbackRefLog[metrics.callbackRefLog.length - 1],
      refsNullAfterUnmount,
      domEmptyAfterUnmount,
    };
  });

  expect(errors).toEqual([]);
  expect(result.hasTableRef).toBe(true);
  expect(result.hasChartRef).toBe(true);
  expect(result.hasDeckRef).toBe(true);
  expect(result.tableHasGamma).toBe(true);
  expect(result.zoomedSpan).toBeLessThan(1);
  expect(result.resetSpan).toBeCloseTo(1, 5);
  expect(result.exportedTitle).toBe('React Studio');
  expect(result.deckModeAfterProp).toBe('edit');
  expect(result.deckThemeAfterProp).toBe('dark');
  expect(result.deckCountInStrictMode).toBe(1);
  expect(result.modeChanges).toContain('edit');
  expect(result.changeEvents).toBeGreaterThan(0);
  expect(result.lastCallbackRef).toBe('null');
  expect(result.refsNullAfterUnmount).toBe(true);
  expect(result.domEmptyAfterUnmount).toBe(true);
});

test('all React wrappers detach replaced object and callback refs without recreating instances', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(HARNESS_URL);
  const results = await page.evaluate(() => window.__reactHarness!.checkRefReplacement());
  expect(results).toHaveLength(9);
  for (const result of results) {
    expect(result).toMatchObject({ initialPresent: true, oldCleared: true, sameInstance: true,
      stableRefNotReattached: true, bothCleared: true });
  }
  expect(errors).toEqual([]);
});

test('modular @pallattu/react/charts/core and per-family components render, update, export, and unmount cleanly in StrictMode', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(HARNESS_URL);
  const result = await page.evaluate(() => window.__reactHarness!.runModularChartsVerification());
  expect(errors).toEqual([]);
  expect(result).toEqual({
    donutSliceCount: 3,
    barRectCountBeforeUpdate: 2,
    barRectCountAfterUpdate: 3,
    gaugeValueText: '84',
    hasDonutSvgExport: true,
    hasBarState: true,
    refsNullAfterUnmount: true,
    domCleanedOnUnmount: true,
  });
});
