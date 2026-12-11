import { describe, expect, it } from 'vitest';
import { createExportDocument, parseSvgToVectorScene } from '@pallattu/export';
import { exportPdf } from '@pallattu/export/pdf';
import { exportPptx } from '@pallattu/export/pptx';
import { readZipArchive } from '../src/zip-read.js';

const SAMPLE_SANKEY_SVG = `<svg width="400" height="240" viewBox="0 0 400 240">
  <title>Conversion Flow</title>
  <desc>Sample vector chart</desc>
  <defs>
    <linearGradient id="g1" x1="0%" x2="100%">
      <stop offset="0%" stop-color="#dbeafe" />
      <stop offset="100%" stop-color="#1d4ed8" />
    </linearGradient>
  </defs>
  <g transform="translate(10, 10)">
    <path d="M 30 20 C 140 20, 180 60, 290 60 L 290 110 C 180 110, 140 70, 30 70 Z" fill="#2563eb" fill-opacity="0.45" />
    <rect x="10" y="20" width="20" height="80" rx="2" fill="url(#g1)" stroke="var(--pd-border, #cbd5e1)" stroke-width="1" />
    <rect x="290" y="55" width="20" height="65" rx="2" fill="#10b981" />
    <circle cx="200" cy="180" r="14" fill="#f59e0b" />
    <text x="36" y="64" font-size="11" font-weight="600" fill="var(--pd-text, #0f172a)">Organic (420)</text>
  </g>
</svg>`;

describe('native SVG vector rendering in PDF and PPTX', () => {
  it('parses SVG shapes, cubic Bezier paths, gradients, CSS vars, transforms, and text primitives', () => {
    const scene = parseSvgToVectorScene(SAMPLE_SANKEY_SVG);
    expect(scene).not.toBeNull();
    expect(scene!.width).toBe(400);
    expect(scene!.height).toBe(240);

    const paths = scene!.primitives.filter((p) => p.kind === 'path');
    const texts = scene!.primitives.filter((p) => p.kind === 'text');
    expect(paths.length).toBe(4);
    expect(texts).toHaveLength(1);
    expect(texts[0]!.text).toBe('Organic (420)');
    expect(texts[0]!.bold).toBe(true);
    expect(paths[0]!.commands.some((c) => c.type === 'C')).toBe(true);
    expect(paths[1]!.fillHex).toBe('1D4ED8');
  });

  it('embeds SVG charts as native PDF vector paths, ExtGState alpha, and text without placeholder fallback', () => {
    const doc = createExportDocument({
      title: 'Vector Report',
      sections: [
        {
          title: 'Flow Analysis',
          blocks: [
            {
              type: 'svg',
              markup: SAMPLE_SANKEY_SVG,
              alt: 'Sankey conversion flow',
              caption: 'Vector Sankey output',
            },
          ],
        },
      ],
    });

    const pdf = exportPdf(doc);
    const pdfText = new TextDecoder('latin1').decode(pdf.bytes);
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('/ExtGState');
    expect(pdfText).toContain(' c\n');
    expect(pdfText).toContain('(Organic \\(420\\)) Tj');
    expect(pdfText).not.toContain('Vector Graphic: Sankey conversion flow');
  });

  it('embeds SVG charts as native DrawingML grpSp and custGeom shapes inside PPTX slides', async () => {
    const doc = createExportDocument({
      title: 'Vector Slide Deck',
      sections: [
        {
          title: 'Flow Slide',
          blocks: [
            {
              type: 'svg',
              markup: SAMPLE_SANKEY_SVG,
              alt: 'Sankey conversion flow',
            },
          ],
        },
      ],
    });

    const pptx = exportPptx(doc);
    const files = await readZipArchive(pptx.bytes);
    const slideXml = new TextDecoder('utf-8').decode(files.get('ppt/slides/slide2.xml')!);
    expect(slideXml).toContain('<p:grpSp>');
    expect(slideXml).toContain('<a:custGeom>');
    expect(slideXml).toContain('<a:cubicBezTo>');
    expect(slideXml).toContain('Organic (420)');
    expect(slideXml).not.toContain('Vector chart preview placeholder');
  });

  it('respects renderSvgAs: "raster" fallback option when explicit PNG fallback is provided', async () => {
    const samplePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const doc = createExportDocument({
      title: 'Raster Fallback',
      sections: [
        {
          title: 'Fallback',
          blocks: [
            {
              type: 'svg',
              markup: SAMPLE_SANKEY_SVG,
              pngFallbackDataUrl: samplePng,
              alt: 'Raster fallback chart',
            },
          ],
        },
      ],
    });

    const pptx = exportPptx(doc, { renderSvgAs: 'raster' });
    const files = await readZipArchive(pptx.bytes);
    const slideXml = new TextDecoder('utf-8').decode(files.get('ppt/slides/slide2.xml')!);
    expect(slideXml).toContain('<p:pic>');
    expect(slideXml).not.toContain('<a:custGeom>');
  });
});
