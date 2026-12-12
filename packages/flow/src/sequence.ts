import { sanitizeFlowColor } from './shapes.js';
import type {
  FlowRect,
  FlowSequenceArrowStyle,
  FlowSequenceDiagram,
  FlowSequenceFrameKind,
  FlowSequenceParticipant,
  FlowSequenceParticipantKind,
} from './types.js';
import type { FlowTheme } from './ui-types.js';

export interface SequenceParticipantLayout {
  participant: FlowSequenceParticipant;
  columnIndex: number;
  centerX: number;
  topBox: FlowRect;
  bottomBox: FlowRect;
  lifelineX: number;
  lifelineTopY: number;
  lifelineBottomY: number;
}

export interface SequenceActivationLayout {
  participantId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
}

export interface SequenceMessageLayout {
  id: string;
  index: number;
  from: string;
  to: string;
  label: string;
  style: FlowSequenceArrowStyle;
  isSelf: boolean;
  y: number;
  fromX: number;
  toX: number;
  svgPath: string;
  labelX: number;
  labelY: number;
}

export interface SequenceFrameLayout {
  id: string;
  kind: FlowSequenceFrameKind;
  label: string;
  rect: FlowRect;
  dividers: Array<{ y: number; label?: string }>;
}

export interface SequenceNoteLayout {
  id: string;
  text: string;
  rect: FlowRect;
}

export interface SequenceDiagramLayout {
  participants: SequenceParticipantLayout[];
  activations: SequenceActivationLayout[];
  messages: SequenceMessageLayout[];
  frames: SequenceFrameLayout[];
  notes: SequenceNoteLayout[];
  bounds: FlowRect;
}

export interface BuildSequenceSvgOptions {
  theme?: FlowTheme;
  padding?: number;
  title?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function layoutSequenceDiagram(sequence: FlowSequenceDiagram): SequenceDiagramLayout {
  const participants = sequence.participants ?? [];
  const messages = sequence.messages ?? [];
  const frames = sequence.frames ?? [];
  const notes = sequence.notes ?? [];

  if (participants.length === 0) {
    return {
      participants: [],
      activations: [],
      messages: [],
      frames: [],
      notes: [],
      bounds: { x: 0, y: 0, width: 240, height: 160 },
    };
  }

  const originX = 48;
  const originY = 28;
  const boxW = 148;
  const boxH = 46;
  const colGap = 212;
  const actWidth = 12;

  const colIndexById = new Map<string, number>();
  const centerXById = new Map<string, number>();
  participants.forEach((p, idx) => {
    colIndexById.set(p.id, idx);
    centerXById.set(p.id, originX + boxW / 2 + idx * colGap);
  });

  const frameStartAtMsg = new Map<number, typeof frames>();
  const frameEndAtMsg = new Map<number, typeof frames>();
  const dividerBeforeMsg = new Map<number, Array<{ frameId: string; label?: string }>>();

  for (const frame of frames) {
    const startIdx = Math.max(0, Math.min(messages.length - 1, frame.startMessageIndex));
    const endIdx = Math.max(startIdx, Math.min(messages.length - 1, frame.endMessageIndex));
    if (messages.length > 0) {
      const sArr = frameStartAtMsg.get(startIdx) ?? [];
      sArr.push(frame);
      frameStartAtMsg.set(startIdx, sArr);

      const eArr = frameEndAtMsg.get(endIdx) ?? [];
      eArr.push(frame);
      frameEndAtMsg.set(endIdx, eArr);

      for (const div of frame.dividers ?? []) {
        const dArr = dividerBeforeMsg.get(div.beforeMessageIndex) ?? [];
        dArr.push({ frameId: frame.id, label: div.label });
        dividerBeforeMsg.set(div.beforeMessageIndex, dArr);
      }
    }
  }

  const notesAfterMsg = new Map<number, typeof notes>();
  for (const note of notes) {
    const bucket = notesAfterMsg.get(note.afterMessageIndex) ?? [];
    bucket.push(note);
    notesAfterMsg.set(note.afterMessageIndex, bucket);
  }

  const noteLayouts: SequenceNoteLayout[] = [];
  const pushNotesForIndex = (msgIndex: number, cursorY: number): number => {
    let y = cursorY;
    const bucket = notesAfterMsg.get(msgIndex) ?? [];
    for (const note of bucket) {
      const noteW = Math.max(136, Math.min(240, note.text.length * 7 + 28));
      const noteH = 38;
      const firstId = note.participants[0];
      const lastId = note.participants[note.participants.length - 1] ?? firstId;
      const x1 = (firstId ? centerXById.get(firstId) : undefined) ?? originX + boxW / 2;
      const x2 = (lastId ? centerXById.get(lastId) : undefined) ?? x1;

      let nx = x1 - noteW / 2;
      if (note.placement === 'left') {
        nx = x1 - noteW - 18;
      } else if (note.placement === 'right') {
        nx = x1 + 18;
      } else {
        nx = (x1 + x2) / 2 - noteW / 2;
      }

      noteLayouts.push({
        id: note.id,
        text: note.text,
        rect: { x: nx, y: y - 16, width: noteW, height: noteH },
      });
      y += noteH + 16;
    }
    return y;
  };

  let cursorY = originY + boxH + 42;
  cursorY = pushNotesForIndex(-1, cursorY);

  const openActivations = new Map<string, Array<{ startY: number; depth: number }>>();
  const activations: SequenceActivationLayout[] = [];
  const messageLayouts: SequenceMessageLayout[] = [];
  const frameTopById = new Map<string, number>();
  const frameBottomById = new Map<string, number>();
  const dividerYsByFrameId = new Map<string, Array<{ y: number; label?: string }>>();

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i]!;
    const startingFrames = frameStartAtMsg.get(i) ?? [];
    for (const fr of startingFrames) {
      frameTopById.set(fr.id, cursorY - 22);
      cursorY += 26;
    }

