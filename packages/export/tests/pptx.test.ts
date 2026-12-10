import { describe, expect, it } from 'vitest';
import { ExportValidationError, createExportDocument } from '@pallattu/export';
import { downloadPptx, exportPptx } from '@pallattu/export/pptx';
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

// Valid 1x1 PNG (67 bytes) and minimal JPEG SOF0 header bytes
const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function makePngBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
    0, 0, 0, 0,
    0, 0, 0, 0,
    8, 2, 0, 0, 0,
  ]);
  const v = new DataView(bytes.buffer);
  v.setUint32(16, width, false);
  v.setUint32(20, height, false);
  return bytes;
}

function makeJpegHeaderBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, 0x08,
    0, 0,
    0, 0,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9,
  ]);
  const v = new DataView(bytes.buffer);
  v.setUint16(7, height, false);
  v.setUint16(9, width, false);
  return bytes;
}

describe('@pallattu/export/pptx generator', () => {
  it('builds a valid OOXML package with cover slide, shapes, KPIs, bullets, callouts, and table formatting', () => {
    const doc = createExportDocument({
      title: 'Q4 Revenue & Ops',
      subtitle: 'Executive Review',
      author: 'Finance Team',
      createdAt: '2026-12-09T20:00:00Z',
      page: { slideAspect: '16:9', showPageNumbers: true, footerText: 'Confidential' },
      speakerNotes: 'Deck intro notes',
      sections: [
        {
          title: 'Regional Summary',
          subtitle: 'Actuals vs Plan',
          speakerNotes: 'Highlight North America expansion.',
          blocks: [
            { type: 'heading', level: 2, text: 'Key Performance Indicators' },
            {
              type: 'kpiRow',
              items: [
                { label: 'Revenue', value: '$4.2M', delta: '+14%', tone: 'positive' },
                { label: 'Churn', value: '2.1%', delta: '-0.4%', tone: 'negative' },
              ],
            },
            { type: 'text', variant: 'paragraph', text: 'All operating units beat forecast.' },
            { type: 'text', variant: 'bullets', items: ['Enterprise ARR +19%', 'Expansion NRR 114%'] },
            { type: 'text', variant: 'callout', text: 'Margin up 180 bps YoY.', tone: 'positive' },
          ],
        },
        {
          title: 'Regional Breakdown',
          speakerNotes: 'Discuss Q1 hiring pipeline.',
          blocks: [
            {
              type: 'table',
              caption: 'Region Table',
              columns: [
                { key: 'region', label: 'Region', align: 'left', widthRatio: 2 },
                { key: 'rev', label: 'Revenue', align: 'right', format: 'currency' },
                { key: 'share', label: 'Share', align: 'right', format: 'percent' },
              ],
              rows: [
                { region: 'North America', rev: 2400000, share: 0.571 },
                { region: 'Europe', rev: 1800000, share: 0.429 },
              ],
              totalsRow: { region: 'Total', rev: 4200000, share: 1 },
            },
            { type: 'speakerNotes', text: 'Verify regional quota targets.' },
          ],
        },
      ],
    });

    const artifact = exportPptx(doc);
    expect(artifact.format).toBe('pptx');
    expect(artifact.fileName).toBe('q4-revenue-ops.pptx');
    expect(artifact.pageCount).toBe(3);

    const files = unpackStoreZip(artifact.bytes);
    for (const required of [
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/core.xml',
      'docProps/app.xml',
      'ppt/presentation.xml',
      'ppt/_rels/presentation.xml.rels',
      'ppt/theme/theme1.xml',
      'ppt/slideMasters/slideMaster1.xml',
      'ppt/slideLayouts/slideLayout1.xml',
      'ppt/slides/slide1.xml',
      'ppt/slides/slide2.xml',
      'ppt/slides/slide3.xml',
      'ppt/notesMasters/notesMaster1.xml',
      'ppt/notesSlides/notesSlide1.xml',
      'ppt/notesSlides/notesSlide2.xml',
      'ppt/notesSlides/notesSlide3.xml',
    ]) {
      expect(files.has(required)).toBe(true);
    }

    const presXml = entryText(files, 'ppt/presentation.xml');
    expect(presXml).toContain('cx="12192000" cy="6858000"');
    expect(presXml).toContain('<p:sldId id="256"');
    expect(presXml).toContain('<p:sldId id="257"');
    expect(presXml).toContain('<p:sldId id="258"');

    const slide2Xml = entryText(files, 'ppt/slides/slide2.xml');
    expect(slide2Xml).toContain('<a:buChar char="•"/>');

    const slide3Xml = entryText(files, 'ppt/slides/slide3.xml');
    expect(slide3Xml).toContain('<a:tblPr firstRow="1" bandRow="1" lastRow="1"/>');
    expect(slide3Xml).toContain('$2,400,000');
    expect(slide3Xml).toContain('57.1%');
    expect(slide3Xml).toContain('Confidential');
    expect(slide3Xml).toContain('3 / 3');

    const notes1Xml = entryText(files, 'ppt/notesSlides/notesSlide1.xml');
    const notes2Xml = entryText(files, 'ppt/notesSlides/notesSlide2.xml');
    const notes3Xml = entryText(files, 'ppt/notesSlides/notesSlide3.xml');
    expect(notes1Xml).toContain('Deck intro notes');
    expect(notes2Xml).toContain('Highlight North America expansion.');
    expect(notes3Xml).toContain('Discuss Q1 hiring pipeline.');
    expect(notes3Xml).toContain('Verify regional quota targets.');
  });

  it('supports 4:3 aspect ratio, dark theme colors, and includeCoverSlide: false', () => {
    const doc = createExportDocument({
      title: 'Dark Deck',
      theme: { mode: 'dark', backgroundColor: '#111827', accentColor: '#38bdf8' },
      sections: [
        {
          title: 'Only Slide',
          blocks: [{ type: 'text', text: 'Dark mode content.' }],
        },
      ],
    });

    const artifact = exportPptx(doc, {
      slideAspect: '4:3',
      includeCoverSlide: false,
      includeSpeakerNotes: false,
      fileName: 'custom-deck',
    });

    expect(artifact.fileName).toBe('custom-deck.pptx');
    expect(artifact.pageCount).toBe(1);
    const files = unpackStoreZip(artifact.bytes);
    expect(entryText(files, 'ppt/presentation.xml')).toContain('cx="9144000" cy="6858000" type="screen4x3"');
    expect(entryText(files, 'ppt/slides/slide1.xml')).toContain('val="111827"');
    expect(files.has('ppt/notesMasters/notesMaster1.xml')).toBe(false);
  });

  it('paginates large tables across continuation slides with repeated headers and final totals', () => {
    const rows = Array.from({ length: 28 }, (_, idx) => ({
      item: `SKU-${idx + 1}`,
      units: (idx + 1) * 10,
    }));

    const doc = createExportDocument({
      title: 'Paginated Table Deck',
      sections: [
        {
          title: 'Inventory',
          blocks: [
            {
              type: 'table',
              columns: [
                { key: 'item', label: 'SKU' },
                { key: 'units', label: 'Units', align: 'right', format: 'number' },
              ],
              rows,
              totalsRow: { item: 'Total', units: 4060 },
            },
          ],
        },
      ],
    });

    const artifact = exportPptx(doc, { includeCoverSlide: false });
    expect(artifact.pageCount).toBeGreaterThanOrEqual(2);
    const files = unpackStoreZip(artifact.bytes);

    const slide1 = entryText(files, 'ppt/slides/slide1.xml');
    const lastSlide = entryText(files, `ppt/slides/slide${artifact.pageCount}.xml`);
    expect(slide1).toContain('SKU-1');
    expect(slide1).not.toContain('lastRow="1"');
    expect(lastSlide).toContain('Inventory (cont.)');
    expect(lastSlide).toContain('<a:tblPr firstRow="1" bandRow="1" lastRow="1"/>');
    expect(lastSlide).toContain('4,060');
  });

  it('embeds PNG/JPEG media bytes, handles SVG fallbacks, and strips illegal XML chars', () => {
    const widePng = makePngBytes(1200, 300);
    const jpegBytes = makeJpegHeaderBytes(640, 480);

    const doc = createExportDocument({
      title: 'Media \u0007 & <Escaping>',
      sections: [
        {
          title: 'Charts & Assets',
          blocks: [
            { type: 'image', dataUrl: SAMPLE_PNG_DATA_URL, alt: 'Inline dataUrl PNG' },
            { type: 'image', bytes: widePng, mimeType: 'image/png', alt: 'Wide chart PNG' },
            { type: 'slideBreak' },
            { type: 'image', bytes: jpegBytes, mimeType: 'image/jpeg', alt: 'Photo JPEG' },
            {
              type: 'svg',
              markup: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect/></svg>',
              pngFallbackDataUrl: SAMPLE_PNG_DATA_URL,
              alt: 'SVG with PNG fallback',
            },
            {
              type: 'svg',
              markup: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><circle/></svg>',
              alt: 'Vector only SVG',
              caption: 'Needs rasterizer',
            },
          ],
        },
      ],
    });

    const artifact = exportPptx(doc, { includeCoverSlide: false });
    const files = unpackStoreZip(artifact.bytes);
    const contentTypes = entryText(files, '[Content_Types].xml');
    expect(contentTypes).toContain('Extension="png"');
    expect(contentTypes).toContain('Extension="jpeg"');

    // Check embedded bytes round-trip and deduplication of SAMPLE_PNG_DATA_URL
    expect(files.get('ppt/media/image2.png')).toEqual(widePng);
    expect(files.get('ppt/media/image3.jpeg')).toEqual(jpegBytes);
    expect(files.has('ppt/media/image4.png')).toBe(false);

    const slide1 = entryText(files, 'ppt/slides/slide1.xml');
    expect(slide1).toContain('descr="Inline dataUrl PNG"');
    const slide2 = entryText(files, 'ppt/slides/slide2.xml');
    expect(slide2).toContain('descr="Wide chart PNG"');
    const slide3 = entryText(files, 'ppt/slides/slide3.xml');
    expect(slide3).toContain('descr="Photo JPEG"');
    const slide4 = entryText(files, 'ppt/slides/slide4.xml');
    expect(slide4).toContain('descr="SVG with PNG fallback"');
    expect(slide4).toContain('Vector Graphic: Vector only SVG');

    const coreXml = entryText(files, 'docProps/core.xml');
    expect(coreXml).toContain('Media  &amp; &lt;Escaping&gt;');
    expect(coreXml).not.toContain('\u0007');
  });

  it('throws ExportValidationError on invalid docs and requires DOM for downloadPptx()', () => {
    expect(() =>
      exportPptx({ version: 1, title: '', sections: [] } as unknown as ReturnType<typeof createExportDocument>)
    ).toThrow(ExportValidationError);

    const validDoc = createExportDocument({
      title: 'Node Guard',
      sections: [{ blocks: [{ type: 'text', text: 'No DOM' }] }],
    });
    expect(() => downloadPptx(validDoc)).toThrow(/browser DOM environment/i);
  });
});
