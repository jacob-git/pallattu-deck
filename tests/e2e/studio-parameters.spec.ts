import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Studio: Typed parameters and conditional presentation', () => {
  test('switches metrics, updates target reference line and expressions, toggles conditional visibility, and persists across JSON reload in packed consumer', async ({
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
      host.id = 'studio-parameters-host';
      host.style.cssText = 'width:1080px;height:800px;';
      document.body.appendChild(host);

      const rows = [
        { quarter: '2026-Q1', region: 'North America', revenue: 110000, margin: 44000 },
        { quarter: '2026-Q1', region: 'EMEA', revenue: 85000, margin: 34000 },
        { quarter: '2026-Q2', region: 'North America', revenue: 125000, margin: 52000 },
        { quarter: '2026-Q2', region: 'EMEA', revenue: 95000, margin: 41000 },
        { quarter: '2026-Q3', region: 'North America', revenue: 105000, margin: 43000 },
        { quarter: '2026-Q3', region: 'EMEA', revenue: 70000, margin: 29000 },
        { quarter: '2026-Q4', region: 'North America', revenue: 145000, margin: 64000 },
        { quarter: '2026-Q4', region: 'EMEA', revenue: 105000, margin: 47000 },
      ];

      const deck = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'param_metrics',
            name: 'Quarterly Metrics',
            schema: [
              { name: 'quarter', type: 'string', label: 'Quarter' },
              { name: 'region', type: 'string', label: 'Region' },
              { name: 'revenue', type: 'number', label: 'Revenue' },
              { name: 'margin', type: 'number', label: 'Gross Margin' },
            ],
            rows,
          },
        ],
        config: createDefaultConfig({
          id: 'parameters-packed-demo',
          title: 'Typed Parameters & Conditional Presentation',
          parameters: [
            {
              id: 'metric',
              label: 'Metric',
              type: 'string',
              defaultValue: 'revenue',
              allowedValues: [
                { value: 'revenue', label: 'Revenue' },
                { value: 'margin', label: 'Gross Margin' },
              ],
            },
            {
              id: 'target',
              label: 'Quarterly Target',
              type: 'number',
              defaultValue: 180000,
              min: 50000,
              max: 500000,
              step: 10000,
            },
            {
              id: 'showDetail',
              label: 'Show Detail Breakdown',
              type: 'boolean',
              defaultValue: false,
            },
          ],
          parameterValues: {
            metric: 'revenue',
            target: 180000,
            showDetail: false,
          },
          widgets: [
            {
              id: 'param-kpi',
              type: 'kpi',
              title: 'Total {{paramLabel.metric}}',
              position: { x: 0, y: 0, w: 4, h: 2 },
              query: {
                datasetId: 'param_metrics',
                aggregations: [{ field: '$param.metric', op: 'sum', as: 'selected_total' }],
              },
              options: {
                yField: 'selected_total',
                valueFormat: 'currency',
                palette: 'ocean',
                kpiLabel: 'Target: {{param.target}}',
              },
              conditionalPresentation: [
                {
                  id: 'margin-tone',
                  when: { parameterId: 'metric', operator: 'eq', value: 'margin' },
                  options: {
                    palette: 'emerald',
                    kpiLabel: 'Margin Focus (Target: {{param.target}})',
                  },
                  tone: 'positive',
                },
              ],
            },
            {
              id: 'param-chart',
              type: 'chart',
              title: 'Quarterly {{paramLabel.metric}} vs Target',
              position: { x: 4, y: 0, w: 8, h: 4 },
              query: {
                datasetId: 'param_metrics',
                groupBy: ['quarter'],
                aggregations: [{ field: '$param.metric', op: 'sum', as: 'metric_total' }],
                postCalculatedFields: [
                  {
                    as: 'variance',
                    label: 'Variance vs Target',
                    expression: 'metric_total - param.target',
                  },
                ],
                sort: [{ field: 'quarter', direction: 'asc' }],
              },
              options: {
                chartType: 'bar',
                xField: 'quarter',
                yField: 'metric_total',
                valueFormat: 'currency',
                palette: 'ocean',
                referenceLine: { value: '$param.target', label: 'Target {{param.target}}' },
              },
              conditionalPresentation: [
                {
                  id: 'chart-margin-style',
                  when: { parameterId: 'metric', operator: 'eq', value: 'margin' },
                  options: { palette: 'emerald' },
                  tone: 'positive',
                },
              ],
            },
            {
              id: 'param-detail-table',
              type: 'table',
              title: 'Quarterly {{paramLabel.metric}} & Target Variance',
              position: { x: 0, y: 4, w: 12, h: 4 },
              visibleWhen: { parameterId: 'showDetail', operator: 'isTrue' },
              query: {
                datasetId: 'param_metrics',
                groupBy: ['quarter', 'region'],
                aggregations: [{ field: '$param.metric', op: 'sum', as: 'selected_total' }],
                postCalculatedFields: [
                  {
                    as: 'variance',
                    label: 'Variance vs Target',
                    expression: 'selected_total - param.target',
                  },
                ],
                sort: [
                  { field: 'quarter', direction: 'asc' },
                  { field: 'region', direction: 'asc' },
                ],
              },
              options: {
                searchable: true,
                columns: [
                  { key: 'quarter', label: 'Quarter', width: 120 },
                  { key: 'region', label: 'Region', width: 150 },
                  {
                    key: 'selected_total',
                    label: 'Selected Metric',
                    align: 'right',
                    valueFormat: 'currency',
                  },
                  {
                    key: 'variance',
                    label: 'Variance vs Target',
                    align: 'right',
                    valueFormat: 'currency',
                  },
                ],
              },
            },
          ],
        }),
      }).mount(host);

      (window as unknown as { __PARAM_DECK__: unknown; __PARAM_ROWS__: unknown }).__PARAM_DECK__ =
        deck;
      (window as unknown as { __PARAM_ROWS__: unknown }).__PARAM_ROWS__ = rows;
    });

    const host = page.locator('#studio-parameters-host');
    const kpiCard = host.locator('[data-widget-id="param-kpi"]');
    const chartCard = host.locator('[data-widget-id="param-chart"]');
    const detailCard = host.locator('[data-widget-id="param-detail-table"]');

    // 1. Initial state: revenue ($840,000), target 180000, showDetail false (hidden)
    await expect(kpiCard).toContainText('Total Revenue');
    await expect(kpiCard).toContainText('$840,000');
    await expect(chartCard).toContainText('Quarterly Revenue vs Target');
    await expect(chartCard).toContainText('Target 180000');
    await expect(detailCard).toHaveCount(0);

    // 2. Switch metric to margin via parameter bar
    const metricSelect = host.locator('[data-pd-param-input="metric"]');
    await metricSelect.selectOption('margin');
    await expect(kpiCard).toContainText('Total Gross Margin');
    await expect(kpiCard).toContainText('$354,000');
    await expect(kpiCard).toHaveAttribute('data-pd-tone', 'positive');
    await expect(chartCard).toContainText('Quarterly Gross Margin vs Target');
    await expect(chartCard).toHaveAttribute('data-pd-tone', 'positive');

    // 3. Change target to 220000
    const targetInput = host.locator('[data-pd-param-input="target"]');
    await targetInput.fill('220000');
    await targetInput.press('Enter');
    await expect(chartCard).toContainText('Target 220000');
    await expect(kpiCard).toContainText('Margin Focus (Target: 220000)');

    // 4. Toggle showDetail on and verify detail breakdown table + variance, then toggle off
    const detailToggle = host.locator('[data-pd-param-input="showDetail"]');
    await detailToggle.check();
    await expect(detailCard).toBeVisible();
    await expect(detailCard).toContainText('Quarterly Gross Margin & Target Variance');
    // 2026-Q1 EMEA margin = 34,000; variance = 34,000 - 220,000 = -186,000
    await expect(detailCard).toContainText('-$186,000');

    await detailToggle.uncheck();
    await expect(detailCard).toHaveCount(0);

    // 5. Enter Edit mode while showDetail is false -> badge shown, Inspector shows Conditional Visibility
    await host.getByRole('button', { name: 'Edit Dashboard' }).click();
    await expect(detailCard).toBeVisible();
    await expect(detailCard.locator('[data-pd-conditional-hidden="true"]')).toContainText(
      'Hidden in view mode'
    );
    await detailCard.click();
    await expect(host.locator('[data-pd-visibility-section="true"]')).toBeVisible();
    await expect(host.locator('[data-pd-visibility-param="true"]')).toHaveValue('showDetail');
    await host.getByRole('button', { name: 'Done Editing' }).click();

    // 6. Toggle showDetail back on, serialize JSON, destroy and reload in fresh PallattuDeck
    await host.locator('[data-pd-param-input="showDetail"]').check();
    await expect(detailCard).toBeVisible();

    await page.evaluate(async () => {
      const { PallattuDeck } = await import('@pallattu/deck');
      const w = window as unknown as {
        __PARAM_DECK__: { exportConfigJSON: () => string; destroy: () => void };
        __PARAM_ROWS__: unknown[];
      };
      const savedJson = w.__PARAM_DECK__.exportConfigJSON();
      w.__PARAM_DECK__.destroy();

      const oldHost = document.getElementById('studio-parameters-host');
      oldHost?.remove();

      const freshHost = document.createElement('div');
      freshHost.id = 'studio-parameters-host';
      freshHost.style.cssText = 'width:1080px;height:800px;';
      document.body.appendChild(freshHost);

      w.__PARAM_DECK__ = new PallattuDeck({
        config: savedJson,
        mode: 'view',
        datasets: [
          {
            id: 'param_metrics',
            name: 'Quarterly Metrics',
            rows: w.__PARAM_ROWS__ as Record<string, unknown>[],
          },
        ],
      }).mount(freshHost);
    });

    await expect(host.locator('[data-pd-param-input="metric"]')).toHaveValue('margin');
    await expect(host.locator('[data-pd-param-input="target"]')).toHaveValue('220000');
    await expect(host.locator('[data-pd-param-input="showDetail"]')).toBeChecked();
    await expect(kpiCard).toContainText('$354,000');
    await expect(kpiCard).toHaveAttribute('data-pd-tone', 'positive');
    await expect(chartCard).toContainText('Target 220000');
    await expect(detailCard).toBeVisible();
    await expect(detailCard).toContainText('-$186,000');

    // 7. Reset Parameters restores defaults
    await host.locator('[data-pd-param-reset="true"]').click();
    await expect(host.locator('[data-pd-param-input="metric"]')).toHaveValue('revenue');
    await expect(host.locator('[data-pd-param-input="target"]')).toHaveValue('180000');
    await expect(host.locator('[data-pd-param-input="showDetail"]')).not.toBeChecked();
    await expect(kpiCard).toContainText('Total Revenue');
    await expect(kpiCard).toContainText('$840,000');
    await expect(chartCard).toContainText('Target 180000');
    await expect(detailCard).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('renders live #studio/parameters playground demo cleanly in light and dark themes', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}/#studio/parameters`);
    const stage = page.locator('#deck-mount');

    await expect(stage.locator('[data-pd-param-bar="true"]')).toBeVisible();
    await expect(stage.locator('[data-widget-id="param-kpi"]')).toContainText('Total Revenue');
    await expect(stage.locator('[data-widget-id="param-chart"]')).toContainText('Target 180000');
    await expect(stage.locator('[data-widget-id="param-detail-table"]')).toHaveCount(0);

    await stage.locator('[data-pd-param-input="metric"]').selectOption('margin');
    await expect(stage.locator('[data-widget-id="param-kpi"]')).toContainText('Total Gross Margin');

    const targetInput = stage.locator('[data-pd-param-input="target"]');
    await targetInput.fill('210000');
    await targetInput.press('Enter');
    await expect(stage.locator('[data-widget-id="param-chart"]')).toContainText('Target 210000');

    await stage.locator('[data-pd-param-input="showDetail"]').check();
    await expect(stage.locator('[data-widget-id="param-detail-table"]')).toBeVisible();

    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(stage.locator('[data-widget-id="param-detail-table"]')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
