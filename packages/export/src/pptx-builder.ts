import { buildChartGraphicFrameXml, buildNativeChartPart } from './pptx-chart.js';
import {
  EMU_PER_INCH,
  EMU_PER_PT,
  buildAccentBarXml,
  buildKpiRowXml,
  buildPictureXml,
  buildSvgPlaceholderXml,
  buildTableXml,
  buildTextBoxXml,
  fitImageBox,
  type TextParagraphSpec,
} from './pptx-shapes.js';
import { buildSvgVectorGroupXml } from './pptx-svg-vector.js';
import { parseSvgToVectorScene } from './svg-vector.js';
import {
  assemblePptxArchive,
  resolvePptxTheme,
  type PptxArchiveChart,
  type ResolvedPptxTheme,
} from './pptx-xml.js';
import type {
  ExportArtifact,
  ExportBlock,
  ExportChartBlock,
  ExportDocument,
  ExportHeadingBlock,
  ExportImageBlock,
  ExportSvgBlock,
  ExportTableBlock,
  ExportTextBlock,
  PptxExportOptions,
} from './types.js';
import { assertValidExportDocument } from './validate.js';
import { parseImageDataUrl, readImageDimensions } from './zip.js';

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const SLIDE_HEIGHT_EMU = 6858000; // 7.5"
const MARGIN_X = Math.round(0.6 * EMU_PER_INCH);
const MARGIN_TOP = Math.round(0.5 * EMU_PER_INCH);
const FOOTER_Y = SLIDE_HEIGHT_EMU - Math.round(0.45 * EMU_PER_INCH);
const CONTENT_BOTTOM = FOOTER_Y - Math.round(0.18 * EMU_PER_INCH);
const BLOCK_GAP = Math.round(0.18 * EMU_PER_INCH);
const TABLE_ROW_EMU = Math.round(0.36 * EMU_PER_INCH);

interface MediaEntry {
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg';
  bytes: Uint8Array;
  naturalWidth?: number;
  naturalHeight?: number;
}

interface SlideDraft {
  isCover: boolean;
  shapes: string[];
  imageRels: Array<{ rId: string; mediaFileName: string }>;
  chartRels: Array<{ rId: string; chartFileName: string }>;
  notesParts: string[];
  hasBodyContent: boolean;
}

class PptxDeckBuilder {
  private readonly theme: ResolvedPptxTheme;
  private readonly slideWidth: number;
  private readonly slideSizeType?: string;
  private readonly contentWidth: number;
  private readonly locale: string;
  private readonly repeatHeaders: boolean;
  private readonly includeNotes: boolean;
  private readonly renderSvgAs: 'vector' | 'raster';
  private readonly mediaEntries: MediaEntry[] = [];
  private readonly mediaByKey = new Map<string, MediaEntry>();
  private readonly chartEntries: PptxArchiveChart[] = [];
  private readonly slides: SlideDraft[] = [];
  private nextShapeId = 2;
  private cursorY = MARGIN_TOP;

  constructor(private readonly doc: ExportDocument, options: PptxExportOptions) {
    this.theme = resolvePptxTheme(doc.theme);
    const aspect = options.slideAspect ?? doc.page?.slideAspect ?? '16:9';
    this.slideWidth = aspect === '4:3' ? 9144000 : 12192000;
    this.slideSizeType = aspect === '4:3' ? 'screen4x3' : undefined;
    this.contentWidth = this.slideWidth - MARGIN_X * 2;
    this.locale = doc.locale ?? 'en-US';
    this.repeatHeaders = doc.page?.repeatTableHeaders !== false;
    this.includeNotes = options.includeSpeakerNotes !== false;
    this.renderSvgAs = options.renderSvgAs ?? 'vector';
  }

  private allocId = (): number => this.nextShapeId++;

  private estimateWrappedLines(text: string, fontSizePt: number, widthEmu: number): number {
    const usablePts = Math.max(80, widthEmu / EMU_PER_PT - 18);
    const charsPerLine = Math.max(16, Math.floor(usablePts / (fontSizePt * 0.56)));
    return text.split(/\r?\n/).reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
  }

