import type { DslErrorFactory } from './dsl-sequence.js';
import type { FlowPacketDiagram, FlowPacketField } from './types.js';

export interface PacketDslParseHelpers {
  stripComment: (line: string) => string;
  unquote: (raw: string) => string;
  createError: DslErrorFactory;
}

export function parsePacketDslLines(
  lines: string[],
  startIndex: number,
  helpers: PacketDslParseHelpers
): FlowPacketDiagram {
  let title: string | undefined;
  let bitsPerRow: number | undefined;
  const fields: FlowPacketField[] = [];
  let cursor = 0;

  for (let i = startIndex; i < lines.length; i++) {
    const lineNum = i + 1;
    const stripped = helpers.stripComment(lines[i] ?? '').trim();
    if (!stripped) {
      continue;
    }

    const titleMatch = /^title\s+(.+)$/i.exec(stripped);
    if (titleMatch) {
      const value = helpers.unquote(titleMatch[1]!.trim());
      if (!value) {
        throw helpers.createError('Packet title cannot be empty.', lineNum, 1, 'INVALID_PACKET_TITLE');
      }
      title = value;
      continue;
    }

    const bitsMatch = /^bits\s+(\d+)$/i.exec(stripped);
    if (bitsMatch) {
      const n = Number(bitsMatch[1]);
      if (!Number.isInteger(n) || n < 8 || n > 64) {
        throw helpers.createError(
          `Packet bitsPerRow must be between 8 and 64 (got "${bitsMatch[1]}").`,
          lineNum,
          1,
          'INVALID_PACKET_BITS'
        );
      }
      bitsPerRow = n;
      continue;
    }

    const fieldMatch = /^(\+\d+|\d+(?:\s*-\s*\d+)?)\s*:\s*(.+)$/.exec(stripped);
    if (!fieldMatch) {
      throw helpers.createError(
        `Unrecognized packet statement "${stripped}". Expected "<start>-<end>: <label>" or "+<width>: <label>".`,
        lineNum,
        1,
        'SYNTAX_ERROR'
      );
    }

    const rangeSpec = fieldMatch[1]!.replace(/\s+/g, '');
    const label = helpers.unquote(fieldMatch[2]!.trim());
    if (!label) {
      throw helpers.createError('Packet field label cannot be empty.', lineNum, 1, 'INVALID_PACKET_LABEL');
    }

    let startBit: number;
    let endBit: number;
    if (rangeSpec.startsWith('+')) {
      const width = Number(rangeSpec.slice(1));
      if (!Number.isInteger(width) || width < 1) {
        throw helpers.createError(`Packet bit width must be >= 1 (got "${rangeSpec}").`, lineNum, 1, 'INVALID_PACKET_RANGE');
      }
      startBit = cursor;
      endBit = cursor + width - 1;
    } else if (rangeSpec.includes('-')) {
      const [rawStart, rawEnd] = rangeSpec.split('-');
      startBit = Number(rawStart);
      endBit = Number(rawEnd);
      if (!Number.isInteger(startBit) || !Number.isInteger(endBit) || startBit < 0 || endBit < startBit) {
        throw helpers.createError(`Invalid packet bit range "${rangeSpec}".`, lineNum, 1, 'INVALID_PACKET_RANGE');
      }
    } else {
      startBit = Number(rangeSpec);
      endBit = startBit;
      if (!Number.isInteger(startBit) || startBit < 0) {
        throw helpers.createError(`Invalid packet bit offset "${rangeSpec}".`, lineNum, 1, 'INVALID_PACKET_RANGE');
      }
    }

    cursor = endBit + 1;
    fields.push({
      id: `pf_${fields.length + 1}`,
      startBit,
      endBit,
      label,
    });
  }

  return {
    ...(title ? { title } : {}),
    ...(bitsPerRow !== undefined ? { bitsPerRow } : {}),
    fields,
  };
}

export function serializePacketDsl(
  packet: FlowPacketDiagram,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  if (includeHeader) {
    lines.push('packet');
  }
  if (packet.title) {
    lines.push(`title ${packet.title}`);
  }
  if (packet.bitsPerRow !== undefined && packet.bitsPerRow !== 32) {
    lines.push(`bits ${packet.bitsPerRow}`);
  }
  for (const field of packet.fields) {
    const spec =
      field.startBit === field.endBit ? `${field.startBit}` : `${field.startBit}-${field.endBit}`;
    lines.push(`${spec}: ${formatText(field.label, true)}`);
  }
  return lines.join('\n');
}
