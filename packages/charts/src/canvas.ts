export { canvasPlotInterceptor } from './canvas-interceptor.js';
export {
  CANVAS_SUPPORTED_TYPES,
  DEFAULT_CANVAS_THRESHOLD,
  buildSpatialIndex,
  findHeatmapCell,
  findNearestPoint,
  interpolateCanvasHeatmapColor,
  sampleKeyboardPoints,
  selectCanvasPointsInLasso,
  shouldUseCanvasRenderer,
  type CanvasHitPoint,
  type CanvasSpatialIndex,
} from './canvas-plot-math.js';
export {
  attachCanvasPlotInteractions,
  type CanvasPlotInteractionOptions,
} from './canvas-interactions.js';
export type { ChartRendererMode } from './types.js';
