import { describe, expect, it } from 'vitest';
import {
  ChromiumRenderPool,
  ExportJobRunner,
  ExportNodeError,
  InMemoryExportJobStore,
  type ChromiumBrowserLike,
  type ChromiumPageLike,
} from '@pallattu/export/node';

function createMockPool(opts: { delayMs?: number; onRunningChange?: (active: number) => void } = {}) {
  let active = 0;
  let maxObserved = 0;

  const launcher = async (): Promise<ChromiumBrowserLike> => ({
    isConnected: () => true,
    close: async () => undefined,
    newContext: async () => ({
      route: async () => undefined,
      close: async () => undefined,
      newPage: async (): Promise<ChromiumPageLike> => ({
        setViewportSize: async () => undefined,
        setExtraHTTPHeaders: async () => undefined,
        setContent: async () => undefined,
        goto: async () => undefined,
        evaluate: async () => undefined as never,
        waitForFunction: async () => undefined,
        locator: () => ({ screenshot: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]) }),
        pdf: async () => {
          active++;
          maxObserved = Math.max(maxObserved, active);
          opts.onRunningChange?.(active);
          try {
            if (opts.delayMs) {
              await new Promise((r) => setTimeout(r, opts.delayMs));
            }
            return new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Type /Page >>\nendobj\n%%EOF\n');
          } finally {
            active--;
            opts.onRunningChange?.(active);
          }
        },
        close: async () => undefined,
      }),
    }),
  });

  const pool = new ChromiumRenderPool({ maxConcurrency: 1, defaultTimeoutMs: 5000, launcher });
  return { pool, getMaxObserved: () => maxObserved };
}

describe('@pallattu/export/node ExportJobRunner', () => {
  it('enforces bounded concurrency, tenant isolation, cancellation, and timeouts', async () => {
    const { pool, getMaxObserved } = createMockPool({ delayMs: 40 });
    const store = new InMemoryExportJobStore();
    const runner = new ExportJobRunner({ pool, store });

    const jobA1 = await runner.enqueue({ kind: 'html', tenantId: 'tenant-a', html: '<p>A1</p>' });
    const jobA2 = await runner.enqueue({ kind: 'html', tenantId: 'tenant-a', html: '<p>A2</p>' });
    const jobB1 = await runner.enqueue({ kind: 'html', tenantId: 'tenant-b', html: '<p>B1</p>' });

    // Cross-tenant isolation: tenant-b cannot read or cancel tenant-a jobs
    expect(await runner.getJob(jobA1.id, 'tenant-b')).toBeNull();
    expect(await runner.cancelJob(jobA1.id, 'tenant-b')).toBeNull();
    await expect(runner.waitForJob(jobA1.id, 'tenant-b')).rejects.toBeInstanceOf(ExportNodeError);

    // Cancel queued jobA2 before it completes
    const cancelled = await runner.cancelJob(jobA2.id, 'tenant-a');
    expect(cancelled?.status).toBe('cancelled');

    const doneA1 = await runner.waitForJob(jobA1.id, 'tenant-a');
    const doneB1 = await runner.waitForJob(jobB1.id, 'tenant-b');
    const doneA2 = await runner.waitForJob(jobA2.id, 'tenant-a');

    expect(doneA1.status).toBe('completed');
    expect(doneA1.artifact?.format).toBe('pdf');
    expect(doneB1.status).toBe('completed');
    expect(doneA2.status).toBe('cancelled');
    expect(doneA2.artifact).toBeUndefined();
    expect(getMaxObserved()).toBe(1);

    expect((await runner.listJobs('tenant-a')).map((j) => j.id).sort()).toEqual(
      [jobA1.id, jobA2.id].sort()
    );
    expect((await runner.listJobs('tenant-b')).map((j) => j.id)).toEqual([jobB1.id]);

    // Timeout failure test
    const slow = createMockPool({ delayMs: 250 });
    const slowRunner = new ExportJobRunner({ pool: slow.pool, defaultTimeoutMs: 40 });
    const timedOut = await slowRunner.enqueue({ kind: 'html', tenantId: 'tenant-a', html: '<p>Slow</p>' });
    const timedResult = await slowRunner.waitForJob(timedOut.id, 'tenant-a');
    expect(timedResult.status).toBe('failed');
    expect(timedResult.errorCode).toBe('TIMEOUT');

    await runner.shutdown();
    await pool.close();
    await slowRunner.shutdown();
    await slow.pool.close();
  });
});
