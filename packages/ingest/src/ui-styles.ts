export const INGEST_STYLE_ID = 'pallattu-ingest-styles';

const INGEST_CSS = `
.pi-root {
  --pi-bg: var(--pd-surface, #ffffff);
  --pi-bg-subtle: var(--pd-surface-subtle, #f8fafc);
  --pi-border: var(--pd-border, #cbd5e1);
  --pi-text: var(--pd-text, #0f172a);
  --pi-text-muted: var(--pd-text-muted, #475569);
  --pi-accent: var(--pd-accent, #2563eb);
  --pi-accent-contrast: #ffffff;
  --pi-radius: var(--pd-radius, 8px);
  --pi-valid-bg: #dcfce7;
  --pi-valid-text: #166534;
  --pi-error-bg: #fee2e2;
  --pi-error-text: #991b1b;
  --pi-warn-bg: #fef3c7;
  --pi-warn-text: #92400e;
  box-sizing: border-box;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--pi-text);
  background: var(--pi-bg);
  border: 1px solid var(--pi-border);
  border-radius: var(--pi-radius);
  padding: 16px;
  display: grid;
  gap: 14px;
  font-size: 14px;
  line-height: 1.45;
}
[data-theme="dark"] .pi-root,
.pi-root[data-theme="dark"] {
  --pi-bg: var(--pd-surface, #0f172a);
  --pi-bg-subtle: var(--pd-surface-subtle, #1e293b);
  --pi-border: var(--pd-border, #334155);
  --pi-text: var(--pd-text, #f8fafc);
  --pi-text-muted: var(--pd-text-muted, #cbd5e1);
  --pi-accent: var(--pd-accent, #3b82f6);
  --pi-accent-contrast: #ffffff;
  --pi-valid-bg: #14532d;
  --pi-valid-text: #dcfce7;
  --pi-error-bg: #7f1d1d;
  --pi-error-text: #fee2e2;
  --pi-warn-bg: #78350f;
  --pi-warn-text: #fef3c7;
}
.pi-root *, .pi-root *::before, .pi-root *::after {
  box-sizing: border-box;
}
.pi-sr-only {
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
.pi-stepper {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  border-bottom: 1px solid var(--pi-border);
  padding-bottom: 10px;
}
.pi-step-pill {
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--pi-border);
  background: var(--pi-bg-subtle);
  color: var(--pi-text-muted);
  font-size: 12px;
  font-weight: 600;
}
.pi-step-pill[aria-current="step"] {
  background: var(--pi-accent);
  border-color: var(--pi-accent);
  color: var(--pi-accent-contrast);
}
.pi-step-pill[data-done="true"] {
  background: var(--pi-valid-bg);
  color: var(--pi-valid-text);
  border-color: transparent;
}
.pi-title {
  margin: 0 0 8px 0;
  font-size: 16px;
  font-weight: 600;
}
.pi-muted {
  color: var(--pi-text-muted);
  font-size: 13px;
}
.pi-dropzone {
  border: 2px dashed var(--pi-border);
  border-radius: var(--pi-radius);
  background: var(--pi-bg-subtle);
  padding: 20px;
  text-align: center;
  display: grid;
  gap: 10px;
  justify-items: center;
}
.pi-dropzone[data-dragover="true"] {
  border-color: var(--pi-accent);
}
.pi-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid var(--pi-border);
  background: var(--pi-bg-subtle);
  color: var(--pi-text);
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.pi-btn:hover:not(:disabled) {
  border-color: var(--pi-accent);
}
.pi-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.pi-btn-primary {
  background: var(--pi-accent);
  border-color: var(--pi-accent);
  color: var(--pi-accent-contrast);
}
.pi-btn:focus-visible,
.pi-input:focus-visible,
.pi-select:focus-visible,
.pi-textarea:focus-visible,
.pi-cell-input:focus-visible {
  outline: 2px solid var(--pi-accent);
  outline-offset: 2px;
}
.pi-input,
.pi-select,
.pi-textarea {
  font: inherit;
  color: var(--pi-text);
  background: var(--pi-bg);
  border: 1px solid var(--pi-border);
  border-radius: 6px;
  padding: 6px 8px;
  min-height: 34px;
}
.pi-textarea {
  width: 100%;
  min-height: 92px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}
.pi-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.pi-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.pi-paste-box {
  display: grid;
  gap: 6px;
  margin-top: 12px;
}
.pi-alert {
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
}
.pi-alert-error {
  background: var(--pi-error-bg);
  color: var(--pi-error-text);
}
.pi-alert-warn {
  background: var(--pi-warn-bg);
  color: var(--pi-warn-text);
}
.pi-table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--pi-border);
  border-radius: 6px;
}
.pi-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.pi-table th,
.pi-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--pi-border);
  text-align: start;
  vertical-align: top;
}
.pi-table th {
  background: var(--pi-bg-subtle);
  font-weight: 600;
  white-space: nowrap;
}
.pi-cell-input {
  width: 100%;
  min-width: 110px;
  min-height: 30px;
  padding: 4px 6px;
  border: 1px solid var(--pi-border);
  border-radius: 4px;
  background: var(--pi-bg);
  color: var(--pi-text);
  font: inherit;
}
.pi-cell-input[aria-invalid="true"] {
  border-color: var(--pi-error-text);
}
.pi-cell-error {
  margin-top: 3px;
  font-size: 11px;
  color: var(--pi-error-text);
  font-weight: 500;
}
.pi-chip {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: var(--pi-bg-subtle);
  color: var(--pi-text);
  border: 1px solid var(--pi-border);
}
.pi-chip-valid {
  background: var(--pi-valid-bg);
  color: var(--pi-valid-text);
  border-color: transparent;
}
.pi-chip-error {
  background: var(--pi-error-bg);
  color: var(--pi-error-text);
  border-color: transparent;
}
.pi-progress-track {
  width: 100%;
  height: 12px;
  border-radius: 999px;
  background: var(--pi-bg-subtle);
  border: 1px solid var(--pi-border);
  overflow: hidden;
}
.pi-progress-fill {
  height: 100%;
  background: var(--pi-accent);
  transition: width 150ms ease;
}
.pi-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding-top: 6px;
}
.pi-footer-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
`;

export function ensureIngestStyles(doc: Document | null | undefined): void {
  if (!doc || typeof doc.getElementById !== 'function') return;
  if (doc.getElementById(INGEST_STYLE_ID)) return;
  const styleEl = doc.createElement('style');
  styleEl.id = INGEST_STYLE_ID;
  styleEl.textContent = INGEST_CSS;
  (doc.head ?? doc.documentElement)?.appendChild(styleEl);
}
