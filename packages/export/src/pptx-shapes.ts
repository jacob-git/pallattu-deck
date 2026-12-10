import type {
  ExportImageFit,
  ExportKpiRowBlock,
  ExportSvgBlock,
  ExportTableAlign,
  ExportTableBlock,
  ExportTableCellValue,
  ExportTableFormat,
  ExportTableRow,
} from './types.js';
import type { ResolvedPptxTheme } from './pptx-xml.js';
import { escapeXml } from './zip.js';

export const EMU_PER_INCH = 914400;
export const EMU_PER_PT = 12700;
export const EMU_PER_PX = 9525;

export interface SlideRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextParagraphSpec {
  text: string;
  bullet?: boolean;
  bold?: boolean;
  italic?: boolean;
  fontSizePt?: number;
  colorHex?: string;
  align?: ExportTableAlign;
  spaceAfterPt?: number;
}

export interface TextBoxOptions {
  id: number;
  name: string;
  rect: SlideRect;
  fontFamily: string;
  paragraphs: TextParagraphSpec[];
  fillHex?: string;
  borderHex?: string;
  borderPt?: number;
  roundRect?: boolean;
  paddingEmu?: { l: number; t: number; r: number; b: number };
  verticalAlign?: 't' | 'ctr' | 'b';
}

const ALIGN_MAP: Record<ExportTableAlign, 'l' | 'ctr' | 'r'> = {
  left: 'l',
  center: 'ctr',
  right: 'r',
};

export function formatTableCellValue(
  value: ExportTableCellValue,
  format?: ExportTableFormat,
  locale = 'en-US'
): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    try {
      if (format === 'currency') {
        return new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: 'USD',
          maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2,
        }).format(value);
      }
      if (format === 'percent') {
        const pct = Math.abs(value) <= 1 ? value : value / 100;
        return new Intl.NumberFormat(locale, {
          style: 'percent',
          maximumFractionDigits: 1,
        }).format(pct);
      }
      if (format === 'number') {
        return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
      }
    } catch {
      return String(value);
    }
    return String(value);
  }
  return String(value);
}

function buildParagraphXml(p: TextParagraphSpec, defaultFont: string): string {
  const align = ALIGN_MAP[p.align ?? 'left'];
  const sz = Math.round((p.fontSizePt ?? 12) * 100);
  const boldAttr = p.bold ? ' b="1"' : '';
  const italicAttr = p.italic ? ' i="1"' : '';
  const colorHex = p.colorHex ?? '0F172A';
  const font = escapeXml(defaultFont);
  const pPrAttrs = [`algn="${align}"`];
  if (p.bullet) {
    pPrAttrs.push('marL="228600"', 'indent="-228600"');
  }
  const spaceAfterXml =
    p.spaceAfterPt !== undefined
      ? `<a:spcAft><a:spcPts val="${Math.round(p.spaceAfterPt * 100)}"/></a:spcAft>`
      : '';
  const bulletXml = p.bullet ? '<a:buChar char="•"/>' : '';
  const rPrXml = `<a:rPr lang="en-US" sz="${sz}"${boldAttr}${italicAttr} dirty="0"><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill><a:latin typeface="${font}"/></a:rPr>`;
  const textXml = `<a:r>${rPrXml}<a:t>${escapeXml(p.text)}</a:t></a:r>`;

  return `<a:p><a:pPr ${pPrAttrs.join(' ')}>${spaceAfterXml}${bulletXml}</a:pPr>${textXml}</a:p>`;
}

