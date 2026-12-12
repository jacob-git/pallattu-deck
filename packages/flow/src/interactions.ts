import { DEFAULT_NODE_HEIGHT, DEFAULT_NODE_WIDTH } from './layout.js';
import { computeAlignmentGuides, portCandidateKey, type DraftEdgePreview, type FlowDomHandles } from './render-canvas.js';
import { resolvePortAnchor } from './routing.js';
import { resolveNodeSize } from './shapes.js';
import type { FlowEdge, FlowLayoutDirection, FlowNode, FlowPoint, FlowPortSide, FlowRect } from './types.js';
import type { FlowAlignmentGuide, FlowViewport } from './ui-types.js';
import { canConnectPorts } from './validate.js';

export interface FlowInteractionCallbacks {
  getState: () => {
    nodes: FlowNode[];
    edges: FlowEdge[];
    direction: FlowLayoutDirection;
    editable: boolean;
    snapToGrid: boolean;
    gridSize: number;
    minZoom: number;
    maxZoom: number;
    viewport: FlowViewport;
    selectedNodeIds: Set<string>;
    selectedEdgeIds: Set<string>;
  };
  setPreview: (preview: {
    guides?: FlowAlignmentGuide[];
    draftEdge?: DraftEdgePreview | null;
    portCandidates?: Map<string, 'valid' | 'invalid'>;
    pendingPortKey?: string | null;
    marqueeRect?: FlowRect | null;
  }) => void;
  setViewport: (viewport: FlowViewport) => void;
  setSelection: (nodeIds: string[], edgeIds: string[]) => void;
  beginDragHistory: () => void;
  moveNodes: (updates: ReadonlyMap<string, FlowPoint>, commit: boolean, action: 'move' | 'keyboard') => void;
  cancelPendingHistory: () => void;
  connectPorts: (sourceNodeId: string, sourcePortId: string | undefined, targetNodeId: string, targetPortId: string | undefined) => void;
  rejectPortConnection: (reason: string) => void;
  announceStatus?: (message: string) => void;
  announceLockedNode: (label: string) => void;
  deleteSelection: () => void;
  undo: () => void;
  redo: () => void;
  zoomBy: (factor: number, focalClientPoint?: FlowPoint) => void;
  fitView: () => void;
  autoLayout: () => void;
  exportSvg: () => void;
  toggleMinimap: () => void;
  toggleFullscreen: () => void;
  isFullscreen: () => boolean;
}

type DragSession =
  | {
      kind: 'pan';
      startClient: FlowPoint;
      startViewport: FlowViewport;
    }
  | {
      kind: 'marquee';
      startScreen: FlowPoint;
      currentScreen: FlowPoint;
    }
  | {
      kind: 'node';
      startClient: FlowPoint;
      initialPositions: Map<string, FlowPoint>;
      moved: boolean;
    }
  | {
      kind: 'connect';
      sourceNodeId: string;
      sourcePortId: string | undefined;
      startClient: FlowPoint;
      moved: boolean;
      startWorld: FlowPoint;
      currentWorld: FlowPoint;
      hoveredTarget: { nodeId: string; portId: string | undefined; valid: boolean; reason?: string } | null;
      candidates: Map<string, 'valid' | 'invalid'>;
    }
  | {
      kind: 'minimap';
    };

function defaultSide(direction: FlowLayoutDirection, dir: 'in' | 'out'): FlowPortSide {
  if (direction === 'RL') return dir === 'out' ? 'left' : 'right';
  if (direction === 'TB') return dir === 'out' ? 'bottom' : 'top';
  if (direction === 'BT') return dir === 'out' ? 'top' : 'bottom';
  return dir === 'out' ? 'right' : 'left';
}

