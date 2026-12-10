import type { ExportTheme } from './types.js';
import { buildStoreZip, escapeXml, utf8Bytes, type ZipEntry } from './zip.js';

export interface ResolvedPptxTheme {
  mode: 'light' | 'dark';
  fontFamily: string;
  accent: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  mutedText: string;
  border: string;
  positive: string;
  negative: string;
  info: string;
  warning: string;
  headerBg: string;
  headerText: string;
}

const HEX3_RE = /^#?([0-9a-f]{3})$/i;
const HEX6_RE = /^#?([0-9a-f]{6})$/i;

export function normalizeHexColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  const six = HEX6_RE.exec(trimmed);
  if (six) return six[1]!.toUpperCase();
  const three = HEX3_RE.exec(trimmed);
  if (three) {
    const [r, g, b] = three[1]!.toUpperCase().split('');
    return `${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function resolveFontFamily(fontFamily?: string): string {
  if (!fontFamily) return 'Arial';
  const first = fontFamily.split(',')[0]?.replace(/['"]/g, '').trim();
  if (!first || /^(system-ui|sans-serif|serif|monospace|-apple-system)$/i.test(first)) {
    return 'Arial';
  }
  return first;
}

export function resolvePptxTheme(theme?: ExportTheme): ResolvedPptxTheme {
  const isDark = theme?.mode === 'dark';
  const accent = normalizeHexColor(theme?.accentColor, isDark ? '3B82F6' : '2563EB');
  const background = normalizeHexColor(theme?.backgroundColor, isDark ? '0F172A' : 'FFFFFF');
  const text = normalizeHexColor(theme?.textColor, isDark ? 'F8FAFC' : '0F172A');
  const mutedText = normalizeHexColor(theme?.mutedTextColor, isDark ? '94A3B8' : '475569');
  const border = normalizeHexColor(theme?.borderColor, isDark ? '334155' : 'CBD5E1');

  return {
    mode: isDark ? 'dark' : 'light',
    fontFamily: resolveFontFamily(theme?.fontFamily),
    accent,
    background,
    surface: isDark ? '1E293B' : 'F8FAFC',
    surfaceAlt: isDark ? '172033' : 'F1F5F9',
    text,
    mutedText,
    border,
    positive: isDark ? '34D399' : '059669',
    negative: isDark ? 'F87171' : 'DC2626',
    info: accent,
    warning: isDark ? 'FBBF24' : 'D97706',
    headerBg: isDark ? '1E293B' : '0F172A',
    headerText: 'FFFFFF',
  };
}

export function buildContentTypesXml(opts: {
  slideCount: number;
  notesSlideNumbers: number[];
  hasPng: boolean;
  hasJpeg: boolean;
}): string {
  const defaults = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
  ];
  if (opts.hasPng) defaults.push('<Default Extension="png" ContentType="image/png"/>');
  if (opts.hasJpeg) defaults.push('<Default Extension="jpeg" ContentType="image/jpeg"/>');

  const overrides = [
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>',
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>',
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
  ];

  for (let i = 1; i <= opts.slideCount; i++) {
    overrides.push(
      `<Override PartName="/ppt/slides/slide${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    );
  }

  if (opts.notesSlideNumbers.length > 0) {
    overrides.push(
      '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>'
    );
    for (const num of opts.notesSlideNumbers) {
      overrides.push(
        `<Override PartName="/ppt/notesSlides/notesSlide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  ${defaults.join('\n  ')}
  ${overrides.join('\n  ')}
</Types>`;
}

export function buildRootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

export function buildCorePropsXml(title: string, author: string, createdAt: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title>
  <dc:creator>${escapeXml(author)}</dc:creator>
  <cp:lastModifiedBy>${escapeXml(author)}</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${escapeXml(createdAt)}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${escapeXml(createdAt)}</dcterms:modified>
</cp:coreProperties>`;
}

export function buildAppPropsXml(slideCount: number): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Pallattu Export</Application>
  <Slides>${slideCount}</Slides>
  <ScaleCrop>false</ScaleCrop>
</Properties>`;
}

export function buildPresentationXml(opts: {
  slideCount: number;
  slideWidthEmu: number;
  slideHeightEmu: number;
  slideSizeType?: string;
  hasNotesMaster: boolean;
}): string {
  const firstSlideRId = opts.hasNotesMaster ? 4 : 3;
  const sldIds: string[] = [];
  for (let i = 0; i < opts.slideCount; i++) {
    sldIds.push(`<p:sldId id="${256 + i}" r:id="rId${firstSlideRId + i}"/>`);
  }
  const notesMasterXml = opts.hasNotesMaster
    ? '<p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>'
    : '';
  const typeAttr = opts.slideSizeType ? ` type="${opts.slideSizeType}"` : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  ${notesMasterXml}
  <p:sldIdLst>${sldIds.join('')}</p:sldIdLst>
  <p:sldSz cx="${opts.slideWidthEmu}" cy="${opts.slideHeightEmu}"${typeAttr}/>
  <p:notesSz cx="6858000" cy="9144000"/>
  <p:defaultTextStyle>
    <a:defPPr><a:defRPr lang="en-US"/></a:defPPr>
  </p:defaultTextStyle>
</p:presentation>`;
}

export function buildPresentationRelsXml(opts: { slideCount: number; hasNotesMaster: boolean }): string {
  const rels = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
  ];
  let nextRId = 2;
  if (opts.hasNotesMaster) {
    rels.push(
      `<Relationship Id="rId${nextRId++}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>`
    );
  }
  rels.push(
    `<Relationship Id="rId${nextRId++}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`
  );
  for (let i = 1; i <= opts.slideCount; i++) {
    rels.push(
      `<Relationship Id="rId${nextRId++}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i}.xml"/>`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels.join('\n  ')}
</Relationships>`;
}

export function buildThemeXml(theme: ResolvedPptxTheme): string {
  const font = escapeXml(theme.fontFamily);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Pallattu Export Theme">
  <a:themeElements>
    <a:clrScheme name="Pallattu">
      <a:dk1><a:srgbClr val="${theme.text}"/></a:dk1>
      <a:lt1><a:srgbClr val="${theme.background}"/></a:lt1>
      <a:dk2><a:srgbClr val="${theme.mutedText}"/></a:dk2>
      <a:lt2><a:srgbClr val="${theme.surface}"/></a:lt2>
      <a:accent1><a:srgbClr val="${theme.accent}"/></a:accent1>
      <a:accent2><a:srgbClr val="${theme.positive}"/></a:accent2>
      <a:accent3><a:srgbClr val="${theme.warning}"/></a:accent3>
      <a:accent4><a:srgbClr val="${theme.negative}"/></a:accent4>
      <a:accent5><a:srgbClr val="${theme.border}"/></a:accent5>
      <a:accent6><a:srgbClr val="${theme.mutedText}"/></a:accent6>
      <a:hlink><a:srgbClr val="${theme.accent}"/></a:hlink>
      <a:folHlink><a:srgbClr val="${theme.mutedText}"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="CrossPlatform">
      <a:majorFont><a:latin typeface="${font}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="${font}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Clean">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;
}

export function buildSlideMasterXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`;
}

export function buildSlideMasterRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;
}

