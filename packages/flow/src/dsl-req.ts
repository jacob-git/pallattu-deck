import type { DslErrorFactory } from './dsl-sequence.js';
import type {
  FlowClassMember,
  FlowEdge,
  FlowGraphConfig,
  FlowGroup,
  FlowLayoutDirection,
  FlowNode,
} from './types.js';

export interface ReqDslParseHelpers {
  stripComment: (line: string) => string;
  unquote: (raw: string) => string;
  createError: DslErrorFactory;
}

export interface ReqParseResult {
  title?: string;
  direction: FlowLayoutDirection;
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
}

export type ReqBlockKind =
  | 'requirement'
  | 'functional_req'
  | 'interface_req'
  | 'performance_req'
  | 'security_req'
  | 'design_constraint'
  | 'block'
  | 'element'
  | 'test_case';

interface ReqBlockStyle {
  stereotype: string;
  color: string;
}

const REQ_BLOCK_STYLES: Record<ReqBlockKind, ReqBlockStyle> = {
  requirement: { stereotype: 'requirement', color: '#2563eb' },
  functional_req: { stereotype: 'functionalRequirement', color: '#2563eb' },
  interface_req: { stereotype: 'interfaceRequirement', color: '#0284c7' },
  performance_req: { stereotype: 'performanceRequirement', color: '#d97706' },
  security_req: { stereotype: 'securityRequirement', color: '#dc2626' },
  design_constraint: { stereotype: 'designConstraint', color: '#7c3aed' },
  block: { stereotype: 'block', color: '#0d9488' },
  element: { stereotype: 'element', color: '#0d9488' },
  test_case: { stereotype: 'testCase', color: '#16a34a' },
};

export const REQ_NODE_TYPES = new Set<string>(Object.keys(REQ_BLOCK_STYLES));

const REQ_REL_ALIASES: Record<string, string> = {
  satisfy: 'satisfies',
  satisfies: 'satisfies',
  verify: 'verifies',
  verifies: 'verifies',
  derive: 'derives',
  derives: 'derives',
  derivereqt: 'derives',
  refine: 'refines',
  refines: 'refines',
  trace: 'traces',
  traces: 'traces',
  copy: 'copies',
  copies: 'copies',
  contain: 'contains',
  contains: 'contains',
};

function validateReqId(id: string, lineNum: number, createError: DslErrorFactory): void {
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) {
    throw createError(`Invalid requirement/block identifier "${id}".`, lineNum, 1, 'INVALID_REQ_ID');
  }
}

