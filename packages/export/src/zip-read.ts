import { crc32 } from './zip.js';

const DEFAULT_MAX_ENTRIES = 2000;
const DEFAULT_MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024; // 100 MB

export interface ReadZipOptions {
  maxEntries?: number;
  maxTotalUncompressedBytes?: number;
}

function normalizeSafeZipEntryName(rawName: string): string {
  const normalized = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/');
  for (const part of parts) {
    if (part === '..') {
      throw new Error(`Unsafe ZIP entry path traversal: "${rawName}".`);
    }
  }
  if (!normalized) {
    throw new Error('ZIP entry name must not be empty.');
  }
  return normalized;
}

async function decompressDeflateRaw(
  compressed: Uint8Array,
  expectedUncompressedSize: number,
  remainingBudget: number
): Promise<Uint8Array> {
  if (expectedUncompressedSize > remainingBudget) {
    throw new Error('ZIP archive uncompressed size exceeds allowed budget.');
  }
  if (typeof DecompressionStream !== 'function') {
    throw new Error('DecompressionStream("deflate-raw") is unavailable in this runtime.');
  }

  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > remainingBudget) {
      await reader.cancel().catch(() => undefined);
      throw new Error('ZIP archive uncompressed size exceeds allowed budget.');
    }
    chunks.push(value);
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export async function readZipArchive(
  bytes: Uint8Array,
  options: ReadZipOptions = {}
): Promise<Map<string, Uint8Array>> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 22) {
    throw new Error('Input is not a valid ZIP archive.');
  }

  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxTotalBytes = options.maxTotalUncompressedBytes ?? DEFAULT_MAX_UNCOMPRESSED_BYTES;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocdOffset = -1;
  const minEocd = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= minEocd; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('ZIP end-of-central-directory signature not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralOffset = view.getUint32(eocdOffset + 16, true);
  if (totalEntries > maxEntries) {
    throw new Error(`ZIP entry count (${totalEntries}) exceeds maxEntries (${maxEntries}).`);
  }
  if (centralOffset >= bytes.byteLength) {
    throw new Error('ZIP central directory offset is out of bounds.');
  }

  const entries = new Map<string, Uint8Array>();
  const decoder = new TextDecoder('utf-8');
  let cursor = centralOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP central directory header.');
    }

    const compressionMethod = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const externalAttrs = view.getUint32(cursor + 38, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const rawName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    // Skip explicit directory entries.
    if (rawName.endsWith('/') || (externalAttrs & 0x10) !== 0) {
      continue;
    }

    const entryName = normalizeSafeZipEntryName(rawName);
    if (localHeaderOffset + 30 > bytes.byteLength || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid local file header for ZIP entry "${entryName}".`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) {
      throw new Error(`ZIP entry "${entryName}" extends past end of archive.`);
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    const remainingBudget = maxTotalBytes - totalUncompressed;
    let payload: Uint8Array;

    if (compressionMethod === 0) {
      if (compressedSlice.byteLength > remainingBudget) {
        throw new Error('ZIP archive uncompressed size exceeds allowed budget.');
      }
      payload = compressedSlice.slice();
    } else if (compressionMethod === 8) {
      payload = await decompressDeflateRaw(compressedSlice, uncompressedSize, remainingBudget);
    } else {
      throw new Error(`Unsupported ZIP compression method ${compressionMethod} for "${entryName}".`);
    }

    totalUncompressed += payload.byteLength;
    if (totalUncompressed > maxTotalBytes) {
      throw new Error('ZIP archive uncompressed size exceeds allowed budget.');
    }

    const actualCrc = crc32(payload);
    if (actualCrc !== expectedCrc) {
      throw new Error(`CRC-32 mismatch for ZIP entry "${entryName}".`);
    }

    entries.set(entryName, payload);
  }

  return entries;
}
