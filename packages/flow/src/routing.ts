import {
  DEFAULT_FLOW_NODE_HEIGHT,
  DEFAULT_FLOW_NODE_WIDTH,
  resolveNodeSize,
} from './shapes.js';
import type {
  FlowEdge,
  FlowLayoutDirection,
  FlowNode,
  FlowPoint,
  FlowPortAnchor,
  FlowPortSide,
  FlowRoutedEdge,
} from './types.js';

function defaultSidesForDirection(direction: FlowLayoutDirection): {
  outSide: FlowPortSide;
  inSide: FlowPortSide;
} {
  if (direction === 'RL') return { outSide: 'left', inSide: 'right' };
  if (direction === 'TB') return { outSide: 'bottom', inSide: 'top' };
  if (direction === 'BT') return { outSide: 'top', inSide: 'bottom' };
  return { outSide: 'right', inSide: 'left' };
}

export function resolvePortAnchor(
  node: FlowNode,
  portId: string | undefined,
  fallbackSide: FlowPortSide,
  defaultWidth = DEFAULT_FLOW_NODE_WIDTH,
  defaultHeight = DEFAULT_FLOW_NODE_HEIGHT
): FlowPortAnchor {
  const { width, height } = resolveNodeSize(node, defaultWidth, defaultHeight);
  const ports = node.ports ?? [];
  const targetPort = portId ? ports.find((p) => p.id === portId) : undefined;
  const side: FlowPortSide = targetPort?.side ?? fallbackSide;

  let slotIndex = 0;
  let slotCount = 1;
  if (targetPort) {
    const sameSidePorts = ports.filter((p) => (p.side ?? fallbackSide) === side && p.direction === targetPort.direction);
    const idx = sameSidePorts.findIndex((p) => p.id === targetPort.id);
    if (idx >= 0) {
      slotIndex = idx;
      slotCount = Math.max(1, sameSidePorts.length);
    }
  }

  const ratio = (slotIndex + 1) / (slotCount + 1);
  if (side === 'left') {
    return { nodeId: node.id, portId, side, x: node.x, y: node.y + height * ratio };
  }
  if (side === 'right') {
    return { nodeId: node.id, portId, side, x: node.x + width, y: node.y + height * ratio };
  }
  if (side === 'top') {
    return { nodeId: node.id, portId, side, x: node.x + width * ratio, y: node.y };
  }
  return { nodeId: node.id, portId, side, x: node.x + width * ratio, y: node.y + height };
}

function sideUnitVector(side: FlowPortSide): FlowPoint {
  if (side === 'left') return { x: -1, y: 0 };
  if (side === 'right') return { x: 1, y: 0 };
  if (side === 'top') return { x: 0, y: -1 };
  return { x: 0, y: 1 };
}

function cubicPoint(p0: FlowPoint, c1: FlowPoint, c2: FlowPoint, p3: FlowPoint, t: number): FlowPoint {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
  };
}

function endpointLabelPosition(anchor: FlowPortAnchor, distance = 22): FlowPoint {
  const v = sideUnitVector(anchor.side);
  // Offset along edge exit vector and slightly above/beside the line for legibility
  const perpX = v.y !== 0 ? 12 : 0;
  const perpY = v.x !== 0 ? -12 : 0;
  return {
    x: anchor.x + v.x * distance + perpX,
    y: anchor.y + v.y * distance + perpY,
  };
}