export function parseReqDslLines(
  lines: string[],
  startIndex: number,
  helpers: ReqDslParseHelpers,
  defaultDirection: FlowLayoutDirection = 'TB'
): ReqParseResult {
  let title: string | undefined;
  let direction: FlowLayoutDirection = defaultDirection;
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const groups: FlowGroup[] = [];
  const seenNodeIds = new Set<string>();
  const seenGroupIds = new Set<string>();
  const groupStack: Array<{ id: string; openLine: number }> = [];
  let activeBlock: {
    node: FlowNode;
    props: Array<[string, string]>;
    openLine: number;
  } | null = null;
  let edgeSeq = 1;

  for (let i = startIndex; i < lines.length; i++) {
    const lineNum = i + 1;
    const stripped = helpers.stripComment(lines[i] ?? '').trim();
    if (!stripped) continue;

    if (activeBlock) {
      if (stripped === '}') {
        activeBlock.node.attributes = activeBlock.props.map(
          ([k, v]): FlowClassMember => ({
            name: k,
            type: v,
            visibility: '+',
          })
        );
        if (activeBlock.props.length > 0) {
          activeBlock.node.data = {
            reqProps: Object.fromEntries(activeBlock.props),
          };
        }
        nodes.push(activeBlock.node);
        activeBlock = null;
        continue;
      }

      const propMatch = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.+)$/.exec(stripped);
      if (!propMatch) {
        throw helpers.createError(
          `Expected "<key>: <value>" inside requirement/block "${activeBlock.node.id}".`,
          lineNum,
          1,
          'INVALID_REQ_PROP'
        );
      }
      activeBlock.props.push([propMatch[1]!, helpers.unquote(propMatch[2]!.trim())]);
      continue;
    }

    if (stripped === '}') {
      if (groupStack.length === 0) {
        throw helpers.createError('Unexpected closing "}" outside any block.', lineNum, 1, 'UNEXPECTED_CLOSE');
      }
      groupStack.pop();
      continue;
    }

    const titleMatch = /^title\s+(.+)$/i.exec(stripped);
    if (titleMatch) {
      const value = helpers.unquote(titleMatch[1]!.trim());
      if (!value) {
        throw helpers.createError('Requirement title cannot be empty.', lineNum, 1, 'INVALID_REQ_TITLE');
      }
      title = value;
      continue;
    }

    const dirMatch = /^direction\s+(LR|RL|TB|BT)$/i.exec(stripped);
    if (dirMatch) {
      direction = dirMatch[1]!.toUpperCase() as FlowLayoutDirection;
      continue;
    }

    const pkgMatch = /^(package|subsystem)\s*\(\s*([^,]+)\s*,\s*(.+)\s*\)\s*\{$/i.exec(stripped);
    if (pkgMatch) {
      const id = pkgMatch[2]!.trim();
      validateReqId(id, lineNum, helpers.createError);
      if (seenGroupIds.has(id)) {
        throw helpers.createError(`Duplicate package/subsystem id "${id}".`, lineNum, 1, 'DUPLICATE_REQ_ID');
      }
      seenGroupIds.add(id);
      groups.push({
        id,
        label: helpers.unquote(pkgMatch[3]!.trim()),
        color: pkgMatch[1]!.toLowerCase() === 'package' ? '#475569' : '#0d9488',
        padding: 28,
      });
      groupStack.push({ id, openLine: lineNum });
      continue;
    }

    const blockMatch =
      /^(requirement|functional_req|interface_req|performance_req|security_req|design_constraint|block|element|test_case)\s+([A-Za-z_][A-Za-z0-9_-]*)(?:\s+(?:"([^"]*)"|'([^']*)'))?(\s*\{)?$/i.exec(
        stripped
      );
    if (blockMatch) {
      const kind = blockMatch[1]!.toLowerCase() as ReqBlockKind;
      const id = blockMatch[2]!;
      const explicitLabel = blockMatch[3] ?? blockMatch[4];
      const hasOpenBrace = Boolean(blockMatch[5]);
      validateReqId(id, lineNum, helpers.createError);
      if (seenNodeIds.has(id)) {
        throw helpers.createError(`Duplicate requirement/block id "${id}".`, lineNum, 1, 'DUPLICATE_REQ_ID');
      }
      seenNodeIds.add(id);

      const style = REQ_BLOCK_STYLES[kind];
      const activeGroup = groupStack[groupStack.length - 1];
      const node: FlowNode = {
        id,
        label: explicitLabel ?? id,
        type: kind,
        shape: 'class',
        stereotype: style.stereotype,
        color: style.color,
        x: 0,
        y: 0,
        width: 248,
        ...(activeGroup ? { groupId: activeGroup.id } : {}),
      };

      if (hasOpenBrace) {
        activeBlock = { node, props: [], openLine: lineNum };
      } else {
        nodes.push(node);
      }
      continue;
    }

    const relArrowMatch =
      /^([A-Za-z_][A-Za-z0-9_-]*)\s*-\s*([A-Za-z_]+)\s*->\s*([A-Za-z_][A-Za-z0-9_-]*)$/.exec(
        stripped
      );
    if (relArrowMatch) {
      const src = relArrowMatch[1]!;
      const relKey = relArrowMatch[2]!.toLowerCase();
      const dst = relArrowMatch[3]!;
      const rel = REQ_REL_ALIASES[relKey];
      if (!rel) {
        throw helpers.createError(`Unsupported requirement relation "${relArrowMatch[2]}".`, lineNum, 1, 'UNKNOWN_REQ_REL');
      }
      const isContains = rel === 'contains';
      edges.push({
        id: `req_e${edgeSeq++}`,
        sourceNodeId: src,
        targetNodeId: dst,
        label: `<<${rel}>>`,
        routing: 'orthogonal',
        lineStyle: isContains ? 'solid' : 'dashed',
        markerStart: isContains ? 'diamond' : 'none',
        markerEnd: isContains ? 'none' : 'openArrow',
        data: { reqRel: rel },
      });
      continue;
    }

    const relCallMatch =
      /^([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([A-Za-z_][A-Za-z0-9_-]*)\s*,\s*([A-Za-z_][A-Za-z0-9_-]*)\s*\)$/.exec(
        stripped
      );
    if (relCallMatch) {
      const rel = REQ_REL_ALIASES[relCallMatch[1]!.toLowerCase()];
      if (!rel) {
        throw helpers.createError(`Unsupported requirement directive "${relCallMatch[1]}".`, lineNum, 1, 'UNKNOWN_REQ_DIRECTIVE');
      }
      const isContains = rel === 'contains';
      edges.push({
        id: `req_e${edgeSeq++}`,
        sourceNodeId: relCallMatch[2]!,
        targetNodeId: relCallMatch[3]!,
        label: `<<${rel}>>`,
        routing: 'orthogonal',
        lineStyle: isContains ? 'solid' : 'dashed',
        markerStart: isContains ? 'diamond' : 'none',
        markerEnd: isContains ? 'none' : 'openArrow',
        data: { reqRel: rel },
      });
      continue;
    }

    throw helpers.createError(`Unrecognized requirement statement "${stripped}".`, lineNum, 1, 'SYNTAX_ERROR');
  }

  if (activeBlock) {
    throw helpers.createError(
      `Unclosed requirement/block definition "${activeBlock.node.id}".`,
      activeBlock.openLine,
      1,
      'UNCLOSED_BLOCK'
    );
  }
  if (groupStack.length > 0) {
    const unclosed = groupStack[groupStack.length - 1]!;
    throw helpers.createError(`Unclosed package block "${unclosed.id}".`, unclosed.openLine, 1, 'UNCLOSED_BLOCK');
  }

  return {
    ...(title ? { title } : {}),
    direction,
    nodes,
    edges,
    groups,
  };
}

