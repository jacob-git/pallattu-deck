export type FlowPortDirection = 'in' | 'out';

export type FlowPortSide = 'left' | 'right' | 'top' | 'bottom';

export type FlowLayoutDirection = 'LR' | 'RL' | 'TB' | 'BT';

export type FlowEdgeRouting = 'bezier' | 'orthogonal' | 'straight';

export type FlowNodeShape =
  | 'rect'
  | 'rounded'
  | 'stadium'
  | 'diamond'
  | 'cylinder'
  | 'hexagon'
  | 'circle'
  | 'entity'
  | 'class';

export interface FlowEntityField {
  name: string;
  type?: string;
  key?: 'PK' | 'FK' | 'UK';
  nullable?: boolean;
}

export type FlowClassVisibility = '+' | '-' | '#' | '~';

export interface FlowClassMember {
  name: string;
  type?: string;
  params?: string;
  visibility?: FlowClassVisibility;
  static?: boolean;
}

export type FlowEdgeLineStyle = 'solid' | 'dashed' | 'dotted';

export type FlowEdgeStrokeWidth = 'normal' | 'thick';

export type FlowEdgeMarker =
  | 'none'
  | 'arrow'
  | 'openArrow'
  | 'openTriangle'
  | 'diamond'
  | 'openDiamond'
  | 'circle'
  | 'one'
  | 'many'
  | 'zeroOrOne'
  | 'zeroOrMany';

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
  subtitle?: string;
  type?: string;
  shape?: FlowNodeShape;
  stereotype?: string;
  fields?: FlowEntityField[];
  attributes?: FlowClassMember[];
  methods?: FlowClassMember[];
  color?: string;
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
  sourceLabel?: string;
  targetLabel?: string;
  routing?: FlowEdgeRouting;
  lineStyle?: FlowEdgeLineStyle;
  strokeWidth?: FlowEdgeStrokeWidth;
  markerStart?: FlowEdgeMarker;
  markerEnd?: FlowEdgeMarker;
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
  sourceLabelPosition?: FlowPoint;
  targetLabelPosition?: FlowPoint;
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
  respectGroups?: boolean;
  groupGap?: number;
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
