import { validateSafeUrl } from './node-ssrf.js';
import {
  ExportNodeError,
  type ChromiumBrowserLike,
  type ChromiumLauncher,
  type ChromiumPageLike,
  type ChromiumPoolOptions,
  type SsrfPolicy,
} from './node-types.js';

export async function defaultPlaywrightLauncher(): Promise<ChromiumBrowserLike> {
  const candidates = ['playwright', 'playwright-core', '@playwright/test'];
  let lastError: unknown = null;

  for (const pkgName of candidates) {
    try {
      const mod = (await import(/* @vite-ignore */ pkgName)) as {
        chromium?: { launch: (opts: { headless: boolean }) => Promise<ChromiumBrowserLike> };
      };
      if (mod.chromium && typeof mod.chromium.launch === 'function') {
        return await mod.chromium.launch({ headless: true });
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw new ExportNodeError(
    'BROWSER_UNAVAILABLE',
    'No Playwright runtime found. Install "playwright" or provide a custom ChromiumLauncher.',
    { cause: lastError }
  );
}

interface QueuedWaiter {
  resolve: () => void;
  reject: (err: Error) => void;
  cleanup?: () => void;
}

export class ChromiumRenderPool {
  private readonly maxConcurrency: number;
  readonly defaultTimeoutMs: number;
  private readonly recycleAfterJobs: number;
  private readonly launcher: ChromiumLauncher;

  private browser: ChromiumBrowserLike | null = null;
  private browserLaunchPromise: Promise<ChromiumBrowserLike> | null = null;
  private activeCount = 0;
  private jobsOnBrowser = 0;
  private closed = false;
  private readonly queue: QueuedWaiter[] = [];

  constructor(options: ChromiumPoolOptions = {}) {
    this.maxConcurrency = Math.max(1, Math.floor(options.maxConcurrency ?? 2));
    this.defaultTimeoutMs = Math.max(500, Math.floor(options.defaultTimeoutMs ?? 30_000));
    this.recycleAfterJobs = Math.max(0, Math.floor(options.recycleAfterJobs ?? 50));
    this.launcher = options.launcher ?? defaultPlaywrightLauncher;
  }

  get activeJobs(): number {
    return this.activeCount;
  }

  get queuedJobs(): number {
    return this.queue.length;
  }

  private async getBrowser(): Promise<ChromiumBrowserLike> {
    if (this.closed) {
      throw new ExportNodeError('CANCELLED', 'ChromiumRenderPool has been closed.');
    }
    if (this.browser && (this.browser.isConnected ? this.browser.isConnected() : true)) {
      return this.browser;
    }
    if (!this.browserLaunchPromise) {
      this.browserLaunchPromise = this.launcher()
        .then((launched) => {
          this.browser = launched;
          this.jobsOnBrowser = 0;
          this.browserLaunchPromise = null;
          return launched;
        })
        .catch((err) => {
          this.browserLaunchPromise = null;
          throw err;
        });
    }
    return this.browserLaunchPromise;
  }

  private acquire(signal?: AbortSignal): Promise<void> {
    if (this.closed) {
      return Promise.reject(new ExportNodeError('CANCELLED', 'ChromiumRenderPool has been closed.'));
    }
    if (signal?.aborted) {
      return Promise.reject(new ExportNodeError('CANCELLED', 'Export job was cancelled before starting.'));
    }
    if (this.activeCount < this.maxConcurrency) {
      this.activeCount++;
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const waiter: QueuedWaiter = {
        resolve: () => {
          waiter.cleanup?.();
          this.activeCount++;
          resolve();
        },
        reject: (err) => {
          waiter.cleanup?.();
          reject(err);
        },
      };
      if (signal) {
        const onAbort = () => {
          const idx = this.queue.indexOf(waiter);
          if (idx >= 0) this.queue.splice(idx, 1);
          waiter.reject(new ExportNodeError('CANCELLED', 'Export job cancelled while waiting in queue.'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
        waiter.cleanup = () => signal.removeEventListener('abort', onAbort);
      }
      this.queue.push(waiter);
    });
  }

  private async release(): Promise<void> {
    this.activeCount = Math.max(0, this.activeCount - 1);
    this.jobsOnBrowser++;

    const shouldRecycle =
      this.recycleAfterJobs > 0 &&
      this.jobsOnBrowser >= this.recycleAfterJobs &&
      this.activeCount === 0 &&
      this.browser !== null;

    if (shouldRecycle) {
      const stale = this.browser;
      this.browser = null;
      this.jobsOnBrowser = 0;
      await stale?.close().catch(() => undefined);
    }

    const next = this.queue.shift();
    if (next) {
      if (this.closed) {
        next.reject(new ExportNodeError('CANCELLED', 'ChromiumRenderPool has been closed.'));
      } else {
        next.resolve();
      }
    }
  }

  async withIsolatedPage<T>(
    opts: {
      deviceScaleFactor?: number;
      blockAllNetwork?: boolean;
      ssrf?: SsrfPolicy;
      timeoutMs?: number;
      signal?: AbortSignal;
    },
    fn: (page: ChromiumPageLike) => Promise<T>
  ): Promise<T> {
    await this.acquire(opts.signal);
    const timeoutMs = opts.timeoutMs ?? this.defaultTimeoutMs;
    let context: Awaited<ReturnType<ChromiumBrowserLike['newContext']>> | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let abortCleanup = (): void => {};

    try {
      const browser = await this.getBrowser();
      context = await browser.newContext({
        acceptDownloads: false,
        viewport: { width: 1280, height: 900 },
        ...(opts.deviceScaleFactor ? { deviceScaleFactor: opts.deviceScaleFactor } : {}),
      });

      await context.route('**/*', async (route) => {
        const reqUrl = route.request().url();
        if (reqUrl.startsWith('about:') || reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) {
          await route.continue();
          return;
        }
        if (opts.blockAllNetwork) {
          await route.abort('blockedbyclient');
          return;
        }
        try {
          await validateSafeUrl(reqUrl, opts.ssrf);
          await route.continue();
        } catch {
          await route.abort('blockedbyclient');
        }
      });

      const page = await context.newPage();

      const racePromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new ExportNodeError('TIMEOUT', `Render timed out after ${timeoutMs} ms.`));
        }, timeoutMs);

        if (opts.signal) {
          const onAbort = () => {
            reject(new ExportNodeError('CANCELLED', 'Export job cancelled during execution.'));
          };
          if (opts.signal.aborted) {
            onAbort();
          } else {
            opts.signal.addEventListener('abort', onAbort, { once: true });
            abortCleanup = () => opts.signal?.removeEventListener('abort', onAbort);
          }
        }
      });

      return await Promise.race([fn(page), racePromise]);
    } finally {
      if (timer) clearTimeout(timer);
      abortCleanup();
      await context?.close().catch(() => undefined);
      await this.release();
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    while (this.queue.length > 0) {
      const waiter = this.queue.shift()!;
      waiter.reject(new ExportNodeError('CANCELLED', 'ChromiumRenderPool closed.'));
    }
    const pendingLaunch = this.browserLaunchPromise;
    const existing = this.browser;
    this.browser = null;
    this.browserLaunchPromise = null;
    if (existing) {
      await existing.close().catch(() => undefined);
    } else if (pendingLaunch) {
      const launched = await pendingLaunch.catch(() => null);
      await launched?.close().catch(() => undefined);
    }
  }
}

export function createChromiumPool(options?: ChromiumPoolOptions): ChromiumRenderPool {
  return new ChromiumRenderPool(options);
}
