import { computeTimeRange, getPxPerMs, timeToX, toTimestampMs } from './scale.js';
import type {
  ScheduleBarGeometry,
  ScheduleConflict,
  ScheduleLayoutOptions,
  ScheduleLayoutResult,
  ScheduleRowLayout,
  ScheduleTask,
} from './types.js';

interface NormalizedTaskSpan {
  task: ScheduleTask;
  startMs: number;
  endMs: number;
  milestone: boolean;
}

interface LaneSlot {
  endMs: number;
  hasMilestoneAtEnd: boolean;
}

function normalizeTaskSpan(task: ScheduleTask): NormalizedTaskSpan | null {
  const startMs = toTimestampMs(task.start);
  const rawEndMs = toTimestampMs(task.end);
  if (!Number.isFinite(startMs) || !Number.isFinite(rawEndMs)) return null;
  const endMs = rawEndMs >= startMs ? rawEndMs : startMs;
  const milestone = Boolean(task.milestone) || endMs === startMs;
  return { task, startMs, endMs, milestone };
}

export function packResourceLanes(
  tasks: readonly ScheduleTask[]
): { laneByTaskId: Record<string, number>; laneCount: number } {
  const spans: NormalizedTaskSpan[] = [];
  for (const task of tasks) {
    const span = normalizeTaskSpan(task);
    if (span) spans.push(span);
  }

  spans.sort((a, b) => {
    if (a.startMs !== b.startMs) return a.startMs - b.startMs;
    if (a.endMs !== b.endMs) return a.endMs - b.endMs;
    return a.task.id.localeCompare(b.task.id);
  });

  const lanes: LaneSlot[] = [];
  const laneByTaskId: Record<string, number> = {};

  for (const span of spans) {
    let assignedLane = -1;
    for (let i = 0; i < lanes.length; i++) {
      const lane = lanes[i];
      if (!lane) continue;
      const fits = span.milestone
        ? lane.endMs < span.startMs || (lane.endMs === span.startMs && !lane.hasMilestoneAtEnd)
        : lane.endMs <= span.startMs;
      if (fits) {
        assignedLane = i;
        lane.endMs = span.endMs;
        lane.hasMilestoneAtEnd = span.milestone;
        break;
      }
    }

    if (assignedLane === -1) {
      assignedLane = lanes.length;
      lanes.push({ endMs: span.endMs, hasMilestoneAtEnd: span.milestone });
    }
    laneByTaskId[span.task.id] = assignedLane;
  }

  return {
    laneByTaskId,
    laneCount: Math.max(1, lanes.length),
  };
}

export function computeScheduleLayout(options: ScheduleLayoutOptions): ScheduleLayoutResult {
  const zoom = options.zoom ?? 'day';
  const laneHeight = options.laneHeight ?? 28;
  const laneGap = options.laneGap ?? 6;
  const rowPadding = options.rowPadding ?? 8;
  const minBarWidth = options.minBarWidth ?? 6;
  const milestoneSize = options.milestoneSize ?? 14;
  const criticalTaskIds = options.criticalTaskIds;

  const range = options.range ?? computeTimeRange(options.tasks, zoom);
  const pxPerMs = getPxPerMs(zoom, options.pxPerUnit);
  const totalWidth = Math.max(0, (range.endMs - range.startMs) * pxPerMs);

  const tasksByResource = new Map<string, ScheduleTask[]>();
  for (const resource of options.resources) {
    tasksByResource.set(resource.id, []);
  }
  for (const task of options.tasks) {
    const bucket = tasksByResource.get(task.resourceId);
    if (bucket) bucket.push(task);
  }

  const rows: ScheduleRowLayout[] = [];
  const rowOffsets: number[] = [];
  const bars: ScheduleBarGeometry[] = [];
  const barByTaskId: Record<string, ScheduleBarGeometry> = {};

  let yCursor = 0;
  for (let rowIndex = 0; rowIndex < options.resources.length; rowIndex++) {
    const resource = options.resources[rowIndex];
    if (!resource) continue;

    const resourceTasks = tasksByResource.get(resource.id) ?? [];
    const { laneByTaskId, laneCount } = packResourceLanes(resourceTasks);
    const height = rowPadding * 2 + laneCount * laneHeight + Math.max(0, laneCount - 1) * laneGap;

    rowOffsets.push(yCursor);
    rows.push({
      resourceId: resource.id,
      index: rowIndex,
      y: yCursor,
      height,
      laneCount,
      taskIds: resourceTasks.map((t) => t.id),
    });

    for (const task of resourceTasks) {
      const span = normalizeTaskSpan(task);
      if (!span) continue;
      const laneIndex = laneByTaskId[task.id] ?? 0;
      const barY = yCursor + rowPadding + laneIndex * (laneHeight + laneGap);
      const rawX = timeToX(span.startMs, range.startMs, pxPerMs);
      const rawWidth = (span.endMs - span.startMs) * pxPerMs;
      const width = span.milestone ? milestoneSize : Math.max(minBarWidth, rawWidth);
      const x = span.milestone ? rawX - milestoneSize / 2 : rawX;
      const barHeight = span.milestone ? Math.min(laneHeight, milestoneSize) : laneHeight;
      const adjustedY = span.milestone ? barY + (laneHeight - barHeight) / 2 : barY;
      const progressRatio = Math.max(0, Math.min(100, task.progress ?? 0)) / 100;

      const bar: ScheduleBarGeometry = {
        taskId: task.id,
        resourceId: resource.id,
        laneIndex,
        startMs: span.startMs,
        endMs: span.endMs,
        x,
        y: adjustedY,
        width,
        height: barHeight,
        milestone: span.milestone,
        progressWidth: span.milestone ? 0 : width * progressRatio,
        critical: criticalTaskIds ? criticalTaskIds.has(task.id) : false,
      };
      bars.push(bar);
      barByTaskId[task.id] = bar;
    }

    yCursor += height;
  }

  return {
    range,
    totalWidth,
    totalHeight: yCursor,
    pxPerMs,
    rows,
    rowOffsets,
    bars,
    barByTaskId,
  };
}

