import type { DocPage } from './docs-types.js';

export const SCHEDULE_API_PAGES: DocPage[] = [
  {
    id: 'schedule-api',
    title: 'Schedule API (@pallattu/schedule)',
    category: 'API Reference',
    summary:
      'Zero-dependency Gantt chart and resource timeline scheduler with critical-path math, lane packing, conflict detection, dependency cascading, PallattuSchedule UI, and <pallattu-schedule>.',
    keywords: [
      'schedule',
      'gantt',
      'timeline',
      'resource',
      'PallattuSchedule',
      'pallattu-schedule',
      'computeCriticalPath',
      'cascadeTaskMove',
      'computeScheduleLayout',
    ],
    sections: [
      {
        id: 'schedule-quickstart',
        heading: 'Quick Start (Interactive Timeline or Pure Engine)',
        paragraphs: [
          'Install @pallattu/schedule standalone with zero runtime dependencies and zero sibling @pallattu/* imports. Use PallattuSchedule for a virtualized interactive timeline, or compose the pure scheduling functions directly in Node or browser workers.',
        ],
        codeTabs: [
          {
            label: 'Interactive View',
            language: 'ts',
            content: `import { PallattuSchedule } from '@pallattu/schedule';

const schedule = new PallattuSchedule(document.getElementById('schedule-host')!, {
  zoom: 'day',
  showCriticalPath: true,
  resources: [
    { id: 'eng-1', label: 'Platform Team', group: 'Engineering' },
    { id: 'eng-2', label: 'QA Team', group: 'Quality' },
  ],
  tasks: [
    { id: 't1', resourceId: 'eng-1', title: 'API Schema', start: '2026-03-02T00:00:00Z', end: '2026-03-05T00:00:00Z', progress: 60 },
    { id: 't2', resourceId: 'eng-2', title: 'Integration Suite', start: '2026-03-05T00:00:00Z', end: '2026-03-07T00:00:00Z' },
  ],
  dependencies: [{ id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' }],
  onTaskChange: (ev) => console.log(ev.action, ev.movedTaskIds),
});`,
          },
          {
            label: 'Pure Engine',
            language: 'ts',
            content: `import {
  cascadeTaskMove,
  computeCriticalPath,
  computeScheduleLayout,
  detectResourceConflicts,
  parseScheduleConfig,
  serializeScheduleConfig,
} from '@pallattu/schedule';

const cpm = computeCriticalPath(tasks, dependencies);
const layout = computeScheduleLayout({
  resources,
  tasks,
  zoom: 'day',
  criticalTaskIds: new Set(cpm.criticalTaskIds),
});
const conflicts = detectResourceConflicts(tasks);
const shifted = cascadeTaskMove(tasks, dependencies, 't1', Date.UTC(2026, 2, 3), Date.UTC(2026, 2, 6));
const json = serializeScheduleConfig({ schemaVersion: 1, resources, tasks, dependencies });
const restored = parseScheduleConfig(json);`,
          },
        ],
      },
      {
        id: 'schedule-exports',
        heading: 'Package Guarantees & Key Exports',
        paragraphs: [
          'All time math runs in deterministic UTC milliseconds without eval(), external dependencies, or DOM assumptions on module import.',
        ],
        apiRows: [
          { name: 'PallattuSchedule', type: 'Class', description: 'Virtualized DOM/SVG resource timeline with pointer drag/resize, keyboard editing, undo/redo, i18n/RTL, and light/dark --pd-* theming.' },
          { name: 'PallattuScheduleElement', type: 'CustomElement', description: 'SSR-safe <pallattu-schedule> Web Component with JSON config slots, live attributes, reconnect snapshot restore, and ps-* events.' },
          { name: 'computeScheduleLayout()', type: 'Function', description: 'Computes deterministic overlap-aware lane packing, cumulative row offsets, and bar/milestone geometries.' },
          { name: 'computeCriticalPath()', type: 'Function', description: 'Topological CPM forward/backward pass supporting FS, SS, FF, SF dependencies, lagMs, and cycle detection.' },
          { name: 'cascadeTaskMove()', type: 'Function', description: 'Moves or resizes a task and propagates dependency constraints downstream while respecting locked tasks.' },
          { name: 'detectResourceConflicts()', type: 'Function', description: 'Detects strict overlapping non-milestone tasks assigned to the same resource.' },
          { name: 'serializeScheduleConfig() / parseScheduleConfig()', type: 'Functions', description: 'Schema-validated JSON persistence with prototype-pollution protection.' },
        ],
      },
    ],
  },
  {
    id: 'schedule-scale-layout-api',
    title: 'Time Scales, Calendars & Lane Layout',
    category: 'API Reference',
    summary:
      'UTC time-scale presets (hour, day, week, month, quarter), non-working weekends/holidays/off-hours bands, lane packing, and O(log N) row virtualization.',
    keywords: [
      'ZOOM_PRESETS',
      'generateTimeTicks',
      'computeNonWorkingRanges',
      'packResourceLanes',
      'computeScheduleLayout',
      'getVisibleResourceRange',
      'detectResourceConflicts',
    ],
    sections: [
      {
        id: 'scale-presets',
        heading: 'Scale & Calendar Functions',
        apiRows: [
          { name: 'ZOOM_PRESETS', type: 'Record<ScheduleZoomLevel, ScheduleZoomPreset>', description: 'Default unit durations, pixel densities, and snap intervals for hour, day, week, month, and quarter.' },
          { name: 'generateTimeTicks()', type: 'Function', description: 'Produces clipped UTC-aligned major and minor axis ticks for the visible ScheduleTimeRange.' },
          { name: 'computeNonWorkingRanges()', type: 'Function', description: 'Coalesces weekends, UTC YYYY-MM-DD holidays, and off-hours bands (in hour zoom) into shaded spans.' },
          { name: 'packResourceLanes()', type: 'Function', description: 'Deterministically assigns non-overlapping lane indices per resource, stacking coincident milestones cleanly.' },
          { name: 'getVisibleResourceRange()', type: 'Function', description: 'Binary searches cumulative rowOffsets to return only visible rows plus overscan.' },
        ],
      },
    ],
  },
  {
    id: 'schedule-dependencies-api',
    title: 'Validation, Critical Path & Cascading',
    category: 'API Reference',
    summary:
      'Schedule integrity validation, dependency cycle detection, CPM forward/backward pass, downstream cascade propagation, and orthogonal elbow connector geometry.',
    keywords: [
      'validateScheduleData',
      'detectDependencyCycles',
      'computeCriticalPath',
      'cascadeTaskMove',
      'computeDependencyConnectors',
      'serializeScheduleConfig',
    ],
    sections: [
      {
        id: 'cpm-cascade',
        heading: 'Dependency & CPM Functions',
        apiRows: [
          { name: 'validateScheduleData()', type: 'Function', description: 'Validates resource/task/dependency IDs, timestamps, progress bounds, self-loops, workingHours, and cycles.' },
          { name: 'detectDependencyCycles()', type: 'Function', description: 'Returns deterministic cycle chains across task dependencies.' },
          { name: 'computeCriticalPath()', type: 'Function', description: 'Calculates early/late start/finish, slackMs, and criticalTaskIds across FS, SS, FF, and SF links.' },
          { name: 'cascadeTaskMove()', type: 'Function', description: 'Shifts/resizes a task with optional snapMs and propagates constraints to unlocked successors.' },
          { name: 'computeDependencyConnectors()', type: 'Function', description: 'Generates orthogonal elbow points (including wrap-around detours) for SVG connector lines.' },
        ],
      },
    ],
  },
  {
    id: 'schedule-ui-wc-api',
    title: 'PallattuSchedule UI & <pallattu-schedule>',
    category: 'API Reference',
    summary:
      'Interactive timeline options, keyboard editing shortcuts, history stack, localization, and the <pallattu-schedule> Web Component.',
    keywords: [
      'PallattuSchedule',
      'PallattuScheduleOptions',
      'PallattuScheduleElement',
      'registerPallattuScheduleElement',
      'ScheduleHistoryStack',
      'defaultScheduleMessages',
    ],
    sections: [
      {
        id: 'schedule-ui-options',
        heading: 'Controller & Custom Element API',
        apiRows: [
          { name: 'new PallattuSchedule(container, options)', type: 'Constructor', description: 'Mounts the virtualized timeline with pointer drag/resize, zoom presets, critical path, and undo/redo.' },
          { name: 'setZoom() / zoomIn() / zoomOut()', type: 'Methods', description: 'Switches between hour, day, week, month, and quarter presets while emitting onZoomChange.' },
          { name: 'undo() / redo() / moveTask()', type: 'Methods', description: 'Applies or reverts task snapshots programmatically while firing onTaskChange.' },
          { name: 'registerPallattuScheduleElement()', type: 'Function', description: 'Registers <pallattu-schedule> safely; preserves edited tasks, zoom, and selection across DOM reconnection.' },
          { name: 'ps-task-select / ps-task-change / ps-zoom-change', type: 'CustomEvents', description: 'Bubbling composed events emitted by <pallattu-schedule> on user interaction.' },
        ],
      },
    ],
  },
];
