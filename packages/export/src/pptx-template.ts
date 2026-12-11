import { buildChartGraphicFrameXml, buildNativeChartPart } from './pptx-chart.js';
import {
  EMU_PER_INCH,
  buildKpiRowXml,
  buildPictureXml,
  buildTableXml,
  buildTextBoxXml,
  fitImageBox,
} from './pptx-shapes.js';
import {
  CHART_REL_TYPE,
  IMAGE_REL_TYPE,
  LAYOUT_REL_TYPE,
  NOTES_REL_TYPE,
  collectPlaceholdersInXml,
  decodeXmlEntities,
  getSlideRelsPath,
  parseRelationshipsXml,
  patchSlideTablesXml,
  readPresentationMeta,
  replaceTokensInXml,
  serializeRelationshipsXml,
  updateAppAndCoreProps,
  updateContentTypesXml,
  updatePresentationManifests,
  type ParsedRelationship,
} from './pptx-template-xml.js';
import { resolvePptxTheme } from './pptx-xml.js';
import type { TemplateMissingPlaceholderPolicy } from './template.js';
import { defaultExportFileName } from './theme-format.js';
import type {
  ExportArtifact,
  ExportBlock,
  ExportSlideOrSection,
  ExportTheme,
} from './types.js';
import { buildStoreZip, escapeXml, parseImageDataUrl, readImageDimensions, utf8Bytes } from './zip.js';
import { readZipArchive } from './zip-read.js';

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export interface PptxTemplateTablePatch {
  slide?: number;
  tableIndex?: number;
  matchToken?: string;
  headers?: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

export interface PptxTemplateImagePatch {
  slide?: number;
  imageIndex?: number;
  altMatch?: string;
  dataUrl?: string;
  bytes?: Uint8Array;
  mimeType?: 'image/png' | 'image/jpeg';
  alt?: string;
}

export interface PptxTemplateRepeatItem {
  values?: Record<string, unknown>;
  tables?: Array<Omit<PptxTemplateTablePatch, 'slide'>>;
  images?: Array<Omit<PptxTemplateImagePatch, 'slide'>>;
}

export interface PptxTemplateRepeatSlide {
  slide: number;
  items: PptxTemplateRepeatItem[];
}

export interface PptxTemplateAppendSlide extends ExportSlideOrSection {
  layoutIndex?: number;
  insertAt?: number;
}

export interface PptxTemplateFillOptions {
  values?: Record<string, unknown>;
  tables?: PptxTemplateTablePatch[];
  images?: PptxTemplateImagePatch[];
  repeatSlides?: PptxTemplateRepeatSlide[];
  removeSlides?: number[];
  appendSlides?: PptxTemplateAppendSlide[];
  missingPlaceholder?: TemplateMissingPlaceholderPolicy;
  formatValue?: (value: unknown, path: string) => string;
  title?: string;
  author?: string;
  fileName?: string;
  theme?: ExportTheme;
}

export interface PptxTemplateSlideInfo {
  slideNumber: number;
  placeholders: string[];
  tableCount: number;
  imageAlts: string[];
}

export interface PptxTemplateInfo {
  slideCount: number;
  slideWidthEmu: number;
  slideHeightEmu: number;
  layoutCount: number;
  placeholders: string[];
  slides: PptxTemplateSlideInfo[];
}

function collectPicImageAlts(slideXml: string): string[] {
  const alts: string[] = [];
  const picRe = /<p:pic\b[^>]*>([\s\S]*?)<\/p:pic>/g;
  let m: RegExpExecArray | null;
  while ((m = picRe.exec(slideXml)) !== null) {
    const inner = m[1] ?? '';
    const cNvPr = inner.match(/<p:cNvPr\b([^>]*)\/>/i)?.[1] ?? '';
    const descr = cNvPr.match(/\bdescr="([^"]*)"/i)?.[1];
    const name = cNvPr.match(/\bname="([^"]*)"/i)?.[1];
    alts.push(decodeXmlEntities(descr ?? name ?? ''));
  }
  return alts;
}

