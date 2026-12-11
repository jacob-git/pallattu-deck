import type {
  FlowEdge,
  FlowEdgeRouting,
  FlowGraphConfig,
  FlowGroup,
  FlowLayoutDirection,
  FlowNode,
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
  minZoom?: number;
  maxZoom?: number;
  viewport?: Partial<FlowViewport>;
  messages?: Partial<FlowMessages>;
  onChange?: (event: FlowChangeEvent) => void;
  onSelect?: (event: FlowSelectionChangeEvent) => void;
  onConnect?: (event: FlowConnectEvent) => void;
  onViewportChange?: (viewport: FlowViewport) => void;
  onError?: (error: Error) => void;
}

export interface PallattuFlowState {
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
  viewport: FlowViewport;
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  canUndo: boolean;
  canRedo: boolean;
}

export interface FlowSnapshot {
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
}

export function cloneFlowSnapshot(snapshot: FlowSnapshot): FlowSnapshot {
  const config: FlowGraphConfig = {
    schemaVersion: 1,
    nodes: snapshot.nodes,
    edges: snapshot.edges,
    groups: snapshot.groups,
  };
  return JSON.parse(
    JSON.stringify({
      nodes: config.nodes,
      edges: config.edges,
      groups: config.groups ?? [],
    })
  ) as FlowSnapshot;
}
