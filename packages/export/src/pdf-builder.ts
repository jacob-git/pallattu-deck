import { renderExportChartToSvg } from './chart-svg-fallback.js';
import { parseImageDataUrl } from './media.js';
import {
  PdfDocumentWriter,
  asciiBytes,
  encodePdfMetadataString,
  hexToPdfRgb,
  preparePdfImageAsync,
  preparePdfImageSync,
  wrapPdfText,
  type PdfImageData,
  type PdfOutlineSpec,
} from './pdf-core.js';
import { renderSvgSceneToPdfCommands } from './pdf-svg-vector.js';
import { PdfFontSession, type PdfFontKey } from './pdf-ttf-subset.js';
import { parseSvgToVectorScene } from './svg-vector.js';
import {
  defaultExportFileName,
  formatTableCellValue,
  resolveExportTheme,
  type ResolvedExportTheme,
} from './theme-format.js';
import type {
  ExportArtifact,
  ExportBlock,
  ExportDocument,
  ExportHeadingBlock,
  ExportImageBlock,
  ExportImageFit,
  ExportKpiRowBlock,
  ExportSvgBlock,
  ExportTableAlign,
  ExportTableBlock,
  ExportTableRow,
  ExportTextBlock,
  PdfExportOptions,
} from './types.js';
import { assertValidExportDocument } from './validate.js';

const PDF_MIME = 'application/pdf';
const FONT_REG: PdfFontKey = 'F1';
const FONT_BOLD: PdfFontKey = 'F2';
const FONT_ITALIC: PdfFontKey = 'F3';

interface ResolvedPdfMedia {
  xObjectName: string;
  image: PdfImageData;
}

interface PdfPageDraft {
  cmds: string[];
  usedImages: Set<string>;
  hasBodyContent: boolean;
}

function resolvePageBox(doc: ExportDocument, options: PdfExportOptions): { w: number; h: number } {
  const size = options.pdfSize ?? doc.page?.pdfSize ?? 'letter';
  const orientation = options.orientation ?? doc.page?.orientation ?? 'portrait';
  const baseW = size === 'a4' ? 595.28 : 612;
  const baseH = size === 'a4' ? 841.89 : 792;
  return orientation === 'landscape' ? { w: baseH, h: baseW } : { w: baseW, h: baseH };
}

function fitPdfImage(
  maxW: number,
  maxH: number,
  imgW: number,
  imgH: number,
  fit: ExportImageFit = 'contain'
): { w: number; h: number; xOffset: number } {
  const scaleX = maxW / imgW;
  const scaleY = maxH / imgH;
  const rawScale = fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const scale = fit === 'scaleDown' ? Math.min(1, rawScale) : rawScale;
  const w = Math.min(maxW, imgW * scale);
  const h = Math.min(maxH, imgH * scale);
  return { w, h, xOffset: (maxW - w) / 2 };
}

class PdfLayoutBuilder {
  private readonly theme: ResolvedExportTheme;
  private readonly pageW: number;
  private readonly pageH: number;
  private readonly marginTop: number;
  private readonly marginRight: number;
  private readonly marginBottom: number;
  private readonly marginLeft: number;
  private readonly contentW: number;
  private readonly contentTop: number;
  private readonly contentBottom: number;
  private readonly locale: string;
  private readonly repeatHeaders: boolean;
  private readonly showPageNumbers: boolean;
  private readonly renderSvgAs: 'vector' | 'raster';
  private readonly pages: PdfPageDraft[] = [];
  private readonly outlines: PdfOutlineSpec[] = [];
  private readonly resolvedMedia = new Map<ExportBlock, ResolvedPdfMedia>();
  private readonly writer = new PdfDocumentWriter();
  private readonly fontSession: PdfFontSession;
  private readonly imageObjectIds = new Map<string, number>();
  private readonly extGStateObjectIds = new Map<string, number>();
  private readonly extGStateKeys = new Map<string, string>();
  private cursorY = 0;

