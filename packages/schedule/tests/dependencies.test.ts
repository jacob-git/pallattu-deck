import { describe, expect, it } from 'vitest';
import { MS_PER_DAY } from '../src/scale.js';
import { computeScheduleLayout } from '../src/layout.js';
import {
  cascadeTaskMove,
  computeCriticalPath,
  computeDependencyConnectors,
} from '../src/dependencies.js';
import {
  detectDependencyCycles,
  validateScheduleData,
} from '../src/validate.js';
import type { ScheduleDependency, ScheduleResource, ScheduleTask } from '../src/types.js';

const DAY_0 = Date.UTC(2026, 2, 2);

describe('dependencies, validation, CPM, cascading, and connector routing', () => {
  it('validates schedule integrity and reports cycle, range, and unknown reference issues', () => {
    const res = validateScheduleData({
      resources: [
        { id: 'r1', label: 'Team 1' },
        { id: 'r1', label: 'Duplicate' },
      ],
      tasks: [
        { id: 't1', resourceId: 'r1', title: 'A', start: DAY_0, end: DAY_0 + MS_PER_DAY },
        { id: 't2', resourceId: 'missing', title: 'B', start: DAY_0 + 2 * MS_PER_DAY, end: DAY_0 + MS_PER_DAY, progress: 150 },
      ],
      dependencies: [
        { id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' },
        { id: 'd2', fromTaskId: 't2', toTaskId: 't1', type: 'FS' },
        { id: 'd3', fromTaskId: 't1', toTaskId: 't1', type: 'FS' },
        { id: 'd4', fromTaskId: 't1', toTaskId: 'ghost', type: 'FS' },
      ],
      workingHours: { startHour: 25, workDays: [9] },
    });

    expect(res.valid).toBe(false);
    const codes = new Set(res.issues.map((i) => i.code));
    expect(codes.has('DUPLICATE_ID')).toBe(true);
    expect(codes.has('UNKNOWN_RESOURCE')).toBe(true);
    expect(codes.has('INVALID_RANGE')).toBe(true);
    expect(codes.has('INVALID_PROGRESS')).toBe(true);
    expect(codes.has('SELF_DEPENDENCY')).toBe(true);
    expect(codes.has('UNKNOWN_TASK')).toBe(true);
    expect(codes.has('DEPENDENCY_CYCLE')).toBe(true);
    expect(codes.has('INVALID_HOURS')).toBe(true);
    expect(codes.has('INVALID_WORKDAY')).toBe(true);
  });

  it('computes CPM critical path across branching FS, SS, FF, and SF dependencies', () => {
    const tasks: ScheduleTask[] = [
      { id: 'A', resourceId: 'r1', title: 'Design', start: DAY_0, end: DAY_0 + 3 * MS_PER_DAY },
      { id: 'B', resourceId: 'r1', title: 'Core', start: DAY_0 + 3 * MS_PER_DAY, end: DAY_0 + 8 * MS_PER_DAY },
      { id: 'C', resourceId: 'r2', title: 'Docs', start: DAY_0 + 3 * MS_PER_DAY, end: DAY_0 + 5 * MS_PER_DAY },
      { id: 'D', resourceId: 'r2', title: 'Parallel', start: DAY_0, end: DAY_0 + 2 * MS_PER_DAY },
      { id: 'E', resourceId: 'r1', title: 'Release', start: DAY_0 + 8 * MS_PER_DAY, end: DAY_0 + 9 * MS_PER_DAY },
    ];
    const dependencies: ScheduleDependency[] = [
      { id: 'd1', fromTaskId: 'A', toTaskId: 'B', type: 'FS' },
      { id: 'd2', fromTaskId: 'A', toTaskId: 'C', type: 'FS' },
      { id: 'd3', fromTaskId: 'B', toTaskId: 'E', type: 'FS' },
      { id: 'd4', fromTaskId: 'C', toTaskId: 'E', type: 'FS' },
      { id: 'd5', fromTaskId: 'A', toTaskId: 'D', type: 'SS', lagMs: MS_PER_DAY },
    ];

    const cpm = computeCriticalPath(tasks, dependencies);
    expect(cpm.hasCycle).toBe(false);
    expect(cpm.criticalTaskIds).toEqual(['A', 'B', 'E']);
    expect(cpm.tasks.C?.slackMs).toBe(3 * MS_PER_DAY);
    expect(cpm.tasks.D?.earlyStartMs).toBe(DAY_0 + MS_PER_DAY);
    expect(cpm.tasks.D?.slackMs).toBe(6 * MS_PER_DAY);

    const ffTasks: ScheduleTask[] = [
      { id: 'X', resourceId: 'r1', title: 'Build', start: DAY_0, end: DAY_0 + 5 * MS_PER_DAY },
      { id: 'Y', resourceId: 'r2', title: 'Review', start: DAY_0 + 3 * MS_PER_DAY, end: DAY_0 + 5 * MS_PER_DAY },
    ];
    const ffCpm = computeCriticalPath(ffTasks, [{ id: 'f1', fromTaskId: 'X', toTaskId: 'Y', type: 'FF' }]);
    expect(ffCpm.criticalTaskIds).toEqual(['X', 'Y']);

    const sfTasks: ScheduleTask[] = [
      { id: 'S', resourceId: 'r1', title: 'Shift Start', start: DAY_0 + 4 * MS_PER_DAY, end: DAY_0 + 6 * MS_PER_DAY },
      { id: 'P', resourceId: 'r2', title: 'Prep', start: DAY_0, end: DAY_0 + 2 * MS_PER_DAY },
    ];
    const sfCpm = computeCriticalPath(sfTasks, [{ id: 's1', fromTaskId: 'S', toTaskId: 'P', type: 'SF' }]);
    expect(sfCpm.tasks.P?.earlyFinishMs).toBe(DAY_0 + 4 * MS_PER_DAY);
  });

  it('guards against cycles in computeCriticalPath and detectDependencyCycles', () => {
    const tasks: ScheduleTask[] = [
      { id: 't1', resourceId: 'r1', title: 'One', start: DAY_0, end: DAY_0 + MS_PER_DAY },
      { id: 't2', resourceId: 'r1', title: 'Two', start: DAY_0 + MS_PER_DAY, end: DAY_0 + 2 * MS_PER_DAY },
    ];
    const deps: ScheduleDependency[] = [
      { id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' },
      { id: 'd2', fromTaskId: 't2', toTaskId: 't1', type: 'FS' },
    ];

    expect(detectDependencyCycles(tasks, deps)).toHaveLength(1);
    const cpm = computeCriticalPath(tasks, deps);
    expect(cpm.hasCycle).toBe(true);
    expect(cpm.cycleTaskIds).toEqual(['t1', 't2']);
  });

  it('cascades task moves down dependency chains and respects locked tasks', () => {
    const tasks: ScheduleTask[] = [
      { id: 't1', resourceId: 'r1', title: 'One', start: DAY_0, end: DAY_0 + 2 * MS_PER_DAY },
      { id: 't2', resourceId: 'r1', title: 'Two', start: DAY_0 + 2 * MS_PER_DAY, end: DAY_0 + 4 * MS_PER_DAY },
      { id: 't3', resourceId: 'r2', title: 'Three', start: DAY_0 + 4 * MS_PER_DAY, end: DAY_0 + 5 * MS_PER_DAY, locked: true },
    ];
    const deps: ScheduleDependency[] = [
      { id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' },
      { id: 'd2', fromTaskId: 't2', toTaskId: 't3', type: 'FS' },
    ];

    const res = cascadeTaskMove(tasks, deps, 't1', DAY_0 + 2 * MS_PER_DAY, DAY_0 + 4 * MS_PER_DAY);
    expect(res.hasCycle).toBe(false);
    expect(res.movedTaskIds).toEqual(['t1', 't2']);
    expect(res.skippedLockedTaskIds).toEqual(['t3']);

    const t2After = res.tasks.find((t) => t.id === 't2')!;
    const t3After = res.tasks.find((t) => t.id === 't3')!;
    expect(t2After.start).toBe(DAY_0 + 4 * MS_PER_DAY);
    expect(t2After.end).toBe(DAY_0 + 6 * MS_PER_DAY);
    expect(t3After.start).toBe(DAY_0 + 4 * MS_PER_DAY);

    const noCascade = cascadeTaskMove(tasks, deps, 't1', DAY_0 + MS_PER_DAY, DAY_0 + 3 * MS_PER_DAY, {
      cascade: false,
    });
    expect(noCascade.movedTaskIds).toEqual(['t1']);
  });

  it('computes orthogonal dependency connectors for forward and wrap-around links', () => {
    const resources: ScheduleResource[] = [
      { id: 'r1', label: 'R1' },
      { id: 'r2', label: 'R2' },
    ];
    const tasks: ScheduleTask[] = [
      { id: 't1', resourceId: 'r1', title: 'One', start: DAY_0, end: DAY_0 + 2 * MS_PER_DAY },
      { id: 't2', resourceId: 'r2', title: 'Two', start: DAY_0 + 3 * MS_PER_DAY, end: DAY_0 + 5 * MS_PER_DAY },
      { id: 't3', resourceId: 'r2', title: 'Overlap Back', start: DAY_0 + MS_PER_DAY, end: DAY_0 + 2 * MS_PER_DAY },
    ];
    const deps: ScheduleDependency[] = [
      { id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' },
      { id: 'd2', fromTaskId: 't1', toTaskId: 't3', type: 'FS' },
    ];

    const layout = computeScheduleLayout({ resources, tasks, zoom: 'day', criticalTaskIds: new Set(['t1', 't2']) });
    const connectors = computeDependencyConnectors(deps, layout.barByTaskId, new Set(['t1', 't2']));

    expect(connectors).toHaveLength(2);
    expect(connectors[0]?.critical).toBe(true);
    expect(connectors[0]!.points.length).toBeGreaterThanOrEqual(4);
    expect(connectors[1]?.critical).toBe(false);
    expect(connectors[1]!.points.length).toBe(6);
  });

  it('prevents moving a dependent task ahead of its FS, SS, FF, or SF predecessor', () => {
    const tasks: ScheduleTask[] = [
      { id: 'pred', resourceId: 'r1', title: 'Predecessor', start: DAY_0 + 2 * MS_PER_DAY, end: DAY_0 + 5 * MS_PER_DAY },
      { id: 'succ', resourceId: 'r1', title: 'Successor', start: DAY_0 + 5 * MS_PER_DAY, end: DAY_0 + 7 * MS_PER_DAY },
    ];
    const fsDeps: ScheduleDependency[] = [{ id: 'd-fs', fromTaskId: 'pred', toTaskId: 'succ', type: 'FS' }];

    // Attempt to move succ earlier than pred end (DAY_0 + 5d) -> blocked as no-op
    const blocked = cascadeTaskMove(tasks, fsDeps, 'succ', DAY_0 + 1 * MS_PER_DAY, DAY_0 + 3 * MS_PER_DAY);
    expect(blocked.movedTaskIds).toEqual([]);
    expect(blocked.tasks.find((t) => t.id === 'succ')?.start).toBe(DAY_0 + 5 * MS_PER_DAY);

    // Move succ later then pull back -> clamps at pred end (DAY_0 + 5d)
    const later = cascadeTaskMove(tasks, fsDeps, 'succ', DAY_0 + 8 * MS_PER_DAY, DAY_0 + 10 * MS_PER_DAY);
    expect(later.movedTaskIds).toEqual(['succ']);
    const clamped = cascadeTaskMove(later.tasks, fsDeps, 'succ', DAY_0 + 1 * MS_PER_DAY, DAY_0 + 3 * MS_PER_DAY);
    expect(clamped.movedTaskIds).toEqual(['succ']);
    expect(clamped.tasks.find((t) => t.id === 'succ')?.start).toBe(DAY_0 + 5 * MS_PER_DAY);
    expect(clamped.tasks.find((t) => t.id === 'succ')?.end).toBe(DAY_0 + 7 * MS_PER_DAY);

    // SS + 1 day lag clamps at DAY_0 + 3d
    const ssDeps: ScheduleDependency[] = [
      { id: 'd-ss', fromTaskId: 'pred', toTaskId: 'succ', type: 'SS', lagMs: MS_PER_DAY },
    ];
    const ssClamped = cascadeTaskMove(later.tasks, ssDeps, 'succ', DAY_0, DAY_0 + 2 * MS_PER_DAY);
    expect(ssClamped.tasks.find((t) => t.id === 'succ')?.start).toBe(DAY_0 + 3 * MS_PER_DAY);
  });
});
