import type { FlowDiagramKind } from './dsl-parser.js';
import type {
  FlowEdge,
  FlowEdgeMarker,
  FlowGraphConfig,
  FlowNode,
  FlowNodeShape,
} from './types.js';

export interface SerializeFlowDslOptions {
  kind?: FlowDiagramKind;
  includeHeader?: boolean;
}

const ER_MARKERS = new Set<FlowEdgeMarker>(['one', 'many', 'zeroOrOne', 'zeroOrMany']);

function inferDiagramKind(config: FlowGraphConfig): FlowDiagramKind {
  if (config.nodes.some((n) => n.shape === 'entity' || (n.fields && n.fields.length > 0))) {
    return 'er';
  }
  if (config.nodes.some((n) => n.id === '__start__' || n.id === '__end__')) {
    return 'state';
  }
  return 'flow';
}

function formatDslText(text: string, forceQuote = false): string {
  const needsQuote = forceQuote || /[\[\](){}|:"%#\n\r]/.test(text) || text.trim() !== text || text.length === 0;
  if (!needsQuote) return text;
  const escaped = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function formatNodeToken(node: FlowNode): string {
  const shape: FlowNodeShape = node.shape ?? 'rounded';
  const label = formatDslText(node.label);
  const typeSuffix = node.type ? `::${node.type}` : '';
  switch (shape) {
    case 'rect':
      return `${node.id}[${label}]${typeSuffix}`;
    case 'stadium':
      return `${node.id}([${label}])${typeSuffix}`;
    case 'diamond':
      return `${node.id}{${label}}${typeSuffix}`;
    case 'cylinder':
      return `${node.id}[(${label})]${typeSuffix}`;
    case 'hexagon':
      return `${node.id}{{${label}}}${typeSuffix}`;
    case 'circle':
      return `${node.id}((${label}))${typeSuffix}`;
    case 'rounded':
    default:
      return `${node.id}(${label})${typeSuffix}`;
  }
}

function formatEntityBlock(node: FlowNode, indent: string): string[] {
  const lines: string[] = [];
  const headerLabel = node.label !== node.id ? ` ${formatDslText(node.label, true)}` : '';
  lines.push(`${indent}entity ${node.id}${headerLabel} {`);
  for (const field of node.fields ?? []) {
    const parts: string[] = [];
    if (field.key) parts.push(field.key);
    parts.push(formatDslText(field.name));
    if (field.type) {
      const typeStr = field.nullable ? `${field.type}?` : field.type;
      parts.push(typeStr);
    } else if (field.nullable) {
      parts[parts.length - 1] = `${parts[parts.length - 1]}?`;
    }
    lines.push(`${indent}  ${parts.join(' ')}`);
  }
  lines.push(`${indent}}`);
  return lines;
}

function erLeftToken(marker: FlowEdgeMarker): string {
  switch (marker) {
    case 'one':
      return '||';
    case 'zeroOrOne':
      return '|o';
    case 'many':
      return '}|';
    case 'zeroOrMany':
      return '}o';
    default:
      return '||';
  }
}

function erRightToken(marker: FlowEdgeMarker): string {
  switch (marker) {
    case 'one':
      return '||';
    case 'zeroOrOne':
      return 'o|';
    case 'many':
      return '|{';
    case 'zeroOrMany':
      return 'o{';
    default:
      return '||';
  }
}

function formatEdgeOperator(edge: FlowEdge): string {
  const start = edge.markerStart ?? 'none';
  const end = edge.markerEnd ?? 'arrow';
  const style = edge.lineStyle ?? 'solid';
  const thick = edge.strokeWidth === 'thick';

  if (ER_MARKERS.has(start) && ER_MARKERS.has(end)) {
    const mid = style === 'dashed' || style === 'dotted' ? '..' : '--';
    return `${erLeftToken(start)}${mid}${erRightToken(end)}`;
  }

  if (start === 'arrow' && end === 'arrow') {
    if (thick) return '<==>';
    if (style === 'dashed' || style === 'dotted') return '<-.->';
    return '<-->';
  }

  if (thick) {
    return end === 'none' ? '===' : '==>';
  }
  if (style === 'dashed') {
    return end === 'none' ? '-.-' : '-.->';
  }
  if (style === 'dotted') {
    return end === 'none' ? '...' : '..>';
  }
  if (end === 'circle') return '--o';
  if (end === 'diamond') return '--*';
  if (end === 'none') return '---';
  return '-->';
}

export function serializeFlowDsl(
  config: FlowGraphConfig,
  options: SerializeFlowDslOptions = {}
): string {
  const kind = options.kind ?? inferDiagramKind(config);
  const direction = config.direction ?? 'LR';
  const lines: string[] = [];

  if (options.includeHeader !== false) {
    lines.push(`${kind} ${direction}`);
  }

  const emitNode = (node: FlowNode, indent: string): void => {
    if (node.id === '__start__' || node.id === '__end__') return;
    if (node.shape === 'entity') {
      lines.push(...formatEntityBlock(node, indent));
    } else {
      lines.push(`${indent}${formatNodeToken(node)}`);
    }
  };

  const groupedNodeIds = new Set<string>();
  for (const group of config.groups ?? []) {
    const members = config.nodes.filter((n) => n.groupId === group.id);
    if (members.length === 0) continue;
    lines.push(`group ${group.id} ${formatDslText(group.label, true)} {`);
    for (const member of members) {
      groupedNodeIds.add(member.id);
      emitNode(member, '  ');
    }
    lines.push('}');
  }

  for (const node of config.nodes) {
    if (groupedNodeIds.has(node.id)) continue;
    emitNode(node, '');
  }

  for (const edge of config.edges) {
    const src = edge.sourceNodeId === '__start__' ? '[*]' : edge.sourceNodeId;
    const tgt = edge.targetNodeId === '__end__' ? '[*]' : edge.targetNodeId;
    const op = formatEdgeOperator(edge);
    const labelPart = edge.label ? `|${formatDslText(edge.label)}|` : '';
    lines.push(`${src} ${op}${labelPart} ${tgt}`);
  }

  return lines.join('\n');
}
