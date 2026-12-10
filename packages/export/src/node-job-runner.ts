import { assertValidExportDocument } from './validate.js';
import { validateSafeUrl } from './node-ssrf.js';
import { renderDocumentToPdf, renderDocumentToPptx, renderHtmlToPdf, renderUrlToPdf } from './node-render.js';
import {
  ExportNodeError,
  type ExportJobInput,
  type ExportJobRecord,
  type ExportJobRunnerOptions,
  type ExportJobStore,
} from './node-types.js';

let fallbackCounter = 0;
function generateJobId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  fallbackCounter += 1;
  return `exp-${Date.now().toString(36)}-${fallbackCounter}`;
}

export class InMemoryExportJobStore implements ExportJobStore {
  private readonly records = new Map<string, ExportJobRecord>();

  create(record: ExportJobRecord): void {
    this.records.set(record.id, { ...record });
  }

  get(id: string, tenantId: string): ExportJobRecord | null {
    const rec = this.records.get(id);
    if (!rec || rec.tenantId !== tenantId) return null;
    return { ...rec };
  }

  update(record: ExportJobRecord): void {
    this.records.set(record.id, { ...record });
  }

  list(tenantId: string): ExportJobRecord[] {
    const out: ExportJobRecord[] = [];
    for (const rec of this.records.values()) {
      if (rec.tenantId === tenantId) {
        out.push({ ...rec });
      }
    }
    return out;
  }

  delete(id: string, tenantId: string): boolean {
    const rec = this.records.get(id);
    if (!rec || rec.tenantId !== tenantId) return false;
    return this.records.delete(id);
  }
}

export class ExportJobRunner {
  private readonly pool: ExportJobRunnerOptions['pool'];
  private readonly store: ExportJobStore;
  private readonly defaultTimeoutMs: number;
  private readonly controllers = new Map<string, AbortController>();
  private readonly promises = new Map<string, Promise<ExportJobRecord>>();

  constructor(options: ExportJobRunnerOptions) {
    this.pool = options.pool;
    this.store = options.store ?? new InMemoryExportJobStore();
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 30_000;
  }

  async enqueue(input: ExportJobInput): Promise<ExportJobRecord> {
    if (!input.tenantId || input.tenantId.trim().length === 0) {
      throw new ExportNodeError('FORBIDDEN', 'tenantId is required for export jobs.');
    }
    if (input.kind === 'document') {
      assertValidExportDocument(input.document);
    } else if (input.kind === 'url') {
      await validateSafeUrl(input.url, input.options?.ssrf);
    } else if (!input.html || input.html.trim().length === 0) {
      throw new ExportNodeError('RENDER_FAILED', 'HTML job payload must not be empty.');
    }

    const now = new Date().toISOString();
    const id = generateJobId();
    const record: ExportJobRecord = {
      id,
      tenantId: input.tenantId,
      kind: input.kind,
      format: input.kind === 'document' ? input.format : 'pdf',
      status: 'queued',
      createdAt: now,
      updatedAt: now,
    };

    await this.store.create(record);
    const controller = new AbortController();
    this.controllers.set(id, controller);

    const runPromise = this.executeJob(id, input, controller.signal);
    this.promises.set(id, runPromise);
    return { ...record };
  }

  private async executeJob(id: string, input: ExportJobInput, signal: AbortSignal): Promise<ExportJobRecord> {
    const timeoutMs = input.timeoutMs ?? this.defaultTimeoutMs;
    const current = (await this.store.get(id, input.tenantId))!;

    if (signal.aborted || current.status === 'cancelled') {
      this.controllers.delete(id);
      this.promises.delete(id);
      return current;
    }

    const running: ExportJobRecord = {
      ...current,
      status: 'running',
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await this.store.update(running);

    try {
      let artifact;
      if (input.kind === 'document') {
        artifact =
          input.format === 'pptx'
            ? await renderDocumentToPptx(this.pool, input.document, {
                ...input.pptxOptions,
                timeoutMs,
                signal,
              })
            : await renderDocumentToPdf(this.pool, input.document, {
                ...input.pdfOptions,
                timeoutMs,
                signal,
              });
      } else if (input.kind === 'html') {
        artifact = await renderHtmlToPdf(this.pool, input.html, {
          ...input.options,
          timeoutMs,
          signal,
        });
      } else {
        artifact = await renderUrlToPdf(this.pool, input.url, {
          ...input.options,
          timeoutMs,
          signal,
        });
      }

      if (signal.aborted) {
        const cancelled: ExportJobRecord = {
          ...running,
          status: 'cancelled',
          completedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          artifact: undefined,
        };
        await this.store.update(cancelled);
        return cancelled;
      }

      const completed: ExportJobRecord = {
        ...running,
        status: 'completed',
        completedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        artifact,
      };
      await this.store.update(completed);
      return completed;
    } catch (err) {
      const cancelled =
        signal.aborted || (err instanceof ExportNodeError && err.code === 'CANCELLED');
      const code = err instanceof ExportNodeError ? err.code : 'RENDER_FAILED';
      const message = err instanceof Error ? err.message : String(err);
      const failed: ExportJobRecord = {
        ...running,
        status: cancelled ? 'cancelled' : 'failed',
        completedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        artifact: undefined,
        ...(cancelled ? {} : { errorCode: code, errorMessage: message }),
      };
      await this.store.update(failed);
      return failed;
    } finally {
      this.controllers.delete(id);
      this.promises.delete(id);
    }
  }

  async getJob(id: string, tenantId: string): Promise<ExportJobRecord | null> {
    return await this.store.get(id, tenantId);
  }

  async listJobs(tenantId: string): Promise<ExportJobRecord[]> {
    return await this.store.list(tenantId);
  }

  async cancelJob(id: string, tenantId: string): Promise<ExportJobRecord | null> {
    const existing = await this.store.get(id, tenantId);
    if (!existing) return null;

    if (existing.status === 'queued' || existing.status === 'running') {
      const controller = this.controllers.get(id);
      controller?.abort();
      const cancelled: ExportJobRecord = {
        ...existing,
        status: 'cancelled',
        completedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        artifact: undefined,
      };
      await this.store.update(cancelled);
      return cancelled;
    }

    return existing;
  }

  async waitForJob(id: string, tenantId: string): Promise<ExportJobRecord> {
    const existing = await this.store.get(id, tenantId);
    if (!existing) {
      throw new ExportNodeError('NOT_FOUND', `Export job "${id}" not found for tenant "${tenantId}".`);
    }
    const pending = this.promises.get(id);
    if (pending) {
      await pending;
    }
    const updated = await this.store.get(id, tenantId);
    if (!updated) {
      throw new ExportNodeError('NOT_FOUND', `Export job "${id}" not found.`);
    }
    return updated;
  }

  async shutdown(): Promise<void> {
    for (const controller of this.controllers.values()) {
      controller.abort();
    }
    await Promise.allSettled(Array.from(this.promises.values()));
    this.controllers.clear();
    this.promises.clear();
  }
}
