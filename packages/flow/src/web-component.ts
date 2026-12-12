import { PallattuFlow } from './flow.js';
import type { FlowEdge, FlowGroup, FlowLayoutDirection, FlowNode } from './types.js';
import type {
  FlowChangeEvent,
  FlowConnectEvent,
  FlowSelectionChangeEvent,
  FlowTextDirection,
  FlowTheme,
  FlowViewport,
  PallattuFlowOptions,
} from './ui-types.js';

export interface PallattuFlowElementAttributes {
  theme?: FlowTheme;
  dir?: FlowTextDirection;
  direction?: FlowLayoutDirection;
  editable?: boolean | string;
  'snap-to-grid'?: boolean | string;
  'show-grid'?: boolean | string;
  'show-minimap'?: boolean | string;
  'show-toolbar'?: boolean | string;
  'show-fullscreen'?: boolean | string;
  options?: string;
}

interface FlowReconnectSnapshot {
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups: FlowGroup[];
  viewport: FlowViewport;
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
}

const VALID_DIRECTIONS = new Set<FlowLayoutDirection>(['LR', 'RL', 'TB', 'BT']);

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

function parseJsonOptions(raw: string): Partial<PallattuFlowOptions> {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('<pallattu-flow> options JSON must be an object.');
  }
  return parsed as Partial<PallattuFlowOptions>;
}

function parseBoolAttr(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'true' || trimmed === '1') return true;
  if (trimmed === 'false' || trimmed === '0') return false;
  return undefined;
}

export class PallattuFlowElement extends BaseElement {
  static observedAttributes = [
    'theme',
    'dir',
    'direction',
    'editable',
    'snap-to-grid',
    'show-grid',
    'show-minimap',
    'show-toolbar',
    'show-fullscreen',
    'options',
  ];

  private _flow: PallattuFlow | null = null;
  private _options: Partial<PallattuFlowOptions> | undefined;
  private _nodes: FlowNode[] | undefined;
  private _edges: FlowEdge[] | undefined;
  private _groups: FlowGroup[] | undefined;
  private _snapshot: FlowReconnectSnapshot | null = null;

  get flow(): PallattuFlow | null {
    return this._flow;
  }