export function buildSlideLayoutXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank">
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`;
}

export function buildSlideLayoutRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;
}

export function buildNotesMasterXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6"/>
</p:notesMaster>`;
}

export function buildNotesMasterRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;
}

export function buildNotesSlideXml(notesText: string): string {
  const paragraphs = notesText
    .split(/\r?\n/)
    .map(
      (line) =>
        `<a:p><a:r><a:rPr lang="en-US" sz="1200" dirty="0"/><a:t>${escapeXml(line)}</a:t></a:r></a:p>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Notes Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="4343400"/><a:ext cx="5486400" cy="4114800"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${paragraphs || '<a:p><a:endParaRPr lang="en-US"/></a:p>'}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:notes>`;
}

export function buildNotesSlideRelsXml(slideNumber: number): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${slideNumber}.xml"/>
</Relationships>`;
}

export function buildSlideXml(bgHex: string, shapesXml: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapesXml.join('\n      ')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

export function buildSlideRelsXml(
  imageRels: Array<{ rId: string; mediaFileName: string }>,
  notesSlideNumber?: number
): string {
  const rels = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>',
  ];
  for (const img of imageRels) {
    rels.push(
      `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${img.mediaFileName}"/>`
    );
  }
  if (notesSlideNumber !== undefined) {
    rels.push(
      `<Relationship Id="rId${imageRels.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${notesSlideNumber}.xml"/>`
    );
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels.join('\n  ')}
</Relationships>`;
}

export interface PptxArchiveSlide {
  shapes: string[];
  imageRels: Array<{ rId: string; mediaFileName: string }>;
  notesParts: string[];
}

export interface PptxArchiveMedia {
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg';
  bytes: Uint8Array;
}

export function assemblePptxArchive(opts: {
  title: string;
  author: string;
  createdAt: string;
  theme: ResolvedPptxTheme;
  slideWidth: number;
  slideHeight: number;
  slideSizeType?: string;
  slides: PptxArchiveSlide[];
  media: PptxArchiveMedia[];
}): Uint8Array {
  const slideCount = opts.slides.length;
  const notesSlideNumbers: number[] = [];
  opts.slides.forEach((slide, idx) => {
    if (slide.notesParts.length > 0) {
      notesSlideNumbers.push(idx + 1);
    }
  });
  const hasNotesMaster = notesSlideNumbers.length > 0;

  const entries: ZipEntry[] = [
    {
      name: '[Content_Types].xml',
      data: utf8Bytes(
        buildContentTypesXml({
          slideCount,
          notesSlideNumbers,
          hasPng: opts.media.some((m) => m.mimeType === 'image/png'),
          hasJpeg: opts.media.some((m) => m.mimeType === 'image/jpeg'),
        })
      ),
    },
    { name: '_rels/.rels', data: utf8Bytes(buildRootRelsXml()) },
    { name: 'docProps/core.xml', data: utf8Bytes(buildCorePropsXml(opts.title, opts.author, opts.createdAt)) },
    { name: 'docProps/app.xml', data: utf8Bytes(buildAppPropsXml(slideCount)) },
    {
      name: 'ppt/presentation.xml',
      data: utf8Bytes(
        buildPresentationXml({
          slideCount,
          slideWidthEmu: opts.slideWidth,
          slideHeightEmu: opts.slideHeight,
          slideSizeType: opts.slideSizeType,
          hasNotesMaster,
        })
      ),
    },
    {
      name: 'ppt/_rels/presentation.xml.rels',
      data: utf8Bytes(buildPresentationRelsXml({ slideCount, hasNotesMaster })),
    },
    { name: 'ppt/theme/theme1.xml', data: utf8Bytes(buildThemeXml(opts.theme)) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: utf8Bytes(buildSlideMasterXml()) },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: utf8Bytes(buildSlideMasterRelsXml()) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: utf8Bytes(buildSlideLayoutXml()) },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: utf8Bytes(buildSlideLayoutRelsXml()) },
  ];

  if (hasNotesMaster) {
    entries.push(
      { name: 'ppt/notesMasters/notesMaster1.xml', data: utf8Bytes(buildNotesMasterXml()) },
      { name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels', data: utf8Bytes(buildNotesMasterRelsXml()) }
    );
  }

  opts.slides.forEach((slide, idx) => {
    const num = idx + 1;
    const notesNum = slide.notesParts.length > 0 ? num : undefined;
    entries.push(
      { name: `ppt/slides/slide${num}.xml`, data: utf8Bytes(buildSlideXml(opts.theme.background, slide.shapes)) },
      { name: `ppt/slides/_rels/slide${num}.xml.rels`, data: utf8Bytes(buildSlideRelsXml(slide.imageRels, notesNum)) }
    );
    if (notesNum !== undefined) {
      entries.push(
        {
          name: `ppt/notesSlides/notesSlide${notesNum}.xml`,
          data: utf8Bytes(buildNotesSlideXml(slide.notesParts.join('\n\n'))),
        },
        { name: `ppt/notesSlides/_rels/notesSlide${notesNum}.xml.rels`, data: utf8Bytes(buildNotesSlideRelsXml(notesNum)) }
      );
    }
  });

  for (const media of opts.media) {
    entries.push({ name: `ppt/media/${media.fileName}`, data: media.bytes });
  }

  return buildStoreZip(entries);
}
