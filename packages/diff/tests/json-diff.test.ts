import { describe, expect, it } from 'vitest';
import { applyJsonDiffDecisions, diffJson } from '../src/index.js';

describe('@pallattu/diff nested JSON diff', () => {
  it('detects nested object and array changes with paths and applies accepted entries', () => {
    const base = {
      name: 'Report',
      settings: { theme: 'light', density: 'comfortable' },
      tags: ['sales', 'q1'],
    };
    const next = {
      name: 'Report',
      settings: { theme: 'dark', density: 'comfortable', audit: true },
      tags: ['sales', 'q2'],
    };

    const res = diffJson(base, next);
    expect(res.summary.totalChanges).toBe(3);
    expect(res.entries.map((e) => e.path)).toEqual([
      'settings.audit',
      'settings.theme',
      'tags[1]',
    ]);

    const acceptedIds: Record<string, 'accepted' | 'rejected'> = {};
    for (const e of res.entries) {
      acceptedIds[e.id] = e.path === 'settings.theme' || e.path === 'settings.audit' ? 'accepted' : 'rejected';
    }
    const merged = applyJsonDiffDecisions(base, res, acceptedIds);
    expect(merged.settings).toEqual({ theme: 'dark', density: 'comfortable', audit: true });
    expect(merged.tags).toEqual(['sales', 'q1']);
  });
});
