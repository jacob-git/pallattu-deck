import {
  DEFAULT_FLOW_NODE_HEIGHT,
  DEFAULT_FLOW_NODE_WIDTH,
  resolveNodeSize,
} from './shapes.js';
import type {
  FlowAutoLayoutOptions,
  FlowAutoLayoutResult,
  FlowEdge,
  FlowGroup,
  FlowGroupBounds,
  FlowNode,
  FlowRect,
} from './types.js';

export const DEFAULT_NODE_WIDTH = DEFAULT_FLOW_NODE_WIDTH;
export const DEFAULT_NODE_HEIGHT = DEFAULT_FLOW_NODE_HEIGHT;

function breakCyclesDfs(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[]
): { acyclicEdges: Array<{ id: string; from: string; to: string }>; reversedEdgeIds: string[] } {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const outgoing = new Map<string, FlowEdge[]>();
  for (const node of nodes) outgoing.set(node.id, []);
  for (const edge of edges) {
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) continue;
    if (edge.sourceNodeId === edge.targetNodeId) continue;
    outgoing.get(edge.sourceNodeId)?.push(edge);
  }

  const state = new Map<string, number>();
  const backEdgeIds = new Set<string>();

  const dfs = (id: string): void => {
    state.set(id, 1);
    for (const edge of outgoing.get(id) ?? []) {
      const nextState = state.get(edge.targetNodeId) ?? 0;
      if (nextState === 1) {
        backEdgeIds.add(edge.id);
      } else if (nextState === 0) {
        dfs(edge.targetNodeId);
      }
    }
    state.set(id, 2);
  };

  for (const node of nodes) {
    if ((state.get(node.id) ?? 0) === 0) dfs(node.id);
  }

  const acyclicEdges: Array<{ id: string; from: string; to: string }> = [];
  const reversedEdgeIds: string[] = [];
  for (const edge of edges) {
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) continue;
    if (edge.sourceNodeId === edge.targetNodeId) continue;
    if (backEdgeIds.has(edge.id)) {
      reversedEdgeIds.push(edge.id);
      acyclicEdges.push({ id: edge.id, from: edge.targetNodeId, to: edge.sourceNodeId });
    } else {
      acyclicEdges.push({ id: edge.id, from: edge.sourceNodeId, to: edge.targetNodeId });
    }
  }

  return { acyclicEdges, reversedEdgeIds };
}

function assignRanks(
  nodes: readonly FlowNode[],
  acyclicEdges: readonly { id: string; from: string; to: string }[]
): Map<string, number> {
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  const rank = new Map<string, number>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    outgoing.set(n.id, []);
    rank.set(n.id, 0);
  }

  for (const e of acyclicEdges) {
    outgoing.get(e.from)?.push(e.to);
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) queue.push(n.id);
  }

  let head = 0;
  while (head < queue.length) {
    const id = queue[head++];
    if (id === undefined) break;
    const uRank = rank.get(id) ?? 0;
    for (const nextId of outgoing.get(id) ?? []) {
      const nextRank = uRank + 1;
      if (nextRank > (rank.get(nextId) ?? 0)) rank.set(nextId, nextRank);
      const deg = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, deg);
      if (deg === 0) queue.push(nextId);
    }
  }

  return rank;
}

