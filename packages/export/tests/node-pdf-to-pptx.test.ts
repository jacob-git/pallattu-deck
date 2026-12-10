import { describe, expect, it } from 'vitest';
import { createExportDocument } from '@pallattu/export';
import { exportPdf } from '@pallattu/export/pdf';
import {
  ExportNodeError,
  convertPdfToPptx,
  createPopplerConversionEngine,
  parsePopplerBboxHtml,
  validateExternalPdfBytes,
  type PdfConversionEngine,
  type PdfExtractedPage,
  type PdfPageRaster,
} from '@pallattu/export/node';
import { crc32 } from '../src/zip.js';

function unpackStoreZip(archive: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  let eocdOffset = -1;
  for (let i = archive.length - 22; i >= Math.max(0, archive.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  expect(eocdOffset).toBeGreaterThanOrEqual(0);

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralOffset = view.getUint32(eocdOffset + 16, true);
  const files = new Map<string, Uint8Array>();
  const decoder = new TextDecoder('utf-8');

  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i++) {
    expect(view.getUint32(cursor, true)).toBe(0x02014b50);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compSize = view.getUint32(cursor + 20, true);
    const uncompSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const name = decoder.decode(archive.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    expect(view.getUint32(localHeaderOffset, true)).toBe(0x04034b50);
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    expect(compSize).toBe(uncompSize);
    const data = archive.slice(dataStart, dataStart + uncompSize);
    expect(crc32(data)).toBe(expectedCrc);
    files.set(name, data);
  }
  return files;
}

function entryText(files: Map<string, Uint8Array>, name: string): string {
  const bytes = files.get(name);
  if (!bytes) throw new Error(`Missing ZIP entry: ${name}`);
  return new TextDecoder('utf-8').decode(bytes);
}

function makePngBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
    0, 0, 0, 0,
    0, 0, 0, 0,
    8, 2, 0, 0, 0,
  ]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function makeSamplePdfBytes(): Uint8Array {
  const doc = createExportDocument({
    title: 'Sample Input PDF',
    sections: [
      {
        title: 'Overview',
        blocks: [{ type: 'text', variant: 'paragraph', text: 'Quarterly PDF fixture content.' }],
      },
    ],
  });
  return exportPdf(doc).bytes;
}

describe('@pallattu/export/node PDF-to-PPTX conversion', () => {
  it('validates external PDF headers, size caps, encryption dictionaries, and page limits', () => {
    const samplePdf = makeSamplePdfBytes();
    const info = validateExternalPdfBytes(samplePdf);
    expect(info.pdfVersion).toBe('1.4');
    expect(info.estimatedPageCount).toBe(1);

    expect(() => validateExternalPdfBytes(new Uint8Array())).toThrowError(ExportNodeError);
    try {
      validateExternalPdfBytes(new TextEncoder().encode('<html>not a pdf</html>'));
      throw new Error('Expected INVALID_PDF');
    } catch (err) {
      expect(err).toBeInstanceOf(ExportNodeError);
      expect((err as ExportNodeError).code).toBe('INVALID_PDF');
    }

    try {
      validateExternalPdfBytes(samplePdf, { maxPdfBytes: 64 });
      throw new Error('Expected PAYLOAD_TOO_LARGE');
    } catch (err) {
      expect((err as ExportNodeError).code).toBe('PAYLOAD_TOO_LARGE');
    }

    const encrypted = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj');
    try {
      validateExternalPdfBytes(encrypted);
      throw new Error('Expected INVALID_PDF for encrypted PDF');
    } catch (err) {
      expect((err as ExportNodeError).code).toBe('INVALID_PDF');
    }
    expect(validateExternalPdfBytes(encrypted, { allowEncrypted: true }).pdfVersion).toBe('1.7');

    const threePageRaw = new TextEncoder().encode(
      '%PDF-1.4\n/Type /Page\n/Type /Page\n/Type /Page\n%%EOF'
    );
    try {
      validateExternalPdfBytes(threePageRaw, { maxPages: 2 });
      throw new Error('Expected PAGE_LIMIT_EXCEEDED');
    } catch (err) {
      expect((err as ExportNodeError).code).toBe('PAGE_LIMIT_EXCEEDED');
    }
  });

  it('converts PDFs in visual mode with full-slide PNG fitting and extracted speaker notes', async () => {
    const samplePdf = makeSamplePdfBytes();
    const page1Png = makePngBytes(1200, 900);
    const page2Png = makePngBytes(1280, 960);

    const engine: PdfConversionEngine = {
      name: 'mock-visual',
      async inspectPageCount() {
        return 2;
      },
      async rasterizePages() {
        return [
          {
            pageNumber: 1,
            pngBytes: page1Png,
            widthPx: 1200,
            heightPx: 900,
            text: 'Executive overview speaker notes for slide 1',
          },
          {
            pageNumber: 2,
            pngBytes: page2Png,
            widthPx: 1280,
            heightPx: 960,
            text: 'Regional breakdown notes for slide 2',
          },
        ] satisfies PdfPageRaster[];
      },
    };

    const result = await convertPdfToPptx(samplePdf, {
      mode: 'visual',
      title: 'Visual Board PDF',
      fileName: 'board-visual',
      engine,
    });

    expect(result.mode).toBe('visual');
    expect(result.sourcePageCount).toBe(2);
    expect(result.warnings).toEqual([]);
    expect(result.artifact.fileName).toBe('board-visual.pptx');
    expect(result.artifact.pageCount).toBe(2);

    const files = unpackStoreZip(result.artifact.bytes);
    expect(files.has('ppt/media/image1.png')).toBe(true);
    expect(files.has('ppt/media/image2.png')).toBe(true);

    const slide1 = entryText(files, 'ppt/slides/slide1.xml');
    expect(slide1).toContain('descr="Page 1"');
    const extMatch = slide1.match(/<p:pic>[\s\S]*?<a:ext cx="(\d+)" cy="(\d+)"\/>/);
    expect(extMatch).not.toBeNull();
    expect(Number(extMatch![2])).toBeGreaterThan(4_500_000);

    const notes1 = entryText(files, 'ppt/notesSlides/notesSlide1.xml');
    expect(notes1).toContain('Executive overview speaker notes for slide 1');
  });

  it('converts text-heavy, multi-column, table, chart, and scanned pages in editable mode', async () => {
    const samplePdf = makeSamplePdfBytes();
    const chartPng = makePngBytes(800, 420);
    const scannedPng = makePngBytes(1000, 750);

    const pages: PdfExtractedPage[] = [
      // 1. Text-heavy page
      {
        pageNumber: 1,
        widthPt: 612,
        heightPt: 792,
        text: 'Annual Strategy\nOperating Priorities\nRevenue rose consistently.\n- Expand enterprise\n- Improve retention',
        blocks: [
          { text: 'Annual Strategy', x: 50, y: 40, width: 320, height: 26, fontSizePt: 22, bold: true },
          { text: 'Operating Priorities', x: 50, y: 80, width: 240, height: 18, fontSizePt: 15, bold: true },
          { text: 'Revenue rose consistently across all core regions.', x: 50, y: 112, width: 460, height: 13, fontSizePt: 11 },
          { text: '• Expand enterprise sales coverage', x: 50, y: 140, width: 300, height: 13, fontSizePt: 11 },
          { text: '• Improve net dollar retention', x: 50, y: 160, width: 300, height: 13, fontSizePt: 11 },
        ],
      },
      // 2. Multi-column page
      {
        pageNumber: 2,
        widthPt: 600,
        heightPt: 792,
        text: 'Left col A\nRight col 1',
        blocks: [
          { text: 'Left col line A', x: 40, y: 80, width: 200, height: 12, fontSizePt: 11 },
          { text: 'Left col line B', x: 40, y: 120, width: 200, height: 12, fontSizePt: 11 },
          { text: 'Left col line C', x: 40, y: 160, width: 200, height: 12, fontSizePt: 11 },
          { text: 'Right col line 1', x: 330, y: 80, width: 200, height: 12, fontSizePt: 11 },
          { text: 'Right col line 2', x: 330, y: 120, width: 200, height: 12, fontSizePt: 11 },
          { text: 'Right col line 3', x: 330, y: 160, width: 200, height: 12, fontSizePt: 11 },
        ],
      },
      // 3. Grid-aligned table page
      {
        pageNumber: 3,
        widthPt: 612,
        heightPt: 792,
        text: 'Region Revenue\nNorth $1.2M\nSouth $0.9M',
        blocks: [
          { text: 'Regional Table', x: 50, y: 40, width: 220, height: 22, fontSizePt: 18, bold: true },
          { text: 'Region', x: 50, y: 90, width: 80, height: 12, fontSizePt: 11 },
          { text: 'Revenue', x: 240, y: 90, width: 80, height: 12, fontSizePt: 11 },
          { text: 'Margin', x: 390, y: 90, width: 70, height: 12, fontSizePt: 11 },
          { text: 'North', x: 50, y: 115, width: 80, height: 12, fontSizePt: 11 },
          { text: '$1.2M', x: 240, y: 115, width: 80, height: 12, fontSizePt: 11 },
          { text: '68%', x: 390, y: 115, width: 70, height: 12, fontSizePt: 11 },
          { text: 'South', x: 50, y: 140, width: 80, height: 12, fontSizePt: 11 },
          { text: '$0.9M', x: 240, y: 140, width: 80, height: 12, fontSizePt: 11 },
          { text: '64%', x: 390, y: 140, width: 70, height: 12, fontSizePt: 11 },
        ],
      },
      // 4. Chart / image page with complex vector flag
      {
        pageNumber: 4,
        widthPt: 612,
        heightPt: 792,
        text: 'Revenue Trend Figure',
        blocks: [{ text: 'Revenue Trend Figure', x: 50, y: 40, width: 260, height: 22, fontSizePt: 18, bold: true }],
        images: [{ bytes: chartPng, mimeType: 'image/png', widthPx: 800, heightPx: 420, alt: 'Trend chart' }],
        hasComplexGraphics: true,
      },
      // 5. Scanned page with empty text
      {
        pageNumber: 5,
        widthPt: 612,
        heightPt: 792,
        text: '',
        blocks: [],
        isLikelyScanned: true,
      },
    ];

    const engine: PdfConversionEngine = {
      name: 'mock-editable',
      async inspectPageCount() {
        return 5;
      },
      async rasterizePages() {
        return [{ pageNumber: 5, pngBytes: scannedPng, widthPx: 1000, heightPx: 750 }];
      },
      async extractPages() {
        return pages;
      },
    };

    const result = await convertPdfToPptx(samplePdf, { mode: 'editable', engine });
    expect(result.mode).toBe('editable');
    expect(result.sourcePageCount).toBe(5);
    expect(result.artifact.pageCount).toBe(5);
    expect(result.warnings.some((w) => w.includes('Page 2') && w.includes('multi-column'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('Page 4') && w.includes('vector graphics'))).toBe(true);
    expect(result.warnings.some((w) => w.includes('Page 5') && w.includes('scanned'))).toBe(true);

    const files = unpackStoreZip(result.artifact.bytes);
    const slide1 = entryText(files, 'ppt/slides/slide1.xml');
    expect(slide1).toContain('Annual Strategy');
    expect(slide1).toContain('Expand enterprise sales coverage');

    const slide2 = entryText(files, 'ppt/slides/slide2.xml');
    const leftIdx = slide2.indexOf('Left col line C');
    const rightIdx = slide2.indexOf('Right col line 1');
    expect(leftIdx).toBeGreaterThan(-1);
    expect(rightIdx).toBeGreaterThan(leftIdx);

    const slide3 = entryText(files, 'ppt/slides/slide3.xml');
    expect(slide3).toContain('<a:tbl>');
    expect(slide3).toContain('$1.2M');

    const slide4 = entryText(files, 'ppt/slides/slide4.xml');
    expect(slide4).toContain('descr="Trend chart"');
    expect(files.has('ppt/media/image1.png')).toBe(true);

    const slide5 = entryText(files, 'ppt/slides/slide5.xml');
    expect(slide5).toContain('descr="Page 5"');

    // Now test ocrFallback recovery on scanned page
    const ocrEngine: PdfConversionEngine = {
      name: 'mock-scanned',
      async inspectPageCount() {
        return 1;
      },
      async rasterizePages() {
        return [{ pageNumber: 1, pngBytes: scannedPng, widthPx: 1000, heightPx: 750 }];
      },
      async extractPages() {
        return [{ pageNumber: 1, widthPt: 612, heightPt: 792, text: '', blocks: [], isLikelyScanned: true }];
      },
    };
    const ocrResult = await convertPdfToPptx(samplePdf, {
      mode: 'editable',
      engine: ocrEngine,
      ocrFallback: async () => 'Recovered invoice summary\n\n- Line item A\n- Line item B',
    });
    expect(ocrResult.warnings.some((w) => w.includes('ocrFallback'))).toBe(true);
    const ocrFiles = unpackStoreZip(ocrResult.artifact.bytes);
    expect(entryText(ocrFiles, 'ppt/slides/slide1.xml')).toContain('Recovered invoice summary');
  });

  it('parses pdftotext -bbox-layout XML output including entities and scanned empty pages', () => {
    const sampleHtml = `<?xml version="1.0" encoding="UTF-8"?>
<doc>
  <page width="612.000000" height="792.000000">
    <flow><block><line xMin="72.0" yMin="60.0" xMax="280.0" yMax="84.0"><word xMin="72.0" yMin="60.0" xMax="140.0" yMax="84.0">Sales</word><word xMin="148.0" yMin="60.0" xMax="280.0" yMax="84.0">&amp; Revenue</word></line></block></flow>
  </page>
  <page width="612.000000" height="792.000000"></page>
</doc>`;

    const parsed = parsePopplerBboxHtml(sampleHtml);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]!.blocks![0]!.text).toBe('Sales & Revenue');
    expect(parsed[0]!.blocks![0]!.fontSizePt).toBeGreaterThan(18);
    expect(parsed[0]!.isLikelyScanned).toBe(false);
    expect(parsed[1]!.isLikelyScanned).toBe(true);
  });

  it('enforces engine maxPages, AbortSignal cancellation, and reports missing CLI binaries cleanly', async () => {
    const samplePdf = makeSamplePdfBytes();

    const oversizedEngine: PdfConversionEngine = {
      name: 'mock-count',
      async inspectPageCount() {
        return 12;
      },
      async rasterizePages() {
        return [];
      },
    };

    try {
      await convertPdfToPptx(samplePdf, { maxPages: 5, engine: oversizedEngine });
      throw new Error('Expected PAGE_LIMIT_EXCEEDED');
    } catch (err) {
      expect(err).toBeInstanceOf(ExportNodeError);
      expect((err as ExportNodeError).code).toBe('PAGE_LIMIT_EXCEEDED');
    }

    const controller = new AbortController();
    controller.abort();
    try {
      await convertPdfToPptx(samplePdf, { signal: controller.signal, engine: oversizedEngine });
      throw new Error('Expected CANCELLED');
    } catch (err) {
      expect((err as ExportNodeError).code).toBe('CANCELLED');
    }

    const missingPoppler = createPopplerConversionEngine({ pdfinfoBin: '__nonexistent_pallattu_pdfinfo__' });
    try {
      await convertPdfToPptx(samplePdf, { engine: missingPoppler });
      throw new Error('Expected CONVERSION_ENGINE_UNAVAILABLE');
    } catch (err) {
      expect(err).toBeInstanceOf(ExportNodeError);
      expect((err as ExportNodeError).code).toBe('CONVERSION_ENGINE_UNAVAILABLE');
    }
  });
});
