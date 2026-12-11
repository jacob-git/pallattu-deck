import { expect, test, type Locator, type Page } from '@playwright/test';

type ProductNavId = 'studio' | 'table' | 'charts' | 'transport' | 'ingest' | 'export' | 'layout';

async function selectProduct(page: Page, product: ProductNavId): Promise<void> {
  await page.locator('#btn-products-menu').click();
  await page.locator(`#products-dropdown-menu [data-product-nav="${product}"]`).click();
}

async function expectContrastAtLeast(locator: Locator, minRatio = 4.5): Promise<void> {
  await expect
    .poll(
      () =>
        locator.evaluate((el) => {
          const parseColor = (raw: string): [number, number, number, number] => {
            const m = raw.match(/rgba?\(([^)]+)\)/);
            if (!m) return [0, 0, 0, 0];
            const parts = m[1]!.split(',').map((p) => Number.parseFloat(p.trim()));
            return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
          };
          const compositeOver = (
            fg: [number, number, number, number],
            bg: [number, number, number]
          ): [number, number, number] => {
            const a = fg[3];
            return [
              fg[0] * a + bg[0] * (1 - a),
              fg[1] * a + bg[1] * (1 - a),
              fg[2] * a + bg[2] * (1 - a),
            ];
          };
          const luminance = ([r, g, b]: [number, number, number]): number => {
            const ch = [r, g, b].map((v) => {
              const s = v / 255;
              return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
            });
            return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
          };

          const isDark =
            document.documentElement.getAttribute('data-theme') === 'dark' ||
            document.body.classList.contains('dark');
          let bg: [number, number, number] = isDark ? [15, 23, 42] : [255, 255, 255];
          const chain: Element[] = [];
          for (let cur: Element | null = el; cur; cur = cur.parentElement) {
            chain.push(cur);
          }
          chain.reverse();
          for (const node of chain) {
            const parsed = parseColor(getComputedStyle(node).backgroundColor);
            if (parsed[3] > 0) bg = compositeOver(parsed, bg);
          }

          const fgRaw = parseColor(getComputedStyle(el).color);
          const fg =
            fgRaw[3] < 1
              ? compositeOver(fgRaw, bg)
              : ([fgRaw[0], fgRaw[1], fgRaw[2]] as [number, number, number]);
          const l1 = luminance(fg);
          const l2 = luminance(bg);
          const lighter = Math.max(l1, l2);
          const darker = Math.min(l1, l2);
          return (lighter + 0.05) / (darker + 0.05);
        }),
      { timeout: 2000 }
    )
    .toBeGreaterThanOrEqual(minRatio);
}

async function ensureDarkTheme(page: Page, enabled: boolean): Promise<void> {
  const isDark = await page.evaluate(() => document.body.classList.contains('dark'));
  if (isDark !== enabled) {
    await page.locator('#btn-toggle-theme').click();
  }
}

