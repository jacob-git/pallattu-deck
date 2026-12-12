import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Read-Only Gantt Chart Family (@pallattu/charts)', () => {
  test('renders gantt bars, progress fills, milestone diamond, today marker, tooltips, keyboard select, and code tab', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.locator('#btn-products-menu').click();
    await page.locator('#products-dropdown-menu [data-product-nav="charts"]').click();

    const gantt = page.locator('#standalone-gantt');
    await expect(gantt.locator('svg')).toBeVisible();
    await expect(gantt.locator('svg title')).toHaveText('Q1 Delivery Gantt Timeline');
    await expect(gantt.locator('svg desc')).toContainText('5 tasks (1 milestones)');
    await expect(gantt.locator('[data-pc-gantt-bar]')).toHaveCount(4);
    await expect(gantt.locator('[data-pc-gantt-progress]')).toHaveCount(4);
    await expect(gantt.locator('[data-pc-gantt-milestone="Release Gate"]')).toHaveCount(1);
    await expect(gantt.locator('[data-pc-gantt-today="true"]')).toHaveCount(1);
    await expect(gantt.locator('[data-pc-gantt-legend="true"]')).toBeVisible();

    // Focus & keyboard select
    const firstBar = gantt.locator('[data-pc-gantt-bar="Architecture Spec"]');
    await firstBar.focus();
    await expect(gantt.locator('.pc-chart-tooltip')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('#gantt-status')).toContainText('Selected: Architecture Spec');

    // Toggle progress fills off/on
    await page.locator('#gantt-show-progress').uncheck();
    await expect(gantt.locator('[data-pc-gantt-progress]')).toHaveCount(0);
    await page.locator('#gantt-show-progress').check();
    await expect(gantt.locator('[data-pc-gantt-progress]')).toHaveCount(4);

    // Inline Code toggle
    await page.locator('[data-code-toggle="standalone-gantt"]').click();
    const card = gantt.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/charts/gantt');
    await expect(card.locator('.card-code-panel pre')).toContainText('createGanttChart');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
