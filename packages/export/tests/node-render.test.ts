import { createServer } from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import { createExportDocument } from '@pallattu/export';
import {
  ExportNodeError,
  createChromiumPool,
  rasterizeSvgToPng,
  renderDocumentToPdf,
  renderDocumentToPptx,
  renderHtmlToPdf,
  renderUrlToPdf,
} from '@pallattu/export/node';
import { crc32 } from '../src/zip.js';

function unpackStoreZipEntries(archive: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  let eocdOffset = -1;
  for (let i = archive.length - 22; i >= Math.max(0, archive.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  expect(eocdOffset).toBeGreaterThanOrEqual(0);
  const total = view.getUint16(eocdOffset + 10, true);
  let cursor = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const map = new Map<string, Uint8Array>();

  for (let i = 0; i < total; i++) {
    const expectedCrc = view.getUint32(cursor + 16, true);
    const uncompSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(archive.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const data = archive.slice(start, start + uncompSize);
    expect(crc32(data)).toBe(expectedCrc);
    map.set(name, data);
  }
  return map;
}

describe('@pallattu/export/node headless Chromium rendering', () => {
  const pool = createChromiumPool({ maxConcurrency: 2, recycleAfterJobs: 10 });

  afterAll(async () => {
    await pool.close();
  });

  it(
    'renders HTML with readiness hook to valid PDF bytes and enforces payload limits',
    async () => {
      const html = `<!doctype html>
        <html>
          <body>
            <h1 id="title">Initial</h1>
            <script>
              window.__EXPORT_READY__ = false;
              setTimeout(() => {
                document.getElementById('title').textContent = 'Hydrated Report';
                window.__EXPORT_READY__ = true;
              }, 40);
            </script>
          </body>
        </html>`;

      const pdf = await renderHtmlToPdf(pool, html, { pdfSize: 'letter', fileName: 'ready-check' });
      expect(pdf.format).toBe('pdf');
      expect(pdf.fileName).toBe('ready-check.pdf');
      const text = new TextDecoder('latin1').decode(pdf.bytes);
      expect(text.startsWith('%PDF-1.')).toBe(true);
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true);

      await expect(
        renderHtmlToPdf(pool, 'x'.repeat(200), { maxHtmlBytes: 100 })
      ).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    },
    20_000
  );

  it(
    'renders ExportDocument to PDF and PPTX (rasterizing SVG blocks to PNG media via Chromium)',
    async () => {
      const doc = createExportDocument({
        title: 'Node Chromium Suite',
        sections: [
          {
            title: 'SVG Chart Section',
            blocks: [
              {
                type: 'svg',
                markup:
                  '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80"><rect width="240" height="80" fill="#2563eb"/><text x="20" y="45" fill="#fff">Q4</text></svg>',
                widthPx: 240,
                heightPx: 80,
                alt: 'Q4 SVG Chart',
              },
            ],
          },
        ],
      });

      const pdf = await renderDocumentToPdf(pool, doc);
      expect(pdf.format).toBe('pdf');
      expect(new TextDecoder('latin1').decode(pdf.bytes.subarray(0, 5))).toBe('%PDF-');

      const dataUrl = await rasterizeSvgToPng(
        pool,
        '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><circle cx="15" cy="15" r="10" fill="#10b981"/></svg>',
        { widthPx: 60, heightPx: 30, deviceScaleFactor: 2 }
      );
      expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);

      const pptx = await renderDocumentToPptx(pool, doc, { deviceScaleFactor: 2 });
      expect(pptx.format).toBe('pptx');
      expect(pptx.pageCount).toBe(2);
      const entries = unpackStoreZipEntries(pptx.bytes);
      const pngBytes = entries.get('ppt/media/image1.png');
      expect(pngBytes).toBeDefined();
      // PNG signature bytes
      expect(Array.from(pngBytes!.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
      const slide2Xml = new TextDecoder('utf-8').decode(entries.get('ppt/slides/slide2.xml')!);
      expect(slide2Xml).toContain('descr="Q4 SVG Chart"');
    },
    25_000
  );

  it(
    'blocks SSRF URLs and renders a local HTTP page when explicitly opted in',
    async () => {
      await expect(renderUrlToPdf(pool, 'http://169.254.169.254/latest/meta-data/')).rejects.toBeInstanceOf(
        ExportNodeError
      );
      await expect(renderUrlToPdf(pool, 'file:///etc/passwd')).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });

      const server = createServer((req, res) => {
        if (req.url === '/redirect-to-metadata') {
          res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html><body><h1>Live URL Report</h1></body></html>');
      });

      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;

      try {
        const artifact = await renderUrlToPdf(pool, `http://127.0.0.1:${port}/report`, {
          ssrf: { allowHttp: true, allowPrivateNetworks: true },
          pdfSize: 'a4',
        });
        expect(artifact.format).toBe('pdf');
        expect(new TextDecoder('latin1').decode(artifact.bytes.subarray(0, 5))).toBe('%PDF-');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    },
    20_000
  );
});
