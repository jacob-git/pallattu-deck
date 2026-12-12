import { parseBpmnDslLines } from './dsl-bpmn.js';
import { parseC4DslLines } from './dsl-c4.js';
import { parseDeployDslLines } from './dsl-deploy.js';
import { parseGitGraphDslLines } from './dsl-gitgraph.js';
import { parseJourneyDslLines } from './dsl-journey.js';
import { parsePacketDslLines } from './dsl-packet.js';
import { parseQuadrantDslLines } from './dsl-quadrant.js';
import { parseReqDslLines } from './dsl-req.js';
import { parseSequenceDslLines } from './dsl-sequence.js';
import { parseTimelineDslLines } from './dsl-timeline.js';
import { parseUseCaseDslLines } from './dsl-usecase.js';
import { autoLayoutFlowGraph } from './layout.js';
import type {
  FlowAutoLayoutOptions,
  FlowAutoLayoutResult,
  FlowClassMember,
  FlowClassVisibility,
  FlowEdge,
  FlowEdgeLineStyle,
  FlowEdgeMarker,
  FlowEdgeRouting,
  FlowEdgeStrokeWidth,
  FlowEntityField,
  FlowGraphConfig,
  FlowGroup,
  FlowLayoutDirection,
  FlowLayoutMode,
  FlowNode,
  FlowNodeShape,
} from './types.js';
import { validateFlowGraph } from './validate.js';

export type FlowDiagramKind =
  | 'flow'
  | 'state'
  | 'er'
  | 'class'
  | 'architecture'
  | 'mindmap'
  | 'sequence'
  | 'swimlane'
  | 'orgchart'
  | 'gitgraph'
  | 'timeline'
  | 'journey'
  | 'c4'
  | 'deploy'
  | 'packet'
  | 'bpmn'
  | 'req'
  | 'quadrant'
  | 'usecase';

export class FlowDslError extends Error {
  readonly line: number;
  readonly column: number;
  readonly code: string;

  constructor(message: string, line: number, column: number, code = 'DSL_SYNTAX_ERROR') {
    super(`Line ${line}:${column}: ${message}`);
    this.name = 'FlowDslError';
    this.line = line;
    this.column = column;
    this.code = code;
  }
}

export interface ParseFlowDslOptions {
  autoLayout?: boolean;
  layoutOptions?: FlowAutoLayoutOptions;
  defaultDirection?: FlowLayoutDirection;
  defaultRouting?: FlowEdgeRouting;
}

export interface ParseFlowDslResult {
  kind: FlowDiagramKind;
  config: FlowGraphConfig;
  layout?: FlowAutoLayoutResult;
}

interface ActiveGroupFrame {
  id: string;
  closeStyle: 'brace' | 'end';
  openLine: number;
}

interface ParsedNodeToken {
  nodeId: string;
  label?: string;
  subtitle?: string;
  shape?: FlowNodeShape;
  nodeType?: string;
  explicitLabel: boolean;
  explicitShape: boolean;
  isTerminal: boolean;
  nextIndex: number;
}

interface ParsedEdgeOp {
  lineStyle: FlowEdgeLineStyle;
  strokeWidth: FlowEdgeStrokeWidth;
  markerStart: FlowEdgeMarker;
  markerEnd: FlowEdgeMarker;
  label?: string;
  sourceLabel?: string;
  targetLabel?: string;
  nextIndex: number;
}

const VALID_DIRECTIONS = new Set(['LR', 'RL', 'TB', 'BT', 'TD']);
const NODE_ID_RE = /^[A-Za-z_][A-Za-z0-9_.-]*/;
const ENTITY_KEYWORDS = new Set(['PK', 'FK', 'UK']);

function normalizeDirection(raw: string): FlowLayoutDirection {
  const upper = raw.toUpperCase();
  if (upper === 'TD') return 'TB';
  if (upper === 'LR' || upper === 'RL' || upper === 'TB' || upper === 'BT') {
    return upper;
  }
  return 'LR';
}

function stripLineComment(line: string): string {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('%%')) {
    return '';
  }
  let inQuotes = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && ch === '%' && line[i + 1] === '%') {
      return line.slice(0, i);
    }
  }
  return line;
}

function unquoteText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  return trimmed;
}

function slugifyId(label: string, fallbackPrefix: string, existing: ReadonlySet<string>): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || fallbackPrefix;
  let candidate = base;
  let n = 2;
  while (existing.has(candidate)) {
    candidate = `${base}_${n}`;
    n += 1;
  }
  return candidate;
}

function skipWs(str: string, index: number): number {
  let i = index;
  while (i < str.length && (str[i] === ' ' || str[i] === '\t')) i += 1;
  return i;
}

function scanUntilDelimiter(
  str: string,
  startIdx: number,
  closing: string,
  lineNum: number
): { content: string; nextIndex: number } {
  let inQuotes = false;
  let escaped = false;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && str.startsWith(closing, i)) {
      return {
        content: unquoteText(str.slice(startIdx, i)),
        nextIndex: i + closing.length,
      };
    }
  }
  throw new FlowDslError(`Expected closing "${closing}" for node label.`, lineNum, startIdx + 1, 'UNCLOSED_DELIMITER');
}

