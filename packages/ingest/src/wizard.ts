import { mergeServerRejections, runBatchCommit } from './commit.js';
import { applyColumnMappingOverride, autoMapColumns, serializeMappingPreset } from './mapper.js';
import { isXlsxBytes, parseIngestSource } from './source.js';
import type {
  ColumnMappingResult,
  IngestBulkFix,
  IngestCommitProgress,
  IngestCommitResult,
  IngestSourceInput,
  IngestValidationResult,
  ParseSourceOptions,
  ParsedIngestTable,
} from './types.js';
import { ensureIngestStyles } from './ui-styles.js';
import {
  defaultIngestMessages,
  type IngestMessages,
  type IngestWizardSnapshot,
  type IngestWizardStep,
  type PallattuIngestOptions,
} from './ui-types.js';
import {
  applyIngestBulkFix,
  applyIngestCellEdit,
  exportFailedRowsCsv,
  validateIngestRows,
} from './validation.js';
import {
  renderCommitStep,
  renderMapStep,
  renderReviewStep,
  renderUploadStep,
  type WizardRenderContext,
  type WizardRenderState,
} from './wizard-steps.js';
import { listXlsxSheets } from './xlsx-reader.js';

export class PallattuIngest {
  private readonly container: HTMLElement;
  private readonly doc: Document;
  private options: PallattuIngestOptions;
  private rootEl: HTMLElement;
  private stepperEl: HTMLOListElement;
  private bodyEl: HTMLElement;
  private liveEl: HTMLElement;
  private step: IngestWizardStep = 'upload';
  private fileName: string | undefined;
  private sheetName: string | undefined;
  private sheetNames: string[] = [];
  private headerRowIndex = 0;
  private lastSourceInput: IngestSourceInput | null = null;
  private lastSourceBytes: Uint8Array | null = null;
  private table: ParsedIngestTable | null = null;
  private mapping: ColumnMappingResult | null = null;
  private validation: IngestValidationResult | null = null;
  private showErrorsOnly = false;
  private commitResult: IngestCommitResult | null = null;
  private progress: IngestCommitProgress | null = null;
  private parseError: string | null = null;
  private statusMessage: string | null = null;
  private commitController: AbortController | null = null;
  private opGeneration = 0;
  private destroyed = false;

  constructor(container: HTMLElement, options: PallattuIngestOptions) {
    if (!container) {
      throw new Error('PallattuIngest requires a valid container element.');
    }
    this.container = container;
    this.doc = container.ownerDocument;
    this.options = { ...options };
    ensureIngestStyles(this.doc);

    this.rootEl = this.doc.createElement('section');
    this.rootEl.className = 'pi-root';

    this.stepperEl = this.doc.createElement('ol');
    this.stepperEl.className = 'pi-stepper';

    this.bodyEl = this.doc.createElement('div');
    this.bodyEl.className = 'pi-step-body';

    this.liveEl = this.doc.createElement('div');
    this.liveEl.className = 'pi-sr-only';
    this.liveEl.setAttribute('role', 'status');
    this.liveEl.setAttribute('aria-live', 'polite');

    this.rootEl.append(this.stepperEl, this.bodyEl, this.liveEl);
    this.container.appendChild(this.rootEl);
    this.applyRootAttributes();
    this.render();
  }

  update(options: Partial<PallattuIngestOptions>): void {
    if (this.destroyed) return;
    const schemaChanged = Boolean(options.schema && options.schema !== this.options.schema);
    this.options = { ...this.options, ...options };
    this.applyRootAttributes();
    if (schemaChanged && this.table) {
      this.mapping = autoMapColumns(this.table.headers, this.options.schema, {
        preset: this.options.initialPreset,
      });
      this.validation = null;
    }
    this.render();
  }

  getStep(): IngestWizardStep {
    return this.step;
  }

  getTable(): ParsedIngestTable | null {
    return this.table;
  }

  getMapping(): ColumnMappingResult | null {
    return this.mapping;
  }