export function routeFlowEdge(
  edge: FlowEdge,
  source: FlowPortAnchor,
  target: FlowPortAnchor,
  stubPx = 28
): FlowRoutedEdge {
  const routing = edge.routing ?? 'bezier';
  const safeStub = Math.max(12, stubPx);
  const sourceLabelPosition = edge.sourceLabel ? endpointLabelPosition(source) : undefined;
  const targetLabelPosition = edge.targetLabel ? endpointLabelPosition(target) : undefined;

  if (routing === 'straight') {
    const points: FlowPoint[] = [{ x: source.x, y: source.y }, { x: target.x, y: target.y }];
    return {
      edgeId: edge.id,
      routing,
      source,
      target,
      points,
      svgPath: `M ${source.x} ${source.y} L ${target.x} ${target.y}`,
      labelPosition: { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 },
      sourceLabelPosition,
      targetLabelPosition,
    };
  }

  const sv = sideUnitVector(source.side);
  const tv = sideUnitVector(target.side);

  if (routing === 'bezier') {
    const dist = Math.hypot(target.x - source.x, target.y - source.y);
    const offset = Math.max(safeStub, Math.min(160, dist * 0.45));
    const c1: FlowPoint = { x: source.x + sv.x * offset, y: source.y + sv.y * offset };
    const c2: FlowPoint = { x: target.x + tv.x * offset, y: target.y + tv.y * offset };
    const p0: FlowPoint = { x: source.x, y: source.y };
    const p3: FlowPoint = { x: target.x, y: target.y };

    return {
      edgeId: edge.id,
      routing,
      source,
      target,
      points: [p0, c1, c2, p3],
      svgPath: `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p3.x} ${p3.y}`,
      labelPosition: cubicPoint(p0, c1, c2, p3, 0.5),
      sourceLabelPosition,
      targetLabelPosition,
    };
  }

  // Orthogonal elbow routing
  const pStart: FlowPoint = { x: source.x, y: source.y };
  const pExit: FlowPoint = { x: source.x + sv.x * safeStub, y: source.y + sv.y * safeStub };
  const pEntry: FlowPoint = { x: target.x + tv.x * safeStub, y: target.y + tv.y * safeStub };
  const pEnd: FlowPoint = { x: target.x, y: target.y };
  const points: FlowPoint[] = [pStart, pExit];

  const horizontalExit = sv.x !== 0;
  const horizontalEntry = tv.x !== 0;

  if (horizontalExit && horizontalEntry) {
    const forward = (sv.x > 0 && pExit.x <= pEntry.x) || (sv.x < 0 && pExit.x >= pEntry.x);
    if (forward) {
      const midX = (pExit.x + pEntry.x) / 2;
      points.push({ x: midX, y: pExit.y }, { x: midX, y: pEntry.y });
    } else {
      const midY = pExit.y === pEntry.y ? pExit.y - safeStub * 2 : (pExit.y + pEntry.y) / 2;
      points.push({ x: pExit.x, y: midY }, { x: pEntry.x, y: midY });
    }
  } else if (!horizontalExit && !horizontalEntry) {
    const forward = (sv.y > 0 && pExit.y <= pEntry.y) || (sv.y < 0 && pExit.y >= pEntry.y);
    if (forward) {
      const midY = (pExit.y + pEntry.y) / 2;
      points.push({ x: pExit.x, y: midY }, { x: pEntry.x, y: midY });
    } else {
      const midX = pExit.x === pEntry.x ? pExit.x + safeStub * 2 : (pExit.x + pEntry.x) / 2;
      points.push({ x: midX, y: pExit.y }, { x: midX, y: pEntry.y });
    }
  } else if (horizontalExit) {
    points.push({ x: pEntry.x, y: pExit.y });
  } else {
    points.push({ x: pExit.x, y: pEntry.y });
  }

  points.push(pEntry, pEnd);
  const svgPath = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const midIdx = Math.floor(points.length / 2);
  const prevPt = points[midIdx - 1] ?? pStart;
  const currPt = points[midIdx] ?? pEnd;

  return {
    edgeId: edge.id,
    routing,
    source,
    target,
    points,
    svgPath,
    labelPosition: { x: (prevPt.x + currPt.x) / 2, y: (prevPt.y + currPt.y) / 2 },
    sourceLabelPosition,
    targetLabelPosition,
  };
}

export function routeAllFlowEdges(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[],
  options: {
    direction?: FlowLayoutDirection;
    defaultWidth?: number;
    defaultHeight?: number;
    stubPx?: number;
  } = {}
): FlowRoutedEdge[] {
  const direction = options.direction ?? 'LR';
  const defaultWidth = options.defaultWidth ?? DEFAULT_FLOW_NODE_WIDTH;
  const defaultHeight = options.defaultHeight ?? DEFAULT_FLOW_NODE_HEIGHT;
  const { outSide, inSide } = defaultSidesForDirection(direction);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const routed: FlowRoutedEdge[] = [];
  for (const edge of edges) {
    const srcNode = nodeMap.get(edge.sourceNodeId);
    const tgtNode = nodeMap.get(edge.targetNodeId);
    if (!srcNode || !tgtNode) continue;

    const sourceAnchor = resolvePortAnchor(srcNode, edge.sourcePortId, outSide, defaultWidth, defaultHeight);
    const targetAnchor = resolvePortAnchor(tgtNode, edge.targetPortId, inSide, defaultWidth, defaultHeight);
    routed.push(routeFlowEdge(edge, sourceAnchor, targetAnchor, options.stubPx));
  }
  return routed;
}
