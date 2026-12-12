import type { DslErrorFactory } from './dsl-sequence.js';
import type {
  FlowEdge,
  FlowGraphConfig,
  FlowGroup,
  FlowLayoutDirection,
  FlowNode,
  FlowNodeIcon,
  FlowNodeShape,
} from './types.js';

export interface DeployDslParseHelpers {
  stripComment: (line: string) => string;
  unquote: (raw: string) => string;
  createError: DslErrorFactory;
}

export interface DeployParseResult {
  title?: string;
  direction: FlowLayoutDirection;
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
}

export type DeployElementKind =
  | 'cdn'
  | 'firewall'
  | 'lb'
  | 'gateway'
  | 'pod'
  | 'k8s_pod'
  | 'service'
  | 'fn'
  | 'function'
  | 'db'
  | 'cache'
  | 'queue'
  | 'storage'
  | 'user'
  | 'cloud';

interface DeployElementStyle {
  icon: FlowNodeIcon;
  shape: FlowNodeShape;
  color: string;
  width: number;
  height: number;
}

const DEPLOY_ELEMENT_STYLES: Record<DeployElementKind, DeployElementStyle> = {
  user: { icon: 'user', shape: 'stadium', color: '#08427b', width: 190, height: 64 },
  cloud: { icon: 'cloud', shape: 'rounded', color: '#475569', width: 210, height: 68 },
  cdn: { icon: 'cdn', shape: 'rounded', color: '#0284c7', width: 204, height: 68 },
  firewall: { icon: 'firewall', shape: 'rounded', color: '#dc2626', width: 204, height: 68 },
  lb: { icon: 'lb', shape: 'rounded', color: '#7c3aed', width: 204, height: 68 },
  gateway: { icon: 'gateway', shape: 'hexagon', color: '#2563eb', width: 220, height: 72 },
  pod: { icon: 'pod', shape: 'rounded', color: '#0d9488', width: 210, height: 68 },
  k8s_pod: { icon: 'pod', shape: 'rounded', color: '#0d9488', width: 210, height: 68 },
  service: { icon: 'service', shape: 'rounded', color: '#2563eb', width: 210, height: 68 },
  fn: { icon: 'function', shape: 'rounded', color: '#9333ea', width: 204, height: 68 },
  function: { icon: 'function', shape: 'rounded', color: '#9333ea', width: 204, height: 68 },
  db: { icon: 'db', shape: 'cylinder', color: '#0284c7', width: 206, height: 76 },
  cache: { icon: 'cache', shape: 'rounded', color: '#d97706', width: 200, height: 68 },
  queue: { icon: 'queue', shape: 'hexagon', color: '#0f766e', width: 214, height: 72 },
  storage: { icon: 'storage', shape: 'rounded', color: '#475569', width: 204, height: 68 },
};

export const DEPLOY_NODE_TYPES = new Set<string>(Object.keys(DEPLOY_ELEMENT_STYLES));

const ZONE_COLORS: Record<string, string> = {
  region: '#475569',
  vpc: '#2563eb',
  subnet: '#0284c7',
  cluster: '#0d9488',
  zone: '#7c3aed',
};

const COLOR_TO_ZONE_KIND: Record<string, string> = {
  '#475569': 'region',
  '#2563eb': 'vpc',
  '#0284c7': 'subnet',
  '#0d9488': 'cluster',
  '#7c3aed': 'zone',
};

const LINK_KEYWORDS = new Set(['link', 'async_link', 'bi_link']);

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
    throw createError('Unclosed string literal in deploy arguments.', lineNum, 1, 'UNCLOSED_STRING');
  }

  parts.push(unquote(current.trim()));
  return parts;
}

function validateDeployId(id: string, lineNum: number, createError: DslErrorFactory): void {
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) {
    throw createError(`Invalid deploy identifier "${id}".`, lineNum, 1, 'INVALID_DEPLOY_ID');
  }
}

