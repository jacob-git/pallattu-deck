import { BPMN_NODE_TYPES, serializeBpmnDsl as formatBpmnDslLines } from './dsl-bpmn.js';
import { C4_NODE_TYPES, serializeC4Dsl as formatC4DslLines } from './dsl-c4.js';
import { DEPLOY_NODE_TYPES, serializeDeployDsl as formatDeployDslLines } from './dsl-deploy.js';
import { serializeGitGraphDsl as formatGitGraphDslLines } from './dsl-gitgraph.js';
import { serializeJourneyDsl as formatJourneyDslLines } from './dsl-journey.js';
import { serializePacketDsl as formatPacketDslLines } from './dsl-packet.js';
import { serializeQuadrantDsl as formatQuadrantDslLines } from './dsl-quadrant.js';
import { REQ_NODE_TYPES, serializeReqDsl as formatReqDslLines } from './dsl-req.js';
import { serializeSequenceDsl as formatSequenceDslLines } from './dsl-sequence.js';
import { serializeTimelineDsl as formatTimelineDslLines } from './dsl-timeline.js';
import { USECASE_NODE_TYPES, serializeUseCaseDsl as formatUseCaseDslLines } from './dsl-usecase.js';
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
  if (config.quadrant) {
    return 'quadrant';
  }
  if (config.packet) {
    return 'packet';
  }
  if (config.journey) {
    return 'journey';
  }
  if (config.timeline) {
    return 'timeline';
  }
  if (config.gitGraph) {
    return 'gitgraph';
  }
  if (config.sequence) {
    return 'sequence';
  }
  if (config.nodes.some((n) => n.type && BPMN_NODE_TYPES.has(n.type))) {
    return 'bpmn';
  }
  if (config.layoutMode === 'swimlane') {
    return 'swimlane';
  }
  if (config.nodes.some((n) => n.type && REQ_NODE_TYPES.has(n.type))) {
    return 'req';
  }
  if (
    config.nodes.some(
      (n) =>
        n.shape === 'class' ||
        (n.attributes && n.attributes.length > 0) ||
        (n.methods && n.methods.length > 0)
    )
  ) {
    return 'class';
  }
  if (config.nodes.some((n) => n.shape === 'entity' || (n.fields && n.fields.length > 0))) {
    return 'er';
  }
  if (config.nodes.some((n) => n.id === '__start__' || n.id === '__end__')) {
    return 'state';
  }
  if (config.nodes.some((n) => n.type && C4_NODE_TYPES.has(n.type))) {
    return 'c4';
  }
  if (config.nodes.some((n) => n.type && USECASE_NODE_TYPES.has(n.type))) {
    return 'usecase';
  }
  if (config.nodes.some((n) => Boolean(n.icon) && (!n.type || DEPLOY_NODE_TYPES.has(n.type)))) {
    return 'deploy';
  }
  if (config.nodes.some((n) => Boolean(n.subtitle))) {
    return 'architecture';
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
  const combined = node.subtitle ? `${node.label} | ${node.subtitle}` : node.label;
  const label = formatDslText(combined);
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

function formatClassBlock(node: FlowNode, indent: string): string[] {
  const lines: string[] = [];
  const headerLabel = node.label !== node.id ? ` ${formatDslText(node.label, true)}` : '';
  const stereo = node.stereotype ? ` <<${node.stereotype}>>` : '';
  lines.push(`${indent}class ${node.id}${headerLabel}${stereo} {`);
  for (const attr of node.attributes ?? []) {
    const vis = attr.visibility ?? '+';
    const stat = attr.static ? 'static ' : '';
    const typePart = attr.type ? `: ${attr.type}` : '';
    lines.push(`${indent}  ${vis} ${stat}${attr.name}${typePart}`);
  }
  for (const method of node.methods ?? []) {
    const vis = method.visibility ?? '+';
    const stat = method.static ? 'static ' : '';
    const typePart = method.type ? `: ${method.type}` : '';
    lines.push(`${indent}  ${vis} ${stat}${method.name}(${method.params ?? ''})${typePart}`);
  }
  lines.push(`${indent}}`);
  return lines;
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

  if (start === 'openTriangle' && end === 'none') {
    return style === 'dashed' ? '<|..' : '<|--';
  }
  if (start === 'none' && end === 'openTriangle') {
    return style === 'dashed' ? '..|>' : '--|>';
  }
  if (start === 'diamond' && end === 'none') {
    return '*--';
  }
  if (start === 'openDiamond' && end === 'none') {
    return 'o--';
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

function trySerializeTreeDsl(
  config: FlowGraphConfig,
  treeKind: 'mindmap' | 'orgchart',
  includeHeader: boolean
): string | null {
  if (config.groups && config.groups.length > 0) return null;
  const fallbackDir = treeKind === 'orgchart' ? 'TB' : 'LR';
  if (config.nodes.length === 0) return includeHeader ? `${treeKind} ${config.direction ?? fallbackDir}` : '';

  const nodeMap = new Map(config.nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  for (const n of config.nodes) {
    inDegree.set(n.id, 0);
    children.set(n.id, []);
  }
  for (const edge of config.edges) {
    if (!nodeMap.has(edge.sourceNodeId) || !nodeMap.has(edge.targetNodeId)) return null;
    if ((edge.label && edge.label.length > 0) || (edge.markerEnd && edge.markerEnd !== 'none')) {
      return null;
    }
    const nextIn = (inDegree.get(edge.targetNodeId) ?? 0) + 1;
    if (nextIn > 1) return null;
    inDegree.set(edge.targetNodeId, nextIn);
    children.get(edge.sourceNodeId)!.push(edge.targetNodeId);
  }

  const roots = config.nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0);
  if (roots.length === 0) return null;

  const lines: string[] = [];
  if (includeHeader) lines.push(`${treeKind} ${config.direction ?? fallbackDir}`);
  const visited = new Set<string>();
  const visit = (id: string, depth: number): boolean => {
    if (visited.has(id)) return false;
    visited.add(id);
    const node = nodeMap.get(id);
    if (!node) return false;
    lines.push(`${'  '.repeat(depth)}${formatNodeToken(node)}`);
    for (const childId of children.get(id) ?? []) {
      if (!visit(childId, depth + 1)) return false;
    }
    return true;
  };

  for (const root of roots) {
    if (!visit(root.id, 0)) return null;
  }
  if (visited.size !== config.nodes.length) return null;
  return lines.join('\n');
}

export function serializeFlowDsl(
  config: FlowGraphConfig,
  options: SerializeFlowDslOptions = {}
): string {
  const kind = options.kind ?? inferDiagramKind(config);
  const direction = config.direction ?? 'LR';

  if (kind === 'packet' && config.packet) {
    return formatPacketDslLines(config.packet, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'journey' && config.journey) {
    return formatJourneyDslLines(config.journey, options.includeHeader !== false);
  }

  if (kind === 'timeline' && config.timeline) {
    return formatTimelineDslLines(config.timeline, options.includeHeader !== false);
  }

  if (kind === 'gitgraph' && config.gitGraph) {
    return formatGitGraphDslLines(config.gitGraph, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'sequence' && config.sequence) {
    return formatSequenceDslLines(config.sequence, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'c4') {
    return formatC4DslLines(config, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'deploy') {
    return formatDeployDslLines(config, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'bpmn') {
    return formatBpmnDslLines(config, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'req') {
    return formatReqDslLines(config, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'quadrant' && config.quadrant) {
    return formatQuadrantDslLines(config.quadrant, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'usecase') {
    return formatUseCaseDslLines(config, options.includeHeader !== false, formatDslText);
  }

  if (kind === 'mindmap' || kind === 'orgchart') {
    const treeText = trySerializeTreeDsl(config, kind, options.includeHeader !== false);
    if (treeText !== null) return treeText;
  }

  const effectiveKind: FlowDiagramKind =
    kind === 'mindmap' ||
    kind === 'orgchart' ||
    kind === 'sequence' ||
    kind === 'gitgraph' ||
    kind === 'timeline' ||
    kind === 'journey' ||
    kind === 'packet' ||
    kind === 'quadrant'
      ? 'flow'
      : kind;
  const lines: string[] = [];

  if (options.includeHeader !== false) {
    lines.push(`${effectiveKind} ${direction}`);
  }

  const emitNode = (node: FlowNode, indent: string): void => {
    if (node.id === '__start__' || node.id === '__end__') return;
    if (node.shape === 'entity') {
      lines.push(...formatEntityBlock(node, indent));
    } else if (node.shape === 'class') {
      lines.push(...formatClassBlock(node, indent));
    } else {
      lines.push(`${indent}${formatNodeToken(node)}`);
    }
  };

  const groupKeyword = effectiveKind === 'swimlane' ? 'lane' : 'group';
  const groupedNodeIds = new Set<string>();
  for (const group of config.groups ?? []) {
    const members = config.nodes.filter((n) => n.groupId === group.id);
    if (members.length === 0) continue;
    lines.push(`${groupKeyword} ${group.id} ${formatDslText(group.label, true)} {`);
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