export async function inspectPptxTemplate(pptxBytes: Uint8Array): Promise<PptxTemplateInfo> {
  const entries = await readZipArchive(pptxBytes);
  const decoder = new TextDecoder('utf-8');
  const presBytes = entries.get('ppt/presentation.xml');
  const presRelsBytes = entries.get('ppt/_rels/presentation.xml.rels');
  if (!presBytes || !presRelsBytes) {
    throw new Error('PPTX template is missing ppt/presentation.xml or relationships.');
  }

  const meta = readPresentationMeta(decoder.decode(presBytes), decoder.decode(presRelsBytes));
  const layoutCount = Array.from(entries.keys()).filter((k) =>
    /^ppt\/slideLayouts\/slideLayout\d+\.xml$/i.test(k)
  ).length;

  const allPlaceholders = new Set<string>();
  const slides: PptxTemplateSlideInfo[] = meta.slides.map((s, idx) => {
    const slideBytes = entries.get(s.partName);
    const xml = slideBytes ? decoder.decode(slideBytes) : '';
    const placeholders = collectPlaceholdersInXml(xml);
    for (const ph of placeholders) allPlaceholders.add(ph);
    const tableCount = (xml.match(/<a:tbl>/g) ?? []).length;
    const imageAlts = collectPicImageAlts(xml);
    return {
      slideNumber: idx + 1,
      placeholders,
      tableCount,
      imageAlts,
    };
  });

  return {
    slideCount: meta.slides.length,
    slideWidthEmu: meta.slideWidthEmu,
    slideHeightEmu: meta.slideHeightEmu,
    layoutCount,
    placeholders: Array.from(allPlaceholders),
    slides,
  };
}

function maxNumberInPattern(names: Iterable<string>, re: RegExp): number {
  let maxVal = 0;
  for (const name of names) {
    const m = name.match(re);
    if (m?.[1]) {
      const n = Number.parseInt(m[1], 10);
      if (n > maxVal) maxVal = n;
    }
  }
  return maxVal;
}

function patchSlideImages(
  slideXml: string,
  rels: ParsedRelationship[],
  entries: Map<string, Uint8Array>,
  patches: Array<Omit<PptxTemplateImagePatch, 'slide'>>,
  allocMediaName: (mime: 'image/png' | 'image/jpeg') => string,
  flags: { hasPng: boolean; hasJpeg: boolean }
): string {
  if (patches.length === 0 || !slideXml.includes('<p:pic')) return slideXml;

  let picIndex = 0;
  return slideXml.replace(/<p:pic\b[^>]*>[\s\S]*?<\/p:pic>/g, (picXml) => {
    const currentIdx = picIndex++;
    const cNvPrAttrs = picXml.match(/<p:cNvPr\b([^>]*)\/>/i)?.[1] ?? '';
    const descr = decodeXmlEntities(cNvPrAttrs.match(/\bdescr="([^"]*)"/i)?.[1] ?? '');
    const name = decodeXmlEntities(cNvPrAttrs.match(/\bname="([^"]*)"/i)?.[1] ?? '');
    const embedId = picXml.match(/<a:blip\b[^>]*\br:embed="([^"]+)"/i)?.[1];
    if (!embedId) return picXml;

    const patch = patches.find(
      (p) =>
        (p.altMatch !== undefined && (descr.includes(p.altMatch) || name.includes(p.altMatch))) ||
        (p.imageIndex !== undefined && p.imageIndex === currentIdx) ||
        (p.altMatch === undefined && p.imageIndex === undefined && currentIdx === 0)
    );
    if (!patch) return picXml;

    let imgBytes = patch.bytes;
    let imgMime = patch.mimeType;
    if (!imgBytes && patch.dataUrl) {
      const parsed = parseImageDataUrl(patch.dataUrl);
      if (parsed) {
        imgBytes = parsed.bytes;
        imgMime = parsed.mimeType;
      }
    }
    if (!imgBytes || imgBytes.byteLength === 0) return picXml;

    const mime = imgMime ?? 'image/png';
    if (mime === 'image/png') flags.hasPng = true;
    else flags.hasJpeg = true;

    const mediaFile = allocMediaName(mime);
    entries.set(`ppt/media/${mediaFile}`, imgBytes);

    const existingRel = rels.find((r) => r.id === embedId);
    if (existingRel) {
      existingRel.type = IMAGE_REL_TYPE;
      existingRel.target = `../media/${mediaFile}`;
    } else {
      rels.push({ id: embedId, type: IMAGE_REL_TYPE, target: `../media/${mediaFile}` });
    }

    if (patch.alt !== undefined) {
      const escapedAlt = escapeXml(patch.alt);
      if (/\bdescr="/i.test(picXml)) {
        return picXml.replace(/\bdescr="[^"]*"/i, `descr="${escapedAlt}"`);
      }
      return picXml.replace(/<p:cNvPr\b/i, `<p:cNvPr descr="${escapedAlt}"`);
    }
    return picXml;
  });
}

