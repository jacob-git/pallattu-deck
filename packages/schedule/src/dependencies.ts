import { snapTime, toTimestampMs } from './scale.js';
import type {
  ScheduleBarGeometry,
  ScheduleCascadeOptions,
  ScheduleCascadeResult,
  ScheduleConnectorGeometry,
  ScheduleCriticalPathResult,
  ScheduleCriticalTaskMetrics,
  ScheduleDependency,
  ScheduleDependencyType,
  SchedulePoint,
  ScheduleTask,
} from './types.js';

function getDepType(dep: ScheduleDependency): ScheduleDependencyType {
  return dep.type ?? 'FS';
}

function getDepLag(dep: ScheduleDependency): number {
  return dep.lagMs !== undefined && Number.isFinite(dep.lagMs) ? dep.lagMs : 0;
}

function buildTopologicalGraph(
  tasks: readonly ScheduleTask[],
  dependencies: readonly ScheduleDependency[]
): {
  order: string[];
  hasCycle: boolean;
  cycleTaskIds: string[];
  outgoing: Map<string, ScheduleDependency[]>;
  incoming: Map<string, ScheduleDependency[]>;
} {
  const taskIds = new Set(tasks.map((t) => t.id));
  const outgoing = new Map<string, ScheduleDependency[]>();
  const incoming = new Map<string, ScheduleDependency[]>();
  const inDegree = new Map<string, number>();

  for (const task of tasks) {
    outgoing.set(task.id, []);
    incoming.set(task.id, []);
    inDegree.set(task.id, 0);
  }

  for (const dep of dependencies) {
    if (!taskIds.has(dep.fromTaskId) || !taskIds.has(dep.toTaskId)) continue;
    outgoing.get(dep.fromTaskId)?.push(dep);
    incoming.get(dep.toTaskId)?.push(dep);
    inDegree.set(dep.toTaskId, (inDegree.get(dep.toTaskId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const task of tasks) {
    if ((inDegree.get(task.id) ?? 0) === 0) queue.push(task.id);
  }

  const order: string[] = [];
  let head = 0;
  while (head < queue.length) {
    const id = queue[head++];
    if (id === undefined) break;
    order.push(id);
    for (const dep of outgoing.get(id) ?? []) {
      const nextDeg = (inDegree.get(dep.toTaskId) ?? 0) - 1;
      inDegree.set(dep.toTaskId, nextDeg);
      if (nextDeg === 0) queue.push(dep.toTaskId);
    }
  }

  const hasCycle = order.length < tasks.length;
  const orderSet = new Set(order);
  const cycleTaskIds = hasCycle ? tasks.filter((t) => !orderSet.has(t.id)).map((t) => t.id) : [];

  return { order, hasCycle, cycleTaskIds, outgoing, incoming };
}

function requiredSuccessorStart(
  predEs: number,
  predEf: number,
  succDur: number,
  type: ScheduleDependencyType,
  lagMs: number
): number {
  if (type === 'FS') return predEf + lagMs;
  if (type === 'SS') return predEs + lagMs;
  if (type === 'FF') return predEf + lagMs - succDur;
  return predEs + lagMs - succDur;
}

export function computeCriticalPath(
  tasks: readonly ScheduleTask[],
  dependencies: readonly ScheduleDependency[]
): ScheduleCriticalPathResult {
  if (tasks.length === 0) {
    return { hasCycle: false, cycleTaskIds: [], projectStartMs: 0, projectEndMs: 0, criticalTaskIds: [], tasks: {} };
  }

  const { order, hasCycle, cycleTaskIds, outgoing } = buildTopologicalGraph(tasks, dependencies);
  if (hasCycle) {
    return { hasCycle: true, cycleTaskIds, projectStartMs: 0, projectEndMs: 0, criticalTaskIds: [], tasks: {} };
  }

  const duration = new Map<string, number>();
  const es = new Map<string, number>();
  const ef = new Map<string, number>();

  for (const task of tasks) {
    const startMs = toTimestampMs(task.start);
    const endMs = toTimestampMs(task.end);
    const safeStart = Number.isFinite(startMs) ? startMs : 0;
    const safeEnd = Number.isFinite(endMs) && endMs >= safeStart ? endMs : safeStart;
    const dur = task.milestone ? 0 : safeEnd - safeStart;
    duration.set(task.id, dur);
    es.set(task.id, safeStart);
    ef.set(task.id, safeStart + dur);
  }

  for (const id of order) {
    const uEs = es.get(id) ?? 0;
    const uEf = ef.get(id) ?? 0;
    for (const dep of outgoing.get(id) ?? []) {
      const vDur = duration.get(dep.toTaskId) ?? 0;
      const reqStart = requiredSuccessorStart(uEs, uEf, vDur, getDepType(dep), getDepLag(dep));
      const curStart = es.get(dep.toTaskId) ?? 0;
      if (reqStart > curStart) {
        es.set(dep.toTaskId, reqStart);
        ef.set(dep.toTaskId, reqStart + vDur);
      }
    }
  }

  let projectStartMs = Number.POSITIVE_INFINITY;
  let projectEndMs = Number.NEGATIVE_INFINITY;
  for (const id of order) {
    const s = es.get(id) ?? 0;
    const f = ef.get(id) ?? 0;
    if (s < projectStartMs) projectStartMs = s;
    if (f > projectEndMs) projectEndMs = f;
  }

  const ls = new Map<string, number>();
  const lf = new Map<string, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i];
    if (id === undefined) continue;
    const uDur = duration.get(id) ?? 0;
    let maxLf = projectEndMs;

    for (const dep of outgoing.get(id) ?? []) {
      const vLs = ls.get(dep.toTaskId) ?? projectEndMs;
      const vLf = lf.get(dep.toTaskId) ?? projectEndMs;
      const lag = getDepLag(dep);
      const type = getDepType(dep);

      let candidateLf = maxLf;
      if (type === 'FS') candidateLf = vLs - lag;
      else if (type === 'SS') candidateLf = vLs - lag + uDur;
      else if (type === 'FF') candidateLf = vLf - lag;
      else candidateLf = vLf - lag + uDur;

      if (candidateLf < maxLf) maxLf = candidateLf;
    }

    lf.set(id, maxLf);
    ls.set(id, maxLf - uDur);
  }

  const metricsById: Record<string, ScheduleCriticalTaskMetrics> = {};
  const criticalTaskIds: string[] = [];

  for (const id of order) {
    const earlyStartMs = es.get(id) ?? 0;
    const earlyFinishMs = ef.get(id) ?? 0;
    const lateStartMs = ls.get(id) ?? 0;
    const lateFinishMs = lf.get(id) ?? 0;
    const slackMs = lateStartMs - earlyStartMs;
    const critical = Math.abs(slackMs) < 1;
    if (critical) criticalTaskIds.push(id);
    metricsById[id] = {
      taskId: id,
      durationMs: duration.get(id) ?? 0,
      earlyStartMs,
      earlyFinishMs,
      lateStartMs,
      lateFinishMs,
      slackMs,
      critical,
    };
  }

  return {
    hasCycle: false,
    cycleTaskIds: [],
    projectStartMs,
    projectEndMs,
    criticalTaskIds,
    tasks: metricsById,
  };
}

export function cascadeTaskMove(
  tasks: readonly ScheduleTask[],
  dependencies: readonly ScheduleDependency[],
  taskId: string,
  newStartMs: number,
  newEndMs: number,
  options: ScheduleCascadeOptions = {}
): ScheduleCascadeResult {
  const { order, hasCycle, outgoing, incoming } = buildTopologicalGraph(tasks, dependencies);
  const snapMs = options.snapMs;
  const doCascade = options.cascade ?? true;

  const cloned = tasks.map((t) => ({ ...t }));
  const byId = new Map<string, ScheduleTask>();
  const startMap = new Map<string, number>();
  const endMap = new Map<string, number>();

  for (const task of cloned) {
    byId.set(task.id, task);
    const s = toTimestampMs(task.start);
    const e = toTimestampMs(task.end);
    startMap.set(task.id, Number.isFinite(s) ? s : 0);
    endMap.set(task.id, Number.isFinite(e) && e >= s ? e : (Number.isFinite(s) ? s : 0));
  }

  const target = byId.get(taskId);
  if (!target || target.locked) {
    return {
      tasks: cloned,
      movedTaskIds: [],
      skippedLockedTaskIds: target?.locked ? [taskId] : [],
      hasCycle,
    };
  }

  const origStart = startMap.get(taskId) ?? 0;
  const origEnd = endMap.get(taskId) ?? origStart;
  let snappedStart = snapMs ? snapTime(newStartMs, snapMs) : newStartMs;
  let snappedEnd = target.milestone
    ? snappedStart
    : Math.max(snappedStart, snapMs ? snapTime(newEndMs, snapMs) : newEndMs);
  const targetDur = target.milestone ? 0 : Math.max(0, snappedEnd - snappedStart);

  if (!hasCycle) {
    let minAllowedStart = Number.NEGATIVE_INFINITY;
    for (const dep of incoming.get(taskId) ?? []) {
      const predStart = startMap.get(dep.fromTaskId) ?? 0;
      const predEnd = endMap.get(dep.fromTaskId) ?? 0;
      const reqStart = requiredSuccessorStart(
        predStart,
        predEnd,
        targetDur,
        getDepType(dep),
        getDepLag(dep)
      );
      const boundedStart = snapMs ? snapTime(reqStart, snapMs, 'ceil') : reqStart;
      if (boundedStart > minAllowedStart) {
        minAllowedStart = boundedStart;
      }
    }
    if (snappedStart < minAllowedStart) {
      snappedStart = minAllowedStart;
      if (target.milestone) {
        snappedEnd = snappedStart;
      } else if (newEndMs === origEnd && origEnd >= minAllowedStart) {
        snappedEnd = origEnd;
      } else {
        snappedEnd = snappedStart + targetDur;
      }
    }
  }

  if (snappedStart === origStart && snappedEnd === origEnd) {
    return {
      tasks: cloned,
      movedTaskIds: [],
      skippedLockedTaskIds: [],
      hasCycle,
    };
  }

  startMap.set(taskId, snappedStart);
  endMap.set(taskId, snappedEnd);
  target.start = snappedStart;
  target.end = snappedEnd;

  const movedTaskIds: string[] = [taskId];
  const skippedLockedTaskIds: string[] = [];

  if (!doCascade || hasCycle) {
    return { tasks: cloned, movedTaskIds, skippedLockedTaskIds, hasCycle };
  }

  const startIndex = order.indexOf(taskId);
  const affected = new Set<string>([taskId]);

  for (let i = Math.max(0, startIndex); i < order.length; i++) {
    const id = order[i];
    if (id === undefined || !affected.has(id)) continue;
    const uEs = startMap.get(id) ?? 0;
    const uEf = endMap.get(id) ?? 0;

    for (const dep of outgoing.get(id) ?? []) {
      const succ = byId.get(dep.toTaskId);
      if (!succ) continue;
      const vStart = startMap.get(succ.id) ?? 0;
      const vEnd = endMap.get(succ.id) ?? 0;
      const vDur = succ.milestone ? 0 : Math.max(0, vEnd - vStart);
      const reqStart = requiredSuccessorStart(uEs, uEf, vDur, getDepType(dep), getDepLag(dep));
      const nextStart = snapMs ? snapTime(reqStart, snapMs, 'ceil') : reqStart;

      if (nextStart > vStart) {
        if (succ.locked) {
          if (!skippedLockedTaskIds.includes(succ.id)) skippedLockedTaskIds.push(succ.id);
          continue;
        }
        startMap.set(succ.id, nextStart);
        endMap.set(succ.id, nextStart + vDur);
        succ.start = nextStart;
        succ.end = nextStart + vDur;
        if (!movedTaskIds.includes(succ.id)) movedTaskIds.push(succ.id);
        affected.add(succ.id);
      }
    }
  }

  return { tasks: cloned, movedTaskIds, skippedLockedTaskIds, hasCycle: false };
}

export function computeDependencyConnectors(
  dependencies: readonly ScheduleDependency[],
  barByTaskId: Readonly<Record<string, ScheduleBarGeometry>>,
  criticalTaskIds?: ReadonlySet<string>,
  stubPx = 12
): ScheduleConnectorGeometry[] {
  const connectors: ScheduleConnectorGeometry[] = [];
  const safeStub = Math.max(4, stubPx);

  for (const dep of dependencies) {
    const fromBar = barByTaskId[dep.fromTaskId];
    const toBar = barByTaskId[dep.toTaskId];
    if (!fromBar || !toBar) continue;

    const type = getDepType(dep);
    const fromStart = type === 'SS' || type === 'SF';
    const toEnd = type === 'FF' || type === 'SF';

    const startX = fromStart ? fromBar.x : fromBar.x + fromBar.width;
    const startY = fromBar.y + fromBar.height / 2;
    const endX = toEnd ? toBar.x + toBar.width : toBar.x;
    const endY = toBar.y + toBar.height / 2;

    const outDir = fromStart ? -1 : 1;
    const inDir = toEnd ? 1 : -1;
    const exitX = startX + outDir * safeStub;
    const entryX = endX + inDir * safeStub;

    const points: SchedulePoint[] = [{ x: startX, y: startY }, { x: exitX, y: startY }];

    const canDirectElbow = fromStart === toEnd
      ? (fromStart ? exitX <= entryX : exitX >= entryX)
      : (fromStart ? entryX <= exitX : exitX <= entryX);

    if (canDirectElbow && Math.abs(startY - endY) >= 1) {
      const midX = (exitX + entryX) / 2;
      points.push({ x: midX, y: startY }, { x: midX, y: endY }, { x: entryX, y: endY });
    } else if (!canDirectElbow) {
      const goDown = endY >= startY;
      const clearanceY = goDown
        ? fromBar.y + fromBar.height + 6
        : fromBar.y - 6;
      points.push({ x: exitX, y: clearanceY }, { x: entryX, y: clearanceY }, { x: entryX, y: endY });
    } else {
      points.push({ x: entryX, y: endY });
    }

    points.push({ x: endX, y: endY });

    const critical = Boolean(
      criticalTaskIds && criticalTaskIds.has(dep.fromTaskId) && criticalTaskIds.has(dep.toTaskId)
    );

    connectors.push({
      dependencyId: dep.id,
      fromTaskId: dep.fromTaskId,
      toTaskId: dep.toTaskId,
      type,
      points,
      critical,
    });
  }

  return connectors;
}
