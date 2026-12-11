export interface TtfTableRecord {
  tag: string;
  checkSum: number;
  offset: number;
  length: number;
}

export interface CmapRange {
  startCode: number;
  endCode: number;
  kind: 'delta' | 'indexed' | 'sequential';
  idDelta: number;
  startGlyphId: number;
  glyphIds?: Uint16Array;
}

export interface ParsedTrueTypeFont {
  bytes: Uint8Array;
  sfntVersion: number;
  tables: Map<string, TtfTableRecord>;
  postScriptName: string;
  unitsPerEm: number;
  bbox: [number, number, number, number];
  indexToLocFormat: number;
  ascent: number;
  descent: number;
  capHeight: number;
  italicAngle: number;
  numHMetrics: number;
  numGlyphs: number;
  advanceWidths: Uint16Array;
  leftSideBearings: Int16Array;
  glyphOffsets: Uint32Array;
  glyfOffset: number;
  glyfLength: number;
  cmapRanges: CmapRange[];
  getGlyphId(codePoint: number): number;
  getAdvanceWidth1000(gid: number): number;
  measureTextWidthPt(text: string, fontSizePt: number): number;
}

function readTag(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!);
}

function decodeUtf16Be(view: DataView, offset: number, byteLen: number): string {
  let out = '';
  for (let i = 0; i + 1 < byteLen; i += 2) {
    out += String.fromCharCode(view.getUint16(offset + i, false));
  }
  return out;
}

function decodeLatin1(bytes: Uint8Array, offset: number, byteLen: number): string {
  let out = '';
  for (let i = 0; i < byteLen; i++) {
    out += String.fromCharCode(bytes[offset + i]!);
  }
  return out;
}

function sanitizePostScriptName(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 60) : 'CustomTrueTypeFont';
}

function parseNameTable(
  bytes: Uint8Array,
  view: DataView,
  rec: TtfTableRecord | undefined,
  fallback?: string
): string {
  if (!rec || rec.length < 6) return sanitizePostScriptName(fallback ?? 'CustomTrueTypeFont');
  const count = view.getUint16(rec.offset + 2, false);
  const storageOffset = rec.offset + view.getUint16(rec.offset + 4, false);
  let best: { score: number; value: string } | null = null;

  for (let i = 0; i < count; i++) {
    const entryOff = rec.offset + 6 + i * 12;
    if (entryOff + 12 > rec.offset + rec.length) break;
    const platformId = view.getUint16(entryOff, false);
    const nameId = view.getUint16(entryOff + 6, false);
    const len = view.getUint16(entryOff + 8, false);
    const strOff = storageOffset + view.getUint16(entryOff + 10, false);
    if (nameId !== 6 || len === 0 || strOff + len > rec.offset + rec.length) continue;

    const value =
      platformId === 3 || platformId === 0
        ? decodeUtf16Be(view, strOff, len)
        : decodeLatin1(bytes, strOff, len);
    const score = platformId === 3 ? 3 : platformId === 0 ? 2 : 1;
    if (!best || score > best.score) {
      best = { score, value };
    }
  }
  return sanitizePostScriptName(best?.value ?? fallback ?? 'CustomTrueTypeFont');
}

function parseCmapSubtable4(view: DataView, subOff: number, maxEnd: number): CmapRange[] {
  if (subOff + 16 > maxEnd) return [];
  const segCountX2 = view.getUint16(subOff + 6, false);
  const segCount = segCountX2 >> 1;
  const endCodesOff = subOff + 14;
  const startCodesOff = endCodesOff + segCountX2 + 2;
  const idDeltaOff = startCodesOff + segCountX2;
  const idRangeOffsetOff = idDeltaOff + segCountX2;
  if (idRangeOffsetOff + segCountX2 > maxEnd) return [];

  const ranges: CmapRange[] = [];
  for (let i = 0; i < segCount; i++) {
    const startCode = view.getUint16(startCodesOff + i * 2, false);
    const endCode = view.getUint16(endCodesOff + i * 2, false);
    if (startCode === 0xffff && endCode === 0xffff) break;
    const idDelta = view.getInt16(idDeltaOff + i * 2, false);
    const roPos = idRangeOffsetOff + i * 2;
    const idRangeOffset = view.getUint16(roPos, false);

    if (idRangeOffset === 0) {
      ranges.push({ startCode, endCode, kind: 'delta', idDelta, startGlyphId: 0 });
    } else {
      const count = endCode - startCode + 1;
      const glyphIds = new Uint16Array(count);
      for (let c = 0; c < count; c++) {
        const gidPos = idRangeOffset + 2 * c + roPos;
        if (gidPos + 2 <= maxEnd) {
          const rawGid = view.getUint16(gidPos, false);
          glyphIds[c] = rawGid === 0 ? 0 : (rawGid + idDelta) & 0xffff;
        }
      }
      ranges.push({ startCode, endCode, kind: 'indexed', idDelta: 0, startGlyphId: 0, glyphIds });
    }
  }
  return ranges;
}

