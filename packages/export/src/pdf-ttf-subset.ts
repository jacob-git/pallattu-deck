import { PdfDocumentWriter, asciiBytes, escapePdfString, measureTextWidthPt } from './pdf-core.js';
import {
  extractCompositeComponentGids,
  parseTrueTypeFont,
  type ParsedTrueTypeFont,
} from './pdf-ttf-parse.js';
import type { PdfFontOptions, PdfTrueTypeFontInput } from './types.js';

export type PdfFontKey = 'F1' | 'F2' | 'F3';

function tableChecksum(bytes: Uint8Array): number {
  let sum = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fullWords = Math.floor(bytes.byteLength / 4);
  for (let i = 0; i < fullWords; i++) {
    sum = (sum + view.getUint32(i * 4, false)) >>> 0;
  }
  const rem = bytes.byteLength & 3;
  if (rem > 0) {
    let last = 0;
    const base = fullWords * 4;
    for (let j = 0; j < rem; j++) {
      last |= (bytes[base + j] ?? 0) << (24 - j * 8);
    }
    sum = (sum + (last >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

function buildSubsetCmap(entries: Array<[number, number]>): Uint8Array {
  const sorted = [...entries].sort((a, b) => a[0] - b[0]);
  const bmpEntries = sorted.filter(([cp]) => cp <= 0xffff);
  const bmpGroups: Array<{ start: number; end: number; delta: number }> = [];
  for (const [cp, gid] of bmpEntries) {
    const prev = bmpGroups[bmpGroups.length - 1];
    if (prev && cp === prev.end + 1 && gid === ((cp + prev.delta) & 0xffff)) {
      prev.end = cp;
    } else {
      bmpGroups.push({ start: cp, end: cp, delta: (gid - cp) & 0xffff });
    }
  }
  bmpGroups.push({ start: 0xffff, end: 0xffff, delta: 1 });

  const segCount = bmpGroups.length;
  const f4Len = 16 + segCount * 8;
  const f4 = new Uint8Array(f4Len);
  const v4 = new DataView(f4.buffer);
  v4.setUint16(0, 4, false);
  v4.setUint16(2, f4Len, false);
  v4.setUint16(4, 0, false);
  v4.setUint16(6, segCount * 2, false);
  const searchRange = 2 * Math.pow(2, Math.floor(Math.log2(segCount)));
  v4.setUint16(8, searchRange, false);
  v4.setUint16(10, Math.floor(Math.log2(segCount)), false);
  v4.setUint16(12, segCount * 2 - searchRange, false);

  const endOff = 14;
  const startOff = endOff + segCount * 2 + 2;
  const deltaOff = startOff + segCount * 2;
  const rangeOff = deltaOff + segCount * 2;
  bmpGroups.forEach((g, idx) => {
    v4.setUint16(endOff + idx * 2, g.end, false);
    v4.setUint16(startOff + idx * 2, g.start, false);
    v4.setInt16(deltaOff + idx * 2, (g.delta << 16) >> 16, false);
    v4.setUint16(rangeOff + idx * 2, 0, false);
  });

  const nonBmpGroups: Array<{ start: number; end: number; startGid: number }> = [];
  for (const [cp, gid] of sorted) {
    const prev = nonBmpGroups[nonBmpGroups.length - 1];
    if (prev && cp === prev.end + 1 && gid === prev.startGid + (cp - prev.start)) {
      prev.end = cp;
    } else {
      nonBmpGroups.push({ start: cp, end: cp, startGid: gid });
    }
  }

  const f12Len = 16 + nonBmpGroups.length * 12;
  const f12 = new Uint8Array(f12Len);
  const v12 = new DataView(f12.buffer);
  v12.setUint16(0, 12, false);
  v12.setUint32(4, f12Len, false);
  v12.setUint32(12, nonBmpGroups.length, false);
  nonBmpGroups.forEach((g, idx) => {
    const p = 16 + idx * 12;
    v12.setUint32(p, g.start, false);
    v12.setUint32(p + 4, g.end, false);
    v12.setUint32(p + 8, g.startGid, false);
  });

  const subtableCount = 2;
  const headerLen = 4 + subtableCount * 8;
  const total = headerLen + f4Len + f12Len;
  const out = new Uint8Array(total);
  const ov = new DataView(out.buffer);
  ov.setUint16(0, 0, false);
  ov.setUint16(2, subtableCount, false);
  ov.setUint16(4, 3, false);
  ov.setUint16(6, 1, false);
  ov.setUint32(8, headerLen, false);
  ov.setUint16(12, 3, false);
  ov.setUint16(14, 10, false);
  ov.setUint32(16, headerLen + f4Len, false);
  out.set(f4, headerLen);
  out.set(f12, headerLen + f4Len);
  return out;
}

function rewriteCompositeGids(glyphBytes: Uint8Array, oldToNewGid: Map<number, number>): Uint8Array {
  if (glyphBytes.byteLength < 10) return glyphBytes;
  const view = new DataView(glyphBytes.buffer, glyphBytes.byteOffset, glyphBytes.byteLength);
  if (view.getInt16(0, false) >= 0) return glyphBytes;

  const copy = new Uint8Array(glyphBytes);
  const cv = new DataView(copy.buffer);
  let pos = 10;
  while (pos + 4 <= copy.byteLength) {
    const flags = cv.getUint16(pos, false);
    const oldComp = cv.getUint16(pos + 2, false);
    const nextGid = oldToNewGid.get(oldComp) ?? 0;
    cv.setUint16(pos + 2, nextGid, false);
    pos += 4;
    pos += (flags & 0x0001) !== 0 ? 4 : 2;
    if ((flags & 0x0008) !== 0) pos += 2;
    else if ((flags & 0x0040) !== 0) pos += 4;
    else if ((flags & 0x0080) !== 0) pos += 8;
    if ((flags & 0x0020) === 0) break;
  }
  return copy;
}

export function subsetTrueTypeFont(
  font: ParsedTrueTypeFont,
  oldToNewGid: Map<number, number>,
  newToOldGid: number[],
  usedCodePoints: Map<number, number>
): Uint8Array {
  const numGlyphs = newToOldGid.length;
  const glyphChunks: Uint8Array[] = [];
  const locaOut = new Uint8Array((numGlyphs + 1) * 4);
  const locaView = new DataView(locaOut.buffer);
  let glyfPos = 0;

  for (let newGid = 0; newGid < numGlyphs; newGid++) {
    locaView.setUint32(newGid * 4, glyfPos, false);
    const oldGid = newToOldGid[newGid]!;
    const gStart = font.glyphOffsets[oldGid]!;
    const gEnd = font.glyphOffsets[oldGid + 1]!;
    if (gEnd > gStart && gEnd <= font.glyfLength) {
      const rawGlyph = font.bytes.subarray(font.glyfOffset + gStart, font.glyfOffset + gEnd);
      const rewritten = rewriteCompositeGids(rawGlyph, oldToNewGid);
      const paddedLen = (rewritten.byteLength + 3) & ~3;
      const chunk = new Uint8Array(paddedLen);
      chunk.set(rewritten);
      glyphChunks.push(chunk);
      glyfPos += paddedLen;
    }
  }
  locaView.setUint32(numGlyphs * 4, glyfPos, false);

  const glyfOut = new Uint8Array(glyfPos);
  let gWrite = 0;
  for (const chunk of glyphChunks) {
    glyfOut.set(chunk, gWrite);
    gWrite += chunk.byteLength;
  }

  const headRec = font.tables.get('head')!;
  const headOut = new Uint8Array(font.bytes.subarray(headRec.offset, headRec.offset + headRec.length));
  const headView = new DataView(headOut.buffer);
  headView.setUint32(8, 0, false); // checkSumAdjustment zeroed before whole-font checksum
  headView.setInt16(50, 1, false); // long loca format

  const hheaRec = font.tables.get('hhea')!;
  const hheaOut = new Uint8Array(font.bytes.subarray(hheaRec.offset, hheaRec.offset + hheaRec.length));
  new DataView(hheaOut.buffer).setUint16(34, numGlyphs, false);

  const maxpRec = font.tables.get('maxp')!;
  const maxpOut = new Uint8Array(font.bytes.subarray(maxpRec.offset, maxpRec.offset + Math.max(6, maxpRec.length)));
  new DataView(maxpOut.buffer).setUint16(4, numGlyphs, false);

  const hmtxOut = new Uint8Array(numGlyphs * 4);
  const hmtxView = new DataView(hmtxOut.buffer);
  for (let newGid = 0; newGid < numGlyphs; newGid++) {
    const oldGid = newToOldGid[newGid]!;
    hmtxView.setUint16(newGid * 4, font.advanceWidths[oldGid] ?? 0, false);
    hmtxView.setInt16(newGid * 4 + 2, font.leftSideBearings[oldGid] ?? 0, false);
  }

  const cmapEntries: Array<[number, number]> = [];
  for (const [newGid, cp] of usedCodePoints.entries()) {
    if (newGid > 0) cmapEntries.push([cp, newGid]);
  }
  const cmapOut = buildSubsetCmap(cmapEntries);

  const postOut = new Uint8Array(32);
  new DataView(postOut.buffer).setUint32(0, 0x00030000, false);

  const rawTables: Array<{ tag: string; data: Uint8Array }> = [
    { tag: 'cmap', data: cmapOut },
    { tag: 'glyf', data: glyfOut },
    { tag: 'head', data: headOut },
    { tag: 'hhea', data: hheaOut },
    { tag: 'hmtx', data: hmtxOut },
    { tag: 'loca', data: locaOut },
    { tag: 'maxp', data: maxpOut },
    { tag: 'post', data: postOut },
  ];
  for (const optTag of ['OS/2', 'name', 'cvt ', 'fpgm', 'prep']) {
    const rec = font.tables.get(optTag);
    if (rec && rec.length > 0) {
      rawTables.push({
        tag: optTag,
        data: new Uint8Array(font.bytes.subarray(rec.offset, rec.offset + rec.length)),
      });
    }
  }
  rawTables.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

  const nTables = rawTables.length;
  const maxPower2 = Math.pow(2, Math.floor(Math.log2(nTables)));
  const searchRange = maxPower2 * 16;
  const entrySelector = Math.floor(Math.log2(nTables));
  const rangeShift = nTables * 16 - searchRange;

  const dirSize = 12 + nTables * 16;
  let totalSize = dirSize;
  for (const t of rawTables) {
    totalSize += (t.data.byteLength + 3) & ~3;
  }

  const out = new Uint8Array(totalSize);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, 0x00010000, false);
  ov.setUint16(4, nTables, false);
  ov.setUint16(6, searchRange, false);
  ov.setUint16(8, entrySelector, false);
  ov.setUint16(10, rangeShift, false);

  let dataCursor = dirSize;
  let headTableOffset = 0;
  rawTables.forEach((t, idx) => {
    const recPos = 12 + idx * 16;
    for (let c = 0; c < 4; c++) {
      out[recPos + c] = t.tag.charCodeAt(c);
    }
    ov.setUint32(recPos + 4, tableChecksum(t.data), false);
    ov.setUint32(recPos + 8, dataCursor, false);
    ov.setUint32(recPos + 12, t.data.byteLength, false);
    if (t.tag === 'head') headTableOffset = dataCursor;
    out.set(t.data, dataCursor);
    dataCursor += (t.data.byteLength + 3) & ~3;
  });

  const wholeChecksum = tableChecksum(out);
  ov.setUint32(headTableOffset + 8, (0xb1b0afba - wholeChecksum) >>> 0, false);
  return out;
}

function buildToUnicodeCmap(gidToCodePoint: Array<[number, number]>): string {
  const header = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
  ];
  const chunks: string[] = [...header];
  for (let i = 0; i < gidToCodePoint.length; i += 100) {
    const slice = gidToCodePoint.slice(i, i + 100);
    chunks.push(`${slice.length} beginbfchar`);
    for (const [gid, cp] of slice) {
      const hexGid = gid.toString(16).toUpperCase().padStart(4, '0');
      const utf16 = String.fromCodePoint(cp);
      let hexUni = '';
      for (let k = 0; k < utf16.length; k++) {
        hexUni += utf16.charCodeAt(k).toString(16).toUpperCase().padStart(4, '0');
      }
      chunks.push(`<${hexGid}> <${hexUni}>`);
    }
    chunks.push('endbfchar');
  }
  chunks.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
  return chunks.join('\n');
}

function computeSubsetTag(gids: number[]): string {
  let hash = 2166136261;
  for (const g of gids) {
    hash ^= g & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  let tag = '';
  for (let i = 0; i < 6; i++) {
    tag += String.fromCharCode(65 + ((hash >>> (i * 5)) % 26));
  }
  return tag;
}

function toFontInput(spec: PdfTrueTypeFontInput | Uint8Array): { bytes: Uint8Array; name?: string } {
  return spec instanceof Uint8Array ? { bytes: spec } : spec;
}

interface TrueTypeSlot {
  font: ParsedTrueTypeFont;
  subset: boolean;
  oldToNewGid: Map<number, number>;
  newToOldGid: number[];
  gidToCodePoint: Map<number, number>;
}

export class PdfFontSession {
  private readonly slots: Record<PdfFontKey, TrueTypeSlot> | null = null;
  private readonly slotObjectIds = new Map<TrueTypeSlot, number>();

  constructor(fonts?: PdfFontOptions) {
    if (!fonts) return;
    const regInput = toFontInput(fonts.regular);
    const regularFont = parseTrueTypeFont(regInput.bytes, regInput.name);
    const subset = fonts.subset !== false;

    const makeSlot = (font: ParsedTrueTypeFont): TrueTypeSlot => ({
      font,
      subset,
      oldToNewGid: new Map([[0, 0]]),
      newToOldGid: [0],
      gidToCodePoint: new Map(),
    });

    const regSlot = makeSlot(regularFont);
    const boldSlot = fonts.bold
      ? makeSlot(parseTrueTypeFont(toFontInput(fonts.bold).bytes, toFontInput(fonts.bold).name))
      : regSlot;
    const italicSlot = fonts.italic
      ? makeSlot(parseTrueTypeFont(toFontInput(fonts.italic).bytes, toFontInput(fonts.italic).name))
      : regSlot;

    this.slots = { F1: regSlot, F2: boldSlot, F3: italicSlot };
  }

  hasCustomFonts(): boolean {
    return this.slots !== null;
  }

  measureWidth(text: string, sizePt: number, key: PdfFontKey): number {
    if (!this.slots) {
      return measureTextWidthPt(text, sizePt, key === 'F2');
    }
    return this.slots[key].font.measureTextWidthPt(text, sizePt);
  }

  encodeTj(text: string, key: PdfFontKey): string {
    if (!this.slots) {
      return `(${escapePdfString(text)}) Tj`;
    }
    const slot = this.slots[key];
    let hex = '';
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0x20;
      const oldGid = slot.font.getGlyphId(cp);
      let outGid: number;
      if (slot.subset) {
        const existing = slot.oldToNewGid.get(oldGid);
        if (existing !== undefined) {
          outGid = existing;
        } else {
          outGid = slot.newToOldGid.length;
          slot.newToOldGid.push(oldGid);
          slot.oldToNewGid.set(oldGid, outGid);
        }
      } else {
        outGid = oldGid;
      }
      if (!slot.gidToCodePoint.has(outGid)) {
        slot.gidToCodePoint.set(outGid, cp);
      }
      hex += outGid.toString(16).toUpperCase().padStart(4, '0');
    }
    return `<${hex}> Tj`;
  }

  resolveFontObjectIds(writer: PdfDocumentWriter): Record<PdfFontKey, number> {
    if (!this.slots) {
      const f1Id = writer.allocId();
      const f2Id = writer.allocId();
      const f3Id = writer.allocId();
      writer.addTextObject(f1Id, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      writer.addTextObject(f2Id, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      writer.addTextObject(f3Id, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
      return { F1: f1Id, F2: f2Id, F3: f3Id };
    }

    const getOrWriteSlot = (slot: TrueTypeSlot): number => {
      const cached = this.slotObjectIds.get(slot);
      if (cached !== undefined) return cached;

      if (slot.subset) {
        for (let i = 0; i < slot.newToOldGid.length; i++) {
          const oldGid = slot.newToOldGid[i]!;
          for (const compOld of extractCompositeComponentGids(slot.font, oldGid)) {
            if (!slot.oldToNewGid.has(compOld)) {
              const compNew = slot.newToOldGid.length;
              slot.newToOldGid.push(compOld);
              slot.oldToNewGid.set(compOld, compNew);
            }
          }
        }
      }

      const fontBytes = slot.subset
        ? subsetTrueTypeFont(slot.font, slot.oldToNewGid, slot.newToOldGid, slot.gidToCodePoint)
        : slot.font.bytes;
      const baseFontName = slot.subset
        ? `${computeSubsetTag(slot.newToOldGid)}+${slot.font.postScriptName}`
        : slot.font.postScriptName;

      const type0Id = writer.allocId();
      const cidFontId = writer.allocId();
      const descriptorId = writer.allocId();
      const fontFile2Id = writer.allocId();
      const toUnicodeId = writer.allocId();

      writer.addStreamObject(fontFile2Id, `/Length1 ${fontBytes.byteLength}`, fontBytes);

      const scale = 1000 / slot.font.unitsPerEm;
      const s = (n: number): number => Math.round(n * scale);
      const bbox = `[${s(slot.font.bbox[0])} ${s(slot.font.bbox[1])} ${s(slot.font.bbox[2])} ${s(slot.font.bbox[3])}]`;
      const flags = 32 | (slot.font.italicAngle !== 0 ? 64 : 0);
      writer.addTextObject(
        descriptorId,
        `<< /Type /FontDescriptor /FontName /${baseFontName} /Flags ${flags} /FontBBox ${bbox} /ItalicAngle ${slot.font.italicAngle.toFixed(1)} /Ascent ${s(slot.font.ascent)} /Descent ${s(slot.font.descent)} /CapHeight ${s(slot.font.capHeight)} /StemV 80 /FontFile2 ${fontFile2Id} 0 R >>`
      );

      let wEntries: string;
      if (slot.subset) {
        const widths = slot.newToOldGid.map((oldGid) => slot.font.getAdvanceWidth1000(oldGid));
        wEntries = `[0 [${widths.join(' ')}]]`;
      } else {
        const usedGids = Array.from(new Set([0, ...slot.gidToCodePoint.keys()])).sort((a, b) => a - b);
        wEntries = `[${usedGids.map((gid) => `${gid} [${slot.font.getAdvanceWidth1000(gid)}]`).join(' ')}]`;
      }

      writer.addTextObject(
        cidFontId,
        `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${baseFontName} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptorId} 0 R /DW 1000 /W ${wEntries} /CIDToGIDMap /Identity >>`
      );

      const cmapPairs = Array.from(slot.gidToCodePoint.entries()).sort((a, b) => a[0] - b[0]);
      writer.addStreamObject(toUnicodeId, '', asciiBytes(buildToUnicodeCmap(cmapPairs)));

      writer.addTextObject(
        type0Id,
        `<< /Type /Font /Subtype /Type0 /BaseFont /${baseFontName} /Encoding /Identity-H /DescendantFonts [${cidFontId} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`
      );

      this.slotObjectIds.set(slot, type0Id);
      return type0Id;
    };

    return {
      F1: getOrWriteSlot(this.slots.F1),
      F2: getOrWriteSlot(this.slots.F2),
      F3: getOrWriteSlot(this.slots.F3),
    };
  }
}
