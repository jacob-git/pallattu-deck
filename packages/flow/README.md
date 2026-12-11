# @pallattu/flow

Zero-dependency TypeScript visual node and flow graph engine and interactive SVG/DOM canvas (`PallattuFlow`) with typed port compatibility, cycle-safe hierarchical auto-layout, orthogonal and Bezier edge routing, alignment guides, minimap, undo/redo, SVG/PNG export, and schema-validated JSON serialization.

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

## Key Exports

- **Interactive Canvas & Web Component (`flow.ts`, `web-component.ts`, `history.ts`, `render-canvas.ts`, `export-svg.ts`)**: `PallattuFlow`, `PallattuFlowElement`, `registerPallattuFlowElement`, `FlowHistoryStack`, `computeAlignmentGuides`, `buildFlowSvgMarkup`, `exportFlowPngDataUrl`, `ensureFlowStyles`, `defaultFlowMessages`.
- **Validation & Ports (`validate.ts`)**: `detectFlowCycles`, `canConnectPorts`, `validateFlowGraph`.
- **Hierarchical Layout & Bounds (`layout.ts`)**: `DEFAULT_NODE_WIDTH`, `DEFAULT_NODE_HEIGHT`, `autoLayoutFlowGraph`, `computeGroupBounds`, `computeGraphBounds`.
- **Edge Routing (`routing.ts`)**: `resolvePortAnchor`, `routeFlowEdge`, `routeAllFlowEdges`.
- **Serialization (`serialize.ts`)**: `FLOW_SCHEMA_VERSION`, `FlowConfigError`, `cloneFlowConfig`, `serializeFlowConfig`, `parseFlowConfig`.

## Host Integration Boundary

`@pallattu/flow` runs 100% client-side or in Node runtimes with zero network calls. The host application owns persistence, authentication, and authorization for saved graphs.