    const dividersHere = dividerBeforeMsg.get(i) ?? [];
    for (const div of dividersHere) {
      const list = dividerYsByFrameId.get(div.frameId) ?? [];
      list.push({ y: cursorY - 14, label: div.label });
      dividerYsByFrameId.set(div.frameId, list);
      cursorY += 22;
    }

    const fromCenter = centerXById.get(msg.from) ?? originX + boxW / 2;
    const toCenter = centerXById.get(msg.to) ?? fromCenter;
    const isSelf = msg.from === msg.to;
    const rowY = cursorY;

    const fromStack = openActivations.get(msg.from) ?? [];
    const toStack = openActivations.get(msg.to) ?? [];

    const fromOffset =
      fromStack.length > 0
        ? (isSelf ? actWidth / 2 : toCenter >= fromCenter ? actWidth / 2 : -actWidth / 2)
        : 0;

    if (msg.activateTarget && !isSelf) {
      toStack.push({ startY: rowY, depth: toStack.length });
      openActivations.set(msg.to, toStack);
    }

    const toOffset =
      toStack.length > 0
        ? (isSelf ? actWidth / 2 : toCenter >= fromCenter ? -actWidth / 2 : actWidth / 2)
        : 0;

    const fromX = fromCenter + fromOffset;
    const toX = toCenter + toOffset;

    let svgPath: string;
    let labelX: number;
    let labelY: number;
    if (isSelf) {
      const loopW = 46;
      const loopH = 26;
      svgPath = `M ${fromX} ${rowY} L ${fromX + loopW} ${rowY} L ${fromX + loopW} ${rowY + loopH} L ${fromX} ${rowY + loopH}`;
      labelX = fromX + loopW + 10;
      labelY = rowY + loopH / 2;
    } else {
      svgPath = `M ${fromX} ${rowY} L ${toX} ${rowY}`;
      labelX = (fromX + toX) / 2;
      labelY = rowY - 12;
    }

    messageLayouts.push({
      id: msg.id,
      index: i,
      from: msg.from,
      to: msg.to,
      label: msg.label,
      style: msg.style ?? 'sync',
      isSelf,
      y: rowY,
      fromX,
      toX,
      svgPath,
      labelX,
      labelY,
    });

