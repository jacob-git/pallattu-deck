# @pallattu/schedule

Zero-dependency TypeScript scheduling and Gantt layout engine with UTC-safe time scales, overlap-aware resource lane packing, conflict detection, critical-path calculation, dependency cascading, and orthogonal connector geometry.

## Install

```bash
npm install @pallattu/schedule
```

Runs in modern browsers, Node, Bun, and edge runtimes with `"dependencies": {}` and zero sibling `@pallattu/*` imports.

## Quick Start

```ts
import {
  cascadeTaskMove,
  computeCriticalPath,
  computeDependencyConnectors,
  computeScheduleLayout,
  detectResourceConflicts,
  generateTimeTicks,
  parseScheduleConfig,
  serializeScheduleConfig,
  type ScheduleConfig,
} from '@pallattu/schedule';

const config: ScheduleConfig = {
  schemaVersion: 1,
  zoom: 'day',
  resources: [
    { id: 'eng-1', label: 'Platform Team' },
    { id: 'eng-2', label: 'QA Team' },
  ],
  tasks: [
    {
      id: 't1',
      resourceId: 'eng-1',
      title: 'API Schema',
      start: '2026-03-02T00:00:00Z',
      end: '2026-03-05T00:00:00Z',
    },
    {
      id: 't2',
      resourceId: 'eng-2',
      title: 'Integration Suite',
      start: '2026-03-05T00:00:00Z',
      end: '2026-03-07T00:00:00Z',
    },
  ],
  dependencies: [
    { id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' },
  ],
};

// 1. Validate & compute critical path
const cpm = computeCriticalPath(config.tasks, config.dependencies ?? []);

// 2. Compute virtualizable row/lane/bar geometry & dependency connectors
const layout = computeScheduleLayout({
  resources: config.resources,
  tasks: config.tasks,
  zoom: config.zoom,
  criticalTaskIds: new Set(cpm.criticalTaskIds),
});
const ticks = generateTimeTicks(layout.range, 'day', layout.pxPerMs);
const connectors = computeDependencyConnectors(
  config.dependencies ?? [],
  layout.barByTaskId,
  new Set(cpm.criticalTaskIds)
);
const conflicts = detectResourceConflicts(config.tasks);

// 3. Cascade a schedule move to dependent tasks
const shifted = cascadeTaskMove(
  config.tasks,
  config.dependencies ?? [],
  't1',
  Date.UTC(2026, 2, 3),
  Date.UTC(2026, 2, 6)
);

// 4. Persist & restore JSON config
const json = serializeScheduleConfig(config);
const restored = parseScheduleConfig(json);
```

## Interactive Timeline View (`PallattuSchedule`, `SC2`)

Mount a virtualized interactive Gantt & resource timeline using shared `--pd-*` theme tokens:

```ts
import { PallattuSchedule } from '@pallattu/schedule';

const schedule = new PallattuSchedule('#schedule-host', {
  zoom: 'day',
  theme: 'light',
  showCriticalPath: true,
  resources: [
    { id: 'eng-1', label: 'Platform Team' },
    { id: 'eng-2', label: 'QA Team' },
  ],
  tasks: [
    { id: 't1', resourceId: 'eng-1', title: 'API Schema', start: '2026-03-02T00:00:00Z', end: '2026-03-05T00:00:00Z' },
    { id: 't2', resourceId: 'eng-2', title: 'Integration Suite', start: '2026-03-05T00:00:00Z', end: '2026-03-07T00:00:00Z' },
  ],
  dependencies: [{ id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' }],
  onTaskChange: (e) => console.log(e.action, e.movedTaskIds),
});
```

Keyboard controls: `Tab` / `ArrowUp` / `ArrowDown` navigate tasks, `Enter` / `Space` selects, `Alt+ArrowLeft` / `Alt+ArrowRight` moves the focused task, `Alt+Shift+ArrowLeft` / `Alt+Shift+ArrowRight` resizes its end time, `+` / `-` zooms, `Ctrl/Cmd+Z` undoes, `Ctrl/Cmd+Y` redoes, and `Escape` clears selection.

## Web Component & Framework Subpaths (`SC3`)

Register `<pallattu-schedule>` for declarative HTML usage (preserving edited tasks, zoom, and selection across DOM reconnection):

```html
<pallattu-schedule theme="light" zoom="day" show-critical-path="true" style="height: 320px">
  <script type="application/json">
    {
      "resources": [{ "id": "eng-1", "label": "Platform Team" }],
      "tasks": [{ "id": "t1", "resourceId": "eng-1", "title": "API Schema", "start": "2026-03-02T00:00:00Z", "end": "2026-03-05T00:00:00Z" }]
    }
  </script>
</pallattu-schedule>

<script type="module">
  import { registerPallattuScheduleElement } from '@pallattu/schedule';
  registerPallattuScheduleElement();
</script>
```

Thin SSR-safe framework subpath adapters are also available without adding core dependencies:
- React: `PallattuScheduleView` from `@pallattu/react/schedule`
- Vue 3: `PallattuScheduleView` from `@pallattu/vue/schedule`
- Angular: `PallattuScheduleComponent` (`<pallattu-schedule-view>`) from `@pallattu/angular/schedule`
- Svelte: `pallattuSchedule` action from `@pallattu/svelte/schedule`

## Key Exports (`SC1` - `SC3`)

- **Scale & Calendars (`scale.ts`)**: `ZOOM_PRESETS`, `toTimestampMs`, `formatUtcDateKey`, `computeTimeRange`, `getPxPerMs`, `timeToX`, `xToTime`, `snapTime`, `generateTimeTicks`, `computeNonWorkingRanges`.
- **Layout & Conflicts (`layout.ts`)**: `packResourceLanes`, `computeScheduleLayout`, `getVisibleResourceRange`, `detectResourceConflicts`.
- **Dependencies & CPM (`dependencies.ts`, `validate.ts`)**: `validateScheduleData`, `detectDependencyCycles`, `computeCriticalPath`, `cascadeTaskMove`, `computeDependencyConnectors`.
- **Serialization (`serialize.ts`)**: `SCHEDULE_SCHEMA_VERSION`, `ScheduleConfigError`, `cloneScheduleConfig`, `serializeScheduleConfig`, `parseScheduleConfig`.
- **Interactive View (`schedule.ts`, `ui-styles.ts`, `ui-types.ts`, `history.ts`)**: `PallattuSchedule`, `ScheduleHistoryStack`, `defaultScheduleMessages`, `ensureScheduleStyles`, `SCHEDULE_STYLE_ID`.
- **Web Component (`web-component.ts`)**: `PallattuScheduleElement`, `registerPallattuScheduleElement`, `PallattuScheduleElementAttributes`.

## Host Integration Boundary

`@pallattu/schedule` runs 100% client-side or in server-side Node runtimes with zero network calls. The host application owns persistence, authentication, and authorization for saved schedules.
