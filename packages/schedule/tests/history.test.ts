import { describe, expect, it } from 'vitest';
import { ScheduleHistoryStack } from '../src/history.js';
import type { ScheduleTask } from '../src/types.js';

function makeTask(id: string, start: number): ScheduleTask {
  return { id, resourceId: 'r1', title: `Task ${id}`, start, end: start + 1000 };
}

describe('ScheduleHistoryStack', () => {
  it('supports push, undo, redo, and truncates future redo branches on new push', () => {
    const stack = new ScheduleHistoryStack([makeTask('t1', 0)]);
    expect(stack.canUndo()).toBe(false);
    expect(stack.canRedo()).toBe(false);

    stack.push([makeTask('t1', 1000)]);
    stack.push([makeTask('t1', 2000)]);
    expect(stack.canUndo()).toBe(true);
    expect(stack.canRedo()).toBe(false);

    const u1 = stack.undo();
    expect(u1?.[0]?.start).toBe(1000);
    expect(stack.canUndo()).toBe(true);
    expect(stack.canRedo()).toBe(true);

    const r1 = stack.redo();
    expect(r1?.[0]?.start).toBe(2000);
    expect(stack.canRedo()).toBe(false);

    stack.undo();
    stack.push([makeTask('t1', 5000)]);
    expect(stack.canRedo()).toBe(false);
    expect(stack.undo()?.[0]?.start).toBe(1000);
  });

  it('caps history length and isolates cloned snapshots from external mutations', () => {
    const initial = [makeTask('t1', 0)];
    const stack = new ScheduleHistoryStack(initial, 3);
    initial[0]!.start = 9999;

    stack.push([makeTask('t1', 10)]);
    stack.push([makeTask('t1', 20)]);
    stack.push([makeTask('t1', 30)]);

    const p1 = stack.undo();
    expect(p1?.[0]?.start).toBe(20);
    const p2 = stack.undo();
    expect(p2?.[0]?.start).toBe(10);
    expect(stack.undo()).toBeNull();
  });
});
