# @pallattu/flow

Zero-dependency TypeScript visual node and flow graph engine and interactive SVG/DOM canvas (`PallattuFlow`) with 9 diagram shapes (including ER entity cards and UML class cards), 26 built-in infrastructure and BPMN SVG icon badges (`FlowNodeIcon`), container subtitles, 11 edge markers, typed port compatibility, group-aware and swimlane auto-layout, orthogonal and Bezier edge routing, sequence interaction diagrams (lifelines, activations, frames, notes), git branch commit graphs, timeline roadmaps, user journey maps, protocol packet bit-field headers, 2x2 quadrant priority matrices, fullscreen and minimap toolbar controls, alignment guides, undo/redo, SVG/PNG export, schema-validated JSON serialization, and an optional text-to-graph DSL subpath (`@pallattu/flow/dsl`) supporting flowcharts, state machines, ER schemas, class diagrams, architectures, mindmaps, sequence diagrams, swimlanes, org charts, git branch graphs, timelines, user journeys, C4 context/container/component architecture diagrams, Cloud/Kubernetes deployment topologies, packet diagrams, BPMN 2.0 processes, requirement/block traceability diagrams, quadrant matrices, and UML use-case views.

## Install

```bash
npm install @pallattu/flow
```

Runs in modern browsers, Node, Bun, and edge runtimes with `"dependencies": {}` and zero sibling `@pallattu/*` imports.

## Interactive Canvas Quick Start (`PallattuFlow`)

```ts
import { PallattuFlow } from '@pallattu/flow';

const flow = new PallattuFlow(document.getElementById('flow')!, {
  direction: 'LR',
  theme: 'light',
  snapToGrid: true,
  gridSize: 16,
  showMinimap: true,
  nodes: [
    {
      id: 'ingest',
      label: 'CSV Ingest',
      type: 'source',
      x: 40,
      y: 80,
      ports: [{ id: 'rows', direction: 'out', dataType: 'table' }],
    },
    {
      id: 'transform',
      label: 'Aggregate',
      type: 'transform',
      x: 320,
      y: 80,
      ports: [
        { id: 'in', direction: 'in', dataType: 'table' },
        { id: 'out', direction: 'out', dataType: 'table' },
      ],
    },
  ],
  edges: [
    {
      id: 'e1',
      sourceNodeId: 'ingest',
      sourcePortId: 'rows',
      targetNodeId: 'transform',
      targetPortId: 'in',
      routing: 'bezier',
    },
  ],
  onChange: (ev) => console.log('Changed:', ev.action, ev.nodes.length),
  onConnect: (ev) => console.log('Connected:', ev.edge.id),
});

const svgMarkup = flow.exportSvg();
```

## Headless Engine Quick Start

```ts
import {
  FLOW_SCHEMA_VERSION,
  autoLayoutFlowGraph,
  buildFlowSvgMarkup,
  canConnectPorts,
  parseFlowConfig,
  routeAllFlowEdges,
  serializeFlowConfig,
  validateFlowGraph,
  type FlowGraphConfig,
} from '@pallattu/flow';

const config: FlowGraphConfig = {
  schemaVersion: FLOW_SCHEMA_VERSION,
  direction: 'LR',
  nodes: [
    { id: 'ingest', label: 'CSV Ingest', x: 0, y: 0, ports: [{ id: 'rows', direction: 'out', dataType: 'table' }] },
    { id: 'transform', label: 'Aggregate', x: 0, y: 0, ports: [{ id: 'in', direction: 'in', dataType: 'table' }] },
  ],
  edges: [{ id: 'e1', sourceNodeId: 'ingest', sourcePortId: 'rows', targetNodeId: 'transform', targetPortId: 'in' }],
};

const validation = validateFlowGraph(config);
const laidOut = autoLayoutFlowGraph(config.nodes, config.edges, { direction: 'LR' });
const routed = routeAllFlowEdges(laidOut.nodes, config.edges, { direction: 'LR' });
const compatible = canConnectPorts(laidOut.nodes, config.edges, 'ingest', 'rows', 'transform', 'in');
const svg = buildFlowSvgMarkup({ nodes: laidOut.nodes, edges: config.edges });
const restored = parseFlowConfig(serializeFlowConfig({ ...config, nodes: laidOut.nodes }));
```

## Declarative Text-to-Graph DSL (`@pallattu/flow/dsl`)

Import the optional `@pallattu/flow/dsl` subpath for two-way text parsing and serialization (excluded from the root `@pallattu/flow` bundle so JSON-only consumers pay zero extra bytes):

```ts
import { PallattuFlow } from '@pallattu/flow';
import { parseFlowDsl, serializeFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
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
`);

const flow = new PallattuFlow(document.getElementById('flow')!, {
  nodes: parsed.config.nodes,
  edges: parsed.config.edges,
  groups: parsed.config.groups,
  direction: parsed.config.direction,
});

