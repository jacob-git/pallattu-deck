const TEXT_ENCODER = new TextEncoder();

export function asciiBytes(text: string): Uint8Array {
  return TEXT_ENCODER.encode(text);
}

export function hexToPdfRgb(hex: string): string {
  const clean = hex.replace(/^#/, '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(3) : '0.000');
  return `${fmt(r)} ${fmt(g)} ${fmt(b)}`;
}

const WINANSI_MAP: Record<number, string> = {
  0x20ac: '\\200', // €
  0x2018: "'",
  0x2019: "'",
  0x201c: '"',
  0x201d: '"',
  0x2022: '\\225', // •
  0x2013: '\\226', // –
  0x2014: '-',
  0x2026: '...',
  0x00a0: ' ',
};

export function escapePdfString(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const mapped = WINANSI_MAP[code];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    if (code === 0x5c) {
      out += '\\\\';
    } else if (code === 0x28) {
      out += '\\(';
    } else if (code === 0x29) {
      out += '\\)';
    } else if (code >= 0x20 && code <= 0x7e) {
      out += text[i]!;
    } else if (code >= 0xa1 && code <= 0xff) {
      out += `\\${code.toString(8).padStart(3, '0')}`;
    } else if (code === 0x09) {
      out += ' ';
    } else if (code >= 0x20) {
      out += '?';
    }
  }
  return out;
}

export function encodePdfMetadataString(text: string): string {
  let needsUtf16 = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 0xff && WINANSI_MAP[code] === undefined) {
      needsUtf16 = true;
      break;
    }
  }
  if (!needsUtf16) {
    return `(${escapePdfString(text)})`;
  }
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) {
    hex += text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  }
  return `<${hex}>`;
}

export function measureTextWidthPt(text: string, fontSizePt: number, bold = false): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === ' ') units += 0.28;
    else if ('ijlI1.,:;\'"!|'.includes(ch)) units += 0.28;
    else if ('ftkr()[]{}'.includes(ch)) units += 0.34;
    else if ('mwMW@#%&'.includes(ch)) units += 0.82;
    else if (ch >= 'A' && ch <= 'Z') units += 0.68;
    else if (ch >= '0' && ch <= '9') units += 0.56;
    else units += 0.52;
  }
  return units * fontSizePt * (bold ? 1.06 : 1);
}

export function wrapPdfText(
  text: string,
  maxWidthPt: number,
  fontSizePt: number,
  bold = false,
  measureFn?: (chunk: string) => number
): string[] {
  const measure = measureFn ?? ((chunk: string) => measureTextWidthPt(chunk, fontSizePt, bold));
  const result: string[] = [];
  const paragraphs = text.split(/\r?\n/);

  const pushWrappedWord = (word: string): string => {
    let chunk = '';
    for (const ch of word) {
      const next = chunk + ch;
      if (measure(next) <= maxWidthPt || !chunk) {
        chunk = next;
      } else {
        result.push(chunk);
        chunk = ch;
      }
    }
    return chunk;
  };

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      result.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate) <= maxWidthPt) {
        current = candidate;
      } else {
        if (current) {
          result.push(current);
          current = '';
        }
        current = measure(word) <= maxWidthPt ? word : pushWrappedWord(word);
      }
    }
    if (current) result.push(current);
  }
  return result.length > 0 ? result : [''];
}

export type PdfImageData =
  | {
      kind: 'jpeg';
      width: number;
      height: number;
      colorSpace: 'DeviceRGB' | 'DeviceGray';
      bytes: Uint8Array;
    }
  | {
      kind: 'pngDirect';
      width: number;
      height: number;
      colors: 1 | 3;
      indexedPalette?: Uint8Array;
      idatBytes: Uint8Array;
    }
  | {
      kind: 'rawRgb';
      width: number;
      height: number;
      rgbBytes: Uint8Array;
      alphaBytes?: Uint8Array;
    };

interface ParsedPngChunks {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  interlace: number;
  palette?: Uint8Array;
  idatBytes: Uint8Array;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function parsePngChunks(bytes: Uint8Array): ParsedPngChunks | null {
  if (bytes.length < 33) return null;
  for (let i = 0; i < PNG_SIG.length; i++) {
    if (bytes[i] !== PNG_SIG[i]) return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  let palette: Uint8Array | undefined;
  const idatChunks: Uint8Array[] = [];

  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos, false);
    const type = String.fromCharCode(bytes[pos + 4]!, bytes[pos + 5]!, bytes[pos + 6]!, bytes[pos + 7]!);
    const dataStart = pos + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = bytes[dataStart + 8]!;
      colorType = bytes[dataStart + 9]!;
      interlace = bytes[dataStart + 12]!;
    } else if (type === 'PLTE' && length > 0 && length % 3 === 0) {
      palette = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT' && length > 0) {
      idatChunks.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    pos = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || idatChunks.length === 0) return null;
  const totalIdat = idatChunks.reduce((sum, c) => sum + c.length, 0);
  const idatBytes = new Uint8Array(totalIdat);
  let offset = 0;
  for (const c of idatChunks) {
    idatBytes.set(c, offset);
    offset += c.length;
  }
  return { width, height, bitDepth, colorType, interlace, palette, idatBytes };
}

