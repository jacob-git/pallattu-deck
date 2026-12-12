import { sanitizeFlowColor } from './shapes.js';
import type { FlowPacketDiagram, FlowRect } from './types.js';
import type { FlowTheme } from './ui-types.js';

export interface PacketBlockLayout {
  id: string;
  fieldId: string;
  label: string;
  startBit: number;
  endBit: number;
  segStartBit: number;
  segEndBit: number;
  bitCount: number;
  row: number;
  color: string;
  rect: FlowRect;
  continued: boolean;
}

export interface PacketRulerTick {
  bit: number;
  x: number;
  showLabel: boolean;
}

export interface PacketRowOffsetLabel {
  row: number;
  bitOffset: number;
  y: number;
}

export interface PacketDiagramLayout {
  title?: string;
  titleY?: number;
  bitsPerRow: number;
  bitWidth: number;
  gridLeft: number;
  gridTop: number;
  gridWidth: number;
  rowCount: number;
  rulerTicks: PacketRulerTick[];
  rowOffsets: PacketRowOffsetLabel[];
  blocks: PacketBlockLayout[];
  bounds: FlowRect;
}

export interface BuildPacketSvgOptions {
  theme?: FlowTheme;
  padding?: number;
  title?: string;
}

const PACKET_PALETTE = ['#2563eb', '#0d9488', '#d97706', '#9333ea', '#0284c7', '#e11d48'];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function layoutPacketDiagram(packet: FlowPacketDiagram): PacketDiagramLayout {
  const bitsPerRow = Math.max(8, Math.min(64, Math.round(packet.bitsPerRow ?? 32)));
  const bitWidth = Math.max(18, Math.min(28, Math.floor(768 / bitsPerRow)));
  const rowHeight = 54;
  const rowGap = 8;
  const gridLeft = 64;
  const titleOffset = packet.title ? 34 : 0;
  const rulerHeight = 28;
  const gridTop = 24 + titleOffset + rulerHeight;
  const gridWidth = bitsPerRow * bitWidth;

  const sortedFields = [...(packet.fields ?? [])].sort((a, b) => a.startBit - b.startBit);
  const blocks: PacketBlockLayout[] = [];
  let maxBit = bitsPerRow - 1;

  sortedFields.forEach((field, fieldIndex) => {
    const startBit = Math.max(0, Math.floor(field.startBit));
    const endBit = Math.max(startBit, Math.floor(field.endBit));
    maxBit = Math.max(maxBit, endBit);
    const color = sanitizeFlowColor(field.color) ?? PACKET_PALETTE[fieldIndex % PACKET_PALETTE.length]!;
    const totalBits = endBit - startBit + 1;

    let cursor = startBit;
    while (cursor <= endBit) {
      const row = Math.floor(cursor / bitsPerRow);
      const rowEnd = (row + 1) * bitsPerRow - 1;
      const segEnd = Math.min(endBit, rowEnd);
      const startCol = cursor % bitsPerRow;
      const spanCols = segEnd - cursor + 1;

      blocks.push({
        id: `${field.id}_r${row}_${cursor}`,
        fieldId: field.id,
        label: field.label,
        startBit,
        endBit,
        segStartBit: cursor,
        segEndBit: segEnd,
        bitCount: totalBits,
        row,
        color,
        rect: {
          x: gridLeft + startCol * bitWidth,
          y: gridTop + row * (rowHeight + rowGap),
          width: spanCols * bitWidth,
          height: rowHeight,
        },
        continued: cursor !== startBit || segEnd !== endBit,
      });

      cursor = segEnd + 1;
    }
  });

  const rowCount = Math.max(1, Math.floor(maxBit / bitsPerRow) + 1);
  const labelStep = bitsPerRow <= 16 ? 1 : bitsPerRow <= 32 ? 4 : 8;
  const rulerTicks: PacketRulerTick[] = [];
  for (let b = 0; b < bitsPerRow; b++) {
    const isStep = b % labelStep === 0 || b === bitsPerRow - 1;
    rulerTicks.push({
      bit: b,
      x: gridLeft + (b + 0.5) * bitWidth,
      showLabel: isStep,
    });
  }

  const rowOffsets: PacketRowOffsetLabel[] = [];
  for (let r = 0; r < rowCount; r++) {
    rowOffsets.push({
      row: r,
      bitOffset: r * bitsPerRow,
      y: gridTop + r * (rowHeight + rowGap) + rowHeight / 2 + 4,
    });
  }

  const contentHeight = gridTop + rowCount * rowHeight + Math.max(0, rowCount - 1) * rowGap + 20;
  return {
    ...(packet.title ? { title: packet.title, titleY: 36 } : {}),
    bitsPerRow,
    bitWidth,
    gridLeft,
    gridTop,
    gridWidth,
    rowCount,
    rulerTicks,
    rowOffsets,
    blocks,
    bounds: {
      x: 16,
      y: 12,
      width: Math.max(320, gridLeft + gridWidth + 24),
      height: Math.max(160, contentHeight),
    },
  };
}

