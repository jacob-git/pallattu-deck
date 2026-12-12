import type {
  FlowSequenceArrowStyle,
  FlowSequenceDiagram,
  FlowSequenceFrame,
  FlowSequenceFrameDivider,
  FlowSequenceFrameKind,
  FlowSequenceMessage,
  FlowSequenceNote,
  FlowSequenceNotePlacement,
  FlowSequenceParticipant,
  FlowSequenceParticipantKind,
} from './types.js';

export type DslErrorFactory = (
  message: string,
  line: number,
  column: number,
  code?: string
) => Error;

export interface SequenceDslParseHelpers {
  stripComment: (line: string) => string;
  unquote: (raw: string) => string;
  formatText: (text: string, forceQuote?: boolean) => string;
  createError: DslErrorFactory;
}

interface ActiveFrameEntry {
  id: string;
  kind: FlowSequenceFrameKind;
  label: string;
  startMessageIndex: number;
  openLine: number;
  dividers: FlowSequenceFrameDivider[];
}

const PARTICIPANT_DECL_RE = /^(participant|actor|database|queue|service)\s+(.+)$/i;
const MESSAGE_RE =
  /^([A-Za-z_][A-Za-z0-9_.-]*)\s*(-->>|->>|--\)|-\)|-->|->)([+-])?\s*([A-Za-z_][A-Za-z0-9_.-]*)\s*:\s*(.*)$/;
const FRAME_START_RE = /^(alt|opt|loop|par|critical)(?:\s+(.+))?$/i;
const FRAME_DIVIDER_RE = /^(else|and)(?:\s+(.+))?$/i;
const NOTE_RE = /^note\s+(left of|right of|over)\s+([^:]+):\s*(.*)$/i;
const ACTIVATE_RE = /^(activate|deactivate)\s+([A-Za-z_][A-Za-z0-9_.-]*)$/i;
const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

function parseParticipantSpec(
  rawSpec: string,
  unquote: (raw: string) => string,
  lineNum: number,
  createError: DslErrorFactory
): { id: string; label: string } {
  const trimmed = rawSpec.trim();

  const labelAsId = /^"([^"]+)"\s+as\s+([A-Za-z_][A-Za-z0-9_.-]*)$/i.exec(trimmed);
  if (labelAsId) {
    return {
      id: labelAsId[2]!,
      label: unquote(`"${labelAsId[1]!}"`),
    };
  }

  const idAsQuoted = /^([A-Za-z_][A-Za-z0-9_.-]*)\s+as\s+"([^"]*)"$/i.exec(trimmed);
  if (idAsQuoted) {
    return {
      id: idAsQuoted[1]!,
      label: unquote(`"${idAsQuoted[2]!}"`) || idAsQuoted[1]!,
    };
  }

  const idAsLabel = /^([A-Za-z_][A-Za-z0-9_.-]*)\s+as\s+(.+)$/i.exec(trimmed);
  if (idAsLabel) {
    const label = unquote(idAsLabel[2]!);
    return {
      id: idAsLabel[1]!,
      label: label || idAsLabel[1]!,
    };
  }

  const idQuoted = /^([A-Za-z_][A-Za-z0-9_.-]*)\s+"([^"]*)"$/.exec(trimmed);
  if (idQuoted) {
    return {
      id: idQuoted[1]!,
      label: unquote(`"${idQuoted[2]!}"`) || idQuoted[1]!,
    };
  }

  if (IDENT_RE.test(trimmed)) {
    return { id: trimmed, label: trimmed };
  }

  throw createError(`Invalid sequence participant declaration "${trimmed}".`, lineNum, 1, 'DSL_SYNTAX_ERROR');
}

function mapSequenceArrow(token: string): FlowSequenceArrowStyle {
  switch (token) {
    case '-->>':
    case '-->':
      return 'reply';
    case '-)':
      return 'async';
    case '--)' :
      return 'replyAsync';
    case '->>':
    case '->':
    default:
      return 'sync';
  }
}

function formatSequenceArrow(msg: FlowSequenceMessage): string {
  let op = '->>';
  switch (msg.style ?? 'sync') {
    case 'reply':
      op = '-->>';
      break;
    case 'async':
      op = '-)';
      break;
    case 'replyAsync':
      op = '--)';
      break;
    case 'sync':
    default:
      op = '->>';
      break;
  }
  const suffix = msg.activateTarget ? '+' : msg.deactivateSource ? '-' : '';
  return `${op}${suffix}`;
}

