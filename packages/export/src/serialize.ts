import {
  EXPORT_DOCUMENT_VERSION,
  type ExportBlock,
  type ExportDocument,
  type ExportDocumentParseResult,
  type ExportDocumentSerializeOptions,
  type ExportDocumentValidationOptions,
  type ExportImageBlock,
  type ExportSlideOrSection,
} from './types.js';
import { assertValidExportDocument, validateExportDocument } from './validate.js';

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Pure JavaScript RFC 4648 base64 encoder that works identically in browsers,
 * Node.js, and edge runtimes without relying on Node Buffer or DOM btoa.
 */
export function encodeBytesToBase64(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) return '';
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1]! : 0;
    const b2 = hasB2 ? bytes[i + 2]! : 0;

    const c0 = b0 >>> 2;
    const c1 = ((b0 & 0x03) << 4) | (b1 >>> 4);
    const c2 = ((b1 & 0x0f) << 2) | (b2 >>> 6);
    const c3 = b2 & 0x3f;

    chunks.push(
      BASE64_ALPHABET[c0]! +
        BASE64_ALPHABET[c1]! +
        (hasB1 ? BASE64_ALPHABET[c2]! : '=') +
        (hasB2 ? BASE64_ALPHABET[c3]! : '=')
    );
  }
  return chunks.join('');
}

function cloneBlock(block: ExportBlock): ExportBlock {
  switch (block.type) {
    case 'text':
      return { ...block, ...(block.items ? { items: [...block.items] } : {}) };
    case 'kpiRow':
      return { ...block, items: block.items.map((item) => ({ ...item })) };
    case 'table':
      return {
        ...block,
        columns: block.columns.map((col) => ({ ...col })),
        rows: block.rows.map((row) => ({ ...row })),
        ...(block.totalsRow ? { totalsRow: { ...block.totalsRow } } : {}),
      };
    case 'image':
      return {
        ...block,
        ...(block.bytes ? { bytes: new Uint8Array(block.bytes) } : {}),
      };
    case 'chart':
      return {
        ...block,
        ...(block.categories ? { categories: [...block.categories] } : {}),
        series: block.series.map((s) => ({
          ...s,
          values: [...s.values],
          ...(s.xValues ? { xValues: [...s.xValues] } : {}),
        })),
      };
    default:
      return { ...block };
  }
}

function cloneSection(section: ExportSlideOrSection): ExportSlideOrSection {
  return {
    ...section,
    blocks: section.blocks.map(cloneBlock),
  };
}

export function cloneExportDocument(doc: ExportDocument): ExportDocument {
  return {
    ...doc,
    ...(doc.theme ? { theme: { ...doc.theme } } : {}),
    ...(doc.page
      ? {
          page: {
            ...doc.page,
            ...(doc.page.marginsPt ? { marginsPt: { ...doc.page.marginsPt } } : {}),
          },
        }
      : {}),
    sections: doc.sections.map(cloneSection),
  };
}

function encodeImageBlockMedia(block: ExportImageBlock): ExportImageBlock {
  if (!block.bytes) {
    return block;
  }
  const mime = block.mimeType ?? 'image/png';
  const dataUrl = block.dataUrl ?? `data:${mime};base64,${encodeBytesToBase64(block.bytes)}`;
  const { bytes: _bytes, ...rest } = block;
  return {
    ...rest,
    mimeType: mime,
    dataUrl,
  };
}

export function prepareSerializableExportDocument(doc: ExportDocument): ExportDocument {
  assertValidExportDocument(doc, { strictSerializable: false });
  const cloned = cloneExportDocument(doc);
  cloned.sections = cloned.sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) =>
      block.type === 'image' ? encodeImageBlockMedia(block) : block
    ),
  }));
  return assertValidExportDocument(cloned, { strictSerializable: true });
}

export function createExportDocument(
  input: Omit<ExportDocument, 'version'> & { version?: typeof EXPORT_DOCUMENT_VERSION }
): ExportDocument {
  const candidate = {
    ...input,
    version: input.version ?? EXPORT_DOCUMENT_VERSION,
  };
  const valid = assertValidExportDocument(candidate);
  return cloneExportDocument(valid);
}

export function serializeExportDocument(
  doc: ExportDocument,
  options: ExportDocumentSerializeOptions = {}
): string {
  const validationOptions: ExportDocumentValidationOptions = {
    strictSerializable: true,
    checkCredentials: options.checkCredentials ?? true,
  };
  const prepared = options.encodeBinaryMedia
    ? prepareSerializableExportDocument(doc)
    : assertValidExportDocument(doc, validationOptions);
  assertValidExportDocument(prepared, validationOptions);
  return JSON.stringify(prepared, null, options.pretty ? 2 : undefined);
}

export function parseExportDocument(
  json: string,
  options: ExportDocumentValidationOptions = {}
): ExportDocumentParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Malformed JSON input.';
    return {
      valid: false,
      issues: [
        {
          path: '$',
          code: 'INVALID_JSON',
          severity: 'error',
          message: `Failed to parse ExportDocument JSON: ${detail}`,
        },
      ],
    };
  }
  return validateExportDocument(parsed, options);
}