export function getVisibleResourceRange(
  rowOffsets: readonly number[],
  rows: readonly ScheduleRowLayout[],
  scrollTop: number,
  viewportHeight: number,
  overscan = 2
): { startIndex: number; endIndex: number } {
  const count = Math.min(rowOffsets.length, rows.length);
  if (count === 0 || viewportHeight <= 0) {
    return { startIndex: 0, endIndex: -1 };
  }

  const viewTop = Math.max(0, scrollTop);
  const viewBottom = viewTop + viewportHeight;

  let lo = 0;
  let hi = count - 1;
  let firstVisible = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const row = rows[mid];
    const top = rowOffsets[mid];
    if (!row || top === undefined) break;
    if (top + row.height > viewTop) {
      firstVisible = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }

  lo = firstVisible;
  hi = count - 1;
  let lastVisible = firstVisible;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const top = rowOffsets[mid];
    if (top === undefined) break;
    if (top < viewBottom) {
      lastVisible = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const safeOverscan = Math.max(0, overscan);
  return {
    startIndex: Math.max(0, firstVisible - safeOverscan),
    endIndex: Math.min(count - 1, lastVisible + safeOverscan),
  };
}

export function detectResourceConflicts(tasks: readonly ScheduleTask[]): ScheduleConflict[] {
  const byResource = new Map<string, NormalizedTaskSpan[]>();
  for (const task of tasks) {
    const span = normalizeTaskSpan(task);
    if (!span || span.milestone || span.endMs <= span.startMs) continue;
    let list = byResource.get(task.resourceId);
    if (!list) {
      list = [];
      byResource.set(task.resourceId, list);
    }
    list.push(span);
  }

  const conflicts: ScheduleConflict[] = [];
  const resourceIds = Array.from(byResource.keys()).sort();

  for (const resourceId of resourceIds) {
    const spans = byResource.get(resourceId);
    if (!spans || spans.length < 2) continue;

    spans.sort((a, b) => {
      if (a.startMs !== b.startMs) return a.startMs - b.startMs;
      if (a.endMs !== b.endMs) return a.endMs - b.endMs;
      return a.task.id.localeCompare(b.task.id);
    });

    for (let i = 0; i < spans.length; i++) {
      const a = spans[i];
      if (!a) continue;
      for (let j = i + 1; j < spans.length; j++) {
        const b = spans[j];
        if (!b) continue;
        if (b.startMs >= a.endMs) break;
        const overlapStartMs = Math.max(a.startMs, b.startMs);
        const overlapEndMs = Math.min(a.endMs, b.endMs);
        if (overlapEndMs > overlapStartMs) {
          conflicts.push({
            resourceId,
            taskAId: a.task.id,
            taskBId: b.task.id,
            overlapStartMs,
            overlapEndMs,
            overlapMs: overlapEndMs - overlapStartMs,
          });
        }
      }
    }
  }

  return conflicts;
}
