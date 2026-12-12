import { describe, expect, it } from 'vitest';
import {
  computeGaugeLayout,
  describeArcRingPath,
  polarToCartesian,
} from '../src/gauge.js';
import type { ChartDatum } from '../src/types.js';

describe('gauge chart math engine', () => {
  it('converts polar coordinates and builds valid annular SVG arc paths', () => {
    const left = polarToCartesian(100, 100, 50, -180);
    expect(left.x).toBeCloseTo(50, 5);
    expect(left.y).toBeCloseTo(100, 5);

    const top = polarToCartesian(100, 100, 50, -90);
    expect(top.x).toBeCloseTo(100, 5);
    expect(top.y).toBeCloseTo(50, 5);

    const right = polarToCartesian(100, 100, 50, 0);
    expect(right.x).toBeCloseTo(150, 5);
    expect(right.y).toBeCloseTo(100, 5);

    const path = describeArcRingPath(100, 100, 34, 50, -180, 0);
    expect(path.startsWith('M 50 100 A 50 50 0 0 1 150 100')).toBe(true);
    expect(path.endsWith('Z')).toBe(true);
    expect(describeArcRingPath(100, 100, 34, 50, 0, 0)).toBe('');
  });

  it('computes value clamping, target angle, band colors, and percent scaling', () => {
    const rows: ChartDatum[] = [{ metric: 'SLA', value: 78, target: 85 }];
    const layout = computeGaugeLayout(
      rows,
      {
        type: 'gauge',
        xField: 'metric',
        yField: 'value',
        data: rows,
        gauge: {
          min: 0,
          max: 100,
          startAngle: -180,
          endAngle: 0,
          bands: [
            { label: 'Low', max: 50, color: '#ef4444' },
            { label: 'Medium', max: 80, color: '#f59e0b' },
            { label: 'High', max: 100, color: '#10b981' },
          ],
        },
      },
      ['#2563eb']
    );

    expect(layout.hasValue).toBe(true);
    expect(layout.value).toBe(78);
    expect(layout.target).toBe(85);
    expect(layout.percent).toBeCloseTo(0.78, 5);
    expect(layout.valueAngle).toBeCloseTo(-180 + 0.78 * 180, 5);
    expect(layout.targetAngle).toBeCloseTo(-180 + 0.85 * 180, 5);
    expect(layout.activeColor).toBe('#f59e0b');
    expect(layout.bands).toHaveLength(3);
    expect(layout.label).toBe('SLA');

    // Explicit percent scale in [0, 1]
    const pctLayout = computeGaugeLayout(
      [],
      {
        type: 'gauge',
        valueFormat: 'percent',
        data: [],
        gauge: { value: 0.92, label: 'Uptime' },
      },
      ['#2563eb']
    );
    expect(pctLayout.hasValue).toBe(true);
    expect(pctLayout.max).toBe(1);
    expect(pctLayout.percent).toBeCloseTo(0.92, 5);
  });

  it('returns hasValue false when neither data nor gauge.value is numeric', () => {
    const empty = computeGaugeLayout(
      [{ metric: 'SLA', value: null }],
      { type: 'gauge', yField: 'value', data: [] },
      ['#2563eb']
    );
    expect(empty.hasValue).toBe(false);
  });
});