  private registerMedia(bytes: Uint8Array, mimeType: 'image/png' | 'image/jpeg'): MediaEntry {
    const key = `${mimeType}:${bytes.byteLength}:${bytes[0] ?? 0}:${bytes[bytes.length - 1] ?? 0}`;
    const existing = this.mediaByKey.get(key);
    if (existing && existing.bytes.byteLength === bytes.byteLength) {
      let same = true;
      for (let i = 0; i < bytes.length; i++) {
        if (existing.bytes[i] !== bytes[i]) {
          same = false;
          break;
        }
      }
      if (same) return existing;
    }

    const ext = mimeType === 'image/png' ? 'png' : 'jpeg';
    const fileName = `image${this.mediaEntries.length + 1}.${ext}`;
    const dims = readImageDimensions(bytes, mimeType);
    const entry: MediaEntry = {
      fileName,
      mimeType,
      bytes,
      ...(dims ? { naturalWidth: dims.width, naturalHeight: dims.height } : {}),
    };
    this.mediaEntries.push(entry);
    this.mediaByKey.set(key, entry);
    return entry;
  }

  private createSlide(isCover: boolean, title?: string, subtitle?: string, notes?: string): SlideDraft {
    const slide: SlideDraft = {
      isCover,
      shapes: [],
      imageRels: [],
      chartRels: [],
      notesParts: [],
      hasBodyContent: false,
    };
    if (notes && this.includeNotes) {
      slide.notesParts.push(notes);
    }
    this.slides.push(slide);
    this.cursorY = MARGIN_TOP;

    if (!isCover && (title || subtitle)) {
      slide.shapes.push(
        buildAccentBarXml(this.allocId(), 'Header Accent', { x: 0, y: 0, w: this.slideWidth, h: 68580 }, this.theme.accent)
      );
      const paragraphs: TextParagraphSpec[] = [];
      if (title) {
        paragraphs.push({ text: title, fontSizePt: 21, bold: true, colorHex: this.theme.text, spaceAfterPt: subtitle ? 3 : 0 });
      }
      if (subtitle) {
        paragraphs.push({ text: subtitle, fontSizePt: 11.5, colorHex: this.theme.mutedText });
      }
      const headerHeight = title && subtitle ? Math.round(0.86 * EMU_PER_INCH) : Math.round(0.56 * EMU_PER_INCH);
      slide.shapes.push(
        buildTextBoxXml({
          id: this.allocId(),
          name: 'Slide Title',
          rect: { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h: headerHeight },
          fontFamily: this.theme.fontFamily,
          paragraphs,
          paddingEmu: { l: 0, t: 0, r: 0, b: 0 },
        })
      );
      this.cursorY += headerHeight + Math.round(0.14 * EMU_PER_INCH);
    }

    return slide;
  }

  private ensureSpace(requiredH: number, sectionTitle?: string): SlideDraft {
    const current = this.slides[this.slides.length - 1]!;
    if (this.cursorY + requiredH <= CONTENT_BOTTOM || !current.hasBodyContent) {
      return current;
    }
    const contTitle = sectionTitle ? `${sectionTitle} (cont.)` : undefined;
    return this.createSlide(false, contTitle);
  }

  private addCoverSlide(author: string): void {
    const slide = this.createSlide(true, undefined, undefined, this.doc.speakerNotes);
    const barW = Math.round(0.16 * EMU_PER_INCH);
    slide.shapes.push(
      buildAccentBarXml(this.allocId(), 'Cover Accent Bar', { x: 0, y: 0, w: barW, h: SLIDE_HEIGHT_EMU }, this.theme.accent)
    );

    const titleX = MARGIN_X + Math.round(0.25 * EMU_PER_INCH);
    const titleW = this.slideWidth - titleX - MARGIN_X;
    const paragraphs: TextParagraphSpec[] = [
      { text: this.doc.title, fontSizePt: 34, bold: true, colorHex: this.theme.text, spaceAfterPt: 10 },
    ];
    if (this.doc.subtitle) {
      paragraphs.push({ text: this.doc.subtitle, fontSizePt: 17, colorHex: this.theme.mutedText, spaceAfterPt: 14 });
    }
    const metaParts = [author, this.doc.createdAt ? this.doc.createdAt.slice(0, 10) : ''].filter(Boolean);
    if (metaParts.length > 0) {
      paragraphs.push({ text: metaParts.join('  |  '), fontSizePt: 12, colorHex: this.theme.accent });
    }

    slide.shapes.push(
      buildTextBoxXml({
        id: this.allocId(),
        name: 'Cover Title Block',
        rect: { x: titleX, y: Math.round(1.9 * EMU_PER_INCH), w: titleW, h: Math.round(3.4 * EMU_PER_INCH) },
        fontFamily: this.theme.fontFamily,
        paragraphs,
        verticalAlign: 'ctr',
      })
    );
  }

