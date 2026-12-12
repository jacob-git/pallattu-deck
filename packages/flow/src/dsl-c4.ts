import type { DslErrorFactory } from './dsl-sequence.js';
import type {
  FlowEdge,
  FlowGraphConfig,
  FlowGroup,
  FlowLayoutDirection,
  FlowNode,
  FlowNodeShape,
} from './types.js';

export interface C4DslParseHelpers {
  stripComment: (line: string) => string;
  unquote: (raw: string) => string;
  createError: DslErrorFactory;
}

export interface C4ParseResult {
  title?: string;
  direction: FlowLayoutDirection;
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
}

export type C4ElementKind =
  | 'person'
  | 'person_ext'
  | 'system'
  | 'system_ext'
  | 'system_db'
  | 'container'
  | 'container_db'
  | 'container_queue'
  | 'component';

interface C4ElementStyle {
  shape: FlowNodeShape;
  color: string;
  width: number;
  height: number;
}

const C4_ELEMENT_STYLES: Record<C4ElementKind, C4ElementStyle> = {
  person: { shape: 'stadium', color: '#08427b', width: 210, height: 68 },
  person_ext: { shape: 'stadium', color: '#64748b', width: 210, height: 68 },
  system: { shape: 'rect', color: '#1168bd', width: 220, height: 72 },
  system_ext: { shape: 'rect', color: '#64748b', width: 220, height: 72 },
  system_db: { shape: 'cylinder', color: '#1168bd', width: 210, height: 76 },
  container: { shape: 'rounded', color: '#2563eb', width: 220, height: 72 },
  container_db: { shape: 'cylinder', color: '#0284c7', width: 210, height: 76 },
  container_queue: { shape: 'hexagon', color: '#0d9488', width: 220, height: 72 },
  component: { shape: 'rounded', color: '#0f766e', width: 210, height: 70 },
};

export const C4_NODE_TYPES = new Set<string>(Object.keys(C4_ELEMENT_STYLES));

const BOUNDARY_COLORS: Record<string, string> = {
  enterprise_boundary: '#475569',
  system_boundary: '#2563eb',
  container_boundary: '#0d9488',
  boundary: '#64748b',
};

const REL_KEYWORDS = new Set(['rel', 'rel_async', 'rel_bi']);

function splitCallArgs(
  rawArgs: string,
  lineNum: number,
  unquote: (raw: string) => string,
  createError: DslErrorFactory
): string[] {
  const trimmed = rawArgs.trim();
  if (!trimmed) {
    return [];
  }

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
      if (ch === quoteChar) {
        quoteChar = null;
      }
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
    throw createError('Unclosed string literal in C4 arguments.', lineNum, 1, 'UNCLOSED_STRING');
  }

  parts.push(unquote(current.trim()));
  return parts;
}

function validateNodeId(id: string, lineNum: number, createError: DslErrorFactory): void {
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) {
    throw createError(`Invalid C4 identifier "${id}".`, lineNum, 1, 'INVALID_C4_ID');
  }
}