export function buildPacketSvgMarkup(
  packet: FlowPacketDiagram,
  options: BuildPacketSvgOptions = {}
): string {
  const theme: FlowTheme = options.theme ?? 'light';
  const padding = Math.max(16, options.padding ?? 28);
  const layout = layoutPacketDiagram(packet);
  const minX = layout.bounds.x - padding;
  const minY = layout.bounds.y - padding;
  const width = Math.max(320, layout.bounds.width + padding * 2);
  const height = Math.max(180, layout.bounds.height + padding * 2);

  const colors =
    theme === 'dark'
      ? {
          bg: '#0f172a',
          cardBg: '#1e293b',
          border: '#475569',
          text: '#f8fafc',
          textMuted: '#cbd5e1',
          tick: '#64748b',
        }
      : {
          bg: '#ffffff',
          cardBg: '#f8fafc',
          border: '#cbd5e1',
          text: '#0f172a',
          textMuted: '#475569',
          tick: '#94a3b8',
        };

  const parts: string[] = [];
  const ariaTitle = options.title ?? layout.title ?? 'Packet bit-field diagram';
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(ariaTitle)}">`
  );
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${colors.bg}"/>`);

  if (layout.title && layout.titleY !== undefined) {
    parts.push(
      `<text x="${layout.gridLeft + layout.gridWidth / 2}" y="${layout.titleY}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700">${escapeXml(layout.title)}</text>`
    );
  }

  parts.push(`<g data-pkt-bit-ruler="true">`);
  for (const tick of layout.rulerTicks) {
    parts.push(
      `<line x1="${tick.x}" y1="${layout.gridTop - 6}" x2="${tick.x}" y2="${layout.gridTop - 1}" stroke="${colors.tick}" stroke-width="1"/>`
    );
    if (tick.showLabel) {
      parts.push(
        `<text x="${tick.x}" y="${layout.gridTop - 10}" fill="${colors.textMuted}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10">${tick.bit}</text>`
      );
    }
  }
  parts.push('</g>');

  for (const rowOffset of layout.rowOffsets) {
    parts.push(
      `<text data-pkt-row="${rowOffset.row}" x="${layout.gridLeft - 10}" y="${rowOffset.y}" fill="${colors.textMuted}" text-anchor="end" font-family="ui-monospace, monospace" font-size="10.5" font-weight="600">${rowOffset.bitOffset}</text>`
    );
  }

  for (const blk of layout.blocks) {
    const cx = blk.rect.x + blk.rect.width / 2;
    const rangeLabel =
      blk.segStartBit === blk.segEndBit ? `${blk.segStartBit}` : `${blk.segStartBit}-${blk.segEndBit}`;
    const displayLabel =
      blk.rect.width < 42 && blk.label.length > 3 ? `${blk.label.slice(0, 3)}.` : blk.label;
    parts.push(
      `<g data-pkt-field="${escapeXml(blk.fieldId)}" data-pkt-bits="${blk.segStartBit}-${blk.segEndBit}">` +
        `<title>${escapeXml(`${blk.label} (bits ${blk.startBit}-${blk.endBit}, ${blk.bitCount}b)`)}</title>` +
        `<rect x="${blk.rect.x}" y="${blk.rect.y}" width="${blk.rect.width}" height="${blk.rect.height}" rx="4" fill="${colors.cardBg}" stroke="${blk.color}" stroke-width="1.5"/>` +
        `<rect x="${blk.rect.x}" y="${blk.rect.y}" width="${blk.rect.width}" height="4" rx="2" fill="${blk.color}"/>` +
        `<text x="${cx}" y="${blk.rect.y + 26}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="${blk.rect.width < 64 ? 10 : 12}" font-weight="600">${escapeXml(displayLabel)}</text>` +
        `<text x="${cx}" y="${blk.rect.y + 42}" fill="${colors.textMuted}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="9.5">${escapeXml(rangeLabel)}</text>` +
        `</g>`
    );
  }

  parts.push('</svg>');
  return parts.join('');
}