export function parseDeployDslLines(
  lines: string[],
  startIndex: number,
  helpers: DeployDslParseHelpers,
  defaultDirection: FlowLayoutDirection = 'LR'
): DeployParseResult {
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
          'Unexpected closing "}" outside any deploy zone block.',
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
        throw helpers.createError('Deploy title cannot be empty.', lineNum, 1, 'INVALID_DEPLOY_TITLE');
      }
      title = value;
      continue;
    }

    const dirMatch = /^direction\s+(LR|RL|TB|BT)$/i.exec(stripped);
    if (dirMatch) {
      direction = dirMatch[1]!.toUpperCase() as FlowLayoutDirection;
      continue;
    }

    const zoneMatch = /^(region|vpc|subnet|cluster|zone)\s*\((.*)\)\s*\{$/i.exec(stripped);
    if (zoneMatch) {
      const zKind = zoneMatch[1]!.toLowerCase();
      const args = splitCallArgs(zoneMatch[2]!, lineNum, helpers.unquote, helpers.createError);
      const id = args[0]?.trim() ?? '';
      if (!id) {
        throw helpers.createError(`${zKind}() requires a zone id.`, lineNum, 1, 'MISSING_DEPLOY_ARG');
      }
      validateDeployId(id, lineNum, helpers.createError);
      if (seenGroupIds.has(id)) {
        throw helpers.createError(`Duplicate deploy zone id "${id}".`, lineNum, 1, 'DUPLICATE_DEPLOY_ID');
      }
      seenGroupIds.add(id);

      const labelArg = args[1] ?? id;
      const cidrOrMeta = args[2];
      const label = cidrOrMeta ? `${labelArg} (${cidrOrMeta})` : labelArg;
      groups.push({
        id,
        label,
        color: ZONE_COLORS[zKind] ?? '#64748b',
        padding: 28,
      });
      groupStack.push({ id, openLine: lineNum });
      continue;
    }

    const arrowMatch =
      /^([A-Za-z_][A-Za-z0-9_-]*)\s*(<->|-\.->|-->)\s*([A-Za-z_][A-Za-z0-9_-]*)(?:\s*:\s*(.+))?$/.exec(
        stripped
      );
    if (arrowMatch) {
      const from = arrowMatch[1]!;
      const op = arrowMatch[2]!;
      const to = arrowMatch[3]!;
      const rawLabel = arrowMatch[4] ? helpers.unquote(arrowMatch[4].trim()) : undefined;
      edges.push({
        id: `deploy_e${edgeSeq++}`,
        sourceNodeId: from,
        targetNodeId: to,
        ...(rawLabel ? { label: rawLabel } : {}),
        routing: 'orthogonal',
        lineStyle: op === '-.->' ? 'dashed' : 'solid',
        markerStart: op === '<->' ? 'arrow' : 'none',
        markerEnd: 'arrow',
      });
      continue;
    }

    const callMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*\((.*)\)$/.exec(stripped);
    if (!callMatch) {
      throw helpers.createError(
        `Unrecognized deploy statement "${stripped}".`,
        lineNum,
        1,
        'SYNTAX_ERROR'
      );
    }

    const fnName = callMatch[1]!.toLowerCase();
    const args = splitCallArgs(callMatch[2]!, lineNum, helpers.unquote, helpers.createError);

    if (DEPLOY_NODE_TYPES.has(fnName)) {
      const kind = fnName as DeployElementKind;
      const id = args[0]?.trim() ?? '';
      if (!id) {
        throw helpers.createError(`${kind}() requires a node id.`, lineNum, 1, 'MISSING_DEPLOY_ARG');
      }
      validateDeployId(id, lineNum, helpers.createError);
      if (seenNodeIds.has(id)) {
        throw helpers.createError(`Duplicate deploy node id "${id}".`, lineNum, 1, 'DUPLICATE_DEPLOY_ID');
      }
      seenNodeIds.add(id);

      const label = args[1] ?? id;
      const spec = args[2] || undefined;
      const style = DEPLOY_ELEMENT_STYLES[kind];
      const activeGroup = groupStack[groupStack.length - 1];

      nodes.push({
        id,
        label,
        ...(spec ? { subtitle: spec } : {}),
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

    if (LINK_KEYWORDS.has(fnName)) {
      const from = args[0]?.trim() ?? '';
      const to = args[1]?.trim() ?? '';
      if (!from || !to) {
        throw helpers.createError(
          `${fnName}() requires source and target ids.`,
          lineNum,
          1,
          'MISSING_DEPLOY_ARG'
        );
      }
      validateDeployId(from, lineNum, helpers.createError);
      validateDeployId(to, lineNum, helpers.createError);

      const linkLabel = args[2] || undefined;
      const proto = args[3] || undefined;
      const combinedLabel =
        linkLabel && proto
          ? `${linkLabel} [${proto}]`
          : linkLabel || (proto ? `[${proto}]` : undefined);

      edges.push({
        id: `deploy_e${edgeSeq++}`,
        sourceNodeId: from,
        targetNodeId: to,
        ...(combinedLabel ? { label: combinedLabel } : {}),
        routing: 'orthogonal',
        lineStyle: fnName === 'async_link' ? 'dashed' : 'solid',
        markerStart: fnName === 'bi_link' ? 'arrow' : 'none',
        markerEnd: 'arrow',
        ...(linkLabel || proto
          ? {
              data: {
                ...(linkLabel ? { deployLabel: linkLabel } : {}),
                ...(proto ? { deployProto: proto } : {}),
              },
            }
          : {}),
      });
      continue;
    }

    throw helpers.createError(
      `Unsupported deploy directive "${callMatch[1]!}".`,
      lineNum,
      1,
      'UNKNOWN_DEPLOY_DIRECTIVE'
    );
  }

  if (groupStack.length > 0) {
    const unclosed = groupStack[groupStack.length - 1]!;
    throw helpers.createError(
      `Unclosed deploy zone block "${unclosed.id}".`,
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

function serializeDeployNode(
  node: FlowNode,
  indent: string,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const kind =
    node.type && DEPLOY_NODE_TYPES.has(node.type)
      ? node.type
      : node.icon && DEPLOY_NODE_TYPES.has(node.icon)
        ? node.icon
        : 'service';
  const args: string[] = [node.id, formatText(node.label, true)];
  if (node.subtitle) {
    args.push(formatText(node.subtitle, true));
  }
  return `${indent}${kind}(${args.join(', ')})`;
}

export function serializeDeployDsl(
  config: FlowGraphConfig,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  if (includeHeader) {
    lines.push(`deploy ${config.direction ?? 'LR'}`);
  }
  if (config.title) {
    lines.push(`title ${config.title}`);
  }

  const emittedNodeIds = new Set<string>();
  const groups = config.groups ?? [];
  for (const group of groups) {
    const zoneKw = (group.color && COLOR_TO_ZONE_KIND[group.color.toLowerCase()]) || 'zone';
    const members = config.nodes.filter((n) => n.groupId === group.id);
    lines.push(`${zoneKw}(${group.id}, ${formatText(group.label, true)}) {`);
    for (const member of members) {
      emittedNodeIds.add(member.id);
      lines.push(serializeDeployNode(member, '  ', formatText));
    }
    lines.push('}');
  }

  for (const node of config.nodes) {
    if (!emittedNodeIds.has(node.id)) {
      lines.push(serializeDeployNode(node, '', formatText));
    }
  }

  for (const edge of config.edges) {
    const fnName =
      edge.markerStart === 'arrow'
        ? 'bi_link'
        : edge.lineStyle === 'dashed'
          ? 'async_link'
          : 'link';
    const dLabel = typeof edge.data?.deployLabel === 'string' ? edge.data.deployLabel : undefined;
    const dProto = typeof edge.data?.deployProto === 'string' ? edge.data.deployProto : undefined;
    const args: string[] = [edge.sourceNodeId, edge.targetNodeId];
    if (dLabel || dProto) {
      args.push(formatText(dLabel ?? '', true));
      if (dProto) args.push(formatText(dProto, true));
    } else if (edge.label) {
      args.push(formatText(edge.label, true));
    }
    lines.push(`${fnName}(${args.join(', ')})`);
  }

  return lines.join('\n');
}