  getValidation(): IngestValidationResult | null {
    return this.validation;
  }

  getCommitResult(): IngestCommitResult | null {
    return this.commitResult;
  }

  getSnapshot(): IngestWizardSnapshot {
    return {
      step: this.step,
      fileName: this.fileName,
      sheetName: this.sheetName,
      sheetNames: [...this.sheetNames],
      headerRowIndex: this.headerRowIndex,
      table: this.table,
      mapping: this.mapping,
      validation: this.validation,
      showErrorsOnly: this.showErrorsOnly,
      commitResult: this.commitResult,
    };
  }

  restoreSnapshot(snapshot: IngestWizardSnapshot): void {
    if (this.destroyed) return;
    this.step = snapshot.step;
    this.fileName = snapshot.fileName;
    this.sheetName = snapshot.sheetName;
    this.sheetNames = [...snapshot.sheetNames];
    this.headerRowIndex = snapshot.headerRowIndex;
    this.table = snapshot.table;
    this.mapping = snapshot.mapping;
    this.validation = snapshot.validation;
    this.showErrorsOnly = snapshot.showErrorsOnly;
    this.commitResult = snapshot.commitResult;
    this.render();
  }

  async loadText(
    text: string,
    options: { fileName?: string; headerRowIndex?: number } = {}
  ): Promise<void> {
    await this.loadSource(text, {
      fileName: options.fileName ?? 'pasted-data.csv',
      headerRowIndex: options.headerRowIndex ?? 0,
    });
  }

  async loadSource(input: IngestSourceInput, options: ParseSourceOptions = {}): Promise<void> {
    if (this.destroyed) return;
    const gen = ++this.opGeneration;
    this.parseError = null;
    this.statusMessage = null;
    this.fileName = options.fileName ?? (typeof File !== 'undefined' && input instanceof File ? input.name : undefined);
    this.headerRowIndex = options.headerRowIndex ?? 0;

    try {
      const normalizedInput = await this.normalizeSourceInput(input, options);
      if (this.destroyed || gen !== this.opGeneration) return;

      const table = await parseIngestSource(normalizedInput, {
        ...options,
        fileName: this.fileName,
        headerRowIndex: this.headerRowIndex,
        sheet: options.sheet ?? this.sheetName,
      });
      if (this.destroyed || gen !== this.opGeneration) return;

      this.table = table;
      this.sheetName = table.sheetName ?? options.sheet?.toString();
      if (table.sheetNames && table.sheetNames.length > 0) {
        this.sheetNames = table.sheetNames;
      }
      this.mapping = autoMapColumns(table.headers, this.options.schema, {
        preset: this.options.initialPreset,
      });
      this.validation = null;
      this.commitResult = null;
      this.step = 'map';
      this.options.onParse?.(table);
      this.options.onStepChange?.('map');
      this.announce(`${this.getMessages().mapTitle} (${table.rows.length} rows)`);
      this.render();
    } catch (error) {
      if (this.destroyed || gen !== this.opGeneration) return;
      const err = error instanceof Error ? error : new Error(String(error));
      this.parseError = err.message;
      this.options.onError?.(err);
      this.announce(err.message);
      this.render();
    }
  }

  setMappingOverride(sourceHeader: string, targetKey: string | null): void {
    if (this.destroyed || !this.mapping) return;
    this.mapping = applyColumnMappingOverride(
      this.mapping,
      sourceHeader,
      targetKey,
      this.options.schema
    );
    this.validation = null;
    this.render();
  }

  setShowErrorsOnly(show: boolean): void {
    if (this.destroyed) return;
    this.showErrorsOnly = show;
    this.render();
  }

  async goToStep(step: IngestWizardStep): Promise<void> {
    if (this.destroyed) return;
    if (step === 'review' && this.table && this.mapping && !this.validation) {
      await this.runValidation();
      if (this.destroyed) return;
    }
    this.step = step;
    this.options.onStepChange?.(step);
    this.announceStep(step);
    this.render();
  }

