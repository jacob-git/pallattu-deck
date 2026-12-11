import { describe, expect, it } from 'vitest';
import { computeSankeyLayout } from '../src/sankey.js';

describe('computeSankeyLayout', () => {
  it('lays out branching acquisition -> plan -> outcome flows with proportional link widths', () => {
    const flows = [
      { source: 'Organic', target: 'Pro', value: 400 },
      { source: 'Organic', target: 'Starter', value: 200 },
      { source: 'Paid', target: 'Pro', value: 300 },
      { source: 'Paid', target: 'Starter', value: 100 },
      { source: 'Pro', target: 'Renewed', value: 600 },
      { source: 'Pro', target: 'Churned', value: 100 },
      { source: 'Starter', target: 'Renewed', value: 180 },
      { source: 'Starter', target: 'Churned', value: 120 },
    ];

    const layout = computeSankeyLayout(flows, { xField: 'source', yField: 'value' }, 640, 320);

    expect(layout.columnCount).toBe(3);
    expect(layout.droppedCycleLinks).toBe(0);
    expect(layout.invalidWeightCount).toBe(0);
    expect(layout.nodes.map((n) => n.name)).toEqual(
      expect.arrayContaining(['Organic', 'Paid', 'Pro', 'Starter', 'Renewed', 'Churned'])
    );

    const proToRenewed = layout.links.find((l) => l.source === 'Pro' && l.target === 'Renewed')!;
    const paidToPro = layout.links.find((l) => l.source === 'Paid' && l.target === 'Pro')!;
    const paidToStarter = layout.links.find((l) => l.source === 'Paid' && l.target === 'Starter')!;

    expect(proToRenewed.widthPx / paidToPro.widthPx).toBeCloseTo(2, 2);
    expect(paidToPro.widthPx / paidToStarter.widthPx).toBeCloseTo(3, 2);
    expect(proToRenewed.ribbonPath).toContain('M ');
    expect(proToRenewed.ribbonPath).toContain('C ');
  });

  it('aggregates parallel edges, skips zero/negative weights, and breaks cycles safely', () => {
    const flows = [
      { from: 'A', to: 'B', weight: 60 },
      { from: 'A', to: 'B', weight: 40 },
      { from: 'B', to: 'C', weight: 80 },
      { from: 'C', to: 'A', weight: 20 }, // cycle back-edge
      { from: 'B', to: 'D', weight: 0 }, // non-positive
      { from: 'B', to: 'E', weight: -5 }, // negative
    ];

    const layout = computeSankeyLayout(
      flows,
      { sankey: { sourceField: 'from', targetField: 'to', valueField: 'weight' } },
      520,
      260
    );

    expect(layout.droppedCycleLinks).toBe(1);
    expect(layout.invalidWeightCount).toBe(2);
    expect(layout.links).toHaveLength(2);
    expect(layout.links.find((l) => l.source === 'A' && l.target === 'B')?.value).toBe(100);
    expect(layout.totalFlow).toBe(180);
  });
});