export function buildTextBoxXml(opts: TextBoxOptions): string {
  const { rect } = opts;
  const geom = opts.roundRect ? 'roundRect' : 'rect';
  const avLst = opts.roundRect ? '<a:avLst><a:gd name="adj" fmla="val 6000"/></a:avLst>' : '<a:avLst/>';
  const fillXml = opts.fillHex
    ? `<a:solidFill><a:srgbClr val="${opts.fillHex}"/></a:solidFill>`
    : '<a:noFill/>';
  const lnXml = opts.borderHex
    ? `<a:ln w="${Math.round((opts.borderPt ?? 1) * EMU_PER_PT)}"><a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill></a:ln>`
    : '';
  const pad = opts.paddingEmu ?? { l: 72000, t: 45000, r: 72000, b: 45000 };
  const anchor = opts.verticalAlign ?? 't';
  const paragraphs =
    opts.paragraphs.length > 0
      ? opts.paragraphs.map((p) => buildParagraphXml(p, opts.fontFamily)).join('')
      : '<a:p><a:endParaRPr lang="en-US"/></a:p>';

  return `<p:sp>
  <p:nvSpPr>
    <p:cNvPr id="${opts.id}" name="${escapeXml(opts.name)}"/>
    <p:cNvSpPr txBox="1"/>
    <p:nvPr/>
  </p:nvSpPr>
  <p:spPr>
    <a:xfrm><a:off x="${Math.round(rect.x)}" y="${Math.round(rect.y)}"/><a:ext cx="${Math.round(rect.w)}" cy="${Math.round(rect.h)}"/></a:xfrm>
    <a:prstGeom prst="${geom}">${avLst}</a:prstGeom>
    ${fillXml}
    ${lnXml}
  </p:spPr>
  <p:txBody>
    <a:bodyPr wrap="square" anchor="${anchor}" lIns="${pad.l}" tIns="${pad.t}" rIns="${pad.r}" bIns="${pad.b}"/>
    <a:lstStyle/>
    ${paragraphs}
  </p:txBody>
</p:sp>`;
}

export function buildAccentBarXml(id: number, name: string, rect: SlideRect, fillHex: string): string {
  return `<p:sp>
  <p:nvSpPr><p:cNvPr id="${id}" name="${escapeXml(name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
  <p:spPr>
    <a:xfrm><a:off x="${Math.round(rect.x)}" y="${Math.round(rect.y)}"/><a:ext cx="${Math.round(rect.w)}" cy="${Math.round(rect.h)}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
    <a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>
    <a:ln><a:noFill/></a:ln>
  </p:spPr>
</p:sp>`;
}

export function buildKpiRowXml(
  block: ExportKpiRowBlock,
  rect: SlideRect,
  theme: ResolvedPptxTheme,
  nextId: () => number
): string[] {
  const count = block.items.length;
  const gap = Math.round(0.16 * EMU_PER_INCH);
  const cardWidth = Math.max(EMU_PER_INCH, Math.floor((rect.w - gap * (count - 1)) / count));
  const shapes: string[] = [];

  block.items.forEach((item, idx) => {
    const cardX = rect.x + idx * (cardWidth + gap);
    const deltaColor =
      item.tone === 'positive'
        ? theme.positive
        : item.tone === 'negative'
          ? theme.negative
          : theme.mutedText;
    const paragraphs: TextParagraphSpec[] = [
      { text: item.label, fontSizePt: 10, colorHex: theme.mutedText, spaceAfterPt: 4 },
      { text: item.value, fontSizePt: 20, bold: true, colorHex: theme.text, spaceAfterPt: item.delta ? 3 : 0 },
    ];
    if (item.delta) {
      paragraphs.push({ text: item.delta, fontSizePt: 10, bold: true, colorHex: deltaColor });
    }
    shapes.push(
      buildTextBoxXml({
        id: nextId(),
        name: `KPI Card ${idx + 1}`,
        rect: { x: cardX, y: rect.y, w: cardWidth, h: rect.h },
        fontFamily: theme.fontFamily,
        paragraphs,
        fillHex: theme.surface,
        borderHex: theme.border,
        borderPt: 0.75,
        roundRect: true,
        paddingEmu: { l: 110000, t: 85000, r: 110000, b: 85000 },
        verticalAlign: 'ctr',
      })
    );
  });

  return shapes;
}

