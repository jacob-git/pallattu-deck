export const QUERY_STYLE_ID = 'pallattu-query-styles';

const QUERY_CSS = `
.pq-root {
  --pq-bg: var(--pd-surface, #ffffff);
  --pq-bg-subtle: var(--pd-surface-subtle, #f8fafc);
  --pq-group-bg: #f8fafc;
  --pq-group-nested: #f1f5f9;
  --pq-border: var(--pd-border, #cbd5e1);
  --pq-text: var(--pd-text, #0f172a);
  --pq-text-muted: var(--pd-text-muted, #475569);
  --pq-accent: var(--pd-accent, #1d4ed8);
  --pq-accent-contrast: #ffffff;
  --pq-danger: #b91c1c;
  --pq-chip-bg: #e2e8f0;
  --pq-chip-text: #0f172a;
  --pq-summary-bg: #f1f5f9;
  --pq-radius: var(--pd-radius, 8px);
  box-sizing: border-box;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--pq-text);
  background: var(--pq-bg);
  border: 1px solid var(--pq-border);
  border-radius: var(--pq-radius);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
  line-height: 1.4;
}
[data-theme="dark"] .pq-root,
.pq-root[data-theme="dark"] {
  --pq-bg: var(--pd-surface, #0f172a);
  --pq-bg-subtle: var(--pd-surface-subtle, #1e293b);
  --pq-group-bg: #1e293b;
  --pq-group-nested: #0f172a;
  --pq-border: var(--pd-border, #334155);
  --pq-text: var(--pd-text, #f8fafc);
  --pq-text-muted: var(--pd-text-muted, #cbd5e1);
  --pq-accent: var(--pd-accent, #2563eb);
  --pq-danger: #f87171;
  --pq-chip-bg: #334155;
  --pq-chip-text: #f8fafc;
  --pq-summary-bg: #1e293b;
}
.pq-root *, .pq-root *::before, .pq-root *::after {
  box-sizing: border-box;
}
.pq-sr-only {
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
.pq-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pq-toolbar-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.pq-btn {
  appearance: none;
  background: var(--pq-bg);
  color: var(--pq-text);
  border: 1px solid var(--pq-border);
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.pq-btn:hover:not(:disabled) {
  border-color: var(--pq-accent);
}
.pq-btn:focus-visible,
.pq-select:focus-visible,
.pq-input:focus-visible {
  outline: 2px solid var(--pq-accent);
  outline-offset: 2px;
}
.pq-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.pq-btn-primary {
  background: var(--pq-accent);
  color: var(--pq-accent-contrast);
  border-color: var(--pq-accent);
}
.pq-btn[aria-pressed="true"] {
  background: var(--pq-accent);
  color: var(--pq-accent-contrast);
  border-color: var(--pq-accent);
}
.pq-btn-danger {
  color: var(--pq-danger);
}
.pq-select,
.pq-input {
  background: var(--pq-bg);
  color: var(--pq-text);
  border: 1px solid var(--pq-border);
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 12px;
  min-height: 28px;
}
.pq-group {
  background: var(--pq-group-bg);
  border: 1px solid var(--pq-border);
  border-inline-start: 3px solid var(--pq-accent);
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pq-group .pq-group {
  background: var(--pq-group-nested);
}
.pq-group-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pq-group-children {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pq-rule {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  background: var(--pq-bg);
  border: 1px solid var(--pq-border);
  border-radius: 6px;
}
.pq-rule[data-dragging="true"] {
  opacity: 0.5;
}
.pq-drag-handle {
  cursor: grab;
  color: var(--pq-text-muted);
  padding: 0 4px;
  user-select: none;
}
.pq-empty {
  color: var(--pq-text-muted);
  font-size: 12px;
  padding: 8px;
}
.pq-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.pq-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--pq-chip-bg);
  color: var(--pq-chip-text);
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 500;
}
.pq-chip-remove {
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-weight: 700;
  padding: 0 2px;
}
.pq-summary {
  background: var(--pq-summary-bg);
  border: 1px solid var(--pq-border);
  border-radius: 6px;
  padding: 8px 10px;
  font-size: 12px;
  color: var(--pq-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  overflow-wrap: anywhere;
}
.pq-issues {
  color: var(--pq-danger);
  font-size: 12px;
}
`;

export function ensureQueryStyles(target?: Document | ShadowRoot): void {
  if (target) {
    if ('getElementById' in target && target.getElementById(QUERY_STYLE_ID)) return;
    const ownerDoc = target instanceof Document ? target : target.ownerDocument;
    if (!ownerDoc) return;
    const style = ownerDoc.createElement('style');
    style.id = QUERY_STYLE_ID;
    style.textContent = QUERY_CSS;
    if (target instanceof Document) {
      (target.head ?? target.documentElement).appendChild(style);
    } else {
      target.appendChild(style);
    }
    return;
  }

  if (typeof document === 'undefined') return;
  if (document.getElementById(QUERY_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = QUERY_STYLE_ID;
  style.textContent = QUERY_CSS;
  (document.head ?? document.documentElement).appendChild(style);
}
