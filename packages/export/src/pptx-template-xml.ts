import { interpolateTemplateString, type RenderExportTemplateOptions } from './template.js';
import { escapeXml } from './zip.js';

export interface ParsedRelationship {
  id: string;
  type: string;
  target: string;
}

export interface ParsedPresentationSlide {
  id: number;
  rId: string;
  partName: string;
}

export interface PptxTemplateTablePatchInput {
  tableIndex?: number;
  matchToken?: string;
  headers?: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

const SLIDE_REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';
const LAYOUT_REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout';
const IMAGE_REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const CHART_REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart';
const NOTES_REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide';

export { CHART_REL_TYPE, IMAGE_REL_TYPE, LAYOUT_REL_TYPE, NOTES_REL_TYPE, SLIDE_REL_TYPE };

export function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'");
}

export function resolveZipTarget(basePartPath: string, target: string): string {
  if (target.startsWith('/')) {
    return target.slice(1);
  }
  const baseParts = basePartPath.split('/');
  baseParts.pop(); // remove filename
  for (const seg of target.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      baseParts.pop();
    } else {
      baseParts.push(seg);
    }
  }
  return baseParts.join('/');
}

export function getSlideRelsPath(slidePartPath: string): string {
  const slash = slidePartPath.lastIndexOf('/');
  const dir = slash >= 0 ? slidePartPath.slice(0, slash) : '';
  const file = slash >= 0 ? slidePartPath.slice(slash + 1) : slidePartPath;
  return dir ? `${dir}/_rels/${file}.rels` : `_rels/${file}.rels`;
}

export function parseRelationshipsXml(xml: string): ParsedRelationship[] {
  const rels: ParsedRelationship[] = [];
  const re = /<Relationship\b([^>]*)\/>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const attrs = m[1] ?? '';
    const id = attrs.match(/\bId="([^"]+)"/i)?.[1];
    const type = attrs.match(/\bType="([^"]+)"/i)?.[1];
    const target = attrs.match(/\bTarget="([^"]+)"/i)?.[1];
    if (id && type && target) {
      rels.push({ id, type, target });
    }
  }
  return rels;
}