  get options(): Partial<PallattuFlowOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<PallattuFlowOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonOptions(value) : value;
    this._snapshot = null;
    if (this._flow) {
      this._flow.update(this.buildResolvedOptions());
    }
  }

  get nodes(): FlowNode[] | undefined {
    return this._nodes ?? this._options?.nodes;
  }

  set nodes(value: FlowNode[] | undefined) {
    this._nodes = value;
    this._snapshot = null;
    if (this._flow) {
      this._flow.update(this.buildResolvedOptions());
    }
  }

  get edges(): FlowEdge[] | undefined {
    return this._edges ?? this._options?.edges;
  }

  set edges(value: FlowEdge[] | undefined) {
    this._edges = value;
    this._snapshot = null;
    if (this._flow) {
      this._flow.update(this.buildResolvedOptions());
    }
  }

  get groups(): FlowGroup[] | undefined {
    return this._groups ?? this._options?.groups;
  }

  set groups(value: FlowGroup[] | undefined) {
    this._groups = value;
    if (this._flow) {
      this._flow.update(this.buildResolvedOptions());
    }
  }

  connectedCallback(): void {
    if (this._flow) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._snapshot) {
      const optionsAttr = this.readAttr('options')?.trim();
      if (optionsAttr) {
        this._options = parseJsonOptions(optionsAttr);
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>(
          'script[type="application/json"]'
        );
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          this._options = parseJsonOptions(slotJson);
          scriptSlot?.remove();
        }
      }
    }

    const resolved = this.buildResolvedOptions();
    if (this._snapshot) {
      resolved.nodes = this._snapshot.nodes;
      resolved.edges = this._snapshot.edges;
      resolved.groups = this._snapshot.groups;
      resolved.viewport = this._snapshot.viewport;
    }

    this._flow = new PallattuFlow(this, resolved);
    if (this._snapshot) {
      if (this._snapshot.selectedNodeIds.length > 0) {
        this._flow.selectNodes(this._snapshot.selectedNodeIds);
      } else if (this._snapshot.selectedEdgeIds.length > 0) {
        this._flow.selectEdges(this._snapshot.selectedEdgeIds);
      }
    }
  }

  disconnectedCallback(): void {
    if (!this._flow) return;
    const state = this._flow.getState();
    this._snapshot = {
      nodes: state.nodes,
      edges: state.edges,
      groups: state.groups,
      viewport: state.viewport,
      selectedNodeIds: state.selectedNodeIds,
      selectedEdgeIds: state.selectedEdgeIds,
    };
    this._flow.destroy();
    this._flow = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'options' && newValue && newValue.trim()) {
      this._options = parseJsonOptions(newValue.trim());
      this._snapshot = null;
    }
    if (this._flow) {
      this._flow.update(this.buildResolvedOptions());
    }
  }

  private emitCustomEvent<T>(name: string, detail: T): void {
    if (typeof CustomEvent === 'undefined' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private readAttr(name: string): string | null {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  private buildResolvedOptions(): PallattuFlowOptions {
    const base = this._options ?? {};
    const themeAttr = this.readAttr('theme')?.trim();
    const dirAttr = this.readAttr('dir')?.trim();
    const directionAttr = this.readAttr('direction')?.trim() as FlowLayoutDirection | undefined;
    const editable = parseBoolAttr(this.readAttr('editable'));
    const snapToGrid = parseBoolAttr(this.readAttr('snap-to-grid'));
    const showGrid = parseBoolAttr(this.readAttr('show-grid'));
    const showMinimap = parseBoolAttr(this.readAttr('show-minimap'));
    const showToolbar = parseBoolAttr(this.readAttr('show-toolbar'));
    const showFullscreen = parseBoolAttr(this.readAttr('show-fullscreen'));

    const userOnChange = base.onChange;
    const userOnSelect = base.onSelect;
    const userOnConnect = base.onConnect;
    const userOnViewportChange = base.onViewportChange;
    const userOnError = base.onError;

    return {
      ...base,
      nodes: this._nodes ?? base.nodes ?? [],
      edges: this._edges ?? base.edges ?? [],
      groups: this._groups ?? base.groups,
      ...(themeAttr === 'light' || themeAttr === 'dark' ? { theme: themeAttr } : {}),
      ...(dirAttr === 'ltr' || dirAttr === 'rtl' ? { dir: dirAttr } : {}),
      ...(directionAttr && VALID_DIRECTIONS.has(directionAttr) ? { direction: directionAttr } : {}),
      ...(editable !== undefined ? { editable } : {}),
      ...(snapToGrid !== undefined ? { snapToGrid } : {}),
      ...(showGrid !== undefined ? { showGrid } : {}),
      ...(showMinimap !== undefined ? { showMinimap } : {}),
      ...(showToolbar !== undefined ? { showToolbar } : {}),
      ...(showFullscreen !== undefined ? { showFullscreen } : {}),
      onChange: (event: FlowChangeEvent) => {
        userOnChange?.(event);
        this.emitCustomEvent('pf-change', event);
      },
      onSelect: (event: FlowSelectionChangeEvent) => {
        userOnSelect?.(event);
        this.emitCustomEvent('pf-select', event);
      },
      onConnect: (event: FlowConnectEvent) => {
        userOnConnect?.(event);
        this.emitCustomEvent('pf-connect', event);
      },
      onViewportChange: (viewport: FlowViewport) => {
        userOnViewportChange?.(viewport);
        this.emitCustomEvent('pf-viewport', { viewport });
      },
      onError: (error: Error) => {
        userOnError?.(error);
        this.emitCustomEvent('pf-error', { message: error.message });
      },
    };
  }
}

export function registerPallattuFlowElement(tagName = 'pallattu-flow'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuFlowElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-flow': PallattuFlowElement;
  }
}
