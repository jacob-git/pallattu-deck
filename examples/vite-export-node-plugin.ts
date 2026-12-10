import { execFile } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, ViteDevServer } from 'vite';
import type { ExportDocument } from '../packages/export/src/types.js';
import type * as ExportNodeApi from '../packages/export/src/node.js';

const MAX_RENDER_JSON_BYTES = 10 * 1024 * 1024;
const MAX_PDF_UPLOAD_BYTES = 25 * 1024 * 1024;

interface CapabilitiesSnapshot {
  available: true;
  chromium: boolean;
  poppler: boolean;
  pymupdf: boolean;
}

class MiddlewareHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

function runProbe(bin: string, args: string[], timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: timeoutMs, windowsHide: true }, (err) => {
      if (!err) {
        resolve(true);
        return;
      }
      const code = (err as { code?: string }).code;
      // Some Poppler builds exit non-zero on -v while still proving the binary exists; ENOENT means missing.
      if (bin === 'python3') {
        resolve(false);
        return;
      }
      resolve(code !== undefined && code !== 'ENOENT');
    });
  });
}

async function detectChromiumInstalled(): Promise<boolean> {
  for (const pkgName of ['playwright', 'playwright-core', '@playwright/test']) {
    try {
      const mod = (await import(/* @vite-ignore */ pkgName)) as {
        chromium?: { launch?: unknown };
      };
      if (mod.chromium && typeof mod.chromium.launch === 'function') {
        return true;
      }
    } catch {
      // Try next Playwright package candidate.
    }
  }
  return false;
}

async function probeCapabilities(): Promise<CapabilitiesSnapshot> {
  const [chromium, hasPdfInfo, hasPdftoppm, pymupdf] = await Promise.all([
    detectChromiumInstalled(),
    runProbe('pdfinfo', ['-v']),
    runProbe('pdftoppm', ['-v']),
    runProbe('python3', ['-c', 'import fitz']),
  ]);
  return {
    available: true,
    chromium,
    poppler: hasPdfInfo && hasPdftoppm,
    pymupdf,
  };
}

function readRequestBytes(req: IncomingMessage, maxBytes: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk: Uint8Array | string) => {
      if (settled) return;
      const bytes = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : new Uint8Array(chunk);
      total += bytes.byteLength;
      if (total > maxBytes) {
        settled = true;
        reject(
          new MiddlewareHttpError(
            413,
            'PAYLOAD_TOO_LARGE',
            `Request payload exceeds limit (${maxBytes} bytes).`
          )
        );
        return;
      }
      chunks.push(bytes);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.byteLength;
      }
      resolve(out);
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function resolveHttpError(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof MiddlewareHttpError) {
    return { status: err.status, code: err.code, message: err.message };
  }
  const errObj = err as { code?: unknown; message?: unknown } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code : 'INTERNAL_ERROR';
  const message = typeof errObj?.message === 'string' ? errObj.message : 'Unexpected dev middleware error.';
  if (code === 'INVALID_PDF' || code === 'INVALID_URL') return { status: 400, code, message };
  if (code === 'PAYLOAD_TOO_LARGE' || code === 'PAGE_LIMIT_EXCEEDED') return { status: 413, code, message };
  if (code === 'CONVERSION_ENGINE_UNAVAILABLE' || code === 'BROWSER_UNAVAILABLE') {
    return { status: 503, code, message };
  }
  return { status: 500, code, message };
}