  constructor(private readonly doc: ExportDocument, options: PdfExportOptions) {
    this.theme = resolveExportTheme(doc.theme);
    this.fontSession = new PdfFontSession(options.fonts);
    const box = resolvePageBox(doc, options);
    this.pageW = box.w;
    this.pageH = box.h;
    const m = doc.page?.marginsPt;
    this.marginTop = m?.top ?? 44;
    this.marginRight = m?.right ?? 44;
    this.marginBottom = m?.bottom ?? 44;
    this.marginLeft = m?.left ?? 44;
    this.contentW = Math.max(120, this.pageW - this.marginLeft - this.marginRight);
    this.contentTop = this.marginTop + (doc.page?.headerText ? 20 : 0);
    this.showPageNumbers = options.showPageNumbers ?? Boolean(doc.page?.showPageNumbers);
    this.contentBottom =
      this.pageH - this.marginBottom - (doc.page?.footerText || this.showPageNumbers ? 22 : 0);
    this.locale = doc.locale ?? 'en-US';
    this.repeatHeaders = options.repeatTableHeaders ?? doc.page?.repeatTableHeaders !== false;
    this.renderSvgAs = options.renderSvgAs ?? 'vector';
  }

  private registerExtGState = (fillAlpha: number, strokeAlpha: number): string | null => {
    const ca = Math.max(0, Math.min(1, fillAlpha));
    const CA = Math.max(0, Math.min(1, strokeAlpha));
    if (ca >= 0.995 && CA >= 0.995) return null;
    const key = `${ca.toFixed(2)}_${CA.toFixed(2)}`;
    const existing = this.extGStateKeys.get(key);
    if (existing) return existing;
    const name = `GS${this.extGStateObjectIds.size + 1}`;
    const objId = this.writer.allocId();
    this.writer.addTextObject(objId, `<< /Type /ExtGState /ca ${ca.toFixed(2)} /CA ${CA.toFixed(2)} >>`);
    this.extGStateKeys.set(key, name);
    this.extGStateObjectIds.set(name, objId);
    return name;
  };

  private py(topY: number): number {
    return this.pageH - topY;
  }

