import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_WIDTH,
  autoLayoutFlowGraph,
  computeGraphBounds,
  computeGroupBounds,
} from '../src/layout.js';
import type { FlowEdge, FlowGroup, FlowNode } from '../src/types.js';

describe('flow hierarchical layout and bounds', () => {
  const sampleNodes: FlowNode[] = [
    { id: 'n1', label: 'Ingest', x: 0, y: 0, groupId: 'g1' },
    { id: 'n2', label: 'Clean', x: 0, y: 0, groupId: 'g1' },
    { id: 'n3', label: 'Enrich', x: 0, y: 0 },
    { id: 'n4', label: 'Export', x: 0, y: 0 },
  ];
  const sampleEdges: FlowEdge[] = [
    { id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2' },
    { id: 'e2', sourceNodeId: 'n1', targetNodeId: 'n3' },
    { id: 'e3', sourceNodeId: 'n2', targetNodeId: 'n4' },
    { id: 'e4', sourceNodeId: 'n3', targetNodeId: 'n4' },
  ];
  const sampleGroups: FlowGroup[] = [{ id: 'g1', label: 'Prep', padding: 20 }];

  it('lays out DAGs cleanly across LR, RL, TB, and BT directions', () => {
    const lr = autoLayoutFlowGraph(sampleNodes, sampleEdges, { direction: 'LR' }, sampleGroups);
    const lrMap = new Map(lr.nodes.map((n) => [n.id, n]));
    expect(lr.layers).toEqual([['n1'], ['n2', 'n3'], ['n4']]);
    expect(lrMap.get('n1')!.x).toBeLessThan(lrMap.get('n2')!.x);
    expect(lrMap.get('n2')!.x).toBeLessThan(lrMap.get('n4')!.x);
    expect(lr.groupBounds).toHaveLength(1);
    expect(lr.groupBounds[0]!.nodeIds).toEqual(['n1', 'n2']);

    const rl = autoLayoutFlowGraph(sampleNodes, sampleEdges, { direction: 'RL' });
    const rlMap = new Map(rl.nodes.map((n) => [n.id, n]));
    expect(rlMap.get('n1')!.x).toBeGreaterThan(rlMap.get('n2')!.x);
    expect(rlMap.get('n2')!.x).toBeGreaterThan(rlMap.get('n4')!.x);

    const tb = autoLayoutFlowGraph(sampleNodes, sampleEdges, { direction: 'TB' });
    const tbMap = new Map(tb.nodes.map((n) => [n.id, n]));
    expect(tbMap.get('n1')!.y).toBeLessThan(tbMap.get('n2')!.y);
    expect(tbMap.get('n2')!.y).toBeLessThan(tbMap.get('n4')!.y);

    const bt = autoLayoutFlowGraph(sampleNodes, sampleEdges, { direction: 'BT' });
    const btMap = new Map(bt.nodes.map((n) => [n.id, n]));
    expect(btMap.get('n1')!.y).toBeGreaterThan(btMap.get('n2')!.y);
    expect(btMap.get('n2')!.y).toBeGreaterThan(btMap.get('n4')!.y);
  });

  it('handles cyclic graphs deterministically without hanging and reports reversed back-edges', () => {
    const cyclicEdges: FlowEdge[] = [
      ...sampleEdges,
      { id: 'back', sourceNodeId: 'n4', targetNodeId: 'n1' },
    ];
    const res = autoLayoutFlowGraph(sampleNodes, cyclicEdges, { direction: 'LR' });
    expect(res.reversedEdgeIds).toEqual(['back']);
    expect(res.nodes).toHaveLength(4);
    expect(res.bounds.width).toBeGreaterThan(DEFAULT_NODE_WIDTH);
    expect(res.bounds.height).toBeGreaterThan(DEFAULT_NODE_HEIGHT);
  });

  it('computes accurate group bounds and overall graph bounds', () => {
    const positioned: FlowNode[] = [
      { id: 'a', label: 'A', x: 100, y: 100, width: 160, height: 60, groupId: 'g1' },
      { id: 'b', label: 'B', x: 320, y: 180, width: 180, height: 80, groupId: 'g1' },
    ];
    const groups: FlowGroup[] = [{ id: 'g1', label: 'Group', padding: 15 }];
    const gb = computeGroupBounds(positioned, groups);
    expect(gb[0]).toEqual({
      groupId: 'g1',
      label: 'Group',
      x: 85,
      y: 85,
      width: 430,
      height: 190,
      nodeIds: ['a', 'b'],
    });

    expect(computeGraphBounds(positioned, groups)).toEqual({
      x: 85,
      y: 85,
      width: 430,
      height: 190,
    });
    expect(computeGraphBounds([], groups)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});
