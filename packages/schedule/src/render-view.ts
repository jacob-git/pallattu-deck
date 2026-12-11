import { getVisibleResourceRange } from './layout.js';
import { formatUtcDateKey } from './scale.js';
import type {
  ScheduleConnectorGeometry,
  ScheduleLayoutResult,
  ScheduleNonWorkingRange,
  ScheduleResource,
  ScheduleTask,
  ScheduleTick,
  ScheduleZoomLevel,
} from './types.js';
import type { ScheduleMessages } from './ui-types.js';

const ZOOM_LEVELS: readonly ScheduleZoomLevel[] = ['hour', 'day', 'week', 'month', 'quarter'];
const SVG_NS = 'http://www.w3.org/2000/svg';

export function formatScheduleMessage(
  template: string,
  vars: Record<string, string | number>
): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}

export interface ToolbarRenderState {
  zoom: ScheduleZoomLevel;
  showCriticalPath: boolean;
  showConflicts: boolean;
  editable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  conflictCount: number;
  messages: ScheduleMessages;
}

export function renderScheduleToolbar(toolbarEl: HTMLElement, state: ToolbarRenderState): void {
  toolbarEl.innerHTML = '';
  const doc = toolbarEl.ownerDocument;
  const zoomGroup = doc.createElement('div');
  zoomGroup.className = 'ps-toolbar-group';

  for (const level of ZOOM_LEVELS) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'ps-btn';
    btn.setAttribute('data-ps-zoom', level);
    btn.setAttribute('data-ps-focus-key', `zoom:${level}`);
    btn.setAttribute('aria-pressed', state.zoom === level ? 'true' : 'false');
    btn.textContent = state.messages[level];
    zoomGroup.appendChild(btn);
  }

  for (const action of ['zoom-out', 'zoom-in'] as const) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'ps-btn';
    btn.setAttribute('data-ps-action', action);
    btn.setAttribute('data-ps-focus-key', `action:${action}`);
    btn.textContent = action === 'zoom-in' ? '+' : '-';
    btn.setAttribute('aria-label', action === 'zoom-in' ? state.messages.zoomIn : state.messages.zoomOut);
    zoomGroup.appendChild(btn);
  }

  const actionsGroup = doc.createElement('div');
  actionsGroup.className = 'ps-toolbar-group';

  const critBtn = doc.createElement('button');
  critBtn.type = 'button';
  critBtn.className = 'ps-btn';
  critBtn.setAttribute('data-ps-action', 'toggle-critical');
  critBtn.setAttribute('data-ps-focus-key', 'action:toggle-critical');
  critBtn.setAttribute('aria-pressed', state.showCriticalPath ? 'true' : 'false');
  critBtn.textContent = state.messages.criticalPath;
  actionsGroup.appendChild(critBtn);

  if (state.editable) {
    for (const [action, label, enabled] of [
      ['undo', state.messages.undo, state.canUndo],
      ['redo', state.messages.redo, state.canRedo],
    ] as const) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'ps-btn';
      btn.setAttribute('data-ps-action', action);
      btn.setAttribute('data-ps-focus-key', `action:${action}`);
      btn.disabled = !enabled;
      btn.textContent = label;
      actionsGroup.appendChild(btn);
    }
  }

  if (state.showConflicts) {
    const badge = doc.createElement('span');
    badge.className = 'ps-badge';
    badge.setAttribute('data-ps-role', 'conflicts-badge');
    badge.setAttribute('data-has-conflicts', state.conflictCount > 0 ? 'true' : 'false');
    badge.textContent =
      state.conflictCount > 0
        ? formatScheduleMessage(state.messages.conflictsLabel, { count: state.conflictCount })
        : state.messages.noConflicts;
    actionsGroup.appendChild(badge);
  }

  toolbarEl.append(zoomGroup, actionsGroup);
}

export function renderTimeAxis(
  axisEl: HTMLElement,
  ticks: { major: ScheduleTick[]; minor: ScheduleTick[] },
  totalWidth: number
): void {
  axisEl.innerHTML = '';
  axisEl.style.width = `${totalWidth}px`;
  const doc = axisEl.ownerDocument;
  const frag = doc.createDocumentFragment();

  for (const tick of ticks.major) {
    const el = doc.createElement('div');
    el.className = 'ps-tick ps-tick-major';
    el.style.left = `${tick.x}px`;
    el.style.width = `${tick.width}px`;
    el.textContent = tick.label;
    frag.appendChild(el);
  }
  for (const tick of ticks.minor) {
    const el = doc.createElement('div');
    el.className = 'ps-tick ps-tick-minor';
    el.style.left = `${tick.x}px`;
    el.style.width = `${tick.width}px`;
    el.textContent = tick.label;
    frag.appendChild(el);
  }
  axisEl.appendChild(frag);
}

