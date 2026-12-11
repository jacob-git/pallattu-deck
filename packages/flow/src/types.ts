export type FlowPortDirection = 'in' | 'out';

export type FlowPortSide = 'left' | 'right' | 'top' | 'bottom';

export type FlowLayoutDirection = 'LR' | 'RL' | 'TB' | 'BT';

export type FlowEdgeRouting = 'bezier' | 'orthogonal' | 'straight';

export interface FlowPort {
  id: string;
  label?: string;
  direction: FlowPortDirection;
  side?: FlowPortSide;
  dataType?: string;
  maxConnections?: number;
}

export interface FlowNode {
  id: string;
  label: string;
  type?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  groupId?: string;
  ports?: FlowPort[];
  locked?: boolean;
  data?: Record<string, unknown>;
}

export interface FlowGroup {
  id: string;
  label: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  padding?: number;
  color?: string;
}

export interface FlowEdge {
  id: string;
  sourceNodeId: string;
  sourcePortId?: string;
  targetNodeId: string;
  targetPortId?: string;
  label?: string;
  routing?: FlowEdgeRouting;
  animated?: boolean;
  data?: Record<string, unknown>;
}

export interface FlowGraphConfig {
  schemaVersion: 1;
  id?: string;
  title?: string;
  direction?: FlowLayoutDirection;
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups?: FlowGroup[];
}

export interface FlowValidationIssue {
  path: string;
  code: string;
  message: string;
}

export interface FlowValidationResult {
  valid: boolean;
  issues: FlowValidationIssue[];
}

export interface FlowPortCompatibilityResult {
  compatible: boolean;
  reason?: string;
}

export interface FlowPoint {
  x: number;
  y: number;
}

export interface FlowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FlowPortAnchor {
  nodeId: string;
  portId?: string;
  side: FlowPortSide;
  x: number;
  y: number;
}

export interface FlowRoutedEdge {
  edgeId: string;
  routing: FlowEdgeRouting;
  source: FlowPortAnchor;
  target: FlowPortAnchor;
  points: FlowPoint[];
  svgPath: string;
  labelPosition: FlowPoint;
}

export interface FlowAutoLayoutOptions {
  direction?: FlowLayoutDirection;
  rankGap?: number;
  nodeGap?: number;
  originX?: number;
  originY?: number;
  defaultWidth?: number;
  defaultHeight?: number;
  sweeps?: number;
}

export interface FlowGroupBounds {
  groupId: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  nodeIds: string[];
}

export interface FlowAutoLayoutResult {
  nodes: FlowNode[];
  layers: string[][];
  reversedEdgeIds: string[];
  bounds: FlowRect;
  groupBounds: FlowGroupBounds[];
}
