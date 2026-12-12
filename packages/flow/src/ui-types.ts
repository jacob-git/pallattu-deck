import type {
  FlowEdge,
  FlowEdgeRouting,
  FlowGitGraph,
  FlowGraphConfig,
  FlowGroup,
  FlowJourneyDiagram,
  FlowLayoutDirection,
  FlowLayoutMode,
  FlowNode,
  FlowPacketDiagram,
  FlowQuadrantDiagram,
  FlowSequenceDiagram,
  FlowTimelineDiagram,
} from './types.js';

export type FlowTheme = 'light' | 'dark';

export type FlowTextDirection = 'ltr' | 'rtl';

export interface FlowViewport {
  x: number;
  y: number;
  zoom: number;
}

export type FlowChangeAction =
  | 'move'
  | 'connect'
  | 'delete'
  | 'layout'
  | 'keyboard'
  | 'undo'
  | 'redo'
  | 'api';

export interface FlowChangeEvent {
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
  action: FlowChangeAction;
  affectedIds: string[];
}

export interface FlowSelectionChangeEvent {
  nodeIds: string[];
  edgeIds: string[];
}

export interface FlowConnectEvent {
  edge: FlowEdge;
  edges: FlowEdge[];
}

export interface FlowAlignmentGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
  start: number;
  end: number;
}

export interface FlowMessages {
  toolbarLabel: string;
  canvasRegion: string;
  minimapLabel: string;
  zoomIn: string;
  zoomOut: string;
  fitView: string;
  autoLayout: string;
  undo: string;
  redo: string;
  exportSvg: string;
  showMinimapButton: string;
  hideMinimapButton: string;
  minimapShown: string;
  minimapHidden: string;
  enterFullscreen: string;
  exitFullscreen: string;
  fullscreenEntered: string;
  fullscreenExited: string;
  lockedNode: string;
  movedNodes: string;
  connectedEdge: string;
  incompatiblePorts: string;
  deletedSelection: string;
  layoutApplied: string;
  undone: string;
  redone: string;
  zoomChanged: string;
  selectedCount: string;
  exportedSvg: string;
  nodeAriaRoleDescription: string;
  portLabel: string;
}

export const defaultFlowMessages: FlowMessages = {
  toolbarLabel: 'Flow canvas controls',
  canvasRegion: 'Interactive node graph',
  minimapLabel: 'Graph minimap overview',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fitView: 'Fit view',
  autoLayout: 'Auto layout',
  undo: 'Undo',
  redo: 'Redo',
  exportSvg: 'Export SVG',
  showMinimapButton: 'Show minimap',
  hideMinimapButton: 'Hide minimap',
  minimapShown: 'Minimap shown',
  minimapHidden: 'Minimap hidden',
  enterFullscreen: 'Enter fullscreen',
  exitFullscreen: 'Exit fullscreen',
  fullscreenEntered: 'Entered fullscreen mode',
  fullscreenExited: 'Exited fullscreen mode',
  lockedNode: '{label} is locked',
  movedNodes: 'Moved {count} nodes',
  connectedEdge: 'Connected {source} to {target}',
  incompatiblePorts: 'Cannot connect ports: {reason}',
  deletedSelection: 'Deleted selection',
  layoutApplied: 'Auto layout applied',
  undone: 'Undid flow change',
  redone: 'Redid flow change',
  zoomChanged: 'Zoom {percent}%',
  selectedCount: 'Selected {nodes} nodes and {edges} edges',
  exportedSvg: 'Exported SVG markup',
  nodeAriaRoleDescription: 'Flow node',
  portLabel: '{direction} port {label}',
};

export interface PallattuFlowOptions {
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups?: FlowGroup[];
  sequence?: FlowSequenceDiagram;
  gitGraph?: FlowGitGraph;
  timeline?: FlowTimelineDiagram;
  journey?: FlowJourneyDiagram;
  packet?: FlowPacketDiagram;
  quadrant?: FlowQuadrantDiagram;
  layoutMode?: FlowLayoutMode;
  direction?: FlowLayoutDirection;
  defaultRouting?: FlowEdgeRouting;
  theme?: FlowTheme;
  dir?: FlowTextDirection;
  editable?: boolean;
  snapToGrid?: boolean;
  gridSize?: number;
  showGrid?: boolean;
  showMinimap?: boolean;
  showToolbar?: boolean;
  showFullscreen?: boolean;
  minZoom?: number;
  maxZoom?: number;
  viewport?: Partial<FlowViewport>;
  messages?: Partial<FlowMessages>;
  onChange?: (event: FlowChangeEvent) => void;
  onSelect?: (event: FlowSelectionChangeEvent) => void;
  onConnect?: (event: FlowConnectEvent) => void;
  onViewportChange?: (viewport: FlowViewport) => void;
  onFullscreenChange?: (fullscreen: boolean) => void;
  onError?: (error: Error) => void;
}

export interface PallattuFlowState {
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
  sequence?: FlowSequenceDiagram;
  gitGraph?: FlowGitGraph;
  timeline?: FlowTimelineDiagram;
  journey?: FlowJourneyDiagram;
  packet?: FlowPacketDiagram;
  quadrant?: FlowQuadrantDiagram;
  layoutMode?: FlowLayoutMode;
  viewport: FlowViewport;
  showMinimap: boolean;
  fullscreen: boolean;
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  canUndo: boolean;
  canRedo: boolean;
}

export interface FlowSnapshot {
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
  sequence?: FlowSequenceDiagram;
  gitGraph?: FlowGitGraph;
  timeline?: FlowTimelineDiagram;
  journey?: FlowJourneyDiagram;
  packet?: FlowPacketDiagram;
  quadrant?: FlowQuadrantDiagram;
  layoutMode?: FlowLayoutMode;
}

export function cloneFlowSnapshot(snapshot: FlowSnapshot): FlowSnapshot {
  const config: FlowGraphConfig = {
    schemaVersion: 1,
    nodes: snapshot.nodes,
    edges: snapshot.edges,
    groups: snapshot.groups,
    ...(snapshot.layoutMode ? { layoutMode: snapshot.layoutMode } : {}),
    ...(snapshot.sequence ? { sequence: snapshot.sequence } : {}),
    ...(snapshot.gitGraph ? { gitGraph: snapshot.gitGraph } : {}),
    ...(snapshot.timeline ? { timeline: snapshot.timeline } : {}),
    ...(snapshot.journey ? { journey: snapshot.journey } : {}),
    ...(snapshot.packet ? { packet: snapshot.packet } : {}),
    ...(snapshot.quadrant ? { quadrant: snapshot.quadrant } : {}),
  };
  return JSON.parse(
    JSON.stringify({
      nodes: config.nodes,
      edges: config.edges,
      groups: config.groups ?? [],
      ...(config.layoutMode ? { layoutMode: config.layoutMode } : {}),
      ...(config.sequence ? { sequence: config.sequence } : {}),
      ...(config.gitGraph ? { gitGraph: config.gitGraph } : {}),
      ...(config.timeline ? { timeline: config.timeline } : {}),
      ...(config.journey ? { journey: config.journey } : {}),
      ...(config.packet ? { packet: config.packet } : {}),
      ...(config.quadrant ? { quadrant: config.quadrant } : {}),
    })
  ) as FlowSnapshot;
}
