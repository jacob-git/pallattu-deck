import { IngestError } from './errors.js';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

export interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function findEocdOffset(bytes: Uint8Array, view: DataView): number {
  const minOffset = Math.max(0, bytes.length - 65_557);
  for (let offset = bytes.length - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === EOCD_SIG) {
      return offset;
    }
  }
  throw new IngestError('Invalid ZIP archive: End of Central Directory not found.', 'zip');
}

export function readZipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  if (bytes.byteLength < 22) {
    throw new IngestError('Invalid ZIP archive: file too small.', 'zip');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEocdOffset(bytes, view);
  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (cdOffset + cdSize > bytes.byteLength) {
    throw new IngestError('Invalid ZIP archive: Central Directory out of bounds.', 'zip');
  }

  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, ZipEntry>();
  let cursor = cdOffset;

  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== CD_SIG) {
      throw new IngestError('Invalid ZIP archive: corrupt Central Directory entry.', 'zip');
    }

    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > bytes.byteLength) {
      throw new IngestError('Invalid ZIP archive: entry name out of bounds.', 'zip');
    }

    const name = decoder.decode(bytes.subarray(nameStart, nameEnd));
    entries.set(name, {
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    cursor = nameEnd + extraLen + commentLen;
  }

  return entries;
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new IngestError(
      'Native DecompressionStream is unavailable in this runtime for DEFLATE XLSX entries.',
      'zip'
    );
  }

  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const payload = new Uint8Array(compressed);
  const writePromise = writer.write(payload).then(() => writer.close());

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }

  await writePromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function extractZipEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localHeaderOffset;

  if (offset + 30 > bytes.byteLength || view.getUint32(offset, true) !== LOCAL_SIG) {
    throw new IngestError(`Invalid ZIP local header for "${entry.name}".`, 'zip');
  }

  const localNameLen = view.getUint16(offset + 26, true);
  const localExtraLen = view.getUint16(offset + 28, true);
  const dataStart = offset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;

  if (dataEnd > bytes.byteLength) {
    throw new IngestError(`ZIP entry "${entry.name}" data extends beyond archive.`, 'zip');
  }

  const compressed = bytes.subarray(dataStart, dataEnd);
  if (entry.compressionMethod === 0) {
    return compressed.slice();
  }
  if (entry.compressionMethod === 8) {
    try {
      return await inflateRaw(compressed);
    } catch (err) {
      if (err instanceof IngestError) throw err;
      throw new IngestError(`Failed to inflate ZIP entry "${entry.name}".`, 'zip', err);
    }
  }

  throw new IngestError(
    `Unsupported ZIP compression method ${entry.compressionMethod} for "${entry.name}".`,
    'zip'
  );
}
