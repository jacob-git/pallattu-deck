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
});
