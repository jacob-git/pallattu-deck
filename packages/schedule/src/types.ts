export type ScheduleZoomLevel = 'hour' | 'day' | 'week' | 'month' | 'quarter';

export type ScheduleDependencyType = 'FS' | 'SS' | 'FF' | 'SF';

export type ScheduleTimeInput = number | string | Date;

export interface ScheduleResource {
  id: string;
  label: string;
  group?: string;
  capacity?: number;
  collapsed?: boolean;
  metadata?: Record<string, unknown>;
}

export interface ScheduleTask {
  id: string;
  resourceId: string;
  title: string;
  start: number | string;
  end: number | string;
  progress?: number;
  milestone?: boolean;
  color?: string;
  locked?: boolean;
  metadata?: Record<string, unknown>;
}

export interface ScheduleDependency {
  id: string;
  fromTaskId: string;
  toTaskId: string;
  type?: ScheduleDependencyType;
  lagMs?: number;
}

export interface ScheduleWorkingHours {
  workDays?: number[];
  startHour?: number;
  endHour?: number;
  holidays?: string[];
}

export interface ScheduleConfig {
  schemaVersion: 1;
  id?: string;
  title?: string;
  zoom?: ScheduleZoomLevel;
  resources: ScheduleResource[];
  tasks: ScheduleTask[];
  dependencies?: ScheduleDependency[];
  workingHours?: ScheduleWorkingHours;
  rowHeight?: number;
  laneHeight?: number;
  laneGap?: number;
  barPadding?: number;
}

export interface ScheduleValidationIssue {
  path: string;
  code: string;
  message: string;
}

export interface ScheduleValidationResult {
  valid: boolean;
  issues: ScheduleValidationIssue[];
}

export interface ScheduleTimeRange {
  startMs: number;
  endMs: number;
}

export interface ScheduleZoomPreset {
  level: ScheduleZoomLevel;
  unitMs: number;
  defaultPxPerUnit: number;
  snapMs: number;
}

export interface ScheduleTick {
  timeMs: number;
  endMs: number;
  x: number;
  width: number;
  label: string;
  tier: 'major' | 'minor';
}

export interface ScheduleNonWorkingRange {
  startMs: number;
  endMs: number;
  x: number;
  width: number;
  reason: 'weekend' | 'holiday' | 'off-hours';
}

export interface ScheduleBarGeometry {
  taskId: string;
  resourceId: string;
  laneIndex: number;
  startMs: number;
  endMs: number;
  x: number;
  y: number;
  width: number;
  height: number;
  milestone: boolean;
  progressWidth: number;
  critical: boolean;
}

export interface ScheduleRowLayout {
  resourceId: string;
  index: number;
  y: number;
  height: number;
  laneCount: number;
  taskIds: string[];
}

export interface ScheduleLayoutResult {
  range: ScheduleTimeRange;
  totalWidth: number;
  totalHeight: number;
  pxPerMs: number;
  rows: ScheduleRowLayout[];
  rowOffsets: number[];
  bars: ScheduleBarGeometry[];
  barByTaskId: Record<string, ScheduleBarGeometry>;
}

export interface ScheduleLayoutOptions {
  resources: readonly ScheduleResource[];
  tasks: readonly ScheduleTask[];
  zoom?: ScheduleZoomLevel;
  pxPerUnit?: number;
  range?: ScheduleTimeRange;
  laneHeight?: number;
  laneGap?: number;
  rowPadding?: number;
  minBarWidth?: number;
  milestoneSize?: number;
  criticalTaskIds?: ReadonlySet<string>;
}

export interface ScheduleConflict {
  resourceId: string;
  taskAId: string;
  taskBId: string;
  overlapStartMs: number;
  overlapEndMs: number;
  overlapMs: number;
}

export interface ScheduleCriticalTaskMetrics {
  taskId: string;
  durationMs: number;
  earlyStartMs: number;
  earlyFinishMs: number;
  lateStartMs: number;
  lateFinishMs: number;
  slackMs: number;
  critical: boolean;
}

export interface ScheduleCriticalPathResult {
  hasCycle: boolean;
  cycleTaskIds: string[];
  projectStartMs: number;
  projectEndMs: number;
  criticalTaskIds: string[];
  tasks: Record<string, ScheduleCriticalTaskMetrics>;
}

export interface ScheduleCascadeOptions {
  snapMs?: number;
  cascade?: boolean;
}

export interface ScheduleCascadeResult {
  tasks: ScheduleTask[];
  movedTaskIds: string[];
  skippedLockedTaskIds: string[];
  hasCycle: boolean;
}

export interface SchedulePoint {
  x: number;
  y: number;
}

export interface ScheduleConnectorGeometry {
  dependencyId: string;
  fromTaskId: string;
  toTaskId: string;
  type: ScheduleDependencyType;
  points: SchedulePoint[];
  critical: boolean;
}
