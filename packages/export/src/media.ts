const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Int16Array(256).fill(-1);
for (let i = 0; i < BASE64_ALPHABET.length; i++) {
  BASE64_LOOKUP[BASE64_ALPHABET.charCodeAt(i)] = i;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  if (cleaned.length === 0) return new Uint8Array(0);
  const padLen = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  const outLen = Math.floor((cleaned.length * 3) / 4) - padLen;
  const out = new Uint8Array(Math.max(0, outLen));

  let outPos = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const v0 = BASE64_LOOKUP[cleaned.charCodeAt(i)] ?? 0;
    const v1 = BASE64_LOOKUP[cleaned.charCodeAt(i + 1)] ?? 0;
    const c2 = cleaned.charCodeAt(i + 2);
    const c3 = cleaned.charCodeAt(i + 3);
    const v2 = c2 === 61 ? 0 : (BASE64_LOOKUP[c2] ?? 0);
    const v3 = c3 === 61 ? 0 : (BASE64_LOOKUP[c3] ?? 0);

    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (outPos < outLen) out[outPos++] = (triple >>> 16) & 0xff;
    if (outPos < outLen && c2 !== 61) out[outPos++] = (triple >>> 8) & 0xff;
    if (outPos < outLen && c3 !== 61) out[outPos++] = triple & 0xff;
  }
  return out;
}

export function parseImageDataUrl(
  dataUrl: string
): { mimeType: 'image/png' | 'image/jpeg'; bytes: Uint8Array } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const rawMime = match[1]!.toLowerCase();
  const mimeType: 'image/png' | 'image/jpeg' = rawMime === 'image/png' ? 'image/png' : 'image/jpeg';
  const bytes = decodeBase64ToBytes(match[2]!);
  return bytes.byteLength > 0 ? { mimeType, bytes } : null;
}

export function readImageDimensions(
  bytes: Uint8Array,
  mimeType: 'image/png' | 'image/jpeg'
): { width: number; height: number } | null {
  if (mimeType === 'image/png') {
    if (bytes.length < 24) return null;
    for (let i = 0; i < PNG_SIGNATURE.length; i++) {
      if (bytes[i] !== PNG_SIGNATURE[i]) return null;
    }
    const isIhdr =
      bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52;
    if (!isIhdr) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    return width > 0 && height > 0 ? { width, height } : null;
  }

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
      return width > 0 && height > 0 ? { width, height } : null;
    }
    pos += segLen;
  }
  return null;
}