function parseNodeToken(
  str: string,
  startIdx: number,
  lineNum: number,
  role: 'source' | 'target'
): ParsedNodeToken | null {
  const idx = skipWs(str, startIdx);
  if (idx >= str.length) return null;

  if (str.startsWith('[*]', idx)) {
    const terminalId = role === 'source' ? '__start__' : '__end__';
    return {
      nodeId: terminalId,
      label: role === 'source' ? 'Start' : 'End',
      shape: 'circle',
      nodeType: role === 'source' ? 'start' : 'end',
      explicitLabel: true,
      explicitShape: true,
      isTerminal: true,
      nextIndex: idx + 3,
    };
  }

  const idMatch = NODE_ID_RE.exec(str.slice(idx));
  if (!idMatch) return null;
  const nodeId = idMatch[0];
  let cursor = idx + nodeId.length;

  let shape: FlowNodeShape | undefined;
  let label: string | undefined;
  let subtitle: string | undefined;
  let explicitLabel = false;
  let explicitShape = false;

  const delimiters: Array<{ open: string; close: string; shape: FlowNodeShape }> = [
    { open: '[(', close: ')]', shape: 'cylinder' },
    { open: '([', close: '])', shape: 'stadium' },
    { open: '((', close: '))', shape: 'circle' },
    { open: '{{', close: '}}', shape: 'hexagon' },
    { open: '[', close: ']', shape: 'rect' },
    { open: '(', close: ')', shape: 'rounded' },
    { open: '{', close: '}', shape: 'diamond' },
  ];

  for (const delim of delimiters) {
    if (str.startsWith(delim.open, cursor)) {
      const scanned = scanUntilDelimiter(str, cursor + delim.open.length, delim.close, lineNum);
      shape = delim.shape;
      const rawContent = scanned.content || nodeId;
      const barIdx = rawContent.indexOf('|');
      if (barIdx > 0 && barIdx < rawContent.length - 1) {
        const left = rawContent.slice(0, barIdx).trim();
        const right = rawContent.slice(barIdx + 1).trim();
        if (left && right) {
          label = left;
          subtitle = right;
        } else {
          label = rawContent;
        }
      } else {
        label = rawContent;
      }
      explicitLabel = true;
      explicitShape = true;
      cursor = scanned.nextIndex;
      break;
    }
  }

  let nodeType: string | undefined;
  if (str.startsWith('::', cursor)) {
    const typeMatch = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(str.slice(cursor + 2));
    if (!typeMatch) {
      throw new FlowDslError('Expected node type identifier after "::".', lineNum, cursor + 3);
    }
    nodeType = typeMatch[0];
    cursor += 2 + nodeType.length;
  }

  return {
    nodeId,
    label,
    subtitle,
    shape,
    nodeType,
    explicitLabel,
    explicitShape,
    isTerminal: false,
    nextIndex: cursor,
  };
}

function erLeftMarker(raw: string): { marker: FlowEdgeMarker; label: string } | null {
  switch (raw) {
    case '||':
      return { marker: 'one', label: '1' };
    case '|o':
    case 'o|':
      return { marker: 'zeroOrOne', label: '0..1' };
    case '}|':
    case '|{':
      return { marker: 'many', label: '1..*' };
    case '}o':
    case 'o{':
      return { marker: 'zeroOrMany', label: '0..*' };
    default:
      return null;
  }
}

function parsePipeLabel(
  str: string,
  startIdx: number,
  lineNum: number
): { label?: string; nextIndex: number } {
  const idx = skipWs(str, startIdx);
  if (str[idx] !== '|') return { nextIndex: startIdx };
  const scanned = scanUntilDelimiter(str, idx + 1, '|', lineNum);
  return { label: scanned.content, nextIndex: scanned.nextIndex };
}

function parseEdgeOp(
  str: string,
  startIdx: number,
  lineNum: number
): ParsedEdgeOp | null {
  const idx = skipWs(str, startIdx);
  if (idx >= str.length) return null;
  const rest = str.slice(idx);

  // ER cardinality operator: (|| | |o | o| | }| | |{ | }o | o{) (-- | ..) (same)
  const erMatch = /^(\|\||\|o|o\||\}\||\|\{|\}o|o\{)(--|\.\.)(\|\||\|o|o\||\}\||\|\{|\}o|o\{)/.exec(rest);
  if (erMatch) {
    const left = erLeftMarker(erMatch[1]!);
    const right = erLeftMarker(erMatch[3]!);
    if (left && right) {
      const pipe = parsePipeLabel(str, idx + erMatch[0].length, lineNum);
      return {
        lineStyle: erMatch[2] === '..' ? 'dashed' : 'solid',
        strokeWidth: 'normal',
        markerStart: left.marker,
        markerEnd: right.marker,
        sourceLabel: left.label,
        targetLabel: right.label,
        label: pipe.label,
        nextIndex: pipe.nextIndex,
      };
    }
  }

  // Inline label arrows: -- text --> , -. text .-> , == text ==>
  const inlineSolid = /^--\s+(.+?)\s+-->/.exec(rest);
  if (inlineSolid) {
    return {
      lineStyle: 'solid',
      strokeWidth: 'normal',
      markerStart: 'none',
      markerEnd: 'arrow',
      label: unquoteText(inlineSolid[1]!),
      nextIndex: idx + inlineSolid[0].length,
    };
  }
  const inlineDashed = /^-\.\s+(.+?)\s+\.->/.exec(rest);
  if (inlineDashed) {
    return {
      lineStyle: 'dashed',
      strokeWidth: 'normal',
      markerStart: 'none',
      markerEnd: 'arrow',
      label: unquoteText(inlineDashed[1]!),
      nextIndex: idx + inlineDashed[0].length,
    };
  }
  const inlineThick = /^==\s+(.+?)\s+==>/.exec(rest);
  if (inlineThick) {
    return {
      lineStyle: 'solid',
      strokeWidth: 'thick',
      markerStart: 'none',
      markerEnd: 'arrow',
      label: unquoteText(inlineThick[1]!),
      nextIndex: idx + inlineThick[0].length,
    };
  }

  const fixedOps: Array<{
    token: string;
    lineStyle: FlowEdgeLineStyle;
    strokeWidth: FlowEdgeStrokeWidth;
    markerStart: FlowEdgeMarker;
    markerEnd: FlowEdgeMarker;
  }> = [
    { token: '<==>', lineStyle: 'solid', strokeWidth: 'thick', markerStart: 'arrow', markerEnd: 'arrow' },
    { token: '<-->', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'arrow', markerEnd: 'arrow' },
    { token: '<-.->', lineStyle: 'dashed', strokeWidth: 'normal', markerStart: 'arrow', markerEnd: 'arrow' },
    { token: '<|--', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'openTriangle', markerEnd: 'none' },
    { token: '--|>', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'openTriangle' },
    { token: '<|..', lineStyle: 'dashed', strokeWidth: 'normal', markerStart: 'openTriangle', markerEnd: 'none' },
    { token: '..|>', lineStyle: 'dashed', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'openTriangle' },
    { token: '*--', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'diamond', markerEnd: 'none' },
    { token: 'o--', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'openDiamond', markerEnd: 'none' },
    { token: '-.->', lineStyle: 'dashed', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'arrow' },
    { token: '-.-', lineStyle: 'dashed', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'none' },
    { token: '==>', lineStyle: 'solid', strokeWidth: 'thick', markerStart: 'none', markerEnd: 'arrow' },
    { token: '===', lineStyle: 'solid', strokeWidth: 'thick', markerStart: 'none', markerEnd: 'none' },
    { token: '-->', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'arrow' },
    { token: '---', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'none' },
    { token: '..>', lineStyle: 'dotted', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'arrow' },
    { token: '...', lineStyle: 'dotted', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'none' },
    { token: '--o', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'circle' },
    { token: '--*', lineStyle: 'solid', strokeWidth: 'normal', markerStart: 'none', markerEnd: 'diamond' },
  ];

  for (const op of fixedOps) {
    if (rest.startsWith(op.token)) {
      const pipe = parsePipeLabel(str, idx + op.token.length, lineNum);
      return {
        lineStyle: op.lineStyle,
        strokeWidth: op.strokeWidth,
        markerStart: op.markerStart,
        markerEnd: op.markerEnd,
        label: pipe.label,
        nextIndex: pipe.nextIndex,
      };
    }
  }

  return null;
}

