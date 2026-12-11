import { describe, expect, it } from 'vitest';
import { applyTextDiffDecisions, diffText } from '../src/index.js';

describe('@pallattu/diff Myers text diff', () => {
  it('computes minimal hunks and applies selective hunk approval decisions', () => {
    const oldText = ['line 1', 'line 2', 'line 3', 'line 4', 'line 5', 'line 6', 'line 7'].join('\n');
    const newText = ['line 1', 'line 2 edited', 'line 3', 'line 4', 'line 5', 'line 6', 'line 7 added'].join('\n');

    const res = diffText(oldText, newText, { contextLines: 1 });
    expect(res.summary.added).toBe(2);
    expect(res.summary.removed).toBe(2);
    expect(res.hunks).toHaveLength(2);

    // Accept hunk 1, reject hunk 2
    const merged = applyTextDiffDecisions(res, {
      [res.hunks[0]!.id]: 'accepted',
      [res.hunks[1]!.id]: 'rejected',
    });
    expect(merged.split('\n')).toEqual([
      'line 1',
      'line 2 edited',
      'line 3',
      'line 4',
      'line 5',
      'line 6',
      'line 7',
    ]);
  });
});