export function parseSequenceDslLines(
  lines: readonly string[],
  startIndex: number,
  helpers: Pick<SequenceDslParseHelpers, 'stripComment' | 'unquote' | 'createError'>
): FlowSequenceDiagram {
  const { stripComment, unquote, createError } = helpers;

  const participantsById = new Map<string, FlowSequenceParticipant>();
  const explicitParticipants = new Set<string>();
  const participantOrder: string[] = [];
  const messages: FlowSequenceMessage[] = [];
  const frames: FlowSequenceFrame[] = [];
  const notes: FlowSequenceNote[] = [];
  const frameStack: ActiveFrameEntry[] = [];
  const pendingActivate = new Map<string, boolean>();
  const pendingDeactivate = new Map<string, boolean>();

  const ensureParticipant = (id: string): void => {
    if (!participantsById.has(id)) {
      participantsById.set(id, { id, label: id, kind: 'participant' });
      participantOrder.push(id);
    }
  };

  for (let idx = startIndex; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const stripped = stripComment(lines[idx]!).trim();
    if (!stripped) continue;

    const partMatch = PARTICIPANT_DECL_RE.exec(stripped);
    if (partMatch) {
      const pKind = partMatch[1]!.toLowerCase() as FlowSequenceParticipantKind;
      const spec = parseParticipantSpec(partMatch[2]!, unquote, lineNum, createError);
      if (explicitParticipants.has(spec.id)) {
        throw createError(`Duplicate participant id "${spec.id}".`, lineNum, 1, 'DUPLICATE_ID');
      }
      explicitParticipants.add(spec.id);
      const existing = participantsById.get(spec.id);
      if (existing) {
        existing.label = spec.label;
        existing.kind = pKind;
      } else {
        participantsById.set(spec.id, { id: spec.id, label: spec.label, kind: pKind });
        participantOrder.push(spec.id);
      }
      continue;
    }

    const frameStartMatch = FRAME_START_RE.exec(stripped);
    if (frameStartMatch) {
      const fKind = frameStartMatch[1]!.toLowerCase() as FlowSequenceFrameKind;
      const label = frameStartMatch[2] ? unquote(frameStartMatch[2]) : '';
      frameStack.push({
        id: `fr${frames.length + frameStack.length + 1}`,
        kind: fKind,
        label,
        startMessageIndex: messages.length,
        openLine: lineNum,
        dividers: [],
      });
      continue;
    }

    const dividerMatch = FRAME_DIVIDER_RE.exec(stripped);
    if (dividerMatch) {
      const top = frameStack[frameStack.length - 1];
      if (!top) {
        throw createError(
          `Unexpected "${dividerMatch[1]!.toLowerCase()}" outside of a sequence frame.`,
          lineNum,
          1,
          'UNEXPECTED_TOKEN'
        );
      }
      const divLabel = dividerMatch[2] ? unquote(dividerMatch[2]) : undefined;
      top.dividers.push(
        divLabel ? { beforeMessageIndex: messages.length, label: divLabel } : { beforeMessageIndex: messages.length }
      );
      continue;
    }

    if (/^end$/i.test(stripped)) {
      const top = frameStack.pop();
      if (!top) {
        throw createError('Unexpected "end" without matching sequence frame.', lineNum, 1, 'UNEXPECTED_TOKEN');
      }
      if (messages.length <= top.startMessageIndex) {
        throw createError(
          `Sequence frame "${top.kind}" must contain at least one message.`,
          top.openLine,
          1,
          'INVALID_SEQUENCE'
        );
      }
      const frame: FlowSequenceFrame = {
        id: top.id,
        kind: top.kind,
        label: top.label,
        startMessageIndex: top.startMessageIndex,
        endMessageIndex: messages.length - 1,
        ...(top.dividers.length > 0 ? { dividers: top.dividers } : {}),
      };
      frames.push(frame);
      continue;
    }

    const noteMatch = NOTE_RE.exec(stripped);
    if (noteMatch) {
      const dirRaw = noteMatch[1]!.toLowerCase();
      const placement: FlowSequenceNotePlacement =
        dirRaw === 'left of' ? 'left' : dirRaw === 'right of' ? 'right' : 'over';
      const targetIds = noteMatch[2]!
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id.length > 0);
      if (targetIds.length === 0 || targetIds.some((id) => !IDENT_RE.test(id))) {
        throw createError(`Invalid participant target in sequence note "${stripped}".`, lineNum, 1);
      }
      for (const pid of targetIds) ensureParticipant(pid);
      notes.push({
        id: `n${notes.length + 1}`,
        placement,
        participants: targetIds,
        afterMessageIndex: messages.length - 1,
        text: unquote(noteMatch[3] ?? ''),
      });
      continue;
    }

    const actMatch = ACTIVATE_RE.exec(stripped);
    if (actMatch) {
      const action = actMatch[1]!.toLowerCase();
      const targetId = actMatch[2]!;
      ensureParticipant(targetId);
      const lastMsg = messages[messages.length - 1];
      if (action === 'activate') {
        if (lastMsg && lastMsg.to === targetId && lastMsg.from !== targetId && !lastMsg.activateTarget) {
          lastMsg.activateTarget = true;
        } else {
          pendingActivate.set(targetId, true);
        }
      } else {
        if (lastMsg && lastMsg.from === targetId && !lastMsg.deactivateSource) {
          lastMsg.deactivateSource = true;
        } else {
          pendingDeactivate.set(targetId, true);
        }
      }
      continue;
    }

    const msgMatch = MESSAGE_RE.exec(stripped);
    if (msgMatch) {
      const from = msgMatch[1]!;
      const arrowToken = msgMatch[2]!;
      const modifier = msgMatch[3];
      const to = msgMatch[4]!;
      const label = unquote(msgMatch[5] ?? '');
      ensureParticipant(from);
      ensureParticipant(to);

      const activateTarget = modifier === '+' || Boolean(pendingActivate.get(to));
      const deactivateSource = modifier === '-' || Boolean(pendingDeactivate.get(from));
      if (activateTarget) pendingActivate.delete(to);
      if (deactivateSource) pendingDeactivate.delete(from);

      const message: FlowSequenceMessage = {
        id: `m${messages.length + 1}`,
        from,
        to,
        label,
        style: mapSequenceArrow(arrowToken),
        ...(activateTarget ? { activateTarget: true } : {}),
        ...(deactivateSource ? { deactivateSource: true } : {}),
      };
      messages.push(message);
      continue;
    }

    throw createError(`Unrecognized sequence statement "${stripped}".`, lineNum, 1);
  }

  if (frameStack.length > 0) {
    const unclosed = frameStack[frameStack.length - 1]!;
    throw createError(
      `Unclosed sequence "${unclosed.kind}" block.`,
      unclosed.openLine,
      1,
      'UNCLOSED_BLOCK'
    );
  }

  return {
    participants: participantOrder.map((id) => participantsById.get(id)!),
    messages,
    ...(frames.length > 0 ? { frames } : {}),
    ...(notes.length > 0 ? { notes } : {}),
  };
}