function parseCmapSubtable12(view: DataView, subOff: number, maxEnd: number): CmapRange[] {
  if (subOff + 16 > maxEnd) return [];
  const numGroups = view.getUint32(subOff + 12, false);
  const ranges: CmapRange[] = [];
  for (let i = 0; i < numGroups; i++) {
    const gOff = subOff + 16 + i * 12;
    if (gOff + 12 > maxEnd) break;
    const startCode = view.getUint32(gOff, false);
    const endCode = view.getUint32(gOff + 4, false);
    const startGlyphId = view.getUint32(gOff + 8, false);
    ranges.push({ startCode, endCode, kind: 'sequential', idDelta: 0, startGlyphId });
  }
  return ranges;
}

function parseCmapRanges(view: DataView, rec: TtfTableRecord): CmapRange[] {
  if (rec.length < 4) return [];
  const numSubtables = view.getUint16(rec.offset + 2, false);
  const maxEnd = rec.offset + rec.length;
  let bestScore = -1;
  let bestRanges: CmapRange[] = [];

  for (let i = 0; i < numSubtables; i++) {
    const recOff = rec.offset + 4 + i * 8;
    if (recOff + 8 > maxEnd) break;
    const platformId = view.getUint16(recOff, false);
    const encodingId = view.getUint16(recOff + 2, false);
    const subOff = rec.offset + view.getUint32(recOff + 4, false);
    if (subOff + 4 > maxEnd) continue;

    const format = view.getUint16(subOff, false);
    let score = -1;
    if (format === 12) score = platformId === 3 && encodingId === 10 ? 100 : 90;
    else if (format === 4) score = platformId === 3 && encodingId === 1 ? 80 : platformId === 0 ? 70 : 60;
    if (score <= bestScore) continue;

    const parsed = format === 12 ? parseCmapSubtable12(view, subOff, maxEnd) : parseCmapSubtable4(view, subOff, maxEnd);
    if (parsed.length > 0) {
      bestScore = score;
      bestRanges = parsed;
    }
  }
  return bestRanges;
}

function lookupGlyphId(ranges: CmapRange[], codePoint: number): number {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const r = ranges[mid]!;
    if (codePoint < r.startCode) hi = mid - 1;
    else if (codePoint > r.endCode) lo = mid + 1;
    else {
      if (r.kind === 'delta') return (codePoint + r.idDelta) & 0xffff;
      if (r.kind === 'sequential') return r.startGlyphId + (codePoint - r.startCode);
      return r.glyphIds?.[codePoint - r.startCode] ?? 0;
    }
  }
  return 0;
}

export function extractCompositeComponentGids(font: ParsedTrueTypeFont, gid: number): number[] {
  if (gid < 0 || gid >= font.numGlyphs) return [];
  const gStart = font.glyphOffsets[gid]!;
  const gEnd = font.glyphOffsets[gid + 1]!;
  if (gEnd - gStart < 10) return [];
  const absStart = font.glyfOffset + gStart;
  if (absStart + 10 > font.glyfOffset + font.glyfLength) return [];

  const view = new DataView(font.bytes.buffer, font.bytes.byteOffset, font.bytes.byteLength);
  const numberOfContours = view.getInt16(absStart, false);
  if (numberOfContours >= 0) return [];

  const result: number[] = [];
  let pos = absStart + 10;
  const end = font.glyfOffset + gEnd;
  while (pos + 4 <= end) {
    const flags = view.getUint16(pos, false);
    const compGid = view.getUint16(pos + 2, false);
    result.push(compGid);
    pos += 4;
    pos += (flags & 0x0001) !== 0 ? 4 : 2;
    if ((flags & 0x0008) !== 0) pos += 2;
    else if ((flags & 0x0040) !== 0) pos += 4;
    else if ((flags & 0x0080) !== 0) pos += 8;
    if ((flags & 0x0020) === 0) break;
  }
  return result;
}

