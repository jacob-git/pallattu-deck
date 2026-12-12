import type { DslErrorFactory } from './dsl-sequence.js';
import type {
  FlowEdge,
  FlowGraphConfig,
  FlowGroup,
  FlowLayoutDirection,
  FlowLayoutMode,
  FlowNode,
  FlowNodeIcon,
  FlowNodeShape,
} from './types.js';

export interface BpmnDslParseHelpers {
  stripComment: (line: string) => string;
  unquote: (raw: string) => string;
  createError: DslErrorFactory;
}

export interface BpmnParseResult {
  title?: string;
  direction: FlowLayoutDirection;
  layoutMode?: FlowLayoutMode;
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
}

export type BpmnElementKind =
  | 'start_event'
  | 'intermediate_event'
  | 'timer_event'
  | 'message_event'
  | 'end_event'
  | 'error_end'
  | 'xor_gateway'
  | 'and_gateway'
  | 'or_gateway'
  | 'task'
  | 'user_task'
  | 'service_task'
  | 'script_task';

interface BpmnElementStyle {
  icon: FlowNodeIcon;
  shape: FlowNodeShape;
  color: string;
  width: number;
  height: number;
}

const BPMN_ELEMENT_STYLES: Record<BpmnElementKind, BpmnElementStyle> = {
  start_event: { icon: 'start', shape: 'circle', color: '#16a34a', width: 92, height: 92 },
  intermediate_event: { icon: 'timer', shape: 'circle', color: '#d97706', width: 96, height: 96 },
  timer_event: { icon: 'timer', shape: 'circle', color: '#d97706', width: 96, height: 96 },
  message_event: { icon: 'message', shape: 'circle', color: '#0284c7', width: 96, height: 96 },
  end_event: { icon: 'end', shape: 'circle', color: '#dc2626', width: 92, height: 92 },
  error_end: { icon: 'error', shape: 'circle', color: '#dc2626', width: 96, height: 96 },
  xor_gateway: { icon: 'xor', shape: 'diamond', color: '#d97706', width: 136, height: 86 },
  and_gateway: { icon: 'and', shape: 'diamond', color: '#2563eb', width: 136, height: 86 },
  or_gateway: { icon: 'or', shape: 'diamond', color: '#7c3aed', width: 136, height: 86 },
  task: { icon: 'service', shape: 'rounded', color: '#2563eb', width: 196, height: 64 },
  user_task: { icon: 'user', shape: 'rounded', color: '#0d9488', width: 200, height: 66 },
  service_task: { icon: 'service', shape: 'rounded', color: '#2563eb', width: 200, height: 66 },
  script_task: { icon: 'script', shape: 'rounded', color: '#7c3aed', width: 200, height: 66 },
};

export const BPMN_NODE_TYPES = new Set<string>(Object.keys(BPMN_ELEMENT_STYLES));

const LANE_COLORS: Record<string, string> = {
  pool: '#2563eb',
  lane: '#0d9488',
};

const FLOW_KEYWORDS = new Set(['flow', 'message_flow', 'default_flow']);

function splitCallArgs(
  rawArgs: string,
  lineNum: number,
  unquote: (raw: string) => string,
  createError: DslErrorFactory
): string[] {
  const trimmed = rawArgs.trim();
  if (!trimmed) return [];

  const parts: string[] = [];
  let current = '';
  let quoteChar: '"' | "'" | null = null;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (quoteChar) {
      if (ch === '\\' && i + 1 < trimmed.length) {
        current += ch + trimmed[i + 1]!;
        i++;
        continue;
      }
      current += ch;
      if (ch === quoteChar) quoteChar = null;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quoteChar = ch;
      current += ch;
      continue;
    }
    if (ch === ',') {
      parts.push(unquote(current.trim()));
      current = '';
      continue;
    }
    current += ch;
  }

  if (quoteChar) {
    throw createError('Unclosed string literal in BPMN arguments.', lineNum, 1, 'UNCLOSED_STRING');
  }

  parts.push(unquote(current.trim()));
  return parts;
}

function validateBpmnId(id: string, lineNum: number, createError: DslErrorFactory): void {
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) {
    throw createError(`Invalid BPMN identifier "${id}".`, lineNum, 1, 'INVALID_BPMN_ID');
  }
}

