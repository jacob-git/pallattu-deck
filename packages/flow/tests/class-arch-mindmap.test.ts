import { describe, expect, it } from 'vitest';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
} from '../src/dsl.js';
import {
  buildFlowSvgMarkup,
  parseFlowConfig,
  resolveNodeSize,
  serializeFlowConfig,
  validateFlowGraph,
  type FlowNode,
} from '../src/index.js';

describe('class diagrams, architecture nodes, and mindmaps', () => {
  it('validates class members, auto-sizes class compartments, and exports UML SVG markup', () => {
    const clsNode: FlowNode = {
      id: 'OrderService',
      label: 'OrderService',
      shape: 'class',
      stereotype: 'service',
      x: 40,
      y: 40,
      attributes: [
        { name: 'repo', type: 'OrderRepo', visibility: '-' },
        { name: 'maxItems', type: 'number', visibility: '+', static: true },
      ],
      methods: [
        { name: 'submit', params: 'orderId: string', type: 'boolean', visibility: '+' },
      ],
    };
    const size = resolveNodeSize(clsNode);
    expect(size.width).toBeGreaterThanOrEqual(232);
    expect(size.height).toBe(48 + (2 * 20 + 10) + (1 * 20 + 10) + 8);

    expect(
      validateFlowGraph({
        nodes: [clsNode],
        edges: [],
      }).valid
    ).toBe(true);

    const invalid = validateFlowGraph({
      nodes: [
        {
          id: 'BadClass',
          label: 'BadClass',
          shape: 'class',
          x: 0,
          y: 0,
          methods: [{ name: 'run', visibility: '!' as '+' }],
        },
      ],
      edges: [],
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.issues.some((i) => i.code === 'INVALID_MEMBER')).toBe(true);

    const svg = buildFlowSvgMarkup({
      nodes: [
        clsNode,
        { id: 'IRepo', label: 'IRepo', shape: 'class', stereotype: 'interface', x: 340, y: 40 },
      ],
      edges: [
        {
          id: 'e1',
          sourceNodeId: 'OrderService',
          targetNodeId: 'IRepo',
          lineStyle: 'dashed',
          markerStart: 'none',
          markerEnd: 'openTriangle',
          label: 'implements',
        },
      ],
    });
    expect(svg).toContain('&lt;&lt;service&gt;&gt;');
    expect(svg).toContain('- repo: OrderRepo');
    expect(svg).toContain('text-decoration="underline"');
    expect(svg).toContain('+ submit(orderId: string): boolean');
    expect(svg).toContain('id="pf-marker-openTriangle"');
  });

  it('parses and round-trips class diagrams with stereotypes, visibility, static, and UML relations', () => {
    const dsl = `
      class LR
      class OrderRepo <<interface>> {
        + findById(id: uuid): Order
      }
      class OrderService <<service>> {
        - repo: OrderRepo
        + static version: string
        + submit(orderId: uuid): boolean
      }
      class LineItem {
        + sku: string
        + qty: number
      }
      OrderService ..|> OrderRepo : implements
      OrderService *-- LineItem : contains
      BaseService <|-- OrderService
      Catalog o-- LineItem
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('class');
    const svc = parsed.config.nodes.find((n) => n.id === 'OrderService')!;
    expect(svc.shape).toBe('class');
    expect(svc.stereotype).toBe('service');
    expect(svc.attributes).toEqual([
      { name: 'repo', type: 'OrderRepo', visibility: '-' },
      { name: 'version', type: 'string', visibility: '+', static: true },
    ]);
    expect(svc.methods).toEqual([
      { name: 'submit', params: 'orderId: uuid', type: 'boolean', visibility: '+' },
    ]);

    expect(parsed.config.edges[0]).toMatchObject({
      lineStyle: 'dashed',
      markerStart: 'none',
      markerEnd: 'openTriangle',
      label: 'implements',
    });
    expect(parsed.config.edges[1]).toMatchObject({
      markerStart: 'diamond',
      markerEnd: 'none',
    });
    expect(parsed.config.edges[2]).toMatchObject({
      markerStart: 'openTriangle',
      markerEnd: 'none',
    });
    expect(parsed.config.edges[3]).toMatchObject({
      markerStart: 'openDiamond',
      markerEnd: 'none',
    });

    const json = serializeFlowConfig(parsed.config);
    expect(parseFlowConfig(json).nodes).toHaveLength(5);

    const roundTrip = parseFlowDsl(serializeFlowDsl(parsed.config));
    expect(roundTrip.kind).toBe('class');
    expect(roundTrip.config.nodes.map((n) => [n.id, n.stereotype, n.attributes, n.methods])).toEqual(
      parsed.config.nodes.map((n) => [n.id, n.stereotype, n.attributes, n.methods])
    );
    expect(roundTrip.config.edges.map((e) => [e.markerStart, e.markerEnd, e.lineStyle, e.label])).toEqual(
      parsed.config.edges.map((e) => [e.markerStart, e.markerEnd, e.lineStyle, e.label])
    );

    expect(() => parseFlowDsl('class LR\nclass Broken {\n  + ok: string')).toThrowError(FlowDslError);
  });

  it('parses and round-trips architecture container diagrams with subtitles and groups', () => {
    const dsl = `
      architecture LR
      group edge "Edge & API" {
        cdn([CDN | Edge Cache])::network
        api[API Gateway | Node.js / REST]::service
      }
      group data "Data Tier" {
        pg[(Primary DB | PostgreSQL 16)]::storage
        bus{{Event Bus | Streaming}}::queue
      }
      cdn --> api -->|SQL| pg
      api -.->|events| bus
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('architecture');
    const api = parsed.config.nodes.find((n) => n.id === 'api')!;
    expect(api.label).toBe('API Gateway');
    expect(api.subtitle).toBe('Node.js / REST');
    expect(api.type).toBe('service');
    expect(api.groupId).toBe('edge');
    expect(resolveNodeSize(api).height).toBeGreaterThanOrEqual(78);

    const svg = buildFlowSvgMarkup({
      nodes: parsed.config.nodes,
      edges: parsed.config.edges,
      groups: parsed.config.groups,
    });
    expect(svg).toContain('Node.js / REST');

    const roundTrip = parseFlowDsl(serializeFlowDsl(parsed.config, { kind: 'architecture' }));
    expect(roundTrip.kind).toBe('architecture');
    expect(roundTrip.config.nodes.map((n) => [n.id, n.label, n.subtitle, n.groupId])).toEqual(
      parsed.config.nodes.map((n) => [n.id, n.label, n.subtitle, n.groupId])
    );
  });

  it('parses and round-trips indented mindmap trees', () => {
    const dsl = `
      mindmap LR
      root([Pallattu Platform])
        Data Engine
          Filtering
          Aggregations
        Visual Canvas
          Flowcharts
          Class Diagrams
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('mindmap');
    expect(parsed.config.nodes).toHaveLength(7);
    expect(parsed.config.edges).toHaveLength(6);
    expect(parsed.config.nodes[0]).toMatchObject({
      id: 'root',
      label: 'Pallattu Platform',
      shape: 'stadium',
    });
    expect(parsed.config.edges.every((e) => e.markerEnd === 'none')).toBe(true);

    const serialized = serializeFlowDsl(parsed.config, { kind: 'mindmap' });
    expect(serialized.startsWith('mindmap LR')).toBe(true);
    const roundTrip = parseFlowDsl(serialized);
    expect(roundTrip.kind).toBe('mindmap');
    expect(roundTrip.config.nodes.map((n) => [n.id, n.label])).toEqual(
      parsed.config.nodes.map((n) => [n.id, n.label])
    );
    expect(roundTrip.config.edges.map((e) => [e.sourceNodeId, e.targetNodeId])).toEqual(
      parsed.config.edges.map((e) => [e.sourceNodeId, e.targetNodeId])
    );
  });
});