  private addHeadingBlock(block: ExportHeadingBlock, sectionTitle?: string): void {
    const fontSizePt = block.level === 1 ? 20 : block.level === 2 ? 16 : 13.5;
    const lines = this.estimateWrappedLines(block.text, fontSizePt, this.contentWidth);
    const h = Math.max(Math.round(0.4 * EMU_PER_INCH), Math.round((lines * fontSizePt * 1.45 + 10) * EMU_PER_PT));
    const slide = this.ensureSpace(h, sectionTitle);
    slide.shapes.push(
      buildTextBoxXml({
        id: this.allocId(),
        name: `Heading ${block.level}`,
        rect: { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h },
        fontFamily: this.theme.fontFamily,
        paragraphs: [{ text: block.text, fontSizePt, bold: true, colorHex: this.theme.text }],
        paddingEmu: { l: 0, t: 25000, r: 0, b: 25000 },
      })
    );
    slide.hasBodyContent = true;
    this.cursorY += h + Math.round(0.08 * EMU_PER_INCH);
  }

  private addTextBlock(block: ExportTextBlock, sectionTitle?: string): void {
    const variant = block.variant ?? 'paragraph';
    const fontSizePt = variant === 'callout' ? 12.5 : 12;
    const items = variant === 'bullets' ? (block.items ?? []) : [block.text ?? ''];
    const paragraphs: TextParagraphSpec[] = items.map((line, idx) => ({
      text: line,
      bullet: variant === 'bullets',
      fontSizePt,
      colorHex: this.theme.text,
      spaceAfterPt: idx < items.length - 1 ? 5 : 0,
    }));

    const textWidth = variant === 'callout' ? this.contentWidth - Math.round(0.28 * EMU_PER_INCH) : this.contentWidth;
    const totalLines = items.reduce((sum, line) => sum + this.estimateWrappedLines(line, fontSizePt, textWidth), 0);
    const extraSpacing = (items.length - 1) * 5 + (variant === 'callout' ? 22 : 12);
    const h = Math.max(Math.round(0.45 * EMU_PER_INCH), Math.round((totalLines * fontSizePt * 1.45 + extraSpacing) * EMU_PER_PT));

    const slide = this.ensureSpace(h, sectionTitle);
    const toneColor =
      block.tone === 'positive'
        ? this.theme.positive
        : block.tone === 'negative'
          ? this.theme.negative
          : block.tone === 'warning'
            ? this.theme.warning
            : this.theme.accent;

    slide.shapes.push(
      buildTextBoxXml({
        id: this.allocId(),
        name: `Text (${variant})`,
        rect: { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h },
        fontFamily: this.theme.fontFamily,
        paragraphs,
        ...(variant === 'callout'
          ? {
              fillHex: this.theme.surface,
              borderHex: toneColor,
              borderPt: 1.5,
              roundRect: true,
              paddingEmu: { l: 130000, t: 90000, r: 130000, b: 90000 },
            }
          : { paddingEmu: { l: 0, t: 20000, r: 0, b: 20000 } }),
      })
    );
    slide.hasBodyContent = true;
    this.cursorY += h + BLOCK_GAP;
  }

