import { DEFAULT_GEO_ZOOM, type GeoMapZoomState } from './geo-zoom.js';

export interface GeoZoomCanvasBridge {
  getGeoZoom: (canvasEl: HTMLElement) => GeoMapZoomState;
  setGeoZoom: (canvasEl: HTMLElement, zoom: GeoMapZoomState) => void;
  zoomToRegion: (canvasEl: HTMLElement, regionKey: string | null) => boolean;
}

let activeBridge: GeoZoomCanvasBridge | null = null;

/** Registers the active geo-map canvas zoom handlers without coupling core to geo presets. */
export function registerGeoZoomBridge(bridge: GeoZoomCanvasBridge): void {
  activeBridge = bridge;
}

export function getGeoZoomForCanvasBridge(canvasEl: HTMLElement): GeoMapZoomState {
  if (!activeBridge) return { ...DEFAULT_GEO_ZOOM };
  return activeBridge.getGeoZoom(canvasEl);
}

export function setGeoZoomForCanvasBridge(canvasEl: HTMLElement, zoom: GeoMapZoomState): void {
  activeBridge?.setGeoZoom(canvasEl, zoom);
}

export function zoomCanvasToGeoRegionBridge(
  canvasEl: HTMLElement,
  regionKey: string | null
): boolean {
  if (!activeBridge) return false;
  return activeBridge.zoomToRegion(canvasEl, regionKey);
}
