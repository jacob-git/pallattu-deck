import type {
  ExportArtifact,
  ExportDocument,
  ExportMargins,
  ExportSlideAspect,
  PdfExportOptions,
  PptxExportOptions,
} from './types.js';

export type ExportNodeErrorCode =
  | 'SSRF_BLOCKED'
  | 'INVALID_URL'
  | 'PAYLOAD_TOO_LARGE'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'BROWSER_UNAVAILABLE'
  | 'RENDER_FAILED'
  | 'INVALID_PDF'
  | 'PAGE_LIMIT_EXCEEDED'
  | 'CONVERSION_ENGINE_UNAVAILABLE'
  | 'CONVERSION_FAILED';

export class ExportNodeError extends Error {
  readonly code: ExportNodeErrorCode;

  constructor(code: ExportNodeErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ExportNodeError';
    this.code = code;
  }
}

export interface SsrfPolicy {
  /** Allow plain http:// URLs (default: false, https: only). */
  allowHttp?: boolean;
  /** Optional wildcard host allowlist, e.g. ['app.example.com', '*.internal.corp']. */
  allowedHosts?: string[];
  /** Optional wildcard host blocklist. */
  blockedHosts?: string[];
  /** Allow loopback, RFC-1918 private networks, and link-local IPs (default: false). */
  allowPrivateNetworks?: boolean;
  /** Custom DNS resolver hook (defaults to node:dns/promises lookup). */
  resolveHostIps?: (hostname: string) => Promise<string[]>;
}

export interface ChromiumRouteLike {
  request(): { url(): string };
  continue(): Promise<void>;
  abort(errorCode?: string): Promise<void>;
}

export interface ChromiumLocatorLike {
  screenshot(options?: { type?: 'png'; omitBackground?: boolean }): Promise<Uint8Array>;
}

