import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Explain this number across Table, Charts, and Studio', () => {
  test('opens 8.0% explanation from homepage in one click, shows deduplication, split reconciliation, and cross-view handoff', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}/`);

    const spotlight = page.locator('[data-home-explain-8pct="true"]');
    await expect(spotlight).toBeVisible();
    await spotlight.click();

    await expect(page).toHaveURL(/#studio\/explain-number$/);
    const drawer = page.locator('[data-pd-explain-drawer="true"]');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.pd-explain-value')).toHaveText('8.0%');
    await expect(drawer.locator('.pd-explain-dedup')).toContainText('deduplicated');
    await expect(drawer.locator('.pd-explain-dedup')).toContainText('9 raw rows counted as 8 distinct');

    // Inspect Numerator & Denominator tabs
    await drawer.locator('[data-pd-explain-tab="numerator"]').click();
    await expect(drawer.locator('.pd-explain-tab-active[data-pd-explain-tab="numerator"]')).toBeVisible();
    await expect(drawer.locator('.pd-explain-table tbody tr')).toHaveCount(9);

    await drawer.locator('[data-pd-explain-tab="denominator"]').click();
    await expect(drawer.locator('.pd-explain-tab-active[data-pd-explain-tab="denominator"]')).toBeVisible();
    await expect(drawer.locator('.pd-explain-table')).toBeVisible();

    // Split by product and verify distinct-count reconciled 8.0% vs naive average 7.5%
    await drawer.locator('[data-pd-explain-split="true"]').selectOption('product');
    await expect(drawer.locator('.pd-explain-split-table')).toContainText('Hardware');
    await expect(drawer.locator('.pd-explain-split-table')).toContainText('12.5%');
    await expect(drawer.locator('.pd-explain-split-table')).toContainText('Accessories');
    await expect(drawer.locator('.pd-explain-split-table')).toContainText('Apparel');
    await expect(drawer.locator('[data-pd-explain-reconciled="true"]')).toContainText('8.0%');
    await expect(drawer.locator('[data-pd-explain-reconciled="true"]')).toContainText('7.5%');

    // Open as Table & Chart preserving measure, grouping, and split
    await drawer.locator('[data-pd-explain-open="table"]').click();
    const analysisModal = page.locator('#explain-analysis-modal');
    await expect(analysisModal).toBeVisible();
    await expect(page.locator('#explain-analysis-title')).toContainText('Table View');
    await expect(page.locator('#explain-analysis-meta')).toContainText('Split by: product');
    await page.locator('#btn-explain-analysis-close').click();
    await expect(analysisModal).not.toBeVisible();

    await drawer.locator('[data-pd-explain-open="chart"]').click();
    await expect(analysisModal).toBeVisible();
    await expect(page.locator('#explain-analysis-title')).toContainText('Chart View');
    await expect(page.locator('#explain-analysis-mount svg')).toBeVisible();
    await page.locator('#btn-explain-analysis-close').click();

    // Open as Studio closes drawer and builds focused multi-widget analysis report
    await drawer.locator('[data-pd-explain-open="studio"]').click();
    await expect(drawer).not.toBeVisible();
    await expect(page.locator('.pd-widget[data-widget-id="explain-kpi"]')).toBeVisible();
    await expect(page.locator('.pd-widget[data-widget-id="explain-chart"]')).toBeVisible();
    await expect(page.locator('.pd-widget[data-widget-id="explain-records-table"]')).toBeVisible();

    // Switch back to explain-number template to test zero-return month bar & table subtotal explain
    await page.locator('#select-template').selectOption('explain-number');
    const febBar = page.locator('.pd-widget[data-widget-id="explain-chart-monthly"] [data-category="2026-02"], .pd-widget[data-widget-id="explain-chart-monthly"] rect[aria-label*="2026-02"]').first();
    await febBar.dblclick();
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.pd-explain-value')).toHaveText('0.0%');
    await page.keyboard.press('Escape');
    await expect(drawer).not.toBeVisible();

    const subtotalBtn = page
      .locator('.pd-widget[data-widget-id="explain-table-audit"] [data-pt-explain-subtotal="true"]')
      .first();
    await subtotalBtn.click();
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.pd-explain-title')).toContainText('Hardware');

    expect(errors).toEqual([]);
  });

  test('supports host detail loading/error+retry/empty/unavailable states and live vs snapshot questions in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/studio.html`);

    await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.id = 'explain-packed-host';
      host.style.cssText = 'width:1100px;height:780px;';
      document.body.appendChild(host);

      let mode: 'fail-then-ready' | 'empty' | 'unavailable' = 'fail-then-ready';
      let attempts = 0;

      const orders = [
        { order_id: 'O-1', order_month: '2026-01', product: 'Hardware', amount: 100 },
        { order_id: 'O-2', order_month: '2026-01', product: 'Hardware', amount: 100 },
        { order_id: 'O-3', order_month: '2026-01', product: 'Apparel', amount: 100 },
        { order_id: 'O-4', order_month: '2026-01', product: 'Apparel', amount: 100 },
      ];
      const returns = [
        { return_id: 'R-1', order_id: 'O-1', reason: 'Damaged' },
      ];

      const deck = new PallattuDeck({
        mode: 'view',
        enableExplain: true,
        datasets: [
          { id: 'orders', rows: orders },
          { id: 'returns', rows: returns },
        ],
        onExplainDetail: async () => {
          await new Promise((r) => setTimeout(r, 40));
          attempts += 1;
          if (mode === 'fail-then-ready' && attempts === 1) {
            throw new Error('Warehouse timeout');
          }
          if (mode === 'empty') {
            return { status: 'empty', message: 'No remote rows for filter.' };
          }
          if (mode === 'unavailable') {
            return { status: 'unavailable', message: 'Host omitted PII line items.' };
          }
          return {
            status: 'ready',
            rows: [{ host_ref: 'HOST-99', note: 'Verified audit row' }],
            note: 'Supplied by host',
          };
        },
        config: createDefaultConfig({
          id: 'packed-explain',
          title: 'Packed Explain',
          relationships: [
            {
              id: 'rel-ord-ret',
              fromDataset: 'orders',
              toDataset: 'returns',
              fromField: 'order_id',
              toField: 'order_id',
              type: 'left',
              cardinality: 'one-to-many',
            },
          ],
          widgets: [
            {
              id: 'kpi-rate',
              type: 'kpi',
              title: 'Return Rate',
              position: { x: 0, y: 0, w: 4, h: 2 },
              query: {
                datasetId: 'orders',
                joinRelationshipIds: ['rel-ord-ret'],
                aggregations: [
                  { field: 'order_id', op: 'countDistinct', whereField: 'return_id', as: 'ret' },
                  { field: 'order_id', op: 'countDistinct', as: 'tot' },
                ],
                postCalculatedFields: [{ as: 'return_rate', expression: 'ret / tot' }],
              },
              options: { yField: 'return_rate', valueFormat: { style: 'percent', decimals: 1 } },
            },
          ],
        }),
      });

      deck.mount(host);
      (window as unknown as Record<string, unknown>).__explainDeck = deck;
      (window as unknown as Record<string, unknown>).__setExplainDetailMode = (
        next: 'fail-then-ready' | 'empty' | 'unavailable'
      ) => {
        mode = next;
      };
    });

    const hostLoc = page.locator('#explain-packed-host');
    const drawer = hostLoc.locator('[data-pd-explain-drawer="true"]');
    await hostLoc.locator('[data-pd-widget-explain="kpi-rate"]').click();
    await expect(drawer.locator('.pd-explain-state-loading')).toBeVisible();
    await expect(drawer.locator('.pd-explain-state-error')).toContainText('Warehouse timeout');
    // Aggregate summary remains visible despite host detail error
    await expect(drawer.locator('.pd-explain-value')).toHaveText('25.0%');

    // Retry succeeds and loads host row
    await drawer.locator('[data-pd-explain-retry="true"]').click();
    await expect(drawer.locator('.pd-explain-table')).toContainText('HOST-99');

    // Empty and detail-unavailable states
    await page.evaluate(() => (window as unknown as { __setExplainDetailMode: (m: string) => void }).__setExplainDetailMode('empty'));
    await drawer.locator('[data-pd-explain-close="true"]').click();
    await hostLoc.locator('[data-pd-widget-explain="kpi-rate"]').click();
    await expect(drawer.locator('.pd-explain-state-empty')).toContainText('No remote rows');

    await page.evaluate(() => (window as unknown as { __setExplainDetailMode: (m: string) => void }).__setExplainDetailMode('unavailable'));
    await drawer.locator('[data-pd-explain-close="true"]').click();
    await hostLoc.locator('[data-pd-widget-explain="kpi-rate"]').click();
    await expect(drawer.locator('.pd-explain-state-unavailable')).toContainText('Host omitted PII');
    await expect(drawer.locator('.pd-explain-value')).toHaveText('25.0%');

    // Save Live and Dated Snapshot questions, then mutate source rows to 50.0%
    await drawer.locator('[data-pd-explain-save-live="true"]').click();
    await drawer.locator('[data-pd-explain-save-snapshot="true"]').click();
    await drawer.locator('[data-pd-explain-share="true"]').click();
    const shareText = await drawer.locator('[data-pd-explain-share-output="true"]').innerText();
    expect(shareText).toContain('#question=');
    expect(shareText).not.toContain('O-1');

    await page.evaluate(() => {
      const deck = (window as unknown as { __explainDeck: any }).__explainDeck;
      deck.updateDatasetRows('returns', [
        { return_id: 'R-1', order_id: 'O-1', reason: 'Damaged' },
        { return_id: 'R-2', order_id: 'O-2', reason: 'Damaged' },
      ]);
      const saved = deck.getSavedQuestions();
      const liveQ = saved.find((q: any) => q.freshnessMode === 'live');
      deck.openSavedQuestion(liveQ);
    });

    await expect(drawer.locator('[data-pd-explain-freshness="live"]')).toBeVisible();
    await expect(drawer.locator('.pd-explain-value')).toHaveText('50.0%');

    await page.evaluate(() => {
      const deck = (window as unknown as { __explainDeck: any }).__explainDeck;
      const saved = deck.getSavedQuestions();
      const snapQ = saved.find((q: any) => q.freshnessMode === 'snapshot');
      deck.openSavedQuestion(snapQ);
    });

    await expect(drawer.locator('[data-pd-explain-freshness="snapshot"]')).toBeVisible();
    await expect(drawer.locator('.pd-explain-value')).toHaveText('25.0%');

    expect(errors).toEqual([]);
  });
});
