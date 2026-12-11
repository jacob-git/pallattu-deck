import { describe, expect, it } from 'vitest';
import { resolvePortAnchor, routeAllFlowEdges, routeFlowEdge } from '../src/routing.js';
import type { FlowEdge, FlowNode } from '../src/types.js';

describe('flow port anchors and edge routing', () => {
  const nodes: FlowNode[] = [
    {
      id: 'a',
      label: 'Source',
      x: 0,
      y: 0,
      width: 160,
      height: 90,
      ports: [
        { id: 'o1', direction: 'out', side: 'right' },
        { id: 'o2', direction: 'out', side: 'right' },
      ],
    },
    {
      id: 'b',
      label: 'Forward Target',
      x: 300,
      y: 60,
      width: 160,
      height: 80,
      ports: [{ id: 'i1', direction: 'in', side: 'left' }],
    },
    {
      id: 'c',
      label: 'Backward Target',
      x: -220,
      y: 160,
      width: 160,
      height: 80,
      ports: [{ id: 'i1', direction: 'in', side: 'left' }],
    },
  ];

  it('evenly spaces multiple ports on the same node side', () => {
    const p1 = resolvePortAnchor(nodes[0]!, 'o1', 'right');
    const p2 = resolvePortAnchor(nodes[0]!, 'o2', 'right');
    expect(p1).toEqual({ nodeId: 'a', portId: 'o1', side: 'right', x: 160, y: 30 });
    expect(p2).toEqual({ nodeId: 'a', portId: 'o2', side: 'right', x: 160, y: 60 });
  });

  it('routes straight, bezier, and orthogonal (forward + wrap-around) edges with midpoints', () => {
    const edges: FlowEdge[] = [
      { id: 's', sourceNodeId: 'a', sourcePortId: 'o1', targetNodeId: 'b', targetPortId: 'i1', routing: 'straight' },
      { id: 'bz', sourceNodeId: 'a', sourcePortId: 'o1', targetNodeId: 'b', targetPortId: 'i1', routing: 'bezier' },
      { id: 'ort', sourceNodeId: 'a', sourcePortId: 'o2', targetNodeId: 'b', targetPortId: 'i1', routing: 'orthogonal' },
      { id: 'wrap', sourceNodeId: 'a', sourcePortId: 'o2', targetNodeId: 'c', targetPortId: 'i1', routing: 'orthogonal' },
    ];

    const routed = routeAllFlowEdges(nodes, edges, { direction: 'LR' });
    expect(routed).toHaveLength(4);

    expect(routed[0]!.svgPath).toBe('M 160 30 L 300 100');
    expect(routed[0]!.labelPosition).toEqual({ x: 230, y: 65 });

    expect(routed[1]!.svgPath.startsWith('M 160 30 C ')).toBe(true);
    expect(routed[1]!.points).toHaveLength(4);

    expect(routed[2]!.svgPath.startsWith('M 160 60 L ')).toBe(true);
    expect(routed[2]!.points).toHaveLength(6);

    expect(routed[3]!.points).toHaveLength(6);

    const direct = routeFlowEdge(
      { id: 'd', sourceNodeId: 'a', targetNodeId: 'b', routing: 'bezier' },
      { nodeId: 'a', side: 'bottom', x: 50, y: 90 },
      { nodeId: 'b', side: 'top', x: 200, y: 220 }
    );
    expect(direct.labelPosition.x).toBeCloseTo(125, 4);
  });
});
