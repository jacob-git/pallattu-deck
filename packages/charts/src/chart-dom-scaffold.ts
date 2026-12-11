import { isFullViewport } from './exploration.js';
import type { ChartOptions, ChartViewport } from './types.js';

export interface ChartDomScaffold {
  rootEl: HTMLElement;
  canvasEl: HTMLElement;
  navigatorEl: HTMLElement;
  legendEl: HTMLElement;
  tooltipEl: HTMLElement;
  resetZoomBtn: HTMLButtonElement;
  clearSelectionBtn: HTMLButtonElement;
  selectionLiveEl: HTMLElement;
  downsampleBadgeEl: HTMLElement;
}

export interface ChartDomCallbacks {
  getOptions: () => ChartOptions;
  getViewport: () => ChartViewport;
  hasPointSelection: () => boolean;
  onShowMarkTooltip: (bounds: DOMRect, label: string) => void;
  onHideTooltip: () => void;
  onClearSelection: () => void;
  onZoomIn: (factor: number) => void;
  onZoomOut: (factor: number) => void;
  onPan: (deltaFraction: number) => void;
  onResetZoom: () => void;
}

function createChartOverlayButton(
  text: string,
  dataAttr: string,
  ariaLabel: string,
  onClick: () => void
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = text;
  btn.setAttribute(dataAttr, 'true');
  btn.setAttribute('aria-label', ariaLabel);
  btn.style.position = 'absolute';
  btn.style.top = '6px';
  btn.style.right = '8px';
  btn.style.zIndex = '25';
  btn.style.display = 'none';
  btn.style.padding = '2px 8px';
  btn.style.fontSize = '11px';
  btn.style.fontWeight = '600';
  btn.style.borderRadius = '4px';
  btn.style.border = '1px solid var(--pd-border, #cbd5e1)';
  btn.style.background = 'var(--pd-surface, #ffffff)';
  btn.style.color = 'var(--pd-text, #0f172a)';
  btn.style.cursor = 'pointer';
  btn.addEventListener('click', onClick);
  return btn;
}

