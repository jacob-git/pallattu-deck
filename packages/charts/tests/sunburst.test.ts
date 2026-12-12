import { describe, expect, it } from 'vitest';
import { computeSunburstLayout } from '../src/sunburst.js';
import type { ChartDatum } from '../src/types.js';

describe('sunburst hierarchy math engine', () => {
  it('computes reconciled parent totals, concentric ring radii, and contrast text colors', () => {
    const rows: ChartDatum[] = [
      { division: 'Cloud', product: 'Compute', revenue: 60 },
      { division: 'Cloud', product: 'Storage', revenue: 40 },
      { division: 'Services', product: 'Advisory', revenue: 100 },
    ];

    const layout = computeSunburstLayout(
      rows,
      {
        type: 'sunburst',
        data: rows,
        sunburst: {
          hierarchyFields: ['division', 'product'],
          sizeField: 'revenue',
          padAngle: 0,
          ringPadding: 2,
        },
      },
      400,
      300,
      ['#1e3a8a', '#facc15']
    );

    expect(layout.totalValue).toBe(200);
    expect(layout.maxDepth).toBe(2);
    expect(layout.rootLegend).toHaveLength(2);
    expect(layout.arcs).toHaveLength(5);

    const cloud = layout.arcs.find((a) => a.name === 'Cloud');
    const compute = layout.arcs.find((a) => a.name === 'Compute');
    const services = layout.arcs.find((a) => a.name === 'Services');

    expect(cloud).toBeDefined();
    expect(compute).toBeDefined();
    expect(services).toBeDefined();
    expect(cloud!.value).toBe(100);
    expect(cloud!.endAngle - cloud!.startAngle).toBeCloseTo(180, 4);
    expect(compute!.outerRadius).toBeGreaterThan(cloud!.outerRadius);
    expect(compute!.innerRadius).toBeGreaterThanOrEqual(cloud!.outerRadius);
    expect(cloud!.textColor).toBe('#ffffff');
    expect(services!.textColor).toBe('#0f172a');
  });

  it('handles empty or non-positive datasets safely', () => {
    const empty = computeSunburstLayout(
      [{ division: 'Cloud', revenue: 0 }],
      { type: 'sunburst', data: [], sunburst: { hierarchyFields: ['division'], sizeField: 'revenue' } },
      400,
      300,
      ['#2563eb']
    );
    expect(empty.arcs).toEqual([]);
    expect(empty.totalValue).toBe(0);
  });

  it('keeps five-level sunburst arcs with large ringPadding inside outerRadius bounds', () => {
    const rows: ChartDatum[] = [
      { l1: 'A', l2: 'B', l3: 'C', l4: 'D', l5: 'E', val: 100 },
      { l1: 'A', l2: 'B', l3: 'C', l4: 'D', l5: 'F', val: 50 },
    ];
    const layout = computeSunburstLayout(
      rows,
      {
        type: 'sunburst',
        data: rows,
        sunburst: {
          hierarchyFields: ['l1', 'l2', 'l3', 'l4', 'l5'],
          sizeField: 'val',
          ringPadding: 20,
        },
      },
      240,
      240,
      ['#2563eb']
    );
    expect(layout.maxDepth).toBe(5);
    expect(layout.arcs.length).toBeGreaterThan(0);
    for (const arc of layout.arcs) {
      expect(arc.outerRadius).toBeLessThanOrEqual(layout.outerRadius + 1e-6);
      expect(arc.outerRadius).toBeGreaterThan(arc.innerRadius);
    }
  });
});