function minimizeLayerCrossings(
  layers: string[][],
  acyclicEdges: readonly { id: string; from: string; to: string }[],
  sweeps: number
): void {
  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  for (const layer of layers) {
    for (const id of layer) {
      parents.set(id, []);
      children.set(id, []);
    }
  }
  for (const e of acyclicEdges) {
    children.get(e.from)?.push(e.to);
    parents.get(e.to)?.push(e.from);
  }

  const orderLayerByNeighbors = (layer: string[], neighborMap: Map<string, string[]>, refPos: Map<string, number>) => {
    const bary = new Map<string, number>();
    for (let idx = 0; idx < layer.length; idx++) {
      const id = layer[idx];
      if (!id) continue;
      const refs = neighborMap.get(id) ?? [];
      if (refs.length === 0) {
        bary.set(id, idx);
      } else {
        const sum = refs.reduce((acc, r) => acc + (refPos.get(r) ?? idx), 0);
        bary.set(id, sum / refs.length);
      }
    }
    layer.sort((a, b) => {
      const diff = (bary.get(a) ?? 0) - (bary.get(b) ?? 0);
      return diff !== 0 ? diff : a.localeCompare(b);
    });
  };

  for (let s = 0; s < sweeps; s++) {
    for (let r = 1; r < layers.length; r++) {
      const prev = layers[r - 1];
      const curr = layers[r];
      if (!prev || !curr) continue;
      const refPos = new Map(prev.map((id, i) => [id, i]));
      orderLayerByNeighbors(curr, parents, refPos);
    }
    for (let r = layers.length - 2; r >= 0; r--) {
      const next = layers[r + 1];
      const curr = layers[r];
      if (!next || !curr) continue;
      const refPos = new Map(next.map((id, i) => [id, i]));
      orderLayerByNeighbors(curr, children, refPos);
    }
  }
}

function clusterLayerByGroup(
  layer: string[],
  nodeMap: ReadonlyMap<string, FlowNode>
): string[] {
  if (layer.length <= 2) return layer;
  const clusterStats = new Map<string, { sum: number; count: number; firstIdx: number }>();
  const clusterKeyFor = (id: string): string => {
    const groupId = nodeMap.get(id)?.groupId;
    return groupId ? `g:${groupId}` : `u:${id}`;
  };
  for (let i = 0; i < layer.length; i++) {
    const id = layer[i];
    if (!id) continue;
    const key = clusterKeyFor(id);
    const existing = clusterStats.get(key);
    if (existing) {
      existing.sum += i;
      existing.count += 1;
    } else {
      clusterStats.set(key, { sum: i, count: 1, firstIdx: i });
    }
  }
  const indexMap = new Map(layer.map((id, i) => [id, i]));
  return [...layer].sort((a, b) => {
    const ka = clusterKeyFor(a);
    const kb = clusterKeyFor(b);
    if (ka === kb) {
      return (indexMap.get(a) ?? 0) - (indexMap.get(b) ?? 0);
    }
    const sa = clusterStats.get(ka)!;
    const sb = clusterStats.get(kb)!;
    const meanDiff = sa.sum / sa.count - sb.sum / sb.count;
    if (meanDiff !== 0) return meanDiff;
    return sa.firstIdx - sb.firstIdx;
  });
}

function separateOverlappingGroups(
  positionedById: Map<string, FlowNode>,
  groups: readonly FlowGroup[],
  horizontal: boolean,
  groupGap: number,
  defaultWidth: number,
  defaultHeight: number
): void {
  if (groups.length < 2) return;
  const currentNodes = [...positionedById.values()];
  const boundsList = computeGroupBounds(currentNodes, groups, defaultWidth, defaultHeight);
  if (boundsList.length < 2) return;

  interface GroupBox {
    groupId: string;
    nodeIds: string[];
    minMajor: number;
    maxMajor: number;
    minMinor: number;
    maxMinor: number;
  }

  const boxes: GroupBox[] = boundsList.map((gb) => ({
    groupId: gb.groupId,
    nodeIds: gb.nodeIds,
    minMajor: horizontal ? gb.x : gb.y,
    maxMajor: horizontal ? gb.x + gb.width : gb.y + gb.height,
    minMinor: horizontal ? gb.y : gb.x,
    maxMinor: horizontal ? gb.y + gb.height : gb.x + gb.width,
  }));

  boxes.sort((a, b) => {
    const minorDiff = a.minMinor - b.minMinor;
    if (minorDiff !== 0) return minorDiff;
    const majorDiff = a.minMajor - b.minMajor;
    return majorDiff !== 0 ? majorDiff : a.groupId.localeCompare(b.groupId);
  });

  const requiredGap = Math.max(16, groupGap * 0.5);
  for (let i = 1; i < boxes.length; i++) {
    const curr = boxes[i]!;
    let shift = 0;
    for (let j = 0; j < i; j++) {
      const prev = boxes[j]!;
      const majorOverlaps =
        curr.minMajor < prev.maxMajor + requiredGap &&
        prev.minMajor < curr.maxMajor + requiredGap;
      if (!majorOverlaps) continue;
      const neededMinor = prev.maxMinor + requiredGap;
      if (curr.minMinor + shift < neededMinor) {
        shift = neededMinor - curr.minMinor;
      }
    }
    if (shift > 0) {
      curr.minMinor += shift;
      curr.maxMinor += shift;
      for (const nodeId of curr.nodeIds) {
        const node = positionedById.get(nodeId);
        if (!node) continue;
        positionedById.set(
          nodeId,
          horizontal ? { ...node, y: node.y + shift } : { ...node, x: node.x + shift }
        );
      }
    }
  }
}

