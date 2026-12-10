import { exportPptx } from './pptx-builder.js';
import { createExportDocument } from './serialize.js';
import { defaultExportFileName } from './theme-format.js';
import type { ExportSlideOrSection } from './types.js';
import { createPopplerConversionEngine } from './node-pdf-engines.js';
import { reconstructEditablePage, validateExternalPdfBytes } from './node-pdf-layout.js';
import {
  ExportNodeError,
  type PdfPageRaster,
  type PdfToPptxOptions,
  type PdfToPptxResult,
} from './node-types.js';

const DEFAULT_DPI = 150;
const DEFAULT_MAX_PAGES = 100;
const DEFAULT_TIMEOUT_MS = 60_000;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ExportNodeError('CANCELLED', 'PDF conversion was cancelled.');
  }
}

function buildVisualSlideSection(
  pageNumber: number,
  pngBytes: Uint8Array,
  options: {
    widthPx?: number;
    heightPx?: number;
    text?: string;
    includeSpeakerNotes: boolean;
  }
): ExportSlideOrSection {
  const trimmedText = options.text?.trim();
  return {
    id: `pdf-page-${pageNumber}`,
    pageBreakBefore: pageNumber > 1,
    ...(options.includeSpeakerNotes && trimmedText ? { speakerNotes: trimmedText } : {}),
    blocks: [
      {
        type: 'image',
        bytes: pngBytes,
        mimeType: 'image/png',
        ...(options.widthPx ? { widthPx: options.widthPx } : {}),
        ...(options.heightPx ? { heightPx: options.heightPx } : {}),
        fit: 'contain',
        alt: `Page ${pageNumber}`,
      },
    ],
  };
}

