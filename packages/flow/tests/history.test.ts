import { describe, expect, it } from 'vitest';
import {
  FlowHistoryStack,
  buildFlowSvgMarkup,
  computeAlignmentGuides,
  defaultFlowMessages,
  type FlowNode,
} from '../src/index.js';

describe('FlowHistoryStack', () => {
  const snap = (x: number) => ({
    nodes: [{ id: 'a', label: 'A', x, y: 0 }],
    edges: [],
    groups: [],
  });

  it('supports undo, redo, discardLast, and bounded depth', () => {
    const history = new FlowHistoryStack(2);
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(false);

    history.push(snap(10));
    history.push(snap(20));
    history.push(snap(30));
    expect(history.size().past).toBe(2);

    const undone = history.undo(snap(40));
    expect(undone?.nodes[0]?.x).toBe(30);
    expect(history.canRedo()).toBe(true);

    const redone = history.redo(undone!);
    expect(redone?.nodes[0]?.x).toBe(40);

    history.discardLast();
    expect(history.size().past).toBe(1);
  });
});

describe('computeAlignmentGuides', () => {
  it('snaps within threshold to stationary node centers and edges', () => {
    const nodes: FlowNode[] = [
      { id: 'n1', label: 'Source', x: 100, y: 100, width: 180, height: 72 },
      { id: 'n2', label: 'Moving', x: 104, y: 240, width: 180, height: 72 },
    ];
    const res = computeAlignmentGuides(new Set(['n2']), nodes, 6);
    expect(res.dx).toBe(-4);
    expect(res.guides.some((g) => g.orientation === 'vertical' && g.position === 100)).toBe(true);
  });
});

describe('buildFlowSvgMarkup (SSR-safe)', () => {
  it('generates standalone SVG markup in node without DOM globals', () => {
    expect(defaultFlowMessages.toolbarLabel).toBe('Flow canvas controls');
    const svg = buildFlowSvgMarkup(
      {
        nodes: [
          {
            id: 'a',
            label: 'Start & Parse',
            type: 'source',
            x: 20,
            y: 40,
            ports: [{ id: 'out', direction: 'out' }],
          },
          {
            id: 'b',
            label: 'Sink',
            x: 280,
            y: 40,
            ports: [{ id: 'in', direction: 'in' }],
          },
        ],
        edges: [
          {
            id: 'e1',
            sourceNodeId: 'a',
            sourcePortId: 'out',
            targetNodeId: 'b',
            targetPortId: 'in',
            label: 'rows',
          },
        ],
        groups: [{ id: 'g1', label: 'Pipeline' }],
      },
      { direction: 'LR', theme: 'dark', title: 'Test Pipeline' }
    );
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('Start &amp; Parse');
    expect(svg).toContain('data-edge-id="e1"');
    expect(svg).toContain('#0f172a');
  });
});
