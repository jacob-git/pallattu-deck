import type {
  FlowEdge,
  FlowGraphConfig,
  FlowNode,
  FlowPort,
  FlowPortCompatibilityResult,
  FlowValidationIssue,
  FlowValidationResult,
} from './types.js';

export function detectFlowCycles(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[]
): string[][] {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const outgoing = new Map<string, string[]>();
  for (const id of nodeIds) outgoing.set(id, []);
  for (const edge of edges) {
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) continue;
    outgoing.get(edge.sourceNodeId)?.push(edge.targetNodeId);
  }

  const state = new Map<string, number>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  const dfs = (id: string): void => {
    state.set(id, 1);
    stack.push(id);
    for (const next of outgoing.get(id) ?? []) {
      const nextState = state.get(next) ?? 0;
      if (nextState === 1) {
        const idx = stack.indexOf(next);
        if (idx >= 0) cycles.push([...stack.slice(idx), next]);
      } else if (nextState === 0) {
        dfs(next);
      }
    }
    stack.pop();
    state.set(id, 2);
  };

  for (const node of nodes) {
    if ((state.get(node.id) ?? 0) === 0) dfs(node.id);
  }
  return cycles;
}

function findPort(node: FlowNode, portId: string | undefined): FlowPort | undefined {
  if (!portId) return undefined;
  return node.ports?.find((p) => p.id === portId);
}

export function canConnectPorts(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[],
  sourceNodeId: string,
  sourcePortId: string | undefined,
  targetNodeId: string,
  targetPortId: string | undefined,
  ignoreEdgeId?: string
): FlowPortCompatibilityResult {
  if (sourceNodeId === targetNodeId) {
    return { compatible: false, reason: 'Cannot connect a node to itself.' };
  }

  const sourceNode = nodes.find((n) => n.id === sourceNodeId);
  const targetNode = nodes.find((n) => n.id === targetNodeId);
  if (!sourceNode || !targetNode) {
    return { compatible: false, reason: 'Source or target node does not exist.' };
  }

  const sourcePort = findPort(sourceNode, sourcePortId);
  const targetPort = findPort(targetNode, targetPortId);

  if (sourcePortId && !sourcePort) {
    return { compatible: false, reason: `Unknown source port "${sourcePortId}".` };
  }
  if (targetPortId && !targetPort) {
    return { compatible: false, reason: `Unknown target port "${targetPortId}".` };
  }

  if (sourcePort && sourcePort.direction !== 'out') {
    return { compatible: false, reason: `Source port "${sourcePort.id}" must have direction "out".` };
  }
  if (targetPort && targetPort.direction !== 'in') {
    return { compatible: false, reason: `Target port "${targetPort.id}" must have direction "in".` };
  }

  if (sourcePort?.dataType && targetPort?.dataType && sourcePort.dataType !== targetPort.dataType) {
    return {
      compatible: false,
      reason: `Port dataType mismatch: "${sourcePort.dataType}" cannot connect to "${targetPort.dataType}".`,
    };
  }

  for (const edge of edges) {
    if (ignoreEdgeId && edge.id === ignoreEdgeId) continue;
    if (
      edge.sourceNodeId === sourceNodeId &&
      edge.targetNodeId === targetNodeId &&
      edge.sourcePortId === sourcePortId &&
      edge.targetPortId === targetPortId
    ) {
      return { compatible: false, reason: 'Duplicate connection between the same ports.' };
    }
  }

  if (sourcePort?.maxConnections !== undefined) {
    const used = edges.filter(
      (e) => e.id !== ignoreEdgeId && e.sourceNodeId === sourceNodeId && e.sourcePortId === sourcePortId
    ).length;
    if (used >= sourcePort.maxConnections) {
      return { compatible: false, reason: `Source port "${sourcePort.id}" reached maxConnections (${sourcePort.maxConnections}).` };
    }
  }

  if (targetPort?.maxConnections !== undefined) {
    const used = edges.filter(
      (e) => e.id !== ignoreEdgeId && e.targetNodeId === targetNodeId && e.targetPortId === targetPortId
    ).length;
    if (used >= targetPort.maxConnections) {
      return { compatible: false, reason: `Target port "${targetPort.id}" reached maxConnections (${targetPort.maxConnections}).` };
    }
  }

  return { compatible: true };
}

