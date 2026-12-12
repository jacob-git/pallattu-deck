import type {
  FlowEdgeLineStyle,
  FlowEdgeMarker,
  FlowNode,
  FlowNodeShape,
} from './types.js';

export const DEFAULT_FLOW_NODE_WIDTH = 180;
export const DEFAULT_FLOW_NODE_HEIGHT = 72;

export const VALID_FLOW_NODE_SHAPES: readonly FlowNodeShape[] = [
  'rect',
  'rounded',
  'stadium',
  'diamond',
  'cylinder',
  'hexagon',
  'circle',
  'entity',
  'class',
];

export const VALID_FLOW_EDGE_LINE_STYLES: readonly FlowEdgeLineStyle[] = [
  'solid',
  'dashed',
  'dotted',
];

export const VALID_FLOW_EDGE_STROKE_WIDTHS = ['normal', 'thick'] as const;

export const FLOW_EDGE_MARKER_TYPES: readonly Exclude<FlowEdgeMarker, 'none'>[] = [
  'arrow',
  'openArrow',
  'openTriangle',
  'diamond',
  'openDiamond',
  'circle',
  'one',
  'many',
  'zeroOrOne',
  'zeroOrMany',
];

export const VALID_FLOW_EDGE_MARKERS: readonly FlowEdgeMarker[] = [
  'none',
  ...FLOW_EDGE_MARKER_TYPES,
];

export function resolveClassNodeLayout(node: FlowNode): {
  headerHeight: number;
  attrHeight: number;
  methodHeight: number;
} {
  const headerHeight = node.stereotype ? 48 : 34;
  const attrCount = node.attributes?.length ?? 0;
  const methodCount = node.methods?.length ?? 0;
  const attrHeight = attrCount > 0 ? attrCount * 20 + 10 : 0;
  const methodHeight = methodCount > 0 ? methodCount * 20 + 10 : 0;
  return { headerHeight, attrHeight, methodHeight };
}