function parseEntityFieldLine(raw: string, lineNum: number): FlowEntityField {
  const clean = raw.replace(/[,;]\s*$/, '').trim();
  const tokens = clean.match(/"[^"]*"|\S+/g);
  if (!tokens || tokens.length === 0) {
    throw new FlowDslError('Empty entity field declaration.', lineNum, 1);
  }

  const unquoted = tokens.map((t) => unquoteText(t));
  let key: 'PK' | 'FK' | 'UK' | undefined;
  const remaining: string[] = [];
  for (const tok of unquoted) {
    const upper = tok.toUpperCase();
    if (!key && ENTITY_KEYWORDS.has(upper)) {
      key = upper as 'PK' | 'FK' | 'UK';
    } else {
      remaining.push(tok);
    }
  }

  if (remaining.length === 0) {
    throw new FlowDslError('Entity field is missing a field name.', lineNum, 1);
  }

  let name = remaining[0]!;
  let type = remaining.length > 1 ? remaining.slice(1).join(' ') : undefined;
  let nullable = false;

  if (name.endsWith('?')) {
    name = name.slice(0, -1);
    nullable = true;
  }
  if (type && type.endsWith('?')) {
    type = type.slice(0, -1);
    nullable = true;
  }

  // If type-first order looks like `uuid id` when a key is present at the end (e.g. `string email UK`)
  // or explicit type+name when 2 tokens exist and last original token was PK/FK/UK:
  if (key && remaining.length === 2 && unquoted.length === 3 && ENTITY_KEYWORDS.has(unquoted[2]!.toUpperCase())) {
    const typeCandidate = remaining[0]!;
    const nameCandidate = remaining[1]!;
    type = typeCandidate;
    name = nameCandidate;
  }

  if (!name) {
    throw new FlowDslError('Entity field name cannot be empty.', lineNum, 1);
  }

  const field: FlowEntityField = { name };
  if (type) field.type = type;
  if (key) field.key = key;
  if (nullable) field.nullable = true;
  return field;
}

const CLASS_VISIBILITY_SET = new Set<string>(['+', '-', '#', '~']);

function parseClassMemberLine(
  raw: string,
  lineNum: number
): { kind: 'attribute' | 'method'; member: FlowClassMember } {
  let rest = raw.replace(/[,;]\s*$/, '').trim();
  if (!rest) {
    throw new FlowDslError('Empty class member declaration.', lineNum, 1);
  }

  let visibility: FlowClassVisibility | undefined;
  const firstChar = rest[0];
  if (firstChar && CLASS_VISIBILITY_SET.has(firstChar)) {
    visibility = firstChar as FlowClassVisibility;
    rest = rest.slice(1).trim();
  }

  let isStatic = false;
  if (/^static\s+/i.test(rest)) {
    isStatic = true;
    rest = rest.replace(/^static\s+/i, '').trim();
  } else if (rest.endsWith('$')) {
    isStatic = true;
    rest = rest.slice(0, -1).trim();
  }

  const methodMatch = /^([A-Za-z_][A-Za-z0-9_.-]*)\(([^)]*)\)(?:\s*:\s*(.+))?$/.exec(rest);
  if (methodMatch) {
    const member: FlowClassMember = {
      name: methodMatch[1]!,
      params: methodMatch[2]!.trim(),
    };
    if (visibility) member.visibility = visibility;
    if (methodMatch[3]?.trim()) member.type = methodMatch[3].trim();
    if (isStatic) member.static = true;
    return { kind: 'method', member };
  }

  const colonMatch = /^([A-Za-z_][A-Za-z0-9_.-]*)\s*:\s*(.+)$/.exec(rest);
  if (colonMatch) {
    const member: FlowClassMember = {
      name: colonMatch[1]!,
      type: colonMatch[2]!.trim(),
    };
    if (visibility) member.visibility = visibility;
    if (isStatic) member.static = true;
    return { kind: 'attribute', member };
  }

  const spaceParts = rest.split(/\s+/);
  if (spaceParts.length === 2) {
    const member: FlowClassMember = {
      name: spaceParts[1]!,
      type: spaceParts[0]!,
    };
    if (visibility) member.visibility = visibility;
    if (isStatic) member.static = true;
    return { kind: 'attribute', member };
  }

  if (spaceParts.length === 1 && spaceParts[0]) {
    const member: FlowClassMember = { name: spaceParts[0] };
    if (visibility) member.visibility = visibility;
    if (isStatic) member.static = true;
    return { kind: 'attribute', member };
  }

  throw new FlowDslError(`Invalid class member "${raw}".`, lineNum, 1);
}

function measureIndent(rawLine: string): number {
  let indent = 0;
  for (let i = 0; i < rawLine.length; i++) {
    const ch = rawLine[i];
    if (ch === ' ') indent += 1;
    else if (ch === '\t') indent += 2;
    else break;
  }
  return indent;
}