export function serializeSequenceDsl(
  sequence: FlowSequenceDiagram,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  if (includeHeader) {
    lines.push('sequence');
  }

  for (const p of sequence.participants) {
    const pKind = p.kind ?? 'participant';
    const labelPart = p.label !== p.id ? ` as ${formatText(p.label, true)}` : '';
    lines.push(`${pKind} ${p.id}${labelPart}`);
  }

  const notesByAfterIndex = new Map<number, FlowSequenceNote[]>();
  for (const note of sequence.notes ?? []) {
    const bucket = notesByAfterIndex.get(note.afterMessageIndex) ?? [];
    bucket.push(note);
    notesByAfterIndex.set(note.afterMessageIndex, bucket);
  }

  const framesByStart = new Map<number, FlowSequenceFrame[]>();
  const framesByEnd = new Map<number, FlowSequenceFrame[]>();
  const dividersBefore = new Map<number, Array<{ kind: FlowSequenceFrameKind; label?: string }>>();

  for (const frame of sequence.frames ?? []) {
    const sArr = framesByStart.get(frame.startMessageIndex) ?? [];
    sArr.push(frame);
    framesByStart.set(frame.startMessageIndex, sArr);

    const eArr = framesByEnd.get(frame.endMessageIndex) ?? [];
    eArr.push(frame);
    framesByEnd.set(frame.endMessageIndex, eArr);

    for (const div of frame.dividers ?? []) {
      const dArr = dividersBefore.get(div.beforeMessageIndex) ?? [];
      dArr.push({ kind: frame.kind, label: div.label });
      dividersBefore.set(div.beforeMessageIndex, dArr);
    }
  }

  let frameDepth = 0;
  const emitNote = (note: FlowSequenceNote): void => {
    const indent = '  '.repeat(frameDepth);
    const dir = note.placement === 'left' ? 'left of' : note.placement === 'right' ? 'right of' : 'over';
    lines.push(`${indent}note ${dir} ${note.participants.join(', ')}: ${note.text}`);
  };

  for (const note of notesByAfterIndex.get(-1) ?? []) {
    emitNote(note);
  }

  const messages = sequence.messages ?? [];
  for (let i = 0; i < messages.length; i++) {
    for (const frame of framesByStart.get(i) ?? []) {
      const indent = '  '.repeat(frameDepth);
      const labelPart = frame.label ? ` ${frame.label}` : '';
      lines.push(`${indent}${frame.kind}${labelPart}`);
      frameDepth += 1;
    }

    for (const div of dividersBefore.get(i) ?? []) {
      const indent = '  '.repeat(Math.max(0, frameDepth - 1));
      const kw = div.kind === 'par' ? 'and' : 'else';
      const labelPart = div.label ? ` ${div.label}` : '';
      lines.push(`${indent}${kw}${labelPart}`);
    }

    const msg = messages[i]!;
    const indent = '  '.repeat(frameDepth);
    const arrow = formatSequenceArrow(msg);
    lines.push(`${indent}${msg.from} ${arrow} ${msg.to}: ${msg.label}`);

    for (const note of notesByAfterIndex.get(i) ?? []) {
      emitNote(note);
    }

    const closing = framesByEnd.get(i) ?? [];
    for (let c = closing.length - 1; c >= 0; c--) {
      frameDepth = Math.max(0, frameDepth - 1);
      const indent = '  '.repeat(frameDepth);
      lines.push(`${indent}end`);
    }
  }

  return lines.join('\n');
}