  private drawRect(
    page: PdfPageDraft,
    x: number,
    topY: number,
    w: number,
    h: number,
    fillHex?: string,
    strokeHex?: string,
    lineWidth = 0.75
  ): void {
    const bottomY = this.py(topY + h);
    const parts: string[] = ['q'];
    if (fillHex) parts.push(`${hexToPdfRgb(fillHex)} rg`);
    if (strokeHex) parts.push(`${hexToPdfRgb(strokeHex)} RG ${lineWidth.toFixed(2)} w`);
    parts.push(`${x.toFixed(2)} ${bottomY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    parts.push(fillHex && strokeHex ? 'B' : fillHex ? 'f' : 'S');
    parts.push('Q');
    page.cmds.push(parts.join(' '));
  }

  private wrapText(text: string, maxWidthPt: number, fontKey: PdfFontKey, sizePt: number): string[] {
    return wrapPdfText(text, maxWidthPt, sizePt, fontKey === FONT_BOLD, (chunk) =>
      this.fontSession.measureWidth(chunk, sizePt, fontKey)
    );
  }

  private drawTextLine(
    page: PdfPageDraft,
    text: string,
    x: number,
    baselineTopY: number,
    font: PdfFontKey,
    sizePt: number,
    colorHex: string,
    align: ExportTableAlign = 'left',
    boxWidth = 0
  ): void {
    let drawX = x;
    if (align !== 'left' && boxWidth > 0) {
      const textW = this.fontSession.measureWidth(text, sizePt, font);
      if (align === 'center') drawX = x + Math.max(0, (boxWidth - textW) / 2);
      else if (align === 'right') drawX = x + Math.max(0, boxWidth - textW);
    }
    const y = this.py(baselineTopY);
    page.cmds.push(
      `BT /${font} ${sizePt.toFixed(1)} Tf ${hexToPdfRgb(colorHex)} rg 1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm ${this.fontSession.encodeTj(text, font)} ET`
    );
  }

  private startPage(): PdfPageDraft {
    const page: PdfPageDraft = { cmds: [], usedImages: new Set(), hasBodyContent: false };
    if (this.theme.background !== 'FFFFFF') {
      this.drawRect(page, 0, 0, this.pageW, this.pageH, this.theme.background);
    }
    this.pages.push(page);
    this.cursorY = this.contentTop;
    return page;
  }

  private currentPage(): PdfPageDraft {
    return this.pages[this.pages.length - 1] ?? this.startPage();
  }

  private ensureSpace(neededH: number): PdfPageDraft {
    const page = this.currentPage();
    if (this.cursorY + neededH <= this.contentBottom || !page.hasBodyContent) {
      return page;
    }
    return this.startPage();
  }

  private resolveBlockRawMedia(block: ExportImageBlock | ExportSvgBlock): {
    bytes: Uint8Array;
    mimeType: 'image/png' | 'image/jpeg';
  } | null {
    if (block.type === 'image') {
      if (block.bytes && block.bytes.byteLength > 0) {
        return { bytes: block.bytes, mimeType: block.mimeType ?? 'image/png' };
      }
      if (block.dataUrl) {
        return parseImageDataUrl(block.dataUrl);
      }
      return null;
    }
    if (block.pngFallbackDataUrl) {
      return parseImageDataUrl(block.pngFallbackDataUrl);
    }
    return null;
  }

  private registerPreparedMedia(
    block: ExportImageBlock | ExportSvgBlock,
    prepared: PdfImageData | null,
    dedupe: Map<string, ResolvedPdfMedia>
  ): void {
    if (!prepared) return;
    const rawLen =
      prepared.kind === 'jpeg'
        ? prepared.bytes.byteLength
        : prepared.kind === 'pngDirect'
          ? prepared.idatBytes.byteLength
          : prepared.rgbBytes.byteLength;
    const key = `${prepared.kind}:${prepared.width}x${prepared.height}:${rawLen}`;
    const existing = dedupe.get(key);
    if (existing) {
      this.resolvedMedia.set(block, existing);
      return;
    }
    const objId = this.writer.registerImage(prepared);
    const name = `Im${this.imageObjectIds.size + 1}`;
    this.imageObjectIds.set(name, objId);
    const entry: ResolvedPdfMedia = { xObjectName: name, image: prepared };
    dedupe.set(key, entry);
    this.resolvedMedia.set(block, entry);
  }

  prepareMediaSync(): void {
    const dedupe = new Map<string, ResolvedPdfMedia>();
    for (const sec of this.doc.sections) {
      for (const block of sec.blocks) {
        if (block.type !== 'image' && block.type !== 'svg') continue;
        const raw = this.resolveBlockRawMedia(block);
        if (!raw) continue;
        this.registerPreparedMedia(block, preparePdfImageSync(raw.bytes, raw.mimeType), dedupe);
      }
    }
  }

  async prepareMediaAsync(): Promise<void> {
    const dedupe = new Map<string, ResolvedPdfMedia>();
    for (const sec of this.doc.sections) {
      for (const block of sec.blocks) {
        if (block.type !== 'image' && block.type !== 'svg') continue;
        const raw = this.resolveBlockRawMedia(block);
        if (!raw) continue;
        this.registerPreparedMedia(block, await preparePdfImageAsync(raw.bytes, raw.mimeType), dedupe);
      }
    }
  }

  private addDocumentHeader(): void {
    const page = this.startPage();
    this.drawRect(page, 0, 0, this.pageW, 6, this.theme.accent);
    this.outlines.push({ title: this.doc.title, pageIndex: 0, pageHeightPt: this.pageH });

    const titleLines = this.wrapText(this.doc.title, this.contentW, FONT_BOLD, 22);
    let y = this.cursorY + 18;
    for (const line of titleLines) {
      this.drawTextLine(page, line, this.marginLeft, y, FONT_BOLD, 22, this.theme.text);
      y += 26;
    }
    if (this.doc.subtitle) {
      for (const line of this.wrapText(this.doc.subtitle, this.contentW, FONT_REG, 12)) {
        this.drawTextLine(page, line, this.marginLeft, y, FONT_REG, 12, this.theme.mutedText);
        y += 16;
      }
    }
    const meta = [this.doc.author, this.doc.createdAt ? this.doc.createdAt.slice(0, 10) : ''].filter(Boolean);
    if (meta.length > 0) {
      this.drawTextLine(page, meta.join('  |  '), this.marginLeft, y + 2, FONT_REG, 9.5, this.theme.accent);
      y += 16;
    }
    this.drawRect(page, this.marginLeft, y + 2, this.contentW, 1, this.theme.border);
    this.cursorY = y + 16;
  }

  private addHeading(block: ExportHeadingBlock): void {
    const size = block.level === 1 ? 16 : block.level === 2 ? 13.5 : 11.5;
    const lineH = size * 1.35;
    const lines = this.wrapText(block.text, this.contentW, FONT_BOLD, size);
    const totalH = lines.length * lineH + 6;
    const page = this.ensureSpace(totalH);
    let y = this.cursorY + size;
    for (const line of lines) {
      this.drawTextLine(page, line, this.marginLeft, y, FONT_BOLD, size, this.theme.text);
      y += lineH;
    }
    page.hasBodyContent = true;
    this.cursorY += totalH + 4;
  }

  private addText(block: ExportTextBlock): void {
    const variant = block.variant ?? 'paragraph';
    const size = 10.5;
    const lineH = 14.5;
    const items = variant === 'bullets' ? (block.items ?? []) : [block.text ?? ''];
    const indent = variant === 'bullets' ? 16 : variant === 'callout' ? 14 : 0;
    const maxW = this.contentW - indent - (variant === 'callout' ? 12 : 0);
    const wrappedGroups = items.map((item) => this.wrapText(item, maxW, FONT_REG, size));
    const totalLines = wrappedGroups.reduce((sum, g) => sum + g.length, 0);
    const padY = variant === 'callout' ? 16 : 4;
    const boxH = totalLines * lineH + padY;

    const page = this.ensureSpace(boxH);
    if (variant === 'callout') {
      const toneHex =
        block.tone === 'positive'
          ? this.theme.positive
          : block.tone === 'negative'
            ? this.theme.negative
            : block.tone === 'warning'
              ? this.theme.warning
              : this.theme.accent;
      this.drawRect(page, this.marginLeft, this.cursorY, this.contentW, boxH, this.theme.surface, this.theme.border, 0.75);
      this.drawRect(page, this.marginLeft, this.cursorY, 3.5, boxH, toneHex);
    }

    let y = this.cursorY + (variant === 'callout' ? 17 : 11);
    for (const lines of wrappedGroups) {
      lines.forEach((line, idx) => {
        if (variant === 'bullets' && idx === 0) {
          this.drawTextLine(page, '\u2022', this.marginLeft + 6, y, FONT_BOLD, size, this.theme.accent);
        }
        this.drawTextLine(page, line, this.marginLeft + indent, y, FONT_REG, size, this.theme.text);
        y += lineH;
      });
    }
    page.hasBodyContent = true;
    this.cursorY += boxH + 8;
  }

  private addKpiRow(block: ExportKpiRowBlock): void {
    const cardH = 58;
    const gap = 10;
    const count = block.items.length;
    const cardW = (this.contentW - gap * (count - 1)) / count;
    const page = this.ensureSpace(cardH);

    block.items.forEach((item, idx) => {
      const x = this.marginLeft + idx * (cardW + gap);
      this.drawRect(page, x, this.cursorY, cardW, cardH, this.theme.surface, this.theme.border, 0.75);
      this.drawTextLine(page, item.label, x + 10, this.cursorY + 15, FONT_REG, 8.5, this.theme.mutedText);
      this.drawTextLine(page, item.value, x + 10, this.cursorY + 34, FONT_BOLD, 15, this.theme.text);
      if (item.delta) {
        const deltaColor =
          item.tone === 'positive'
            ? this.theme.positive
            : item.tone === 'negative'
              ? this.theme.negative
              : this.theme.mutedText;
        this.drawTextLine(page, item.delta, x + 10, this.cursorY + 49, FONT_BOLD, 8.5, deltaColor);
      }
    });
    page.hasBodyContent = true;
    this.cursorY += cardH + 10;
  }

  private drawTableRow(
    page: PdfPageDraft,
    row: ExportTableRow,
    block: ExportTableBlock,
    colWidths: number[],
    topY: number,
    fillHex: string,
    textHex: string,
    bold: boolean,
    isHeader: boolean,
    topAccentHex?: string
  ): number {
    const fontSize = bold ? 9 : 8.5;
    const cellLines = block.columns.map((col, idx) => {
      const rawText = isHeader ? col.label : formatTableCellValue(row[col.key], col.format, this.locale);
      return this.wrapText(rawText, Math.max(24, colWidths[idx]! - 12), bold ? FONT_BOLD : FONT_REG, fontSize);
    });
    const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
    const rowH = maxLines * 11.5 + 10;

    this.drawRect(page, this.marginLeft, topY, this.contentW, rowH, fillHex, this.theme.border, 0.5);
    if (topAccentHex) {
      this.drawRect(page, this.marginLeft, topY, this.contentW, 1.5, topAccentHex);
    }

    let colX = this.marginLeft;
    block.columns.forEach((col, idx) => {
      const colW = colWidths[idx]!;
      const lines = cellLines[idx]!;
      let textY = topY + 13;
      for (const line of lines) {
        this.drawTextLine(
          page,
          line,
          colX + 6,
          textY,
          bold ? FONT_BOLD : FONT_REG,
          fontSize,
          textHex,
          col.align ?? 'left',
          colW - 12
        );
        textY += 11.5;
      }
      colX += colW;
    });
    return rowH;
  }

  private addTable(block: ExportTableBlock): void {
    const weights = block.columns.map((c) => c.widthRatio ?? 1);
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    const colWidths = weights.map((w) => (this.contentW * w) / sum);

    if (block.caption) {
      const p = this.ensureSpace(44);
      this.drawTextLine(p, block.caption, this.marginLeft, this.cursorY + 11, FONT_BOLD, 9.5, this.theme.mutedText);
      this.cursorY += 16;
    }

    let page = this.ensureSpace(44);
    const headerObj: ExportTableRow = {};
    page.hasBodyContent = true;
    this.cursorY += this.drawTableRow(
      page,
      headerObj,
      block,
      colWidths,
      this.cursorY,
      this.theme.headerBg,
      this.theme.headerText,
      true,
      true
    );

    block.rows.forEach((row, idx) => {
      const estLines = Math.max(
        1,
        ...block.columns.map((col, cIdx) =>
          this.wrapText(
            formatTableCellValue(row[col.key], col.format, this.locale),
            Math.max(24, colWidths[cIdx]! - 12),
            FONT_REG,
            8.5
          ).length
        )
      );
      const estH = estLines * 11.5 + 10;
      if (this.cursorY + estH > this.contentBottom) {
        page = this.startPage();
        if (this.repeatHeaders) {
          this.cursorY += this.drawTableRow(
            page,
            headerObj,
            block,
            colWidths,
            this.cursorY,
            this.theme.headerBg,
            this.theme.headerText,
            true,
            true
          );
        }
      }
      const fillHex = idx % 2 === 1 ? this.theme.surfaceAlt : this.theme.background;
      this.cursorY += this.drawTableRow(page, row, block, colWidths, this.cursorY, fillHex, this.theme.text, false, false);
      page.hasBodyContent = true;
    });

    if (block.totalsRow) {
      if (this.cursorY + 26 > this.contentBottom) {
        page = this.startPage();
        if (this.repeatHeaders) {
          this.cursorY += this.drawTableRow(
            page,
            headerObj,
            block,
            colWidths,
            this.cursorY,
            this.theme.headerBg,
            this.theme.headerText,
            true,
            true
          );
        }
      }
      this.cursorY += this.drawTableRow(
        page,
        block.totalsRow,
        block,
        colWidths,
        this.cursorY,
        this.theme.surface,
        this.theme.text,
        true,
        false,
        this.theme.accent
      );
      page.hasBodyContent = true;
    }

    this.cursorY += 10;
  }

  private addImageOrSvg(block: ExportImageBlock | ExportSvgBlock): void {
    const captionH = block.caption ? 16 : 0;
    if (block.type === 'svg' && this.renderSvgAs !== 'raster') {
      const scene = parseSvgToVectorScene(block.markup, this.theme);
      if (scene) {
        const natW = block.widthPx ?? scene.width;
        const natH = block.heightPx ?? scene.height;
        const maxBoxH = 260;
        const minNeeded = 90 + captionH;
        const page = this.ensureSpace(minNeeded);
        const availH = Math.min(maxBoxH, Math.max(minNeeded - captionH, this.contentBottom - this.cursorY - captionH));
        const fitted = fitPdfImage(this.contentW, availH, natW, natH, 'contain');
        const cmds = renderSvgSceneToPdfCommands(
          scene,
          { x: this.marginLeft + fitted.xOffset, topY: this.cursorY, w: fitted.w, h: fitted.h },
          this.pageH,
          this.registerExtGState,
          { regular: FONT_REG, bold: FONT_BOLD },
          {
            measure: (txt, sz, isBold) =>
              this.fontSession.measureWidth(txt, sz, isBold ? FONT_BOLD : FONT_REG),
            encodeTj: (txt, isBold) => this.fontSession.encodeTj(txt, isBold ? FONT_BOLD : FONT_REG),
          }
        );
        page.cmds.push(...cmds);
        this.cursorY += fitted.h;
        if (block.caption) {
          this.drawTextLine(
            page,
            block.caption,
            this.marginLeft,
            this.cursorY + 12,
            FONT_ITALIC,
            8.5,
            this.theme.mutedText,
            'center',
            this.contentW
          );
          this.cursorY += captionH;
        }
        page.hasBodyContent = true;
        this.cursorY += 10;
        return;
      }
    }

    const resolved = this.resolvedMedia.get(block);

    if (!resolved) {
      const cardH = 54 + captionH;
      const page = this.ensureSpace(cardH);
      this.drawRect(page, this.marginLeft, this.cursorY, this.contentW, cardH, this.theme.surface, this.theme.border, 0.75);
      const label = block.type === 'svg' ? `Vector Graphic: ${block.alt}` : `Image: ${block.alt}`;
      this.drawTextLine(page, label, this.marginLeft + 12, this.cursorY + 22, FONT_BOLD, 10, this.theme.text);
      if (block.caption) {
        this.drawTextLine(page, block.caption, this.marginLeft + 12, this.cursorY + 38, FONT_ITALIC, 9, this.theme.mutedText);
      }
      page.hasBodyContent = true;
      this.cursorY += cardH + 10;
      return;
    }

    const natW = block.widthPx ?? resolved.image.width;
    const natH = block.heightPx ?? resolved.image.height;
    const maxBoxH = 260;
    const minNeeded = 90 + captionH;
    const page = this.ensureSpace(minNeeded);
    const availH = Math.min(maxBoxH, Math.max(minNeeded - captionH, this.contentBottom - this.cursorY - captionH));
    const fitted = fitPdfImage(
      this.contentW,
      availH,
      natW,
      natH,
      block.type === 'image' ? block.fit ?? 'contain' : 'contain'
    );

    const drawX = this.marginLeft + fitted.xOffset;
    const bottomY = this.py(this.cursorY + fitted.h);
    page.cmds.push(
      `q ${fitted.w.toFixed(2)} 0 0 ${fitted.h.toFixed(2)} ${drawX.toFixed(2)} ${bottomY.toFixed(2)} cm /${resolved.xObjectName} Do Q`
    );
    page.usedImages.add(resolved.xObjectName);
    this.cursorY += fitted.h;

    if (block.caption) {
      this.drawTextLine(
        page,
        block.caption,
        this.marginLeft,
        this.cursorY + 12,
        FONT_ITALIC,
        8.5,
        this.theme.mutedText,
        'center',
        this.contentW
      );
      this.cursorY += captionH;
    }
    page.hasBodyContent = true;
    this.cursorY += 10;
  }

  private processBlock(block: ExportBlock): void {
    switch (block.type) {
      case 'heading':
        this.addHeading(block);
        return;
      case 'text':
        this.addText(block);
        return;
      case 'kpiRow':
        this.addKpiRow(block);
        return;
      case 'table':
        this.addTable(block);
        return;
      case 'image':
      case 'svg':
        this.addImageOrSvg(block);
        return;
      case 'chart': {
        const svgBlock: ExportSvgBlock = {
          type: 'svg',
          markup: renderExportChartToSvg(block, this.theme),
          widthPx: block.widthPx ?? 560,
          heightPx: block.heightPx ?? 280,
          alt: block.alt,
          ...(block.caption ? { caption: block.caption } : {}),
        };
        this.addImageOrSvg(svgBlock);
        return;
      }
      case 'pageBreak':
      case 'slideBreak':
        if (this.currentPage().hasBodyContent) {
          this.startPage();
        }
        return;
      case 'speakerNotes':
        return;
    }
  }

  private stampRunningHeadersAndFooters(): void {
    const totalPages = this.pages.length;
    const headerText = this.doc.page?.headerText;
    const footerText = this.doc.page?.footerText;
    if (!headerText && !footerText && !this.showPageNumbers) return;

    this.pages.forEach((page, idx) => {
      if (headerText) {
        const y = Math.max(16, this.marginTop - 8);
        this.drawTextLine(page, headerText, this.marginLeft, y, FONT_REG, 8.5, this.theme.mutedText);
      }
      const footerY = this.pageH - Math.max(16, this.marginBottom - 12);
      if (footerText) {
        this.drawTextLine(page, footerText, this.marginLeft, footerY, FONT_REG, 8.5, this.theme.mutedText);
      }
      if (this.showPageNumbers) {
        this.drawTextLine(
          page,
          `Page ${idx + 1} of ${totalPages}`,
          this.marginLeft,
          footerY,
          FONT_REG,
          8.5,
          this.theme.mutedText,
          'right',
          this.contentW
        );
      }
    });
  }

  build(): { bytes: Uint8Array; pageCount: number } {
    const catalogId = this.writer.allocId(); // 1
    const infoId = this.writer.allocId(); // 2
    const pagesId = this.writer.allocId(); // 3

    this.addDocumentHeader();

    this.doc.sections.forEach((section, idx) => {
      if (section.pageBreakBefore && this.currentPage().hasBodyContent) {
        this.startPage();
      }
      let page = this.ensureSpace(40);
      this.outlines.push({
        title: section.title ?? `Section ${idx + 1}`,
        pageIndex: this.pages.length - 1,
        pageHeightPt: this.pageH,
      });

      if (section.title) {
        for (const line of this.wrapText(section.title, this.contentW, FONT_BOLD, 14)) {
          page = this.ensureSpace(20);
          this.drawTextLine(page, line, this.marginLeft, this.cursorY + 14, FONT_BOLD, 14, this.theme.text);
          this.cursorY += 18;
        }
      }
      if (section.subtitle) {
        for (const line of this.wrapText(section.subtitle, this.contentW, FONT_REG, 10)) {
          page = this.ensureSpace(15);
          this.drawTextLine(page, line, this.marginLeft, this.cursorY + 10, FONT_REG, 10, this.theme.mutedText);
          this.cursorY += 14;
        }
      }
      if (section.title || section.subtitle) {
        this.cursorY += 6;
        page.hasBodyContent = true;
      }

      for (const block of section.blocks) {
        this.processBlock(block);
      }
      this.cursorY += 6;
    });

    this.stampRunningHeadersAndFooters();

    const { F1: f1Id, F2: f2Id, F3: f3Id } = this.fontSession.resolveFontObjectIds(this.writer);

    const pageIds: number[] = [];
    for (const page of this.pages) {
      const contentId = this.writer.allocId();
      const pageId = this.writer.allocId();
      pageIds.push(pageId);
      this.writer.addStreamObject(contentId, '', asciiBytes(page.cmds.join('\n')));

      const xObjects = Array.from(page.usedImages)
        .map((name) => `/${name} ${this.imageObjectIds.get(name)} 0 R`)
        .join(' ');
      const xObjectDict = xObjects ? ` /XObject << ${xObjects} >>` : '';
      const extGStates = Array.from(this.extGStateObjectIds.entries())
        .map(([name, id]) => `/${name} ${id} 0 R`)
        .join(' ');
      const extGStateDict = extGStates ? ` /ExtGState << ${extGStates} >>` : '';
      this.writer.addTextObject(
        pageId,
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${this.pageW.toFixed(2)} ${this.pageH.toFixed(2)}] /Resources << /Font << /${FONT_REG} ${f1Id} 0 R /${FONT_BOLD} ${f2Id} 0 R /${FONT_ITALIC} ${f3Id} 0 R >>${xObjectDict}${extGStateDict} >> /Contents ${contentId} 0 R >>`
      );
    }

