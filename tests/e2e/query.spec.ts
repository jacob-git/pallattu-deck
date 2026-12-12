import { expect, test, type Locator } from '@playwright/test';

const QUERY_URL = 'http://127.0.0.1:4179/query-only.html';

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
            document.body.getAttribute('data-theme') === 'dark';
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
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        }),
      { timeout: 2000 }
    )
    .toBeGreaterThanOrEqual(minRatio);
}

test.describe('Standalone PallattuQuery E2E & WCAG 2.2 AA (@pallattu/query)', () => {
  test('renders nested rules, loads async options, reorders via keyboard/buttons, toggles compact chips, and undoes/redoes', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(QUERY_URL);
    const host = page.locator('#mount');
    await host.locator('.pq-root').waitFor();

    // Async option loader resolves options for rule r1 (`status`)
    const statusValueSelect = host.locator('select[data-role="rule-value"][data-node-id="r1"]');
    await expect(statusValueSelect.locator('option')).toHaveCount(3);
    await expect(statusValueSelect).toHaveValue('open');

    const m0 = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(m0.hasStudioCss).toBe(false);
    expect(m0.matchedIds).toEqual([1]);
    expect(m0.sql.sql).toBe('(LOWER("orders"."status") = LOWER($1) AND "orders"."amount" >= $2)');
    expect(m0.sql.params).toEqual(['open', 1000]);

    // Switch root combinator to OR -> matches open OR amount>=1000 (ids 1 and 3)
    await host.locator('button[data-action="set-combinator"][data-combinator="or"]').first().click();
    const afterOr = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterOr.matchedIds).toEqual([1, 3]);

    // Reorder r2 up using Move up button
    await host.locator('.pq-rule[data-node-id="r2"] button[data-action="move-up"]').click();
    const afterMoveUp = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterMoveUp.childIds).toEqual(['r2', 'r1']);

    // Keyboard Alt+ArrowUp reorders r1 back above r2
    await host.locator('select[data-role="rule-field"][data-node-id="r1"]').focus();
    await page.keyboard.press('Alt+ArrowUp');
    const afterAltUp = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterAltUp.childIds).toEqual(['r1', 'r2']);

    // Undo / Redo via toolbar
    await host.locator('button[data-action="undo"]').click();
    const afterUndo = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterUndo.childIds).toEqual(['r2', 'r1']);
    expect(afterUndo.canRedo).toBe(true);

    await host.locator('button[data-action="redo"]').click();
    const afterRedo = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterRedo.childIds).toEqual(['r1', 'r2']);

    // Add nested group and add rule with relativeDate preset
    await host.locator('button[data-action="add-group"]').first().click();
    const nestedGroup = host.locator('.pq-group[data-depth="2"]');
    await expect(nestedGroup).toBeVisible();
    await nestedGroup.locator('button[data-action="add-rule"]').click();
    const thirdRule = nestedGroup.locator('.pq-rule').first();
    await thirdRule.locator('select[data-role="rule-field"]').selectOption('createdAt');
    await thirdRule.locator('select[data-role="rule-operator"]').selectOption('relativeDate');
    await expect(thirdRule.locator('select[data-role="rule-value"]')).toHaveValue('last_7_days');

    // Toggle Compact chips mode & remove a chip
    await host.locator('button[data-action="toggle-mode"]').click();
    await expect(host.locator('.pq-chip')).toHaveCount(3);
    await host.locator('.pq-chip-remove').first().click();
    await expect(host.locator('.pq-chip')).toHaveCount(2);

    // Back to full builder
    await host.locator('button[data-action="toggle-mode"]').click();
    await expect(host.locator('.pq-group')).toHaveCount(2);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('passes WCAG 2.2 AA contrast in light & dark themes, RTL, and clean remounts', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(QUERY_URL);
    const host = page.locator('#mount');
    await host.locator('.pq-root').waitFor();

    // Light theme WCAG >= 4.5:1
    await expectContrastAtLeast(host.locator('.pq-btn-primary').first());
    await expectContrastAtLeast(host.locator('.pq-btn[aria-pressed="true"]').first());
    await expectContrastAtLeast(host.locator('.pq-summary'));
    await expectContrastAtLeast(host.locator('select[data-role="rule-field"]').first());

    // Dark theme WCAG >= 4.5:1
    await page.locator('#btn-theme').click();
    await expect(host.locator('.pq-root')).toHaveAttribute('data-theme', 'dark');
    await expectContrastAtLeast(host.locator('.pq-btn-primary').first());
    await expectContrastAtLeast(host.locator('.pq-btn[aria-pressed="true"]').first());
    await expectContrastAtLeast(host.locator('.pq-summary'));
    await expectContrastAtLeast(host.locator('select[data-role="rule-field"]').first());

    // RTL check
    await page.locator('#btn-rtl').click();
    await expect(host.locator('.pq-root')).toHaveAttribute('dir', 'rtl');

    // 3x mount/destroy leak check
    await page.locator('#btn-remount').click();
    await expect(host.locator('.pq-root')).toHaveCount(1);
    const mRemount = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(mRemount.remountCycles).toBe(3);

    // <pallattu-query> Web Component mounts, emits pq-change, and preserves rules across DOM reconnect
    const wcHost = page.locator('#query-wc');
    await expect(wcHost.locator('.pq-root')).toHaveCount(1);
    await wcHost.locator('button[data-action="add-rule"]').first().click();
    const wcBefore = JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}');
    expect(wcBefore.wcMounted).toBe(true);
    expect(wcBefore.wcEvents).toBe(1);

    await page.locator('#btn-wc-reconnect').click();
    const wcAfter = JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}');
    expect(wcAfter.wcMounted).toBe(true);
    expect(wcAfter.wcReconnectCount).toBe(2);

    expect(consoleErrors).toEqual([]);
  });
});
