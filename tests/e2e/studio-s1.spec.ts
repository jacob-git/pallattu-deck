import { expect, test } from '@playwright/test';

test.describe('S1 Studio visual authoring from a blank dashboard', () => {
  test('creates and configures a KPI, multi-series chart with computed field, duplicate, table, and shared filter via UI, then saves and reopens without editing JSON', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4179/studio.html');

    // Mount a completely blank studio dashboard in edit mode with one dataset
    await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig, serializeDeckConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.id = 's1-blank-host';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const deck = new PallattuDeck({
        config: createDefaultConfig({ id: 'blank-s1', title: 'Blank Studio', widgets: [] }),
        mode: 'edit',
        datasets: [
          {
            id: 'sales',
            name: 'Sales',
            rows: [
              { id: '1', month: 'Jan', region: 'North', category: 'Platform', revenue: 42000, units: 14 },
              { id: '2', month: 'Jan', region: 'South', category: 'Analytics', revenue: 28000, units: 7 },
              { id: '3', month: 'Feb', region: 'North', category: 'Analytics', revenue: 36000, units: 9 },
              { id: '4', month: 'Feb', region: 'West', category: 'Platform', revenue: 50000, units: 10 },
            ],
          },
        ],
        onSave: (cfg) => {
          localStorage.setItem('s1-saved-config', serializeDeckConfig(cfg));
        },
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__s1Deck = deck;
    });

    const addSelect = page.locator('#s1-blank-host [data-pd-focus-key="add-widget"]');

    // 1. Add KPI widget
    await addSelect.selectOption('kpi');
    await expect(page.locator('#s1-blank-host section.pd-widget')).toHaveCount(1);

    // 2. Add Chart widget and configure as multi-series stacked bar + computed field via Inspector
    await addSelect.selectOption('chart');
    await expect(page.locator('#s1-blank-host section.pd-widget')).toHaveCount(2);
    await page.locator('#s1-blank-host .pd-inspector').getByLabel('Chart Type').selectOption('stackedBar');
    await page.locator('#s1-blank-host .pd-inspector').getByLabel('Series / Split By').selectOption('category');
    await page.locator('#s1-blank-host .pd-inspector').getByLabel('Computed field name').fill('unitPrice');
    await page.locator('#s1-blank-host .pd-inspector').getByRole('button', { name: '+ Add Computed Field' }).click();
    await expect(page.locator('#s1-blank-host .pd-inspector')).toContainText('unitPrice =');

    // 3. Duplicate the chart widget
    await page.locator('#s1-blank-host .pd-inspector').getByRole('button', { name: 'Duplicate Widget' }).click();
    await expect(page.locator('#s1-blank-host section.pd-widget')).toHaveCount(3);

    // 4. Add Table widget and enable column filters visually
    await addSelect.selectOption('table');
    await expect(page.locator('#s1-blank-host section.pd-widget')).toHaveCount(4);
    await page.locator('#s1-blank-host .pd-inspector').getByLabel('Enable Column Filters').check();

    // 5. Add a shared Region filter control via "+ Add Filter" UI
    await page.locator('#s1-blank-host .pd-add-filter-details summary').click();
    await page.locator('#s1-blank-host .pd-add-filter-details').getByLabel('Filter field').selectOption('region');
    await page.locator('#s1-blank-host .pd-add-filter-details').getByRole('button', { name: 'Add Filter Control' }).click();
    await expect(page.locator('#s1-blank-host .pd-filter-control')).toHaveCount(1);

    // 6. Save via toolbar Save button, then reopen in a fresh PallattuDeck instance
    await page.locator('#s1-blank-host [data-pd-focus-key="save"]').click();

    const reopened = await page.evaluate(async () => {
      const { PallattuDeck, parseDeckConfig } = await import('@pallattu/deck');
      const raw = localStorage.getItem('s1-saved-config');
      if (!raw) throw new Error('Missing saved config');
      const parsed = parseDeckConfig(raw);
      const host = document.getElementById('s1-blank-host')!;
      ((window as unknown as Record<string, { destroy: () => void }>).__s1Deck).destroy();
      const fresh = new PallattuDeck({
        config: parsed,
        mode: 'view',
        datasets: [
          {
            id: 'sales',
            name: 'Sales',
            rows: [
              { id: '1', month: 'Jan', region: 'North', category: 'Platform', revenue: 42000, units: 14 },
              { id: '2', month: 'Jan', region: 'South', category: 'Analytics', revenue: 28000, units: 7 },
            ],
          },
        ],
      });
      fresh.mount(host);
      const exported = fresh.exportConfig();
      return {
        widgetCount: exported.widgets.length,
        filterControlCount: exported.filterControls?.length ?? 0,
        hasMultiSeries: exported.widgets.some((w) => w.options?.seriesField === 'category'),
        hasComputedField: exported.widgets.some(
          (w) => (w.query?.computedFields?.length ?? 0) > 0
        ),
      };
    });

    expect(reopened.widgetCount).toBe(4);
    expect(reopened.filterControlCount).toBe(1);
    expect(reopened.hasMultiSeries).toBe(true);
    expect(reopened.hasComputedField).toBe(true);
  });
});