  private addTableBlock(block: ExportTableBlock, sectionTitle?: string): void {
    const captionH = block.caption ? Math.round(0.32 * EMU_PER_INCH) : 0;
    const minNeeded = captionH + TABLE_ROW_EMU * 2;
    let slide = this.ensureSpace(minNeeded, sectionTitle);
    let remainingRows = [...block.rows];
    let firstChunk = true;

    while (remainingRows.length > 0 || (firstChunk && (remainingRows.length === 0 || Boolean(block.totalsRow)))) {
      if (firstChunk && block.caption) {
        slide.shapes.push(
          buildTextBoxXml({
            id: this.allocId(),
            name: 'Table Caption',
            rect: { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h: captionH },
            fontFamily: this.theme.fontFamily,
            paragraphs: [{ text: block.caption, fontSizePt: 11.5, bold: true, colorHex: this.theme.mutedText }],
            paddingEmu: { l: 0, t: 15000, r: 0, b: 15000 },
          })
        );
        this.cursorY += captionH;
      }

      const includeHeader = firstChunk || this.repeatHeaders;
      const availH = Math.max(TABLE_ROW_EMU * 2, CONTENT_BOTTOM - this.cursorY);
      const maxSlots = Math.max(2, Math.floor(availH / TABLE_ROW_EMU));
      const dataCapacity = Math.max(1, maxSlots - (includeHeader ? 1 : 0));

      let slice: typeof remainingRows;
      let includeTotals = false;
      if (remainingRows.length === 0) {
        slice = [];
        includeTotals = Boolean(block.totalsRow);
      } else if (remainingRows.length <= dataCapacity) {
        if (block.totalsRow && remainingRows.length === dataCapacity && dataCapacity > 1) {
          slice = remainingRows.slice(0, dataCapacity - 1);
          remainingRows = remainingRows.slice(dataCapacity - 1);
        } else {
          slice = remainingRows;
          remainingRows = [];
          includeTotals = Boolean(block.totalsRow) && slice.length + 1 <= dataCapacity;
        }
      } else {
        slice = remainingRows.slice(0, dataCapacity);
        remainingRows = remainingRows.slice(dataCapacity);
      }

      const rowCount = (includeHeader ? 1 : 0) + slice.length + (includeTotals ? 1 : 0);
      const tableH = rowCount * TABLE_ROW_EMU;
      slide.shapes.push(
        buildTableXml({
          id: this.allocId(),
          name: block.caption ?? 'Data Table',
          block,
          rowsSlice: slice,
          includeHeader,
          includeTotals,
          rect: { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h: tableH },
          rowHeightEmu: TABLE_ROW_EMU,
          theme: this.theme,
          locale: this.locale,
        })
      );
      slide.hasBodyContent = true;
      this.cursorY += tableH + BLOCK_GAP;
      firstChunk = false;

      const needsTotalsContinuation = Boolean(block.totalsRow) && !includeTotals;
      if (remainingRows.length === 0 && !needsTotalsContinuation) {
        break;
      }

      const contTitle = sectionTitle ? `${sectionTitle} (cont.)` : undefined;
      slide = this.createSlide(false, contTitle);
    }
  }

  private addVisualMedia(opts: {
    bytes?: Uint8Array;
    dataUrl?: string;
    mimeType?: 'image/png' | 'image/jpeg';
    widthPx?: number;
    heightPx?: number;
    fit?: 'contain' | 'cover' | 'scaleDown';
    alt: string;
    caption?: string;
    sectionTitle?: string;
    fullSlide?: boolean;
  }): boolean {
    let mediaBytes = opts.bytes;
    let mediaMime = opts.mimeType;

    if (!mediaBytes && opts.dataUrl) {
      const parsed = parseImageDataUrl(opts.dataUrl);
      if (parsed) {
        mediaBytes = parsed.bytes;
        mediaMime = parsed.mimeType;
      }
    }
    if (!mediaBytes || mediaBytes.byteLength === 0) {
      return false;
    }

    const entry = this.registerMedia(mediaBytes, mediaMime ?? 'image/png');
    const captionH = opts.caption ? Math.round(0.3 * EMU_PER_INCH) : 0;
    const remaining = CONTENT_BOTTOM - this.cursorY - captionH;
    const minImageH = Math.round(2.1 * EMU_PER_INCH);
    let slide = this.slides[this.slides.length - 1]!;
    if (remaining < minImageH && slide.hasBodyContent) {
      slide = this.createSlide(false, opts.sectionTitle ? `${opts.sectionTitle} (cont.)` : undefined);
    }

    const pad = Math.round(0.15 * EMU_PER_INCH);
    const targetBounds =
      opts.fullSlide && !slide.hasBodyContent && !opts.caption
        ? {
            x: pad,
            y: pad,
            w: this.slideWidth - pad * 2,
            h: SLIDE_HEIGHT_EMU - pad * 2,
          }
        : {
            x: MARGIN_X,
            y: this.cursorY,
            w: this.contentWidth,
            h: Math.min(Math.round(3.8 * EMU_PER_INCH), Math.max(minImageH, CONTENT_BOTTOM - this.cursorY - captionH)),
          };

    const fitted = fitImageBox(
      targetBounds,
      opts.widthPx ?? entry.naturalWidth,
      opts.heightPx ?? entry.naturalHeight,
      opts.fit ?? 'contain'
    );

    const rId = `rId${slide.imageRels.length + slide.chartRels.length + 2}`;
    slide.imageRels.push({ rId, mediaFileName: entry.fileName });
    slide.shapes.push(
      buildPictureXml({
        id: this.allocId(),
        name: opts.alt,
        alt: opts.alt,
        rId,
        rect: fitted,
      })
    );

    this.cursorY = fitted.y + fitted.h;
    if (opts.caption) {
      slide.shapes.push(
        buildTextBoxXml({
          id: this.allocId(),
          name: 'Media Caption',
          rect: { x: MARGIN_X, y: this.cursorY + 30000, w: this.contentWidth, h: captionH },
          fontFamily: this.theme.fontFamily,
          paragraphs: [{ text: opts.caption, fontSizePt: 10, italic: true, colorHex: this.theme.mutedText, align: 'center' }],
          paddingEmu: { l: 0, t: 10000, r: 0, b: 10000 },
        })
      );
      this.cursorY += captionH + 30000;
    }
    slide.hasBodyContent = true;
    this.cursorY += BLOCK_GAP;
    return true;
  }

