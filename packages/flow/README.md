# @pallattu/flow

Zero-dependency TypeScript visual node and flow graph engine with typed port compatibility, cycle-safe hierarchical auto-layout, orthogonal and Bezier edge routing, and schema-validated JSON serialization.

## Install

```bash
npm install @pallattu/flow
```

Runs in modern browsers, Node, Bun, and edge runtimes with `"dependencies": {}` and zero sibling `@pallattu/*` imports.

## Quick Start

```ts
import {
  FLOW_SCHEMA_VERSION,
  autoLayoutFlowGraph,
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
    {
      id: 'ingest',
      label: 'CSV Ingest',
      x: 0,
      y: 0,
      ports: [{ id: 'rows', direction: 'out', dataType: 'table' }],
    },
    {
      id: 'transform',
      label: 'Aggregate',
      x: 0,
      y: 0,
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
};

const validation = validateFlowGraph(config);
const laidOut = autoLayoutFlowGraph(config.nodes, config.edges, { direction: 'LR' });
const routedEdges = routeAllFlowEdges(laidOut.nodes, config.edges, { direction: 'LR' });
const canLink = canConnectPorts(laidOut.nodes, config.edges, 'transform', 'out', 'ingest', 'missing');
const restored = parseFlowConfig(serializeFlowConfig({ ...config, nodes: laidOut.nodes }));
```

## Key Exports (`FL1`)

- **Validation & Ports (`validate.ts`)**: `detectFlowCycles`, `canConnectPorts`, `validateFlowGraph`.
- **Hierarchical Layout & Bounds (`layout.ts`)**: `DEFAULT_NODE_WIDTH`, `DEFAULT_NODE_HEIGHT`, `autoLayoutFlowGraph`, `computeGroupBounds`, `computeGraphBounds`.
- **Edge Routing (`routing.ts`)**: `resolvePortAnchor`, `routeFlowEdge`, `routeAllFlowEdges`.
- **Serialization (`serialize.ts`)**: `FLOW_SCHEMA_VERSION`, `FlowConfigError`, `cloneFlowConfig`, `serializeFlowConfig`, `parseFlowConfig`.

## Host Integration Boundary

`@pallattu/flow` runs 100% client-side or in Node runtimes with zero network calls. The host application owns persistence, authentication, and authorization for saved graphs.