export function parseC4DslLines(
  lines: string[],
  startIndex: number,
  helpers: C4DslParseHelpers,
  defaultDirection: FlowLayoutDirection = 'TB'
): C4ParseResult {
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
    if (!stripped) {
      continue;
    }

    if (stripped === '}') {
      if (groupStack.length === 0) {
        throw helpers.createError(
          'Unexpected closing "}" outside any C4 boundary block.',
          lineNum,
          1,
          'UNEXPECTED_CLOSE'
        );
      }
      groupStack.pop();
      continue;
    }

    const titleMatch = /^title\s+(.+)$/i.exec(stripped);
    if (titleMatch) {
      const value = helpers.unquote(titleMatch[1]!.trim());
      if (!value) {
        throw helpers.createError('C4 title cannot be empty.', lineNum, 1, 'INVALID_C4_TITLE');
      }
      title = value;
      continue;
    }

    const dirMatch = /^direction\s+(LR|RL|TB|BT)$/i.exec(stripped);
    if (dirMatch) {
      direction = dirMatch[1]!.toUpperCase() as FlowLayoutDirection;
      continue;
    }

    const boundaryMatch =
      /^(boundary|system_boundary|container_boundary|enterprise_boundary)\s*\((.*)\)\s*\{$/i.exec(
        stripped
      );
    if (boundaryMatch) {
      const bKind = boundaryMatch[1]!.toLowerCase();
      const args = splitCallArgs(boundaryMatch[2]!, lineNum, helpers.unquote, helpers.createError);
      const id = args[0]?.trim() ?? '';
      if (!id) {
        throw helpers.createError(`${bKind}() requires a boundary id.`, lineNum, 1, 'MISSING_C4_ARG');
      }
      validateNodeId(id, lineNum, helpers.createError);
      if (seenGroupIds.has(id)) {
        throw helpers.createError(`Duplicate C4 boundary id "${id}".`, lineNum, 1, 'DUPLICATE_C4_ID');
      }
      seenGroupIds.add(id);

      const labelArg = args[1] ?? id;
      const typeArg = args[2];
      const label = typeArg ? `${labelArg} (${typeArg})` : labelArg;
      groups.push({
        id,
        label,
        color: BOUNDARY_COLORS[bKind] ?? '#64748b',
        padding: 28,
      });
      groupStack.push({ id, openLine: lineNum });
      continue;
    }

    const callMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)$/.exec(stripped);
    if (!callMatch) {
      throw helpers.createError(
        `Unrecognized C4 statement "${stripped}".`,
        lineNum,
        1,
        'SYNTAX_ERROR'
      );
    }

    const fnName = callMatch[1]!.toLowerCase();
    const args = splitCallArgs(callMatch[2]!, lineNum, helpers.unquote, helpers.createError);

    if (C4_NODE_TYPES.has(fnName)) {
      const kind = fnName as C4ElementKind;
      const id = args[0]?.trim() ?? '';
      if (!id) {
        throw helpers.createError(`${kind}() requires an element id.`, lineNum, 1, 'MISSING_C4_ARG');
      }
      validateNodeId(id, lineNum, helpers.createError);
      if (seenNodeIds.has(id)) {
        throw helpers.createError(`Duplicate C4 element id "${id}".`, lineNum, 1, 'DUPLICATE_C4_ID');
      }
      seenNodeIds.add(id);

      const label = args[1] ?? id;
      const tech = args[2] || undefined;
      const description = args[3] || undefined;
      const style = C4_ELEMENT_STYLES[kind];
      const subtitle = tech && description ? `${tech} - ${description}` : tech || description;
      const activeGroup = groupStack[groupStack.length - 1];

      const node: FlowNode = {
        id,
        label,
        ...(subtitle ? { subtitle } : {}),
        type: kind,
        shape: style.shape,
        color: style.color,
        x: 0,
        y: 0,
        width: style.width,
        height: style.height,
        ...(activeGroup ? { groupId: activeGroup.id } : {}),
        ...(tech || description
          ? {
              data: {
                ...(tech ? { c4Tech: tech } : {}),
                ...(description ? { c4Description: description } : {}),
              },
            }
          : {}),
      };
      nodes.push(node);
      continue;
    }

    if (REL_KEYWORDS.has(fnName)) {
      const from = args[0]?.trim() ?? '';
      const to = args[1]?.trim() ?? '';
      if (!from || !to) {
        throw helpers.createError(
          `${fnName}() requires source and target ids.`,
          lineNum,
          1,
          'MISSING_C4_ARG'
        );
      }
      validateNodeId(from, lineNum, helpers.createError);
      validateNodeId(to, lineNum, helpers.createError);

      const relLabel = args[2] || undefined;
      const protocol = args[3] || undefined;
      const combinedLabel =
        relLabel && protocol
          ? `${relLabel} [${protocol}]`
          : relLabel || (protocol ? `[${protocol}]` : undefined);

      const edge: FlowEdge = {
        id: `c4_e${edgeSeq++}`,
        sourceNodeId: from,
        targetNodeId: to,
        ...(combinedLabel ? { label: combinedLabel } : {}),
        routing: 'orthogonal',
        lineStyle: fnName === 'rel_async' ? 'dashed' : 'solid',
        markerStart: fnName === 'rel_bi' ? 'arrow' : 'none',
        markerEnd: 'arrow',
        ...(relLabel || protocol
          ? {
              data: {
                ...(relLabel ? { c4Label: relLabel } : {}),
                ...(protocol ? { c4Protocol: protocol } : {}),
              },
            }
          : {}),
      };
      edges.push(edge);
      continue;
    }

    throw helpers.createError(
      `Unsupported C4 directive "${callMatch[1]!}".`,
      lineNum,
      1,
      'UNKNOWN_C4_DIRECTIVE'
    );
  }

  if (groupStack.length > 0) {
    const unclosed = groupStack[groupStack.length - 1]!;
    throw helpers.createError(
      `Unclosed C4 boundary block "${unclosed.id}".`,
      unclosed.openLine,
      1,
      'UNCLOSED_BLOCK'
    );
  }

  return {
    ...(title ? { title } : {}),
    direction,
    nodes,
    edges,
    groups,
  };
}