export interface TimelineRenderParams {
  sidebarEl: HTMLElement;
  canvasEl: HTMLElement;
  layout: ScheduleLayoutResult;
  resourcesById: ReadonlyMap<string, ScheduleResource>;
  tasksById: ReadonlyMap<string, ScheduleTask>;
  nonWorking: readonly ScheduleNonWorkingRange[];
  connectors: readonly ScheduleConnectorGeometry[];
  conflictTaskIds: ReadonlySet<string>;
  selectedTaskId: string | null;
  editable: boolean;
  showCriticalPath: boolean;
  showDependencies: boolean;
  scrollTop: number;
  viewportHeight: number;
  messages: ScheduleMessages;
}

function buildConnectorSvg(
  doc: Document,
  width: number,
  height: number,
  connectors: readonly ScheduleConnectorGeometry[],
  showCritical: boolean
): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'ps-deps-svg');
  svg.setAttribute('width', String(Math.ceil(width)));
  svg.setAttribute('height', String(Math.ceil(height)));
  svg.setAttribute('aria-hidden', 'true');

  const defs = doc.createElementNS(SVG_NS, 'defs');
  for (const [id, color] of [
    ['ps-arrow', 'var(--ps-dep-stroke, #475569)'],
    ['ps-arrow-critical', 'var(--ps-dep-critical, #b91c1c)'],
  ] as const) {
    const marker = doc.createElementNS(SVG_NS, 'marker');
    marker.setAttribute('id', id);
    marker.setAttribute('markerWidth', '7');
    marker.setAttribute('markerHeight', '7');
    marker.setAttribute('refX', '6');
    marker.setAttribute('refY', '3.5');
    marker.setAttribute('orient', 'auto');
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M0,0 L7,3.5 L0,7 Z');
    path.setAttribute('fill', color);
    marker.appendChild(path);
    defs.appendChild(marker);
  }
  svg.appendChild(defs);

  for (const conn of connectors) {
    const poly = doc.createElementNS(SVG_NS, 'polyline');
    const isCrit = showCritical && conn.critical;
    poly.setAttribute('class', 'ps-dep-line');
    poly.setAttribute('data-ps-dep-id', conn.dependencyId);
    poly.setAttribute('data-critical', isCrit ? 'true' : 'false');
    poly.setAttribute('points', conn.points.map((p) => `${p.x},${p.y}`).join(' '));
    poly.setAttribute('marker-end', isCrit ? 'url(#ps-arrow-critical)' : 'url(#ps-arrow)');
    svg.appendChild(poly);
  }

  return svg;
}

