import { computeGeoMapLayout, findPlacedGeoRegion, type GeoMapLayoutResult } from './geo-map.js';
import { registerGeoZoomBridge } from './geo-zoom-bridge.js';
import {
  DEFAULT_GEO_ZOOM,
  clampGeoZoomState,
  computeGeoZoomForRegion,
  panGeoZoomState,
  zoomGeoAroundPoint,
  type GeoMapZoomState,
} from './geo-zoom.js';
import {
  annotateAccessibleSvg,
  bindSelectableSvg,
  createSvgEl,
  type ChartRenderContext,
} from './svg-helpers.js';
import type { ChartDatum } from './types.js';

interface CanvasGeoZoomEntry {
  zoom: GeoMapZoomState;
  lastZoomToRegion?: string;
  lastLayout?: GeoMapLayoutResult;
  minZoom: number;
  maxZoom: number;
}

const canvasZoomStore = new WeakMap<HTMLElement, CanvasGeoZoomEntry>();

export function getGeoZoomForCanvas(canvasEl: HTMLElement): GeoMapZoomState {
  return { ...(canvasZoomStore.get(canvasEl)?.zoom ?? DEFAULT_GEO_ZOOM) };
}

export function setGeoZoomForCanvas(canvasEl: HTMLElement, zoom: GeoMapZoomState): void {
  const prev = canvasZoomStore.get(canvasEl);
  canvasZoomStore.set(canvasEl, {
    zoom: { ...zoom },
    lastZoomToRegion: prev?.lastZoomToRegion,
    lastLayout: prev?.lastLayout,
    minZoom: prev?.minZoom ?? 1,
    maxZoom: prev?.maxZoom ?? 8,
  });
}

export function zoomCanvasToGeoRegion(canvasEl: HTMLElement, regionKey: string | null): boolean {
  const entry = canvasZoomStore.get(canvasEl);
  if (!entry?.lastLayout) return false;
  if (!regionKey) {
    entry.zoom = { ...DEFAULT_GEO_ZOOM };
    return true;
  }
  const region = findPlacedGeoRegion(entry.lastLayout.regions, regionKey);
  if (!region) return false;
  entry.zoom = computeGeoZoomForRegion(region, entry.lastLayout.plotBox, entry.maxZoom);
  return true;
}

function buildGeoZoomToolbar(
  currentZoom: GeoMapZoomState,
  minZoom: number,
  maxZoom: number,
  onZoomIn: () => void,
  onZoomOut: () => void,
  onReset: () => void
): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'pc-geomap-zoom-controls';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Map zoom controls');
  bar.setAttribute('data-pc-geo-zoom-controls', 'true');
  bar.style.cssText =
    'position:absolute;top:8px;right:8px;z-index:22;display:inline-flex;gap:4px;align-items:center;' +
    'background:var(--pd-surface,#ffffff);border:1px solid var(--pd-border,#cbd5e1);border-radius:6px;padding:2px 4px;';

  const makeBtn = (label: string, ariaLabel: string, attr: string, disabled: boolean, onClick: () => void) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.setAttribute('aria-label', ariaLabel);
    btn.setAttribute(attr, 'true');
    btn.disabled = disabled;
    btn.style.cssText =
      'min-width:24px;height:24px;padding:0 6px;border:none;border-radius:4px;background:transparent;' +
      'color:var(--pd-text,#0f172a);font-size:12px;font-weight:600;cursor:pointer;';
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onClick();
    });
    return btn;
  };

  bar.append(
    makeBtn('+', 'Zoom in map', 'data-pc-geo-zoom-in', currentZoom.scale >= maxZoom - 0.05, onZoomIn),
    makeBtn('-', 'Zoom out map', 'data-pc-geo-zoom-out', currentZoom.scale <= minZoom + 0.01, onZoomOut),
    makeBtn('Reset', 'Reset map zoom', 'data-pc-geo-zoom-reset', currentZoom.scale <= 1.01, onReset)
  );
  return bar;
}