export interface ChromiumPageLike {
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  setExtraHTTPHeaders(headers: Record<string, string>): Promise<void>;
  setContent(html: string, options?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle'; timeout?: number }): Promise<void>;
  goto(url: string, options?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle'; timeout?: number }): Promise<unknown>;
  evaluate<R>(fn: () => R | Promise<R>): Promise<R>;
  waitForFunction<Arg>(
    fn: (arg: Arg) => boolean,
    arg: Arg,
    options?: { timeout?: number }
  ): Promise<unknown>;
  locator(selector: string): ChromiumLocatorLike;
  pdf(options?: {
    format?: 'Letter' | 'A4';
    landscape?: boolean;
    printBackground?: boolean;
    preferCSSPageSize?: boolean;
    margin?: { top?: string; right?: string; bottom?: string; left?: string };
  }): Promise<Uint8Array>;
  close(): Promise<void>;
}

export interface ChromiumContextLike {
  newPage(): Promise<ChromiumPageLike>;
  route(pattern: string, handler: (route: ChromiumRouteLike) => Promise<void> | void): Promise<void>;
  close(): Promise<void>;
}

export interface ChromiumBrowserLike {
  newContext(options?: {
    deviceScaleFactor?: number;
    acceptDownloads?: boolean;
    viewport?: { width: number; height: number };
  }): Promise<ChromiumContextLike>;
  close(): Promise<void>;
  isConnected?(): boolean;
}

export type ChromiumLauncher = () => Promise<ChromiumBrowserLike>;

export interface ChromiumPoolOptions {
  /** Maximum concurrent browser contexts (default: 2). */
  maxConcurrency?: number;
  /** Default render timeout in milliseconds (default: 30000). */
  defaultTimeoutMs?: number;
  /** Recycle browser instance after N completed jobs (default: 50, 0 disables). */
  recycleAfterJobs?: number;
  /** Custom browser launcher (defaults to dynamic Playwright import). */
  launcher?: ChromiumLauncher;
}

export interface HtmlPdfRenderOptions extends PdfExportOptions {
  marginsPt?: ExportMargins;
  printBackground?: boolean;
  preferCssPageSize?: boolean;
  waitForReadyFlag?: string;
  timeoutMs?: number;
  maxHtmlBytes?: number;
  signal?: AbortSignal;
}

export interface UrlPdfRenderOptions extends PdfExportOptions {
  marginsPt?: ExportMargins;
  printBackground?: boolean;
  preferCssPageSize?: boolean;
  waitUntil?: 'load' | 'domcontentloaded' | 'networkidle';
  waitForReadyFlag?: string;
  extraHttpHeaders?: Record<string, string>;
  ssrf?: SsrfPolicy;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface SvgRasterizeOptions {
  widthPx?: number;
  heightPx?: number;
  deviceScaleFactor?: number;
  backgroundColor?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface NodePptxRenderOptions extends PptxExportOptions {
  deviceScaleFactor?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type ExportJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type ExportJobInput =
  | {
      kind: 'document';
      tenantId: string;
      format: 'pdf' | 'pptx';
      document: ExportDocument;
      pdfOptions?: PdfExportOptions;
      pptxOptions?: NodePptxRenderOptions;
      timeoutMs?: number;
    }
  | {
      kind: 'html';
      tenantId: string;
      html: string;
      options?: HtmlPdfRenderOptions;
      timeoutMs?: number;
    }
  | {
      kind: 'url';
      tenantId: string;
      url: string;
      options?: UrlPdfRenderOptions;
      timeoutMs?: number;
    };

export interface ExportJobRecord {
  id: string;
  tenantId: string;
  kind: 'document' | 'html' | 'url';
  format: 'pdf' | 'pptx';
  status: ExportJobStatus;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
  artifact?: ExportArtifact;
  errorCode?: string;
  errorMessage?: string;
}

export interface ExportJobStore {
  create(record: ExportJobRecord): Promise<void> | void;
  get(id: string, tenantId: string): Promise<ExportJobRecord | null> | ExportJobRecord | null;
  update(record: ExportJobRecord): Promise<void> | void;
  list(tenantId: string): Promise<ExportJobRecord[]> | ExportJobRecord[];
  delete(id: string, tenantId: string): Promise<boolean> | boolean;
}

export interface ExportJobRunnerOptions {
  pool: {
    withIsolatedPage<T>(
      opts: {
        deviceScaleFactor?: number;
        blockAllNetwork?: boolean;
        ssrf?: SsrfPolicy;
        timeoutMs?: number;
        signal?: AbortSignal;
      },
      fn: (page: ChromiumPageLike) => Promise<T>
    ): Promise<T>;
  };
  store?: ExportJobStore;
  defaultTimeoutMs?: number;
}

export type PdfToPptxMode = 'visual' | 'editable';

export interface PdfPreflightResult {
  byteLength: number;
  estimatedPageCount: number;
  pdfVersion: string;
}

export interface PdfPageRaster {
  pageNumber: number;
  pngBytes: Uint8Array;
  widthPx?: number;
  heightPx?: number;
  widthPt?: number;
  heightPt?: number;
  text?: string;
}

export interface PdfTextBlock {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSizePt?: number;
  bold?: boolean;
}

export interface PdfExtractedTable {
  columns: string[];
  rows: string[][];
  caption?: string;
}

export interface PdfExtractedImage {
  bytes: Uint8Array;
  mimeType: 'image/png' | 'image/jpeg';
  widthPx?: number;
  heightPx?: number;
  alt?: string;
}

export interface PdfExtractedPage {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  text: string;
  blocks?: PdfTextBlock[];
  tables?: PdfExtractedTable[];
  images?: PdfExtractedImage[];
  isLikelyScanned?: boolean;
  hasComplexGraphics?: boolean;
  rasterPngBytes?: Uint8Array;
}

export interface PdfRasterizePagesOptions {
  dpi: number;
  includeText: boolean;
  maxPages: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface PdfExtractPagesOptions {
  dpi: number;
  maxPages: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface PdfConversionEngine {
  readonly name: string;
  inspectPageCount(
    pdfBytes: Uint8Array,
    options?: { timeoutMs?: number; signal?: AbortSignal }
  ): Promise<number>;
  rasterizePages(pdfBytes: Uint8Array, options: PdfRasterizePagesOptions): Promise<PdfPageRaster[]>;
  extractPages?(pdfBytes: Uint8Array, options: PdfExtractPagesOptions): Promise<PdfExtractedPage[]>;
}

export interface PopplerEngineOptions {
  pdfinfoBin?: string;
  pdftoppmBin?: string;
  pdftotextBin?: string;
  pdfimagesBin?: string;
}

export interface PyMuPdfEngineOptions {
  pythonBin?: string;
}

export type PdfOcrFallback = (page: PdfPageRaster, signal?: AbortSignal) => Promise<string | PdfTextBlock[]>;

export interface PdfToPptxOptions {
  mode?: PdfToPptxMode;
  dpi?: number;
  includeSpeakerNotes?: boolean;
  maxPdfBytes?: number;
  maxPages?: number;
  allowEncrypted?: boolean;
  slideAspect?: ExportSlideAspect;
  title?: string;
  author?: string;
  fileName?: string;
  engine?: PdfConversionEngine;
  ocrFallback?: PdfOcrFallback;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface PdfToPptxResult {
  artifact: ExportArtifact;
  mode: PdfToPptxMode;
  sourcePageCount: number;
  warnings: string[];
  document: ExportDocument;
}
