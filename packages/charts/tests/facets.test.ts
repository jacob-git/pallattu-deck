import { describe, expect, it } from 'vitest';
import {
  computeFacetGridLayout,
  computeFacetSharedDomains,
  computePanelYRange,
  partitionFacetPanels,
  sliceFacetCategoriesByViewport,
} from '../src/facets.js';

describe('Small multiples facets pure helpers', () => {
  it('partitions panels in first-seen order or explicit values order including empty panels', () => {
    const rows = [
      { region: 'EMEA', month: 'Jan', revenue: 190 },
      { region: 'North America', month: 'Jan', revenue: 340 },
      { region: 'EMEA', month: 'Feb', revenue: 210 },
    ];

    const discovered = partitionFacetPanels(rows, { field: 'region' });
    expect(discovered.map((p) => p.value)).toEqual(['EMEA', 'North America']);
    expect(discovered.every((p) => !p.isEmpty)).toBe(true);

    const ordered = partitionFacetPanels(rows, {
      field: 'region',
      values: ['North America', 'EMEA', 'LATAM'],
      formatTitle: (v) => `Region: ${v}`,
    });
    expect(ordered.map((p) => ({ value: p.value, title: p.title, isEmpty: p.isEmpty, len: p.rows.length }))).toEqual([
      { value: 'North America', title: 'Region: North America', isEmpty: false, len: 1 },
      { value: 'EMEA', title: 'Region: EMEA', isEmpty: false, len: 2 },
      { value: 'LATAM', title: 'Region: LATAM', isEmpty: true, len: 0 },
    ]);
  });

  it('computes shared Y, independent Y, stacked/normalized stacks, referenceLine, and unified X categories', () => {
    const rows = [
      { region: 'North America', month: 'Jan', a: 400, b: -50 },
      { region: 'North America', month: 'Mar', a: 520, b: 80 },
      { region: 'APAC', month: 'Jan', a: 90, b: 15 },
      { region: 'APAC', month: 'Feb', a: 110, b: 20 },
    ];
    const panels = partitionFacetPanels(rows, {
      field: 'region',
      values: ['North America', 'APAC', 'LATAM'],
    });
    const series = [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ];

    const sharedLine = computeFacetSharedDomains(
      panels,
      { type: 'line', xField: 'month', data: rows, referenceLine: { value: 600 } },
      series
    );
    expect(sharedLine.sharedCategories).toEqual(['Jan', 'Mar', 'Feb']);
    expect(sharedLine.sharedYRange).toEqual({ min: -50, max: 600 });

    const apacIndependent = computePanelYRange(panels[1]!.rows, series, false, false);
    expect(apacIndependent).toEqual({ min: 15, max: 110 });

    const stackedDomain = computeFacetSharedDomains(
      panels,
      { type: 'stackedBar', xField: 'month', data: rows },
      series
    );
    expect(stackedDomain.sharedYRange).toEqual({ min: -50, max: 600 });

    const normalizedDomain = computeFacetSharedDomains(
      panels,
      { type: 'normalizedStackedBar', xField: 'month', data: rows },
      series
    );
    expect(normalizedDomain.sharedYRange).toEqual({ min: -1, max: 1 });
  });

  it('computes uniform plotWidth across columns and correct shared/independent axis visibility', () => {
    const sharedLayout = computeFacetGridLayout({
      panelCount: 5,
      width: 900,
      height: 500,
      columns: 3,
      gap: 14,
      leftAxisWidth: 60,
      rightMargin: 14,
      bottomAxisHeight: 26,
      sharedY: true,
      sharedX: true,
    });

    expect(sharedLayout.cols).toBe(3);
    expect(sharedLayout.rows).toBe(2);
    // Every panel has identical plotWidth even though col 0 has wider marginLeft
    const plotWidths = new Set(sharedLayout.panels.map((p) => p.plotWidth));
    expect(plotWidths.size).toBe(1);
    expect(sharedLayout.panels[0]!.marginLeft).toBe(60);
    expect(sharedLayout.panels[1]!.marginLeft).toBe(12);
    // Shared Y only on col 0 (indices 0 and 3)
    expect(sharedLayout.panels.map((p) => p.showYAxis)).toEqual([true, false, false, true, false]);
    // Shared X on bottom-most panel in each column: indices 2 (col 2, no row 1 col 2), 3 (row 1 col 0), 4 (row 1 col 1)
    expect(sharedLayout.panels.map((p) => p.showXAxis)).toEqual([false, false, true, true, true]);

    const indepLayout = computeFacetGridLayout({
      panelCount: 4,
      width: 820,
      height: 440,
      leftAxisWidth: 56,
      rightMargin: 14,
      bottomAxisHeight: 26,
      sharedY: false,
      sharedX: false,
    });
    expect(indepLayout.cols).toBe(2);
    expect(indepLayout.panels.every((p) => p.showYAxis && p.showXAxis)).toBe(true);
  });

  it('slices shared categories by viewport without dropping panels', () => {
    const cats = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
    expect(sliceFacetCategoriesByViewport(cats, { start: 0, end: 1 }).categories).toEqual(cats);
    const zoomed = sliceFacetCategoriesByViewport(cats, { start: 0.25, end: 0.75 });
    expect(zoomed.categories.length).toBeGreaterThanOrEqual(2);
    expect(zoomed.categories.length).toBeLessThan(cats.length);
  });
});
