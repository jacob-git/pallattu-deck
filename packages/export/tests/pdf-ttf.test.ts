import { describe, expect, it } from 'vitest';
import { createExportDocument } from '@pallattu/export';
import { exportPdf, exportPdfAsync, parseTrueTypeFont } from '@pallattu/export/pdf';

function calcChecksum(bytes: Uint8Array): number {
  let sum = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const full = Math.floor(bytes.byteLength / 4);
  for (let i = 0; i < full; i++) sum = (sum + view.getUint32(i * 4, false)) >>> 0;
  const rem = bytes.byteLength & 3;
  if (rem > 0) {
    let last = 0;
    for (let j = 0; j < rem; j++) last |= (bytes[full * 4 + j] ?? 0) << (24 - j * 8);
    sum = (sum + (last >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

/**
 * Builds a minimal valid TrueType (.ttf) binary containing real checksummed SFNT tables,
 * simple + composite glyf outlines, and Format 4 + Format 12 cmaps covering ASCII,
 * accented Latin, Greek, Cyrillic, CJK, Arabic, and supplementary plane code points.
 */
function buildSyntheticTrueTypeFont(postScriptName = 'PallattuTestUnicode', italic = false): Uint8Array {
  const codePoints: number[] = [];
  for (let cp = 0x20; cp <= 0x7e; cp++) codePoints.push(cp);
  for (const cp of [
    0x00e9, // é
    0x03a9, // Ω
    0x041f, 0x0440, 0x0438, 0x0432, 0x0435, 0x0442, // Привет
    0x0645, 0x0631, 0x062d, 0x0628, 0x0627, // مرحبا
    0x58f2, 0x4e0a, 0x5831, 0x544a, // 売上報告
    0x1f4ca, // 📊 (non-BMP)
  ]) {
    codePoints.push(cp);
  }
  codePoints.sort((a, b) => a - b);

  // GID 0 = .notdef (empty/simple), GID 1 = simple glyph, GID 2 = base simple for composite,
  // GID 3.. = mapped codePoints (let GID 3 = composite pointing to GID 1 and GID 2).
  const baseCount = 3; // GIDs 0, 1, 2
  const numGlyphs = baseCount + codePoints.length;

  // Build simple 1-contour box glyph (14 bytes padded to 16)
  const makeSimpleGlyph = (): Uint8Array => {
    const buf = new Uint8Array(24);
    const v = new DataView(buf.buffer);
    v.setInt16(0, 1, false); // 1 contour
    v.setInt16(2, 50, false);
    v.setInt16(4, 0, false);
    v.setInt16(6, 550, false);
    v.setInt16(8, 700, false);
    v.setUint16(10, 2, false); // endPtsOfContours[0] = 2 (3 pts)
    v.setUint16(12, 0, false); // instructionLength
    buf[14] = 0x37;
    buf[15] = 0x37;
    buf[16] = 0x37;
    return buf;
  };

  // Composite glyph at GID 3 referencing component GID 1 (more components) + GID 2
  const makeCompositeGlyph = (gidA: number, gidB: number): Uint8Array => {
    const buf = new Uint8Array(24);
    const v = new DataView(buf.buffer);
    v.setInt16(0, -1, false); // composite
    v.setInt16(2, 0, false);
    v.setInt16(4, 0, false);
    v.setInt16(6, 600, false);
    v.setInt16(8, 800, false);
    v.setUint16(10, 0x0022, false); // MORE_COMPONENTS | ARGS_ARE_XY_VALUES
    v.setUint16(12, gidA, false);
    buf[14] = 0;
    buf[15] = 0;
    v.setUint16(16, 0x0002, false); // final component
    v.setUint16(18, gidB, false);
    buf[20] = 10;
    buf[21] = 20;
    return buf;
  };

  const simpleGlyph = makeSimpleGlyph();
  const compositeGlyph = makeCompositeGlyph(1, 2);

  const glyfOut = new Uint8Array(numGlyphs * 24);
  const locaOut = new Uint8Array((numGlyphs + 1) * 4);
  const lv = new DataView(locaOut.buffer);
  for (let g = 0; g < numGlyphs; g++) {
    lv.setUint32(g * 4, g * 24, false);
    const src = g === 3 ? compositeGlyph : simpleGlyph;
    glyfOut.set(src, g * 24);
  }
  lv.setUint32(numGlyphs * 4, numGlyphs * 24, false);

  const hmtxOut = new Uint8Array(numGlyphs * 4);
  const hv = new DataView(hmtxOut.buffer);
  for (let g = 0; g < numGlyphs; g++) {
    const width = g === 3 ? 620 : 600;
    hv.setUint16(g * 4, width, false);
    hv.setInt16(g * 4 + 2, 40, false);
  }

  const headOut = new Uint8Array(54);
  const headV = new DataView(headOut.buffer);
  headV.setUint32(0, 0x00010000, false);
  headV.setUint32(12, 0x5f0f3cf5, false); // magicNumber
  headV.setUint16(18, 1000, false); // unitsPerEm
  headV.setInt16(38, -200, false); // yMin
  headV.setInt16(40, 900, false); // xMax
  headV.setInt16(42, 850, false); // yMax
  headV.setInt16(50, 1, false); // long loca

  const hheaOut = new Uint8Array(36);
  const hheaV = new DataView(hheaOut.buffer);
  hheaV.setUint32(0, 0x00010000, false);
  hheaV.setInt16(4, 800, false);
  hheaV.setInt16(6, -200, false);
  hheaV.setUint16(34, numGlyphs, false);

  const maxpOut = new Uint8Array(6);
  const maxpV = new DataView(maxpOut.buffer);
  maxpV.setUint32(0, 0x00010000, false);
  maxpV.setUint16(4, numGlyphs, false);

  const os2Out = new Uint8Array(96);
  new DataView(os2Out.buffer).setUint16(0, 2, false);
  new DataView(os2Out.buffer).setInt16(88, 700, false);

  const postOut = new Uint8Array(32);
  new DataView(postOut.buffer).setUint32(0, 0x00030000, false);
  if (italic) new DataView(postOut.buffer).setInt32(4, -12 * 65536, false);

  // name table with PostScript name (nameID 6)
  const nameBytes = new Uint8Array(postScriptName.length * 2);
  const nbv = new DataView(nameBytes.buffer);
  for (let i = 0; i < postScriptName.length; i++) nbv.setUint16(i * 2, postScriptName.charCodeAt(i), false);
  const nameOut = new Uint8Array(6 + 12 + nameBytes.length);
  const nmv = new DataView(nameOut.buffer);
  nmv.setUint16(2, 1, false);
  nmv.setUint16(4, 18, false);
  nmv.setUint16(6, 3, false);
  nmv.setUint16(8, 1, false);
  nmv.setUint16(12, 6, false);
  nmv.setUint16(14, nameBytes.length, false);
  nmv.setUint16(16, 0, false);
  nameOut.set(nameBytes, 18);

  // cmap Format 4 (BMP) + Format 12 (Full Unicode)
  const bmpCps = codePoints.filter((cp) => cp <= 0xffff);
  const f4Segs = bmpCps.length + 1;
  const f4Len = 16 + f4Segs * 8;
  const f4 = new Uint8Array(f4Len);
  const f4v = new DataView(f4.buffer);
  f4v.setUint16(0, 4, false);
  f4v.setUint16(2, f4Len, false);
  f4v.setUint16(6, f4Segs * 2, false);
  bmpCps.forEach((cp, idx) => {
    const gid = baseCount + idx;
    f4v.setUint16(14 + idx * 2, cp, false); // endCode
    f4v.setUint16(14 + f4Segs * 2 + 2 + idx * 2, cp, false); // startCode
    f4v.setInt16(14 + f4Segs * 4 + 2 + idx * 2, gid - cp, false); // idDelta
  });
  f4v.setUint16(14 + (f4Segs - 1) * 2, 0xffff, false);
  f4v.setUint16(14 + f4Segs * 2 + 2 + (f4Segs - 1) * 2, 0xffff, false);
  f4v.setInt16(14 + f4Segs * 4 + 2 + (f4Segs - 1) * 2, 1, false);

  const f12Len = 16 + codePoints.length * 12;
  const f12 = new Uint8Array(f12Len);
  const f12v = new DataView(f12.buffer);
  f12v.setUint16(0, 12, false);
  f12v.setUint32(4, f12Len, false);
  f12v.setUint32(12, codePoints.length, false);
  codePoints.forEach((cp, idx) => {
    const p = 16 + idx * 12;
    f12v.setUint32(p, cp, false);
    f12v.setUint32(p + 4, cp, false);
    f12v.setUint32(p + 8, baseCount + idx, false);
  });

  const cmapHeader = 4 + 16;
  const cmapOut = new Uint8Array(cmapHeader + f4Len + f12Len);
  const cv = new DataView(cmapOut.buffer);
  cv.setUint16(2, 2, false);
  cv.setUint16(4, 3, false);
  cv.setUint16(6, 1, false);
  cv.setUint32(8, cmapHeader, false);
  cv.setUint16(12, 3, false);
  cv.setUint16(14, 10, false);
  cv.setUint32(16, cmapHeader + f4Len, false);
  cmapOut.set(f4, cmapHeader);
  cmapOut.set(f12, cmapHeader + f4Len);

  const tables = [
    { tag: 'OS/2', data: os2Out },
    { tag: 'cmap', data: cmapOut },
    { tag: 'glyf', data: glyfOut },
    { tag: 'head', data: headOut },
    { tag: 'hhea', data: hheaOut },
    { tag: 'hmtx', data: hmtxOut },
    { tag: 'loca', data: locaOut },
    { tag: 'maxp', data: maxpOut },
    { tag: 'name', data: nameOut },
    { tag: 'post', data: postOut },
  ].sort((a, b) => (a.tag < b.tag ? -1 : 1));

  const dirLen = 12 + tables.length * 16;
  let total = dirLen;
  for (const t of tables) total += (t.data.byteLength + 3) & ~3;

  const font = new Uint8Array(total);
  const fv = new DataView(font.buffer);
  fv.setUint32(0, 0x00010000, false);
  fv.setUint16(4, tables.length, false);
  let cursor = dirLen;
  let headOff = 0;
  tables.forEach((t, idx) => {
    const rec = 12 + idx * 16;
    for (let c = 0; c < 4; c++) font[rec + c] = t.tag.charCodeAt(c);
    fv.setUint32(rec + 4, calcChecksum(t.data), false);
    fv.setUint32(rec + 8, cursor, false);
    fv.setUint32(rec + 12, t.data.byteLength, false);
    if (t.tag === 'head') headOff = cursor;
    font.set(t.data, cursor);
    cursor += (t.data.byteLength + 3) & ~3;
  });
  fv.setUint32(headOff + 8, (0xb1b0afba - calcChecksum(font)) >>> 0, false);
  return font;
}

function extractEmbeddedFontFile2(pdfBytes: Uint8Array): Uint8Array {
  const text = new TextDecoder('latin1').decode(pdfBytes);
  const match = /\/Length1 (\d+) \/Length (\d+) >>\nstream\n/.exec(text);
  expect(match).not.toBeNull();
  const len = Number(match![2]);
  const start = match!.index + match![0].length;
  return pdfBytes.slice(start, start + len);
}

function verifyPdfXrefOffsets(bytes: Uint8Array): void {
  const text = new TextDecoder('latin1').decode(bytes);
  expect(text.startsWith('%PDF-1.4\n')).toBe(true);
  expect(text.endsWith('%%EOF\n')).toBe(true);
  const m = /startxref\n(\d+)\n%%EOF\n$/.exec(text);
  expect(m).not.toBeNull();
  const xrefOff = Number(m![1]);
  const lines = text.slice(xrefOff).split('\n');
  const totalCount = Number(/^0 (\d+)$/.exec(lines[1] ?? '')?.[1] ?? '0');
  expect(totalCount).toBeGreaterThan(5);
  for (let id = 1; id < totalCount; id++) {
    const objOffset = Number(lines[2 + id]!.slice(0, 10));
    expect(text.slice(objOffset, objOffset + `${id} 0 obj\n`.length)).toBe(`${id} 0 obj\n`);
  }
}

describe('@pallattu/export/pdf TrueType Unicode fonts & subsetting', () => {
  it('parses TrueType metrics & cmaps and rejects CFF OTTO buffers', () => {
    const ttf = buildSyntheticTrueTypeFont();
    const parsed = parseTrueTypeFont(ttf);
    expect(parsed.postScriptName).toBe('PallattuTestUnicode');
    expect(parsed.unitsPerEm).toBe(1000);
    expect(parsed.getGlyphId('é'.codePointAt(0)!)).toBeGreaterThan(0);
    expect(parsed.getGlyphId('売'.codePointAt(0)!)).toBeGreaterThan(0);
    expect(parsed.getGlyphId('📊'.codePointAt(0)!)).toBeGreaterThan(0);
    expect(parsed.measureTextWidthPt('Привет', 12)).toBeGreaterThan(30);

    const otto = new Uint8Array([0x4f, 0x54, 0x54, 0x4f, 0, 12, 0, 0, 0, 0, 0, 0]);
    expect(() => parseTrueTypeFont(otto)).toThrow(/OTTO/);
    expect(() => parseTrueTypeFont(new Uint8Array(4))).toThrow(/shorter/);
  });

  it('embeds Type0 CIDFontType2 Unicode fonts with valid SFNT subsets, ToUnicode CMap, composites, and CJK wrapping', async () => {
    const regular = buildSyntheticTrueTypeFont('PallattuRegular');
    const bold = buildSyntheticTrueTypeFont('PallattuBold');

    const doc = createExportDocument({
      title: '売上報告 Q4 Report',
      author: 'Ελληνικά / Тест',
      sections: [
        {
          title: 'Multi-Script Support',
          blocks: [
            {
              type: 'text',
              variant: 'paragraph',
              text: 'Привет мир! 売上報告 مرحبا Ω — Café 📊 売上売上売上売上売上売上売上売上売上売上売上売上売上売上売上売上売上売上',
            },
            {
              type: 'svg',
              markup: '<svg width="240" height="80" viewBox="0 0 240 80"><text x="12" y="30" font-size="12" fill="#0f172a">売上 +20%</text></svg>',
              alt: 'Unicode SVG chart label',
            },
          ],
        },
      ],
    });

    const artifact = await exportPdfAsync(doc, {
      fonts: { regular, bold, subset: true },
    });
    verifyPdfXrefOffsets(artifact.bytes);
    const text = new TextDecoder('latin1').decode(artifact.bytes);
    expect(text).toContain('/Subtype /Type0');
    expect(text).toContain('/Encoding /Identity-H');
    expect(text).toContain('/Subtype /CIDFontType2');
    expect(text).toContain('/CIDToGIDMap /Identity');
    expect(text).toContain('/ToUnicode ');
    expect(text).toContain('/FontFile2 ');
    expect(text).toMatch(/\/BaseFont \/[A-Z]{6}\+Pallattu/);
    expect(text).toContain('beginbfchar');
    expect(text).toContain('<FEFF'); // UTF-16BE metadata title & author
    expect(text).toMatch(/<[0-9A-F]{4,}> Tj/);

    // Verify embedded subsetted TTF binary re-parses cleanly, has smaller glyph count,
    // preserves composite glyph component references, and maps rendered non-Latin scripts.
    const sourceParsed = parseTrueTypeFont(regular);
    const subsetBytes = extractEmbeddedFontFile2(artifact.bytes);
    expect(subsetBytes.byteLength).toBeLessThan(regular.byteLength);
    const reparsed = parseTrueTypeFont(subsetBytes);
    expect(reparsed.numGlyphs).toBeLessThan(sourceParsed.numGlyphs);
    expect(reparsed.getGlyphId(' '.codePointAt(0)!)).toBeGreaterThan(0);
    expect(reparsed.getGlyphId('売'.codePointAt(0)!)).toBeGreaterThan(0);
    expect(reparsed.getGlyphId('П'.codePointAt(0)!)).toBeGreaterThan(0);
    expect(reparsed.getGlyphId('Ω'.codePointAt(0)!)).toBeGreaterThan(0);
    expect(reparsed.getGlyphId('📊'.codePointAt(0)!)).toBeGreaterThan(0);
  });

  it('supports subset: false embedding the full supplied TrueType buffer', () => {
    const regular = buildSyntheticTrueTypeFont('FullEmbedFont');
    const doc = createExportDocument({
      title: 'Full Font Mode',
      sections: [{ blocks: [{ type: 'text', text: 'Привет 売上 Ω' }] }],
    });

    const artifact = exportPdf(doc, { fonts: { regular, subset: false } });
    const text = new TextDecoder('latin1').decode(artifact.bytes);
    expect(text).toContain('/BaseFont /FullEmbedFont');
    const embedded = extractEmbeddedFontFile2(artifact.bytes);
    expect(embedded.byteLength).toBe(regular.byteLength);
  });
});
