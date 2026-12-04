import { describe, expect, it } from 'vitest';
import {
  buildChartOptionsFromTableRange,
  createRangeChartAdapter,
  type ChartOptions,
  type RangeChartSourceData,
} from '../src/index.js';

describe('create chart from selected table range (snapshot vs linked)', () => {
  it('builds single-series and multi-series ChartOptions from range data', () => {
    const multiRange: RangeChartSourceData = {
      rowKeys: ['q1', 'q2'],
      columnKeys: ['quarter', 'revenue', 'expenses'],
      rows: [
        { quarter: 'Q1', revenue: 100, expenses: 60 },
        { quarter: 'Q2', revenue: 140, expenses: 80 },
      ],
      categoryField: 'quarter',
      numericFields: ['revenue', 'expenses'],
    };

    const barOpts = buildChartOptionsFromTableRange(multiRange, 'bar');
    expect(barOpts.xField).toBe('quarter');
    expect(barOpts.series).toEqual([
      { key: 'revenue', label: 'revenue' },
      { key: 'expenses', label: 'expenses' },
    ]);

    const donutOpts = buildChartOptionsFromTableRange(multiRange, 'donut');
    expect(donutOpts.series).toBeUndefined();
    expect(donutOpts.yField).toBe('revenue');
  });

  it('freezes data in snapshot mode and updates live in linked mode on refresh()', () => {
    let liveRows = [
      { quarter: 'Q1', revenue: 100 },
      { quarter: 'Q2', revenue: 140 },
    ];
    const emitted: ChartOptions[] = [];

    const adapter = createRangeChartAdapter({
      chartType: 'bar',
      mode: 'snapshot',
      getRangeData: () => ({
        rowKeys: liveRows.map((r) => r.quarter),
        columnKeys: ['quarter', 'revenue'],
        rows: liveRows,
        categoryField: 'quarter',
        numericFields: ['revenue'],
      }),
      onOptions: (opts) => emitted.push(opts),
    });

    expect(emitted).toHaveLength(1);
    expect(emitted[0]!.data).toHaveLength(2);

    // Mutate grid data (edit/filter) while in snapshot mode -> refresh is a no-op
    liveRows = [{ quarter: 'Q1', revenue: 250 }];
    expect(adapter.refresh()).toBeNull();
    expect(emitted).toHaveLength(1);
    expect(adapter.getSnapshot().rows[0]?.revenue).toBe(100);

    // Switch to linked mode -> immediately picks up edited/filtered rows
    adapter.setMode('linked');
    expect(emitted).toHaveLength(2);
    expect(emitted[1]!.data).toEqual([{ quarter: 'Q1', revenue: 250 }]);

    // Subsequent edit + refresh updates live
    liveRows = [{ quarter: 'Q1', revenue: 320 }];
    adapter.refresh();
    expect(emitted).toHaveLength(3);
    expect(emitted[2]!.data).toEqual([{ quarter: 'Q1', revenue: 320 }]);
  });
});
