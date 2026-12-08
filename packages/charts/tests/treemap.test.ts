import { describe, expect, it } from 'vitest';
import {
  buildTreemapHierarchy,
  computeTreemapLayout,
  getContrastingTextColor,
  resolveTreemapColor,
  squarifyRects,
} from '../src/index.js';

describe('Treemap hierarchy, parent total reconciliation, and squarified layout', () => {
  const sampleData = [
    { category: 'Cloud', product: 'Compute Core', revenue: 420000, margin: 0.62 },
    { category: 'Cloud', product: 'Managed DB', revenue: 280000, margin: 0.54 },
    { category: 'Cloud', product: 'Object Storage', revenue: 150000, margin: 0.48 },
    { category: 'Hardware', product: 'Edge Appliance', revenue: 210000, margin: 0.28 },
    { category: 'Hardware', product: 'Gateway Kit', revenue: 90000, margin: 0.14 },
    { category: 'Services', product: 'Implementation', revenue: 180000, margin: 0.18 },
    { category: 'Services', product: 'Premium Support', revenue: 120000, margin: 0.42 },
  ];

  it('reconciles parent category totals and weighted color metrics against raw input rows', () => {
    const summary = buildTreemapHierarchy(sampleData, {
      type: 'treemap',
      treemap: {
        hierarchyFields: ['category', 'product'],
        sizeField: 'revenue',
        colorField: 'margin',
      },
      data: sampleData,
    });

    const expectedRootTotal = sampleData.reduce((s, r) => s + r.revenue, 0);
    expect(summary.root.value).toBe(expectedRootTotal);
    expect(summary.leaves).toHaveLength(7);

    const cloud = summary.groups.find((g) => g.name === 'Cloud')!;
    const hardware = summary.groups.find((g) => g.name === 'Hardware')!;
    const services = summary.groups.find((g) => g.name === 'Services')!;

    expect(cloud.value).toBe(420000 + 280000 + 150000);
    expect(hardware.value).toBe(210000 + 90000);
    expect(services.value).toBe(180000 + 120000);
    expect(cloud.value + hardware.value + services.value).toBe(expectedRootTotal);

    // Weighted average margin for Cloud: (420k*0.62 + 280k*0.54 + 150k*0.48) / 850k
    const expectedCloudMargin = (420000 * 0.62 + 280000 * 0.54 + 150000 * 0.48) / 850000;
    expect(cloud.colorValue).toBeCloseTo(expectedCloudMargin, 6);
    expect(summary.colorDomain[0]).toBeCloseTo(0.14, 6);
    expect(summary.colorDomain[1]).toBeCloseTo(0.62, 6);
  });

  it('merges duplicate leaves, filters non-positive sizes, and keeps positive-weight geometry exact', () => {
    const rows = [
      { category: 'Apps', product: 'CRM', revenue: 100, margin: 0.3 },
      { category: 'Apps', product: 'CRM', revenue: 300, margin: 0.5 },
      { category: 'Apps', product: 'Refunded', revenue: -40, margin: 0.1 },
      { category: 'Apps', product: 'Zeroed', revenue: 0, margin: 0.2 },
    ];
    const summary = buildTreemapHierarchy(rows, {
      type: 'treemap',
      treemap: {
        hierarchyFields: ['category', 'product'],
        sizeField: 'revenue',
        colorField: 'margin',
      },
      data: rows,
    });

    expect(summary.skippedNonPositiveCount).toBe(2);
    expect(summary.root.value).toBe(400);
    expect(summary.leaves).toHaveLength(1);
    expect(summary.leaves[0]!.records).toHaveLength(2);
    expect(summary.leaves[0]!.colorValue).toBeCloseTo((100 * 0.3 + 300 * 0.5) / 400, 6);
  });

  it('partitions squarified rects into non-overlapping proportional boxes within bounds', () => {
    const bounds = { x: 0, y: 0, width: 400, height: 250 };
    const weights = [500, 300, 120, 80];
    const rects = squarifyRects(weights, bounds);

    expect(rects).toHaveLength(4);
    const totalBoxArea = bounds.width * bounds.height;
    const sumAreas = rects.reduce((s, r) => s + r.width * r.height, 0);
    expect(sumAreas).toBeCloseTo(totalBoxArea, 4);

    // Proportional check
    const totalWeight = weights.reduce((s, w) => s + w, 0);
    rects.forEach((r, idx) => {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(bounds.width + 1e-6);
      expect(r.y + r.height).toBeLessThanOrEqual(bounds.height + 1e-6);
      expect((r.width * r.height) / totalBoxArea).toBeCloseTo(weights[idx]! / totalWeight, 4);
    });

    // No pair overlaps
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(overlapX > 1e-6 && overlapY > 1e-6).toBe(false);
      }
    }
  });

  it('computes nested category-product layout with headers, color legend rect, and contrast text', () => {
    const layout = computeTreemapLayout(
      sampleData,
      {
        type: 'treemap',
        treemap: {
          hierarchyFields: ['category', 'product'],
          sizeField: 'revenue',
          colorField: 'margin',
          colorScale: 'diverging',
        },
        data: sampleData,
      },
      { width: 640, height: 360 }
    );

    expect(layout.groups).toHaveLength(3);
    expect(layout.leaves).toHaveLength(7);
    expect(layout.legendRect).not.toBeNull();
    for (const grp of layout.groups) {
      expect(grp.headerHeight).toBe(20);
    }

    const lowCol = resolveTreemapColor(0.1, [0.1, 0.7], 'diverging');
    const highCol = resolveTreemapColor(0.7, [0.1, 0.7], 'diverging');
    expect(lowCol).toBe('#dc2626');
    expect(highCol).toBe('#059669');
    expect(getContrastingTextColor('#dbeafe')).toBe('#0f172a');
    expect(getContrastingTextColor('#1e3a8a')).toBe('#ffffff');
  });
});
