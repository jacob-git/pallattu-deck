export const SCHEDULE_STYLE_ID = 'pallattu-schedule-styles';

const SCHEDULE_CSS = `
.ps-root {
  --ps-bg: var(--pd-surface, #ffffff);
  --ps-bg-subtle: var(--pd-surface-subtle, #f8fafc);
  --ps-border: var(--pd-border, #cbd5e1);
  --ps-text: var(--pd-text, #0f172a);
  --ps-text-muted: var(--pd-text-muted, #475569);
  --ps-accent: var(--pd-accent, #1d4ed8);
  --ps-accent-contrast: #ffffff;
  --ps-radius: var(--pd-radius, 8px);
  --ps-bar-bg: #1d4ed8;
  --ps-bar-progress: #1e3a8a;
  --ps-bar-critical: #b91c1c;
  --ps-bar-critical-progress: #7f1d1d;
  --ps-bar-locked: #334155;
  --ps-bar-text: #ffffff;
  --ps-conflict-ring: #d97706;
  --ps-nonworking: rgba(148, 163, 184, 0.16);
  --ps-holiday: rgba(217, 119, 6, 0.12);
  --ps-dep-stroke: #475569;
  --ps-dep-critical: #b91c1c;
  --ps-badge-warn-bg: #fef3c7;
  --ps-badge-warn-text: #92400e;
  --ps-badge-ok-bg: #dcfce7;
  --ps-badge-ok-text: #166534;
  box-sizing: border-box;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--ps-text);
  background: var(--ps-bg);
  border: 1px solid var(--ps-border);
  border-radius: var(--ps-radius);
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 240px;
  font-size: 13px;
  line-height: 1.4;
  overflow: hidden;
  position: relative;
}
[data-theme="dark"] .ps-root,
.ps-root[data-theme="dark"] {
  --ps-bg: var(--pd-surface, #0f172a);
  --ps-bg-subtle: var(--pd-surface-subtle, #1e293b);
  --ps-border: var(--pd-border, #334155);
  --ps-text: var(--pd-text, #f8fafc);
  --ps-text-muted: var(--pd-text-muted, #cbd5e1);
  --ps-accent: var(--pd-accent, #2563eb);
  --ps-bar-bg: #1d4ed8;
  --ps-bar-progress: #1e3a8a;
  --ps-bar-critical: #b91c1c;
  --ps-bar-critical-progress: #7f1d1d;
  --ps-bar-locked: #475569;
  --ps-nonworking: rgba(148, 163, 184, 0.12);
  --ps-holiday: rgba(245, 158, 11, 0.14);
  --ps-dep-stroke: #94a3b8;
  --ps-dep-critical: #f87171;
  --ps-badge-warn-bg: #78350f;
  --ps-badge-warn-text: #fef3c7;
  --ps-badge-ok-bg: #14532d;
  --ps-badge-ok-text: #dcfce7;
}
.ps-root *, .ps-root *::before, .ps-root *::after {
  box-sizing: border-box;
}
.ps-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}
.ps-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: var(--ps-bg-subtle);
  border-bottom: 1px solid var(--ps-border);
  flex: 0 0 auto;
}
.ps-toolbar-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.ps-btn {
  appearance: none;
  border: 1px solid var(--ps-border);
  background: var(--ps-bg);
  color: var(--ps-text);
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  line-height: 1.25;
}
.ps-btn:hover:not(:disabled) {
  border-color: var(--ps-accent);
}
.ps-btn:focus-visible,
.ps-bar:focus-visible,
.ps-milestone:focus-visible {
  outline: 2px solid var(--ps-accent);
  outline-offset: 2px;
}
.ps-btn[aria-pressed="true"] {
  background: var(--ps-accent);
  border-color: var(--ps-accent);
  color: var(--ps-accent-contrast);
}
.ps-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.ps-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: var(--ps-badge-ok-bg);
  color: var(--ps-badge-ok-text);
}
.ps-badge[data-has-conflicts="true"] {
  background: var(--ps-badge-warn-bg);
  color: var(--ps-badge-warn-text);
}
.ps-viewport {
  position: relative;
  flex: 1 1 auto;
  overflow: auto;
  display: flex;
  flex-direction: column;
  background: var(--ps-bg);
}
.ps-header-row {
  position: sticky;
  top: 0;
  z-index: 6;
  display: flex;
  flex: 0 0 auto;
  background: var(--ps-bg-subtle);
  border-bottom: 1px solid var(--ps-border);
  min-width: max-content;
}
.ps-sidebar-header {
  position: sticky;
  inset-inline-start: 0;
  z-index: 7;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  padding: 0 12px;
  font-weight: 700;
  color: var(--ps-text);
  background: var(--ps-bg-subtle);
  border-inline-end: 1px solid var(--ps-border);
}
.ps-time-axis {
  position: relative;
  flex: 0 0 auto;
  height: 46px;
  direction: ltr;
  text-align: left;
}
.ps-tick {
  position: absolute;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 6px;
  border-left: 1px solid var(--ps-border);
  font-size: 11px;
  color: var(--ps-text);
}
.ps-tick-major {
  top: 0;
  height: 22px;
  font-weight: 700;
  border-bottom: 1px solid var(--ps-border);
}
.ps-tick-minor {
  top: 22px;
  height: 24px;
  color: var(--ps-text-muted);
}
.ps-body-row {
  position: relative;
  display: flex;
  flex: 0 0 auto;
  min-width: max-content;
}
.ps-sidebar-body {
  position: sticky;
  inset-inline-start: 0;
  z-index: 4;
  flex: 0 0 auto;
  background: var(--ps-bg);
  border-inline-end: 1px solid var(--ps-border);
}
.ps-resource-row {
  position: absolute;
  inset-inline: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 4px 12px;
  border-bottom: 1px solid var(--ps-border);
  background: var(--ps-bg);
  color: var(--ps-text);
}
.ps-resource-label {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ps-resource-group {
  font-size: 11px;
  color: var(--ps-text-muted);
}
.ps-canvas {
  position: relative;
  flex: 0 0 auto;
  direction: ltr;
  text-align: left;
}
.ps-nonworking {
  position: absolute;
  top: 0;
  bottom: 0;
  background: var(--ps-nonworking);
  pointer-events: none;
}
.ps-nonworking[data-reason="holiday"] {
  background: var(--ps-holiday);
}
.ps-grid-row {
  position: absolute;
  left: 0;
  right: 0;
  border-bottom: 1px solid var(--ps-border);
  pointer-events: none;
}
.ps-deps-svg {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
  z-index: 2;
}
.ps-dep-line {
  fill: none;
  stroke: var(--ps-dep-stroke);
  stroke-width: 1.5;
}
.ps-dep-line[data-critical="true"] {
  stroke: var(--ps-dep-critical);
  stroke-width: 2;
}
.ps-bar {
  position: absolute;
  z-index: 3;
  border-radius: 5px;
  background: var(--ps-bar-bg);
  color: var(--ps-bar-text);
  display: flex;
  align-items: center;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: grab;
  user-select: none;
  touch-action: none;
  overflow: hidden;
}
.ps-bar[data-ps-dragging="true"] {
  cursor: grabbing;
  opacity: 0.92;
  z-index: 5;
}
.ps-bar[data-ps-critical="true"] {
  background: var(--ps-bar-critical);
}
.ps-bar[data-ps-locked="true"] {
  background: var(--ps-bar-locked);
  cursor: default;
}
.ps-bar[data-ps-conflict="true"] {
  outline: 2px solid var(--ps-conflict-ring);
  outline-offset: 1px;
}
.ps-bar[aria-pressed="true"],
.ps-milestone[aria-pressed="true"] {
  box-shadow: 0 0 0 2px var(--ps-bg), 0 0 0 4px var(--ps-accent);
}
.ps-bar-progress {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  background: var(--ps-bar-progress);
  pointer-events: none;
}
.ps-bar[data-ps-critical="true"] .ps-bar-progress {
  background: var(--ps-bar-critical-progress);
}
.ps-bar-label {
  position: relative;
  z-index: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
}
.ps-bar-handle {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 7px;
  cursor: ew-resize;
  z-index: 2;
}
.ps-bar-handle-start { left: 0; }
.ps-bar-handle-end { right: 0; }
.ps-milestone {
  position: absolute;
  z-index: 3;
  background: var(--ps-bar-bg);
  transform: rotate(45deg);
  border-radius: 2px;
  cursor: grab;
  touch-action: none;
}
.ps-milestone[data-ps-critical="true"] {
  background: var(--ps-bar-critical);
}
.ps-milestone[data-ps-locked="true"] {
  background: var(--ps-bar-locked);
  cursor: default;
}
`;

export function ensureScheduleStyles(target?: Document | ShadowRoot): void {
  if (target) {
    if ('getElementById' in target && target.getElementById(SCHEDULE_STYLE_ID)) return;
    const ownerDoc = target instanceof Document ? target : target.ownerDocument;
    if (!ownerDoc) return;
    const style = ownerDoc.createElement('style');
    style.id = SCHEDULE_STYLE_ID;
    style.textContent = SCHEDULE_CSS;
    if (target instanceof Document) {
      (target.head ?? target.documentElement).appendChild(style);
    } else {
      target.appendChild(style);
    }
    return;
  }

  if (typeof document === 'undefined') return;
  if (document.getElementById(SCHEDULE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SCHEDULE_STYLE_ID;
  style.textContent = SCHEDULE_CSS;
  (document.head ?? document.documentElement).appendChild(style);
}
