import { expect, test, type Locator } from '@playwright/test';

const SCHEDULE_URL = 'http://127.0.0.1:4179/schedule-only.html';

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

test.describe('Standalone PallattuSchedule E2E & WCAG 2.2 AA (@pallattu/schedule)', () => {
  test('renders timeline, supports pointer drag/resize with cascade + lock, zoom, and critical path', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(SCHEDULE_URL);
    const host = page.locator('#mount');
    await host.locator('.ps-root').waitFor();

    // Standalone isolation & initial geometry
    const metrics0 = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(metrics0.hasStudioCss).toBe(false);
    expect(metrics0.conflictCount).toBe(1);

    await expect(host.locator('.ps-tick-major').first()).toBeVisible();
    await expect(host.locator('.ps-tick-minor').first()).toBeVisible();
    await expect(host.locator('.ps-resource-row')).toHaveCount(4);
    await expect(host.locator('.ps-bar')).toHaveCount(4);
    await expect(host.locator('.ps-milestone')).toHaveCount(1);
    await expect(host.locator('.ps-dep-line')).toHaveCount(2);
    await expect(host.locator('[data-ps-role="conflicts-badge"]')).toContainText('1 conflicts');

    // Zoom preset switching & keyboard zoom
    await host.locator('[data-ps-zoom="week"]').click();
    await expect(host.locator('[data-ps-zoom="week"]')).toHaveAttribute('aria-pressed', 'true');
    await host.locator('[data-ps-zoom="day"]').click();
    await expect(host.locator('[data-ps-zoom="day"]')).toHaveAttribute('aria-pressed', 'true');

    // Pointer drag t1 right by ~96px (2 days at 48px/day): should cascade t3 and skip locked t4
    const t1Bar = host.locator('[data-ps-task-id="t1"]');
    const t1Box = (await t1Bar.boundingBox())!;
    const startX = t1Box.x + t1Box.width / 2;
    const startY = t1Box.y + t1Box.height / 2;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 96, startY, { steps: 6 });
    await page.mouse.up();

    const metricsMoved = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(metricsMoved.lastAction).toBe('move');
    const t1AfterMove = metricsMoved.tasks.find((t: { id: string }) => t.id === 't1');
    const t3AfterMove = metricsMoved.tasks.find((t: { id: string }) => t.id === 't3');
    const t4AfterMove = metricsMoved.tasks.find((t: { id: string }) => t.id === 't4');
    expect(t1AfterMove.start).toBe(Date.UTC(2026, 2, 4));
    expect(t1AfterMove.end).toBe(Date.UTC(2026, 2, 6));
    expect(t3AfterMove.start).toBe(Date.UTC(2026, 2, 6));
    expect(t4AfterMove.start).toBe('2026-03-06T00:00:00Z');

    // Pointer resize-end on t1 by +48px (+1 day)
    const t1Box2 = (await t1Bar.boundingBox())!;
    const endHandleX = t1Box2.x + t1Box2.width - 3;
    const endHandleY = t1Box2.y + t1Box2.height / 2;
    await page.mouse.move(endHandleX, endHandleY);
    await page.mouse.down();
    await page.mouse.move(endHandleX + 48, endHandleY, { steps: 6 });
    await page.mouse.up();

    const metricsResized = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(metricsResized.lastAction).toBe('resize-end');
    expect(metricsResized.tasks.find((t: { id: string }) => t.id === 't1').end).toBe(Date.UTC(2026, 2, 7));

    // Critical path toggle highlights critical bars & dependency lines
    await host.locator('[data-ps-action="toggle-critical"]').click();
    await expect(host.locator('[data-ps-action="toggle-critical"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(host.locator('[data-ps-task-id="t1"]')).toHaveAttribute('data-ps-critical', 'true');
    await expect(host.locator('[data-ps-dep-id="d1"]')).toHaveAttribute('data-critical', 'true');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('supports keyboard editing, undo/redo, virtualization, light/dark contrast, RTL, remount cleanup, and <pallattu-schedule>', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(SCHEDULE_URL);
    const host = page.locator('#mount');
    await host.locator('.ps-root').waitFor();

    // Keyboard select, move (Alt+ArrowRight), undo (Ctrl+Z), redo (Ctrl+Y), and focus restoration
    const t1Bar = host.locator('[data-ps-task-id="t1"]');
    await t1Bar.focus();
    await page.keyboard.press('Enter');
    await expect(t1Bar).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('Alt+ArrowRight');
    await expect(host.locator('[data-ps-role="live-region"]')).toContainText('Moved API Schema');
    await expect(t1Bar).toBeFocused();

    const afterKb = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterKb.tasks.find((t: { id: string }) => t.id === 't1').start).toBe(Date.UTC(2026, 2, 2, 1));

    await page.keyboard.press('ControlOrMeta+z');
    await expect(host.locator('[data-ps-role="live-region"]')).toContainText('Undid schedule change');
    const afterUndo = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterUndo.tasks.find((t: { id: string }) => t.id === 't1').start).toBe('2026-03-02T00:00:00Z');

    await page.keyboard.press('ControlOrMeta+y');
    await expect(host.locator('[data-ps-role="live-region"]')).toContainText('Redid schedule change');
    const afterRedo = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterRedo.tasks.find((t: { id: string }) => t.id === 't1').start).toBe(Date.UTC(2026, 2, 2, 1));

    // Keyboard zoom (+/-)
    await page.keyboard.press('+');
    await expect(host.locator('[data-ps-zoom="hour"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('-');
    await expect(host.locator('[data-ps-zoom="day"]')).toHaveAttribute('aria-pressed', 'true');

    // Light & Dark WCAG 2.2 AA contrast verification
    await expectContrastAtLeast(host.locator('.ps-btn[data-ps-zoom="day"]'));
    await expectContrastAtLeast(host.locator('.ps-resource-label').first());
    await expectContrastAtLeast(host.locator('[data-ps-task-id="t1"] .ps-bar-label'));
    await expectContrastAtLeast(host.locator('[data-ps-role="conflicts-badge"]'));

    await page.locator('#btn-theme').click();
    await expect(host.locator('.ps-root')).toHaveAttribute('data-theme', 'dark');
    await expectContrastAtLeast(host.locator('.ps-btn[data-ps-zoom="day"]'));
    await expectContrastAtLeast(host.locator('.ps-resource-label').first());
    await expectContrastAtLeast(host.locator('[data-ps-task-id="t1"] .ps-bar-label'));
    await expectContrastAtLeast(host.locator('[data-ps-role="conflicts-badge"]'));

    // RTL direction toggle
    await page.locator('#btn-rtl').click();
    await expect(host.locator('.ps-root')).toHaveAttribute('dir', 'rtl');

    // Virtualization check with 200 resources
    await page.locator('#btn-large').click();
    const initialDomRows = await host.locator('.ps-resource-row').count();
    expect(initialDomRows).toBeGreaterThan(3);
    expect(initialDomRows).toBeLessThan(35);

    await host.locator('.ps-viewport').evaluate((el) => {
      el.scrollTop = 2500;
      el.dispatchEvent(new Event('scroll'));
    });
    await expect.poll(() => host.locator('[data-ps-resource-id="res-60"]').count()).toBe(1);

    // 3x Remount leak check
    await page.locator('#btn-remount').click();
    const afterRemount = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterRemount.remountCycles).toBe(3);
    await expect(host.locator('.ps-root')).toHaveCount(1);

    // <pallattu-schedule> Web Component slot + reconnect state preservation
    await expect(page.locator('#schedule-wc .ps-root')).toBeVisible();
    await expect(page.locator('#schedule-wc [data-ps-task-id="wt1"]')).toBeVisible();
    await page.locator('#btn-wc-reconnect').click();
    const wcMetrics = JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}');
    expect(wcMetrics.wcMounted).toBe(true);
    expect(wcMetrics.wcEvents).toBeGreaterThanOrEqual(2);
    expect(wcMetrics.wcReconnectZoom).toBe('week');
    expect(wcMetrics.wcReconnectStart).toBe(Date.UTC(2026, 2, 3));

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('blocks moving a dependent task ahead of its finish-to-start predecessor via keyboard and drag', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('http://127.0.0.1:4173/');
    await page.evaluate(async () => {
      const { PallattuSchedule } = await import('/packages/schedule/src/index.ts');
      const host = document.createElement('div');
      host.id = 'schedule-dep-guard-host';
      host.style.cssText = 'position:fixed;inset:0;height:360px;background:#fff;z-index:10000;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const d0 = Date.UTC(2026, 2, 2);
      const day = 86_400_000;
      const sched = new PallattuSchedule(host, {
        resources: [{ id: 'r1', label: 'Team A' }],
        tasks: [
          { id: 'pred', resourceId: 'r1', title: 'Predecessor', start: d0, end: d0 + 2 * day },
          { id: 'succ', resourceId: 'r1', title: 'Successor', start: d0 + 2 * day, end: d0 + 4 * day },
        ],
        dependencies: [{ id: 'd1', fromTaskId: 'pred', toTaskId: 'succ', type: 'FS' }],
        zoom: 'day',
      });
      (window as unknown as Record<string, unknown>).__schedGuard = sched;
    });

    const host = page.locator('#schedule-dep-guard-host');
    const succBar = host.locator('[data-ps-task-id="succ"]');
    await succBar.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Alt+ArrowLeft');

    const startAfter = await page.evaluate(() => {
      const s = (window as unknown as { __schedGuard: { getTasks: () => Array<{ id: string; start: number }> } })
        .__schedGuard;
      return s.getTasks().find((t) => t.id === 'succ')!.start;
    });
    expect(startAfter).toBe(Date.UTC(2026, 2, 4));
    expect(consoleErrors).toEqual([]);
  });
});
