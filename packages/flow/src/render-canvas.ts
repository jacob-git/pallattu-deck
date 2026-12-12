import {
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_WIDTH,
  computeGraphBounds,
  computeGroupBounds,
} from './layout.js';
import { resolvePortAnchor, routeAllFlowEdges } from './routing.js';
import {
  FLOW_EDGE_MARKER_TYPES,
  getEdgeMarkerSpec,
  getNodeShapePrimitives,
  resolveNodeSize,
  sanitizeFlowColor,
  strokeDashArrayForLineStyle,
} from './shapes.js';
import type {
  FlowEdge,
  FlowGroup,
  FlowLayoutDirection,
  FlowNode,
  FlowNodeShape,
  FlowPoint,
  FlowPortSide,
  FlowRect,
} from './types.js';
import type {
  FlowAlignmentGuide,
  FlowMessages,
  FlowTextDirection,
  FlowTheme,
  FlowViewport,
} from './ui-types.js';

export interface AlignmentSnapResult {
  dx: number;
  dy: number;
  guides: FlowAlignmentGuide[];
}

export interface DraftEdgePreview {
  sourceNodeId: string;
  sourcePortId?: string;
  start: FlowPoint;
  end: FlowPoint;
  valid: boolean;
}

export interface FlowRenderContext {
  nodes: readonly FlowNode[];
  edges: readonly FlowEdge[];
  groups: readonly FlowGroup[];
  direction: FlowLayoutDirection;
  theme: FlowTheme;
  dir: FlowTextDirection;
  editable: boolean;
  showGrid: boolean;
  gridSize: number;
  showMinimap: boolean;
  showToolbar: boolean;
  viewport: FlowViewport;
  viewportSize: { width: number; height: number };
  selectedNodeIds: ReadonlySet<string>;
  selectedEdgeIds: ReadonlySet<string>;
  canUndo: boolean;
  canRedo: boolean;
  messages: FlowMessages;
  guides: readonly FlowAlignmentGuide[];
  draftEdge: DraftEdgePreview | null;
  portCandidates: ReadonlyMap<string, 'valid' | 'invalid'>;
  pendingPortKey?: string | null;
  marqueeRect: FlowRect | null;
}

export interface FlowDomHandles {
  svgIdPrefix: string;
  root: HTMLElement;
  toolbar: HTMLElement;
  viewport: HTMLElement;
  stage: HTMLElement;
  groupsLayer: HTMLElement;
  edgesSvg: SVGSVGElement;
  nodesLayer: HTMLElement;
  marqueeEl: HTMLElement;
  minimap: HTMLElement;
  liveRegion: HTMLElement;
}

let domInstanceCounter = 0;

export function portCandidateKey(nodeId: string, portId: string | undefined): string {
  return `${nodeId}::${portId ?? ''}`;
}

