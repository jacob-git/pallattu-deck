import {
  PallattuFlow,
  registerPallattuFlowElement,
  type FlowEdge,
  type FlowGroup,
  type FlowNode,
  type PallattuFlowElement,
} from '@pallattu/flow';

let initialized = false;

const DEMO_GROUPS: FlowGroup[] = [
  { id: 'ingest-stage', label: 'Ingestion & Cleanse' },
  { id: 'analytics-stage', label: 'Analytics & Publish' },
];

const DEMO_NODES: FlowNode[] = [
  {
    id: 'csv-in',
    label: 'CSV Stream',
    type: 'source',
    groupId: 'ingest-stage',
    x: 32,
    y: 72,
    ports: [{ id: 'rows', label: 'Rows', direction: 'out', dataType: 'table' }],
  },
  {
    id: 'sql-agg',
    label: 'Aggregate Metrics',
    type: 'transform',
    groupId: 'ingest-stage',
    x: 280,
    y: 72,
    ports: [
      { id: 'in-rows', label: 'Input Rows', direction: 'in', dataType: 'table' },
      { id: 'out-table', label: 'Summary Table', direction: 'out', dataType: 'table' },
      { id: 'out-json', label: 'Audit Payload', direction: 'out', dataType: 'json' },
    ],
  },
  {
    id: 'dash-sink',
    label: 'Studio Table Sink',
    type: 'destination',
    groupId: 'analytics-stage',
    x: 560,
    y: 44,
    ports: [{ id: 'table-in', label: 'Table Sink', direction: 'in', dataType: 'table' }],
  },
  {
    id: 'audit-log',
    label: 'Compliance Log',
    type: 'audit',
    groupId: 'analytics-stage',
    x: 560,
    y: 168,
    ports: [{ id: 'json-in', label: 'JSON Log', direction: 'in', dataType: 'json' }],
  },
];

const DEMO_EDGES: FlowEdge[] = [
  {
    id: 'edge-ingest-agg',
    sourceNodeId: 'csv-in',
    sourcePortId: 'rows',
    targetNodeId: 'sql-agg',
    targetPortId: 'in-rows',
    label: 'rows',
    routing: 'bezier',
  },
  {
    id: 'edge-agg-dash',
    sourceNodeId: 'sql-agg',
    sourcePortId: 'out-table',
    targetNodeId: 'dash-sink',
    targetPortId: 'table-in',
    label: 'metrics',
    routing: 'bezier',
  },
];

export function initStandaloneFlow(): void {
  if (initialized) return;
  const host = document.getElementById('standalone-flow-canvas');
  const wcHost = document.getElementById('standalone-flow-wc');
  if (!host || !wcHost) return;
  initialized = true;

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
      <button type="button" class="demo-btn" id="btn-flow-reset">Reset Sample Graph</button>
      <span id="flow-demo-status" style="font-size:12px;color:var(--text-muted);">Drag nodes, connect typed ports (try linking Audit Payload to JSON Log), or use Arrow keys / Ctrl+Z.</span>
    </div>
    <div id="flow-canvas-mount" style="height:360px;"></div>
  `;

  const statusEl = document.getElementById('flow-demo-status')!;
  const mountEl = document.getElementById('flow-canvas-mount')!;
  const flow = new PallattuFlow(mountEl, {
    nodes: DEMO_NODES,
    edges: DEMO_EDGES,
    groups: DEMO_GROUPS,
    direction: 'LR',
    snapToGrid: true,
    gridSize: 16,
    showMinimap: true,
    onChange: (ev) => {
      statusEl.textContent = `Action: ${ev.action} | Nodes: ${ev.nodes.length} | Edges: ${ev.edges.length}`;
    },
    onConnect: (ev) => {
      statusEl.textContent = `Connected ${ev.edge.sourceNodeId} -> ${ev.edge.targetNodeId} (${ev.edges.length} edges total).`;
    },
  });

  document.getElementById('btn-flow-reset')?.addEventListener('click', () => {
    flow.update({ nodes: DEMO_NODES, edges: DEMO_EDGES, groups: DEMO_GROUPS });
    flow.fitView();
    statusEl.textContent = 'Reset flow graph to baseline.';
  });

  registerPallattuFlowElement();
  wcHost.innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">
      <span id="flow-wc-status" style="font-size:12px;color:var(--text-muted);">Listening for pf-select, pf-change, pf-connect, and pf-viewport events.</span>
    </div>
    <pallattu-flow id="demo-pallattu-flow-el" direction="LR" show-minimap="true" style="height:280px;"></pallattu-flow>
  `;

  const wcEl = document.getElementById('demo-pallattu-flow-el') as PallattuFlowElement | null;
  const wcStatus = document.getElementById('flow-wc-status')!;
  if (wcEl) {
    wcEl.options = {
      nodes: DEMO_NODES.slice(0, 3),
      edges: DEMO_EDGES,
      groups: DEMO_GROUPS.slice(0, 1),
      direction: 'LR',
    };
    wcEl.addEventListener('pf-change', (e) => {
      const detail = (e as CustomEvent<{ action: string; affectedIds: string[] }>).detail;
      wcStatus.textContent = `pf-change: ${detail.action} (${detail.affectedIds.join(', ')})`;
    });
    wcEl.addEventListener('pf-connect', (e) => {
      const detail = (e as CustomEvent<{ edge: { id: string } }>).detail;
      wcStatus.textContent = `pf-connect: ${detail.edge.id}`;
    });
  }
}