let bridgeRegistered = false;

export function ensureGeoZoomBridge(): void {
  if (bridgeRegistered) return;
  bridgeRegistered = true;
  registerGeoZoomBridge({
    getGeoZoom: getGeoZoomForCanvas,
    setGeoZoom: setGeoZoomForCanvas,
    zoomToRegion: zoomCanvasToGeoRegion,
  });
}

export function renderGeoMapChart(
  ctx: ChartRenderContext,
  data: ChartDatum[],
  width: number,
  height: number
): void {
  ensureGeoZoomBridge();
  ctx.legendEl.style.display = 'none';
  const gOpts = ctx.options.geoMap ?? {};
  const layout = computeGeoMapLayout(
    data,
    {
      xField: ctx.options.xField,
      yField: ctx.options.yField,
      valueField: ctx.options.valueField,
      sizeField: ctx.options.sizeField,
      geoMap: gOpts,
    },
    width,
    height
  );

  const minZoom = Math.max(1, gOpts.minZoom ?? 1);
  const maxZoom = Math.max(minZoom, gOpts.maxZoom ?? 8);
  const zoomEnabled = Boolean(gOpts.interactiveZoom || ctx.options.interactiveZoom);

  let entry = canvasZoomStore.get(ctx.canvasEl);
  if (!entry) {
    entry = { zoom: { ...DEFAULT_GEO_ZOOM }, minZoom, maxZoom };
    canvasZoomStore.set(ctx.canvasEl, entry);
  }
  entry.lastLayout = layout;
  entry.minZoom = minZoom;
  entry.maxZoom = maxZoom;

  if (gOpts.zoomToRegion && gOpts.zoomToRegion !== entry.lastZoomToRegion) {
    const targetReg = findPlacedGeoRegion(layout.regions, gOpts.zoomToRegion);
    entry.lastZoomToRegion = gOpts.zoomToRegion;
    if (targetReg) {
      entry.zoom = computeGeoZoomForRegion(targetReg, layout.plotBox, maxZoom);
    }
  } else if (!gOpts.zoomToRegion && entry.lastZoomToRegion) {
    entry.lastZoomToRegion = undefined;
  }

  let currentZoom = clampGeoZoomState(
    entry.zoom,
    layout.plotBox.x + layout.plotBox.width,
    layout.plotBox.y + layout.plotBox.height,
    minZoom,
    maxZoom
  );
  entry.zoom = currentZoom;

  const svg = createSvgEl('svg', {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    class: 'pc-chart-svg pc-geomap-svg',
    'data-pc-geo-scale': currentZoom.scale.toFixed(2),
  });
  svg.style.display = 'block';
  svg.style.width = '100%';
  svg.style.height = '100%';
  if (zoomEnabled) {
    svg.setAttribute('tabindex', '0');
    svg.style.touchAction = 'none';
  }

  const palette = ctx.getPalette();
  const pointColor = palette[0] ?? '#2563eb';
  const regionField = gOpts.regionField ?? ctx.options.xField ?? 'region';
  const labelField = gOpts.labelField ?? regionField;
  const selected = ctx.getSelectedCategory();
  const hasSelection = selected !== undefined && selected !== null && selected !== '';
  const selectedStr = hasSelection ? String(selected) : '';

  const defs = createSvgEl('defs');
  const clipId = `pc-geo-clip-${Math.random().toString(36).slice(2, 8)}`;
  const clipPath = createSvgEl('clipPath', { id: clipId });
  clipPath.appendChild(
    createSvgEl('rect', {
      x: layout.plotBox.x,
      y: layout.plotBox.y,
      width: layout.plotBox.width,
      height: layout.plotBox.height,
    })
  );
  defs.appendChild(clipPath);
  svg.appendChild(defs);

  const viewportClip = createSvgEl('g', { 'clip-path': `url(#${clipId})` });
  const viewportEl = createSvgEl('g', {
    class: 'pc-geomap-viewport',
    'data-pc-geo-viewport': 'true',
    transform: `translate(${currentZoom.translateX.toFixed(2)}, ${currentZoom.translateY.toFixed(2)}) scale(${currentZoom.scale.toFixed(4)})`,
  });

  const applyZoomState = (next: GeoMapZoomState, rerenderFull = false): void => {
    currentZoom = clampGeoZoomState(
      next,
      layout.plotBox.x + layout.plotBox.width,
      layout.plotBox.y + layout.plotBox.height,
      minZoom,
      maxZoom
    );
    entry!.zoom = currentZoom;
    viewportEl.setAttribute(
      'transform',
      `translate(${currentZoom.translateX.toFixed(2)}, ${currentZoom.translateY.toFixed(2)}) scale(${currentZoom.scale.toFixed(4)})`
    );
    svg.setAttribute('data-pc-geo-scale', currentZoom.scale.toFixed(2));
    if (rerenderFull) {
      ctx.rerender();
    }
  };

  let suppressClickFromPan = false;

  const regionsGroup = createSvgEl('g', { class: 'pc-geomap-regions' });
  const paintRegions = [...layout.regions].sort((a, b) => {
    const aSel = hasSelection && (a.id === selectedStr || a.name === selectedStr) ? 2 : a.matched ? 1 : 0;
    const bSel = hasSelection && (b.id === selectedStr || b.name === selectedStr) ? 2 : b.matched ? 1 : 0;
    return aSel - bSel;
  });
  for (const reg of paintRegions) {
    if (!reg.pathD) continue;
    const isSel = hasSelection && (reg.id === selectedStr || reg.name === selectedStr);
    const fillOpacity =
      layout.mode === 'points'
        ? 0.5
        : hasSelection
          ? isSel
            ? 1
            : 0.35
          : reg.matched
            ? 0.92
            : 0.7;
    const pathEl = createSvgEl('path', {
      d: reg.pathD,
      fill: layout.mode === 'points' ? 'var(--pd-surface-subtle, #f1f5f9)' : reg.fill,
      'fill-opacity': fillOpacity,
      stroke: isSel ? 'var(--pd-text, #0f172a)' : 'var(--pd-border, #cbd5e1)',
      'stroke-width': isSel ? 2 : 1,
      'vector-effect': 'non-scaling-stroke',
      'data-pc-geo-region': reg.id,
      style: layout.mode === 'choropleth' && reg.matched ? 'cursor:pointer;' : '',
    });

    if (layout.mode === 'choropleth') {
      const valText = reg.value !== null ? ctx.formatVal(reg.value) : 'No data';
      const tip = `${reg.name}: ${valText}`;
      if (reg.matched) {
        bindSelectableSvg(
          pathEl,
          tip,
          () => {
            if (suppressClickFromPan) return;
            if (gOpts.zoomOnSelect) {
              entry!.zoom = isSel
                ? { ...DEFAULT_GEO_ZOOM }
                : computeGeoZoomForRegion(reg, layout.plotBox, maxZoom);
            }
            ctx.emitSelect({
              field: regionField,
              value: isSel ? undefined : reg.id,
              datum: reg.records[0] ?? {},
              records: reg.records,
            });
          },
          () =>
            ctx.emitDrillThrough({
              field: regionField,
              value: reg.id,
              datum: reg.records[0] ?? {},
              chartType: 'geoMap',
              records: reg.records,
            })
        );
      }
      pathEl.addEventListener('mouseenter', (ev) => ctx.showTooltip(ev as MouseEvent, tip));
      pathEl.addEventListener('mouseleave', () => ctx.hideTooltip());
    }
    regionsGroup.appendChild(pathEl);
  }

  if (gOpts.showLabels && layout.mode === 'choropleth') {
    const labelScale = Math.max(1, Math.sqrt(currentZoom.scale));
    const fontSize = 10 / labelScale;
    const useCompactIds = layout.regions.length > 20 && currentZoom.scale < 1.6;
    const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const labelCandidates = [...paintRegions]
      .filter((r) => Boolean(r.pathD) && (r.matched || currentZoom.scale >= 1.8))
      .sort((a, b) => {
        const aSel = hasSelection && (a.id === selectedStr || a.name === selectedStr) ? 1 : 0;
        const bSel = hasSelection && (b.id === selectedStr || b.name === selectedStr) ? 1 : 0;
        if (aSel !== bSel) return bSel - aSel;
        return (b.value ?? -1) - (a.value ?? -1);
      });

    for (const reg of labelCandidates) {
      const labelText = useCompactIds ? reg.id : reg.name;
      const estW = Math.max(14, labelText.length * fontSize * 0.62);
      const estH = fontSize * 1.25;
      const box = {
        x1: reg.centroidX - estW / 2 - 2,
        y1: reg.centroidY - estH * 0.85,
        x2: reg.centroidX + estW / 2 + 2,
        y2: reg.centroidY + estH * 0.25,
      };
      const overlaps = placedBoxes.some(
        (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
      );
      if (overlaps) continue;
      placedBoxes.push(box);

      const txt = createSvgEl('text', {
        x: reg.centroidX.toFixed(1),
        y: reg.centroidY.toFixed(1),
        'text-anchor': 'middle',
        fill: 'var(--pd-text, #0f172a)',
        'font-size': `${fontSize.toFixed(1)}px`,
        'font-weight': '600',
        'pointer-events': 'none',
      });
      txt.textContent = labelText;
      regionsGroup.appendChild(txt);
    }
  }
  viewportEl.appendChild(regionsGroup);

  if (layout.mode === 'points') {
    const ptsGroup = createSvgEl('g', { class: 'pc-geomap-points' });
    for (const pt of layout.points) {
      const isSel = hasSelection && pt.label === selectedStr;
      const circle = createSvgEl('circle', {
        cx: pt.x.toFixed(2),
        cy: pt.y.toFixed(2),
        r: (pt.radius / Math.sqrt(currentZoom.scale)).toFixed(2),
        fill: pointColor,
        'fill-opacity': hasSelection ? (isSel ? 0.96 : 0.35) : 0.82,
        stroke: isSel ? 'var(--pd-text, #0f172a)' : 'var(--pd-surface, #ffffff)',
        'stroke-width': isSel ? 2 : 1.5,
        'vector-effect': 'non-scaling-stroke',
        'data-pc-geo-point': pt.label,
        style: 'cursor:pointer;',
      });
      const tip = `${pt.label} (${pt.lat.toFixed(1)}, ${pt.lon.toFixed(1)}): ${ctx.formatVal(pt.value)}`;
      bindSelectableSvg(
        circle,
        tip,
        () => {
          if (suppressClickFromPan) return;
          ctx.emitSelect({
            field: labelField,
            value: isSel ? undefined : pt.label,
            datum: pt.record,
            records: [pt.record],
          });
        },
        () =>
          ctx.emitDrillThrough({
            field: labelField,
            value: pt.label,
            datum: pt.record,
            chartType: 'geoMap',
            records: [pt.record],
          })
      );
      circle.addEventListener('mouseenter', (ev) => ctx.showTooltip(ev as MouseEvent, tip));
      circle.addEventListener('mouseleave', () => ctx.hideTooltip());
      ptsGroup.appendChild(circle);

      if (gOpts.showLabels) {
        const lbl = createSvgEl('text', {
          x: pt.x.toFixed(1),
          y: (pt.y - pt.radius / Math.sqrt(currentZoom.scale) - 4).toFixed(1),
          'text-anchor': 'middle',
          fill: 'var(--pd-text, #0f172a)',
          'font-size': `${(10 / Math.max(1, Math.sqrt(currentZoom.scale))).toFixed(1)}px`,
          'font-weight': '600',
          'pointer-events': 'none',
        });
        lbl.textContent = pt.label;
        ptsGroup.appendChild(lbl);
      }
    }
    viewportEl.appendChild(ptsGroup);
  }

  viewportClip.appendChild(viewportEl);
  svg.appendChild(viewportClip);

  if (zoomEnabled) {
    const cx = layout.plotBox.x + layout.plotBox.width / 2;
    const cy = layout.plotBox.y + layout.plotBox.height / 2;
    const maxW = layout.plotBox.x + layout.plotBox.width;
    const maxH = layout.plotBox.y + layout.plotBox.height;

    svg.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const rect = svg.getBoundingClientRect();
        const ax = rect.width > 0 ? ((ev.clientX - rect.left) / rect.width) * width : cx;
        const ay = rect.height > 0 ? ((ev.clientY - rect.top) / rect.height) * height : cy;
        const factor = ev.deltaY < 0 ? 1.25 : 0.8;
        applyZoomState(zoomGeoAroundPoint(currentZoom, factor, ax, ay, maxW, maxH, minZoom, maxZoom), true);
      },
      { passive: false }
    );

    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;

    svg.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || currentZoom.scale <= 1.01) return;
      dragging = true;
      moved = false;
      lastX = ev.clientX;
      lastY = ev.clientY;
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
      }
      if (moved) {
        lastX = ev.clientX;
        lastY = ev.clientY;
        applyZoomState(panGeoZoomState(currentZoom, dx, dy, maxW, maxH, minZoom, maxZoom), false);
      }
    });
    const finishDrag = () => {
      if (dragging && moved) {
        suppressClickFromPan = true;
        setTimeout(() => {
          suppressClickFromPan = false;
        }, 0);
      }
      dragging = false;
      moved = false;
    };
    svg.addEventListener('pointerup', finishDrag);
    svg.addEventListener('pointercancel', finishDrag);

    svg.addEventListener('keydown', (ev) => {
      if (ev.target !== svg) return;
      if (ev.key === '+' || ev.key === '=') {
        ev.preventDefault();
        applyZoomState(zoomGeoAroundPoint(currentZoom, 1.35, cx, cy, maxW, maxH, minZoom, maxZoom), true);
      } else if (ev.key === '-' || ev.key === '_') {
        ev.preventDefault();
        applyZoomState(zoomGeoAroundPoint(currentZoom, 0.74, cx, cy, maxW, maxH, minZoom, maxZoom), true);
      } else if (ev.key === '0' || ev.key === 'Escape') {
        ev.preventDefault();
        applyZoomState({ ...DEFAULT_GEO_ZOOM }, true);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        applyZoomState(panGeoZoomState(currentZoom, 24, 0, maxW, maxH, minZoom, maxZoom), false);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        applyZoomState(panGeoZoomState(currentZoom, -24, 0, maxW, maxH, minZoom, maxZoom), false);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        applyZoomState(panGeoZoomState(currentZoom, 0, 24, maxW, maxH, minZoom, maxZoom), false);
      } else if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        applyZoomState(panGeoZoomState(currentZoom, 0, -24, maxW, maxH, minZoom, maxZoom), false);
      }
    });
  }

  if (gOpts.showLegend !== false && layout.mode === 'choropleth') {
    const gradId = `pc-geo-grad-${Math.random().toString(36).slice(2, 8)}`;
    const grad = createSvgEl('linearGradient', { id: gradId, x1: '0%', x2: '100%' });
    layout.legendStops.forEach((c, idx) => {
      const offset = `${(idx / Math.max(1, layout.legendStops.length - 1)) * 100}%`;
      grad.appendChild(createSvgEl('stop', { offset, 'stop-color': c }));
    });
    defs.appendChild(grad);

    const legendY = height - 28;
    const barW = Math.min(160, Math.max(90, width * 0.28));
    const barX = 14;
    svg.appendChild(
      createSvgEl('rect', {
        x: barX,
        y: legendY,
        width: barW,
        height: 8,
        rx: 3,
        fill: `url(#${gradId})`,
        stroke: 'var(--pd-border, #cbd5e1)',
        'stroke-width': 0.75,
      })
    );
    const minLbl = createSvgEl('text', {
      x: barX,
      y: height - 8,
      'font-size': '10px',
      fill: 'var(--pd-text-muted, #64748b)',
    });
    minLbl.textContent = ctx.formatVal(layout.domain[0]);
    const maxLbl = createSvgEl('text', {
      x: barX + barW,
      y: height - 8,
      'text-anchor': 'end',
      'font-size': '10px',
      fill: 'var(--pd-text-muted, #64748b)',
    });
    maxLbl.textContent = ctx.formatVal(layout.domain[1]);
    svg.append(minLbl, maxLbl);
  }

  const issueMessages: string[] = [];
  if (layout.mode === 'choropleth' && layout.unmatchedRowCount > 0) {
    const preview = layout.unmatchedKeys.slice(0, 2).join(', ');
    issueMessages.push(
      `${layout.unmatchedRowCount} unmatched ${layout.unmatchedRowCount === 1 ? 'key' : 'keys'}${preview ? `: ${preview}` : ''}`
    );
  }
  if (layout.mode === 'points' && layout.missingCoordCount > 0) {
    issueMessages.push(
      `${layout.missingCoordCount} row${layout.missingCoordCount === 1 ? '' : 's'} missing valid coordinates`
    );
  }
  if (gOpts.showDiagnostics !== false && issueMessages.length > 0) {
    const diagText = issueMessages.join(' | ');
    const badgeW = Math.min(width - 24, Math.max(150, diagText.length * 6.1 + 20));
    const bx = Math.max(12, width - badgeW - 12);
    const by = height - 28;
    const group = createSvgEl('g', { 'data-pc-geo-diagnostics': 'true' });
    group.appendChild(
      createSvgEl('rect', {
        x: bx.toFixed(1),
        y: by.toFixed(1),
        width: badgeW.toFixed(1),
        height: 20,
        rx: 4,
        fill: 'var(--pd-surface-subtle, #fef3c7)',
        stroke: '#d97706',
        'stroke-width': 1,
      })
    );
    const txt = createSvgEl('text', {
      x: (bx + 8).toFixed(1),
      y: (by + 13.5).toFixed(1),
      'font-size': '10.5px',
      fill: 'var(--pd-text, #92400e)',
    });
    txt.textContent = diagText;
    group.appendChild(txt);
    svg.appendChild(group);
  }

  const title = ctx.options.caption ?? (layout.mode === 'points' ? 'Geographic point map' : 'Geographic choropleth map');
  const desc =
    layout.mode === 'points'
      ? `${layout.points.length} plotted points (${layout.missingCoordCount} rows missing coordinates).`
      : `${layout.regions.filter((r) => r.matched).length} of ${layout.regions.length} regions matched (${layout.unmatchedRowCount} unmatched).`;
  annotateAccessibleSvg(svg, title, desc);
  ctx.canvasEl.appendChild(svg);

  if (zoomEnabled) {
    const cx = layout.plotBox.x + layout.plotBox.width / 2;
    const cy = layout.plotBox.y + layout.plotBox.height / 2;
    const maxW = layout.plotBox.x + layout.plotBox.width;
    const maxH = layout.plotBox.y + layout.plotBox.height;
    ctx.canvasEl.appendChild(
      buildGeoZoomToolbar(
        currentZoom,
        minZoom,
        maxZoom,
        () => applyZoomState(zoomGeoAroundPoint(currentZoom, 1.5, cx, cy, maxW, maxH, minZoom, maxZoom), true),
        () => applyZoomState(zoomGeoAroundPoint(currentZoom, 0.67, cx, cy, maxW, maxH, minZoom, maxZoom), true),
        () => applyZoomState({ ...DEFAULT_GEO_ZOOM }, true)
      )
    );
  }
}
