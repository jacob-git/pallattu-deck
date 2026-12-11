import { describe, expect, it } from 'vitest';
import {
  MS_PER_DAY,
  MS_PER_HOUR,
  ZOOM_PRESETS,
  computeNonWorkingRanges,
  computeTimeRange,
  formatUtcDateKey,
  generateTimeTicks,
  getPxPerMs,
  snapTime,
  timeToX,
  toTimestampMs,
  xToTime,
} from '../src/scale.js';
import type { ScheduleTask } from '../src/types.js';

describe('scale & calendar utilities', () => {
  it('parses numeric, Date, and ISO timestamps safely', () => {
    const iso = '2026-03-10T12:30:00Z';
    const expected = Date.UTC(2026, 2, 10, 12, 30, 0);
    expect(toTimestampMs(iso)).toBe(expected);
    expect(toTimestampMs(expected)).toBe(expected);
    expect(toTimestampMs(new Date(expected))).toBe(expected);
    expect(Number.isNaN(toTimestampMs(''))).toBe(true);
    expect(Number.isNaN(toTimestampMs('not-a-date'))).toBe(true);
    expect(Number.isNaN(toTimestampMs(Number.NaN))).toBe(true);
  });

  it('round-trips timeToX, xToTime, and snapTime across zoom levels', () => {
    const startMs = Date.UTC(2026, 0, 1);
    const pxPerMs = getPxPerMs('day');
    const target = startMs + 3 * MS_PER_DAY + 6 * MS_PER_HOUR;

    const x = timeToX(target, startMs, pxPerMs);
    expect(x).toBeCloseTo(3.25 * ZOOM_PRESETS.day.defaultPxPerUnit, 6);
    expect(xToTime(x, startMs, pxPerMs)).toBeCloseTo(target, 4);

    expect(snapTime(startMs + 20 * 60_000, MS_PER_HOUR, 'nearest')).toBe(startMs);
    expect(snapTime(startMs + 40 * 60_000, MS_PER_HOUR, 'nearest')).toBe(startMs + MS_PER_HOUR);
    expect(snapTime(startMs + 40 * 60_000, MS_PER_HOUR, 'floor')).toBe(startMs);
    expect(snapTime(startMs + 10 * 60_000, MS_PER_HOUR, 'ceil')).toBe(startMs + MS_PER_HOUR);
  });

  it('computes auto time range for tasks and empty schedules', () => {
    const emptyRange = computeTimeRange([], 'day');
    expect(emptyRange.endMs - emptyRange.startMs).toBe(7 * MS_PER_DAY);

    const tasks: ScheduleTask[] = [
      {
        id: 't1',
        resourceId: 'r1',
        title: 'Task 1',
        start: '2026-04-05T00:00:00Z',
        end: '2026-04-08T00:00:00Z',
      },
    ];
    const range = computeTimeRange(tasks, 'day', 1);
    expect(range.startMs).toBe(Date.UTC(2026, 3, 4));
    expect(range.endMs).toBe(Date.UTC(2026, 3, 9));
  });

  it('generates UTC-aligned major and minor ticks for all 5 zoom presets', () => {
    const range = {
      startMs: Date.UTC(2026, 0, 1),
      endMs: Date.UTC(2026, 3, 15),
    };

    for (const zoom of ['day', 'week', 'month', 'quarter'] as const) {
      const pxPerMs = getPxPerMs(zoom);
      const ticks = generateTimeTicks(range, zoom, pxPerMs);
      expect(ticks.major.length).toBeGreaterThan(0);
      expect(ticks.minor.length).toBeGreaterThan(0);

      const expectedWidth = (range.endMs - range.startMs) * pxPerMs;
      const majorSum = ticks.major.reduce((acc, t) => acc + t.width, 0);
      const minorSum = ticks.minor.reduce((acc, t) => acc + t.width, 0);
      expect(majorSum).toBeCloseTo(expectedWidth, 4);
      expect(minorSum).toBeCloseTo(expectedWidth, 4);
      expect(ticks.major[0]?.x).toBe(0);
    }

    const hourRange = {
      startMs: Date.UTC(2026, 2, 10, 8, 0),
      endMs: Date.UTC(2026, 2, 11, 4, 0),
    };
    const hourTicks = generateTimeTicks(hourRange, 'hour', getPxPerMs('hour'));
    expect(hourTicks.major.map((t) => t.label)).toEqual(['2026-03-10', '2026-03-11']);
    expect(hourTicks.minor).toHaveLength(20);
    expect(hourTicks.minor[0]?.label).toBe('08:00');
  });

  it('computes coalesced weekend, holiday, and off-hours non-working bands', () => {
    // 2026-03-06 (Fri) .. 2026-03-10 (Tue), with Mon 2026-03-09 a holiday
    const range = {
      startMs: Date.UTC(2026, 2, 6),
      endMs: Date.UTC(2026, 2, 10),
    };
    const pxPerMs = getPxPerMs('day');
    const bands = computeNonWorkingRanges(
      range,
      { workDays: [1, 2, 3, 4, 5], holidays: ['2026-03-09'] },
      pxPerMs,
      'day'
    );

    expect(bands).toHaveLength(2);
    expect(bands[0]?.reason).toBe('weekend');
    expect(formatUtcDateKey(bands[0]!.startMs)).toBe('2026-03-07');
    expect(bands[0]?.endMs - bands[0]!.startMs).toBe(2 * MS_PER_DAY);
    expect(bands[1]?.reason).toBe('holiday');
    expect(formatUtcDateKey(bands[1]!.startMs)).toBe('2026-03-09');

    const hourRange = {
      startMs: Date.UTC(2026, 2, 6, 0, 0),
      endMs: Date.UTC(2026, 2, 7, 0, 0),
    };
    const offHourBands = computeNonWorkingRanges(
      hourRange,
      { workDays: [1, 2, 3, 4, 5], startHour: 9, endHour: 17 },
      getPxPerMs('hour'),
      'hour'
    );
    expect(offHourBands).toHaveLength(2);
    expect(offHourBands[0]?.reason).toBe('off-hours');
    expect(offHourBands[0]?.endMs - offHourBands[0]!.startMs).toBe(9 * MS_PER_HOUR);
    expect(offHourBands[1]?.endMs - offHourBands[1]!.startMs).toBe(7 * MS_PER_HOUR);
  });
});
