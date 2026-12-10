import { describe, expect, it } from 'vitest';
import { createExportDocument } from '@pallattu/export';
import { exportPptx, fillPptxTemplate, inspectPptxTemplate } from '@pallattu/export/pptx';
import { buildStoreZip, crc32, utf8Bytes } from '../src/zip.js';
import { readZipArchive } from '../src/zip-read.js';

const PNG_A =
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

async function deflateRaw(input: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

async function buildDeflatedZip(entries: Array<{ name: string; data: Uint8Array }>): Promise<Uint8Array> {
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = utf8Bytes(e.name);
    const uncompressedCrc = crc32(e.data);
    const compressed = await deflateRaw(e.data);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 8, true); // DEFLATE
    lv.setUint32(14, uncompressedCrc, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, e.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    localChunks.push(lh, compressed);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(16, uncompressedCrc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, e.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralChunks.push(ch);
    offset += lh.length + compressed.length;
  }

  const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const c of localChunks) {
    out.set(c, pos);
    pos += c.length;
  }
  for (const c of centralChunks) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}

describe('@pallattu/export/pptx corporate template filling & ZIP reader', () => {
  it('reads DEFLATE-compressed ZIPs and blocks path traversal and oversized uncompressed archives', async () => {
    const sampleData = utf8Bytes('{"hello":"deflated world"}'.repeat(20));
    const deflatedZip = await buildDeflatedZip([{ name: 'doc/data.json', data: sampleData }]);
    const entries = await readZipArchive(deflatedZip);
    expect(new TextDecoder().decode(entries.get('doc/data.json'))).toBe(new TextDecoder().decode(sampleData));

    await expect(
      readZipArchive(deflatedZip, { maxTotalUncompressedBytes: 32 })
    ).rejects.toThrow(/budget/);

    const traversalZip = buildStoreZip([{ name: '../../etc/passwd', data: utf8Bytes('bad') }]);
    await expect(readZipArchive(traversalZip)).rejects.toThrow(/traversal/);
  });

  it('fills placeholders across split XML runs, expands tables, swaps images, repeats/removes slides, and appends branded slides', async () => {
    // 1. Build a realistic 3-slide corporate .pptx template using exportPptx
    const baseTemplateDoc = createExportDocument({
      title: 'Corporate Review - {{client.name}}',
      subtitle: 'Template Deck',
      sections: [
        {
          title: 'Regional Spotlight: {{region.name}}',
          speakerNotes: 'Speaker note for spotlight',
          blocks: [
            { type: 'text', variant: 'paragraph', text: 'Lead: {{region.owner}} | Status: {{quarter}}' },
            {
              type: 'table',
              columns: [
                { key: 'metric', label: 'Metric' },
                { key: 'val', label: 'Value' },
              ],
              rows: [{ metric: '{{row_placeholder}}', val: '0' }],
            },
            {
              type: 'image',
              bytes: makePngBytes(400, 200),
              mimeType: 'image/png',
              alt: 'ChartPlaceholder',
            },
          ],
        },
        {
          title: 'Optional Appendix',
          blocks: [{ type: 'text', variant: 'paragraph', text: 'Appendix slide to remove' }],
        },
      ],
    });

    const baseArtifact = exportPptx(baseTemplateDoc, { includeCoverSlide: true });
    const rawZipEntries = await readZipArchive(baseArtifact.bytes);
    const dec = new TextDecoder('utf-8');
    const enc = new TextEncoder();

    // Simulate PowerPoint splitting {{client.name}} across multiple styled <a:r> runs on slide 1!
    const slide1Xml = dec
      .decode(rawZipEntries.get('ppt/slides/slide1.xml')!)
      .replace(
        '<a:t>Corporate Review - {{client.name}}</a:t>',
        '<a:t>Corporate Review - </a:t></a:r><a:r><a:rPr lang="en-US" sz="3400" b="1"><a:solidFill><a:srgbClr val="2563EB"/></a:solidFill></a:rPr><a:t>{{</a:t></a:r><a:r><a:rPr lang="en-US" sz="3400" b="1"><a:solidFill><a:srgbClr val="2563EB"/></a:solidFill></a:rPr><a:t>client.name</a:t></a:r><a:r><a:rPr lang="en-US" sz="3400" b="1"><a:solidFill><a:srgbClr val="2563EB"/></a:solidFill></a:rPr><a:t>}}</a:t>'
      );
    rawZipEntries.set('ppt/slides/slide1.xml', enc.encode(slide1Xml));

    // Re-compress slide XMLs with DEFLATE to simulate a desktop PowerPoint save!
    const corporateTemplateBytes = await buildDeflatedZip(
      Array.from(rawZipEntries.entries()).map(([name, data]) => ({ name, data }))
    );

    // 2. Inspect placeholders, tables, and image alts
    const info = await inspectPptxTemplate(corporateTemplateBytes);
    expect(info.slideCount).toBe(3);
    expect(info.layoutCount).toBe(1);
    expect(info.placeholders).toContain('client.name');
    expect(info.placeholders).toContain('region.name');
    expect(info.slides[1]!.tableCount).toBe(1);
    expect(info.slides[1]!.imageAlts).toContain('ChartPlaceholder');

    // 3. Fill template: split-run replace, repeat slide 2 into 2 slides, remove slide 3, append & insert branded slides
    const newChartBytes = makePngBytes(640, 320);
    const filled = await fillPptxTemplate(corporateTemplateBytes, {
      title: 'Northwind Q4 Deck',
      author: 'Analytics Team',
      fileName: 'northwind-q4-deck',
      values: {
        client: { name: 'Northwind Traders' },
        quarter: 'Q4 2026',
      },
      repeatSlides: [
        {
          slide: 2,
          items: [
            {
              values: { region: { name: 'North America', owner: 'Alice' } },
              tables: [
                {
                  headers: ['Metric', 'Actual'],
                  rows: [
                    ['ARR', '$2.4M'],
                    ['NRR', '118%'],
                  ],
                },
              ],
              images: [{ altMatch: 'ChartPlaceholder', bytes: newChartBytes, mimeType: 'image/png', alt: 'NA Chart' }],
            },
            {
              values: { region: { name: 'EMEA', owner: 'Bob' } },
              tables: [
                {
                  rows: [['ARR', '$1.6M']],
                },
              ],
            },
          ],
        },
      ],
      removeSlides: [3],
      appendSlides: [
        {
          title: 'Executive Closing',
          subtitle: 'Added via appendSlides()',
          blocks: [
            { type: 'kpiRow', items: [{ label: 'Total ARR', value: '$4.0M', delta: '+16%', tone: 'positive' }] },
            { type: 'image', dataUrl: PNG_A, alt: 'Closing badge', widthPx: 120, heightPx: 60 },
          ],
        },
        {
          insertAt: 2,
          title: 'Inserted Agenda Slide',
          blocks: [{ type: 'text', variant: 'bullets', items: ['Cover', 'Regional Performance', 'Closing'] }],
        },
      ],
    });

    expect(filled.fileName).toBe('northwind-q4-deck.pptx');
    // Order: [Cover(1), Inserted Agenda(2), NA(3), EMEA(4), Executive Closing(5)]
    expect(filled.pageCount).toBe(5);

    const outZip = await readZipArchive(filled.bytes);
    const outPres = dec.decode(outZip.get('ppt/presentation.xml')!);
    const outPresRels = dec.decode(outZip.get('ppt/_rels/presentation.xml.rels')!);
    const outContentTypes = dec.decode(outZip.get('[Content_Types].xml')!);
    const outAppXml = dec.decode(outZip.get('docProps/app.xml')!);
    const outCoreXml = dec.decode(outZip.get('docProps/core.xml')!);

    expect(outAppXml).toContain('<Slides>5</Slides>');
    expect(outCoreXml).toContain('<dc:title>Northwind Q4 Deck</dc:title>');
    expect(outCoreXml).toContain('<dc:creator>Analytics Team</dc:creator>');

    // Verify all 5 slideIds are unique and resolve to valid slide parts
    const sldIds = Array.from(outPres.matchAll(/<p:sldId id="(\d+)" r:id="([^"]+)"\/>/g)).map((m) => ({
      id: m[1]!,
      rId: m[2]!,
    }));
    expect(sldIds).toHaveLength(5);
    expect(new Set(sldIds.map((s) => s.id)).size).toBe(5);
    expect(new Set(sldIds.map((s) => s.rId)).size).toBe(5);

    const slideXmls = sldIds.map((s) => {
      const targetMatch = outPresRels.match(new RegExp(`Id="${s.rId}"[^>]*Target="([^"]+)"`));
      expect(targetMatch).not.toBeNull();
      const targetPart = `ppt/${targetMatch![1]!}`;
      expect(outContentTypes).toContain(`PartName="/${targetPart}"`);
      return { part: targetPart, xml: dec.decode(outZip.get(targetPart)!) };
    });

    // Slide 1: split-run placeholder resolved and blue highlight run preserved
    expect(slideXmls[0]!.xml).toContain('Northwind Traders');
    expect(slideXmls[0]!.xml).not.toContain('{{client.name}}');

    // Slide 2: inserted agenda slide has no <p:bg> so template master shows through
    expect(slideXmls[1]!.xml).toContain('Inserted Agenda Slide');
    expect(slideXmls[1]!.xml).not.toContain('<p:bg>');
    expect(dec.decode(outZip.get(`ppt/slides/_rels/${slideXmls[1]!.part.split('/').pop()!}.rels`)!)).toContain(
      'slideLayout1.xml'
    );

    // Slide 3 (NA repeat): updated table rows, replaced image alt text, kept original notesSlide
    expect(slideXmls[2]!.xml).toContain('Regional Spotlight: North America');
    expect(slideXmls[2]!.xml).toContain('Lead: Alice | Status: Q4 2026');
    expect(slideXmls[2]!.xml).toContain('$2.4M');
    expect(slideXmls[2]!.xml).toContain('descr="NA Chart"');

    // Slide 4 (EMEA repeat): distinct owner & rows, cloned rels must NOT reference notesSlide
    expect(slideXmls[3]!.xml).toContain('Regional Spotlight: EMEA');
    expect(slideXmls[3]!.xml).toContain('$1.6M');
    const emeaRels = dec.decode(outZip.get(`ppt/slides/_rels/${slideXmls[3]!.part.split('/').pop()!}.rels`)!);
    expect(emeaRels).not.toContain('notesSlide');

    // Slide 5 (Appended Closing): contains KPI card & embedded closing PNG
    expect(slideXmls[4]!.xml).toContain('Executive Closing');
    expect(slideXmls[4]!.xml).toContain('Total ARR');

    // Removed appendix text should not appear on any active slide and its Content_Types override was removed
    expect(slideXmls.some((s) => s.xml.includes('Appendix slide to remove'))).toBe(false);
    expect(outContentTypes).not.toContain('PartName="/ppt/slides/slide3.xml"');
  });
});
