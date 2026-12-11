export interface GeoMapZoomState {
  scale: number;
  translateX: number;
  translateY: number;
  focusedRegionId?: string | null;
}

export const DEFAULT_GEO_ZOOM: GeoMapZoomState = {
  scale: 1,
  translateX: 0,
  translateY: 0,
  focusedRegionId: null,
};

/** Clamps scale and pan translation so the map viewport stays within its container bounds. */
export function clampGeoZoomState(
  state: GeoMapZoomState,
  boxWidth: number,
  boxHeight: number,
  minZoom = 1,
  maxZoom = 8
): GeoMapZoomState {
  const safeMin = Math.max(1, minZoom);
  const safeMax = Math.max(safeMin, maxZoom);
  const scale = Number.isFinite(state.scale)
    ? Math.max(safeMin, Math.min(safeMax, state.scale))
    : safeMin;

  if (scale <= 1 + 1e-6) {
    return {
      scale: 1,
      translateX: 0,
      translateY: 0,
      focusedRegionId: state.focusedRegionId ?? null,
    };
  }

  const maxShiftX = Math.max(0, boxWidth * (scale - 1));
  const maxShiftY = Math.max(0, boxHeight * (scale - 1));
  const rawTx = Number.isFinite(state.translateX) ? state.translateX : 0;
  const rawTy = Number.isFinite(state.translateY) ? state.translateY : 0;

  return {
    scale,
    translateX: Math.min(boxWidth * 0.25, Math.max(-maxShiftX - boxWidth * 0.25, rawTx)),
    translateY: Math.min(boxHeight * 0.25, Math.max(-maxShiftY - boxHeight * 0.25, rawTy)),
    focusedRegionId: state.focusedRegionId ?? null,
  };
}

/** Zooms the map around a specific pixel anchor within the SVG plot box. */
export function zoomGeoAroundPoint(
  state: GeoMapZoomState,
  factor: number,
  anchorX: number,
  anchorY: number,
  boxWidth: number,
  boxHeight: number,
  minZoom = 1,
  maxZoom = 8
): GeoMapZoomState {
  const safeMin = Math.max(1, minZoom);
  const safeMax = Math.max(safeMin, maxZoom);
  const prevScale = Math.max(safeMin, state.scale || 1);
  const nextScale = Math.max(safeMin, Math.min(safeMax, prevScale * factor));

  const worldX = (anchorX - state.translateX) / prevScale;
  const worldY = (anchorY - state.translateY) / prevScale;

  return clampGeoZoomState(
    {
      scale: nextScale,
      translateX: anchorX - worldX * nextScale,
      translateY: anchorY - worldY * nextScale,
      focusedRegionId: nextScale <= 1 + 1e-6 ? null : state.focusedRegionId ?? null,
    },
    boxWidth,
    boxHeight,
    safeMin,
    safeMax
  );
}

/** Pans the map by pixel deltas within clamped viewport bounds. */
export function panGeoZoomState(
  state: GeoMapZoomState,
  dx: number,
  dy: number,
  boxWidth: number,
  boxHeight: number,
  minZoom = 1,
  maxZoom = 8
): GeoMapZoomState {
  if ((state.scale || 1) <= 1 + 1e-6) {
    return clampGeoZoomState(DEFAULT_GEO_ZOOM, boxWidth, boxHeight, minZoom, maxZoom);
  }
  return clampGeoZoomState(
    {
      ...state,
      translateX: state.translateX + dx,
      translateY: state.translateY + dy,
    },
    boxWidth,
    boxHeight,
    minZoom,
    maxZoom
  );
}

/** Computes a centered zoom and pan transform framing a target region bounding box. */
export function computeGeoZoomForRegion(
  region: {
    id: string;
    bounds: { minX: number; minY: number; maxX: number; maxY: number };
  },
  box: { x: number; y: number; width: number; height: number },
  maxZoom = 8,
  padding = 18
): GeoMapZoomState {
  const regW = Math.max(8, region.bounds.maxX - region.bounds.minX);
  const regH = Math.max(8, region.bounds.maxY - region.bounds.minY);
  const targetW = Math.max(24, box.width - padding * 2);
  const targetH = Math.max(24, box.height - padding * 2);
  const rawScale = Math.min(targetW / regW, targetH / regH);
  const scale = Math.max(1.2, Math.min(Math.max(1.2, maxZoom), rawScale));

  const regCx = (region.bounds.minX + region.bounds.maxX) / 2;
  const regCy = (region.bounds.minY + region.bounds.maxY) / 2;
  const boxCx = box.x + box.width / 2;
  const boxCy = box.y + box.height / 2;

  return clampGeoZoomState(
    {
      scale,
      translateX: boxCx - regCx * scale,
      translateY: boxCy - regCy * scale,
      focusedRegionId: region.id,
    },
    box.x + box.width,
    box.y + box.height,
    1,
    maxZoom
  );
}