// Round-trip canvas edits back to DSL text
const dslText = serializeFlowDsl({
  schemaVersion: 1,
  direction: 'LR',
  ...flow.getState(),
});
```

## Markdown Embedding (`@pallattu/flow/markdown`)

Import the optional `@pallattu/flow/markdown` subpath to render fenced `pallattu-flow`, `pflow`, or `pallattu-flow-json` code blocks in Node, edge runtimes, browsers, `remark`, or `markdown-it` pipelines (excluded from the root `@pallattu/flow` bundle):

```ts
import {
  markdownItPallattuFlow,
  remarkPallattuFlow,
  renderFlowBlockToSvg,
  renderFlowBlocks,
} from '@pallattu/flow/markdown';

// 1. Headless SVG in Node / Edge / SSR (auto-detects DSL vs JSON)
const svg = renderFlowBlockToSvg('flow LR\ningest([Ingest]) --> store[(Warehouse)]', {
  theme: 'light',
});

// 2. Client-side DOM hydration (static SVG or interactive PallattuFlow canvas)
const result = renderFlowBlocks(document.querySelector('#markdown-article'), {
  mode: 'interactive',
  theme: 'auto',
  height: 360,
});
// Later on teardown: result.destroy();

// 3. Static docs plugins (zero runtime dependencies on remark or markdown-it)
// remarkProcessor.use(remarkPallattuFlow, { theme: 'light' });
// markdownIt.use(markdownItPallattuFlow, { mode: 'svg', theme: 'light' });
```

For live local Markdown preview and syntax highlighting inside VS Code, see the zero-dependency extension in [`extensions/vscode-flow/`](../../extensions/vscode-flow/README.md).

## `<pallattu-flow>` Web Component & Framework Adapters

```html
<pallattu-flow direction="LR" show-minimap="true" style="height: 360px;">
  <script type="application/json">
    {
      "nodes": [
        { "id": "n1", "label": "Source", "x": 40, "y": 80, "ports": [{ "id": "out", "direction": "out" }] },
        { "id": "n2", "label": "Sink", "x": 300, "y": 80, "ports": [{ "id": "in", "direction": "in" }] }
      ],
      "edges": [{ "id": "e1", "sourceNodeId": "n1", "sourcePortId": "out", "targetNodeId": "n2", "targetPortId": "in" }]
    }
  </script>
</pallattu-flow>
<script type="module">
  import { registerPallattuFlowElement } from '@pallattu/flow';
  registerPallattuFlowElement();