export function renderVirtualizedBody(params: TimelineRenderParams): void {
  const { sidebarEl, canvasEl, layout, resourcesById, tasksById } = params;
  const doc = canvasEl.ownerDocument;
  const totalHeight = Math.max(layout.totalHeight, 120);

  sidebarEl.innerHTML = '';
  sidebarEl.style.height = `${totalHeight}px`;
  canvasEl.innerHTML = '';
  canvasEl.style.width = `${layout.totalWidth}px`;
  canvasEl.style.height = `${totalHeight}px`;

  const visible = getVisibleResourceRange(
    layout.rowOffsets,
    layout.rows,
    params.scrollTop,
    Math.max(120, params.viewportHeight),
    3
  );

  const sidebarFrag = doc.createDocumentFragment();
  const canvasFrag = doc.createDocumentFragment();

  for (const band of params.nonWorking) {
    const bandEl = doc.createElement('div');
    bandEl.className = 'ps-nonworking';
    bandEl.setAttribute('data-reason', band.reason);
    bandEl.style.left = `${band.x}px`;
    bandEl.style.width = `${band.width}px`;
    canvasFrag.appendChild(bandEl);
  }

  const visibleTaskIds = new Set<string>();
  for (let i = visible.startIndex; i <= visible.endIndex; i++) {
    const row = layout.rows[i];
    if (!row) continue;
    const resource = resourcesById.get(row.resourceId);

    const sideRow = doc.createElement('div');
    sideRow.className = 'ps-resource-row';
    sideRow.setAttribute('data-ps-resource-id', row.resourceId);
    sideRow.style.top = `${row.y}px`;
    sideRow.style.height = `${row.height}px`;

    const labelEl = doc.createElement('div');
    labelEl.className = 'ps-resource-label';
    labelEl.textContent = resource?.label ?? row.resourceId;
    sideRow.appendChild(labelEl);
    if (resource?.group) {
      const grpEl = doc.createElement('div');
      grpEl.className = 'ps-resource-group';
      grpEl.textContent = resource.group;
      sideRow.appendChild(grpEl);
    }
    sidebarFrag.appendChild(sideRow);

    const gridRow = doc.createElement('div');
    gridRow.className = 'ps-grid-row';
    gridRow.style.top = `${row.y}px`;
    gridRow.style.height = `${row.height}px`;
    canvasFrag.appendChild(gridRow);

    for (const taskId of row.taskIds) visibleTaskIds.add(taskId);
  }

  if (params.showDependencies && params.connectors.length > 0) {
    const visibleConnectors = params.connectors.filter(
      (c) => visibleTaskIds.has(c.fromTaskId) || visibleTaskIds.has(c.toTaskId)
    );
    if (visibleConnectors.length > 0) {
      canvasFrag.appendChild(
        buildConnectorSvg(doc, layout.totalWidth, totalHeight, visibleConnectors, params.showCriticalPath)
      );
    }
  }

  for (const taskId of visibleTaskIds) {
    const bar = layout.barByTaskId[taskId];
    const task = tasksById.get(taskId);
    if (!bar || !task) continue;
    const resourceLabel = resourcesById.get(bar.resourceId)?.label ?? bar.resourceId;
    const isSelected = params.selectedTaskId === task.id;
    const isCritical = params.showCriticalPath && bar.critical;
    const hasConflict = params.conflictTaskIds.has(task.id);

    const barEl = doc.createElement('div');
    barEl.className = bar.milestone ? 'ps-milestone' : 'ps-bar';
    barEl.style.left = `${bar.x}px`;
    barEl.style.top = `${bar.y}px`;
    barEl.style.width = `${bar.width}px`;
    barEl.style.height = `${bar.height}px`;
    if (task.color) barEl.style.background = task.color;

    barEl.setAttribute('data-ps-task-id', task.id);
    barEl.setAttribute('data-ps-focus-key', `task:${task.id}`);
    barEl.setAttribute('role', 'button');
    barEl.setAttribute('tabindex', '0');
    barEl.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    barEl.setAttribute('data-ps-critical', isCritical ? 'true' : 'false');
    barEl.setAttribute('data-ps-conflict', hasConflict ? 'true' : 'false');
    barEl.setAttribute('data-ps-locked', task.locked ? 'true' : 'false');

    const dateDesc = bar.milestone
      ? formatUtcDateKey(bar.startMs)
      : `${formatUtcDateKey(bar.startMs)} to ${formatUtcDateKey(bar.endMs)}`;
    const flags = [isCritical ? 'critical' : '', hasConflict ? 'conflict' : '', task.locked ? 'locked' : '']
      .filter(Boolean)
      .join(', ');
    barEl.setAttribute('aria-label', `${task.title}, ${resourceLabel}, ${dateDesc}${flags ? `, ${flags}` : ''}`);

    if (!bar.milestone) {
      if (bar.progressWidth > 0) {
        const progEl = doc.createElement('div');
        progEl.className = 'ps-bar-progress';
        progEl.style.width = `${bar.progressWidth}px`;
        barEl.appendChild(progEl);
      }

      const textEl = doc.createElement('span');
      textEl.className = 'ps-bar-label';
      textEl.textContent = task.title;
      barEl.appendChild(textEl);

      if (params.editable && !task.locked) {
        const startHandle = doc.createElement('span');
        startHandle.className = 'ps-bar-handle ps-bar-handle-start';
        startHandle.setAttribute('data-ps-handle', 'start');
        startHandle.setAttribute('aria-label', formatScheduleMessage(params.messages.resizeStart, { title: task.title }));

        const endHandle = doc.createElement('span');
        endHandle.className = 'ps-bar-handle ps-bar-handle-end';
        endHandle.setAttribute('data-ps-handle', 'end');
        endHandle.setAttribute('aria-label', formatScheduleMessage(params.messages.resizeEnd, { title: task.title }));

        barEl.append(startHandle, endHandle);
      }
    }

    canvasFrag.appendChild(barEl);
  }

  sidebarEl.appendChild(sidebarFrag);
  canvasEl.appendChild(canvasFrag);
}