export function validateFlowGraph(
  config: Pick<FlowGraphConfig, 'nodes' | 'edges' | 'groups'>
): FlowValidationResult {
  const issues: FlowValidationIssue[] = [];
  const groupIds = new Set<string>();

  for (let i = 0; i < (config.groups ?? []).length; i++) {
    const grp = config.groups?.[i];
    if (!grp) continue;
    if (!grp.id) {
      issues.push({ path: `groups[${i}].id`, code: 'MISSING_ID', message: 'Group id is required.' });
    } else if (groupIds.has(grp.id)) {
      issues.push({ path: `groups[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate group id "${grp.id}".` });
    } else {
      groupIds.add(grp.id);
    }
  }

  const nodeIds = new Set<string>();
  for (let i = 0; i < config.nodes.length; i++) {
    const node = config.nodes[i];
    if (!node) continue;
    if (!node.id) {
      issues.push({ path: `nodes[${i}].id`, code: 'MISSING_ID', message: 'Node id is required.' });
    } else if (nodeIds.has(node.id)) {
      issues.push({ path: `nodes[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate node id "${node.id}".` });
    } else {
      nodeIds.add(node.id);
    }

    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
      issues.push({ path: `nodes[${i}]`, code: 'INVALID_COORDS', message: `Node "${node.id}" requires finite x and y coordinates.` });
    }
    if (node.width !== undefined && (!Number.isFinite(node.width) || node.width <= 0)) {
      issues.push({ path: `nodes[${i}].width`, code: 'INVALID_SIZE', message: `Node "${node.id}" width must be positive.` });
    }
    if (node.height !== undefined && (!Number.isFinite(node.height) || node.height <= 0)) {
      issues.push({ path: `nodes[${i}].height`, code: 'INVALID_SIZE', message: `Node "${node.id}" height must be positive.` });
    }
    if (node.groupId && !groupIds.has(node.groupId)) {
      issues.push({ path: `nodes[${i}].groupId`, code: 'UNKNOWN_GROUP', message: `Node "${node.id}" references unknown group "${node.groupId}".` });
    }

    const portIds = new Set<string>();
    for (let j = 0; j < (node.ports ?? []).length; j++) {
      const port = node.ports?.[j];
      if (!port) continue;
      if (!port.id) {
        issues.push({ path: `nodes[${i}].ports[${j}].id`, code: 'MISSING_ID', message: 'Port id is required.' });
      } else if (portIds.has(port.id)) {
        issues.push({ path: `nodes[${i}].ports[${j}].id`, code: 'DUPLICATE_ID', message: `Duplicate port id "${port.id}" on node "${node.id}".` });
      } else {
        portIds.add(port.id);
      }
      if (port.maxConnections !== undefined && (!Number.isInteger(port.maxConnections) || port.maxConnections < 1)) {
        issues.push({ path: `nodes[${i}].ports[${j}].maxConnections`, code: 'INVALID_CAPACITY', message: 'maxConnections must be an integer >= 1.' });
      }
    }
  }

  const edgeIds = new Set<string>();
  for (let i = 0; i < config.edges.length; i++) {
    const edge = config.edges[i];
    if (!edge) continue;
    if (!edge.id) {
      issues.push({ path: `edges[${i}].id`, code: 'MISSING_ID', message: 'Edge id is required.' });
    } else if (edgeIds.has(edge.id)) {
      issues.push({ path: `edges[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate edge id "${edge.id}".` });
    } else {
      edgeIds.add(edge.id);
    }

    const compat = canConnectPorts(
      config.nodes,
      config.edges,
      edge.sourceNodeId,
      edge.sourcePortId,
      edge.targetNodeId,
      edge.targetPortId,
      edge.id
    );
    if (!compat.compatible) {
      issues.push({
        path: `edges[${i}]`,
        code: 'INCOMPATIBLE_CONNECTION',
        message: compat.reason ?? 'Invalid edge connection.',
      });
    }
  }

  return { valid: issues.length === 0, issues };
}
