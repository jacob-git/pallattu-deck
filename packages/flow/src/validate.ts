import { isValidFlowNodeIcon } from './icons.js';
import {
  VALID_FLOW_EDGE_LINE_STYLES,
  VALID_FLOW_EDGE_MARKERS,
  VALID_FLOW_EDGE_STROKE_WIDTHS,
  VALID_FLOW_NODE_SHAPES,
} from './shapes.js';
import type {
  FlowEdge,
  FlowGraphConfig,
  FlowNode,
  FlowPort,
  FlowPortCompatibilityResult,
  FlowValidationIssue,
  FlowValidationResult,
} from './types.js';

const NODE_SHAPE_SET = new Set<string>(VALID_FLOW_NODE_SHAPES);
const EDGE_LINE_STYLE_SET = new Set<string>(VALID_FLOW_EDGE_LINE_STYLES);
const EDGE_STROKE_WIDTH_SET = new Set<string>(VALID_FLOW_EDGE_STROKE_WIDTHS);
const EDGE_MARKER_SET = new Set<string>(VALID_FLOW_EDGE_MARKERS);
const ENTITY_KEY_SET = new Set<string>(['PK', 'FK', 'UK']);
const CLASS_VIS_SET = new Set<string>(['+', '-', '#', '~']);
const LAYOUT_MODE_SET = new Set<string>(['hierarchical', 'swimlane']);
const SEQ_PARTICIPANT_KIND_SET = new Set<string>(['participant', 'actor', 'database', 'queue', 'service']);
const SEQ_ARROW_STYLE_SET = new Set<string>(['sync', 'async', 'reply', 'replyAsync']);
const SEQ_FRAME_KIND_SET = new Set<string>(['alt', 'opt', 'loop', 'par', 'critical']);
const SEQ_NOTE_PLACEMENT_SET = new Set<string>(['left', 'right', 'over']);
const GIT_COMMIT_TYPE_SET = new Set<string>(['normal', 'reverse', 'highlight']);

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
  config: Pick<
    FlowGraphConfig,
    'nodes' | 'edges' | 'groups' | 'layoutMode' | 'sequence' | 'gitGraph' | 'timeline' | 'journey' | 'packet' | 'quadrant'
  >
): FlowValidationResult {
  const issues: FlowValidationIssue[] = [];
  if (config.layoutMode !== undefined && !LAYOUT_MODE_SET.has(config.layoutMode)) {
    issues.push({
      path: 'layoutMode',
      code: 'INVALID_LAYOUT_MODE',
      message: `Unsupported layoutMode "${String(config.layoutMode)}".`,
    });
  }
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
    if (node.shape !== undefined && !NODE_SHAPE_SET.has(node.shape)) {
      issues.push({ path: `nodes[${i}].shape`, code: 'INVALID_SHAPE', message: `Node "${node.id}" has unsupported shape "${String(node.shape)}".` });
    }
    if (node.icon !== undefined && !isValidFlowNodeIcon(node.icon)) {
      issues.push({ path: `nodes[${i}].icon`, code: 'INVALID_ICON', message: `Node "${node.id}" has unsupported icon "${String(node.icon)}".` });
    }
    if (node.fields !== undefined) {
      if (!Array.isArray(node.fields)) {
        issues.push({ path: `nodes[${i}].fields`, code: 'INVALID_FIELD', message: `Node "${node.id}" fields must be an array.` });
      } else {
        for (let f = 0; f < node.fields.length; f++) {
          const field = node.fields[f];
          if (!field || typeof field !== 'object' || typeof field.name !== 'string' || !field.name.trim()) {
            issues.push({ path: `nodes[${i}].fields[${f}].name`, code: 'INVALID_FIELD', message: `Field at index ${f} requires a non-empty name.` });
            continue;
          }
          if (field.type !== undefined && typeof field.type !== 'string') {
            issues.push({ path: `nodes[${i}].fields[${f}].type`, code: 'INVALID_FIELD', message: `Field "${field.name}" type must be a string.` });
          }
          if (field.key !== undefined && !ENTITY_KEY_SET.has(field.key)) {
            issues.push({ path: `nodes[${i}].fields[${f}].key`, code: 'INVALID_FIELD', message: `Field "${field.name}" key must be PK, FK, or UK.` });
          }
          if (field.nullable !== undefined && typeof field.nullable !== 'boolean') {
            issues.push({ path: `nodes[${i}].fields[${f}].nullable`, code: 'INVALID_FIELD', message: `Field "${field.name}" nullable must be a boolean.` });
          }
        }
      }
    }
    if (node.subtitle !== undefined && typeof node.subtitle !== 'string') {
      issues.push({ path: `nodes[${i}].subtitle`, code: 'INVALID_FIELD', message: `Node "${node.id}" subtitle must be a string.` });
    }
    if (node.stereotype !== undefined && typeof node.stereotype !== 'string') {
      issues.push({ path: `nodes[${i}].stereotype`, code: 'INVALID_FIELD', message: `Node "${node.id}" stereotype must be a string.` });
    }
    for (const memberKind of ['attributes', 'methods'] as const) {
      const members = node[memberKind];
      if (members === undefined) continue;
      if (!Array.isArray(members)) {
        issues.push({ path: `nodes[${i}].${memberKind}`, code: 'INVALID_MEMBER', message: `Node "${node.id}" ${memberKind} must be an array.` });
        continue;
      }
      for (let m = 0; m < members.length; m++) {
        const mem = members[m];
        if (!mem || typeof mem !== 'object' || typeof mem.name !== 'string' || !mem.name.trim()) {
          issues.push({ path: `nodes[${i}].${memberKind}[${m}].name`, code: 'INVALID_MEMBER', message: `Member at index ${m} requires a non-empty name.` });
          continue;
        }
        if (mem.visibility !== undefined && !CLASS_VIS_SET.has(mem.visibility)) {
          issues.push({ path: `nodes[${i}].${memberKind}[${m}].visibility`, code: 'INVALID_MEMBER', message: `Member "${mem.name}" visibility must be +, -, #, or ~.` });
        }
        if (mem.type !== undefined && typeof mem.type !== 'string') {
          issues.push({ path: `nodes[${i}].${memberKind}[${m}].type`, code: 'INVALID_MEMBER', message: `Member "${mem.name}" type must be a string.` });
        }
        if (mem.params !== undefined && typeof mem.params !== 'string') {
          issues.push({ path: `nodes[${i}].${memberKind}[${m}].params`, code: 'INVALID_MEMBER', message: `Member "${mem.name}" params must be a string.` });
        }
        if (mem.static !== undefined && typeof mem.static !== 'boolean') {
          issues.push({ path: `nodes[${i}].${memberKind}[${m}].static`, code: 'INVALID_MEMBER', message: `Member "${mem.name}" static must be a boolean.` });
        }
      }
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

    if (edge.lineStyle !== undefined && !EDGE_LINE_STYLE_SET.has(edge.lineStyle)) {
      issues.push({ path: `edges[${i}].lineStyle`, code: 'INVALID_EDGE_STYLE', message: `Edge "${edge.id}" has unsupported lineStyle "${String(edge.lineStyle)}".` });
    }
    if (edge.strokeWidth !== undefined && !EDGE_STROKE_WIDTH_SET.has(edge.strokeWidth)) {
      issues.push({ path: `edges[${i}].strokeWidth`, code: 'INVALID_EDGE_STYLE', message: `Edge "${edge.id}" has unsupported strokeWidth "${String(edge.strokeWidth)}".` });
    }
    if (edge.markerStart !== undefined && !EDGE_MARKER_SET.has(edge.markerStart)) {
      issues.push({ path: `edges[${i}].markerStart`, code: 'INVALID_EDGE_STYLE', message: `Edge "${edge.id}" has unsupported markerStart "${String(edge.markerStart)}".` });
    }
    if (edge.markerEnd !== undefined && !EDGE_MARKER_SET.has(edge.markerEnd)) {
      issues.push({ path: `edges[${i}].markerEnd`, code: 'INVALID_EDGE_STYLE', message: `Edge "${edge.id}" has unsupported markerEnd "${String(edge.markerEnd)}".` });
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

  if (config.sequence !== undefined) {
    const seq = config.sequence;
    if (!seq || typeof seq !== 'object' || !Array.isArray(seq.participants) || seq.participants.length === 0) {
      issues.push({
        path: 'sequence.participants',
        code: 'INVALID_SEQUENCE',
        message: 'Sequence diagram requires a non-empty participants array.',
      });
    } else {
      const pIds = new Set<string>();
      for (let i = 0; i < seq.participants.length; i++) {
        const p = seq.participants[i];
        if (!p || typeof p.id !== 'string' || !p.id) {
          issues.push({ path: `sequence.participants[${i}].id`, code: 'INVALID_SEQUENCE', message: 'Participant id is required.' });
        } else if (pIds.has(p.id)) {
          issues.push({ path: `sequence.participants[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate participant id "${p.id}".` });
        } else {
          pIds.add(p.id);
        }
        if (p?.kind !== undefined && !SEQ_PARTICIPANT_KIND_SET.has(p.kind)) {
          issues.push({ path: `sequence.participants[${i}].kind`, code: 'INVALID_SEQUENCE', message: `Unsupported participant kind "${String(p.kind)}".` });
        }
      }
      if (!Array.isArray(seq.messages)) {
        issues.push({ path: 'sequence.messages', code: 'INVALID_SEQUENCE', message: 'Sequence diagram messages must be an array.' });
      } else {
        for (let i = 0; i < seq.messages.length; i++) {
          const m = seq.messages[i];
          if (!m || !pIds.has(m.from) || !pIds.has(m.to)) {
            issues.push({ path: `sequence.messages[${i}]`, code: 'INVALID_SEQUENCE', message: 'Sequence message references unknown participant.' });
          }
          if (m?.style !== undefined && !SEQ_ARROW_STYLE_SET.has(m.style)) {
            issues.push({ path: `sequence.messages[${i}].style`, code: 'INVALID_SEQUENCE', message: `Unsupported message style "${String(m.style)}".` });
          }
        }
        for (let i = 0; i < (seq.frames ?? []).length; i++) {
          const fr = seq.frames?.[i];
          if (!fr || !SEQ_FRAME_KIND_SET.has(fr.kind)) {
            issues.push({ path: `sequence.frames[${i}].kind`, code: 'INVALID_SEQUENCE', message: 'Unsupported sequence frame kind.' });
            continue;
          }
          if (!Number.isInteger(fr.startMessageIndex) || !Number.isInteger(fr.endMessageIndex) || fr.startMessageIndex > fr.endMessageIndex) {
            issues.push({ path: `sequence.frames[${i}]`, code: 'INVALID_SEQUENCE', message: 'Frame message index range is invalid.' });
          }
        }
        for (let i = 0; i < (seq.notes ?? []).length; i++) {
          const note = seq.notes?.[i];
          if (!note || !SEQ_NOTE_PLACEMENT_SET.has(note.placement) || !Array.isArray(note.participants) || note.participants.length === 0) {
            issues.push({ path: `sequence.notes[${i}]`, code: 'INVALID_SEQUENCE', message: 'Sequence note requires valid placement and participant.' });
            continue;
          }
          if (note.participants.some((pid) => !pIds.has(pid))) {
            issues.push({ path: `sequence.notes[${i}].participants`, code: 'INVALID_SEQUENCE', message: 'Sequence note references unknown participant.' });
          }
        }
      }
    }
  }

  if (config.gitGraph !== undefined) {
    const gg = config.gitGraph;
    if (!gg || typeof gg !== 'object' || !Array.isArray(gg.branches) || gg.branches.length === 0) {
      issues.push({
        path: 'gitGraph.branches',
        code: 'INVALID_GIT_GRAPH',
        message: 'Git graph requires a non-empty branches array.',
      });
    } else {
      if (gg.orientation !== undefined && gg.orientation !== 'LR' && gg.orientation !== 'TB') {
        issues.push({
          path: 'gitGraph.orientation',
          code: 'INVALID_GIT_GRAPH',
          message: `Unsupported gitGraph orientation "${String(gg.orientation)}".`,
        });
      }
      const bNames = new Set<string>();
      for (let i = 0; i < gg.branches.length; i++) {
        const br = gg.branches[i];
        if (!br || typeof br.name !== 'string' || !br.name) {
          issues.push({ path: `gitGraph.branches[${i}].name`, code: 'INVALID_GIT_GRAPH', message: 'Branch name is required.' });
        } else if (bNames.has(br.name)) {
          issues.push({ path: `gitGraph.branches[${i}].name`, code: 'DUPLICATE_ID', message: `Duplicate branch name "${br.name}".` });
        } else {
          bNames.add(br.name);
        }
      }
      if (!Array.isArray(gg.commits)) {
        issues.push({ path: 'gitGraph.commits', code: 'INVALID_GIT_GRAPH', message: 'Git graph commits must be an array.' });
      } else {
        const cIds = new Set<string>();
        for (let i = 0; i < gg.commits.length; i++) {
          const c = gg.commits[i];
          if (!c || typeof c.id !== 'string' || !c.id) {
            issues.push({ path: `gitGraph.commits[${i}].id`, code: 'INVALID_GIT_GRAPH', message: 'Commit id is required.' });
          } else if (cIds.has(c.id)) {
            issues.push({ path: `gitGraph.commits[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate commit id "${c.id}".` });
          } else {
            cIds.add(c.id);
          }
          if (!c || !bNames.has(c.branch)) {
            issues.push({ path: `gitGraph.commits[${i}].branch`, code: 'INVALID_GIT_GRAPH', message: 'Commit references unknown branch.' });
          }
          if (c?.type !== undefined && !GIT_COMMIT_TYPE_SET.has(c.type)) {
            issues.push({ path: `gitGraph.commits[${i}].type`, code: 'INVALID_GIT_GRAPH', message: `Unsupported commit type "${String(c.type)}".` });
          }
          for (const pid of c?.parents ?? []) {
            if (!cIds.has(pid)) {
              issues.push({ path: `gitGraph.commits[${i}].parents`, code: 'INVALID_GIT_GRAPH', message: `Commit parent "${pid}" must precede commit "${c?.id ?? ''}".` });
            }
          }
          if (c?.cherryPickFrom && !cIds.has(c.cherryPickFrom)) {
            issues.push({ path: `gitGraph.commits[${i}].cherryPickFrom`, code: 'INVALID_GIT_GRAPH', message: `Cherry-pick source "${c.cherryPickFrom}" must precede commit "${c.id}".` });
          }
        }
      }
    }
  }

  if (config.timeline !== undefined) {
    const tl = config.timeline;
    if (!tl || typeof tl !== 'object' || !Array.isArray(tl.sections) || tl.sections.length === 0) {
      issues.push({
        path: 'timeline.sections',
        code: 'INVALID_TIMELINE',
        message: 'Timeline diagram requires a non-empty sections array.',
      });
    } else {
      const secIds = new Set<string>();
      const periodIds = new Set<string>();
      for (let i = 0; i < tl.sections.length; i++) {
        const sec = tl.sections[i];
        if (!sec || typeof sec.id !== 'string' || !sec.id || typeof sec.title !== 'string' || !sec.title) {
          issues.push({
            path: `timeline.sections[${i}]`,
            code: 'INVALID_TIMELINE',
            message: 'Timeline section requires non-empty id and title.',
          });
        } else if (secIds.has(sec.id)) {
          issues.push({ path: `timeline.sections[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate timeline section id "${sec.id}".` });
        } else {
          secIds.add(sec.id);
        }
        if (!sec || !Array.isArray(sec.periods) || sec.periods.length === 0) {
          issues.push({
            path: `timeline.sections[${i}].periods`,
            code: 'INVALID_TIMELINE',
            message: 'Timeline section must include at least one period.',
          });
          continue;
        }
        for (let p = 0; p < sec.periods.length; p++) {
          const period = sec.periods[p];
          if (!period || typeof period.id !== 'string' || !period.id || typeof period.label !== 'string' || !period.label) {
            issues.push({
              path: `timeline.sections[${i}].periods[${p}]`,
              code: 'INVALID_TIMELINE',
              message: 'Timeline period requires non-empty id and label.',
            });
          } else if (periodIds.has(period.id)) {
            issues.push({
              path: `timeline.sections[${i}].periods[${p}].id`,
              code: 'DUPLICATE_ID',
              message: `Duplicate timeline period id "${period.id}".`,
            });
          } else {
            periodIds.add(period.id);
          }
          if (!period || !Array.isArray(period.events)) {
            issues.push({
              path: `timeline.sections[${i}].periods[${p}].events`,
              code: 'INVALID_TIMELINE',
              message: 'Timeline period events must be an array.',
            });
          }
        }
      }
    }
  }

  if (config.journey !== undefined) {
    const jr = config.journey;
    if (!jr || typeof jr !== 'object' || !Array.isArray(jr.sections) || jr.sections.length === 0) {
      issues.push({
        path: 'journey.sections',
        code: 'INVALID_JOURNEY',
        message: 'Journey diagram requires a non-empty sections array.',
      });
    } else {
      const secIds = new Set<string>();
      const taskIds = new Set<string>();
      for (let i = 0; i < jr.sections.length; i++) {
        const sec = jr.sections[i];
        if (!sec || typeof sec.id !== 'string' || !sec.id || typeof sec.title !== 'string' || !sec.title) {
          issues.push({
            path: `journey.sections[${i}]`,
            code: 'INVALID_JOURNEY',
            message: 'Journey section requires non-empty id and title.',
          });
        } else if (secIds.has(sec.id)) {
          issues.push({ path: `journey.sections[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate journey section id "${sec.id}".` });
        } else {
          secIds.add(sec.id);
        }
        if (!sec || !Array.isArray(sec.tasks) || sec.tasks.length === 0) {
          issues.push({
            path: `journey.sections[${i}].tasks`,
            code: 'INVALID_JOURNEY',
            message: 'Journey section must include at least one task.',
          });
          continue;
        }
        for (let t = 0; t < sec.tasks.length; t++) {
          const task = sec.tasks[t];
          if (!task || typeof task.id !== 'string' || !task.id || typeof task.label !== 'string' || !task.label) {
            issues.push({
              path: `journey.sections[${i}].tasks[${t}]`,
              code: 'INVALID_JOURNEY',
              message: 'Journey task requires non-empty id and label.',
            });
          } else if (taskIds.has(task.id)) {
            issues.push({ path: `journey.sections[${i}].tasks[${t}].id`, code: 'DUPLICATE_ID', message: `Duplicate journey task id "${task.id}".` });
          } else {
            taskIds.add(task.id);
          }
          if (!task || !Number.isInteger(task.score) || task.score < 1 || task.score > 5) {
            issues.push({
              path: `journey.sections[${i}].tasks[${t}].score`,
              code: 'INVALID_JOURNEY',
              message: 'Journey task score must be an integer between 1 and 5.',
            });
          }
          if (!task || !Array.isArray(task.actors)) {
            issues.push({
              path: `journey.sections[${i}].tasks[${t}].actors`,
              code: 'INVALID_JOURNEY',
              message: 'Journey task actors must be an array.',
            });
          }
        }
      }
    }
  }

  if (config.packet !== undefined) {
    const pkt = config.packet;
    if (!pkt || typeof pkt !== 'object' || !Array.isArray(pkt.fields) || pkt.fields.length === 0) {
      issues.push({
        path: 'packet.fields',
        code: 'INVALID_PACKET',
        message: 'Packet diagram requires a non-empty fields array.',
      });
    } else {
      if (
        pkt.bitsPerRow !== undefined &&
        (!Number.isInteger(pkt.bitsPerRow) || pkt.bitsPerRow < 8 || pkt.bitsPerRow > 64)
      ) {
        issues.push({
          path: 'packet.bitsPerRow',
          code: 'INVALID_PACKET',
          message: 'Packet bitsPerRow must be an integer between 8 and 64.',
        });
      }
      const seenFieldIds = new Set<string>();
      const occupied: Array<{ id: string; startBit: number; endBit: number }> = [];
      for (let i = 0; i < pkt.fields.length; i++) {
        const field = pkt.fields[i];
        if (!field || typeof field.id !== 'string' || !field.id || typeof field.label !== 'string' || !field.label.trim()) {
          issues.push({
            path: `packet.fields[${i}]`,
            code: 'INVALID_PACKET',
            message: 'Packet field requires non-empty id and label.',
          });
          continue;
        }
        if (seenFieldIds.has(field.id)) {
          issues.push({
            path: `packet.fields[${i}].id`,
            code: 'DUPLICATE_ID',
            message: `Duplicate packet field id "${field.id}".`,
          });
        } else {
          seenFieldIds.add(field.id);
        }
        if (!Number.isInteger(field.startBit) || field.startBit < 0 || !Number.isInteger(field.endBit) || field.endBit < field.startBit) {
          issues.push({
            path: `packet.fields[${i}]`,
            code: 'INVALID_PACKET',
            message: `Packet field "${field.id}" requires integer bit bounds with 0 <= startBit <= endBit.`,
          });
          continue;
        }
        for (const prev of occupied) {
          if (field.startBit <= prev.endBit && field.endBit >= prev.startBit) {
            issues.push({
              path: `packet.fields[${i}]`,
              code: 'INVALID_PACKET',
              message: `Packet field "${field.id}" bits ${field.startBit}-${field.endBit} overlap "${prev.id}".`,
            });
            break;
          }
        }
        occupied.push({ id: field.id, startBit: field.startBit, endBit: field.endBit });
      }
    }
  }

  if (config.quadrant !== undefined) {
    const qd = config.quadrant;
    if (!qd || typeof qd !== 'object' || !Array.isArray(qd.quadrants) || qd.quadrants.length !== 4) {
      issues.push({
        path: 'quadrant.quadrants',
        code: 'INVALID_QUADRANT',
        message: 'Quadrant diagram requires exactly 4 quadrant labels.',
      });
    }
    if (!qd || !Array.isArray(qd.points)) {
      issues.push({
        path: 'quadrant.points',
        code: 'INVALID_QUADRANT',
        message: 'Quadrant diagram requires a points array.',
      });
    } else {
      const ptIds = new Set<string>();
      for (let i = 0; i < qd.points.length; i++) {
        const pt = qd.points[i];
        if (!pt || typeof pt.id !== 'string' || !pt.id || typeof pt.label !== 'string' || !pt.label.trim()) {
          issues.push({
            path: `quadrant.points[${i}]`,
            code: 'INVALID_QUADRANT',
            message: 'Quadrant point requires non-empty id and label.',
          });
          continue;
        }
        if (ptIds.has(pt.id)) {
          issues.push({
            path: `quadrant.points[${i}].id`,
            code: 'DUPLICATE_ID',
            message: `Duplicate quadrant point id "${pt.id}".`,
          });
        } else {
          ptIds.add(pt.id);
        }
        if (typeof pt.x !== 'number' || Number.isNaN(pt.x) || pt.x < 0 || pt.x > 1 || typeof pt.y !== 'number' || Number.isNaN(pt.y) || pt.y < 0 || pt.y > 1) {
          issues.push({
            path: `quadrant.points[${i}]`,
            code: 'INVALID_QUADRANT',
            message: `Quadrant point "${pt.id}" coordinates (x, y) must be between 0 and 1.`,
          });
        }
      }
    }
  }

  return { valid: issues.length === 0, issues };
}