export async function convertPdfToPptx(
  pdfBytes: Uint8Array,
  options: PdfToPptxOptions = {}
): Promise<PdfToPptxResult> {
  throwIfAborted(options.signal);

  const maxPages = Math.max(1, Math.round(options.maxPages ?? DEFAULT_MAX_PAGES));
  validateExternalPdfBytes(pdfBytes, {
    maxPdfBytes: options.maxPdfBytes,
    maxPages,
    allowEncrypted: options.allowEncrypted,
  });

  const mode = options.mode ?? 'visual';
  const dpi = Math.max(72, Math.min(300, Math.round(options.dpi ?? DEFAULT_DPI)));
  const includeSpeakerNotes = options.includeSpeakerNotes !== false;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const engine = options.engine ?? createPopplerConversionEngine();

  const sourcePageCount = await engine.inspectPageCount(pdfBytes, {
    timeoutMs,
    signal: options.signal,
  });
  throwIfAborted(options.signal);

  if (!Number.isFinite(sourcePageCount) || sourcePageCount < 1) {
    throw new ExportNodeError('INVALID_PDF', 'PDF contains zero pages.');
  }
  if (sourcePageCount > maxPages) {
    throw new ExportNodeError(
      'PAGE_LIMIT_EXCEEDED',
      `PDF page count (${sourcePageCount}) exceeds maxPages (${maxPages}).`
    );
  }

  let rasterCachePromise: Promise<Map<number, PdfPageRaster>> | null = null;
  const getRasterMap = (): Promise<Map<number, PdfPageRaster>> => {
    if (!rasterCachePromise) {
      rasterCachePromise = engine
        .rasterizePages(pdfBytes, {
          dpi,
          includeText: includeSpeakerNotes,
          maxPages,
          timeoutMs,
          signal: options.signal,
        })
        .then((rasters) => {
          const map = new Map<number, PdfPageRaster>();
          for (const raster of rasters) {
            map.set(raster.pageNumber, raster);
          }
          return map;
        });
    }
    return rasterCachePromise;
  };

  const warnings: string[] = [];
  const sections: ExportSlideOrSection[] = [];

  if (mode === 'visual' || !engine.extractPages) {
    if (mode === 'editable' && !engine.extractPages) {
      warnings.push(
        `Conversion engine '${engine.name}' does not support editable extraction; fell back to visual mode.`
      );
    }

    const rasterMap = await getRasterMap();
    throwIfAborted(options.signal);

    for (let pageNumber = 1; pageNumber <= sourcePageCount; pageNumber++) {
      const raster = rasterMap.get(pageNumber);
      if (!raster) continue;
      sections.push(
        buildVisualSlideSection(pageNumber, raster.pngBytes, {
          widthPx: raster.widthPx,
          heightPx: raster.heightPx,
          text: raster.text,
          includeSpeakerNotes,
        })
      );
    }
  } else {
    const extractedPages = await engine.extractPages(pdfBytes, {
      dpi,
      maxPages,
      timeoutMs,
      signal: options.signal,
    });
    throwIfAborted(options.signal);

    for (const page of extractedPages) {
      const reconstructed = reconstructEditablePage(page);

      if (!reconstructed.fallbackToVisual) {
        warnings.push(...reconstructed.warnings);
        sections.push({
          id: `pdf-page-${page.pageNumber}`,
          pageBreakBefore: page.pageNumber > 1,
          blocks: reconstructed.blocks,
        });
        continue;
      }

      const rasterFromPage = page.rasterPngBytes
        ? ({ pageNumber: page.pageNumber, pngBytes: page.rasterPngBytes, text: page.text } satisfies PdfPageRaster)
        : (await getRasterMap()).get(page.pageNumber);
      throwIfAborted(options.signal);

      if (options.ocrFallback && rasterFromPage) {
        const ocrOut = await options.ocrFallback(rasterFromPage, options.signal);
        throwIfAborted(options.signal);

        const ocrBlocks = Array.isArray(ocrOut) ? ocrOut : undefined;
        const ocrText = typeof ocrOut === 'string' ? ocrOut : ocrOut.map((b) => b.text).join('\n');
        if (ocrText.trim().length > 0 || (ocrBlocks && ocrBlocks.length > 0)) {
          const rebuilt = reconstructEditablePage({
            pageNumber: page.pageNumber,
            widthPt: page.widthPt,
            heightPt: page.heightPt,
            text: ocrText,
            ...(ocrBlocks ? { blocks: ocrBlocks } : {}),
            isLikelyScanned: false,
          });
          if (!rebuilt.fallbackToVisual) {
            warnings.push(`Page ${page.pageNumber} appeared scanned; text was recovered via ocrFallback.`);
            warnings.push(...rebuilt.warnings);
            sections.push({
              id: `pdf-page-${page.pageNumber}`,
              pageBreakBefore: page.pageNumber > 1,
              blocks: rebuilt.blocks,
            });
            continue;
          }
        }
      }

      warnings.push(...reconstructed.warnings);
      if (rasterFromPage) {
        sections.push(
          buildVisualSlideSection(page.pageNumber, rasterFromPage.pngBytes, {
            widthPx: rasterFromPage.widthPx,
            heightPx: rasterFromPage.heightPx,
            text: page.text || rasterFromPage.text,
            includeSpeakerNotes,
          })
        );
      } else {
        warnings.push(`Page ${page.pageNumber} could not be rasterized for visual fallback.`);
      }
    }
  }

  if (sections.length === 0) {
    throw new ExportNodeError('CONVERSION_FAILED', 'PDF conversion produced zero slides.');
  }

  const title = options.title?.trim() || 'Converted PDF Presentation';
  const slideAspect = options.slideAspect ?? '16:9';
  const doc = createExportDocument({
    title,
    ...(options.author ? { author: options.author } : {}),
    page: { slideAspect },
    sections,
  });

  const artifact = exportPptx(doc, {
    includeCoverSlide: false,
    slideAspect,
    includeSpeakerNotes,
    ...(options.author ? { author: options.author } : {}),
    fileName: defaultExportFileName(title, 'pptx', options.fileName),
  });

  return {
    artifact,
    mode,
    sourcePageCount,
    warnings,
    document: doc,
  };
}
