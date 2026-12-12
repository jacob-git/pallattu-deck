import { describe, expect, it } from 'vitest';
import {
  buildFlowSvgMarkup,
  buildPacketSvgMarkup,
  layoutPacketDiagram,
  parseFlowConfig,
  serializeFlowConfig,
  validateFlowGraph,
} from '../src/index.js';
import { FlowDslError, parseFlowDsl, serializeFlowDsl } from '../src/dsl.js';

describe('Packet & Protocol Bit-Field diagrams (@pallattu/flow & @pallattu/flow/dsl)', () => {
  it('parses packet DSL with explicit bit ranges, +width steps, single-bit flags, and multi-row wrap', () => {
    const dsl = `
packet
title TCP Header Format (RFC 9293)
bits 32
0-15: "Source Port"
+16: "Destination Port"
32-63: "Sequence Number"
64-95: "Acknowledgment Number"
96-99: "Data Offset"
100-103: "Reserved"
104: "CWR"
105: "ECE"
106: "URG"
107: "ACK"
108: "PSH"
109: "RST"
110: "SYN"
111: "FIN"
112-127: "Window Size"
128-143: "Checksum"
+16: "Urgent Pointer"
160-200: "Options & Padding"
`;
    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('packet');
    const pkt = parsed.config.packet!;
    expect(pkt.title).toBe('TCP Header Format (RFC 9293)');
    expect(pkt.bitsPerRow).toBe(32);
    expect(pkt.fields).toHaveLength(18);
    expect(pkt.fields[1]).toMatchObject({ startBit: 16, endBit: 31, label: 'Destination Port' });
    expect(pkt.fields[16]).toMatchObject({ startBit: 144, endBit: 159, label: 'Urgent Pointer' });

    const layout = layoutPacketDiagram(pkt);
    // Field 160-200 wraps across row 5 (160-191) and row 6 (192-200) -> 19 blocks total for 18 fields.
    expect(layout.rowCount).toBe(7);
    expect(layout.blocks).toHaveLength(19);
    expect(layout.blocks.filter((b) => b.continued)).toHaveLength(2);
    expect(layout.rowOffsets.map((r) => r.bitOffset)).toEqual([0, 32, 64, 96, 128, 160, 192]);

    const lightSvg = buildPacketSvgMarkup(pkt, { theme: 'light' });
    const darkSvg = buildFlowSvgMarkup({ nodes: [], edges: [], packet: pkt }, { theme: 'dark' });
    expect(lightSvg).toContain('data-pkt-bit-ruler="true"');
    expect(lightSvg).toContain('Source Port');
    expect(lightSvg).toContain('data-pkt-bits="192-200"');
    expect(darkSvg).toContain('#0f172a');
    expect(darkSvg).toContain('Urgent Pointer');
  });

  it('validates overlapping bits and invalid bitsPerRow via validateFlowGraph', () => {
    const overlap = validateFlowGraph({
      schemaVersion: 1,
      nodes: [],
      edges: [],
      packet: {
        bitsPerRow: 32,
        fields: [
          { id: 'f1', startBit: 0, endBit: 15, label: 'Header' },
          { id: 'f2', startBit: 12, endBit: 23, label: 'Overlap' },
        ],
      },
    });
    expect(overlap.valid).toBe(false);
    expect(overlap.issues.some((iss) => iss.code === 'INVALID_PACKET')).toBe(true);

    const badBits = validateFlowGraph({
      schemaVersion: 1,
      nodes: [],
      edges: [],
      packet: {
        bitsPerRow: 4,
        fields: [{ id: 'f1', startBit: 0, endBit: 3, label: 'Nibble' }],
      },
    });
    expect(badBits.valid).toBe(false);
    expect(badBits.issues.some((iss) => iss.code === 'INVALID_PACKET')).toBe(true);
  });

  it('supports packet-beta header and round-trips through JSON and serializeFlowDsl', () => {
    const parsed = parseFlowDsl(`
packet-beta
bits 16
0-7: "Opcode"
+8: "Flags"
+16: "Length"
`);
    expect(parsed.kind).toBe('packet');
    const json = serializeFlowConfig(parsed.config);
    const restored = parseFlowConfig(json);
    const serialized = serializeFlowDsl(restored);
    expect(serialized).toContain('packet\n');
    expect(serialized).toContain('bits 16');
    expect(serialized).toContain('0-7: "Opcode"');
    expect(serialized).toContain('8-15: "Flags"');
    expect(serialized).toContain('16-31: "Length"');

    const reparsed = parseFlowDsl(serialized);
    expect(reparsed.config.packet?.fields).toHaveLength(3);
  });

  it('throws line-aware FlowDslError on invalid packet syntax or overlapping bits', () => {
    expect(() =>
      parseFlowDsl(`packet
0-7: "A"
4-11: "B"
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`packet
bits 99
0-7: "A"
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`packet
bad line here
`)
    ).toThrowError(FlowDslError);
  });
});
