import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ExportValidationError, createExportDocument } from '@pallattu/export';
import {
  buildExportPrintHtml,
  downloadPdf,
  downloadPdfAsync,
  exportPdf,
  exportPdfAsync,
} from '@pallattu/export/pdf';
import { crc32 } from '../src/zip.js';

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

function buildTestPng(opts: {
  width: number;
  height: number;
  colorType: 2 | 3 | 6;
  rawScanlines: Uint8Array;
  palette?: Uint8Array;
}): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, opts.width, false);
  ihdrView.setUint32(4, opts.height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = opts.colorType;
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const chunks: Uint8Array[] = [sig, makePngChunk('IHDR', ihdr)];
  if (opts.palette) {
    chunks.push(makePngChunk('PLTE', opts.palette));
  }
  const compressed = new Uint8Array(deflateSync(opts.rawScanlines));
  chunks.push(makePngChunk('IDAT', compressed));
  chunks.push(makePngChunk('IEND', new Uint8Array(0)));

  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

function makeMinimalJpeg(width: number, height: number): Uint8Array {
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

function verifyPdfXrefOffsets(bytes: Uint8Array): { text: string; objectCount: number } {
  const text = new TextDecoder('latin1').decode(bytes);
  expect(text.startsWith('%PDF-1.4\n')).toBe(true);
  expect(text.endsWith('%%EOF\n')).toBe(true);

  const startxrefMatch = /startxref\n(\d+)\n%%EOF\n$/.exec(text);
  expect(startxrefMatch).not.toBeNull();
  const xrefOffset = Number(startxrefMatch![1]);
  expect(text.slice(xrefOffset, xrefOffset + 5)).toBe('xref\n');

  const xrefSection = text.slice(xrefOffset);
  const lines = xrefSection.split('\n');
  const headerMatch = /^0 (\d+)$/.exec(lines[1] ?? '');
  expect(headerMatch).not.toBeNull();
  const totalCount = Number(headerMatch![1]);

  expect(lines[2]).toBe('0000000000 65535 f ');
  for (let id = 1; id < totalCount; id++) {
    const line = lines[2 + id];
    expect(line).toMatch(/^\d{10} 00000 n $/);
    const objOffset = Number(line!.slice(0, 10));
    const expectedPrefix = `${id} 0 obj\n`;
    expect(text.slice(objOffset, objOffset + expectedPrefix.length)).toBe(expectedPrefix);
  }
  return { text, objectCount: totalCount - 1 };
}

describe('@pallattu/export/pdf generator', () => {
  it('produces valid ISO 32000 PDF with exact xref byte offsets, outlines, KPIs, and escaping', () => {
    const doc = createExportDocument({
      title: 'Q4 Report (Draft) \\ "Summary"',
      subtitle: 'Regional • Performance – FY26',
      author: 'Finance Team',
      locale: 'en-US',
      page: { pdfSize: 'a4', orientation: 'landscape', showPageNumbers: true, headerText: 'Board Pack', footerText: 'Confidential' },
      sections: [
        {
          title: 'Highlights',
          subtitle: 'Key operational figures',
          blocks: [
            { type: 'heading', level: 1, text: 'Executive Overview' },
            { type: 'text', variant: 'paragraph', text: 'Net revenue grew strongly with “enterprise” retention above plan.' },
            { type: 'text', variant: 'bullets', items: ['EMEA +22%', 'North America +14%'] },
            { type: 'text', variant: 'callout', text: 'Cash conversion exceeded 95%.', tone: 'positive' },
            {
              type: 'kpiRow',
              items: [
                { label: 'ARR', value: '$18.4M', delta: '+19%', tone: 'positive' },
                { label: 'Churn', value: '1.8%', delta: '-0.3%', tone: 'negative' },
              ],
            },
          ],
        },
      ],
    });

    const artifact = exportPdf(doc);
    expect(artifact.format).toBe('pdf');
    expect(artifact.mimeType).toBe('application/pdf');
    expect(artifact.fileName).toBe('q4-report-draft-summary.pdf');
    expect(artifact.pageCount).toBe(1);

    const { text } = verifyPdfXrefOffsets(artifact.bytes);
    expect(text).toContain('/MediaBox [0 0 841.89 595.28]');
    expect(text).toContain('/Outlines ');
    expect(text).toContain('/Title (Highlights)');
    expect(text).toContain('\\(Draft\\) \\\\ "Summary"');
    expect(text).toContain('\\225');
    expect(text).toContain('\\226');
    expect(text).toContain('Board Pack');
    expect(text).toContain('Confidential');
    expect(text).toContain('Page 1 of 1');
  });

  it('paginates long tables across pages with repeated headers and honors repeatTableHeaders: false', () => {
    const rows = Array.from({ length: 45 }, (_, idx) => ({
      id: `ORD-${idx + 1}`,
      amount: (idx + 1) * 100,
    }));

    const doc = createExportDocument({
      title: 'Paginated Table PDF',
      theme: { mode: 'dark', backgroundColor: '#0f172a' },
      page: { pdfSize: 'letter', showPageNumbers: true },
      sections: [
        {
          title: 'Orders',
          blocks: [
            {
              type: 'table',
              caption: 'Order Ledger',
              columns: [
                { key: 'id', label: 'Order ID', widthRatio: 1 },
                { key: 'amount', label: 'Amount', align: 'right', format: 'currency', widthRatio: 1 },
              ],
              rows,
              totalsRow: { id: 'Total', amount: 103500 },
            },
          ],
        },
      ],
    });

    const repeated = exportPdf(doc, { repeatTableHeaders: true });
    expect(repeated.pageCount).toBeGreaterThanOrEqual(2);
    const repVerified = verifyPdfXrefOffsets(repeated.bytes);
    const headerCount = repVerified.text.match(/\(Order ID\)/g)?.length ?? 0;
    expect(headerCount).toBe(repeated.pageCount);
    expect(repVerified.text).toContain('$103,500');
    expect(repVerified.text).toContain(`Page ${repeated.pageCount} of ${repeated.pageCount}`);
    // Dark theme background fill
    expect(repVerified.text).toContain('0.059 0.090 0.165 rg');

    const nonRepeated = exportPdf(doc, { repeatTableHeaders: false });
    const nonRepVerified = verifyPdfXrefOffsets(nonRepeated.bytes);
    expect(nonRepVerified.text.match(/\(Order ID\)/g)?.length ?? 0).toBe(1);
  });

  it('embeds JPEG, RGB PNG, Indexed PNG, and RGBA PNG (/SMask) in sync and async modes', async () => {
    // 2x2 RGB PNG (filter=0 per row)
    const rgbScanlines = new Uint8Array([
      0, 255, 0, 0, 0, 255, 0,
      0, 0, 0, 255, 255, 255, 255,
    ]);
    const rgbPng = buildTestPng({ width: 2, height: 2, colorType: 2, rawScanlines: rgbScanlines });

    // 2x2 Indexed PNG
    const indexedPalette = new Uint8Array([255, 0, 0, 0, 255, 0]);
    const indexedScanlines = new Uint8Array([0, 0, 1, 0, 1, 0]);
    const indexedPng = buildTestPng({
      width: 2,
      height: 2,
      colorType: 3,
      rawScanlines: indexedScanlines,
      palette: indexedPalette,
    });

    // 2x2 RGBA PNG using Sub filter (filter=1) on row 1 and transparency
    const rgbaScanlines = new Uint8Array([
      1, 255, 0, 0, 128, 0, 255, 0, 127,
      0, 0, 0, 255, 255, 255, 255, 255, 200,
    ]);
    const rgbaPng = buildTestPng({ width: 2, height: 2, colorType: 6, rawScanlines: rgbaScanlines });
    const jpeg = makeMinimalJpeg(160, 90);

    const doc = createExportDocument({
      title: 'Embedded Images PDF',
      sections: [
        {
          title: 'Visual Assets',
          blocks: [
            { type: 'image', bytes: rgbPng, mimeType: 'image/png', alt: 'RGB PNG chart', caption: 'RGB' },
            { type: 'image', bytes: indexedPng, mimeType: 'image/png', alt: 'Indexed PNG chart' },
            { type: 'image', bytes: jpeg, mimeType: 'image/jpeg', alt: 'JPEG snapshot' },
            { type: 'image', bytes: rgbaPng, mimeType: 'image/png', alt: 'Transparent RGBA PNG' },
          ],
        },
      ],
    });

    // Sync handles JPEG, RGB PNG, and Indexed PNG directly, falling back cleanly on RGBA
    const syncArtifact = exportPdf(doc);
    const syncVerified = verifyPdfXrefOffsets(syncArtifact.bytes);
    expect(syncVerified.text).toContain('/Filter /DCTDecode');
    expect(syncVerified.text).toContain('/Predictor 15');
    expect(syncVerified.text).toContain('[/Indexed /DeviceRGB 1');
    expect(syncVerified.text).toContain('Image: Transparent RGBA PNG');

    // Async decodes RGBA PNG with Paeth/Sub unfilter + /SMask transparency
    const asyncArtifact = await exportPdfAsync(doc);
    const asyncVerified = verifyPdfXrefOffsets(asyncArtifact.bytes);
    expect(asyncVerified.text).toContain('/SMask ');
    expect(asyncVerified.text).not.toContain('Image: Transparent RGBA PNG');
  });

  it('builds print-ready HTML with @page rules, theme tokens, and sanitized inline SVG', () => {
    const doc = createExportDocument({
      title: 'Print & <HTML> Pack',
      theme: { mode: 'dark', accentColor: '#38bdf8' },
      page: { pdfSize: 'a4', orientation: 'landscape', marginsPt: { top: 24, right: 24, bottom: 24, left: 24 } },
      sections: [
        {
          title: 'Visuals',
          pageBreakBefore: true,
          blocks: [
            {
              type: 'svg',
              markup:
                '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)" width="100" height="40"><script>bad()</script><rect width="100" height="40"/></svg>',
              alt: 'Sanitized Chart SVG',
              caption: 'Q4 Trend',
            },
            {
              type: 'table',
              columns: [{ key: 'k', label: 'Metric' }, { key: 'v', label: 'Value', align: 'right' }],
              rows: [{ k: 'Active Users', v: 420 }],
              totalsRow: { k: 'Total', v: 420 },
            },
          ],
        },
      ],
    });

    const html = buildExportPrintHtml(doc);
    expect(html).toContain('data-theme="dark"');
    expect(html).toContain('size: a4 landscape;');
    expect(html).toContain('margin: 24pt 24pt 24pt 24pt;');
    expect(html).toContain('print-color-adjust: exact');
    expect(html).toContain('<thead class="pe-repeat-head">');
    expect(html).toContain('<tfoot>');
    expect(html).toContain('Print &amp; &lt;HTML&gt; Pack');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('onload=');
  });

  it('validates input and requires DOM for downloadPdf / downloadPdfAsync', async () => {
    expect(() =>
      exportPdf({ version: 1, title: '', sections: [] } as unknown as ReturnType<typeof createExportDocument>)
    ).toThrow(ExportValidationError);

    const validDoc = createExportDocument({
      title: 'DOM Guard',
      sections: [{ blocks: [{ type: 'text', text: 'Node environment' }] }],
    });
    expect(() => downloadPdf(validDoc)).toThrow(/browser DOM environment/i);
    await expect(downloadPdfAsync(validDoc)).rejects.toThrow(/browser DOM environment/i);
  });
});