function buildBrandedAppendedSlide(opts: {
  slideSpec: PptxTemplateAppendSlide;
  slideWidthEmu: number;
  slideHeightEmu: number;
  layoutTargetRelPath: string;
  theme?: ExportTheme;
  allocMediaName: (mime: 'image/png' | 'image/jpeg') => string;
  allocChartIndex: () => number;
  addedChartFiles: string[];
  entries: Map<string, Uint8Array>;
  flags: { hasPng: boolean; hasJpeg: boolean };
}): { xml: string; rels: ParsedRelationship[] } {
  const theme = resolvePptxTheme(opts.theme);
  const marginX = Math.round(0.6 * EMU_PER_INCH);
  const marginTop = Math.round(0.5 * EMU_PER_INCH);
  const contentW = Math.max(EMU_PER_INCH * 4, opts.slideWidthEmu - marginX * 2);
  const maxBottom = opts.slideHeightEmu - Math.round(0.45 * EMU_PER_INCH);
  let cursorY = marginTop;
  let shapeId = 2;
  const nextId = (): number => shapeId++;

  const shapes: string[] = [];
  const rels: ParsedRelationship[] = [
    { id: 'rId1', type: LAYOUT_REL_TYPE, target: opts.layoutTargetRelPath },
  ];

  if (opts.slideSpec.title) {
    const h = Math.round(0.55 * EMU_PER_INCH);
    shapes.push(
      buildTextBoxXml({
        id: nextId(),
        name: 'Section Title',
        rect: { x: marginX, y: cursorY, w: contentW, h },
        fontFamily: theme.fontFamily,
        paragraphs: [{ text: opts.slideSpec.title, fontSizePt: 22, bold: true, colorHex: theme.text }],
        paddingEmu: { l: 0, t: 20000, r: 0, b: 10000 },
      })
    );
    cursorY += h + Math.round(0.08 * EMU_PER_INCH);
  }

  if (opts.slideSpec.subtitle) {
    const h = Math.round(0.35 * EMU_PER_INCH);
    shapes.push(
      buildTextBoxXml({
        id: nextId(),
        name: 'Section Subtitle',
        rect: { x: marginX, y: cursorY, w: contentW, h },
        fontFamily: theme.fontFamily,
        paragraphs: [{ text: opts.slideSpec.subtitle, fontSizePt: 12, colorHex: theme.mutedText }],
        paddingEmu: { l: 0, t: 0, r: 0, b: 10000 },
      })
    );
    cursorY += h + Math.round(0.1 * EMU_PER_INCH);
  }

  const addBlock = (block: ExportBlock): void => {
    if (cursorY >= maxBottom) return;
    switch (block.type) {
      case 'heading': {
        const sizePt = block.level === 1 ? 20 : block.level === 2 ? 16 : 13;
        const h = Math.round((sizePt / 72 + 0.16) * EMU_PER_INCH);
        shapes.push(
          buildTextBoxXml({
            id: nextId(),
            name: `Heading ${block.level}`,
            rect: { x: marginX, y: cursorY, w: contentW, h },
            fontFamily: theme.fontFamily,
            paragraphs: [{ text: block.text, fontSizePt: sizePt, bold: true, colorHex: theme.text }],
            paddingEmu: { l: 0, t: 15000, r: 0, b: 15000 },
          })
        );
        cursorY += h + Math.round(0.12 * EMU_PER_INCH);
        return;
      }
      case 'text': {
        const isBullets = block.variant === 'bullets' && block.items && block.items.length > 0;
        const paragraphs = isBullets
          ? block.items!.map((item) => ({
              text: item,
              bullet: true,
              fontSizePt: 12,
              colorHex: theme.text,
              spaceAfterPt: 4,
            }))
          : [{ text: block.text ?? '', fontSizePt: 12, colorHex: theme.text }];
        const h = Math.min(maxBottom - cursorY, Math.round((paragraphs.length * 0.34 + 0.25) * EMU_PER_INCH));
        shapes.push(
          buildTextBoxXml({
            id: nextId(),
            name: `Text (${block.variant ?? 'paragraph'})`,
            rect: { x: marginX, y: cursorY, w: contentW, h },
            fontFamily: theme.fontFamily,
            paragraphs,
            ...(block.variant === 'callout'
              ? { fillHex: theme.surface, borderHex: theme.accent, borderPt: 1.5, roundRect: true }
              : { paddingEmu: { l: 0, t: 15000, r: 0, b: 15000 } }),
          })
        );
        cursorY += h + Math.round(0.14 * EMU_PER_INCH);
        return;
      }
      case 'kpiRow': {
        const h = Math.round(1.15 * EMU_PER_INCH);
        shapes.push(
          ...buildKpiRowXml(block, { x: marginX, y: cursorY, w: contentW, h }, theme, nextId)
        );
        cursorY += h + Math.round(0.15 * EMU_PER_INCH);
        return;
      }
      case 'table': {
        const rowH = Math.round(0.34 * EMU_PER_INCH);
        const totalRows = 1 + block.rows.length + (block.totalsRow ? 1 : 0);
        const h = Math.min(maxBottom - cursorY, Math.max(rowH * 2, totalRows * rowH));
        shapes.push(
          buildTableXml({
            id: nextId(),
            name: block.caption ?? 'Table',
            block,
            rowsSlice: block.rows,
            includeHeader: true,
            includeTotals: Boolean(block.totalsRow),
            rect: { x: marginX, y: cursorY, w: contentW, h },
            rowHeightEmu: rowH,
            theme,
            locale: 'en-US',
          })
        );
        cursorY += h + Math.round(0.15 * EMU_PER_INCH);
        return;
      }
      case 'image': {
        let imgBytes = block.bytes;
        let imgMime = block.mimeType;
        if (!imgBytes && block.dataUrl) {
          const parsed = parseImageDataUrl(block.dataUrl);
          if (parsed) {
            imgBytes = parsed.bytes;
            imgMime = parsed.mimeType;
          }
        }
        if (!imgBytes || imgBytes.byteLength === 0) return;
        const mime = imgMime ?? 'image/png';
        if (mime === 'image/png') opts.flags.hasPng = true;
        else opts.flags.hasJpeg = true;
        const mediaFile = opts.allocMediaName(mime);
        opts.entries.set(`ppt/media/${mediaFile}`, imgBytes);
        const rId = `rId${rels.length + 1}`;
        rels.push({ id: rId, type: IMAGE_REL_TYPE, target: `../media/${mediaFile}` });
        const dims = readImageDimensions(imgBytes, mime);
        const boxH = Math.max(Math.round(1.5 * EMU_PER_INCH), maxBottom - cursorY);
        const rect = fitImageBox(
          { x: marginX, y: cursorY, w: contentW, h: boxH },
          block.widthPx ?? dims?.width,
          block.heightPx ?? dims?.height,
          block.fit ?? 'contain'
        );
        shapes.push(buildPictureXml({ id: nextId(), name: block.alt, alt: block.alt, rId, rect }));
        cursorY = rect.y + rect.h + Math.round(0.15 * EMU_PER_INCH);
        return;
      }
      case 'chart': {
        const boxH = Math.max(Math.round(2.1 * EMU_PER_INCH), maxBottom - cursorY);
        const rect =
          block.widthPx && block.heightPx
            ? fitImageBox({ x: marginX, y: cursorY, w: contentW, h: boxH }, block.widthPx, block.heightPx, 'contain')
            : { x: marginX, y: cursorY, w: contentW, h: boxH };
        const chartIdx = opts.allocChartIndex();
        const chartEntry = buildNativeChartPart({
          block,
          chartIndex: chartIdx,
          theme,
          locale: 'en-US',
        });
        opts.entries.set(`ppt/charts/${chartEntry.fileName}`, utf8Bytes(chartEntry.xml));
        opts.entries.set(`ppt/charts/_rels/${chartEntry.fileName}.rels`, utf8Bytes(chartEntry.relsXml));
        opts.entries.set(`ppt/embeddings/${chartEntry.workbookFileName}`, chartEntry.workbookBytes);
        opts.addedChartFiles.push(chartEntry.fileName);

        const rId = `rId${rels.length + 1}`;
        rels.push({ id: rId, type: CHART_REL_TYPE, target: `../charts/${chartEntry.fileName}` });
        shapes.push(
          buildChartGraphicFrameXml({
            id: nextId(),
            name: block.title ?? block.alt,
            alt: block.alt,
            rId,
            rect,
          })
        );
        cursorY = rect.y + rect.h + Math.round(0.15 * EMU_PER_INCH);
        return;
      }
    }
  };

  for (const blk of opts.slideSpec.blocks) {
    addBlock(blk);
  }

  // Intentionally omit <p:bg> so the template slideMaster/slideLayout theme & artwork apply automatically.
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

  return { xml, rels };
}