</script>
```

Optional thin adapters are also available from `@pallattu/react/flow`, `@pallattu/vue/flow`, `@pallattu/angular/flow`, and `@pallattu/svelte/flow`.

## Options & Controller Methods (`PallattuFlowOptions`)

| Option / Attribute | Default | Description |
| --- | --- | --- |
| `nodes`, `edges`, `groups` | required / `[]` | Graph data arrays; `<pallattu-flow>` reads these via `.options` or JSON script slot |
| `sequence`, `gitGraph`, `timeline`, `journey`, `packet`, `quadrant`, `layoutMode` | `undefined` / `'hierarchical'` | Dedicated sequence, git graph, timeline roadmap, user journey (`FlowJourneyDiagram`), packet bit-field (`FlowPacketDiagram`), quadrant priority matrix (`FlowQuadrantDiagram`), or `'swimlane'` mode |
| `direction`, `defaultRouting` | `'LR'`, `'bezier'` | Graph orientation (`'LR' \| 'RL' \| 'TB' \| 'BT'`) and edge curve routing |
| `theme`, `dir` | `'light'`, `'ltr'` | Palette theme (`'light' \| 'dark'`) and text direction (`'ltr' \| 'rtl'`) |
| `editable`, `snapToGrid`, `gridSize` | `true`, `true`, `16` | Interactive drag/connect/delete (`editable`), snap (`snap-to-grid`), and grid spacing |
| `showGrid`, `showMinimap`, `showToolbar`, `showFullscreen` | `true` (all) | Toggle dot grid (`show-grid`), interactive bottom-right pan minimap (`show-minimap`), toolbar (`show-toolbar`), and fullscreen icon (`show-fullscreen`) |
| `minZoom`, `maxZoom`, `viewport`, `messages` | `0.2`, `2.5`, auto | Zoom bounds, initial viewport (`{ x, y, zoom }`), and i18n `FlowMessages` overrides |
| `onChange`, `onSelect`, `onConnect`, `onViewportChange`, `onFullscreenChange`, `onError` | callbacks | Event hooks (mirrored as `pf-change`, `pf-select`, `pf-connect`, `pf-viewport`, `pf-error` on `<pallattu-flow>`) |

Key controller methods: `update()`, `getState()`, `setViewport()`, `zoomBy()`, `zoomIn()`, `zoomOut()`, `fitView()`, `autoLayout()`, `selectNodes()`, `selectEdges()`, `clearSelection()`, `undo()`, `redo()`, `isMinimapVisible()`, `setMinimapVisible()`, `toggleMinimap()`, `isFullscreen()`, `setFullscreen()`, `toggleFullscreen()`, `exportSvg()`, `exportPngDataUrl()`, and `destroy()`.

## Key Exports

- **Interactive Canvas & Web Component (`flow.ts`, `web-component.ts`, `history.ts`, `render-canvas.ts`, `export-svg.ts`)**: `PallattuFlow` (`toggleMinimap`, `setMinimapVisible`, `isMinimapVisible`, `toggleFullscreen`, `setFullscreen`, `isFullscreen`), `PallattuFlowElement` (`show-minimap`, `show-fullscreen`), `registerPallattuFlowElement`, `FlowHistoryStack`, `computeAlignmentGuides`, `buildFlowSvgMarkup`, `exportFlowPngDataUrl`, `ensureFlowStyles`, `defaultFlowMessages`.
- **Sequence Diagrams (`sequence.ts`)**: `layoutSequenceDiagram`, `buildSequenceSvgMarkup`, `FlowSequenceDiagram`, `FlowSequenceParticipant`, `FlowSequenceMessage`, `FlowSequenceFrame`, `FlowSequenceNote`.
- **Git Branch Graphs (`gitgraph.ts`)**: `layoutGitGraph`, `buildGitGraphSvgMarkup`, `FlowGitGraph`, `FlowGitBranch`, `FlowGitCommit`, `FlowGitCommitType`.
- **Timeline Roadmaps (`timeline.ts`)**: `layoutTimelineDiagram`, `buildTimelineSvgMarkup`, `FlowTimelineDiagram`, `FlowTimelineSection`, `FlowTimelinePeriod`.
- **User Journey Maps (`journey.ts`)**: `layoutJourneyDiagram`, `buildJourneySvgMarkup`, `FlowJourneyDiagram`, `FlowJourneySection`, `FlowJourneyTask`.
- **Packet Bit-Field Diagrams (`packet.ts`)**: `layoutPacketDiagram`, `buildPacketSvgMarkup`, `FlowPacketDiagram`, `FlowPacketField`.
- **Quadrant Priority Matrices (`quadrant.ts`)**: `layoutQuadrantDiagram`, `buildQuadrantSvgMarkup`, `FlowQuadrantDiagram`, `FlowQuadrantPoint`.
- **Shapes, Icons & Validation (`shapes.ts`, `icons.ts`, `validate.ts`)**: `resolveNodeSize`, `resolveClassNodeLayout`, `sanitizeFlowColor`, `VALID_FLOW_NODE_ICONS`, `getFlowNodeIconPaths`, `isValidFlowNodeIcon`, `detectFlowCycles`, `canConnectPorts`, `validateFlowGraph`, `FlowNodeIcon`, `FlowNodeShape`, `FlowEntityField`, `FlowClassMember`, `FlowClassVisibility`, `FlowEdgeLineStyle`, `FlowEdgeStrokeWidth`, `FlowEdgeMarker`.
- **Hierarchical & Swimlane Layout (`layout.ts`)**: `DEFAULT_NODE_WIDTH`, `DEFAULT_NODE_HEIGHT`, `autoLayoutFlowGraph` (with `layoutMode: 'swimlane'`, `respectGroups`, `groupGap`), `computeGroupBounds`, `computeGraphBounds`, `FlowLayoutMode`.
- **Edge Routing (`routing.ts`)**: `resolvePortAnchor`, `routeFlowEdge`, `routeAllFlowEdges`.
- **Serialization (`serialize.ts`)**: `FLOW_SCHEMA_VERSION`, `FlowConfigError`, `cloneFlowConfig`, `serializeFlowConfig`, `parseFlowConfig`.
- **Optional Text DSL Subpath (`@pallattu/flow/dsl`)**: `parseFlowDsl`, `serializeFlowDsl`, `FlowDslError`, `FlowDiagramKind`, `ParseFlowDslOptions`, `ParseFlowDslResult`, `SerializeFlowDslOptions`.
- **Optional Markdown Subpath (`@pallattu/flow/markdown`)**: `DEFAULT_FLOW_FENCE_LANGUAGES`, `DEFAULT_FLOW_BLOCK_SELECTOR`, `FLOW_BLOCK_RENDERED_ATTR`, `isFlowFenceLanguage`, `parseFlowFenceMeta`, `parseFlowBlock`, `renderFlowBlockToSvg`, `renderFlowBlockToHtml`, `renderFlowBlockErrorHtml`, `renderFlowBlocks`, `remarkPallattuFlow`, `markdownItPallattuFlow`, `escapeHtml`.

## Host Integration Boundary

`@pallattu/flow` runs 100% client-side or in Node runtimes with zero network calls. The host application owns persistence, authentication, and authorization for saved graphs.
