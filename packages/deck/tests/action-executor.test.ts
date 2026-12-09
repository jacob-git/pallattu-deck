import { describe, expect, it } from 'vitest';
import { computeKeyboardNudgeLayout } from '../src/core/action-executor.js';
import type { WidgetConfig } from '../src/core/types.js';

describe('computeKeyboardNudgeLayout', () => {
  const widgets: WidgetConfig[] = [
    {
      id: 'w-top',
      type: 'kpi',
      title: 'Top KPI',
      position: { x: 0, y: 0, w: 6, h: 2 },
    },
    {
      id: 'w-below',
      type: 'table',
      title: 'Bottom Table',
      position: { x: 0, y: 2, w: 6, h: 4 },
    },
  ];

  it('returns null when the target widget id does not exist', () => {
    expect(computeKeyboardNudgeLayout(widgets, 'missing', 12, 1, 0, false)).toBeNull();
  });

  it('jumps below an overlapping widget when nudged down in a compacted grid', () => {
    const res = computeKeyboardNudgeLayout(widgets, 'w-top', 12, 0, 1, false);
    expect(res).not.toBeNull();
    expect(res!.updates['w-top']!.y).toBeGreaterThanOrEqual(4);
  });

  it('resizes a widget within grid column bounds', () => {
    const res = computeKeyboardNudgeLayout(widgets, 'w-top', 12, 2, 1, true);
    expect(res).not.toBeNull();
    expect(res!.updates['w-top']).toMatchObject({ w: 8, h: 3 });
  });
});