function sanitizeFileNameHeader(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

export function exportNodeDevPlugin(): Plugin {
  return {
    name: 'pallattu-export-node-dev',
    configureServer(server: ViteDevServer) {
      let nodeModulePromise: Promise<typeof ExportNodeApi> | null = null;
      let poolInstance: ExportNodeApi.ChromiumRenderPool | null = null;

      const getNodeApi = async (): Promise<typeof ExportNodeApi> => {
        if (!nodeModulePromise) {
          nodeModulePromise = server.ssrLoadModule('/packages/export/src/node.ts') as Promise<typeof ExportNodeApi>;
        }
        return nodeModulePromise;
      };

      const getPool = async (mod: typeof ExportNodeApi): Promise<ExportNodeApi.ChromiumRenderPool> => {
        if (!poolInstance) {
          poolInstance = mod.createChromiumPool({ maxConcurrency: 2, recycleAfterJobs: 20 });
        }
        return poolInstance;
      };

      server.httpServer?.once('close', () => {
        if (poolInstance) {
          void poolInstance.close().catch(() => undefined);
          poolInstance = null;
        }
      });

      server.middlewares.use('/__dev-export', async (req, res, next) => {
        const reqUrl = new URL(req.url ?? '/', 'http://localhost');
        const softErrors = req.headers['x-export-soft-errors'] === '1';

        try {
          if (req.method === 'GET' && reqUrl.pathname === '/capabilities') {
            const caps = await probeCapabilities();
            sendJson(res, 200, caps);
            return;
          }

          if (req.method === 'POST' && reqUrl.pathname === '/render') {
            const raw = await readRequestBytes(req, MAX_RENDER_JSON_BYTES);
            let body: { format?: string; document?: ExportDocument };
            try {
              body = JSON.parse(new TextDecoder().decode(raw)) as { format?: string; document?: ExportDocument };
            } catch {
              throw new MiddlewareHttpError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
            }
            if (!body.document || (body.format !== 'pdf' && body.format !== 'pptx')) {
              throw new MiddlewareHttpError(400, 'INVALID_REQUEST', 'Expected { format: "pdf" | "pptx", document }.');
            }

            const mod = await getNodeApi();
            const pool = await getPool(mod);
            const artifact =
              body.format === 'pdf'
                ? await mod.renderDocumentToPdf(pool, body.document)
                : await mod.renderDocumentToPptx(pool, body.document);

            res.statusCode = 200;
            res.setHeader('Content-Type', artifact.mimeType);
            res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFileNameHeader(artifact.fileName)}"`);
            res.setHeader('X-Export-Pages', String(artifact.pageCount));
            res.end(artifact.bytes);
            return;
          }

          if (req.method === 'POST' && reqUrl.pathname === '/convert-pdf-to-pptx') {
            const pdfBytes = await readRequestBytes(req, MAX_PDF_UPLOAD_BYTES);
            const mod = await getNodeApi();
            const modeParam = reqUrl.searchParams.get('mode') === 'editable' ? 'editable' : 'visual';
            const dpiRaw = Number(reqUrl.searchParams.get('dpi') ?? '150');
            const dpi = Number.isFinite(dpiRaw) ? Math.max(72, Math.min(300, Math.round(dpiRaw))) : 150;
            const engineParam = reqUrl.searchParams.get('engine') ?? 'auto';
            const fileName = reqUrl.searchParams.get('fileName') ?? undefined;

            const caps = await probeCapabilities();
            const engine =
              engineParam === 'pymupdf' || (engineParam === 'auto' && !caps.poppler && caps.pymupdf)
                ? mod.createPyMuPdfConversionEngine()
                : mod.createPopplerConversionEngine();

            const result = await mod.convertPdfToPptx(pdfBytes, {
              mode: modeParam,
              dpi,
              engine,
              ...(fileName ? { fileName } : {}),
            });

            res.statusCode = 200;
            res.setHeader('Content-Type', result.artifact.mimeType);
            res.setHeader(
              'Content-Disposition',
              `attachment; filename="${sanitizeFileNameHeader(result.artifact.fileName)}"`
            );
            res.setHeader('X-Export-Pages', String(result.artifact.pageCount));
            res.setHeader('X-Export-Source-Pages', String(result.sourcePageCount));
            res.setHeader('X-Export-Engine', engine.name);
            res.setHeader('X-Export-Warnings', encodeURIComponent(JSON.stringify(result.warnings)));
            res.end(result.artifact.bytes);
            return;
          }

          next();
        } catch (err) {
          const resolved = resolveHttpError(err);
          sendJson(res, softErrors ? 200 : resolved.status, {
            ok: false,
            code: resolved.code,
            message: resolved.message,
          });
        }
      });
    },
  };
}
