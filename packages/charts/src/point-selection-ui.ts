import {
  selectPointsInLasso,
  simplifyLassoPath,
  type Point2D,
} from './point-selection.js';
import { createSvgEl, type ChartRenderContext } from './svg-helpers.js';
import type { ChartPointSelectionMode } from './types.js';

export function bindPointSelectionMark(opts: {
  el: SVGElement;
  key: string;
  isSelected: boolean;
  ariaLabel: string;
  ctx: ChartRenderContext;
  markList: SVGElement[];
  onSingleSelect?: () => void;
  onDrillThrough?: () => void;
}): void {
  const { el, key, isSelected, ariaLabel, ctx, markList, onSingleSelect, onDrillThrough } = opts;
  el.setAttribute('data-pc-point-key', key);
  el.setAttribute('data-pc-selected', isSelected ? 'true' : 'false');
  el.setAttribute('tabindex', '0');
  el.setAttribute('role', 'button');
  el.setAttribute('aria-pressed', String(isSelected));
  el.setAttribute('aria-label', ariaLabel);
  el.style.cursor = 'pointer';

  el.addEventListener('click', (ev: MouseEvent) => {
    ev.stopPropagation();
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey) {
      ctx.applyPointSelection({ type: 'toggle', keys: [key] }, 'click');
    } else {
      ctx.applyPointSelection({ type: 'replace', keys: [key] }, 'click');
      onSingleSelect?.();
    }
  });

  if (onDrillThrough) {
    el.addEventListener('dblclick', (ev: MouseEvent) => {
      ev.stopPropagation();
      onDrillThrough();
    });
  }

  el.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      const idx = markList.indexOf(el);
      if (idx >= 0 && markList.length > 0) {
        const next = markList[(idx + 1) % markList.length];
        if (next && typeof next.focus === 'function') next.focus();
      }
      return;
    }
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const idx = markList.indexOf(el);
      if (idx >= 0 && markList.length > 0) {
        const prev = markList[(idx - 1 + markList.length) % markList.length];
        if (prev && typeof prev.focus === 'function') prev.focus();
      }
      return;
    }
    if (ev.key === 'Home' && markList.length > 0) {
      ev.preventDefault();
      const first = markList[0];
      if (first && typeof first.focus === 'function') first.focus();
      return;
    }
    if (ev.key === 'End' && markList.length > 0) {
      ev.preventDefault();
      const last = markList[markList.length - 1];
      if (last && typeof last.focus === 'function') last.focus();
      return;
    }
    if (ev.key === 'Enter' && ev.shiftKey && onDrillThrough && !ev.ctrlKey && !ev.metaKey) {
      ev.preventDefault();
      ev.stopPropagation();
      onDrillThrough();
      return;
    }
    if (ev.key === ' ') {
      ev.preventDefault();
      ctx.applyPointSelection({ type: 'toggle', keys: [key] }, 'keyboard', key);
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey) {
        ctx.applyPointSelection({ type: 'toggle', keys: [key] }, 'keyboard', key);
      } else {
        ctx.applyPointSelection({ type: 'replace', keys: [key] }, 'keyboard', key);
        onSingleSelect?.();
      }
    }
  });
}

export function bindScatterLassoOverlay(opts: {
  svg: SVGSVGElement;
  plotGroup: SVGGElement;
  marginLeft: number;
  marginTop: number;
  plotW: number;
  plotH: number;
  mode: ChartPointSelectionMode;
  points: Array<{ key: string; x: number; y: number }>;
  hasSelection: boolean;
  ctx: ChartRenderContext;
}): void {
  const { svg, plotGroup, marginLeft, marginTop, plotW, plotH, mode, points, hasSelection, ctx } =
    opts;
  const allowLasso = mode === 'lasso' || mode === 'both';
  if (allowLasso) {
    svg.style.userSelect = 'none';
  }

  const lassoPoly = createSvgEl('polygon', {
    points: '',
    fill: 'rgba(37, 99, 235, 0.14)',
    stroke: 'var(--pd-accent, #2563eb)',
    'stroke-width': 1.5,
    'stroke-dasharray': '4 3',
    'pointer-events': 'none',
    'data-pc-lasso': 'true',
    style: 'display:none;',
  });
  plotGroup.appendChild(lassoPoly);

  svg.addEventListener('pointerdown', (downEv: PointerEvent) => {
    if (downEv.button !== 0) return;
    const isMarkTarget =
      downEv.target instanceof SVGElement && downEv.target.hasAttribute('data-pc-point-key');
    if (isMarkTarget && mode !== 'lasso') return;

    const rect = svg.getBoundingClientRect();
    const rawStartX = downEv.clientX - rect.left - marginLeft;
    const rawStartY = downEv.clientY - rect.top - marginTop;
    if (
      rawStartX < -24 ||
      rawStartX > plotW + 24 ||
      rawStartY < -16 ||
      rawStartY > plotH + 24
    ) {
      return;
    }
    const startX = Math.max(0, Math.min(plotW, rawStartX));
    const startY = Math.max(0, Math.min(plotH, rawStartY));

    const rawPath: Point2D[] = [{ x: startX, y: startY }];
    let dragged = false;

    const onMove = (moveEv: PointerEvent) => {
      if (!allowLasso) return;
      const curX = Math.max(0, Math.min(plotW, moveEv.clientX - rect.left - marginLeft));
      const curY = Math.max(0, Math.min(plotH, moveEv.clientY - rect.top - marginTop));
      const dx = curX - startX;
      const dy = curY - startY;
      if (!dragged && dx * dx + dy * dy < 36) return;
      dragged = true;
      rawPath.push({ x: curX, y: curY });
      const simplified = simplifyLassoPath(rawPath, 3);
      lassoPoly.setAttribute('points', simplified.map((p) => `${p.x},${p.y}`).join(' '));
      lassoPoly.style.display = '';
    };

    const onUp = (upEv: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      lassoPoly.style.display = 'none';
      lassoPoly.setAttribute('points', '');

      if (dragged && allowLasso) {
        const polygon = simplifyLassoPath(rawPath, 3);
        if (polygon.length >= 3) {
          const matchedKeys = selectPointsInLasso(points, polygon);
          ctx.applyPointSelection(
            { type: upEv.shiftKey ? 'add' : 'replace', keys: matchedKeys },
            'lasso'
          );
        }
        return;
      }

      if (!dragged && !isMarkTarget && hasSelection) {
        ctx.applyPointSelection({ type: 'clear' }, 'clear');
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}