export function serializeRelationshipsXml(rels: ParsedRelationship[]): string {
  const lines = rels.map(
    (r) =>
      `  <Relationship Id="${escapeXml(r.id)}" Type="${escapeXml(r.type)}" Target="${escapeXml(r.target)}"/>`
  );
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${lines.join('\n')}
</Relationships>`;
}

export function readPresentationMeta(
  presXml: string,
  presRelsXml: string
): {
  slides: ParsedPresentationSlide[];
  slideWidthEmu: number;
  slideHeightEmu: number;
} {
  const rels = parseRelationshipsXml(presRelsXml);
  const relById = new Map<string, ParsedRelationship>();
  for (const r of rels) relById.set(r.id, r);

  const sldSzMatch = presXml.match(/<p:sldSz\b([^>]*)\/>/i);
  const szAttrs = sldSzMatch?.[1] ?? '';
  const cx = Number.parseInt(szAttrs.match(/\bcx="(\d+)"/i)?.[1] ?? '', 10);
  const cy = Number.parseInt(szAttrs.match(/\bcy="(\d+)"/i)?.[1] ?? '', 10);

  const slides: ParsedPresentationSlide[] = [];
  const sldIdLst = presXml.match(/<p:sldIdLst>([\s\S]*?)<\/p:sldIdLst>/i)?.[1] ?? '';
  const sldRe = /<p:sldId\b([^>]*)\/>/gi;
  let m: RegExpExecArray | null;
  while ((m = sldRe.exec(sldIdLst)) !== null) {
    const attrs = m[1] ?? '';
    const id = Number.parseInt(attrs.match(/\bid="(\d+)"/i)?.[1] ?? '0', 10);
    const rId = attrs.match(/\br:id="([^"]+)"/i)?.[1] ?? '';
    const rel = relById.get(rId);
    if (!id || !rId || !rel) continue;
    slides.push({
      id,
      rId,
      partName: resolveZipTarget('ppt/presentation.xml', rel.target),
    });
  }

  return {
    slides,
    slideWidthEmu: Number.isFinite(cx) && cx > 0 ? cx : 12192000,
    slideHeightEmu: Number.isFinite(cy) && cy > 0 ? cy : 6858000,
  };
}

interface TextRunSpan {
  xmlStart: number;
  xmlEnd: number;
  runXml: string;
  tFullMatch: string;
  tAttrs: string;
  text: string;
  textStart: number;
  textEnd: number;
}

function collectParagraphRuns(pXml: string): { runs: TextRunSpan[]; fullText: string } {
  const runs: TextRunSpan[] = [];
  const runRe = /<a:r\b[^>]*>[\s\S]*?<\/a:r>/g;
  let fullText = '';
  let m: RegExpExecArray | null;

  while ((m = runRe.exec(pXml)) !== null) {
    const runXml = m[0];
    const tMatch = runXml.match(/<a:t(\b[^>]*)?>([\s\S]*?)<\/a:t>/);
    if (!tMatch) continue;
    const text = decodeXmlEntities(tMatch[2] ?? '');
    const textStart = fullText.length;
    fullText += text;
    runs.push({
      xmlStart: m.index,
      xmlEnd: m.index + runXml.length,
      runXml,
      tFullMatch: tMatch[0],
      tAttrs: tMatch[1] ?? '',
      text,
      textStart,
      textEnd: fullText.length,
    });
  }

  return { runs, fullText };
}

function rebuildRunXml(span: TextRunSpan, newText: string): string {
  const needsPreserve = /^\s|\s$/.test(newText) || span.tAttrs.includes('preserve');
  const attrs = needsPreserve ? ' xml:space="preserve"' : '';
  return span.runXml.replace(span.tFullMatch, `<a:t${attrs}>${escapeXml(newText)}</a:t>`);
}

export function replaceTokensInXml(
  xml: string,
  scope: Record<string, unknown>,
  options: RenderExportTemplateOptions = {}
): string {
  if (!xml.includes('{{')) return xml;

  return xml.replace(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g, (pXml) => {
    const { runs, fullText } = collectParagraphRuns(pXml);
    if (runs.length === 0 || !fullText.includes('{{')) {
      return pXml;
    }

    const tokenRe = /\{\{\s*([^{}]+?)\s*\}\}/g;
    const matches: Array<{ start: number; end: number; replacement: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(fullText)) !== null) {
      const replacement = interpolateTemplateString(m[0], scope, options);
      matches.push({ start: m.index, end: m.index + m[0].length, replacement });
    }
    if (matches.length === 0) return pXml;

    const updatedTexts = runs.map((r) => r.text);
    for (let mi = matches.length - 1; mi >= 0; mi--) {
      const match = matches[mi]!;
      const startRunIdx = runs.findIndex((r) => match.start >= r.textStart && match.start < r.textEnd);
      const endRunIdx = runs.findIndex((r) => match.end > r.textStart && match.end <= r.textEnd);
      if (startRunIdx < 0 || endRunIdx < 0) continue;

      const startRun = runs[startRunIdx]!;
      const endRun = runs[endRunIdx]!;
      const localStart = match.start - startRun.textStart;
      const localEnd = match.end - endRun.textStart;

      if (startRunIdx === endRunIdx) {
        const cur = updatedTexts[startRunIdx]!;
        updatedTexts[startRunIdx] = cur.slice(0, localStart) + match.replacement + cur.slice(localEnd);
      } else {
        const firstText = updatedTexts[startRunIdx]!;
        const lastText = updatedTexts[endRunIdx]!;
        updatedTexts[startRunIdx] = firstText.slice(0, localStart) + match.replacement;
        for (let r = startRunIdx + 1; r < endRunIdx; r++) {
          updatedTexts[r] = '';
        }
        updatedTexts[endRunIdx] = lastText.slice(localEnd);
      }
    }

    let out = '';
    let cursor = 0;
    for (let i = 0; i < runs.length; i++) {
      const span = runs[i]!;
      out += pXml.slice(cursor, span.xmlStart);
      out += rebuildRunXml(span, updatedTexts[i] ?? '');
      cursor = span.xmlEnd;
    }
    out += pXml.slice(cursor);
    return out;
  });
}

export function collectPlaceholdersInXml(xml: string): string[] {
  const found = new Set<string>();
  const pRe = /<a:p\b[^>]*>[\s\S]*?<\/a:p>/g;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(xml)) !== null) {
    const { fullText } = collectParagraphRuns(pm[0]);
    if (!fullText.includes('{{')) continue;
    const tokenRe = /\{\{\s*([^{}]+?)\s*\}\}/g;
    let tm: RegExpExecArray | null;
    while ((tm = tokenRe.exec(fullText)) !== null) {
      if (tm[1]) found.add(tm[1].trim());
    }
  }
  return Array.from(found);
}

function formatTableCellString(val: string | number | boolean | null | undefined): string {
  if (val === null || val === undefined) return '';
  return String(val);
}

function patchTableRowCells(rowXml: string, values: string[]): string {
  let cellIdx = 0;
  return rowXml.replace(/<a:tc\b[^>]*>[\s\S]*?<\/a:tc>/g, (tcXml) => {
    const val = values[cellIdx++] ?? '';
    let replacedFirst = false;
    const withReplacedT = tcXml.replace(/<a:t(\b[^>]*)?>[\s\S]*?<\/a:t>/g, (tFull) => {
      if (!replacedFirst) {
        replacedFirst = true;
        const attrs = /^\s|\s$/.test(val) || tFull.includes('preserve') ? ' xml:space="preserve"' : '';
        return `<a:t${attrs}>${escapeXml(val)}</a:t>`;
      }
      return '<a:t></a:t>';
    });
    if (replacedFirst) return withReplacedT;

    // Cell had an empty paragraph (<a:endParaRPr/>) with no <a:r>: inject a run.
    if (withReplacedT.includes('<a:p')) {
      return withReplacedT.replace(
        /<a:p\b([^>]*)>([\s\S]*?)<\/a:p>/,
        (_m, pAttrs: string, pInner: string) =>
          `<a:p${pAttrs}>${pInner}<a:r><a:rPr lang="en-US" dirty="0"/><a:t>${escapeXml(val)}</a:t></a:r></a:p>`
      );
    }
    return withReplacedT;
  });
}

export function patchSlideTablesXml(slideXml: string, patches: PptxTemplateTablePatchInput[]): string {
  if (patches.length === 0 || !slideXml.includes('<a:tbl>')) return slideXml;

  let currentTableIndex = 0;
  return slideXml.replace(/<a:tbl>[\s\S]*?<\/a:tbl>/g, (tblXml) => {
    const idx = currentTableIndex++;
    const decodedTableText = decodeXmlEntities(tblXml.replace(/<[^>]+>/g, ' '));
    const patch = patches.find(
      (p) =>
        (p.tableIndex !== undefined && p.tableIndex === idx) ||
        (p.matchToken !== undefined && decodedTableText.includes(p.matchToken)) ||
        (p.tableIndex === undefined && p.matchToken === undefined && idx === 0)
    );
    if (!patch) return tblXml;

    const rowMatches: Array<{ start: number; end: number; xml: string }> = [];
    const rowRe = /<a:tr\b[^>]*>[\s\S]*?<\/a:tr>/g;
    let rm: RegExpExecArray | null;
    while ((rm = rowRe.exec(tblXml)) !== null) {
      rowMatches.push({ start: rm.index, end: rm.index + rm[0].length, xml: rm[0] });
    }
    if (rowMatches.length === 0) return tblXml;

    const prefix = tblXml.slice(0, rowMatches[0]!.start);
    const suffix = tblXml.slice(rowMatches[rowMatches.length - 1]!.end);

    const hasExplicitHeader = rowMatches.length >= 2;
    const headerRowXml = hasExplicitHeader
      ? patch.headers
        ? patchTableRowCells(rowMatches[0]!.xml, patch.headers)
        : rowMatches[0]!.xml
      : patch.headers
        ? patchTableRowCells(rowMatches[0]!.xml, patch.headers)
        : '';

    const templateRowXml = rowMatches[hasExplicitHeader ? 1 : 0]!.xml;
    const renderedRows = patch.rows.map((cells) =>
      patchTableRowCells(
        templateRowXml,
        cells.map((v) => formatTableCellString(v))
      )
    );

    return `${prefix}${headerRowXml}${renderedRows.join('')}${suffix}`;
  });
}

export function updateContentTypesXml(
  xml: string,
  opts: {
    slidePartNames: string[];
    removedSlideParts: string[];
    chartFileNames?: string[];
    hasPng: boolean;
    hasJpeg: boolean;
  }
): string {
  let out = xml;
  const chartFiles = opts.chartFileNames ?? [];

  if (opts.hasPng && !/Extension="png"/i.test(out)) {
    out = out.replace('</Types>', '  <Default Extension="png" ContentType="image/png"/>\n</Types>');
  }
  if (opts.hasJpeg && !/Extension="jpe?g"/i.test(out)) {
    out = out.replace('</Types>', '  <Default Extension="jpeg" ContentType="image/jpeg"/>\n</Types>');
  }
  if (chartFiles.length > 0 && !/Extension="xlsx"/i.test(out)) {
    out = out.replace(
      '</Types>',
      '  <Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>\n</Types>'
    );
  }

  for (const removed of opts.removedSlideParts) {
    const partPath = removed.startsWith('/') ? removed : `/${removed}`;
    const escaped = partPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\s*<Override\\b[^>]*PartName="${escaped}"[^>]*\\/>`, 'gi'), '');
  }

  for (const slidePart of opts.slidePartNames) {
    const partPath = slidePart.startsWith('/') ? slidePart : `/${slidePart}`;
    if (!out.includes(`PartName="${partPath}"`)) {
      out = out.replace(
        '</Types>',
        `  <Override PartName="${partPath}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>\n</Types>`
      );
    }
  }

  for (const chartFile of chartFiles) {
    const partPath = `/ppt/charts/${chartFile}`;
    if (!out.includes(`PartName="${partPath}"`)) {
      out = out.replace(
        '</Types>',
        `  <Override PartName="${partPath}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>\n</Types>`
      );
    }
  }

  return out;
}