    if (msg.deactivateSource && fromStack.length > 0) {
      const popped = fromStack.pop()!;
      const barCenter = centerXById.get(msg.from) ?? fromCenter;
      activations.push({
        participantId: msg.from,
        x: barCenter - actWidth / 2 + popped.depth * 4,
        y: popped.startY,
        width: actWidth,
        height: Math.max(18, rowY - popped.startY + 6),
        depth: popped.depth,
      });
    }

    cursorY += isSelf ? 58 : 48;
    cursorY = pushNotesForIndex(i, cursorY);

    const endingFrames = frameEndAtMsg.get(i) ?? [];
    for (const fr of endingFrames) {
      frameBottomById.set(fr.id, cursorY - 12);
      cursorY += 16;
    }
  }

  const lifelineBottomY = Math.max(cursorY + 14, originY + boxH + 80);

  // Close any remaining active bars cleanly
  for (const [pid, stack] of openActivations.entries()) {
    const cx = centerXById.get(pid) ?? originX + boxW / 2;
    while (stack.length > 0) {
      const item = stack.pop()!;
      activations.push({
        participantId: pid,
        x: cx - actWidth / 2 + item.depth * 4,
        y: item.startY,
        width: actWidth,
        height: Math.max(20, lifelineBottomY - 14 - item.startY),
        depth: item.depth,
      });
    }
  }

  const participantLayouts: SequenceParticipantLayout[] = participants.map((p, idx) => {
    const cx = centerXById.get(p.id) ?? originX + boxW / 2 + idx * colGap;
    const x = cx - boxW / 2;
    return {
      participant: p,
      columnIndex: idx,
      centerX: cx,
      topBox: { x, y: originY, width: boxW, height: boxH },
      bottomBox: { x, y: lifelineBottomY, width: boxW, height: boxH },
      lifelineX: cx,
      lifelineTopY: originY + boxH,
      lifelineBottomY,
    };
  });

  const frameLayouts: SequenceFrameLayout[] = frames.map((fr) => {
    let minCol = participants.length - 1;
    let maxCol = 0;
    const startIdx = Math.max(0, fr.startMessageIndex);
    const endIdx = Math.min(messages.length - 1, fr.endMessageIndex);
    for (let mi = startIdx; mi <= endIdx; mi++) {
      const m = messages[mi];
      if (!m) continue;
      const c1 = colIndexById.get(m.from) ?? 0;
      const c2 = colIndexById.get(m.to) ?? 0;
      minCol = Math.min(minCol, c1, c2);
      maxCol = Math.max(maxCol, c1, c2);
    }
    if (minCol > maxCol) {
      minCol = 0;
      maxCol = Math.max(0, participants.length - 1);
    }
    const leftX = (participantLayouts[minCol]?.topBox.x ?? originX) - 24;
    const rightBox = participantLayouts[maxCol]?.topBox;
    const rightX = (rightBox ? rightBox.x + rightBox.width : originX + boxW) + 24;
    const topY = frameTopById.get(fr.id) ?? originY + boxH + 16;
    const botY = frameBottomById.get(fr.id) ?? lifelineBottomY - 16;
    return {
      id: fr.id,
      kind: fr.kind,
      label: fr.label ?? '',
      rect: {
        x: leftX,
        y: topY,
        width: Math.max(180, rightX - leftX),
        height: Math.max(44, botY - topY),
      },
      dividers: dividerYsByFrameId.get(fr.id) ?? [],
    };
  });

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const includeRect = (r: FlowRect): void => {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  };

  for (const pl of participantLayouts) {
    includeRect(pl.topBox);
    includeRect(pl.bottomBox);
  }
  for (const fl of frameLayouts) includeRect(fl.rect);
  for (const nl of noteLayouts) includeRect(nl.rect);
  for (const ml of messageLayouts) {
    if (ml.isSelf) {
      maxX = Math.max(maxX, ml.fromX + 120);
    }
  }

  return {
    participants: participantLayouts,
    activations,
    messages: messageLayouts,
    frames: frameLayouts,
    notes: noteLayouts,
    bounds: {
      x: minX,
      y: minY,
      width: Math.max(240, maxX - minX),
      height: Math.max(160, maxY - minY),
    },
  };
}