export function parseBpmnDslLines(
  lines: string[],
  startIndex: number,
  helpers: BpmnDslParseHelpers,
  defaultDirection: FlowLayoutDirection = 'LR'
): BpmnParseResult {
  let title: string | undefined;
  let direction: FlowLayoutDirection = defaultDirection;
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const groups: FlowGroup[] = [];
  const seenNodeIds = new Set<string>();
  const seenGroupIds = new Set<string>();
  const groupStack: Array<{ id: string; openLine: number }> = [];
  let edgeSeq = 1;

  for (let i = startIndex; i < lines.length; i++) {
    const lineNum = i + 1;
    const stripped = helpers.stripComment(lines[i] ?? '').trim();
    if (!stripped) continue;

    if (stripped === '}') {
      if (groupStack.length === 0) {
        throw helpers.createError('Unexpected closing "}" outside any BPMN pool or lane block.', lineNum, 1, 'UNEXPECTED_CLOSE');
      }
      groupStack.pop();
      continue;
    }

    const titleMatch = /^title\s+(.+)$/i.exec(stripped);
    if (titleMatch) {
      const value = helpers.unquote(titleMatch[1]!.trim());
      if (!value) {
        throw helpers.createError('BPMN title cannot be empty.', lineNum, 1, 'INVALID_BPMN_TITLE');
      }
      title = value;
      continue;
    }

    const dirMatch = /^direction\s+(LR|RL|TB|BT)$/i.exec(stripped);
    if (dirMatch) {
      direction = dirMatch[1]!.toUpperCase() as FlowLayoutDirection;
      continue;
    }

    const laneMatch = /^(pool|lane)\s*\((.*)\)\s*\{$/i.exec(stripped);
    if (laneMatch) {
      const lKind = laneMatch[1]!.toLowerCase();
      const args = splitCallArgs(laneMatch[2]!, lineNum, helpers.unquote, helpers.createError);
      const id = args[0]?.trim() ?? '';
      if (!id) {
        throw helpers.createError(`${lKind}() requires an id.`, lineNum, 1, 'MISSING_BPMN_ARG');
      }
      validateBpmnId(id, lineNum, helpers.createError);
      if (seenGroupIds.has(id)) {
        throw helpers.createError(`Duplicate BPMN pool/lane id "${id}".`, lineNum, 1, 'DUPLICATE_BPMN_ID');
      }
      seenGroupIds.add(id);

      groups.push({
        id,
        label: args[1] ?? id,
        color: LANE_COLORS[lKind] ?? '#0d9488',
        padding: 28,
      });
      groupStack.push({ id, openLine: lineNum });
      continue;
    }

    const arrowMatch =
      /^([A-Za-z_][A-Za-z0-9_-]*)\s*(-\.->|-->)\s*([A-Za-z_][A-Za-z0-9_-]*)(?:\s*:\s*(.+))?$/.exec(
        stripped
      );
    if (arrowMatch) {
      const from = arrowMatch[1]!;
      const op = arrowMatch[2]!;
      const to = arrowMatch[3]!;
      const label = arrowMatch[4] ? helpers.unquote(arrowMatch[4].trim()) : undefined;
      const isMessage = op === '-.->';
      edges.push({
        id: `bpmn_e${edgeSeq++}`,
        sourceNodeId: from,
        targetNodeId: to,
        ...(label ? { label } : {}),
        routing: 'orthogonal',
        lineStyle: isMessage ? 'dashed' : 'solid',
        markerStart: isMessage ? 'circle' : 'none',
        markerEnd: isMessage ? 'openArrow' : 'arrow',
      });
      continue;
    }

    const callMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)$/.exec(stripped);
    if (!callMatch) {
      throw helpers.createError(`Unrecognized BPMN statement "${stripped}".`, lineNum, 1, 'SYNTAX_ERROR');
    }

    const fnName = callMatch[1]!.toLowerCase();
    const args = splitCallArgs(callMatch[2]!, lineNum, helpers.unquote, helpers.createError);

    if (BPMN_NODE_TYPES.has(fnName)) {
      const kind = fnName as BpmnElementKind;
      const id = args[0]?.trim() ?? '';
      if (!id) {
        throw helpers.createError(`${kind}() requires an element id.`, lineNum, 1, 'MISSING_BPMN_ARG');
      }
      validateBpmnId(id, lineNum, helpers.createError);
      if (seenNodeIds.has(id)) {
        throw helpers.createError(`Duplicate BPMN element id "${id}".`, lineNum, 1, 'DUPLICATE_BPMN_ID');
      }
      seenNodeIds.add(id);

      const label = args[1] ?? id;
      const subtitle = args[2] || undefined;
      const style = BPMN_ELEMENT_STYLES[kind];
      const activeGroup = groupStack[groupStack.length - 1];

      nodes.push({
        id,
        label,
        ...(subtitle ? { subtitle } : {}),
        type: kind,
        icon: style.icon,
        shape: style.shape,
        color: style.color,
        x: 0,
        y: 0,
        width: style.width,
        height: style.height,
        ...(activeGroup ? { groupId: activeGroup.id } : {}),
      });
      continue;
    }

    if (FLOW_KEYWORDS.has(fnName)) {
      const from = args[0]?.trim() ?? '';
      const to = args[1]?.trim() ?? '';
      if (!from || !to) {
        throw helpers.createError(`${fnName}() requires source and target ids.`, lineNum, 1, 'MISSING_BPMN_ARG');
      }
      validateBpmnId(from, lineNum, helpers.createError);
      validateBpmnId(to, lineNum, helpers.createError);
      const label = args[2] || undefined;
      const isMessage = fnName === 'message_flow';

      edges.push({
        id: `bpmn_e${edgeSeq++}`,
        sourceNodeId: from,
        targetNodeId: to,
        ...(label ? { label } : {}),
        routing: 'orthogonal',
        lineStyle: isMessage ? 'dashed' : 'solid',
        markerStart: isMessage ? 'circle' : 'none',
        markerEnd: isMessage ? 'openArrow' : 'arrow',
      });
      continue;
    }

    throw helpers.createError(`Unsupported BPMN directive "${callMatch[1]!}".`, lineNum, 1, 'UNKNOWN_BPMN_DIRECTIVE');
  }

  if (groupStack.length > 0) {
    const unclosed = groupStack[groupStack.length - 1]!;
    throw helpers.createError(`Unclosed BPMN lane/pool block "${unclosed.id}".`, unclosed.openLine, 1, 'UNCLOSED_BLOCK');
  }

  return {
    ...(title ? { title } : {}),
    direction,
    ...(groups.length > 0 ? { layoutMode: 'swimlane' as const } : {}),
    nodes,
    edges,
    groups,
  };
}