export function attachFlowInteractions(
  dom: FlowDomHandles,
  cb: FlowInteractionCallbacks
): () => void {
  let drag: DragSession | null = null;
  let pendingConnect: {
    sourceNodeId: string;
    sourcePortId: string | undefined;
  } | null = null;
  const win = dom.root.ownerDocument.defaultView;

  const computePortCandidates = (
    s: ReturnType<FlowInteractionCallbacks['getState']>,
    sourceNodeId: string,
    sourcePortId: string | undefined
  ): Map<string, 'valid' | 'invalid'> => {
    const sourceNode = s.nodes.find((n) => n.id === sourceNodeId);
    const sourcePort = sourceNode?.ports?.find((p) => p.id === sourcePortId);
    const candidates = new Map<string, 'valid' | 'invalid'>();
    for (const n of s.nodes) {
      for (const p of n.ports ?? []) {
        if (n.id === sourceNodeId && p.id === sourcePortId) continue;
        const res =
          sourcePort?.direction === 'in'
            ? canConnectPorts(s.nodes, s.edges, n.id, p.id, sourceNodeId, sourcePortId)
            : canConnectPorts(s.nodes, s.edges, sourceNodeId, sourcePortId, n.id, p.id);
        candidates.set(portCandidateKey(n.id, p.id), res.compatible ? 'valid' : 'invalid');
      }
    }
    return candidates;
  };

  const commitPortConnection = (
    s: ReturnType<FlowInteractionCallbacks['getState']>,
    sourceNodeId: string,
    sourcePortId: string | undefined,
    targetNodeId: string,
    targetPortId: string | undefined
  ): void => {
    const srcNode = s.nodes.find((n) => n.id === sourceNodeId);
    const srcPort = srcNode?.ports?.find((p) => p.id === sourcePortId);
    const res =
      srcPort?.direction === 'in'
        ? canConnectPorts(s.nodes, s.edges, targetNodeId, targetPortId, sourceNodeId, sourcePortId)
        : canConnectPorts(s.nodes, s.edges, sourceNodeId, sourcePortId, targetNodeId, targetPortId);
    if (!res.compatible) {
      cb.rejectPortConnection(res.reason ?? 'Ports are incompatible.');
      return;
    }
    if (srcPort?.direction === 'in') {
      cb.connectPorts(targetNodeId, targetPortId, sourceNodeId, sourcePortId);
    } else {
      cb.connectPorts(sourceNodeId, sourcePortId, targetNodeId, targetPortId);
    }
  };

  const clearPendingConnect = (announceCancelled = false): void => {
    if (!pendingConnect) return;
    pendingConnect = null;
    cb.setPreview({ draftEdge: null, portCandidates: new Map(), pendingPortKey: null });
    if (announceCancelled) {
      cb.announceStatus?.('Connection cancelled.');
    }
  };

  const activatePortForConnect = (
    s: ReturnType<FlowInteractionCallbacks['getState']>,
    nodeId: string,
    portId: string | undefined
  ): void => {
    if (!s.editable) return;
    if (!pendingConnect) {
      const candidates = computePortCandidates(s, nodeId, portId);
      pendingConnect = { sourceNodeId: nodeId, sourcePortId: portId };
      cb.setPreview({
        draftEdge: null,
        portCandidates: candidates,
        pendingPortKey: portCandidateKey(nodeId, portId),
      });
      cb.announceStatus?.('Connection started. Activate a compatible target port or press Escape to cancel.');
      return;
    }
    if (pendingConnect.sourceNodeId === nodeId && pendingConnect.sourcePortId === portId) {
      clearPendingConnect(true);
      return;
    }
    const src = pendingConnect;
    pendingConnect = null;
    cb.setPreview({ draftEdge: null, portCandidates: new Map(), pendingPortKey: null });
    commitPortConnection(s, src.sourceNodeId, src.sourcePortId, nodeId, portId);
  };

  const clientToViewport = (clientX: number, clientY: number): FlowPoint => {
    const rect = dom.viewport.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const clientToWorld = (clientX: number, clientY: number, vp: FlowViewport): FlowPoint => {
    const local = clientToViewport(clientX, clientY);
    return {
      x: (local.x - vp.x) / vp.zoom,
      y: (local.y - vp.y) / vp.zoom,
    };
  };

  const snapValue = (v: number, snapToGrid: boolean, gridSize: number): number => {
    if (!snapToGrid || gridSize <= 1) return Math.round(v);
    return Math.round(v / gridSize) * gridSize;
  };

  const panMinimapToClient = (clientX: number, clientY: number): void => {
    const rect = dom.minimap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const minX = Number(dom.minimap.dataset.minX ?? '0');
    const minY = Number(dom.minimap.dataset.minY ?? '0');
    const worldW = Number(dom.minimap.dataset.worldW ?? '800');
    const worldH = Number(dom.minimap.dataset.worldH ?? '600');
    const rx = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const ry = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const worldX = minX + rx * worldW;
    const worldY = minY + ry * worldH;
    const vpRect = dom.viewport.getBoundingClientRect();
    const s = cb.getState();
    cb.setViewport({
      zoom: s.viewport.zoom,
      x: vpRect.width / 2 - worldX * s.viewport.zoom,
      y: vpRect.height / 2 - worldY * s.viewport.zoom,
    });
  };

  const onToolbarClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('button[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;
    if (action === 'zoom-in') cb.zoomBy(1.15);
    else if (action === 'zoom-out') cb.zoomBy(1 / 1.15);
    else if (action === 'fit-view') cb.fitView();
    else if (action === 'auto-layout') cb.autoLayout();
    else if (action === 'undo') cb.undo();
    else if (action === 'redo') cb.redo();
    else if (action === 'export-svg') cb.exportSvg();
    else if (action === 'toggle-minimap') cb.toggleMinimap();
    else if (action === 'toggle-fullscreen') cb.toggleFullscreen();
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 1) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (dom.minimap.contains(target)) {
      e.preventDefault();
      drag = { kind: 'minimap' };
      panMinimapToClient(e.clientX, e.clientY);
      return;
    }

    const s = cb.getState();

    const portBtn = target.closest<HTMLElement>('.pf-port');
    if (portBtn && e.button === 0 && s.editable) {
      e.preventDefault();
      e.stopPropagation();
      const sourceNodeId = portBtn.dataset.nodeId;
      const sourcePortId = portBtn.dataset.portId;
      if (!sourceNodeId) return;
      const sourceNode = s.nodes.find((n) => n.id === sourceNodeId);
      if (!sourceNode) return;
      const sourcePort = sourceNode.ports?.find((p) => p.id === sourcePortId);
      const anchor = resolvePortAnchor(
        sourceNode,
        sourcePortId,
        defaultSide(s.direction, sourcePort?.direction ?? 'out'),
        DEFAULT_NODE_WIDTH,
        DEFAULT_NODE_HEIGHT
      );

      const candidates = computePortCandidates(s, sourceNodeId, sourcePortId);

      const startWorld = { x: anchor.x, y: anchor.y };
      const currentWorld = clientToWorld(e.clientX, e.clientY, s.viewport);
      drag = {
        kind: 'connect',
        sourceNodeId,
        sourcePortId,
        startClient: { x: e.clientX, y: e.clientY },
        moved: false,
        startWorld,
        currentWorld,
        hoveredTarget: null,
        candidates,
      };
      cb.setPreview({
        portCandidates: candidates,
        pendingPortKey: pendingConnect
          ? portCandidateKey(pendingConnect.sourceNodeId, pendingConnect.sourcePortId)
          : portCandidateKey(sourceNodeId, sourcePortId),
        draftEdge: null,
      });
      return;
    }

    clearPendingConnect();

    const nodeCard = target.closest<HTMLElement>('.pf-node');
    if (nodeCard && e.button === 0) {
      e.preventDefault();
      const nodeId = nodeCard.dataset.nodeId;
      if (!nodeId) return;
      const node = s.nodes.find((n) => n.id === nodeId);
      if (!node) return;

      nodeCard.focus({ preventScroll: true });

      const nextSelected = new Set(s.selectedNodeIds);
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        if (nextSelected.has(nodeId)) nextSelected.delete(nodeId);
        else nextSelected.add(nodeId);
      } else if (!nextSelected.has(nodeId)) {
        nextSelected.clear();
        nextSelected.add(nodeId);
      }
      cb.setSelection([...nextSelected], []);

      if (!s.editable || node.locked) {
        if (node.locked && s.editable) cb.announceLockedNode(node.label);
        return;
      }

      const initialPositions = new Map<string, FlowPoint>();
      for (const id of nextSelected) {
        const candidate = s.nodes.find((n) => n.id === id);
        if (candidate && !candidate.locked) {
          initialPositions.set(id, { x: candidate.x, y: candidate.y });
        }
      }
      if (initialPositions.size === 0) return;

      cb.beginDragHistory();
      drag = {
        kind: 'node',
        startClient: { x: e.clientX, y: e.clientY },
        initialPositions,
        moved: false,
      };
      return;
    }

    const edgeHit = target.closest<SVGElement>('[data-edge-id]');
    if (edgeHit && e.button === 0) {
      e.preventDefault();
      const edgeId = edgeHit.dataset.edgeId;
      if (edgeId) {
        cb.setSelection([], [edgeId]);
        dom.viewport.focus({ preventScroll: true });
      }
      return;
    }

    dom.viewport.focus({ preventScroll: true });

    if (e.shiftKey && e.button === 0) {
      e.preventDefault();
      const p = clientToViewport(e.clientX, e.clientY);
      drag = { kind: 'marquee', startScreen: p, currentScreen: p };
      cb.setPreview({ marqueeRect: { x: p.x, y: p.y, width: 0, height: 0 } });
      return;
    }

    if (e.button === 0 && !e.shiftKey) {
      cb.setSelection([], []);
    }
    e.preventDefault();
    drag = {
      kind: 'pan',
      startClient: { x: e.clientX, y: e.clientY },
      startViewport: { ...s.viewport },
    };
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!drag) return;
    const s = cb.getState();

    if (drag.kind === 'minimap') {
      panMinimapToClient(e.clientX, e.clientY);
      return;
    }

    if (drag.kind === 'pan') {
      cb.setViewport({
        zoom: drag.startViewport.zoom,
        x: drag.startViewport.x + (e.clientX - drag.startClient.x),
        y: drag.startViewport.y + (e.clientY - drag.startClient.y),
      });
      return;
    }

    if (drag.kind === 'marquee') {
      drag.currentScreen = clientToViewport(e.clientX, e.clientY);
      const x = Math.min(drag.startScreen.x, drag.currentScreen.x);
      const y = Math.min(drag.startScreen.y, drag.currentScreen.y);
      const width = Math.abs(drag.currentScreen.x - drag.startScreen.x);
      const height = Math.abs(drag.currentScreen.y - drag.startScreen.y);
      cb.setPreview({ marqueeRect: { x, y, width, height } });
      return;
    }

    if (drag.kind === 'node') {
      const dxWorld = (e.clientX - drag.startClient.x) / s.viewport.zoom;
      const dyWorld = (e.clientY - drag.startClient.y) / s.viewport.zoom;
      if (Math.abs(dxWorld) > 0.5 || Math.abs(dyWorld) > 0.5) {
        drag.moved = true;
      }

      const draftPositions = new Map<string, FlowPoint>();
      const movedIds = new Set<string>();
      const previewNodes: FlowNode[] = [];
      for (const n of s.nodes) {
        const init = drag.initialPositions.get(n.id);
        if (init) {
          movedIds.add(n.id);
          const snappedX = snapValue(init.x + dxWorld, s.snapToGrid, s.gridSize);
          const snappedY = snapValue(init.y + dyWorld, s.snapToGrid, s.gridSize);
          draftPositions.set(n.id, { x: snappedX, y: snappedY });
          previewNodes.push({ ...n, x: snappedX, y: snappedY });
        } else {
          previewNodes.push(n);
        }
      }

      const align = computeAlignmentGuides(movedIds, previewNodes, 6);
      if (align.dx !== 0 || align.dy !== 0) {
        for (const [id, pt] of draftPositions.entries()) {
          draftPositions.set(id, { x: Math.round(pt.x + align.dx), y: Math.round(pt.y + align.dy) });
        }
      }
      cb.setPreview({ guides: align.guides });
      cb.moveNodes(draftPositions, false, 'move');
      return;
    }

    if (drag.kind === 'connect') {
      const connectDrag = drag;
      const dist = Math.hypot(e.clientX - connectDrag.startClient.x, e.clientY - connectDrag.startClient.y);
      if (!connectDrag.moved && dist >= 4) {
        connectDrag.moved = true;
      }
      if (!connectDrag.moved) return;
      const worldPt = clientToWorld(e.clientX, e.clientY, s.viewport);
      connectDrag.currentWorld = worldPt;

      const doc = dom.root.ownerDocument;
      const under = doc.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const portEl = under?.closest<HTMLElement>('.pf-port') ?? null;

      let hovered: typeof connectDrag.hoveredTarget = null;
      let snapEnd = worldPt;
      let valid = true;

      if (portEl && portEl.dataset.nodeId) {
        const targetNodeId = portEl.dataset.nodeId;
        const targetPortId = portEl.dataset.portId;
        const srcNode = s.nodes.find((n) => n.id === connectDrag.sourceNodeId);
        const srcPort = srcNode?.ports?.find((p) => p.id === connectDrag.sourcePortId);
        const res =
          srcPort?.direction === 'in'
            ? canConnectPorts(
                s.nodes,
                s.edges,
                targetNodeId,
                targetPortId,
                connectDrag.sourceNodeId,
                connectDrag.sourcePortId
              )
            : canConnectPorts(
                s.nodes,
                s.edges,
                connectDrag.sourceNodeId,
                connectDrag.sourcePortId,
                targetNodeId,
                targetPortId
              );
        valid = res.compatible;
        hovered = { nodeId: targetNodeId, portId: targetPortId, valid: res.compatible, reason: res.reason };
        const tgtNode = s.nodes.find((n) => n.id === targetNodeId);
        const tgtPort = tgtNode?.ports?.find((p) => p.id === targetPortId);
        if (tgtNode) {
          const anchor = resolvePortAnchor(
            tgtNode,
            targetPortId,
            defaultSide(s.direction, tgtPort?.direction ?? 'in'),
            DEFAULT_NODE_WIDTH,
            DEFAULT_NODE_HEIGHT
          );
          snapEnd = { x: anchor.x, y: anchor.y };
        }
      }

      connectDrag.hoveredTarget = hovered;
      cb.setPreview({
        portCandidates: connectDrag.candidates,
        draftEdge: {
          sourceNodeId: connectDrag.sourceNodeId,
          sourcePortId: connectDrag.sourcePortId,
          start: connectDrag.startWorld,
          end: snapEnd,
          valid,
        },
      });
    }
  };

  const onPointerUp = (): void => {
    if (!drag) return;
    const session = drag;
    drag = null;
    const s = cb.getState();

    if (session.kind === 'node') {
      cb.setPreview({ guides: [] });
      if (session.moved) {
        const finalMap = new Map<string, FlowPoint>();
        for (const id of session.initialPositions.keys()) {
          const current = s.nodes.find((n) => n.id === id);
          if (current) finalMap.set(id, { x: current.x, y: current.y });
        }
        cb.moveNodes(finalMap, true, 'move');
      } else {
        cb.cancelPendingHistory();
      }
      return;
    }

    if (session.kind === 'marquee') {
      const rx = Math.min(session.startScreen.x, session.currentScreen.x);
      const ry = Math.min(session.startScreen.y, session.currentScreen.y);
      const rw = Math.abs(session.currentScreen.x - session.startScreen.x);
      const rh = Math.abs(session.currentScreen.y - session.startScreen.y);
      const worldLeft = (rx - s.viewport.x) / s.viewport.zoom;
      const worldTop = (ry - s.viewport.y) / s.viewport.zoom;
      const worldRight = (rx + rw - s.viewport.x) / s.viewport.zoom;
      const worldBottom = (ry + rh - s.viewport.y) / s.viewport.zoom;

      const hitIds: string[] = [];
      for (const n of s.nodes) {
        const { width: nw, height: nh } = resolveNodeSize(n, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT);
        const intersects =
          n.x < worldRight && n.x + nw > worldLeft && n.y < worldBottom && n.y + nh > worldTop;
        if (intersects) hitIds.push(n.id);
      }
      cb.setPreview({ marqueeRect: null });
      cb.setSelection(hitIds, []);
      return;
    }

    if (session.kind === 'connect') {
      if (!session.moved) {
        activatePortForConnect(s, session.sourceNodeId, session.sourcePortId);
        return;
      }
      pendingConnect = null;
      cb.setPreview({ draftEdge: null, portCandidates: new Map(), pendingPortKey: null });
      if (session.hoveredTarget) {
        if (!session.hoveredTarget.valid) {
          cb.rejectPortConnection(session.hoveredTarget.reason ?? 'Ports are incompatible.');
          return;
        }
        commitPortConnection(
          s,
          session.sourceNodeId,
          session.sourcePortId,
          session.hoveredTarget.nodeId,
          session.hoveredTarget.portId
        );
      }
    }
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    cb.zoomBy(factor, { x: e.clientX, y: e.clientY });
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const s = cb.getState();
    const targetPort = (e.target as HTMLElement | null)?.closest<HTMLElement>('.pf-port');
    if (targetPort && (e.key === 'Enter' || e.key === ' ') && s.editable) {
      const nodeId = targetPort.dataset.nodeId;
      if (nodeId) {
        e.preventDefault();
        e.stopPropagation();
        activatePortForConnect(s, nodeId, targetPort.dataset.portId);
        return;
      }
    }
    const isMeta = e.ctrlKey || e.metaKey;

    if (isMeta && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      cb.undo();
      return;
    }
    if ((isMeta && e.key.toLowerCase() === 'y') || (isMeta && e.key.toLowerCase() === 'z' && e.shiftKey)) {
      e.preventDefault();
      cb.redo();
      return;
    }

    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      cb.zoomBy(1.15);
      return;
    }
    if (e.key === '-') {
      e.preventDefault();
      cb.zoomBy(1 / 1.15);
      return;
    }
    if (e.key === '0') {
      e.preventDefault();
      cb.fitView();
      return;
    }
    if (e.key === 'Escape') {
      if (pendingConnect) {
        e.preventDefault();
        clearPendingConnect(true);
        return;
      }
      if (cb.isFullscreen()) {
        e.preventDefault();
        e.stopPropagation();
        cb.toggleFullscreen();
        return;
      }
      cb.setSelection([], []);
      return;
    }

    if ((e.key === 'Delete' || e.key === 'Backspace') && s.editable) {
      if (s.selectedNodeIds.size > 0 || s.selectedEdgeIds.size > 0) {
        e.preventDefault();
        cb.deleteSelection();
      }
      return;
    }

    if (
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
      s.editable &&
      s.selectedNodeIds.size > 0
    ) {
      e.preventDefault();
      const step = e.shiftKey ? Math.max(20, s.gridSize * 2) : Math.max(8, s.gridSize);
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      const updates = new Map<string, FlowPoint>();
      for (const id of s.selectedNodeIds) {
        const node = s.nodes.find((n) => n.id === id);
        if (!node) continue;
        if (node.locked) {
          cb.announceLockedNode(node.label);
          return;
        }
        updates.set(id, { x: node.x + dx, y: node.y + dy });
      }
      if (updates.size > 0) {
        cb.beginDragHistory();
        cb.moveNodes(updates, true, 'keyboard');
      }
    }
  };

  dom.toolbar.addEventListener('click', onToolbarClick);
  dom.viewport.addEventListener('pointerdown', onPointerDown);
  dom.viewport.addEventListener('wheel', onWheel, { passive: false });
  dom.root.addEventListener('keydown', onKeyDown);
  win?.addEventListener('pointermove', onPointerMove);
  win?.addEventListener('pointerup', onPointerUp);
  win?.addEventListener('pointercancel', onPointerUp);

  return () => {
    dom.toolbar.removeEventListener('click', onToolbarClick);
    dom.viewport.removeEventListener('pointerdown', onPointerDown);
    dom.viewport.removeEventListener('wheel', onWheel);
    dom.root.removeEventListener('keydown', onKeyDown);
    win?.removeEventListener('pointermove', onPointerMove);
    win?.removeEventListener('pointerup', onPointerUp);
    win?.removeEventListener('pointercancel', onPointerUp);
  };
}
