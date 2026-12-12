import { describe, expect, it } from 'vitest';
import { computeCandlestickLayout } from '../src/candlestick.js';
import type { ChartDatum } from '../src/types.js';

describe('candlestick / OHLC math engine', () => {
  it('normalizes OHLC values, classifies up/down/flat directions, and guards zero open', () => {
    const rows: ChartDatum[] = [
      { day: 'Mon', open: 100, high: 112, low: 98, close: 110 },
      { day: 'Tue', open: 110, high: 108, low: 95, close: 100 }, // high/low normalized around O/C
      { day: 'Wed', open: 0, high: 5, low: 0, close: 0 },
      { day: 'Invalid', open: 10, high: null, low: 8, close: 9 },
    ];

    const layout = computeCandlestickLayout(rows, {
      type: 'candlestick',
      xField: 'day',
      data: rows,
    });

    expect(layout.items).toHaveLength(3);
    expect(layout.upCount).toBe(1);
    expect(layout.downCount).toBe(1);
    expect(layout.flatCount).toBe(1);
    expect(layout.items[0]).toMatchObject({
      label: 'Mon',
      direction: 'up',
      change: 10,
      changePct: 0.1,
      bodyTop: 110,
      bodyBottom: 100,
    });
    expect(layout.items[1]).toMatchObject({
      label: 'Tue',
      direction: 'down',
      high: 110,
      low: 95,
      bodyTop: 110,
      bodyBottom: 100,
    });
    expect(layout.items[2]!.changePct).toBeNull();
    expect(layout.minVal).toBe(0);
    expect(layout.maxVal).toBe(112);
  });

  it('returns safe default bounds when no valid OHLC rows exist', () => {
    const empty = computeCandlestickLayout(
      [{ day: 'None', open: 'bad' }],
      { type: 'candlestick', xField: 'day', data: [] }
    );
    expect(empty.items).toEqual([]);
    expect(empty.minVal).toBe(0);
    expect(empty.maxVal).toBe(100);
  });
});