function readJpegInfo(
  bytes: Uint8Array
): { width: number; height: number; colorSpace: 'DeviceRGB' | 'DeviceGray' } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 2;
  while (pos + 3 < bytes.length) {
    if (bytes[pos] !== 0xff) {
      pos++;
      continue;
    }
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    if (pos >= bytes.length) break;
    const marker = bytes[pos++]!;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (pos + 1 >= bytes.length) break;
    const segLen = view.getUint16(pos, false);
    if (segLen < 2 || pos + segLen > bytes.length) break;
    if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && pos + 8 < bytes.length) {
      const height = view.getUint16(pos + 3, false);
      const width = view.getUint16(pos + 5, false);
      const components = bytes[pos + 7] ?? 3;
      if (width > 0 && height > 0) {
        return { width, height, colorSpace: components === 1 ? 'DeviceGray' : 'DeviceRGB' };
      }
      return null;
    }
    pos += segLen;
  }
  return null;
}

export function preparePdfImageSync(
  bytes: Uint8Array,
  mimeType: 'image/png' | 'image/jpeg'
): PdfImageData | null {
  if (mimeType === 'image/jpeg') {
    const info = readJpegInfo(bytes);
    return info ? { kind: 'jpeg', ...info, bytes } : null;
  }
  const png = parsePngChunks(bytes);
  if (!png || png.bitDepth !== 8 || png.interlace !== 0) return null;
  if (png.colorType === 0) {
    return { kind: 'pngDirect', width: png.width, height: png.height, colors: 1, idatBytes: png.idatBytes };
  }
  if (png.colorType === 2) {
    return { kind: 'pngDirect', width: png.width, height: png.height, colors: 3, idatBytes: png.idatBytes };
  }
  if (png.colorType === 3 && png.palette) {
    return {
      kind: 'pngDirect',
      width: png.width,
      height: png.height,
      colors: 1,
      indexedPalette: png.palette,
      idatBytes: png.idatBytes,
    };
  }
  return null;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function inflateDeflateZlib(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(new DecompressionStream('deflate'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

export async function preparePdfImageAsync(
  bytes: Uint8Array,
  mimeType: 'image/png' | 'image/jpeg'
): Promise<PdfImageData | null> {
  const sync = preparePdfImageSync(bytes, mimeType);
  if (sync) return sync;
  if (mimeType !== 'image/png') return null;

  const png = parsePngChunks(bytes);
  if (!png || png.bitDepth !== 8 || png.interlace !== 0 || (png.colorType !== 6 && png.colorType !== 4)) {
    return null;
  }

  let raw: Uint8Array | null;
  try {
    raw = await inflateDeflateZlib(png.idatBytes);
  } catch {
    return null;
  }
  if (!raw) return null;

  const bpp = png.colorType === 6 ? 4 : 2;
  const rowLen = png.width * bpp;
  if (raw.length < png.height * (rowLen + 1)) return null;

  const unfiltered = new Uint8Array(png.height * rowLen);
  for (let y = 0; y < png.height; y++) {
    const srcRow = y * (rowLen + 1);
    const dstRow = y * rowLen;
    const filter = raw[srcRow]!;
    for (let x = 0; x < rowLen; x++) {
      const val = raw[srcRow + 1 + x]!;
      const left = x >= bpp ? unfiltered[dstRow + x - bpp]! : 0;
      const up = y > 0 ? unfiltered[dstRow - rowLen + x]! : 0;
      const upLeft = y > 0 && x >= bpp ? unfiltered[dstRow - rowLen + x - bpp]! : 0;
      let recon = val;
      if (filter === 1) recon = (val + left) & 0xff;
      else if (filter === 2) recon = (val + up) & 0xff;
      else if (filter === 3) recon = (val + ((left + up) >>> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(left, up, upLeft)) & 0xff;
      unfiltered[dstRow + x] = recon;
    }
  }

  const pixelCount = png.width * png.height;
  const rgbBytes = new Uint8Array(pixelCount * 3);
  const alphaBytes = new Uint8Array(pixelCount);
  let hasTransparency = false;

  for (let i = 0; i < pixelCount; i++) {
    if (png.colorType === 6) {
      rgbBytes[i * 3] = unfiltered[i * 4]!;
      rgbBytes[i * 3 + 1] = unfiltered[i * 4 + 1]!;
      rgbBytes[i * 3 + 2] = unfiltered[i * 4 + 2]!;
      const a = unfiltered[i * 4 + 3]!;
      alphaBytes[i] = a;
      if (a < 255) hasTransparency = true;
    } else {
      const g = unfiltered[i * 2]!;
      const a = unfiltered[i * 2 + 1]!;
      rgbBytes[i * 3] = g;
      rgbBytes[i * 3 + 1] = g;
      rgbBytes[i * 3 + 2] = g;
      alphaBytes[i] = a;
      if (a < 255) hasTransparency = true;
    }
  }

  return {
    kind: 'rawRgb',
    width: png.width,
    height: png.height,
    rgbBytes,
    ...(hasTransparency ? { alphaBytes } : {}),
  };
}

export interface PdfOutlineSpec {
  title: string;
  pageIndex: number;
  pageHeightPt: number;
}

interface PdfObjectEntry {
  id: number;
  chunks: Uint8Array[];
}

export class PdfDocumentWriter {
  private readonly objects: PdfObjectEntry[] = [];
  private nextId = 1;

  allocId(): number {
    return this.nextId++;
  }

  addTextObject(id: number, body: string): void {
    this.objects.push({ id, chunks: [asciiBytes(body)] });
  }

  addStreamObject(id: number, dictEntries: string, streamData: Uint8Array): void {
    const header = asciiBytes(`<< ${dictEntries} /Length ${streamData.byteLength} >>\nstream\n`);
    const footer = asciiBytes('\nendstream');
    this.objects.push({ id, chunks: [header, streamData, footer] });
  }

  registerImage(image: PdfImageData): number {
    const imgId = this.allocId();
    if (image.kind === 'jpeg') {
      this.addStreamObject(
        imgId,
        `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /${image.colorSpace} /BitsPerComponent 8 /Filter /DCTDecode`,
        image.bytes
      );
      return imgId;
    }

    if (image.kind === 'pngDirect') {
      let colorSpace = image.colors === 1 ? '/DeviceGray' : '/DeviceRGB';
      if (image.indexedPalette) {
        const palId = this.allocId();
        this.addStreamObject(palId, '', image.indexedPalette);
        const hival = Math.max(0, Math.floor(image.indexedPalette.byteLength / 3) - 1);
        colorSpace = `[/Indexed /DeviceRGB ${hival} ${palId} 0 R]`;
      }
      this.addStreamObject(
        imgId,
        `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${image.colors} /BitsPerComponent 8 /Columns ${image.width} >>`,
        image.idatBytes
      );
      return imgId;
    }

    let smaskEntry = '';
    if (image.alphaBytes) {
      const smaskId = this.allocId();
      this.addStreamObject(
        smaskId,
        `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceGray /BitsPerComponent 8`,
        image.alphaBytes
      );
      smaskEntry = ` /SMask ${smaskId} 0 R`;
    }

    this.addStreamObject(
      imgId,
      `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8${smaskEntry}`,
      image.rgbBytes
    );
    return imgId;
  }

  finish(rootId: number, infoId: number): Uint8Array {
    const sorted = [...this.objects].sort((a, b) => a.id - b.id);
    const maxId = sorted[sorted.length - 1]?.id ?? 0;
    const parts: Uint8Array[] = [];
    const offsets = new Map<number, number>();
    let offset = 0;

    const pushBytes = (chunk: Uint8Array): void => {
      parts.push(chunk);
      offset += chunk.byteLength;
    };

    // Binary comment line after %PDF-1.4 signals binary streams to parsers
    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    for (const obj of sorted) {
      offsets.set(obj.id, offset);
      pushBytes(asciiBytes(`${obj.id} 0 obj\n`));
      for (const chunk of obj.chunks) {
        pushBytes(chunk);
      }
      pushBytes(asciiBytes('\nendobj\n'));
    }

    const xrefOffset = offset;
    const xrefLines: string[] = [`xref\n0 ${maxId + 1}\n`, '0000000000 65535 f \n'];
    for (let id = 1; id <= maxId; id++) {
      const objOff = offsets.get(id) ?? 0;
      xrefLines.push(`${String(objOff).padStart(10, '0')} 00000 n \n`);
    }
    pushBytes(asciiBytes(xrefLines.join('')));
    pushBytes(
      asciiBytes(
        `trailer\n<< /Size ${maxId + 1} /Root ${rootId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
      )
    );

    const out = new Uint8Array(offset);
    let pos = 0;
    for (const part of parts) {
      out.set(part, pos);
      pos += part.byteLength;
    }
    return out;
  }
}
