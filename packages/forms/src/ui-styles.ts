export const FORMS_STYLE_ID = 'pallattu-forms-styles';

const FORMS_CSS = `
.pfm-root {
  --pfm-bg: var(--pd-surface, #ffffff);
  --pfm-bg-subtle: var(--pd-surface-subtle, #f8fafc);
  --pfm-border: var(--pd-border, #cbd5e1);
  --pfm-text: var(--pd-text, #0f172a);
  --pfm-text-muted: var(--pd-text-muted, #475569);
  --pfm-accent: var(--pd-accent, #1d4ed8);
  --pfm-accent-contrast: #ffffff;
  --pfm-err-bg: #fef2f2;
  --pfm-err-border: #b91c1c;
  --pfm-err-text: #991b1b;
  --pfm-step-active-bg: #1d4ed8;
  --pfm-step-active-text: #ffffff;
  --pfm-radius: var(--pd-radius, 8px);
  box-sizing: border-box;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--pfm-text);
  background: var(--pfm-bg);
  border: 1px solid var(--pfm-border);
  border-radius: var(--pfm-radius);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 13px;
  line-height: 1.45;
}
[data-theme="dark"] .pfm-root,
.pfm-root[data-theme="dark"] {
  --pfm-bg: var(--pd-surface, #0f172a);
  --pfm-bg-subtle: var(--pd-surface-subtle, #1e293b);
  --pfm-border: var(--pd-border, #334155);
  --pfm-text: var(--pd-text, #f8fafc);
  --pfm-text-muted: var(--pd-text-muted, #cbd5e1);
  --pfm-accent: var(--pd-accent, #2563eb);
  --pfm-err-bg: #450a0a;
  --pfm-err-border: #f87171;
  --pfm-err-text: #fecaca;
  --pfm-step-active-bg: #2563eb;
  --pfm-step-active-text: #ffffff;
}
.pfm-root *, .pfm-root *::before, .pfm-root *::after {
  box-sizing: border-box;
}
.pfm-sr-only {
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
.pfm-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--pfm-text);
}
.pfm-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.pfm-step-pill {
  appearance: none;
  border: 1px solid var(--pfm-border);
  background: var(--pfm-bg-subtle);
  color: var(--pfm-text);
  border-radius: 999px;
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.pfm-step-pill[aria-current="step"] {
  background: var(--pfm-step-active-bg);
  color: var(--pfm-step-active-text);
  border-color: var(--pfm-step-active-bg);
}
.pfm-step-pill:focus-visible,
.pfm-btn:focus-visible,
.pfm-input:focus-visible,
.pfm-select:focus-visible,
.pfm-textarea:focus-visible,
.pfm-err-link:focus-visible {
  outline: 2px solid var(--pfm-accent);
  outline-offset: 2px;
}
.pfm-error-summary {
  background: var(--pfm-err-bg);
  border: 1px solid var(--pfm-err-border);
  color: var(--pfm-err-text);
  border-radius: 6px;
  padding: 10px 12px;
}
.pfm-error-summary h3 {
  margin: 0 0 6px;
  font-size: 13px;
  font-weight: 700;
}
.pfm-error-summary ul {
  margin: 0;
  padding-inline-start: 18px;
}
.pfm-err-link {
  appearance: none;
  background: none;
  border: 0;
  padding: 2px 0;
  color: var(--pfm-err-text);
  text-decoration: underline;
  font-size: 12px;
  cursor: pointer;
  text-align: start;
}
.pfm-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pfm-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pfm-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--pfm-text);
  display: flex;
  align-items: center;
  gap: 4px;
}
.pfm-required {
  color: var(--pfm-err-text);
}
.pfm-desc {
  font-size: 12px;
  color: var(--pfm-text-muted);
}
.pfm-input,
.pfm-select,
.pfm-textarea {
  background: var(--pfm-bg);
  color: var(--pfm-text);
  border: 1px solid var(--pfm-border);
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 13px;
  min-height: 32px;
}
.pfm-textarea {
  min-height: 72px;
  resize: vertical;
}
.pfm-input[aria-invalid="true"],
.pfm-select[aria-invalid="true"],
.pfm-textarea[aria-invalid="true"] {
  border-color: var(--pfm-err-border);
}
.pfm-field-error {
  font-size: 12px;
  color: var(--pfm-err-text);
  font-weight: 500;
}
.pfm-checkbox-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pfm-array {
  border: 1px solid var(--pfm-border);
  border-radius: 8px;
  background: var(--pfm-bg-subtle);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pfm-array-item {
  border: 1px solid var(--pfm-border);
  border-radius: 6px;
  background: var(--pfm-bg);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pfm-array-item-controls {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.pfm-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--pfm-border);
}
.pfm-btn-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pfm-btn {
  appearance: none;
  background: var(--pfm-bg);
  color: var(--pfm-text);
  border: 1px solid var(--pfm-border);
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  min-height: 32px;
}
.pfm-btn:hover:not(:disabled) {
  border-color: var(--pfm-accent);
}
.pfm-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.pfm-btn-primary {
  background: var(--pfm-accent);
  color: var(--pfm-accent-contrast);
  border-color: var(--pfm-accent);
}
`;

export function ensureFormStyles(target?: Document | ShadowRoot): void {
  if (target) {
    if ('getElementById' in target && target.getElementById(FORMS_STYLE_ID)) return;
    const ownerDoc = target instanceof Document ? target : target.ownerDocument;
    if (!ownerDoc) return;
    const style = ownerDoc.createElement('style');
    style.id = FORMS_STYLE_ID;
    style.textContent = FORMS_CSS;
    if (target instanceof Document) {
      (target.head ?? target.documentElement).appendChild(style);
    } else {
      target.appendChild(style);
    }
    return;
  }

  if (typeof document === 'undefined') return;
  if (document.getElementById(FORMS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = FORMS_STYLE_ID;
  style.textContent = FORMS_CSS;
  (document.head ?? document.documentElement).appendChild(style);
}
