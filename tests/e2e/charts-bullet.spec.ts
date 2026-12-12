import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Bullet chart across standalone, Studio, and playground', () => {
  test('renders regional rows on a shared scale with target markers, labeled bands, above/below alignment, keyboard selection, and SVG/PNG exports in packed consumer', async ({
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
      host.id = 'packed-bullet-host';
      host.style.cssText = 'width:700px;height:320px;font-family:system-ui;';
      document.body.appendChild(host);

      const events: Array<{ field: string; value: unknown; actual: unknown; target: unknown }> = [];
      (window as unknown as Record<string, unknown>).__bulletEvents = events;

      const chart = new PallattuChart(host, {
        type: 'bullet',
        xField: 'region',
        yField: 'actual',
        valueFormat: 'currency',
        caption: 'Regional Quarterly Revenue Bullet Chart',
        xAxis: { title: 'Quarterly Revenue (USD)' },
        bullet: {
          targetField: 'target',
          subtitleField: 'segment',
          bands: [
            { label: 'Below Plan', max: 600000 },
            { label: 'On Track', max: 950000 },
            { label: 'Strong', max: 1200000 },
          ],
          min: 0,
          max: 1200000,
          showBandLegend: true,
          showValueLabels: true,
        },
        data: [
          { region: 'North America', segment: 'Enterprise', actual: 1080000, target: 1000000 },
          { region: 'EMEA', segment: 'DACH', actual: 740000, target: 900000 },
          { region: 'APAC', segment: 'ANZ', actual: 940000, target: 850000 },
          { region: 'UKI', segment: 'London', actual: 520000, target: 650000 },
        ],
        onSelect: (ev) => {
          events.push({
            field: ev.field,
            value: ev.value,
            actual: ev.datum.actual,
            target: ev.datum.target,
          });
        },
      });

      const getGeometry = (region: string) => {
        const bar = host.querySelector(`[data-pc-bullet-actual-bar="${region}"]`);
        const target = host.querySelector(`[data-pc-bullet-target-marker="${region}"]`);
        const barRight = Number(bar?.getAttribute('x') ?? 0) + Number(bar?.getAttribute('width') ?? 0);
        const targetX = Number(target?.getAttribute('x1') ?? 0);
        return {
          status: bar?.getAttribute('data-pc-bullet-status'),
          barRight,
          targetX,
        };
      };

      const svgMarkup = chart.exportSvg();
      const pngUrl = await chart.exportPngDataUrl(2);
      const legendBands = Array.from(host.querySelectorAll('[data-pc-bullet-legend-band]')).map((el) =>
        el.getAttribute('data-pc-bullet-legend-band')
      );

      return {
        rowCount: host.querySelectorAll('[data-pc-bullet-row]').length,
        hasAxis: host.querySelector('[data-pc-bullet-axis]') !== null,
        legendBands,
        na: getGeometry('North America'),
        emea: getGeometry('EMEA'),
        hasSvg: Boolean(svgMarkup && svgMarkup.includes('Below Plan') && svgMarkup.includes('North America')),
        hasPng: Boolean(pngUrl && pngUrl.startsWith('data:image/png;base64,')),
      };
    });

    expect(setupResult.rowCount).toBe(4);
    expect(setupResult.hasAxis).toBe(true);
    expect(setupResult.legendBands).toEqual(['Below Plan', 'On Track', 'Strong']);
    expect(setupResult.na.status).toBe('above');
    expect(setupResult.na.barRight).toBeGreaterThan(setupResult.na.targetX);
    expect(setupResult.emea.status).toBe('below');
    expect(setupResult.emea.barRight).toBeLessThan(setupResult.emea.targetX);
    expect(setupResult.hasSvg).toBe(true);
    expect(setupResult.hasPng).toBe(true);

    const host = page.locator('#packed-bullet-host');
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('[data-pc-bullet-band-header="Strong"]')).toBeVisible();

    await host.locator('[data-pc-bullet-row="EMEA"]').focus();
    await page.keyboard.press('Enter');

    const emitted = await page.evaluate(
      () =>
        (window as unknown as {
          __bulletEvents: Array<{ field: string; value: unknown; actual: unknown; target: unknown }>;
        }).__bulletEvents
    );
    expect(emitted).toEqual([
      { field: 'region', value: 'EMEA', actual: 740000, target: 900000 },
    ]);
    expect(errors).toEqual([]);
  });

  test('supports Studio bullet configuration, Inspector editing, and JSON save/reopen in packed consumer', async ({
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
      host.id = 'studio-bullet-host';
      host.style.cssText = 'width:1000px;height:680px;';
      document.body.appendChild(host);

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'regional_perf',
            name: 'Regional Performance',
            schema: [
              { name: 'region', type: 'string', label: 'Region' },
              { name: 'actual', type: 'number', label: 'Actual Revenue' },
              { name: 'target', type: 'number', label: 'Target Revenue' },
              { name: 'stretchTarget', type: 'number', label: 'Stretch Target' },
            ],
            rows: [
              { region: 'North America', actual: 1080000, target: 1000000, stretchTarget: 1150000 },
              { region: 'EMEA', actual: 740000, target: 900000, stretchTarget: 980000 },
              { region: 'APAC', actual: 940000, target: 850000, stretchTarget: 920000 },
            ],
          },
        ],
        config: createDefaultConfig({
          id: 'bullet-studio-demo',
          title: 'Regional Targets',
          widgets: [
            {
              id: 'w-bullet',
              type: 'chart',
              title: 'Regional Bullet Chart',
              position: { x: 0, y: 0, w: 12, h: 4 },
              query: { datasetId: 'regional_perf' },
              options: {
                chartType: 'bullet',
                xField: 'region',
                yField: 'actual',
                valueFormat: 'currency',
                bullet: {
                  targetField: 'target',
                  showBandLegend: true,
                  showValueLabels: true,
                  bands: [
                    { label: 'Below Plan', max: 600000 },
                    { label: 'On Track', max: 950000 },
                    { label: 'Strong', max: 1200000 },
                  ],
                },
              },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__bulletDeck = deck;
    });

    const host = page.locator('#studio-bullet-host');
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('[data-pc-bullet-row]')).toHaveCount(3);
    await expect(host.locator('[data-pc-bullet-target-marker]')).toHaveCount(3);

    await host.locator('.pd-widget[data-widget-id="w-bullet"] .pd-widget-header').click();
    await expect(page.locator('[data-pd-bullet-target-field="true"]')).toHaveValue('target');
    await expect(page.locator('[data-pd-bullet-band-legend="true"]')).toBeChecked();

    // Update target field and toggle band legend in Studio Inspector, then save/reopen JSON
    await page.locator('[data-pd-bullet-target-field="true"]').selectOption('stretchTarget');
    await page.locator('[data-pd-bullet-band-legend="true"]').uncheck();

    const reopenedState = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __bulletDeck: { exportConfig: () => unknown; destroy: () => void };
      }).__bulletDeck;
      const jsonStr = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const hostEl = document.getElementById('studio-bullet-host')!;
      hostEl.innerHTML = '';

      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'regional_perf',
            name: 'Regional Performance',
            schema: [
              { name: 'region', type: 'string', label: 'Region' },
              { name: 'actual', type: 'number', label: 'Actual Revenue' },
              { name: 'target', type: 'number', label: 'Target Revenue' },
              { name: 'stretchTarget', type: 'number', label: 'Stretch Target' },
            ],
            rows: [
              { region: 'North America', actual: 1080000, target: 1000000, stretchTarget: 1150000 },
              { region: 'EMEA', actual: 740000, target: 900000, stretchTarget: 980000 },
              { region: 'APAC', actual: 940000, target: 850000, stretchTarget: 920000 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(hostEl);
      const persistedBullet = reopened.exportConfig().widgets[0]?.options?.bullet as {
        targetField?: string;
        showBandLegend?: boolean;
      };
      const rows = hostEl.querySelectorAll('[data-pc-bullet-row]').length;
      const naStatus = hostEl
        .querySelector('[data-pc-bullet-actual-bar="North America"]')
        ?.getAttribute('data-pc-bullet-status');
      const apacStatus = hostEl
        .querySelector('[data-pc-bullet-actual-bar="APAC"]')
        ?.getAttribute('data-pc-bullet-status');
      reopened.destroy();
      hostEl.remove();
      return {
        rows,
        naStatus,
        apacStatus,
        targetField: persistedBullet?.targetField,
        showBandLegend: persistedBullet?.showBandLegend,
      };
    });

    expect(reopenedState).toEqual({
      rows: 3,
      naStatus: 'below',
      apacStatus: 'above',
      targetField: 'stretchTarget',
      showBandLegend: false,
    });
    expect(errors).toEqual([]);
  });

  test('playground #standalone-bullet displays above and below target regions, labeled bands, keyboard selection, dark mode, and code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-bullet`);
    await page.waitForSelector('#standalone-bullet svg[role="img"]');

    const chartBox = page.locator('#standalone-bullet');
    const summaryPanel = page.locator('#bullet-summary');

    await expect(chartBox.locator('[data-pc-bullet-row]')).toHaveCount(5);
    await expect(chartBox.locator('[data-pc-bullet-actual-bar][data-pc-bullet-status="above"]')).toHaveCount(3);
    await expect(chartBox.locator('[data-pc-bullet-actual-bar][data-pc-bullet-status="below"]')).toHaveCount(2);
    await expect(chartBox.locator('[data-pc-bullet-legend-band]')).toHaveCount(3);

    // Select a below-target row by keyboard
    await chartBox.locator('[data-pc-bullet-row="EMEA"]').focus();
    await page.keyboard.press('Enter');
    await expect(summaryPanel).toContainText('EMEA: Actual $740,000 vs Target $900,000 (below target');

    // Switch to Quota Attainment (%) scenario
    await page.locator('#bullet-scenario').selectOption('attainment');
    await chartBox.locator('[data-pc-bullet-row="North America"]').click();
    await expect(summaryPanel).toContainText('North America: Actual 108% vs Target 100% (above target');

    // Toggle dark theme
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(chartBox.locator('svg[role="img"]')).toBeVisible();

    // Open </> Code drawer and check TypeScript + React tabs
    await page.locator('[data-code-toggle="standalone-bullet"]').click();
    const card = chartBox.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/charts/bullet');
    await expect(card.locator('.card-code-panel pre')).toContainText('createBulletChart');
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
