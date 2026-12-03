import type { DatasetRow, QuerySpec, WidgetConfig, WidgetContext } from '../core/types.js';

export type WidgetDataState =
  | { status: 'ready'; rows: DatasetRow[] }
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error'; message: string };

export function resolveWidgetQuerySpec(widget: WidgetConfig): QuerySpec | null {
  if (widget.query) return widget.query;
  if (widget.datasetId) return { datasetId: widget.datasetId };
  return null;
}

/**
 * Coordinates synchronous and asynchronous data loading for a mounted widget.
 * - Keeps the synchronous in-memory path immediate with zero async overhead.
 * - Cancels superseded in-flight async requests via AbortController.
 * - Ignores stale responses and never updates a destroyed widget.
 * - Renders accessible loading, empty, and error+retry overlays inside the widget container.
 */
export class AsyncWidgetLoader {
  private ctx: WidgetContext;
  private onRows: (widget: WidgetConfig, rows: DatasetRow[]) => void;
  private onStateChange?: (state: WidgetDataState) => void;
  private stateEl: HTMLElement | null = null;
  private activeController: AbortController | null = null;
  private requestSeq = 0;
  private destroyed = false;
  private lastWidget: WidgetConfig | null = null;

  constructor(
    ctx: WidgetContext,
    onRows: (widget: WidgetConfig, rows: DatasetRow[]) => void,
    onStateChange?: (state: WidgetDataState) => void
  ) {
    this.ctx = ctx;
    this.onRows = onRows;
    this.onStateChange = onStateChange;
  }

  load(widget: WidgetConfig): DatasetRow[] {
    this.lastWidget = widget;
    const spec = resolveWidgetQuerySpec(widget);

    if (!spec) {
      this.abortPending();
      this.clearStateOverlay();
      this.onStateChange?.({ status: 'ready', rows: [] });
      return [];
    }

    // Preserve fast synchronous in-memory path.
    if (!this.ctx.isAsyncDataset(spec.datasetId)) {
      this.abortPending();
      this.clearStateOverlay();
      const rows = this.ctx.query(spec).rows;
      this.onStateChange?.({ status: 'ready', rows });
      return rows;
    }

    this.runAsync(widget, spec);
    return [];
  }

  retry(): void {
    if (this.destroyed || !this.lastWidget) return;
    const spec = resolveWidgetQuerySpec(this.lastWidget);
    if (!spec) return;
    if (this.ctx.isAsyncDataset(spec.datasetId)) {
      this.runAsync(this.lastWidget, spec);
    } else {
      const rows = this.ctx.query(spec).rows;
      this.clearStateOverlay();
      this.onRows(this.lastWidget, rows);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.abortPending();
    this.clearStateOverlay();
  }

  private abortPending(): void {
    this.requestSeq += 1;
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  private runAsync(widget: WidgetConfig, spec: QuerySpec): void {
    this.abortPending();
    const seq = ++this.requestSeq;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this.activeController = controller;

    this.showStateOverlay('loading', 'Loading data...');
    this.onStateChange?.({ status: 'loading' });

    void this.ctx
      .queryAsync(spec, controller?.signal)
      .then((result) => {
        if (this.destroyed || seq !== this.requestSeq) return;
        this.activeController = null;
        if (result.rows.length === 0) {
          this.onRows(widget, []);
          this.showStateOverlay('empty', 'No data matching current filters.');
          this.onStateChange?.({ status: 'empty' });
          return;
        }
        this.clearStateOverlay();
        this.onRows(widget, result.rows);
        this.onStateChange?.({ status: 'ready', rows: result.rows });
      })
      .catch((err) => {
        if (this.destroyed || seq !== this.requestSeq) return;
        this.activeController = null;
        const message = err instanceof Error ? err.message : String(err);
        this.showStateOverlay('error', message || 'Failed to load widget data.');
        this.onStateChange?.({ status: 'error', message });
      });
  }

  private clearStateOverlay(): void {
    if (this.stateEl) {
      this.stateEl.remove();
      this.stateEl = null;
    }
  }

  private showStateOverlay(kind: 'loading' | 'empty' | 'error', message: string): void {
    if (typeof document === 'undefined' || !this.ctx.container) return;
    this.clearStateOverlay();

    const overlay = document.createElement('div');
    overlay.className = `pd-widget-state pd-widget-state-${kind}`;
    overlay.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    overlay.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');

    const text = document.createElement('div');
    text.className = 'pd-widget-state-text';
    text.textContent = message;
    overlay.appendChild(text);

    if (kind === 'error') {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'pd-btn pd-widget-retry-btn';
      retryBtn.textContent = 'Retry';
      retryBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.retry();
      });
      overlay.appendChild(retryBtn);
    }

    this.ctx.container.style.position = 'relative';
    this.ctx.container.appendChild(overlay);
    this.stateEl = overlay;
  }
}
