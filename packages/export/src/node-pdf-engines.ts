import { parsePopplerBboxHtml } from './node-pdf-layout.js';
import {
  ExportNodeError,
  type PdfConversionEngine,
  type PdfExtractPagesOptions,
  type PdfExtractedPage,
  type PdfPageRaster,
  type PdfRasterizePagesOptions,
  type PopplerEngineOptions,
  type PyMuPdfEngineOptions,
} from './node-types.js';

interface NodeChildProcessLike {
  kill(signal?: string): boolean;
}

interface NodeExecFileError {
  code?: string;
  killed?: boolean;
  signal?: string;
  message?: string;
}

interface NodeChildProcessModule {
  execFile(
    file: string,
    args: string[],
    options: { timeout?: number; maxBuffer?: number; windowsHide?: boolean; encoding?: 'buffer' },
    callback: (err: NodeExecFileError | null, stdout: Uint8Array, stderr: Uint8Array) => void
  ): NodeChildProcessLike;
}

interface NodeFsPromisesModule {
  mkdtemp(prefix: string): Promise<string>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  readFile(path: string): Promise<Uint8Array>;
  readdir(path: string): Promise<string[]>;
  rm(path: string, options: { recursive?: boolean; force?: boolean }): Promise<void>;
}

interface NodeOsModule {
  tmpdir(): string;
}

interface NodePathModule {
  join(...paths: string[]): string;
}

const DEFAULT_MAX_BUFFER = 64 * 1024 * 1024;

async function execFileSafe(
  bin: string,
  args: string[],
  options: {
    timeoutMs: number;
    signal?: AbortSignal;
    installHint: string;
    maxBuffer?: number;
  }
): Promise<{ stdout: Uint8Array; stderr: string }> {
  if (options.signal?.aborted) {
    throw new ExportNodeError('CANCELLED', 'PDF conversion was cancelled.');
  }

  const modName = 'node:child_process';
  const cp = (await import(/* @vite-ignore */ modName)) as NodeChildProcessModule;

  return new Promise((resolve, reject) => {
    let settled = false;
    let aborted = false;
    let removeAbort = (): void => {};

    const child = cp.execFile(
      bin,
      args,
      {
        timeout: options.timeoutMs,
        maxBuffer: options.maxBuffer ?? DEFAULT_MAX_BUFFER,
        windowsHide: true,
        encoding: 'buffer',
      },
      (err, stdout, stderr) => {
        removeAbort();
        if (settled) return;
        settled = true;

        const stderrText = new TextDecoder().decode(stderr ?? new Uint8Array(0));
        if (aborted) {
          reject(new ExportNodeError('CANCELLED', 'PDF conversion was cancelled.'));
          return;
        }
        if (err) {
          if (err.code === 'ENOENT') {
            reject(
              new ExportNodeError(
                'CONVERSION_ENGINE_UNAVAILABLE',
                `Conversion binary '${bin}' was not found. ${options.installHint}`,
                { cause: err }
              )
            );
            return;
          }
          if (err.killed || err.signal === 'SIGTERM' || err.code === 'ETIMEDOUT') {
            reject(
              new ExportNodeError(
                'TIMEOUT',
                `PDF conversion command '${bin}' timed out after ${options.timeoutMs} ms.`,
                { cause: err }
              )
            );
            return;
          }
          const detail = stderrText.trim() || err.message || 'Unknown subprocess failure.';
          reject(
            new ExportNodeError(
              'CONVERSION_FAILED',
              `PDF conversion command '${bin}' failed: ${detail.slice(0, 400)}`,
              { cause: err }
            )
          );
          return;
        }

        resolve({ stdout: new Uint8Array(stdout), stderr: stderrText });
      }
    );

    if (options.signal) {
      const onAbort = (): void => {
        aborted = true;
        try {
          child.kill('SIGTERM');
        } catch {
          // Process may have already exited.
        }
      };
      options.signal.addEventListener('abort', onAbort, { once: true });
      removeAbort = () => options.signal?.removeEventListener('abort', onAbort);
    }
  });
}

