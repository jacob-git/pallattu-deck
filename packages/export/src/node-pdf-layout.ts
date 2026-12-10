import type { ExportBlock, ExportTableBlock, ExportTableColumn, ExportTableRow } from './types.js';
import {
  ExportNodeError,
  type PdfExtractedImage,
  type PdfExtractedPage,
  type PdfExtractedTable,
  type PdfPreflightResult,
  type PdfTextBlock,
} from './node-types.js';

const DEFAULT_MAX_PDF_BYTES = 25 * 1024 * 1024;
const DEFAULT_MAX_PAGES = 100;
const BULLET_PREFIX_RE = /^\s*(?:[•▪◦‣‣*-]|–)\s+/;

export function validateExternalPdfBytes(
  pdfBytes: Uint8Array,
  options: { maxPdfBytes?: number; maxPages?: number; allowEncrypted?: boolean } = {}
): PdfPreflightResult {
  if (!(pdfBytes instanceof Uint8Array) || pdfBytes.byteLength === 0) {
    throw new ExportNodeError('INVALID_PDF', 'PDF input must be a non-empty Uint8Array.');
  }

  const maxPdfBytes = options.maxPdfBytes ?? DEFAULT_MAX_PDF_BYTES;
  if (pdfBytes.byteLength > maxPdfBytes) {
    throw new ExportNodeError(
      'PAYLOAD_TOO_LARGE',
      `PDF size (${pdfBytes.byteLength} bytes) exceeds maxPdfBytes (${maxPdfBytes}).`
    );
  }

  const head = new TextDecoder('latin1').decode(pdfBytes.subarray(0, Math.min(1024, pdfBytes.byteLength)));
  const headerMatch = head.match(/%PDF-(\d+\.\d+)/);
  if (!headerMatch) {
    throw new ExportNodeError('INVALID_PDF', 'Input bytes do not contain a valid %PDF- header.');
  }

  const latin1 = new TextDecoder('latin1').decode(pdfBytes);
  if (!options.allowEncrypted && /\/Encrypt\b/.test(latin1)) {
    throw new ExportNodeError('INVALID_PDF', 'Encrypted or password-protected PDFs are not supported.');
  }

  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
  const pageMatches = latin1.match(/\/Type\s*\/Page\b(?!s)/g);
  const estimatedPageCount = pageMatches ? pageMatches.length : 1;
  if (estimatedPageCount > maxPages) {
    throw new ExportNodeError(
      'PAGE_LIMIT_EXCEEDED',
      `Estimated PDF page count (${estimatedPageCount}) exceeds maxPages (${maxPages}).`
    );
  }

  return {
    byteLength: pdfBytes.byteLength,
    estimatedPageCount,
    pdfVersion: headerMatch[1] ?? '1.4',
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function readAttrNumber(attrs: string, name: string, fallback = 0): number {
  const m = attrs.match(new RegExp(`\\b${name}="([^"]+)"`));
  if (!m?.[1]) return fallback;
  const parsed = Number.parseFloat(m[1]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parsePopplerBboxHtml(html: string): PdfExtractedPage[] {
  const pages: PdfExtractedPage[] = [];
  const pageRe = /<page\b([^>]*)>([\s\S]*?)<\/page>/gi;
  let pageMatch: RegExpExecArray | null;

  while ((pageMatch = pageRe.exec(html)) !== null) {
    const attrs = pageMatch[1] ?? '';
    const body = pageMatch[2] ?? '';
    const widthPt = readAttrNumber(attrs, 'width', 612);
    const heightPt = readAttrNumber(attrs, 'height', 792);
    const blocks: PdfTextBlock[] = [];
    const lineRe = /<line\b([^>]*)>([\s\S]*?)<\/line>/gi;
    let lineMatch: RegExpExecArray | null;

    while ((lineMatch = lineRe.exec(body)) !== null) {
      const lAttrs = lineMatch[1] ?? '';
      const lBody = lineMatch[2] ?? '';
      const xMin = readAttrNumber(lAttrs, 'xMin', 0);
      const yMin = readAttrNumber(lAttrs, 'yMin', 0);
      const xMax = readAttrNumber(lAttrs, 'xMax', xMin);
      const yMax = readAttrNumber(lAttrs, 'yMax', yMin);

      const words: string[] = [];
      const wordRe = /<word\b[^>]*>([\s\S]*?)<\/word>/gi;
      let wordMatch: RegExpExecArray | null;
      while ((wordMatch = wordRe.exec(lBody)) !== null) {
        const w = decodeXmlEntities((wordMatch[1] ?? '').trim());
        if (w) words.push(w);
      }

      if (words.length === 0) continue;
      const height = Math.max(1, yMax - yMin);
      blocks.push({
        text: words.join(' '),
        x: xMin,
        y: yMin,
        width: Math.max(1, xMax - xMin),
        height,
        fontSizePt: Math.max(6, Math.round(height * 0.85 * 10) / 10),
      });
    }

    const pageNumber = pages.length + 1;
    pages.push({
      pageNumber,
      widthPt,
      heightPt,
      text: blocks.map((b) => b.text).join('\n'),
      blocks,
      isLikelyScanned: blocks.length === 0,
    });
  }

  return pages;
}

interface RowGroup {
  y: number;
  cells: PdfTextBlock[];
}

function groupBlocksIntoRows(blocks: PdfTextBlock[]): RowGroup[] {
  const sorted = [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: RowGroup[] = [];

  for (const block of sorted) {
    const fontSize = block.fontSizePt ?? Math.max(8, block.height * 0.85);
    const tolerance = Math.max(4, fontSize * 0.45);
    const last = rows[rows.length - 1];
    if (last && Math.abs(block.y - last.y) <= tolerance) {
      last.cells.push(block);
    } else {
      rows.push({ y: block.y, cells: [block] });
    }
  }

  for (const row of rows) {
    row.cells.sort((a, b) => a.x - b.x);
  }
  return rows;
}

function isMultiColumnPage(blocks: PdfTextBlock[], widthPt: number): boolean {
  if (blocks.length < 6 || widthPt <= 0) return false;
  const midX = widthPt * 0.5;
  const left = blocks.filter((b) => b.x + b.width <= midX + widthPt * 0.04 && b.width < widthPt * 0.48);
  const right = blocks.filter((b) => b.x >= midX - widthPt * 0.04 && b.width < widthPt * 0.48);
  if (left.length < 3 || right.length < 3) return false;

  const leftMinY = Math.min(...left.map((b) => b.y));
  const leftMaxY = Math.max(...left.map((b) => b.y + b.height));
  const rightMinY = Math.min(...right.map((b) => b.y));
  const rightMaxY = Math.max(...right.map((b) => b.y + b.height));
  const overlap = Math.min(leftMaxY, rightMaxY) - Math.max(leftMinY, rightMinY);
  return overlap > 24;
}

function buildExportTableFromCells(headerTexts: string[], bodyRows: string[][], caption?: string): ExportTableBlock {
  const used = new Set<string>();
  const columns: ExportTableColumn[] = headerTexts.map((raw, idx) => {
    const label = raw.trim() || `Column ${idx + 1}`;
    const base = `col_${idx}_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'v'}`;
    let key = base;
    let suffix = 1;
    while (used.has(key)) {
      key = `${base}_${suffix++}`;
    }
    used.add(key);
    return { key, label };
  });

  const rows: ExportTableRow[] = bodyRows.map((cells) => {
    const record: ExportTableRow = {};
    columns.forEach((col, i) => {
      record[col.key] = (cells[i] ?? '').trim();
    });
    return record;
  });

  return {
    type: 'table',
    ...(caption ? { caption } : {}),
    columns,
    rows,
  };
}

function detectAlignedTables(
  blocks: PdfTextBlock[],
  widthPt: number
): { remainingBlocks: PdfTextBlock[]; tables: Array<{ y: number; table: ExportTableBlock }> } {
  if (blocks.length === 0) {
    return { remainingBlocks: blocks, tables: [] };
  }

  const rows = groupBlocksIntoRows(blocks);
  const tables: Array<{ y: number; table: ExportTableBlock }> = [];
  const consumed = new Set<PdfTextBlock>();

  let i = 0;
  while (i < rows.length) {
    const startRow = rows[i]!;
    if (startRow.cells.length < 2) {
      i++;
      continue;
    }

    const colCount = startRow.cells.length;
    const expectedXs = startRow.cells.map((c) => c.x);
    let end = i + 1;
    while (end < rows.length) {
      const candidate = rows[end]!;
      if (candidate.cells.length !== colCount) break;
      const aligned = candidate.cells.every((c, idx) => Math.abs(c.x - (expectedXs[idx] ?? 0)) <= 42);
      if (!aligned) break;
      end++;
    }

    if (end - i >= 3) {
      const slice = rows.slice(i, end);
      const isTwoColProseLike =
        colCount === 2 &&
        widthPt > 0 &&
        slice.every((r) => r.cells.every((c) => c.width >= widthPt * 0.31));
      if (!isTwoColProseLike) {
        for (const r of slice) {
          for (const c of r.cells) consumed.add(c);
        }
        const header = slice[0]!.cells.map((c) => c.text);
        const dataRows = slice.slice(1).map((r) => r.cells.map((c) => c.text));
        tables.push({ y: startRow.y, table: buildExportTableFromCells(header, dataRows) });
        i = end;
        continue;
      }
    }
    i++;
  }

  return {
    remainingBlocks: blocks.filter((b) => !consumed.has(b)),
    tables,
  };
}

function computeMedianFontSize(blocks: PdfTextBlock[]): number {
  const sizes = blocks
    .map((b) => b.fontSizePt ?? Math.max(8, b.height * 0.85))
    .filter((s) => Number.isFinite(s) && s > 0)
    .sort((a, b) => a - b);
  if (sizes.length === 0) return 11;
  return sizes[Math.floor(sizes.length / 2)] ?? 11;
}

function convertExplicitTable(table: PdfExtractedTable): ExportTableBlock | null {
  if (table.columns.length === 0) return null;
  return buildExportTableFromCells(table.columns, table.rows, table.caption);
}

function convertImages(images: PdfExtractedImage[] | undefined, pageNumber: number): ExportBlock[] {
  if (!images || images.length === 0) return [];
  return images.map((img, idx) => ({
    type: 'image',
    bytes: img.bytes,
    mimeType: img.mimeType,
    ...(img.widthPx ? { widthPx: img.widthPx } : {}),
    ...(img.heightPx ? { heightPx: img.heightPx } : {}),
    alt: img.alt?.trim() || `Page ${pageNumber} figure ${idx + 1}`,
    fit: 'contain',
  }));
}

function reconstructPlainTextBlocks(text: string): ExportBlock[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  const out: ExportBlock[] = [];

  for (const para of paragraphs) {
    const lines = para
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines.every((l) => BULLET_PREFIX_RE.test(l))) {
      out.push({
        type: 'text',
        variant: 'bullets',
        items: lines.map((l) => l.replace(BULLET_PREFIX_RE, '').trim()),
      });
    } else {
      out.push({
        type: 'text',
        variant: 'paragraph',
        text: lines.join(' '),
      });
    }
  }
  return out;
}

function blocksToExportElements(blocks: PdfTextBlock[], widthPt: number, multiColumn: boolean): ExportBlock[] {
  const ordered = [...blocks];
  if (multiColumn) {
    const midX = widthPt * 0.5;
    ordered.sort((a, b) => {
      const colA = a.x < midX ? 0 : 1;
      const colB = b.x < midX ? 0 : 1;
      if (colA !== colB) return colA - colB;
      return a.y - b.y || a.x - b.x;
    });
  } else {
    ordered.sort((a, b) => a.y - b.y || a.x - b.x);
  }

  const medianFont = computeMedianFontSize(ordered);
  const out: ExportBlock[] = [];
  let bulletBuffer: string[] = [];
  let paraLines: string[] = [];
  let lastParaBottom = -Infinity;
  let lastParaFont = medianFont;

  const flushBullets = (): void => {
    if (bulletBuffer.length > 0) {
      out.push({ type: 'text', variant: 'bullets', items: bulletBuffer });
      bulletBuffer = [];
    }
  };

  const flushParagraph = (): void => {
    if (paraLines.length > 0) {
      out.push({ type: 'text', variant: 'paragraph', text: paraLines.join(' ') });
      paraLines = [];
      lastParaBottom = -Infinity;
    }
  };

  for (const block of ordered) {
    const text = block.text.trim();
    if (!text) continue;
    const fontSize = block.fontSizePt ?? Math.max(8, block.height * 0.85);
    const isLargeH1 = fontSize >= Math.max(17, medianFont * 1.45);
    const isH2 =
      !isLargeH1 &&
      (fontSize >= Math.max(13.5, medianFont * 1.2) ||
        (Boolean(block.bold) && fontSize >= medianFont * 1.08 && text.length < 96));

    if (isLargeH1 || isH2) {
      flushBullets();
      flushParagraph();
      out.push({ type: 'heading', level: isLargeH1 ? 1 : 2, text });
      continue;
    }

    if (BULLET_PREFIX_RE.test(text)) {
      flushParagraph();
      bulletBuffer.push(text.replace(BULLET_PREFIX_RE, '').trim());
      continue;
    }

    flushBullets();
    const gap = block.y - lastParaBottom;
    const closeLine = paraLines.length > 0 && gap >= -fontSize && gap <= lastParaFont * 1.6;
    if (!closeLine) {
      flushParagraph();
    }
    paraLines.push(text);
    lastParaBottom = block.y + block.height;
    lastParaFont = fontSize;
  }

  flushBullets();
  flushParagraph();
  return out;
}

export function reconstructEditablePage(page: PdfExtractedPage): {
  blocks: ExportBlock[];
  warnings: string[];
  fallbackToVisual: boolean;
} {
  const warnings: string[] = [];
  const hasBlocks = Boolean(page.blocks && page.blocks.some((b) => b.text.trim().length > 0));
  const hasTables = Boolean(page.tables && page.tables.length > 0);
  const hasImages = Boolean(page.images && page.images.length > 0);
  const hasPlainText = page.text.trim().length > 0;

  if (page.isLikelyScanned || (!hasBlocks && !hasTables && !hasImages && !hasPlainText)) {
    warnings.push(
      `Page ${page.pageNumber} appears scanned or has no extractable text; rendered as a visual slide.`
    );
    return { blocks: [], warnings, fallbackToVisual: true };
  }

  const rawBlocks = (page.blocks ?? []).filter((b) => b.text.trim().length > 0);
  const { remainingBlocks, tables: alignedTables } = detectAlignedTables(rawBlocks, page.widthPt);
  const multiColumn = isMultiColumnPage(remainingBlocks, page.widthPt);
  if (multiColumn) {
    warnings.push(
      `Page ${page.pageNumber} uses a multi-column layout; text was linearized in column reading order.`
    );
  }

  const textBlocks =
    remainingBlocks.length > 0
      ? blocksToExportElements(remainingBlocks, page.widthPt, multiColumn)
      : !hasBlocks && hasPlainText
        ? reconstructPlainTextBlocks(page.text)
        : [];

  const out: ExportBlock[] = [...textBlocks];
  for (const item of alignedTables) {
    out.push(item.table);
  }
  for (const tbl of page.tables ?? []) {
    const converted = convertExplicitTable(tbl);
    if (converted) out.push(converted);
  }
  out.push(...convertImages(page.images, page.pageNumber));

  if (page.hasComplexGraphics) {
    warnings.push(
      `Page ${page.pageNumber} contains vector graphics or charts that may not convert to editable shapes; use visual mode for exact layout fidelity.`
    );
  }

  return {
    blocks: out,
    warnings,
    fallbackToVisual: out.length === 0,
  };
}
