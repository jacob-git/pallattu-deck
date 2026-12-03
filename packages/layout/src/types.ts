export interface LayoutItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
  static?: boolean;
}

export interface GridMetrics {
  columns: number;
  rowHeight: number;
  gap: number;
}

export type InteractionKind = 'drag' | 'resize';

export interface GridInteractionOptions {
  container: HTMLElement;
  metrics: GridMetrics;
  enabled?: boolean;
  itemSelector?: string;
  itemIdAttribute?: string;
  dragHandleSelector?: string;
  resizeHandleSelector?: string;
  placeholderClass?: string;
  draggingClass?: string;
  getItems: () => LayoutItem[];
  onPreview?: (items: LayoutItem[], activeItem: LayoutItem, kind: InteractionKind) => void;
  onCommit: (items: LayoutItem[], activeItem: LayoutItem, kind: InteractionKind) => void;
}
