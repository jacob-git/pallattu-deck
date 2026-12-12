import type { DslErrorFactory } from './dsl-sequence.js';
import type {
  FlowEdge,
  FlowGraphConfig,
  FlowGroup,
  FlowLayoutDirection,
  FlowNode,
} from './types.js';

export interface UseCaseDslParseHelpers {
  stripComment: (line: string) => string;
  unquote: (raw: string) => string;
  createError: DslErrorFactory;
}

export interface UseCaseParseResult {
  title?: string;
  direction: FlowLayoutDirection;
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
}

export const USECASE_NODE_TYPES = new Set<string>(['uc_actor', 'uc_case']);

const REL_KEYWORDS = new Set(['uses', 'include', 'extend', 'generalizes']);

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
    throw createError('Unclosed string literal in usecase arguments.', lineNum, 1, 'UNCLOSED_STRING');
  }

  parts.push(unquote(current.trim()));
  return parts;
}

function validateUcId(id: string, lineNum: number, createError: DslErrorFactory): void {
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) {
    throw createError(`Invalid usecase identifier "${id}".`, lineNum, 1, 'INVALID_USECASE_ID');
  }
}

export function parseUseCaseDslLines(
  lines: string[],
  startIndex: number,
  helpers: UseCaseDslParseHelpers,
  defaultDirection: FlowLayoutDirection = 'LR'
): UseCaseParseResult {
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
        throw helpers.createError('Unexpected closing "}" outside system boundary.', lineNum, 1, 'UNEXPECTED_CLOSE');
      }
      groupStack.pop();
      continue;
    }

    const titleMatch = /^title\s+(.+)$/i.exec(stripped);
    if (titleMatch) {
      const value = helpers.unquote(titleMatch[1]!.trim());
      if (!value) {
        throw helpers.createError('Use-case title cannot be empty.', lineNum, 1, 'INVALID_USECASE_TITLE');
      }
      title = value;
      continue;
    }

    const dirMatch = /^direction\s+(LR|RL|TB|BT)$/i.exec(stripped);
    if (dirMatch) {
      direction = dirMatch[1]!.toUpperCase() as FlowLayoutDirection;
      continue;
    }

    const sysMatch = /^(system|boundary)\s*\((.*)\)\s*\{$/i.exec(stripped);
    if (sysMatch) {
      const args = splitCallArgs(sysMatch[2]!, lineNum, helpers.unquote, helpers.createError);
      const id = args[0]?.trim() ?? '';
      if (!id) {
        throw helpers.createError(`${sysMatch[1]}() requires a boundary id.`, lineNum, 1, 'MISSING_USECASE_ARG');
      }
      validateUcId(id, lineNum, helpers.createError);
      if (seenGroupIds.has(id)) {
        throw helpers.createError(`Duplicate system boundary id "${id}".`, lineNum, 1, 'DUPLICATE_USECASE_ID');
      }
      seenGroupIds.add(id);
      groups.push({
        id,
        label: args[1] ?? id,
        color: '#2563eb',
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
      const isDashed = arrowMatch[2] === '-.->';
      const to = arrowMatch[3]!;
      const label = arrowMatch[4] ? helpers.unquote(arrowMatch[4].trim()) : undefined;
      edges.push({
        id: `uc_e${edgeSeq++}`,
        sourceNodeId: from,
        targetNodeId: to,
        ...(label ? { label } : {}),
        routing: 'orthogonal',
        lineStyle: isDashed ? 'dashed' : 'solid',
        markerStart: 'none',
        markerEnd: isDashed ? 'openArrow' : 'arrow',
        ...(isDashed ? { data: { ucRel: label?.includes('extend') ? 'extend' : 'include' } } : {}),
      });
      continue;
    }

    const callMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)$/.exec(stripped);
    if (!callMatch) {
      throw helpers.createError(`Unrecognized usecase statement "${stripped}".`, lineNum, 1, 'SYNTAX_ERROR');
    }

    const fnName = callMatch[1]!.toLowerCase();
    const args = splitCallArgs(callMatch[2]!, lineNum, helpers.unquote, helpers.createError);

    if (fnName === 'actor') {
      const id = args[0]?.trim() ?? '';
      if (!id) throw helpers.createError('actor() requires an id.', lineNum, 1, 'MISSING_USECASE_ARG');
      validateUcId(id, lineNum, helpers.createError);
      if (seenNodeIds.has(id)) throw helpers.createError(`Duplicate actor id "${id}".`, lineNum, 1, 'DUPLICATE_USECASE_ID');
      seenNodeIds.add(id);
      const label = args[1] ?? id;
      const roleNote = args[2] || undefined;
      const activeGroup = groupStack[groupStack.length - 1];
      nodes.push({
        id,
        label,
        ...(roleNote ? { subtitle: roleNote } : {}),
        type: 'uc_actor',
        icon: 'actor',
        shape: 'rounded',
        color: '#08427b',
        x: 0,
        y: 0,
        width: 184,
        height: 64,
        ...(activeGroup ? { groupId: activeGroup.id } : {}),
      });
      continue;
    }

    if (fnName === 'usecase' || fnName === 'uc') {
      const id = args[0]?.trim() ?? '';
      if (!id) throw helpers.createError(`${fnName}() requires an id.`, lineNum, 1, 'MISSING_USECASE_ARG');
      validateUcId(id, lineNum, helpers.createError);
      if (seenNodeIds.has(id)) throw helpers.createError(`Duplicate usecase id "${id}".`, lineNum, 1, 'DUPLICATE_USECASE_ID');
      seenNodeIds.add(id);
      const label = args[1] ?? id;
      const note = args[2] || undefined;
      const activeGroup = groupStack[groupStack.length - 1];
      nodes.push({
        id,
        label,
        ...(note ? { subtitle: note } : {}),
        type: 'uc_case',
        shape: 'stadium',
        color: '#0d9488',
        x: 0,
        y: 0,
        width: 214,
        height: 66,
        ...(activeGroup ? { groupId: activeGroup.id } : {}),
      });
      continue;
    }

    if (REL_KEYWORDS.has(fnName)) {
      const from = args[0]?.trim() ?? '';
      const to = args[1]?.trim() ?? '';
      if (!from || !to) throw helpers.createError(`${fnName}() requires source and target ids.`, lineNum, 1, 'MISSING_USECASE_ARG');
      validateUcId(from, lineNum, helpers.createError);
      validateUcId(to, lineNum, helpers.createError);
      const customLabel = args[2] || undefined;

      if (fnName === 'include' || fnName === 'extend') {
        edges.push({
          id: `uc_e${edgeSeq++}`,
          sourceNodeId: from,
          targetNodeId: to,
          label: customLabel ?? `<<${fnName}>>`,
          routing: 'orthogonal',
          lineStyle: 'dashed',
          markerStart: 'none',
          markerEnd: 'openArrow',
          data: { ucRel: fnName },
        });
      } else if (fnName === 'generalizes') {
        edges.push({
          id: `uc_e${edgeSeq++}`,
          sourceNodeId: from,
          targetNodeId: to,
          ...(customLabel ? { label: customLabel } : {}),
          routing: 'orthogonal',
          lineStyle: 'solid',
          markerStart: 'none',
          markerEnd: 'openTriangle',
          data: { ucRel: 'generalizes' },
        });
      } else {
        edges.push({
          id: `uc_e${edgeSeq++}`,
          sourceNodeId: from,
          targetNodeId: to,
          ...(customLabel ? { label: customLabel } : {}),
          routing: 'orthogonal',
          lineStyle: 'solid',
          markerStart: 'none',
          markerEnd: 'arrow',
          data: { ucRel: 'uses' },
        });
      }
      continue;
    }

    throw helpers.createError(`Unsupported usecase directive "${callMatch[1]!}".`, lineNum, 1, 'UNKNOWN_USECASE_DIRECTIVE');
  }

  if (groupStack.length > 0) {
    const unclosed = groupStack[groupStack.length - 1]!;
    throw helpers.createError(`Unclosed system boundary "${unclosed.id}".`, unclosed.openLine, 1, 'UNCLOSED_BLOCK');
  }

  return {
    ...(title ? { title } : {}),
    direction,
    nodes,
    edges,
    groups,
  };
}