test.describe('P2 Accessibility semantics and keyboard validation', () => {
  test('table exposes ARIA grid semantics, sort state, virtualized row indices, and keyboard group toggle', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');

    const grid = page.locator('[data-widget-id="table-orders"] [role="grid"]');
    await expect(grid).toBeVisible();
    await expect(grid).toHaveAttribute('aria-rowcount', '19'); // 1 header + 18 data rows
    await expect(grid).toHaveAttribute('aria-colcount', '9'); // 1 select col + 8 data cols

    const unitsHeader = grid.locator('[role="columnheader"][data-pt-sort-key="units"]');
    await expect(unitsHeader).toHaveAttribute('aria-sort', 'none');
    await unitsHeader.focus();
    await page.keyboard.press('Enter');
    await expect(unitsHeader).toHaveAttribute('aria-sort', 'ascending');

    // Data rows carry role="row", aria-rowindex >= 2, aria-selected, and role="gridcell"
    const firstDataRow = grid.locator('.pt-table-viewport [role="row"]').first();
    await expect(firstDataRow).toHaveAttribute('aria-rowindex', '2');
    await expect(firstDataRow).toHaveAttribute('aria-selected', 'false');
    expect(await firstDataRow.locator('[role="gridcell"]').count()).toBe(9);

    // 50K-row table: switch to Table product, keyboard Home/End + group toggle via Enter
    await selectProduct(page, 'table');
    await page.locator('#chk-group-region').check();
    const bigGrid = page.locator('#standalone-table [role="grid"]');
    const firstGroupRow = bigGrid.locator('.pt-table-viewport [role="row"][aria-expanded]').first();
    await expect(firstGroupRow).toHaveAttribute('aria-expanded', 'true');

    await bigGrid.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(firstGroupRow).toHaveAttribute('aria-expanded', 'false');
  });

  test('charts expose role="img", <title>, <desc>, and keyboard-activatable elements', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');

    const regionSvg = page.locator('[data-widget-id="chart-region"] svg');
    await expect(regionSvg).toHaveAttribute('role', 'img');
    await expect(regionSvg.locator('title')).toHaveText('bar chart');
    await expect(regionSvg.locator('desc')).toContainText('categories across 1 visible series');

    const donutSvg = page.locator('[data-widget-id="chart-category"] svg');
    await expect(donutSvg).toHaveAttribute('role', 'img');
    await expect(donutSvg.locator('title')).toHaveText('Donut chart');
    await expect(donutSvg.locator('desc')).toContainText('slices totaling');

    // Keyboard activation on first bar triggers cross-filter
    const firstBar = regionSvg.locator('rect[role="button"][tabindex="0"]').first();
    await firstBar.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.pd-filter-pill')).toContainText('region: North');
    await page.getByRole('button', { name: 'Clear Filters' }).click();
  });

  test('edit mode announces keyboard move/resize and Escape closes inspector with focus restoration', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');
    await page.locator('[data-pd-focus-key="mode"]').click();

    const kpiCard = page.locator('section.pd-widget[data-widget-id="kpi-revenue"]');
    const liveRegion = page.locator('.pd-root .pd-sr-only[role="status"][aria-live="polite"]');

    // Open inspector via Enter, then close via Escape and confirm focus restores to card
    await kpiCard.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.pd-inspector')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.pd-inspector')).toBeHidden();
    await expect(kpiCard).toBeFocused();
    await expect(liveRegion).toContainText('Closed widget settings.');

    // Keyboard resize announces new size
    await page.keyboard.press('Shift+ArrowRight');
    await expect(liveRegion).toContainText('Resized Total Revenue to 5 columns by 2 rows.');

    // Keyboard move announces new grid position
    await page.keyboard.press('ArrowRight');
    await expect(liveRegion).toContainText('Moved Total Revenue to column 2, row 1.');
  });

  test('top Products and Docs dropdown menus support keyboard navigation and Escape focus restoration', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');

    const productsBtn = page.locator('#btn-products-menu');
    const productsMenu = page.locator('#products-dropdown-menu');
    await productsBtn.focus();
    await page.keyboard.press('Enter');
    await expect(productsMenu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(productsMenu).toBeHidden();
    await expect(productsBtn).toBeFocused();

    const docsBtn = page.locator('#btn-docs-menu');
    const docsMenu = page.locator('#docs-dropdown-menu');
    await docsBtn.focus();
    await page.keyboard.press('ArrowDown');
    await expect(docsMenu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(docsMenu).toBeHidden();
    await expect(docsBtn).toBeFocused();
  });

  test('geoMap and Sankey expose ARIA semantics, keyboard pan/zoom/selection, and accessible light/dark contrast', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('http://127.0.0.1:4173/#example/standalone-geo-map');
    const mapBox = page.locator('#standalone-geo-map');
    await mapBox.scrollIntoViewIfNeeded();
    const mapSvg = mapBox.locator('svg[role="img"]');
    await expect(mapSvg).toBeVisible();
    await expect(mapSvg.locator('title')).toHaveText('Geographic choropleth map');
    await expect(mapSvg.locator('desc')).not.toBeEmpty();

    const zoomInBtn = mapBox.locator('[data-pc-geo-zoom-in="true"]');
    const zoomResetBtn = mapBox.locator('[data-pc-geo-zoom-reset="true"]');
    const diagEl = mapBox.locator('[data-pc-geo-diagnostics="true"]');
    await expect(mapBox.locator('[data-pc-geo-zoom-controls="true"]')).toBeVisible();
    await expectContrastAtLeast(zoomInBtn, 4.5);
    await expectContrastAtLeast(diagEl, 4.5);

    await zoomInBtn.focus();
    await page.keyboard.press('Enter');
    expect(Number(await mapSvg.getAttribute('data-pc-geo-scale'))).toBeGreaterThan(1.1);
    await zoomResetBtn.focus();
    await page.keyboard.press('Enter');
    await expect(mapSvg).toHaveAttribute('data-pc-geo-scale', '1.00');

    await mapBox.locator('[data-pc-geo-region="North America"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#geomap-summary')).toContainText('Selected region: North America');

    await ensureDarkTheme(page, true);
    await expectContrastAtLeast(zoomInBtn, 4.5);
    await expectContrastAtLeast(diagEl, 4.5);
    await ensureDarkTheme(page, false);

    // Sankey inside #studio/workspace-ops
    await page.goto('http://127.0.0.1:4173/#studio/workspace-ops');
    const sankeyWidget = page.locator('[data-widget-id="tpl-ops-flow"]');
    const sankeySvg = sankeyWidget.locator('svg[role="img"]');
    await expect(sankeySvg).toBeVisible();
    await expect(sankeySvg.locator('title')).toHaveText('Sankey flow diagram');
    await expect(sankeySvg.locator('desc')).not.toBeEmpty();

    const firstNode = sankeyWidget.locator('[data-pc-sankey-node]').first();
    await firstNode.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.pd-filter-pill')).toBeVisible();
    await page.getByRole('button', { name: 'Clear Filters' }).click();
    expect(errors).toEqual([]);
  });

  test('table filter popovers, side bar drawers, and status bar support keyboard navigation and light/dark contrast', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('http://127.0.0.1:4173/#example/standalone-filters-headers-table');
    const filtersDemo = page.locator('#standalone-filters-headers-table');
    await filtersDemo.scrollIntoViewIfNeeded();

    const filterBtn = filtersDemo.locator('[data-pt-filter-popover-btn="region"]');
    await filterBtn.focus();
    await page.keyboard.press('Enter');
    const popover = page.locator('[role="dialog"][data-pt-filter-popover="region"]');
    await expect(popover).toBeVisible();
    await expect(popover.locator('input[type="search"], [data-pt-set-value]').first()).toBeVisible();
    await expectContrastAtLeast(popover, 4.5);
    await page.keyboard.press('Escape');
    await expect(popover).toBeHidden();
    await expect(filterBtn).toBeFocused();

    // Workspace table Side Bar & Status Bar
    await page.goto('http://127.0.0.1:4173/#example/standalone-workspace-table');
    const workspace = page.locator('#standalone-workspace-table');
    await workspace.scrollIntoViewIfNeeded();
    const statusBar = workspace.locator('[data-pt-status-bar="true"]');
    const sideTabFilters = workspace.locator('[data-pt-side-tab="filters"]');
    const sideTabCols = workspace.locator('[data-pt-side-tab="columns"]');
    await expect(statusBar).toBeVisible();

    await sideTabFilters.focus();
    await page.keyboard.press('Enter');
    await expect(workspace.locator('[data-pt-side-bar-drawer="filters"]')).toBeVisible();
    await sideTabCols.focus();
    await page.keyboard.press('Enter');
    const colsDrawer = workspace.locator('[data-pt-side-bar-drawer="columns"]');
    await expect(colsDrawer).toBeVisible();

    const firstSideBtn = colsDrawer.locator('button').first();
    await expectContrastAtLeast(firstSideBtn, 4.5);
    await expectContrastAtLeast(statusBar, 4.5);

    await ensureDarkTheme(page, true);
    await expectContrastAtLeast(firstSideBtn, 4.5);
    await expectContrastAtLeast(statusBar, 4.5);
    await ensureDarkTheme(page, false);
    expect(errors).toEqual([]);
  });

  test('Studio Formula Bar announces preview and validation errors and meets light/dark contrast', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('http://127.0.0.1:4173/#studio/workspace-ops');
    await page.locator('[data-pd-focus-key="mode"]').click();
    await page.locator('[data-widget-id="tpl-ops-table"] .pd-widget-header').click();

    const bar = page.locator('[data-pd-formula-bar="true"]');
    await expect(bar).toBeVisible();
    await expect(bar.locator('[aria-label="Formula target scope"]')).toBeVisible();
    const nameInput = bar.locator('[aria-label="Formula column name"]');
    const exprInput = bar.locator('[aria-label="Formula expression"]');
    const statusEl = bar.locator('[data-pd-formula-status="true"][aria-live="polite"]');
    const applyBtn = bar.locator('[data-pd-formula-apply="true"]');

    await nameInput.fill('marginDelta');
    await exprInput.fill('unknown_col + 1');
    await expect(statusEl).toContainText('Unknown field(s): unknown_col');
    await expect(applyBtn).toBeDisabled();
    await expectContrastAtLeast(statusEl, 4.5);

    await exprInput.fill('round(revenue * 0.25, 0)');
    await expect(statusEl).toContainText('Preview:');
    await expect(applyBtn).toBeEnabled();
    await expectContrastAtLeast(statusEl, 4.5);

    await ensureDarkTheme(page, true);
    await expectContrastAtLeast(nameInput, 4.5);
    await expectContrastAtLeast(exprInput, 4.5);
    await expectContrastAtLeast(statusEl, 4.5);
    await ensureDarkTheme(page, false);
    expect(errors).toEqual([]);
  });

  test('<pallattu-ingest> and <pallattu-export> provide accessible alerts, focus restoration, and light/dark contrast', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('http://127.0.0.1:4173/');
    await selectProduct(page, 'ingest');
    await page.locator('#btn-ingest-sample-csv').click();

    const wizard = page.locator('#ingest-wizard-mount .pi-root');
    await expect(wizard).toBeVisible();
    const orderSelect = wizard.locator('[data-pi-source-header="Order #"]');
    await orderSelect.selectOption('');
    const alertEl = wizard.locator('[role="alert"]');
    await expect(alertEl).toContainText('Missing required fields: orderId');
    await expectContrastAtLeast(alertEl, 4.5);

    await ensureDarkTheme(page, true);
    await expectContrastAtLeast(alertEl, 4.5);
    await expectContrastAtLeast(orderSelect, 4.5);
    await ensureDarkTheme(page, false);

    // Export UI & <pallattu-export> Web Component
    await selectProduct(page, 'export');
    const exportPanel = page.locator('#export-panel-mount .pe-ui-root');
    const exportWc = page.locator('#export-wc-demo .pe-ui-root');
    await expect(exportPanel).toBeVisible();
    await expect(exportWc).toBeVisible();

    await exportPanel.locator('[data-pe-role="mode"]').selectOption('server');
    const exportBtn = exportPanel.locator('[data-pe-role="export"]');
    await exportBtn.click();
    const cancelBtn = exportPanel.locator('[data-pe-role="cancel"]');
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.focus();
    await page.keyboard.press('Enter');
    const statusEl = exportPanel.locator('[role="status"]');
    await expect(statusEl).toContainText('Export cancelled.');
    await expect(exportBtn).toBeFocused();
    await expectContrastAtLeast(statusEl, 4.5);

    await ensureDarkTheme(page, true);
    await expectContrastAtLeast(statusEl, 4.5);
    await expectContrastAtLeast(exportWc.locator('[data-pe-role="format"]'), 4.5);
    await ensureDarkTheme(page, false);
    expect(errors).toEqual([]);
  });
});
