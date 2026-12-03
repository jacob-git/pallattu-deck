import { clampViewport, panViewport } from './exploration.js';
import { parseNumericOrNull } from './scales.js';
import { createSvgEl } from './svg-helpers.js';
import type { ChartDatum, ChartSeries, ChartViewport } from './types.js';

export interface NavigatorOptions {
  data: ChartDatum[];
  series: ChartSeries[];
  viewport: ChartViewport;
  width: number;
  color: string;
  onChange: (next: ChartViewport) => void;
}

export function renderNavigatorStrip(
  container: HTMLElement,
  opts: NavigatorOptions
): void {
  container.innerHTML = '';
  const height = 30;
  const width = Math.max(160, opts.width);
  const vp = clampViewport(opts.viewport);

  const wrapper = document.createElement('div');
  wrapper.className = 'pc-chart-navigator';
  wrapper.setAttribute('data-pc-navigator', 'true');
  wrapper.setAttribute('role', 'group');
  wrapper.setAttribute('aria-label', 'Chart range navigator');
  wrapper.style.position = 'relative';
  wrapper.style.height = `${height}px`;
  wrapper.style.width = '100%';
  wrapper.style.marginTop = '4px';
  wrapper.style.borderRadius = '4px';
  wrapper.style.border = '1px solid var(--pd-border, #e2e8f0)';
  wrapper.style.background = 'var(--pd-surface-subtle, #f8fafc)';
  wrapper.style.touchAction = 'none';
  wrapper.style.userSelect = 'none';
  wrapper.style.overflow = 'hidden';

  // Mini sparkline preview
  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: 'none',
    style: 'display:block;width:100%;height:100%;pointer-events:none;',
  });

  const primarySeries = opts.series[0];
  if (primarySeries && opts.data.length >= 2) {
    const vals = opts.data.map((r) => parseNumericOrNull(r[primarySeries.key]));
    const nums = vals.filter((v): v is number => v !== null);
    if (nums.length >= 2) {
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      const span = max - min || 1;
      const pts: string[] = [];
      vals.forEach((v, idx) => {
        if (v === null) return;
        const x = (idx / Math.max(1, vals.length - 1)) * width;
        const y = height - 4 - ((v - min) / span) * (height - 8);
        pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      });
      if (pts.length >= 2) {
        svg.appendChild(
          createSvgEl('polyline', {
            points: pts.join(' '),
            fill: 'none',
            stroke: opts.color,
            'stroke-width': 1.25,
            opacity: 0.65,
          })
        );
      }
    }
  }
  wrapper.appendChild(svg);

  // Active window
  const win = document.createElement('div');
  win.className = 'pc-chart-navigator-window';
  win.setAttribute('data-pc-navigator-window', 'true');
  win.style.position = 'absolute';
  win.style.top = '0';
  win.style.bottom = '0';
  win.style.left = `${(vp.start * 100).toFixed(3)}%`;
  win.style.width = `${((vp.end - vp.start) * 100).toFixed(3)}%`;
  win.style.background = 'rgba(37, 99, 235, 0.16)';
  win.style.borderLeft = '2px solid var(--pd-accent, #2563eb)';
  win.style.borderRight = '2px solid var(--pd-accent, #2563eb)';
  win.style.boxSizing = 'border-box';
  win.style.cursor = 'grab';

  const makeHandle = (side: 'start' | 'end') => {
    const h = document.createElement('div');
    h.setAttribute('data-pc-navigator-handle', side);
    h.setAttribute('role', 'slider');
    h.setAttribute('tabindex', '0');
    h.setAttribute('aria-label', side === 'start' ? 'Range start handle' : 'Range end handle');
    h.setAttribute('aria-valuemin', '0');
    h.setAttribute('aria-valuemax', '100');
    h.setAttribute('aria-valuenow', String(Math.round((side === 'start' ? vp.start : vp.end) * 100)));
    h.style.position = 'absolute';
    h.style.top = '0';
    h.style.bottom = '0';
    h.style.width = '10px';
    h.style[side === 'start' ? 'left' : 'right'] = '-5px';
    h.style.cursor = 'ew-resize';
    h.style.background = 'transparent';

    h.addEventListener('keydown', (ev) => {
      const step = ev.shiftKey ? 0.1 : 0.04;
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        opts.onChange(
          clampViewport(
            side === 'start'
              ? { start: vp.start - step, end: vp.end }
              : { start: vp.start, end: vp.end - step }
          )
        );
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        opts.onChange(
          clampViewport(
            side === 'start'
              ? { start: vp.start + step, end: vp.end }
              : { start: vp.start, end: vp.end + step }
          )
        );
      }
    });

    return h;
  };

  const startHandle = makeHandle('start');
  const endHandle = makeHandle('end');
  win.append(startHandle, endHandle);
  wrapper.appendChild(win);

  const startDrag = (mode: 'move' | 'start' | 'end', downEv: PointerEvent) => {
    downEv.preventDefault();
    downEv.stopPropagation();
    const rect = wrapper.getBoundingClientRect();
    const totalW = Math.max(1, rect.width);
    const originX = downEv.clientX;
    const initial = { ...vp };

    const onMove = (moveEv: PointerEvent) => {
      const delta = (moveEv.clientX - originX) / totalW;
      if (mode === 'move') {
        opts.onChange(panViewport(initial, delta));
      } else if (mode === 'start') {
        opts.onChange(clampViewport({ start: initial.start + delta, end: initial.end }));
      } else {
        opts.onChange(clampViewport({ start: initial.start, end: initial.end + delta }));
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  win.addEventListener('pointerdown', (ev) => startDrag('move', ev));
  startHandle.addEventListener('pointerdown', (ev) => startDrag('start', ev));
  endHandle.addEventListener('pointerdown', (ev) => startDrag('end', ev));

  container.appendChild(wrapper);
}