function serializeUcNode(
  node: FlowNode,
  indent: string,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const fnName = node.type === 'uc_actor' || node.icon === 'actor' ? 'actor' : 'usecase';
  const args: string[] = [node.id, formatText(node.label, true)];
  if (node.subtitle) args.push(formatText(node.subtitle, true));
  return `${indent}${fnName}(${args.join(', ')})`;
}

export function serializeUseCaseDsl(
  config: FlowGraphConfig,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  if (includeHeader) lines.push(`usecase ${config.direction ?? 'LR'}`);
  if (config.title) lines.push(`title ${config.title}`);

  const emittedIds = new Set<string>();
  for (const group of config.groups ?? []) {
    lines.push(`system(${group.id}, ${formatText(group.label, true)}) {`);
    for (const member of config.nodes.filter((n) => n.groupId === group.id)) {
      emittedIds.add(member.id);
      lines.push(serializeUcNode(member, '  ', formatText));
    }
    lines.push('}');
  }

  for (const node of config.nodes) {
    if (!emittedIds.has(node.id)) lines.push(serializeUcNode(node, '', formatText));
  }

  for (const edge of config.edges) {
    const ucRel = typeof edge.data?.ucRel === 'string' ? edge.data.ucRel : undefined;
    const fnName =
      ucRel ??
      (edge.markerEnd === 'openTriangle'
        ? 'generalizes'
        : edge.lineStyle === 'dashed'
          ? edge.label?.includes('extend')
            ? 'extend'
            : 'include'
          : 'uses');
    const args: string[] = [edge.sourceNodeId, edge.targetNodeId];
    if (edge.label && edge.label !== `<<${fnName}>>`) {
      args.push(formatText(edge.label, true));
    }
    lines.push(`${fnName}(${args.join(', ')})`);
  }

  return lines.join('\n');
}
