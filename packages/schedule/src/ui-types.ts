import type {
  ScheduleDependency,
  ScheduleResource,
  ScheduleTask,
  ScheduleWorkingHours,
  ScheduleZoomLevel,
} from './types.js';

export type ScheduleTheme = 'light' | 'dark';

export type ScheduleDirection = 'ltr' | 'rtl';

export type ScheduleTaskChangeAction =
  | 'move'
  | 'resize-start'
  | 'resize-end'
  | 'keyboard'
  | 'undo'
  | 'redo'
  | 'api';

export interface ScheduleTaskChangeEvent {
  taskId: string | null;
  tasks: ScheduleTask[];
  movedTaskIds: string[];
  skippedLockedTaskIds: string[];
  action: ScheduleTaskChangeAction;
}

export interface ScheduleMessages {
  toolbarLabel: string;
  resourcesHeading: string;
  timelineRegion: string;
  hour: string;
  day: string;
  week: string;
  month: string;
  quarter: string;
  zoomIn: string;
  zoomOut: string;
  criticalPath: string;
  undo: string;
  redo: string;
  conflictsLabel: string;
  noConflicts: string;
  resizeStart: string;
  resizeEnd: string;
  movedTask: string;
  resizedTask: string;
  lockedTask: string;
  zoomChanged: string;
  undone: string;
  redone: string;
  selectedTask: string;
}

export const defaultScheduleMessages: ScheduleMessages = {
  toolbarLabel: 'Schedule controls',
  resourcesHeading: 'Resources',
  timelineRegion: 'Schedule timeline',
  hour: 'Hour',
  day: 'Day',
  week: 'Week',
  month: 'Month',
  quarter: 'Quarter',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  criticalPath: 'Critical path',
  undo: 'Undo',
  redo: 'Redo',
  conflictsLabel: '{count} conflicts',
  noConflicts: 'No conflicts',
  resizeStart: 'Resize start of {title}',
  resizeEnd: 'Resize end of {title}',
  movedTask: 'Moved {title}',
  resizedTask: 'Resized {title}',
  lockedTask: '{title} is locked',
  zoomChanged: 'Zoom changed to {zoom}',
  undone: 'Undid schedule change',
  redone: 'Redid schedule change',
  selectedTask: 'Selected {title}',
};

export interface PallattuScheduleOptions {
  resources: ScheduleResource[];
  tasks: ScheduleTask[];
  dependencies?: ScheduleDependency[];
  workingHours?: ScheduleWorkingHours;
  zoom?: ScheduleZoomLevel;
  pxPerUnit?: number;
  theme?: ScheduleTheme;
  dir?: ScheduleDirection;
  editable?: boolean;
  cascadeDependencies?: boolean;
  showCriticalPath?: boolean;
  showConflicts?: boolean;
  showDependencies?: boolean;
  showToolbar?: boolean;
  sidebarWidth?: number;
  laneHeight?: number;
  laneGap?: number;
  rowPadding?: number;
  messages?: Partial<ScheduleMessages>;
  onTaskSelect?: (task: ScheduleTask | null) => void;
  onTaskChange?: (event: ScheduleTaskChangeEvent) => void;
  onZoomChange?: (zoom: ScheduleZoomLevel) => void;
}
