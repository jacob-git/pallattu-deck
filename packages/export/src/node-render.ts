import { exportPptx } from './pptx-builder.js';
import { buildExportPrintHtml } from './print-html.js';
import { cloneExportDocument, encodeBytesToBase64 } from './serialize.js';
import { defaultExportFileName } from './theme-format.js';
import type { ExportArtifact, ExportDocument, PdfExportOptions } from './types.js';
import { assertValidExportDocument } from './validate.js';
import type { ChromiumRenderPool } from './node-chromium-pool.js';
import { validateSafeUrl } from './node-ssrf.js';
import {
  ExportNodeError,
  type ChromiumPageLike,
  type HtmlPdfRenderOptions,
  type NodePptxRenderOptions,
  type SvgRasterizeOptions,
  type UrlPdfRenderOptions,
} from './node-types.js';

const PDF_MIME = 'application/pdf';
const DEFAULT_MAX_HTML_BYTES = 10 * 1024 * 1024; // 10 MB

function sanitizeSvgForServer(markup: string): string {
  return markup
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
}

function estimateRenderedPdfPageCount(bytes: Uint8Array): number {
  const text = new TextDecoder('latin1').decode(bytes);
  const matches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  return Math.max(1, matches ? matches.length : 1);
}

async function waitForPageReadiness(
  page: ChromiumPageLike,
  waitForReadyFlag: string | undefined,
  timeoutMs: number
): Promise<void> {
  await page
    .evaluate(async () => {
      if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
    })
    .catch(() => undefined);

  const flagName = waitForReadyFlag ?? '__EXPORT_READY__';
  await page.waitForFunction(
    (flag: string) => {
      const value = (globalThis as Record<string, unknown>)[flag];
      return value === undefined || value === true;
    },
    flagName,
    { timeout: timeoutMs }
  );
}

function buildChromiumPdfParams(options: {
  pdfSize?: 'letter' | 'a4';
  orientation?: 'portrait' | 'landscape';
  marginsPt?: { top: number; right: number; bottom: number; left: number };
  printBackground?: boolean;
  preferCssPageSize?: boolean;
}) {
  const format: 'Letter' | 'A4' = options.pdfSize === 'a4' ? 'A4' : 'Letter';
  const m = options.marginsPt;
  return {
    format,
    landscape: options.orientation === 'landscape',
    printBackground: options.printBackground ?? true,
    preferCSSPageSize: options.preferCssPageSize ?? true,
    ...(m
      ? {
          margin: {
            top: `${m.top}pt`,
            right: `${m.right}pt`,
            bottom: `${m.bottom}pt`,
            left: `${m.left}pt`,
          },
        }
      : {}),
  };
}

export async function renderHtmlToPdf(
  pool: Pick<ChromiumRenderPool, 'withIsolatedPage'> & { defaultTimeoutMs?: number },
  html: string,
  options: HtmlPdfRenderOptions = {}
): Promise<ExportArtifact> {
  const maxBytes = options.maxHtmlBytes ?? DEFAULT_MAX_HTML_BYTES;
  const htmlBytes = new TextEncoder().encode(html).byteLength;
  if (htmlBytes > maxBytes) {
    throw new ExportNodeError(
      'PAYLOAD_TOO_LARGE',
      `HTML payload (${htmlBytes} bytes) exceeds maxHtmlBytes (${maxBytes}).`
    );
  }

  const timeoutMs = options.timeoutMs ?? pool.defaultTimeoutMs ?? 30_000;
  const pdfBytes = await pool.withIsolatedPage(
    { blockAllNetwork: true, timeoutMs, signal: options.signal },
    async (page) => {
      await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs });
      await waitForPageReadiness(page, options.waitForReadyFlag, timeoutMs);
      const raw = await page.pdf(buildChromiumPdfParams(options));
      return new Uint8Array(raw);
    }
  );

  return {
    format: 'pdf',
    mimeType: PDF_MIME,
    fileName: defaultExportFileName('export', 'pdf', options.fileName),
    bytes: pdfBytes,
    pageCount: estimateRenderedPdfPageCount(pdfBytes),
  };
}