  async startCommit(): Promise<IngestCommitResult | null> {
    if (this.destroyed || !this.validation || this.validation.validRows.length === 0) return null;
    const gen = ++this.opGeneration;
    this.commitController?.abort();
    this.commitController = new AbortController();

    this.step = 'commit';
    this.progress = {
      completedBatches: 0,
      totalBatches: 1,
      processedRows: 0,
      totalRows: this.validation.validRows.length,
      acceptedCount: 0,
      rejectedCount: 0,
      percent: 0,
    };
    this.options.onStepChange?.('commit');
    this.render();

    const onCommit =
      this.options.onCommit ??
      (async (payload) => ({ acceptedRowIndexes: payload.rowIndexes }));

    try {
      const result = await runBatchCommit(this.validation.validRows, {
        batchSize: this.options.batchSize ?? 200,
        maxConcurrent: this.options.maxConcurrent ?? 2,
        maxRetries: this.options.maxRetries ?? 1,
        retryDelayMs: this.options.retryDelayMs ?? 200,
        signal: this.commitController.signal,
        onBatch: (payload) => onCommit(payload),
        onProgress: (prog) => {
          if (this.destroyed || gen !== this.opGeneration) return;
          this.progress = prog;
          this.options.onProgress?.(prog);
          this.render();
        },
      });
      if (this.destroyed || gen !== this.opGeneration) return null;
      this.commitResult = result;
      this.step = 'complete';
      this.options.onStepChange?.('complete');
      this.options.onComplete?.(result);
      this.announce(
        `${this.getMessages().completeTitle}: ${result.acceptedRowIndexes.length} accepted, ${Object.keys(result.rejectedRows).length} rejected.`
      );
      this.render();
      return result;
    } catch (error) {
      if (this.destroyed || gen !== this.opGeneration) return null;
      const err = error instanceof Error ? error : new Error(String(error));
      this.options.onError?.(err);
      this.announce(err.message);
      this.render();
      return null;
    }
  }

  cancelCommit(): void {
    this.commitController?.abort();
  }

  async retryRejectedRows(): Promise<void> {
    if (this.destroyed || !this.validation || !this.commitResult) return;
    this.validation = mergeServerRejections(this.validation, this.commitResult);
    this.showErrorsOnly = true;
    this.step = 'review';
    this.options.onValidationChange?.(this.validation);
    this.options.onStepChange?.('review');
    this.render();
  }

  exportFailedCsv(): string {
    if (!this.validation) return '';
    return exportFailedRowsCsv(this.validation);
  }

  reset(): void {
    if (this.destroyed) return;
    this.opGeneration++;
    this.commitController?.abort();
    this.step = 'upload';
    this.fileName = undefined;
    this.sheetName = undefined;
    this.sheetNames = [];
    this.headerRowIndex = 0;
    this.lastSourceInput = null;
    this.lastSourceBytes = null;
    this.table = null;
    this.mapping = null;
    this.validation = null;
    this.showErrorsOnly = false;
    this.commitResult = null;
    this.progress = null;
    this.parseError = null;
    this.statusMessage = null;
    this.options.onStepChange?.('upload');
    this.render();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.opGeneration++;
    this.commitController?.abort();
    this.rootEl.remove();
  }