async function withTempDir<T>(
  fn: (ctx: {
    dir: string;
    fs: NodeFsPromisesModule;
    path: NodePathModule;
  }) => Promise<T>
): Promise<T> {
  const fsMod = 'node:fs/promises';
  const osMod = 'node:os';
  const pathMod = 'node:path';
  const fs = (await import(/* @vite-ignore */ fsMod)) as NodeFsPromisesModule;
  const os = (await import(/* @vite-ignore */ osMod)) as NodeOsModule;
  const path = (await import(/* @vite-ignore */ pathMod)) as NodePathModule;

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pallattu-pdf-'));
  try {
    return await fn({ dir, fs, path });
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function extractTrailingPageNumber(fileName: string): number {
  const m = fileName.match(/-(\d+)\.png$/i);
  return m?.[1] ? Number.parseInt(m[1], 10) : 0;
}

export function createPopplerConversionEngine(options: PopplerEngineOptions = {}): PdfConversionEngine {
  const pdfinfoBin = options.pdfinfoBin ?? 'pdfinfo';
  const pdftoppmBin = options.pdftoppmBin ?? 'pdftoppm';
  const pdftotextBin = options.pdftotextBin ?? 'pdftotext';
  const popplerHint = 'Install poppler-utils (Linux), poppler (macOS Homebrew), or Poppler for Windows.';

  return {
    name: 'poppler',

    async inspectPageCount(pdfBytes, opts = {}) {
      const timeoutMs = opts.timeoutMs ?? 30_000;
      return withTempDir(async ({ dir, fs, path }) => {
        const inputPath = path.join(dir, 'input.pdf');
        await fs.writeFile(inputPath, pdfBytes);
        const { stdout } = await execFileSafe(pdfinfoBin, [inputPath], {
          timeoutMs,
          signal: opts.signal,
          installHint: popplerHint,
        });
        const text = new TextDecoder().decode(stdout);
        const match = text.match(/^Pages:\s+(\d+)/m);
        if (!match?.[1]) {
          throw new ExportNodeError('CONVERSION_FAILED', 'pdfinfo output did not report a page count.');
        }
        return Number.parseInt(match[1], 10);
      });
    },

    async rasterizePages(pdfBytes, opts: PdfRasterizePagesOptions): Promise<PdfPageRaster[]> {
      return withTempDir(async ({ dir, fs, path }) => {
        const inputPath = path.join(dir, 'input.pdf');
        const outPrefix = path.join(dir, 'page');
        await fs.writeFile(inputPath, pdfBytes);

        await execFileSafe(
          pdftoppmBin,
          ['-png', '-r', String(opts.dpi), '-f', '1', '-l', String(opts.maxPages), inputPath, outPrefix],
          {
            timeoutMs: opts.timeoutMs,
            signal: opts.signal,
            installHint: popplerHint,
          }
        );

        let pageTexts: string[] = [];
        if (opts.includeText) {
          const textRes = await execFileSafe(
            pdftotextBin,
            ['-f', '1', '-l', String(opts.maxPages), inputPath, '-'],
            {
              timeoutMs: opts.timeoutMs,
              signal: opts.signal,
              installHint: popplerHint,
            }
          ).catch(() => null);
          if (textRes) {
            pageTexts = new TextDecoder().decode(textRes.stdout).split('\f');
          }
        }

        const files = (await fs.readdir(dir))
          .filter((name) => /^page-\d+\.png$/i.test(name))
          .sort((a, b) => extractTrailingPageNumber(a) - extractTrailingPageNumber(b));

        const rasters: PdfPageRaster[] = [];
        for (const file of files) {
          const pageNumber = extractTrailingPageNumber(file) || rasters.length + 1;
          const pngBytes = new Uint8Array(await fs.readFile(path.join(dir, file)));
          const text = pageTexts[pageNumber - 1]?.trim();
          rasters.push({
            pageNumber,
            pngBytes,
            ...(text ? { text } : {}),
          });
        }
        return rasters;
      });
    },

    async extractPages(pdfBytes, opts: PdfExtractPagesOptions): Promise<PdfExtractedPage[]> {
      return withTempDir(async ({ dir, fs, path }) => {
        const inputPath = path.join(dir, 'input.pdf');
        await fs.writeFile(inputPath, pdfBytes);
        const { stdout } = await execFileSafe(
          pdftotextBin,
          ['-bbox-layout', '-f', '1', '-l', String(opts.maxPages), inputPath, '-'],
          {
            timeoutMs: opts.timeoutMs,
            signal: opts.signal,
            installHint: popplerHint,
          }
        );
        return parsePopplerBboxHtml(new TextDecoder().decode(stdout));
      });
    },
  };
}

const PYMUPDF_SCRIPT = `
import json, os, sys
try:
    import fitz
except Exception as exc:
    sys.stderr.write("PYMUPDF_MISSING:" + str(exc))
    sys.exit(3)

cmd = sys.argv[1]
pdf_path = sys.argv[2]
doc = fitz.open(pdf_path)

if cmd == "count":
    print(json.dumps({"pages": doc.page_count}))
elif cmd == "raster":
    dpi = int(sys.argv[3])
    max_pages = int(sys.argv[4])
    include_text = sys.argv[5] == "1"
    out_dir = sys.argv[6]
    items = []
    limit = min(doc.page_count, max_pages)
    for i in range(limit):
        page = doc[i]
        pix = page.get_pixmap(dpi=dpi, alpha=False)
        out_file = os.path.join(out_dir, f"page-{i + 1}.png")
        pix.save(out_file)
        items.append({
            "pageNumber": i + 1,
            "file": out_file,
            "widthPx": pix.width,
            "heightPx": pix.height,
            "widthPt": page.rect.width,
            "heightPt": page.rect.height,
            "text": page.get_text("text").strip() if include_text else ""
        })
    print(json.dumps(items))
elif cmd == "extract":
    max_pages = int(sys.argv[3])
    items = []
    limit = min(doc.page_count, max_pages)
    for i in range(limit):
        page = doc[i]
        d = page.get_text("dict")
        blocks = []
        for b in d.get("blocks", []):
            if b.get("type") != 0:
                continue
            for line in b.get("lines", []):
                spans = line.get("spans", [])
                text = "".join(s.get("text", "") for s in spans).strip()
                if not text:
                    continue
                x0, y0, x1, y1 = line.get("bbox", [0, 0, 0, 0])
                max_sz = max((float(s.get("size", 11.0)) for s in spans), default=11.0)
                bold = any((int(s.get("flags", 0)) & 16) != 0 or "bold" in str(s.get("font", "")).lower() for s in spans)
                blocks.append({
                    "text": text,
                    "x": float(x0),
                    "y": float(y0),
                    "width": max(1.0, float(x1 - x0)),
                    "height": max(1.0, float(y1 - y0)),
                    "fontSizePt": round(max_sz, 1),
                    "bold": bold
                })
        plain = "\\n".join(blk["text"] for blk in blocks)
        drawings = page.get_drawings()
        items.append({
            "pageNumber": i + 1,
            "widthPt": float(page.rect.width),
            "heightPt": float(page.rect.height),
            "text": plain,
            "blocks": blocks,
            "isLikelyScanned": len(blocks) == 0,
            "hasComplexGraphics": len(drawings) > 12
        })
    print(json.dumps(items))
`;

async function runPyMuPdfCommand(
  pythonBin: string,
  args: string[],
  timeoutMs: number,
  signal?: AbortSignal
): Promise<string> {
  const hint = 'Install Python 3 and PyMuPDF (pip install pymupdf).';
  try {
    const { stdout } = await execFileSafe(pythonBin, ['-c', PYMUPDF_SCRIPT, ...args], {
      timeoutMs,
      signal,
      installHint: hint,
    });
    return new TextDecoder().decode(stdout);
  } catch (err) {
    if (err instanceof ExportNodeError && err.message.includes('PYMUPDF_MISSING')) {
      throw new ExportNodeError('CONVERSION_ENGINE_UNAVAILABLE', `PyMuPDF (fitz) is not installed. ${hint}`, {
        cause: err,
      });
    }
    throw err;
  }
}

export function createPyMuPdfConversionEngine(options: PyMuPdfEngineOptions = {}): PdfConversionEngine {
  const pythonBin = options.pythonBin ?? 'python3';

  return {
    name: 'pymupdf',

    async inspectPageCount(pdfBytes, opts = {}) {
      const timeoutMs = opts.timeoutMs ?? 30_000;
      return withTempDir(async ({ dir, fs, path }) => {
        const inputPath = path.join(dir, 'input.pdf');
        await fs.writeFile(inputPath, pdfBytes);
        const out = await runPyMuPdfCommand(pythonBin, ['count', inputPath], timeoutMs, opts.signal);
        const parsed = JSON.parse(out) as { pages?: number };
        if (typeof parsed.pages !== 'number') {
          throw new ExportNodeError('CONVERSION_FAILED', 'PyMuPDF count output did not include pages.');
        }
        return parsed.pages;
      });
    },

    async rasterizePages(pdfBytes, opts: PdfRasterizePagesOptions): Promise<PdfPageRaster[]> {
      return withTempDir(async ({ dir, fs, path }) => {
        const inputPath = path.join(dir, 'input.pdf');
        await fs.writeFile(inputPath, pdfBytes);
        const out = await runPyMuPdfCommand(
          pythonBin,
          ['raster', inputPath, String(opts.dpi), String(opts.maxPages), opts.includeText ? '1' : '0', dir],
          opts.timeoutMs,
          opts.signal
        );
        const rows = JSON.parse(out) as Array<{
          pageNumber: number;
          file: string;
          widthPx: number;
          heightPx: number;
          widthPt: number;
          heightPt: number;
          text?: string;
        }>;
        const result: PdfPageRaster[] = [];
        for (const row of rows) {
          const pngBytes = new Uint8Array(await fs.readFile(row.file));
          result.push({
            pageNumber: row.pageNumber,
            pngBytes,
            widthPx: row.widthPx,
            heightPx: row.heightPx,
            widthPt: row.widthPt,
            heightPt: row.heightPt,
            ...(row.text ? { text: row.text } : {}),
          });
        }
        return result;
      });
    },

    async extractPages(pdfBytes, opts: PdfExtractPagesOptions): Promise<PdfExtractedPage[]> {
      return withTempDir(async ({ dir, fs, path }) => {
        const inputPath = path.join(dir, 'input.pdf');
        await fs.writeFile(inputPath, pdfBytes);
        const out = await runPyMuPdfCommand(
          pythonBin,
          ['extract', inputPath, String(opts.maxPages)],
          opts.timeoutMs,
          opts.signal
        );
        return JSON.parse(out) as PdfExtractedPage[];
      });
    },
  };
}