  private addImageOrSvgBlock(
    block: ExportImageBlock | ExportSvgBlock,
    sectionTitle?: string,
    fullSlide?: boolean
  ): void {
    if (block.type === 'image') {
      const rendered = this.addVisualMedia({
        bytes: block.bytes,
        dataUrl: block.dataUrl,
        mimeType: block.mimeType,
        widthPx: block.widthPx,
        heightPx: block.heightPx,
        fit: block.fit,
        alt: block.alt,
        caption: block.caption,
        sectionTitle,
        fullSlide,
      });
      if (!rendered) {
        const h = Math.round(1.4 * EMU_PER_INCH);
        const slide = this.ensureSpace(h, sectionTitle);
        slide.shapes.push(
          buildTextBoxXml({
            id: this.allocId(),
            name: 'External Image Reference',
            rect: { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h },
            fontFamily: this.theme.fontFamily,
            paragraphs: [
              { text: `Image: ${block.alt}`, fontSizePt: 12, bold: true, colorHex: this.theme.text, align: 'center', spaceAfterPt: 4 },
              { text: block.caption ?? block.dataUrl ?? '', fontSizePt: 10, colorHex: this.theme.mutedText, align: 'center' },
            ],
            fillHex: this.theme.surface,
            borderHex: this.theme.border,
            borderPt: 1,
            roundRect: true,
            verticalAlign: 'ctr',
          })
        );
        slide.hasBodyContent = true;
        this.cursorY += h + BLOCK_GAP;
      }
      return;
    }

    if (this.renderSvgAs !== 'raster') {
      const scene = parseSvgToVectorScene(block.markup, this.theme);
      if (scene) {
        const captionH = block.caption ? Math.round(0.3 * EMU_PER_INCH) : 0;
        const minImageH = Math.round(2.1 * EMU_PER_INCH);
        const slide = this.ensureSpace(minImageH + captionH, sectionTitle);
        const availH = Math.min(Math.round(3.8 * EMU_PER_INCH), Math.max(minImageH, CONTENT_BOTTOM - this.cursorY - captionH));
        const fitted = fitImageBox(
          { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h: availH },
          block.widthPx ?? scene.width,
          block.heightPx ?? scene.height,
          'contain'
        );
        slide.shapes.push(
          buildSvgVectorGroupXml({
            scene,
            rect: fitted,
            name: block.alt,
            fontFamily: this.theme.fontFamily,
            nextId: this.allocId,
          })
        );
        this.cursorY = fitted.y + fitted.h;
        if (block.caption) {
          slide.shapes.push(
            buildTextBoxXml({
              id: this.allocId(),
              name: 'Media Caption',
              rect: { x: MARGIN_X, y: this.cursorY + 30000, w: this.contentWidth, h: captionH },
              fontFamily: this.theme.fontFamily,
              paragraphs: [{ text: block.caption, fontSizePt: 10, italic: true, colorHex: this.theme.mutedText, align: 'center' }],
              paddingEmu: { l: 0, t: 10000, r: 0, b: 10000 },
            })
          );
          this.cursorY += captionH + 30000;
        }
        slide.hasBodyContent = true;
        this.cursorY += BLOCK_GAP;
        return;
      }
    }

    if (block.pngFallbackDataUrl) {
      const rendered = this.addVisualMedia({
        dataUrl: block.pngFallbackDataUrl,
        mimeType: 'image/png',
        widthPx: block.widthPx,
        heightPx: block.heightPx,
        fit: 'contain',
        alt: block.alt,
        caption: block.caption,
        sectionTitle,
      });
      if (rendered) return;
    }

    const h = Math.round(1.6 * EMU_PER_INCH);
    const slide = this.ensureSpace(h, sectionTitle);
    slide.shapes.push(
      buildSvgPlaceholderXml(block, { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h }, this.theme, this.allocId)
    );
    slide.hasBodyContent = true;
    this.cursorY += h + BLOCK_GAP;
  }