export function updatePresentationManifests(
  presXml: string,
  presRelsXml: string,
  finalSlides: Array<{ id: number; rId: string; partName: string }>
): { presXml: string; presRelsXml: string } {
  const existingRels = parseRelationshipsXml(presRelsXml).filter((r) => r.type !== SLIDE_REL_TYPE);
  const slideRels: ParsedRelationship[] = finalSlides.map((s) => ({
    id: s.rId,
    type: SLIDE_REL_TYPE,
    target: s.partName.startsWith('ppt/') ? s.partName.slice(4) : s.partName,
  }));
  const nextPresRelsXml = serializeRelationshipsXml([...existingRels, ...slideRels]);

  const sldIdsXml = finalSlides.map((s) => `<p:sldId id="${s.id}" r:id="${s.rId}"/>`).join('');
  const nextPresXml = presXml.includes('<p:sldIdLst>')
    ? presXml.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/i, `<p:sldIdLst>${sldIdsXml}</p:sldIdLst>`)
    : presXml.replace('</p:presentation>', `  <p:sldIdLst>${sldIdsXml}</p:sldIdLst>\n</p:presentation>`);

  return { presXml: nextPresXml, presRelsXml: nextPresRelsXml };
}

export function updateAppAndCoreProps(
  entries: Map<string, Uint8Array>,
  opts: { slideCount: number; title?: string; author?: string }
): void {
  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8');

  const appBytes = entries.get('docProps/app.xml');
  if (appBytes) {
    const appXml = dec.decode(appBytes);
    const updated = appXml.includes('<Slides>')
      ? appXml.replace(/<Slides>\d+<\/Slides>/i, `<Slides>${opts.slideCount}</Slides>`)
      : appXml.replace('</Properties>', `  <Slides>${opts.slideCount}</Slides>\n</Properties>`);
    entries.set('docProps/app.xml', enc.encode(updated));
  }

  const coreBytes = entries.get('docProps/core.xml');
  if (coreBytes && (opts.title !== undefined || opts.author !== undefined)) {
    let coreXml = dec.decode(coreBytes);
    if (opts.title !== undefined) {
      coreXml = coreXml.includes('<dc:title>')
        ? coreXml.replace(/<dc:title>[\s\S]*?<\/dc:title>/i, `<dc:title>${escapeXml(opts.title)}</dc:title>`)
        : coreXml.replace('</cp:coreProperties>', `  <dc:title>${escapeXml(opts.title)}</dc:title>\n</cp:coreProperties>`);
    }
    if (opts.author !== undefined) {
      coreXml = coreXml.includes('<dc:creator>')
        ? coreXml.replace(/<dc:creator>[\s\S]*?<\/dc:creator>/i, `<dc:creator>${escapeXml(opts.author)}</dc:creator>`)
        : coreXml.replace('</cp:coreProperties>', `  <dc:creator>${escapeXml(opts.author)}</dc:creator>\n</cp:coreProperties>`);
    }
    entries.set('docProps/core.xml', enc.encode(coreXml));
  }
}