function serializeC4Node(
  node: FlowNode,
  indent: string,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const kind = node.type && C4_NODE_TYPES.has(node.type) ? node.type : 'container';
  const c4Tech = typeof node.data?.c4Tech === 'string' ? node.data.c4Tech : undefined;
  const c4Desc = typeof node.data?.c4Description === 'string' ? node.data.c4Description : undefined;
  const args: string[] = [node.id, formatText(node.label, true)];

  if (c4Tech || c4Desc) {
    if (c4Tech) {
      args.push(formatText(c4Tech, true));
    } else if (c4Desc) {
      args.push('""');
    }
    if (c4Desc) {
      args.push(formatText(c4Desc, true));
    }
  } else if (node.subtitle) {
    args.push(formatText(node.subtitle, true));
  }

  return `${indent}${kind}(${args.join(', ')})`;
}

export function serializeC4Dsl(
  config: FlowGraphConfig,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  if (includeHeader) {
    lines.push(`c4 ${config.direction ?? 'TB'}`);
  }
  if (config.title) {
    lines.push(`title ${config.title}`);
  }

  const emittedNodeIds = new Set<string>();
  const groups = config.groups ?? [];

  for (const group of groups) {
    const members = config.nodes.filter((n) => n.groupId === group.id);
    lines.push(`system_boundary(${group.id}, ${formatText(group.label, true)}) {`);
    for (const member of members) {
      emittedNodeIds.add(member.id);
      lines.push(serializeC4Node(member, '  ', formatText));
    }
    lines.push('}');
  }

  for (const node of config.nodes) {
    if (!emittedNodeIds.has(node.id)) {
      lines.push(serializeC4Node(node, '', formatText));
    }
  }

  for (const edge of config.edges) {
    const fnName =
      edge.markerStart === 'arrow'
        ? 'rel_bi'
        : edge.lineStyle === 'dashed'
          ? 'rel_async'
          : 'rel';
    const c4Label = typeof edge.data?.c4Label === 'string' ? edge.data.c4Label : undefined;
    const c4Protocol = typeof edge.data?.c4Protocol === 'string' ? edge.data.c4Protocol : undefined;
    const args: string[] = [edge.sourceNodeId, edge.targetNodeId];
    if (c4Label || c4Protocol) {
      args.push(formatText(c4Label ?? '', true));
      if (c4Protocol) {
        args.push(formatText(c4Protocol, true));
      }
    } else if (edge.label) {
      args.push(formatText(edge.label, true));
    }
    lines.push(`${fnName}(${args.join(', ')})`);
  }

  return lines.join('\n');
}