function buildTableCellXml(opts: {
  text: string;
  align: ExportTableAlign;
  fontFamily: string;
  fontSizePt: number;
  bold: boolean;
  textHex: string;
  fillHex: string;
  borderHex: string;
  topAccentHex?: string;
}): string {
  const topBorder = opts.topAccentHex
    ? `<a:lnT w="19050"><a:solidFill><a:srgbClr val="${opts.topAccentHex}"/></a:solidFill></a:lnT>`
    : `<a:lnT w="6350"><a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill></a:lnT>`;
  const sideBorder = `<a:solidFill><a:srgbClr val="${opts.borderHex}"/></a:solidFill>`;
  const pXml = buildParagraphXml(
    {
      text: opts.text,
      align: opts.align,
      fontSizePt: opts.fontSizePt,
      bold: opts.bold,
      colorHex: opts.textHex,
    },
    opts.fontFamily
  );

  return `<a:tc>
  <a:txBody>
    <a:bodyPr wrap="square"/>
    <a:lstStyle/>
    ${pXml}
  </a:txBody>
  <a:tcPr marL="82000" marR="82000" marT="50000" marB="50000" anchor="ctr">
    <a:lnL w="6350">${sideBorder}</a:lnL>
    <a:lnR w="6350">${sideBorder}</a:lnR>
    ${topBorder}
    <a:lnB w="6350">${sideBorder}</a:lnB>
    <a:solidFill><a:srgbClr val="${opts.fillHex}"/></a:solidFill>
  </a:tcPr>
</a:tc>`;
}

export function buildTableXml(opts: {
  id: number;
  name: string;
  block: ExportTableBlock;
  rowsSlice: ExportTableRow[];
  includeHeader?: boolean;
  includeTotals: boolean;
  rect: SlideRect;
  rowHeightEmu: number;
  theme: ResolvedPptxTheme;
  locale: string;
}): string {
  const { block, rowsSlice, includeTotals, rect, rowHeightEmu, theme, locale } = opts;
  const includeHeader = opts.includeHeader !== false;
  const colWeights = block.columns.map((c) => c.widthRatio ?? 1);
  const weightSum = colWeights.reduce((sum, w) => sum + w, 0) || 1;
  const colWidths = colWeights.map((w) => Math.max(360000, Math.floor((rect.w * w) / weightSum)));
  const gridColsXml = colWidths.map((w) => `<a:gridCol w="${w}"/>`).join('');

  const rowsXml: string[] = [];
  if (includeHeader) {
    const headerCells = block.columns
      .map((col) =>
        buildTableCellXml({
          text: col.label,
          align: col.align ?? 'left',
          fontFamily: theme.fontFamily,
          fontSizePt: 10.5,
          bold: true,
          textHex: theme.headerText,
          fillHex: theme.headerBg,
          borderHex: theme.border,
        })
      )
      .join('');
    rowsXml.push(`<a:tr h="${rowHeightEmu}">${headerCells}</a:tr>`);
  }

  rowsSlice.forEach((row, idx) => {
    const fillHex = idx % 2 === 1 ? theme.surfaceAlt : theme.background;
    const cells = block.columns
      .map((col) =>
        buildTableCellXml({
          text: formatTableCellValue(row[col.key], col.format, locale),
          align: col.align ?? 'left',
          fontFamily: theme.fontFamily,
          fontSizePt: 10,
          bold: false,
          textHex: theme.text,
          fillHex,
          borderHex: theme.border,
        })
      )
      .join('');
    rowsXml.push(`<a:tr h="${rowHeightEmu}">${cells}</a:tr>`);
  });

  if (includeTotals && block.totalsRow) {
    const totalCells = block.columns
      .map((col) =>
        buildTableCellXml({
          text: formatTableCellValue(block.totalsRow?.[col.key], col.format, locale),
          align: col.align ?? 'left',
          fontFamily: theme.fontFamily,
          fontSizePt: 10.5,
          bold: true,
          textHex: theme.text,
          fillHex: theme.surface,
          borderHex: theme.border,
          topAccentHex: theme.accent,
        })
      )
      .join('');
    rowsXml.push(`<a:tr h="${rowHeightEmu}">${totalCells}</a:tr>`);
  }

  const lastRowAttr = includeTotals && block.totalsRow ? ' lastRow="1"' : '';
  return `<p:graphicFrame>
  <p:nvGraphicFramePr>
    <p:cNvPr id="${opts.id}" name="${escapeXml(opts.name)}"/>
    <p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr>
    <p:nvPr/>
  </p:nvGraphicFramePr>
  <p:xfrm><a:off x="${Math.round(rect.x)}" y="${Math.round(rect.y)}"/><a:ext cx="${Math.round(rect.w)}" cy="${Math.round(rect.h)}"/></p:xfrm>
  <a:graphic>
    <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
      <a:tbl>
        <a:tblPr firstRow="1" bandRow="1"${lastRowAttr}/>
        <a:tblGrid>${gridColsXml}</a:tblGrid>
        ${rowsXml.join('\n        ')}
      </a:tbl>
    </a:graphicData>
  </a:graphic>
</p:graphicFrame>`;
}

