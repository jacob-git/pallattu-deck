import {
  PallattuSchedule,
  registerPallattuScheduleElement,
  type PallattuScheduleElement,
  type ScheduleDependency,
  type ScheduleResource,
  type ScheduleTask,
} from '@pallattu/schedule';

let initialized = false;

const DEMO_RESOURCES: ScheduleResource[] = [
  { id: 'eng-platform', label: 'Platform Engineering', group: 'Core' },
  { id: 'eng-frontend', label: 'Frontend Studio', group: 'Product' },
  { id: 'qa-release', label: 'QA & Verification', group: 'Quality' },
  { id: 'ops-rollout', label: 'Release Ops', group: 'Operations' },
];

const DEMO_TASKS: ScheduleTask[] = [
  {
    id: 'spec',
    resourceId: 'eng-platform',
    title: 'API Schema Contract',
    start: '2026-03-02T00:00:00Z',
    end: '2026-03-04T00:00:00Z',
    progress: 100,
  },
  {
    id: 'audit',
    resourceId: 'eng-platform',
    title: 'Security & CSP Audit',
    start: '2026-03-03T00:00:00Z',
    end: '2026-03-05T00:00:00Z',
    progress: 50,
  },
  {
    id: 'ui-shell',
    resourceId: 'eng-frontend',
    title: 'Virtualized Grid & Timeline UI',
    start: '2026-03-04T00:00:00Z',
    end: '2026-03-07T00:00:00Z',
    progress: 65,
  },
  {
    id: 'e2e-suite',
    resourceId: 'qa-release',
    title: 'Playwright & WCAG 2.2 AA Suite',
    start: '2026-03-07T00:00:00Z',
    end: '2026-03-09T00:00:00Z',
    progress: 25,
  },
  {
    id: 'freeze-gate',
    resourceId: 'ops-rollout',
    title: 'Locked Change Freeze Gate',
    start: '2026-03-10T00:00:00Z',
    end: '2026-03-11T00:00:00Z',
    locked: true,
  },
  {
    id: 'ga-release',
    resourceId: 'ops-rollout',
    title: 'GA Launch Milestone',
    start: '2026-03-11T00:00:00Z',
    end: '2026-03-11T00:00:00Z',
    milestone: true,
  },
];

const DEMO_DEPS: ScheduleDependency[] = [
  { id: 'dep-1', fromTaskId: 'spec', toTaskId: 'ui-shell', type: 'FS' },
  { id: 'dep-2', fromTaskId: 'ui-shell', toTaskId: 'e2e-suite', type: 'FS' },
  { id: 'dep-3', fromTaskId: 'e2e-suite', toTaskId: 'freeze-gate', type: 'FS' },
  { id: 'dep-4', fromTaskId: 'freeze-gate', toTaskId: 'ga-release', type: 'FS' },
];

export function initStandaloneSchedule(): void {
  if (initialized) return;
  const host = document.getElementById('standalone-schedule-view');
  const wcHost = document.getElementById('standalone-schedule-wc');
  if (!host || !wcHost) return;
  initialized = true;

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
      <button type="button" class="demo-btn" id="btn-schedule-reset">Reset Sample Tasks</button>
      <span id="schedule-demo-status" style="font-size:12px;color:var(--text-muted);">Drag bars or handles, or use Alt+Arrow keys to shift tasks.</span>
    </div>
    <div id="schedule-view-mount" style="height:310px;"></div>
  `;

  const statusEl = document.getElementById('schedule-demo-status')!;
  const mountEl = document.getElementById('schedule-view-mount')!;
  const schedule = new PallattuSchedule(mountEl, {
    resources: DEMO_RESOURCES,
    tasks: DEMO_TASKS,
    dependencies: DEMO_DEPS,
    zoom: 'day',
    showCriticalPath: true,
    workingHours: { workDays: [1, 2, 3, 4, 5], holidays: ['2026-03-09'] },
    onTaskSelect: (task) => {
      if (task) statusEl.textContent = `Selected "${task.title}" (${task.locked ? 'locked' : 'editable'}).`;
    },
    onTaskChange: (ev) => {
      statusEl.textContent = `Action: ${ev.action} | Moved: ${ev.movedTaskIds.join(', ') || 'none'}${ev.skippedLockedTaskIds.length ? ` | Locked skipped: ${ev.skippedLockedTaskIds.join(', ')}` : ''}`;
    },
  });

  document.getElementById('btn-schedule-reset')?.addEventListener('click', () => {
    schedule.setTasks(DEMO_TASKS);
    statusEl.textContent = 'Reset schedule tasks to baseline.';
  });

  registerPallattuScheduleElement();
  wcHost.innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">
      <span id="schedule-wc-status" style="font-size:12px;color:var(--text-muted);">Listening for ps-task-select, ps-task-change, and ps-zoom-change events.</span>
    </div>
    <pallattu-schedule id="demo-pallattu-schedule-el" zoom="week" show-critical-path="true" style="height:260px;"></pallattu-schedule>
  `;

  const wcEl = document.getElementById('demo-pallattu-schedule-el') as PallattuScheduleElement | null;
  const wcStatus = document.getElementById('schedule-wc-status')!;
  if (wcEl) {
    wcEl.options = {
      resources: DEMO_RESOURCES.slice(0, 3),
      tasks: DEMO_TASKS.slice(0, 4),
      dependencies: DEMO_DEPS.slice(0, 2),
      zoom: 'week',
      showCriticalPath: true,
    };
    wcEl.addEventListener('ps-task-change', (e) => {
      const detail = (e as CustomEvent<{ action: string; movedTaskIds: string[] }>).detail;
      wcStatus.textContent = `ps-task-change: ${detail.action} (${detail.movedTaskIds.join(', ')})`;
    });
    wcEl.addEventListener('ps-zoom-change', (e) => {
      const detail = (e as CustomEvent<{ zoom: string }>).detail;
      wcStatus.textContent = `ps-zoom-change: ${detail.zoom}`;
    });
  }
}
