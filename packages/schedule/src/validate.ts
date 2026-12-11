import { toTimestampMs } from './scale.js';
import type {
  ScheduleConfig,
  ScheduleDependency,
  ScheduleResource,
  ScheduleTask,
  ScheduleValidationIssue,
  ScheduleValidationResult,
  ScheduleWorkingHours,
} from './types.js';

export function detectDependencyCycles(
  tasks: readonly ScheduleTask[],
  dependencies: readonly ScheduleDependency[]
): string[][] {
  const taskIds = new Set(tasks.map((t) => t.id));
  const outgoing = new Map<string, string[]>();
  for (const id of taskIds) outgoing.set(id, []);
  for (const dep of dependencies) {
    if (!taskIds.has(dep.fromTaskId) || !taskIds.has(dep.toTaskId)) continue;
    outgoing.get(dep.fromTaskId)?.push(dep.toTaskId);
  }

  const state = new Map<string, number>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  const dfs = (id: string): void => {
    state.set(id, 1);
    stack.push(id);

    for (const nextId of outgoing.get(id) ?? []) {
      const nextState = state.get(nextId) ?? 0;
      if (nextState === 1) {
        const idx = stack.indexOf(nextId);
        if (idx >= 0) cycles.push([...stack.slice(idx), nextId]);
      } else if (nextState === 0) {
        dfs(nextId);
      }
    }

    stack.pop();
    state.set(id, 2);
  };

  for (const task of tasks) {
    if ((state.get(task.id) ?? 0) === 0) dfs(task.id);
  }
  return cycles;
}

function validateResources(
  resources: readonly ScheduleResource[],
  issues: ScheduleValidationIssue[]
): Set<string> {
  const resourceIds = new Set<string>();
  for (let i = 0; i < resources.length; i++) {
    const res = resources[i];
    if (!res) continue;
    if (!res.id) {
      issues.push({ path: `resources[${i}].id`, code: 'MISSING_ID', message: 'Resource id is required.' });
    } else if (resourceIds.has(res.id)) {
      issues.push({ path: `resources[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate resource id "${res.id}".` });
    } else {
      resourceIds.add(res.id);
    }
  }
  return resourceIds;
}

function validateTasks(
  tasks: readonly ScheduleTask[],
  resourceIds: ReadonlySet<string>,
  issues: ScheduleValidationIssue[]
): Set<string> {
  const taskIds = new Set<string>();
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    if (!task) continue;
    if (!task.id) {
      issues.push({ path: `tasks[${i}].id`, code: 'MISSING_ID', message: 'Task id is required.' });
    } else if (taskIds.has(task.id)) {
      issues.push({ path: `tasks[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate task id "${task.id}".` });
    } else {
      taskIds.add(task.id);
    }

    if (!resourceIds.has(task.resourceId)) {
      issues.push({
        path: `tasks[${i}].resourceId`,
        code: 'UNKNOWN_RESOURCE',
        message: `Task "${task.id}" references unknown resource "${task.resourceId}".`,
      });
    }

    const startMs = toTimestampMs(task.start);
    const endMs = toTimestampMs(task.end);
    if (!Number.isFinite(startMs)) {
      issues.push({ path: `tasks[${i}].start`, code: 'INVALID_TIMESTAMP', message: `Task "${task.id}" has invalid start time.` });
    }
    if (!Number.isFinite(endMs)) {
      issues.push({ path: `tasks[${i}].end`, code: 'INVALID_TIMESTAMP', message: `Task "${task.id}" has invalid end time.` });
    }
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs < startMs) {
      issues.push({ path: `tasks[${i}].end`, code: 'INVALID_RANGE', message: `Task "${task.id}" end time is before start time.` });
    }
    if (task.progress !== undefined && (!Number.isFinite(task.progress) || task.progress < 0 || task.progress > 100)) {
      issues.push({ path: `tasks[${i}].progress`, code: 'INVALID_PROGRESS', message: `Task "${task.id}" progress must be between 0 and 100.` });
    }
  }
  return taskIds;
}

function validateDependencies(
  tasks: readonly ScheduleTask[],
  deps: readonly ScheduleDependency[],
  taskIds: ReadonlySet<string>,
  issues: ScheduleValidationIssue[]
): void {
  const depIds = new Set<string>();
  for (let i = 0; i < deps.length; i++) {
    const dep = deps[i];
    if (!dep) continue;
    if (!dep.id) {
      issues.push({ path: `dependencies[${i}].id`, code: 'MISSING_ID', message: 'Dependency id is required.' });
    } else if (depIds.has(dep.id)) {
      issues.push({ path: `dependencies[${i}].id`, code: 'DUPLICATE_ID', message: `Duplicate dependency id "${dep.id}".` });
    } else {
      depIds.add(dep.id);
    }

    if (!taskIds.has(dep.fromTaskId)) {
      issues.push({
        path: `dependencies[${i}].fromTaskId`,
        code: 'UNKNOWN_TASK',
        message: `Dependency "${dep.id}" references unknown source task "${dep.fromTaskId}".`,
      });
    }
    if (!taskIds.has(dep.toTaskId)) {
      issues.push({
        path: `dependencies[${i}].toTaskId`,
        code: 'UNKNOWN_TASK',
        message: `Dependency "${dep.id}" references unknown target task "${dep.toTaskId}".`,
      });
    }
    if (dep.fromTaskId === dep.toTaskId) {
      issues.push({
        path: `dependencies[${i}]`,
        code: 'SELF_DEPENDENCY',
        message: `Dependency "${dep.id}" cannot link task "${dep.fromTaskId}" to itself.`,
      });
    }
  }

  for (const cycle of detectDependencyCycles(tasks, deps)) {
    issues.push({
      path: 'dependencies',
      code: 'DEPENDENCY_CYCLE',
      message: `Dependency cycle detected: ${cycle.join(' -> ')}.`,
    });
  }
}

function validateWorkingHours(wh: ScheduleWorkingHours, issues: ScheduleValidationIssue[]): void {
  if (wh.startHour !== undefined && (!Number.isFinite(wh.startHour) || wh.startHour < 0 || wh.startHour > 24)) {
    issues.push({ path: 'workingHours.startHour', code: 'INVALID_HOURS', message: 'startHour must be between 0 and 24.' });
  }
  if (wh.endHour !== undefined && (!Number.isFinite(wh.endHour) || wh.endHour < 0 || wh.endHour > 24)) {
    issues.push({ path: 'workingHours.endHour', code: 'INVALID_HOURS', message: 'endHour must be between 0 and 24.' });
  }
  if (wh.workDays) {
    for (let i = 0; i < wh.workDays.length; i++) {
      const day = wh.workDays[i];
      if (day === undefined || !Number.isInteger(day) || day < 0 || day > 6) {
        issues.push({ path: `workingHours.workDays[${i}]`, code: 'INVALID_WORKDAY', message: 'workDays values must be integers 0..6.' });
      }
    }
  }
}

export function validateScheduleData(
  config: Pick<ScheduleConfig, 'resources' | 'tasks' | 'dependencies' | 'workingHours'>
): ScheduleValidationResult {
  const issues: ScheduleValidationIssue[] = [];
  const resourceIds = validateResources(config.resources, issues);
  const taskIds = validateTasks(config.tasks, resourceIds, issues);
  validateDependencies(config.tasks, config.dependencies ?? [], taskIds, issues);
  if (config.workingHours) validateWorkingHours(config.workingHours, issues);
  return { valid: issues.length === 0, issues };
}