export function parseTrueTypeFont(bytes: Uint8Array, nameOverride?: string): ParsedTrueTypeFont {
  if (bytes.byteLength < 12) {
    throw new Error('Invalid TrueType font: input buffer is shorter than SFNT header.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sfntVersion = view.getUint32(0, false);
  if (sfntVersion === 0x4f54544f) {
    throw new Error('OpenType CFF (OTTO) fonts are not supported; supply a TrueType (.ttf) font with glyf outlines.');
  }
  if (sfntVersion !== 0x00010000 && sfntVersion !== 0x74727565) {
    throw new Error(`Unsupported font SFNT signature: 0x${sfntVersion.toString(16)}.`);
  }

  const numTables = view.getUint16(4, false);
  if (12 + numTables * 16 > bytes.byteLength) {
    throw new Error('Invalid TrueType font: truncated table directory.');
  }

  const tables = new Map<string, TtfTableRecord>();
  for (let i = 0; i < numTables; i++) {
    const pos = 12 + i * 16;
    const tag = readTag(bytes, pos);
    const checkSum = view.getUint32(pos + 4, false);
    const offset = view.getUint32(pos + 8, false);
    const length = view.getUint32(pos + 12, false);
    if (offset + length > bytes.byteLength) {
      throw new Error(`Invalid TrueType font: table "${tag}" extends beyond buffer length.`);
    }
    tables.set(tag, { tag, checkSum, offset, length });
  }

  const requireTable = (tag: string, minLen: number): TtfTableRecord => {
    const rec = tables.get(tag);
    if (!rec || rec.length < minLen) {
      throw new Error(`Invalid TrueType font: missing or truncated "${tag}" table.`);
    }
    return rec;
  };

  const head = requireTable('head', 54);
  const hhea = requireTable('hhea', 36);
  const maxp = requireTable('maxp', 6);
  const hmtx = requireTable('hmtx', 4);
  const cmap = requireTable('cmap', 4);
  const loca = requireTable('loca', 4);
  const glyf = requireTable('glyf', 0);

  const unitsPerEm = view.getUint16(head.offset + 18, false) || 1000;
  const bbox: [number, number, number, number] = [
    view.getInt16(head.offset + 36, false),
    view.getInt16(head.offset + 38, false),
    view.getInt16(head.offset + 40, false),
    view.getInt16(head.offset + 42, false),
  ];
  const indexToLocFormat = view.getInt16(head.offset + 50, false);

  const ascent = view.getInt16(hhea.offset + 4, false);
  const descent = view.getInt16(hhea.offset + 6, false);
  const numHMetrics = Math.max(1, view.getUint16(hhea.offset + 34, false));
  const numGlyphs = Math.max(1, view.getUint16(maxp.offset + 4, false));

  const os2 = tables.get('OS/2');
  const os2CapHeight = os2 && os2.length >= 90 ? view.getInt16(os2.offset + 88, false) : 0;
  const capHeight = os2CapHeight > 0 ? os2CapHeight : Math.round(ascent * 0.72);

  const post = tables.get('post');
  const italicAngle = post && post.length >= 8 ? view.getInt32(post.offset + 4, false) / 65536 : 0;

  const advanceWidths = new Uint16Array(numGlyphs);
  const leftSideBearings = new Int16Array(numGlyphs);
  const lastMetricAw =
    hmtx.length >= numHMetrics * 4 ? view.getUint16(hmtx.offset + (numHMetrics - 1) * 4, false) : unitsPerEm;
  for (let g = 0; g < numGlyphs; g++) {
    if (g < numHMetrics && hmtx.offset + (g + 1) * 4 <= hmtx.offset + hmtx.length) {
      advanceWidths[g] = view.getUint16(hmtx.offset + g * 4, false);
      leftSideBearings[g] = view.getInt16(hmtx.offset + g * 4 + 2, false);
    } else {
      advanceWidths[g] = lastMetricAw;
      const lsbOff = hmtx.offset + numHMetrics * 4 + (g - numHMetrics) * 2;
      if (lsbOff + 2 <= hmtx.offset + hmtx.length) {
        leftSideBearings[g] = view.getInt16(lsbOff, false);
      }
    }
  }

  const glyphOffsets = new Uint32Array(numGlyphs + 1);
  for (let g = 0; g <= numGlyphs; g++) {
    if (indexToLocFormat === 0) {
      const pos = loca.offset + g * 2;
      glyphOffsets[g] = pos + 2 <= loca.offset + loca.length ? view.getUint16(pos, false) * 2 : glyf.length;
    } else {
      const pos = loca.offset + g * 4;
      glyphOffsets[g] = pos + 4 <= loca.offset + loca.length ? view.getUint32(pos, false) : glyf.length;
    }
  }

  const cmapRanges = parseCmapRanges(view, cmap);
  const postScriptName = parseNameTable(bytes, view, tables.get('name'), nameOverride);
  const scale = 1000 / unitsPerEm;
  const getGlyphId = (codePoint: number): number => lookupGlyphId(cmapRanges, codePoint);
  const getAdvanceWidth1000 = (gid: number): number => {
    const safeGid = gid >= 0 && gid < numGlyphs ? gid : 0;
    return Math.round((advanceWidths[safeGid] ?? 0) * scale);
  };
  const measureTextWidthPt = (text: string, fontSizePt: number): number => {
    let total1000 = 0;
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0x20;
      total1000 += getAdvanceWidth1000(getGlyphId(cp));
    }
    return (total1000 * fontSizePt) / 1000;
  };

  return {
    bytes,
    sfntVersion,
    tables,
    postScriptName,
    unitsPerEm,
    bbox,
    indexToLocFormat,
    ascent,
    descent,
    capHeight,
    italicAngle,
    numHMetrics,
    numGlyphs,
    advanceWidths,
    leftSideBearings,
    glyphOffsets,
    glyfOffset: glyf.offset,
    glyfLength: glyf.length,
    cmapRanges,
    getGlyphId,
    getAdvanceWidth1000,
    measureTextWidthPt,
  };
}