  private async normalizeSourceInput(
    input: IngestSourceInput,
    options: ParseSourceOptions
  ): Promise<IngestSourceInput> {
    if (typeof Blob !== 'undefined' && input instanceof Blob) {
      const buf = new Uint8Array(await input.arrayBuffer());
      this.lastSourceBytes = buf;
      this.lastSourceInput = buf;
      if (isXlsxBytes(buf) || this.fileName?.toLowerCase().endsWith('.xlsx')) {
        this.sheetNames = (await listXlsxSheets(buf)).map((s) => s.name);
        if (!options.sheet && this.sheetNames.length > 0) this.sheetName = this.sheetNames[0];
      } else {
        this.sheetNames = [];
      }
      return buf;
    }
    if (input instanceof ArrayBuffer || input instanceof Uint8Array) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      this.lastSourceBytes = bytes;
      this.lastSourceInput = bytes;
      if (isXlsxBytes(bytes) || this.fileName?.toLowerCase().endsWith('.xlsx')) {
        this.sheetNames = (await listXlsxSheets(bytes)).map((s) => s.name);
        if (!options.sheet && this.sheetNames.length > 0) this.sheetName = this.sheetNames[0];
      } else {
        this.sheetNames = [];
      }
      return bytes;
    }
    this.lastSourceBytes = null;
    this.lastSourceInput = input;
    this.sheetNames = [];
    return input;
  }

  private async runValidation(): Promise<void> {
    if (!this.table || !this.mapping) return;
    const gen = ++this.opGeneration;
    const result = await validateIngestRows(this.table, this.mapping, this.options.schema);
    if (this.destroyed || gen !== this.opGeneration) return;
    this.validation = result;
    this.options.onValidationChange?.(result);
  }

  private findSourceHeaderForField(fieldKey: string): string | null {
    if (!this.mapping) return null;
    return this.mapping.entries.find((entry) => entry.targetKey === fieldKey)?.sourceHeader ?? null;
  }

  private async handleCellEdit(rowIndex: number, fieldKey: string, value: string): Promise<void> {
    if (this.destroyed || !this.table || !this.mapping) return;
    const sourceHeader = this.findSourceHeaderForField(fieldKey);
    if (!sourceHeader) return;
    const gen = ++this.opGeneration;
    this.table = applyIngestCellEdit(this.table, rowIndex, sourceHeader, value);
    const updated = await validateIngestRows(this.table, this.mapping, this.options.schema);
    if (this.destroyed || gen !== this.opGeneration) return;
    this.validation = updated;
    this.options.onValidationChange?.(updated);
    this.render();
  }

  private async handleBulkFix(fieldKey: string, fix: IngestBulkFix): Promise<void> {
    if (this.destroyed || !this.table || !this.mapping) return;
    const sourceHeader = this.findSourceHeaderForField(fieldKey);
    if (!sourceHeader) return;
    const gen = ++this.opGeneration;
    this.table = applyIngestBulkFix(this.table, sourceHeader, fix);
    const updated = await validateIngestRows(this.table, this.mapping, this.options.schema);
    if (this.destroyed || gen !== this.opGeneration) return;
    this.validation = updated;
    this.options.onValidationChange?.(updated);
    this.render();
  }

  private handleCopyPreset(): void {
    if (!this.mapping) return;
    const json = serializeMappingPreset(this.mapping, this.fileName ?? 'preset');
    const preset = {
      version: 1 as const,
      name: this.fileName ?? 'preset',
      mappings: { ...this.mapping.bySource },
    };
    this.options.onPresetSave?.(preset, json);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).catch(() => undefined);
    }
    this.statusMessage = this.getMessages().presetCopiedStatus;
    this.announce(this.statusMessage);
    this.render();
  }

  private triggerFailedCsvDownload(): void {
    const csv = this.exportFailedCsv();
    if (!csv || typeof Blob === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const link = this.doc.createElement('a');
    link.href = href;
    link.download = 'failed-rows.csv';
    this.doc.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(href);
  }

  private getMessages(): IngestMessages {
    return { ...defaultIngestMessages, ...this.options.messages };
  }

  private applyRootAttributes(): void {
    if (this.options.theme) {
      this.rootEl.dataset.theme = this.options.theme;
    } else {
      delete this.rootEl.dataset.theme;
    }
    if (this.options.dir) {
      this.rootEl.dir = this.options.dir;
    } else {
      this.rootEl.removeAttribute('dir');
    }
    this.rootEl.setAttribute('aria-label', this.getMessages().wizardLabel);
  }

  private renderStepper(): void {
    const msg = this.getMessages();
    const order: IngestWizardStep[] = ['upload', 'map', 'review', 'commit'];
    const labels: Record<string, string> = {
      upload: msg.stepUpload,
      map: msg.stepMap,
      review: msg.stepReview,
      commit: msg.stepCommit,
    };
    const activeIdx = this.step === 'complete' ? 3 : order.indexOf(this.step);
    this.stepperEl.replaceChildren();
    order.forEach((stepKey, idx) => {
      const li = this.doc.createElement('li');
      li.className = 'pi-step-pill';
      li.textContent = labels[stepKey] ?? stepKey;
      if (idx === activeIdx && this.step !== 'complete') {
        li.setAttribute('aria-current', 'step');
      } else if (idx < activeIdx || this.step === 'complete') {
        li.dataset.done = 'true';
      }
      this.stepperEl.appendChild(li);
    });
  }

  private render(): void {
    if (this.destroyed) return;
    const active = this.doc.activeElement as HTMLElement | null;
    const focusKey =
      active && this.bodyEl.contains(active) ? active.dataset.piFocusKey : undefined;

    this.renderStepper();
    const ctx: WizardRenderContext = {
      getOptions: () => this.options,
      getMessages: () => this.getMessages(),
      getState: (): WizardRenderState => ({
        ...this.getSnapshot(),
        parseError: this.parseError,
        statusMessage: this.statusMessage,
        progress: this.progress,
      }),
      onFileSelected: (file) => void this.loadSource(file, { fileName: file.name }),
      onPasteSubmit: (text) => void this.loadText(text),
      onSheetChange: (sheetName) => {
        const src = this.lastSourceBytes ?? this.lastSourceInput;
        if (src) void this.loadSource(src, { fileName: this.fileName, sheet: sheetName, headerRowIndex: this.headerRowIndex });
      },
      onHeaderRowChange: (rowIdx) => {
        const src = this.lastSourceBytes ?? this.lastSourceInput;
        if (src) void this.loadSource(src, { fileName: this.fileName, sheet: this.sheetName, headerRowIndex: rowIdx });
      },
      onMappingChange: (srcHdr, tgt) => this.setMappingOverride(srcHdr, tgt),
      onCopyPreset: () => this.handleCopyPreset(),
      onGoToStep: (next) => void this.goToStep(next),
      onToggleErrorsOnly: (show) => this.setShowErrorsOnly(show),
      onCellEdit: (rowIndex, fieldKey, val) => void this.handleCellEdit(rowIndex, fieldKey, val),
      onBulkFix: (fieldKey, fix) => void this.handleBulkFix(fieldKey, fix),
      onDownloadFailedCsv: () => this.triggerFailedCsvDownload(),
      onStartCommit: () => void this.startCommit(),
      onCancelCommit: () => this.cancelCommit(),
      onRetryRejected: () => void this.retryRejectedRows(),
      onReset: () => this.reset(),
    };

    const nextBody =
      this.step === 'upload'
        ? renderUploadStep(this.doc, ctx)
        : this.step === 'map'
          ? renderMapStep(this.doc, ctx)
          : this.step === 'review'
            ? renderReviewStep(this.doc, ctx)
            : renderCommitStep(this.doc, ctx);

    this.bodyEl.replaceChildren(nextBody);

    if (focusKey) {
      const escaped =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(focusKey)
          : focusKey.replace(/["\\]/g, '\\$&');
      const target = this.bodyEl.querySelector<HTMLElement>(`[data-pi-focus-key="${escaped}"]`);
      target?.focus();
    }
  }

  private announce(message: string): void {
    this.liveEl.textContent = message;
  }

  private announceStep(step: IngestWizardStep): void {
    const msg = this.getMessages();
    const map: Record<IngestWizardStep, string> = {
      upload: msg.uploadTitle,
      map: msg.mapTitle,
      review: msg.reviewTitle,
      commit: msg.commitTitle,
      complete: msg.completeTitle,
    };
    this.announce(map[step]);
  }
}