export async function fillPptxTemplate(
  pptxBytes: Uint8Array,
  options: PptxTemplateFillOptions = {}
): Promise<ExportArtifact> {
  const entries = await readZipArchive(pptxBytes);
  const decoder = new TextDecoder('utf-8');
  const encoder = new TextEncoder();

  const presBytes = entries.get('ppt/presentation.xml');
  const presRelsBytes = entries.get('ppt/_rels/presentation.xml.rels');
  if (!presBytes || !presRelsBytes) {
    throw new Error('PPTX template is missing ppt/presentation.xml or relationships.');
  }

  const presXml = decoder.decode(presBytes);
  const presRelsXml = decoder.decode(presRelsBytes);
  const meta = readPresentationMeta(presXml, presRelsXml);
  const presRels = parseRelationshipsXml(presRelsXml);

  let nextSlideNum = maxNumberInPattern(entries.keys(), /^ppt\/slides\/slide(\d+)\.xml$/i) + 1;
  let nextSlideId = Math.max(255, ...meta.slides.map((s) => s.id)) + 1;
  let nextRIdNum =
    Math.max(
      0,
      ...presRels.map((r) => {
        const m = r.id.match(/^rId(\d+)$/i);
        return m?.[1] ? Number.parseInt(m[1], 10) : 0;
      })
    ) + 1;
  let nextMediaNum = maxNumberInPattern(entries.keys(), /^ppt\/media\/\D*(\d+)\./i) + 1;
  let nextChartNum =
    Math.max(
      maxNumberInPattern(entries.keys(), /^ppt\/charts\/chart(\d+)\.xml$/i),
      maxNumberInPattern(entries.keys(), /^ppt\/embeddings\/Microsoft_Excel_Worksheet(\d+)\.xlsx$/i)
    ) + 1;

  const allocMediaName = (mime: 'image/png' | 'image/jpeg'): string =>
    `tpl_img_${nextMediaNum++}.${mime === 'image/png' ? 'png' : 'jpeg'}`;
  const allocChartIndex = (): number => nextChartNum++;
  const addedChartFiles: string[] = [];

  const flags = {
    hasPng: Array.from(entries.keys()).some((k) => /\.png$/i.test(k)),
    hasJpeg: Array.from(entries.keys()).some((k) => /\.jpe?g$/i.test(k)),
  };

  const removeSet = new Set(options.removeSlides ?? []);
  const repeatBySlide = new Map<number, PptxTemplateRepeatSlide>();
  for (const rep of options.repeatSlides ?? []) {
    repeatBySlide.set(rep.slide, rep);
  }

  const globalValues = options.values ?? {};
  const tokenOpts = {
    missingPlaceholder: options.missingPlaceholder,
    formatValue: options.formatValue,
  };

  const finalSlides: Array<{ id: number; rId: string; partName: string }> = [];
  const removedSlideParts: string[] = [];

  const applyPatchesToSlide = (
    xml: string,
    rels: ParsedRelationship[],
    scope: Record<string, unknown>,
    tablePatches: PptxTemplateTablePatch[],
    imagePatches: PptxTemplateImagePatch[]
  ): string => {
    let out = replaceTokensInXml(xml, scope, tokenOpts);
    out = patchSlideTablesXml(out, tablePatches);
    out = patchSlideImages(out, rels, entries, imagePatches, allocMediaName, flags);
    return out;
  };

  // Detect default layout path from first existing slide or fallback to slideLayout1.xml.
  let defaultLayoutTarget = '../slideLayouts/slideLayout1.xml';
  if (meta.slides[0]) {
    const firstRelsBytes = entries.get(getSlideRelsPath(meta.slides[0].partName));
    if (firstRelsBytes) {
      const firstRels = parseRelationshipsXml(decoder.decode(firstRelsBytes));
      const layoutRel = firstRels.find((r) => r.type === LAYOUT_REL_TYPE);
      if (layoutRel) defaultLayoutTarget = layoutRel.target;
    }
  }

  for (let idx = 0; idx < meta.slides.length; idx++) {
    const slideNumber = idx + 1;
    const orig = meta.slides[idx]!;
    const relsPath = getSlideRelsPath(orig.partName);

    if (removeSet.has(slideNumber)) {
      entries.delete(orig.partName);
      entries.delete(relsPath);
      removedSlideParts.push(orig.partName);
      continue;
    }

    const origXmlBytes = entries.get(orig.partName);
    if (!origXmlBytes) continue;
    const origXml = decoder.decode(origXmlBytes);
    const origRels = entries.has(relsPath) ? parseRelationshipsXml(decoder.decode(entries.get(relsPath)!)) : [];

    const slideTables = (options.tables ?? []).filter((t) => t.slide === undefined || t.slide === slideNumber);
    const slideImages = (options.images ?? []).filter((img) => img.slide === undefined || img.slide === slideNumber);

    const repeatCfg = repeatBySlide.get(slideNumber);
    if (repeatCfg) {
      if (repeatCfg.items.length === 0) {
        entries.delete(orig.partName);
        entries.delete(relsPath);
        removedSlideParts.push(orig.partName);
        continue;
      }

      repeatCfg.items.forEach((item, itemIdx) => {
        const mergedScope: Record<string, unknown> = {
          ...globalValues,
          ...(item.values ?? {}),
          $index: itemIdx,
          $number: itemIdx + 1,
        };
        const mergedTables = [...slideTables, ...(item.tables ?? [])];
        const mergedImages = [...slideImages, ...(item.images ?? [])];

        if (itemIdx === 0) {
          const itemRels = origRels.map((r) => ({ ...r }));
          const nextXml = applyPatchesToSlide(origXml, itemRels, mergedScope, mergedTables, mergedImages);
          entries.set(orig.partName, encoder.encode(nextXml));
          if (itemRels.length > 0) entries.set(relsPath, encoder.encode(serializeRelationshipsXml(itemRels)));
          finalSlides.push(orig);
        } else {
          const newNum = nextSlideNum++;
          const newPart = `ppt/slides/slide${newNum}.xml`;
          const newRelsPath = getSlideRelsPath(newPart);
          // Exclude notesSlide relationships on clones to prevent duplicate notes part references.
          const clonedRels = origRels.filter((r) => r.type !== NOTES_REL_TYPE).map((r) => ({ ...r }));
          const nextXml = applyPatchesToSlide(origXml, clonedRels, mergedScope, mergedTables, mergedImages);
          entries.set(newPart, encoder.encode(nextXml));
          if (clonedRels.length > 0) entries.set(newRelsPath, encoder.encode(serializeRelationshipsXml(clonedRels)));
          finalSlides.push({ id: nextSlideId++, rId: `rId${nextRIdNum++}`, partName: newPart });
        }
      });
      continue;
    }

    const slideRels = origRels.map((r) => ({ ...r }));
    const updatedXml = applyPatchesToSlide(origXml, slideRels, globalValues, slideTables, slideImages);
    entries.set(orig.partName, encoder.encode(updatedXml));
    if (slideRels.length > 0) entries.set(relsPath, encoder.encode(serializeRelationshipsXml(slideRels)));
    finalSlides.push(orig);
  }

  for (const appendSpec of options.appendSlides ?? []) {
    const newNum = nextSlideNum++;
    const newPart = `ppt/slides/slide${newNum}.xml`;
    const newRelsPath = getSlideRelsPath(newPart);

    let layoutTarget = defaultLayoutTarget;
    if (appendSpec.layoutIndex !== undefined && appendSpec.layoutIndex >= 1) {
      const candidate = `ppt/slideLayouts/slideLayout${appendSpec.layoutIndex}.xml`;
      if (entries.has(candidate)) {
        layoutTarget = `../slideLayouts/slideLayout${appendSpec.layoutIndex}.xml`;
      }
    }

    const built = buildBrandedAppendedSlide({
      slideSpec: appendSpec,
      slideWidthEmu: meta.slideWidthEmu,
      slideHeightEmu: meta.slideHeightEmu,
      layoutTargetRelPath: layoutTarget,
      theme: options.theme,
      allocMediaName,
      allocChartIndex,
      addedChartFiles,
      entries,
      flags,
    });

    entries.set(newPart, encoder.encode(built.xml));
    entries.set(newRelsPath, encoder.encode(serializeRelationshipsXml(built.rels)));
    const newEntry = { id: nextSlideId++, rId: `rId${nextRIdNum++}`, partName: newPart };

    if (appendSpec.insertAt !== undefined) {
      const insertIdx = Math.max(0, Math.min(finalSlides.length, appendSpec.insertAt - 1));
      finalSlides.splice(insertIdx, 0, newEntry);
    } else {
      finalSlides.push(newEntry);
    }
  }

  const nextManifests = updatePresentationManifests(presXml, presRelsXml, finalSlides);
  entries.set('ppt/presentation.xml', encoder.encode(nextManifests.presXml));
  entries.set('ppt/_rels/presentation.xml.rels', encoder.encode(nextManifests.presRelsXml));

  const contentTypesBytes = entries.get('[Content_Types].xml');
  if (contentTypesBytes) {
    const updatedCt = updateContentTypesXml(decoder.decode(contentTypesBytes), {
      slidePartNames: finalSlides.map((s) => s.partName),
      removedSlideParts,
      chartFileNames: addedChartFiles,
      hasPng: flags.hasPng,
      hasJpeg: flags.hasJpeg,
    });
    entries.set('[Content_Types].xml', encoder.encode(updatedCt));
  }

  updateAppAndCoreProps(entries, {
    slideCount: finalSlides.length,
    title: options.title,
    author: options.author,
  });

  const outBytes = buildStoreZip(
    Array.from(entries.entries()).map(([name, data]) => ({ name, data }))
  );

  return {
    format: 'pptx',
    mimeType: PPTX_MIME,
    fileName: defaultExportFileName(options.title ?? 'presentation-filled', 'pptx', options.fileName),
    bytes: outBytes,
    pageCount: finalSlides.length,
  };
}