function serializeReqNode(
  node: FlowNode,
  indent: string,
  formatText: (text: string, forceQuote?: boolean) => string
): string[] {
  const kind = node.type && REQ_NODE_TYPES.has(node.type) ? node.type : 'requirement';
  const header = `${indent}${kind} ${node.id} ${formatText(node.label, true)}`;
  const props = node.attributes ?? [];
  if (props.length === 0) {
    return [header];
  }
  const out: string[] = [`${header} {`];
  for (const attr of props) {
    const val = attr.type ?? '';
    out.push(`${indent}  ${attr.name}: ${formatText(val, true)}`);
  }
  out.push(`${indent}}`);
  return out;
}

export function serializeReqDsl(
  config: FlowGraphConfig,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  if (includeHeader) lines.push(`req ${config.direction ?? 'TB'}`);
  if (config.title) lines.push(`title ${config.title}`);

  const emittedNodeIds = new Set<string>();
  for (const group of config.groups ?? []) {
    const kw = group.color?.toLowerCase() === '#0d9488' ? 'subsystem' : 'package';
    lines.push(`${kw}(${group.id}, ${formatText(group.label, true)}) {`);
    for (const member of config.nodes.filter((n) => n.groupId === group.id)) {
      emittedNodeIds.add(member.id);
      lines.push(...serializeReqNode(member, '  ', formatText));
    }
    lines.push('}');
  }

  for (const node of config.nodes) {
    if (!emittedNodeIds.has(node.id)) {
      lines.push(...serializeReqNode(node, '', formatText));
    }
  }

  for (const edge of config.edges) {
    const relFromData = typeof edge.data?.reqRel === 'string' ? edge.data.reqRel : undefined;
    const relFromLabel = edge.label?.replace(/^<<|>>$/g, '').trim();
    const rel = relFromData ?? (relFromLabel && REQ_REL_ALIASES[relFromLabel.toLowerCase()]) ?? 'satisfies';
    lines.push(`${edge.sourceNodeId} - ${rel} -> ${edge.targetNodeId}`);
  }

  return lines.join('\n');
}
