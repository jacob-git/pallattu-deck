import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Docs Portal, Interactive Theme Builder, and Quick Search', () => {
  test('renders docs pages from sidebar, supports deep links, and interactive theme builder works live', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // Navigate to Getting Started doc: demo hero banner should hide and TOC should appear
    await page.locator('[data-doc="getting-started"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Getting Started');
    await expect(page.locator('.hero')).toBeHidden();
    await expect(page.locator('.docs-toc')).toBeVisible();
    expect(page.url()).toContain('#docs/getting-started');

    // Navigate to Theming & Builder
    await page.locator('[data-doc="theming-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Theming & Brand Builder');
    await expect(page.locator('#docs-theme-builder-host .tb-preview svg')).toBeVisible();
    await expect(page.locator('#docs-theme-builder-host .pt-table-root')).toBeVisible();

    // Change density to compact and verify preview table row height + generated TS snippet update
    await page.locator('[data-tb="density"]').selectOption('compact');
    await expect(page.locator('[data-tb-code]')).toContainText("density: 'compact'");
    const previewRowHeight = await page
      .locator('#docs-theme-builder-host [role="row"][aria-rowindex="2"]')
      .evaluate((el) => (el as HTMLElement).style.height);
    expect(previewRowHeight).toBe('30px');

    // Apply custom theme to entire demo
    await page.locator('[data-tb-action="apply-site"]').click();
    await expect(page.locator('#deck-mount .pd-root')).toHaveAttribute('data-density', 'compact');

    // Deep link reload directly into Capability Matrix
    await page.goto(`${DEV_BASE}#docs/matrix`);
    await expect(page.locator('#docs-content-root h2')).toHaveText(
      'Capability & Performance Matrix'
    );

    expect(errors).toEqual([]);
  });

  test('quick search modal filters API symbols and jumps directly to the matching doc', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // Open via top bar button
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();

    // Search for an API option and press Enter
    await page.locator('#quick-search-input').fill('remoteRowSource');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText(
      'remoteRowSource'
    );
    await page.locator('#quick-search-input').press('Enter');

    await expect(page.locator('#quick-search-modal')).not.toBeVisible();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Rows & Data Model API');
    await expect(page.locator('.sidebar-group[data-doc-group="table-api"]')).toHaveClass(/open/);
  });

  test('collapsible Table, Charts, and Studio API submenus expand on navigation and switch TS/React tabs', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    const tableGroup = page.locator('.sidebar-group[data-doc-group="table-api"]');
    const chartsGroup = page.locator('.sidebar-group[data-doc-group="charts-api"]');
    const studioGroup = page.locator('.sidebar-group[data-doc-group="studio-api"]');

    // All API submenus start collapsed
    await expect(tableGroup).not.toHaveClass(/open/);
    await expect(chartsGroup).not.toHaveClass(/open/);
    await expect(studioGroup).not.toHaveClass(/open/);

    // Open Table API -> expands Table submenu and shows TS + React code tabs
    await page.locator('[data-doc="table-api"]').click();
    await expect(tableGroup).toHaveClass(/open/);
    await expect(chartsGroup).not.toHaveClass(/open/);
    await expect(page.locator('#docs-content-root h2')).toHaveText('Table API (@pallattu/table)');
    await page.locator('.docs-code-tab', { hasText: 'React' }).click();
    await expect(page.locator('.docs-code-block pre').first()).toContainText('@pallattu/react/table');

    // Navigate to Table Columns API subpage
    await page.locator('[data-doc="table-columns-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Columns API');
    await expect(page.locator('#docs-content-root .docs-breadcrumb')).toContainText('Table API');

    // Open Charts API -> collapses Table submenu, expands Charts submenu
    await page.locator('[data-doc="charts-api"]').click();
    await expect(tableGroup).not.toHaveClass(/open/);
    await expect(chartsGroup).toHaveClass(/open/);
    await page.locator('[data-doc="charts-axes-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Axes, Scales & Formatting API');

    // Deep link directly into Studio Modeling & Widgets subpage
    await page.goto(`${DEV_BASE}#docs/studio-modeling-widgets-api`);
    await expect(studioGroup).toHaveClass(/open/);
    await expect(chartsGroup).not.toHaveClass(/open/);
    await expect(page.locator('#docs-content-root h2')).toHaveText(
      'Semantic Modeling, Async Sources & Custom Widgets'
    );
  });

  test('every demo card exposes an inline </> Code toggle with TypeScript and React tabs', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // Studio code toggle
    await page.locator('[data-code-toggle="deck-mount"]').click();
    await expect(page.locator('#studio-code-panel')).toBeVisible();
    await expect(page.locator('#studio-code-panel pre')).toContainText('PallattuDeck');
    await page.locator('#studio-code-panel .card-code-tab', { hasText: 'React' }).click();
    await expect(page.locator('#studio-code-panel pre')).toContainText('PallattuDeckView');

    // Charts tab: Waterfall card code toggle
    await page.locator('[data-tab="charts"]').click();
    const wfToggle = page.locator('[data-code-toggle="standalone-waterfall"]');
    await wfToggle.click();
    await expect(wfToggle).toHaveAttribute('aria-expanded', 'true');

    // Table tab: new Data Grid examples mount and expose </> Code toggles
    await page.locator('[data-tab="table"]').click();
    await expect(page.locator('#standalone-grouped-table .pt-table-root')).toBeVisible();
    await expect(page.locator('#standalone-stream-table .pt-table-root')).toBeVisible();
    await expect(page.locator('#standalone-remote-table .pt-table-root')).toBeVisible();
    await expect(page.locator('#standalone-custom-table .pt-table-root')).toBeVisible();
    const remoteCodeToggle = page.locator('[data-code-toggle="standalone-remote-table"]');
    await remoteCodeToggle.click();
    await expect(remoteCodeToggle).toHaveAttribute('aria-expanded', 'true');

    // Clicking a sidebar example opens a dedicated single-example page without scrolling
    await page.locator('[data-scroll-target="standalone-remote-table"]').click();
    expect(page.url()).toContain('#example/standalone-remote-table');
    await expect(page.locator('.hero')).toBeHidden();
    await expect(page.locator('#btn-back-to-gallery')).toBeVisible();
    await expect(page.locator('#standalone-remote-table')).toBeVisible();
    await expect(page.locator('#standalone-tree-table')).toBeHidden();

    // Returning to gallery restores all Data Grid cards
    await page.locator('#btn-back-to-gallery').click();
    await expect(page.locator('#standalone-tree-table')).toBeVisible();

    // Layout tab: Layout card code toggle
    await page.locator('[data-tab="layout"]').click();
    const layoutToggle = page.locator('[data-code-toggle="standalone-layout"]');
    await layoutToggle.click();
    await expect(layoutToggle).toHaveAttribute('aria-expanded', 'true');
  });
});