  private addChartBlock(block: ExportChartBlock, sectionTitle?: string): void {
    const captionH = block.caption ? Math.round(0.3 * EMU_PER_INCH) : 0;
    const minChartH = Math.round(2.4 * EMU_PER_INCH);
    const slide = this.ensureSpace(minChartH + captionH, sectionTitle);
    const availH = Math.min(
      Math.round(4.1 * EMU_PER_INCH),
      Math.max(minChartH, CONTENT_BOTTOM - this.cursorY - captionH)
    );
    const rect =
      block.widthPx && block.heightPx
        ? fitImageBox(
            { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h: availH },
            block.widthPx,
            block.heightPx,
            'contain'
          )
        : { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h: availH };

    const chartIndex = this.chartEntries.length + 1;
    const entry = buildNativeChartPart({
      block,
      chartIndex,
      theme: this.theme,
      locale: this.locale,
    });
    this.chartEntries.push(entry);

    const rId = `rId${slide.imageRels.length + slide.chartRels.length + 2}`;
    slide.chartRels.push({ rId, chartFileName: entry.fileName });
    slide.shapes.push(
      buildChartGraphicFrameXml({
        id: this.allocId(),
        name: block.title ?? block.alt,
        alt: block.alt,
        rId,
        rect,
      })
    );
    this.cursorY = rect.y + rect.h;
    if (block.caption) {
      slide.shapes.push(
        buildTextBoxXml({
          id: this.allocId(),
          name: 'Chart Caption',
          rect: { x: MARGIN_X, y: this.cursorY + 30000, w: this.contentWidth, h: captionH },
          fontFamily: this.theme.fontFamily,
          paragraphs: [{ text: block.caption, fontSizePt: 10, italic: true, colorHex: this.theme.mutedText, align: 'center' }],
          paddingEmu: { l: 0, t: 10000, r: 0, b: 10000 },
        })
      );
      this.cursorY += captionH + 30000;
    }
    slide.hasBodyContent = true;
    this.cursorY += BLOCK_GAP;
  }

  private processBlock(block: ExportBlock, sectionTitle?: string, fullSlideImage?: boolean): void {
    switch (block.type) {
      case 'heading':
        this.addHeadingBlock(block, sectionTitle);
        return;
      case 'text':
        this.addTextBlock(block, sectionTitle);
        return;
      case 'kpiRow': {
        const h = Math.round(1.18 * EMU_PER_INCH);
        const slide = this.ensureSpace(h, sectionTitle);
        slide.shapes.push(
          ...buildKpiRowXml(block, { x: MARGIN_X, y: this.cursorY, w: this.contentWidth, h }, this.theme, this.allocId)
        );
        slide.hasBodyContent = true;
        this.cursorY += h + BLOCK_GAP;
        return;
      }
      case 'table':
        this.addTableBlock(block, sectionTitle);
        return;
      case 'image':
      case 'svg':
        this.addImageOrSvgBlock(block, sectionTitle, fullSlideImage && block.type === 'image');
        return;
      case 'chart':
        this.addChartBlock(block, sectionTitle);
        return;
      case 'pageBreak':
      case 'slideBreak':
        this.createSlide(false, sectionTitle ? `${sectionTitle} (cont.)` : undefined);
        return;
      case 'speakerNotes': {
        if (this.includeNotes && block.text.trim().length > 0) {
          this.slides[this.slides.length - 1]?.notesParts.push(block.text);
        }
      }
    }
  }

