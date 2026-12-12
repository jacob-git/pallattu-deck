import { buildFlowSvgMarkup, exportFlowPngDataUrl } from './export-svg.js';
import { layoutGitGraph } from './gitgraph.js';
import { FlowHistoryStack } from './history.js';
import { attachFlowInteractions } from './interactions.js';
import { layoutJourneyDiagram } from './journey.js';
import { DEFAULT_NODE_HEIGHT, DEFAULT_NODE_WIDTH, autoLayoutFlowGraph, computeGraphBounds } from './layout.js';
import { layoutPacketDiagram } from './packet.js';
import { layoutQuadrantDiagram } from './quadrant.js';
import { createFlowDom, renderFlowCanvas, type DraftEdgePreview, type FlowDomHandles } from './render-canvas.js';
import { layoutSequenceDiagram } from './sequence.js';
import { layoutTimelineDiagram } from './timeline.js';
import type {
  FlowAutoLayoutOptions,
  FlowEdge,
  FlowGitGraph,
  FlowGroup,
  FlowJourneyDiagram,
  FlowLayoutDirection,
  FlowLayoutMode,
  FlowNode,
  FlowPacketDiagram,
  FlowPoint,
  FlowQuadrantDiagram,
  FlowRect,
  FlowSequenceDiagram,
  FlowTimelineDiagram,
} from './types.js';
import { ensureFlowStyles } from './ui-styles.js';
import {
  cloneFlowSnapshot,
  defaultFlowMessages,
  type FlowAlignmentGuide,
  type FlowChangeAction,
  type FlowMessages,
  type FlowTextDirection,
  type FlowTheme,
  type FlowViewport,
  type PallattuFlowOptions,
  type PallattuFlowState,
} from './ui-types.js';
import { canConnectPorts } from './validate.js';

export class PallattuFlow {
  private readonly container: HTMLElement;
  private options: PallattuFlowOptions;
  private nodes: FlowNode[];
  private edges: FlowEdge[];
  private groups: FlowGroup[];
  private sequence: FlowSequenceDiagram | undefined;
  private gitGraph: FlowGitGraph | undefined;
  private timeline: FlowTimelineDiagram | undefined;
  private journey: FlowJourneyDiagram | undefined;
  private packet: FlowPacketDiagram | undefined;
  private quadrant: FlowQuadrantDiagram | undefined;
  private layoutMode: FlowLayoutMode | undefined;
  private minimapVisible: boolean;
  private fullscreen = false;
  private viewport: FlowViewport;
  private selectedNodeIds = new Set<string>();
  private selectedEdgeIds = new Set<string>();
  private history = new FlowHistoryStack(100);
  private guides: FlowAlignmentGuide[] = [];
  private draftEdge: DraftEdgePreview | null = null;
  private portCandidates = new Map<string, 'valid' | 'invalid'>();
  private pendingPortKey: string | null = null;
  private marqueeRect: FlowRect | null = null;
  private pendingHistoryBeforeDrag = false;
  private destroyed = false;

  private readonly dom: FlowDomHandles;
  private readonly detachInteractions: () => void;
  private readonly resizeObserver: ResizeObserver | null = null;
  private readonly onDocEscape = (e: KeyboardEvent): void => {
    if (!this.fullscreen || e.key !== 'Escape') return;
    const target = e.target as Node | null;
    if (target && this.dom.root.contains(target)) return;
    e.preventDefault();
    this.setFullscreen(false);
  };

  constructor(container: HTMLElement, options: PallattuFlowOptions) {
    if (typeof document === 'undefined') {
      throw new Error('PallattuFlow requires a browser DOM environment.');
    }
    this.container = container;
    this.options = { ...options };
    this.minimapVisible = options.showMinimap ?? true;

    const snap = cloneFlowSnapshot({
      nodes: options.nodes,
      edges: options.edges,
      groups: options.groups ?? [],
      sequence: options.sequence,
      gitGraph: options.gitGraph,
      timeline: options.timeline,
      journey: options.journey,
      packet: options.packet,
      quadrant: options.quadrant,
      layoutMode: options.layoutMode,
    });
    this.nodes = snap.nodes;
    this.edges = snap.edges;
    this.groups = snap.groups;
    this.sequence = snap.sequence;
    this.gitGraph = snap.gitGraph;
    this.timeline = snap.timeline;
    this.journey = snap.journey;
    this.packet = snap.packet;
    this.quadrant = snap.quadrant;
    this.layoutMode = snap.layoutMode;
    this.viewport = {
      x: options.viewport?.x ?? 24,
      y: options.viewport?.y ?? 24,
      zoom: this.clampZoom(options.viewport?.zoom ?? 1),
    };

    const rootNode = container.getRootNode?.();
    if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot) {
      ensureFlowStyles(rootNode);
    } else {
      ensureFlowStyles(container.ownerDocument);
    }