export function fitImageBox(
  box: SlideRect,
  naturalW?: number,
  naturalH?: number,
  fit: ExportImageFit = 'contain'
): SlideRect {
  if (!naturalW || !naturalH || naturalW <= 0 || naturalH <= 0) {
    return box;
  }
  const natW = naturalW * EMU_PER_PX;
  const natH = naturalH * EMU_PER_PX;
  const scaleX = box.w / natW;
  const scaleY = box.h / natH;
  const rawScale = fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const scale = fit === 'scaleDown' ? Math.min(1, rawScale) : rawScale;
  const w = Math.min(box.w, Math.round(natW * scale));
  const h = Math.min(box.h, Math.round(natH * scale));
  const x = box.x + Math.round((box.w - w) / 2);
  const y = box.y + Math.round((box.h - h) / 2);
  return { x, y, w, h };
}

export function buildPictureXml(opts: {
  id: number;
  name: string;
  alt: string;
  rId: string;
  rect: SlideRect;
}): string {
  return `<p:pic>
  <p:nvPicPr>
    <p:cNvPr id="${opts.id}" name="${escapeXml(opts.name)}" descr="${escapeXml(opts.alt)}"/>
    <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
    <p:nvPr/>
  </p:nvPicPr>
  <p:blipFill>
    <a:blip r:embed="${opts.rId}"/>
    <a:stretch><a:fillRect/></a:stretch>
  </p:blipFill>
  <p:spPr>
    <a:xfrm><a:off x="${Math.round(opts.rect.x)}" y="${Math.round(opts.rect.y)}"/><a:ext cx="${Math.round(opts.rect.w)}" cy="${Math.round(opts.rect.h)}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
  </p:spPr>
</p:pic>`;
}

export function buildSvgPlaceholderXml(
  block: ExportSvgBlock,
  rect: SlideRect,
  theme: ResolvedPptxTheme,
  nextId: () => number
): string {
  const paragraphs: TextParagraphSpec[] = [
    { text: `Vector Graphic: ${block.alt}`, fontSizePt: 12, bold: true, colorHex: theme.text, align: 'center', spaceAfterPt: 4 },
    {
      text: block.caption ?? 'No PNG fallback provided for offline SVG rasterization.',
      fontSizePt: 10,
      colorHex: theme.mutedText,
      align: 'center',
    },
  ];
  return buildTextBoxXml({
    id: nextId(),
    name: 'SVG Placeholder',
    rect,
    fontFamily: theme.fontFamily,
    paragraphs,
    fillHex: theme.surface,
    borderHex: theme.border,
    borderPt: 1,
    roundRect: true,
    verticalAlign: 'ctr',
  });
}