export async function renderUrlToPdf(
  pool: Pick<ChromiumRenderPool, 'withIsolatedPage'> & { defaultTimeoutMs?: number },
  url: string,
  options: UrlPdfRenderOptions = {}
): Promise<ExportArtifact> {
  const safeUrl = await validateSafeUrl(url, options.ssrf);
  const timeoutMs = options.timeoutMs ?? pool.defaultTimeoutMs ?? 30_000;

  const pdfBytes = await pool.withIsolatedPage(
    { blockAllNetwork: false, ssrf: options.ssrf, timeoutMs, signal: options.signal },
    async (page) => {
      if (options.extraHttpHeaders && Object.keys(options.extraHttpHeaders).length > 0) {
        await page.setExtraHTTPHeaders(options.extraHttpHeaders);
      }
      await page.goto(safeUrl.toString(), {
        waitUntil: options.waitUntil ?? 'load',
        timeout: timeoutMs,
      });
      await waitForPageReadiness(page, options.waitForReadyFlag, timeoutMs);
      const raw = await page.pdf(buildChromiumPdfParams(options));
      return new Uint8Array(raw);
    }
  );

  return {
    format: 'pdf',
    mimeType: PDF_MIME,
    fileName: defaultExportFileName(safeUrl.hostname, 'pdf', options.fileName),
    bytes: pdfBytes,
    pageCount: estimateRenderedPdfPageCount(pdfBytes),
  };
}

export async function rasterizeSvgToPng(
  pool: Pick<ChromiumRenderPool, 'withIsolatedPage'> & { defaultTimeoutMs?: number },
  svgMarkup: string,
  options: SvgRasterizeOptions = {}
): Promise<string> {
  const sanitized = sanitizeSvgForServer(svgMarkup);
  if (!sanitized.toLowerCase().includes('<svg')) {
    throw new ExportNodeError('RENDER_FAILED', 'SVG markup must contain an <svg element.');
  }

  const widthPx = Math.max(32, Math.round(options.widthPx ?? 800));
  const heightPx = Math.max(32, Math.round(options.heightPx ?? 450));
  const scale = Math.max(1, Math.min(4, options.deviceScaleFactor ?? 2));
  const timeoutMs = options.timeoutMs ?? pool.defaultTimeoutMs ?? 30_000;
  const bg = options.backgroundColor ?? 'transparent';

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:${bg};display:inline-block;">${sanitized}</body></html>`;

  const pngBytes = await pool.withIsolatedPage(
    { deviceScaleFactor: scale, blockAllNetwork: true, timeoutMs, signal: options.signal },
    async (page) => {
      await page.setViewportSize({ width: widthPx, height: heightPx });
      await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs });
      const raw = await page.locator('svg').screenshot({
        type: 'png',
        omitBackground: !options.backgroundColor,
      });
      return new Uint8Array(raw);
    }
  );

  return `data:image/png;base64,${encodeBytesToBase64(pngBytes)}`;
}

export async function renderDocumentToPdf(
  pool: Pick<ChromiumRenderPool, 'withIsolatedPage'> & { defaultTimeoutMs?: number },
  doc: ExportDocument,
  options: PdfExportOptions & { waitForReadyFlag?: string; timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<ExportArtifact> {
  const valid = assertValidExportDocument(doc);
  const html = buildExportPrintHtml(valid, options);
  const artifact = await renderHtmlToPdf(pool, html, {
    ...options,
    pdfSize: options.pdfSize ?? valid.page?.pdfSize,
    orientation: options.orientation ?? valid.page?.orientation,
    marginsPt: valid.page?.marginsPt,
    fileName: options.fileName ?? defaultExportFileName(valid.title, 'pdf'),
  });
  return artifact;
}

export async function renderDocumentToPptx(
  pool: Pick<ChromiumRenderPool, 'withIsolatedPage'> & { defaultTimeoutMs?: number },
  doc: ExportDocument,
  options: NodePptxRenderOptions = {}
): Promise<ExportArtifact> {
  const valid = assertValidExportDocument(doc);
  const cloned = cloneExportDocument(valid);

  for (const section of cloned.sections) {
    for (const block of section.blocks) {
      if (block.type === 'svg' && !block.pngFallbackDataUrl) {
        block.pngFallbackDataUrl = await rasterizeSvgToPng(pool, block.markup, {
          widthPx: block.widthPx,
          heightPx: block.heightPx,
          deviceScaleFactor: options.deviceScaleFactor ?? 2,
          timeoutMs: options.timeoutMs,
          signal: options.signal,
        });
      }
    }
  }

  return exportPptx(cloned, options);
}