export function resolveNodeSize(
  node: FlowNode,
  defaultWidth = DEFAULT_FLOW_NODE_WIDTH,
  defaultHeight = DEFAULT_FLOW_NODE_HEIGHT
): { width: number; height: number } {
  if (node.shape === 'class') {
    const layout = resolveClassNodeLayout(node);
    const width = node.width !== undefined ? node.width : Math.max(defaultWidth, 232);
    const height =
      node.height !== undefined
        ? node.height
        : Math.max(defaultHeight, layout.headerHeight + layout.attrHeight + layout.methodHeight + 8);
    return { width, height };
  }

  const fieldCount = node.shape === 'entity' ? (node.fields?.length ?? 0) : 0;
  const width =
    node.width !== undefined
      ? node.width
      : fieldCount > 0
        ? Math.max(defaultWidth, 212)
        : defaultWidth;
  const height =
    node.height !== undefined
      ? node.height
      : fieldCount > 0
        ? Math.max(defaultHeight, 42 + fieldCount * 22 + 8)
        : node.subtitle
          ? Math.max(defaultHeight, 78)
          : defaultHeight;
  return { width, height };
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const FUNC_COLOR_RE =
  /^(?:rgb|rgba|hsl|hsla)\(\s*[+-]?\d+(?:\.\d+)?%?(?:\s*,\s*|\s+)[+-]?\d+(?:\.\d+)?%?(?:\s*,\s*|\s+)[+-]?\d+(?:\.\d+)?%?(?:\s*[,/]\s*[+-]?\d*(?:\.\d+)?%?)?\s*\)$/;
const VAR_COLOR_RE = /^var\(\s*--[a-zA-Z0-9_-]+\s*\)$/;

export function sanitizeFlowColor(color: string | undefined): string | undefined {
  if (!color) return undefined;
  const trimmed = color.trim();
  if (HEX_COLOR_RE.test(trimmed) || FUNC_COLOR_RE.test(trimmed) || VAR_COLOR_RE.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function strokeDashArrayForLineStyle(
  lineStyle: FlowEdgeLineStyle | undefined
): string | undefined {
  if (lineStyle === 'dashed') return '7 5';
  if (lineStyle === 'dotted') return '2 4';
  return undefined;
}

export interface NodeShapePrimitive {
  tag: 'rect' | 'polygon' | 'path' | 'ellipse' | 'line';
  attrs: Record<string, string | number>;
  role: 'body' | 'cap' | 'divider';
}

export function getNodeShapePrimitives(
  shape: FlowNodeShape,
  x: number,
  y: number,
  w: number,
  h: number,
  dividerOffsets?: number[]
): NodeShapePrimitive[] {
  if (shape === 'diamond') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const pts = `${cx},${y + 1} ${x + w - 1},${cy} ${cx},${y + h - 1} ${x + 1},${cy}`;
    return [{ tag: 'polygon', attrs: { points: pts }, role: 'body' }];
  }
  if (shape === 'hexagon') {
    const indent = Math.min(20, Math.round(w * 0.16));
    const cy = y + h / 2;
    const pts = `${x + indent},${y + 1} ${x + w - indent},${y + 1} ${x + w - 1},${cy} ${x + w - indent},${y + h - 1} ${x + indent},${y + h - 1} ${x + 1},${cy}`;
    return [{ tag: 'polygon', attrs: { points: pts }, role: 'body' }];
  }
  if (shape === 'cylinder') {
    const ry = Math.max(5, Math.min(10, Math.round(h * 0.16)));
    const rx = Math.max(10, w / 2 - 1);
    const cx = x + w / 2;
    const topCy = y + ry + 1;
    const botY = y + h - ry - 1;
    const leftX = x + 1;
    const rightX = x + w - 1;
    const bodyD = `M ${leftX} ${topCy} A ${rx} ${ry} 0 0 1 ${rightX} ${topCy} L ${rightX} ${botY} A ${rx} ${ry} 0 0 1 ${leftX} ${botY} Z`;
    return [
      { tag: 'path', attrs: { d: bodyD }, role: 'body' },
      { tag: 'ellipse', attrs: { cx, cy: topCy, rx, ry }, role: 'cap' },
    ];
  }
  if (shape === 'circle') {
    return [
      {
        tag: 'ellipse',
        attrs: {
          cx: x + w / 2,
          cy: y + h / 2,
          rx: Math.max(4, w / 2 - 1),
          ry: Math.max(4, h / 2 - 1),
        },
        role: 'body',
      },
    ];
  }
  if (shape === 'entity' || shape === 'class') {
    const offsets = dividerOffsets ?? [Math.min(32, Math.max(24, h - 12))];
    const prims: NodeShapePrimitive[] = [
      { tag: 'rect', attrs: { x, y, width: w, height: h, rx: 8 }, role: 'body' },
    ];
    for (const off of offsets) {
      if (off > 0 && off < h) {
        prims.push({ tag: 'line', attrs: { x1: x, y1: y + off, x2: x + w, y2: y + off }, role: 'divider' });
      }
    }
    return prims;
  }
  const rx = shape === 'stadium' ? Math.round(h / 2) : shape === 'rect' ? 2 : 8;
  return [{ tag: 'rect', attrs: { x, y, width: w, height: h, rx }, role: 'body' }];
}

function escapeXmlAttr(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildNodeShapeSvgElements(
  shape: FlowNodeShape,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  strokeWidth = 1.5,
  strokeDasharray?: string,
  dividerOffsets?: number[]
): string {
  const primitives = getNodeShapePrimitives(shape, x, y, w, h, dividerOffsets);
  return primitives
    .map((prim) => {
      const attrs = Object.entries(prim.attrs)
        .map(([k, v]) => `${k}="${escapeXmlAttr(v)}"`)
        .join(' ');
      const dash = strokeDasharray && prim.role === 'body' ? ` stroke-dasharray="${escapeXmlAttr(strokeDasharray)}"` : '';
      const fillAttr = prim.role === 'divider' ? 'none' : fill;
      return `<${prim.tag} ${attrs} fill="${escapeXmlAttr(fillAttr)}" stroke="${escapeXmlAttr(stroke)}" stroke-width="${strokeWidth}"${dash}/>`;
    })
    .join('');
}

export interface EdgeMarkerPrimitive {
  tag: 'path' | 'circle';
  attrs: Record<string, string | number>;
  fillMode: 'stroke' | 'bg' | 'none';
  strokeMode: 'stroke' | 'none';
  strokeWidth?: number;
}

export interface EdgeMarkerSpec {
  id: Exclude<FlowEdgeMarker, 'none'>;
  refX: number;
  refY: number;
  markerWidth: number;
  markerHeight: number;
  primitives: EdgeMarkerPrimitive[];
}

export function getEdgeMarkerSpec(kind: Exclude<FlowEdgeMarker, 'none'>): EdgeMarkerSpec {
  switch (kind) {
    case 'arrow':
      return {
        id: 'arrow',
        refX: 9,
        refY: 5,
        markerWidth: 8,
        markerHeight: 8,
        primitives: [
          {
            tag: 'path',
            attrs: { d: 'M 0 1 L 10 5 L 0 9 z' },
            fillMode: 'stroke',
            strokeMode: 'none',
          },
        ],
      };
    case 'openArrow':
      return {
        id: 'openArrow',
        refX: 9,
        refY: 5,
        markerWidth: 8,
        markerHeight: 8,
        primitives: [
          {
            tag: 'path',
            attrs: { d: 'M 1 1.5 L 9 5 L 1 8.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
            fillMode: 'none',
            strokeMode: 'stroke',
            strokeWidth: 1.6,
          },
        ],
      };
    case 'openTriangle':
      return {
        id: 'openTriangle',
        refX: 9,
        refY: 5,
        markerWidth: 9,
        markerHeight: 9,
        primitives: [
          {
            tag: 'path',
            attrs: { d: 'M 1 1 L 9 5 L 1 9 Z', 'stroke-linejoin': 'round' },
            fillMode: 'bg',
            strokeMode: 'stroke',
            strokeWidth: 1.5,
          },
        ],
      };
    case 'diamond':
      return {
        id: 'diamond',
        refX: 9,
        refY: 5,
        markerWidth: 9,
        markerHeight: 9,
        primitives: [
          {
            tag: 'path',
            attrs: { d: 'M 0 5 L 5 1 L 10 5 L 5 9 z' },
            fillMode: 'stroke',
            strokeMode: 'none',
          },
        ],
      };
    case 'openDiamond':
      return {
        id: 'openDiamond',
        refX: 9,
        refY: 5,
        markerWidth: 9,
        markerHeight: 9,
        primitives: [
          {
            tag: 'path',
            attrs: { d: 'M 1 5 L 5 1.5 L 9 5 L 5 8.5 Z', 'stroke-linejoin': 'round' },
            fillMode: 'bg',
            strokeMode: 'stroke',
            strokeWidth: 1.5,
          },
        ],
      };
    case 'circle':
      return {
        id: 'circle',
        refX: 8,
        refY: 5,
        markerWidth: 8,
        markerHeight: 8,
        primitives: [
          {
            tag: 'circle',
            attrs: { cx: 5, cy: 5, r: 3.2 },
            fillMode: 'bg',
            strokeMode: 'stroke',
            strokeWidth: 1.5,
          },
        ],
      };
    case 'one':
      return {
        id: 'one',
        refX: 9,
        refY: 5,
        markerWidth: 9,
        markerHeight: 9,
        primitives: [
          {
            tag: 'path',
            attrs: { d: 'M 6 1 L 6 9 M 9 1 L 9 9', 'stroke-linecap': 'round' },
            fillMode: 'none',
            strokeMode: 'stroke',
            strokeWidth: 1.5,
          },
        ],
      };
    case 'many':
      return {
        id: 'many',
        refX: 9,
        refY: 5,
        markerWidth: 9,
        markerHeight: 9,
        primitives: [
          {
            tag: 'path',
            attrs: { d: 'M 0 5 L 10 1 M 0 5 L 10 5 M 0 5 L 10 9', 'stroke-linecap': 'round' },
            fillMode: 'none',
            strokeMode: 'stroke',
            strokeWidth: 1.4,
          },
        ],
      };
    case 'zeroOrOne':
      return {
        id: 'zeroOrOne',
        refX: 9,
        refY: 5,
        markerWidth: 9,
        markerHeight: 9,
        primitives: [
          {
            tag: 'circle',
            attrs: { cx: 3.5, cy: 5, r: 2.3 },
            fillMode: 'bg',
            strokeMode: 'stroke',
            strokeWidth: 1.3,
          },
          {
            tag: 'path',
            attrs: { d: 'M 8 1 L 8 9', 'stroke-linecap': 'round' },
            fillMode: 'none',
            strokeMode: 'stroke',
            strokeWidth: 1.5,
          },
        ],
      };
    case 'zeroOrMany':
      return {
        id: 'zeroOrMany',
        refX: 9,
        refY: 5,
        markerWidth: 9,
        markerHeight: 9,
        primitives: [
          {
            tag: 'circle',
            attrs: { cx: 2.6, cy: 5, r: 2.1 },
            fillMode: 'bg',
            strokeMode: 'stroke',
            strokeWidth: 1.3,
          },
          {
            tag: 'path',
            attrs: { d: 'M 5 5 L 10 1 M 5 5 L 10 5 M 5 5 L 10 9', 'stroke-linecap': 'round' },
            fillMode: 'none',
            strokeMode: 'stroke',
            strokeWidth: 1.4,
          },
        ],
      };
  }
}

export function buildEdgeMarkerSvgDefs(
  idPrefix: string,
  strokeColor: string,
  bgColor: string,
  markers: readonly Exclude<FlowEdgeMarker, 'none'>[] = FLOW_EDGE_MARKER_TYPES
): string {
  const unique = [...new Set(markers)];
  return unique
    .map((kind) => {
      const spec = getEdgeMarkerSpec(kind);
      const body = spec.primitives
        .map((prim) => {
          const attrs = Object.entries(prim.attrs)
            .map(([k, v]) => `${k}="${escapeXmlAttr(v)}"`)
            .join(' ');
          const fill =
            prim.fillMode === 'stroke'
              ? strokeColor
              : prim.fillMode === 'bg'
                ? bgColor
                : 'none';
          const stroke = prim.strokeMode === 'stroke' ? ` stroke="${escapeXmlAttr(strokeColor)}"` : '';
          const sw = prim.strokeWidth !== undefined ? ` stroke-width="${prim.strokeWidth}"` : '';
          return `<${prim.tag} ${attrs} fill="${escapeXmlAttr(fill)}"${stroke}${sw}/>`;
        })
        .join('');
      return (
        `<marker id="${escapeXmlAttr(`${idPrefix}${kind}`)}" viewBox="0 0 10 10" ` +
        `refX="${spec.refX}" refY="${spec.refY}" markerWidth="${spec.markerWidth}" ` +
        `markerHeight="${spec.markerHeight}" orient="auto-start-reverse">${body}</marker>`
      );
    })
    .join('');
}