function parseGroupHeader(
  rest: string,
  kind: 'group' | 'subgraph' | 'lane',
  existingGroupIds: ReadonlySet<string>,
  lineNum: number
): { id: string; label: string; braceStyle: 'brace' | 'end' } {
  let body = rest.trim();
  let braceStyle: 'brace' | 'end' = kind === 'subgraph' ? 'end' : 'brace';
  if (body.endsWith('{')) {
    braceStyle = 'brace';
    body = body.slice(0, -1).trim();
  } else if (kind === 'group' || kind === 'lane') {
    throw new FlowDslError(`Expected "{" to open ${kind} block.`, lineNum, rest.length + 1);
  }

  if (!body) {
    throw new FlowDslError(`Expected ${kind} identifier or label.`, lineNum, 1);
  }

  if (body.startsWith('"')) {
    const label = unquoteText(body);
    const id = slugifyId(label, 'group', existingGroupIds);
    return { id, label, braceStyle };
  }

  // Check `id [Label]` or `id "Label"` or `id`
  const idMatch = NODE_ID_RE.exec(body);
  if (!idMatch) {
    throw new FlowDslError(`Invalid ${kind} identifier "${body}".`, lineNum, 1);
  }
  const id = idMatch[0];
  const trailing = body.slice(id.length).trim();
  if (!trailing) {
    return { id, label: id, braceStyle };
  }
  if (trailing.startsWith('[') && trailing.endsWith(']')) {
    return { id, label: unquoteText(trailing.slice(1, -1)) || id, braceStyle };
  }
  if (trailing.startsWith('"') && trailing.endsWith('"')) {
    return { id, label: unquoteText(trailing) || id, braceStyle };
  }
  return { id, label: trailing, braceStyle };
}