    this.writer.addTextObject(
      pagesId,
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
    );

    let outlinesEntry = '';
    if (this.outlines.length > 0) {
      const outlineRootId = this.writer.allocId();
      const itemIds = this.outlines.map(() => this.writer.allocId());
      this.writer.addTextObject(
        outlineRootId,
        `<< /Type /Outlines /First ${itemIds[0]} 0 R /Last ${itemIds[itemIds.length - 1]} 0 R /Count ${itemIds.length} >>`
      );
      this.outlines.forEach((item, idx) => {
        const targetPageId = pageIds[item.pageIndex] ?? pageIds[0]!;
        const prev = idx > 0 ? ` /Prev ${itemIds[idx - 1]} 0 R` : '';
        const next = idx < itemIds.length - 1 ? ` /Next ${itemIds[idx + 1]} 0 R` : '';
        this.writer.addTextObject(
          itemIds[idx]!,
          `<< /Title ${encodePdfMetadataString(item.title)} /Parent ${outlineRootId} 0 R${prev}${next} /Dest [${targetPageId} 0 R /FitH ${item.pageHeightPt.toFixed(2)}] >>`
        );
      });
      outlinesEntry = ` /Outlines ${outlineRootId} 0 R`;
    }

    const langEntry = this.doc.locale ? ` /Lang ${encodePdfMetadataString(this.doc.locale)}` : '';
    this.writer.addTextObject(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R${outlinesEntry}${langEntry} >>`);

    const author = this.doc.author ?? 'Pallattu Export';
    this.writer.addTextObject(
      infoId,
      `<< /Title ${encodePdfMetadataString(this.doc.title)} /Author ${encodePdfMetadataString(author)} /Creator (Pallattu Export) /Producer (Pallattu Export ISO 32000) >>`
    );

    return { bytes: this.writer.finish(catalogId, infoId), pageCount: pageIds.length };
  }
}

function buildPdfArtifact(doc: ExportDocument, options: PdfExportOptions, bytes: Uint8Array, pageCount: number): ExportArtifact {
  return {
    format: 'pdf',
    mimeType: PDF_MIME,
    fileName: defaultExportFileName(doc.title, 'pdf', options.fileName),
    bytes,
    pageCount,
  };
}

export function exportPdf(doc: ExportDocument, options: PdfExportOptions = {}): ExportArtifact {
  const validDoc = assertValidExportDocument(doc);
  const builder = new PdfLayoutBuilder(validDoc, options);
  builder.prepareMediaSync();
  const { bytes, pageCount } = builder.build();
  return buildPdfArtifact(validDoc, options, bytes, pageCount);
}

export async function exportPdfAsync(doc: ExportDocument, options: PdfExportOptions = {}): Promise<ExportArtifact> {
  const validDoc = assertValidExportDocument(doc);
  const builder = new PdfLayoutBuilder(validDoc, options);
  await builder.prepareMediaAsync();
  const { bytes, pageCount } = builder.build();
  return buildPdfArtifact(validDoc, options, bytes, pageCount);
}

function triggerPdfDownload(artifact: ExportArtifact): ExportArtifact {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    throw new Error('downloadPdf() requires a browser DOM environment (use exportPdf() in Node.js).');
  }
  const buffer = new ArrayBuffer(artifact.bytes.byteLength);
  new Uint8Array(buffer).set(artifact.bytes);
  const blob = new Blob([buffer], { type: artifact.mimeType });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = artifact.fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
  return artifact;
}

export function downloadPdf(doc: ExportDocument, options: PdfExportOptions = {}): ExportArtifact {
  return triggerPdfDownload(exportPdf(doc, options));
}

export async function downloadPdfAsync(doc: ExportDocument, options: PdfExportOptions = {}): Promise<ExportArtifact> {
  return triggerPdfDownload(await exportPdfAsync(doc, options));
}
