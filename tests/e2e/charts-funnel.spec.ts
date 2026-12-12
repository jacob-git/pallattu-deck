import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Funnel chart across standalone, Studio, and playground', () => {
  test('renders ordered stages, zero-count N/A safety, keyboard selection with records, and SVG/PNG exports in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    const setupResult = await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');
      const host = document.createElement('div');
      host.id = 'packed-funnel-host';
      host.style.cssText = 'width:680px;height:340px;font-family:system-ui;';
      document.body.appendChild(host);

      const selectedEvents: Array<{ value: unknown; recordCount: number; account: unknown }> = [];
      (window as unknown as Record<string, unknown>).__funnelSelected = selectedEvents;

      const chart = new PallattuChart(host, {
        type: 'funnel',
        xField: 'stage',
        yField: 'users',
        caption: 'Signup to Payment Funnel',
        funnel: {
          stageOrder: ['Signup', 'Verified', 'Security Review', 'Trial', 'Checkout', 'Payment'],
          recordsField: 'accounts',
          showConnectors: true,
          showConversion: true,
          showOverallConversion: true,
        },
        data: [
          { stage: 'Signup', users: 1000, accounts: [{ id: 'A1' }, { id: 'A2' }] },
          { stage: 'Verified', users: 750, accounts: [{ id: 'A3' }] },
          { stage: 'Security Review', users: 0, accounts: [] },
          { stage: 'Trial', users: 300, accounts: [{ id: 'A4' }] },
          { stage: 'Checkout', users: 150, accounts: [{ id: 'A5' }] },
          { stage: 'Payment', users: 100, accounts: [{ id: 'A6' }] },
        ],
        onSelect: (ev) => {
          selectedEvents.push({
            value: ev.value,
            recordCount: ev.records?.length ?? 0,
            account: ev.records?.[0]?.id ?? null,
          });
        },
      });

      const svgMarkup = chart.exportSvg();
      const pngUrl = await chart.exportPngDataUrl(2);
      const texts = Array.from(host.querySelectorAll('svg text')).map((el) =>
        el.textContent?.trim() ?? ''
      );

      return {
        hasSvg: Boolean(svgMarkup && svgMarkup.includes('<polygon') && svgMarkup.includes('Signup')),
        hasPng: Boolean(pngUrl && pngUrl.startsWith('data:image/png;base64,')),
        texts,
      };
    });

    expect(setupResult.hasSvg).toBe(true);
    expect(setupResult.hasPng).toBe(true);
    expect(setupResult.texts.join(' ')).not.toContain('NaN');
    expect(setupResult.texts.join(' ')).not.toContain('Infinity');
    expect(setupResult.texts.some((t) => t.includes('N/A (prev 0)'))).toBe(true);

    const host = page.locator('#packed-funnel-host');
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('[data-pc-funnel-stage]')).toHaveCount(6);
    await expect(host.locator('[data-pc-zero-stage="true"]')).toHaveCount(1);
    await expect(host.locator('[data-pc-funnel-connector="true"]')).toHaveCount(5);

    // Keyboard Tab/Focus + Enter selects a stage and emits contributing records
    const trialStage = host.locator('[data-pc-funnel-stage="Trial"]');
    await trialStage.focus();
    await page.keyboard.press('Enter');

    const emitted = await page.evaluate(
      () =>
        (window as unknown as {
          __funnelSelected: Array<{ value: unknown; recordCount: number; account: unknown }>;
        }).__funnelSelected
    );
    expect(emitted).toEqual([{ value: 'Trial', recordCount: 1, account: 'A4' }]);

    expect(errors).toEqual([]);
  });

  test('supports Studio funnel configuration, inspector editing, exploration, export, and JSON save/reopen in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/studio.html`);

    const savedJson = await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig, serializeDeckConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.id = 'studio-funnel-host';
      host.style.cssText = 'width:1100px;height:680px;margin-top:20px;';
      document.body.appendChild(host);

      const funnelRows = [
        { stage: 'Signup', users: 800 },
        { stage: 'Verified', users: 600 },
        { stage: 'Trial', users: 240 },
        { stage: 'Checkout', users: 120 },
        { stage: 'Payment', users: 80 },
      ];

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'onboarding_funnel',
            name: 'Onboarding Funnel',
            schema: [
              { name: 'stage', type: 'string', label: 'Stage' },
              { name: 'users', type: 'number', label: 'Users' },
            ],
            rows: funnelRows,
          },
        ],
        config: createDefaultConfig({
          id: 'funnel-studio-test',
          title: 'Funnel Conversion Studio',
          widgets: [
            {
              id: 'w-funnel',
              type: 'chart',
              title: 'Onboarding Conversion',
              position: { x: 0, y: 0, w: 12, h: 4 },
              query: { datasetId: 'onboarding_funnel' },
              options: {
                chartType: 'funnel',
                xField: 'stage',
                yField: 'users',
                funnel: {
                  stageOrder: ['Signup', 'Verified', 'Trial', 'Checkout', 'Payment'],
                  showConnectors: true,
                  showConversion: true,
                },
              },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__funnelDeck = deck;

      const json = serializeDeckConfig(deck.exportConfig());
      return json;
    });

    const host = page.locator('#studio-funnel-host');
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('[data-pc-funnel-stage]')).toHaveCount(5);

    // Open inspector by clicking the widget header in edit mode
    await host.locator('.pd-widget[data-widget-id="w-funnel"] .pd-widget-header').click();
    await expect(page.locator('[data-pd-funnel-stage-order="true"]')).toHaveValue(
      'Signup, Verified, Trial, Checkout, Payment'
    );
    await expect(page.locator('[data-pd-funnel-connectors="true"]')).toBeChecked();

    // Destroy and reopen from saved JSON in a fresh PallattuDeck
    const reopenedCount = await page.evaluate(async (jsonStr) => {
      const { PallattuDeck } = await import('@pallattu/deck');
      const oldDeck = (window as unknown as { __funnelDeck: { destroy: () => void } }).__funnelDeck;
      oldDeck.destroy();
      const hostEl = document.getElementById('studio-funnel-host')!;
      hostEl.innerHTML = '';

      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'onboarding_funnel',
            name: 'Onboarding Funnel',
            schema: [
              { name: 'stage', type: 'string', label: 'Stage' },
              { name: 'users', type: 'number', label: 'Users' },
            ],
            rows: [
              { stage: 'Signup', users: 800 },
              { stage: 'Verified', users: 600 },
              { stage: 'Trial', users: 240 },
              { stage: 'Checkout', users: 120 },
              { stage: 'Payment', users: 80 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(hostEl);
      const count = hostEl.querySelectorAll('[data-pc-funnel-stage]').length;
      reopened.destroy();
      hostEl.remove();
      return count;
    }, savedJson);

    expect(reopenedCount).toBe(5);
    expect(errors).toEqual([]);
  });

  test('playground #standalone-funnel inspects stage records, handles zero-count toggle, switches dark theme, and renders code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-funnel`);
    await page.waitForSelector('#standalone-funnel svg[role="img"]');

    const chartBox = page.locator('#standalone-funnel');
    const recordsPanel = page.locator('#funnel-records-panel');

    await expect(chartBox.locator('[data-pc-funnel-stage]')).toHaveCount(5);

    // Click Trial stage and verify contributing records
    await chartBox.locator('[data-pc-funnel-stage="Trial"]').click();
    await expect(recordsPanel).toContainText('Stage "Trial": 468 accounts');
    await expect(recordsPanel).toContainText('Beacon Cloud');

    // Keyboard select Payment stage
    await chartBox.locator('[data-pc-funnel-stage="Payment"]').focus();
    await page.keyboard.press('Enter');
    await expect(recordsPanel).toContainText('Stage "Payment": 156 accounts');

    // Enable Zero-Count Stage and verify N/A handling without NaN
    await page.locator('#funnel-include-zero').check();
    await expect(chartBox.locator('[data-pc-funnel-stage]')).toHaveCount(6);
    await expect(chartBox.locator('[data-pc-zero-stage="true"]')).toHaveCount(1);
    const allSvgText = await chartBox.locator('svg[role="img"]').textContent();
    expect(allSvgText).toContain('N/A (prev 0)');
    expect(allSvgText).not.toContain('NaN');

    // Dark theme check
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(chartBox.locator('svg[role="img"]')).toBeVisible();

    // </> Code drawer TypeScript + React tabs
    await page.locator('[data-code-toggle="standalone-funnel"]').click();
    const card = chartBox.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/charts/funnel');
    await expect(card.locator('.card-code-panel pre')).toContainText('createFunnelChart');
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
