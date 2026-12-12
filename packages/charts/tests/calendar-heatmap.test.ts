import { describe, expect, it } from 'vitest';
import {
  computeCalendarHeatmapLayout,
  parseCalendarDateKey,
} from '../src/calendar-heatmap.js';
import type { ChartDatum } from '../src/types.js';

describe('calendar heatmap math engine', () => {
  it('parses valid calendar dates in UTC and rejects invalid dates', () => {
    expect(parseCalendarDateKey('2026-03-15')).toEqual({
      key: '2026-03-15',
      ms: Date.UTC(2026, 2, 15),
    });
    expect(parseCalendarDateKey('2026-02-30')).toBeNull();
    expect(parseCalendarDateKey('invalid')).toBeNull();
  });

  it('aggregates duplicate dates, aligns Sunday vs Monday week starts, and produces month headers', () => {
    const rows: ChartDatum[] = [
      { date: '2026-01-01', deploys: 3 },
      { date: '2026-01-01', deploys: 2 },
      { date: '2026-02-02', deploys: 10 },
      { date: 'bad-date', deploys: 99 },
    ];

    // 2026-01-01 is Thursday (UTC day 4)
    const sunLayout = computeCalendarHeatmapLayout(rows, {
      type: 'calendarHeatmap',
      xField: 'date',
      valueField: 'deploys',
      calendarHeatmap: { weekStart: 0 },
      data: rows,
    });
    expect(sunLayout.activeDays).toBe(2);
    expect(sunLayout.totalValue).toBe(15);
    expect(sunLayout.weekdayLabels[0]).toBe('Sun');
    const jan1Sun = sunLayout.cells.find((c) => c.dateKey === '2026-01-01');
    expect(jan1Sun?.value).toBe(5);
    expect(jan1Sun?.count).toBe(2);
    expect(jan1Sun?.records).toHaveLength(2);
    expect(jan1Sun?.rowIndex).toBe(4);
    expect(sunLayout.monthLabels.map((m) => m.label)).toEqual(expect.arrayContaining(['Jan', 'Feb']));

    const monLayout = computeCalendarHeatmapLayout(rows, {
      type: 'calendarHeatmap',
      xField: 'date',
      valueField: 'deploys',
      calendarHeatmap: { weekStart: 1 },
      data: rows,
    });
    expect(monLayout.weekdayLabels[0]).toBe('Mon');
    const jan1Mon = monLayout.cells.find((c) => c.dateKey === '2026-01-01');
    expect(jan1Mon?.rowIndex).toBe(3); // Thursday = index 3 when Monday = 0
  });

  it('handles empty input safely', () => {
    const empty = computeCalendarHeatmapLayout([], { type: 'calendarHeatmap', data: [] });
    expect(empty.cells).toEqual([]);
    expect(empty.weekCount).toBe(0);
    expect(empty.activeDays).toBe(0);
  });

  it('buckets timezone-offset strings and Date instances of the same instant into the same UTC day', () => {
    const offsetStr = '2025-01-01T23:30:00-05:00';
    const utcDate = new Date(offsetStr);
    const utcStr = '2025-01-02T04:30:00Z';

    const parsedOffset = parseCalendarDateKey(offsetStr);
    const parsedDate = parseCalendarDateKey(utcDate);
    const parsedUtc = parseCalendarDateKey(utcStr);

    expect(parsedOffset?.key).toBe('2025-01-02');
    expect(parsedDate).toEqual(parsedOffset);
    expect(parsedUtc).toEqual(parsedOffset);

    const layout = computeCalendarHeatmapLayout(
      [
        { date: offsetStr, value: 3 },
        { date: utcDate, value: 4 },
      ],
      { type: 'calendarHeatmap', xField: 'date', valueField: 'value', data: [] }
    );
    expect(layout.activeDays).toBe(1);
    expect(layout.totalValue).toBe(7);
  });
});