/** Creates the standalone chart DOM hierarchy, keyboard handlers, and accessibility overlays. */
export function createChartDomScaffold(callbacks: ChartDomCallbacks): ChartDomScaffold {
  const rootEl = document.createElement('div');
  rootEl.className = 'pc-chart-root';
  rootEl.style.position = 'relative';
  rootEl.style.width = '100%';
  rootEl.style.height = '100%';
  rootEl.style.display = 'flex';
  rootEl.style.flexDirection = 'column';
  rootEl.style.minHeight = '0';
  rootEl.style.fontFamily = 'var(--pd-font-family, inherit)';
  rootEl.style.color = 'var(--pd-text, #0f172a)';

  const canvasEl = document.createElement('div');
  canvasEl.className = 'pc-chart-canvas';
  canvasEl.style.flex = '1';
  canvasEl.style.minHeight = '0';
  canvasEl.style.position = 'relative';

  const navigatorEl = document.createElement('div');
  navigatorEl.className = 'pc-chart-navigator-slot';
  navigatorEl.style.display = 'none';
  navigatorEl.style.flexShrink = '0';

  const legendEl = document.createElement('div');
  legendEl.className = 'pc-chart-legend';
  legendEl.style.display = 'flex';
  legendEl.style.flexWrap = 'wrap';
  legendEl.style.justifyContent = 'center';
  legendEl.style.gap = '12px';
  legendEl.style.paddingTop = '6px';
  legendEl.style.fontSize = '12px';

  const tooltipEl = document.createElement('div');
  tooltipEl.className = 'pc-chart-tooltip';
  tooltipEl.style.position = 'absolute';
  tooltipEl.style.pointerEvents = 'none';
  tooltipEl.style.display = 'none';
  tooltipEl.style.zIndex = '30';
  tooltipEl.style.padding = '6px 10px';
  tooltipEl.style.borderRadius = '6px';
  tooltipEl.style.background = 'rgba(15, 23, 42, 0.92)';
  tooltipEl.style.color = '#f8fafc';
  tooltipEl.style.fontSize = '12px';
  tooltipEl.style.lineHeight = '1.4';
  tooltipEl.style.maxWidth = 'calc(100% - 16px)';
  tooltipEl.style.boxSizing = 'border-box';
  tooltipEl.style.overflowWrap = 'anywhere';
  tooltipEl.style.boxShadow = '0 4px 12px rgba(0,0,0,0.2)';

  const resetZoomBtn = createChartOverlayButton(
    'Reset zoom',
    'data-pc-reset-zoom',
    'Reset chart zoom',
    callbacks.onResetZoom
  );

  const clearSelectionBtn = createChartOverlayButton(
    'Clear selection',
    'data-pc-clear-selection',
    'Clear point selection',
    callbacks.onClearSelection
  );

  const selectionLiveEl = document.createElement('div');
  selectionLiveEl.setAttribute('data-pc-selection-status', 'true');
  selectionLiveEl.style.position = 'absolute';
  selectionLiveEl.style.width = '1px';
  selectionLiveEl.style.height = '1px';
  selectionLiveEl.style.overflow = 'hidden';
  selectionLiveEl.style.clip = 'rect(0 0 0 0)';
  selectionLiveEl.style.whiteSpace = 'nowrap';

  canvasEl.addEventListener('focusin', (event) => {
    const mark = event.target;
    if (!(mark instanceof SVGElement) || mark.getAttribute('role') !== 'button') return;
    const label = mark.getAttribute('aria-label');
    if (!label) return;
    callbacks.onShowMarkTooltip(mark.getBoundingClientRect(), label);
  });
  canvasEl.addEventListener('focusout', (event) => {
    if (event.target instanceof SVGElement) callbacks.onHideTooltip();
  });
  canvasEl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && tooltipEl.style.display !== 'none') {
      ev.preventDefault();
      callbacks.onHideTooltip();
      return;
    }
    if (ev.key === 'Escape' && callbacks.hasPointSelection()) {
      ev.preventDefault();
      callbacks.onClearSelection();
      return;
    }
    const opts = callbacks.getOptions();
    if (!opts.interactiveZoom && !opts.showNavigator) return;
    const wasHitbox =
      ev.target instanceof Element && ev.target.getAttribute('data-pc-canvas-hitbox') === 'true';
    const restoreCanvasFocus = (): void => {
      if (wasHitbox) {
        const nextHitbox = canvasEl.querySelector<SVGElement>('[data-pc-canvas-hitbox="true"]');
        if (nextHitbox && typeof nextHitbox.focus === 'function') {
          nextHitbox.focus();
        }
      }
    };
    if (ev.key === '+' || ev.key === '=') {
      ev.preventDefault();
      callbacks.onZoomIn(0.75);
      restoreCanvasFocus();
    } else if (ev.key === '-' || ev.key === '_') {
      ev.preventDefault();
      callbacks.onZoomOut(1.33);
      restoreCanvasFocus();
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      callbacks.onPan(-0.12);
      restoreCanvasFocus();
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      callbacks.onPan(0.12);
      restoreCanvasFocus();
    } else if (ev.key === '0' || ev.key === 'Escape') {
      if (!isFullViewport(callbacks.getViewport())) {
        ev.preventDefault();
        callbacks.onResetZoom();
        restoreCanvasFocus();
      }
    }
  });

  const downsampleBadgeEl = document.createElement('div');
  downsampleBadgeEl.setAttribute('data-pc-downsample-badge', 'true');
  downsampleBadgeEl.style.position = 'absolute';
  downsampleBadgeEl.style.top = '6px';
  downsampleBadgeEl.style.left = '8px';
  downsampleBadgeEl.style.zIndex = '24';
  downsampleBadgeEl.style.display = 'none';
  downsampleBadgeEl.style.padding = '2px 7px';
  downsampleBadgeEl.style.fontSize = '10px';
  downsampleBadgeEl.style.fontWeight = '600';
  downsampleBadgeEl.style.borderRadius = '4px';
  downsampleBadgeEl.style.border = '1px solid var(--pd-border, #cbd5e1)';
  downsampleBadgeEl.style.background = 'var(--pd-surface-subtle, #f8fafc)';
  downsampleBadgeEl.style.color = 'var(--pd-text-muted, #64748b)';
  downsampleBadgeEl.style.pointerEvents = 'none';

  rootEl.append(
    canvasEl,
    navigatorEl,
    legendEl,
    downsampleBadgeEl,
    clearSelectionBtn,
    resetZoomBtn,
    selectionLiveEl,
    tooltipEl
  );

  return {
    rootEl,
    canvasEl,
    navigatorEl,
    legendEl,
    tooltipEl,
    resetZoomBtn,
    clearSelectionBtn,
    selectionLiveEl,
    downsampleBadgeEl,
  };
}

