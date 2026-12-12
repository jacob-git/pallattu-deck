import { expect, test, type Locator } from '@playwright/test';

const FORMS_URL = 'http://127.0.0.1:4179/forms-only.html';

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

test.describe('Standalone PallattuForm E2E & WCAG 2.2 AA (@pallattu/forms)', () => {
  test('validates wizard steps with focusable error summary, conditional visibility, repeatable arrays, async checks, drafts, and submit', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(FORMS_URL);
    const host = page.locator('#mount');
    await host.locator('.pfm-root').waitFor();

    const m0 = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(m0.hasStudioCss).toBe(false);
    expect(m0.stepIndex).toBe(0);
    expect(m0.totalSteps).toBe(2);

    // Conditional field hidden initially (`accountType === 'personal'`)
    await expect(host.locator('[data-field-path="companyName"]')).toHaveCount(0);

    // Attempt Next step with empty required `username` -> blocked with role="alert" summary
    await host.locator('button[data-action="next-step"]').click();
    const summary = host.locator('.pfm-error-summary[role="alert"]');
    await expect(summary).toBeVisible();
    await expect(host.locator('.pfm-err-link')).toHaveCount(1);

    // Click error summary link -> focuses invalid field
    await host.locator('.pfm-err-link[data-target-field="username"]').click();
    await expect(host.locator('[data-field-path="username"]')).toBeFocused();

    // Switch accountType to business -> conditional `companyName` becomes visible
    await host.locator('select[data-field-path="accountType"]').selectOption('business');
    await expect(host.locator('[data-field-path="companyName"]')).toBeVisible();

    // Fill companyName + async-failing username "taken" -> blocked by async validator
    await host.locator('input[data-field-path="companyName"]').fill('Pallattu Corp');
    await host.locator('input[data-field-path="username"]').fill('taken');
    await host.locator('button[data-action="next-step"]').click();
    await expect(host.locator('.pfm-error-summary')).toContainText('already taken');

    // Fix username and advance to step 2
    await host.locator('input[data-field-path="username"]').fill('ada_lovelace');
    await host.locator('button[data-action="next-step"]').click();
    await expect
      .poll(async () => JSON.parse((await page.locator('#metrics').textContent()) || '{}').stepIndex)
      .toBe(1);

    // Save draft manually & verify autosave / draft hook
    await host.locator('button[data-action="save-draft"]').click();
    await expect
      .poll(async () => JSON.parse((await page.locator('#metrics').textContent()) || '{}').draftSaveCount)
      .toBeGreaterThanOrEqual(1);

    // Step 2 repeatable array: add 2 items, edit emails, reorder first/second, remove one
    await host.locator('button[data-action="array-add"][data-field-name="members"]').click();
    await host.locator('button[data-action="array-add"][data-field-name="members"]').click();
    await host.locator('input[data-field-path="members[0].email"]').fill('first@example.com');
    await host.locator('input[data-field-path="members[1].email"]').fill('second@example.com');

    // Move item 1 up so second@example.com becomes index 0
    await host.locator('button[data-action="array-up"][data-index="1"]').click();
    await expect(host.locator('input[data-field-path="members[0].email"]')).toHaveValue('second@example.com');

    // Remove second row -> 1 valid member remains
    await host.locator('button[data-action="array-remove"][data-index="1"]').click();
    await expect(host.locator('.pfm-array-item')).toHaveCount(1);

    // Submit final step -> onSubmit fires with full payload
    await host.locator('button[data-action="submit"]').click();
    await expect
      .poll(async () => JSON.parse((await page.locator('#metrics').textContent()) || '{}').submitCount)
      .toBe(1);

    const mEnd = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(mEnd.lastSubmitted.companyName).toBe('Pallattu Corp');
    expect(mEnd.lastSubmitted.username).toBe('ada_lovelace');
    expect(mEnd.lastSubmitted.members).toHaveLength(1);
    expect(mEnd.lastSubmitted.members[0].email).toBe('second@example.com');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('maintains WCAG 2.2 AA contrast in light & dark themes, RTL layout, and 3x remounts cleanly', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(FORMS_URL);
    const host = page.locator('#mount');
    await host.locator('.pfm-root').waitFor();

    // Trigger error summary to check error banner contrast in both themes
    await host.locator('button[data-action="next-step"]').click();
    await expect(host.locator('.pfm-error-summary')).toBeVisible();

    // Light mode contrast >= 4.5:1
    await expectContrastAtLeast(host.locator('.pfm-btn-primary'));
    await expectContrastAtLeast(host.locator('.pfm-step-pill[aria-current="step"]'));
    await expectContrastAtLeast(host.locator('.pfm-error-summary h3'));
    await expectContrastAtLeast(host.locator('.pfm-input').first());

    // Dark mode contrast >= 4.5:1
    await page.locator('#btn-theme').click();
    await expect(host.locator('.pfm-root')).toHaveAttribute('data-theme', 'dark');
    await expectContrastAtLeast(host.locator('.pfm-btn-primary'));
    await expectContrastAtLeast(host.locator('.pfm-step-pill[aria-current="step"]'));
    await expectContrastAtLeast(host.locator('.pfm-error-summary h3'));
    await expectContrastAtLeast(host.locator('.pfm-input').first());

    // RTL toggle
    await page.locator('#btn-dir').click();
    await expect(host.locator('.pfm-root')).toHaveAttribute('dir', 'rtl');

    // 3x remounts preserving state cleanly
    for (let i = 0; i < 3; i++) {
      await page.locator('#btn-remount').click();
    }
    const m = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(m.remountCount).toBe(3);

    // <pallattu-form> Web Component mount, pfm-change event, and reconnect state preservation
    const wcHost = page.locator('#forms-wc');
    await wcHost.locator('.pfm-root').waitFor();
    await wcHost.locator('input[data-field-path="orgName"]').fill('Pallattu Labs');
    await expect
      .poll(async () => JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}').wcEvents)
      .toBeGreaterThanOrEqual(1);

    await page.locator('#btn-wc-reconnect').click();
    await wcHost.locator('.pfm-root').waitFor();
    const wcAfter = JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}');
    expect(wcAfter.wcMounted).toBe(true);
    expect(wcAfter.wcReconnectOrg).toBe('Pallattu Labs');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('invalidates pending async validation on edits, schema updates, and teardown', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');

    const results = await page.evaluate(async () => {
      const { PallattuForm, FORMS_SCHEMA_VERSION } = await import('/packages/forms/src/index.ts');

      const runEditDuringAsync = async () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        let resolveValidation: ((err: string | null) => void) | null = null;
        const submitted: Array<Record<string, unknown>> = [];

        const form = new PallattuForm(container, {
          schema: {
            schemaVersion: FORMS_SCHEMA_VERSION,
            fields: [
              {
                name: 'code',
                label: 'Code',
                type: 'text',
                defaultValue: 'good',
                asyncValidate: (val) =>
                  new Promise((resolve) => {
                    if (val === 'good') resolveValidation = resolve;
                    else resolve('Invalid code.');
                  }),
              },
            ],
          },
          onSubmit: (ev) => submitted.push(ev.values),
        });

        const submitPromise = form.submit();
        await Promise.resolve();

        const input = container.querySelector<HTMLInputElement>('input[data-field-path="code"]')!;
        input.value = 'bad';
        input.dispatchEvent(new Event('input', { bubbles: true }));

        resolveValidation?.(null);
        const ok = await submitPromise;
        form.destroy();
        container.remove();
        return { ok, submittedCount: submitted.length };
      };

      const runDestroyDuringAsync = async () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        let resolveValidation: ((err: string | null) => void) | null = null;
        const submitted: Array<Record<string, unknown>> = [];

        const form = new PallattuForm(container, {
          schema: {
            schemaVersion: FORMS_SCHEMA_VERSION,
            fields: [
              {
                name: 'code',
                label: 'Code',
                type: 'text',
                defaultValue: 'good',
                asyncValidate: () =>
                  new Promise((resolve) => {
                    resolveValidation = resolve;
                  }),
              },
            ],
          },
          onSubmit: (ev) => submitted.push(ev.values),
        });

        const submitPromise = form.submit();
        await Promise.resolve();
        form.destroy();
        resolveValidation?.(null);
        const ok = await submitPromise;
        container.remove();
        return { ok, submittedCount: submitted.length };
      };

      const runSchemaChangeDuringAsync = async () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        let resolveValidation: ((err: string | null) => void) | null = null;
        const submitted: Array<Record<string, unknown>> = [];

        const form = new PallattuForm(container, {
          schema: {
            schemaVersion: FORMS_SCHEMA_VERSION,
            fields: [
              {
                name: 'code',
                label: 'Code',
                type: 'text',
                defaultValue: 'good',
                asyncValidate: () =>
                  new Promise((resolve) => {
                    resolveValidation = resolve;
                  }),
              },
            ],
          },
          onSubmit: (ev) => submitted.push(ev.values),
        });

        const submitPromise = form.submit();
        await Promise.resolve();
        form.update({
          schema: {
            schemaVersion: FORMS_SCHEMA_VERSION,
            fields: [{ name: 'other', label: 'Other', type: 'text', defaultValue: 'x' }],
          },
        });
        resolveValidation?.(null);
        const ok = await submitPromise;
        form.destroy();
        container.remove();
        return { ok, submittedCount: submitted.length };
      };

      const runCleanSubmit = async () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const submitted: Array<Record<string, unknown>> = [];

        const form = new PallattuForm(container, {
          schema: {
            schemaVersion: FORMS_SCHEMA_VERSION,
            fields: [
              {
                name: 'code',
                label: 'Code',
                type: 'text',
                defaultValue: 'good',
                asyncValidate: async (v) => (v === 'good' ? null : 'Bad'),
              },
            ],
          },
          onSubmit: (ev) => submitted.push(ev.values),
        });

        const ok = await form.submit();
        form.destroy();
        container.remove();
        return { ok, submitted };
      };

      return {
        editDuringAsync: await runEditDuringAsync(),
        destroyDuringAsync: await runDestroyDuringAsync(),
        schemaChangeDuringAsync: await runSchemaChangeDuringAsync(),
        cleanSubmit: await runCleanSubmit(),
      };
    });

    expect(results.editDuringAsync).toEqual({ ok: false, submittedCount: 0 });
    expect(results.destroyDuringAsync).toEqual({ ok: false, submittedCount: 0 });
    expect(results.schemaChangeDuringAsync).toEqual({ ok: false, submittedCount: 0 });
    expect(results.cleanSubmit).toEqual({ ok: true, submitted: [{ code: 'good' }] });
  });
});
