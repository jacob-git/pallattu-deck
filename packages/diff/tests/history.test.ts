import { describe, expect, it } from 'vitest';
import {
  DiffHistoryStack,
  diffTable,
  getDiffChangeIds,
  getVisibleDiffChangeIds,
} from '../src/index.js';

describe('@pallattu/diff DiffHistoryStack & filter helpers', () => {
  it('tracks undo/redo of approval decision snapshots', () => {
    const history = new DiffHistoryStack(10);
    expect(history.canUndo()).toBe(false);
    history.push({ 'row-1': 'pending' });
    const undone = history.undo({ 'row-1': 'accepted' });
    expect(undone).toEqual({ 'row-1': 'pending' });
    const redone = history.redo(undone!);
    expect(redone).toEqual({ 'row-1': 'accepted' });
  });

  it('filters visible change IDs by status without touching unchanged rows', () => {
    const diff = diffTable(
      [{ id: 1, v: 'a' }, { id: 2, v: 'b' }, { id: 3, v: 'same' }],
      [{ id: 1, v: 'a2' }, { id: 4, v: 'd' }, { id: 3, v: 'same' }],
      { keyField: 'id', includeUnchanged: true }
    );
    expect(getDiffChangeIds(diff)).toHaveLength(3);
    expect(getVisibleDiffChangeIds(diff, 'added')).toHaveLength(1);
    expect(getVisibleDiffChangeIds(diff, 'removed')).toHaveLength(1);
    expect(getVisibleDiffChangeIds(diff, 'modified')).toHaveLength(1);
  });
});
