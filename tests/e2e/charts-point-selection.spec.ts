import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Noncontiguous point selection and lasso', () => {
  test('supports freehand lasso, Shift+Lasso, Ctrl/Meta+Click, keyboard Arrow+Space, state restore, and clearing in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');
      const host = document.createElement('div');
      host.id = 'packed-lasso-host';
      host.style.cssText = 'width:680px;height:360px;font-family:system-ui;';
      document.body.appendChild(host);

      const data = [
        // Cluster A (bottom-left)
        { id: 'A1', x: 10, y: 12 },
        { id: 'A2', x: 14, y: 16 },
        { id: 'A3', x: 18, y: 14 },
        // Cluster B (top-right)
        { id: 'B1', x: 80, y: 84 },
        { id: 'B2', x: 86, y: 90 },
        { id: 'B3', x: 90, y: 82 },
        // Separate point (top-left)
        { id: 'C1', x: 15, y: 86 },
      ];

      const events: Array<{ keys: string[]; count: number; source: string }> = [];
      (window as unknown as Record<string, unknown>).__psEvents = events;

      const chart = new PallattuChart(host, {
        type: 'scatter',
        xField: 'x',
        yField: 'y',
        pointSelection: { enabled: true, mode: 'both', keyField: 'id' },
        data,
        onPointSelectionChange: (sel) => {
          events.push({ keys: sel.keys, count: sel.count, source: sel.source });
        },
      });
      (window as unknown as Record<string, unknown>).__psChart = chart;
    });

    const host = page.locator('#packed-lasso-host');
    const svg = host.locator('svg[role="img"]');
    await expect(svg).toBeVisible();
    await host.scrollIntoViewIfNeeded();

    // Helper: get bounding box of a cluster of marks in page coordinates
    const getMarkCenter = async (key: string) => {
      const box = await svg.locator(`[data-pc-point-key="${key}"]`).boundingBox();
      if (!box) throw new Error(`Missing mark ${key}`);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };

    const a1 = await getMarkCenter('A1');
    const a2 = await getMarkCenter('A2');
    const a3 = await getMarkCenter('A3');
    const minAx = Math.min(a1.x, a2.x, a3.x) - 18;
    const maxAx = Math.max(a1.x, a2.x, a3.x) + 18;
    const minAy = Math.min(a1.y, a2.y, a3.y) - 18;
    const maxAy = Math.max(a1.y, a2.y, a3.y) + 18;

    // 1. Freehand lasso drag around Cluster A
    await page.mouse.move(minAx, minAy);
    await page.mouse.down();
    await page.mouse.move(maxAx, minAy, { steps: 4 });
    await page.mouse.move(maxAx, maxAy, { steps: 4 });
    await expect(svg.locator('[data-pc-lasso="true"]')).toBeVisible();
    await page.mouse.move(minAx, maxAy, { steps: 4 });
    await page.mouse.up();

    await expect(svg.locator('[data-pc-selected="true"]')).toHaveCount(3);
    await expect(svg.locator('[data-pc-point-key="A1"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(svg.locator('[data-pc-point-key="B1"]')).toHaveAttribute('aria-pressed', 'false');
    await expect(svg.locator('[data-pc-selection-ring="true"]')).toHaveCount(3);
    await expect(host.locator('[data-pc-clear-selection="true"]')).toContainText('Clear selection (3)');

    let events = await page.evaluate(
      () =>
        (window as unknown as { __psEvents: Array<{ keys: string[]; count: number; source: string }> })
          .__psEvents
    );
    expect(events.at(-1)).toEqual({ keys: ['A1', 'A2', 'A3'], count: 3, source: 'lasso' });

    // 2. Shift+Lasso around Cluster B adds Cluster B to Cluster A
    const b1 = await getMarkCenter('B1');
    const b2 = await getMarkCenter('B2');
    const b3 = await getMarkCenter('B3');
    const minBx = Math.min(b1.x, b2.x, b3.x) - 18;
    const maxBx = Math.max(b1.x, b2.x, b3.x) + 18;
    const minBy = Math.min(b1.y, b2.y, b3.y) - 18;
    const maxBy = Math.max(b1.y, b2.y, b3.y) + 18;

    await page.keyboard.down('Shift');
    await page.mouse.move(minBx, minBy);
    await page.mouse.down();
    await page.mouse.move(maxBx, minBy, { steps: 4 });
    await page.mouse.move(maxBx, maxBy, { steps: 4 });
    await page.mouse.move(minBx, maxBy, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Shift');

    await expect(svg.locator('[data-pc-selected="true"]')).toHaveCount(6);

    // 3. Ctrl/Meta+Click toggles separate point C1 in, then toggles A2 out
    const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
    await svg.locator('[data-pc-point-key="C1"]').click({ modifiers: [modifier] });
    await expect(svg.locator('[data-pc-selected="true"]')).toHaveCount(7);
    await svg.locator('[data-pc-point-key="A2"]').click({ modifiers: [modifier] });
    await expect(svg.locator('[data-pc-selected="true"]')).toHaveCount(6);
    await expect(svg.locator('[data-pc-point-key="A2"]')).toHaveAttribute('aria-pressed', 'false');

    // 4. Clear via Clear button
    await host.locator('[data-pc-clear-selection="true"]').click();
    await expect(svg.locator('[data-pc-selected="true"]')).toHaveCount(0);
    await expect(host.locator('[data-pc-clear-selection="true"]')).toBeHidden();

    // 5. Keyboard alternative: focus A1, press Space, ArrowRight twice (to A3), press Space
    await svg.locator('[data-pc-point-key="A1"]').focus();
    await page.keyboard.press('Space');
    await expect(svg.locator('[data-pc-point-key="A1"]')).toBeFocused();
    await expect(svg.locator('[data-pc-point-key="A1"]')).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect(svg.locator('[data-pc-point-key="A3"]')).toBeFocused();
    await expect(svg.locator('[data-pc-selected="true"]')).toHaveCount(2);

    events = await page.evaluate(
      () =>
        (window as unknown as { __psEvents: Array<{ keys: string[]; count: number; source: string }> })
          .__psEvents
    );
    expect(events.at(-1)).toEqual({ keys: ['A1', 'A3'], count: 2, source: 'keyboard' });

    // 6. State round-trip
    const savedState = await page.evaluate(() => {
      const c = (window as unknown as { __psChart: { getState: () => { selectedPointKeys?: string[] } } }).__psChart;
      return c.getState();
    });
    expect(savedState.selectedPointKeys).toEqual(['A1', 'A3']);

    // 7. Clicking empty plot background clears selection
    const svgBox = await svg.boundingBox();
    expect(svgBox).not.toBeNull();
    await page.mouse.click(svgBox!.x + svgBox!.width * 0.5, svgBox!.y + svgBox!.height * 0.5);
    await expect(svg.locator('[data-pc-selected="true"]')).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('playground #standalone-point-selection inspects selected records across button, keyboard, theme, and code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-point-selection`);
    await page.waitForSelector('#standalone-point-selection svg');

    const chartBox = page.locator('#standalone-point-selection');
    const recordsPanel = page.locator('#point-selection-records');
    await expect(recordsPanel).toContainText('No points selected');

    // Select Outliers button
    await page.locator('#btn-point-selection-sample').click();
    await expect(recordsPanel).toContainText('Inspected 2 records');
    await expect(recordsPanel).toContainText('DL-901');
    await expect(recordsPanel).toContainText('DL-902');
    await expect(chartBox.locator('[data-pc-selected="true"]')).toHaveCount(2);

    // Clear Selection button
    await page.locator('#btn-point-selection-clear').click();
    await expect(recordsPanel).toContainText('No points selected');
    await expect(chartBox.locator('[data-pc-selected="true"]')).toHaveCount(0);

    // Keyboard noncontiguous selection updates records panel
    await chartBox.locator('[data-pc-point-key="DL-101"]').focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect(recordsPanel).toContainText('Inspected 2 records');
    await expect(recordsPanel).toContainText('DL-101');
    await expect(recordsPanel).toContainText('DL-103');

    // Dark theme check
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(chartBox.locator('[data-pc-selected="true"]')).toHaveCount(2);

    // Check </> Code drawer TypeScript and React tabs
    await page.locator('[data-code-toggle="standalone-point-selection"]').click();
    const card = chartBox.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText('pointSelection');
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
