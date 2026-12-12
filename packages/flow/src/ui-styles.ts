export const FLOW_STYLE_ID = 'pallattu-flow-styles';

const FLOW_CSS = `
.pf-root {
  --pf-bg: var(--pd-surface, #ffffff);
  --pf-bg-subtle: var(--pd-surface-subtle, #f8fafc);
  --pf-grid-dot: #cbd5e1;
  --pf-border: var(--pd-border, #cbd5e1);
  --pf-text: var(--pd-text, #0f172a);
  --pf-text-muted: var(--pd-text-muted, #475569);
  --pf-accent: var(--pd-accent, #1d4ed8);
  --pf-accent-contrast: #ffffff;
  --pf-node-bg: #ffffff;
  --pf-node-header: #f1f5f9;
  --pf-node-border: #94a3b8;
  --pf-node-selected: #1d4ed8;
  --pf-node-locked: #475569;
  --pf-group-bg: rgba(241, 245, 249, 0.72);
  --pf-group-border: #94a3b8;
  --pf-edge-stroke: #475569;
  --pf-edge-selected: #1d4ed8;
  --pf-edge-label-bg: #ffffff;
  --pf-port-bg: #ffffff;
  --pf-port-border: #334155;
  --pf-port-ok: #15803d;
  --pf-port-invalid: #b91c1c;
  --pf-guide: #1d4ed8;
  --pf-marquee-bg: rgba(29, 78, 216, 0.12);
  --pf-marquee-border: #1d4ed8;
  --pf-minimap-bg: rgba(248, 250, 252, 0.96);
  --pf-badge-bg: #e2e8f0;
  --pf-badge-text: #0f172a;
  --pf-radius: var(--pd-radius, 8px);
  box-sizing: border-box;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--pf-text);
  background: var(--pf-bg);
  border: 1px solid var(--pf-border);
  border-radius: var(--pf-radius);
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 320px;
  font-size: 13px;
  line-height: 1.4;
  overflow: hidden;
  position: relative;
}
[data-theme="dark"] .pf-root {
  --pf-bg: var(--pd-surface, #0f172a);
  --pf-bg-subtle: var(--pd-surface-subtle, #1e293b);
  --pf-grid-dot: #334155;
  --pf-border: var(--pd-border, #334155);
  --pf-text: var(--pd-text, #f8fafc);
  --pf-text-muted: var(--pd-text-muted, #cbd5e1);
  --pf-accent: var(--pd-accent, #2563eb);
  --pf-accent-contrast: #ffffff;
  --pf-node-bg: #1e293b;
  --pf-node-header: #0f172a;
  --pf-node-border: #64748b;
  --pf-node-selected: #60a5fa;
  --pf-node-locked: #94a3b8;
  --pf-group-bg: rgba(30, 41, 59, 0.65);
  --pf-group-border: #64748b;
  --pf-edge-stroke: #cbd5e1;
  --pf-edge-selected: #60a5fa;
  --pf-edge-label-bg: #0f172a;
  --pf-port-bg: #0f172a;
  --pf-port-border: #cbd5e1;
  --pf-port-ok: #4ade80;
  --pf-port-invalid: #f87171;
  --pf-guide: #60a5fa;
  --pf-marquee-bg: rgba(96, 165, 250, 0.16);
  --pf-marquee-border: #60a5fa;
  --pf-minimap-bg: rgba(15, 23, 42, 0.94);
  --pf-badge-bg: #334155;
  --pf-badge-text: #f8fafc;
}
.pf-root[data-theme="dark"] {
  --pf-bg: #0f172a;
  --pf-bg-subtle: #1e293b;
  --pf-grid-dot: #334155;
  --pf-border: #334155;
  --pf-text: #f8fafc;
  --pf-text-muted: #cbd5e1;
  --pf-accent: #2563eb;
  --pf-accent-contrast: #ffffff;
  --pf-node-bg: #1e293b;
  --pf-node-header: #0f172a;
  --pf-node-border: #64748b;
  --pf-node-selected: #60a5fa;
  --pf-node-locked: #94a3b8;
  --pf-group-bg: rgba(30, 41, 59, 0.65);
  --pf-group-border: #64748b;
  --pf-edge-stroke: #cbd5e1;
  --pf-edge-selected: #60a5fa;
  --pf-edge-label-bg: #0f172a;
  --pf-port-bg: #0f172a;
  --pf-port-border: #cbd5e1;
  --pf-port-ok: #4ade80;
  --pf-port-invalid: #f87171;
  --pf-guide: #60a5fa;
  --pf-marquee-bg: rgba(96, 165, 250, 0.16);
  --pf-marquee-border: #60a5fa;
  --pf-minimap-bg: rgba(15, 23, 42, 0.94);
  --pf-badge-bg: #334155;
  --pf-badge-text: #f8fafc;
}
.pf-root[data-fullscreen="true"] {
  position: fixed;
  inset: 16px;
  z-index: 9999;
  width: auto !important;
  height: auto !important;
  min-height: 0;
  box-shadow: 0 24px 64px rgba(15, 23, 42, 0.35), 0 0 0 100vmax rgba(15, 23, 42, 0.55);
}
.pf-root *, .pf-root *::before, .pf-root *::after {
  box-sizing: border-box;
}
.pf-sr-only {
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
.pf-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  background: var(--pf-bg-subtle);
  border-bottom: 1px solid var(--pf-border);
  z-index: 4;
}
.pf-toolbar-spacer {
  flex: 1 1 0;
  min-width: 0;
}
.pf-btn {
  appearance: none;
  background: var(--pf-bg);
  color: var(--pf-text);
  border: 1px solid var(--pf-border);
  border-radius: 6px;
  padding: 4px 7px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  min-height: 28px;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.pf-btn:hover:not(:disabled) {
  border-color: var(--pf-accent);
}
.pf-btn:focus-visible {
  outline: 2px solid var(--pf-accent);
  outline-offset: 2px;
}
.pf-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.pf-btn-icon {
  padding: 4px 6px;
  min-width: 28px;
  justify-content: center;
}
.pf-btn-icon[aria-pressed="true"] {
  border-color: var(--pf-accent);
  color: var(--pf-accent);
}
.pf-btn-icon svg {
  width: 14px;
  height: 14px;
  display: block;
}
.pf-zoom-label {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--pf-text-muted);
  min-width: 36px;
  text-align: center;
  white-space: nowrap;
}
.pf-viewport {
  flex: 1 1 auto;
  position: relative;
  overflow: hidden;
  background-color: var(--pf-bg);
  touch-action: none;
  user-select: none;
  outline: none;
}
.pf-viewport[data-pf-grid="true"] {
  background-image: radial-gradient(circle, var(--pf-grid-dot) 1px, transparent 1px);
}
.pf-viewport:focus-visible {
  box-shadow: inset 0 0 0 2px var(--pf-accent);
}
.pf-stage {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  width: 0;
  height: 0;
}
.pf-groups-layer {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
}
.pf-group {
  position: absolute;
  border: 1.5px dashed var(--pf-group-border);
  border-radius: 10px;
  background: var(--pf-group-bg);
  pointer-events: none;
}
.pf-group[data-lane="true"] {
  border-style: solid;
}
.pf-seq-box {
  fill: var(--pf-node-bg);
  stroke: var(--pf-node-border);
  stroke-width: 1.5px;
}
.pf-seq-lifeline {
  stroke: var(--pf-group-border);
  stroke-width: 1.5px;
  stroke-dasharray: 6 4;
}
.pf-seq-activation {
  fill: rgba(29, 78, 216, 0.16);
  stroke: var(--pf-accent);
  stroke-width: 1.4px;
}
.pf-root[data-theme="dark"] .pf-seq-activation,
[data-theme="dark"] .pf-root .pf-seq-activation {
  fill: rgba(96, 165, 250, 0.24);
  stroke: #60a5fa;
}
.pf-seq-frame {
  fill: var(--pf-group-bg);
  stroke: var(--pf-group-border);
  stroke-width: 1.25px;
}
.pf-seq-frame-tag {
  fill: var(--pf-node-header);
  stroke: var(--pf-group-border);
  stroke-width: 1px;
}
.pf-seq-frame-divider {
  stroke: var(--pf-group-border);
  stroke-width: 1px;
  stroke-dasharray: 5 4;
}
.pf-seq-note {
  fill: #fef9c3;
  stroke: #ca8a04;
  stroke-width: 1.25px;
}
.pf-root[data-theme="dark"] .pf-seq-note,
[data-theme="dark"] .pf-root .pf-seq-note {
  fill: #334155;
  stroke: #94a3b8;
}
.pf-seq-msg {
  fill: none;
  stroke: var(--pf-edge-stroke);
  stroke-width: 1.75px;
}
.pf-seq-text {
  fill: var(--pf-text);
  font-size: 12px;
  font-weight: 600;
}
.pf-seq-muted {
  fill: var(--pf-text-muted);
  font-size: 10.5px;
  font-weight: 600;
}
.pf-git-rail {
  stroke: var(--pf-border);
  stroke-width: 2px;
  stroke-dasharray: 4 4;
}
.pf-git-branch-box {
  fill: var(--pf-node-bg);
  stroke-width: 1.75px;
}
.pf-git-branch-text {
  fill: var(--pf-text);
  font-size: 11.5px;
  font-weight: 700;
}
.pf-git-edge {
  fill: none;
  stroke-width: 2.5px;
  stroke-linecap: round;
}
.pf-git-commit-dot {
  stroke: var(--pf-bg);
  stroke-width: 2.5px;
}
.pf-git-commit-reverse {
  fill: var(--pf-bg);
  stroke-width: 3px;
}
.pf-git-tag-box {
  fill: var(--pf-bg-subtle);
  stroke-width: 1.25px;
}
.pf-git-tag-text {
  fill: var(--pf-text);
  font-size: 10px;
  font-weight: 700;
}
.pf-git-commit-label {
  fill: var(--pf-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  font-weight: 600;
}
.pf-tl-title {
  fill: var(--pf-text);
  font-size: 16px;
  font-weight: 700;
}
.pf-tl-axis {
  stroke: var(--pf-border);
  stroke-width: 2.5px;
}
.pf-tl-arrow {
  fill: var(--pf-border);
}
.pf-tl-header {
  fill: var(--pf-bg-subtle);
  stroke-width: 1.75px;
}
.pf-tl-header-text {
  fill: var(--pf-text);
  font-size: 12.5px;
  font-weight: 700;
}
.pf-tl-stem {
  stroke-width: 1.5px;
  stroke-dasharray: 4 3;
}
.pf-tl-dot {
  stroke: var(--pf-bg);
  stroke-width: 2px;
}
.pf-tl-badge {
  fill: var(--pf-node-bg);
  stroke-width: 1.5px;
}
.pf-tl-period-text {
  fill: var(--pf-text);
  font-size: 11.5px;
  font-weight: 700;
}
.pf-tl-event-card {
  fill: var(--pf-node-bg);
  stroke: var(--pf-border);
  stroke-width: 1.25px;
}
.pf-tl-event-text {
  fill: var(--pf-text);
  font-size: 11.5px;
  font-weight: 600;
}
.pf-jr-title {
  fill: var(--pf-text);
  font-size: 16px;
  font-weight: 700;
}
.pf-jr-pill,
.pf-jr-header,
.pf-jr-card {
  fill: var(--pf-node-bg);
  stroke: var(--pf-border);
  stroke-width: 1.25px;
}
.pf-jr-header {
  stroke-width: 1.75px;
}
.pf-jr-pill-text,
.pf-jr-task-text,
.pf-jr-header-text {
  fill: var(--pf-text);
  font-size: 12px;
  font-weight: 600;
}
.pf-jr-header-text {
  font-weight: 700;
}
.pf-jr-score-text {
  fill: var(--pf-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
}
.pf-jr-track {
  fill: var(--pf-bg-subtle);
  stroke: var(--pf-border);
  stroke-width: 1.25px;
}
.pf-jr-midline,
.pf-jr-stem {
  stroke: var(--pf-border);
  stroke-width: 1px;
  stroke-dasharray: 5 4;
}
.pf-jr-curve {
  fill: none;
  stroke: #0284c7;
  stroke-width: 2.5px;
  stroke-linecap: round;
}
.pf-root[data-theme="dark"] .pf-jr-curve,
[data-theme="dark"] .pf-root .pf-jr-curve {
  stroke: #38bdf8;
}
.pf-jr-mood {
  fill: var(--pf-node-bg);
  stroke-width: 2px;
}
.pf-jr-mood[data-sentiment="positive"] {
  stroke: #16a34a;
}
.pf-jr-mood[data-sentiment="neutral"] {
  stroke: #d97706;
}
.pf-jr-mood[data-sentiment="negative"] {
  stroke: #dc2626;
}
.pf-jr-face-feature {
  fill: var(--pf-text);
}
.pf-jr-mouth {
  fill: none;
  stroke: var(--pf-text);
  stroke-width: 1.6px;
  stroke-linecap: round;
}
.pf-pkt-title {
  fill: var(--pf-text);
  font-size: 16px;
  font-weight: 700;
}
.pf-pkt-tick {
  stroke: var(--pf-border);
  stroke-width: 1px;
}
.pf-pkt-ruler-text {
  fill: var(--pf-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 10px;
  font-weight: 600;
}
.pf-pkt-box {
  fill: var(--pf-node-bg);
  stroke-width: 1.5px;
}
.pf-pkt-label {
  fill: var(--pf-text);
  font-size: 12px;
  font-weight: 600;
}
.pf-pkt-range {
  fill: var(--pf-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 9.5px;
}
.pf-quad-title {
  fill: var(--pf-text);
  font-size: 16px;
  font-weight: 700;
}
.pf-quad-q1 { fill: #eff6ff; }
.pf-quad-q2 { fill: #f0fdfa; }
.pf-quad-q3 { fill: #fffbeb; }
.pf-quad-q4 { fill: #f8fafc; }
.pf-root[data-theme="dark"] .pf-quad-q1,
[data-theme="dark"] .pf-root .pf-quad-q1 { fill: rgba(37, 99, 235, 0.14); }
.pf-root[data-theme="dark"] .pf-quad-q2,
[data-theme="dark"] .pf-root .pf-quad-q2 { fill: rgba(13, 148, 136, 0.14); }
.pf-root[data-theme="dark"] .pf-quad-q3,
[data-theme="dark"] .pf-root .pf-quad-q3 { fill: rgba(217, 119, 6, 0.12); }
.pf-root[data-theme="dark"] .pf-quad-q4,
[data-theme="dark"] .pf-root .pf-quad-q4 { fill: rgba(100, 116, 139, 0.16); }
.pf-quad-cell-label {
  fill: var(--pf-text-muted);
  font-size: 12px;
  font-weight: 700;
}
.pf-quad-frame {
  fill: none;
  stroke: var(--pf-border);
  stroke-width: 1.5px;
}
.pf-quad-crosshair {
  stroke: var(--pf-border);
  stroke-width: 1.25px;
  stroke-dasharray: 5 4;
}
.pf-quad-axis-label {
  fill: var(--pf-text-muted);
  font-size: 11.5px;
  font-weight: 600;
}
.pf-quad-dot {
  stroke: var(--pf-bg);
  stroke-width: 2px;
}
.pf-quad-point-label {
  fill: var(--pf-text);
  font-size: 11.5px;
  font-weight: 600;
}
.pf-group-label {
  position: absolute;
  top: 6px;
  inset-inline-start: 10px;
  font-size: 11px;
  font-weight: 600;
  color: var(--pf-text-muted);
  background: var(--pf-bg);
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--pf-border);
}
.pf-edges-svg {
  position: absolute;
  left: 0;
  top: 0;
  overflow: visible;
  pointer-events: none;
}
.pf-edge-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 14px;
  pointer-events: stroke;
  cursor: pointer;
}
.pf-edge-path {
  fill: none;
  stroke: var(--pf-edge-stroke);
  stroke-width: 2px;
  pointer-events: none;
}
.pf-edge-group[data-selected="true"] .pf-edge-path {
  stroke: var(--pf-edge-selected);
  stroke-width: 3px;
}
.pf-edge-group[data-stroke-width="thick"] .pf-edge-path {
  stroke-width: 3.5px;
}
.pf-edge-group[data-stroke-width="thick"][data-selected="true"] .pf-edge-path {
  stroke-width: 4.5px;
}
.pf-edge-group[data-animated="true"] .pf-edge-path {
  stroke-dasharray: 6 4;
  animation: pf-dash 1.2s linear infinite;
}
@keyframes pf-dash {
  to {
    stroke-dashoffset: -20;
  }
}
.pf-edge-label-bg {
  fill: var(--pf-edge-label-bg);
  stroke: var(--pf-border);
  stroke-width: 1px;
}
.pf-edge-label {
  fill: var(--pf-text);
  font-size: 11px;
  font-weight: 500;
  text-anchor: middle;
  dominant-baseline: central;
  pointer-events: none;
}
.pf-draft-edge {
  fill: none;
  stroke: var(--pf-accent);
  stroke-width: 2px;
  stroke-dasharray: 5 4;
  pointer-events: none;
}
.pf-draft-edge[data-valid="false"] {
  stroke: var(--pf-port-invalid);
}
.pf-guide-line {
  stroke: var(--pf-guide);
  stroke-width: 1.5px;
  stroke-dasharray: 4 3;
  pointer-events: none;
}
.pf-nodes-layer {
  position: absolute;
  left: 0;
  top: 0;
}
.pf-node {
  position: absolute;
  background: var(--pf-node-bg);
  color: var(--pf-text);
  border: 1.5px solid var(--pf-node-border);
  border-radius: 8px;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 8px 10px;
  cursor: grab;
  pointer-events: auto;
  outline: none;
}
.pf-node:active {
  cursor: grabbing;
}
.pf-node[data-locked="true"] {
  border-style: dashed;
  border-color: var(--pf-node-locked);
  cursor: default;
}
.pf-node[data-selected="true"] {
  border-color: var(--pf-node-selected);
  box-shadow: 0 0 0 2px var(--pf-node-selected);
}
.pf-node[data-has-color="true"] {
  border-color: var(--pf-node-accent);
  box-shadow: inset 3px 0 0 var(--pf-node-accent), 0 2px 6px rgba(15, 23, 42, 0.08);
}
.pf-node[data-has-color="true"][data-selected="true"] {
  border-color: var(--pf-node-selected);
  box-shadow: inset 3px 0 0 var(--pf-node-accent), 0 0 0 2px var(--pf-node-selected);
}
.pf-node[data-shape="rect"] {
  border-radius: 2px;
}
.pf-node[data-shape="stadium"] {
  border-radius: 999px;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 8px 18px;
}
.pf-node[data-shape="diamond"],
.pf-node[data-shape="hexagon"],
.pf-node[data-shape="cylinder"],
.pf-node[data-shape="circle"] {
  background: transparent;
  border-color: transparent;
  box-shadow: none;
  align-items: center;
  justify-content: center;
  text-align: center;
}
.pf-node[data-shape="diamond"][data-selected="true"],
.pf-node[data-shape="hexagon"][data-selected="true"],
.pf-node[data-shape="cylinder"][data-selected="true"],
.pf-node[data-shape="circle"][data-selected="true"] {
  border-color: transparent;
  box-shadow: none;
}
.pf-node-shape-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  z-index: 0;
}
.pf-shape-prim {
  fill: var(--pf-node-bg);
  stroke: var(--pf-node-accent, var(--pf-node-border));
  stroke-width: 1.75px;
}
.pf-shape-prim[data-role="cap"] {
  fill: var(--pf-node-header);
}
.pf-shape-prim[data-role="divider"] {
  fill: none;
}
.pf-node[data-locked="true"] .pf-shape-prim {
  stroke: var(--pf-node-locked);
  stroke-dasharray: 5 3;
}
.pf-node[data-bpmn="end_event"] .pf-shape-prim,
.pf-node[data-bpmn="error_end"] .pf-shape-prim {
  stroke-width: 3.5px;
}
.pf-bpmn-inner-ring {
  fill: none;
  stroke-width: 1.25px;
}
.pf-node[data-selected="true"] .pf-shape-prim {
  stroke: var(--pf-node-selected);
  stroke-width: 2.5px;
}
.pf-node-content {
  position: relative;
  z-index: 1;
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pf-node[data-shape="diamond"] .pf-node-content {
  padding: 4px 20px;
}
.pf-node[data-shape="cylinder"] .pf-node-content {
  padding-top: 10px;
}
.pf-node[data-shape="hexagon"] .pf-node-content,
.pf-node[data-shape="circle"] .pf-node-content,
.pf-node[data-shape="stadium"] .pf-node-content {
  align-items: center;
}
.pf-node[data-shape="entity"],
.pf-node[data-shape="class"] {
  padding: 0;
  justify-content: flex-start;
  overflow: visible;
}
.pf-entity-header,
.pf-class-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 10px;
  background: var(--pf-node-header);
  border-bottom: 1px solid var(--pf-border);
  border-radius: 7px 7px 0 0;
  min-height: 32px;
}
.pf-class-header {
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 2px;
}
.pf-class-stereotype {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--pf-text-muted);
  letter-spacing: 0.01em;
}
.pf-class-section {
  display: flex;
  flex-direction: column;
  padding: 4px 0;
  border-bottom: 1px solid var(--pf-border);
}
.pf-class-section:last-of-type {
  border-bottom: none;
}
.pf-class-member {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 2px 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  line-height: 1.4;
  min-height: 20px;
  color: var(--pf-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf-class-member[data-static="true"] .pf-class-member-name {
  text-decoration: underline;
}
.pf-class-vis {
  font-weight: 700;
  color: var(--pf-text-muted);
  min-width: 10px;
  text-align: center;
}
.pf-node-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.pf-node[data-shape="diamond"] .pf-node-title-row,
.pf-node[data-shape="hexagon"] .pf-node-title-row,
.pf-node[data-shape="circle"] .pf-node-title-row,
.pf-node[data-shape="stadium"] .pf-node-title-row,
.pf-node[data-shape="cylinder"] .pf-node-title-row {
  justify-content: center;
}
.pf-node-icon {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  color: var(--pf-node-accent, var(--pf-accent));
  display: block;
}
.pf-node-subtitle {
  font-size: 11px;
  color: var(--pf-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf-entity-fields {
  display: flex;
  flex-direction: column;
  padding: 4px 0;
}
.pf-entity-field-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 2px 10px;
  font-size: 11px;
  line-height: 1.45;
  min-height: 22px;
}
.pf-entity-field-left {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.pf-entity-key {
  font-size: 10px;
  font-weight: 700;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--pf-badge-bg);
  color: var(--pf-badge-text);
  letter-spacing: 0.02em;
}
.pf-entity-name {
  font-weight: 600;
  color: var(--pf-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf-entity-type {
  color: var(--pf-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 10.5px;
  white-space: nowrap;
}
.pf-node:focus-visible {
  outline: 2px solid var(--pf-accent);
  outline-offset: 2px;
}
.pf-node-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--pf-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf-node-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 4px;
}
.pf-node-type {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--pf-badge-bg);
  color: var(--pf-badge-text);
}
.pf-node-lock {
  font-size: 11px;
  color: var(--pf-text-muted);
}
.pf-port {
  position: absolute;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: var(--pf-port-bg);
  border: 2px solid var(--pf-port-border);
  cursor: crosshair;
  transform: translate(-50%, -50%);
  padding: 0;
  z-index: 3;
}
.pf-port:hover,
.pf-port:focus-visible {
  border-color: var(--pf-accent);
  transform: translate(-50%, -50%) scale(1.2);
  outline: none;
}
.pf-port[data-port-candidate="valid"] {
  border-color: var(--pf-port-ok);
  background: var(--pf-port-ok);
  transform: translate(-50%, -50%) scale(1.3);
}
.pf-port[data-port-candidate="invalid"] {
  border-color: var(--pf-port-invalid);
  opacity: 0.45;
}
.pf-port[data-port-pending="true"] {
  border-color: var(--pf-port-ok);
  box-shadow: 0 0 0 3px var(--pf-port-ok);
  transform: translate(-50%, -50%) scale(1.3);
}
.pf-marquee {
  position: absolute;
  background: var(--pf-marquee-bg);
  border: 1.5px solid var(--pf-marquee-border);
  pointer-events: none;
  z-index: 3;
}
.pf-minimap {
  position: absolute;
  bottom: 12px;
  inset-inline-end: 12px;
  width: 156px;
  height: 104px;
  background: var(--pf-minimap-bg);
  border: 1px solid var(--pf-border);
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.14);
  z-index: 4;
  overflow: hidden;
  cursor: pointer;
}
.pf-minimap svg {
  width: 100%;
  height: 100%;
  display: block;
}
.pf-minimap-node {
  fill: var(--pf-node-border);
  opacity: 0.75;
}
.pf-minimap-node[data-selected="true"] {
  fill: var(--pf-accent);
  opacity: 1;
}
.pf-minimap-viewport {
  fill: rgba(29, 78, 216, 0.12);
  stroke: var(--pf-accent);
  stroke-width: 1.5px;
}
`;

export function ensureFlowStyles(target?: Document | ShadowRoot): void {
  if (target) {
    if ('getElementById' in target && target.getElementById(FLOW_STYLE_ID)) return;
    const ownerDoc = target instanceof Document ? target : target.ownerDocument;
    if (!ownerDoc) return;
    const style = ownerDoc.createElement('style');
    style.id = FLOW_STYLE_ID;
    style.textContent = FLOW_CSS;
    if (target instanceof Document) {
      (target.head ?? target.documentElement).appendChild(style);
    } else {
      target.appendChild(style);
    }
    return;
  }

  if (typeof document === 'undefined') return;
  if (document.getElementById(FLOW_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = FLOW_STYLE_ID;
  style.textContent = FLOW_CSS;
  (document.head ?? document.documentElement).appendChild(style);
}