    this.dom = createFlowDom(container.ownerDocument);
    this.container.replaceChildren(this.dom.root);

    this.detachInteractions = attachFlowInteractions(this.dom, {
      getState: () => ({
        nodes: this.nodes,
        edges: this.edges,
        direction: this.getDirection(),
        editable: this.isEditable(),
        snapToGrid: this.options.snapToGrid ?? true,
        gridSize: Math.max(4, this.options.gridSize ?? 16),
        minZoom: this.getMinZoom(),
        maxZoom: this.getMaxZoom(),
        viewport: this.viewport,
        selectedNodeIds: this.selectedNodeIds,
        selectedEdgeIds: this.selectedEdgeIds,
      }),
      setPreview: (preview) => {
        if (preview.guides !== undefined) this.guides = preview.guides;
        if (preview.draftEdge !== undefined) this.draftEdge = preview.draftEdge;
        if (preview.portCandidates !== undefined) this.portCandidates = preview.portCandidates;
        if (preview.pendingPortKey !== undefined) this.pendingPortKey = preview.pendingPortKey;
        if (preview.marqueeRect !== undefined) this.marqueeRect = preview.marqueeRect;
        this.render();
      },
      setViewport: (vp) => this.setViewport(vp),
      setSelection: (nodeIds, edgeIds) => this.applySelection(nodeIds, edgeIds),
      beginDragHistory: () => {
        this.history.push({ nodes: this.nodes, edges: this.edges, groups: this.groups });
        this.pendingHistoryBeforeDrag = true;
      },
      cancelPendingHistory: () => {
        if (this.pendingHistoryBeforeDrag) {
          this.history.discardLast();
          this.pendingHistoryBeforeDrag = false;
          this.render();
        }
      },
      moveNodes: (updates, commit, action) => this.applyNodeMoves(updates, commit, action),
      connectPorts: (sn, sp, tn, tp) => this.createEdge(sn, sp, tn, tp),
      rejectPortConnection: (reason) => {
        const msg = this.getMessages().incompatiblePorts.replace('{reason}', reason);
        this.announce(msg);
      },
      announceStatus: (msg) => this.announce(msg),
      announceLockedNode: (label) => {
        this.announce(this.getMessages().lockedNode.replace('{label}', label));
      },
      deleteSelection: () => this.deleteSelection(),
      undo: () => this.undo(),
      redo: () => this.redo(),
      zoomBy: (factor, focalClient) => this.zoomBy(factor, focalClient),
      fitView: () => this.fitView(),
      autoLayout: () => this.autoLayout(),
      exportSvg: () => {
        this.exportSvg();
      },
      toggleMinimap: () => {
        this.toggleMinimap();
      },
      toggleFullscreen: () => {
        this.toggleFullscreen();
      },
      isFullscreen: () => this.fullscreen,
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) this.render();
      });
      this.resizeObserver.observe(this.dom.viewport);
    }

    this.render();
  }

  private getDirection(): FlowLayoutDirection {
    return this.options.direction ?? 'LR';
  }

  private getTheme(): FlowTheme {
    return this.options.theme ?? 'light';
  }

  private getTextDirection(): FlowTextDirection {
    return this.options.dir ?? 'ltr';
  }

  private isEditable(): boolean {
    return this.options.editable ?? true;
  }

  private getMinZoom(): number {
    return Math.max(0.1, this.options.minZoom ?? 0.25);
  }

  private getMaxZoom(): number {
    return Math.max(this.getMinZoom(), this.options.maxZoom ?? 2.5);
  }

  private clampZoom(zoom: number): number {
    return Math.min(this.getMaxZoom(), Math.max(this.getMinZoom(), Math.round(zoom * 100) / 100));
  }

  private getMessages(): FlowMessages {
    return { ...defaultFlowMessages, ...(this.options.messages ?? {}) };
  }

  private announce(message: string): void {
    if (!this.destroyed) {
      this.dom.liveRegion.textContent = message;
    }
  }

  private emitChange(action: FlowChangeAction, affectedIds: string[]): void {
    const snap = cloneFlowSnapshot({ nodes: this.nodes, edges: this.edges, groups: this.groups });
    this.options.onChange?.({
      nodes: snap.nodes,
      edges: snap.edges,
      groups: snap.groups,
      action,
      affectedIds,
    });
  }

  private applySelection(nodeIds: string[], edgeIds: string[]): void {
    const nodeSet = new Set(this.nodes.map((n) => n.id));
    const edgeSet = new Set(this.edges.map((e) => e.id));
    this.selectedNodeIds = new Set(nodeIds.filter((id) => nodeSet.has(id)));
    this.selectedEdgeIds = new Set(edgeIds.filter((id) => edgeSet.has(id)));
    this.render();
    this.options.onSelect?.({
      nodeIds: [...this.selectedNodeIds],
      edgeIds: [...this.selectedEdgeIds],
    });
    if (this.selectedNodeIds.size > 0 || this.selectedEdgeIds.size > 0) {
      this.announce(
        this.getMessages()
          .selectedCount.replace('{nodes}', String(this.selectedNodeIds.size))
          .replace('{edges}', String(this.selectedEdgeIds.size))
      );
    }
  }

  private applyNodeMoves(
    updates: ReadonlyMap<string, FlowPoint>,
    commit: boolean,
    action: 'move' | 'keyboard'
  ): void {
    if (updates.size === 0) return;
    this.nodes = this.nodes.map((n) => {
      const pt = updates.get(n.id);
      return pt ? { ...n, x: pt.x, y: pt.y } : n;
    });
    this.render();
    if (commit) {
      this.pendingHistoryBeforeDrag = false;
      this.emitChange(action, [...updates.keys()]);
      this.announce(this.getMessages().movedNodes.replace('{count}', String(updates.size)));
    }
  }

  private createEdge(
    sourceNodeId: string,
    sourcePortId: string | undefined,
    targetNodeId: string,
    targetPortId: string | undefined
  ): void {
    const compat = canConnectPorts(
      this.nodes,
      this.edges,
      sourceNodeId,
      sourcePortId,
      targetNodeId,
      targetPortId
    );
    if (!compat.compatible) {
      const msg = this.getMessages().incompatiblePorts.replace(
        '{reason}',
        compat.reason ?? 'Incompatible ports.'
      );
      this.announce(msg);
      return;
    }

    this.history.push({ nodes: this.nodes, edges: this.edges, groups: this.groups });
    let suffix = this.edges.length + 1;
    let id = `edge-${suffix}`;
    const existingIds = new Set(this.edges.map((e) => e.id));
    while (existingIds.has(id)) {
      suffix += 1;
      id = `edge-${suffix}`;
    }

    const edge: FlowEdge = {
      id,
      sourceNodeId,
      sourcePortId,
      targetNodeId,
      targetPortId,
      routing: this.options.defaultRouting ?? 'bezier',
    };
    this.edges = [...this.edges, edge];
    this.selectedEdgeIds = new Set([id]);
    this.selectedNodeIds.clear();
    this.render();

    const snap = cloneFlowSnapshot({ nodes: this.nodes, edges: this.edges, groups: this.groups });
    this.options.onConnect?.({ edge: { ...edge }, edges: snap.edges });
    this.emitChange('connect', [id]);
    this.announce(
      this.getMessages()
        .connectedEdge.replace('{source}', sourceNodeId)
        .replace('{target}', targetNodeId)
    );
  }

  private deleteSelection(): void {
    if (!this.isEditable()) return;
    if (this.selectedNodeIds.size === 0 && this.selectedEdgeIds.size === 0) return;

    const unlockedRemovedNodes = new Set<string>();
    for (const n of this.nodes) {
      if (this.selectedNodeIds.has(n.id)) {
        if (n.locked) {
          this.announce(this.getMessages().lockedNode.replace('{label}', n.label));
          return;
        }
        unlockedRemovedNodes.add(n.id);
      }
    }

    const affected = [...unlockedRemovedNodes, ...this.selectedEdgeIds];
    this.history.push({ nodes: this.nodes, edges: this.edges, groups: this.groups });
    this.nodes = this.nodes.filter((n) => !unlockedRemovedNodes.has(n.id));
    this.edges = this.edges.filter(
      (e) =>
        !this.selectedEdgeIds.has(e.id) &&
        !unlockedRemovedNodes.has(e.sourceNodeId) &&
        !unlockedRemovedNodes.has(e.targetNodeId)
    );
    this.selectedNodeIds.clear();
    this.selectedEdgeIds.clear();
    this.render();
    this.emitChange('delete', affected);
    this.announce(this.getMessages().deletedSelection);
  }

  update(nextOptions: Partial<PallattuFlowOptions>): void {
    if (this.destroyed) return;
    const prevNodes = this.options.nodes;
    const prevEdges = this.options.edges;
    const prevGroups = this.options.groups;

    this.options = { ...this.options, ...nextOptions };

    if (
      (nextOptions.nodes && nextOptions.nodes !== prevNodes) ||
      (nextOptions.edges && nextOptions.edges !== prevEdges) ||
      (nextOptions.groups && nextOptions.groups !== prevGroups) ||
      'sequence' in nextOptions ||
      'gitGraph' in nextOptions ||
      'timeline' in nextOptions ||
      'journey' in nextOptions ||
      'packet' in nextOptions ||
      'quadrant' in nextOptions ||
      'layoutMode' in nextOptions
    ) {
      const snap = cloneFlowSnapshot({
        nodes: nextOptions.nodes ?? this.nodes,
        edges: nextOptions.edges ?? this.edges,
        groups: nextOptions.groups ?? this.groups,
        sequence: 'sequence' in nextOptions ? nextOptions.sequence : this.sequence,
        gitGraph: 'gitGraph' in nextOptions ? nextOptions.gitGraph : this.gitGraph,
        timeline: 'timeline' in nextOptions ? nextOptions.timeline : this.timeline,
        journey: 'journey' in nextOptions ? nextOptions.journey : this.journey,
        packet: 'packet' in nextOptions ? nextOptions.packet : this.packet,
        quadrant: 'quadrant' in nextOptions ? nextOptions.quadrant : this.quadrant,
        layoutMode: 'layoutMode' in nextOptions ? nextOptions.layoutMode : this.layoutMode,
      });
      this.nodes = snap.nodes;
      this.edges = snap.edges;
      this.groups = snap.groups;
      this.sequence = snap.sequence;
      this.gitGraph = snap.gitGraph;
      this.timeline = snap.timeline;
      this.journey = snap.journey;
      this.packet = snap.packet;
      this.quadrant = snap.quadrant;
      this.layoutMode = snap.layoutMode;
      this.history.clear();
    }

    if (nextOptions.viewport) {
      this.viewport = {
        x: nextOptions.viewport.x ?? this.viewport.x,
        y: nextOptions.viewport.y ?? this.viewport.y,
        zoom: this.clampZoom(nextOptions.viewport.zoom ?? this.viewport.zoom),
      };
    }

    if (nextOptions.showMinimap !== undefined) {
      this.minimapVisible = nextOptions.showMinimap;
    }

    this.render();
  }

  getState(): PallattuFlowState {
    const snap = cloneFlowSnapshot({
      nodes: this.nodes,
      edges: this.edges,
      groups: this.groups,
      sequence: this.sequence,
      gitGraph: this.gitGraph,
      timeline: this.timeline,
      journey: this.journey,
      packet: this.packet,
      quadrant: this.quadrant,
      layoutMode: this.layoutMode,
    });
    return {
      nodes: snap.nodes,
      edges: snap.edges,
      groups: snap.groups,
      ...(snap.sequence ? { sequence: snap.sequence } : {}),
      ...(snap.gitGraph ? { gitGraph: snap.gitGraph } : {}),
      ...(snap.timeline ? { timeline: snap.timeline } : {}),
      ...(snap.journey ? { journey: snap.journey } : {}),
      ...(snap.packet ? { packet: snap.packet } : {}),
      ...(snap.quadrant ? { quadrant: snap.quadrant } : {}),
      ...(snap.layoutMode ? { layoutMode: snap.layoutMode } : {}),
      viewport: { ...this.viewport },
      showMinimap: this.minimapVisible,
      fullscreen: this.fullscreen,
      selectedNodeIds: [...this.selectedNodeIds],
      selectedEdgeIds: [...this.selectedEdgeIds],
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
    };
  }

  isMinimapVisible(): boolean {
    return this.minimapVisible;
  }

  setMinimapVisible(visible: boolean): void {
    if (this.destroyed || this.minimapVisible === visible) return;
    this.minimapVisible = visible;
    this.render();
    this.announce(visible ? this.getMessages().minimapShown : this.getMessages().minimapHidden);
  }

  toggleMinimap(): boolean {
    this.setMinimapVisible(!this.minimapVisible);
    return this.minimapVisible;
  }

  isFullscreen(): boolean {
    return this.fullscreen;
  }

  setFullscreen(active: boolean): void {
    if (this.destroyed || this.fullscreen === active) return;
    this.fullscreen = active;
    const doc = this.dom.root.ownerDocument;
    if (active) {
      doc.addEventListener('keydown', this.onDocEscape);
    } else {
      doc.removeEventListener('keydown', this.onDocEscape);
    }
    this.render();
    this.fitView();
    this.announce(active ? this.getMessages().fullscreenEntered : this.getMessages().fullscreenExited);
    this.options.onFullscreenChange?.(active);
  }

  toggleFullscreen(): boolean {
    this.setFullscreen(!this.fullscreen);
    return this.fullscreen;
  }

  setViewport(next: Partial<FlowViewport>): void {
    if (this.destroyed) return;
    this.viewport = {
      x: next.x ?? this.viewport.x,
      y: next.y ?? this.viewport.y,
      zoom: this.clampZoom(next.zoom ?? this.viewport.zoom),
    };
    this.render();
    this.options.onViewportChange?.({ ...this.viewport });
  }

  zoomBy(factor: number, focalClientPoint?: FlowPoint): void {
    if (this.destroyed) return;
    const prevZoom = this.viewport.zoom;
    const nextZoom = this.clampZoom(prevZoom * factor);
    if (nextZoom === prevZoom) return;

    const vpRect = this.dom.viewport.getBoundingClientRect();
    const focalLocal = focalClientPoint
      ? { x: focalClientPoint.x - vpRect.left, y: focalClientPoint.y - vpRect.top }
      : { x: Math.max(200, vpRect.width) / 2, y: Math.max(150, vpRect.height) / 2 };

    const worldX = (focalLocal.x - this.viewport.x) / prevZoom;
    const worldY = (focalLocal.y - this.viewport.y) / prevZoom;
    this.setViewport({
      zoom: nextZoom,
      x: focalLocal.x - worldX * nextZoom,
      y: focalLocal.y - worldY * nextZoom,
    });
    this.announce(this.getMessages().zoomChanged.replace('{percent}', String(Math.round(nextZoom * 100))));
  }

  zoomIn(): void {
    this.zoomBy(1.15);
  }

  zoomOut(): void {
    this.zoomBy(1 / 1.15);
  }

  fitView(padding = 36): void {
    if (this.destroyed) return;
    const bounds = this.sequence
      ? layoutSequenceDiagram(this.sequence).bounds
      : this.gitGraph
        ? layoutGitGraph(this.gitGraph).bounds
        : this.timeline
          ? layoutTimelineDiagram(this.timeline).bounds
          : this.journey
            ? layoutJourneyDiagram(this.journey).bounds
            : this.packet
              ? layoutPacketDiagram(this.packet).bounds
              : this.quadrant
                ? layoutQuadrantDiagram(this.quadrant).bounds
                : computeGraphBounds(this.nodes, this.groups, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT, {
                    layoutMode: this.layoutMode,
                    direction: this.getDirection(),
                  });
    const rect = this.dom.viewport.getBoundingClientRect();
    const viewW = Math.max(240, rect.width);
    const viewH = Math.max(180, rect.height);
    const scaleX = (viewW - padding * 2) / Math.max(1, bounds.width);
    const scaleY = (viewH - padding * 2) / Math.max(1, bounds.height);
    const zoom = this.clampZoom(Math.min(1, scaleX, scaleY));
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    this.setViewport({
      zoom,
      x: viewW / 2 - centerX * zoom,
      y: viewH / 2 - centerY * zoom,
    });
    this.announce(this.getMessages().zoomChanged.replace('{percent}', String(Math.round(zoom * 100))));
  }

  autoLayout(options: FlowAutoLayoutOptions = {}): void {
    if (this.destroyed || !this.isEditable() || this.sequence || this.gitGraph || this.timeline || this.journey || this.packet || this.quadrant) return;
    this.history.push({ nodes: this.nodes, edges: this.edges, groups: this.groups });
    const laidOut = autoLayoutFlowGraph(
      this.nodes,
      this.edges,
      {
        direction: this.getDirection(),
        layoutMode: this.layoutMode,
        ...options,
      },
      this.groups
    );
    this.nodes = laidOut.nodes;
    this.render();
    this.fitView();
    this.emitChange('layout', this.nodes.map((n) => n.id));
    this.announce(this.getMessages().layoutApplied);
  }

  selectNodes(ids: string[]): void {
    this.applySelection(ids, []);
  }

  selectEdges(ids: string[]): void {
    this.applySelection([], ids);
  }

  clearSelection(): void {
    this.applySelection([], []);
  }

  undo(): boolean {
    if (this.destroyed || !this.isEditable()) return false;
    const prev = this.history.undo({ nodes: this.nodes, edges: this.edges, groups: this.groups });
    if (!prev) return false;
    this.nodes = prev.nodes;
    this.edges = prev.edges;
    this.groups = prev.groups;
    this.selectedNodeIds.clear();
    this.selectedEdgeIds.clear();
    this.render();
    this.emitChange('undo', this.nodes.map((n) => n.id));
    this.announce(this.getMessages().undone);
    return true;
  }

  redo(): boolean {
    if (this.destroyed || !this.isEditable()) return false;
    const next = this.history.redo({ nodes: this.nodes, edges: this.edges, groups: this.groups });
    if (!next) return false;
    this.nodes = next.nodes;
    this.edges = next.edges;
    this.groups = next.groups;
    this.selectedNodeIds.clear();
    this.selectedEdgeIds.clear();
    this.render();
    this.emitChange('redo', this.nodes.map((n) => n.id));
    this.announce(this.getMessages().redone);
    return true;
  }

  exportSvg(): string {
    const svg = buildFlowSvgMarkup(
      {
        nodes: this.nodes,
        edges: this.edges,
        groups: this.groups,
        layoutMode: this.layoutMode,
        sequence: this.sequence,
        gitGraph: this.gitGraph,
        timeline: this.timeline,
        journey: this.journey,
        packet: this.packet,
        quadrant: this.quadrant,
      },
      { direction: this.getDirection(), theme: this.getTheme() }
    );
    this.announce(this.getMessages().exportedSvg);
    return svg;
  }

  exportPngDataUrl(width = 1200, height = 800): Promise<string> {
    const svg = this.exportSvg();
    return exportFlowPngDataUrl(svg, width, height);
  }

  private render(): void {
    if (this.destroyed) return;
    const rect = this.dom.viewport.getBoundingClientRect();
    renderFlowCanvas(this.dom, {
      nodes: this.nodes,
      edges: this.edges,
      groups: this.groups,
      sequence: this.sequence,
      gitGraph: this.gitGraph,
      timeline: this.timeline,
      journey: this.journey,
      packet: this.packet,
      quadrant: this.quadrant,
      layoutMode: this.layoutMode,
      direction: this.getDirection(),
      theme: this.getTheme(),
      dir: this.getTextDirection(),
      editable: this.isEditable(),
      showGrid: this.options.showGrid ?? true,
      gridSize: Math.max(4, this.options.gridSize ?? 16),
      showMinimap: this.minimapVisible,
      showToolbar: this.options.showToolbar ?? true,
      showFullscreen: this.options.showFullscreen ?? true,
      fullscreen: this.fullscreen,
      viewport: this.viewport,
      viewportSize: { width: rect.width || 800, height: rect.height || 500 },
      selectedNodeIds: this.selectedNodeIds,
      selectedEdgeIds: this.selectedEdgeIds,
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      messages: this.getMessages(),
      guides: this.guides,
      draftEdge: this.draftEdge,
      portCandidates: this.portCandidates,
      pendingPortKey: this.pendingPortKey,
      marqueeRect: this.marqueeRect,
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.dom.root.ownerDocument.removeEventListener('keydown', this.onDocEscape);
    this.detachInteractions();
    this.resizeObserver?.disconnect();
    this.container.replaceChildren();
  }
}
