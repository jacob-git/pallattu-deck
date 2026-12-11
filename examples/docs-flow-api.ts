import type { DocPage } from './docs-types.js';

export const FLOW_API_PAGES: DocPage[] = [
  {
    id: 'flow-api',
    title: 'Flow API (@pallattu/flow)',
    category: 'API Reference',
    summary:
      'Zero-dependency visual node & flow canvas with typed port validation, cycle-safe hierarchical auto-layout, orthogonal/Bezier edge routing, alignment guides, minimap, SVG/PNG export, and <pallattu-flow>.',
    keywords: [
      'flow',
      'graph',
      'dag',
      'workflow',
      'pipeline',
      'PallattuFlow',
      'pallattu-flow',
      'autoLayoutFlowGraph',
      'canConnectPorts',
      'routeAllFlowEdges',
    ],
    sections: [
      {
        id: 'flow-quickstart',
        heading: 'Quick Start (Interactive Canvas or Pure Graph Engine)',
        paragraphs: [
          'Install @pallattu/flow standalone with zero runtime dependencies and zero sibling @pallattu/* imports. Use PallattuFlow for an interactive pan/zoom node canvas, or run the pure graph layout and routing engine directly in Node or browser workers.',
        ],
        codeTabs: [
          {
            label: 'Interactive Canvas',
            language: 'ts',
            content: `import { PallattuFlow } from '@pallattu/flow';

const flow = new PallattuFlow(document.getElementById('flow-host')!, {
  direction: 'LR',
  snapToGrid: true,
  showMinimap: true,
  groups: [{ id: 'pipeline', label: 'ETL Pipeline' }],
  nodes: [
    {
      id: 'src',
      label: 'CSV Ingest',
      type: 'source',
      groupId: 'pipeline',
      x: 40,
      y: 80,
      ports: [{ id: 'out', direction: 'out', dataType: 'table' }],
    },
    {
      id: 'agg',
      label: 'Aggregate',
      type: 'transform',
      groupId: 'pipeline',
      x: 320,
      y: 80,
      ports: [
        { id: 'in', direction: 'in', dataType: 'table' },
        { id: 'out', direction: 'out', dataType: 'table' },
      ],
    },
  ],
  edges: [
    { id: 'e1', sourceNodeId: 'src', sourcePortId: 'out', targetNodeId: 'agg', targetPortId: 'in' },
  ],
  onChange: (ev) => console.log(ev.action, ev.affectedIds),
});`,
          },
          {
            label: 'Pure Engine',
            language: 'ts',
            content: `import {
  autoLayoutFlowGraph,
  buildFlowSvgMarkup,
  canConnectPorts,
  parseFlowConfig,
  routeAllFlowEdges,
  serializeFlowConfig,
  validateFlowGraph,
} from '@pallattu/flow';

const layout = autoLayoutFlowGraph(nodes, edges, { direction: 'LR' }, groups);
const routed = routeAllFlowEdges(layout.nodes, edges, { direction: 'LR' });
const compat = canConnectPorts(layout.nodes, edges, 'src', 'out', 'agg', 'in');
const svg = buildFlowSvgMarkup({ nodes: layout.nodes, edges, groups });
const json = serializeFlowConfig({ schemaVersion: 1, direction: 'LR', nodes: layout.nodes, edges, groups });
const restored = parseFlowConfig(json);`,
          },
        ],
      },
      {
        id: 'flow-exports',
        heading: 'Package Guarantees & Key Exports',
        paragraphs: [
          'Runs without third-party dependencies, DOM globals on import, or eval()/dynamic code generation.',
        ],
        apiRows: [
          { name: 'PallattuFlow', type: 'Class', description: 'Interactive SVG/DOM canvas with pan/zoom, minimap, alignment guides, port snap, Shift+drag marquee select, undo/redo, keyboard editing, and SVG/PNG export.' },
          { name: 'PallattuFlowElement', type: 'CustomElement', description: 'SSR-safe <pallattu-flow> Web Component with JSON config slots, live attributes, reconnect snapshot restore, and pf-* custom events.' },
          { name: 'autoLayoutFlowGraph()', type: 'Function', description: 'Cycle-safe Sugiyama-style hierarchical rank assignment and barycenter crossing reduction across LR, RL, TB, and BT directions.' },
          { name: 'canConnectPorts() / detectFlowCycles() / validateFlowGraph()', type: 'Functions', description: 'Typed port compatibility checks, duplicate/self-loop guards, and structural graph validation.' },
          { name: 'routeAllFlowEdges() / resolvePortAnchor()', type: 'Functions', description: 'Multi-port slot distribution and Bezier, orthogonal, or straight edge path generation.' },
          { name: 'computeAlignmentGuides() / buildFlowSvgMarkup()', type: 'Functions', description: 'Zero-DOM alignment snapping calculation and standalone SVG export generation.' },
          { name: 'serializeFlowConfig() / parseFlowConfig()', type: 'Functions', description: 'Schema-validated JSON persistence with prototype-pollution protection.' },
        ],
      },
    ],
  },
  {
    id: 'flow-layout-routing-api',
    title: 'Auto-Layout, Ports & Edge Routing',
    category: 'API Reference',
    parentTitle: 'Flow API',
    summary:
      'Configure typed port compatibility rules, multi-direction hierarchical layout, orthogonal and Bezier routing, and group framing.',
    keywords: ['autoLayoutFlowGraph', 'canConnectPorts', 'routeFlowEdge', 'orthogonal', 'bezier', 'computeAlignmentGuides'],
    sections: [
      {
        id: 'layout-routing',
        heading: 'Hierarchical Auto-Layout & Routing Options',
        paragraphs: [
          'autoLayoutFlowGraph breaks feedback cycles deterministically before assigning ranks and sweeps crossings across layers, then restores original edges for rendering and routing.',
        ],
        apiRows: [
          { name: 'direction', type: "'LR' | 'RL' | 'TB' | 'BT'", description: 'Flow layout orientation; controls default input/output port sides and rank progression.' },
          { name: 'routing', type: "'bezier' | 'orthogonal' | 'straight'", description: 'Per-edge or canvas default routing geometry computed with port-exit stubs.' },
          { name: 'dataType / maxConnections', type: 'FlowPort fields', description: 'Enforces typed port compatibility and optional fan-in/fan-out limits during pointer connections.' },
          { name: 'computeAlignmentGuides()', type: 'Function', description: 'Snaps moving node bounds to nearby stationary edges and centers within the configured pixel threshold.' },
        ],
      },
    ],
  },
  {
    id: 'flow-ui-wc-api',
    title: 'Interactive Canvas & <pallattu-flow> Element',
    category: 'API Reference',
    parentTitle: 'Flow API',
    summary:
      'Keyboard editing, WCAG 2.2 AA contrast tokens, RTL mirroring, SVG/PNG export, and SSR-safe <pallattu-flow> Web Component lifecycle.',
    keywords: ['PallattuFlow', 'pallattu-flow', 'exportSvg', 'pf-change', 'pf-connect', 'rtl', 'wcag'],
    sections: [
      {
        id: 'ui-controls',
        heading: 'Keyboard, Accessibility & Reconnect Behavior',
        paragraphs: [
          'Every node card and toolbar action supports full keyboard operation: Tab to move between nodes, Arrow keys (or Shift+Arrow) to nudge unlocked nodes, Delete/Backspace to remove selection, Ctrl/Cmd+Z / Ctrl/Cmd+Y for undo/redo, +/-/0 for zoom/fitView, and Escape to clear selection.',
        ],
        apiRows: [
          { name: 'exportSvg() / exportPngDataUrl()', type: 'Methods', description: 'Generate self-contained light/dark SVG markup or PNG data URLs from the current graph state.' },
          { name: 'theme / dir', type: 'Options & Attributes', description: 'Supports light/dark --pd-* themes and ltr/rtl layout direction with localized FlowMessages.' },
          { name: 'pf-change / pf-select / pf-connect / pf-viewport', type: 'CustomEvents', description: 'Bubbling composed events emitted by <pallattu-flow> on edits, selection, new links, and pan/zoom changes.' },
        ],
      },
    ],
  },
];
