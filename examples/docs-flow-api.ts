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
    id: 'flow-shapes-edges-api',
    title: 'Diagram Shapes & Edge Markers',
    category: 'API Reference',
    parentTitle: 'Flow API',
    summary:
      'Configure 9 node shapes (including ER entity cards and UML class cards with stereotypes, attributes, and methods), subtitles, sanitized accent colors, edge line styles, stroke widths, 11 endpoint markers, and cardinality labels.',
    keywords: [
      'FlowNodeShape',
      'FlowEntityField',
      'FlowClassMember',
      'FlowClassVisibility',
      'FlowEdgeLineStyle',
      'FlowEdgeStrokeWidth',
      'FlowEdgeMarker',
      'resolveNodeSize',
      'sanitizeFlowColor',
      'diamond',
      'cylinder',
      'hexagon',
      'entity',
      'class',
      'openTriangle',
      'openDiamond',
    ],
    sections: [
      {
        id: 'shapes-edges-overview',
        heading: 'Node Shapes, Entity Fields & Edge Semantics',
        paragraphs: [
          'Every FlowNode supports an optional shape, accent color, and typed ER fields array. Edges support lineStyle, strokeWidth, independent markerStart/markerEnd shapes, and sourceLabel/targetLabel endpoint labels across both PallattuFlow and buildFlowSvgMarkup().',
        ],
        codeTabs: [
          {
            label: 'Shapes & ER Card',
            language: 'ts',
            content: `import { PallattuFlow } from '@pallattu/flow';

const flow = new PallattuFlow(document.getElementById('flow')!, {
  nodes: [
    {
      id: 'orders',
      label: 'Orders',
      shape: 'entity',
      color: '#2563eb',
      x: 40,
      y: 40,
      fields: [
        { name: 'id', type: 'uuid', key: 'PK' },
        { name: 'customer_id', type: 'uuid', key: 'FK' },
        { name: 'memo', type: 'text', nullable: true },
      ],
    },
    { id: 'gate', label: 'Approved?', shape: 'diamond', x: 340, y: 60 },
    { id: 'warehouse', label: 'Archive DB', shape: 'cylinder', x: 600, y: 60 },
  ],
  edges: [
    {
      id: 'e1',
      sourceNodeId: 'orders',
      targetNodeId: 'gate',
      lineStyle: 'dashed',
      strokeWidth: 'thick',
      markerStart: 'one',
      markerEnd: 'zeroOrMany',
      sourceLabel: '1',
      targetLabel: '0..*',
    },
  ],
});`,
          },
        ],
        apiRows: [
          { name: 'shape', type: "'rect' | 'rounded' | 'stadium' | 'diamond' | 'cylinder' | 'hexagon' | 'circle' | 'entity' | 'class'", description: 'Selects node geometry in both interactive DOM/SVG canvas and standalone SVG export.' },
          { name: 'fields / subtitle / color', type: 'FlowEntityField[] / string', description: 'Renders PK/FK/UK badges inside entity nodes, secondary subtitles under node labels, and sanitized hex/rgb/hsl/CSS-var stroke accents.' },
          { name: 'stereotype / attributes / methods', type: 'string / FlowClassMember[]', description: 'Renders UML class compartments with visibility (+, -, #, ~), parameters, return types, and static underlining.' },
          { name: 'resolveNodeSize() / sanitizeFlowColor()', type: 'Functions', description: 'Computes field- and member-aware bounds for entity/class cards and validates CSS/SVG color strings safely.' },
          { name: 'lineStyle / strokeWidth', type: "'solid' | 'dashed' | 'dotted' / 'normal' | 'thick'", description: 'Controls SVG dash pattern and stroke weight per edge.' },
          { name: 'markerStart / markerEnd / sourceLabel / targetLabel', type: 'FlowEdgeMarker / string', description: 'Supports none, arrow, openArrow, openTriangle, diamond, openDiamond, circle, one, many, zeroOrOne, and zeroOrMany markers plus endpoint labels.' },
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
      'Configure typed port compatibility rules, multi-direction group-aware hierarchical layout, orthogonal and Bezier routing, and alignment guides.',
    keywords: [
      'autoLayoutFlowGraph',
      'canConnectPorts',
      'routeFlowEdge',
      'orthogonal',
      'bezier',
      'computeAlignmentGuides',
      'respectGroups',
      'groupGap',
    ],
    sections: [
      {
        id: 'layout-routing',
        heading: 'Group-Aware Hierarchical Layout & Routing Options',
        paragraphs: [
          'autoLayoutFlowGraph breaks feedback cycles deterministically before assigning ranks, clusters group members along each layer, and separates distinct group bounding boxes before restoring original edges for rendering and routing.',
        ],
        apiRows: [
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
      'Optional zero-dependency declarative text-to-graph parser and serializer for flowcharts, state machines, ER schemas, UML class diagrams, system architectures, and mindmaps, tree-shaken into its own subpath.',
    keywords: ['dsl', 'parseFlowDsl', 'serializeFlowDsl', 'FlowDslError', 'flowchart', 'state', 'er', 'entity', 'class', 'architecture', 'mindmap'],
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
          {
            label: 'Class, Arch & Mindmap',
            language: 'ts',
            content: `import { parseFlowDsl } from '@pallattu/flow/dsl';

const cls = parseFlowDsl(\`
  class LR
  class OrderService <<service>> {
    - repo: OrderRepo
    + submit(orderId: uuid): boolean
  }
  class BaseService
  BaseService <|-- OrderService : extends
\`);

const arch = parseFlowDsl(\`
  architecture LR
  group core "Core" {
    api[API Gateway | Node.js / REST]
    db[(Primary DB | PostgreSQL)]
  }
  api -->|SQL| db
\`);

const mind = parseFlowDsl(\`
  mindmap LR
  root([Product Roadmap])
    Data Engine
      Filtering
    Visual Canvas
      Class Diagrams
\`);`,
          },
          {
            label: 'Sequence, Swimlane & Org Chart',
            language: 'ts',
            content: `import { parseFlowDsl } from '@pallattu/flow/dsl';

const seq = parseFlowDsl(\`
  sequenceDiagram
  actor user as "Browser User"
  service api as "API Gateway"
  user ->>+ api: POST /checkout
  api -->>- user: 201 Created
\`);

const lane = parseFlowDsl(\`
  swimlane LR
  lane intake "Intake" {
    start([Request])::start
  }
  lane ops "Platform Ops" {
    ship([Deploy])::end
  }
  start --> ship
\`);

const org = parseFlowDsl(\`
  orgchart
  Maya Lin | CEO
    David Park | VP Engineering
\`);`,
          },
        ],
      },
      {
        id: 'flow-dsl-exports',
        heading: 'DSL Exports & Supported Subset',
        paragraphs: [
          'Supports flow/flowchart/graph, state, er, class, arch/architecture, mindmap, sequence/sequenceDiagram, swimlane, and orgchart headers (LR, RL, TB, TD, BT), comments (%%, #, //), brace groups, lane blocks, and subgraph...end blocks, node shapes ([] rect, () rounded, ([]) stadium, {} diamond, [()] cylinder, {{}} hexagon, (()) circle, entity blocks, class blocks with stereotypes and visibility), Title | Subtitle splits, chained edges (-->, ---, -.->, -.-, ==>, ===, ..>, ..., <-->, <==>, <-.->, --o, --*, --|>, <|.., ..|>, <|--, *--, o--), inline pipe/arrow/colon labels, ER cardinality connectors (||, |o, }|, }o), sequence participants/frames/notes/activations, and indented mindmap/orgchart trees.',
        ],
        apiRows: [
          { name: 'parseFlowDsl(source, options?)', type: 'Function', description: 'Parses flow, state, er, class, architecture, mindmap, sequence, swimlane, or orgchart DSL text into a validated FlowGraphConfig and runs auto-layout by default.' },
          { name: 'serializeFlowDsl(config, options?)', type: 'Function', description: 'Serializes a FlowGraphConfig back into canonical Pallattu Flow DSL text with round-trip fidelity.' },
          { name: 'FlowDslError', type: 'Error Class', description: 'Typed parse error exposing line, column, and machine-readable code (UNCLOSED_BLOCK, SELF_LOOP, DUPLICATE_EDGE, etc.).' },
        ],
      },
    ],
  },
  {
    id: 'flow-sequence-swimlane-api',
    title: 'Sequence Diagrams, Swimlanes, Org Charts & Fullscreen',
    category: 'API Reference',
    parentTitle: 'Flow API',
    summary:
      'Dedicated sequence interaction layout (lifelines, activations, frames, notes), full-band swimlanes, org hierarchy trees, and WCAG-accessible fullscreen canvas controls.',
    keywords: [
      'sequence',
      'sequenceDiagram',
      'layoutSequenceDiagram',
      'buildSequenceSvgMarkup',
      'swimlane',
      'orgchart',
      'toggleFullscreen',
      'setFullscreen',
      'showFullscreen',
    ],
    sections: [
      {
        id: 'flow-fullscreen-api',
        heading: 'Fullscreen Canvas Mode',
        paragraphs: [
          'Every PallattuFlow instance includes a toolbar fullscreen icon button (enabled by default, configurable via showFullscreen or <pallattu-flow show-fullscreen>). Clicking the icon or calling toggleFullscreen() expands the canvas to an accessible viewport overlay and automatically exits on Escape or toggle.',
        ],
        codeTabs: [
          {
            label: 'TypeScript',
            language: 'ts',
            content: `import { PallattuFlow } from '@pallattu/flow';

const flow = new PallattuFlow(container, {
  nodes,
  edges,
  showFullscreen: true,
  onFullscreenChange: (isFullscreen) => {
    console.log('Fullscreen:', isFullscreen);
  },
});

flow.setFullscreen(true);
const active = flow.isFullscreen();
flow.toggleFullscreen();`,
          },
          {
            label: 'Web Component',
            language: 'html',
            content: `<pallattu-flow show-fullscreen="true" show-minimap="true"></pallattu-flow>`,
          },
        ],
        apiRows: [
          { name: 'showFullscreen', type: 'boolean (default true)', description: 'Shows or hides the fullscreen icon button in the interactive toolbar and on <pallattu-flow show-fullscreen>.' },
          { name: 'isFullscreen() / setFullscreen(next) / toggleFullscreen()', type: 'Methods', description: 'Inspect or imperatively toggle fixed-viewport fullscreen mode and announce transitions to screen readers.' },
          { name: 'onFullscreenChange(fullscreen)', type: 'Callback', description: 'Invoked whenever fullscreen state changes via button click, Escape key, or API method.' },
        ],
      },
      {
        id: 'flow-sequence-api',
        heading: 'Sequence Diagrams, Swimlanes & Org Charts',
        paragraphs: [
          'Pass sequence: FlowSequenceDiagram to PallattuFlow or buildSequenceSvgMarkup() to render lifelines, activation bars, self-calls, alt/opt/loop/par/critical frames with else/and dividers, and positioned notes. Set layoutMode: "swimlane" to align group bands edge-to-edge across ranks, or parse orgchart indented trees for TB reporting charts.',
        ],
        codeTabs: [
          {
            label: 'Headless Sequence',
            language: 'ts',
            content: `import { layoutSequenceDiagram, buildSequenceSvgMarkup } from '@pallattu/flow';

const sequence = {
  participants: [
    { id: 'client', label: 'Web App', kind: 'actor' as const },
    { id: 'api', label: 'Gateway', kind: 'service' as const },
  ],
  messages: [
    { id: 'm1', from: 'client', to: 'api', label: 'GET /health', style: 'sync' as const, activateTarget: true },
    { id: 'm2', from: 'api', to: 'client', label: '200 OK', style: 'reply' as const, deactivateSource: true },
  ],
};

const layout = layoutSequenceDiagram(sequence);
const svg = buildSequenceSvgMarkup(sequence, { theme: 'dark', title: 'Health Check' });`,
          },
          {
            label: 'Swimlane Config',
            language: 'ts',
            content: `import { autoLayoutFlowGraph } from '@pallattu/flow';

const laidOut = autoLayoutFlowGraph(nodes, edges, {
  direction: 'LR',
  layoutMode: 'swimlane',
}, groups);`,
          },
        ],
        apiRows: [
          { name: 'layoutSequenceDiagram(sequence)', type: 'Function', description: 'Zero-DOM geometric solver returning participant boxes, lifelines, activation bars, routed messages, frames, notes, and total bounds.' },
          { name: 'buildSequenceSvgMarkup(sequence, options?)', type: 'Function', description: 'Generates standalone light or dark SVG markup directly from a FlowSequenceDiagram object.' },
          { name: "layoutMode: 'hierarchical' | 'swimlane'", type: 'FlowLayoutMode', description: 'Selects full-band cross-functional lane layout in autoLayoutFlowGraph(), computeGroupBounds(), PallattuFlow, and SVG export.' },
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
