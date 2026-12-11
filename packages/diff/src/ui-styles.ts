export const DIFF_STYLE_ID = 'pallattu-diff-styles';

const DIFF_CSS = `
.pdiff-root {
  --pdiff-bg: var(--pd-surface, #ffffff);
  --pdiff-bg-subtle: var(--pd-surface-subtle, #f8fafc);
  --pdiff-border: var(--pd-border, #cbd5e1);
  --pdiff-text: var(--pd-text, #0f172a);
  --pdiff-text-muted: var(--pd-text-muted, #475569);
  --pdiff-accent: var(--pd-accent, #1d4ed8);
  --pdiff-accent-contrast: #ffffff;
  --pdiff-add-bg: #dcfce7;
  --pdiff-add-text: #14532d;
  --pdiff-rem-bg: #fee2e2;
  --pdiff-rem-text: #7f1d1d;
  --pdiff-mod-bg: #fef3c7;
  --pdiff-mod-text: #78350f;
  --pdiff-pend-bg: #e2e8f0;
  --pdiff-pend-text: #0f172a;
  --pdiff-radius: var(--pd-radius, 8px);
  box-sizing: border-box;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--pdiff-text);
  background: var(--pdiff-bg);
  border: 1px solid var(--pdiff-border);
  border-radius: var(--pdiff-radius);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  font-size: 13px;
  line-height: 1.45;
  outline: none;
}
[data-theme="dark"] .pdiff-root,
.pdiff-root[data-theme="dark"] {
  --pdiff-bg: var(--pd-surface, #0f172a);
  --pdiff-bg-subtle: var(--pd-surface-subtle, #1e293b);
  --pdiff-border: var(--pd-border, #334155);
  --pdiff-text: var(--pd-text, #f8fafc);
  --pdiff-text-muted: var(--pd-text-muted, #cbd5e1);
  --pdiff-accent: var(--pd-accent, #2563eb);
  --pdiff-add-bg: #14532d;
  --pdiff-add-text: #dcfce7;
  --pdiff-rem-bg: #7f1d1d;
  --pdiff-rem-text: #fee2e2;
  --pdiff-mod-bg: #78350f;
  --pdiff-mod-text: #fef3c7;
  --pdiff-pend-bg: #334155;
  --pdiff-pend-text: #f8fafc;
}
.pdiff-root *, .pdiff-root *::before, .pdiff-root *::after {
  box-sizing: border-box;
}
.pdiff-sr-only {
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
.pdiff-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: var(--pdiff-bg-subtle);
  border-bottom: 1px solid var(--pdiff-border);
}
.pdiff-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.pdiff-btn {
  appearance: none;
  background: var(--pdiff-bg);
  color: var(--pdiff-text);
  border: 1px solid var(--pdiff-border);
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  min-height: 28px;
}
.pdiff-btn:hover:not(:disabled) {
  border-color: var(--pdiff-accent);
}
.pdiff-btn:focus-visible {
  outline: 2px solid var(--pdiff-accent);
  outline-offset: 2px;
}
.pdiff-btn[aria-pressed="true"] {
  background: var(--pdiff-accent);
  color: var(--pdiff-accent-contrast);
  border-color: var(--pdiff-accent);
}
.pdiff-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.pdiff-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--pdiff-border);
  background: var(--pdiff-bg);
}
.pdiff-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.pdiff-pill-add { background: var(--pdiff-add-bg); color: var(--pdiff-add-text); }
.pdiff-pill-rem { background: var(--pdiff-rem-bg); color: var(--pdiff-rem-text); }
.pdiff-pill-mod { background: var(--pdiff-mod-bg); color: var(--pdiff-mod-text); }
.pdiff-pill-pend { background: var(--pdiff-pend-bg); color: var(--pdiff-pend-text); }
.pdiff-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
}
.pdiff-item {
  border: 1px solid var(--pdiff-border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--pdiff-bg);
}
.pdiff-item[data-focused="true"] {
  border-color: var(--pdiff-accent);
  box-shadow: 0 0 0 2px var(--pdiff-accent);
}
.pdiff-item-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  background: var(--pdiff-bg-subtle);
  border-bottom: 1px solid var(--pdiff-border);
}
.pdiff-item-title {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  font-weight: 600;
  color: var(--pdiff-text);
}
.pdiff-split {
  display: grid;
  grid-template-columns: 1fr 1fr;
}
.pdiff-pane {
  padding: 8px 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  overflow-x: auto;
}
.pdiff-pane + .pdiff-pane {
  border-inline-start: 1px solid var(--pdiff-border);
}
.pdiff-line {
  display: flex;
  gap: 8px;
  padding: 2px 6px;
  border-radius: 4px;
  white-space: pre-wrap;
  word-break: break-word;
}
.pdiff-line-added {
  background: var(--pdiff-add-bg);
  color: var(--pdiff-add-text);
}
.pdiff-line-removed {
  background: var(--pdiff-rem-bg);
  color: var(--pdiff-rem-text);
}
.pdiff-line-modified {
  background: var(--pdiff-mod-bg);
  color: var(--pdiff-mod-text);
}
.pdiff-linenum {
  opacity: 0.75;
  min-width: 24px;
  user-select: none;
}
.pdiff-empty {
  color: var(--pdiff-text-muted);
  padding: 12px;
  text-align: center;
}
`;

export function ensureDiffStyles(target?: Document | ShadowRoot): void {
  if (target) {
    if ('getElementById' in target && target.getElementById(DIFF_STYLE_ID)) return;
    const ownerDoc = target instanceof Document ? target : target.ownerDocument;
    if (!ownerDoc) return;
    const style = ownerDoc.createElement('style');
    style.id = DIFF_STYLE_ID;
    style.textContent = DIFF_CSS;
    if (target instanceof Document) {
      (target.head ?? target.documentElement).appendChild(style);
    } else {
      target.appendChild(style);
    }
    return;
  }

  if (typeof document === 'undefined') return;
  if (document.getElementById(DIFF_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = DIFF_STYLE_ID;
  style.textContent = DIFF_CSS;
  (document.head ?? document.documentElement).appendChild(style);
}
