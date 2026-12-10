import { describe, expect, it } from 'vitest';
import * as rootExport from '@pallattu/export';
import * as pptxExport from '@pallattu/export/pptx';
import * as pdfExport from '@pallattu/export/pdf';

describe('@pallattu/export SSR safety', () => {
  it('imports and runs root, /pptx, and /pdf entry points without window or document', async () => {
    expect(typeof globalThis.window).toBe('undefined');
    expect(typeof globalThis.document).toBe('undefined');

    expect(rootExport.EXPORT_DOCUMENT_VERSION).toBe(1);
    expect(pptxExport.PPTX_CAPABILITIES).toEqual({
      format: 'pptx',
      standard: 'ECMA-376',
      runtime: 'isomorphic',
    });
    expect(pdfExport.PDF_CAPABILITIES).toEqual({
      format: 'pdf',
      standard: 'ISO-32000',
      runtime: 'isomorphic',
    });

    const doc = rootExport.createExportDocument({
      title: 'SSR Safety Check',
      sections: [{ title: 'Node Slide', blocks: [{ type: 'text', text: 'Runs cleanly in Node.' }] }],
    });

    expect(pptxExport.validateExportDocument(doc).valid).toBe(true);
    expect(pdfExport.validateExportDocument(doc).valid).toBe(true);
    expect(rootExport.parseExportDocument(rootExport.serializeExportDocument(doc)).valid).toBe(true);

    const pptxArtifact = pptxExport.exportPptx(doc);
    expect(pptxArtifact.format).toBe('pptx');
    expect(pptxArtifact.pageCount).toBe(2);
    expect(pptxArtifact.bytes[0]).toBe(0x50);
    expect(pptxArtifact.bytes[1]).toBe(0x4b);

    const pdfArtifact = pdfExport.exportPdf(doc);
    const asyncPdfArtifact = await pdfExport.exportPdfAsync(doc);
    expect(pdfArtifact.format).toBe('pdf');
    expect(pdfArtifact.pageCount).toBe(1);
    expect(new TextDecoder().decode(pdfArtifact.bytes.subarray(0, 8))).toBe('%PDF-1.4');
    expect(asyncPdfArtifact.bytes.byteLength).toBe(pdfArtifact.bytes.byteLength);

    const html = pdfExport.buildExportPrintHtml(doc);
    expect(html).toContain('@page');
  });
});
