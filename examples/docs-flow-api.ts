import type { DocPage } from './docs-types.js';

export const FLOW_API_PAGES: DocPage[] = [
  {
    id: 'flow-api',
    title: 'Flow API (@pallattu/flow)',
    category: 'API Reference',
    summary:
      'Zero-dependency visual node & flow canvas with 8 diagram shapes, edge markers, typed port validation, group-aware hierarchical auto-layout, orthogonal/Bezier routing, minimap, SVG/PNG export, <pallattu-flow>, and optional @pallattu/flow/dsl.',
    keywords: [
      'flow',
      'graph',
      'dag',
      'workflow',
      'pipeline',
      'shapes',
      'er',
      'entity',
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
          { name: 'autoLayoutFlowGraph()', type: 'Function', description: 'Cycle-safe Sugiyama-style hierarchical rank assignment, barycenter crossing reduction, and group-aware separation across LR, RL, TB, and BT directions.' },
          { name: 'resolveNodeSize() / sanitizeFlowColor()', type: 'Functions', description: 'Computes field-aware node bounds (such as entity tables) and validates safe CSS/SVG accent colors.' },
          { name: 'canConnectPorts() / detectFlowCycles() / validateFlowGraph()', type: 'Functions', description: 'Typed port compatibility checks, duplicate/self-loop guards, node shape/field validation, and edge style checks.' },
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
      'Configure diagram shapes, edge line/marker styles, typed port compatibility rules, multi-direction group-aware hierarchical layout, orthogonal and Bezier routing, and alignment guides.',
    keywords: [
      'autoLayoutFlowGraph',
      'canConnectPorts',
      'routeFlowEdge',
      'orthogonal',
      'bezier',
      'computeAlignmentGuides',
      'FlowNodeShape',
      'FlowEntityField',
      'FlowEdgeMarker',
      'respectGroups',
    ],
    sections: [
      {
        id: 'layout-routing',
        heading: 'Diagram Shapes, Edge Markers & Group-Aware Layout',
        paragraphs: [
          'autoLayoutFlowGraph breaks feedback cycles deterministically before assigning ranks, clusters group members along each layer, and separates distinct group bounding boxes before restoring original edges for rendering and routing.',
        ],
        apiRows: [
          { name: 'shape / fields / color', type: 'FlowNode fields', description: 'Choose rect, rounded, stadium, diamond, cylinder, hexagon, circle, or entity (with PK/FK/UK fields and nullable types) plus sanitized accent colors.' },
          { name: 'lineStyle / strokeWidth / markerStart / markerEnd', type: 'FlowEdge fields', description: 'Configure solid/dashed/dotted strokes, normal/thick weights, and 9 endpoint markers (none, arrow, openArrow, diamond, circle, one, many, zeroOrOne, zeroOrMany) with sourceLabel/targetLabel.' },
          { name: 'respectGroups / groupGap', type: 'FlowAutoLayoutOptions', description: 'Keep group members contiguous per layer and separate distinct group containers by groupGap (default 48 px).' },
          { name: 'direction', type: "'LR' | 'RL' | 'TB' | 'BT'", description: 'Flow layout orientation; controls default input/output port sides and rank progression.' },
          { name: 'routing', type: "'bezier' | 'orthogonal' | 'straight'", description: 'Per-edge or canvas default routing geometry computed with port-exit stubs.' },
          { name: 'dataType / maxConnections', type: 'FlowPort fields', description: 'Enforces typed port compatibility and optional fan-in/fan-out limits during pointer connections.' },
          { name: 'computeAlignmentGuides()', type: 'Function', description: 'Snaps moving node bounds to nearby stationary edges and centers within the configured pixel threshold.' },
        ],
      },
    ],
  },
  {
    id: 'flow-dsl-api',
    title: 'Flow DSL (@pallattu/flow/dsl)',
    category: 'API Reference',
    parentTitle: 'Flow API',
    summary:
      'Optional zero-dependency declarative text-to-graph parser and serializer for flowcharts, state machines, and ER schemas, tree-shaken into its own subpath.',
    keywords: ['dsl', 'parseFlowDsl', 'serializeFlowDsl', 'FlowDslError', 'flowchart', 'state', 'er', 'entity'],
    sections: [
      {
        id: 'flow-dsl-quickstart',
        heading: 'Two-Way Text & Visual Diagram Authoring',
        paragraphs: [
          'Import from @pallattu/flow/dsl only when you want text-to-graph parsing or serialization. Root @pallattu/flow excludes the DSL parser so JSON-only consumers pay zero extra bundle bytes.',
        ],
        codeTabs: [
          {
            label: 'Parse & Render',
            language: 'ts',
            content: `import { PallattuFlow } from '@pallattu/flow';
import { parseFlowDsl, serializeFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(\`
  flow LR
  group intake "Intake" {
    start([Receive])::trigger
    orders[(Orders DB)]::storage
  }
  gate{Approved?}
  start --> orders --> gate
\`);

const flow = new PallattuFlow(document.getElementById('flow')!, {
  nodes: parsed.config.nodes,
  edges: parsed.config.edges,
  groups: parsed.config.groups,
  direction: parsed.config.direction,
});

// Round-trip visual edits back to Flow DSL
const dslText = serializeFlowDsl({
  schemaVersion: 1,
  direction: 'LR',
  ...flow.getState(),
});`,
          },
          {
            label: 'ER & State Syntax',
            language: 'ts',
            content: `import { parseFlowDsl } from '@pallattu/flow/dsl';

const er = parseFlowDsl(\`
  er LR
  entity customers "Customers" {
    PK id uuid
    UK email string
  }
  entity orders "Orders" {
    PK id uuid
    FK customer_id uuid
    notes text?
  }
  customers ||--o{ orders : places
\`);

const state = parseFlowDsl(\`
  state LR
  [*] --> draft : create
  draft --> approved : approve
  approved --> [*]
\`);`,
          },
        ],
      },
      {
        id: 'flow-dsl-exports',
        heading: 'DSL Exports & Supported Subset',
        paragraphs: [
          'Supports flow/flowchart/graph, state, and er headers (LR, RL, TB, TD, BT), comments (%%, #, //), brace groups and subgraph...end blocks, node shapes ([] rect, () rounded, ([]) stadium, {} diamond, [()] cylinder, {{}} hexagon, (()) circle, entity blocks), chained edges (-->, ---, -.->, -.-, ==>, ===, ..>, ..., <--> , <==>, <-.->, --o, --*), inline pipe/arrow/colon labels, and ER cardinality connectors (||, |o, }|, }o).',
        ],
        apiRows: [
          { name: 'parseFlowDsl(source, options?)', type: 'Function', description: 'Parses flow, state, or ER DSL text into a validated FlowGraphConfig and runs group-aware auto-layout by default.' },
          { name: 'serializeFlowDsl(config, options?)', type: 'Function', description: 'Serializes a FlowGraphConfig back into canonical Pallattu Flow DSL text with round-trip fidelity.' },
          { name: 'FlowDslError', type: 'Error Class', description: 'Typed parse error exposing line, column, and machine-readable code (UNCLOSED_BLOCK, SELF_LOOP, DUPLICATE_EDGE, etc.).' },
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
