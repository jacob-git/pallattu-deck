import { describe, expect, it } from 'vitest';
import {
  autoLayoutFlowGraph,
  buildFlowSvgMarkup,
  parseFlowConfig,
  resolveNodeSize,
  sanitizeFlowColor,
  serializeFlowConfig,
  validateFlowGraph,
  type FlowEdge,
  type FlowGroup,
  type FlowNode,
} from '../src/index.js';

describe('flow diagram shapes, edge styles, markers, and group-aware layout', () => {
  it('validates node shapes, entity fields, edge styles, and markers with JSON round-trip', () => {
    const validRes = validateFlowGraph({
      groups: [{ id: 'g1', label: 'Core Schema' }],
      nodes: [
        {
          id: 'orders',
          label: 'Orders',
          shape: 'entity',
          groupId: 'g1',
          color: '#1d4ed8',
          x: 20,
          y: 20,
          fields: [
            { name: 'id', type: 'uuid', key: 'PK' },
            { name: 'customer_id', type: 'uuid', key: 'FK' },
            { name: 'notes', type: 'text', nullable: true },
          ],
        },
        {
          id: 'gate',
          label: 'Approved?',
          shape: 'diamond',
          x: 320,
          y: 20,
        },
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
    });
    expect(validRes.valid).toBe(true);

    const json = serializeFlowConfig({
      schemaVersion: 1,
      direction: 'LR',
      nodes: [
        {
          id: 'orders',
          label: 'Orders',
          shape: 'entity',
          x: 0,
          y: 0,
          fields: [{ name: 'id', type: 'uuid', key: 'PK' }],
        },
        { id: 'done', label: 'Done', shape: 'stadium', x: 240, y: 0 },
      ],
      edges: [
        {
          id: 'e1',
          sourceNodeId: 'orders',
          targetNodeId: 'done',
          lineStyle: 'dotted',
          strokeWidth: 'thick',
          markerStart: 'circle',
          markerEnd: 'openArrow',
        },
      ],
    });
    const parsed = parseFlowConfig(json);
    expect(parsed.nodes[0]!.shape).toBe('entity');
    expect(parsed.nodes[0]!.fields).toEqual([{ name: 'id', type: 'uuid', key: 'PK' }]);
    expect(parsed.edges[0]!.lineStyle).toBe('dotted');
    expect(parsed.edges[0]!.markerStart).toBe('circle');
    expect(parsed.edges[0]!.markerEnd).toBe('openArrow');

    const invalidRes = validateFlowGraph({
      nodes: [
        {
          id: 'bad',
          label: 'Bad',
          shape: 'star' as FlowNode['shape'],
          x: 0,
          y: 0,
          fields: [{ name: '', key: 'INVALID' as 'PK', nullable: 'yes' as unknown as boolean }],
        },
      ],
      edges: [
        {
          id: 'e_bad',
          sourceNodeId: 'bad',
          targetNodeId: 'missing',
          lineStyle: 'wavy' as FlowEdge['lineStyle'],
          strokeWidth: 'huge' as FlowEdge['strokeWidth'],
          markerStart: 'triangle' as FlowEdge['markerStart'],
          markerEnd: 'cross' as FlowEdge['markerEnd'],
        },
      ],
    });
    expect(invalidRes.valid).toBe(false);
    const codes = new Set(invalidRes.issues.map((i) => i.code));
    expect(codes.has('INVALID_SHAPE')).toBe(true);
    expect(codes.has('INVALID_FIELD')).toBe(true);
    expect(codes.has('INVALID_EDGE_STYLE')).toBe(true);
  });

  it('auto-sizes entity nodes from fields and separates multi-group auto-layout cleanly', () => {
    const entitySize = resolveNodeSize({
      id: 'users',
      label: 'Users',
      shape: 'entity',
      x: 0,
      y: 0,
      fields: [
        { name: 'id', type: 'uuid', key: 'PK' },
        { name: 'email', type: 'string', key: 'UK' },
        { name: 'org_id', type: 'uuid', key: 'FK' },
        { name: 'bio', type: 'text', nullable: true },
      ],
    });
    expect(entitySize.width).toBeGreaterThanOrEqual(212);
    expect(entitySize.height).toBe(42 + 4 * 22 + 8);

    const groups: FlowGroup[] = [
      { id: 'alpha', label: 'Alpha Team' },
      { id: 'beta', label: 'Beta Team' },
    ];
    const nodes: FlowNode[] = [
      { id: 'start', label: 'Start', shape: 'stadium', x: 0, y: 0 },
      { id: 'a1', label: 'A1', groupId: 'alpha', x: 0, y: 0 },
      { id: 'b1', label: 'B1', groupId: 'beta', x: 0, y: 0 },
      { id: 'a2', label: 'A2', groupId: 'alpha', x: 0, y: 0 },
      { id: 'b2', label: 'B2', groupId: 'beta', x: 0, y: 0 },
    ];
    const edges: FlowEdge[] = [
      { id: 'e1', sourceNodeId: 'start', targetNodeId: 'a1' },
      { id: 'e2', sourceNodeId: 'start', targetNodeId: 'b1' },
      { id: 'e3', sourceNodeId: 'start', targetNodeId: 'a2' },
      { id: 'e4', sourceNodeId: 'start', targetNodeId: 'b2' },
    ];

    const grouped = autoLayoutFlowGraph(nodes, edges, { direction: 'LR', groupGap: 56 }, groups);
    expect(grouped.groupBounds).toHaveLength(2);
    const [gA, gB] = grouped.groupBounds;
    const boxesOverlap =
      gA!.x < gB!.x + gB!.width &&
      gB!.x < gA!.x + gA!.width &&
      gA!.y < gB!.y + gB!.height &&
      gB!.y < gA!.y + gA!.height;
    expect(boxesOverlap).toBe(false);

    // Layer 1 nodes should stay contiguous by group when respectGroups is enabled
    const layer1 = grouped.layers[1]!;
    expect(layer1).toHaveLength(4);
    const groupSeq = layer1.map((id) => nodes.find((n) => n.id === id)!.groupId);
    const transitions = groupSeq.filter((g, idx) => idx > 0 && g !== groupSeq[idx - 1]).length;
    expect(transitions).toBe(1);

    // Opting out preserves ungrouped ordering option without throwing
    const ungrouped = autoLayoutFlowGraph(
      nodes,
      edges,
      { direction: 'LR', respectGroups: false },
      groups
    );
    expect(ungrouped.nodes).toHaveLength(5);
  });

  it('exports SVG with shapes, markers, dashed strokes, entity fields, cardinality labels, and safe colors', () => {
    expect(sanitizeFlowColor('#1d4ed8')).toBe('#1d4ed8');
    expect(sanitizeFlowColor('var(--pd-accent)')).toBe('var(--pd-accent)');
    expect(sanitizeFlowColor('red; onload=alert(1)')).toBeUndefined();

    const svg = buildFlowSvgMarkup(
      {
        nodes: [
          { id: 'n_rect', label: 'Rect', shape: 'rect', x: 20, y: 20 },
          { id: 'n_diam', label: 'Check', shape: 'diamond', x: 260, y: 20, color: '#0ea5e9' },
          { id: 'n_cyl', label: 'Warehouse', shape: 'cylinder', x: 500, y: 20 },
          { id: 'n_hex', label: 'Rule', shape: 'hexagon', x: 20, y: 150 },
          { id: 'n_circ', label: 'Start', shape: 'circle', x: 260, y: 150, width: 64, height: 64 },
          {
            id: 'n_ent',
            label: 'Invoices',
            shape: 'entity',
            x: 500,
            y: 150,
            color: 'javascript:alert(1)',
            fields: [
              { name: 'id', type: 'uuid', key: 'PK' },
              { name: 'memo', type: 'text', nullable: true },
            ],
          },
        ],
        edges: [
          {
            id: 'e1',
            sourceNodeId: 'n_rect',
            targetNodeId: 'n_diam',
            lineStyle: 'dashed',
            strokeWidth: 'thick',
            markerStart: 'one',
            markerEnd: 'zeroOrMany',
            sourceLabel: '1',
            targetLabel: '0..*',
            label: 'validates',
          },
        ],
      },
      { direction: 'LR', theme: 'dark' }
    );

    expect(svg).toContain('<polygon');
    expect(svg).toContain('<ellipse');
    expect(svg).toContain('id="pf-marker-zeroOrMany"');
    expect(svg).toContain('id="pf-marker-one"');
    expect(svg).toContain('stroke-dasharray="7 5"');
    expect(svg).toContain('stroke-width="3.5"');
    expect(svg).toContain('PK  id');
    expect(svg).toContain('text?');
    expect(svg).toContain('#0ea5e9');
    expect(svg).not.toContain('javascript:');
  });
});