  build(options: PptxExportOptions): { bytes: Uint8Array; pageCount: number } {
    const author = options.author ?? this.doc.author ?? 'Pallattu Export';
    const createdAt = this.doc.createdAt ?? new Date().toISOString();

    if (options.includeCoverSlide !== false) {
      this.addCoverSlide(author);
    }

    for (const section of this.doc.sections) {
      this.createSlide(false, section.title, section.subtitle, section.speakerNotes);
      const bodyBlocks = section.blocks.filter((b) => b.type !== 'speakerNotes');
      const isSoloImage =
        !section.title &&
        !section.subtitle &&
        bodyBlocks.length === 1 &&
        bodyBlocks[0]?.type === 'image' &&
        !bodyBlocks[0].caption;
      for (const block of section.blocks) {
        this.processBlock(block, section.title, isSoloImage);
      }
    }

    const slideCount = this.slides.length;
    const footerText = this.doc.page?.footerText;
    const showNumbers = Boolean(this.doc.page?.showPageNumbers);
    if (footerText || showNumbers) {
      this.slides.forEach((slide, idx) => {
        if (slide.isCover) return;
        const leftW = Math.round(this.contentWidth * 0.72);
        const rightW = this.contentWidth - leftW;
        if (footerText) {
          slide.shapes.push(
            buildTextBoxXml({
              id: this.allocId(),
              name: 'Slide Footer',
              rect: { x: MARGIN_X, y: FOOTER_Y, w: leftW, h: Math.round(0.32 * EMU_PER_INCH) },
              fontFamily: this.theme.fontFamily,
              paragraphs: [{ text: footerText, fontSizePt: 9, colorHex: this.theme.mutedText }],
              paddingEmu: { l: 0, t: 0, r: 0, b: 0 },
            })
          );
        }
        if (showNumbers) {
          slide.shapes.push(
            buildTextBoxXml({
              id: this.allocId(),
              name: 'Slide Number',
              rect: { x: MARGIN_X + leftW, y: FOOTER_Y, w: rightW, h: Math.round(0.32 * EMU_PER_INCH) },
              fontFamily: this.theme.fontFamily,
              paragraphs: [{ text: `${idx + 1} / ${slideCount}`, fontSizePt: 9, colorHex: this.theme.mutedText, align: 'right' }],
              paddingEmu: { l: 0, t: 0, r: 0, b: 0 },
            })
          );
        }
      });
    }

    const bytes = assemblePptxArchive({
      title: this.doc.title,
      author,
      createdAt,
      theme: this.theme,
      slideWidth: this.slideWidth,
      slideHeight: SLIDE_HEIGHT_EMU,
      slideSizeType: this.slideSizeType,
      slides: this.slides,
      media: this.mediaEntries,
      charts: this.chartEntries,
    });

    return { bytes, pageCount: slideCount };
  }
}

function defaultPptxFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'export'}.pptx`;
}

export function exportPptx(doc: ExportDocument, options: PptxExportOptions = {}): ExportArtifact {
  const validDoc = assertValidExportDocument(doc);
  const builder = new PptxDeckBuilder(validDoc, options);
  const { bytes, pageCount } = builder.build(options);
  const rawName = options.fileName?.trim() || defaultPptxFileName(validDoc.title);
  const fileName = rawName.toLowerCase().endsWith('.pptx') ? rawName : `${rawName}.pptx`;

  return {
    format: 'pptx',
    mimeType: PPTX_MIME,
    fileName,
    bytes,
    pageCount,
  };
}

export function downloadPptx(doc: ExportDocument, options: PptxExportOptions = {}): ExportArtifact {
  const artifact = exportPptx(doc, options);
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    throw new Error('downloadPptx() requires a browser DOM environment (use exportPptx() in Node.js).');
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
