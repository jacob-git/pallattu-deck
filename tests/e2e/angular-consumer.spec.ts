import { expect, test } from '@playwright/test';

const HARNESS_URL = 'http://127.0.0.1:4173/tests/e2e/fixtures/angular-harness.html';

test('Angular standalone adapters run outside NgZone, emit zone-aware outputs, handle @Input updates, and clean up on destroy', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(HARNESS_URL);
  const result = await page.evaluate(() => window.__angularHarness!.run());

  expect(errors).toEqual([]);
  expect(result.hasTable).toBe(true);
  expect(result.hasChart).toBe(true);
  expect(result.hasDeck).toBe(true);
  expect(result.hasIvyMetadata).toBe(true);
  expect(result.runOutsideCount).toBeGreaterThanOrEqual(4);
  expect(result.runInsideCount).toBeGreaterThanOrEqual(1);
  expect(result.tableHasGamma).toBe(true);
  expect(result.zoomedSpan).toBeLessThan(1);
  expect(result.resetSpan).toBeCloseTo(1, 5);
  expect(result.exportedTitle).toBe('Angular Studio');
  expect(result.deckModeAfterProp).toBe('edit');
  expect(result.deckThemeAfterProp).toBe('dark');
  expect(result.modeChanges).toContain('edit');
  expect(result.refsNullAfterDestroy).toBe(true);
  expect(result.domEmptyAfterDestroy).toBe(true);
});