function participantKindBadge(kind: FlowSequenceParticipantKind | undefined): string | null {
  if (!kind || kind === 'participant') return null;
  return `<<${kind}>>`;
}

export function buildSequenceSvgMarkup(
  sequence: FlowSequenceDiagram,
  options: BuildSequenceSvgOptions = {}
): string {
  const theme: FlowTheme = options.theme ?? 'light';
  const padding = Math.max(16, options.padding ?? 28);
  const layout = layoutSequenceDiagram(sequence);
  const minX = layout.bounds.x - padding;
  const minY = layout.bounds.y - padding;
  const width = Math.max(260, layout.bounds.width + padding * 2);
  const height = Math.max(180, layout.bounds.height + padding * 2);

  const colors =
    theme === 'dark'
      ? {
          bg: '#0f172a',
          boxBg: '#1e293b',
          boxBorder: '#64748b',
          headerBg: '#0f172a',
          text: '#f8fafc',
          textMuted: '#cbd5e1',
          line: '#cbd5e1',
          lifeline: '#64748b',
          actBg: '#1e3a8a',
          actBorder: '#60a5fa',
          frameBg: 'rgba(30, 41, 59, 0.35)',
          frameBorder: '#64748b',
          noteBg: '#334155',
          noteBorder: '#94a3b8',
        }
      : {
          bg: '#ffffff',
          boxBg: '#ffffff',
          boxBorder: '#94a3b8',
          headerBg: '#f1f5f9',
          text: '#0f172a',
          textMuted: '#475569',
          line: '#334155',
          lifeline: '#94a3b8',
          actBg: '#dbeafe',
          actBorder: '#1d4ed8',
          frameBg: 'rgba(248, 250, 252, 0.72)',
          frameBorder: '#94a3b8',
          noteBg: '#fef9c3',
          noteBorder: '#ca8a04',
        };

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(options.title ?? 'Sequence diagram')}">`
  );
  parts.push(
    `<defs>` +
      `<marker id="pf-seq-sync" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${colors.line}"/></marker>` +
      `<marker id="pf-seq-async" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 1 1.5 L 9 5 L 1 8.5" fill="none" stroke="${colors.line}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker>` +
      `</defs>`
  );
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${colors.bg}"/>`);

  // Frames
  for (const fr of layout.frames) {
    const tagW = Math.max(46, fr.kind.length * 8 + 16);
    parts.push(
      `<g data-seq-frame="${escapeXml(fr.id)}">` +
        `<rect x="${fr.rect.x}" y="${fr.rect.y}" width="${fr.rect.width}" height="${fr.rect.height}" rx="6" fill="${colors.frameBg}" stroke="${colors.frameBorder}" stroke-width="1.25"/>` +
        `<polygon points="${fr.rect.x},${fr.rect.y} ${fr.rect.x + tagW},${fr.rect.y} ${fr.rect.x + tagW},${fr.rect.y + 15} ${fr.rect.x + tagW - 7},${fr.rect.y + 21} ${fr.rect.x},${fr.rect.y + 21}" fill="${colors.headerBg}" stroke="${colors.frameBorder}" stroke-width="1"/>` +
        `<text x="${fr.rect.x + 8}" y="${fr.rect.y + 14}" fill="${colors.text}" font-family="system-ui, sans-serif" font-size="11" font-weight="700">${escapeXml(fr.kind)}</text>`
    );
    if (fr.label) {
      parts.push(
        `<text x="${fr.rect.x + tagW + 10}" y="${fr.rect.y + 14}" fill="${colors.textMuted}" font-family="system-ui, sans-serif" font-size="11" font-weight="600">[${escapeXml(fr.label)}]</text>`
      );
    }
    for (const div of fr.dividers) {
      parts.push(
        `<line x1="${fr.rect.x}" y1="${div.y}" x2="${fr.rect.x + fr.rect.width}" y2="${div.y}" stroke="${colors.frameBorder}" stroke-width="1" stroke-dasharray="5 4"/>`
      );
      if (div.label) {
        parts.push(
          `<text x="${fr.rect.x + 12}" y="${div.y + 14}" fill="${colors.textMuted}" font-family="system-ui, sans-serif" font-size="11" font-weight="600">[${escapeXml(div.label)}]</text>`
        );
      }
    }
    parts.push('</g>');
  }

  // Lifelines
  for (const pl of layout.participants) {
    parts.push(
      `<line x1="${pl.lifelineX}" y1="${pl.lifelineTopY}" x2="${pl.lifelineX}" y2="${pl.lifelineBottomY}" stroke="${colors.lifeline}" stroke-width="1.5" stroke-dasharray="6 4"/>`
    );
  }

  // Activations
  for (const act of layout.activations) {
    parts.push(
      `<rect data-seq-activation="${escapeXml(act.participantId)}" x="${act.x}" y="${act.y}" width="${act.width}" height="${act.height}" rx="2" fill="${colors.actBg}" stroke="${colors.actBorder}" stroke-width="1.25"/>`
    );
  }

  // Participant header + footer boxes
  for (const pl of layout.participants) {
    const stroke = sanitizeFlowColor(pl.participant.color) ?? colors.boxBorder;
    const badge = participantKindBadge(pl.participant.kind);
    const drawBox = (box: FlowRect): void => {
      parts.push(
        `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="8" fill="${colors.boxBg}" stroke="${stroke}" stroke-width="1.5"/>`
      );
      if (badge) {
        parts.push(
          `<text x="${box.x + box.width / 2}" y="${box.y + 16}" fill="${colors.textMuted}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="10" font-weight="600">${escapeXml(badge)}</text>` +
            `<text x="${box.x + box.width / 2}" y="${box.y + 33}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700">${escapeXml(pl.participant.label)}</text>`
        );
      } else {
        parts.push(
          `<text x="${box.x + box.width / 2}" y="${box.y + 27}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700">${escapeXml(pl.participant.label)}</text>`
        );
      }
    };
    parts.push(`<g data-seq-participant="${escapeXml(pl.participant.id)}">`);
    drawBox(pl.topBox);
    drawBox(pl.bottomBox);
    parts.push('</g>');
  }

  // Notes
  for (const note of layout.notes) {
    parts.push(
      `<g data-seq-note="${escapeXml(note.id)}">` +
        `<rect x="${note.rect.x}" y="${note.rect.y}" width="${note.rect.width}" height="${note.rect.height}" rx="5" fill="${colors.noteBg}" stroke="${colors.noteBorder}" stroke-width="1.25"/>` +
        `<text x="${note.rect.x + note.rect.width / 2}" y="${note.rect.y + 23}" fill="${colors.text}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="500">${escapeXml(note.text)}</text>` +
        `</g>`
    );
  }

  // Messages
  for (const msg of layout.messages) {
    const dashed = msg.style === 'reply' || msg.style === 'replyAsync' ? ' stroke-dasharray="6 4"' : '';
    const markerId = msg.style === 'async' || msg.style === 'replyAsync' ? 'pf-seq-async' : 'pf-seq-sync';
    const anchor = msg.isSelf ? 'start' : 'middle';
    parts.push(
      `<g data-seq-message="${escapeXml(msg.id)}">` +
        `<path d="${msg.svgPath}" fill="none" stroke="${colors.line}" stroke-width="1.75"${dashed} marker-end="url(#${markerId})"/>` +
        `<text x="${msg.labelX}" y="${msg.labelY}" fill="${colors.text}" text-anchor="${anchor}" font-family="system-ui, sans-serif" font-size="11.5" font-weight="500">${escapeXml(msg.label)}</text>` +
        `</g>`
    );
  }

  parts.push('</svg>');
  return parts.join('');
}