function serializeBpmnNode(
  node: FlowNode,
  indent: string,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const kind = node.type && BPMN_NODE_TYPES.has(node.type) ? node.type : 'task';
  const args: string[] = [node.id, formatText(node.label, true)];
  if (node.subtitle) args.push(formatText(node.subtitle, true));
  return `${indent}${kind}(${args.join(', ')})`;
}

export function serializeBpmnDsl(
  config: FlowGraphConfig,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  if (includeHeader) lines.push(`bpmn ${config.direction ?? 'LR'}`);
  if (config.title) lines.push(`title ${config.title}`);

  const emittedNodeIds = new Set<string>();
  for (const group of config.groups ?? []) {
    const kw = group.color?.toLowerCase() === '#2563eb' ? 'pool' : 'lane';
    lines.push(`${kw}(${group.id}, ${formatText(group.label, true)}) {`);
    for (const member of config.nodes.filter((n) => n.groupId === group.id)) {
      emittedNodeIds.add(member.id);
      lines.push(serializeBpmnNode(member, '  ', formatText));
    }
    lines.push('}');
  }

  for (const node of config.nodes) {
    if (!emittedNodeIds.has(node.id)) {
      lines.push(serializeBpmnNode(node, '', formatText));
    }
  }

  for (const edge of config.edges) {
    const fnName = edge.lineStyle === 'dashed' || edge.markerStart === 'circle' ? 'message_flow' : 'flow';
    const args: string[] = [edge.sourceNodeId, edge.targetNodeId];
    if (edge.label) args.push(formatText(edge.label, true));
    lines.push(`${fnName}(${args.join(', ')})`);
  }

  return lines.join('\n');
}