export function parseFlowDsl(
  source: string,
  options: ParseFlowDslOptions = {}
): ParseFlowDslResult {
  const lines = source.split(/\r?\n/);
  let kind: FlowDiagramKind = 'flow';
  let layoutMode: FlowLayoutMode | undefined;
  let direction: FlowLayoutDirection = options.defaultDirection ?? 'LR';
  let directionExplicit = options.defaultDirection !== undefined;
  let headerSeen = false;

  const nodesById = new Map<string, FlowNode>();
  const nodeOrder: string[] = [];
  const groups: FlowGroup[] = [];
  const groupIds = new Set<string>();
  const groupStack: ActiveGroupFrame[] = [];
  const edges: FlowEdge[] = [];
  const edgeKeys = new Set<string>();

  let activeEntity: { nodeId: string; openLine: number } | null = null;
  let activeClass: { nodeId: string; openLine: number } | null = null;
  const mindmapStack: Array<{ indent: number; nodeId: string }> = [];
  const usedMindmapIds = new Set<string>();

  const currentGroupId = (): string | undefined =>
    groupStack.length > 0 ? groupStack[groupStack.length - 1]!.id : undefined;

  const upsertNode = (token: ParsedNodeToken): FlowNode => {
    const existing = nodesById.get(token.nodeId);
    const activeGroup = currentGroupId();
    if (existing) {
      if (token.explicitLabel && token.label) existing.label = token.label;
      if (token.subtitle) existing.subtitle = token.subtitle;
      if (token.explicitShape && token.shape) existing.shape = token.shape;
      if (token.nodeType) existing.type = token.nodeType;
      if (!existing.groupId && activeGroup && !token.isTerminal) {
        existing.groupId = activeGroup;
      }
      return existing;
    }

    const node: FlowNode = {
      id: token.nodeId,
      label: token.label ?? token.nodeId,
      shape: token.shape ?? 'rounded',
      x: 0,
      y: 0,
    };
    if (token.subtitle) node.subtitle = token.subtitle;
    if (token.isTerminal) {
      node.width = 56;
      node.height = 56;
    }
    if (token.nodeType) node.type = token.nodeType;
    if (activeGroup && !token.isTerminal) node.groupId = activeGroup;
    nodesById.set(node.id, node);
    nodeOrder.push(node.id);
    usedMindmapIds.add(node.id);
    return node;
  };

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineNum = lineIdx + 1;
    const rawNoComment = stripLineComment(lines[lineIdx]!);
    const stripped = rawNoComment.trim();
    if (!stripped) continue;

    // Inside entity block
    if (activeEntity) {
      if (stripped === '}') {
        activeEntity = null;
        continue;
      }
      const field = parseEntityFieldLine(stripped, lineNum);
      const entityNode = nodesById.get(activeEntity.nodeId);
      if (entityNode) {
        entityNode.fields = [...(entityNode.fields ?? []), field];
      }
      continue;
    }

    // Inside class block
    if (activeClass) {
      if (stripped === '}') {
        activeClass = null;
        continue;
      }
      const clsNode = nodesById.get(activeClass.nodeId);
      const stereoMatch = /^<<([^>]+)>>$/.exec(stripped);
      if (stereoMatch) {
        if (clsNode) clsNode.stereotype = stereoMatch[1]!.trim();
        continue;
      }
      const parsedMem = parseClassMemberLine(stripped, lineNum);
      if (clsNode) {
        if (parsedMem.kind === 'method') {
          clsNode.methods = [...(clsNode.methods ?? []), parsedMem.member];
        } else {
          clsNode.attributes = [...(clsNode.attributes ?? []), parsedMem.member];
        }
      }
      continue;
    }

    // Check diagram header on first meaningful line
    if (!headerSeen) {
      headerSeen = true;
      const headerMatch =
        /^(flow|flowchart|graph|state|er|class|arch|architecture|mindmap|sequence|sequenceDiagram|swimlane|orgchart|gitgraph|gitGraph|timeline|journey|c4|c4context|c4container|c4component|deploy|infra|topology|packet|packet-beta|bpmn|req|requirement|requirementDiagram|sysml|quadrant|quadrantChart|usecase|usecaseDiagram)(?:\s+([A-Za-z]{2}))?$/i.exec(
          stripped
        );
      if (headerMatch) {
        const kw = headerMatch[1]!.toLowerCase();
        if (kw === 'quadrant' || kw === 'quadrantchart') {
          const quadrant = parseQuadrantDslLines(lines, lineIdx + 1, {
            stripComment: stripLineComment,
            unquote: unquoteText,
            createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
          });
          const qConfig: FlowGraphConfig = {
            schemaVersion: 1,
            direction,
            nodes: [],
            edges: [],
            quadrant,
          };
          const qValidation = validateFlowGraph(qConfig);
          if (!qValidation.valid) {
            const first = qValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          return { kind: 'quadrant', config: qConfig };
        }
        if (kw === 'usecase' || kw === 'usecasediagram') {
          const explicitDir = headerMatch[2]?.toUpperCase();
          if (
            explicitDir &&
            explicitDir !== 'LR' &&
            explicitDir !== 'RL' &&
            explicitDir !== 'TB' &&
            explicitDir !== 'BT'
          ) {
            throw new FlowDslError(
              `Invalid usecase layout direction "${headerMatch[2]}". Expected LR, RL, TB, or BT.`,
              lineNum,
              1
            );
          }
          const ucParsed = parseUseCaseDslLines(
            lines,
            lineIdx + 1,
            {
              stripComment: stripLineComment,
              unquote: unquoteText,
              createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
            },
            (explicitDir as FlowLayoutDirection | undefined) ?? 'LR'
          );
          const ucConfig: FlowGraphConfig = {
            schemaVersion: 1,
            ...(ucParsed.title ? { title: ucParsed.title } : {}),
            direction: ucParsed.direction,
            nodes: ucParsed.nodes,
            edges: ucParsed.edges,
            ...(ucParsed.groups.length > 0 ? { groups: ucParsed.groups } : {}),
          };
          const ucValidation = validateFlowGraph(ucConfig);
          if (!ucValidation.valid) {
            const first = ucValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          if (options.autoLayout === false) {
            return { kind: 'usecase', config: ucConfig };
          }
          const ucLayout = autoLayoutFlowGraph(
            ucConfig.nodes,
            ucConfig.edges,
            {
              direction: ucParsed.direction,
              ...options.layoutOptions,
            },
            ucConfig.groups
          );
          return {
            kind: 'usecase',
            config: {
              ...ucConfig,
              nodes: ucLayout.nodes,
            },
            layout: ucLayout,
          };
        }
        if (kw === 'req' || kw === 'requirement' || kw === 'requirementdiagram' || kw === 'sysml') {
          const explicitDir = headerMatch[2]?.toUpperCase();
          if (
            explicitDir &&
            explicitDir !== 'LR' &&
            explicitDir !== 'RL' &&
            explicitDir !== 'TB' &&
            explicitDir !== 'BT'
          ) {
            throw new FlowDslError(
              `Invalid requirement layout direction "${headerMatch[2]}". Expected LR, RL, TB, or BT.`,
              lineNum,
              1
            );
          }
          const reqParsed = parseReqDslLines(
            lines,
            lineIdx + 1,
            {
              stripComment: stripLineComment,
              unquote: unquoteText,
              createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
            },
            (explicitDir as FlowLayoutDirection | undefined) ?? 'TB'
          );
          const reqConfig: FlowGraphConfig = {
            schemaVersion: 1,
            ...(reqParsed.title ? { title: reqParsed.title } : {}),
            direction: reqParsed.direction,
            nodes: reqParsed.nodes,
            edges: reqParsed.edges,
            ...(reqParsed.groups.length > 0 ? { groups: reqParsed.groups } : {}),
          };
          const reqValidation = validateFlowGraph(reqConfig);
          if (!reqValidation.valid) {
            const first = reqValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          if (options.autoLayout === false) {
            return { kind: 'req', config: reqConfig };
          }
          const reqLayout = autoLayoutFlowGraph(
            reqConfig.nodes,
            reqConfig.edges,
            {
              direction: reqParsed.direction,
              ...options.layoutOptions,
            },
            reqConfig.groups
          );
          return {
            kind: 'req',
            config: {
              ...reqConfig,
              nodes: reqLayout.nodes,
            },
            layout: reqLayout,
          };
        }
        if (kw === 'bpmn') {
          const explicitDir = headerMatch[2]?.toUpperCase();
          if (
            explicitDir &&
            explicitDir !== 'LR' &&
            explicitDir !== 'RL' &&
            explicitDir !== 'TB' &&
            explicitDir !== 'BT'
          ) {
            throw new FlowDslError(
              `Invalid BPMN layout direction "${headerMatch[2]}". Expected LR, RL, TB, or BT.`,
              lineNum,
              1
            );
          }
          const bpmnParsed = parseBpmnDslLines(
            lines,
            lineIdx + 1,
            {
              stripComment: stripLineComment,
              unquote: unquoteText,
              createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
            },
            (explicitDir as FlowLayoutDirection | undefined) ?? 'LR'
          );
          const bpmnConfig: FlowGraphConfig = {
            schemaVersion: 1,
            ...(bpmnParsed.title ? { title: bpmnParsed.title } : {}),
            direction: bpmnParsed.direction,
            ...(bpmnParsed.layoutMode ? { layoutMode: bpmnParsed.layoutMode } : {}),
            nodes: bpmnParsed.nodes,
            edges: bpmnParsed.edges,
            ...(bpmnParsed.groups.length > 0 ? { groups: bpmnParsed.groups } : {}),
          };
          const bpmnValidation = validateFlowGraph(bpmnConfig);
          if (!bpmnValidation.valid) {
            const first = bpmnValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          if (options.autoLayout === false) {
            return { kind: 'bpmn', config: bpmnConfig };
          }
          const bpmnLayout = autoLayoutFlowGraph(
            bpmnConfig.nodes,
            bpmnConfig.edges,
            {
              direction: bpmnParsed.direction,
              ...(bpmnParsed.layoutMode ? { layoutMode: bpmnParsed.layoutMode } : {}),
              ...options.layoutOptions,
            },
            bpmnConfig.groups
          );
          return {
            kind: 'bpmn',
            config: {
              ...bpmnConfig,
              nodes: bpmnLayout.nodes,
            },
            layout: bpmnLayout,
          };
        }
        if (kw === 'packet' || kw === 'packet-beta') {
          const packet = parsePacketDslLines(lines, lineIdx + 1, {
            stripComment: stripLineComment,
            unquote: unquoteText,
            createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
          });
          const pktConfig: FlowGraphConfig = {
            schemaVersion: 1,
            direction,
            nodes: [],
            edges: [],
            packet,
          };
          const pktValidation = validateFlowGraph(pktConfig);
          if (!pktValidation.valid) {
            const first = pktValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          return { kind: 'packet', config: pktConfig };
        }
        if (kw === 'deploy' || kw === 'infra' || kw === 'topology') {
          const explicitDir = headerMatch[2]?.toUpperCase();
          if (
            explicitDir &&
            explicitDir !== 'LR' &&
            explicitDir !== 'RL' &&
            explicitDir !== 'TB' &&
            explicitDir !== 'BT'
          ) {
            throw new FlowDslError(
              `Invalid deploy layout direction "${headerMatch[2]}". Expected LR, RL, TB, or BT.`,
              lineNum,
              1
            );
          }
          const deployParsed = parseDeployDslLines(
            lines,
            lineIdx + 1,
            {
              stripComment: stripLineComment,
              unquote: unquoteText,
              createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
            },
            (explicitDir as FlowLayoutDirection | undefined) ?? 'LR'
          );
          const deployConfig: FlowGraphConfig = {
            schemaVersion: 1,
            ...(deployParsed.title ? { title: deployParsed.title } : {}),
            direction: deployParsed.direction,
            nodes: deployParsed.nodes,
            edges: deployParsed.edges,
            ...(deployParsed.groups.length > 0 ? { groups: deployParsed.groups } : {}),
          };
          const deployValidation = validateFlowGraph(deployConfig);
          if (!deployValidation.valid) {
            const first = deployValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          if (options.autoLayout === false) {
            return { kind: 'deploy', config: deployConfig };
          }
          const deployLayout = autoLayoutFlowGraph(
            deployConfig.nodes,
            deployConfig.edges,
            {
              direction: deployParsed.direction,
              ...options.layoutOptions,
            },
            deployConfig.groups
          );
          return {
            kind: 'deploy',
            config: {
              ...deployConfig,
              nodes: deployLayout.nodes,
            },
            layout: deployLayout,
          };
        }
        if (
          kw === 'c4' ||
          kw === 'c4context' ||
          kw === 'c4container' ||
          kw === 'c4component'
        ) {
          const explicitDir = headerMatch[2]?.toUpperCase();
          if (
            explicitDir &&
            explicitDir !== 'LR' &&
            explicitDir !== 'RL' &&
            explicitDir !== 'TB' &&
            explicitDir !== 'BT'
          ) {
            throw new FlowDslError(
              `Invalid C4 layout direction "${headerMatch[2]}". Expected LR, RL, TB, or BT.`,
              lineNum,
              1
            );
          }
          const c4Parsed = parseC4DslLines(
            lines,
            lineIdx + 1,
            {
              stripComment: stripLineComment,
              unquote: unquoteText,
              createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
            },
            (explicitDir as FlowLayoutDirection | undefined) ?? 'TB'
          );
          const c4Config: FlowGraphConfig = {
            schemaVersion: 1,
            ...(c4Parsed.title ? { title: c4Parsed.title } : {}),
            direction: c4Parsed.direction,
            nodes: c4Parsed.nodes,
            edges: c4Parsed.edges,
            ...(c4Parsed.groups.length > 0 ? { groups: c4Parsed.groups } : {}),
          };
          const c4Validation = validateFlowGraph(c4Config);
          if (!c4Validation.valid) {
            const first = c4Validation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          if (options.autoLayout === false) {
            return { kind: 'c4', config: c4Config };
          }
          const c4Layout = autoLayoutFlowGraph(
            c4Config.nodes,
            c4Config.edges,
            {
              direction: c4Parsed.direction,
              ...options.layoutOptions,
            },
            c4Config.groups
          );
          return {
            kind: 'c4',
            config: {
              ...c4Config,
              nodes: c4Layout.nodes,
            },
            layout: c4Layout,
          };
        }
        if (kw === 'journey') {
          const journey = parseJourneyDslLines(lines, lineIdx + 1, {
            stripComment: stripLineComment,
            unquote: unquoteText,
            createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
          });
          const jrConfig: FlowGraphConfig = {
            schemaVersion: 1,
            direction,
            nodes: [],
            edges: [],
            journey,
          };
          const jrValidation = validateFlowGraph(jrConfig);
          if (!jrValidation.valid) {
            const first = jrValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          return { kind: 'journey', config: jrConfig };
        }
        if (kw === 'timeline') {
          const timeline = parseTimelineDslLines(lines, lineIdx + 1, {
            stripComment: stripLineComment,
            unquote: unquoteText,
            createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
          });
          const tlConfig: FlowGraphConfig = {
            schemaVersion: 1,
            direction,
            nodes: [],
            edges: [],
            timeline,
          };
          const tlValidation = validateFlowGraph(tlConfig);
          if (!tlValidation.valid) {
            const first = tlValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          return { kind: 'timeline', config: tlConfig };
        }
        if (kw === 'gitgraph') {
          const orient = headerMatch[2]?.toUpperCase() === 'TB' ? 'TB' : 'LR';
          const gitGraph = parseGitGraphDslLines(
            lines,
            lineIdx + 1,
            {
              stripComment: stripLineComment,
              unquote: unquoteText,
              createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
            },
            orient
          );
          const gitConfig: FlowGraphConfig = {
            schemaVersion: 1,
            direction: gitGraph.orientation === 'TB' ? 'TB' : 'LR',
            nodes: [],
            edges: [],
            gitGraph,
          };
          const gitValidation = validateFlowGraph(gitConfig);
          if (!gitValidation.valid) {
            const first = gitValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          return { kind: 'gitgraph', config: gitConfig };
        }
        if (kw === 'sequence' || kw === 'sequencediagram') {
          const sequence = parseSequenceDslLines(lines, lineIdx + 1, {
            stripComment: stripLineComment,
            unquote: unquoteText,
            createError: (msg, ln, col, code) => new FlowDslError(msg, ln, col, code),
          });
          const seqConfig: FlowGraphConfig = {
            schemaVersion: 1,
            direction,
            nodes: [],
            edges: [],
            sequence,
          };
          const seqValidation = validateFlowGraph(seqConfig);
          if (!seqValidation.valid) {
            const first = seqValidation.issues[0]!;
            throw new FlowDslError(first.message, 1, 1, first.code);
          }
          return { kind: 'sequence', config: seqConfig };
        }
        kind =
          kw === 'state'
            ? 'state'
            : kw === 'er'
              ? 'er'
              : kw === 'class'
                ? 'class'
                : kw === 'arch' || kw === 'architecture'
                  ? 'architecture'
                  : kw === 'mindmap'
                    ? 'mindmap'
                    : kw === 'swimlane'
                      ? 'swimlane'
                      : kw === 'orgchart'
                        ? 'orgchart'
                        : 'flow';
        if (kind === 'swimlane') {
          layoutMode = 'swimlane';
        }
        if (headerMatch[2]) {
          const dirUpper = headerMatch[2].toUpperCase();
          if (!VALID_DIRECTIONS.has(dirUpper)) {
            throw new FlowDslError(`Unsupported layout direction "${headerMatch[2]}".`, lineNum, 1);
          }
          direction = normalizeDirection(dirUpper);
          directionExplicit = true;
        } else if (kind === 'orgchart' && !directionExplicit) {
          direction = 'TB';
        }
        continue;
      }
    }

    // Direction directive
    const dirMatch = /^direction\s+([A-Za-z]{2})$/i.exec(stripped);
    if (dirMatch) {
      const dirUpper = dirMatch[1]!.toUpperCase();
      if (!VALID_DIRECTIONS.has(dirUpper)) {
        throw new FlowDslError(`Unsupported layout direction "${dirMatch[1]}".`, lineNum, 1);
      }
      direction = normalizeDirection(dirUpper);
      directionExplicit = true;
      continue;
    }

    // Mindmap / Org chart indented tree mode
    if (kind === 'mindmap' || kind === 'orgchart') {
      const indent = measureIndent(rawNoComment);
      let nodeToken = parseNodeToken(stripped, 0, lineNum, 'source');
      if (!nodeToken || skipWs(stripped, nodeToken.nextIndex) < stripped.length || !nodeToken.explicitShape) {
        const plainRaw = unquoteText(stripped);
        let plainLabel = plainRaw;
        let plainSubtitle: string | undefined;
        if (kind === 'orgchart') {
          const pipeIdx = plainRaw.indexOf('|');
          if (pipeIdx > 0 && pipeIdx < plainRaw.length - 1) {
            plainLabel = plainRaw.slice(0, pipeIdx).trim();
            plainSubtitle = plainRaw.slice(pipeIdx + 1).trim();
          }
        }
        const nodeId = slugifyId(plainLabel, kind === 'orgchart' ? 'role' : 'topic', usedMindmapIds);
        nodeToken = {
          nodeId,
          label: plainLabel,
          ...(plainSubtitle ? { subtitle: plainSubtitle } : {}),
          shape: mindmapStack.length === 0 ? (kind === 'orgchart' ? 'rect' : 'stadium') : 'rounded',
          explicitLabel: true,
          explicitShape: true,
          isTerminal: false,
          nextIndex: stripped.length,
        };
      } else if (mindmapStack.length === 0 && !nodeToken.explicitShape) {
        nodeToken.shape = kind === 'orgchart' ? 'rect' : 'stadium';
      }

      const node = upsertNode(nodeToken);
      while (mindmapStack.length > 0 && mindmapStack[mindmapStack.length - 1]!.indent >= indent) {
        mindmapStack.pop();
      }
      const parent = mindmapStack[mindmapStack.length - 1];
      if (parent && parent.nodeId !== node.id) {
        const edgeKey = `${parent.nodeId}->${node.id}`;
        if (!edgeKeys.has(edgeKey)) {
          edgeKeys.add(edgeKey);
          edges.push({
            id: `e${edges.length + 1}`,
            sourceNodeId: parent.nodeId,
            targetNodeId: node.id,
            routing: options.defaultRouting ?? (kind === 'orgchart' ? 'orthogonal' : 'bezier'),
            lineStyle: 'solid',
            strokeWidth: 'normal',
            markerStart: 'none',
            markerEnd: 'none',
          });
        }
      }
      mindmapStack.push({ indent, nodeId: node.id });
      continue;
    }

    // Closing braces / end keywords
    if (stripped === '}') {
      const top = groupStack[groupStack.length - 1];
      if (!top || top.closeStyle !== 'brace') {
        throw new FlowDslError('Unexpected "}" without matching opening block.', lineNum, 1, 'UNEXPECTED_TOKEN');
      }
      groupStack.pop();
      continue;
    }
    if (stripped === 'end') {
      const top = groupStack[groupStack.length - 1];
      if (!top || top.closeStyle !== 'end') {
        throw new FlowDslError('Unexpected "end" without matching subgraph.', lineNum, 1, 'UNEXPECTED_TOKEN');
      }
      groupStack.pop();
      continue;
    }

    // Group / subgraph / lane opening
    const groupMatch = /^(group|subgraph|lane)\s+(.+)$/i.exec(stripped);
    if (groupMatch) {
      const kw = groupMatch[1]!.toLowerCase() as 'group' | 'subgraph' | 'lane';
      if (kw === 'lane') {
        layoutMode = 'swimlane';
      }
      const parsedGrp = parseGroupHeader(groupMatch[2]!, kw, groupIds, lineNum);
      if (groupIds.has(parsedGrp.id)) {
        throw new FlowDslError(`Duplicate group id "${parsedGrp.id}".`, lineNum, 1, 'DUPLICATE_ID');
      }
      groupIds.add(parsedGrp.id);
      groups.push({ id: parsedGrp.id, label: parsedGrp.label });
      groupStack.push({ id: parsedGrp.id, closeStyle: parsedGrp.braceStyle, openLine: lineNum });
      continue;
    }

    // Entity block opening: `entity orders "Customer Orders" {` or `entity orders {` or `orders {` (in er mode)
    const entityMatch = /^(?:entity\s+)?([A-Za-z_][A-Za-z0-9_.-]*)(?:\s+"([^"]*)")?\s*\{$/.exec(stripped);
    if (entityMatch && (stripped.startsWith('entity ') || kind === 'er')) {
      const entityId = entityMatch[1]!;
      const entityLabel = entityMatch[2] !== undefined ? entityMatch[2] || entityId : entityId;
      const existing = nodesById.get(entityId);
      const activeGroup = currentGroupId();
      if (existing) {
        existing.shape = 'entity';
        if (entityMatch[2] !== undefined) existing.label = entityLabel;
        if (!existing.fields) existing.fields = [];
        if (!existing.groupId && activeGroup) existing.groupId = activeGroup;
      } else {
        const node: FlowNode = {
          id: entityId,
          label: entityLabel,
          shape: 'entity',
          fields: [],
          x: 0,
          y: 0,
        };
        if (activeGroup) node.groupId = activeGroup;
        nodesById.set(entityId, node);
        nodeOrder.push(entityId);
      }
      activeEntity = { nodeId: entityId, openLine: lineNum };
      continue;
    }

    // Class block opening: `class OrderService <<service>> {` or `class OrderService "Order Service" {`
    const classMatch = /^(?:class\s+)?([A-Za-z_][A-Za-z0-9_.-]*)(?:\s+"([^"]*)")?(?:\s*<<([^>]+)>>)?\s*\{$/.exec(
      stripped
    );
    if (classMatch && (stripped.startsWith('class ') || kind === 'class')) {
      const classId = classMatch[1]!;
      const classLabel = classMatch[2] !== undefined ? classMatch[2] || classId : classId;
      const stereotype = classMatch[3]?.trim();
      const existing = nodesById.get(classId);
      const activeGroup = currentGroupId();
      if (existing) {
        existing.shape = 'class';
        if (classMatch[2] !== undefined) existing.label = classLabel;
        if (stereotype) existing.stereotype = stereotype;
        if (!existing.attributes) existing.attributes = [];
        if (!existing.methods) existing.methods = [];
        if (!existing.groupId && activeGroup) existing.groupId = activeGroup;
      } else {
        const node: FlowNode = {
          id: classId,
          label: classLabel,
          shape: 'class',
          attributes: [],
          methods: [],
          x: 0,
          y: 0,
        };
        if (stereotype) node.stereotype = stereotype;
        if (activeGroup) node.groupId = activeGroup;
        nodesById.set(classId, node);
        nodeOrder.push(classId);
      }
      activeClass = { nodeId: classId, openLine: lineNum };
      continue;
    }

    // State alias declaration: `state "Waiting Approval" as waiting`
    const stateAliasMatch = /^state\s+"([^"]+)"\s+as\s+([A-Za-z_][A-Za-z0-9_.-]*)$/i.exec(stripped);
    if (stateAliasMatch) {
      upsertNode({
        nodeId: stateAliasMatch[2]!,
        label: unquoteText(`"${stateAliasMatch[1]!}"`),
        shape: 'rounded',
        explicitLabel: true,
        explicitShape: false,
        isTerminal: false,
        nextIndex: stripped.length,
      });
      continue;
    }

    // Node or edge chain statement
    const firstNode = parseNodeToken(stripped, 0, lineNum, 'source');
    if (!firstNode) {
      throw new FlowDslError(`Unrecognized statement "${stripped}".`, lineNum, 1);
    }

    let cursor = skipWs(stripped, firstNode.nextIndex);
    const firstOp = parseEdgeOp(stripped, cursor, lineNum);

    if (!firstOp) {
      // Standalone node declaration
      if (cursor < stripped.length) {
        throw new FlowDslError(`Unexpected trailing text "${stripped.slice(cursor)}".`, lineNum, cursor + 1);
      }
      if (firstNode.isTerminal) {
        throw new FlowDslError('Terminal "[*]" must be part of a state transition.', lineNum, 1);
      }
      upsertNode(firstNode);
      continue;
    }

    // Edge chain: node (op node)+ [: label]
    let prevNode = upsertNode(firstNode);
    let currentOp: ParsedEdgeOp | null = firstOp;
    const lineEdges: FlowEdge[] = [];

    while (currentOp) {
      const tgtToken = parseNodeToken(stripped, currentOp.nextIndex, lineNum, 'target');
      if (!tgtToken) {
        throw new FlowDslError('Expected target node after edge operator.', lineNum, currentOp.nextIndex + 1);
      }
      if (prevNode.id === tgtToken.nodeId) {
        throw new FlowDslError(
          `Self-loop on node "${prevNode.id}" is not supported.`,
          lineNum,
          currentOp.nextIndex + 1,
          'SELF_LOOP'
        );
      }
      const nextNode = upsertNode(tgtToken);
      const edgeKey = `${prevNode.id}->${nextNode.id}`;
      if (edgeKeys.has(edgeKey)) {
        throw new FlowDslError(
          `Duplicate edge from "${prevNode.id}" to "${nextNode.id}".`,
          lineNum,
          currentOp.nextIndex + 1,
          'DUPLICATE_EDGE'
        );
      }
      edgeKeys.add(edgeKey);

      const edge: FlowEdge = {
        id: `e${edges.length + 1}`,
        sourceNodeId: prevNode.id,
        targetNodeId: nextNode.id,
        routing: options.defaultRouting ?? 'bezier',
        lineStyle: currentOp.lineStyle,
        strokeWidth: currentOp.strokeWidth,
        markerStart: currentOp.markerStart,
        markerEnd: currentOp.markerEnd,
      };
      if (currentOp.label) edge.label = currentOp.label;
      if (currentOp.sourceLabel) edge.sourceLabel = currentOp.sourceLabel;
      if (currentOp.targetLabel) edge.targetLabel = currentOp.targetLabel;
      edges.push(edge);
      lineEdges.push(edge);

      prevNode = nextNode;
      cursor = skipWs(stripped, tgtToken.nextIndex);
      if (cursor >= stripped.length) {
        currentOp = null;
        break;
      }
      if (stripped[cursor] === ':') {
        const colonLabel = unquoteText(stripped.slice(cursor + 1).trim());
        const lastEdge = lineEdges[lineEdges.length - 1];
        if (lastEdge && colonLabel) {
          lastEdge.label = colonLabel;
        }
        cursor = stripped.length;
        currentOp = null;
        break;
      }
      currentOp = parseEdgeOp(stripped, cursor, lineNum);
      if (!currentOp) {
        throw new FlowDslError(
          `Unexpected token "${stripped.slice(cursor)}" after node "${tgtToken.nodeId}".`,
          lineNum,
          cursor + 1
        );
      }
    }
  }

  if (activeEntity) {
    throw new FlowDslError(
      `Unclosed entity block "${activeEntity.nodeId}".`,
      activeEntity.openLine,
      1,
      'UNCLOSED_BLOCK'
    );
  }
  if (activeClass) {
    throw new FlowDslError(
      `Unclosed class block "${activeClass.nodeId}".`,
      activeClass.openLine,
      1,
      'UNCLOSED_BLOCK'
    );
  }
  if (groupStack.length > 0) {
    const unclosed = groupStack[groupStack.length - 1]!;
    throw new FlowDslError(
      `Unclosed group block "${unclosed.id}".`,
      unclosed.openLine,
      1,
      'UNCLOSED_BLOCK'
    );
  }

  const rawNodes = nodeOrder.map((id) => nodesById.get(id)!);
  const config: FlowGraphConfig = {
    schemaVersion: 1,
    direction,
    ...(layoutMode ? { layoutMode } : {}),
    nodes: rawNodes,
    edges,
    ...(groups.length > 0 ? { groups } : {}),
  };

  const validation = validateFlowGraph(config);
  if (!validation.valid) {
    const first = validation.issues[0]!;
    throw new FlowDslError(first.message, 1, 1, first.code);
  }

  if (options.autoLayout === false) {
    return { kind, config };
  }

  const layout = autoLayoutFlowGraph(
    config.nodes,
    config.edges,
    {
      direction,
      ...(layoutMode ? { layoutMode } : {}),
      ...options.layoutOptions,
    },
    groups
  );
  return {
    kind,
    config: {
      ...config,
      nodes: layout.nodes,
    },
    layout,
  };
}