export function computeGroupBounds(
  nodes: readonly FlowNode[],
  groups: readonly FlowGroup[] = [],
  defaultWidth = DEFAULT_NODE_WIDTH,
  defaultHeight = DEFAULT_NODE_HEIGHT
): FlowGroupBounds[] {
  const out: FlowGroupBounds[] = [];
  for (const group of groups) {
    const members = nodes.filter((n) => n.groupId === group.id);
    if (members.length === 0) continue;
    const pad = group.padding ?? 24;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const node of members) {
      const { width: w, height: h } = resolveNodeSize(node, defaultWidth, defaultHeight);
      if (node.x < minX) minX = node.x;
      if (node.y < minY) minY = node.y;
      if (node.x + w > maxX) maxX = node.x + w;
      if (node.y + h > maxY) maxY = node.y + h;
    }

    out.push({
      groupId: group.id,
      label: group.label,
      x: minX - pad,
      y: minY - pad,
      width: maxX - minX + pad * 2,
      height: maxY - minY + pad * 2,
      nodeIds: members.map((m) => m.id),
    });
  }
  return out;
}

export function computeGraphBounds(
  nodes: readonly FlowNode[],
  groups: readonly FlowGroup[] = [],
  defaultWidth = DEFAULT_NODE_WIDTH,
  defaultHeight = DEFAULT_NODE_HEIGHT
): FlowRect {
  if (nodes.length === 0) return { x: 0, y: 0, width: 0, height: 0 };

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const node of nodes) {
    const { width: w, height: h } = resolveNodeSize(node, defaultWidth, defaultHeight);
    if (node.x < minX) minX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.x + w > maxX) maxX = node.x + w;
    if (node.y + h > maxY) maxY = node.y + h;
  }

  for (const gb of computeGroupBounds(nodes, groups, defaultWidth, defaultHeight)) {
    if (gb.x < minX) minX = gb.x;
    if (gb.y < minY) minY = gb.y;
    if (gb.x + gb.width > maxX) maxX = gb.x + gb.width;
    if (gb.y + gb.height > maxY) maxY = gb.y + gb.height;
  }

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function autoLayoutFlowGraph(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[],
  options: FlowAutoLayoutOptions = {},
  groups: readonly FlowGroup[] = []
): FlowAutoLayoutResult {
  const direction = options.direction ?? 'LR';
  const rankGap = options.rankGap ?? 80;
  const nodeGap = options.nodeGap ?? 36;
  const originX = options.originX ?? 40;
  const originY = options.originY ?? 40;
  const defaultWidth = options.defaultWidth ?? DEFAULT_NODE_WIDTH;
  const defaultHeight = options.defaultHeight ?? DEFAULT_NODE_HEIGHT;
  const sweeps = options.sweeps ?? 3;
  const respectGroups = options.respectGroups ?? groups.length > 0;
  const groupGap = Math.max(nodeGap, options.groupGap ?? 48);

  if (nodes.length === 0) {
    return {
      nodes: [],
      layers: [],
      reversedEdgeIds: [],
      bounds: { x: 0, y: 0, width: 0, height: 0 },
      groupBounds: [],
    };
  }

  const { acyclicEdges, reversedEdgeIds } = breakCyclesDfs(nodes, edges);
  const ranks = assignRanks(nodes, acyclicEdges);

  let maxRank = 0;
  for (const r of ranks.values()) {
    if (r > maxRank) maxRank = r;
  }

  let layers: string[][] = Array.from({ length: maxRank + 1 }, () => []);
  for (const node of nodes) {
    const r = ranks.get(node.id) ?? 0;
    layers[r]?.push(node.id);
  }
  minimizeLayerCrossings(layers, acyclicEdges, sweeps);

  const horizontal = direction === 'LR' || direction === 'RL';
  const reversedAxis = direction === 'RL' || direction === 'BT';
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  if (respectGroups && groups.length > 0) {
    layers = layers.map((layer) => clusterLayerByGroup(layer, nodeMap));
  }

  const gapBetween = (prevId: string | undefined, currId: string | undefined): number => {
    if (!respectGroups || groups.length === 0 || !prevId || !currId) return nodeGap;
    const prevGroup = nodeMap.get(prevId)?.groupId ?? '';
    const currGroup = nodeMap.get(currId)?.groupId ?? '';
    return prevGroup !== currGroup ? groupGap : nodeGap;
  };

  const rankBreadths = layers.map((layer) => {
    let maxSpan = 0;
    for (const id of layer) {
      const n = nodeMap.get(id);
      if (!n) continue;
      const size = resolveNodeSize(n, defaultWidth, defaultHeight);
      const span = horizontal ? size.width : size.height;
      if (span > maxSpan) maxSpan = span;
    }
    return maxSpan;
  });

  const layerMinorSpans = layers.map((layer) => {
    let total = 0;
    for (let i = 0; i < layer.length; i++) {
      const id = layer[i]!;
      const n = nodeMap.get(id);
      if (!n) continue;
      const size = resolveNodeSize(n, defaultWidth, defaultHeight);
      total += horizontal ? size.height : size.width;
      if (i > 0) total += gapBetween(layer[i - 1], id);
    }
    return total;
  });
  const maxMinorSpan = Math.max(0, ...layerMinorSpans);

  const orderedLayers = reversedAxis ? [...layers].reverse() : layers;
  const orderedBreadths = reversedAxis ? [...rankBreadths].reverse() : rankBreadths;
  const orderedMinorSpans = reversedAxis ? [...layerMinorSpans].reverse() : layerMinorSpans;

  const positionedById = new Map<string, FlowNode>();
  let majorCursor = horizontal ? originX : originY;

  for (let li = 0; li < orderedLayers.length; li++) {
    const layer = orderedLayers[li] ?? [];
    const breadth = orderedBreadths[li] ?? 0;
    const minorSpan = orderedMinorSpans[li] ?? 0;
    let minorCursor = (horizontal ? originY : originX) + (maxMinorSpan - minorSpan) / 2;

    for (let i = 0; i < layer.length; i++) {
      const id = layer[i]!;
      if (i > 0) {
        minorCursor += gapBetween(layer[i - 1], id);
      }
      const orig = nodeMap.get(id);
      if (!orig) continue;
      const { width: w, height: h } = resolveNodeSize(orig, defaultWidth, defaultHeight);

      const x = horizontal ? majorCursor + (breadth - w) / 2 : minorCursor;
      const y = horizontal ? minorCursor : majorCursor + (breadth - h) / 2;
      positionedById.set(id, { ...orig, x, y });
      minorCursor += horizontal ? h : w;
    }

    majorCursor += breadth + rankGap;
  }

  if (respectGroups && groups.length > 0) {
    separateOverlappingGroups(
      positionedById,
      groups,
      horizontal,
      groupGap,
      defaultWidth,
      defaultHeight
    );
  }

  const positionedNodes = nodes.map((n) => positionedById.get(n.id) ?? { ...n });
  return {
    nodes: positionedNodes,
    layers,
    reversedEdgeIds,
    bounds: computeGraphBounds(positionedNodes, groups, defaultWidth, defaultHeight),
    groupBounds: computeGroupBounds(positionedNodes, groups, defaultWidth, defaultHeight),
  };
}
