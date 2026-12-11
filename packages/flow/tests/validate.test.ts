import { describe, expect, it } from 'vitest';
import { canConnectPorts, detectFlowCycles, validateFlowGraph } from '../src/validate.js';
import type { FlowEdge, FlowNode } from '../src/types.js';

describe('flow graph validation and port compatibility', () => {
  const nodes: FlowNode[] = [
    {
      id: 'src',
      label: 'Source',
      x: 0,
      y: 0,
      ports: [
        { id: 'out-table', direction: 'out', dataType: 'table', maxConnections: 1 },
        { id: 'in-only', direction: 'in', dataType: 'table' },
      ],
    },
    {
      id: 'mid',
      label: 'Transform',
      x: 200,
      y: 0,
      ports: [
        { id: 'in-table', direction: 'in', dataType: 'table', maxConnections: 1 },
        { id: 'in-num', direction: 'in', dataType: 'number' },
        { id: 'out-num', direction: 'out', dataType: 'number' },
      ],
    },
    {
      id: 'dst',
      label: 'Sink',
      x: 400,
      y: 0,
      ports: [{ id: 'in-table', direction: 'in', dataType: 'table' }],
    },
  ];

  it('enforces port direction, dataType compatibility, self-loops, duplicates, and maxConnections', () => {
    const existing: FlowEdge[] = [
      { id: 'e1', sourceNodeId: 'src', sourcePortId: 'out-table', targetNodeId: 'mid', targetPortId: 'in-table' },
    ];

    // Compatible open connection
    expect(canConnectPorts(nodes, [], 'src', 'out-table', 'mid', 'in-table').compatible).toBe(true);
    // Max connections reached on source port
    expect(canConnectPorts(nodes, existing, 'src', 'out-table', 'dst', 'in-table').compatible).toBe(false);
    // Self-loop rejected
    expect(canConnectPorts(nodes, [], 'src', 'out-table', 'src', 'in-only').compatible).toBe(false);
    // Wrong direction
    expect(canConnectPorts(nodes, [], 'src', 'in-only', 'mid', 'in-table').compatible).toBe(false);
    expect(canConnectPorts(nodes, [], 'src', 'out-table', 'mid', 'out-num').compatible).toBe(false);
    // Data type mismatch
    expect(canConnectPorts(nodes, [], 'src', 'out-table', 'mid', 'in-num').compatible).toBe(false);
    // Duplicate edge
    expect(canConnectPorts(nodes, existing, 'src', 'out-table', 'mid', 'in-table').compatible).toBe(false);
  });

  it('validates duplicate IDs, non-finite coordinates, unknown groups, and incompatible edges', () => {
    const res = validateFlowGraph({
      groups: [{ id: 'g1', label: 'Pipeline' }, { id: 'g1', label: 'Dup' }],
      nodes: [
        {
          id: 'n1',
          label: 'One',
          x: Number.NaN,
          y: 10,
          width: -20,
          groupId: 'missing-group',
          ports: [
            { id: 'p1', direction: 'out', dataType: 'json' },
            { id: 'p1', direction: 'in', maxConnections: 0 },
          ],
        },
        { id: 'n1', label: 'Dup', x: 0, y: 0 },
      ],
      edges: [
        { id: 'e1', sourceNodeId: 'n1', sourcePortId: 'p1', targetNodeId: 'n1', targetPortId: 'p1' },
      ],
    });

    expect(res.valid).toBe(false);
    const codes = new Set(res.issues.map((i) => i.code));
    expect(codes.has('DUPLICATE_ID')).toBe(true);
    expect(codes.has('INVALID_COORDS')).toBe(true);
    expect(codes.has('INVALID_SIZE')).toBe(true);
    expect(codes.has('UNKNOWN_GROUP')).toBe(true);
    expect(codes.has('INVALID_CAPACITY')).toBe(true);
    expect(codes.has('INCOMPATIBLE_CONNECTION')).toBe(true);
  });

  it('detects dependency cycles deterministically', () => {
    const cycleNodes: FlowNode[] = [
      { id: 'a', label: 'A', x: 0, y: 0 },
      { id: 'b', label: 'B', x: 100, y: 0 },
      { id: 'c', label: 'C', x: 200, y: 0 },
    ];
    const cycleEdges: FlowEdge[] = [
      { id: 'e1', sourceNodeId: 'a', targetNodeId: 'b' },
      { id: 'e2', sourceNodeId: 'b', targetNodeId: 'c' },
      { id: 'e3', sourceNodeId: 'c', targetNodeId: 'a' },
    ];
    expect(detectFlowCycles(cycleNodes, cycleEdges)).toEqual([['a', 'b', 'c', 'a']]);
  });
});
