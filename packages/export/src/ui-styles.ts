let stylesInjected = false;

export const EXPORT_UI_CSS = `
.pe-ui-root {
  font-family: inherit;
  color: var(--pd-text, #0f172a);
  background: var(--pd-surface, #ffffff);
  border: 1px solid var(--pd-border, #cbd5e1);
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-sizing: border-box;
}
.pe-ui-root *, .pe-ui-root *::before, .pe-ui-root *::after {
  box-sizing: border-box;
}
.pe-ui-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pe-ui-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--pd-text, #0f172a);
}
.pe-ui-doc-title {
  font-size: 12px;
  color: var(--pd-text-muted, #475569);
}
.pe-ui-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}
.pe-ui-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--pd-text-muted, #475569);
}
.pe-ui-field select {
  width: 100%;
  min-height: 34px;
  padding: 6px 8px;
  font: inherit;
  font-size: 13px;
  color: var(--pd-text, #0f172a);
  background: var(--pd-surface-subtle, #f8fafc);
  border: 1px solid var(--pd-border, #cbd5e1);
  border-radius: 6px;
}
.pe-ui-toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
}
.pe-ui-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--pd-text, #0f172a);
  cursor: pointer;
}
.pe-ui-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.pe-ui-btn {
  min-height: 34px;
  padding: 6px 14px;
  border-radius: 6px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid var(--pd-border, #cbd5e1);
  background: var(--pd-surface-subtle, #f8fafc);
  color: var(--pd-text, #0f172a);
}
.pe-ui-btn-primary {
  background: var(--pd-accent, #2563eb);
  border-color: var(--pd-accent, #2563eb);
  color: #ffffff;
}
.pe-ui-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.pe-ui-root :is(button, select, input):focus-visible {
  outline: 2px solid var(--pd-accent, #2563eb);
  outline-offset: 2px;
}
.pe-ui-status {
  font-size: 12px;
  color: var(--pd-text-muted, #475569);
  min-height: 18px;
}
.pe-ui-alert {
  font-size: 12px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid #dc2626;
  background: rgba(220, 38, 38, 0.08);
  color: var(--pd-text, #0f172a);
}
`;

export function ensureExportStyles(): void {
  if (stylesInjected || typeof document === 'undefined' || !document.head) return;
  if (document.getElementById('pallattu-export-ui-styles')) {
    stylesInjected = true;
    return;
  }
  const style = document.createElement('style');
  style.id = 'pallattu-export-ui-styles';
  style.textContent = EXPORT_UI_CSS;
  document.head.appendChild(style);
  stylesInjected = true;
}