export function computeAlignmentGuides(
  movingNodeIds: ReadonlySet<string>,
  nodes: readonly FlowNode[],
  threshold = 6
): AlignmentSnapResult {
  const moving = nodes.filter((n) => movingNodeIds.has(n.id));
  const stationary = nodes.filter((n) => !movingNodeIds.has(n.id));
  if (moving.length === 0 || stationary.length === 0) {
    return { dx: 0, dy: 0, guides: [] };
  }

  let minMx = Infinity;
  let minMy = Infinity;
  let maxMx = -Infinity;
  let maxMy = -Infinity;
  for (const n of moving) {
    const { width: w, height: h } = resolveNodeSize(n, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
    minMx = Math.min(minMx, n.x);
    minMy = Math.min(minMy, n.y);
    maxMx = Math.max(maxMx, n.x + w);
    maxMy = Math.max(maxMy, n.y + h);
  }
  const mCx = (minMx + maxMx) / 2;
  const mCy = (minMy + maxMy) / 2;
  const xAnchors = [minMx, mCx, maxMx];
  const yAnchors = [minMy, mCy, maxMy];

  let bestDx: number | null = null;
  let bestAbsDx = threshold + 0.001;
  let bestXTarget = 0;
  let bestXStationary: FlowRect | null = null;

  let bestDy: number | null = null;
  let bestAbsDy = threshold + 0.001;
  let bestYTarget = 0;
  let bestYStationary: FlowRect | null = null;

  for (const s of stationary) {
    const { width: sw, height: sh } = resolveNodeSize(s, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
    const sRect: FlowRect = { x: s.x, y: s.y, width: sw, height: sh };
    const sxTargets = [s.x, s.x + sw / 2, s.x + sw];
    const syTargets = [s.y, s.y + sh / 2, s.y + sh];

    for (const ma of xAnchors) {
      for (const st of sxTargets) {
        const diff = st - ma;
        const absDiff = Math.abs(diff);
        if (absDiff <= threshold && absDiff < bestAbsDx) {
          bestAbsDx = absDiff;
          bestDx = diff;
          bestXTarget = st;
          bestXStationary = sRect;
        }
      }
    }

    for (const ma of yAnchors) {
      for (const st of syTargets) {
        const diff = st - ma;
        const absDiff = Math.abs(diff);
        if (absDiff <= threshold && absDiff < bestAbsDy) {
          bestAbsDy = absDiff;
          bestDy = diff;
          bestYTarget = st;
          bestYStationary = sRect;
        }
      }
    }
  }

  const guides: FlowAlignmentGuide[] = [];
  const dx = bestDx ?? 0;
  const dy = bestDy ?? 0;

  if (bestDx !== null && bestXStationary) {
    guides.push({
      orientation: 'vertical',
      position: bestXTarget,
      start: Math.min(minMy + dy, bestXStationary.y) - 16,
      end: Math.max(maxMy + dy, bestXStationary.y + bestXStationary.height) + 16,
    });
  }
  if (bestDy !== null && bestYStationary) {
    guides.push({
      orientation: 'horizontal',
      position: bestYTarget,
      start: Math.min(minMx + dx, bestYStationary.x) - 16,
      end: Math.max(maxMx + dx, bestYStationary.x + bestYStationary.width) + 16,
    });
  }

  return { dx, dy, guides };
}

function defaultSide(direction: FlowLayoutDirection, dir: 'in' | 'out'): FlowPortSide {
  if (direction === 'RL') return dir === 'out' ? 'left' : 'right';
  if (direction === 'TB') return dir === 'out' ? 'bottom' : 'top';
  if (direction === 'BT') return dir === 'out' ? 'top' : 'bottom';
  return dir === 'out' ? 'right' : 'left';
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function createFlowDom(doc: Document): FlowDomHandles {
  const root = doc.createElement('div');
  root.className = 'pf-root';

  const toolbar = doc.createElement('div');
  toolbar.className = 'pf-toolbar';
  toolbar.setAttribute('role', 'toolbar');

  const viewport = doc.createElement('div');
  viewport.className = 'pf-viewport';
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');

  const stage = doc.createElement('div');
  stage.className = 'pf-stage';

  const groupsLayer = doc.createElement('div');
  groupsLayer.className = 'pf-groups-layer';

  const edgesSvg = createSvgEl(doc, 'svg', {
    class: 'pf-edges-svg',
    width: '1',
    height: '1',
    'aria-hidden': 'true',
  });

  const nodesLayer = doc.createElement('div');
  nodesLayer.className = 'pf-nodes-layer';

  stage.appendChild(groupsLayer);
  stage.appendChild(edgesSvg);
  stage.appendChild(nodesLayer);

  const marqueeEl = doc.createElement('div');
  marqueeEl.className = 'pf-marquee';
  marqueeEl.hidden = true;

  const minimap = doc.createElement('div');
  minimap.className = 'pf-minimap';

  const liveRegion = doc.createElement('div');
  liveRegion.className = 'pf-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  viewport.appendChild(stage);
  viewport.appendChild(marqueeEl);
  viewport.appendChild(minimap);

  root.appendChild(toolbar);
  root.appendChild(viewport);
  root.appendChild(liveRegion);

  domInstanceCounter += 1;
  return {
    svgIdPrefix: `pf-m-${domInstanceCounter}-`,
    root,
    toolbar,
    viewport,
    stage,
    groupsLayer,
    edgesSvg,
    nodesLayer,
    marqueeEl,
    minimap,
    liveRegion,
  };
}

function captureFocusKey(root: HTMLElement): string | null {
  const doc = root.ownerDocument;
  const active = doc.activeElement;
  if (!active || !(active instanceof HTMLElement) || !root.contains(active)) {
    return null;
  }
  return active.dataset.pfFocusKey ?? null;
}

function restoreFocusKey(root: HTMLElement, key: string | null): void {
  if (!key) return;
  const escaped = key.replace(/"/g, '\\"');
  const candidate = root.querySelector<HTMLElement>(`[data-pf-focus-key="${escaped}"]`);
  if (candidate && candidate !== root.ownerDocument.activeElement) {
    candidate.focus({ preventScroll: true });
  }
}

function renderToolbar(doc: Document, dom: FlowDomHandles, ctx: FlowRenderContext): void {
  dom.toolbar.hidden = !ctx.showToolbar;
  if (!ctx.showToolbar) return;

  dom.toolbar.setAttribute('aria-label', ctx.messages.toolbarLabel);
  dom.toolbar.replaceChildren();

  const leftGroup = doc.createElement('div');
  leftGroup.className = 'pf-toolbar-group';

  const addButton = (
    parent: HTMLElement,
    action: string,
    label: string,
    disabled = false
  ): void => {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'pf-btn';
    btn.dataset.action = action;
    btn.dataset.pfFocusKey = `toolbar:${action}`;
    btn.textContent = label;
    btn.disabled = disabled;
    parent.appendChild(btn);
  };

  addButton(leftGroup, 'zoom-out', ctx.messages.zoomOut);
  const zoomLabel = doc.createElement('span');
  zoomLabel.className = 'pf-zoom-label';
  zoomLabel.textContent = `${Math.round(ctx.viewport.zoom * 100)}%`;
  leftGroup.appendChild(zoomLabel);
  addButton(leftGroup, 'zoom-in', ctx.messages.zoomIn);
  addButton(leftGroup, 'fit-view', ctx.messages.fitView);

  const rightGroup = doc.createElement('div');
  rightGroup.className = 'pf-toolbar-group';
  addButton(rightGroup, 'auto-layout', ctx.messages.autoLayout, !ctx.editable);
  addButton(rightGroup, 'undo', ctx.messages.undo, !ctx.editable || !ctx.canUndo);
  addButton(rightGroup, 'redo', ctx.messages.redo, !ctx.editable || !ctx.canRedo);
  addButton(rightGroup, 'export-svg', ctx.messages.exportSvg);

  dom.toolbar.appendChild(leftGroup);
  dom.toolbar.appendChild(rightGroup);
}

function renderMinimap(doc: Document, dom: FlowDomHandles, ctx: FlowRenderContext): void {
  dom.minimap.hidden = !ctx.showMinimap;
  if (!ctx.showMinimap) return;

  dom.minimap.setAttribute('role', 'region');
  dom.minimap.setAttribute('aria-label', ctx.messages.minimapLabel);

  const bounds = computeGraphBounds(ctx.nodes, ctx.groups, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
  const pad = 40;
  const minX = bounds.x - pad;
  const minY = bounds.y - pad;
  const worldW = Math.max(240, bounds.width + pad * 2);
  const worldH = Math.max(160, bounds.height + pad * 2);

  dom.minimap.dataset.minX = String(minX);
  dom.minimap.dataset.minY = String(minY);
  dom.minimap.dataset.worldW = String(worldW);
  dom.minimap.dataset.worldH = String(worldH);

  const svg = createSvgEl(doc, 'svg', {
    viewBox: `${minX} ${minY} ${worldW} ${worldH}`,
    preserveAspectRatio: 'xMidYMid meet',
  });

  for (const node of ctx.nodes) {
    const { width: nw, height: nh } = resolveNodeSize(node, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
    svg.appendChild(
      createSvgEl(doc, 'rect', {
        class: 'pf-minimap-node',
        x: node.x,
        y: node.y,
        width: nw,
        height: nh,
        rx: 4,
        'data-selected': ctx.selectedNodeIds.has(node.id) ? 'true' : 'false',
      })
    );
  }

  const vpW = Math.max(40, ctx.viewportSize.width) / Math.max(0.1, ctx.viewport.zoom);
  const vpH = Math.max(40, ctx.viewportSize.height) / Math.max(0.1, ctx.viewport.zoom);
  const vpX = -ctx.viewport.x / Math.max(0.1, ctx.viewport.zoom);
  const vpY = -ctx.viewport.y / Math.max(0.1, ctx.viewport.zoom);

  svg.appendChild(
    createSvgEl(doc, 'rect', {
      class: 'pf-minimap-viewport',
      x: vpX,
      y: vpY,
      width: vpW,
      height: vpH,
    })
  );

  dom.minimap.replaceChildren(svg);
}

export function renderFlowCanvas(dom: FlowDomHandles, ctx: FlowRenderContext): void {
  const doc = dom.root.ownerDocument;
  const focusKey = captureFocusKey(dom.root);

  dom.root.dataset.theme = ctx.theme;
  dom.root.dir = ctx.dir;
  dom.viewport.setAttribute('aria-label', ctx.messages.canvasRegion);
  dom.viewport.dataset.pfGrid = ctx.showGrid ? 'true' : 'false';

  const scaledGrid = Math.max(8, ctx.gridSize * ctx.viewport.zoom);
  dom.viewport.style.backgroundSize = `${scaledGrid}px ${scaledGrid}px`;
  dom.viewport.style.backgroundPosition = `${ctx.viewport.x}px ${ctx.viewport.y}px`;
  dom.stage.style.transform = `translate(${ctx.viewport.x}px, ${ctx.viewport.y}px) scale(${ctx.viewport.zoom})`;

  renderToolbar(doc, dom, ctx);

  // Groups
  dom.groupsLayer.replaceChildren();
  const groupBounds = computeGroupBounds(ctx.nodes, ctx.groups, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
  for (const gb of groupBounds) {
    const groupEl = doc.createElement('div');
    groupEl.className = 'pf-group';
    groupEl.dataset.groupId = gb.groupId;
    groupEl.style.left = `${gb.x}px`;
    groupEl.style.top = `${gb.y}px`;
    groupEl.style.width = `${gb.width}px`;
    groupEl.style.height = `${gb.height}px`;

    const labelEl = doc.createElement('span');
    labelEl.className = 'pf-group-label';
    labelEl.textContent = gb.label;
    groupEl.appendChild(labelEl);
    dom.groupsLayer.appendChild(groupEl);
  }

  // Edges SVG + Draft + Guides
  dom.edgesSvg.replaceChildren();
  const defs = createSvgEl(doc, 'defs');
  const appendMarkerSet = (idSuffix: string, strokeColor: string): void => {
    for (const kind of FLOW_EDGE_MARKER_TYPES) {
      const spec = getEdgeMarkerSpec(kind);
      const markerEl = createSvgEl(doc, 'marker', {
        id: `${dom.svgIdPrefix}${idSuffix}${kind}`,
        viewBox: '0 0 10 10',
        refX: spec.refX,
        refY: spec.refY,
        markerWidth: spec.markerWidth,
        markerHeight: spec.markerHeight,
        orient: 'auto-start-reverse',
      });
      for (const prim of spec.primitives) {
        const fill =
          prim.fillMode === 'stroke'
            ? strokeColor
            : prim.fillMode === 'bg'
              ? 'var(--pf-bg)'
              : 'none';
        const attrs: Record<string, string | number> = {
          ...prim.attrs,
          fill,
        };
        if (prim.strokeMode === 'stroke') attrs.stroke = strokeColor;
        if (prim.strokeWidth !== undefined) attrs['stroke-width'] = prim.strokeWidth;
        markerEl.appendChild(createSvgEl(doc, prim.tag, attrs));
      }
      defs.appendChild(markerEl);
    }
  };
  appendMarkerSet('', 'var(--pf-edge-stroke)');
  appendMarkerSet('sel-', 'var(--pf-edge-selected)');
  dom.edgesSvg.appendChild(defs);

  const renderEdgePillLabel = (
    g: SVGGElement,
    text: string,
    pos: FlowPoint,
    extraClass?: string
  ): void => {
    const textWidth = Math.max(24, text.length * 7 + 12);
    g.appendChild(
      createSvgEl(doc, 'rect', {
        class: extraClass ? `pf-edge-label-bg ${extraClass}` : 'pf-edge-label-bg',
        x: pos.x - textWidth / 2,
        y: pos.y - 10,
        width: textWidth,
        height: 20,
        rx: 4,
      })
    );
    const labelEl = createSvgEl(doc, 'text', {
      class: 'pf-edge-label',
      x: pos.x,
      y: pos.y,
    });
    labelEl.textContent = text;
    g.appendChild(labelEl);
  };

  const routed = routeAllFlowEdges(ctx.nodes, ctx.edges, { direction: ctx.direction });
  const edgeById = new Map(ctx.edges.map((e) => [e.id, e]));
  for (const r of routed) {
    const edge = edgeById.get(r.edgeId);
    const selected = ctx.selectedEdgeIds.has(r.edgeId);
    const lineStyle = edge?.lineStyle ?? 'solid';
    const strokeWidth = edge?.strokeWidth ?? 'normal';
    const markerStart = edge?.markerStart ?? 'none';
    const markerEnd = edge?.markerEnd ?? 'arrow';
    const g = createSvgEl(doc, 'g', {
      class: 'pf-edge-group',
      'data-edge-id': r.edgeId,
      'data-selected': selected ? 'true' : 'false',
      'data-animated': edge?.animated ? 'true' : 'false',
      'data-line-style': lineStyle,
      'data-stroke-width': strokeWidth,
      'data-marker-start': markerStart,
      'data-marker-end': markerEnd,
    });

    g.appendChild(
      createSvgEl(doc, 'path', {
        class: 'pf-edge-hit',
        d: r.svgPath,
        'data-edge-id': r.edgeId,
      })
    );
    const pathAttrs: Record<string, string | number> = {
      class: 'pf-edge-path',
      d: r.svgPath,
    };
    const dashArray = !edge?.animated ? strokeDashArrayForLineStyle(lineStyle) : undefined;
    if (dashArray) pathAttrs['stroke-dasharray'] = dashArray;
    const selPrefix = selected ? 'sel-' : '';
    if (markerStart !== 'none') {
      pathAttrs['marker-start'] = `url(#${dom.svgIdPrefix}${selPrefix}${markerStart})`;
    }
    if (markerEnd !== 'none') {
      pathAttrs['marker-end'] = `url(#${dom.svgIdPrefix}${selPrefix}${markerEnd})`;
    }
    g.appendChild(createSvgEl(doc, 'path', pathAttrs));

    if (edge?.label) {
      renderEdgePillLabel(g, edge.label, r.labelPosition);
    }
    if (edge?.sourceLabel && r.sourceLabelPosition) {
      renderEdgePillLabel(g, edge.sourceLabel, r.sourceLabelPosition, 'pf-edge-end-label-bg');
    }
    if (edge?.targetLabel && r.targetLabelPosition) {
      renderEdgePillLabel(g, edge.targetLabel, r.targetLabelPosition, 'pf-edge-end-label-bg');
    }

    dom.edgesSvg.appendChild(g);
  }

  for (const guide of ctx.guides) {
    dom.edgesSvg.appendChild(
      createSvgEl(doc, 'line', {
        class: 'pf-guide-line',
        'data-guide-orientation': guide.orientation,
        x1: guide.orientation === 'vertical' ? guide.position : guide.start,
        y1: guide.orientation === 'vertical' ? guide.start : guide.position,
        x2: guide.orientation === 'vertical' ? guide.position : guide.end,
        y2: guide.orientation === 'vertical' ? guide.end : guide.position,
      })
    );
  }

  if (ctx.draftEdge) {
    const dx = Math.max(40, Math.abs(ctx.draftEdge.end.x - ctx.draftEdge.start.x) * 0.5);
    const d = `M ${ctx.draftEdge.start.x} ${ctx.draftEdge.start.y} C ${ctx.draftEdge.start.x + dx} ${ctx.draftEdge.start.y}, ${ctx.draftEdge.end.x - dx} ${ctx.draftEdge.end.y}, ${ctx.draftEdge.end.x} ${ctx.draftEdge.end.y}`;
    dom.edgesSvg.appendChild(
      createSvgEl(doc, 'path', {
        class: 'pf-draft-edge',
        d,
        'data-valid': ctx.draftEdge.valid ? 'true' : 'false',
      })
    );
  }

  // Nodes & Ports
  dom.nodesLayer.replaceChildren();
  const vectorShapes = new Set<FlowNodeShape>(['diamond', 'hexagon', 'cylinder', 'circle']);
  for (const node of ctx.nodes) {
    const { width: nw, height: nh } = resolveNodeSize(node, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
    const selected = ctx.selectedNodeIds.has(node.id);
    const shape: FlowNodeShape = node.shape ?? 'rounded';
    const accentColor = sanitizeFlowColor(node.color);

    const card = doc.createElement('div');
    card.className = 'pf-node';
    card.tabIndex = 0;
    card.dataset.nodeId = node.id;
    card.dataset.pfFocusKey = `node:${node.id}`;
    card.dataset.selected = selected ? 'true' : 'false';
    card.dataset.locked = node.locked ? 'true' : 'false';
    card.dataset.shape = shape;
    if (accentColor) {
      card.dataset.hasColor = 'true';
      card.style.setProperty('--pf-node-accent', accentColor);
    }
    card.setAttribute('role', 'button');
    card.setAttribute('aria-roledescription', ctx.messages.nodeAriaRoleDescription);
    card.setAttribute('aria-pressed', selected ? 'true' : 'false');
    card.setAttribute('aria-label', node.label);
    card.style.left = `${node.x}px`;
    card.style.top = `${node.y}px`;
    card.style.width = `${nw}px`;
    card.style.height = `${nh}px`;

    if (vectorShapes.has(shape)) {
      const shapeSvg = createSvgEl(doc, 'svg', {
        class: 'pf-node-shape-svg',
        viewBox: `0 0 ${nw} ${nh}`,
        'aria-hidden': 'true',
      });
      for (const prim of getNodeShapePrimitives(shape, 0, 0, nw, nh)) {
        shapeSvg.appendChild(
          createSvgEl(doc, prim.tag, {
            class: 'pf-shape-prim',
            'data-role': prim.role,
            ...prim.attrs,
          })
        );
      }
      card.appendChild(shapeSvg);
    }

    if (shape === 'entity') {
      const header = doc.createElement('div');
      header.className = 'pf-entity-header';
      const titleEl = doc.createElement('div');
      titleEl.className = 'pf-node-title';
      titleEl.textContent = node.label;
      header.appendChild(titleEl);
      if (node.type) {
        const typeBadge = doc.createElement('span');
        typeBadge.className = 'pf-node-type';
        typeBadge.textContent = node.type;
        header.appendChild(typeBadge);
      }
      card.appendChild(header);

      const fieldsList = doc.createElement('div');
      fieldsList.className = 'pf-entity-fields';
      for (const field of node.fields ?? []) {
        const row = doc.createElement('div');
        row.className = 'pf-entity-field-row';
        const left = doc.createElement('span');
        left.className = 'pf-entity-field-left';
        if (field.key) {
          const keyBadge = doc.createElement('span');
          keyBadge.className = 'pf-entity-key';
          keyBadge.textContent = field.key;
          left.appendChild(keyBadge);
        }
        const nameSpan = doc.createElement('span');
        nameSpan.className = 'pf-entity-name';
        nameSpan.textContent = field.name;
        left.appendChild(nameSpan);
        row.appendChild(left);

        if (field.type) {
          const typeSpan = doc.createElement('span');
          typeSpan.className = 'pf-entity-type';
          typeSpan.textContent = field.nullable ? `${field.type}?` : field.type;
          row.appendChild(typeSpan);
        }
        fieldsList.appendChild(row);
      }
      card.appendChild(fieldsList);
    } else if (shape === 'class') {
      const header = doc.createElement('div');
      header.className = 'pf-class-header';
      if (node.stereotype) {
        const stereoEl = doc.createElement('div');
        stereoEl.className = 'pf-class-stereotype';
        stereoEl.textContent = `<<${node.stereotype}>>`;
        header.appendChild(stereoEl);
      }
      const titleEl = doc.createElement('div');
      titleEl.className = 'pf-node-title';
      titleEl.textContent = node.label;
      header.appendChild(titleEl);
      card.appendChild(header);

      const renderMemberList = (
        members: NonNullable<FlowNode['attributes']>,
        isMethod: boolean
      ): void => {
        if (members.length === 0) return;
        const section = doc.createElement('div');
        section.className = 'pf-class-section';
        for (const mem of members) {
          const row = doc.createElement('div');
          row.className = 'pf-class-member';
          if (mem.static) row.dataset.static = 'true';
          const vis = doc.createElement('span');
          vis.className = 'pf-class-vis';
          vis.textContent = mem.visibility ?? '+';
          row.appendChild(vis);

          const nameSpan = doc.createElement('span');
          nameSpan.className = 'pf-class-member-name';
          const sig = isMethod ? `${mem.name}(${mem.params ?? ''})` : mem.name;
          nameSpan.textContent = mem.type ? `${sig}: ${mem.type}` : sig;
          row.appendChild(nameSpan);
          section.appendChild(row);
        }
        card.appendChild(section);
      };

      renderMemberList(node.attributes ?? [], false);
      renderMemberList(node.methods ?? [], true);
    } else {
      const content = doc.createElement('div');
      content.className = 'pf-node-content';

      const titleEl = doc.createElement('div');
      titleEl.className = 'pf-node-title';
      titleEl.textContent = node.label;
      content.appendChild(titleEl);

      if (node.subtitle) {
        const subEl = doc.createElement('div');
        subEl.className = 'pf-node-subtitle';
        subEl.textContent = node.subtitle;
        content.appendChild(subEl);
      }

      if (node.type || node.locked) {
        const metaEl = doc.createElement('div');
        metaEl.className = 'pf-node-meta';
        if (node.type) {
          const typeBadge = doc.createElement('span');
          typeBadge.className = 'pf-node-type';
          typeBadge.textContent = node.type;
          metaEl.appendChild(typeBadge);
        }
        if (node.locked) {
          const lockEl = doc.createElement('span');
          lockEl.className = 'pf-node-lock';
          lockEl.textContent = 'Locked';
          metaEl.appendChild(lockEl);
        }
        content.appendChild(metaEl);
      }

      card.appendChild(content);
    }

    for (const port of node.ports ?? []) {
      const anchor = resolvePortAnchor(
        node,
        port.id,
        defaultSide(ctx.direction, port.direction),
        DEFAULT_NODE_WIDTH,
        DEFAULT_NODE_HEIGHT
      );
      const portBtn = doc.createElement('button');
      portBtn.type = 'button';
      portBtn.className = 'pf-port';
      portBtn.dataset.nodeId = node.id;
      portBtn.dataset.portId = port.id;
      portBtn.dataset.portDir = port.direction;
      portBtn.dataset.pfFocusKey = `port:${node.id}:${port.id}`;
      if (port.dataType) portBtn.dataset.portType = port.dataType;
      const pKey = portCandidateKey(node.id, port.id);
      const isPending = ctx.pendingPortKey === pKey;
      portBtn.setAttribute('aria-pressed', isPending ? 'true' : 'false');
      if (isPending) {
        portBtn.dataset.portPending = 'true';
      }
      const candidate = ctx.portCandidates.get(pKey);
      if (candidate) {
        portBtn.dataset.portCandidate = candidate;
      }
      portBtn.style.left = `${anchor.x - node.x}px`;
      portBtn.style.top = `${anchor.y - node.y}px`;
      const ariaPortLabel = ctx.messages.portLabel
        .replace('{direction}', port.direction)
        .replace('{label}', port.label ?? port.id);
      portBtn.setAttribute('aria-label', ariaPortLabel);
      portBtn.title = port.dataType ? `${port.label ?? port.id} (${port.dataType})` : (port.label ?? port.id);
      card.appendChild(portBtn);
    }

    dom.nodesLayer.appendChild(card);
  }

  // Marquee selection rectangle
  if (ctx.marqueeRect) {
    dom.marqueeEl.hidden = false;
    dom.marqueeEl.style.left = `${ctx.marqueeRect.x}px`;
    dom.marqueeEl.style.top = `${ctx.marqueeRect.y}px`;
    dom.marqueeEl.style.width = `${ctx.marqueeRect.width}px`;
    dom.marqueeEl.style.height = `${ctx.marqueeRect.height}px`;
  } else {
    dom.marqueeEl.hidden = true;
  }

  renderMinimap(doc, dom, ctx);
  restoreFocusKey(dom.root, focusKey);
}
