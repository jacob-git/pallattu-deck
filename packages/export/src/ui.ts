import { downloadPdfAsync } from './pdf-builder.js';
import { downloadPptx } from './pptx-builder.js';
import { buildExportPrintHtml } from './print-html.js';
import type {
  ExportArtifact,
  ExportDocument,
  ExportOrientation,
  ExportPdfSize,
  ExportSlideAspect,
  PdfExportOptions,
  PptxExportOptions,
} from './types.js';
import { ensureExportStyles } from './ui-styles.js';
import {
  defaultExportMessages,
  type ExportDeliveryMode,
  type ExportFormatChoice,
  type ExportMessages,
  type PallattuExportOptions,
  type PallattuExportState,
} from './ui-types.js';

function triggerHtmlDownload(html: string, title: string): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return;
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'export';
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-print.html`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

export class PallattuExport {
  private readonly container: HTMLElement;
  private options: PallattuExportOptions;
  private state: PallattuExportState;
  private rootEl: HTMLDivElement | null = null;
  private abortController: AbortController | null = null;
  private activeRunId = 0;
  private destroyed = false;

  constructor(container: HTMLElement, options: PallattuExportOptions = {}) {
    if (!container) {
      throw new Error('PallattuExport requires a target container element.');
    }
    this.container = container;
    this.options = { ...options };
    this.state = {
      format: options.defaultFormat ?? 'pptx',
      mode: options.defaultMode === 'server' && options.onServerExport ? 'server' : 'instant',
      slideAspect: options.slideAspect ?? options.document?.page?.slideAspect ?? '16:9',
      pdfSize: options.pdfSize ?? options.document?.page?.pdfSize ?? 'letter',
      orientation: options.orientation ?? options.document?.page?.orientation ?? 'portrait',
      includeCoverSlide: options.includeCoverSlide !== false,
      showPageNumbers: options.showPageNumbers ?? options.document?.page?.showPageNumbers ?? true,
      busy: false,
      statusMessage: '',
      errorMessage: null,
    };
    ensureExportStyles();
    this.render();
  }

  private getMessages(): ExportMessages {
    return { ...defaultExportMessages, ...(this.options.messages ?? {}) };
  }

  private resolveDocument(): ExportDocument | null {
    return this.options.getDocument ? this.options.getDocument() : (this.options.document ?? null);
  }

  getState(): PallattuExportState {
    return { ...this.state };
  }

  setState(patch: Partial<PallattuExportState>): void {
    if (this.destroyed) return;
    this.state = { ...this.state, ...patch };
    this.render();
  }

  setDocument(doc: ExportDocument | undefined): void {
    if (this.destroyed) return;
    this.options = { ...this.options, document: doc };
    this.render();
  }

  update(partial: Partial<PallattuExportOptions>): void {
    if (this.destroyed) return;
    this.options = { ...this.options, ...partial };
    if (partial.defaultFormat) this.state.format = partial.defaultFormat;
    if (partial.defaultMode) {
      this.state.mode =
        partial.defaultMode === 'server' && this.options.onServerExport ? 'server' : 'instant';
    }
    if (partial.slideAspect) this.state.slideAspect = partial.slideAspect;
    if (partial.pdfSize) this.state.pdfSize = partial.pdfSize;
    if (partial.orientation) this.state.orientation = partial.orientation;
    if (partial.includeCoverSlide !== undefined) this.state.includeCoverSlide = partial.includeCoverSlide;
    if (partial.showPageNumbers !== undefined) this.state.showPageNumbers = partial.showPageNumbers;
    if (this.state.mode === 'server' && !this.options.onServerExport) {
      this.state.mode = 'instant';
    }
    this.render();
  }

  cancel(): void {
    if (this.destroyed || !this.state.busy) return;
    this.activeRunId++;
    this.abortController?.abort();
    this.abortController = null;
    this.state = {
      ...this.state,
      busy: false,
      statusMessage: this.getMessages().statusCancelled,
      errorMessage: null,
    };
    this.options.onExportCancel?.();
    this.render('export');
  }

  async triggerExport(): Promise<void> {
    if (this.destroyed || this.state.busy) return;
    const msgs = this.getMessages();
    const doc = this.resolveDocument();
    if (!doc) {
      const err = new Error(msgs.errorMissingDocument);
      this.state = { ...this.state, errorMessage: err.message, statusMessage: '' };
      this.options.onExportError?.(err);
      this.render();
      return;
    }

    const format = this.state.format;
    const mode: ExportDeliveryMode =
      this.state.mode === 'server' && this.options.onServerExport ? 'server' : 'instant';
    const pptxOptions: PptxExportOptions = {
      slideAspect: this.state.slideAspect,
      includeCoverSlide: this.state.includeCoverSlide,
    };
    const pdfOptions: PdfExportOptions = {
      pdfSize: this.state.pdfSize,
      orientation: this.state.orientation,
      showPageNumbers: this.state.showPageNumbers,
    };
    const docWithPage: ExportDocument = {
      ...doc,
      page: {
        ...doc.page,
        slideAspect: this.state.slideAspect,
        pdfSize: this.state.pdfSize,
        orientation: this.state.orientation,
        showPageNumbers: this.state.showPageNumbers,
      },
    };

    const runId = ++this.activeRunId;
    this.abortController = new AbortController();
    this.state = { ...this.state, busy: true, statusMessage: msgs.statusStarting, errorMessage: null };
    this.options.onExportStart?.({ format, mode });
    this.render();

    try {
      if (mode === 'server' && this.options.onServerExport) {
        const serverResult = await this.options.onServerExport({
          document: docWithPage,
          format,
          pptxOptions,
          pdfOptions,
          signal: this.abortController.signal,
        });
        if (this.destroyed || runId !== this.activeRunId || this.abortController?.signal.aborted) {
          return;
        }
        const detail = serverResult.jobId ?? serverResult.fileName ?? format;
        const msg = serverResult.message ?? msgs.statusServerDone(detail);
        this.state = { ...this.state, busy: false, statusMessage: msg, errorMessage: null };
        this.abortController = null;
        this.options.onExportComplete?.({ format, mode, serverResult });
        this.render('export');
        return;
      }

      if (format === 'pptx') {
        const artifact: ExportArtifact = downloadPptx(docWithPage, pptxOptions);
        if (this.destroyed || runId !== this.activeRunId) return;
        this.state = {
          ...this.state,
          busy: false,
          statusMessage: msgs.statusPptxDone(artifact.fileName, artifact.pageCount),
          errorMessage: null,
        };
        this.abortController = null;
        this.options.onExportComplete?.({ format, mode, artifact });
        this.render();
        return;
      }

      if (format === 'pdf') {
        const artifact = await downloadPdfAsync(docWithPage, pdfOptions);
        if (this.destroyed || runId !== this.activeRunId) return;
        this.state = {
          ...this.state,
          busy: false,
          statusMessage: msgs.statusPdfDone(artifact.fileName, artifact.pageCount),
          errorMessage: null,
        };
        this.abortController = null;
        this.options.onExportComplete?.({ format, mode, artifact });
        this.render();
        return;
      }

      const html = buildExportPrintHtml(docWithPage, pdfOptions);
      if (this.options.onPrintPreview) {
        this.options.onPrintPreview(html, docWithPage);
      } else {
        triggerHtmlDownload(html, docWithPage.title);
      }
      if (this.destroyed || runId !== this.activeRunId) return;
      this.state = { ...this.state, busy: false, statusMessage: msgs.statusPrintDone, errorMessage: null };
      this.abortController = null;
      this.options.onExportComplete?.({ format, mode, html });
      this.render();
    } catch (err) {
      if (this.destroyed || runId !== this.activeRunId) return;
      const error = err instanceof Error ? err : new Error(String(err));
      if (error.name === 'AbortError') {
        this.cancel();
        return;
      }
      this.abortController = null;
      this.state = { ...this.state, busy: false, statusMessage: '', errorMessage: error.message };
      this.options.onExportError?.(error);
      this.render('export');
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.activeRunId++;
    this.abortController?.abort();
    this.abortController = null;
    this.container.replaceChildren();
    this.rootEl = null;
  }

  private render(fallbackFocusKey?: string): void {
    if (typeof document === 'undefined') return;
    const msgs = this.getMessages();
    const doc = this.resolveDocument();
    const activeEl = document.activeElement;
    const focusedKey =
      activeEl instanceof HTMLElement && this.rootEl?.contains(activeEl)
        ? activeEl.getAttribute('data-pe-focus')
        : null;

    const root = document.createElement('div');
    root.className = 'pe-ui-root';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', msgs.regionLabel);
    if (this.options.theme) root.dataset.theme = this.options.theme;
    if (this.options.dir) root.dir = this.options.dir;

    const header = document.createElement('div');
    header.className = 'pe-ui-header';
    const title = document.createElement('h3');
    title.className = 'pe-ui-title';
    title.textContent = msgs.heading;
    header.appendChild(title);
    if (doc?.title) {
      const docTitle = document.createElement('span');
      docTitle.className = 'pe-ui-doc-title';
      docTitle.textContent = doc.title;
      header.appendChild(docTitle);
    }
    root.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'pe-ui-grid';
    grid.appendChild(
      this.makeSelectField(msgs.formatLabel, 'format', this.state.format, [
        { value: 'pptx', label: msgs.formatPptx },
        { value: 'pdf', label: msgs.formatPdf },
        { value: 'printHtml', label: msgs.formatPrintHtml },
      ], (val) => {
        this.state.format = val as ExportFormatChoice;
        this.render();
      })
    );

    if (this.options.onServerExport) {
      grid.appendChild(
        this.makeSelectField(msgs.modeLabel, 'mode', this.state.mode, [
          { value: 'instant', label: msgs.modeInstant },
          { value: 'server', label: msgs.modeServer },
        ], (val) => {
          this.state.mode = val as ExportDeliveryMode;
          this.render();
        })
      );
    }

    if (this.state.format === 'pptx') {
      grid.appendChild(
        this.makeSelectField(msgs.aspectLabel, 'aspect', this.state.slideAspect, [
          { value: '16:9', label: '16:9 Widescreen' },
          { value: '4:3', label: '4:3 Classic' },
        ], (val) => {
          this.state.slideAspect = val as ExportSlideAspect;
        })
      );
    } else {
      grid.appendChild(
        this.makeSelectField(msgs.pdfSizeLabel, 'pdf-size', this.state.pdfSize, [
          { value: 'letter', label: 'US Letter' },
          { value: 'a4', label: 'A4' },
        ], (val) => {
          this.state.pdfSize = val as ExportPdfSize;
        })
      );
      grid.appendChild(
        this.makeSelectField(msgs.orientationLabel, 'orientation', this.state.orientation, [
          { value: 'portrait', label: msgs.orientationPortrait },
          { value: 'landscape', label: msgs.orientationLandscape },
        ], (val) => {
          this.state.orientation = val as ExportOrientation;
        })
      );
    }
    root.appendChild(grid);

    const toggles = document.createElement('div');
    toggles.className = 'pe-ui-toggles';
    if (this.state.format === 'pptx') {
      toggles.appendChild(
        this.makeCheckbox(msgs.coverSlideLabel, 'cover-slide', this.state.includeCoverSlide, (checked) => {
          this.state.includeCoverSlide = checked;
        })
      );
    } else if (this.state.format === 'pdf') {
      toggles.appendChild(
        this.makeCheckbox(msgs.pageNumbersLabel, 'page-numbers', this.state.showPageNumbers, (checked) => {
          this.state.showPageNumbers = checked;
        })
      );
    }
    if (toggles.childElementCount > 0) {
      root.appendChild(toggles);
    }

    const actions = document.createElement('div');
    actions.className = 'pe-ui-actions';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'pe-ui-btn pe-ui-btn-primary';
    exportBtn.setAttribute('data-pe-role', 'export');
    exportBtn.setAttribute('data-pe-focus', 'export');
    exportBtn.disabled = this.state.busy;
    exportBtn.textContent = this.state.busy ? msgs.exportingButton : msgs.exportButton;
    exportBtn.addEventListener('click', () => {
      void this.triggerExport();
    });
    actions.appendChild(exportBtn);

    if (this.state.busy && this.state.mode === 'server') {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'pe-ui-btn';
      cancelBtn.setAttribute('data-pe-role', 'cancel');
      cancelBtn.setAttribute('data-pe-focus', 'cancel');
      cancelBtn.textContent = msgs.cancelButton;
      cancelBtn.addEventListener('click', () => this.cancel());
      actions.appendChild(cancelBtn);
    }
    root.appendChild(actions);

    const status = document.createElement('div');
    status.className = 'pe-ui-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.textContent = this.state.statusMessage;
    root.appendChild(status);

    if (this.state.errorMessage) {
      const alert = document.createElement('div');
      alert.className = 'pe-ui-alert';
      alert.setAttribute('role', 'alert');
      alert.textContent = this.state.errorMessage;
      root.appendChild(alert);
    }

    this.container.replaceChildren(root);
    this.rootEl = root;

    const targetKey = focusedKey ?? fallbackFocusKey;
    if (targetKey) {
      const target =
        root.querySelector<HTMLElement>(`[data-pe-focus="${targetKey}"]`) ??
        (fallbackFocusKey ? root.querySelector<HTMLElement>(`[data-pe-focus="${fallbackFocusKey}"]`) : null);
      if (target && !(target as HTMLButtonElement).disabled) {
        target.focus();
      }
    }
  }

  private makeSelectField(
    labelText: string,
    focusKey: string,
    currentValue: string,
    optionsList: Array<{ value: string; label: string }>,
    onChange: (value: string) => void
  ): HTMLLabelElement {
    const label = document.createElement('label');
    label.className = 'pe-ui-field';
    const span = document.createElement('span');
    span.textContent = labelText;
    const select = document.createElement('select');
    select.setAttribute('data-pe-role', focusKey);
    select.setAttribute('data-pe-focus', focusKey);
    select.disabled = this.state.busy;
    for (const opt of optionsList) {
      const optionEl = document.createElement('option');
      optionEl.value = opt.value;
      optionEl.textContent = opt.label;
      if (opt.value === currentValue) optionEl.selected = true;
      select.appendChild(optionEl);
    }
    select.addEventListener('change', () => onChange(select.value));
    label.append(span, select);
    return label;
  }

  private makeCheckbox(
    labelText: string,
    focusKey: string,
    checked: boolean,
    onChange: (checked: boolean) => void
  ): HTMLLabelElement {
    const label = document.createElement('label');
    label.className = 'pe-ui-checkbox';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.disabled = this.state.busy;
    input.setAttribute('data-pe-role', focusKey);
    input.setAttribute('data-pe-focus', focusKey);
    input.addEventListener('change', () => onChange(input.checked));
    const span = document.createElement('span');
    span.textContent = labelText;
    label.append(input, span);
    return label;
  }
}