/** Applies directionality, reset-zoom copy, and `--pd-*` CSS custom property theme overrides. */
export function applyChartThemeOverrides(
  rootEl: HTMLElement,
  resetZoomBtn: HTMLButtonElement,
  options: ChartOptions,
  previouslyApplied: string[]
): string[] {
  for (const prop of previouslyApplied) {
    rootEl.style.removeProperty(prop);
  }
  const nextApplied: string[] = [];

  if (options.dir) {
    rootEl.setAttribute('dir', options.dir);
  } else {
    rootEl.removeAttribute('dir');
  }
  resetZoomBtn.textContent = options.messages?.resetZoom ?? 'Reset Zoom';

  const t = options.theme;
  if (!t) return nextApplied;

  const setProp = (prop: string, value: string | undefined): void => {
    if (!value) return;
    rootEl.style.setProperty(prop, value);
    nextApplied.push(prop);
  };

  setProp('--pd-font-family', t.fontFamily);
  setProp('--pd-bg', t.bg);
  setProp('--pd-surface', t.surface ?? t.background);
  setProp('--pd-surface-subtle', t.surfaceSubtle);
  setProp('--pd-text', t.text);
  setProp('--pd-text-muted', t.textMuted);
  setProp('--pd-border', t.border);
  setProp('--pd-accent', t.accent);
  setProp('--pd-accent-hover', t.accentHover);
  setProp('--pd-accent-text', t.accentText);
  setProp('--pd-radius', t.radius);
  setProp('--pd-shadow', t.shadow);
  if (t.colors && t.colors.length > 0) {
    t.colors.forEach((c, idx) => {
      setProp(`--pd-chart-${idx + 1}`, c);
    });
  }
  return nextApplied;
}

const CANVAS_FOCUS_ATTRS = [
  'data-pc-sankey-node',
  'data-pc-sankey-link',
  'data-pc-geo-region',
  'data-pc-point-key',
  'data-pc-canvas-hitbox',
  'aria-label',
] as const;

export interface CanvasFocusKey {
  attr: string;
  value: string;
}

export function captureCanvasFocusKey(canvasEl: HTMLElement): CanvasFocusKey | null {
  if (typeof document === 'undefined') return null;
  const active = document.activeElement;
  if (!active || !canvasEl.contains(active)) return null;
  for (const attr of CANVAS_FOCUS_ATTRS) {
    const value = active.getAttribute(attr);
    if (value) return { attr, value };
  }
  return null;
}

export function restoreCanvasFocus(canvasEl: HTMLElement, key: CanvasFocusKey | null): void {
  if (typeof document === 'undefined' || !key) return;
  const active = document.activeElement;
  if (active && canvasEl.contains(active)) return;
  const candidates = canvasEl.querySelectorAll(`[${key.attr}]`);
  for (const el of candidates) {
    if (el.getAttribute(key.attr) === key.value) {
      const focusable = el as unknown as { focus?: (options?: { preventScroll?: boolean }) => void };
      if (typeof focusable.focus === 'function') {
        focusable.focus({ preventScroll: true });
      }
      return;
    }
  }
}
