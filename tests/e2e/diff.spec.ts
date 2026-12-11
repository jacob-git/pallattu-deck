import { expect, test, type Locator } from '@playwright/test';

const DIFF_URL = 'http://127.0.0.1:4179/diff-only.html';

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

test.describe('Standalone PallattuDiff E2E & WCAG 2.2 AA (@pallattu/diff)', () => {
  test('renders table/json/text diffs, toggles layout/filter, jumps changes by keyboard, and applies approvals with undo/redo', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(DIFF_URL);
    const host = page.locator('#mount');
    await host.locator('.pdiff-root').waitFor();

    const m0 = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(m0.hasStudioCss).toBe(false);
    expect(m0.kind).toBe('table');
    expect(m0.pendingCount).toBe(3);

    // Side-by-side -> Unified -> Side-by-side
    await expect(host.locator('.pdiff-split')).toHaveCount(3);
    await host.locator('button[data-action="set-layout"][data-layout="unified"]').click();
    await expect(host.locator('.pdiff-split')).toHaveCount(0);
    await host.locator('button[data-action="set-layout"][data-layout="side-by-side"]').click();

    // Filter to Added -> only 1 item shown
    await host.locator('button[data-action="set-filter"][data-filter="added"]').click();
    await expect(host.locator('.pdiff-item')).toHaveCount(1);
    await host.locator('button[data-action="set-filter"][data-filter="all"]').click();
    await expect(host.locator('.pdiff-item')).toHaveCount(3);

    // Keyboard navigation (`n`) and accept (`a`)
    await host.locator('.pdiff-root').focus();
    const firstId = m0.focusedChangeId;
    await page.keyboard.press('n');
    const afterNext = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterNext.focusedChangeId).not.toBe(firstId);

    await page.keyboard.press('a');
    const afterKeyAccept = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterKeyAccept.acceptedCount).toBe(1);
    expect(afterKeyAccept.canUndo).toBe(true);

    // Undo and Accept All
    await host.locator('button[data-action="undo"]').click();
    const afterUndo = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterUndo.acceptedCount).toBe(0);

    await host.locator('button[data-action="accept-all"]').click();
    const afterAcceptAll = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterAcceptAll.acceptedCount).toBe(3);
    expect(afterAcceptAll.mergedRowIds).toEqual([1, 3, 4]);

    // Switch to JSON diff and Text diff modes cleanly
    await page.locator('#btn-kind-json').click();
    await expect(host.locator('.pdiff-item')).toHaveCount(2);
    await page.locator('#btn-kind-text').click();
    await expect(host.locator('.pdiff-item')).toHaveCount(1);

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

    await page.goto(DIFF_URL);
    const host = page.locator('#mount');
    await host.locator('.pdiff-root').waitFor();

    await expectContrastAtLeast(host.locator('.pdiff-btn[aria-pressed="true"]').first());
    await expectContrastAtLeast(host.locator('.pdiff-pill-add').first());
    await expectContrastAtLeast(host.locator('.pdiff-pill-rem').first());
    await expectContrastAtLeast(host.locator('.pdiff-pill-mod').first());

    await page.locator('#btn-theme').click();
    await expect(host.locator('.pdiff-root')).toHaveAttribute('data-theme', 'dark');
    await expectContrastAtLeast(host.locator('.pdiff-btn[aria-pressed="true"]').first());
    await expectContrastAtLeast(host.locator('.pdiff-pill-add').first());
    await expectContrastAtLeast(host.locator('.pdiff-pill-rem').first());
    await expectContrastAtLeast(host.locator('.pdiff-pill-mod').first());

    await page.locator('#btn-rtl').click();
    await expect(host.locator('.pdiff-root')).toHaveAttribute('dir', 'rtl');

    await page.locator('#btn-remount').click();
    await expect(host.locator('.pdiff-root')).toHaveCount(1);
    const mRemount = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(mRemount.remountCycles).toBe(3);

    // <pallattu-diff> Web Component mounts, emits pdiff-decision, and preserves decision across reconnect
    const wcHost = page.locator('#diff-wc');
    await expect(wcHost.locator('.pdiff-root')).toHaveCount(1);
    await wcHost.locator('button[data-action="accept"]').first().click();
    const wcBefore = JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}');
    expect(wcBefore.wcMounted).toBe(true);
    expect(wcBefore.wcEvents).toBe(1);

    await page.locator('#btn-wc-reconnect').click();
    const wcAfter = JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}');
    expect(wcAfter.wcMounted).toBe(true);
    expect(wcAfter.wcReconnectAccepted).toBe(1);

    expect(consoleErrors).toEqual([]);
  });
});
